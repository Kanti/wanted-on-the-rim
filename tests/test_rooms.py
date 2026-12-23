import random

import pytest

from rim import library, rooms

SPEC = {"groesse": "klein", "gegenstaende": "viele", "bestimmte_gegenstaende": [
    {"name": "Frachtpapiere", "wichtig": True, "sichtbarkeit": "versteckt"},
    {"name": "Steckbrief von Kai", "sichtbarkeit": "offensichtlich", "platz": "an der Wand"},
    {"name": "Medikit", "sichtbarkeit": "versteckt"}]}


@pytest.mark.parametrize("place", list(library.PLACES))
@pytest.mark.parametrize("size", list(rooms.SIZES))
def test_rooms_are_valid(place, size):
    for seed in range(25):
        room, _ = rooms.generate({**SPEC, "ort": place, "groesse": size}, random.Random(seed))
        blocked = [c for b in room["bloecke"] for c in rooms._cells(b["x"], b["z"], b["b"], b["t"])]
        assert len(blocked) == len(set(blocked)), "blocks must not overlap"
        types = [b["typ"] for b in room["bloecke"]]
        assert set(library.PLACES[place]["pflicht"]) <= set(types), (seed, types)
        assert 2 <= len(room["zonen"]) <= rooms.SIZES[size][2]
        ids = [z["id"] for z in room["zonen"]]
        assert all(rooms.zone_path(room, ids[0], i) < 9 for i in ids)
        for zone in room["zonen"]:
            assert len(zone["zellen"]) >= 2
            assert not {tuple(c) for c in zone["zellen"]} & set(blocked)


def test_important_item_is_in_one_place_after_the_search():
    room, _ = rooms.generate({**SPEC, "ort": "lagerhalle", "groesse": "gross"}, random.Random(3))
    places = [b["id"] for b in room["bloecke"] if any(i["name"] == "Frachtpapiere" for i in b["inhalt"])]
    assert len(places) in (2, 3)
    assert any(i["name"] == "Frachtpapiere" for i in rooms.search(room, places[0]))
    assert not any(i["wichtig"] for b in room["bloecke"] for i in b["inhalt"])
    assert rooms.search(room, places[0]) == []


def test_revealed_place_is_the_only_place():
    room, _ = rooms.generate({**SPEC, "ort": "hafenbar"}, random.Random(5))
    target = next(b for b in room["bloecke"] if b["behaelter"])
    assert rooms.reveal(room, "Frachtpapiere", target["id"])
    assert [b["id"] for b in room["bloecke"] if any(i["wichtig"] for i in b["inhalt"])] == [target["id"]]


def test_too_much_loot_is_rejected():
    spec = {"ort": "hafenbar", "groesse": "klein", "bestimmte_gegenstaende": [{"name": f"Blaster {i}"} for i in range(9)]}
    _, notes = rooms.generate(spec, random.Random(1))
    assert len(notes) == 5


def test_secret_items_are_only_in_the_secret_text():
    room, _ = rooms.generate({**SPEC, "ort": "hafenbar"}, random.Random(2))
    assert "Frachtpapiere" not in rooms.describe(room)
    assert "Frachtpapiere" in rooms.describe(room, secret=True)
    assert "Steckbrief von Kai" in rooms.describe(room)
