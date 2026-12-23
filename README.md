# Wanted on the Rim

Ein Rollenspielabend am Fernseher mit einem KI-Spielleiter. Der Fernseher zeigt die Szene, die Figuren und die Würfel. Die Handys sind Mikrofon und Charakterbogen. Ein bis acht Personen spielen eine Crew am Rand der bekannten Welten, irgendwo zwischen Western und Weltraumoper.

- **Frei sprechen:** Ihr sagt, was eure Figur tut. Der Spielleiter wiederholt kurz, was er verstanden hat, und ihr könnt ihn stoppen oder verbessern.
- **Feste Regeln:** Die KI erzählt und legt vor dem Wurf fest, was passieren kann. Eine Engine würfelt, zählt Wunden und verwaltet Räume, Vorräte und Fundstücke. Die KI kann nicht schummeln.
- **Alles bleibt auf eurem Server:** Spracherkennung und Stimmen laufen lokal. Nur der Text für den Spielleiter geht an Claude, falls ihr kein lokales Modell benutzt.
- **Keine Konten:** Der Fernseher merkt sich ein zufälliges Kennwort je Kampagne. Damit geht es am nächsten Abend weiter.

Dies ist eine erste Version zum Ausprobieren.

## Installation

Voraussetzungen: ein Linux-Server mit Docker, etwa 6 GB freiem Arbeitsspeicher und 5 GB freiem Speicherplatz, dazu ein [nginx-proxy](https://github.com/nginx-proxy/nginx-proxy) mit acme-companion und eine Domain. **Ohne HTTPS geben Handys das Mikrofon nicht frei**, dann bleibt nur Tippen.

1. Dateien holen:

   ```bash
   mkdir -p wanted-on-the-rim && cd wanted-on-the-rim
   curl -fsSLO https://raw.githubusercontent.com/Kanti/wanted-on-the-rim/main/docker-compose.yml
   curl -fsSL https://raw.githubusercontent.com/Kanti/wanted-on-the-rim/main/.env.example -o .env
   chmod 600 .env
   ```

2. In `.env` die Domain, das Netzwerk des Proxys und den Zugang zum Spielleiter eintragen. `docker network ls` zeigt die Netzwerke.
3. Starten:

   ```bash
   docker compose up -d
   ```

Beim ersten Start lädt der Server etwa 1 GB für Stimmen, Spracherkennung und Spielleiter in das Volume `data`. Der Startbildschirm zeigt, wenn noch etwas fehlt.

### Spielleiter

| Spielleiter | Einstellung | Bemerkung |
| --- | --- | --- |
| Claude Code | `CLAUDE_CODE_OAUTH_TOKEN` | Der Befehl `claude setup-token` erzeugt das Token auf einem Rechner mit Claude Code. Das Spielen zählt zum Kontingent des Abos. |
| Lokales Modell | `RIM_LOCAL_URL` | Jeder Server mit OpenAI-Schnittstelle, etwa llama.cpp, Ollama oder LM Studio. `docker compose --profile lokal up -d` startet einen passenden Container, dann gilt `RIM_LOCAL_URL=http://llm:8080/v1`. Ohne Grafikkarte ist das sehr langsam. |
| Einfacher Spielleiter | keine | Feste Texte ohne KI. Er springt ein, wenn kein anderer Spielleiter antwortet. |

`RIM_BRAINS` legt die Reihenfolge fest. Antwortet der erste nicht, übernimmt der nächste.

Mit `RIM_PASSWORD` können nur Personen mit Passwort neue Kampagnen starten. Das ist sinnvoll, sobald die Domain öffentlich erreichbar ist.

### Aktualisieren und sichern

```bash
docker compose pull && docker compose up -d
```

Alle Kampagnen liegen in der Datei `rim.db` im Volume `data`.

## So spielt ihr

1. Am Fernseher die Domain öffnen, am besten in Chrome oder Edge an einem Rechner oder Mini-PC, und „Neue Kampagne“ wählen.
2. Mit den Handys den QR-Code scannen und die Figur mit eigenen Worten beschreiben.
3. Die Länge wählen und ablegen.
4. Den großen Knopf halten und sagen, was die Figur tut. Kurz antippen geht auch, dann endet die Aufnahme nach einer Sprechpause.
5. Unten rechts am Fernseher liegen Pause, Mikrofon-Modus, Ton und Grafik. Sie erscheinen, sobald sich die Maus bewegt.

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

## Verwendete Bausteine

| Baustein | Lizenz |
| --- | --- |
| [three.js](https://threejs.org) | MIT |
| Schriften [Barlow](https://github.com/jpt/barlow) und [Big Shoulders](https://github.com/xotypeco/big_shoulders) | SIL Open Font License 1.1 |
| Stimmen: [Supertonic 3](https://huggingface.co/Supertone/supertonic-3) | Modell unter OpenRAIL-M, Code unter MIT |
| Spracherkennung: [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) von NVIDIA | CC BY 4.0 |

Die Stimmen sind künstlich erzeugt. Der Server lädt die Sprachmodelle und Claude Code beim ersten Start. Sie sind nicht Teil des Docker-Images.
