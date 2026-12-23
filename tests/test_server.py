import asyncio
import json
import random

import pytest
from aiohttp.test_utils import TestClient, TestServer

from rim import config, gm
from rim.server import Server
from rim.speech import Speech, read_wav, write_wav
from rim.store import Store
from test_game import NoBrain


@pytest.fixture(autouse=True)
def quiet(monkeypatch):
    monkeypatch.setattr(config, "SPEECH", False)
    monkeypatch.setattr(config, "PASSWORD", "")


def run(tmp_path, scenario):
    async def main():
        server = Server(Store(tmp_path / "rim.db"), Speech(), gm.GameMaster(NoBrain(), random.Random(1)), speed=0, objection=0)
        async with TestClient(TestServer(server.app())) as client:
            await scenario(client, server)
    asyncio.run(main())


async def post(client, path, body, token=None, code=None, status=200):
    headers = {**({"Authorization": f"Bearer {token}"} if token else {}), **({"X-Code": code} if code else {})}
    response = await client.post(path, json=body, headers=headers)
    assert response.status == status, await response.text()
    return await response.json()


async def next_state(stream):
    while True:
        line = (await stream.content.readline()).decode()
        if line.startswith("data:"):
            event = json.loads(line[5:])
            if event["typ"] == "zustand":
                return event["zustand"]


def test_home_screen_and_join(tmp_path):
    async def scenario(client, server):
        for page in ("/", "/j/ABCDE", "/handy", "/api/health", "/api/library"):
            assert (await client.get(page)).status == 200, page
        token = (await post(client, "/api/campaigns", {}))["token"]
        assert [c["name"] for c in await post(client, "/api/campaigns/list", {"tokens": [token, "wrong"]})] == ["Neue Kampagne"]
        tv = await client.get("/api/tv/events", headers={"Authorization": f"Bearer {token}"})
        state = await next_state(tv)
        assert state["phase"] == "lobby"
        await post(client, "/api/tv/do", {"was": "start"}, token, status=409)
        phone = await post(client, "/api/join", {"code": state["code"].lower()})
        again = await post(client, "/api/join", {"code": state["code"], "token": phone["token"]})
        assert again["token"] == phone["token"]
        await post(client, "/api/phone/say", {"text": "Ich bin ein Bastler", "name": "Kai"}, phone["token"], state["code"])
        game = next(iter(server.games.values()))
        await game.idle()
        await post(client, "/api/phone/do", {"was": "ueberspringen"}, phone["token"], state["code"])
        await game.idle()
        await post(client, "/api/phone/do", {"was": "fertig"}, phone["token"], state["code"])
        await post(client, "/api/tv/do", {"was": "start", "laenge": "kurz"}, token)
        # The TV must report the end of each sentence.
        while game.c["phase"] != "spiel":
            for line in list(game.stage.open_lines):
                await post(client, "/api/tv/do", {"was": "gespielt", "id": line}, token)
            await asyncio.sleep(0.01)
        while state["phase"] != "spiel":
            state = await next_state(tv)
        assert [p["name"] for p in state["spieler"]] == ["Kai"]
        assert state["raum"]["bloecke"] and len(state["figuren"]) >= 2
        qr = await client.get(f"/api/qr/{game.c['code']}.svg?o=https://spiel.example")
        assert qr.status == 200 and "svg" in await qr.text()
        assert (await client.get("/api/qr/ABCDE.svg?o=javascript:1")).status == 400
        await post(client, "/api/campaigns/delete", {"token": token})
        assert await post(client, "/api/campaigns/list", {"tokens": [token]}) == []
        tv.close()
    run(tmp_path, scenario)


def test_access_needs_the_correct_tokens(tmp_path, monkeypatch):
    async def scenario(client, server):
        monkeypatch.setattr(config, "PASSWORD", "geheim")
        await post(client, "/api/campaigns", {"passwort": "falsch"}, status=403)
        token = (await post(client, "/api/campaigns", {"passwort": "geheim"}))["token"]
        code = next(iter(server.games.values())).c["code"]
        await post(client, "/api/tv/do", {"was": "pause"}, status=401)
        await post(client, "/api/tv/do", {"was": "pause"}, code, status=401)
        await post(client, "/api/phone/say", {"text": "Hallo"}, token, code, status=401)
        await post(client, "/api/join", {"code": "XXXXX"}, status=404)
        assert (await client.post("/api/join", data=b"no json")).status == 400
        for path in ("/web/../rim/config.py", "/web/%2e%2e/rim/config.py"):
            assert (await client.get(path)).status in (403, 404)
    run(tmp_path, scenario)


def test_campaign_survives_a_restart(tmp_path):
    saved = {}

    async def first(client, server):
        saved["token"] = (await post(client, "/api/campaigns", {}))["token"]
        code = next(iter(server.games.values())).c["code"]
        saved["phone"], saved["code"] = (await post(client, "/api/join", {"code": code}))["token"], code

    async def second(client, server):
        assert (await post(client, "/api/campaigns/list", {"tokens": [saved["token"]]}))[0]["phase"] == "lobby"
        phone = await client.get("/api/phone/events", headers={"Authorization": f"Bearer {saved['phone']}", "X-Code": saved["code"]})
        assert (await next_state(phone))["schritt"] == "beschreiben"
        phone.close()

    run(tmp_path, first)
    run(tmp_path, second)


def test_a_full_server_closes_a_campaign_that_nobody_plays(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "MAX_GAMES", 2)

    async def scenario(client, server):
        first, second = [(await post(client, "/api/campaigns", {}))["token"] for _ in range(2)]
        # New campaigns get some time to connect.
        await post(client, "/api/campaigns", {}, status=503)
        tv = await client.get("/api/tv/events", headers={"Authorization": f"Bearer {first}"})
        await next_state(tv)
        server.left = {cid: time - 60 for cid, time in server.left.items()}
        third = (await post(client, "/api/campaigns", {}))["token"]
        assert {g.c["token"] for g in server.games.values()} == {first, third}
        # The database keeps the closed campaign.
        assert len(await post(client, "/api/campaigns/list", {"tokens": [first, second, third]})) == 3
        await post(client, "/api/campaigns", {}, status=503)
        tv.close()
    run(tmp_path, scenario)


def test_audio_conversion():
    import numpy as np
    wave = np.sin(np.arange(44100) / 20).astype(np.float32)
    samples = read_wav(write_wav(wave, 44100))
    assert abs(len(samples) - 16000) < 3


def test_library_has_everything_for_the_phone(tmp_path):
    async def scenario(client, server):
        library = await (await client.get("/api/library")).json()
        assert all(item["name"] and item["wirkung"] for items in library["gegenstaende"].values() for item in items)
        assert {w["art"] for w in library["gegenstaende"]["waffe"]} == {"schuss", "wurf", "schlag"}
        assert all(a in library["zusaetze"] for items in library["gegenstaende"].values() for item in items for a in item["zusaetze"])
        assert {v["art"] for v in library["stimmen"]} == {"weiblich", "maennlich", "droide"}
        token = (await post(client, "/api/campaigns", {}))["token"]
        code = (await next_state(await client.get("/api/tv/events", headers={"Authorization": f"Bearer {token}"})))["code"]
        phone = (await post(client, "/api/join", {"code": code}))["token"]
        await post(client, "/api/phone/say", {"text": "Ich bin ein Bastler"}, phone, code)
        game = next(iter(server.games.values()))
        await game.idle()
        do = lambda **data: post(client, "/api/phone/do", {"was": "anpassen", **data}, phone, code)
        figure = next(iter(game.c["figuren"].values()))
        await do(gegenstand="blaster", zusatz="zielfernrohr")
        assert figure["ausruestung"]["waffe"]["name"] == "Blaster mit Zielfernrohr"
        await do(gegenstand="bratpfanne", zusatz="zielfernrohr")
        assert "zusatz" not in figure["ausruestung"]["waffe"]
        await do(stimme="F2")
        assert figure["stimme"] == "F2"
        await do(stimme="M5")
        assert figure["stimme"] == "F2"
        # The speech is off in this test.
        await post(client, "/api/phone/voice", {"stimme": "F2"}, phone, code, status=503)
        await post(client, "/api/phone/voice", {"stimme": "unbekannt"}, phone, code, status=409)
        await post(client, "/api/phone/voice", {"stimme": "F2"}, "wrong", code, status=401)
    run(tmp_path, scenario)
