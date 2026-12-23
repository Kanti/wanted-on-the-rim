import random

from rim import library, rules


def chance(good, threat, gold=0, elite=0, count=30000):
    rng = random.Random(7)
    return sum(rules.roll(good, gold, threat, elite, rng)["erfolg"] for _ in range(count)) / count


def test_chances_match_the_concept():
    for good, threat, expected in ((3, 1, .69), (4, 1, .81), (5, 3, .64), (6, 3, .75), (6, 5, .50)):
        assert abs(chance(good, threat) - expected) < 0.015
    assert abs(chance(6, 3, gold=1) - .80) < 0.015


def test_tie_is_a_failure():
    dice = [{"art": "gut", "haupt": 1, "neben": 0}, {"art": "bedrohung", "haupt": 1, "neben": 0}]
    assert rules.evaluate(dice)["erfolg"] is False
    assert rules.evaluate(dice)["neben"] is None


def test_pool_gives_a_reason_for_each_die():
    strong = {"id": "e1", "typ": "gross", "text": "Treffsicher", "wuerfel": 2}
    pool = rules.build_pool("schwer", strong, "Blaster", second_main=True)
    assert (pool["gut"], pool["bedrohung"]) == (6, 4)
    assert sum(r.get("gut", 0) for r in pool["gruende"]) == 6
    assert sum(r.get("bedrohung", 0) for r in pool["gruende"]) == 4
    weak = {"id": "e4", "typ": "schwaeche", "text": "Schüchtern"}
    assert rules.build_pool("leicht", weak)["bedrohung"] == 2


def test_upgrades_have_a_limit():
    traits = [{"id": "e1", "typ": "gross", "text": "Stark", "wuerfel": 2, "gold": 0}]
    for _ in range(6):
        rules.improve(traits, {"eigenschaft": "e1", "text": ""})
    assert (traits[0]["wuerfel"], traits[0]["gold"]) == (3, 3)
    assert rules.upgrade_count(traits) == 4
    assert rules.upgrades_after_death(4) == 3
    assert rules.upgrades_after_death(1) == 0
    assert rules.upgrades_after_death(0) == 0


def test_item_variants_and_voices():
    item = library.make_item("blaster", "schalldaempfer")
    assert item["name"] == "Blaster mit Schalldämpfer" and "leise" in item["tags"]
    assert "zusatz" not in library.make_item("scanner", "zielfernrohr")
    assert {"maennlich", "bedrohlich"} <= set(library.VOICE[library.pick_voice(["männlich", "bedrohlich"])]["tags"])
    assert library.normalize_look({"frisur": "unbekannt"})["frisur"] in library.LOOKS["frisur"]


def test_awards_are_different_and_fit_the_deeds():
    crew = [{"id": "a", "werte": {"proben": 10, "erfolge": 9, "ausgeschaltet": 4}}, {"id": "b", "werte": {"proben": 8, "erfolge": 2, "ausgeschaltet": 1, "geredet": 5}},
            {"id": "c", "werte": {"am_boden": 2}}, {"id": "d"}]
    result = rules.awards(crew)
    assert [result[f]["titel"] for f in "abcd"] == ["Schrecken des Rands", "Silberzunge", "Stehaufmännchen", "Unverzichtbar"]
    assert result["a"]["text"] == "Gegner ausgeschaltet: 4"
    many = rules.awards([{"id": str(i), "werte": {k: 3 for k, _, _ in rules.AWARDS[:5]}} for i in range(8)])
    titles = [a["titel"] for a in many.values() if a["titel"] != "Unverzichtbar"]
    assert len(titles) == len(set(titles)) == 5
