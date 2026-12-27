# Wanted on the Rim

Ein Rollenspielabend am Fernseher mit einem KI-Spielleiter. Der Fernseher zeigt die Szene, die Figuren und die Würfel. Die Handys sind Mikrofon und Charakterbogen. Ein bis acht Personen spielen eine Crew am Rand der bekannten Welten, irgendwo zwischen Western und Weltraumoper.

- **Frei sprechen:** Ihr sagt, was eure Figur tut. Der Spielleiter wiederholt kurz, was er verstanden hat, und ihr könnt ihn stoppen oder verbessern.
- **Feste Regeln:** Die KI erzählt und legt vor dem Wurf fest, was passieren kann. Eine Engine würfelt, zählt Wunden und verwaltet Räume, Vorräte und Fundstücke. Die KI kann nicht schummeln.
- **Alles bleibt auf eurem Server:** Spracherkennung und Stimmen laufen lokal. Nur der Text für den Spielleiter geht an Claude, falls ihr kein lokales Modell benutzt.
- **Keine Konten:** Der Fernseher merkt sich ein zufälliges Kennwort je Kampagne. Damit geht es am nächsten Abend weiter.

Dies ist eine frühe Version zum Ausprobieren.

## Installation

Die Schritte sind so beschrieben, dass sie ein Mensch oder ein KI-Agent der Reihe nach ausführen kann. Jeder Schritt endet mit einer Prüfung.

### Voraussetzungen

- Linux-Server (x86-64) mit Docker und Docker Compose ab Version 2, etwa 3 GB freier Arbeitsspeicher und 5 GB freier Speicherplatz
- [nginx-proxy](https://github.com/nginx-proxy/nginx-proxy) mit [acme-companion](https://github.com/nginx-proxy/acme-companion), beide laufen schon. Für andere Fälle siehe [Ohne nginx-proxy](#ohne-nginx-proxy).
- Eine Domain, deren DNS-Eintrag auf den Server zeigt. **Ohne HTTPS geben Handys das Mikrofon nicht frei**, dann bleibt nur Tippen.
- Ausgehende Verbindungen zu `ghcr.io`, `huggingface.co` samt `*.hf.co`, `registry.npmjs.org` und `api.anthropic.com`

Diese Angaben kann nur ein Mensch machen. Ein Agent fragt danach, bevor er anfängt:

| Angabe | Woher |
| --- | --- |
| Domain | frei wählbar, der DNS-Eintrag muss vorher stehen |
| Token für Claude Code | `claude setup-token` auf einem Rechner mit Claude Code und einem Claude-Abo |

**Das Token ist ein Geheimnis.** Der Mensch trägt es selbst auf dem Server in `.env` ein. Es gehört nicht in einen Chat, ein Ticket oder ein Repository. Die Datei `.env` und die Ausgabe von `docker compose config` enthalten es im Klartext, ein Agent gibt beides nicht aus.

### 1. Dateien holen

`VERSION` ist der Branch, dessen README du gerade liest. Meldet `curl` den Fehler 404, gibt es die Dateien in diesem Branch nicht.

```bash
VERSION=main
mkdir -p ~/wanted-on-the-rim && cd ~/wanted-on-the-rim
curl -fsSLO "https://raw.githubusercontent.com/Kanti/wanted-on-the-rim/$VERSION/docker-compose.yml"
curl -fsSL "https://raw.githubusercontent.com/Kanti/wanted-on-the-rim/$VERSION/.env.example" -o .env
chmod 600 .env
sed -i "s/^RIM_TAG=.*/RIM_TAG=$VERSION/" .env
```

Prüfung: `ls -A` zeigt `.env` und `docker-compose.yml`. Alle weiteren Befehle laufen in diesem Ordner.

### 2. Netzwerk des Proxys finden

```bash
docker ps --format '{{.Names}}  {{.Image}}  {{.Networks}}' | grep -i proxy
```

Die letzte Spalte beim Container von nginx-proxy ist der Name für `PROXY_NETWORK`. Stehen dort mehrere, passt jedes davon. Heißt das Netzwerk `bridge`, braucht der Proxy zuerst ein eigenes:

```bash
docker network create proxy && docker network connect proxy NAME_DES_PROXY_CONTAINERS
```

### 3. Einstellungen eintragen

Domain und Netzwerk anpassen, das Passwort entsteht zufällig:

```bash
sed -i "s/^DOMAIN=.*/DOMAIN=rim.example.com/; s/^PROXY_NETWORK=.*/PROXY_NETWORK=proxy/; s/^RIM_PASSWORD=.*/RIM_PASSWORD=$(openssl rand -hex 6)/" .env
```

Danach trägt der Mensch das Token bei `CLAUDE_CODE_OAUTH_TOKEN=` ein, ohne Anführungszeichen und Leerzeichen:

```bash
nano .env
```

Prüfung, ohne das Token zu zeigen:

```bash
docker compose config -q && grep -E '^(DOMAIN|PROXY_NETWORK|RIM_TAG)=' .env && grep -qE '^CLAUDE_CODE_OAUTH_TOKEN=.+' .env && echo "Token ist eingetragen"
```

| Einstellung in `.env` | Pflicht | Bedeutung |
| --- | --- | --- |
| `DOMAIN` | ja | Adresse des Spiels, ohne `https://` |
| `PROXY_NETWORK` | ja | Docker-Netzwerk von nginx-proxy |
| `RIM_TAG` | ja | Version des Images: der Name des Branches, `latest` entspricht `main` |
| `CLAUDE_CODE_OAUTH_TOKEN` | nein | Zugang zum Spielleiter. Ohne Token gibt es nur feste Texte. |
| `RIM_PASSWORD` | empfohlen | Nur wer es kennt, kann neue Kampagnen starten. Ist es leer, kann jeder mit der Adresse auf euer Kontingent spielen. |
| `RIM_BRAINS`, `RIM_LOCAL_URL` | nein | siehe [Spielleiter](#spielleiter) |

### 4. Starten

```bash
docker compose pull && docker compose up -d
```

Beim ersten Start lädt der Server etwa 1 GB für Stimmen, Spracherkennung und Spielleiter in das Volume `data`. Das dauert je nach Leitung einige Minuten.

### 5. Prüfen

Zustand des Servers:

```bash
docker compose exec -T rim python -c "import urllib.request as u; print(u.urlopen('http://127.0.0.1:8000/api/health').read().decode())"
```

Fertig ist er, wenn die Antwort so aussieht. Steht irgendwo noch `laedt` oder `"laedt": true`, nach einer Minute noch einmal prüfen.

```json
{"ok": true, "stimmen": "bereit", "ohren": "bereit", "kopf": {"name": null, "fehler": "", "laedt": false, "bereit": ["Claude Code"]}, "kampagnen": 0, "passwort": true}
```

`bereit` bei `kopf` sagt nur, dass Claude Code installiert ist. Ob das Token stimmt, zeigt dieser Befehl. Er antwortet mit `OK` und verbraucht ein wenig Kontingent:

```bash
docker compose exec -T rim sh -c 'HOME=/data/claude /data/claude/bin/claude-* -p "Antworte nur mit OK" --model haiku < /dev/null'
```

Zuletzt der Weg über Proxy und Zertifikat. Das Zertifikat braucht nach dem ersten Start bis zu zwei Minuten:

```bash
curl -fsS "https://$(grep ^DOMAIN= .env | cut -d= -f2)/api/health"
```

Kommt dieselbe Antwort, ist das Spiel fertig eingerichtet. Zum Spielen braucht der Mensch noch die Adresse und das Passwort aus `.env`.

### Wenn etwas nicht klappt

`docker compose logs --tail 100 rim` zeigt das Protokoll.

| Anzeichen | Ursache und Lösung |
| --- | --- |
| `network … declared as external, but could not be found` | `PROXY_NETWORK` ist falsch, siehe Schritt 2. |
| `failed to resolve reference … not found` beim Laden | Zu `RIM_TAG` gibt es kein Image. Der Wert muss ein Branch sein, für den der Workflow „Image“ schon durchgelaufen ist. |
| `503` vom Proxy | Der Proxy findet den Container nicht. `docker compose ps` muss `healthy` zeigen, `DOMAIN` und `PROXY_NETWORK` müssen stimmen. |
| Fehler beim Zertifikat | Der DNS-Eintrag zeigt nicht auf den Server, oder die Ausstellung läuft noch. Das Protokoll des acme-companion nennt den Grund. |
| `stimmen` oder `ohren` ist `fehler` | Der Download von `huggingface.co` ist gescheitert. Verbindung prüfen, dann `docker compose restart rim`. |
| `bereit` bei `kopf` ist leer | Es ist kein Token eingetragen, oder `registry.npmjs.org` ist nicht erreichbar. Nach einer Änderung in `.env` hilft `docker compose up -d`. |
| `401 Invalid bearer token` | Das Token ist falsch oder abgelaufen. Ein neues eintragen, dann `docker compose up -d`. |
| Das Handy bietet nur Tippen an | Die Seite läuft ohne HTTPS, oder der Browser darf das Mikrofon nicht benutzen. |

### Ohne nginx-proxy

Zum Ausprobieren auf einem einzelnen Rechner reicht ein Befehl. Das Spiel läuft dann unter `http://localhost:8000`, mit einfachem Spielleiter und nur auf diesem Rechner:

```bash
docker run -d --name rim -p 127.0.0.1:8000:8000 -v rim:/data ghcr.io/kanti/wanted-on-the-rim:main
```

Hinter einem anderen Reverse-Proxy gilt: HTTPS davor, Port 8000 im Container als Ziel, mindestens 3 MB für Uploads erlauben und Antworten nicht puffern, sonst kommen Live-Nachrichten verspätet an.

### Spielleiter

| Spielleiter | Einstellung | Bemerkung |
| --- | --- | --- |
| Claude Code | `CLAUDE_CODE_OAUTH_TOKEN` | Der Befehl `claude setup-token` erzeugt das Token auf einem Rechner mit Claude Code. Das Spielen zählt zum Kontingent des Abos. |
| Lokales Modell | `RIM_LOCAL_URL` | Jeder Server mit OpenAI-Schnittstelle, etwa llama.cpp, Ollama oder LM Studio. `docker compose --profile lokal up -d` startet einen passenden Container, dann gilt `RIM_LOCAL_URL=http://llm:8080/v1`. Ohne Grafikkarte ist das sehr langsam. |
| Einfacher Spielleiter | keine | Feste Texte ohne KI. Er springt ein, wenn kein anderer Spielleiter antwortet. |

`RIM_BRAINS` legt die Reihenfolge fest. Antwortet der erste nicht, übernimmt der nächste.

### Verbrauch der KI

Das Spiel zählt jede Antwort der KI mit. Am Fernseher zeigt das Menü (Taste M) unter „Verbrauch der KI“ die Antworten, die Tokens und einen geschätzten Wert: für die laufende Kampagne, für heute, für die letzten 30 Tage und insgesamt.

- Der Wert folgt der Preisliste der API in US-Dollar. Mit einem Abo ist er nur ein Vergleich, keine Rechnung.
- Wie viel vom Kontingent des Abos noch übrig ist, weiß das Spiel nicht. Das zeigt claude.ai unter „Settings“ und „Usage“.
- Die Zählung beginnt mit der ersten Antwort nach dem Update auf diese Version. Sie bleibt erhalten, wenn jemand eine Kampagne löscht.

### Aktualisieren und sichern

```bash
docker compose pull && docker compose up -d
```

Alle Kampagnen liegen in der Datenbank `rim.db` im Volume `data`. Dieser Befehl legt eine Sicherung in den aktuellen Ordner, auch während jemand spielt:

```bash
docker compose exec -T rim python -c "import sqlite3; sqlite3.connect('/data/rim.db').execute('VACUUM INTO \'/data/sicherung.db\'')" && docker compose cp rim:/data/sicherung.db "rim-$(date +%F).db" && docker compose exec -T rim rm /data/sicherung.db
```

**`docker compose down -v` löscht alle Kampagnen.** `docker compose down` ohne `-v` behält sie.

## So spielt ihr

1. Am Fernseher die Domain öffnen, am besten in Chrome oder Edge an einem Rechner oder Mini-PC, und „Neue Kampagne“ wählen.
2. Mit den Handys den QR-Code scannen und die Figur mit eigenen Worten beschreiben.
3. Die Länge wählen und ablegen.
4. Den großen Knopf halten und sagen, was die Figur tut. Kurz antippen geht auch, dann endet die Aufnahme nach einer Sprechpause.
5. Wenn euch nichts einfällt: Das Handy zeigt unter „Um dich herum“ Personen, Gegenstände und Bereiche. Ein Tipp darauf schlägt passende Sätze vor.
6. Nach dem Finale bekommt jede Figur eine Auszeichnung. Mit derselben Crew könnt ihr gleich eine neue Geschichte beginnen.

Pause geht jederzeit: am Handy mit dem Knopf oben rechts, am Fernseher mit der Leertaste. Verlasst ihr am Fernseher den Tab, verstummt alles und das Spiel hält an, auch mitten im Satz. Danach geht es mit „Weiterspielen“ genau dort weiter.

Vor dem Abflug könnt ihr am Handy alles anpassen: Aussehen, Stimme mit Hörprobe, Waffe, Schutz, Gadget und je einen Zusatz.

### Tasten am Fernseher

Der Menü-Knopf oben rechts erscheint, sobald sich die Maus bewegt. Dort stehen Pause, Verbrauch der KI, Mikrofon-Modus, Lautstärke, Bildqualität und Vollbild.

| Taste | Wirkung |
| --- | --- |
| Leertaste | Pause und weiter |
| N | Nächste Szene, wenn an diesem Ort alles erledigt ist |
| M | Menü |
| F | Vollbild |
| Pfeiltasten und Enter | Auswahl ohne Maus, auch mit einer Fernbedienung |

### Würfel

| Würfel | Bedeutung |
| --- | --- |
| Blau | Das hilft der Figur: Eigenschaften, Ausrüstung, eine gute Lage |
| Gold | Eine besonders ausgebaute Stärke |
| Rot | Das macht es schwer: Schwierigkeit, Deckung, Wunden |
| Dunkelrot | Ein Elitegegner |

Mehr Sterne als Risse heißt geschafft. Mehr Funken als Warnlampen bringt nebenbei einen Vorteil, mehr Warnlampen als Funken eine Bedrohung.

## Entwicklung

```bash
uv sync --extra speech
uv run python -m rim
uv run pytest
```

Der Server läuft dann auf Port 8000. `localhost` darf das Mikrofon auch ohne HTTPS benutzen. Alle Einstellungen stehen in `rim/config.py`.

| Ordner | Inhalt |
| --- | --- |
| `rim` | Server, Regeln, Räume, Spielleiter und Sprache |
| `library` | Gegenstände, Räume, Aussehen und Stimmen als JSON |
| `web/tv`, `web/phone` | Die Seiten für Fernseher und Handy, ohne Build-Schritt |
| `tests` | Tests, auch ganze Kampagnen ohne KI |

### Bibliothek erweitern

Die Inhalte stehen als JSON im Ordner `library`. Der Spielleiter wählt daraus aus, die Engine kennt nur diese Einträge.

| Datei | Inhalt |
| --- | --- |
| `items.json` | Waffen, Schutz, Gadgets, Zusätze und Kleinkram |
| `blocks.json` | Einrichtung wie Theke, Konsole oder Gleiter |
| `places.json` | Orte mit Licht, Wetter und passender Einrichtung |
| `looks.json` | Völker, Staturen, Frisuren, Kleidung und Farben |
| `voices.json` | Stimmen der Figuren |
| `demo.json` | Geschichten, Rollen und Texte des einfachen Spielleiters |

Neue Waffen brauchen eine Zeichnung in `web/shared/weapons.js`, neue Einrichtung braucht ein Modell in `web/tv/furniture.js` und ein neues Aussehen eine Zeichnung in `web/shared`. `uv run pytest tests/test_library.py` meldet, was fehlt.

## Verwendete Bausteine

| Baustein | Lizenz |
| --- | --- |
| [three.js](https://threejs.org) | MIT |
| Schriften [Barlow](https://github.com/jpt/barlow) und [Big Shoulders](https://github.com/xotypeco/big_shoulders) | SIL Open Font License 1.1 |
| Stimmen: [Supertonic 3](https://huggingface.co/Supertone/supertonic-3) | Modell unter OpenRAIL-M, Code unter MIT |
| Spracherkennung: [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) von NVIDIA | CC BY 4.0 |

Die Stimmen sind künstlich erzeugt. Der Server lädt die Sprachmodelle und Claude Code beim ersten Start. Sie sind nicht Teil des Docker-Images.
