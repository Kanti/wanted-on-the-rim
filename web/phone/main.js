// The page on the phone: join, describe the character, speak, character sheet.
import { el, faces, listen, send, stayAwake, store, symbol } from "/web/shared/api.js";
import { Recorder } from "./recorder.js";
import { addonSheet, gearSheet, helpSheet, lookSheet, voiceSheet } from "./choose.js";
import { $, closeSheet, dropSheet, itemPicture, nice, openSheet, picture, refreshSheet, sheetIs, toast } from "./ui.js";

const view = $("view");
let code = (location.pathname.match(/^\/j\/([A-Za-z]{5})$/)?.[1] || "").toUpperCase(), token = null, state = null, library = null;
let tab = "sprechen", speaker = null, busy = false, online = true, name = store.get("name", "");

const auth = () => ({ Authorization: "Bearer " + token, "X-Code": code });
const act = (was, more = {}) => send("/api/phone/do", { was, ...more }, auth()).catch((e) => hear(e.message));
/** Show a text above the microphone. If the microphone is hidden, the text appears as a message. */
function hear(text) { $("heard").textContent = text; if (text && $("dock").hidden) toast(text); }
const figure = () => state?.figuren.find((f) => f.id === speaker);

// Connection

async function join() {
  const known = store.get("handy", {});
  const answer = await send("/api/join", { code, token: known[code] }); token = answer.token; store.set("handy", { ...known, [code]: token }); store.set("code", code); history.replaceState(null, "", "/j/" + code);
  library ??= await fetch("/api/library").then((r) => r.json()); stayAwake();
  listen("/api/phone/events", auth(), (event) => { if (event.typ === "zustand") { const old = state; state = event.zustand; signal(old); render(); } }, (status) => {
    online = status === "da"; if (status === "weg") { token = null; state = null; render(); } else if (state) render();
  });
}
async function connect() { try { await join(); } catch (error) { token = null; renderCode(error.message); } }

/** Vibrate if the player must look at the phone. */
function signal(old) {
  if (!old || state.phase !== "spiel") return;
  const mine = (s) => s.angebot?.eigen && s.angebot.text, turn = (s) => s.kampf && s.figuren.some((f) => s.kampf.offen.includes(f.name)) && s.kampf.runde, growth = (s) => s.figuren.some((f) => f.aufstieg);
  if (mine(state) && mine(state) !== mine(old)) navigator.vibrate?.(60); else if (turn(state) && turn(state) !== turn(old)) navigator.vibrate?.([80, 60, 80]); else if (growth(state) && !growth(old)) navigator.vibrate?.([40, 40, 40, 40, 120]);
}

function renderCode(error = "") {
  $("dock").hidden = true; dropSheet();
  const input = el("input", { class: "code-input", maxLength: 5, value: code || store.get("code", ""), autocapitalize: "characters", autocomplete: "off", spellcheck: false, "aria-label": "Code vom Fernseher", placeholder: "CODE" });
  const enter = (e) => { e.preventDefault(); code = input.value.trim().toUpperCase(); if (/^[A-Z]{5}$/.test(code)) connect(); else renderCode("Der Code hat fünf Buchstaben."); };
  view.replaceChildren(el("h1", {}, "Wanted on the Rim"), el("p", { class: "lead" }, "Gib den Code vom Fernseher ein oder scanne den QR-Code."), el("form", { class: "stack", onsubmit: enter }, input, el("button", { class: "button" }, "Beitreten")), el("p", { role: "alert", class: "alert" }, error));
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

/** Send a sentence as if the player said it. */
async function say(text) {
  saveName(); hear(`„${text}“`);
  try { const answer = await send("/api/phone/say", { text, name, figur: speaker }, auth()); if (answer.antwort) hear(answer.antwort); return true; } catch (error) { hear(error.message); return false; }
}
$("typing").addEventListener("submit", async (e) => { e.preventDefault(); const text = $("text").value.trim(); if (!text) return; $("text").value = ""; if (!await say(text)) $("text").value = text; });
function mic() {
  const on = recorder.state === "hoert", open = recorder.auto && !on, node = $("mic"); node.className = on ? "on" : busy ? "busy" : Recorder.possible ? "" : "off";
  node.lastElementChild.textContent = on ? (recorder.stopAfterSilence ? "Ich höre zu" : "Loslassen zum Senden") : busy ? "Moment" : open ? "Ich höre mit" : Recorder.possible ? "Halten und sprechen" : "Kein Mikrofon";
}

// Views

let drawn = "", step = "", touching = false;
// A new page between the start and the end of a tap would swallow the tap.
for (const box of [view, $("sheet")]) box.addEventListener("pointerdown", () => { touching = true; });
for (const e of ["pointerup", "pointercancel"]) addEventListener(e, () => { if (touching) setTimeout(() => { touching = false; if (token) render(); }, 60); });

function render() {
  if (!token || !state) { if (token) return; renderCode(state === null && code ? "Die Verbindung ist getrennt." : ""); return; }
  if (state.phase === "weg") { token = null; const known = store.get("handy", {}); delete known[code]; store.set("handy", known); renderCode("Du bist nicht mehr dabei."); return; }
  if (touching) return;
  if (step !== state.schritt + state.arbeitet) { if (step && !step.startsWith(state.schritt)) hear(""); step = state.schritt + state.arbeitet; document.activeElement?.blur(); scrollTo(0, 0); }
  const figures = state.figuren; if (!figures.some((f) => f.id === speaker)) speaker = figures[0]?.id || null;
  const me = figure(), playing = state.phase === "spiel" && state.schritt === "fertig";
  recorder.automatic(Boolean(recorder.context) && playing && !state.pause && (state.mikrofon === "offen" || (state.mikrofon === "misch" && Boolean(state.angebot))));
  $("dock").hidden = state.arbeitet || (state.schritt === "fertig" && (!playing || state.pause || tab !== "sprechen" || !me?.anwesend)); mic();
  growth(); refreshSheet();
  // Do not replace the page while somebody uses a field.
  const key = JSON.stringify([state, tab, speaker, online]); if (key === drawn || (view.contains(document.activeElement) && document.activeElement.matches("input"))) return; drawn = key;
  view.replaceChildren(...[!online && el("div", { class: "banner warn" }, "Die Verbindung ist getrennt. Ich verbinde neu."), ...content(me, playing)].flat().filter(Boolean));
}
const go = (next) => { tab = next; scrollTo(0, 0); render(); };

function content(me, playing) {
  const help = el("button", { class: "link", onclick: helpSheet }, "Kurz erklärt: So geht das Spiel");
  if (state.arbeitet) return [el("h1", {}, me ? "Einen Moment" : "Deine Figur entsteht"), el("p", { class: "wait" }, "Der Spielleiter denkt nach")];
  if (state.schritt === "beschreiben") return describe();
  if (state.schritt === "frage") return [person(me), el("h2", {}, state.frage), el("p", { class: "soft" }, "Deine Antwort taucht später in der Geschichte auf."), el("button", { class: "button plain", onclick: () => act("ueberspringen") }, "Überspringen")];
  if (state.schritt === "anpassen") return [person(me), el("button", { class: "button", onclick: () => act("fertig") }, "Passt, ich bin bereit"), el("p", { class: "soft" }, "Tippe zum Ändern etwas an oder sag, was anders sein soll, etwa: „Ich hätte lieber etwas mit Nahkampf.“"), change(me), gear(me, true), el("h3", {}, "Eigenschaften"), traits(me)];
  if (state.phase === "lobby" || state.phase === "bau") return [person(me), el("p", { class: "lead" }, state.phase === "bau" ? "Schau auf den Fernseher, die Geschichte entsteht." : "Du bist bereit. Am Fernseher geht es los, sobald alle da sind."), help, change(me), gear(me), traits(me)];
  if (state.phase === "ende") { const award = state.auszeichnungen[me?.id]; return [el("h1", {}, "Überlebt."), award && el("div", { class: "award" }, el("small", {}, "Deine Auszeichnung"), el("b", {}, award.titel), award.text), el("p", { class: "lead" }, "Am Fernseher könnt ihr mit derselben Crew eine neue Geschichte beginnen."), person(me), traits(me)]; }
  if (!me) return [el("div", { class: "top" }, pauseButton()), ...(state.pause ? [paused()] : [el("p", { class: "wait" }, "Gleich geht es weiter")])];
  const choice = state.figuren.length > 1 && el("div", { class: "tabs", role: "tablist", "aria-label": "Wer handelt?" }, state.figuren.map((f) => el("button", { role: "tab", "aria-selected": String(f.id === speaker), onclick: () => { speaker = f.id; render(); } }, f.name)));
  const tabs = el("div", { class: "tabs", role: "tablist" }, [["sprechen", "Sprechen"], ["figur", "Figur"], ["crew", "Crew"]].map(([id, text]) => el("button", { role: "tab", "aria-selected": String(tab === id), onclick: () => go(id) }, text)));
  return [el("div", { class: "top" }, tabs, pauseButton()), tab !== "crew" && choice, ...(tab === "figur" ? [person(me), traits(me), gear(me), hooks(me), change(me)] : tab === "crew" ? [...crew(me), help] : speaking(me))];
}

const EXAMPLES = ["Eine Scharfschützin außer Dienst. Ich rede ungern mit Fremden, trage einen langen Mantel und schlafe schlecht.", "Eine alte Pilotin mit Augenklappe, die in jedem zweiten Hafen Hausverbot hat und keiner Wette widersteht.", "Ein ausgemusterter Kampfdroide, der jetzt kocht. Ich lüge miserabel und schlage notfalls mit der Bratpfanne zu.",
  "Eine Echse mit Samtstimme. Ich verkaufe jedem alles, auch zweimal, aber ich habe Höhenangst.", "Ich repariere, was andere kaputt schießen, bin schnell wütend und habe rote Locken."];
let example = Math.floor(Math.random() * EXAMPLES.length);
function describe() {
  const text = el("p", { class: "soft" }, `Zum Beispiel: „${EXAMPLES[example]}“`);
  return [el("h1", {}, "Wer bist du?"), el("p", { class: "lead" }, "Beschreibe deine Figur mit eigenen Worten: Was kann sie gut, was gar nicht, wie sieht sie aus?"), text,
    el("button", { class: "link", onclick: () => { example = (example + 1) % EXAMPLES.length; text.textContent = `Zum Beispiel: „${EXAMPLES[example]}“`; } }, "Noch ein Beispiel"),
    el("label", {}, "Dein Name im Spiel", el("input", { id: "name", value: name, maxLength: 30, autocomplete: "off", placeholder: "Oder die KI erfindet einen" }))];
}

// Pause

/** This button is always at the top of the page, on each tab. */
function pauseButton() {
  return state.pause ? state.fernseher && el("button", { class: "pause on", onclick: () => act("weiter") }, el("i", {}), "Weiter") : el("button", { class: "pause", onclick: () => act("pause") }, el("i", {}), "Pause");
}
function paused() {
  return el("div", { class: "banner" }, el("b", {}, "Pause"), state.fernseher ? "Alles ist gespeichert. Es geht genau an derselben Stelle weiter." : "Der Fernseher zeigt das Spiel gerade nicht. Holt es dort zuerst wieder nach vorn.",
    state.fernseher && el("button", { class: "button", onclick: () => act("weiter") }, "Weiterspielen"));
}

// Speak

function speaking(me) {
  if (state.pause) return [paused()];
  const out = [], o = state.angebot, fight = state.kampf, done = me.zug;
  if (o) out.push(el("div", { class: "offer" }, el("p", {}, o.text), o.aufwand && el("small", {}, o.aufwand === "haupt" ? "Das ist deine Hauptaktion." : "Das machst du nebenbei."), el("div", { class: "row" }, el("button", { class: "button no", onclick: () => act("stopp") }, "Stopp"), o.eigen && el("button", { class: "button yes", onclick: () => act("passt") }, "Passt")), el("small", {}, "Falsch verstanden? Sag einfach, was du meinst.")));
  else if (!me.anwesend && !me.tot) out.push(el("div", { class: "banner" }, el("b", {}, "Du bist gerade nicht dabei"), el("button", { class: "button", onclick: () => act("zurueck") }, "Ich bin wieder da")));
  else if (me.gesperrt) out.push(el("div", { class: "banner warn" }, el("b", {}, me.gesperrt)));
  else if (fight) out.push(el("div", { class: "banner " + (done.haupt ? "fight" : "go") }, el("b", {}, done.haupt ? "Du warst in dieser Runde schon dran" : "Du kannst handeln"), done.haupt ? "Eine zweite Hauptaktion geht noch, sie ist aber riskanter." : `Du hast eine Hauptaktion${done.neben ? "" : " und eine Nebensache"}.`), !done.haupt && el("button", { class: "button plain", onclick: () => act("passen", { figur: me.id }) }, "Diese Runde abwarten"));
  else out.push(el("div", { class: "banner" }, el("b", {}, state.ort), `${me.name} ist ${me.zone || "hier"}. Sag einfach, was du tust oder sagst.`));
  // If the turn of this figure is over, offer the next figure of the same player.
  const next = !o && fight && !fight.offen.includes(me.name) && state.figuren.find((f) => f.id !== me.id && fight.offen.includes(f.name));
  if (next) out.push(el("button", { class: "button", onclick: () => { speaker = next.id; scrollTo(0, 0); render(); } }, `Jetzt ist ${next.name} dran`));
  if (me.wartet) out.push(el("p", { class: "wait" }, "Deine Aktion kommt gleich dran")); else if (state.denkt && !o) out.push(el("p", { class: "wait" }, state.denkt));
  if (state.szene_fertig && !fight) out.push(el("button", { class: "button", onclick: () => act("weiterziehen") }, "Hier ist alles erledigt, weiterziehen"));
  if (me.wurf) out.push(rolled(me.wurf));
  if (!o && me.anwesend && !me.gesperrt) out.push(around(me));
  if (state.zuletzt.length) out.push(el("section", { class: "recent" }, el("h3", {}, "Zuletzt"), state.zuletzt.slice(-4).map((l) => el("p", {}, l.name && el("b", {}, l.name + ": "), l.text))));
  return out;
}

/** Show the persons and the things in the room. A tap gives ideas. */
function around(me) {
  const room = state.raum; if (!room) return null; const fight = state.kampf, idea = (title, sentences) => () => openSheet(title, () => el("div", { class: "options" }, el("p", { class: "soft" }, "Tippe eine Idee an oder sag etwas Eigenes."), sentences.map((s) => el("button", { class: "option", onclick: () => { closeSheet(); say(s); } }, el("b", {}, s)))));
  const people = [...room.personen].sort((a, b) => b.feind - a.feind);
  const talk = (p) => (p.feind ? [`Ich greife ${p.name} an.`, `Ich schüchtere ${p.name} ein.`, `Ich überrede ${p.name}, aufzugeben.`] : [`Ich begrüße ${p.name}.`, `Ich frage ${p.name}, was hier los ist.`, `Ich überrede ${p.name}, uns zu helfen.`, `Ich greife ${p.name} an.`]);
  const cover = room.zonen.filter((z) => z.name !== me.zone);
  return el("section", { class: "around" }, el("h3", {}, "Um dich herum"),
    people.length > 0 && el("div", { class: "people" }, people.map((p) => el("button", { class: p.feind ? "foe" : "", onclick: idea(p.name, talk(p)) }, picture(p.aussehen, { size: 112 }), el("b", {}, p.name), el("small", {}, p.konzept)))),
    fight && cover.length > 0 && el("div", { class: "chips" }, cover.map((z) => el("button", { onclick: () => say(`Ich laufe hierhin: ${z.name}.`) }, "Nach: " + z.name, z.deckung && el("i", {}, "Deckung")))),
    room.sichtbar.length > 0 && el("div", { class: "chips" }, room.sichtbar.map((t) => el("button", { class: "gold", onclick: idea(t, [`Ich nehme das hier mit: ${t}.`, `Ich untersuche das genauer: ${t}.`]) }, t))),
    !fight && el("div", { class: "chips" }, room.dinge.map((t) => el("button", { class: t.durchsucht ? "done" : "", onclick: idea(t.name, [`Ich durchsuche das hier: ${t.name}.`, `Ich verstecke mich hier: ${t.name}.`]) }, t.name))));
}

function rolled(w) {
  const dice = (n, kind, gold = 0) => [...Array(n || 0)].map((_, i) => el("i", { class: "pip" + (kind === "red" ? " red" : i < gold ? " gold" : "") }));
  return el("details", {}, el("summary", {}, `Letzte Probe: ${w.erfolg ? "geschafft" : "schiefgegangen"}${w.neben ? (w.neben === "vorteil" ? ", mit Vorteil" : ", mit Bedrohung") : ""}`), w.sichtbar && el("div", { class: "rolled" }, w.wuerfel.map((d) => { const n = el("span", { class: "die " + d.art }); n.append(...faces(d).map(symbol)); return n; })), el("ul", { class: "reasons" }, w.gruende.map((g) => el("li", {}, g.grund, el("span", {}, dice(g.gut, "blue", g.gold), dice(g.bedrohung, "red"))))));
}

// Character

function person(f) {
  if (!f) return null;
  return el("section", { class: "person" }, el("div", { class: "portrait" }, picture(f.aussehen, { size: 220, label: f.name })), el("div", {}, el("h2", {}, f.name), el("p", {}, f.konzept), el("span", { class: "state", "data-w": f.wunden }, nice(f.zustand))));
}
function traits(f) {
  const names = { gross: "Große Stärke", klein: "Kleinere Stärke", neu: "Dazugelernt", schwaeche: "Schwäche" };
  return el("ul", { class: "traits" }, f.eigenschaften.map((t) => el("li", { class: t.typ === "schwaeche" ? "weak" : "" }, el("small", {}, names[t.typ]), el("b", {}, t.text), el("span", { class: "dots" }, t.typ === "schwaeche" ? el("i", { class: "pip red" }) : [...Array(t.wuerfel)].map((_, i) => el("i", { class: "pip" + (i < t.gold ? " gold" : "") }))))));
}
const slots = (f) => [["Waffe", f.ausruestung.waffe, "waffe"], ["Schutz", f.ausruestung.schutz, "schutz"], ["Gadget", f.ausruestung.gadgets[0], "gadget", 0], ["Gadget", f.ausruestung.gadgets[1], "gadget", 1]];
/** List the equipment. Before the start, a tap changes an item. */
function gear(f, open = false) {
  return el("section", { class: "stack" }, el("h3", {}, "Ausrüstung"), slots(f).map(([label, item, slot, place]) => {
    const text = el("span", {}, el("small", {}, label), el("b", {}, item?.name || "Leer"), el("small", {}, item?.kaputt ? "Kaputt" : item?.wirkung || "")), image = itemPicture(item, slot);
    if (!open) return el("div", { class: "option still" + (item?.kaputt ? " broken" : "") }, image, text);
    const addon = item && library.gegenstaende[slot].find((i) => i.id === item.id)?.zusaetze.length > 0;
    return el("div", { class: "pair" }, el("button", { class: "option", onclick: () => gearSheet(label, slot, place, item, library, act) }, image, text), addon && el("button", { class: "side", onclick: () => addonSheet(item, slot, place, library, act) }, "Zusatz", el("b", {}, item.zusatz ? library.zusaetze[item.zusatz].name : "Keiner")));
  }));
}
async function voiceSample(id) {
  const response = await fetch("/api/phone/voice", { method: "POST", headers: { "Content-Type": "application/json", ...auth() }, body: JSON.stringify({ stimme: id }) });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).fehler || "Die Hörprobe fehlt gerade."); return response.arrayBuffer();
}
function change(f) {
  const id = f.id, get = () => state?.figuren.find((x) => x.id === id) || f, voice = library.stimmen.find((v) => v.id === f.stimme);
  return el("div", { class: "row" }, el("button", { class: "tile", onclick: () => lookSheet(get, library, act) }, el("small", {}, "Aussehen"), el("b", {}, "Ändern")), el("button", { class: "tile", onclick: () => voiceSheet(get, library, act, voiceSample) }, el("small", {}, "Stimme"), el("b", {}, voice?.name || "Wählen")));
}
function hooks(f) { return f.aufhaenger.length ? el("section", { class: "stack" }, el("h3", {}, "Vorgeschichte"), f.aufhaenger.map((t) => el("p", {}, t))) : null; }

// Crew

function crew(me) {
  const stock = state.vorraete, find = state.fundstuecke;
  return [
    el("section", { class: "stack" }, state.crew.map((f) => el("div", { class: "option still" }, picture(f.aussehen, { size: 128, label: f.name }), el("span", {}, el("b", {}, f.name), el("small", {}, f.konzept)), el("span", { class: "state", "data-w": f.wunden }, f.verbunden ? nice(f.zustand) : "Handy getrennt")))),
    el("div", { class: "row stock" }, el("p", {}, el("b", {}, String(stock.medikits)), "Medikits"), el("p", {}, el("b", {}, String(stock.treibstoff)), "Treibstoff")),
    el("p", { class: "soft" }, "Für ein Medikit sagst du einfach, wen du versorgst."),
    find.length > 0 && el("section", { class: "stack" }, el("h3", {}, "Fundstücke"), find.map((item, i) => el("button", { class: "option", onclick: () => pickPlace(me, item, i) }, itemPicture(item, item.slot), el("span", {}, el("b", {}, item.name), el("small", {}, item.wirkung))))),
    state.story.length > 0 && el("section", { class: "stack" }, el("h3", {}, "Wichtige Dinge"), el("ul", { class: "bare" }, state.story.map((s) => el("li", {}, s.name)))),
    el("div", { class: "row" }, me.anwesend && !state.pause && el("button", { class: "button plain", onclick: () => act("weg") }, "Ich muss weg")),
  ];
}
function pickPlace(me, item, i) {
  const options = item.slot === "gadget" ? [0, 1].map((p) => [me.ausruestung.gadgets[p], p]) : [[me.ausruestung[item.slot], 0]];
  openSheet(item.name, () => el("div", { class: "options" }, el("p", {}, item.wirkung), el("p", { class: "soft" }, `${me.name} nimmt es und legt dafür etwas ab.`), options.map(([old, place]) => el("button", { class: "option", onclick: () => { act("anpassen", { figur: me.id, fund: i, platz: place }); closeSheet(); } }, itemPicture(old, item.slot), el("span", {}, el("b", {}, old ? `Statt ${old.name}` : "Einstecken"), el("small", {}, old?.wirkung || ""))))));
}

/** Show the improvements after a turning point. The player must choose one. */
function growth() {
  const f = state.figuren.find((x) => x.aufstieg), title = f && `${f.name} wächst über sich hinaus`;
  if (!f) { if (growing) { growing = null; dropSheet(); } return; }
  if (sheetIs(title)) return; growing = f.id;
  const trait = (v) => f.eigenschaften.find((t) => t.id === v.eigenschaft)?.text || "";
  openSheet(title, () => el("div", { class: "options" }, el("p", {}, "Such dir eine Verbesserung aus."), f.aufstieg.map((v, nr) => el("button", { class: "option", onclick: () => act("verbesserung", { figur: f.id, nr }) }, el("i", { class: "pip" + (v.typ === "neu" ? " gold" : "") }), el("span", {}, el("small", {}, v.typ === "neu" ? "Neue Eigenschaft" : "Ein Würfel mehr"), el("b", {}, v.typ === "neu" ? v.text : trait(v)), v.typ !== "neu" && v.text !== trait(v) && el("small", {}, v.text))))), () => 0, true);
}
let growing = null;

window.rim = { get state() { return state; } };
if (code) connect(); else renderCode();
