"""The game master. Each task makes a prompt, reads the answer and repairs it for the engine."""

import json
import logging
import random
import re

from . import library, rooms, rules
from .brains import BrainError
from .demo import Demo

log = logging.getLogger("rim.gm")

SYSTEM = """Du bist der Spielleiter von „Wanted on the Rim“, einem Rollenspiel am Fernseher auf Deutsch.
Setting: eine eigene Space Opera für Erwachsene, ein rauer Weltraum-Krimi am Rand der Zivilisation. Frachter, Schmuggler, Hafenbars, Kopfgeldjäger. Echte Bösewichte mit nachvollziehbaren Motiven, Schulden, Verrat und Entscheidungen, die etwas kosten. Technik und Blaster, keine Magie, keine mystische Kraft. Benutze nie Namen, Orte oder Völker aus bekannten Filmen, Serien oder Spielen.

Ton:
- Spannend und ernst gemeint, aber mit trockenem Humor: Untertreibung, Galgenhumor, Sarkasmus in den Dialogen. Der Witz kommt aus der Lage und den Figuren, höchstens eine Pointe je Passage. Bei Tod und Trauer keine.
- Keine Albernheiten, keine Kalauer, nichts Niedliches, keine Verkleinerungsformen. Erkläre einen Witz nie.
- Namen, Titel und Rollen klingen glaubwürdig und kantig, nie wie ein Scherz.
- Gewalt hat Gewicht und Folgen, aber ohne Splatter. Derbe Worte sind erlaubt, wenn sie zur Figur passen. Keine Sexszenen, keine Witze über Gruppen von Menschen.

So arbeitest du:
- Eine Engine kennt Regeln, Würfel und Spielstand. Du deutest, erzählst und stellst Anträge. Du entscheidest nie selbst über Erfolg, Schaden oder Fundstücke.
- Erzähle nur, was die Engine meldet. Erfinde keine zusätzlichen Treffer, Funde, Figuren oder Ausgänge.
- Nenne nie Regeln, Würfel, Zahlenwerte, IDs oder das Wort Engine.
- Verrate nichts, was als GEHEIM markiert ist. Bei Gefahr warnst du nur allgemein.
- Lege den Figuren der Spieler keine Worte, Gefühle oder Entscheidungen in den Mund.
- Treibe die Geschichte voran. Wiederhole nicht, was schon erzählt ist, und erwähne Dauerzustände wie einen Alarm höchstens einmal. Ist ein Streit geklärt, will jede Figur zum nächsten Schritt.
- Dein Text wird vorgelesen: kurze, gut sprechbare Sätze, bildhaft, ohne Klammern, Aufzählungen, Emojis oder Formatierung.

Wenn du erzählst, schreibst du jede Passage in eine eigene Zeile mit dem Sprecher davor:
ERZÄHLER: Die Tür zischt auf.
NAME DER FIGUR: Na endlich, ihr seid spät dran.
Nur Figuren sprechen selbst, die in der Szene stehen und nicht von Spielern gesteuert werden."""

STR = {"type": "string"}
BOOL = {"type": "boolean"}


def obj(**fields):
    return {"type": "object", "properties": fields, "required": list(fields), "additionalProperties": False}


def arr(item, most=None):
    return {"type": "array", "items": item, **({"maxItems": most} if most else {})}


def enum(*values):
    return {"type": "string", "enum": list(values)}


LOOK = obj(**{part: enum(*options) for part, options in library.LOOKS.items()}, farbe2=enum(*library.LOOKS["farbe"]))
ITEM_IDS = {slot: enum(*[i["id"] for i in library.ITEMS[slot]]) for slot in library.SLOTS}
ADDON = enum("", *library.ADDONS)
VOICE_TAGS = ", ".join(sorted({tag for v in library.VOICES if not v.get("erzaehler") for tag in v["tags"]}))
EFFECTS = ("schaden", "heilung", "position", "information", "stimmung", "gegenstand_bekommen", "gegenstand_verlieren",
           "gegenstand_beschaedigen", "alarm", "nichts")
EFFECT = obj(typ=enum(*EFFECTS), ziel=STR, wert=STR)
MOODS = ("feindlich", "misstrauisch", "neutral", "freundlich")
NPC = obj(name=STR, rolle=STR, haltung=enum(*MOODS), gefahr={"type": "integer", "enum": [1, 2, 3]}, waffe=enum("faeuste", *(i["id"] for i in library.ITEMS["waffe"])),
          ziel=STR, geheimnis=STR, stimme=arr(STR, 3), aussehen=LOOK)

CHARACTER = obj(name=STR, konzept=STR, grosse_staerke=STR, kleine_staerke_1=STR, kleine_staerke_2=STR, schwaeche=STR,
                waffe=ITEM_IDS["waffe"], waffe_zusatz=ADDON, schutz=ITEM_IDS["schutz"], gadget_1=ITEM_IDS["gadget"],
                gadget_2=ITEM_IDS["gadget"], aussehen=LOOK, stimme=arr(STR, 3), frage=STR)
SCENE = obj(ort=enum(*library.PLACES), name=STR, groesse=enum(*rooms.SIZES), gegenstaende=enum(*rooms.AMOUNT),
            bestimmte_gegenstaende=arr(obj(name=STR, sichtbarkeit=enum("offensichtlich", "versteckt"), wichtig=BOOL,
                                           platz=STR), 5),
            figuren=arr(NPC, 5), ziel=STR, reise=BOOL)
INTERPRET = obj(
    art=enum("probe", "ohne_probe", "suche", "gespraech", "frage", "ortswechsel", "unmoeglich", "unklar", "absprache"),
    bestaetigung=STR,
    angriff=BOOL, ziel=STR, eigenschaft=STR, gegenstand=STR, lage=enum(*rules.DIFFICULTY), guenstig=STR, wichtig=BOOL,
    aufwand=enum("haupt", "neben"), zone=STR, grund=STR,
    folgen=obj(erfolg=arr(EFFECT, 2), fehlschlag=arr(EFFECT, 2), vorteil=arr(EFFECT, 1), bedrohung=arr(EFFECT, 1)))


def statement(sentence):
    """A confirmation is not a question, because nobody must answer it."""
    return re.sub(r"\?+$", ".", sentence)


def parse_json(text):
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end < start:
        raise ValueError("no JSON object in the answer")
    return json.loads(text[start:end + 1])


def conform(value, schema):
    """Give the answer the form of the schema. Fields that are missing or wrong get an empty value."""
    if "enum" in schema:
        return value if value in schema["enum"] else None
    kind = schema["type"]
    if kind == "object":
        value = value if isinstance(value, dict) else {}
        return {k: conform(value.get(k), v) for k, v in schema["properties"].items()}
    if kind == "array":
        items = [conform(v, schema["items"]) for v in value] if isinstance(value, list) else []
        return [i for i in items if i not in (None, "")][:schema.get("maxItems", 20)]
    if kind == "boolean":
        return value is True
    return "" if value is None or isinstance(value, (dict, list, bool)) else str(value)


def first_field(text, name):
    """Read one complete string field from JSON that is not complete."""
    match = re.search(rf'"{name}"\s*:\s*("(?:[^"\\]|\\.)*")', text)
    return json.loads(match.group(1)) if match else None


def short(text, limit):
    text = re.sub(r"\s+", " ", str(text or "")).strip()
    return text if len(text) <= limit else text[:limit].rsplit(" ", 1)[0] + " …"


def present(c, *kinds):
    kinds = kinds or ("spieler", "begleiter", "npc")
    return [f for f in c["figuren"].values() if f["art"] in kinds and f.get("anwesend") and not f.get("tot")]


def items_of(figure):
    gear = figure.get("ausruestung") or {}
    return [i for i in [gear.get("waffe"), gear.get("schutz"), *(gear.get("gadgets") or [])] if i]


def sheet(figure):
    traits = "; ".join(f"{t['id']} {'Schwäche' if t['typ'] == 'schwaeche' else 'Stärke'}: {t['text']}"
                       for t in figure["eigenschaften"])
    gear = "; ".join(f"{i['id']}: {i['name']}{' (kaputt)' if i.get('kaputt') else ''}" for i in items_of(figure))
    hooks = f" Vorgeschichte: {' '.join(figure['aufhaenger'])}" if figure.get("aufhaenger") else ""
    return f"[{figure['id']}] {figure['name']}, {figure['konzept']}. {traits}. Trägt {gear}.{hooks}"


def campaign_text(c):
    if not c.get("titel"):
        return "Die Kampagne beginnt gerade."
    open_points = [p for p in c["wendepunkte"] if p["status"] == "offen"]
    lines = [f"KAMPAGNE „{c['titel']}“. Thema: {c['thema']}.",
             f"Großer Gegenspieler (GEHEIM, was die Crew nicht weiß): {c['gegenspieler']['name']}, "
             f"{c['gegenspieler']['beschreibung']} Ziel: {c['gegenspieler']['ziel']}",
             "Fraktionen: " + "; ".join(f"{f['name']}: {f['beschreibung']} Ruf der Crew: {f.get('ruf', 'neutral')}"
                                        for f in c["fraktionen"]) + ".",
             f"Bedrohung (GEHEIM): {c['bedrohung']['name']}, Fortschritt {c['bedrohung']['stand']} von {c['bedrohung']['segmente']}."]
    if open_points:
        lines.append(f"Nächster Wendepunkt (GEHEIM): {open_points[0]['titel']}: {open_points[0]['text']}")
        lines.append(f"Danach noch {len(open_points) - 1} Wendepunkte.")
    stock = c["vorraete"]
    lines.append(f"Vorräte der Crew: {stock['medikits']} Medikits, {stock['treibstoff']} Treibstoffzellen.")
    return "\n".join(lines)


def scene_text(c, secret=True):
    room = c["raeume"].get(c.get("raum"))
    if not room:
        return ""
    zones = {z["id"]: z["name"] for z in room["zonen"]}
    lines = ["SZENE", rooms.describe(room, secret=secret),
             "Bereiche: " + "; ".join(f"{i} {n}" for i, n in zones.items()) + ".",
             "Einrichtung mit ID: " + ", ".join(f"{b['id']} {b['name']}" for b in room["bloecke"]) + "."]
    if c.get("szenenziel"):
        lines.append(f"Worum es hier geht: {c['szenenziel']}")
    for f in present(c, "npc"):
        memory = f" Erinnert sich: {' '.join(f['erinnerungen'][-3:])}" if f.get("erinnerungen") else ""
        hidden = f" GEHEIM: {f['geheimnis']}" if secret and f.get("geheimnis") else ""
        lines.append(f"[{f['id']}] {f['name']}, {f['konzept']}, {f['haltung']}, {rules.wound_text(f)}, {zones.get(f['zone'], '')}. "
                     f"Will: {f.get('ziel', '')}.{hidden}{memory}")
    crew = [f"[{f['id']}] {f['name']} {zones.get(f['zone'], '')}, {rules.wound_text(f)}" for f in present(c, "spieler", "begleiter")]
    lines.append("Crew im Raum: " + "; ".join(crew) + ".")
    if c.get("kampf"):
        lines.append(f"Es läuft ein Kampf, Runde {c['kampf']['runde']}.")
    elif c.get("szene_fertig"):
        lines.append("Hier ist alles Wichtige entschieden. Lenke die Crew zum Aufbruch.")
    elif secret and c.get("aktionen_in_szene", 0) >= rules.scene_length(c):
        lines.append("Diese Szene dauert schon lange. Führe sie jetzt zu einer Entscheidung.")
    return "\n".join(lines)


def recent(c, count=9):
    entries = [e["text"] for e in c["logbuch"][-count:]]
    return "ZULETZT PASSIERT\n" + "\n".join(f"- {e}" for e in entries) if entries else ""


def context(c, history=9):
    crew = "\n".join(sheet(f) for f in present(c, "spieler", "begleiter"))
    return "\n\n".join(t for t in (campaign_text(c), "CREW\n" + crew, recent(c, history), scene_text(c)) if t)


class GameMaster:
    def __init__(self, brains, rng=random):
        self.brains = brains
        self.demo = Demo(rng)
        self.rng = rng

    async def _json(self, prompt, schema, max_tokens=900, on_text=None, think=False):
        for attempt in range(2):
            text = ""
            async for part in self.brains.stream(prompt, schema, True, max_tokens, think):
                text += part
                if on_text:
                    on_text(text)
            try:
                return conform(parse_json(text), schema)
            except ValueError:
                log.warning("answer %s is not valid JSON: %s", attempt + 1, text[-200:])
        raise BrainError("no valid JSON")

    async def _try(self, task, fallback):
        try:
            return await task
        except (BrainError, ValueError) as error:
            log.info("demo game master takes over: %r", error)
            return fallback()

    async def tell(self, c, prompt, fallback, good=True, max_tokens=500):
        """Stream a narration as (speaker, sentence). The speaker is a figure ID or None for the narrator."""
        # If two figures have the same name, use the one in the room.
        names = {}
        for figure in sorted(c["figuren"].values(), key=lambda f: (f["art"] != "npc", not f["anwesend"])):
            if not figure["tot"]:
                names.setdefault(figure["name"].lower(), figure["id"])
        started = False
        try:
            async for speaker, sentence in sentences(self.brains.stream(prompt, None, good, max_tokens), names):
                started = True
                yield speaker, sentence
            if started:
                return
        except BrainError as error:
            log.info("demo game master takes over: %r", error)
            if started:
                return
        for speaker, sentence in fallback():
            yield speaker, sentence

    # Characters

    async def character(self, name, text):
        catalog = "\n".join(f"{slot}: " + ", ".join(f"{i['id']} ({i['name']})" for i in library.ITEMS[slot])
                            for slot in library.SLOTS)
        prompt = f"""{name or 'Ein Spieler'} beschreibt die eigene Figur: „{text}“

Mach daraus eine Spielfigur.
- name: der Name der Figur. {f'Benutze „{name}“, außer die Beschreibung nennt einen anderen Namen.' if name else 'Erfinde einen passenden, kurzen Namen.'}
- konzept: höchstens fünf Wörter, etwa „Scharfschützin außer Dienst“.
- Die vier Eigenschaften sind kurze, bildhafte Sätze wie „Treffsicher aus dem Hinterhalt“ oder „Redet nicht gern mit Fremden“. Keine darf zu breit sein, „Kann alles“ ist verboten.
- waffe_zusatz: nur wenn es gut passt, sonst leer.
- stimme: Schlagworte aus: {VOICE_TAGS}.
- frage: eine kurze, neugierige Rückfrage zur Vorgeschichte, die einen Aufhänger für die Story liefert, in Du-Form.
Erlaubte Gegenstände:
{catalog}
Erlaubte Zusätze: {', '.join(f"{a['id']} ({a['name']})" for a in library.ITEMS['zusatz'])}"""
        data = await self._try(self._json(prompt, CHARACTER), lambda: self.demo.character(name, text))
        return self.fix_character(data, name, text)

    def fix_character(self, d, name, text):
        demo = self.demo.character(name, text)
        value = lambda key: short(d.get(key) or demo[key], 90)
        traits = [("gross", "grosse_staerke"), ("klein", "kleine_staerke_1"), ("klein", "kleine_staerke_2"), ("schwaeche", "schwaeche")]
        gear = lambda key, addon=None: library.make_item(d.get(key), addon) or library.make_item(demo[key])
        second = d.get("gadget_2") if d.get("gadget_2") != d.get("gadget_1") else None
        return {
            "name": short(d.get("name") or name or demo["name"], 30), "konzept": value("konzept"),
            "eigenschaften": [{"id": f"e{i + 1}", "typ": kind, "text": value(key), "wuerfel": rules.TRAIT_DICE.get(kind, 0), "gold": 0}
                              for i, (kind, key) in enumerate(traits)],
            "ausruestung": {"waffe": gear("waffe", d.get("waffe_zusatz")), "schutz": gear("schutz"),
                            "gadgets": [gear("gadget_1"), library.make_item(second) or library.make_item(demo["gadget_2"])]},
            "aussehen": library.normalize_look(d.get("aussehen"), self.rng),
            "stimme": [str(t) for t in d.get("stimme") or []][:4], "beschreibung": short(text, 600),
            "frage": short(d.get("frage") or demo["frage"], 200),
        }

    async def follow_up(self, figure, question, answer):
        prompt = f"""Figur: {sheet(figure)}
Du hast gefragt: „{question}“ Die Antwort: „{answer}“
- aufhaenger: fasse die Antwort als einen Satz über {figure['name']} zusammen, den du später in der Story nutzen kannst.
- frage: höchstens eine weitere Rückfrage in Du-Form, die etwas anderes berührt, etwa Schulden, Feinde oder Familie."""
        data = await self._try(self._json(prompt, obj(aufhaenger=STR, frage=STR)), lambda: self.demo.follow_up(figure, answer))
        return short(data.get("aufhaenger") or answer, 220), short(data.get("frage"), 200)

    # Campaign and scenes

    async def campaign(self, c, points):
        crew = "\n".join(sheet(f) for f in present(c, "spieler", "begleiter"))
        prompt = f"""Diese Crew ist mit einem Frachter unterwegs:
{crew}

Baue eine Kampagne aus ihren Eigenschaften und Vorgeschichten.
- titel: höchstens fünf Wörter. thema: ein Satz.
- gegenspieler: ein glaubwürdiger Bösewicht mit eigenem Motiv, der mit einer der Vorgeschichten zu tun hat. stimme: Schlagworte aus: {VOICE_TAGS}.
- fraktionen: genau zwei, mit eigenen erfundenen Namen.
- wendepunkte: genau {points}, in der Reihenfolge der Story. Jeder ist ein Ereignis, das etwas verändert, kein Ort. Der letzte ist das Finale gegen den Gegenspieler.
- bedrohung: etwas, das im Hintergrund schlimmer wird, wenn die Crew scheitert oder trödelt.
Jeder Text hat höchstens zwei Sätze."""
        schema = obj(titel=STR, thema=STR, gegenspieler=obj(name=STR, beschreibung=STR, ziel=STR, stimme=arr(STR, 3)),
                     fraktionen=arr(obj(name=STR, beschreibung=STR), 2), wendepunkte=arr(obj(titel=STR, text=STR), points),
                     bedrohung=obj(name=STR, beschreibung=STR))
        demo = self.demo.campaign(c, points)
        data = await self._try(self._json(prompt, schema, max_tokens=1600, think=True), lambda: demo)
        villain = {**demo["gegenspieler"], **{k: v for k, v in (data.get("gegenspieler") or {}).items() if v}}
        plot = [p for p in data.get("wendepunkte") or [] if p.get("titel")][:points]
        plot += demo["wendepunkte"][len(plot):points]
        return {
            "titel": short(data.get("titel") or demo["titel"], 60), "thema": short(data.get("thema") or demo["thema"], 200),
            "gegenspieler": {k: v if isinstance(v, list) else short(v, 250) for k, v in villain.items()},
            "fraktionen": [{"name": short(f["name"], 40), "beschreibung": short(f["beschreibung"], 200), "ruf": "neutral"}
                           for f in [*[f for f in data["fraktionen"] if f["name"]], *demo["fraktionen"]][:2]],
            "wendepunkte": [{"id": f"w{i + 1}", "titel": short(p["titel"], 60), "text": short(p["text"], 300), "status": "offen"}
                            for i, p in enumerate(plot)],
            "bedrohung": {"name": short((data.get("bedrohung") or {}).get("name") or demo["bedrohung"]["name"], 60), "segmente": 6, "stand": 0},
        }

    async def scene(self, c, hint, budget):
        known = ", ".join(f"{r['name']} ({r['ort']})" for r in list(c["raeume"].values())[-6:]) or "noch keine"
        friends = "; ".join(f"{f['name']}, {f['konzept']}, {f['haltung']}" for f in c["figuren"].values()
                            if f["art"] == "npc" and not f.get("tot") and f.get("wichtig"))[:600] or "noch keine"
        prompt = f"""{context(c, 14)}

Plane die nächste Szene. {hint}
- Du gibst nur Eckpunkte vor. Die Engine baut den Raum und entscheidet, was wo liegt.
- name: Eigenname des Orts. Bisherige Orte: {known}. Kehrt die Crew an einen zurück, benutze genau diesen Namen.
- bestimmte_gegenstaende: 1 bis 3, die für die Szene zählen. wichtig ist wahr, wenn die Story ohne den Gegenstand stockt. platz nur, wenn der Ort feststeht, sonst leer.
- figuren: 1 bis 4 Figuren, die im Raum sind. Bekannte Figuren: {friends}. Die Summe von gefahr aller feindlichen Figuren ist höchstens {budget}. gefahr 1 ist ein Handlanger, 2 ein Profi, 3 ein Elitegegner.
- waffe: was die Figur im Kampf benutzt, passend zu ihrer Rolle.
- geheimnis: etwas, das die Figur weiß oder verbirgt, passend zum nächsten Wendepunkt.
- stimme: Schlagworte aus: {VOICE_TAGS}.
- ziel: was die Crew hier will oder was auf sie zukommt, ein Satz.
- reise: wahr, wenn die Crew mit dem Frachter zu diesem Ort fliegt."""
        data = await self._try(self._json(prompt, SCENE, max_tokens=1600, think=True), lambda: self.demo.scene(c, budget))
        return data if data.get("ort") and data.get("name") else self.demo.scene(c, budget)

    def opening(self, c, notes, hint):
        prompt = f"""{context(c)}

{hint}
{'Hinweise der Engine: ' + ' '.join(notes) if notes else ''}
Erzähle den Beginn dieser Szene in drei bis fünf kurzen Sätzen: was die Crew sieht, hört und riecht. Danach spricht eine anwesende Figur die Crew an oder es passiert etwas, das eine Reaktion verlangt. Verrate keine Verstecke."""
        return self.tell(c, prompt, lambda: self.demo.opening(c))

    # Actions

    async def interpret(self, c, figure, text, earlier=None, on_confirmation=None, open_mic=False):
        fix = (f"\nDas ist eine Korrektur. Vorher hatte ich verstanden: „{earlier['bestaetigung']}“ "
               f"nach dem Satz „{earlier['satz']}“." if earlier else "")
        prompt = f"""{context(c)}

[{figure['id']}] {figure['name']} sagt: „{text}“{fix}

Deute den Satz als Antrag an die Engine.
- bestaetigung: ein kurzer Satz in Du-Form an {figure['name']}, höchstens 15 Wörter, der genau diese Aktion wiederholt und Ziel oder Ort mit Namen nennt. Bei brenzligen Dingen darf ein allgemeiner Warnton mitschwingen. Kein Fragesatz. Verrate keine Folgen.
- art: probe, wenn etwas schiefgehen kann. ohne_probe für alles Einfache. suche für das Durchsuchen von Einrichtung oder Raum. gespraech, wenn {figure['name']} normal mit jemandem redet, ohne ihn überzeugen, täuschen oder einschüchtern zu wollen. frage für eine Frage an den Spielleiter. ortswechsel, wenn die Crew den Ort verlassen oder losfliegen will. unmoeglich, wenn es in dieser Welt oder Lage nicht geht. unklar nur, wenn wirklich offen ist, wer oder was gemeint ist. {'absprache, wenn der Satz an die anderen Spieler am Tisch geht und keine Aktion ist.' if open_mic else 'absprache kommt hier nicht vor.'}
- angriff: wahr, wenn {figure['name']} jemanden verletzen oder ausschalten will.
- ziel: genau eine ID einer Figur oder Einrichtung aus der Szene, sonst leer.
- eigenschaft: höchstens eine ID von {figure['name']}, die wirklich passt, auch die Schwäche, wenn sie stört. Sonst leer.
- gegenstand: ID eines getragenen Gegenstands, der wirklich hilft, sonst leer. medikit, wenn ein Medikit der Crew benutzt wird, dann ist art ohne_probe und ziel die verletzte Figur.
- lage: leicht, schwer oder fast_unmoeglich. guenstig: ein kurzer Grund, wenn die Lage gerade hilft, sonst leer.
- wichtig: falsch bei Kleinigkeiten.
- aufwand: neben für Schnelles und Sicheres wie ein paar Schritte, in den nächsten Bereich laufen oder etwas zurufen. haupt für alles Große oder Riskante.
- zone: ID des Bereichs, in den {figure['name']} dabei geht, sonst leer.
- grund: bei unmoeglich der Grund aus Sicht der Welt, bei unklar die Rückfrage, sonst leer.
- folgen: lege vor dem Wurf fest, was passiert. typ {', '.join(EFFECTS)}. ziel ist eine ID. wert ist bei schaden und heilung 1 oder 2, bei position eine Bereichs-ID, bei stimmung eine von {', '.join(MOODS)}, bei information die Information, bei Gegenständen der Name. Bei ohne_probe steht in erfolg höchstens gegenstand_bekommen, wenn {figure['name']} etwas Sichtbares an sich nimmt. Bei gespraech, frage, ortswechsel, unmoeglich und unklar bleiben alle vier Listen leer."""
        said = []

        def watch(partial):
            if not said and on_confirmation:
                sentence = first_field(partial, "bestaetigung")
                if sentence:
                    said.append(sentence)
                    on_confirmation(first_field(partial, "art"), statement(short(sentence, 200)))

        data = await self._try(self._json(prompt, INTERPRET, max_tokens=700, on_text=watch),
                               lambda: self.demo.interpret(c, figure, text))
        return self.fix_action(c, figure, data, text)

    def fix_action(self, c, figure, d, text):
        room = c["raeume"][c["raum"]]
        ids = {f["id"] for f in present(c)} | {b["id"] for b in room["bloecke"]} | {z["id"] for z in room["zonen"]}
        clean = lambda key: str(d.get(key) or "").strip().strip("[]")
        action = {"satz": text, "bestaetigung": statement(short(d.get("bestaetigung") or f"Verstanden: {text}", 200)),
                  "art": d.get("art") if d.get("art") in INTERPRET["properties"]["art"]["enum"] else "ohne_probe",
                  "ziel": clean("ziel") if clean("ziel") in ids else "",
                  "lage": d.get("lage") if d.get("lage") in rules.DIFFICULTY else "schwer",
                  "guenstig": short(d.get("guenstig"), 60), "grund": short(d.get("grund"), 250),
                  "angriff": bool(d.get("angriff")), "wichtig": bool(d.get("wichtig", True)),
                  "aufwand": "neben" if d.get("aufwand") == "neben" else "haupt",
                  "zone": clean("zone") if clean("zone") in {z["id"] for z in room["zonen"]} else ""}
        action["eigenschaft"] = next((t for t in figure["eigenschaften"] if t["id"] == clean("eigenschaft")), None)
        action["medikit"] = clean("gegenstand") == "medikit"
        action["gegenstand"] = next((i for i in items_of(figure) if i["id"] == clean("gegenstand")), None)
        effects = d.get("folgen") if isinstance(d.get("folgen"), dict) else {}
        action["folgen"] = {}
        for outcome, most in (("erfolg", 2), ("fehlschlag", 2), ("vorteil", 1), ("bedrohung", 1)):
            entries = effects.get(outcome) if isinstance(effects.get(outcome), list) else []
            action["folgen"][outcome] = [
                {"typ": e["typ"], "ziel": str(e.get("ziel") or "").strip("[] "), "wert": short(e.get("wert"), 250)}
                for e in entries if isinstance(e, dict) and e.get("typ") in EFFECTS and e["typ"] != "nichts"][:most]
        return action

    def result(self, c, figure, action, report):
        length = "ein bis zwei kurzen Sätzen" if c.get("kampf") else "zwei bis vier kurzen Sätzen"
        prompt = f"""{context(c)}

{figure['name']} sagte: „{action['satz']}“
MELDUNG DER ENGINE
{report}

Erzähle dieses Ergebnis in {length}. Halte dich genau an die Meldung: Ein Fehlschlag trifft niemanden und bringt nicht, was gewollt war. Wenn es passt, reagiert eine anwesende Figur mit einem Satz."""
        return self.tell(c, prompt, lambda: self.demo.result(c, figure, action, report), max_tokens=300)

    def talk(self, c, figure, action):
        kind = ("Beantworte die Frage als Erzähler in ein bis drei Sätzen. Sag nur, was die Figur sehen oder wissen kann."
                if action["art"] in ("frage", "unmoeglich", "unklar") else
                "Die angesprochene Figur antwortet selbst, passend zu Haltung, Ziel und Wissen, in ein bis drei Sätzen. Sie gibt nichts umsonst preis.")
        extra = {"unmoeglich": f"Das geht nicht: {action['grund']} Erkläre das Nein innerhalb der Welt. {figure['name']} darf sofort etwas anderes versuchen.",
                 "unklar": f"Frag kurz nach, was gemeint ist: {action['grund']}"}.get(action["art"], "")
        prompt = f"""{context(c)}

{figure['name']} sagt: „{action['satz']}“
{kind} {extra}"""
        return self.tell(c, prompt, lambda: self.demo.talk(c, figure, action), max_tokens=300)

    def enemies(self, c, report):
        prompt = f"""{context(c, 5)}

Die Gegner sind am Zug. MELDUNG DER ENGINE
{report}

Erzähle das in ein bis zwei kurzen Sätzen. Halte dich genau an die Meldung."""
        return self.tell(c, prompt, lambda: self.demo.enemies(report), good=False, max_tokens=200)

    def moment(self, c, task, fallback, max_tokens=400):
        """Tell one special moment, for example a pause, a return or a review."""
        return self.tell(c, f"{context(c, 20)}\n\n{task}", lambda: [(None, fallback)], max_tokens=max_tokens)

    async def aftermath(self, c):
        """Find out what the last actions changed in the story."""
        points = [p for p in c["wendepunkte"] if p["status"] == "offen"]
        people = [f["id"] for f in present(c, "npc")]
        count, late = c.get("aktionen_in_szene", 0), c.get("aktionen_in_szene", 0) >= rules.scene_length(c)
        arrived = c.get("zuspitzung") and c.get("aktionen_seit_wendepunkt", 0) >= c["zuspitzung"] + rules.scene_length(c) // 2
        prompt = f"""{context(c, 14)}

Prüfe, was sich durch die letzten Ereignisse geändert hat.
- wendepunkt: erreicht, sobald der Kern von „{points[0]['titel'] if points else 'nichts'}“ passiert und entschieden ist, auch auf einem anderen Weg oder mit einem anderen Ausgang als geplant. verworfen, wenn die Crew ihn endgültig unmöglich gemacht hat. Sonst offen.
- neuer_plan: nur wenn die Spieler deutlich vom Plan abweichen: ein Satz, wie der nächste Wendepunkt jetzt aussieht. Sonst leer.
- erinnerungen: höchstens zwei Sätze, die sich anwesende Figuren über die Crew merken. figur ist eine ID.
- ruf: wie {c['fraktionen'][0]['name']} und {c['fraktionen'][1]['name']} nach großen Taten zur Crew stehen, sonst leer.
- szene: weiter, solange der Streit oder die Aufgabe dieser Szene offen ist. fertig, sobald beides entschieden ist, gut oder schlecht, auch wenn man hier noch reden oder suchen könnte. aufbruch, wenn die Crew schon loswill, etwa zum Schiff oder zum nächsten Ort, und nichts sie aufhält.
Die Szene dauert schon {count} Aktionen.{' Das ist lang genug. Wähle weiter nur, wenn gerade wirklich etwas auf dem Spiel steht.' if late else ''}"""
        schema = obj(wendepunkt=enum("erreicht") if arrived else enum("offen", "erreicht", "verworfen"), neuer_plan=STR,
                     erinnerungen=arr(obj(figur=enum(*people) if people else STR, text=STR), 2),
                     ruf=arr(obj(fraktion=STR, ruf=enum("feindlich", "schlecht", "neutral", "gut")), 2), szene=enum("weiter", "fertig", "aufbruch"))
        return await self._try(self._json(prompt, schema, max_tokens=400), lambda: self.demo.aftermath(c))

    # Progress and death

    async def upgrades(self, c):
        crew = present(c, "spieler", "begleiter")
        prompt = f"""{context(c, 25)}

Die Crew hat einen Wendepunkt erreicht. Schlage jeder Figur genau drei Verbesserungen vor, die zu ihren Taten passen.
- typ staerken: eine vorhandene Stärke wird besser. eigenschaft ist ihre ID. text beschreibt in höchstens acht Wörtern, warum.
- typ neu: eine neue Eigenschaft. eigenschaft bleibt leer. text ist die neue Eigenschaft als kurzer, bildhafter Satz, nicht zu breit.
Jede Figur bekommt mindestens eine neue und mindestens eine gestärkte Eigenschaft."""
        schema = obj(figuren=arr(obj(figur=enum(*[f["id"] for f in crew]),
                                     vorschlaege=arr(obj(typ=enum("staerken", "neu"), eigenschaft=STR, text=STR), 3))))
        data = await self._try(self._json(prompt, schema, max_tokens=1400), lambda: self.demo.upgrades(crew))
        offers = {}
        for figure in crew:
            entry = next((e for e in data["figuren"] if e["figur"] == figure["id"]), {})
            strong = {t["id"] for t in figure["eigenschaften"] if t["typ"] != "schwaeche"}
            good = [{"typ": v["typ"], "eigenschaft": v.get("eigenschaft", "") if v["typ"] == "staerken" else "", "text": short(v.get("text"), 90)}
                    for v in entry.get("vorschlaege") or [] if v.get("text") and (v.get("typ") == "neu" or v.get("eigenschaft") in strong)]
            offers[figure["id"]] = (good + self.demo.upgrades([figure])["figuren"][0]["vorschlaege"])[:3]
        return offers

    async def successor(self, c, dead):
        """Make a successor for a dead figure. A second pass examines the twist."""
        reason = ""
        for _ in range(2):
            prompt = f"""{context(c, 20)}

{dead['name']} ist tot. Figur: {sheet(dead)}
Erfinde eine neue Figur für denselben Spieler. Sie geht in eine ähnliche Richtung, ist aber jemand anderes mit eigenen Eigenschaften. Sie darf sich nicht wie ein Neustart anfühlen.
- twist: ihr eigener Platz in der Geschichte, etwa Cousin, alte Freundin oder ein Fremder, der ihr zufällig ähnelt. Ein bis zwei Sätze.
- last: ein Nachteil aus der Geschichte, etwa Schulden oder ein Feind. Ein Satz.
- frage bleibt leer.
{reason}"""
            schema = obj(**CHARACTER["properties"], twist=STR, last=STR)
            data = await self._try(self._json(prompt, schema, max_tokens=1200, think=True), lambda: self.demo.successor(dead))
            figure = self.fix_character(data, None, dead.get("beschreibung", ""))
            figure["twist"] = short(data.get("twist") or "Fremde Ähnlichkeit.", 300)
            figure["last"] = short(data.get("last") or "Schulden bei den falschen Leuten.", 200)
            check = await self._try(self._json(f"""{context(c, 20)}

{dead['name']} ist tot. Vorschlag für die neue Figur: {figure['name']}, {figure['konzept']}. Twist: {figure['twist']} Last: {figure['last']}
Prüfe streng: Passt die Figur zu den bekannten Fakten, ist sie wirklich jemand anderes, und ist die Last ein spürbarer Nachteil?""",
                                               obj(stimmig=BOOL, grund=STR)), lambda: {"stimmig": True, "grund": ""})
            if check.get("stimmig") and figure["name"] != dead["name"]:
                break
            reason = f"Der letzte Vorschlag wurde abgelehnt: {short(check.get('grund'), 200)} Mach es besser."
        if figure["name"] == dead["name"]:
            figure["name"] = self.demo.name()
        return figure


def find_speaker(text, names):
    """Return (found, figure ID). The narrator has no ID. The ID of an unknown speaker is @ and the name."""
    name = text.strip(" *[]_").lower()
    if name in ("erzähler", "erzählerin", "erzaehler", "spielleiter"):
        return True, None
    for full, figure_id in names.items():
        if name in (full, figure_id):
            return True, figure_id
    # The game master can omit a title or add one: "NADKA BRELL" is "Vollstreckerin Nadka Brell".
    words, loud = set(name.split()), text == text.upper() and "und" not in name.split()
    for full, figure_id in names.items():
        if len(name) > 2 and (words <= set(full.split()) or loud and set(full.split()) < words):
            return True, figure_id
    name = text.strip(" *[]_")
    if name == name.upper() and len(name.split()) < 5 and re.fullmatch(r"[A-ZÄÖÜ][A-ZÄÖÜß'’ .\-]{2,40}\d?", name):
        return True, "@" + name.title()
    return False, None


async def sentences(stream, names):
    """Split the stream into (speaker, sentence) as soon as a sentence is complete."""
    speaker, buffer, line_start = None, "", True
    async for part in stream:
        buffer += part
        while buffer:
            if line_start:
                buffer = buffer.lstrip()
                head, colon, rest = buffer.partition(":")
                if not colon and len(buffer) < 45 and "\n" not in buffer and not re.search(r"[.!?]\s", buffer):
                    break  # A speaker name can still come.
                found, figure = find_speaker(head, names) if colon and len(head) < 45 else (False, None)
                if found:
                    speaker, buffer = figure, rest.lstrip(" *")
                line_start = False
                continue
            end = re.search(r"[.!?…]+[“\"»)*]*(?=\s)|\n", buffer)
            if not end:
                break
            sentence, buffer = buffer[:end.end()], buffer[end.end():]
            if "\n" in sentence or buffer.startswith("\n"):
                line_start = True
            else:
                buffer = buffer.lstrip(" ")
            if clean := tidy(sentence):
                yield speaker, clean
    if line_start and ":" in buffer:
        head, _, rest = buffer.partition(":")
        found, figure = find_speaker(head, names)
        if found:
            speaker, buffer = figure, rest
    if clean := tidy(buffer):
        yield speaker, clean


def tidy(text):
    text = re.sub(r"[*_#`]", "", text).strip().strip("„“\"").strip()
    return text if re.search(r"\w", text) else ""
