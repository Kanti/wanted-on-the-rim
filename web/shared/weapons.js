// The drawings of the weapons in the library.
import { HEIGHT, INK, Pen, WIDTH, poly, round } from "./paper.js";

// The hand is at (x, y). Each weapon points to the right. The key is the ID of the weapon in the library.
const METAL = "#59626b", DARK = "#33383f", WOOD = "#6a4430", STEEL = "#b9c2c8", BRASS = "#b98d44";
const WEAPONS = {
  blaster: (t) => { t.grip(); t.box(METAL, -8, -18, 46, 14); t.lamp("#ff8a4a", 14, -11, 30, -11); },
  betaeuber: (t) => { t.grip(); t.box(BRASS, -8, -18, 46, 14); t.lamp("#7dff9a", 14, -11, 30, -11); },
  taschenblaster: (t) => { t.grip(); t.box("#6e5264", -6, -16, 28, 12); t.lamp("#ffd27a", 8, -10, 16, -10); },
  zwillingsblaster: (t) => { t.grip(); t.box(DARK, -8, -24, 48, 10); t.box(METAL, -8, -13, 48, 10); t.lamp("#5af0ff", 14, -19, 34, -19); t.lamp("#5af0ff", 14, -8, 34, -8); },
  karabiner: (t) => { t.stock(-36); t.box(WOOD, -10, -14, 44, 12); t.box(METAL, -10, -20, 80, 8); t.box(BRASS, 28, -22, 6, 18); t.lamp("#ff8a4a", 48, -16, 64, -16); },
  praezisionsgewehr: (t) => { t.stock(-40); t.box(METAL, -10, -18, 88, 11); t.box(DARK, 4, -32, 32, 11); t.lamp("#38f0ff", 48, -12, 70, -12); },
  armbrust: (t) => { t.stock(-30); t.box(WOOD, -10, -16, 62, 9); t.curve("#6c503c", 9, [36, -46], [66, -12], [36, 22]); t.line("#e6d6b4", 2, [36, -46], [14, -12], [36, 22]); t.lamp("#ffe08a", 14, -12, 58, -12); },
  ionenkarabiner: (t) => { t.stock(-32); t.box("#505269", -10, -22, 60, 16); for (const x of [10, 22, 34]) t.box("#8372be", x, -26, 6, 24, 3); t.lamp("#c0a8ff", 50, -14, 68, -14); },
  harpune: (t) => { t.stock(-32); t.box("#405c61", -10, -20, 58, 13); t.line(STEEL, 5, [40, -14], [88, -14]); t.poly(STEEL, [80, -22], [100, -14], [80, -6]); t.dot(BRASS, 4, -4, 9, 4); },
  schrotwerfer: (t) => { t.stock(-30); t.box(METAL, -8, -22, 66, 18); t.box(DARK, 46, -26, 18, 26); t.lamp("#ff6a3a", 8, -14, 36, -14); },
  schwerer_blaster: (t) => { t.stock(-30); t.box(METAL, -8, -28, 66, 26); t.box(DARK, 46, -32, 18, 34); t.lamp("#ff6a3a", 8, -14, 36, -14); },
  plasmawerfer: (t) => { t.stock(-28); t.box("#464c41", -8, -26, 58, 22); t.dot("#a6d070", 16, -30, 13, 4); t.dot("#cbd8b5", 13, -33, 5); t.poly(DARK, [48, -30], [74, -36], [74, 4], [48, -2]); t.lamp("#b6ff5a", 60, -16, 72, -16); },
  flammenwerfer: (t) => { t.stock(-26); t.box("#7d4333", -8, 0, 34, 16, 8); t.box(METAL, -8, -18, 74, 11); t.box(DARK, 60, -22, 14, 19); t.dot("#c99a55", 84, -13, 7); t.dot("#d8d1b5", 82, -12, 3); },
  granatwerfer: (t) => { t.stock(-30); t.box("#505a44", -8, -28, 62, 24, 10); t.dot(DARK, 20, -8, 15, 4); t.dot(BRASS, 20, -8, 5, 2); t.box(DARK, 50, -32, 12, 32); },
  netzwerfer: (t) => { t.stock(-26); t.box("#47596c", -8, -24, 40, 20); t.poly("#c1c5c8", [30, -26], [66, -42], [66, 14], [30, -2]); for (const y of [-26, -14, -2]) t.line(METAL, 3, [34, -14 + (y + 14) * .5], [64, y]); },
  schallkanone: (t) => { t.stock(-26); t.box("#5f4a77", -8, -24, 38, 20); for (const [i, r] of [12, 18, 25].entries()) t.poly(i % 2 ? "#2fb8b4" : DARK, [28 + i * 13, -14 - r], [40 + i * 13, -14 - r - 3], [40 + i * 13, -14 + r + 3], [28 + i * 13, -14 + r]); },
  wurfmesser: (t) => { for (const [x, y] of [[4, -26], [10, -12], [4, 2]]) { t.poly(STEEL, [x, y - 5], [x + 34, y], [x, y + 5]); t.box(DARK, x - 14, y - 4, 14, 8, 2); } },
  bumerang: (t) => { t.poly("#439390", [-8, 6], [14, -46], [32, -40], [20, -12], [58, -6], [56, 10], [6, 14]); t.dot(BRASS, 14, -2, 6, 3); },
  energieklinge: (t) => { t.box(DARK, -6, -8, 22, 12); t.lamp("#ffb03a", 20, -2, 70, -24); },
  entermesser: (t) => { t.poly(STEEL, [8, -12], [50, -40], [86, -40], [66, -16], [14, 0]); t.curve(BRASS, 6, [-10, -14], [-20, 12], [10, 10]); t.box(WOOD, -10, -8, 22, 11); },
  schockstab: (t) => { t.poly(DARK, [-12, 6], [-6, 12], [54, -44], [47, -51]); t.lamp("#9a7dff", 40, -38, 56, -53); },
  teleskopstab: (t) => { t.poly(METAL, [-44, 34], [-37, 41], [92, -78], [85, -85]); for (const [x, y] of [[-20, 16], [24, -25], [60, -58]]) t.dot(BRASS, x, y, 6, 3); },
  energiepeitsche: (t) => { t.box(DARK, -12, -7, 26, 12); t.glow("#ff5ac8", (c, x, y) => { c.moveTo(x + 14, y - 2); c.bezierCurveTo(x + 60, y - 80, x + 70, y + 40, x + 100, y - 30); c.bezierCurveTo(x + 112, y - 58, x + 84, y - 62, x + 86, y - 40); }); },
  schockhandschuhe: (t) => { t.box("#3a405c", -16, -15, 32, 30, 10); for (const y of [-9, 0, 9]) t.dot("#84cacf", 15, y, 4.5, 2); t.lamp("#7ff6ff", 22, -12, 32, -20); t.lamp("#7ff6ff", 24, 2, 36, 4); },
  enteraxt: (t) => { t.poly(WOOD, [-18, 14], [-11, 20], [52, -48], [44, -55]); t.poly(STEEL, [30, -58], [54, -80], [82, -40], [56, -26], [46, -38]); t.line("#fff", 3, [58, -76], [80, -42]); },
  gravohammer: (t) => { t.poly(DARK, [-18, 14], [-11, 20], [50, -46], [42, -53]); t.poly(METAL, [22, -58], [48, -84], [80, -52], [54, -26]); t.lamp("#5af0ff", 40, -60, 58, -42); },
  plasmasaege: (t) => { t.box("#ab8645", -14, -22, 36, 28, 7); t.box(METAL, 18, -16, 72, 14, 7); for (let x = 26; x < 88; x += 12) { t.poly("#c37e59", [x, -16], [x + 5, -24], [x + 10, -16]); t.poly("#c37e59", [x, -2], [x + 5, 6], [x + 10, -2]); } },
  schraubenschluessel: (t) => { t.poly(METAL, [-10, 6], [-4, 12], [34, -26], [27, -33]); t.shape(METAL, (k, x, y) => { k.arc(x + 40, y - 40, 15, .9, 5.4); k.lineTo(x + 38, y - 38); }); },
  bratpfanne: (t) => { t.poly(WOOD, [-12, 5], [-6, 12], [30, -20], [23, -28]); t.dot("#26282c", 50, -44, 28, 5); t.dot("#3f4248", 48, -46, 20); t.line("rgba(255,255,255,.3)", 4, [36, -54], [44, -62]); },
};

export function weapon(pen, id, x, y) {
  const c = pen.c, at = (points) => points.map(([a, b]) => [x + a, y + b]);
  const t = {
    shape: (color, draw) => pen.shape(color, (k) => draw(k, x, y), { line: 4 }),
    poly: (color, ...points) => pen.shape(color, poly(at(points)), { line: 4 }),
    box: (color, a, b, w, h, r = 4) => pen.shape(color, round(x + a, y + b, w, h, r), { line: 4 }),
    dot: (color, a, b, r, line = 0) => pen.dot(color, x + a, y + b, r, line),
    line: (color, width, ...points) => pen.line(color, width, ...at(points)),
    glow: (color, draw) => pen.light(() => { c.shadowColor = color; c.shadowBlur = 16; for (const [k, w] of [[color, 6], ["#fff", 2]]) { c.beginPath(); draw(c, x, y); c.strokeStyle = k; c.lineWidth = w; c.stroke(); } }),
    lamp: (color, a, b, d, e) => t.glow(color, (k) => { k.moveTo(x + a, y + b); k.lineTo(x + d, y + e); }),
    curve(color, width, a, b, d) { for (const [k, w] of [[INK, width + 7], [color, width]]) { c.beginPath(); c.moveTo(x + a[0], y + a[1]); c.quadraticCurveTo(x + b[0], y + b[1], x + d[0], y + d[1]); c.strokeStyle = k; c.lineWidth = w; c.stroke(); } },
    grip: () => t.poly(WOOD, [-6, 14], [8, 14], [10, -6], [-2, -6]),
    stock: (from) => t.poly(WOOD, [from, -14], [-4, -14], [0, 4], [from, 9]),
  };
  WEAPONS[id]?.(t);
}

/** Draw only the weapon, for example for a list. Return false if there is no picture. */
export function drawWeapon(canvas, id) {
  if (!WEAPONS[id]) return false;
  const pen = new Pen(1); pen.shadow = 5; weapon(pen, id, 150, 220);
  const source = pen.edge(), data = source.getContext("2d").getImageData(0, 0, WIDTH, HEIGHT).data; let [l, t, r, b] = [WIDTH, HEIGHT, 0, 0];
  for (let y = 0; y < HEIGHT; y += 2) for (let x = 0; x < WIDTH; x += 2) if (data[(y * WIDTH + x) * 4 + 3] > 24) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  const w = r - l + 6, h = b - t + 6, fit = Math.min(canvas.width / w, canvas.height / h, 1.6);
  canvas.getContext("2d").drawImage(source, l - 3, t - 3, w, h, (canvas.width - w * fit) / 2, (canvas.height - h * fit) / 2, w * fit, h * fit);
  return true;
}
