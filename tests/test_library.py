"""Make sure that the library is complete: every entry has a drawing or a 3D model, and the engine understands it."""

import json
import random
import re

import pytest

from rim import library, rooms
from rim.demo import VERBS, Demo

ROOT = library.ROOT
TV = {name: (ROOT / "web/tv" / f"{name}.js").read_text(encoding="utf-8") for name in ("blocks", "furniture", "scene", "kit")}
FIGURE = (ROOT / "web/shared/figure.js").read_text(encoding="utf-8")
WEAPONS = (ROOT / "web/shared/weapons.js").read_text(encoding="utf-8")
STYLES = TV["scene"].split("const STYLES = {")[1].split("\n};")[0]


def test_every_block_has_a_model():
    models = set(re.findall(r"^  (\w+)\(g", TV["blocks"] + TV["furniture"], re.M))
    assert set(library.BLOCKS) == models


def test_every_weapon_has_a_drawing():
    drawings = set(re.findall(r"^  (\w+)[:(]", WEAPONS.split("const WEAPONS = {")[1].split("\n};")[0], re.M))
    assert {w["id"] for w in library.ITEMS["waffe"]} <= drawings


def test_the_browser_bundle_has_all_parts_of_three():
    bundle = (ROOT / "web/vendor/three/three.min.js").read_text(encoding="utf-8")
    exported = set(re.findall(r"\bas (\w+)", bundle[bundle.rindex("export{"):]))
    used = set(re.findall(r"\bT\.(\w+)", "".join(TV.values())))
    assert used and used <= exported


def test_ids_and_names_are_unique():
    for entries in ([*library.BY_ID.values()], library.ITEMS["zusatz"]):
        for key in ("id", "name"):
            values = [e[key] for e in entries]
            assert len(values) == len(set(values))
    assert len(library.ITEMS["kleinkram"]) == len(set(library.ITEMS["kleinkram"]))


def test_every_addon_fits_an_item():
    for addon in library.ITEMS["zusatz"]:
        assert any(library.fits(addon, item) for item in library.BY_ID.values()), addon["id"]


def test_every_weapon_has_a_kind_of_attack():
    kinds = {w["id"]: library.attack(w) for w in library.ITEMS["waffe"]}
    assert set(kinds.values()) == {"schuss", "wurf", "schlag"}
    assert kinds["blaster"] == "schuss"
    for weapon in library.ITEMS["waffe"]:
        assert weapon["schaden"] in (1, 2)


def test_find_item_uses_complete_words():
    assert library.find_item("ein alter Blaster") == "blaster"
    assert library.find_item("ein schwerer Blaster") == "schwerer_blaster"
    assert library.find_item("Enterhaken") == library.find_item("ein Enterhaken, bitte") == "enterhaken"
    assert library.find_item("xy") is None
    assert library.find_item("Frachtpapiere") is None
    assert library.find_item("kit", exact=True) is None


@pytest.mark.parametrize("place", list(library.PLACES))
def test_places_are_complete(place):
    data = library.PLACES[place]
    assert {*data["pflicht"], *data["wahl"]} <= set(library.BLOCKS)
    assert re.search(rf"^  {data['stil']}: ", STYLES, re.M)
    assert data["licht"] and all(re.fullmatch("#[0-9a-f]{6}", color) for pair in data["licht"] for color in pair)
    assert isinstance(data["schild"], list)
    if data["aussen"]:
        assert data["kulisse"] in ("stadt", "hafen", "wueste", "wald", "eis", "meer")
    assert data.get("wetter", "") in ("", "regen", "staub", "schnee", "sporen")


def test_wild_places_have_a_path_and_no_door():
    room, _ = rooms.generate({"ort": "dschungel"})
    assert "Pfad" in room["tueren"][0]["name"]
    assert room["zonen"][0]["name"] == "am Pfad"


def test_json_is_readable():
    for file in (ROOT / "library").glob("*.json"):
        text = file.read_text(encoding="utf-8")
        assert json.loads(text) and "\t" not in text


def test_every_look_has_a_drawing():
    heads = (ROOT / "web/shared/heads.js").read_text(encoding="utf-8")
    paper = (ROOT / "web/shared/paper.js").read_text(encoding="utf-8")
    keys = lambda text, name: set(re.findall(r"(?:^  |, )(\w+)[:(]", text.split(f"const {name} = {{")[1].split("\n};")[0], re.M))
    looks = library.LOOKS
    assert set(looks["art"]) <= keys(heads, "PEOPLES") and set(looks["art"]) <= keys(paper, "SKIN")
    assert set(looks["frisur"]) - {"glatze", "locken", "undercut", "dreads", "zoepfe"} <= keys(heads, "FRONT") | keys(heads, "HAT")
    assert set(looks["extra"]) - {"nichts", "bart", "schnurrbart"} <= keys(heads, "EXTRA")
    assert set(looks["farbe"]) <= keys(paper, "COLORS") and set(looks["haarfarbe"]) <= keys(paper, "HAIR")
    assert all(f'"{haut}"' in paper for haut in looks["haut"])
    assert all(f'"{cloth}"' in FIGURE for cloth in looks["kleidung"] if cloth != "robe")


def test_voices():
    built_in = {"M1", "M2", "M3", "M4", "M5", "F1", "F2", "F3", "F4", "F5"}
    for voice in library.VOICES:
        assert set(voice.get("mix") or {voice["id"]: 1}) <= built_in
        assert 0.8 < voice.get("tempo", 1) < 1.25 and 0.8 < voice.get("hoehe", 1) < 1.25
        assert voice["name"] and {"maennlich", "weiblich"} & set(voice["tags"])
    for seed in range(30):
        rng = random.Random(seed)
        assert "droide" in library.VOICE[library.pick_voice(["droide", "maennlich"], (), rng)]["tags"]
        assert "droide" not in library.VOICE[library.pick_voice(["weiblich", "alt"], (), rng)]["tags"]


def test_the_demo_data_fits_the_library():
    data = library.DEMO
    weapons = {w["id"] for w in library.ITEMS["waffe"]}
    tags = {t for v in library.VOICES for t in v["tags"]}
    villains = [story["gegenspieler"] for story in data["kampagnen"]]
    for entry in [*data["rollen"], *data["schlaeger"], *villains]:
        assert set(entry["stimme"]) <= tags, entry
        assert all(value in library.LOOKS["farbe" if part == "farbe2" else part] for part, value in entry["aussehen"].items()), entry
    for entry in [*data["archetypen"], *data["schlaeger"]]:
        assert set(entry["waffen"]) <= weapons
    assert set(data["stimmung"]) == set(library.PLACES) == {place for role in data["rollen"] for place in role["orte"]}
    for story in data["kampagnen"]:
        assert {*story["orte"], story["finale"]} <= set(library.PLACES) and len(story["wendepunkte"]) >= 7


def test_demo_understands_a_description():
    figure = Demo(random.Random(1)).character("Mia", "Ich bin eine schüchterne Katze mit Augenklappe, liebe Fernkampf und trage einen viel zu großen Mantel.")
    assert figure["aussehen"]["art"] == "katze" and figure["aussehen"]["kleidung"] == "mantel" and figure["aussehen"]["extra"] == "augenklappe"
    assert figure["schwaeche"] == "Redet nicht gern mit Fremden"
    assert figure["waffe"] in ("praezisionsgewehr", "karabiner", "armbrust")
    assert Demo(random.Random(1)).character("Mia", "Ich haue mit einer Bratpfanne zu")["waffe"] == "bratpfanne"


def test_every_item_has_a_picture_for_the_phone():
    pictures = (ROOT / "web/shared/items.js").read_text(encoding="utf-8")
    names = set(re.findall(r"^  (\w+): \[\[", pictures, re.M))
    assert {i["bild"] for slot in ("schutz", "gadget") for i in library.ITEMS[slot]} <= names


def test_the_demo_understands_the_ideas_of_the_phone():
    ideas = {"Ich greife Wache 1 an.": "angriff", "Ich greife an": "angriff", "Ich schüchtere Wache 1 ein.": "reden_probe", "Ich überrede Wache 1, aufzugeben.": "reden_probe",
             "Ich begrüße Rika Voss.": "gespraech", "Ich frage Rika Voss, was hier los ist.": "gespraech", "Ich durchsuche das hier: Theke.": "suche",
             "Ich untersuche das genauer: Steckbrief.": "suche", "Ich nehme das hier mit: Steckbrief der Crew.": "nehmen", "Ich verstecke mich hier: Fass.": "schleichen", "Ich laufe hierhin: an der Tür.": "bewegung"}
    for text, kind in ideas.items():
        assert next((k for k, pattern in VERBS.items() if re.search(pattern, text.lower())), None) == kind, text


def test_the_readme_names_each_library_file():
    text = (ROOT / "README.md").read_text(encoding="utf-8")
    table = text[text.index("### Bibliothek erweitern"):text.index("## Verwendete Bausteine")]
    assert set(re.findall(r"`(\w+\.json)`", table)) == {path.name for path in (ROOT / "library").glob("*.json")}
    for path in re.findall(r"`((?:web|tests)/[\w/.]+)`", table):
        assert (ROOT / path).exists(), path
