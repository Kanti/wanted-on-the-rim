"""Language models. A brain gets a system prompt and a prompt and streams text."""

import asyncio
import contextlib
import contextvars
import json
import logging
import os
import time

import aiohttp

from . import claude_cli, config

log = logging.getLogger("rim.brains")
COOLDOWN = 60
# The ID of the campaign that asks. Each game sets it for its own tasks.
CAMPAIGN = contextvars.ContextVar("campaign", default="")


class BrainError(Exception):
    pass


class LocalBrain:
    """A server with the OpenAI API, for example llama.cpp, Ollama or LM Studio."""

    name = "local"
    label = "Lokales Modell"

    def __init__(self, count):
        self.count = count
        self.session = None

    async def available(self):
        return bool(config.LOCAL_URL)

    async def stream(self, system, prompt, schema=None, good=False, max_tokens=700, think=False):
        self.session = self.session or aiohttp.ClientSession()
        body = {"model": config.LOCAL_MODEL, "stream": True, "stream_options": {"include_usage": True}, "temperature": 0.8, "max_tokens": max_tokens,
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": prompt}],
                "chat_template_kwargs": {"enable_thinking": False}}
        if schema:
            body["response_format"] = {"type": "json_schema",
                                       "json_schema": {"name": "antwort", "strict": True, "schema": schema}}
        timeout = aiohttp.ClientTimeout(total=180, sock_connect=5, sock_read=config.LOCAL_TIMEOUT)
        async with self.session.post(config.LOCAL_URL + "/chat/completions", json=body, timeout=timeout) as response:
            if response.status != 200:
                raise BrainError(f"HTTP {response.status}: {(await response.text())[:200]}")
            async for line in response.content:
                line = line.decode().strip()
                if not line.startswith("data:") or line == "data: [DONE]":
                    continue
                part = json.loads(line[5:])
                if part.get("usage"):
                    cached = (part["usage"].get("prompt_tokens_details") or {}).get("cached_tokens") or 0
                    self.count(config.LOCAL_MODEL, part["usage"].get("prompt_tokens", 0) - cached, cached, part["usage"].get("completion_tokens", 0), 0)
                for choice in part.get("choices") or []:
                    text = (choice.get("delta") or {}).get("content")
                    if text:
                        yield text

    async def close(self):
        if self.session:
            await self.session.close()


class ClaudeBrain:
    """The Claude Code CLI. Some started processes always wait for the next prompt, because the start is slow."""

    name = "claude"
    label = "Claude Code"

    def __init__(self, system, count):
        self.system, self.count = system, count
        self.binary = config.CLAUDE_BIN
        self.waiting = {}  # model -> started processes that wait for a prompt
        self.starts = asyncio.Lock()
        self.closed = False
        self.refills = set()

    async def available(self):
        return bool(self.binary)

    async def prepare(self):
        try:
            self.binary = await claude_cli.install()
        except (aiohttp.ClientError, OSError, ValueError, StopIteration, asyncio.TimeoutError) as error:
            log.error("The game cannot install the Claude Code CLI: %r", error)
            self.binary = ""
        if self.binary:
            await self._refill()

    async def _start(self, model):
        home = config.DATA.resolve() / "claude"
        work = home / "work"
        work.mkdir(parents=True, exist_ok=True)
        env = {k: v for k, v in os.environ.items() if not k.startswith("RIM_")}
        env.update({"CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1", "DISABLE_AUTOUPDATER": "1",
                    "MAX_THINKING_TOKENS": "0"})
        if config.CLAUDE_TOKEN:
            env["HOME"] = str(home)
        return await asyncio.create_subprocess_exec(
            self.binary, "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
            "--include-partial-messages", "--model", model, "--effort", "low", "--system-prompt", self.system, "--tools", "",
            "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence", "--disable-slash-commands",
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
            cwd=work, env=env, limit=2 ** 22)

    async def warm_up(self):
        async with self.starts:
            for _ in range(config.CLAUDE_READY):
                for model in dict.fromkeys((config.CLAUDE_FAST, config.CLAUDE_GOOD)):
                    ready = self.waiting.setdefault(model, [])
                    ready[:] = [p for p in ready if p.returncode is None]
                    if len(ready) < config.CLAUDE_READY and not self.closed:
                        ready.append(await self._start(model))

    async def stream(self, system, prompt, schema=None, good=False, max_tokens=700, think=False):
        model = config.CLAUDE_GOOD if good else config.CLAUDE_FAST
        ready = [p for p in self.waiting.get(model, []) if p.returncode is None]
        process = ready[0] if ready else await self._start(model)
        self.waiting[model] = ready[1:]
        # Start the next process now, because the next prompt often comes immediately after this one.
        refill = asyncio.get_running_loop().create_task(self._refill())
        self.refills.add(refill)
        refill.add_done_callback(self.refills.discard)
        if schema:
            prompt += ("\n\nAntworte nur mit einem JSON-Objekt, ohne Codeblock und ohne weiteren Text. "
                       "Halte die Reihenfolge der Felder ein. Schema:\n" + json.dumps(schema, ensure_ascii=False))
        if not think:
            # New models decide on their own to think before the answer. This takes some seconds, and the players have to wait.
            prompt += "\n\nAntworte sofort, ohne vorher nachzudenken."
        message = {"type": "user", "message": {"role": "user", "content": [{"type": "text", "text": prompt}]}}
        done = False
        used = {}  # The tokens until now. They count if the answer stops early.
        try:
            process.stdin.write(json.dumps(message, ensure_ascii=False).encode() + b"\n")
            await process.stdin.drain()
            process.stdin.close()
            while line := await asyncio.wait_for(process.stdout.readline(), 60):
                event = json.loads(line)
                if event.get("type") == "stream_event":
                    used.update((event["event"].get("message") or {}).get("usage") or event["event"].get("usage") or {})
                    delta = event["event"].get("delta") or {}
                    if delta.get("type") == "text_delta":
                        yield delta["text"]
                elif event.get("type") == "result":
                    done = True
                    models = event.get("modelUsage") or {}
                    used = {} if models else used
                    for name, sums in models.items():
                        self.count(name, sums.get("inputTokens", 0) + sums.get("cacheCreationInputTokens", 0), sums.get("cacheReadInputTokens", 0),
                                   sums.get("outputTokens", 0), sums.get("costUSD", 0))
                    if event.get("is_error"):
                        raise BrainError(str(event.get("result") or event.get("subtype"))[:300])
                    break
            if not done:
                error = (await process.stderr.read()).decode(errors="replace")
                raise BrainError(f"claude stopped: {error[-300:]}")
        finally:
            if used:
                self.count(model, (used.get("input_tokens") or 0) + (used.get("cache_creation_input_tokens") or 0), used.get("cache_read_input_tokens") or 0,
                           used.get("output_tokens") or 0, 0)
            if process.returncode is None:
                with contextlib.suppress(ProcessLookupError):
                    process.kill()

    async def _refill(self):
        with contextlib.suppress(Exception):
            await self.warm_up()

    async def close(self):
        self.closed = True
        for process in [p for ready in self.waiting.values() for p in ready]:
            if process.returncode is None:
                process.kill()


class Brains:
    """Use the brains in the configured order. If a brain fails, use the next one."""

    def __init__(self, system, on_usage=None):
        def count(model, new, cached, written, cost):
            if on_usage and new + cached + written:
                on_usage(CAMPAIGN.get(), model, new, cached, written, cost)

        makers = {"local": lambda: LocalBrain(count), "claude": lambda: ClaudeBrain(system, count)}
        self.system = system
        self.brains = [makers[name]() for name in config.BRAINS if name in makers]
        self.paused = {}
        self.active = None
        self.last_error = ""
        self.task = None
        self.lock = asyncio.Semaphore(3)

    async def start(self):
        for brain in self.brains:
            if isinstance(brain, ClaudeBrain):
                self.task = asyncio.get_running_loop().create_task(brain.prepare())

    def status(self):
        return {"name": self.active.label if self.active else None, "fehler": self.last_error, "laedt": bool(self.task and not self.task.done()),
                "bereit": [b.label for b in self.brains if (config.LOCAL_URL if isinstance(b, LocalBrain) else b.binary)]}

    async def stream(self, prompt, schema=None, good=False, max_tokens=700, think=False):
        async with self.lock:
            for brain in self.brains:
                if self.paused.get(brain.name, 0) > time.time() or not await brain.available():
                    continue
                started = False
                begin = time.time()
                try:
                    async for text in brain.stream(self.system, prompt, schema, good, max_tokens, think):
                        if not started:
                            started = True
                            self.active = brain
                            log.info("%s: first text after %.1f s", brain.name, time.time() - begin)
                        yield text
                    if started:
                        self.last_error = ""
                        log.info("%s: complete after %.1f s", brain.name, time.time() - begin)
                        return
                    raise BrainError("empty answer")
                except (BrainError, aiohttp.ClientError, asyncio.TimeoutError, TimeoutError, OSError, ValueError) as error:
                    self.last_error = f"{brain.label}: {error or type(error).__name__}"
                    self.paused[brain.name] = time.time() + COOLDOWN
                    log.warning("%s failed: %s", brain.name, self.last_error)
                    if started:
                        raise BrainError(self.last_error) from error
            self.active = None
            raise BrainError(self.last_error or "no brain is available")

    async def close(self):
        for brain in self.brains:
            await brain.close()
