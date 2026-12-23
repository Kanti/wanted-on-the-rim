"""Read the prepared library. During play, the game master only combines these parts."""

import json
import random
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _load(name):
    return json.loads((ROOT / "library" / f"{name}.json").read_text(encoding="utf-8"))


ITEMS = _load("items")
BLOCKS = _load("blocks")
PLACES = _load("places")
LOOKS = _load("looks")
VOICES = _load("voices")
DEMO = _load("demo")
VOICE = {voice["id"]: voice for voice in VOICES}
NARRATOR = next(v["id"] for v in VOICES if v.get("erzaehler"))

SLOTS = ("waffe", "schutz", "gadget")
BY_ID = {item["id"]: {**item, "slot": slot} for slot in SLOTS for item in ITEMS[slot]}
ADDONS = {addon["id"]: addon for addon in ITEMS["zusatz"]}


def weapon(item_id):
    """Return the weapon with this ID, or None for a figure that has no weapon."""
    item = BY_ID.get(item_id) if isinstance(item_id, str) else None
    return item if item and item["slot"] == "waffe" else None


def attack(item):
    """Return the kind of the attack: a shot, a throw or a strike. The TV shows each kind in a different way."""
    tags = (item or {}).get("tags") or []
    return "schuss" if "schuss" in tags else "wurf" if "wurf" in tags else "schlag"


def make_item(item_id, addon_id=None):
    """Make an item instance. An item and an addon together are a variant."""
    base = BY_ID.get(item_id)
    if not base:
        return None
    item = {k: base[k] for k in ("id", "name", "slot", "bild", "wirkung")}
    item["tags"] = list(base["tags"])
    item["schaden"] = base.get("schaden", 0)
    addon = ADDONS.get(addon_id)
    if addon and fits(addon, base):
        item["zusatz"] = addon_id
        item["name"] = f"{base['name']} mit {addon['name']}"
        item["wirkung"] = f"{base['wirkung']} {addon['wirkung']}"
        item["tags"] += addon["tags"]
        if "schwer" in addon["tags"]:
            item["schaden"] = max(2, item["schaden"])
    return item


def fits(addon, base):
    return any(f in base["tags"] or f == base["slot"] for f in addon["fuer"])


def addons(item_id):
    """Return the addons that fit an item."""
    return [a for a in ITEMS["zusatz"] if item_id in BY_ID and fits(a, BY_ID[item_id])]


def find_item(text, exact=False):
    """Find the item that a free text means. Return None if nothing fits. `exact` needs the full name of the item."""
    words = " ".join(text.lower().split())
    if len(words) <= 3:
        return None
    names = {i: item["name"].lower() for i, item in BY_ID.items()}
    full = [i for i, name in names.items() if re.search(rf"\b{re.escape(name)}\b", words)]
    if full:
        return max(full, key=lambda i: len(names[i]))
    part = [] if exact else [i for i, name in names.items() if re.search(rf"\b{re.escape(words)}\b", name)]
    return min(part, key=lambda i: len(names[i])) if part else None


def random_find(rng=random):
    slot = rng.choice(["waffe", "schutz", "gadget", "gadget"])
    base = rng.choice(ITEMS[slot])
    addons = [a["id"] for a in ITEMS["zusatz"] if fits(a, {**base, "slot": slot})]
    return make_item(base["id"], rng.choice(addons) if addons and rng.random() < 0.5 else None)


def normalize_look(look, rng=random):
    """Replace every missing or unknown part with a random part from the library."""
    look = look or {}
    result = {}
    for part, options in LOOKS.items():
        value = look.get(part)
        result[part] = value if value in options else rng.choice(options)
    second = look.get("farbe2")
    result["farbe2"] = second if second in LOOKS["farbe"] else rng.choice(LOOKS["farbe"])
    return result


def pick_voice(tags, taken=(), rng=random):
    """Select the voice with the most common tags. Prefer voices that no important figure uses."""
    tags = {str(t).lower().replace("ä", "ae").replace("ü", "ue").replace("ö", "oe") for t in tags or []}
    voices = [v for v in VOICES if not v.get("erzaehler") and ("droide" in v["tags"]) == ("droide" in tags)]
    gender = tags & {"maennlich", "weiblich"}
    if gender:
        voices = [v for v in voices if gender & set(v["tags"])]
    free = [v for v in voices if v["id"] not in taken] or voices
    best = max(len(tags & set(v["tags"])) for v in free)
    return rng.choice([v for v in free if len(tags & set(v["tags"])) == best])["id"]
