"""Count the tokens of the language models. A small script takes the place of the CLI."""

import asyncio
import json
import sys

import pytest
from aiohttp import web

from rim import config
from rim.brains import CAMPAIGN, BrainError, Brains

START = {"type": "stream_event", "event": {"type": "message_start", "message": {"usage": {
    "input_tokens": 3, "cache_creation_input_tokens": 20, "cache_read_input_tokens": 400, "output_tokens": 1}}}}
TEXT = {"type": "stream_event", "event": {"type": "content_block_delta", "delta": {"type": "text_delta", "text": "Hallo."}}}
RESULT = {"type": "result", "is_error": False, "modelUsage": {"fast-model": {
    "inputTokens": 3, "cacheCreationInputTokens": 20, "cacheReadInputTokens": 400, "outputTokens": 9, "costUSD": 0.002}}}


def ask(tmp_path, monkeypatch, events):
    script = tmp_path / "cli"
    lines = "\n".join(json.dumps(e) for e in events)
    script.write_text(f"#!{sys.executable}\nimport sys\nif sys.stdin.read():\n    print({lines!r})\n")
    script.chmod(0o755)
    monkeypatch.setattr(config, "DATA", tmp_path)
    monkeypatch.setattr(config, "BRAINS", ["claude"])
    monkeypatch.setattr(config, "CLAUDE_BIN", str(script))
    counted = []

    async def main():
        brains = Brains("system", lambda *data: counted.append(data))
        CAMPAIGN.set("c1")
        try:
            return "".join([text async for text in brains.stream("prompt")])
        finally:
            await asyncio.gather(*brains.brains[0].refills)
            await brains.close()
    try:
        return asyncio.run(main()), counted
    except BrainError:
        return None, counted


def test_the_result_of_the_cli_has_the_tokens(tmp_path, monkeypatch):
    assert ask(tmp_path, monkeypatch, [START, TEXT, RESULT]) == ("Hallo.", [("c1", "fast-model", 23, 400, 9, 0.002)])


def test_an_answer_without_an_end_also_counts(tmp_path, monkeypatch):
    assert ask(tmp_path, monkeypatch, [START, TEXT]) == (None, [("c1", config.CLAUDE_FAST, 23, 400, 1, 0)])


def test_no_answer_and_no_tokens(tmp_path, monkeypatch):
    assert ask(tmp_path, monkeypatch, []) == (None, [])


@pytest.mark.parametrize("details, expected", [({"cached_tokens": 30}, (12, 30)), (None, (42, 0))])
def test_a_local_model(monkeypatch, details, expected):
    async def answer(request):
        body = await request.json()
        assert body["stream_options"] == {"include_usage": True}
        usage = {"prompt_tokens": 42, "completion_tokens": 5, "prompt_tokens_details": details}
        parts = [{"choices": [{"delta": {"content": "Hallo."}}]}, {"choices": [], "usage": usage}]
        return web.Response(text="".join(f"data: {json.dumps(p)}\n\n" for p in parts) + "data: [DONE]\n\n")

    counted = []

    async def main():
        app = web.Application()
        app.router.add_post("/v1/chat/completions", answer)
        runner = web.AppRunner(app)
        await runner.setup()
        site = web.TCPSite(runner, "127.0.0.1", 0)
        await site.start()
        monkeypatch.setattr(config, "BRAINS", ["local"])
        monkeypatch.setattr(config, "LOCAL_URL", f"http://127.0.0.1:{site._server.sockets[0].getsockname()[1]}/v1")
        brains = Brains("system", lambda *data: counted.append(data))
        assert "".join([text async for text in brains.stream("prompt")]) == "Hallo."
        await brains.close()
        await runner.cleanup()
    asyncio.run(main())
    assert counted == [("", config.LOCAL_MODEL, *expected, 5, 0)]
