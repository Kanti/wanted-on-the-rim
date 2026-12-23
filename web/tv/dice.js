// The large dice on the TV. The server already knows the result. The animation takes about three seconds.
import { el, faces, symbol } from "/web/shared/api.js";
import { effects } from "./sound.js";

const KINDS = { gut: ["stern", "funke"], gold: ["stern", "funke"], bedrohung: ["riss", "lampe"], elite: ["riss", "lampe"] };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function showDice(box, roll) {
  const make = (die) => { const node = el("span", { class: "die " + die.art }); node.append(symbol(KINDS[die.art][Math.random() > .5 ? 1 : 0])); return [node, die]; };
  const good = roll.wuerfel.filter((d) => d.art === "gut" || d.art === "gold").map(make), bad = roll.wuerfel.filter((d) => d.art === "bedrohung" || d.art === "elite").map(make), all = [...good, ...bad];
  const pair = (a, x, b, y) => [el("span", { class: x > y ? "" : "off" }, String(x), symbol(a)), el("span", { class: y > x ? "" : "off" }, String(y), symbol(b))];
  const sum = el("div", { class: "sum" }, ...pair("stern", roll.sterne, "riss", roll.risse), ...pair("funke", roll.funken, "lampe", roll.warnlampen));
  const word = roll.gegner ? (roll.erfolg ? "Getroffen" : "Daneben") : roll.erfolg ? "Geschafft" : "Schiefgegangen";
  const stamp = el("div", { class: "stamp " + (roll.erfolg !== Boolean(roll.gegner) ? "ja" : "nein") }, word, roll.neben ? el("small", {}, roll.neben === "vorteil" ? "mit Vorteil" : "mit Bedrohung") : null);
  box.replaceChildren(el("h3", {}, roll.name), el("p", { class: "why" }, [roll.eigenschaft, roll.lage].filter(Boolean).join(" · ")), el("div", { class: "rows" }, el("div", { class: "row" }, good.map((d) => d[0])), el("div", { class: "row" }, bad.map((d) => d[0]))), sum, stamp);
  box.hidden = false; effects.wuerfel();
  const spin = setInterval(() => all.forEach(([node, die]) => { if (!node.classList.contains("still")) node.replaceChildren(symbol(KINDS[die.art][Math.random() > .5 ? 1 : 0])); }), 90);
  await wait(850);
  for (const [i, [node, die]] of all.entries()) { node.classList.add("still"); node.replaceChildren(...faces(die).map(symbol)); effects.klack(i); await wait(650 / all.length); }
  clearInterval(spin); sum.classList.add("on"); await wait(420); stamp.classList.add("on"); (roll.erfolg !== Boolean(roll.gegner) ? effects.ja : effects.nein)(); await wait(1150); box.hidden = true;
}
