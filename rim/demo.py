"""A game master without a language model. It uses keywords and templates, so that the game always runs."""

import re

from . import library, rules

DATA = library.DEMO
VILLAIN_LEVEL = 3

VERBS = {
    "angriff": r"\b(schie(ß|ss)|feuer|ball(er|ere)|angreif|greife? (.* )?an\b|schlag|hau|stech|trete|box|werfe? .*(messer|granate|flasche))",
    "suche": r"\b(such|durchsuch|untersuch|schau.* (in|unter|hinter)|öffne|durchwühl|plünder)",
    "reden_probe": r"\b(überred|überzeug|feilsch|verhand|bestech|besteche|lüg|täusch|bluff|droh|einschüchter|schüchtere? .* ein|flirt|charm)",
    "gespraech": r"\b(sag|frag|begrü|erzähl|grü(ß|ss)|rede|sprech)",
    "nehmen": r"\b(nehme?|schnappe?|stecke?|hebe?)\b",
    "schleichen": r"\b(schleich|versteck|heimlich|leise)",
    "technik": r"\b(hack|reparier|knack|sabotier|überbrück|starte|manipulier)",
    "ortswechsel": r"\b(gehen wir|wir gehen|verlassen|fliegen|abflug|zurück zum schiff|brechen auf|hauen ab|weiterziehen)",
    "bewegung": r"\b(gehe|laufe|renne|sprinte|springe|klettere|kletter|ducke|deckung)",
}


# Words in the description of a player that tell something about the look.
LOOK_WORDS = {
    "art": {"droide": "droid|robot|android|maschinenwesen", "echse": "echse|reptil|schuppen", "blauhaut": "blauhaut|blaue haut", "katze": "katze|kater|fell", "vogel": "vogel|schnabel|federn",
            "kaefer": "käfer|insekt|fühler", "tentakel": "tentakel|krake|oktopus", "einauge": "zyklop|ein auge|einauge", "fels": "fels|steinwesen|aus stein"},
    "statur": {"klein": "klein|winzig|zwerg", "gross": "groß|riese|riesig|hüne", "breit": "breit|kräftig|dick|bullig", "schmal": "dünn|schmal|schlank|hager"},
    "frisur": {"glatze": "glatze|kahl", "irokese": "irokese", "locken": "locken|lockig", "dreads": "dreads", "zoepfe": "zöpfe", "zopf": "zopf", "dutt": "dutt", "lang": "lange haare|langes haar",
               "kurz": "kurze haare|kurzes haar", "kapuze": "kapuze", "hut": "hut", "kappe": "kappe|cap", "muetze": "mütze", "turban": "turban", "helm": "helm", "kopftuch": "kopftuch|bandana"},
    "haarfarbe": {"schwarz": "schwarze haare", "blond": "blond", "rot": "rothaarig|rote haare|rotes haar", "grau": "graue haare", "weiss": "weiße haare", "blau": "blaue haare", "gruen": "grüne haare", "pink": "pinke haare|rosa haare", "lila": "lila haare"},
    "kleidung": {"mantel": "mantel", "poncho": "poncho", "robe": "robe|kutte", "weste": "weste", "uniform": "uniform", "raumanzug": "raumanzug", "anzug": "anzug", "pelz": "pelz", "panzer": "panzer|rüstung", "kittel": "kittel",
                 "overall": "overall|blaumann", "fliegerjacke": "fliegerjacke", "lederkluft": "leder", "lumpen": "lumpen|zerrissen", "tunika": "tunika"},
    "extra": {"augenklappe": "augenklappe", "narbe": "narbe", "schnurrbart": "schnurrbart|schnauzer", "bart": "bart", "monokel": "monokel", "schutzbrille": "schutzbrille", "brille": "brille", "cyberauge": "cyberauge|künstliches auge",
              "kopfhoerer": "kopfhörer", "atemmaske": "maske", "halstuch": "halstuch", "tattoo": "tattoo|tätowier", "ohrring": "ohrring", "sommersprossen": "sommersprossen", "pflaster": "pflaster", "blume": "blume", "visier": "visier"},
}


def look_from(text):
    """Find the parts of the look that a description names."""
    words = text.lower()
    found = {}
    for part, options in LOOK_WORDS.items():
        for value, pattern in options.items():
            if re.search(rf"\b({pattern})", words):
                found.setdefault(part, value)
    return found


def voice_from(text):
    """Find the voice tags that a description names."""
    words = text.lower()
    tags = {"weiblich": r"\b(frau|mädchen|weiblich|schwester|tante|oma|pilotin|\w{4,}erin\b|\w{4,}ärin\b)", "maennlich": r"\b(mann|junge|männlich|bruder|onkel|opa)\b", "alt": r"\b(alte?r?|opa|oma)\b",
            "jung": r"\bjung", "schuechtern": r"\bschüchtern", "frech": r"\bfrech"}
    return [tag for tag, pattern in tags.items() if re.search(pattern, words)]


def weapon_from(text):
    """Find the weapon that a description names. The last word of the name is enough, for example "Bratpfanne"."""
    words = text.lower()
    names = {re.split(r"[ -]", w["name"].lower())[-1]: w["id"] for w in reversed(library.ITEMS["waffe"])}
    found = [name for name in names if re.search(rf"\b{re.escape(name)}\b", words)]
    return names[max(found, key=len)] if found else None


class Demo:
    def __init__(self, rng):
        self.rng = rng

    def name(self, tags=(), taken=""):
        """Make a name that fits the voice and that nobody in the campaign has."""
        if "droide" in tags:
            names = DATA["droiden"]
        else:
            kinds = [kind for kind in ("weiblich", "maennlich") if kind in tags] or ["weiblich", "maennlich"]
            names = [n for kind in kinds for n in DATA["vornamen"][kind]]
        first = self.rng.choice([n for n in names if n.lower() not in taken.lower()] or names)
        return first if "droide" in tags else f"{first} {self.rng.choice(DATA['nachnamen'])}"

    def character(self, name, text):
        words = (text or "").lower()

        def fits(entry):
            return sum(bool(re.search(rf"\b{re.escape(w)}" if len(w) < 5 else re.escape(w), words)) for w in entry["worte"])

        kind = max(DATA["archetypen"][:-1], key=fits)
        kind = kind if fits(kind) else DATA["archetypen"][-1]
        weak = max(DATA["schwaechen"], key=fits)
        look, voice = look_from(words), voice_from(words)
        gadgets = self.rng.sample([i["id"] for i in library.ITEMS["gadget"]], 2)
        small = self.rng.sample(DATA["kleine_staerken"], 2)
        voice += [t for t in kind["stimme"] if not (t == "tief" and "jung" in voice)]
        return {"name": name or self.name(["droide"] if look.get("art") == "droide" else voice), "konzept": kind["konzept"], "grosse_staerke": kind["staerke"],
                "kleine_staerke_1": small[0], "kleine_staerke_2": small[1],
                "schwaeche": weak["text"] if fits(weak) else self.rng.choice(DATA["schwaechen_zufall"]),
                "waffe": weapon_from(words) or self.rng.choice(kind["waffen"]), "waffe_zusatz": "",
                "schutz": self.rng.choice(library.ITEMS["schutz"])["id"], "gadget_1": gadgets[0], "gadget_2": gadgets[1],
                "aussehen": look, "stimme": voice, "frage": self.rng.choice(DATA["fragen"])}

    def follow_up(self, figure, answer):
        return {"aufhaenger": f"{figure['name']} hat erzählt: {answer}",
                "frage": "" if figure.get("aufhaenger") else self.rng.choice(DATA["nachfragen"])}

    # Campaign and scenes

    def _story(self, c):
        """Return the prepared story of this campaign, or None if a language model made the campaign."""
        return next((k for k in DATA["kampagnen"] if k["titel"] == c.get("titel")), None)

    def campaign(self, c, points):
        # A crew that plays again gets a different story.
        story = self.rng.choice([k for k in DATA["kampagnen"] if k["titel"] != c.get("titel")])
        plot = sorted(self.rng.sample(range(1, len(story["wendepunkte"])), max(0, min(points - 2, len(story["wendepunkte"]) - 1))))
        chosen = [story["wendepunkte"][i] for i in [0, *plot][:points - 1]] + [story["ende"]]
        return {"titel": story["titel"], "thema": story["thema"],
                "gegenspieler": {k: story["gegenspieler"][k] for k in ("name", "beschreibung", "ziel", "stimme")},
                "fraktionen": [{k: f[k] for k in ("name", "beschreibung")} for f in story["fraktionen"]],
                "wendepunkte": [{"titel": title, "text": text} for title, text in chosen], "bedrohung": dict(story["bedrohung"])}

    def scene(self, c, budget):
        done = c.get("szene", 0)
        story = self._story(c)
        finale = [p["status"] for p in c.get("wendepunkte", [])].count("offen") == 1
        used = [r["ort"] for r in c.get("raeume", {}).values()]
        route = story["orte"] if story else list(library.PLACES)
        if c.get("besiegt"):
            return self._cell(c, story, budget)
        place = story["finale"] if story and finale else next((p for p in route if p not in used), None) or self.rng.choice([p for p in library.PLACES if p != used[-1]])
        faction = story["fraktionen"][0]["von"] if story else f"von {c['fraktionen'][0]['name']}" if c.get("fraktionen") else "des Gegenspielers"
        taken = " ".join(f["name"] for f in c["figuren"].values())
        villain = story["gegenspieler"] if story else None
        people = []
        if finale and villain:
            people.append({"name": villain["name"], "rolle": villain["beschreibung"], "haltung": "feindlich", "gefahr": VILLAIN_LEVEL, "waffe": villain["waffe"], "ziel": villain["ziel"],
                           "geheimnis": "", "stimme": villain["stimme"], "aussehen": villain["aussehen"]})
        else:
            role = self.rng.choice([r for r in DATA["rollen"] if place in r["orte"]] or DATA["rollen"])
            people.append({"name": self.name(role["stimme"], taken), "rolle": role["rolle"], "haltung": role["haltung"], "gefahr": role.get("gefahr", 1), "waffe": "blaster", "ziel": role["ziel"],
                           "geheimnis": role["geheimnis"], "stimme": role["stimme"], "aussehen": role["aussehen"]})
        if done % 2 == 1 or done == 0 or finale:
            for i in range(min(4, budget)):
                thug = self.rng.choice(DATA["schlaeger"])
                # A new number for each enemy: the engine does not bring back the dead.
                number = 1 + sum(p["name"].startswith(thug["name"]) for p in [*c["figuren"].values(), *people])
                people.append({"name": f"{thug['name']} {number}", "rolle": f"{thug['name']} {faction}", "haltung": "feindlich" if finale else "misstrauisch",
                               "gefahr": min(2, budget) if i == 0 or done > 2 and self.rng.random() < 0.4 else 1, "waffe": self.rng.choice(thug["waffen"]), "ziel": "die Crew im Auge behalten",
                               "geheimnis": "", "stimme": thug["stimme"], "aussehen": thug["aussehen"]})
        loot = story["beute"][done % len(story["beute"])] if story else "Verschlüsselte Nachricht"
        goal = (f"Die Crew stellt {villain['name']}, und dieses Mal gibt es kein Zurück." if finale and villain else
                f"Hier ist etwas versteckt, das die Crew braucht: {loot}. Und sie ist nicht allein.")
        return {"ort": place, "name": library.PLACES[place]["name"], "groesse": self.rng.choice(["klein", "mittel", "mittel", "gross"]), "gegenstaende": self.rng.choice(["wenige", "viele", "viele"]),
                "bestimmte_gegenstaende": [{"name": loot, "sichtbarkeit": "versteckt", "wichtig": True, "platz": ""},
                                           *([{"name": "Medikit", "sichtbarkeit": "versteckt", "wichtig": False, "platz": ""}] if done % 2 else []),
                                           *([{"name": "Steckbrief der Crew", "sichtbarkeit": "offensichtlich", "wichtig": False, "platz": ""}] if done % 3 == 0 else [])],
                "figuren": people, "ziel": goal, "reise": done % 2 == 0 and done > 0}

    def _cell(self, c, story, budget):
        """After a defeat, the crew wakes up in a cell and must find a way out."""
        people = [r for r in DATA["rollen"] if "gefaengnis" in r["orte"]] + [{**DATA["schlaeger"][1], "rolle": "Wache", "haltung": "misstrauisch", "ziel": "keinen Ärger bekommen", "geheimnis": "Die Wache hat seit drei Monaten keinen Lohn gesehen."}]
        taken = " ".join(f["name"] for f in c["figuren"].values())
        return {"ort": "gefaengnis", "name": f"Zellentrakt {c.get('szene', 0) + 1}", "groesse": "klein", "gegenstaende": "wenige",
                "bestimmte_gegenstaende": [{"name": "Schlüsselkarte der Wache", "sichtbarkeit": "versteckt", "wichtig": True, "platz": ""}, {"name": "Medikit", "sichtbarkeit": "versteckt", "wichtig": False, "platz": ""}],
                "figuren": [{"name": self.name(r["stimme"], taken), "gefahr": 1, "waffe": "schockstab", **{k: r[k] for k in ("rolle", "haltung", "ziel", "geheimnis", "stimme", "aussehen")}} for r in people],
                "ziel": "Die Crew ist gefangen und braucht einen Weg nach draußen.", "reise": False}

    def opening(self, c):
        room = c["raeume"][c["raum"]]
        people = [f for f in c["figuren"].values() if f["art"] == "npc" and f.get("anwesend") and not f.get("tot")]
        lines = [(None, f"{room['name']}."), (None, DATA["stimmung"].get(room["ort"], "Es ist still. Zu still."))]
        point = next((p for p in c["wendepunkte"] if p["status"] == "offen"), None)
        if point:
            lines.append((None, point["text"]))
        if room["sichtbar"]:
            lines.append((None, f"Euch fällt sofort etwas auf: {room['sichtbar'][0]['name']}."))
        if people:
            role = next((r for r in DATA["rollen"] if r["rolle"] == people[0]["konzept"]), None)
            story = self._story(c)
            villain = story and people[0]["name"] == story["gegenspieler"]["name"]
            lines.append((people[0]["id"], role["gruss"] if role else "Da seid ihr ja. Ich dachte schon, jemand wäre schneller gewesen und hätte euch vor mir erschossen." if villain else "Neue Gesichter. Die halten sich hier selten lange. Was wollt ihr?"))
        return lines

    def interpret(self, c, figure, text):
        room = c["raeume"][c["raum"]]
        words = text.lower()
        kind = next((k for k, pattern in VERBS.items() if re.search(pattern, words)), "frage" if words.rstrip().endswith("?") else "ohne")
        people = [f for f in c["figuren"].values() if f["art"] == "npc" and f.get("anwesend") and not f.get("tot")
                  and f.get("wunden", 0) < rules.max_wounds(f)]
        target = next((f for f in people if any(w in words for w in f["name"].lower().split() + f["konzept"].lower().split()[:1] if len(w) > 3)), None)
        block = next((b for b in room["bloecke"] if b["name"].lower().split()[0][:5] in words), None)
        zone = next((z for z in room["zonen"] if z["name"].split()[-1].lower()[:5] in words), None)
        traits = {t["typ"]: t["id"] for t in reversed(figure["eigenschaften"])}
        answer = {"art": "ohne_probe", "angriff": False, "ziel": "", "eigenschaft": "", "gegenstand": "", "lage": "schwer", "guenstig": "",
                  "wichtig": True, "aufwand": "haupt", "zone": zone["id"] if zone else "", "grund": "",
                  "bestaetigung": f"Verstanden: {text}", "folgen": {k: [] for k in ("erfolg", "fehlschlag", "vorteil", "bedrohung")}}
        gear = figure["ausruestung"]

        def outcome(success, advantage=None, threat=("alarm", "", "")):
            for key, entry in (("erfolg", success), ("vorteil", advantage), ("bedrohung", threat)):
                if entry:
                    answer["folgen"][key] = [dict(zip(("typ", "ziel", "wert"), entry))]

        if "medikit" in words:
            hurt = max((f for f in c["figuren"].values() if f["art"] != "npc" and f.get("anwesend") and not f.get("tot")),
                       key=lambda f: (f["name"].lower().split()[0] in words, f.get("wunden", 0)))
            answer.update(gegenstand="medikit", ziel=hurt["id"], bestaetigung=f"Du versorgst {hurt['name']} mit einem Medikit.")
        elif kind == "angriff" and people:
            target = target or next((f for f in people if f["haltung"] == "feindlich"), people[-1])
            answer.update(art="probe", angriff=True, ziel=target["id"], eigenschaft=traits["gross"], gegenstand=(gear["waffe"] or {}).get("id", ""),
                          bestaetigung=f"Du greifst {target['name']} an.")
            outcome(("schaden", target["id"], "1"), None, self.rng.choice([("alarm", "", ""), ("schaden", figure["id"], "1")]))
        elif kind == "suche":
            block = block or next((b for b in room["bloecke"] if b["behaelter"] and not b["durchsucht"]), None)
            answer.update(art="suche", ziel=block["id"] if block else "", eigenschaft=traits["klein"], lage="leicht", wichtig=False,
                          bestaetigung=f"Du durchsuchst {block['name'] if block else 'den Raum'}.")
        elif kind == "reden_probe" and people:
            target = target or people[0]
            answer.update(art="probe", ziel=target["id"], eigenschaft=traits["schwaeche"] if "Fremden" in figure["eigenschaften"][-1]["text"] else traits["klein"],
                          bestaetigung=f"Du redest auf {target['name']} ein.")
            outcome(("stimmung", target["id"], "freundlich"), ("information", target["id"], target.get("geheimnis") or "Hier stimmt etwas nicht."),
                    ("stimmung", target["id"], "feindlich"))
        elif kind == "gespraech" and people:
            answer.update(art="gespraech", ziel=(target or people[0])["id"], aufwand="neben", bestaetigung=f"Du sprichst mit {(target or people[0])['name']}.")
        elif kind == "nehmen":
            item = next((i for i in room["sichtbar"] if i["name"].lower() in words), None)
            answer.update(aufwand="neben", wichtig=False, bestaetigung=f"Du nimmst mit: {item['name']}." if item else f"Verstanden: {text}")
        elif kind == "ortswechsel":
            answer.update(art="ortswechsel", bestaetigung="Ihr verlasst diesen Ort.")
        elif kind in ("schleichen", "technik"):
            answer.update(art="probe", ziel=block["id"] if block else "", eigenschaft=traits["klein"],
                          bestaetigung="Du schleichst dich voran." if kind == "schleichen" else "Du machst dich an der Technik zu schaffen.")
            outcome(("information", "", "Der Weg ist frei."))
        elif kind == "bewegung":
            answer.update(aufwand="neben", wichtig=False, bestaetigung=f"Du gehst {zone['name'] if zone else 'ein Stück weiter'}.")
        elif kind == "frage":
            answer.update(art="frage", aufwand="neben", bestaetigung="Gute Frage.")
        return answer

    def result(self, c, figure, action, report):
        lines = [line for line in re.split(r"\n+", report) if line]
        intro = [self.rng.choice(DATA["treffer" if lines[0].startswith("Erfolg") else "daneben"])] if lines and re.match("Erfolg|Fehlschlag", lines[0]) else []
        rest = [line for line in lines if not re.match("Erfolg|Fehlschlag", line)]
        return [(None, line) for line in [*intro, *rest]][:4]

    def talk(self, c, figure, action):
        people = {f["id"]: f for f in c["figuren"].values()}
        other = people.get(action["ziel"], {})
        if action["art"] == "gespraech" and other.get("art") == "npc":
            role = next((r for r in DATA["rollen"] if r["rolle"] == other["konzept"]), None)
            if role and other["haltung"] == "freundlich" and self.rng.random() < 0.5:
                return [(other["id"], role["verrat"])]
            line = self.rng.choice(DATA["antworten"][other["haltung"]])
            return [(other["id"], line.format(fraktion=(c.get("fraktionen") or [{"name": "der Konkurrenz"}])[0]["name"]))]
        return [(None, action["grund"] or "Das ist von hier aus schwer zu sagen. Seht euch um oder fragt jemanden.")]

    def enemies(self, report):
        return [(None, line) for line in report.split("\n") if line]

    def aftermath(self, c):
        open_points = [p for p in c["wendepunkte"] if p["status"] == "offen"]
        actions = c.get("aktionen_in_szene", 0)
        done = actions >= 8
        reached = done and open_points
        story = self._story(c)
        if story and len(open_points) == 1:
            # The story ends when the villain is out of the fight. If nobody wants to fight, it ends after some time.
            villain = next((f for f in c["figuren"].values() if f["name"] == story["gegenspieler"]["name"]), None)
            here = villain and villain.get("anwesend") and not villain.get("tot")
            reached = bool(villain) and (villain.get("tot") or here and done and villain["haltung"] in ("neutral", "freundlich") or here and actions >= 30)
            done = done and not here
        return {"wendepunkt": "erreicht" if reached else "offen", "neuer_plan": "", "erinnerungen": [], "ruf": [], "szene": "fertig" if done else "weiter"}

    def upgrades(self, crew):
        result = []
        for f in crew:
            strong = [t for t in f["eigenschaften"] if t["typ"] != "schwaeche"]
            strong = [strong[0], self.rng.choice(strong[1:])]
            known = {t["text"] for t in f["eigenschaften"]}
            new = [t for t in DATA["tricks"] if t not in known] or DATA["tricks"]
            result.append({"figur": f["id"], "vorschlaege": [
                {"typ": "staerken", "eigenschaft": strong[0]["id"], "text": strong[0]["text"]},
                {"typ": "neu", "eigenschaft": "", "text": self.rng.choice(new)},
                {"typ": "staerken", "eigenschaft": strong[1]["id"], "text": strong[1]["text"]}]})
        return {"figuren": result}

    def successor(self, dead):
        data = self.character(None, dead.get("beschreibung", ""))
        while data["name"] == dead["name"]:
            data["name"] = self.name()
        data["twist"] = self.rng.choice(DATA["twists"]).format(neu=data["name"], alt=dead["name"])
        data["last"] = self.rng.choice(DATA["lasten"])
        return data
