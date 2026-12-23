// The paper look: colors, a pen that draws pieces of paper, and small helpers. The TV and the phone use the same code.

export const COLORS = {
  rostrot: "#b4472b", petrol: "#1f7f86", sand: "#cda46b", violett: "#74509c", oliv: "#74803a", schwarz: "#3a3743", creme: "#e6d6b4", senfgelb: "#d99a2b",
  himmelblau: "#5fa3cf", moosgruen: "#3f6b45", weinrot: "#7a2438", orange: "#e0762a", rosa: "#d98aa0", grau: "#8a8f96",
};
export const HAIR = {
  schwarz: "#26222b", braun: "#6a4128", blond: "#d9b25a", rot: "#b5492a", grau: "#9a9aa2", tuerkis: "#2fb6ae", weiss: "#e9e6df", kupfer: "#c9743a", pink: "#e0579a", lila: "#8a56c2", blau: "#3a6fc4", gruen: "#5aa04a",
};
export const INK = "#1c1620", GOLD = "#e5a93c";
// The five skin tones of each people, from light to dark.
const TONES = ["blass", "hell", "mittel", "dunkel", "tiefdunkel"];
const SKIN = {
  mensch: ["#f8dcc4", "#f0c6a0", "#c78d5e", "#7d4f35", "#523427"], echse: ["#c4cf86", "#9ab85c", "#6f9a4c", "#47704a", "#3a4f5a"], blauhaut: ["#b4d8ea", "#86bfe0", "#5590c4", "#3d619c", "#41407e"],
  droide: ["#ece8dc", "#c9ced2", "#9aa3a8", "#69747c", "#a8803f"], katze: ["#efe3cf", "#e0a862", "#b57c46", "#75605a", "#403b46"], vogel: ["#ece4d0", "#e2ad48", "#c4613a", "#3f7f9c", "#45425c"],
  kaefer: ["#cfd98a", "#8fb04a", "#3f9a7c", "#84599e", "#473a58"], tentakel: ["#f0b8c0", "#d98aa0", "#9a6fb0", "#4a86a0", "#3d4c74"], einauge: ["#dde0a4", "#e0a868", "#b57aa0", "#64907a", "#5c4a66"], fels: ["#d2c6b2", "#ab9c88", "#8a786e", "#6a5f68", "#4a4654"],
};

/** Hair fits these peoples. All other peoples can only wear hats. */
export const HAIRY = ["mensch", "blauhaut", "einauge"];
export const HATS = ["kapuze", "hut", "kappe", "muetze", "turban", "helm", "kopftuch"];
/** Tell if a part of the look is visible on this figure. */
export const visible = (look, part, value) => HAIRY.includes(look.art) || !(part === "haarfarbe" || (part === "frisur" && value !== "glatze" && !HATS.includes(value)));

// The figure stands at x = 120. The space at the right side is for long weapons.
export const WIDTH = 340, HEIGHT = 420, CENTER = 120;
// The pivots of the moving parts in the coordinates of the figure.
export const NECK = [CENTER, 158], ARM = [CENTER + 30, 190];

export function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (v) => Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount);
  return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

export const skinOf = (look) => (SKIN[look.art] || SKIN.mensch)[Math.max(0, TONES.indexOf(look.haut))];

export class Pen {
  constructor(scale) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = WIDTH * scale;
    this.canvas.height = HEIGHT * scale;
    this.c = this.canvas.getContext("2d");
    this.c.scale(scale, scale);
    this.c.lineJoin = this.c.lineCap = "round";
  }

  // Draw one piece of paper: outline, area and a soft shadow at the right side.
  shape(color, draw, { line = 5, soft = true } = {}) {
    const c = this.c;
    c.beginPath(); draw(c); c.closePath();
    c.fillStyle = color; c.fill();
    if (soft) {
      c.save(); c.clip();
      const g = c.createLinearGradient(60, 0, 190, 0);
      g.addColorStop(0, "rgba(255,240,210,.20)"); g.addColorStop(.45, "rgba(255,240,210,0)"); g.addColorStop(1, "rgba(20,10,40,.34)");
      c.fillStyle = g; c.fillRect(0, 0, WIDTH, HEIGHT);
      c.restore();
    }
    if (line) { c.beginPath(); draw(c); c.closePath(); c.strokeStyle = INK; c.lineWidth = line; c.stroke(); }
  }

  line(color, width, ...points) {
    const c = this.c;
    c.beginPath(); c.moveTo(...points[0]); points.slice(1).forEach((p) => c.lineTo(...p));
    c.strokeStyle = color; c.lineWidth = width; c.stroke();
  }

  dot(color, x, y, r, line = 0) {
    const c = this.c;
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = color; c.fill();
    if (line) { c.strokeStyle = INK; c.lineWidth = line; c.stroke(); }
  }

  // Put a light paper edge around everything that is on the canvas.
  edge(width, color = "#f6ead0") {
    const { canvas, c } = this, copy = document.createElement("canvas");
    copy.width = canvas.width; copy.height = canvas.height;
    const k = copy.getContext("2d"), s = canvas.width / WIDTH;
    for (let a = 0; a < 16; a++) k.drawImage(canvas, Math.cos(a / 16 * 6.283) * width * s, Math.sin(a / 16 * 6.283) * width * s);
    k.globalCompositeOperation = "source-in"; k.fillStyle = color; k.fillRect(0, 0, copy.width, copy.height);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "destination-over"; c.drawImage(copy, 0, 0); c.restore();
    return canvas;
  }
}

export const poly = (points) => (c) => points.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p)));
export const round = (x, y, w, h, r) => (c) => c.roundRect(x, y, w, h, r);
/** Draw a closed form from commands: "M x y", "L x y" and "Q cx cy x y". The numbers are relative to the point (x, y). */
export const path = (x, y, text) => (c) => { for (const [, k, rest] of text.matchAll(/([MLQ])([^MLQ]+)/g)) { const n = rest.trim().split(/[\s,]+/).map(Number); if (k === "M") c.moveTo(x + n[0], y + n[1]); else if (k === "L") for (let i = 0; i < n.length; i += 2) c.lineTo(x + n[i], y + n[i + 1]); else for (let i = 0; i < n.length; i += 4) c.quadraticCurveTo(x + n[i], y + n[i + 1], x + n[i + 2], y + n[i + 3]); } };
