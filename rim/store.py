"""Storage in SQLite. A campaign is a dictionary in memory and a set of rows on disk."""

import json
import secrets
import sqlite3
import time
from pathlib import Path

SCHEMA = """
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS campaign (
    id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL, created REAL NOT NULL, played REAL NOT NULL, state TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS figure (
    campaign TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL,
    PRIMARY KEY (campaign, id));
CREATE TABLE IF NOT EXISTS room (
    campaign TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (campaign, id));
CREATE TABLE IF NOT EXISTS turning_point (
    campaign TEXT NOT NULL, id TEXT NOT NULL, position INTEGER NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL,
    PRIMARY KEY (campaign, id));
CREATE TABLE IF NOT EXISTS log (
    id INTEGER PRIMARY KEY, campaign TEXT NOT NULL, scene INTEGER NOT NULL, time REAL NOT NULL,
    text TEXT NOT NULL, known INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS log_campaign ON log (campaign, id);
CREATE TABLE IF NOT EXISTS usage (
    day TEXT NOT NULL, campaign TEXT NOT NULL, model TEXT NOT NULL, answers INTEGER NOT NULL,
    new INTEGER NOT NULL, cached INTEGER NOT NULL, written INTEGER NOT NULL, cost REAL NOT NULL,
    PRIMARY KEY (day, campaign, model));
"""

LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ"


class Store:
    def __init__(self, path):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path, isolation_level=None)
        self.db.executescript(SCHEMA)
        self._written = {}

    def create(self):
        """Make an empty campaign. The token opens the campaign, the code only lets a phone join."""
        while True:
            code = "".join(secrets.choice(LETTERS) for _ in range(5))
            if not self.db.execute("SELECT 1 FROM campaign WHERE code = ?", (code,)).fetchone():
                break
        now = time.time()
        campaign = {"id": secrets.token_hex(8), "token": secrets.token_urlsafe(24), "code": code, "name": "Neue Kampagne",
                    "erstellt": now, "gespielt": now, "phase": "lobby", "figuren": {}, "raeume": {}, "wendepunkte": [],
                    "logbuch": []}
        self.db.execute("INSERT INTO campaign VALUES (?, ?, ?, ?, ?, ?, '{}')",
                        (campaign["id"], campaign["token"], code, campaign["name"], now, now))
        self.save(campaign)
        return campaign

    def save(self, c):
        """Write only the rows that changed."""
        cid = c["id"]
        rest = {k: v for k, v in c.items() if k not in ("figuren", "raeume", "wendepunkte", "logbuch")}
        self.db.execute("BEGIN")
        try:
            self._put(("c", cid), rest, "UPDATE campaign SET name = ?, played = ?, state = ? WHERE id = ?",
                      lambda data: (c["name"], c["gespielt"], data, cid))
            for f in c["figuren"].values():
                self._put(("f", cid, f["id"]), f, "INSERT OR REPLACE INTO figure VALUES (?, ?, ?, ?, ?)",
                          lambda data, f=f: (cid, f["id"], f["art"], f["name"], data))
            for r in c["raeume"].values():
                self._put(("r", cid, r["id"]), r, "INSERT OR REPLACE INTO room VALUES (?, ?, ?, ?)",
                          lambda data, r=r: (cid, r["id"], r["name"], data))
            for i, p in enumerate(c["wendepunkte"]):
                self._put(("p", cid, p["id"]), p, "INSERT OR REPLACE INTO turning_point VALUES (?, ?, ?, ?, ?)",
                          lambda data, p=p, i=i: (cid, p["id"], i, p["status"], data))
            for entry in c["logbuch"]:
                if "id" not in entry:
                    entry["id"] = self.db.execute(
                        "INSERT INTO log (campaign, scene, time, text, known) VALUES (?, ?, ?, ?, ?)",
                        (cid, entry["szene"], entry["zeit"], entry["text"], int(entry["bekannt"]))).lastrowid
            self.db.execute("COMMIT")
        except Exception:
            self.db.execute("ROLLBACK")
            raise

    def _put(self, key, value, sql, args):
        data = json.dumps(value, ensure_ascii=False)
        if self._written.get(key) != hash(data):
            self.db.execute(sql, args(data))
            self._written[key] = hash(data)

    def load(self, *, token=None, code=None):
        field, value = ("token", token) if token else ("code", (code or "").upper())
        row = self.db.execute(f"SELECT id, state FROM campaign WHERE {field} = ?", (value,)).fetchone()
        if not row:
            return None
        cid, campaign = row[0], json.loads(row[1])

        def rows(sql):
            return self.db.execute(sql, (cid,)).fetchall()

        figures = [json.loads(r[0]) for r in rows("SELECT data FROM figure WHERE campaign = ?")]
        campaign["figuren"] = {f["id"]: f for f in sorted(figures, key=lambda f: f.get("nr", 0))}
        campaign["raeume"] = {i: json.loads(d) for i, d in rows("SELECT id, data FROM room WHERE campaign = ?")}
        campaign["wendepunkte"] = [json.loads(r[0]) for r in rows(
            "SELECT data FROM turning_point WHERE campaign = ? ORDER BY position")]
        campaign["logbuch"] = [{"id": i, "szene": s, "zeit": z, "text": t, "bekannt": bool(k)} for i, s, z, t, k in rows(
            "SELECT id, scene, time, text, known FROM log WHERE campaign = ? ORDER BY id")]
        return campaign

    def remove_figure(self, campaign, figure_id):
        campaign["figuren"].pop(figure_id, None)
        self._written.pop(("f", campaign["id"], figure_id), None)
        self.db.execute("DELETE FROM figure WHERE campaign = ? AND id = ?", (campaign["id"], figure_id))

    def add_usage(self, campaign_id, model, new, cached, written, cost):
        """Count the tokens of one answer. `cost` is the price in the price list of the API in US dollars."""
        self.db.execute("INSERT INTO usage VALUES (?, ?, ?, 1, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET answers = answers + 1, new = new + excluded.new, "
                        "cached = cached + excluded.cached, written = written + excluded.written, cost = cost + excluded.cost",
                        (time.strftime("%Y-%m-%d"), campaign_id, model, new, cached, written, cost))

    def usage(self, campaign_id):
        """Return the sums for the campaign, for today, for the last 30 days and for the full time."""
        def total(where, *values):
            row = self.db.execute(f"SELECT SUM(answers), SUM(new), SUM(cached), SUM(written), SUM(cost) FROM usage WHERE {where}", values).fetchone()
            return dict(zip(("antworten", "neu", "bekannt", "geschrieben", "wert"), (value or 0 for value in row)))

        day = lambda ago: time.strftime("%Y-%m-%d", time.localtime(time.time() - ago * 86400))
        return {"kampagne": total("campaign = ?", campaign_id), "heute": total("day = ?", day(0)), "monat": total("day > ?", day(30)),
                "gesamt": total("1"), "seit": self.db.execute("SELECT MIN(day) FROM usage").fetchone()[0]}

    def delete(self, campaign_id):
        """Delete a campaign. The counted tokens stay, because they are part of the full sum."""
        for table in ("figure", "room", "turning_point", "log"):
            self.db.execute(f"DELETE FROM {table} WHERE campaign = ?", (campaign_id,))
        self.db.execute("DELETE FROM campaign WHERE id = ?", (campaign_id,))
