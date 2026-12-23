// The look of a graphic novel: muted colors, a pen that draws areas with hard shadows, and small helpers. The TV and the phone use the same code.

export const COLORS = {
  rostrot: "#894635", petrol: "#2d686d", sand: "#ab926f", violett: "#624b7a", oliv: "#666e43", schwarz: "#333138", creme: "#c6bda8", senfgelb: "#b08945",
  himmelblau: "#618ba6", moosgruen: "#3e5a42", weinrot: "#5c2733", orange: "#af6e3f", rosa: "#b1808e", grau: "#7b7e82",
};
export const HAIR = {
  schwarz: "#1f1c22", braun: "#4f3829", blond: "#a99260", rot: "#814331", grau: "#7e7e83", tuerkis: "#3e8b86", weiss: "#bebdb9", kupfer: "#956443", pink: "#a2537a", lila: "#6b4d8b", blau: "#3b598a", gruen: "#547c4a",
};
export const INK = "#0f0c13", GOLD = "#c4923e";
// The five skin tones of each people, from light to dark.
const TONES = ["blass", "hell", "mittel", "dunkel", "tiefdunkel"];
const SKIN = {
  mensch: ["#e2cebc", "#d8ba9e", "#b08664", "#6d4c39", "#483228"], echse: ["#b6be89", "#91a764", "#6c8b52", "#476549", "#394850"], blauhaut: ["#adc7d4", "#86afc7", "#5983a9", "#3f5984", "#3e3d6a"],
  droide: ["#dbd8cf", "#bcbfc2", "#91979b", "#636b71", "#957849"], katze: ["#dcd3c5", "#c79e6b", "#9f764e", "#6a5a56", "#3b373f"], vogel: ["#dad4c6", "#c8a259", "#a75f43", "#447388", "#403e51"],
  kaefer: ["#c0c78e", "#879f55", "#478973", "#765789", "#41374d"], tentakel: ["#d7afb5", "#bf8696", "#8b6b9a", "#4e7a8c", "#3c4764"], einauge: ["#cdcfa3", "#c79e70", "#a17692", "#638373", "#54475b"], fels: ["#c1b8aa", "#9c9283", "#7e7069", "#615960", "#45424c"],
};

/** Hair fits these peoples. All other peoples can only wear hats. */
export const HAIRY = ["mensch", "blauhaut", "einauge"];
export const HATS = ["kapuze", "hut", "kappe", "muetze", "turban", "helm", "kopftuch"];
/** Tell if a part of the look is visible on this figure. */
export const visible = (look, part, value) => HAIRY.includes(look.art) || !(part === "haarfarbe" || (part === "frisur" && value !== "glatze" && !HATS.includes(value)));

// The figure stands at x = 120. The space at the right side is for long weapons.
export const WIDTH = 340, HEIGHT = 420, CENTER = 120;
// The pivots of the moving parts in the coordinates of the figure.
export const NECK = [CENTER, 136], ARM = [CENTER + 31, 166];

export function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (v) => Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount);
  return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

export const skinOf = (look) => (SKIN[look.art] || SKIN.mensch)[Math.max(0, TONES.indexOf(look.haut))];

const canvasOf = (width, height) => Object.assign(document.createElement("canvas"), { width, height });

// Small light and dark strokes. All figures use the same picture, because it is slow to draw.
let strokes;
function grain() {
  if (strokes) return strokes;
  strokes = canvasOf(160, 160); const c = strokes.getContext("2d"); let n = 7;
  const random = () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 320; i++) { c.fillStyle = random() > .5 ? "rgba(255,240,215,.05)" : "rgba(0,0,0,.09)"; c.fillRect(random() * 156, random() * 158, 1 + random() * 3, .6 + random() * .8); }
  return strokes;
}

export class Pen {
  /** The box [x, y, width, height] is the part of the figure that the canvas shows. */
  constructor(scale, box = [0, 0, WIDTH, HEIGHT]) {
    this.scale = scale;
    this.shadow = 10; this.lights = [];
    this.canvas = canvasOf(Math.round(box[2] * scale), Math.round(box[3] * scale));
    this.c = this.canvas.getContext("2d");
    this.c.scale(scale, scale); this.c.translate(-box[0], -box[1]);
    this.c.lineJoin = this.c.lineCap = "round";
  }

  /** Make all subsequent drawings larger or smaller. The point `from` of the drawing goes to the point `to`. */
  zoom(size, from, to) { this.c.translate(...to); this.c.scale(size, size); this.c.translate(-from[0], -from[1]); }

  /** Draw a light after all other areas. A light has no shadow and no dark edge. */
  light(draw) { const place = this.c.getTransform(); this.lights.push(() => { this.c.setTransform(place); draw(); }); }

  // Draw one area with a thin outline. The light comes from the left side, thus the right side has a hard shadow.
  shape(color, draw, { line = 5, soft = true } = {}) {
    const c = this.c, area = () => { c.beginPath(); draw(c); c.closePath(); }, width = line >= 4 ? this.shadow : 3;
    area(); c.fillStyle = color; c.fill();
    if (soft) {
      c.save(); c.clip(); c.fillStyle = "rgba(18,12,30,.46)"; c.fillRect(-WIDTH, -HEIGHT, 3 * WIDTH, 3 * HEIGHT);
      c.translate(-width, -width * .35); area(); c.fillStyle = color; c.fill(); c.restore();
    }
    if (line) { area(); c.strokeStyle = INK; c.lineWidth = line * .52; c.stroke(); }
  }

  line(color, width, ...points) {
    const c = this.c;
    c.beginPath(); c.moveTo(...points[0]); points.slice(1).forEach((p) => c.lineTo(...p));
    c.strokeStyle = color; c.lineWidth = width * .72; c.stroke();
  }

  dot(color, x, y, r, line = 0) {
    const c = this.c;
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = color; c.fill();
    if (line) { c.strokeStyle = INK; c.lineWidth = line * .55; c.stroke(); }
  }

  // Make the lower part darker and add grain. Then put a thin light at the left side and a dark edge around everything.
  edge() {
    const { canvas, c, scale: s } = this, { width: w, height: h } = canvas;
    const area = (color) => { const copy = canvasOf(w, h), k = copy.getContext("2d"); k.drawImage(canvas, 0, 0); k.globalCompositeOperation = "source-in"; k.fillStyle = color; k.fillRect(0, 0, w, h); return copy; };
    const light = area("#e8d2ae"), dark = area("#0b090e");
    const g = c.createLinearGradient(0, HEIGHT * .3, 0, HEIGHT); g.addColorStop(0, "rgba(10,8,18,0)"); g.addColorStop(1, "rgba(10,8,18,.34)");
    c.globalCompositeOperation = "source-atop"; c.fillStyle = g; c.fillRect(-WIDTH, -HEIGHT, 3 * WIDTH, 3 * HEIGHT);
    c.fillStyle = c.createPattern(grain(), "repeat"); c.fillRect(-WIDTH, -HEIGHT, 3 * WIDTH, 3 * HEIGHT); c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "destination-over"; c.drawImage(light, -1.6 * s, -.7 * s);
    for (let a = 0; a < 8; a++) c.drawImage(dark, Math.cos(a / 8 * 6.283) * 2.6 * s, Math.sin(a / 8 * 6.283) * 2.6 * s);
    c.globalCompositeOperation = "source-over"; this.lights.forEach((draw) => draw());
    return canvas;
  }
}

export const poly = (points) => (c) => points.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p)));
export const round = (x, y, w, h, r) => (c) => c.roundRect(x, y, w, h, r);
/** Draw a closed form from commands: "M x y", "L x y" and "Q cx cy x y". The numbers are relative to the point (x, y). */
export const path = (x, y, text) => (c) => { for (const [, k, rest] of text.matchAll(/([MLQ])([^MLQ]+)/g)) { const n = rest.trim().split(/[\s,]+/).map(Number); if (k === "M") c.moveTo(x + n[0], y + n[1]); else if (k === "L") for (let i = 0; i < n.length; i += 2) c.lineTo(x + n[i], y + n[i + 1]); else for (let i = 0; i < n.length; i += 4) c.quadraticCurveTo(x + n[i], y + n[i + 1], x + n[i + 2], y + n[i + 3]); } };
