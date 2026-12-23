"""Rules of the game: dice, pools, wounds. This module has no I/O."""

import random

# A side is (main symbol, secondary symbol).
# Good dice: (stars, sparks). Threat dice: (cracks, warning lights).
NORMAL = [(1, 0), (1, 0), (0, 1), (0, 1), (1, 1), (0, 0)]
STRONG = [(2, 0), (1, 0), (1, 0), (1, 1), (0, 1), (0, 1)]

DIFFICULTY = {"leicht": 1, "schwer": 3, "fast_unmoeglich": 5}
DIFFICULTY_TEXT = {"leicht": "Leicht", "schwer": "Schwer", "fast_unmoeglich": "Fast unmöglich"}
TRAIT_DICE = {"gross": 2, "klein": 1, "neu": 1}
MAX_TRAIT_DICE = 3

WOUNDS = ["unverletzt", "angeschlagen", "verletzt", "schwer verletzt", "am Boden"]
DOWN = 4


def roll(good, gold=0, threat=0, elite=0, rng=random):
    """Roll the pool. `gold` and `elite` are the parts of the pool that use strong dice."""
    dice = []
    for kind, count, sides in (
        ("gold", gold, STRONG),
        ("gut", good - gold, NORMAL),
        ("elite", elite, STRONG),
        ("bedrohung", threat - elite, NORMAL),
    ):
        for _ in range(max(0, count)):
            main, side = rng.choice(sides)
            dice.append({"art": kind, "haupt": main, "neben": side})
    return evaluate(dice)


def evaluate(dice):
    def total(kinds, field):
        return sum(d[field] for d in dice if d["art"] in kinds)

    stars, sparks = total(("gut", "gold"), "haupt"), total(("gut", "gold"), "neben")
    cracks, lights = total(("bedrohung", "elite"), "haupt"), total(("bedrohung", "elite"), "neben")
    side = "vorteil" if sparks > lights else "bedrohung" if lights > sparks else None
    return {
        "wuerfel": dice,
        "sterne": stars, "risse": cracks, "funken": sparks, "warnlampen": lights,
        "erfolg": stars > cracks, "neben": side,
    }


def build_pool(difficulty, trait=None, item=None, favorable=None, second_main=False, extra_threat=()):
    """Return the pool and the reason for every die. The phone shows the reasons."""
    reasons = [{"grund": "Jede Probe", "gut": 3}]
    good, gold, threat, elite = 3, 0, DIFFICULTY[difficulty], 0
    if trait and trait["typ"] != "schwaeche":
        count = min(trait.get("wuerfel", 1), MAX_TRAIT_DICE)
        good += count
        gold += min(trait.get("gold", 0), count)
        reasons.append({"grund": trait["text"], "gut": count, "gold": min(trait.get("gold", 0), count)})
    if item:
        good += 1
        reasons.append({"grund": item, "gut": 1})
    if favorable:
        good += 1
        reasons.append({"grund": favorable, "gut": 1})
    reasons.append({"grund": DIFFICULTY_TEXT[difficulty] + "e Probe" if difficulty != "fast_unmoeglich"
                    else "Fast unmögliche Probe", "bedrohung": threat})
    if trait and trait["typ"] == "schwaeche":
        threat += 1
        reasons.append({"grund": "Schwäche: " + trait["text"], "bedrohung": 1})
    if second_main:
        threat += 1
        reasons.append({"grund": "Zweite Hauptaktion", "bedrohung": 1})
    for reason, strong in extra_threat:
        threat += 1
        elite += 1 if strong else 0
        reasons.append({"grund": reason, "bedrohung": 1, "elite": 1 if strong else 0})
    return {"gut": good, "gold": gold, "bedrohung": threat, "elite": elite, "gruende": reasons}


def roll_pool(pool, rng=random):
    result = roll(pool["gut"], pool["gold"], pool["bedrohung"], pool["elite"], rng)
    result["gruende"] = pool["gruende"]
    return result


def improve(traits, choice):
    """Use one upgrade. A trait has at most three dice. After that, a normal die becomes a gold die."""
    for trait in traits:
        if trait["id"] == choice.get("eigenschaft") and trait["typ"] != "schwaeche":
            if trait["wuerfel"] < MAX_TRAIT_DICE:
                trait["wuerfel"] += 1
            elif trait.get("gold", 0) < MAX_TRAIT_DICE:
                trait["gold"] = trait.get("gold", 0) + 1
            return trait
    trait = {"id": f"e{len(traits) + 1}", "typ": "neu", "text": choice["text"], "wuerfel": 1, "gold": 0}
    traits.append(trait)
    return trait


# The awards at the end of a story: counter, title, text. The first awards are the most special.
AWARDS = [
    ("ausgeschaltet", "Letztes Argument", "Gegner ausgeschaltet: {n}"),
    ("geheilt", "Ruhige Hand", "Verletzte versorgt: {n}"),
    ("gefunden", "Klebrige Finger", "Fundstücke: {n}"),
    ("geredet", "Gespaltene Zunge", "Gespräche geführt: {n}"),
    ("am_boden", "Zu stur zum Sterben", "Wieder aufgestanden: {n}"),
    ("quote", "Mehr Glück als Verstand", "Geschaffte Proben: {n} Prozent"),
    ("vergeigt", "Würdevoll gescheitert", "Vergeigte Proben: {n}"),
    ("proben", "Selbsterhaltung mangelhaft", "Gewagte Proben: {n}"),
]
# Figures without a claim get one of these awards.
OTHER_AWARDS = [("Stille Teilhabe", "Wenig Worte, voller Anteil."), ("Kaltes Blut", "Blieb ruhig, als es knallte."), ("Kitt der Crew", "Verhinderte Mord an Bord."),
                ("Stilles Wasser", "Sah alles. Sagte nichts."), ("Rückendeckung", "War da, als es zählte."), ("Leere Akte", "Kein Eintrag, kein Zeuge."),
                ("Fluchthilfe", "Kannte den Hinterausgang."), ("Offene Rechnung", "Da kommt noch etwas nach.")]


def awards(figures):
    """Give every figure a different award. The figure with the highest count of the crew has the best claim."""
    counts = {}
    for f in figures:
        c = dict(f.get("werte") or {})
        tests, good = c.get("proben", 0), c.get("erfolge", 0)
        c.update(vergeigt=tests - good, quote=round(100 * good / tests) if tests >= 3 and good * 2 > tests else 0)
        counts[f["id"]] = c
    claims = []
    for rank, (key, title, text) in enumerate(AWARDS):
        best = max((c.get(key, 0) for c in counts.values()), default=0)
        claims += [(-c.get(key, 0) / best, rank, figure_id, title, text.format(n=c[key])) for figure_id, c in counts.items() if c.get(key, 0) > 0]
    result = {}
    for _, _, figure_id, title, text in sorted(claims):
        if figure_id not in result and title not in [a["titel"] for a in result.values()]:
            result[figure_id] = {"titel": title, "text": text}
    others = [f["id"] for f in figures if f["id"] not in result]
    for number, figure_id in enumerate(others):
        title, text = OTHER_AWARDS[number % len(OTHER_AWARDS)]
        result[figure_id] = {"titel": title, "text": text}
    return result


def upgrade_count(traits):
    """Count the upgrades that a figure got after its creation."""
    count = 0
    for trait in traits:
        if trait["typ"] == "schwaeche":
            continue
        base = 0 if trait["typ"] == "neu" else TRAIT_DICE[trait["typ"]]
        count += trait["wuerfel"] - base + trait.get("gold", 0)
    return count


def upgrades_after_death(count):
    """A successor loses 20 percent of the upgrades, but always at least one."""
    return max(0, min(count - 1, int(count * 0.8)))


def enemy_pool(enemy, target, in_cover):
    """Build the pool for the attack of an enemy. Level 1 is a thug and level 3 is an elite enemy."""
    level = enemy.get("gefahr", 1)
    good, threat = 2 + level, 2
    reasons = [{"grund": enemy["name"], "gut": good, "gold": level - 2 if level > 2 else 0},
               {"grund": "Angriff im Gefecht", "bedrohung": 2}]
    if target.get("ausruestung", {}).get("schutz"):
        threat += 1
        reasons.append({"grund": target["ausruestung"]["schutz"]["name"], "bedrohung": 1})
    if in_cover:
        threat += 1
        reasons.append({"grund": "Deckung", "bedrohung": 1})
    return {"gut": good, "gold": 1 if level > 2 else 0, "bedrohung": threat, "elite": 0, "gruende": reasons}


def scene_length(c):
    """Return the number of actions after which a scene must come to its end."""
    return 5 + 2 * sum(f["art"] == "spieler" and f["anwesend"] and not f["tot"] for f in c["figuren"].values())


def max_wounds(figure):
    """Return the number of wounds that take a figure out of the fight."""
    if figure["art"] == "npc":
        return {1: 1, 2: 2, 3: 4}[figure.get("gefahr", 1)]
    return DOWN


def wound_text(figure):
    wounds, limit = figure.get("wunden", 0), max_wounds(figure)
    if wounds <= 0:
        return WOUNDS[0]
    if wounds >= limit:
        return WOUNDS[DOWN]
    return WOUNDS[max(1, round(wounds / limit * DOWN))]
