// The page on the TV: home screen, lobby, play, pause and end.
import { el, listen, send, stayAwake, store } from "/web/shared/api.js";
import { draw } from "/web/shared/figure.js";
import { Scene } from "./scene.js";
import { showDice } from "./dice.js";
import * as sound from "./sound.js";

const $ = (id) => document.getElementById(id);
const LENGTHS = [["kurz", "Kurz", "3 Wendepunkte"], ["mittel", "Mittel", "5 Wendepunkte"], ["lang", "Lang", "8 Wendepunkte"]];
const MODES = [["knopf", "Nur mit Knopf", "Ein Handy hört zu, solange jemand den Knopf hält."], ["misch", "Knopf und Rückfrage", "Nach einer Rückfrage hören die Handys von selbst zu."], ["offen", "Immer offen", "Die Handys hören immer zu. Gut in ruhigen Räumen."]];
let token = null, state = null, close = null, scene = null, home = null, lines = [], playing = false, length = "kurz", online = true;

try { scene = new Scene($("stage"), $("labels")); } catch (error) { console.error(error); toast("Dieser Browser zeigt keine 3D-Grafik. Das Spiel läuft ohne Bild weiter."); }
if (scene && store.get("quality") !== undefined && store.get("quality") !== null) { scene.auto = false; scene.setQuality(store.get("quality")); }
const auth = () => ({ Authorization: "Bearer " + token });
const act = (was, more = {}) => send("/api/tv/do", { was, ...more }, auth()).catch((e) => toast(e.message));

let toastTimer;
function toast(text) { $("toast").textContent = text; $("toast").hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $("toast").hidden = true; }, 5000); }

function choice(box) {
  box.replaceChildren(...LENGTHS.map(([id, name, text]) => el("button", { role: "radio", "aria-checked": String(id === length), onclick: () => { length = id; document.querySelectorAll(".choice").forEach(choice); } }, name, el("small", {}, text))));
}
document.querySelectorAll(".choice").forEach(choice);

// Home screen

async function showHome() {
  const tokens = store.get("kampagnen", []);
  const [health, list] = await Promise.all([fetch("/api/health").then((r) => r.json()).catch(() => null), send("/api/campaigns/list", { tokens }).catch(() => [])]);
  if (token) return;
  $("password").hidden = !health?.passwort; $("password").value = store.get("passwort", "");
  $("home-status").textContent = !health ? "Der Server antwortet nicht." : [
    (health.stimmen === "laedt" || health.ohren === "laedt" || health.kopf.laedt) && "Der Server lädt noch Stimmen, Spracherkennung oder den Spielleiter. Beim ersten Start dauert das ein paar Minuten.",
    !health.kopf.laedt && !health.kopf.bereit?.length && "Es ist keine KI eingerichtet. Ein einfacher Spielleiter mit festen Texten übernimmt.",
    (health.stimmen === "fehler" || health.ohren === "fehler") && "Stimmen oder Spracherkennung fehlen. Tippen und Mitlesen geht trotzdem."].filter(Boolean).join(" ");
  if (health && $("home-status").textContent) setTimeout(() => { if (!token) showHome(); }, 6000);
  $("saved").hidden = !list.length;
  $("campaigns").replaceChildren(...list.map((c) => el("li", {},
    el("button", { class: "open", onclick: () => open(c.token) }, el("b", {}, c.name), el("span", {}, [c.crew.join(", ") || "Noch keine Crew", c.phase === "ende" ? "Abgeschlossen" : c.fortschritt[1] ? `Wendepunkt ${c.fortschritt[0]} von ${c.fortschritt[1]}` : "Noch nicht gestartet", new Date(c.gespielt * 1000).toLocaleDateString("de-DE", { day: "numeric", month: "long" })].join(" · "))),
    el("button", { class: "drop", onclick: async (e) => { if (e.target.dataset.sure) { await send("/api/campaigns/delete", { token: c.token }); store.set("kampagnen", store.get("kampagnen", []).filter((t) => t !== c.token)); showHome(); } else { e.target.dataset.sure = 1; e.target.textContent = "Wirklich löschen?"; } } }, "Löschen"))));
}

async function loadHomeRoom() {
  if (!scene) return;
  home = home || await fetch("/web/tv/home.json").then((r) => r.json()).catch(() => null);
  if (home && !token) scene.update(home);
}

$("new").addEventListener("submit", async (event) => {
  event.preventDefault(); sound.unlock(); $("home-error").textContent = "";
  try {
    const answer = await send("/api/campaigns", { passwort: $("password").value });
    store.set("passwort", $("password").value); store.set("kampagnen", [answer.token, ...store.get("kampagnen", [])]); open(answer.token);
  } catch (error) { $("home-error").textContent = error.message; if (error.status === 403) { $("password").hidden = false; $("password").focus(); } }
});

function open(next) {
  sound.unlock(); stayAwake(); token = next; state = null; lines = [];
  close = listen("/api/tv/events", auth(), onEvent, (status) => {
    if (status === "weg") { toast("Diese Kampagne gibt es auf dem Server nicht mehr."); leave(); }
    if (status === "da" && document.hidden) act("verdeckt", { an: true });
    if (status === "getrennt" && online) toast("Die Verbindung zum Server ist weg. Ich versuche es weiter.");
    online = status === "da";
  });
}
async function leave() {
  if (state?.phase === "spiel" && !state.pause) await act("pause");
  close?.(); token = state = usage = null; lines = []; hold(); sound.setMood(""); render(); showHome(); loadHomeRoom();
}

/** Hold the sounds if nobody sees this page and until somebody continues the game. */
const hold = () => sound.hold(document.hidden || Boolean(state?.angehalten));
document.addEventListener("visibilitychange", async () => { if (document.hidden) hold(); if (token) await act("verdeckt", { an: document.hidden }); hold(); });

// Events

function onEvent(event) {
  if (event.typ === "zustand") { state = event.zustand; render(); }
  if (event.typ === "sage") { event.data = event.audio ? fetch(event.audio).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null) : null; lines.push(event); play(); }
  if (event.typ === "still") { lines = lines.filter((l) => !event.ids.includes(l.id)); sound.hush(event.ids); }
  if (event.typ === "wurf") showDice($("dice"), event);
  if (event.typ === "ton") sound.effects[event.name]?.();
  if (event.typ === "aktion") { const kind = scene?.action(event); (sound.effects[kind] || sound.effects[event.art])?.(); setTimeout(() => sound.effects[event.treffer ? "treffer" : "daneben"](), 330); }
}

async function play() {
  if (playing) return; playing = true;
  while (lines.length) {
    const line = lines.shift(), figure = state?.figuren.find((f) => f.id === line.wer), offer = line.art === "bestaetigung";
    $("subtitle").hidden = offer; if (offer) sound.effects.bestaetigung();
    const [face, words] = $("subtitle").children; face.hidden = !figure; if (figure) { const c = face.getContext("2d"); c.clearRect(0, 0, 160, 160); c.drawImage(portrait(figure), 0, 0); }
    words.firstElementChild.hidden = !line.name; words.firstElementChild.textContent = line.name || ""; words.lastElementChild.textContent = line.text;
    scene?.speak(line.wer); const move = setInterval(() => scene?.speak(line.wer), 300);
    await sound.speak(line, figure?.aussehen.art === "droide"); clearInterval(move);
    if (token) send("/api/tv/do", { was: "gespielt", id: line.id }, auth()).catch(() => {});
  }
  playing = false; setTimeout(() => { if (!playing) $("subtitle").hidden = true; }, 700);
}

// Views

const portraits = new Map();
function portrait(figure, size = 160) {
  const key = figure.id + JSON.stringify(figure.aussehen);
  if (!portraits.has(key)) { const c = el("canvas", { width: size, height: size }); draw(c, figure.aussehen, null, true); portraits.set(key, c); }
  const copy = el("canvas", { width: size, height: size }); copy.getContext("2d").drawImage(portraits.get(key), 0, 0); return copy;
}

const drawn = {};
/** Change a part of the page only if its data changed. */
function part(name, data, make) { const key = JSON.stringify(data); if (drawn[name] !== key) { drawn[name] = key; make(); } }

let roomId = null, curtainTimer;
function render() {
  const s = state, phase = s?.phase;
  $("home").hidden = Boolean(token); $("lobby").hidden = phase !== "lobby"; $("hud").hidden = !(phase === "spiel" || (phase === "bau" && s.raum)) || s.pause; $("pause").hidden = !(phase === "spiel" && s.pause); $("end").hidden = phase !== "ende";
  $("labels").classList.toggle("off", phase !== "spiel" || s.pause); menu(); hold();
  if (!s) { $("curtain").hidden = true; return; }
  const building = phase === "bau"; clearTimeout(curtainTimer);
  $("curtain-text").textContent = s.titel && s.szene === 0 ? s.titel : s.bau_text || "";
  if (building) $("curtain").hidden = false; else curtainTimer = setTimeout(() => { $("curtain").hidden = true; }, 500);
  if (s.hinweis) toast(s.hinweis);
  if (s.raum && !building) { if (roomId !== s.raum.id) { roomId = s.raum.id; sound.effects.tuer(); } scene?.update(s); }
  sound.setMood(phase === "ende" || s.pause ? "ruhe" : s.kampf ? "kampf" : "ruhe");
  if (phase === "lobby") lobby(s);
  if (phase === "spiel") hud(s);
  if (phase === "ende") ending(s);
}

const qr = (code) => `/api/qr/${code}.svg?o=${encodeURIComponent(location.origin)}`;
function lobby(s) {
  part("ticket", s.code, () => { $("qr").src = qr(s.code); $("code").textContent = s.code; $("address").textContent = `${location.host}/handy`; });
  const ready = s.spieler.filter((p) => p.figur).length, texts = { beschreiben: "beschreibt eine Figur", frage: "erzählt von früher", anpassen: "prüft die Figur", fertig: "" };
  $("start").disabled = !ready || s.spieler.some((p) => p.arbeitet) || Boolean(s.denkt);
  $("lobby-hint").textContent = !s.spieler.length ? "Scannt den Code und beschreibt eure Figuren, einfach mit eurer Stimme." : s.spieler.every((p) => p.fertig) ? "Alle sind bereit. Wählt die Länge und legt ab." : "Ein bis acht Personen können mitspielen.";
  part("posters", [s.spieler, s.figuren], () => $("posters").replaceChildren(...s.spieler.map((p, nr) => {
    const f = s.figuren.find((x) => x.id === p.figur), empty = el("canvas", { width: 160, height: 160 });
    return el("li", {}, f ? portrait(f) : empty, el("b", {}, p.name), el("small", {}, p.arbeitet ? "Die KI denkt nach" : p.fertig ? f?.konzept || "" : texts[p.schritt]), p.fertig ? el("span", { class: "done" }, "Bereit") : null, el("button", { class: "kick", title: "Entfernen", onclick: () => act("entfernen", { nr }) }, "Entfernen"));
  })));
}

function hud(s) {
  $("room").textContent = s.raum?.name || ""; $("story").textContent = s.titel || "";
  part("stock", [s.vorraete, s.fortschritt], () => $("stock").replaceChildren(el("span", {}, "Wendepunkte ", el("b", {}, `${s.fortschritt[0]}/${s.fortschritt[1]}`)), el("span", {}, "Medikits ", el("b", {}, String(s.vorraete.medikits))), el("span", {}, "Treibstoff ", el("b", {}, String(s.vorraete.treibstoff)))));
  $("round").hidden = !s.kampf; if (s.kampf) { const names = s.kampf.offen.map((id) => s.figuren.find((f) => f.id === id)?.name).filter(Boolean); part("round", [s.kampf.runde, names], () => $("round").replaceChildren(`Runde ${s.kampf.runde}`, el("small", {}, names.length ? "Noch dran: " + names.join(", ") : "Die Gegner ziehen"))); }
  $("next").hidden = !(s.szene_fertig && !s.kampf && !s.denkt && !s.angebot);
  const busy = s.aufstieg.length ? "Sucht euch auf dem Handy eine Verbesserung aus" : s.denkt; $("thinking").hidden = !busy; $("thinking").lastElementChild.textContent = busy || "";
  $("brain").hidden = !(s.kopf && !s.kopf.name && s.kopf.fehler);
  $("offer").hidden = !s.angebot; if (s.angebot) { $("offer-name").textContent = s.figuren.find((f) => f.id === s.angebot.figur)?.name || ""; $("offer-text").textContent = s.angebot.text; $("offer-hint").textContent = s.angebot.aufwand ? (s.angebot.aufwand === "haupt" ? "Das ist deine Hauptaktion." : "Das machst du nebenbei.") : "Falsch verstanden? Sag es einfach."; $("subtitle").hidden = true; }
  const crew = s.figuren.filter((f) => f.art !== "npc" && !f.tot);
  part("crew", [crew, s.kampf, s.angebot?.figur], () => $("crew").replaceChildren(...crew.map((f) => el("li", { "data-w": f.wunden, class: [f.weg ? "weg" : "", s.angebot?.figur === f.id ? "aktiv" : "", s.kampf ? (s.kampf.offen.includes(f.id) ? "dran" : "fertig") : ""].join(" ") }, portrait(f), el("b", {}, f.name), el("span", {}, f.weg ? "nicht dabei" : f.verbunden || f.art === "begleiter" ? f.zustand : "Handy getrennt")))));
}

/** The end of a story: an award for each figure, the numbers and the dead. */
function ending(s) {
  const end = s.ende || { auszeichnungen: {}, gefallen: [] }, count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  $("end-title").textContent = s.titel; $("end-numbers").textContent = end.szenen ? `${count(end.szenen, "Szene", "Szenen")}, ${count(end.kaempfe, "Gefecht", "Gefechte")}, ${count(s.fortschritt[0], "Wendepunkt", "Wendepunkte")}` : "";
  part("awards", [s.figuren, end], () => {
    $("awards").replaceChildren(...s.figuren.filter((f) => end.auszeichnungen[f.id]).map((f) => el("li", {}, portrait(f), el("b", {}, f.name), el("strong", {}, end.auszeichnungen[f.id].titel), el("small", {}, end.auszeichnungen[f.id].text))));
    $("fallen").hidden = !end.gefallen.length; $("fallen").replaceChildren("Unvergessen: ", ...end.gefallen.map((f) => el("span", {}, portrait(f), f.name)));
  });
}

// Menu and keys

const volume = { stimmen: 1, musik: 1, effekte: 1, ...store.get("ton", {}) }; sound.setVolume(volume);
let menuOpen = false, usage = null;
const count = new Intl.NumberFormat("de-DE", { maximumSignificantDigits: 3, notation: "compact" }), money = new Intl.NumberFormat("de-DE", { style: "currency", currency: "USD" });
async function loadUsage() { if (!token) return; usage = await fetch("/api/tv/usage", { headers: auth() }).then((r) => (r.ok ? r.json() : null)).catch(() => null); menu(); }
/** Show who answers and how many tokens the answers used. */
function brain(s) {
  const who = s.kopf?.name || (s.kopf?.bereit?.length ? "" : "einfacher Spielleiter mit festen Texten"), tokens = (sum) => sum.neu + sum.bekannt + sum.geschrieben;
  const row = (name, sum) => el("tr", {}, el("th", { scope: "row" }, name), el("td", {}, count.format(sum.antworten)), el("td", {}, count.format(tokens(sum))), el("td", {}, sum.wert ? money.format(sum.wert) : "–"));
  return [
    who && el("p", {}, `Zuletzt am Werk: ${who}${usage?.abo && who === "Claude Code" ? ", über das Claude-Abo" : ""}`),
    !usage?.gesamt.antworten ? el("p", {}, "Noch keine Tokens gezählt.") : el("table", {}, el("thead", {}, el("tr", {}, ["", "Antworten", "Tokens", "Wert"].map((t) => el("th", { scope: "col" }, t)))),
      el("tbody", {}, row("Diese Kampagne", usage.kampagne), row("Heute", usage.heute), row("30 Tage", usage.monat), row(`Seit ${new Date(usage.seit).toLocaleDateString("de-DE", { day: "numeric", month: "numeric", year: "2-digit" })}`, usage.gesamt))),
    usage?.gesamt.wert > 0 && el("p", { class: "fine" }, `Der Wert ist geschätzt, nach den API-Preisen in US-Dollar.${usage.abo ? " Im Abo steht er auf keiner Rechnung, die Tokens zählen aber zum Kontingent." : ""}`),
  ];
}
function toggleMenu(next = !menuOpen) { menuOpen = next; if (next) loadUsage(); menu(); (next ? $("menu").querySelector("button") : $("menu-button")).focus(); if (!next) document.activeElement.blur(); }
function menu() {
  const s = state, fun = (action) => () => { action(); menu(); }, leaving = (action) => () => { toggleMenu(false); action(); };
  $("menu").hidden = !menuOpen; $("menu-button").setAttribute("aria-expanded", String(menuOpen)); if (!menuOpen) return;
  const quality = scene?.auto === false ? scene.quality : -1, group = (title, ...content) => el("section", {}, el("h3", {}, title), ...content), full = Boolean(document.fullscreenElement);
  const option = (on, name, text, action) => el("button", { role: "radio", "aria-checked": String(on), onclick: fun(action) }, name, text && el("small", {}, text));
  part("menu", [Boolean(s), s?.phase, s?.pause, s?.mikrofon, s?.szene_fertig, quality, full, usage, s?.kopf?.name], () => {
    const focus = [...$("menu").querySelectorAll("button, input")].indexOf(document.activeElement);
    $("menu").replaceChildren(...[
      el("header", {}, el("h2", {}, "Menü"), el("button", { class: "shut", onclick: () => toggleMenu(false) }, "Schließen")),
      s && group("Spiel", el("div", { class: "line" }, ...[
        s.phase === "spiel" && !s.pause && el("button", { onclick: leaving(() => act("pause")) }, "Pause ", el("kbd", {}, "Leertaste")), s.phase === "spiel" && s.pause && el("button", { onclick: leaving(() => act("weiter")) }, "Weiterspielen"),
        s.phase === "spiel" && !s.pause && s.szene_fertig && el("button", { onclick: leaving(() => act("weiterziehen")) }, "Nächste Szene ", el("kbd", {}, "N")), el("button", { onclick: leaving(leave) }, "Zum Start")].filter(Boolean))),
      s && group("Verbrauch der KI", ...brain(s)),
      s && group("Mikrofon der Handys", el("div", { class: "options", role: "radiogroup" }, MODES.map(([id, name, text]) => option(s.mikrofon === id, name, text, () => act("mikrofon", { modus: id }))))),
      group("Lautstärke", ...[["stimmen", "Stimmen"], ["musik", "Musik"], ["effekte", "Geräusche"]].map(([id, name]) => el("label", {}, name, el("input", { type: "range", min: 0, max: 1, step: .05, value: volume[id], oninput: (e) => { volume[id] = +e.target.value; sound.unlock(); sound.setVolume(volume); store.set("ton", volume); }, onchange: () => id === "effekte" && sound.effects.ja() })))),
      group("Bild", el("div", { class: "line", role: "radiogroup" }, scene && [[-1, "Automatisch"], [0, "Einfach"], [1, "Mittel"], [2, "Schön"]].map(([q, name]) => option(quality === q, name, "", () => { scene.auto = q < 0; scene.setQuality(q < 0 ? 2 : q); store.set("quality", q < 0 ? null : q); }))),
        el("div", { class: "line" }, el("button", { onclick: fullscreen }, full ? "Vollbild beenden " : "Vollbild ", el("kbd", {}, "F")))),
    ].filter(Boolean)); if (focus >= 0) $("menu").querySelectorAll("button, input")[focus]?.focus();
  });
}
const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});

/** Move the focus with the arrow keys, for example with the remote control of a TV. */
function moveFocus(key) {
  const layer = menuOpen ? $("menu") : document.body, nodes = [...layer.querySelectorAll("button:not(:disabled), input")].filter((n) => n.offsetParent !== null || n.getClientRects().length), from = document.activeElement;
  if (!nodes.includes(from)) { (nodes.find((n) => n.matches(".big")) || nodes[0])?.focus(); return; }
  const across = key === "ArrowLeft" || key === "ArrowRight", sign = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1, a = from.getBoundingClientRect(); let best = null, least = Infinity;
  for (const node of nodes) {
    const b = node.getBoundingClientRect(), dx = b.x + b.width / 2 - a.x - a.width / 2, dy = b.y + b.height / 2 - a.y - a.height / 2, ahead = sign * (across ? dx : dy), side = Math.abs(across ? dy : dx);
    if (node !== from && ahead > 4 && ahead + side * 2.5 < least) { least = ahead + side * 2.5; best = node; }
  }
  best?.focus();
}
addEventListener("keydown", (e) => {
  const field = e.target.matches?.("input:not([type=range])"), playing = state?.phase === "spiel" && !document.querySelector("#curtain:not([hidden])"), key = e.key.toLowerCase();
  if (field || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key.startsWith("Arrow") && !(e.target.type === "range" && /Left|Right/.test(e.key))) { e.preventDefault(); moveFocus(e.key); return; }
  if (e.repeat) return;
  if (key === "m") toggleMenu(); else if (key === "escape" && menuOpen) toggleMenu(false); else if (key === "f") fullscreen();
  else if (key === "n" && playing && state.szene_fertig && !state.pause) act("weiterziehen");
  else if (key === " " && playing && !e.target.matches?.("button")) { e.preventDefault(); act(state.pause ? "weiter" : "pause"); }
});
// After a click with the mouse, the space key must not press the same button again.
addEventListener("click", (e) => { if (e.detail > 0) document.activeElement?.matches("button") && document.activeElement.blur(); });
$("menu-button").addEventListener("click", () => toggleMenu()); addEventListener("pointerdown", (e) => { if (menuOpen && !$("menu").contains(e.target) && e.target !== $("menu-button")) toggleMenu(false); });

let moving;
document.addEventListener("fullscreenchange", menu);
for (const type of ["mousemove", "keydown", "touchstart"]) addEventListener(type, () => { document.body.classList.add("moving"); clearTimeout(moving); moving = setTimeout(() => document.body.classList.remove("moving"), 3500); });
document.body.classList.add("moving");
$("go-on").addEventListener("click", () => act("weiterziehen")); $("home-again").addEventListener("click", leave);
$("start").addEventListener("click", () => act("start", { laenge: length }));
$("again").addEventListener("click", () => act("neu", { laenge: length }));
$("resume").addEventListener("click", () => act("weiter"));
setInterval(() => {
  if (state?.raum?.alarm && state.phase === "spiel" && !state.pause && !playing) sound.alarm();
  if (state?.phase === "spiel" && state.pause) part("pause", [state.code, state.spieler], () => { $("pause-qr").src = qr(state.code); $("pause-code").textContent = state.code; $("present").replaceChildren(...state.spieler.filter((p) => p.figur).map((p) => el("li", { class: p.verbunden ? "da" : "" }, p.name))); });
}, 1000);

window.rim = { get state() { return state; }, scene };
render(); showHome(); loadHomeRoom();
