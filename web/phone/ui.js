// Small parts that all views of the phone use: names, pictures, sheets and short messages.
import { el } from "/web/shared/api.js";
import { draw } from "/web/shared/figure.js";
import { drawItem } from "/web/shared/items.js";

export const $ = (id) => document.getElementById(id);

const NICE = {
  kaefer: "Käfer", schnurrbart: "Schnurr\u00adbart", augenklappe: "Augen\u00adklappe", schutzbrille: "Schutz\u00adbrille", sommersprossen: "Sommer\u00adsprossen", kriegsbemalung: "Kriegs\u00adbemalung", atemmaske: "Atem\u00admaske", fliegerjacke: "Flieger\u00adjacke", himmelblau: "Himmel\u00adblau", gross: "Groß", zoepfe: "Zöpfe", muetze: "Mütze", weiss: "Weiß", tuerkis: "Türkis", gruen: "Grün", moosgruen: "Moosgrün",
  tiefdunkel: "Sehr dunkel", kopfhoerer: "Kopfhörer", seitenscheitel: "Seiten\u00adscheitel", panzer: "Rüstung", nichts: "Nichts",
};
export const nice = (v) => NICE[v] || v[0].toUpperCase() + v.slice(1);

const drawings = new Map();
/** Return a new canvas with the figure. The drawing itself is slow, thus the page keeps the last drawings. */
export function picture(look, { size = 176, weapon = null, part = true, detail = 1, label = "" } = {}) {
  const [w, h] = Array.isArray(part) ? [part[2], part[3]] : part ? [1, 1] : [340, 420], key = JSON.stringify([look, weapon, part, size]);
  if (!drawings.has(key)) { if (drawings.size > 160) drawings.clear(); const c = el("canvas", { width: size, height: Math.round(size * h / w) }); draw(c, look, weapon, part, detail); drawings.set(key, c); }
  const copy = el("canvas", { width: size, height: Math.round(size * h / w), role: "img", "aria-label": label }); copy.getContext("2d").drawImage(drawings.get(key), 0, 0); return copy;
}
export const itemPicture = (item, slot, size = 128) => (item ? drawItem(el("canvas", { class: "thing", width: size, height: size }), item, slot) : el("span", { class: "thing" }));

let timer;
export function toast(text) { $("toast").textContent = text; $("toast").hidden = !text; clearTimeout(timer); timer = setTimeout(() => { $("toast").hidden = true; }, 4500); }

// A sheet comes from the lower edge. The back button of the phone closes it.
let shown = null, before = null;
/** Open a sheet. `make` returns the content, `data` returns the data that it shows. The sheet changes only if this data changed. */
export function openSheet(title, make, data = () => 0, fixed = false) {
  if (!shown && !fixed) { before = document.activeElement; history.pushState({ sheet: true }, ""); }
  shown = { title, make, data, fixed, key: null }; refreshSheet(); $("sheet").querySelector("button")?.focus({ preventScroll: true });
}
export function refreshSheet() {
  $("sheet").hidden = !shown; if (!shown) return; const key = JSON.stringify(shown.data()); if (key === shown.key) return; shown.key = key;
  const top = (shown.open && $("sheet").firstElementChild?.scrollTop) || 0; shown.open = true;
  $("sheet").replaceChildren(el("div", {}, el("header", {}, el("h2", {}, shown.title), !shown.fixed && el("button", { class: "close", onclick: closeSheet }, "Fertig")), shown.make())); $("sheet").firstElementChild.scrollTop = top;
}
export const sheetIs = (title) => shown?.title === title;
export function dropSheet() { shown = null; refreshSheet(); }
export function closeSheet() { if (!shown) return; const back = !shown.fixed && history.state?.sheet; dropSheet(); before?.focus?.({ preventScroll: true }); if (back) history.back(); }
addEventListener("popstate", () => { if (shown && !shown.fixed) dropSheet(); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && shown && !shown.fixed) closeSheet(); });
$("sheet").addEventListener("click", (e) => { if (e.target === $("sheet") && !shown?.fixed) closeSheet(); });
