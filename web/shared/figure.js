// Paper figures: the parts of the library become drawn layers. The TV and the phone use the same code.

const COLORS = {
  rostrot: "#b4472b", petrol: "#1f7f86", sand: "#cda46b", violett: "#74509c", oliv: "#74803a",
  schwarz: "#3a3743", creme: "#e6d6b4", senfgelb: "#d99a2b",
};
const HAIR = { schwarz: "#26222b", braun: "#6a4128", blond: "#d9b25a", rot: "#b5492a", grau: "#9a9aa2", tuerkis: "#2fb6ae" };
const SKIN = { hell: "#f0c6a0", mittel: "#c78d5e", dunkel: "#7d4f35" };
const INK = "#1c1620";

// The figure stands at x = 120. The space at the right side is for long weapons.
export const WIDTH = 340, HEIGHT = 420, CENTER = 120;
const CX = CENTER, SHOULDER = 176, HIP = 268, FEET = 408;
// The pivots of the moving parts in the coordinates of the figure.
export const NECK = [CX, 158], ARM = [CX + 30, 190];

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (v) => Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount);
  return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

function skinOf(look) {
  if (look.art === "echse") return { hell: "#9ab85c", mittel: "#6f9a4c", dunkel: "#47704a" }[look.haut] || "#6f9a4c";
  if (look.art === "blauhaut") return { hell: "#86bfe0", mittel: "#5590c4", dunkel: "#3d619c" }[look.haut] || "#5590c4";
  if (look.art === "droide") return { hell: "#c9ced2", mittel: "#9aa3a8", dunkel: "#69747c" }[look.haut] || "#9aa3a8";
  return SKIN[look.haut] || SKIN.mittel;
}

class Pen {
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

const poly = (points) => (c) => points.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p)));
const round = (x, y, w, h, r) => (c) => c.roundRect(x, y, w, h, r);

function body(pen, look, w) {
  const main = COLORS[look.farbe] || COLORS.petrol, second = COLORS[look.farbe2] || COLORS.sand;
  const skin = skinOf(look), droid = look.art === "droide";
  const cloth = look.kleidung, top = SHOULDER - 8, s = 46 * w, h = 34 * w;
  const pants = cloth === "overall" || cloth === "uniform" ? main : droid ? shade(skin, -.3) : shade(second, -.35);

  if (look.art === "echse") pen.shape(skin, (c) => { c.moveTo(CX - 20, HIP - 10); c.quadraticCurveTo(CX - 104, HIP + 40, CX - 96, FEET - 30); c.quadraticCurveTo(CX - 70, HIP + 70, CX + 6, HIP + 24); });
  if (cloth === "mantel" || cloth === "robe") pen.shape(shade(main, -.28), poly([[CX - s, top + 20], [CX + s, top + 20], [CX + s + 20, FEET - 40], [CX - s - 20, FEET - 40]]));

  for (const side of [-1, 1]) {
    pen.shape(pants, poly([[CX + side * 3, HIP - 8], [CX + side * h, HIP - 8], [CX + side * (h + 3), FEET - 26], [CX + side * 8, FEET - 26]]));
    pen.shape(droid ? shade(skin, -.12) : "#4a3428", (c) => c.roundRect(side < 0 ? CX - h - 9 : CX + 6, FEET - 46, h + 5, 42, [8, 8, 5, 5]));
    pen.line(droid ? "#38d6e0" : second, 5, [CX + side * 10, FEET - 40], [CX + side * h, FEET - 40]);
  }
  // The rear arm hangs behind the body.
  pen.shape(droid ? skin : main, (c) => { c.moveTo(CX - s + 6, top + 8); c.quadraticCurveTo(CX - s - 26, top + 40, CX - s - 14, HIP - 6); c.lineTo(CX - s + 8, HIP - 6); c.lineTo(CX - s + 16, top + 42); });
  pen.dot(droid ? shade(skin, -.25) : skin, CX - s - 3, HIP + 4, 12, 5);

  const torso = (c) => { c.moveTo(CX - s + 8, top); c.quadraticCurveTo(CX, top - 14, CX + s - 8, top); c.quadraticCurveTo(CX + s + 6, top + 14, CX + s - 2, top + 40); c.lineTo(CX + h + 2, HIP + 4); c.lineTo(CX - h - 2, HIP + 4); c.lineTo(CX - s + 2, top + 40); c.quadraticCurveTo(CX - s - 6, top + 14, CX - s + 8, top); };
  pen.shape(droid && cloth !== "robe" && cloth !== "mantel" ? skin : main, torso);
  const c = pen.c;
  c.save(); c.beginPath(); torso(c); c.clip();
  if (droid) {
    pen.shape(main, poly([[CX - s, top - 10], [CX + s, top - 10], [CX + s * .6, top + 44], [CX - s * .6, top + 44]]), { line: 4 });
    pen.dot("#38d6e0", CX + 10, top + 24, 6, 3); pen.dot("#ff6a4a", CX - 8, top + 24, 4, 3);
    for (let i = 0; i < 3; i++) pen.line(shade(skin, -.4), 4, [CX - h, top + 60 + i * 11], [CX + h, top + 60 + i * 11]);
  } else if (cloth === "jacke" || cloth === "mantel") {
    pen.shape(shade(second, .12), poly([[CX - 15, top - 14], [CX + 15, top - 14], [CX + 10, HIP + 10], [CX - 10, HIP + 10]]), { line: 3 });
    pen.shape(shade(main, .16), poly([[CX - 34, top - 12], [CX - 12, top - 14], [CX - 8, top + 44]]), { line: 3 });
    pen.shape(shade(main, .16), poly([[CX + 34, top - 12], [CX + 12, top - 14], [CX + 8, top + 44]]), { line: 3 });
  } else if (cloth === "weste") {
    pen.shape(shade(second, .2), poly([[CX - 60, top - 20], [CX - 20, top - 20], [CX - 26, HIP + 8], [CX - 60, HIP + 8]]), { line: 0 });
    pen.shape("#efe2c6", poly([[CX - 14, top - 14], [CX + 14, top - 14], [CX + 9, HIP + 10], [CX - 9, HIP + 10]]), { line: 3 });
    [0, 1, 2].forEach((i) => pen.dot(second, CX + 20, top + 34 + i * 18, 3.5, 2));
  } else if (cloth === "panzer") {
    pen.shape(shade(main, .2), round(CX - 33 * w, top + 2, 66 * w, 46, 12), { line: 4 });
    pen.shape(shade(main, -.12), round(CX - 26 * w, top + 54, 52 * w, 30, 8), { line: 4 });
    pen.line(second, 6, [CX, top + 6], [CX, top + 44]);
  } else if (cloth === "uniform") {
    pen.line(second, 7, [CX, top - 10], [CX, HIP]);
    pen.shape(second, round(CX + 14, top + 16, 18, 10, 2), { line: 2 });
    pen.line("#e5a93c", 4, [CX - s, top + 34], [CX - 6, top - 6]);
  } else if (cloth === "overall") {
    pen.line(shade(main, -.35), 4, [CX, top], [CX, HIP]);
    pen.shape(shade(second, .1), round(CX - 32, top + 22, 20, 20, 3), { line: 3 });
    pen.line(second, 6, [CX - 30, top - 8], [CX - 24, top + 20]); pen.line(second, 6, [CX + 30, top - 8], [CX + 24, top + 20]);
  } else {
    pen.shape(shade(second, .1), poly([[CX - 20, top - 14], [CX + 20, top - 14], [CX, top + 40]]), { line: 3 });
    pen.line(shade(main, -.3), 4, [CX, top + 40], [CX - 6, HIP + 6]);
  }
  c.restore();
  c.beginPath(); torso(c); c.strokeStyle = INK; c.lineWidth = 5; c.stroke();
  pen.shape("#3f2c22", round(CX - h - 5, HIP - 12, 2 * h + 10, 14, 4), { line: 4 });
  pen.shape("#e5a93c", round(CX - 8, HIP - 13, 16, 16, 3), { line: 3 });
}

function head(pen, look) {
  const c = pen.c, skin = skinOf(look), hair = HAIR[look.haarfarbe] || HAIR.braun, y = 100, main = COLORS[look.farbe] || COLORS.petrol;
  const covered = look.frisur === "kapuze" || look.frisur === "hut";
  if (look.art === "echse" && !covered) look = { ...look, frisur: "glatze" };
  if (look.art !== "droide") pen.shape(shade(skin, -.2), round(CX - 13, 136, 26, 32, 8));

  if (look.art === "droide") {
    pen.shape(shade(skin, -.35), round(CX - 10, 138, 20, 28, 4));
    pen.shape(skin, round(CX - 42, y - 42, 84, 84, 22));
    pen.shape(main, (k) => { k.moveTo(CX - 42, y - 20); k.quadraticCurveTo(CX - 40, y - 44, CX, y - 44); k.quadraticCurveTo(CX + 40, y - 44, CX + 42, y - 20); }, { line: 4 });
    pen.shape("#15181f", round(CX - 22, y - 12, 60, 22, 11), { line: 4 });
    c.shadowColor = "#38f0ff"; c.shadowBlur = 14; pen.dot("#7ff6ff", CX + 18, y - 1, 6); pen.dot("#7ff6ff", CX - 4, y - 1, 6); c.shadowBlur = 0;
    for (let i = 0; i < 4; i++) pen.line(shade(skin, -.4), 4, [CX - 8 + i * 10, y + 20], [CX - 8 + i * 10, y + 31]);
    pen.line(INK, 5, [CX - 28, y - 42], [CX - 34, y - 72]); pen.dot("#ff6a4a", CX - 34, y - 74, 7, 4);
    if (look.extra === "narbe") pen.line(shade(skin, -.5), 3, [CX - 32, y - 14], [CX - 26, y + 24]);
    if (covered) hat(pen, look, main, y);
    return;
  }
  if (["lang", "locken"].includes(look.frisur)) pen.shape(shade(hair, -.2), (k) => { k.moveTo(CX - 46, y - 10); k.quadraticCurveTo(CX - 62, y + 40, CX - 44, y + 70); k.lineTo(CX + 10, y + 62); k.lineTo(CX + 30, y - 20); });
  if (look.frisur === "zopf") pen.shape(shade(hair, -.15), (k) => { k.moveTo(CX - 36, y - 22); k.quadraticCurveTo(CX - 84, y - 4, CX - 66, y + 62); k.quadraticCurveTo(CX - 56, y + 20, CX - 30, y + 6); });
  if (look.frisur === "kapuze") pen.shape(shade(main, -.3), (k) => { k.moveTo(CX - 56, y + 58); k.quadraticCurveTo(CX - 66, y - 62, CX, y - 62); k.quadraticCurveTo(CX + 56, y - 60, CX + 46, y + 58); });

  if (look.art === "echse") {
    [[-30, -44, -46], [-12, -52, -66], [8, -52, -66]].forEach(([x, a, b]) => pen.shape(shade(skin, -.3), poly([[CX + x - 9, y + a + 12], [CX + x - 8, y + b], [CX + x + 9, y + a + 8]]), { line: 4 }));
    pen.shape(skin, (k) => { k.moveTo(CX - 40, y - 8); k.quadraticCurveTo(CX - 38, y - 44, CX + 4, y - 44); k.quadraticCurveTo(CX + 38, y - 40, CX + 46, y - 4); k.quadraticCurveTo(CX + 72, y + 4, CX + 66, y + 22); k.quadraticCurveTo(CX + 40, y + 42, CX, y + 42); k.quadraticCurveTo(CX - 38, y + 36, CX - 40, y - 8); });
    pen.line(INK, 4, [CX + 14, y + 24], [CX + 62, y + 18]);
    pen.dot("#f4d35e", CX + 20, y - 8, 10, 4); pen.line(INK, 4, [CX + 21, y - 14], [CX + 21, y - 2]);
    pen.dot(INK, CX + 57, y + 6, 2.5);
  } else {
    if (look.art === "blauhaut") {
      pen.shape(skin, poly([[CX - 34, y - 2], [CX - 72, y - 24], [CX - 36, y + 18]]));
      pen.shape(skin, poly([[CX + 36, y - 6], [CX + 62, y - 26], [CX + 40, y + 14]]));
    }
    pen.shape(skin, (k) => { k.moveTo(CX - 40, y - 8); k.quadraticCurveTo(CX - 40, y - 46, CX, y - 46); k.quadraticCurveTo(CX + 42, y - 46, CX + 42, y - 6); k.quadraticCurveTo(CX + 42, y + 34, CX + 8, y + 44); k.quadraticCurveTo(CX - 34, y + 40, CX - 40, y - 8); });
    if (look.art === "mensch" && !covered) pen.dot(skin, CX - 36, y + 4, 10, 4);
    for (const x of [6, 30]) {
      pen.dot("#fff8ea", CX + x, y - 2, x === 6 ? 8.5 : 7.5, 3); pen.dot(INK, CX + x + 2, y - 1, 4);
      pen.line(shade(hair, -.3), 5, [CX + x - 9, y - 17], [CX + x + 7, y - 15]);
    }
    pen.line(shade(skin, -.35), 4, [CX + 22, y + 2], [CX + 27, y + 12], [CX + 20, y + 13]);
    pen.line(INK, 4, [CX + 6, y + 25], [CX + 17, y + 28], [CX + 28, y + 24]);
    if (look.art === "blauhaut") [-14, 0, 14].forEach((x) => pen.dot(shade(skin, .55), CX + x + 6, y - 32, 3.5));
  }

  if (look.extra === "bart" && look.art !== "echse") pen.shape(hair, (k) => { k.moveTo(CX - 32, y + 12); k.quadraticCurveTo(CX + 2, y + 24, CX + 40, y + 10); k.quadraticCurveTo(CX + 36, y + 58, CX + 8, y + 62); k.quadraticCurveTo(CX - 26, y + 52, CX - 32, y + 12); }, { line: 4 });
  if (look.extra === "bart" && look.art !== "echse") pen.line("#f3b9a0", 5, [CX + 8, y + 31], [CX + 25, y + 30]);

  if (look.frisur === "kurz") pen.shape(hair, (k) => { k.moveTo(CX - 44, y + 2); k.quadraticCurveTo(CX - 52, y - 54, CX + 2, y - 56); k.quadraticCurveTo(CX + 48, y - 54, CX + 44, y - 18); k.quadraticCurveTo(CX + 22, y - 34, CX - 8, y - 28); k.quadraticCurveTo(CX - 28, y - 24, CX - 30, y + 2); });
  if (look.frisur === "lang" || look.frisur === "zopf") pen.shape(hair, (k) => { k.moveTo(CX - 46, y + 14); k.quadraticCurveTo(CX - 54, y - 58, CX + 4, y - 58); k.quadraticCurveTo(CX + 50, y - 54, CX + 46, y - 12); k.quadraticCurveTo(CX + 14, y - 46, CX - 20, y - 20); k.quadraticCurveTo(CX - 32, y - 8, CX - 30, y + 14); });
  if (look.frisur === "locken") [[-38, -6], [-40, -28], [-24, -46], [-2, -54], [20, -50], [38, -34], [42, -16]].forEach(([x, z]) => pen.shape(hair, (k) => k.arc(CX + x, y + z, 17, 0, 7), { line: 4 }));
  if (look.frisur === "irokese") pen.shape(hair, poly([[CX - 34, y - 26], [CX - 46, y - 62], [CX - 26, y - 56], [CX - 18, y - 84], [CX - 2, y - 64], [CX + 14, y - 86], [CX + 20, y - 60], [CX + 38, y - 70], [CX + 30, y - 36], [CX, y - 44]]));
  if (covered) hat(pen, look, main, y);

  if (look.extra === "narbe") pen.line("#8e3b34", 4, [CX + 34, y - 20], [CX + 30, y - 2], [CX + 36, y + 14]);
  if (look.extra === "brille") { for (const x of [4, 31]) { pen.dot("rgba(120,220,230,.45)", CX + x, y - 2, 13); c.beginPath(); c.arc(CX + x, y - 2, 13, 0, 7); c.strokeStyle = "#e5a93c"; c.lineWidth = 5; c.stroke(); } pen.line("#e5a93c", 5, [CX - 9, y - 4], [CX - 38, y - 8]); }
  if (look.extra === "visier") { pen.shape("#ff7a3c", round(CX - 26, y - 14, 70, 20, 9), { line: 4 }); pen.line("rgba(255,255,255,.7)", 4, [CX - 14, y - 8], [CX + 14, y - 8]); }
  if (look.extra === "augenklappe") { pen.line(INK, 5, [CX - 38, y - 26], [CX + 40, y + 2]); pen.dot(INK, CX + 31, y - 2, 13); }
  if (look.extra === "kopfhoerer") { c.beginPath(); c.arc(CX, y - 6, 50, Math.PI * 1.02, Math.PI * 1.9); c.strokeStyle = INK; c.lineWidth = 12; c.stroke(); c.strokeStyle = "#e5a93c"; c.lineWidth = 5; c.stroke(); pen.shape("#e5a93c", round(CX - 54, y - 16, 20, 34, 8)); }
}

function hat(pen, look, main, y) {
  if (look.frisur === "hut") {
    pen.shape(shade(main, -.35), (k) => { k.moveTo(CX - 34, y - 28); k.quadraticCurveTo(CX - 34, y - 82, CX - 8, y - 72); k.quadraticCurveTo(CX + 2, y - 66, CX + 14, y - 74); k.quadraticCurveTo(CX + 36, y - 80, CX + 36, y - 28); });
    pen.line("#e5a93c", 8, [CX - 31, y - 38], [CX + 33, y - 38]);
    pen.shape(shade(main, -.25), (k) => { k.moveTo(CX - 74, y - 30); k.quadraticCurveTo(CX - 40, y - 14, CX, y - 22); k.quadraticCurveTo(CX + 44, y - 14, CX + 78, y - 34); k.quadraticCurveTo(CX + 40, y - 38, CX, y - 36); k.quadraticCurveTo(CX - 40, y - 38, CX - 74, y - 30); });
  } else {
    pen.shape(main, (k) => { k.moveTo(CX - 52, y + 60); k.quadraticCurveTo(CX - 64, y - 60, CX - 2, y - 62); k.quadraticCurveTo(CX + 52, y - 60, CX + 50, y - 10); k.quadraticCurveTo(CX + 26, y - 44, CX - 8, y - 38); k.quadraticCurveTo(CX - 36, y - 24, CX - 26, y + 58); });
  }
}

// The hand is at (x, y). Each weapon points to the right.
function weapon(pen, id, x, y) {
  const metal = "#59626b", dark = "#33383f", glow = "#38f0ff", c = pen.c;
  const lamp = (color, ...p) => { c.shadowColor = color; c.shadowBlur = 16; pen.line(color, 6, ...p); pen.line("#fff", 2, ...p); c.shadowBlur = 0; };
  if (id === "blaster" || id === "betaeuber") {
    pen.shape("#6a4430", poly([[x - 6, y + 14], [x + 8, y + 14], [x + 10, y - 6], [x - 2, y - 6]]), { line: 4 });
    pen.shape(id === "betaeuber" ? "#e5a93c" : metal, round(x - 8, y - 18, 46, 14, 4), { line: 4 });
    lamp(id === "betaeuber" ? "#7dff9a" : "#ff8a4a", [x + 14, y - 11], [x + 30, y - 11]);
  } else if (id === "praezisionsgewehr") {
    pen.shape("#6a4430", poly([[x - 40, y - 14], [x - 6, y - 14], [x - 2, y + 2], [x - 40, y + 8]]), { line: 4 });
    pen.shape(metal, round(x - 10, y - 18, 88, 11, 3), { line: 4 }); pen.shape(dark, round(x + 4, y - 32, 32, 11, 4), { line: 4 });
    lamp(glow, [x + 48, y - 12], [x + 70, y - 12]);
  } else if (id === "schrotwerfer" || id === "schwerer_blaster") {
    const big = id === "schwerer_blaster";
    pen.shape("#6a4430", poly([[x - 30, y - 14], [x, y - 14], [x + 2, y + 6], [x - 30, y + 10]]), { line: 4 });
    pen.shape(metal, round(x - 8, y - (big ? 28 : 22), 66, big ? 26 : 18, 5), { line: 4 });
    pen.shape(dark, round(x + 46, y - (big ? 32 : 26), 18, big ? 34 : 26, 4), { line: 4 });
    lamp("#ff6a3a", [x + 8, y - 14], [x + 36, y - 14]);
  } else if (id === "energieklinge") {
    pen.shape(dark, round(x - 6, y - 8, 22, 12, 4), { line: 4 }); lamp("#ffb03a", [x + 20, y - 2], [x + 70, y - 24]);
  } else if (id === "schockstab") {
    pen.shape(dark, poly([[x - 12, y + 6], [x - 6, y + 12], [x + 54, y - 44], [x + 47, y - 51]]), { line: 4 }); lamp("#9a7dff", [x + 40, y - 38], [x + 56, y - 53]);
  } else if (id === "schraubenschluessel") {
    pen.shape(metal, poly([[x - 10, y + 6], [x - 4, y + 12], [x + 34, y - 26], [x + 27, y - 33]]), { line: 4 });
    pen.shape(metal, (k) => { k.arc(x + 40, y - 40, 15, .9, 5.4); k.lineTo(x + 38, y - 38); }, { line: 4 });
  }
}

function arm(pen, look, id, w) {
  const main = COLORS[look.farbe] || COLORS.petrol, skin = skinOf(look), droid = look.art === "droide", [x, y] = ARM;
  const sleeve = droid ? skin : look.kleidung === "weste" ? shade(COLORS[look.farbe2] || COLORS.sand, .2) : shade(main, .06);
  if (id) weapon(pen, id, x + 52, y + 46);
  pen.shape(sleeve, (c) => { c.moveTo(x - 14 * w, y - 10); c.quadraticCurveTo(x + 14 * w, y - 20, x + 16 * w, y + 6); c.lineTo(x + 48, y + 30); c.lineTo(x + 38, y + 52); c.lineTo(x - 4, y + 30); c.quadraticCurveTo(x - 20 * w, y + 14, x - 14 * w, y - 10); });
  if (look.kleidung === "panzer") pen.shape(shade(main, .25), (c) => c.arc(x + 1, y - 2, 18 * w, 0, 7), { line: 4 });
  pen.dot(droid ? shade(skin, -.25) : skin, x + 48, y + 45, 12, 5);
}

const width = (look) => ({ schmal: .86, normal: 1, breit: 1.24 }[look.statur] || 1);

/** Return the canvases of the body, the head and the arm. All have the same size and the same origin. */
export function parts(look, weaponId, scale = 1.5) {
  const w = width(look), pens = [new Pen(scale), new Pen(scale), new Pen(scale)];
  body(pens[0], look, w); head(pens[1], look); arm(pens[2], look, weaponId, w);
  return { body: pens[0].edge(5), head: pens[1].edge(5), arm: pens[2].edge(5) };
}

/** Draw the complete figure or only the portrait on a canvas. */
export function draw(canvas, look, weaponId, portrait = true) {
  const layers = parts(look, weaponId, 1.5), c = canvas.getContext("2d"), s = 1.5;
  c.clearRect(0, 0, canvas.width, canvas.height);
  const box = portrait ? [32, 6, 176, 176] : [0, 0, WIDTH, HEIGHT];
  const fit = Math.min(canvas.width / box[2], canvas.height / box[3]);
  const x = (canvas.width - box[2] * fit) / 2, y = canvas.height - box[3] * fit;
  for (const layer of [layers.body, layers.head, ...(portrait ? [] : [layers.arm])]) {
    c.drawImage(layer, box[0] * s, box[1] * s, box[2] * s, box[3] * s, x, y, box[2] * fit, box[3] * fit);
  }
  return canvas;
}
