"""A game master without a language model. It uses keywords and templates, so that the game always runs."""

import re

from . import library, rules

NAMES = ["Rika Voss", "Juno Talbek", "Dax Orlan", "Mirek Sand", "Tessa Quill", "Bo Karras", "Nila Fenn", "Orso Vane", "Pim Hadder", "Zora Lint"]
ROLES = [
    ("Barkeeperin", "neutral", 1, ["weiblich", "alt"], "ihre Ruhe und bezahlte Rechnungen", "Sie hat den Boten des Gegenspielers gestern bedient."),
    ("Hehler", "misstrauisch", 1, ["maennlich", "sanft"], "einen Käufer für heiße Ware", "Er wird erpresst."),
    ("Mechanikerin", "freundlich", 1, ["weiblich", "frech"], "endlich wieder ein ehrliches Schiff reparieren", "Sie kennt einen Geheimgang."),
    ("Zollbeamter", "misstrauisch", 2, ["maennlich", "befehlend"], "eine Beförderung", "Er ist bestechlich."),
    ("Protokolldroide", "neutral", 1, ["droide", "weiblich"], "fehlerfreie Formulare", "Sein Speicher enthält ein gestohlenes Gespräch."),
]
THUGS = [("Kopfgeldjäger", ["maennlich", "bedrohlich"]), ("Wache", ["maennlich", "befehlend"]), ("Schlägerin", ["weiblich", "bedrohlich"]), ("Kampfdroide", ["droide"])]

VERBS = {
    "angriff": r"\b(schie(ß|ss)|feuer|ball(er|ere)|angreif|greife .* an|schlag|hau|stech|trete|box|werfe? .*(messer|granate|flasche))",
    "suche": r"\b(such|durchsuch|untersuch|schau.* (in|unter|hinter)|öffne|durchwühl|plünder)",
    "reden_probe": r"\b(überred|überzeug|feilsch|verhand|bestech|besteche|lüg|täusch|bluff|droh|einschüchter|flirt|charm)",
    "gespraech": r"\b(sag|frag|begrü|erzähl|grü(ß|ss)|rede|sprech)",
    "schleichen": r"\b(schleich|versteck|heimlich|leise)",
    "technik": r"\b(hack|reparier|knack|sabotier|überbrück|starte|manipulier)",
    "ortswechsel": r"\b(gehen wir|wir gehen|verlassen|fliegen|abflug|zurück zum schiff|brechen auf|hauen ab|weiterziehen)",
    "bewegung": r"\b(gehe|laufe|renne|sprinte|springe|klettere|kletter|ducke|deckung)",
}


TRICKS = ["Findet immer einen Fluchtweg", "Erkennt Lügen am Augenzucken", "Kennt die Schleichwege des Rands", "Hört, wenn jemand eine Waffe zieht",
          "Kann mit jedem Tier umgehen", "Merkt sich jedes Gesicht", "Repariert mit Klebeband fast alles", "Bringt müde Leute zum Lachen"]


class Demo:
    def __init__(self, rng):
        self.rng = rng

    def name(self):
        return self.rng.choice(NAMES)

    def character(self, name, text):
        words = (text or "").lower()

        def has(*keys):
            return any(k in words for k in keys)

        strength, weapon, concept = "Kommt aus jeder Klemme wieder heraus", "blaster", "abgebrühter Glücksritter"
        if has("fern", "scharf", "schieß", "schütz", "gewehr"):
            strength, weapon, concept = "Treffsicher aus dem Hinterhalt", "praezisionsgewehr", "Schütze mit ruhiger Hand"
        elif has("nah", "stark", "kämpf", "schläg", "prügel"):
            strength, weapon, concept = "Räumt jede Kneipe allein auf", "schockstab", "Haudrauf mit Herz"
        elif has("technik", "bastel", "hack", "mechan", "repar"):
            strength, weapon, concept = "Bringt jede Maschine zum Laufen", "schraubenschluessel", "Bastler mit Ölfingern"
        elif has("red", "charm", "händler", "schmugg", "lüg"):
            strength, weapon, concept = "Verkauft Sand in der Wüste", "blaster", "redseliger Schmuggler"
        elif has("schleich", "dieb", "heimlich"):
            strength, weapon, concept = "Bewegt sich lautlos wie Staub", "energieklinge", "leiser Langfinger"
        weakness = ("Redet nicht gern mit Fremden" if has("schüchtern", "still", "ruhig") else
                    "Verliert schnell die Geduld" if has("wütend", "aufbrausend", "ungeduldig") else
                    "Kann keiner Wette widerstehen")
        gadgets = self.rng.sample([i["id"] for i in library.ITEMS["gadget"]], 2)
        return {"name": name or self.name(), "konzept": concept, "grosse_staerke": strength,
                "kleine_staerke_1": "Kennt in jedem Hafen jemanden", "kleine_staerke_2": "Behält unter Druck die Nerven",
                "schwaeche": weakness, "waffe": weapon, "waffe_zusatz": "", "schutz": self.rng.choice(library.ITEMS["schutz"])["id"],
                "gadget_1": gadgets[0], "gadget_2": gadgets[1], "aussehen": {}, "stimme": [],
                "frage": "Wem schuldest du noch Geld, und warum?"}

    def follow_up(self, figure, answer):
        return {"aufhaenger": f"{figure['name']} hat erzählt: {answer}",
                "frage": "" if figure.get("aufhaenger") else "Und wen hast du zu Hause zurückgelassen?"}

    def campaign(self, c, points):
        plot = [("Ein lukrativer Auftrag", "Die Crew soll eine versiegelte Kiste abholen. Jemand anderes will sie auch."),
                ("Die falsche Fracht", "In der Kiste liegt etwas, das es nicht geben dürfte."),
                ("Ein alter Bekannter", "Jemand aus der Vergangenheit der Crew steht auf der falschen Seite."),
                ("Der Verrat", "Ein Verbündeter verkauft die Crew an die Schwarze Reederei."),
                ("Die Spur nach oben", "Die Crew findet heraus, wer wirklich hinter allem steckt."),
                ("Der Überfall", "Die Reederei greift das Versteck der Crew an."),
                ("Der letzte Verbündete", "Eine Fraktion ist bereit zu helfen, aber zu einem hohen Preis.")]
        end = ("Showdown am Rand", "Die Crew stellt Varo Kesh in seiner Zentrale.")
        return {"titel": "Heiße Fracht am Rand", "thema": "Eine harmlose Lieferung macht die Crew zum Ziel einer ganzen Reederei.",
                "gegenspieler": {"name": "Varo Kesh", "beschreibung": "Chef der Schwarzen Reederei, höflich und gnadenlos.",
                                 "ziel": "Er will den Handel am ganzen Rand kontrollieren."},
                "fraktionen": [{"name": "Schwarze Reederei", "beschreibung": "Ein Kartell mit eigener Flotte."},
                               {"name": "Freie Lotsen", "beschreibung": "Ein stures Bündnis kleiner Frachter."}],
                "wendepunkte": [{"titel": t, "text": x} for t, x in [*plot[:points - 1], end]],
                "bedrohung": {"name": "Die Reederei schließt die Häfen", "beschreibung": "Immer mehr Häfen fallen."}}

    def scene(self, c, budget):
        done = c.get("szene", 0)
        place = ["hafenbar", "lagerhalle", "marktplatz", "landebucht", "kontrollraum", "gasse", "versteck"][done % 7]
        role = self.rng.choice(ROLES)
        taken = " ".join(f["name"] for f in c["figuren"].values())
        free = [n.split()[0] for n in NAMES if n.split()[0] not in taken] or ["Die Fremde"]
        people = [{"name": self.rng.choice(free), "rolle": role[0], "haltung": role[1], "gefahr": role[2], "waffe": "blaster", "ziel": role[4],
                   "geheimnis": role[5], "stimme": role[3], "aussehen": {"art": "droide"} if "droide" in role[3] else {}}]
        if done % 2 == 1 or done == 0:
            for i in range(min(3, budget)):
                thug, voice = self.rng.choice(THUGS)
                people.append({"name": f"{thug} {i + 1}", "rolle": f"{thug} der Schwarzen Reederei", "haltung": "misstrauisch",
                               "gefahr": min(2, budget) if i == 0 else 1, "waffe": self.rng.choice(["blaster", "schockstab"]), "ziel": "die Crew im Auge behalten", "geheimnis": "", "stimme": voice,
                               "aussehen": {"art": "droide", "kleidung": "panzer"} if "droide" in voice else {"kleidung": "uniform"}})
        return {"ort": place, "name": library.PLACES[place]["name"], "groesse": "mittel", "gegenstaende": "viele",
                "bestimmte_gegenstaende": [{"name": "Versiegelte Frachtpapiere", "sichtbarkeit": "versteckt", "wichtig": True, "platz": ""},
                                           {"name": "Steckbrief der Crew", "sichtbarkeit": "offensichtlich", "wichtig": False, "platz": ""}],
                "figuren": people, "ziel": "Die Crew sucht die Frachtpapiere, und sie ist nicht allein.", "reise": done % 2 == 0 and done > 0}

    def opening(self, c):
        room = c["raeume"][c["raum"]]
        people = [f for f in c["figuren"].values() if f["art"] == "npc" and f.get("anwesend") and not f.get("tot")]
        lines = [(None, f"Ihr betretet {room['name']}."), (None, "Neonlicht flackert über zerkratztes Metall, und die Luft schmeckt nach Maschinenöl.")]
        if room["sichtbar"]:
            lines.append((None, f"Euch fällt sofort etwas auf: {room['sichtbar'][0]['name']}."))
        if people:
            lines.append((people[0]["id"], "Euch habe ich hier noch nie gesehen. Was wollt ihr?"))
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
        return [(None, line) for line in re.split(r"\n+", report) if line and not line.startswith("Wurf")][:4]

    def talk(self, c, figure, action):
        people = {f["id"]: f for f in c["figuren"].values()}
        if action["art"] == "gespraech" and people.get(action["ziel"], {}).get("art") == "npc":
            other = people[action["ziel"]]
            line = {"feindlich": "Kein Wort mehr, sonst knallt es.", "misstrauisch": "Wer fragt das? Und was springt für mich dabei heraus?",
                    "neutral": "Kommt darauf an, was ihr zahlt.", "freundlich": "Für euch immer. Haltet die Augen offen, hier sind Leute von der Reederei."}
            return [(other["id"], line[other["haltung"]])]
        return [(None, action["grund"] or "Das ist von hier aus schwer zu sagen. Seht euch um oder fragt jemanden.")]

    def enemies(self, report):
        return [(None, line) for line in report.split("\n") if line]

    def aftermath(self, c):
        open_points = [p for p in c["wendepunkte"] if p["status"] == "offen"]
        done = c.get("aktionen_in_szene", 0) >= 8
        return {"wendepunkt": "erreicht" if done and open_points else "offen", "neuer_plan": "", "erinnerungen": [], "ruf": [], "szene": "fertig" if done else "weiter"}

    def upgrades(self, crew):
        result = []
        for f in crew:
            strong = [t for t in f["eigenschaften"] if t["typ"] != "schwaeche"]
            known = {t["text"] for t in f["eigenschaften"]}
            new = [t for t in TRICKS if t not in known] or TRICKS
            result.append({"figur": f["id"], "vorschlaege": [
                {"typ": "staerken", "eigenschaft": strong[0]["id"], "text": f"Noch besser: {strong[0]['text']}"},
                {"typ": "neu", "eigenschaft": "", "text": self.rng.choice(new)},
                {"typ": "staerken", "eigenschaft": strong[1]["id"], "text": f"Noch besser: {strong[1]['text']}"}]})
        return {"figuren": result}

    def successor(self, dead):
        data = self.character(None, dead.get("beschreibung", ""))
        while data["name"] == dead["name"]:
            data["name"] = self.name()
        data["kleine_staerke_1"], data["kleine_staerke_2"] = "Merkt sich jedes Gesicht", "Improvisiert mit Schrott"
        data["twist"] = f"{data['name']} ist mit {dead['name']} aufgewachsen und hat jahrelang nichts von sich hören lassen."
        data["last"] = "Ein Kopfgeld aus einem anderen System."
        return data
