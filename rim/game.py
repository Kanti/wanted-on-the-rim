"""The game. One worker does all jobs of a campaign in sequence, so that the state never changes at two places."""

import asyncio
import contextvars
import logging
import random
import re
import secrets
import time

from . import config, library, rooms, rules
from .brains import CAMPAIGN
from .gm import items_of, present, short

log = logging.getLogger("rim.game")

LENGTH = {"kurz": 3, "mittel": 5, "lang": 8}
DICE_TIME = 3.2
YES = re.compile(r"^(ja|jo|jup|passt|genau|richtig|stimmt|ok|okay|korrekt|mach das|los|gut|perfekt)\b[\s,.!]*(genau|passt|so|los|mach das)?[\s.!]*$", re.I)
NO = re.compile(r"^(nein|nee|ne|stopp?|halt|abbrechen|warte|moment|doch nicht|falsch|vergiss es)\b[\s,.!]*(nein|stopp?|halt|warte|falsch|doch nicht|abbrechen)?[\s.!]*$", re.I)


class Line:
    """One spoken sentence."""

    def __init__(self, speaker, name, text, voice, kind):
        self.id = secrets.token_hex(6)
        self.speaker, self.name, self.text, self.voice, self.kind = speaker, name, text, voice, kind
        self.done = asyncio.Event()
        self.seconds = max(1.2, len(text) / 15)


class Stage:
    """Send events to the TV and to the phones and play the sentences in sequence."""

    def __init__(self, speech, speed=1.0):
        self.speech, self.speed = speech, speed
        self.tv, self.phones, self.audio = set(), {}, {}
        self.lines = asyncio.Queue()
        self.open_lines = {}
        self.moving = asyncio.Event()  # Not set while the TV page is in the background. Then the time stands still.
        self.moving.set()
        self.spoken, self.recent = [], []
        self.on_change = lambda: None  # The game replaces this function.
        self.task = asyncio.create_task(self._run())

    async def wait(self, seconds):
        await self.rest(seconds * self.speed)

    async def rest(self, seconds, end=None):
        """Wait for this time or until the future `end` is done. The time stands still with the stage."""
        await asyncio.sleep(0)
        while seconds > 0 and not (end and end.done()):
            await self.moving.wait()
            begin = time.monotonic()
            if end:
                await asyncio.wait({end}, timeout=min(seconds, 0.25))
            else:
                await asyncio.sleep(min(seconds, 0.25))
            if self.moving.is_set():
                seconds -= time.monotonic() - begin

    def send_tv(self, event, **data):
        for queue in self.tv:
            queue.put_nowait({"typ": event, **data})

    async def show(self, event, **data):
        """Send an event that somebody must see. It waits until the TV page is visible."""
        await self.moving.wait()
        self.send_tv(event, **data)

    def send_phone(self, token, event, **data):
        for queue in self.phones.get(token, ()):
            queue.put_nowait({"typ": event, **data})

    def say(self, line):
        self.open_lines[line.id] = line
        self.lines.put_nowait(line)
        return line

    async def _run(self):
        """Make the audio in advance. The TV has its own queue for the playback."""
        while True:
            line = await self.lines.get()
            if line.done.is_set():
                continue
            sound = await self.speech.synth(line.text, line.voice) if self.tv else None
            await self.moving.wait()
            if line.done.is_set():
                continue
            url = None
            if sound:
                self.audio[line.id], line.seconds = sound
                url = f"/api/audio/{line.id}"
                for old in list(self.audio)[:-40]:
                    del self.audio[old]
            self.send_tv("sage", id=line.id, wer=line.speaker, name=line.name, text=line.text, art=line.kind,
                         audio=url, dauer=round(line.seconds, 2))
            asyncio.create_task(self._timeout(line))

    async def _timeout(self, line):
        """Continue if the TV does not report the end of a sentence."""
        if not self.tv:
            await self.wait(0)
        else:
            before = [x for x in self.open_lines.values() if x is not line and not x.done.is_set()]
            await self.rest((sum(x.seconds for x in before) + line.seconds + 6) * self.speed)
        self.finish(line.id)

    def finish(self, line_id):
        line = self.open_lines.pop(line_id, None)
        if line:
            line.done.set()
            self.spoken = [*self.spoken[-6:], (time.monotonic(), line.text)]
            if line.kind != "bestaetigung":
                self.recent = [*self.recent[-5:], {"name": line.name, "text": line.text}]
                self.on_change()

    def is_echo(self, text):
        """Return True if an open microphone recorded the voice of the TV and not a player."""
        words = re.findall(r"\w+", text.lower())
        now = time.monotonic()
        lines = [t for when, t in self.spoken if now - when < 12] + [line.text for line in self.open_lines.values()]
        heard = set(re.findall(r"\w+", " ".join(lines).lower()))
        return bool(words) and sum(w in heard for w in words) / len(words) >= 0.7

    async def silence(self):
        """Wait until the TV played all sentences."""
        while self.open_lines:
            await next(iter(self.open_lines.values())).done.wait()

    def shut_up(self, kind=None):
        ids = [i for i, line in self.open_lines.items() if kind in (None, line.kind)]
        for line_id in ids:
            self.finish(line_id)
        if ids:
            self.send_tv("still", ids=ids)


class Game:
    def __init__(self, campaign, store, gm, speech, rng=random, speed=1.0, objection=None):
        self.c = campaign
        self.store, self.gm, self.speech, self.rng = store, gm, speech, rng
        self.stage = Stage(speech, speed)
        self.stage.on_change = self.push
        self.objection_time = config.OBJECTION_TIME if objection is None else objection
        self.jobs = asyncio.Queue()
        self.busy = None
        self.waiting = {}      # figure ID -> text that waits for its turn
        self.creating = set()  # player tokens with a running character task
        self.offer = None      # the action that players can still stop
        self.last_roll = {}
        self.last_action = time.monotonic()
        self.tv_left = None
        self.hidden = False  # The TV page is in the background, for example behind a different tab.
        self.ending = None  # the task that tells the cliffhanger
        self.continues = False  # Somebody ended the pause, but the worker did not start again until now.
        self.silent_rounds = 0
        self.notice = ""
        self._dirty = False
        # The language models read the campaign from the context to count the tokens.
        self.context = contextvars.copy_context()
        self.context.run(CAMPAIGN.set, campaign["id"])
        self.tasks = [asyncio.create_task(self._work(), context=self.context), asyncio.create_task(self._watch(), context=self.context)]
        self._background = set()
        c = campaign
        c.setdefault("spieler", {})
        c.setdefault("mikrofon", "knopf")
        c.setdefault("vorraete", {"medikits": 3, "treibstoff": 4})
        c.setdefault("fundstuecke", [])
        c.setdefault("story_gegenstaende", [])
        c.setdefault("szene", 0)
        c.setdefault("pause", False)
        c.setdefault("kampf", None)
        c.update(aufstieg=None, prueft=False)
        # After a restart of the server, the players continue from the pause.
        if c["phase"] == "bau":
            c["phase"] = "spiel" if c.get("raum") else "lobby"
        if c["phase"] == "spiel":
            c["pause"] = True

    async def close(self):
        self.stop()

    def stop(self):
        for task in [*self.tasks, *self._background, self.stage.task]:
            task.cancel()
        self.store.save(self.c)

    # Basics

    def job(self, coroutine_function, *args, title=""):
        self.jobs.put_nowait((coroutine_function, args, title))

    def spawn(self, coroutine):
        task = asyncio.create_task(coroutine, context=self.context.copy())
        self._background.add(task)
        task.add_done_callback(self._background.discard)
        return task

    async def _work(self):
        while True:
            function, args, title = await self.jobs.get()
            await self.stage.moving.wait()
            self.busy = title or "Der Spielleiter denkt nach"
            self.push()
            try:
                await function(*args)
            except asyncio.CancelledError:
                raise
            except Exception:
                log.exception("job %s failed", function.__name__)
                self.notice = "Da ist etwas schiefgegangen. Versucht es bitte noch einmal."
                if self.c["phase"] == "bau":
                    self.c["phase"] = "spiel" if self.room else "lobby"
            self.busy = None
            self.offer = None
            self.last_action = time.monotonic()
            self.push()

    async def idle(self):
        """Wait until there is no more work. The tests use this function."""
        while self.busy or not self.jobs.empty() or self._background:
            await asyncio.sleep(0.005)

    def push(self):
        """Save the campaign and send the new state. Many changes together make only one message."""
        if not self._dirty:
            self._dirty = True
            asyncio.get_running_loop().call_soon(self._push)

    def _push(self):
        self._dirty = False
        self.store.save(self.c)
        if self.stage.tv:
            self.stage.send_tv("zustand", zustand=self.tv_view())
        for token, queues in self.stage.phones.items():
            if queues:
                self.stage.send_phone(token, "zustand", zustand=self.phone_view(token))

    def note(self, text, known=True):
        text = short(text, 420)
        if text:
            self.c["logbuch"].append({"szene": self.c["szene"], "zeit": time.time(), "text": text, "bekannt": known})
            self.c["gespielt"] = time.time()

    def figure(self, figure_id):
        return self.c["figuren"].get(figure_id)

    @property
    def room(self):
        return self.c["raeume"].get(self.c.get("raum"))

    def crew(self):
        return present(self.c, "spieler", "begleiter")

    def standing(self):
        return [f for f in self.crew() if f["wunden"] < rules.DOWN]

    def hostile(self):
        return [f for f in present(self.c, "npc") if f["haltung"] == "feindlich"]

    def connected(self, figure):
        owner = figure.get("steuert") or figure["id"]
        return any(p["figur"] == owner and self.stage.phones.get(t) for t, p in self.c["spieler"].items())

    @staticmethod
    def _count(figure, what, number=1):
        """Count the deeds of the crew for the awards at the end."""
        if figure and figure["art"] != "npc":
            counts = figure.setdefault("werte", {})
            counts[what] = counts.get(what, 0) + number

    # Speech

    def say(self, speaker, text, kind="erzaehlung"):
        figure = self.figure(speaker) if speaker else None
        name = figure["name"] if figure else speaker[1:] if speaker and speaker.startswith("@") else None
        voice = figure["stimme"] if figure else self.far_voice(name) + "@funk" if name else library.NARRATOR
        line = Line(speaker, name, text, voice, kind)
        if self.paused and kind != "pause":
            line.done.set()
            return line
        return self.stage.say(line)

    def far_voice(self, name):
        """Return the voice of a person that is not in the room, for example on the radio."""
        voices = self.c.setdefault("funkstimmen", {})
        if name.lower() not in voices:
            villain = self.c.get("gegenspieler") or {}
            known = villain.get("stimme") if name.lower() in str(villain.get("name")).lower() else None
            taken = [f["stimme"] for f in self.c["figuren"].values()] + list(voices.values())
            voices[name.lower()] = library.pick_voice(known, taken, self.rng)
        return voices[name.lower()]

    async def tell(self, stream, log_it=True, kind="erzaehlung"):
        """Speak a narration while the rest is still in work. Return the full text."""
        parts = []
        async for speaker, sentence in stream:
            name = speaker[1:] if speaker and speaker.startswith("@") else self.figure(speaker)["name"] if speaker else None
            parts.append(f"{name}: „{sentence}“" if name else sentence)
            self.say(speaker, sentence, kind)
        text = " ".join(parts)
        if log_it:
            self.note(text)
        self.push()
        return text

    def speak(self, text):
        self.say(None, text)
        self.push()

    # Players and characters

    def join(self, token=None):
        """Connect a phone. A known phone gets its old place."""
        players = self.c["spieler"]
        if token not in players:
            if len(players) >= 8:
                raise ValueError("Die Crew ist mit acht Personen voll.")
            token = secrets.token_urlsafe(18)
            players[token] = {"figur": None, "schritt": "beschreiben", "name": "", "fertig": False}
        self.push()
        return token

    def new_figure(self, kind, data, **extra):
        taken = [f["stimme"] for f in self.c["figuren"].values() if f["art"] != "npc" or f.get("wichtig")]
        number = self.c["nummer"] = self.c.get("nummer", 0) + 1
        look = data["aussehen"]
        body = {"droide": "droide", "fels": "tief"}.get(look["art"]), {"klein": "klein", "gross": "riese"}.get(look["statur"])
        tags = [t for t in [*(data.get("stimme") or []), *body] if t and (t != "droide" or look["art"] == "droide")]
        figure = {
            "id": f"{kind[0]}{number}", "nr": number, "art": kind, "name": data["name"], "konzept": data["konzept"],
            "eigenschaften": data.get("eigenschaften", []), "ausruestung": data.get("ausruestung", {}),
            "aussehen": look,
            "stimme": self.c.get("funkstimmen", {}).get(data["name"].lower()) or library.pick_voice(tags, taken, self.rng),
            "beschreibung": data.get("beschreibung", ""), "aufhaenger": [], "erinnerungen": [], "wunden": 0, "tot": False,
            "anwesend": True, "zone": None, "platz": None, **extra,
        }
        self.c["figuren"][figure["id"]] = figure
        return figure

    def unique_name(self, name, own=None):
        names = {f["name"].lower() for f in self.c["figuren"].values() if f["id"] != own}
        if name.lower() not in names:
            return name
        return next(f"{name} {n}" for n in range(2, 99) if f"{name} {n}".lower() not in names)

    async def describe(self, token, text, name=None):
        """Make or change the character of a player."""
        player = self.c["spieler"][token]
        if token in self.creating:
            return
        self.creating.add(token)
        self.push()
        try:
            player["name"] = short(name, 30) or player["name"]
            old = self.figure(player["figur"])
            wish = f"{old['beschreibung']} Änderungswunsch: {text}" if old else text
            data = await self.gm.character(player["name"], wish)
            data["name"] = self.unique_name(data["name"], player["figur"])
            if old:
                hooks, look, voice = old["aufhaenger"], old["aussehen"], old["stimme"]
                old.update({k: data[k] for k in ("name", "konzept", "eigenschaften", "ausruestung", "beschreibung")})
                old.update(aufhaenger=hooks, stimme=voice,
                           aussehen=data["aussehen"] if re.search("ausseh|haar|farb|klei|trag|frisur|gesicht", text, re.I) else look)
            else:
                figure = self.new_figure("spieler", data, anwesend=self.c["phase"] == "lobby")
                player.update(figur=figure["id"], frage=data["frage"], schritt="frage", fragen=1)
        finally:
            self.creating.discard(token)
            self.push()

    async def answer(self, token, text):
        player = self.c["spieler"][token]
        figure = self.figure(player["figur"])
        if token in self.creating or not figure:
            return
        if not text.strip():
            player["schritt"] = "anpassen"
            self.push()
            return
        self.creating.add(token)
        self.push()
        try:
            hook, question = await self.gm.follow_up(figure, player["frage"], text)
            figure["aufhaenger"].append(hook)
            if question and player["fragen"] < 2:
                player.update(frage=question, fragen=2)
            else:
                player["schritt"] = "anpassen"
        finally:
            self.creating.discard(token)
            self.push()

    def adjust(self, token, data):
        """Change the look or the equipment. This is free in the lobby. Later, only found items are available."""
        player = self.c["spieler"][token]
        figure = self.figure(data.get("figur") or player["figur"])
        if not figure or (figure["id"] != player["figur"] and figure.get("steuert") != player["figur"]):
            return
        if "aussehen" in data:
            part, value = str(data["aussehen"].get("teil")), data["aussehen"].get("wert")
            options = library.LOOKS.get("farbe" if part == "farbe2" else part, [])
            if value in options:
                figure["aussehen"][part] = value
        if data.get("zufall"):
            figure["aussehen"] = library.normalize_look({}, self.rng)
        if "gegenstand" in data and not player["fertig"]:
            self._equip(figure, library.make_item(data["gegenstand"], data.get("zusatz")), data.get("platz"))
        if "stimme" in data and data["stimme"] in [v["id"] for v in library.VOICES if not v.get("erzaehler")]:
            figure["stimme"] = data["stimme"]
        if "fund" in data:
            index = data["fund"]
            stash = self.c["fundstuecke"]
            if isinstance(index, int) and 0 <= index < len(stash):
                old = self._equip(figure, stash.pop(index), data.get("platz"))
                if old:
                    stash.append(old)
        self.push()

    def _equip(self, figure, item, place=None):
        if not item:
            return None
        gear = figure["ausruestung"]
        if item["slot"] == "gadget":
            index = 1 if place == 1 else 0
            old, gear["gadgets"][index] = gear["gadgets"][index], item
        else:
            old, gear[item["slot"]] = gear.get(item["slot"]), item
        return old

    async def ready(self, token):
        player = self.c["spieler"][token]
        figure = self.figure(player["figur"])
        if not figure or player["fertig"]:
            return
        player.update(fertig=True, schritt="fertig")
        if self.c["phase"] == "lobby":
            self.speak(f"{figure['name']} ist an Bord.")
        elif self.c["phase"] in ("spiel", "bau"):
            self.job(self._late_join, figure["id"], title=f"{figure['name']} kommt dazu")
        self.push()

    def _late_upgrades(self, figure):
        others = [rules.upgrade_count(f["eigenschaften"]) for f in self.c["figuren"].values()
                  if f["art"] == "spieler" and not f["tot"] and f["id"] != figure["id"]]
        self._give_upgrades(figure, min(others, default=0))

    def _give_upgrades(self, figure, count):
        for i in range(count):
            offers = self.gm.demo.upgrades([figure])["figuren"][0]["vorschlaege"]
            rules.improve(figure["eigenschaften"], offers[i % 3])

    async def _late_join(self, figure_id):
        figure = self.figure(figure_id)
        self._late_upgrades(figure)
        self._enter(figure)
        self._companions()
        self.note(f"{figure['name']} ({figure['konzept']}) stößt zur Crew.")
        self.push()
        await self.tell(self.gm.moment(self.c, f"""{figure['name']} stößt gerade neu zur Crew: {figure['konzept']}. {' '.join(figure['aufhaenger'])}
Führe die Figur in höchstens drei Sätzen in die laufende Szene ein, etwa als blinden Passagier, und verbinde sie mit jemandem aus der Crew.""",
                                       f"Aus dem Schatten tritt {figure['name']}. Ihr seid offenbar nicht allein gereist."))
        await self.stage.silence()

    def _companions(self):
        """A single player gets a companion. The companion stays on the ship if there are more players."""
        players = [f for f in self.c["figuren"].values() if f["art"] == "spieler" and f["anwesend"] and not f["tot"]]
        friend = next((f for f in self.c["figuren"].values() if f["art"] == "begleiter" and not f["tot"]), None)
        if len(players) == 1:
            if not friend:
                data = self.gm.fix_character({
                    "name": self.unique_name("Restwert"), "konzept": "sarkastische Bord-KI im Droidenkörper",
                    "grosse_staerke": "Versteht jede Maschine besser als Menschen", "kleine_staerke_1": "Steckt Treffer weg und führt Buch darüber",
                    "kleine_staerke_2": "Vergisst kein Gesicht und keine Schulden", "schwaeche": "Sagt die Wahrheit immer im falschen Moment",
                    "waffe": "schockstab", "schutz": "panzerweste", "gadget_1": "hackermodul", "gadget_2": "werkzeugkasten",
                    "aussehen": {"art": "droide", "statur": "breit", "kleidung": "overall", "farbe": "senfgelb", "extra": "visier"},
                    "stimme": ["droide", "weiblich"]}, None, "eine sarkastische Bord-KI")
                friend = self.new_figure("begleiter", data, steuert=players[0]["id"])
            friend.update(anwesend=True, steuert=players[0]["id"])
            if self.room:
                self._enter(friend)
        elif friend:
            friend["anwesend"] = False

    # Campaign

    async def start(self, length):
        c = self.c
        c["laenge"] = length if length in LENGTH else "kurz"
        c["statistik"] = {"ab_szene": c["szene"], "kaempfe": 0, "beginn": time.time()}
        c["gefallen"] = []
        for figure in c["figuren"].values():
            figure.pop("werte", None)
        c["phase"] = "bau"
        c["bau_text"] = "Der Spielleiter baut aus euren Figuren eine Geschichte"
        # Remove the players that did not complete a character.
        for token, player in list(c["spieler"].items()):
            if player["figur"] and not player["fertig"]:
                player.update(fertig=True, schritt="fertig")
        self._companions()
        self.push()
        names = [f["name"] for f in present(c, "spieler", "begleiter")]
        self.speak(f"Am Rand der bekannten Welten zündet ein alter Frachter die Triebwerke. Eins davon springt sogar an. An Bord: {_list(names)}.")
        plan = await self.gm.campaign(c, LENGTH[c["laenge"]])
        c.update({k: plan[k] for k in ("titel", "thema", "gegenspieler", "fraktionen", "bedrohung")})
        c["name"] = plan["titel"]
        offset = len(c["wendepunkte"])
        for i, point in enumerate(plan["wendepunkte"]):
            c["wendepunkte"].append({**point, "id": f"w{offset + i + 1}"})
        c["wendepunkte_ab"] = offset
        self.push()
        self.speak(f"Das ist die Geschichte: {c['titel']}.")
        await self._new_scene("Es ist die erste Szene. Sie führt zum ersten Wendepunkt und beginnt mitten im Geschehen.")

    def _budget(self):
        points = [p for p in self.c["wendepunkte"] if p["status"] != "offen"][self.c.get("wendepunkte_ab", 0):]
        return max(1, round(len(self.crew()) * (1.2 + 0.15 * len(points))))

    async def _new_scene(self, hint, plan=None):
        c = self.c
        c["phase"], c["kampf"], c["szene_fertig"] = "bau", None, False
        c["bau_text"] = "Der nächste Ort entsteht"
        self.push()
        if c["bedrohung"]["stand"] >= c["bedrohung"]["segmente"] and not c["bedrohung"].get("da"):
            c["bedrohung"]["da"] = True
            hint += f" Die Bedrohung ist jetzt eingetreten: {c['bedrohung']['name']}. Das prägt diese Szene."
        if c["vorraete"]["treibstoff"] <= 0:
            hint += " Der Frachter hat keinen Treibstoff mehr, deshalb kann die Crew nicht weit weg. Hier lässt sich Treibstoff beschaffen."
        if c.get("aktionen_seit_wendepunkt", 0) >= rules.scene_length(c) * 0.7 and any(p["status"] == "offen" for p in c["wendepunkte"]):
            hint += " Der nächste Wendepunkt passiert in dieser Szene. Baue sie genau dafür."
        budget = self._budget()
        spec = await (plan or self.gm.scene(c, hint, budget))
        c["besiegt"] = False
        c["szene"] += 1
        c["aktionen_in_szene"] = c["alarm_seit"] = 0
        if spec.get("reise") and c["szene"] > 1 and c["vorraete"]["treibstoff"] > 0:
            c["vorraete"]["treibstoff"] -= 1
        known = next((r for r in c["raeume"].values() if r["name"].lower() == str(spec.get("name")).lower()), None)
        room, notes = (known, []) if known else rooms.generate(spec, self.rng)
        room["alarm"] = False
        c["raeume"][room["id"]] = room
        for figure in present(c, "npc"):
            figure["anwesend"] = False
            figure["ort"] = c.get("raum")
        for figure in c["figuren"].values():
            if figure["tot"]:
                figure["anwesend"] = False
        c["raum"] = room["id"]
        c["szenenziel"] = short(spec.get("ziel"), 250)
        for figure in self.crew():
            figure["zone"] = figure["platz"] = None
            if c["szene"] > 1:
                figure["wunden"] = max(0, figure["wunden"] - 1)
        for figure in self.crew():
            self._enter(figure)
        self._people(spec, budget, notes)
        for figure in self._successors():
            hint += f" Neu dabei ist {figure['name']}, {figure['konzept']}. {' '.join(figure['aufhaenger'])} Führe die Figur mit ein."
        c["phase"] = "spiel"
        self.note(f"Neue Szene: {room['name']}. {c['szenenziel']}", known=False)
        self.push()
        await self.stage.wait(0.8)
        await self.tell(self.gm.opening(c, notes, hint))
        await self.stage.silence()

    def _people(self, spec, budget, notes):
        spent = 0
        for entry in spec.get("figuren") or []:
            if not isinstance(entry, dict) or not entry.get("name"):
                continue
            name = short(entry["name"], 30)
            level = entry.get("gefahr") if entry.get("gefahr") in (1, 2, 3) else 1
            attitude = entry.get("haltung") if entry.get("haltung") in ("feindlich", "misstrauisch", "neutral", "freundlich") else "neutral"
            known = next((f for f in self.c["figuren"].values() if f["name"].lower() == name.lower()), None)
            if known and (known["art"] != "npc" or known["tot"]):
                continue
            if attitude in ("feindlich", "misstrauisch"):
                if spent + level > budget and spent:
                    notes.append(f"{name} ist nicht dabei, das wären zu viele Gegner.")
                    continue
                level = min(level, max(1, budget - spent))
                spent += level
            if known:
                known.update(anwesend=True, haltung=attitude, ziel=short(entry.get("ziel"), 150) or known["ziel"], wichtig=True, wunden=max(0, known["wunden"] - 1))
                figure = known
            else:
                figure = self.new_figure("npc", {
                    "name": name, "konzept": short(entry.get("rolle"), 60), "stimme": entry.get("stimme"),
                    "aussehen": library.normalize_look(entry.get("aussehen"), self.rng)},
                    haltung=attitude, gefahr=level, waffe=entry.get("waffe"), ziel=short(entry.get("ziel"), 150), geheimnis=short(entry.get("geheimnis"), 250),
                    wichtig=not re.search(r"\d", name))
            self._place(figure, self.rng.choice(self.room["zonen"][1:] or self.room["zonen"])["id"])

    def _enter(self, figure):
        if self.room and (not figure["zone"] or figure["zone"] not in [z["id"] for z in self.room["zonen"]] or not figure["platz"]):
            figure["anwesend"] = True
            self._place(figure, self.room["zonen"][0]["id"])
        figure["anwesend"] = True

    def _place(self, figure, zone_id):
        """Put a figure on a free cell of a zone."""
        zone = next(z for z in self.room["zonen"] if z["id"] == zone_id)
        used = {tuple(f["platz"]) for f in self.c["figuren"].values()
                if f.get("anwesend") and f["platz"] and f is not figure}
        free = [c for c in zone["zellen"] if tuple(c) not in used] or zone["zellen"]

        def space(cell):
            # More than two cells of space do not make the picture better.
            return min([2.5, *(((cell[0] - x) ** 2 + (cell[1] - z) ** 2 * 0.4) ** 0.5 for x, z in used)])

        figure["zone"], figure["platz"] = zone_id, max(free, key=space)

    # Input of the players

    def hear(self, token, text, figure_id=None):
        """Use a sentence from a phone. Return a short answer for the phone."""
        text = short(text, 500)
        player = self.c["spieler"].get(token)
        if not player or not text:
            return "Das habe ich nicht verstanden."
        self.last_action = time.monotonic()
        self.silent_rounds = 0
        if player["schritt"] == "beschreiben":
            self.spawn(self.describe(token, text))
            return ""
        if player["schritt"] == "frage":
            self.spawn(self.answer(token, text))
            return ""
        if player["schritt"] == "anpassen":
            self.spawn(self.describe(token, text))
            return ""
        figure = self.figure(figure_id) if figure_id else self.figure(player["figur"])
        if not figure or (figure["id"] != player["figur"] and figure.get("steuert") != player["figur"]):
            figure = self.figure(player["figur"])
        if self.c["phase"] != "spiel":
            return "Gleich geht es los."
        if self.c["pause"]:
            return "Das Spiel ist pausiert."
        if self.offer and (self.offer["figur"] == figure["id"] or self.offer["alle"]) and not self.offer["ende"].done():
            if YES.match(text):
                self.offer["ende"].set_result(("ok", None))
            elif NO.match(text):
                self.offer["ende"].set_result(("stopp", None))
            else:
                self.offer["ende"].set_result(("neu", text) if self.offer["figur"] == figure["id"] else ("stopp", None))
            return ""
        blocked = self._blocked(figure)
        if blocked:
            return blocked
        if figure["id"] in self.waiting:
            self.waiting[figure["id"]] = text
            return "Ich habe deine Aktion ersetzt."
        self.waiting[figure["id"]] = text
        self.job(self._action, figure["id"], title=f"{figure['name']} ist dran")
        self.push()
        return ""

    def _blocked(self, figure):
        if figure["tot"]:
            return "Deine Figur ist tot. Deine neue Figur taucht bald auf."
        if not figure["anwesend"]:
            return "Deine Figur ist gerade nicht dabei."
        if figure["wunden"] >= rules.DOWN:
            return "Du liegst am Boden. Jemand muss dir helfen."
        if self.c.get("aufstieg"):
            return "Wählt zuerst eure Verbesserungen."
        fight = self.c["kampf"]
        if fight and fight["zuege"].get(figure["id"], {}).get("haupt", 0) >= 2:
            return "Du hast in dieser Runde schon alles gegeben."
        return ""

    def decide(self, token, yes):
        """Handle the buttons for a pending action."""
        player = self.c["spieler"].get(token)
        if not (self.offer and player and not self.offer["ende"].done()):
            return
        own = self.figure(self.offer["figur"])
        if player["figur"] in (own["id"], own.get("steuert")):
            self.offer["ende"].set_result(("ok" if yes else "stopp", None))
        elif self.offer["alle"] and not yes:
            self.offer["ende"].set_result(("stopp", None))

    def microphone(self, token, active):
        """If a player starts to speak during the confirmation, the TV stops to speak."""
        player = self.c["spieler"].get(token)
        self.last_action = time.monotonic()
        if active and player and self.offer and not self.offer["ende"].done():
            own = self.figure(self.offer["figur"])
            if player["figur"] in (own["id"], own.get("steuert")) or self.offer["alle"]:
                self.offer["hoert"] = time.monotonic()
                self.stage.shut_up("bestaetigung")

    # Actions

    async def _action(self, figure_id):
        figure = self.figure(figure_id)
        text = self.waiting.pop(figure_id, None)
        if not text or self.c["pause"] or self.c["phase"] != "spiel" or self._blocked(figure):
            return
        await self.stage.silence()
        action = await self._agree(figure, text)
        if not action:
            return
        for counter in ("aktionen_in_szene", "aktionen_seit_wendepunkt"):
            self.c[counter] = self.c.get(counter, 0) + 1
        if self.room["alarm"] and not self.c["kampf"] and self.c["aktionen_in_szene"] > self.c.get("alarm_seit", 0) + 3:
            self.room["alarm"] = False
        figure["zuletzt"] = self.c["aktion_nr"] = self.c.get("aktion_nr", 0) + 1
        self.busy = "Der Spielleiter erzählt"
        kind = action["art"]
        if kind in ("frage", "gespraech", "unmoeglich", "unklar"):
            if kind == "gespraech":
                self._count(figure, "geredet")
                if action["zone"] and action["zone"] != figure["zone"] and not self.c["kampf"]:
                    self._place(figure, action["zone"])
                    self.push()
                self.note(f"{figure['name']} sagt: „{action['satz']}“")
            await self.tell(self.gm.talk(self.c, figure, action), log_it=kind in ("gespraech", "unmoeglich"))
            if kind == "gespraech" and self.c["kampf"]:
                self._spend(figure, "neben")
        elif kind == "ortswechsel" and not self.c["kampf"]:
            self.note(f"{figure['name']}: „{action['satz']}“ Die Crew bricht auf.")
            await self._new_scene(f"Die Crew ist aufgebrochen: „{action['satz']}“. Greife auf, wohin sie wollte.")
            return
        else:
            await self._resolve(figure, action)
        await self.stage.silence()
        await self._after_action(figure, action)

    async def _agree(self, figure, text):
        """Repeat what the game master understood. Return the action if nobody stops it."""
        earlier = None
        for _ in range(4):
            spoken = []

            def confirm(kind, sentence):
                if kind not in ("frage", "gespraech", "unmoeglich", "unklar", "absprache") and not spoken:
                    spoken.append(self.say(None, sentence, "bestaetigung"))
                    self._open_offer(figure, sentence, kind == "ortswechsel")

            self.busy = f"{figure['name']}: „{short(text, 90)}“"
            self.offer = None
            self.push()
            action = await self.gm.interpret(self.c, figure, text, earlier, confirm, self.c["mikrofon"] == "offen")
            if action["art"] == "absprache":
                return None
            self._check(figure, action)
            if action["art"] in ("frage", "gespraech", "unmoeglich", "unklar"):
                self.stage.shut_up("bestaetigung")
                self.offer = None
                return action
            confirm(action["art"], action["bestaetigung"])
            if self.c["kampf"]:
                self.offer["aufwand"] = action["aufwand"]
            self.push()
            answer, new_text = await self._objection(spoken[0])
            self.offer = None
            if answer == "ok":
                return action
            self.stage.shut_up("bestaetigung")
            if answer == "stopp":
                self.speak("Alles klar, doch nicht.")
                await self.stage.silence()
                return None
            earlier, text = action, new_text
        return None

    def _open_offer(self, figure, sentence, for_all):
        self.offer = {"figur": figure["id"], "text": sentence, "alle": for_all, "hoert": 0, "aufwand": None,
                      "ende": asyncio.get_running_loop().create_future()}
        self.push()

    async def _objection(self, line):
        """Wait for the end of the sentence and then for an objection."""
        offer = self.offer
        end = offer["ende"]
        spoken = asyncio.ensure_future(line.done.wait())
        await asyncio.wait({end, spoken}, return_when=asyncio.FIRST_COMPLETED)
        spoken.cancel()
        await self.stage.rest(self.objection_time, end)
        while not end.done() and offer["hoert"] and time.monotonic() - offer["hoert"] < 15:
            await asyncio.wait({end}, timeout=0.5)
        return end.result() if end.done() else ("ok", None)

    def _check(self, figure, action):
        """Examine the request of the game master. The engine has the last word."""
        item = action["gegenstand"]
        if item and item.get("kaputt"):
            action.update(art="unmoeglich", grund=f"{item['name']} von {figure['name']} ist kaputt.")
        if action["medikit"]:
            if self.c["vorraete"]["medikits"] <= 0:
                action.update(art="unmoeglich", grund="Die Crew hat kein Medikit mehr.")
            else:
                target = self.figure(action["ziel"])
                action.update(art="ohne_probe", aufwand="haupt", ziel=target["id"] if target and target["art"] != "npc" else figure["id"])
        if action["angriff"] and action["art"] in ("ohne_probe", "suche"):
            action["art"] = "probe"
        target = self.figure(action["ziel"])
        if action["angriff"] and target:
            effects = action["folgen"]["erfolg"]
            if not any(e["typ"] == "schaden" for e in effects):
                effects.insert(0, {"typ": "schaden", "ziel": target["id"], "wert": "1"})
        if action["zone"] and rooms.zone_path(self.room, figure["zone"], action["zone"]) >= 2:
            action["aufwand"] = "haupt"
        if action["art"] in ("probe", "suche") and action["angriff"]:
            action["aufwand"] = "haupt"
        if self.c["kampf"]:
            done = self.c["kampf"]["zuege"].setdefault(figure["id"], {"haupt": 0, "neben": 0})
            if action["aufwand"] == "neben" and done["neben"] >= 1:
                action["aufwand"] = "haupt"
            if action["art"] == "ortswechsel":
                action.update(art="probe", aufwand="haupt", flucht=True)

    def _spend(self, figure, effort):
        fight = self.c["kampf"]
        if fight:
            fight["zuege"].setdefault(figure["id"], {"haupt": 0, "neben": 0})[effort] += 1

    async def _resolve(self, figure, action):
        c = self.c
        fight = c["kampf"]
        report, animation, roll = [], None, None
        if fight:
            second = action["aufwand"] == "haupt" and fight["zuege"][figure["id"]]["haupt"] >= 1
            self._spend(figure, action["aufwand"])
        else:
            second = False
        target = self.figure(action["ziel"])
        if action["art"] in ("probe", "suche"):
            item = action["gegenstand"]
            elite = [(target["name"], True)] if target and target["art"] == "npc" and target.get("gefahr", 1) >= 3 else []
            pool = rules.build_pool(action["lage"], action["eigenschaft"], item["name"] if item else None, action["guenstig"] or None,
                                    second, elite)
            roll = rules.roll_pool(pool, self.rng)
            self._count(figure, "proben")
            self._count(figure, "erfolge", int(roll["erfolg"]))
            visible = bool(fight) or action["angriff"] or (action["wichtig"] and action["art"] != "suche")
            hits, side = ("erfolg" if roll["erfolg"] else "fehlschlag"), roll["neben"]
            report.append(f"{'Erfolg' if roll['erfolg'] else 'Fehlschlag'}{' mit Vorteil' if side == 'vorteil' else ' mit Bedrohung' if side else ''}"
                          f" für {figure['name']}.")
            self.last_roll[figure["id"]] = {**roll, "sichtbar": visible, "eigenschaft": (action["eigenschaft"] or {}).get("text"),
                                            "lage": rules.DIFFICULTY_TEXT[action["lage"]]}
            if visible:
                await self._show_dice(figure, action, roll)
                if action["angriff"]:
                    animation = {"art": library.attack(item), "waffe": item["id"] if item else None, "von": figure["id"],
                                 "nach": action["ziel"], "treffer": roll["erfolg"]}
            effects = list(action["folgen"][hits]) + (list(action["folgen"][side]) if side else [])
            if action["art"] == "suche":
                effects = [e for e in effects if e["typ"] not in ("gegenstand_bekommen", "information")]
                report += self._search(figure, action, roll["erfolg"])
            if action.get("flucht") and roll["erfolg"]:
                report.append("Die Crew entkommt aus dem Gefecht.")
            for effect in effects:
                report += self._effect(effect, figure, action, animation)
        elif action["medikit"]:
            c["vorraete"]["medikits"] -= 1
            target["wunden"] = max(0, target["wunden"] - 2)
            target.pop("sterbend", None)
            self._count(figure, "geheilt")
            report.append(f"{figure['name']} versorgt {target['name']} mit einem Medikit. {target['name']} ist jetzt {rules.wound_text(target)}.")
        elif action["art"] == "ohne_probe":
            report += self._pick_up(figure, action)
        if action["zone"] and (not roll or roll["erfolg"] or not fight):
            if figure["zone"] != action["zone"]:
                self._place(figure, action["zone"])
                zone = next(z for z in self.room["zonen"] if z["id"] == action["zone"])
                report.append(f"{figure['name']} ist jetzt {zone['name']}.")
        if not report:
            report.append(f"{figure['name']} macht das ohne Probleme.")
        if animation:
            await self.stage.show("aktion", **animation)
            await self.stage.wait(0.35)
        self.push()
        self.note(f"{figure['name']}: „{action['satz']}“ " + " ".join(report))
        await self.tell(self.gm.result(c, figure, action, "\n".join(report)))
        if action["angriff"] and target and target["art"] == "npc" and not c["kampf"]:
            self._provoke(target)
            await self._begin_fight(figure, acted=True)
        if action.get("flucht") and roll["erfolg"]:
            await self.stage.silence()
            c["kampf"] = None
            await self._new_scene("Die Crew ist gerade aus einem Gefecht geflohen. Die Verfolger sind nicht vergessen.")

    async def _show_dice(self, figure, action, roll):
        await self.stage.show("wurf", figur=figure["id"], name=figure["name"], lage=rules.DIFFICULTY_TEXT.get(action["lage"], ""),
                              eigenschaft=(action["eigenschaft"] or {}).get("text"), **{k: v for k, v in roll.items() if k != "gruende"})
        self.push()
        await self.stage.wait(DICE_TIME)

    def _search(self, figure, action, success):
        block = next((b for b in self.room["bloecke"] if b["id"] == action["ziel"] and b["behaelter"]), None)
        if not success:
            return [f"{figure['name']} findet nichts Besonderes."]
        if not block:
            block = next((b for b in self.room["bloecke"] if b["behaelter"] and any(i["wichtig"] for i in b["inhalt"])), None) or \
                next((b for b in self.room["bloecke"] if b["behaelter"] and not b["durchsucht"]), None)
        if not block:
            return [f"{figure['name']} findet nur Kleinkram: {self.rng.choice(library.ITEMS['kleinkram'])}."]
        found = rooms.search(self.room, block["id"])
        if not found:
            return [f"{block['name']}: leer."]
        self._count(figure, "gefunden", len(found))
        return [f"{figure['name']} findet hier ({block['name']}): {self._take(item)}." for item in found]

    def _pick_up(self, figure, action):
        """Take things that lie in the open. This needs no roll."""
        names = [e["wert"] for e in action["folgen"]["erfolg"] if e["typ"] == "gegenstand_bekommen"]
        if re.search(r"\b(nehme?|greife?|hole?|schnappe?|stecke?|hebe?|sammle?)\b", action["satz"], re.I):
            names.append(action["satz"])
        report = []
        for item in list(self.room["sichtbar"]):
            if any(item["name"].lower() in name.lower() for name in names):
                self.room["sichtbar"].remove(item)
                if item["wichtig"]:
                    rooms.reveal(self.room, item["name"], None)
                self._count(figure, "gefunden")
                report.append(f"{figure['name']} hat jetzt: {self._take(item)}.")
        return report

    def _take(self, item):
        if item["art"] == "medikit":
            self.c["vorraete"]["medikits"] += 1
        elif item["art"] == "treibstoff":
            self.c["vorraete"]["treibstoff"] += 1
        elif item.get("gegenstand"):
            self.c["fundstuecke"].append(item["gegenstand"])
        elif item["art"] == "story":
            self.c["story_gegenstaende"].append({"name": item["name"], "wichtig": item["wichtig"]})
        return item["name"]

    def _effect(self, effect, figure, action, animation):
        """Apply one building block and describe it for the game master."""
        kind, value = effect["typ"], effect["wert"]
        target = self.figure(effect["ziel"])
        if target and (not target["anwesend"] or target["tot"]):
            target = None
        if kind == "schaden":
            target = target or figure
            amount = 2 if value.strip().startswith("2") else 1
            weapon = action["gegenstand"]
            if action["angriff"] and target["id"] == action["ziel"] and weapon and weapon.get("schaden"):
                amount = max(amount, weapon["schaden"])
            return self._hurt(target, amount, figure)
        if kind == "heilung":
            target = target if target and target["art"] != "npc" else figure
            if not target["wunden"]:
                return []
            target["wunden"] -= 1
            target.pop("sterbend", None)
            self._count(figure, "geheilt")
            return [f"{target['name']} geht es besser und ist jetzt {rules.wound_text(target)}."]
        if kind == "position":
            target = target or figure
            zone = next((z for z in self.room["zonen"] if z["id"] == value), None)
            if not zone or target["zone"] == zone["id"]:
                return []
            self._place(target, zone["id"])
            return [f"{target['name']} ist jetzt {zone['name']}."]
        if kind == "information":
            return [f"{figure['name']} erfährt: {value}"] if value else []
        if kind == "stimmung":
            if not target or target["art"] != "npc" or value not in ("feindlich", "misstrauisch", "neutral", "freundlich"):
                return []
            if target["haltung"] == value:
                return []
            target["haltung"] = value
            return [f"{target['name']} ist jetzt {value}."]
        if kind == "alarm":
            if self.room["alarm"]:
                return ["Der Alarm heult weiter."]
            self.room["alarm"], self.c["alarm_seit"] = True, self.c.get("aktionen_in_szene", 0)
            for guard in present(self.c, "npc"):
                if guard["haltung"] == "misstrauisch":
                    guard["haltung"] = "feindlich"
            return ["Der Alarm geht los."]
        if kind == "gegenstand_bekommen":
            return self._gain(figure, value)
        return self._lose(target if target and target["art"] != "npc" else figure, value, kind == "gegenstand_beschaedigen")

    def _gain(self, figure, name):
        broken = next((i for i in items_of(figure) if i.get("kaputt") and i["name"].lower() in name.lower()), None)
        if broken:
            del broken["kaputt"]
            return [f"{broken['name']} funktioniert wieder."]
        places = [self.room["sichtbar"], *[b["inhalt"] for b in self.room["bloecke"]]]
        for place in places:
            item = next((i for i in place if name and (i["name"].lower() in name.lower() or name.lower() in i["name"].lower())), None)
            if item:
                place.remove(item)
                if item["wichtig"]:
                    rooms.reveal(self.room, item["name"], None)
                return [f"{figure['name']} hat jetzt: {self._take(item)}."]
        # The game master can only add small things that are not in the room.
        if library.find_item(name) or not name:
            return []
        self.c["story_gegenstaende"].append({"name": short(name, 60), "wichtig": False})
        return [f"{figure['name']} hat jetzt: {short(name, 60)}."]

    def _lose(self, figure, name, damage):
        gear = items_of(figure)
        if not gear:
            return []
        item = next((i for i in gear if i["name"].lower() in name.lower() or name.lower() in i["name"].lower()), gear[0])
        if damage:
            item["kaputt"] = True
            return [f"{item['name']} von {figure['name']} ist kaputt."]
        slots = figure["ausruestung"]
        if item["slot"] == "gadget":
            slots["gadgets"] = [None if i is item else i for i in slots["gadgets"]]
        else:
            slots[item["slot"]] = None
        self.room["sichtbar"].append({"nr": secrets.token_hex(3), "name": item["name"], "art": "ausruestung", "gegenstand": item,
                                      "wichtig": False, "platz": "Boden", "block": None, "zelle": figure["platz"]})
        return [f"{figure['name']} verliert: {item['name']}. Es liegt jetzt am Boden."]

    def _hurt(self, target, amount, attacker=None):
        limit = rules.max_wounds(target)
        target["wunden"] = min(limit, target["wunden"] + amount)
        if target["wunden"] < limit:
            return [f"{target['name']} ist getroffen und jetzt {rules.wound_text(target)}."]
        if target["art"] == "npc":
            self._count(attacker, "ausgeschaltet")
            villain = self.c.get("gegenspieler", {}).get("name", "").lower()
            remaining = [p for p in self.c["wendepunkte"] if p["status"] == "offen"]
            if villain and target["name"].lower() in villain and len(remaining) > 1:
                target.update(anwesend=False, wunden=limit - 1)
                return [f"{target['name']} ist schwer getroffen, entkommt aber im letzten Moment."]
            target["tot"] = True
            return [f"{target['name']} ist ausgeschaltet."]
        target["sterbend"] = 2
        self._count(target, "am_boden")
        return [f"{target['name']} geht schwer getroffen zu Boden und braucht schnell Hilfe."]

    # Combat

    def _provoke(self, target):
        target["haltung"] = "feindlich"
        family = re.sub(r"\W*\d+$", "", target["name"]).lower()
        for other in present(self.c, "npc"):
            if other["haltung"] == "misstrauisch" or re.sub(r"\W*\d+$", "", other["name"]).lower() == family:
                other["haltung"] = "feindlich"

    async def _begin_fight(self, starter, acted=False):
        if self.c["kampf"] or not self.hostile():
            return
        self.c["kampf"] = {"runde": 1, "zuege": {}, "gegner_dran": [], "gemahnt": []}
        for figure in self.crew():
            self.c["kampf"]["zuege"][figure["id"]] = {"haupt": 0, "neben": 0}
        if acted and starter:
            self._spend(starter, "haupt")
        self.note("Ein Gefecht bricht aus.")
        statistics = self.c.setdefault("statistik", {})
        statistics["kaempfe"] = statistics.get("kaempfe", 0) + 1
        self.stage.send_tv("ton", name="kampf")
        self.push()

    def _open_turns(self):
        fight = self.c["kampf"]
        return [f for f in self.standing() if fight["zuege"].setdefault(f["id"], {"haupt": 0, "neben": 0})["haupt"] == 0]

    def _groups(self):
        """Enemies with the same name act together."""
        groups = {}
        for enemy in self.hostile():
            groups.setdefault(re.sub(r"\W*\d+$", "", enemy["name"]), []).append(enemy)
        return [members[i:i + 3] for members in groups.values() for i in range(0, len(members), 3)]

    async def _after_action(self, figure, action):
        """Start or continue a fight, start the enemies and examine the story."""
        c = self.c
        if c["phase"] != "spiel":
            return
        if not c["kampf"] and self.hostile() and self.standing():
            await self._begin_fight(figure, acted=action["aufwand"] == "haupt")
        if c["kampf"]:
            await self._fight_on(action["aufwand"] == "haupt" and action["art"] in ("probe", "suche", "ohne_probe"))
        elif c["aktionen_in_szene"] % 2 == 0 or action["angriff"]:
            self._examine_story()
        if not c["kampf"]:
            await self._wake_the_quiet(figure)

    async def _fight_on(self, main_action):
        c = self.c
        if not self.hostile():
            await self._end_fight()
            return
        fight = c["kampf"]
        groups = self._groups()
        left = self._open_turns()
        crew = len(self.standing())
        if main_action and crew:
            done = crew - len(left)
            due = max(0, round(done * len(groups) / crew) - len(fight["gegner_dran"]))
            for group in [g for g in groups if g[0]["id"] not in fight["gegner_dran"]][:due]:
                await self._enemy_turn(group)
        if self.paused:
            return
        if self.standing() and self.hostile() and not self._open_turns():
            for group in [g for g in self._groups() if g[0]["id"] not in fight["gegner_dran"]]:
                await self._enemy_turn(group)
            if self.paused:
                return
            await self._next_round()
        if not self.standing():
            await self._defeat()
        elif not self.hostile():
            await self._end_fight()
        self.push()

    async def _enemy_turn(self, group):
        fight = self.c["kampf"]
        group = [e for e in group if not e["tot"] and e["anwesend"]]
        targets = self.standing()
        if not group or not targets or self.paused:
            return
        fight["gegner_dran"].append(group[0]["id"])
        leader = max(group, key=lambda e: e.get("gefahr", 1))
        self.busy = f"{leader['name']} greift an" if len(group) == 1 else "Die Gegner greifen an"
        zones = {z["id"]: z for z in self.room["zonen"]}
        # Enemies prefer near targets and targets without cover.
        target = min(targets, key=lambda f: (rooms.zone_path(self.room, leader["zone"], f["zone"]) + zones[f["zone"]]["deckung"]
                                             + self.rng.random() * 2))
        if len(self.hostile()) == 1 and leader["wunden"] and leader.get("gefahr", 1) < 3 and self.rng.random() < 0.4:
            leader["anwesend"] = False
            report = [f"{leader['name']} gibt auf und flieht."]
        else:
            pool = rules.enemy_pool(leader, target, zones[target["zone"]]["deckung"])
            pool["gut"] += len(group) - 1
            if len(group) > 1:
                pool["gruende"].append({"grund": "Gemeinsamer Angriff", "gut": len(group) - 1})
            roll = rules.roll_pool(pool, self.rng)
            await self.stage.show("wurf", figur=leader["id"], name=leader["name"], gegner=True, lage=f"gegen {target['name']}", eigenschaft=None,
                                  **{k: v for k, v in roll.items() if k != "gruende"})
            self.push()
            await self.stage.wait(DICE_TIME)
            who = leader["name"] if len(group) == 1 else _list([e["name"] for e in group])
            weapon = library.weapon(leader.get("waffe"))
            kind = library.attack(weapon)
            if kind == "schlag" and leader["zone"] != target["zone"]:
                self._place(leader, target["zone"])
                self.push()
            report = [f"{who} {'greift' if len(group) == 1 else 'greifen'} {target['name']} an, "
                      + (f"im Nahkampf ({weapon['name'] if weapon else 'mit den Fäusten'})." if kind == "schlag" else
                         f"ein {'Schuss' if kind == 'schuss' else 'Wurf'} ({weapon['name']}).")]
            if roll["erfolg"]:
                report += self._hurt(target, 2 if leader.get("gefahr", 1) >= 3 or (leader.get("gefahr") == 2 and roll["neben"] == "vorteil") else 1)
            else:
                report.append("Der Angriff geht daneben.")
            if roll["neben"] == "vorteil":
                cover = [z for z in zones[leader["zone"]]["nachbarn"] if zones[z]["deckung"]]
                if cover and not zones[leader["zone"]]["deckung"]:
                    self._place(leader, cover[0])
                    report.append(f"{leader['name']} geht in Deckung und ist jetzt {zones[cover[0]]['name']}.")
            elif roll["neben"] == "bedrohung":
                report.append(f"{leader['name']} gerät dabei kurz aus dem Tritt.")
            await self.stage.show("aktion", art=kind, waffe=(weapon or {}).get("id"), von=leader["id"], nach=target["id"], treffer=roll["erfolg"])
            await self.stage.wait(0.35)
        self.push()
        self.note(" ".join(report))
        await self.tell(self.gm.enemies(self.c, "\n".join(report)))
        await self.stage.silence()

    async def _next_round(self):
        fight = self.c["kampf"]
        for figure in self.crew():
            if figure["wunden"] >= rules.DOWN:
                figure["sterbend"] = figure.get("sterbend", 2) - 1
                if figure["sterbend"] <= 0:
                    await self._death(figure)
        fight.update(runde=fight["runde"] + 1, gegner_dran=[], gemahnt=[],
                     zuege={f["id"]: {"haupt": 0, "neben": 0} for f in self.crew()})
        self.push()

    async def _end_fight(self):
        self.c["kampf"] = None
        for figure in self.crew():
            figure.pop("sterbend", None)
            figure["wunden"] = min(figure["wunden"], rules.DOWN - 1)
        self.note("Das Gefecht ist vorbei.")
        self.stage.send_tv("ton", name="ruhe")
        self.push()
        self.speak(self.rng.choice(["Dann ist es plötzlich still.", "Vorbei. Wer noch steht, darf sich beglückwünschen.", "Stille. Nur das Licht summt noch, als wäre nichts gewesen."]))
        await self.stage.silence()
        self._examine_story()

    async def _defeat(self):
        """A defeat does not end the game, but it has a price."""
        c = self.c
        c["kampf"] = None
        c["bedrohung"]["stand"] = min(c["bedrohung"]["segmente"], c["bedrohung"]["stand"] + 1)
        price = []
        if c["vorraete"]["medikits"]:
            c["vorraete"]["medikits"] -= 1
            price.append("ein Medikit")
        if c["fundstuecke"]:
            price.append(c["fundstuecke"].pop()["name"])
        elif c["vorraete"]["treibstoff"]:
            c["vorraete"]["treibstoff"] -= 1
            price.append("eine Treibstoffzelle")
        for figure in self.crew():
            figure["wunden"] = rules.DOWN // 2
            figure.pop("sterbend", None)
        c["besiegt"] = True
        lost = f" Verloren: {_list(price)}." if price else ""
        self.note(f"Die ganze Crew ist besiegt.{lost}")
        self.push()
        await self.tell(self.gm.moment(c, f"Die ganze Crew ist im Gefecht zu Boden gegangen.{lost} Erzähle in drei Sätzen, wie alles schwarz wird. Niemand stirbt, aber es hat Folgen.",
                                       f"Einer nach dem anderen geht zu Boden, und dann wird alles schwarz.{lost}"))
        await self.stage.silence()
        await self._new_scene("Die Crew wurde besiegt und kommt an einem Ort zu sich, den sie sich nicht ausgesucht hat, etwa in einer Zelle. "
                              "Die Niederlage hat Folgen, etwa Schulden oder ein Kopfgeld. Es gibt einen Ausweg.")

    # Death

    async def _death(self, figure):
        c = self.c
        figure.update(tot=True, sterbend=0)
        for item in items_of(figure):
            if self.rng.random() < 0.6 and not item.get("kaputt"):
                c["fundstuecke"].append(item)
        self.note(f"{figure['name']} stirbt.")
        c.setdefault("gefallen", []).append(figure["id"])
        self.push()
        await self.tell(self.gm.moment(c, f"{figure['name']} stirbt gerade. Erzähle diesen Moment in drei würdigen Sätzen.",
                                       f"{figure['name']} atmet ein letztes Mal aus. Dann ist es still. Die Crew hat jemanden verloren."))
        await self.stage.silence()
        if figure["art"] == "spieler":
            c.setdefault("nachfolger", {})[figure["id"]] = None
            self.spawn(self._make_successor(figure))

    async def _make_successor(self, dead):
        data = await self.gm.successor(self.c, dead)
        data["name"] = self.unique_name(data["name"])
        figure = self.new_figure("spieler", data, anwesend=False)
        # The engine examines the penalty: fewer upgrades and always one burden.
        self._give_upgrades(figure, rules.upgrades_after_death(rules.upgrade_count(dead["eigenschaften"])))
        figure["aufhaenger"] = [data["twist"], f"Last: {data['last']}"]
        for player in self.c["spieler"].values():
            if player["figur"] == dead["id"]:
                player["figur"] = figure["id"]
        self.c["nachfolger"][dead["id"]] = figure["id"]
        self.push()
        if not self.c["kampf"] and self.c["phase"] == "spiel":
            self.job(self._introduce, title=f"{figure['name']} taucht auf")

    def _successors(self):
        """Bring the successors that are ready into the scene. Return their figures."""
        ready = []
        for dead, new in list((self.c.get("nachfolger") or {}).items()):
            if new:
                figure = self.figure(new)
                self._enter(figure)
                ready.append(figure)
                del self.c["nachfolger"][dead]
        if ready:
            self._companions()
        return ready

    async def _introduce(self):
        if self.c["kampf"] or self.c["phase"] != "spiel":
            return
        for figure in self._successors():
            self.note(f"{figure['name']} ({figure['konzept']}) taucht auf. {' '.join(figure['aufhaenger'])}")
            self.push()
            await self.tell(self.gm.moment(self.c, f"{figure['name']} taucht jetzt in der Szene auf. {' '.join(figure['aufhaenger'])} "
                                           "Führe die Figur in drei Sätzen ein. Verrate den Twist nur zur Hälfte.",
                                           f"In der Tür steht {figure['name']}. {figure['aufhaenger'][0]}"))
            await self.stage.silence()

    # Story

    def _examine_story(self):
        if not self.c.get("prueft"):
            self.c["prueft"] = True
            self.spawn(self._aftermath(self.c["szene"]))

    async def _aftermath(self, scene):
        try:
            data = await self.gm.aftermath(self.c)
        except Exception:
            log.exception("the examination of the story failed")
            return
        finally:
            self.c["prueft"] = False
        if scene == self.c["szene"] and self.c["phase"] == "spiel":
            self.job(self._use_aftermath, data, scene, title="Die Geschichte geht weiter")

    async def _use_aftermath(self, data, scene):
        c = self.c
        if scene != c["szene"] or c["phase"] != "spiel":
            return
        for memory in data.get("erinnerungen") or []:
            figure = self.figure(memory.get("figur"))
            if figure and figure["art"] == "npc" and memory.get("text"):
                figure["erinnerungen"] = (figure["erinnerungen"] + [short(memory["text"], 160)])[-8:]
        for entry in data.get("ruf") or []:
            for faction in c["fraktionen"]:
                if faction["name"] == entry.get("fraktion") and entry.get("ruf") in ("feindlich", "schlecht", "neutral", "gut"):
                    faction["ruf"] = entry["ruf"]
        points = [p for p in c["wendepunkte"] if p["status"] == "offen"]
        if data.get("neuer_plan") and points:
            points[0]["text"] = short(data["neuer_plan"], 300)
        if c["kampf"]:
            return
        if not points or data.get("wendepunkt") not in ("erreicht", "verworfen"):
            await self._pace(data.get("szene"), points)
            return
        point = points[0]
        point["status"] = data["wendepunkt"]
        c["zuspitzung"] = 0
        if point["status"] == "verworfen":
            c["bedrohung"]["stand"] = min(c["bedrohung"]["segmente"], c["bedrohung"]["stand"] + 1)
            self.note(f"Der Plan hat sich geändert: {point['titel']} findet nicht mehr statt.", known=False)
            if len(points) == 1:
                # The final always happens.
                point.update(status="offen", text=short(f"Das Finale kommt anders als geplant: {point['text']}", 300))
            return
        c["aktionen_seit_wendepunkt"] = 0
        self.note(f"Wendepunkt erreicht: {point['titel']}.")
        if len(points) == 1:
            await self._finale()
            return
        await self._level_up(point)

    async def _pace(self, state, points):
        """Make sure that the story moves on when a scene has no open question."""
        c, length = self.c, rules.scene_length(self.c)
        since = c.get("aktionen_seit_wendepunkt", 0)
        if state == "aufbruch" or (state == "fertig" and c["szene_fertig"] and c["aktionen_in_szene"] >= c["szene_fertig"] + length // 2):
            await self._new_scene("An diesem Ort ist alles entschieden und die Crew bricht auf. Greife auf, wohin sie will.")
        elif state == "fertig" and not c["szene_fertig"]:
            c["szene_fertig"] = max(1, c["aktionen_in_szene"])
            self.push()
            await self.tell(self.gm.moment(c, "Hier ist alles Wichtige entschieden. Zeige in ein bis zwei kurzen Sätzen, was die Crew jetzt weiterzieht, "
                                           "und lass offen, ob sie noch etwas erledigen will.", "Hier ist alles gesagt. Der Frachter wartet, und die Liegegebühr läuft.", max_tokens=150))
            await self.stage.silence()
        elif state == "weiter" and points and since >= length * 1.5 and not c.get("zuspitzung"):
            c["zuspitzung"] = since
            await self.tell(self.gm.moment(c, f"Der Wendepunkt bricht jetzt über die Crew herein: {points[0]['titel']}: {points[0]['text']} Erzähle in drei kurzen Sätzen, "
                                           "wie er genau hier beginnt, und ende mit etwas, das sofort eine Reaktion verlangt.",
                                           f"Und dann passiert es: {points[0]['titel']}."))
            await self.stage.silence()

    async def _level_up(self, point):
        c = self.c
        self.stage.send_tv("ton", name="wendepunkt")
        self.speak(f"Ein Wendepunkt: {point['titel']}. Ihr habt daraus gelernt, ob ihr wolltet oder nicht.")
        plan = asyncio.ensure_future(self.gm.scene(c, f"Die Crew hat gerade geschafft: {point['titel']}. Führe zum nächsten Wendepunkt.", self._budget()))
        try:
            c["aufstieg"] = await self.gm.upgrades(c)
            self.busy = "Sucht euch auf dem Handy eine Verbesserung aus"
            self.push()
            limit = time.monotonic() + 120 * self.stage.speed
            while c["aufstieg"] and time.monotonic() < limit:
                await asyncio.sleep(0.2 * self.stage.speed)
            for figure_id in list(c["aufstieg"] or {}):
                self._improve(figure_id, 0)
            c["aufstieg"] = None
        except BaseException:
            plan.cancel()
            raise
        self.push()
        await self.stage.silence()
        await self._new_scene(f"Die Crew hat gerade geschafft: {point['titel']}. Führe zum nächsten Wendepunkt.", plan)

    def choose(self, token, figure_id, index):
        player = self.c["spieler"].get(token)
        figure = self.figure(figure_id)
        if player and figure and player["figur"] in (figure["id"], figure.get("steuert")):
            self._improve(figure_id, index)

    def _improve(self, figure_id, index):
        offers = (self.c.get("aufstieg") or {}).pop(figure_id, None)
        if offers:
            rules.improve(self.figure(figure_id)["eigenschaften"], offers[index if index in range(len(offers)) else 0])
            self.push()

    async def _finale(self):
        c = self.c
        self.busy = "Das Finale"
        self.stage.send_tv("ton", name="wendepunkt")
        await self.tell(self.gm.moment(c, "Das war das Finale. Erzähle in sechs bis acht Sätzen, wie die Geschichte ausgeht: was aus dem Gegenspieler wird, "
                                       "was jede Figur der Crew getan hat und wohin der Frachter fliegt.",
                                       "Der Staub legt sich, und der Frachter hebt ab. Am Rand der bekannten Welten erzählt man sich noch lange von dieser Crew.",
                                       max_tokens=700))
        await self.stage.silence()
        c["phase"] = "ende"
        self.push()

    def new_story(self, length):
        """The same crew starts a new story."""
        for figure in self.crew():
            figure["wunden"] = 0
        self.job(self.start, length, title="Eine neue Geschichte beginnt")

    # Pause and quiet players

    @property
    def paused(self):
        """True if the crew takes a break. If the game only stands still, the current job continues later."""
        return self.c["pause"] and self.stage.moving.is_set()

    async def pause(self):
        """Stop at once, also in the middle of a sentence. In a quiet moment, the crew hears a cliffhanger."""
        if self.c["pause"] or self.c["phase"] != "spiel":
            return
        if self.stage.tv and (self.busy or self.jobs.qsize() or self.stage.open_lines):
            self._stand_still()
        else:
            self._take_break()

    def _stand_still(self):
        self.stage.moving.clear()
        self.c["pause"] = self.c["phase"] == "spiel"
        self.push()

    def _take_break(self):
        self.c["pause"] = True
        self._drop()
        self.note("Die Crew macht eine Pause.", known=False)
        if self.stage.tv:
            self.job(self._cliffhanger, title="Pause")
        self.push()

    def _drop(self):
        """Forget all that did not happen yet."""
        self.waiting.clear()
        if self.offer and not self.offer["ende"].done():
            self.offer["ende"].set_result(("stopp", None))
        self.stage.shut_up()

    def hide(self, hidden):
        """The TV page went to the background or came back.

        In the background, the game stands still in the middle of a sentence. After the return, it waits until somebody continues.
        If a second TV page is open, the game does not stop.
        """
        if hidden and len(self.stage.tv) > 1:
            return
        self.hidden = hidden
        if not hidden:
            if not self.c["pause"]:
                self.stage.moving.set()
        elif not self.c["pause"]:
            self._stand_still()
        self.push()

    def tv_changed(self):
        """A TV page connected or closed. It does not know the open sentences, so the game forgets them."""
        self.hidden = False
        if not self.stage.moving.is_set():
            self._drop()
            self.stage.moving.set()
        self.push()

    async def _cliffhanger(self):
        if not self.c["pause"] or self.continues:
            return
        self.ending = asyncio.create_task(self.tell(self.gm.moment(
            self.c, "Die Gruppe macht jetzt eine Pause. Sprich einen einzigen spannenden Satz als Cliffhanger, passend zur Stelle.",
            "Genau in diesem Moment knackt es im Funkgerät. Aber das hört ihr erst beim nächsten Mal.", max_tokens=100), log_it=False, kind="pause"))
        await asyncio.wait({self.ending})
        await self.stage.silence()

    async def resume(self):
        c = self.c
        if not c["pause"] or self.continues:
            return
        gap, still = time.time() - c["gespielt"], not self.stage.moving.is_set()
        if still and (self.busy or self.jobs.qsize() or self.stage.open_lines) and gap < 12 * 3600:
            # The game stopped in the middle of a sentence. It continues there.
            c["pause"] = False
            self.last_action = time.monotonic()
            self.stage.moving.set()
            self.push()
            return
        if still:
            self._drop()
            self.stage.moving.set()
        self.continues = True
        if self.ending:
            # Nobody has to listen to the end of the cliffhanger.
            self.ending.cancel()
            self.stage.shut_up("pause")
        self.job(self._resume, gap, title="Es geht weiter")

    async def _resume(self, gap):
        c = self.c
        c["pause"] = self.continues = False
        self.stage.shut_up()
        missing = [f for f in present(c, "spieler") if not self.connected(f)]
        back = [f for f in c["figuren"].values() if f["art"] == "spieler" and not f["anwesend"] and not f["tot"] and f.get("weg") and self.connected(f)]
        if gap > 12 * 3600:
            facts = [e["text"] for e in c["logbuch"] if e["bekannt"]][-40:]
            await self.tell(self.gm.moment(c, "Erzähle in vier bis sechs Sätzen, was bisher geschah. Nenne nur, was die Spieler schon wissen:\n" + "\n".join(facts),
                                           "Was bisher geschah: " + " ".join(facts[-3:]), max_tokens=500), log_it=False)
        else:
            self.speak("Weiter geht es, genau an derselben Stelle.")
        for figure in back:
            await self._return(figure)
        if missing and len(missing) < len(present(c, "spieler")):
            for figure in missing:
                await self._leave(figure)
        self.push()
        await self.stage.silence()
        if c["kampf"]:
            await self._fight_on(False)

    def away(self, token, gone):
        """A player leaves or comes back."""
        figure = self.figure(self.c["spieler"][token]["figur"])
        if figure and not figure["tot"] and figure["anwesend"] == gone and self.c["phase"] == "spiel" and not self.c["pause"]:
            self.job(self._leave if gone else self._return, figure, title=figure["name"])

    async def _leave(self, figure):
        self.note(f"{figure['name']} verschwindet vorübergehend.")
        await self.tell(self.gm.moment(self.c, f"{figure['name']} muss aus der Szene, weil die Person am Tisch fehlt. Erzähle in ein bis zwei Sätzen einen Grund "
                                       "innerhalb der Geschichte. Die Figur kann später zurückkommen.",
                                       f"{figure['name']} bekommt eine Nachricht, flucht leise und ist im nächsten Moment verschwunden.", max_tokens=200))
        figure.update(anwesend=False, weg=True)
        if self.c["kampf"]:
            self.c["kampf"]["zuege"].pop(figure["id"], None)
        self._companions()
        self.push()

    async def _return(self, figure):
        figure.pop("weg", None)
        figure["zone"] = None
        self._enter(figure)
        self._companions()
        self.note(f"{figure['name']} ist zurück.")
        self.push()
        await self.tell(self.gm.moment(self.c, f"{figure['name']} ist zurück. Erzähle in ein bis zwei Sätzen, wie die Figur wieder auftaucht. Der Grund für das "
                                       "Verschwinden kann ein Aufhänger sein.", f"Und dann steht {figure['name']} wieder da, als wäre nichts gewesen.", max_tokens=200))

    async def _wake_the_quiet(self, active):
        """If a player did nothing for a long time, the story asks for a reaction."""
        players = [f for f in present(self.c, "spieler") if f["wunden"] < rules.DOWN and self.connected(f)]
        if len(players) < 2:
            return
        now = self.c.get("aktion_nr", 0)
        quiet = min(players, key=lambda f: f.get("zuletzt", 0))
        if quiet is not active and now - max(quiet.get("zuletzt", 0), quiet.get("gerufen", 0)) >= 2 * len(players) + 1:
            quiet["gerufen"] = now
            await self._provoke_player(quiet)

    async def _provoke_player(self, figure):
        await self.tell(self.gm.moment(self.c, f"{figure['name']} hat lange nichts getan. Bring genau diese Figur in höchstens zwei Sätzen in eine Lage, in der sie "
                                       "eigentlich reagieren muss. Entscheide nichts für sie.",
                                       f"Plötzlich schauen alle zu {figure['name']}. Was tust du?", good=False, max_tokens=200))
        await self.stage.silence()

    async def _watch(self):
        """Look each second if the group hesitates or if the TV is gone."""
        while True:
            await asyncio.sleep(1)
            c = self.c
            if c["phase"] != "spiel" or c["pause"] or not self.stage.moving.is_set():
                self.last_action = time.monotonic()
                self.tv_left = None
                continue
            if not self.stage.tv:
                self.tv_left = self.tv_left or time.monotonic()
                if time.monotonic() - self.tv_left > 60 and not self.busy:
                    self._take_break()
                continue
            self.tv_left = None
            if self.busy or self.jobs.qsize() or c.get("aufstieg"):
                self.last_action = time.monotonic()
                continue
            silence = time.monotonic() - self.last_action
            if silence > (config.HESITATION_FIGHT if c["kampf"] else config.HESITATION_EXPLORE):
                self.last_action = time.monotonic()
                self.job(self._hesitation, title="")

    async def _hesitation(self):
        c = self.c
        self.silent_rounds += 1
        if self.silent_rounds > 4:
            self.silent_rounds = 0
            self._take_break()
            return
        if c["kampf"]:
            waiting = self._open_turns()
            if not waiting:
                await self._fight_on(True)
                return
            figure = min(waiting, key=lambda f: (f["id"] in c["kampf"]["gemahnt"], f.get("zuletzt", 0)))
            if figure["id"] in c["kampf"]["gemahnt"]:
                self.note(f"{figure['name']} zögert zu lange.")
                self.speak(f"{figure['name']} zögert einen Moment zu lange.")
                self._spend(figure, "haupt")
                await self.stage.silence()
                await self._fight_on(True)
            else:
                c["kampf"]["gemahnt"].append(figure["id"])
                self.speak(self.rng.choice([f"{figure['name']}, du bist dran.", f"Was macht {figure['name']}?", f"{figure['name']}, jetzt wäre ein guter Moment."]))
                await self.stage.silence()
            return
        if self.hostile():
            await self._begin_fight(None)
            await self._fight_on(False)
            for group in self._groups()[:1]:
                await self._enemy_turn(group)
            await self._fight_on(False)
            return
        if c.get("szene_fertig"):
            await self._new_scene("An diesem Ort gibt es nichts mehr zu tun. Die Crew zieht weiter.")
            return
        players = [f for f in present(c, "spieler") if f["wunden"] < rules.DOWN]
        if players and self.silent_rounds == 1:
            await self._provoke_player(min(players, key=lambda f: f.get("zuletzt", 0)))
        else:
            self.note("Niemand reagiert.")
            await self.tell(self.gm.moment(c, "Niemand aus der Crew reagiert. Das Schweigen zählt als Reaktion. Erzähle in zwei Sätzen, was die anderen Figuren "
                                           "deshalb tun, ohne Schaden für die Crew.", "Ihr schweigt. Um euch herum geht das Leben weiter, vorerst auch eures.", max_tokens=200))
            await self.stage.silence()

    def go_on(self):
        """Handle the button for the next scene."""
        if self.c["phase"] == "spiel" and not self.c["pause"] and not self.c["kampf"] and not self.busy:
            self.job(self._new_scene, "Die Crew zieht weiter. Führe sie näher an den nächsten Wendepunkt.", title="Der nächste Ort entsteht")

    def pass_turn(self, token, figure_id):
        """Handle the button that ends a turn in a fight."""
        figure = self.figure(figure_id or self.c["spieler"][token]["figur"])
        if self.c["kampf"] and figure in self._open_turns() and not self.c["pause"]:
            self.job(self._pass, figure, title=f"{figure['name']} wartet ab")

    async def _pass(self, figure):
        if self.c["kampf"] and figure in self._open_turns():
            self._spend(figure, "haupt")
            await self._fight_on(True)

    # Views

    def _public_figure(self, f):
        gear = f.get("ausruestung") or {}
        weapon = (gear.get("waffe") or {}).get("id")
        if f["art"] == "npc" and f.get("haltung") in ("feindlich", "misstrauisch") and library.weapon(f.get("waffe")):
            weapon = f["waffe"]
        view = {"id": f["id"], "art": f["art"], "name": f["name"], "konzept": f["konzept"], "aussehen": f["aussehen"], "waffe": weapon,
                "zone": f["zone"], "platz": f["platz"], "liegt": f["tot"] or f["wunden"] >= rules.max_wounds(f), "tot": f["tot"],
                "feind": f.get("haltung") == "feindlich"}
        if f["art"] != "npc":
            view.update(wunden=f["wunden"], zustand="tot" if f["tot"] else rules.wound_text(f), verbunden=self.connected(f), weg=not f["anwesend"])
        return view

    def _fight_view(self):
        fight = self.c["kampf"]
        if not fight:
            return None
        return {"runde": fight["runde"], "offen": [f["id"] for f in self._open_turns()], "zuege": fight["zuege"]}

    def tv_view(self):
        c, room = self.c, self.room
        shown = [f for f in c["figuren"].values() if (f["anwesend"] and f["art"] == "npc") or (f["art"] != "npc" and (not f["tot"] or f["anwesend"]))]
        points = c["wendepunkte"][c.get("wendepunkte_ab", 0):]
        view = {
            "phase": c["phase"], "titel": c.get("titel"), "thema": c.get("thema"), "code": c["code"], "pause": c["pause"], "denkt": self.busy,
            "angehalten": not self.stage.moving.is_set(), "bau_text": c.get("bau_text"), "hinweis": self.notice, "mikrofon": c["mikrofon"],
            "spieler": [{"name": (self.figure(p["figur"]) or {}).get("name") or p["name"] or "Neue Person", "figur": p["figur"], "schritt": p["schritt"],
                         "fertig": p["fertig"], "verbunden": bool(self.stage.phones.get(t)), "arbeitet": t in self.creating}
                        for t, p in c["spieler"].items()],
            "figuren": [self._public_figure(f) for f in shown],
            "kampf": self._fight_view(), "vorraete": c["vorraete"], "szene": c["szene"], "szene_fertig": bool(c.get("szene_fertig")),
            "fortschritt": [sum(p["status"] != "offen" for p in points), len(points)],
            "aufstieg": list((c.get("aufstieg") or {}).keys()),
            "angebot": {"figur": self.offer["figur"], "text": self.offer["text"], "aufwand": self.offer["aufwand"]} if self.offer else None,
            "stimmen": self.speech.voices, "ohren": self.speech.ears, "kopf": self.gm.brains.status(), "raum": None,
        }
        if room:
            view["raum"] = {k: room.get(k, "") for k in ("id", "ort", "name", "breite", "tiefe", "stil", "aussen", "kulisse", "wetter", "licht", "schild",
                                                         "tueren", "alarm")}
            view["raum"]["bloecke"] = [{k: b[k] for k in ("id", "typ", "name", "x", "z", "b", "t", "h", "dreh", "durchsucht")} for b in room["bloecke"]]
            view["raum"]["zonen"] = [{k: z[k] for k in ("id", "name", "deckung", "x", "z", "zellen")} for z in room["zonen"]]
        if c["phase"] == "ende":
            view["ende"] = self._end_view()
        self.notice = ""
        return view

    def _end_view(self):
        c, statistics = self.c, self.c.get("statistik") or {}
        dead = [c["figuren"][i] for i in c.get("gefallen") or [] if i in c["figuren"]]
        return {"auszeichnungen": rules.awards(self.crew()), "szenen": c["szene"] - statistics.get("ab_szene", 0), "kaempfe": statistics.get("kaempfe", 0),
                "gefallen": [{k: f[k] for k in ("id", "name", "konzept", "aussehen")} for f in dead]}

    def _around(self):
        """List what everybody can see in the room. The phone makes ideas from this list."""
        room = self.room
        if not room or self.c["phase"] != "spiel":
            return None
        names = {}
        for block in room["bloecke"]:
            names[block["name"]] = names.get(block["name"], True) and bool(block["durchsucht"])
        return {"personen": [{"id": f["id"], "name": f["name"], "konzept": f["konzept"], "aussehen": f["aussehen"], "feind": f["haltung"] == "feindlich"}
                             for f in present(self.c, "npc")],
                "dinge": [{"name": name, "durchsucht": done} for name, done in names.items()][:14],
                "sichtbar": [i["name"] for i in room["sichtbar"]][:6],
                "zonen": [{"name": z["name"], "deckung": bool(z["deckung"])} for z in room["zonen"]]}

    def phone_view(self, token):
        c = self.c
        player = c["spieler"].get(token)
        if not player:
            return {"phase": "weg"}
        own = [f for f in c["figuren"].values() if f["id"] == player["figur"] or (f.get("steuert") == player["figur"] and f["anwesend"])]
        fight = c["kampf"]
        figures = []
        for f in own:
            turn = (fight or {}).get("zuege", {}).get(f["id"], {"haupt": 0, "neben": 0})
            figures.append({**{k: f[k] for k in ("id", "art", "name", "konzept", "eigenschaften", "ausruestung", "aussehen", "stimme", "wunden", "tot",
                                                 "anwesend", "aufhaenger")},
                            "zustand": "tot" if f["tot"] else rules.wound_text(f), "zug": turn, "gesperrt": self._blocked(f),
                            "wartet": f["id"] in self.waiting, "wurf": self.last_roll.get(f["id"]), "aufstieg": (c.get("aufstieg") or {}).get(f["id"]),
                            "zone": next((z["name"] for z in (self.room or {"zonen": []})["zonen"] if z["id"] == f["zone"]), "")})
        mine = self.offer and (any(f["id"] == self.offer["figur"] for f in own) or self.offer["alle"])
        return {
            "phase": c["phase"], "titel": c.get("titel"), "pause": c["pause"], "fernseher": bool(self.stage.tv) and not self.hidden, "schritt": player["schritt"], "frage": player.get("frage"),
            "name": player["name"], "arbeitet": token in self.creating, "figuren": figures, "mikrofon": c["mikrofon"], "ohren": self.speech.ears,
            "kampf": {"runde": fight["runde"], "offen": [f["name"] for f in self._open_turns()]} if fight else None, "denkt": self.busy,
            "angebot": {"text": self.offer["text"], "aufwand": self.offer["aufwand"], "eigen": any(f["id"] == self.offer["figur"] for f in own)} if mine else None,
            "vorraete": c["vorraete"], "fundstuecke": c["fundstuecke"], "story": c["story_gegenstaende"], "szene_fertig": bool(c.get("szene_fertig")),
            "ort": self.room["name"] if self.room else "", "raum": self._around(), "zuletzt": self.stage.recent if c["phase"] == "spiel" else [],
            "crew": [{"id": f["id"], "name": f["name"], "konzept": f["konzept"], "aussehen": f["aussehen"], "wunden": f["wunden"], "zustand": rules.wound_text(f),
                      "verbunden": f["art"] == "begleiter" or self.connected(f)} for f in self.crew()],
            "auszeichnungen": rules.awards(self.crew()) if c["phase"] == "ende" else {},
        }


def _list(names):
    return names[0] if len(names) == 1 else ", ".join(names[:-1]) + " und " + names[-1]


