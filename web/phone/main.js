// The page on the phone: join, describe the character, speak, character sheet.
import { el, faces, listen, send, stayAwake, store, symbol } from "/web/shared/api.js";
import { draw } from "/web/shared/figure.js";
import { Recorder } from "./recorder.js";

const $ = (id) => document.getElementById(id), view = $("view");
const PARTS = { art: "Volk", statur: "Statur", frisur: "Frisur", haarfarbe: "Haarfarbe", haut: "Hautton", kleidung: "Kleidung", farbe: "Farbe", farbe2: "Zweite Farbe", extra: "Besonderes" };
const NICE = { blauhaut: "Blauhaut", tuerkis: "türkis", kopfhoerer: "Kopfhörer" };
let code = (location.pathname.match(/^\/j\/([A-Za-z]{5})$/)?.[1] || "").toUpperCase(), token = null, state = null, library = null, tab = "sprechen", speaker = null, heard = "", busy = false, online = true, name = store.get("name", ""), secret = {};

const auth = () => ({ Authorization: "Bearer " + token, "X-Code": code });
const act = (was, more = {}) => send("/api/phone/do", { was, ...more }, auth()).catch((e) => hear(e.message));
const nice = (v) => { const t = NICE[v] || v; return t[0].toUpperCase() + t.slice(1); };
function hear(text) { heard = text; $("heard").textContent = text; }

// Connection

async function join() {
  const known = store.get("handy", {});
  const answer = await send("/api/join", { code, token: known[code] }); token = answer.token; store.set("handy", { ...known, [code]: token }); history.replaceState(null, "", "/j/" + code);
  library ??= await fetch("/api/library").then((r) => r.json()); stayAwake();
  listen("/api/phone/events", auth(), (event) => { if (event.typ === "zustand") { state = event.zustand; render(); } }, (status) => {
    online = status === "da"; if (status === "weg") { token = null; state = null; render(); } else if (state) render();
  });
}
async function connect() { try { await join(); } catch (error) { token = null; renderCode(error.message); } }

function renderCode(error = "") {
  $("dock").hidden = true;
  const input = el("input", { class: "code-input", maxLength: 5, value: code, autocapitalize: "characters", autocomplete: "off", "aria-label": "Code vom Fernseher", placeholder: "CODE" });
  view.replaceChildren(el("h1", {}, "Wanted on the Rim"), el("p", { class: "lead" }, "Gib den Code vom Fernseher ein oder scanne den QR-Code."), el("form", { onsubmit: (e) => { e.preventDefault(); code = input.value.trim().toUpperCase(); connect(); } }, el("div", { style: "display:grid;gap:12px" }, input, el("button", { class: "button" }, "Beitreten"))), el("p", { role: "alert", style: "color:#ffb3a3" }, error));
}

// Voice

const recorder = new Recorder({
  onLevel: (v) => $("mic").style.setProperty("--level", recorder.state === "hoert" ? v : 0),
  onState: (s) => { mic(); if (s === "hoert") { hear("Ich höre zu …"); navigator.vibrate?.(20); act("mikro", { an: true }); } },
  onAudio: async (blob, automatic) => {
    busy = true; mic(); if (!automatic) hear("Ich verstehe gerade …");
    try {
      const query = new URLSearchParams(); if (speaker) query.set("figur", speaker); if (automatic) query.set("auto", "1");
      const answer = await send("/api/phone/audio?" + query, blob, auth()); if (answer.text) saveName(); hear(answer.antwort || (answer.text ? `„${answer.text}“` : ""));
    } catch (error) { hear(error.message); }
    busy = false; mic();
  },
});
let press = 0;
function saveName() { const input = $("name"); if (input && input.value.trim()) { name = input.value.trim(); store.set("name", name); } }
async function begin(event) {
  event.preventDefault(); if (busy) return;
  if (!Recorder.possible) { hear("Das Mikrofon braucht eine sichere Verbindung mit https. Tippe solange."); $("text").focus(); return; }
  if (state.schritt === "beschreiben" && $("name")?.value.trim()) { saveName(); await send("/api/phone/do", { was: "name", name }, auth()).catch(() => {}); }
  if (recorder.state === "hoert") { recorder.byItself = false; recorder.stop(); press = 0; return; }
  press = Date.now();
  try { await recorder.open(); } catch { hear("Bitte erlaube das Mikrofon im Browser. Tippen geht auch."); press = 0; return; }
  recorder.start(!press); if (!press) recorder.stopAfterSilence = true;
}
function release() { if (!press || recorder.state !== "hoert") { press = 0; return; } if (Date.now() - press > 450) recorder.stop(); else recorder.stopAfterSilence = true; press = 0; }
$("mic").addEventListener("pointerdown", begin); for (const e of ["pointerup", "pointercancel"]) addEventListener(e, release);
$("mic").addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) begin(e); }); $("mic").addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") release(); }); $("mic").addEventListener("contextmenu", (e) => e.preventDefault());
$("typing").addEventListener("submit", async (e) => {
  e.preventDefault(); const text = $("text").value.trim(); if (!text) return; $("text").value = ""; saveName(); hear(`„${text}“`);
  try { const answer = await send("/api/phone/say", { text, name, figur: speaker }, auth()); if (answer.antwort) hear(answer.antwort); } catch (error) { hear(error.message); $("text").value = text; }
});
function mic() {
  const on = recorder.state === "hoert", open = recorder.auto && !on, node = $("mic"); node.className = on ? "on" : busy ? "busy" : Recorder.possible ? "" : "off";
  node.lastElementChild.textContent = on ? "Loslassen zum Senden" : busy ? "Moment" : open ? "Ich höre mit" : !Recorder.possible ? "Kein Mikrofon" : "Halten und sprechen"; if (on && recorder.stopAfterSilence) node.lastElementChild.textContent = "Ich höre zu";
}

// Views

let drawn = "", step = "";
function render() {
  if (!token || !state) { if (token) return; renderCode(state === null && code ? "Die Verbindung ist getrennt." : ""); return; }
  if (state.phase === "weg") { token = null; const known = store.get("handy", {}); delete known[code]; store.set("handy", known); renderCode("Du bist nicht mehr dabei."); return; }
  if (step !== state.schritt + state.arbeitet) { if (step && !step.startsWith(state.schritt)) hear(""); step = state.schritt + state.arbeitet; document.activeElement?.blur(); }
  const figures = state.figuren; if (!figures.some((f) => f.id === speaker)) speaker = figures[0]?.id || null;
  const me = figures.find((f) => f.id === speaker), playing = state.phase === "spiel" && state.schritt === "fertig";
  recorder.automatic(Boolean(recorder.context) && playing && !state.pause && (state.mikrofon === "offen" || (state.mikrofon === "misch" && Boolean(state.angebot))));
  $("dock").hidden = state.arbeitet || (state.schritt === "fertig" && (!playing || state.pause || tab !== "sprechen" || !me?.anwesend)); mic();
  // Do not replace the page while somebody uses a field.
  const key = JSON.stringify([state, tab, speaker, online]); if (key === drawn || (view.contains(document.activeElement) && document.activeElement.matches("input,select"))) { sheet(me); return; } drawn = key;
  view.replaceChildren(...[!online && el("div", { class: "banner warn" }, "Die Verbindung ist getrennt. Ich verbinde neu."), ...content(me, playing)].flat().filter(Boolean)); sheet(me);
}

function content(me, playing) {
  if (state.arbeitet) return [el("h1", {}, me ? "Einen Moment" : "Deine Figur entsteht"), el("p", { class: "wait" }, "Der Spielleiter denkt nach")];
  if (state.schritt === "beschreiben") return [el("h1", {}, "Wer bist du?"), el("p", { class: "lead" }, "Beschreibe deine Figur mit eigenen Worten: Was kann sie gut, was gar nicht, wie sieht sie aus?"), el("p", { class: "soft" }, "Zum Beispiel: „Ich mag Fernkampf, ich bin schüchtern und trage einen viel zu großen Mantel.“"), el("label", {}, "Dein Name im Spiel", el("input", { id: "name", value: name, maxLength: 30, placeholder: "Oder die KI erfindet einen" }))];
  if (state.schritt === "frage") return [person(me), el("h2", {}, state.frage), el("p", { class: "soft" }, "Deine Antwort taucht später in der Geschichte auf."), el("button", { class: "button plain", onclick: () => act("ueberspringen") }, "Überspringen")];
  if (state.schritt === "anpassen") return [person(me), el("button", { class: "button", onclick: () => act("fertig") }, "Passt, ich bin bereit"), el("p", { class: "soft" }, "Oder sag, was anders sein soll, etwa: „Ich hätte lieber etwas mit Nahkampf.“"), traits(me), gearChoice(me), looks(me)];
  if (state.phase === "lobby" || state.phase === "bau") return [person(me), el("p", { class: "lead" }, state.phase === "bau" ? "Schau auf den Fernseher, die Geschichte entsteht." : "Du bist bereit. Am Fernseher geht es los, sobald alle da sind."), traits(me), looks(me)];
  if (state.phase === "ende") return [el("h1", {}, "Ende gut?"), el("p", { class: "lead" }, "Am Fernseher könnt ihr mit derselben Crew eine neue Geschichte beginnen."), person(me), traits(me)];
  if (!me) return [el("p", { class: "wait" }, "Gleich geht es weiter")];
  const choice = state.figuren.length > 1 && el("div", { class: "tabs", role: "tablist", "aria-label": "Wer handelt?" }, state.figuren.map((f) => el("button", { role: "tab", "aria-selected": String(f.id === speaker), onclick: () => { speaker = f.id; render(); } }, f.name)));
  const tabs = el("div", { class: "tabs", role: "tablist" }, [["sprechen", "Sprechen"], ["figur", "Figur"], ["crew", "Crew"]].map(([id, text]) => el("button", { role: "tab", "aria-selected": String(tab === id), onclick: () => { tab = id; render(); } }, text)));
  return [tabs, choice, ...(tab === "figur" ? [person(me), traits(me), gear(me), hooks(me)] : tab === "crew" ? crew(me) : speaking(me))];
}

function speaking(me) {
  if (state.pause) return [el("div", { class: "banner" }, el("b", {}, "Pause"), "Am Fernseher geht es weiter, genau an derselben Stelle.")];
  const out = [], o = state.angebot, fight = state.kampf, done = me.zug;
  if (o) out.push(el("div", { class: "offer" }, el("p", {}, o.text), o.aufwand && el("small", {}, o.aufwand === "haupt" ? "Das ist deine Hauptaktion." : "Das machst du nebenbei."), el("div", { class: "row" }, el("button", { class: "button no", onclick: () => act("stopp") }, "Stopp"), o.eigen && el("button", { class: "button yes", onclick: () => act("passt") }, "Passt")), el("small", {}, "Falsch verstanden? Sag einfach, was du meinst.")));
  else if (!me.anwesend && !me.tot) out.push(el("div", { class: "banner" }, el("b", {}, "Du bist gerade nicht dabei"), el("button", { class: "button", onclick: () => act("zurueck") }, "Ich bin wieder da")));
  else if (me.gesperrt) out.push(el("div", { class: "banner warn" }, el("b", {}, me.gesperrt)));
  else if (fight) out.push(el("div", { class: "banner " + (done.haupt ? "fight" : "go") }, el("b", {}, done.haupt ? "Du warst in dieser Runde schon dran" : "Du kannst handeln"), done.haupt ? "Eine zweite Hauptaktion geht noch, sie ist aber riskanter." : `Du hast eine Hauptaktion${done.neben ? "" : " und eine Nebensache"}.`), !done.haupt && el("button", { class: "button plain", onclick: () => act("passen", { figur: me.id }) }, "Diese Runde abwarten"));
  else out.push(el("div", { class: "banner" }, el("b", {}, state.ort), `${me.name} ist ${me.zone || "hier"}. Sag einfach, was du tust oder sagst.`));
  if (me.wartet) out.push(el("p", { class: "wait" }, "Deine Aktion kommt gleich dran")); else if (state.denkt && !o) out.push(el("p", { class: "wait" }, state.denkt));
  if (me.wurf) out.push(rolled(me.wurf));
  if (state.szene_fertig && !fight) out.push(el("button", { class: "button plain", onclick: () => act("weiterziehen") }, "Hier ist alles erledigt, weiterziehen"));
  return out;
}

function rolled(w) {
  const dice = (n, kind, gold = 0) => [...Array(n || 0)].map((_, i) => el("i", { class: "pip" + (kind === "red" ? " red" : i < gold ? " gold" : "") }));
  return el("details", {}, el("summary", {}, `Letzte Probe: ${w.erfolg ? "geschafft" : "schiefgegangen"}${w.neben ? (w.neben === "vorteil" ? ", mit Vorteil" : ", mit Bedrohung") : ""}`), w.sichtbar && el("div", { class: "rolled" }, w.wuerfel.map((d) => { const n = el("span", { class: "die " + d.art }); n.append(...faces(d).map(symbol)); return n; })), el("ul", { class: "reasons" }, w.gruende.map((g) => el("li", {}, g.grund, el("span", {}, dice(g.gut, "blue", g.gold), dice(g.bedrohung, "red"))))));
}

const portraits = {};
function person(f) {
  if (!f) return null; const key = JSON.stringify(f.aussehen);
  if (portraits[f.id]?.key !== key) { const canvas = el("canvas", { class: "portrait", width: 220, height: 220 }); draw(canvas, f.aussehen, null, true); portraits[f.id] = { key, canvas }; }
  return el("section", { class: "person" }, portraits[f.id].canvas, el("div", {}, el("h2", {}, f.name), el("p", {}, f.konzept), el("span", { class: "state", "data-w": f.wunden }, nice(f.zustand))));
}
function traits(f) {
  const names = { gross: "Große Stärke", klein: "Kleinere Stärke", neu: "Dazugelernt", schwaeche: "Schwäche" };
  return el("ul", { class: "traits" }, f.eigenschaften.map((t) => el("li", { class: t.typ === "schwaeche" ? "weak" : "" }, el("small", {}, names[t.typ]), el("b", {}, t.text), el("span", { class: "dots" }, t.typ === "schwaeche" ? el("i", { class: "pip red" }) : [...Array(t.wuerfel)].map((_, i) => el("i", { class: "pip" + (i < t.gold ? " gold" : "") }))))));
}
const slots = (f) => [["Waffe", f.ausruestung.waffe, "waffe"], ["Schutz", f.ausruestung.schutz, "schutz"], ["Gadget", f.ausruestung.gadgets[0], "gadget", 0], ["Gadget", f.ausruestung.gadgets[1], "gadget", 1]];
function gear(f) { return el("section", { style: "display:grid;gap:8px" }, el("h3", {}, "Ausrüstung"), el("ul", { class: "list" }, slots(f).map(([label, item]) => el("li", { class: item?.kaputt ? "broken" : "" }, el("div", {}, el("small", {}, label), el("b", {}, item?.name || "Leer"), el("small", {}, item?.kaputt ? "Kaputt" : item?.wirkung || "")))))); }
function gearChoice(f) { return el("section", { style: "display:grid;gap:10px" }, el("h3", {}, "Ausrüstung"), slots(f).map(([label, item, slot, place]) => el("label", {}, label, el("select", { onchange: (e) => { e.target.blur(); act("anpassen", { gegenstand: e.target.value, platz: place }); } }, library.gegenstaende[slot].map((i) => el("option", { value: i.id, selected: i.id === item?.id }, i.id === item?.id ? item.name : i.name)))))); }
function looks(f) { return el("section", { style: "display:grid;gap:10px" }, el("h3", {}, "Aussehen"), el("div", { class: "look" }, Object.entries(PARTS).map(([part, label]) => { const options = library.aussehen[part === "farbe2" ? "farbe" : part]; return el("button", { onclick: () => act("anpassen", { figur: f.id, aussehen: { teil: part, wert: options[(options.indexOf(f.aussehen[part]) + 1) % options.length] } }) }, el("small", {}, label), nice(f.aussehen[part])); }))); }
function hooks(f) { return f.aufhaenger.length ? el("section", { style: "display:grid;gap:8px" }, el("h3", {}, "Vorgeschichte"), f.aufhaenger.map((t) => el("p", {}, t))) : null; }

function crew(me) {
  const stock = state.vorraete, find = state.fundstuecke;
  return [
    el("ul", { class: "list" }, state.crew.map((f) => el("li", {}, el("div", {}, el("b", {}, f.name), el("small", {}, f.zustand))))),
    el("h3", {}, "Vorräte"), el("p", {}, `${stock.medikits} Medikits und ${stock.treibstoff} Treibstoffzellen. Für ein Medikit sagst du einfach, wen du versorgst.`),
    find.length > 0 && el("h3", {}, "Fundstücke"), find.length > 0 && el("ul", { class: "list" }, find.map((item, i) => el("li", {}, el("div", {}, el("b", {}, item.name), el("small", {}, item.wirkung)), el("button", { onclick: () => pickPlace(me, item, i) }, "Nehmen")))),
    state.story.length > 0 && el("h3", {}, "Wichtige Dinge"), state.story.length > 0 && el("ul", { class: "list" }, state.story.map((s) => el("li", {}, s.name))),
    el("div", { class: "row" }, !state.pause && el("button", { class: "button plain", onclick: () => act("pause") }, "Pause"), me.anwesend && !state.pause && el("button", { class: "button plain", onclick: () => act("weg") }, "Ich muss weg")),
  ];
}
function pickPlace(me, item, i) {
  const options = item.slot === "gadget" ? [0, 1].map((p) => [me.ausruestung.gadgets[p], p]) : [[me.ausruestung[item.slot], 0]];
  secret.dialog = el("div", {}, el("h2", {}, item.name), el("p", {}, item.wirkung), options.map(([old, place]) => el("button", { class: "pick", onclick: () => { act("anpassen", { figur: me.id, fund: i, platz: place }); secret.dialog = null; render(); } }, old ? `Statt ${old.name}` : "Einstecken")), el("button", { class: "button plain", onclick: () => { secret.dialog = null; render(); } }, "Doch nicht")); sheet(me);
}

function sheet() {
  const f = state.figuren.find((x) => x.aufstieg), key = f ? f.id + JSON.stringify(f.aufstieg) : secret.dialog ? "dialog" : "";
  if (f && secret.shown !== key) $("sheet").replaceChildren(el("div", {}, el("h2", {}, `${f.name} wächst über sich hinaus`), el("p", {}, "Such dir eine Verbesserung aus."), f.aufstieg.map((v, nr) => el("button", { class: "pick", onclick: () => act("verbesserung", { figur: f.id, nr }) }, el("small", {}, v.typ === "neu" ? "Neue Eigenschaft" : `Besser: ${f.eigenschaften.find((t) => t.id === v.eigenschaft)?.text || ""}`), v.text))));
  else if (!f && secret.dialog) $("sheet").replaceChildren(secret.dialog);
  secret.shown = key; $("sheet").hidden = !key;
}

window.rim = { get state() { return state; } };
if (code) connect(); else renderCode();
