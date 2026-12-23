"""Room generator. The game master gives a few key data and this module makes the room."""

import random
import uuid
from collections import deque

from . import library

SIZES = {"klein": (9, 7, 3), "mittel": (12, 8, 4), "gross": (15, 9, 5)}
AMOUNT = {"wenige": 2, "mittel": 4, "viele": 7}
MAX_FINDS = {"klein": 2, "mittel": 3, "gross": 4}
WILD = ("wueste", "eis", "wald")
STEPS = ((1, 0), (-1, 0), (0, 1), (0, -1))


def _cells(x, z, b, t):
    return [(x + i, z + j) for i in range(b) for j in range(t)]


class _Grid:
    def __init__(self, width, depth):
        self.width, self.depth = width, depth
        self.blocked, self.keep = set(), set()

    def inside(self, cell):
        return 0 <= cell[0] < self.width and 0 <= cell[1] < self.depth

    def free_cells(self, blocked=None):
        blocked = self.blocked if blocked is None else blocked
        return [(x, z) for x in range(self.width) for z in range(self.depth) if (x, z) not in blocked]

    def connected(self, blocked):
        """Return True if a figure can walk from each free cell to every other free cell."""
        free = set(self.free_cells(blocked))
        if not free:
            return False
        seen, queue = set(), deque([next(iter(free))])
        while queue:
            cell = queue.popleft()
            if cell in seen or cell not in free:
                continue
            seen.add(cell)
            queue.extend((cell[0] + dx, cell[1] + dz) for dx, dz in STEPS)
        return len(seen) == len(free)

    def can_place(self, cells):
        if any(not self.inside(c) or c in self.blocked or c in self.keep for c in cells):
            return False
        return self.connected(self.blocked | set(cells))


def _candidates(grid, block, rng):
    b, t = block["b"], block["t"]
    where, gap = block["wo"], block.get("abstand", 0)
    spots = []
    if where == "hinten":
        spots = [(x, gap, b, t, 0) for x in range(grid.width - b + 1)]
    elif where == "rand":
        spots = [(x, 0, b, t, 0) for x in range(grid.width - b + 1)]
        for z in range(1, grid.depth - b - 1):
            spots += [(0, z, t, b, 90), (grid.width - t, z, t, b, 270)]
    else:
        spots = [(x, z, b, t, 0) for x in range(1, grid.width - b) for z in range(2, grid.depth - t)]
    # A tall block near the camera hides the figures.
    if block["hoehe"] > 1.3:
        spots = [s for s in spots if s[1] + s[3] <= grid.depth * 0.6 or s[0] == 0 or s[0] + s[2] == grid.width]
    rng.shuffle(spots)
    return spots


def _doors(grid, place, rng):
    outside, wild = place["aussen"], place.get("kulisse") in WILD
    doors = [{"seite": "hinten", "x": rng.randrange(1, grid.width - 1), "z": 0, "name": "der Pfad hinten" if wild else "die Tür hinten"}]
    side = rng.choice(["links", "rechts"])
    z = rng.randrange(grid.depth // 2, grid.depth - 1)
    doors.append({"seite": side, "x": 0 if side == "links" else grid.width - 1, "z": z,
                  "name": "der Weg nach " + side if outside else "die Seitentür " + side})
    for door in doors:
        x, z = door["x"], door["z"]
        grid.keep |= {(x, z), (x, z + 1)} if door["seite"] == "hinten" else {
            (x, z), (x + (1 if door["seite"] == "links" else -1), z)}
    return doors


def _item_from_spec(spec, number):
    # An important item belongs to the story. It is equipment only if the name is exactly the same.
    item_id = spec.get("id") or library.find_item(str(spec.get("name") or ""), exact=bool(spec.get("wichtig")))
    base = library.make_item(item_id) if item_id else None
    name = str(spec.get("name") or (base or {}).get("name") or "Unbekannter Gegenstand")[:60]
    kind = "medikit" if "medikit" in name.lower() else "treibstoff" if "treibstoff" in name.lower() else None
    return {"nr": f"g{number}", "name": name, "gegenstand": base, "art": kind or ("ausruestung" if base else "story"),
            "wichtig": bool(spec.get("wichtig"))}


def _match_block(blocks, text):
    words = text.lower()
    for block in blocks:
        name = block["name"].lower()
        if name in words or name[:5] in words or library.BLOCKS[block["typ"]].get("suchname", "???") in words:
            return block
    return None


def generate(spec, rng=random):
    """Make a room. Return the room and a list of notes for the game master."""
    notes = []
    kind = spec.get("ort") if spec.get("ort") in library.PLACES else rng.choice(list(library.PLACES))
    place = library.PLACES[kind]
    size = spec.get("groesse") if spec.get("groesse") in SIZES else "mittel"
    width, depth, zone_count = SIZES[size]
    grid = _Grid(width, depth)
    doors = _doors(grid, place, rng)

    blocks, names = [], {}
    # The blocks at the rear wall and the large blocks have the least free places. Place them first.
    wanted = sorted(place["pflicht"], key=lambda k: (library.BLOCKS[k]["wo"] != "hinten", -library.BLOCKS[k]["b"] * library.BLOCKS[k]["t"]))
    optional = list(place["wahl"])
    rng.shuffle(optional)
    amount = AMOUNT.get(spec.get("gegenstaende"), 4) + (1 if size == "gross" else 0)
    wanted += optional[:amount]
    for kind_id in wanted:
        block = library.BLOCKS[kind_id]
        for x, z, b, t, turn in _candidates(grid, block, rng):
            cells = _cells(x, z, b, t)
            if grid.can_place(cells):
                grid.blocked |= set(cells)
                names[kind_id] = names.get(kind_id, 0) + 1
                blocks.append({"id": f"b{len(blocks) + 1}", "typ": kind_id, "nr": names[kind_id], "name": block["name"],
                               "x": x, "z": z, "b": b, "t": t, "h": block["hoehe"], "dreh": turn,
                               "behaelter": bool(block.get("behaelter")), "deckung": bool(block.get("deckung")),
                               "bedienbar": bool(block.get("bedienbar")), "inhalt": [], "durchsucht": False})
                break
    for block in blocks:
        if names[block["typ"]] > 1:
            block["name"] = f"{block['name']} {block['nr']}"

    room = {
        "id": uuid.uuid4().hex[:8], "ort": kind, "name": str(spec.get("name") or place["name"])[:40],
        "groesse": size, "breite": width, "tiefe": depth, "stil": place["stil"], "aussen": place["aussen"],
        "kulisse": place.get("kulisse", ""), "wetter": place.get("wetter", ""), "licht": rng.choice(place["licht"]),
        "schild": rng.choice(place["schild"] or [""]), "tueren": doors, "bloecke": blocks,
        "sichtbar": [], "alarm": False,
    }
    room["zonen"] = _zones(grid, room, zone_count, rng)
    _place_items(room, spec, rng, notes)
    return room, notes


def _zones(grid, room, count, rng):
    free = grid.free_cells()
    door = room["tueren"][0]
    start = "am Pfad" if room["kulisse"] in WILD else "an der Tür"
    anchors = [{"name": start, "x": door["x"], "z": min(door["z"] + 1, room["tiefe"] - 1), "deckung": False}]
    ranked = sorted((b for b in room["bloecke"] if library.BLOCKS[b["typ"]].get("zone")),
                    key=lambda b: (not b["deckung"], -b["b"] * b["t"]))
    seen = {start}
    for block in ranked:
        name = library.BLOCKS[block["typ"]]["zone"]
        if name in seen:
            continue
        cx, cz = block["x"] + block["b"] / 2 - 0.5, block["z"] + block["t"] / 2 - 0.5
        if all(abs(a["x"] - cx) + abs(a["z"] - cz) >= 2.5 for a in anchors):
            anchors.append({"name": name, "x": cx, "z": cz, "deckung": block["deckung"], "block": block["id"]})
            seen.add(name)
        if len(anchors) == count - 1:
            break
    middle = {"name": "in der Mitte", "x": room["breite"] / 2 - 0.5, "z": room["tiefe"] - 2.5, "deckung": False}
    anchors.append(middle)

    while True:
        zones = [{"id": f"z{i + 1}", "name": a["name"], "deckung": a["deckung"], "zellen": [], "nachbarn": [],
                  "_a": (a["x"], a["z"])} for i, a in enumerate(anchors)]
        owner = {}
        for cell in free:
            zone = min(zones, key=lambda q: (cell[0] - q["_a"][0]) ** 2 + (cell[1] - q["_a"][1]) ** 2)
            owner[cell] = zone
            zone["zellen"].append(list(cell))
        # A zone must have space for some figures. Remove the anchor of a zone that is too small.
        small = [i for i, z in enumerate(zones) if len(z["zellen"]) < 4]
        if not small or len(zones) <= 2:
            break
        del anchors[small[-1]]
    for cell, zone in owner.items():
        for dx, dz in STEPS:
            other = owner.get((cell[0] + dx, cell[1] + dz))
            if other and other is not zone and other["id"] not in zone["nachbarn"]:
                zone["nachbarn"].append(other["id"])
                other["nachbarn"].append(zone["id"]) if zone["id"] not in other["nachbarn"] else None
    for zone in zones:
        ax, az = zone.pop("_a")
        # Figures stand near the anchor and preferably in front of a block, where the camera sees them.
        zone["zellen"].sort(key=lambda c: (c[0] - ax) ** 2 + (c[1] - az - 0.8) ** 2)
        zone["zellen"] = zone["zellen"][:12]
        zone["x"] = sum(c[0] for c in zone["zellen"][:6]) / len(zone["zellen"][:6])
        zone["z"] = sum(c[1] for c in zone["zellen"][:6]) / len(zone["zellen"][:6])
    return zones


def _place_items(room, spec, rng, notes):
    containers = [b for b in room["bloecke"] if b["behaelter"]]
    number, finds = 0, 0
    limit = MAX_FINDS[room["groesse"]] + 2
    for entry in spec.get("bestimmte_gegenstaende") or []:
        number += 1
        item = _item_from_spec(entry, number)
        if not item["wichtig"]:
            finds += 1
            if finds > limit:
                notes.append(f"Zu viel Beute: „{item['name']}“ liegt nicht im Raum.")
                continue
        target = _match_block(room["bloecke"], str(entry.get("platz") or ""))
        if entry.get("sichtbarkeit") == "offensichtlich" or not containers:
            if not containers and entry.get("sichtbarkeit") != "offensichtlich":
                notes.append(f"Kein Versteck im Raum: „{item['name']}“ liegt offen da.")
            shelf = target or next((b for b in rng.sample(room["bloecke"], len(room["bloecke"]))
                                    if library.BLOCKS[b["typ"]].get("ablage")), None)
            item["platz"] = shelf["name"] if shelf else "Boden"
            item["block"] = shelf["id"] if shelf else None
            if not shelf:
                item["zelle"] = rng.choice(room["zonen"][-1]["zellen"])
            room["sichtbar"].append(item)
        elif target and target["behaelter"]:
            target["inhalt"].append(item)
        else:
            # An important item can be in two or three places. The first search that succeeds finds it.
            count = min(len(containers), rng.choice([2, 3])) if item["wichtig"] else 1
            for block in rng.sample(containers, count):
                block["inhalt"].append(dict(item))
    for block in containers:
        number += 1
        chance = rng.random()
        if block["inhalt"] or chance > 0.6 or finds >= limit:
            continue
        if chance < 0.08:
            block["inhalt"].append({"nr": f"g{number}", "name": "Medikit", "art": "medikit", "wichtig": False})
            finds += 1
        elif chance < 0.14:
            block["inhalt"].append({"nr": f"g{number}", "name": "Treibstoffzelle", "art": "treibstoff", "wichtig": False})
            finds += 1
        elif chance < 0.22:
            item = library.random_find(rng)
            block["inhalt"].append({"nr": f"g{number}", "name": item["name"], "art": "ausruestung",
                                    "gegenstand": item, "wichtig": False})
            finds += 1
        else:
            block["inhalt"].append({"nr": f"g{number}", "name": rng.choice(library.ITEMS["kleinkram"]),
                                    "art": "kleinkram", "wichtig": False})


def search(room, block_id):
    """Empty a container. An important item then disappears from all its other places."""
    block = next((b for b in room["bloecke"] if b["id"] == block_id), None)
    if not block:
        return []
    found, block["inhalt"], block["durchsucht"] = block["inhalt"], [], True
    for item in found:
        if item["wichtig"]:
            for other in room["bloecke"]:
                other["inhalt"] = [i for i in other["inhalt"] if i["nr"] != item["nr"]]
    return found


def reveal(room, item_name, block_id):
    """A figure tells where an item is. From now on, only this place is correct."""
    hit = None
    for block in room["bloecke"]:
        for item in list(block["inhalt"]):
            if item["wichtig"] and item_name.lower() in item["name"].lower():
                hit = item
                block["inhalt"].remove(item)
    target = next((b for b in room["bloecke"] if b["id"] == block_id and b["behaelter"]), None)
    if hit and target:
        target["inhalt"].append(hit)
    return bool(hit and target)


def describe(room, secret=False):
    """List what is really in the room. Only the game master gets the secret part."""
    things = ", ".join(b["name"] + (" (durchsucht)" if b["durchsucht"] else "") for b in room["bloecke"])
    lines = [f"Ort: {room['name']} ({library.PLACES[room['ort']]['name']}, {room['groesse']}).",
             f"Einrichtung: {things}.",
             "Ausgänge: " + ", ".join(d["name"] for d in room["tueren"]) + "."]
    if room["sichtbar"]:
        lines.append("Offen zu sehen: " + ", ".join(f"{i['name']} ({i['platz']})" for i in room["sichtbar"]) + ".")
    if room["alarm"]:
        lines.append("Der Alarm läuft.")
    if secret:
        hidden = {}
        for block in room["bloecke"]:
            for item in block["inhalt"]:
                if item["art"] != "kleinkram":
                    hidden.setdefault(item["name"], []).append(block["name"])
        if hidden:
            lines.append("GEHEIM, nicht verraten: " + "; ".join(f"{n} in {' oder '.join(p)}" for n, p in hidden.items()) + ".")
    return "\n".join(lines)


def zone_path(room, start, goal):
    """Return the number of zones between two zones."""
    zones = {z["id"]: z for z in room["zonen"]}
    if start not in zones or goal not in zones:
        return 1
    seen, queue = {start}, deque([(start, 0)])
    while queue:
        zone, steps = queue.popleft()
        if zone == goal:
            return steps
        for other in zones[zone]["nachbarn"]:
            if other not in seen:
                seen.add(other)
                queue.append((other, steps + 1))
    return 9
