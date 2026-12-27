"""Play complete campaigns with the demo game master and with a game master that answers with nonsense."""

import asyncio
import json
import random

import pytest

from rim import config, gm, rules
from rim.brains import CAMPAIGN, BrainError
from rim.game import Game
from rim.speech import Speech
from rim.store import Store

SAYINGS = ["Ich schieße auf ihn", "Ich durchsuche die Kisten", "Ich rede mit ihr", "Ich überrede ihn", "Was sehe ich?", "Wir gehen",
           "Ich schleiche mich zur Tür", "Ich hacke die Konsole", "Ich gehe in die Mitte", "Ich benutze ein Medikit", "Ich trete ihn"]


class NoBrain:
    def status(self):
        return {"name": None, "fehler": ""}

    async def stream(self, *args, **kwargs):
        raise BrainError("no brain")
        yield


class WildBrain(NoBrain):
    """Give answers that fit the schema but not the game."""

    def __init__(self, rng):
        self.rng = rng

    def value(self, schema):
        rng = self.rng
        if "enum" in schema:
            return rng.choice(schema["enum"])
        kind = schema.get("type")
        if kind == "object":
            return {k: self.value(v) for k, v in schema["properties"].items() if rng.random() < 0.95}
        if kind == "array":
            return [self.value(schema["items"]) for _ in range(rng.randrange(4))]
        if kind == "boolean":
            return rng.random() < 0.5
        return rng.choice(["", "b1", "s1", "n2", "n3", "z2", "z3", "Blaster", "medikit", "2", "Frachtpapiere", "e1", "e4", "Wache 1", "feindlich", None, 7])

    async def stream(self, prompt, schema=None, *args, **kwargs):
        if self.rng.random() < 0.05:
            raise BrainError("random error")
        yield json.dumps(self.value(schema)) if schema else "ERZÄHLER: Etwas passiert. Und noch etwas!"


def check(game):
    c = game.c
    json.dumps(c)
    assert c["vorraete"]["medikits"] >= 0 and c["vorraete"]["treibstoff"] >= 0
    cells = set()
    for figure in c["figuren"].values():
        assert 0 <= figure["wunden"] <= rules.max_wounds(figure)
        if figure["anwesend"] and game.room:
            assert figure["zone"] in [z["id"] for z in game.room["zonen"]], figure["name"]
            cells.add(tuple(figure["platz"]))
        for trait in figure["eigenschaften"]:
            assert trait.get("wuerfel", 0) <= rules.MAX_TRAIT_DICE
    view = json.dumps(game.tv_view())
    assert "inhalt" not in view and "geheimnis" not in view and "gefahr" not in view
    for token in c["spieler"]:
        # Look for the key. The name of an item can contain the word.
        assert '"geheimnis"' not in json.dumps(game.phone_view(token))


async def play(tmp_path, brain, players, seed, steps=150):
    rng = random.Random(seed)
    store = Store(tmp_path / "rim.db")
    game = Game(store.create(), store, gm.GameMaster(brain, rng), Speech(), rng, speed=0, objection=0)
    tokens = []
    for i in range(players):
        token = game.join()
        tokens.append(token)
        game.hear(token, f"Ich bin Nummer {i} und mag Fernkampf")
        await game.idle()
        assert game.phone_view(token)["schritt"] == "frage"
        while game.phone_view(token)["schritt"] == "frage":
            game.hear(token, "Weil ich Schulden habe")
            await game.idle()
        await game.ready(token)
    game.job(game.start, "kurz")
    await game.idle()
    seen = set()
    for step in range(steps):
        if game.c["phase"] == "ende":
            break
        assert game.c["phase"] == "spiel"
        token = rng.choice(tokens)
        own = [f for f in game.phone_view(token)["figuren"] if not f["gesperrt"]]
        if own:
            game.hear(token, rng.choice(SAYINGS), rng.choice(own)["id"])
        elif game.c["kampf"] or rng.random() < 0.3:
            game.job(game._hesitation)
        await game.idle()
        assert not game.notice, "a job failed"
        check(game)
        seen.add("kampf" if game.c["kampf"] else "ruhe")
        assert game.c["phase"] in ("spiel", "ende")
        if step == 20 and game.c["phase"] == "spiel":
            await game.pause()
            await game.idle()
            assert game.hear(token, "Ich schieße") == "Das Spiel ist pausiert."
            await game.resume()
            await game.idle()
    text = " ".join(e["text"] for e in game.c["logbuch"])
    await game.close()
    loaded = store.load(token=game.c["token"])
    assert loaded == json.loads(json.dumps(game.c))
    return game, seen, text


@pytest.fixture(autouse=True)
def fast(monkeypatch, caplog):
    monkeypatch.setattr(config, "SPEECH", False)
    # Do not wait for the players that select an upgrade.
    yield
    failed = [r.getMessage() for r in caplog.records if r.levelname == "ERROR"]
    assert not failed, caplog.text


@pytest.mark.parametrize("players", [1, 2, 4, 8])
@pytest.mark.parametrize("seed", range(4))
def test_demo_campaign(tmp_path, players, seed):
    game, seen, text = asyncio.run(play(tmp_path, NoBrain(), players, seed))
    assert "Neue Szene" in text
    assert seen


@pytest.mark.parametrize("seed", range(40))
def test_nonsense_does_not_break_the_game(tmp_path, seed):
    asyncio.run(play(tmp_path, WildBrain(random.Random(seed)), 1 + seed % 4, seed, steps=60))


def test_everything_happens_somewhere(tmp_path):
    texts = ""
    ends = 0
    for seed in range(12):
        (tmp_path / str(seed)).mkdir()
        game, _, text = asyncio.run(play(tmp_path / str(seed), NoBrain(), 3, 100 + seed, steps=250))
        texts += text
        ends += game.c["phase"] == "ende"
    for part in ("Wendepunkt erreicht", "Gefecht bricht aus", "Gefecht ist vorbei", "zu Boden", "findet hier", "Medikit"):
        assert part in texts, part
    assert ends >= 6


def test_a_visible_thing_goes_into_the_crew(tmp_path):
    async def run():
        rng = random.Random(3)
        store = Store(tmp_path / "rim.db")
        game = Game(store.create(), store, gm.GameMaster(NoBrain(), rng), Speech(), rng, speed=0, objection=0)
        token = game.join()
        game.hear(token, "Ich bin eine Pilotin")
        await game.idle()
        while game.phone_view(token)["schritt"] == "frage":
            game.hear(token, "Weil ich Schulden habe")
            await game.idle()
        await game.ready(token)
        game.job(game.start, "kurz")
        await game.idle()
        game.c["kampf"] = None
        game.room["sichtbar"] = [{"name": "Silberner Schlüssel", "art": "story", "wichtig": False, "platz": "auf dem Boden"}]
        figure = game.crew()[0]
        action = game.gm.fix_action(game.c, figure, game.gm.demo.interpret(game.c, figure, "Ich nehme das hier mit: Silberner Schlüssel."), "Ich nehme das hier mit: Silberner Schlüssel.")
        report = game._pick_up(figure, action)
        assert game.room["sichtbar"] == [] and "Silberner Schlüssel" in report[0]
        assert "Silberner Schlüssel" in [i["name"] for i in game.c["story_gegenstaende"]]
        # A sentence without a verb for this action must not move a thing.
        game.room["sichtbar"] = [{"name": "Lampe", "art": "story", "wichtig": False, "platz": "auf dem Tisch"}]
        action = game.gm.fix_action(game.c, figure, {"art": "ohne_probe"}, "Ich schaue mir die Lampe an.")
        assert game._pick_up(figure, action) == [] and len(game.room["sichtbar"]) == 1
        await game.close()
    asyncio.run(run())


def test_an_old_campaign_still_works(tmp_path):
    """A campaign from the first version does not have the keys for the statistics."""
    async def run():
        rng = random.Random(8)
        store = Store(tmp_path / "rim.db")
        game = Game(store.create(), store, gm.GameMaster(NoBrain(), rng), Speech(), rng, speed=0, objection=0)
        token = game.join()
        game.hear(token, "Ich bin eine Pilotin")
        await game.idle()
        while game.phone_view(token)["schritt"] == "frage":
            game.hear(token, "Weil ich Schulden habe")
            await game.idle()
        await game.ready(token)
        game.job(game.start, "kurz")
        await game.idle()
        await game.close()
        c = store.load(token=game.c["token"])
        for key in ("statistik", "gefallen", "kulisse", "besiegt"):
            c.pop(key, None)
        for figure in c["figuren"].values():
            figure.pop("werte", None)
        game = Game(c, store, gm.GameMaster(NoBrain(), rng), Speech(), rng, speed=0, objection=0)
        for _ in range(120):
            check(game)
            if game.c["phase"] == "ende":
                break
            own = [f for f in game.phone_view(token)["figuren"] if not f["gesperrt"]]
            if own:
                game.hear(token, rng.choice(SAYINGS), own[0]["id"])
            else:
                game.job(game._hesitation)
            await game.idle()
            assert not game.notice, "a job failed"
        game.c["phase"] = "ende"
        assert game.tv_view()["ende"]["auszeichnungen"]
        await game.close()
    asyncio.run(run())


def test_a_hidden_tv_stops_the_game_in_the_middle(tmp_path):
    class Counter(NoBrain):
        campaigns = set()

        async def stream(self, *args, **kwargs):
            self.campaigns.add(CAMPAIGN.get())
            raise BrainError("no brain")
            yield

    async def main():
        store, tv = Store(tmp_path / "rim.db"), asyncio.Queue()
        game = Game(store.create(), store, gm.GameMaster(Counter(), random.Random(3)), Speech(), random.Random(3), speed=0, objection=0)
        token = game.join()
        game.hear(token, "Ich bin ein Bastler")
        await game.idle()
        while game.phone_view(token)["schritt"] == "frage":
            game.hear(token, "Weil ich Schulden habe")
            await game.idle()
        await game.ready(token)
        game.job(game.start, "kurz")
        await game.idle()
        assert Counter.campaigns == {game.c["id"]}

        game.stage.tv.add(tv)
        game.tv_changed()
        lines = lambda: [e for e in iter(lambda: tv.get_nowait() if not tv.empty() else None, None) if e["typ"] == "sage"]

        async def steps():
            for _ in range(200):
                await asyncio.sleep(0)

        game.stage.speed = 1  # Now only the TV ends a sentence.
        done = []

        async def talk():
            for text in ("Eins.", "Zwei."):
                await game.say(None, text).done.wait()
                done.append(text)
        game.job(talk)
        await steps()
        first = lines()
        assert [e["text"] for e in first] == ["Eins."]
        game.hide(True)
        game.stage.finish(first[0]["id"])
        await steps()
        # The job waits, and nobody hears the second sentence.
        assert game.c["pause"] and game.busy and done == ["Eins."] and not lines()
        assert game.hear(token, "Ich gehe") == "Das Spiel ist pausiert."
        await game.pause()
        game.hide(False)
        await steps()
        assert game.c["pause"] and not lines()
        await game.resume()
        await steps()
        second = lines()
        assert not game.c["pause"] and [e["text"] for e in second] == ["Zwei."]
        game.stage.finish(second[0]["id"])
        await game.idle()
        assert done == ["Eins.", "Zwei."]

        # A pause in the middle of a story keeps the rest of the story.
        done.clear()
        game.job(talk)
        await steps()
        first = lines()
        await game.pause()
        await steps()
        assert game.c["pause"] and game.tv_view()["angehalten"] and not done and not lines()
        await game.resume()
        game.stage.finish(first[0]["id"])
        await steps()
        second = lines()
        assert [e["text"] for e in second] == ["Zwei."]
        game.stage.finish(second[0]["id"])
        await game.idle()

        # In a quiet moment, nobody has to listen to the end of the cliffhanger. Two taps start the game only one time.
        await game.pause()
        await steps()
        assert [e["art"] for e in lines()] == ["pause"]
        await game.resume()
        await game.resume()
        await steps()
        again = lines()
        assert not game.c["pause"] and len(again) == 1
        game.stage.finish(again[0]["id"])
        await game.idle()
        assert not lines()

        # If a second TV page is open, the game continues.
        other = asyncio.Queue()
        game.stage.tv.add(other)
        game.hide(True)
        assert not game.c["pause"] and game.stage.moving.is_set()
        game.stage.tv.discard(other)

        # If the hidden page closes, the game stays in the pause and no job waits forever.
        game.job(talk)
        await steps()
        game.hide(True)
        game.stage.tv.discard(tv)
        game.tv_changed()
        await game.idle()
        assert game.c["pause"] and game.stage.moving.is_set() and not game.stage.open_lines
        await game.resume()
        await game.idle()
        assert not game.c["pause"]
        await game.close()
    asyncio.run(asyncio.wait_for(main(), 30))
