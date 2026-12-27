"""Web server: pages, events for the TV and the phones, and the list of the active campaigns."""

import asyncio
import contextlib
import hmac
import io
import json
import logging
import os
import re
import time

import segno
from aiohttp import web

from . import config, library
from .brains import Brains
from .game import Game
from .gm import SYSTEM, GameMaster
from .speech import Speech
from .store import Store

log = logging.getLogger("rim.server")
WEB = library.ROOT / "web"
HEADERS = {
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; "
                               "worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Permissions-Policy": "microphone=(self), camera=(), geolocation=()",
}
IDLE_TIME = 600
# If the server is full, it closes a campaign that nobody used for this time.
GRACE_TIME = 10


def fail(status, text):
    return web.json_response({"fehler": text}, status=status)


class Server:
    def __init__(self, store=None, speech=None, gm=None, speed=1.0, objection=None):
        self.store = store or Store(config.DATA / "rim.db")
        self.speech = speech or Speech()
        self.brains = gm.brains if gm else Brains(SYSTEM, self.store.add_usage)
        self.gm = gm or GameMaster(self.brains)
        self.speed, self.objection = speed, objection
        self.games = {}
        self.left = {}

    def app(self):
        app = web.Application(client_max_size=3 * 1024 * 1024, middlewares=[self._errors])
        app.on_startup.append(self._start)
        app.on_shutdown.append(self._stop)
        app.on_response_prepare.append(self._headers)
        app.add_routes([
            web.get("/", self._page("tv")), web.get("/j/{code}", self._page("phone")), web.get("/handy", self._page("phone")),
            web.get("/api/health", self.health), web.get("/api/library", self.show_library),
            web.post("/api/campaigns", self.create), web.post("/api/campaigns/list", self.list), web.post("/api/campaigns/delete", self.delete),
            web.get("/api/tv/events", self.tv_events), web.post("/api/tv/do", self.tv_do), web.get("/api/tv/usage", self.tv_usage),
            web.get("/api/qr/{code}.svg", self.qr), web.get("/api/audio/{id}", self.audio),
            web.post("/api/join", self.join), web.get("/api/phone/events", self.phone_events),
            web.post("/api/phone/say", self.phone_say), web.post("/api/phone/audio", self.phone_audio), web.post("/api/phone/do", self.phone_do),
            web.post("/api/phone/voice", self.phone_voice),
            web.static("/web", WEB),
        ])
        return app

    async def _start(self, app):
        await self.speech.start()
        if isinstance(self.brains, Brains):
            await self.brains.start()
        self.cleaner = asyncio.create_task(self._clean())

    async def _stop(self, app):
        self.cleaner.cancel()
        for game in self.games.values():
            for queue in [*game.stage.tv, *(q for queues in game.stage.phones.values() for q in queues)]:
                queue.put_nowait(None)
            await game.close()
        if isinstance(self.brains, Brains):
            await self.brains.close()

    async def _headers(self, request, response):
        response.headers.update(HEADERS)
        if request.path.startswith("/api/"):
            response.headers.setdefault("Cache-Control", "no-store")
        else:
            response.headers["Cache-Control"] = "public, max-age=604800" if "/vendor/" in request.path else "no-cache"

    @web.middleware
    async def _errors(self, request, handler):
        try:
            return await handler(request)
        except web.HTTPException as error:
            if request.path.startswith("/api/") and error.status >= 400:
                return fail(error.status, error.text)
            raise
        except (json.JSONDecodeError, UnicodeDecodeError, KeyError, TypeError, AttributeError) as error:
            log.info("bad request for %s: %r", request.path, error)
            return fail(400, "Die Anfrage ist nicht gültig.")

    def _page(self, name):
        async def page(request):
            return web.FileResponse(WEB / name / "index.html")
        return page

    async def _clean(self):
        """Close the campaigns that nobody plays."""
        while True:
            await asyncio.sleep(30)
            for cid, game in self.games.items():
                if self._in_use(game):
                    self.left[cid] = time.monotonic()
            while self._close_oldest(IDLE_TIME):
                pass

    @staticmethod
    def _in_use(game):
        return bool(game.stage.tv or any(game.stage.phones.values()) or game.busy)

    def _close_oldest(self, unused_time):
        """Close the campaign that nobody used for the longest time. The database keeps the campaign."""
        unused = [cid for cid, game in self.games.items() if not self._in_use(game)]
        cid = min(unused, key=self.left.get, default=None)
        if cid is None or time.monotonic() - self.left[cid] <= unused_time:
            return False
        self.games.pop(cid).stop()
        del self.left[cid]
        return True

    def _is_full(self):
        return len(self.games) >= config.MAX_GAMES and not self._close_oldest(GRACE_TIME)

    # Access

    def _open(self, campaign):
        if campaign is None:
            return None
        game = self.games.get(campaign["id"])
        if not game:
            if self._is_full():
                raise web.HTTPServiceUnavailable(text="Der Server spielt schon genug Kampagnen. Bitte versuche es später.")
            game = self.games[campaign["id"]] = Game(campaign, self.store, self.gm, self.speech, speed=self.speed, objection=self.objection)
            self.left[campaign["id"]] = time.monotonic()
        return game

    @staticmethod
    def _bearer(request):
        kind, _, token = request.headers.get("Authorization", "").partition(" ")
        return token if kind == "Bearer" and token else None

    def _tv(self, request):
        token = self._bearer(request)
        game = next((g for g in self.games.values() if token and hmac.compare_digest(g.c["token"].encode(), token.encode())), None)
        game = game or (self._open(self.store.load(token=token)) if token else None)
        if not game:
            raise web.HTTPUnauthorized(text="Diese Kampagne gibt es nicht.")
        return game

    def _by_code(self, code):
        code = str(code or "").upper()
        return next((g for g in self.games.values() if g.c["code"] == code), None) or self._open(self.store.load(code=code))

    def _phone(self, request):
        game, token = self._by_code(request.headers.get("X-Code")), self._bearer(request)
        if not game or token not in game.c["spieler"]:
            raise web.HTTPUnauthorized(text="Dein Handy ist nicht verbunden.")
        return game, token

    # Home screen

    async def health(self, request):
        return web.json_response({"ok": True, "stimmen": self.speech.voices, "ohren": self.speech.ears, "kopf": self.brains.status(),
                                  "kampagnen": len(self.games), "passwort": bool(config.PASSWORD)})

    async def create(self, request):
        data = await request.json()
        if config.PASSWORD and not hmac.compare_digest(str(data.get("passwort", "")).encode(), config.PASSWORD.encode()):
            await asyncio.sleep(1)  # Slow down people that guess passwords.
            return fail(403, "Das Passwort stimmt nicht.")
        if self._is_full():
            return fail(503, "Der Server spielt schon genug Kampagnen. Bitte versuche es später.")
        game = self._open(self.store.create())
        return web.json_response({"token": game.c["token"]})

    async def list(self, request):
        result = []
        for token in (await request.json())["tokens"][:50]:
            active = next((g.c for g in self.games.values() if g.c["token"] == token), None)
            c = active or self.store.load(token=str(token))
            if c:
                points = c["wendepunkte"][c.get("wendepunkte_ab", 0):]
                result.append({"token": token, "name": c["name"], "phase": c["phase"], "gespielt": c["gespielt"],
                               "crew": [f["name"] for f in c["figuren"].values() if f["art"] != "npc" and not f["tot"]],
                               "fortschritt": [sum(p["status"] != "offen" for p in points), len(points)]})
        return web.json_response(sorted(result, key=lambda c: -c["gespielt"]))

    async def delete(self, request):
        c = self.store.load(token=str((await request.json())["token"]))
        if c:
            self.left.pop(c["id"], None)
            game = self.games.pop(c["id"], None)
            if game:
                await game.close()
            self.store.delete(c["id"])
        return web.json_response({"ok": True})

    async def show_library(self, request):
        kind = lambda tags: "droide" if "droide" in tags else "weiblich" if "weiblich" in tags else "maennlich"
        return web.json_response({
            "gegenstaende": {slot: [{**{k: i.get(k) for k in ("id", "name", "wirkung", "bild")}, "art": library.attack(i) if slot == "waffe" else "",
                                     "zusaetze": [a["id"] for a in library.addons(i["id"])]} for i in library.ITEMS[slot]] for slot in library.SLOTS},
            "zusaetze": {a["id"]: {k: a[k] for k in ("name", "wirkung")} for a in library.ITEMS["zusatz"]}, "aussehen": library.LOOKS,
            "stimmen": [{"id": v["id"], "name": v["name"], "art": kind(v["tags"])} for v in library.VOICES if not v.get("erzaehler")]})

    async def qr(self, request):
        origin = request.query.get("o", "")
        code = request.match_info["code"].upper()
        if not re.fullmatch(r"https?://[A-Za-z0-9.\-\[\]:]{1,200}", origin) or not re.fullmatch(r"[A-Z]{5}", code):
            return fail(400, "Die Adresse ist nicht gültig.")
        out = io.BytesIO()
        segno.make(f"{origin}/j/{code}", error="m").save(out, kind="svg", border=2, scale=8, dark="#14110f", light="#fff6e5", xmldecl=False)
        return web.Response(body=out.getvalue(), content_type="image/svg+xml")

    async def audio(self, request):
        for game in self.games.values():
            data = game.stage.audio.get(request.match_info["id"])
            if data:
                return web.Response(body=data, content_type="audio/wav")
        return fail(404, "Diese Aufnahme gibt es nicht mehr.")

    # Events

    async def _events(self, request, queues, first, changed):
        response = web.StreamResponse(headers={"Content-Type": "text/event-stream", "X-Accel-Buffering": "no", "Cache-Control": "no-store"})
        await response.prepare(request)
        queue = asyncio.Queue()
        queues.add(queue)
        changed()
        event = first
        try:
            while event is not None:
                await response.write(f"data: {json.dumps(event, ensure_ascii=False)}\n\n".encode())
                while True:
                    try:
                        event = await asyncio.wait_for(queue.get(), 15)
                        break
                    except TimeoutError:
                        await response.write(b": wait\n\n")
        except (ConnectionResetError, ConnectionError):
            pass
        finally:
            queues.discard(queue)
            with contextlib.suppress(RuntimeError):
                changed()
        return response

    async def tv_events(self, request):
        game = self._tv(request)
        return await self._events(request, game.stage.tv, {"typ": "zustand", "zustand": game.tv_view()}, game.tv_changed)

    async def tv_usage(self, request):
        """Send the counted tokens. With an API key, the CLI does not use the subscription."""
        subscription = bool(config.CLAUDE_TOKEN) and not os.environ.get("ANTHROPIC_API_KEY")
        return web.json_response({**self.store.usage(self._tv(request).c["id"]), "abo": subscription})

    async def phone_events(self, request):
        game, token = self._phone(request)
        queues = game.stage.phones.setdefault(token, set())
        return await self._events(request, queues, {"typ": "zustand", "zustand": game.phone_view(token)}, game.push)

    # TV

    async def tv_do(self, request):
        game = self._tv(request)
        data = await request.json()
        what, c = data.get("was"), game.c
        if what == "gespielt":
            game.stage.finish(data.get("id"))
        elif what == "start":
            if c["phase"] != "lobby" or game.busy:
                return fail(409, "Das Spiel läuft schon.")
            if not any(p["figur"] for p in c["spieler"].values()):
                return fail(409, "Es fehlt noch mindestens eine Figur.")
            game.job(game.start, data.get("laenge"), title="Die Geschichte entsteht")
        elif what == "neu" and c["phase"] == "ende" and not game.busy:
            game.new_story(data.get("laenge"))
        elif what == "pause":
            await game.pause()
        elif what == "weiter":
            await game.resume()
        elif what == "verdeckt":
            game.hide(bool(data.get("an")))
        elif what == "weiterziehen":
            game.go_on()
        elif what == "mikrofon" and data.get("modus") in ("knopf", "offen", "misch"):
            c["mikrofon"] = data["modus"]
            game.push()
        elif what == "entfernen" and c["phase"] == "lobby":
            tokens = list(c["spieler"])
            if isinstance(data.get("nr"), int) and 0 <= data["nr"] < len(tokens):
                player = c["spieler"].pop(tokens[data["nr"]])
                if player["figur"]:
                    self.store.remove_figure(c, player["figur"])
                game.stage.send_phone(tokens[data["nr"]], "zustand", zustand={"phase": "weg"})
                game.push()
        return web.json_response({"ok": True})

    # Phones

    async def join(self, request):
        data = await request.json()
        game = self._by_code(data.get("code"))
        if not game:
            await asyncio.sleep(1)
            return fail(404, "Diesen Code gibt es nicht.")
        try:
            token = game.join(data.get("token") if isinstance(data.get("token"), str) else None)
        except ValueError as error:
            return fail(409, str(error))
        return web.json_response({"token": token, "code": game.c["code"], "titel": game.c.get("titel")})

    async def phone_say(self, request):
        game, token = self._phone(request)
        data = await request.json()
        if isinstance(data.get("name"), str) and data["name"].strip():
            game.c["spieler"][token]["name"] = data["name"].strip()[:30]
        return web.json_response({"text": data["text"], "antwort": game.hear(token, str(data["text"]), data.get("figur"))})

    async def phone_audio(self, request):
        game, token = self._phone(request)
        data = await request.read()
        try:
            text = await self.speech.transcribe(data)
        except RuntimeError as error:
            return fail(503, str(error))
        except (ValueError, EOFError, OSError) as error:
            log.info("bad audio: %r", error)
            return fail(400, "Die Aufnahme ist nicht lesbar.")
        except Exception as error:
            if type(error).__module__ != "wave":
                log.exception("speech recognition failed")
            return fail(400, "Die Aufnahme ist nicht lesbar.")
        automatic = "auto" in request.query
        if automatic and (not re.search(r"\w", text) or game.stage.is_echo(text)):
            return web.json_response({"text": "", "antwort": ""})
        game.microphone(token, False)
        if not re.search(r"\w", text):
            return web.json_response({"text": "", "antwort": "Ich habe nichts gehört."})
        return web.json_response({"text": text, "antwort": game.hear(token, text, request.query.get("figur"))})

    async def phone_voice(self, request):
        """Send a sample of a voice."""
        self._phone(request)
        voice = library.VOICE.get(str((await request.json()).get("stimme")))
        if not voice:
            return fail(404, "Diese Stimme gibt es nicht.")
        sound = await self.speech.sample(voice["id"])
        return web.Response(body=sound, content_type="audio/wav") if sound else fail(503, "Die Stimmen sind noch nicht bereit.")

    async def phone_do(self, request):
        game, token = self._phone(request)
        data = await request.json()
        what = data.get("was")
        if what == "anpassen":
            game.adjust(token, data)
        elif what == "name" and isinstance(data.get("name"), str):
            game.c["spieler"][token]["name"] = data["name"].strip()[:30]
        elif what == "fertig":
            await game.ready(token)
        elif what == "ueberspringen":
            if game.c["spieler"][token]["schritt"] == "frage":
                game.spawn(game.answer(token, ""))
        elif what in ("passt", "stopp"):
            game.decide(token, what == "passt")
        elif what == "mikro":
            game.microphone(token, bool(data.get("an")))
        elif what == "verbesserung":
            game.choose(token, data.get("figur"), data.get("nr"))
        elif what == "passen":
            game.pass_turn(token, data.get("figur"))
        elif what in ("weg", "zurueck"):
            game.away(token, what == "weg")
        elif what == "pause":
            await game.pause()
        elif what == "weiter":
            if not game.stage.tv or game.hidden:
                return fail(409, "Holt das Spiel zuerst am Fernseher wieder nach vorn.")
            await game.resume()
        elif what == "weiterziehen":
            game.go_on()
        return web.json_response({"ok": True})


def run():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    config.DATA.mkdir(parents=True, exist_ok=True)
    web.run_app(Server().app(), port=config.PORT, access_log=None, shutdown_timeout=3)


