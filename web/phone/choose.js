// The sheets to change a figure: look, equipment and voice. All choices have pictures.
import { el, faces, symbol } from "/web/shared/api.js";
import { tall } from "/web/shared/figure.js";
import { COLORS, HAIR, skinOf, visible } from "/web/shared/paper.js";
import { closeSheet, itemPicture, nice, openSheet, picture, refreshSheet, sheetIs, toast } from "./ui.js";

const PARTS = { art: "Volk", statur: "Statur", frisur: "Kopf", haarfarbe: "Haarfarbe", haut: "Haut", kleidung: "Kleidung", farbe: "Farbe", farbe2: "Zweitfarbe", extra: "Besonderes" };
// The part of the figure that each choice shows: [x, y, width, height] or the portrait.
const VIEWS = { statur: [16, 0, 208, 420], kleidung: [20, 110, 200, 200] };
const listOf = (library, part) => library.aussehen[part === "farbe2" ? "farbe" : part];
const swatch = (part, value, look) => (part === "haut" ? skinOf({ ...look, haut: value }) : (part === "haarfarbe" ? HAIR : COLORS)[value]);

/** Draw the pictures one after the other, thus the page stays quick. */
function later(jobs) { const next = () => { const job = jobs.shift(); if (job?.box.isConnected || job?.first) job.run(); if (jobs.length) requestAnimationFrame(next); }; requestAnimationFrame(next); }

export function lookSheet(get, library, act) {
  let part = "art";
  const set = (value) => { const f = get(); f.aussehen = { ...f.aussehen, [part]: value }; act("anpassen", { figur: f.id, aussehen: { teil: part, wert: value } }); refreshSheet(); };
  openSheet("Aussehen", () => {
    const f = get(), look = f.aussehen, jobs = [], colors = ["haarfarbe", "haut", "farbe", "farbe2"].includes(part);
    const parts = Object.keys(PARTS).filter((p) => p !== "haarfarbe" || visible(look, p)); if (!parts.includes(part)) part = "frisur";
    const options = listOf(library, part).filter((v) => visible(look, part, v));
    const tiles = options.map((value) => {
      const box = el("span", { class: colors ? "swatch" : part === "statur" ? "mini tall" : "mini" }), next = { ...look, [part]: value };
      if (colors) box.style.background = swatch(part, value, look);
      else jobs.push({ box, run: () => { const c = picture(next, { size: 132, part: VIEWS[part] || true }); if (part === "statur") c.style.height = `${tall(next) / 1.14 * 100}%`; box.append(c); } });
      return el("button", { role: "radio", "aria-checked": String(look[part] === value), onclick: () => set(value) }, box, nice(value));
    });
    if (jobs.length) { jobs[0].first = true; later(jobs); }
    return el("div", { class: "looks" },
      el("div", { class: "preview" }, picture(look, { size: 260, part: [0, 0, 240, 420], label: f.name }), el("div", {},
        el("div", { class: "chips", role: "tablist" }, parts.map((p) => el("button", { role: "tab", "aria-selected": String(p === part), onclick: () => { part = p; refreshSheet(); } }, PARTS[p]))),
        el("button", { class: "link", onclick: () => act("anpassen", { figur: f.id, zufall: true }) }, "Überrasch mich"))),
      el("div", { class: "grid" + (colors ? " colors" : ""), role: "radiogroup", "aria-label": PARTS[part] }, tiles));
  }, () => [part, get()?.aussehen]);
}

const KINDS = [["", "Alle"], ["schuss", "Schießen"], ["schlag", "Nahkampf"], ["wurf", "Werfen"]];
const pick = (chosen, image, name, text, onclick) => el("button", { class: "option", "aria-pressed": String(chosen), onclick }, image, el("span", {}, el("b", {}, name), el("small", {}, text)));

export function gearSheet(title, slot, place, item, library, act) {
  let kind = "";
  openSheet(title, () => el("div", { class: "options" },
    slot === "waffe" && el("div", { class: "chips" }, KINDS.map(([id, text]) => el("button", { "aria-pressed": String(kind === id), onclick: () => { kind = id; refreshSheet(); } }, text))),
    library.gegenstaende[slot].filter((i) => !kind || i.art === kind).map((i) => pick(i.id === item?.id, itemPicture(i, slot), i.name, i.wirkung, () => { act("anpassen", { gegenstand: i.id, platz: place }); closeSheet(); }))), () => kind);
}

export function addonSheet(item, slot, place, library, act) {
  const base = library.gegenstaende[slot].find((i) => i.id === item.id), choose = (zusatz) => () => { act("anpassen", { gegenstand: item.id, zusatz, platz: place }); closeSheet(); };
  openSheet(`Zusatz für ${base.name}`, () => el("div", { class: "options" }, pick(!item.zusatz, null, "Ohne Zusatz", "Schlicht und zuverlässig.", choose("")), base.zusaetze.map((id) => pick(item.zusatz === id, null, library.zusaetze[id].name, library.zusaetze[id].wirkung, choose(id)))));
}

let sound = null, playing = null, wanted = null;
const samples = new Map();  // voice ID -> data of the sample
/** Load a sample only one time. After an error, the next tap tries it again. */
function load(id, fetchVoice) {
  if (!samples.has(id)) { const data = fetchVoice(id); samples.set(id, data); data.catch(() => samples.delete(id)); }
  return samples.get(id);
}
/** Play a sample of a voice. The audio context must start during the tap. */
async function sample(id, fetchVoice, button) {
  sound ??= new AudioContext(); sound.resume(); playing?.stop(); playing = null; wanted = id; button.classList.add("busy");
  try {
    const buffer = await sound.decodeAudioData((await load(id, fetchVoice)).slice(0));
    if (wanted === id) { playing?.stop(); playing = sound.createBufferSource(); playing.buffer = buffer; playing.connect(sound.destination); playing.start(); }
  } catch (error) { toast(error.message); }
  button.classList.remove("busy");
}
/** Load the samples of a list in advance, one after the other, while the list is open. */
async function loadAll(ids, fetchVoice, open) {
  for (const id of ids) { if (!open()) return; try { await load(id, fetchVoice); } catch { return; } }
}
const VOICES = [["weiblich", "Weiblich"], ["maennlich", "Männlich"], ["droide", "Droide"]];
export function voiceSheet(get, library, act, fetchVoice) {
  let kind = library.stimmen.find((v) => v.id === get().stimme)?.art || "weiblich";
  const prepare = () => { const now = kind; loadAll(library.stimmen.filter((v) => v.art === now).map((v) => v.id), fetchVoice, () => sheetIs("Stimme") && kind === now); };
  openSheet("Stimme", () => el("div", { class: "options" },
    el("div", { class: "chips" }, VOICES.map(([id, text]) => el("button", { "aria-pressed": String(kind === id), onclick: () => { kind = id; refreshSheet(); prepare(); } }, text))),
    library.stimmen.filter((v) => v.art === kind).map((v) => el("div", { class: "voice" }, el("button", { class: "play", "aria-label": `${v.name} anhören`, onclick: (e) => sample(v.id, fetchVoice, e.currentTarget) }),
      el("button", { class: "option", "aria-pressed": String(get().stimme === v.id), onclick: () => { get().stimme = v.id; act("anpassen", { figur: get().id, stimme: v.id }); refreshSheet(); } }, el("b", {}, v.name))))), () => [kind, get()?.stimme]);
  prepare();
}

export function helpSheet() {
  const die = (art, haupt, neben) => { const n = el("span", { class: "die " + art }); n.append(...faces({ art, haupt, neben }).map(symbol)); return n; };
  openSheet("Kurz erklärt", () => el("div", { class: "help" },
    el("p", {}, el("b", {}, "Sag einfach, was du tust. "), "Halte den Knopf und sprich: „Ich schleiche hinter die Theke“ oder „Ich frage die Frau, was sie weiß“. Tippen geht auch."),
    el("p", {}, el("b", {}, "Du kannst Nein sagen. "), "Vor wichtigen Aktionen steht hier, wie das Spiel dich verstanden hat. Mit „Stopp“ passiert nichts."),
    el("p", {}, die("gut", 1, 0), " ", die("gold", 2, 0), " Sterne bringen Erfolg. Goldene Würfel haben mehr davon."),
    el("p", {}, die("bedrohung", 1, 0), " Risse heben Sterne auf. Bleibt mindestens ein Stern übrig, klappt es."),
    el("p", {}, die("gut", 0, 1), " ", die("bedrohung", 0, 1), " Funken bringen einen Vorteil, Warnlampen neuen Ärger. Beides geht auch, wenn du Erfolg hast."),
    el("p", {}, el("b", {}, "Im Gefecht "), "hat jede Figur pro Runde eine Hauptaktion und eine Nebensache. Die Reihenfolge ist frei, sprecht euch ab."),
    el("p", {}, el("b", {}, "Verletzt? "), "Sag, dass du jemanden mit einem Medikit versorgst. Wer am Boden liegt, braucht schnell Hilfe."),
    el("p", {}, el("b", {}, "Pause "), "geht jederzeit mit dem Knopf oben rechts. Alles wird gespeichert.")));
}
