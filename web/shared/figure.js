// Paper figures: the parts of the library become drawn layers. The TV and the phone use the same code.
import { ARM, CENTER, COLORS, GOLD, HEIGHT, INK, NECK, Pen, WIDTH, poly, round, shade, skinOf } from "./paper.js";
import { head } from "./heads.js";
import { drawWeapon, weapon } from "./weapons.js";

export { ARM, CENTER, HEIGHT, NECK, WIDTH, drawWeapon };
const CX = CENTER, SHOULDER = 176, HIP = 268, FEET = 408;

const ALL_ONE = ["overall", "uniform", "raumanzug"], LONG_BACK = ["mantel", "robe", "kittel", "pelz"];

function body(pen, look, w) {
  const main = COLORS[look.farbe] || COLORS.petrol, second = COLORS[look.farbe2] || COLORS.sand;
  const skin = skinOf(look), droid = look.art === "droide";
  const cloth = look.kleidung, top = SHOULDER - 8, s = 46 * w, h = 34 * w;
  const pants = ALL_ONE.includes(cloth) || cloth === "anzug" ? main : cloth === "lederkluft" ? "#33292b" : droid ? shade(skin, -.3) : shade(second, -.35);

  if (look.art === "echse") pen.shape(skin, (c) => { c.moveTo(CX - 20, HIP - 10); c.quadraticCurveTo(CX - 104, HIP + 40, CX - 96, FEET - 30); c.quadraticCurveTo(CX - 70, HIP + 70, CX + 6, HIP + 24); });
  if (look.art === "katze") pen.shape(skin, (c) => { c.moveTo(CX - 24, HIP); c.quadraticCurveTo(CX - 88, HIP + 30, CX - 84, HIP - 40); c.quadraticCurveTo(CX - 82, HIP - 58, CX - 68, HIP - 48); c.quadraticCurveTo(CX - 72, HIP + 4, CX - 14, HIP - 16); });
  if (look.art === "vogel") for (const k of [0, 1, 2]) pen.shape(shade(skin, -.12 * k), poly([[CX - 20, HIP - 8], [CX - 78 + k * 14, HIP + 44 + k * 14], [CX - 54 + k * 16, HIP + 52 + k * 12], [CX + 4, HIP + 14]]), { line: 4 });
  if (look.art === "kaefer") for (const k of [-1, 1]) pen.shape("rgba(170,230,240,.55)", (c) => c.ellipse(CX - 44, SHOULDER + 52 + k * 8, 62, 20, k * .5 + 1.1, 0, 7), { line: 3 });
  if (LONG_BACK.includes(cloth)) pen.shape(shade(cloth === "kittel" ? "#e8e6dc" : main, -.28), poly([[CX - s, top + 20], [CX + s, top + 20], [CX + s + 20, FEET - 40], [CX - s - 20, FEET - 40]]));

  for (const side of [-1, 1]) {
    pen.shape(pants, poly([[CX + side * 3, HIP - 8], [CX + side * h, HIP - 8], [CX + side * (h + 3), FEET - 26], [CX + side * 8, FEET - 26]]));
    pen.shape(droid ? shade(skin, -.12) : "#4a3428", (c) => c.roundRect(side < 0 ? CX - h - 9 : CX + 6, FEET - 46, h + 5, 42, [8, 8, 5, 5]));
    pen.line(droid ? "#38d6e0" : second, 5, [CX + side * 10, FEET - 40], [CX + side * h, FEET - 40]);
  }
  // The rear arm hangs behind the body.
  pen.shape(droid ? skin : main, (c) => { c.moveTo(CX - s + 6, top + 8); c.quadraticCurveTo(CX - s - 26, top + 40, CX - s - 14, HIP - 6); c.lineTo(CX - s + 8, HIP - 6); c.lineTo(CX - s + 16, top + 42); });
  pen.dot(droid ? shade(skin, -.25) : skin, CX - s - 3, HIP + 4, 12, 5);

  const front = { kittel: "#e8e6dc", lederkluft: "#40312f", poncho: shade(second, -.1), lumpen: shade(main, -.18) }[cloth] || main;
  const torso = (c) => { c.moveTo(CX - s + 8, top); c.quadraticCurveTo(CX, top - 14, CX + s - 8, top); c.quadraticCurveTo(CX + s + 6, top + 14, CX + s - 2, top + 40); c.lineTo(CX + h + 2, HIP + 4); c.lineTo(CX - h - 2, HIP + 4); c.lineTo(CX - s + 2, top + 40); c.quadraticCurveTo(CX - s - 6, top + 14, CX - s + 8, top); };
  pen.shape(droid && !["robe", "mantel", "poncho", "pelz", "raumanzug", "kittel", "anzug"].includes(cloth) ? skin : front, torso);
  const c = pen.c;
  c.save(); c.beginPath(); torso(c); c.clip();
  if (droid && !["poncho", "pelz", "raumanzug", "kittel", "anzug"].includes(cloth)) {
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
  } else if (cloth === "raumanzug") {
    pen.shape(shade(main, .3), round(CX - 26, top + 22, 52, 34, 7), { line: 4 }); pen.dot("#ff6a4a", CX - 12, top + 39, 5, 2); pen.dot("#5affc0", CX + 2, top + 39, 5, 2); pen.shape("#15181f", round(CX + 9, top + 32, 12, 14, 2), { line: 2 });
    for (const y of [70, 82]) pen.line(shade(main, -.3), 4, [CX - s, top + y], [CX + s, top + y]); pen.line(second, 8, [CX - s, top + 2], [CX - 20, top + 14], [CX + 20, top + 14], [CX + s, top + 2]);
  } else if (cloth === "kittel") {
    pen.shape(shade(second, -.1), poly([[CX - 14, top - 14], [CX + 14, top - 14], [CX, top + 34]]), { line: 3 }); pen.line("#b9b4a6", 4, [CX, top + 34], [CX - 2, HIP + 6]); pen.shape("#f6f3ea", round(CX + 12, top + 46, 20, 22, 3), { line: 3 }); pen.line("#c43c2c", 4, [CX + 17, top + 42], [CX + 17, top + 54]); pen.line("#3387b5", 4, [CX + 24, top + 42], [CX + 24, top + 54]);
  } else if (cloth === "anzug") {
    pen.shape("#f6f0e2", poly([[CX - 15, top - 14], [CX + 15, top - 14], [CX, top + 50]]), { line: 3 }); pen.shape(second, poly([[CX - 5, top - 2], [CX + 5, top - 2], [CX + 6, top + 30], [CX, top + 40], [CX - 6, top + 30]]), { line: 3 });
    for (const k of [-1, 1]) pen.shape(shade(main, .18), poly([[CX + k * 30, top - 12], [CX + k * 13, top - 14], [CX + k * 2, top + 50]]), { line: 3 }); pen.dot(GOLD, CX + 2, top + 66, 4, 2); pen.shape("#f6f0e2", poly([[CX + 20, top + 30], [CX + 34, top + 26], [CX + 32, top + 36]]), { line: 2 });
  } else if (cloth === "fliegerjacke") {
    pen.shape("#efe2c6", poly([[CX - 13, top - 14], [CX + 13, top - 14], [CX + 9, HIP + 10], [CX - 9, HIP + 10]]), { line: 3 }); for (const k of [-1, 1]) for (let i = 0; i < 4; i++) pen.dot("#f0dcb4", CX + k * (30 - i * 5), top - 6 + i * 11, 10, 3); pen.shape(second, round(CX - 34, top + 44, 18, 14, 3), { line: 3 }); pen.line(shade(main, -.35), 6, [CX - s, HIP - 18], [CX + s, HIP - 18]);
  } else if (cloth === "lederkluft") {
    pen.line("#aab4ba", 4, [CX + 14, top - 10], [CX - 4, HIP]); for (const k of [-1, 1]) pen.shape(shade("#40312f", .18), poly([[CX + k * 32, top - 12], [CX + k * 8, top - 14], [CX + k * 14, top + 30]]), { line: 3 }); for (let i = 0; i < 4; i++) pen.dot("#d8dee2", CX - 32 + i * 5, top + 8 + i * 13, 3, 1.5); pen.shape(main, round(CX + 14, top + 48, 20, 14, 3), { line: 3 });
  } else if (cloth === "tunika") {
    pen.shape(shade(second, .1), poly([[CX - 12, top - 14], [CX + 12, top - 14], [CX + 12, HIP + 10], [CX - 12, HIP + 10]]), { line: 3 }); for (let i = 0; i < 5; i++) pen.line(GOLD, 4, [CX - 6, top + 8 + i * 18], [CX, top + 2 + i * 18], [CX + 6, top + 8 + i * 18]);
  } else if (cloth === "lumpen") {
    pen.shape(shade(second, -.15), poly([[CX - 40, top + 22], [CX - 8, top + 14], [CX - 12, top + 48], [CX - 38, top + 52]]), { line: 3 }); pen.shape(shade(main, .25), poly([[CX + 6, top + 48], [CX + 34, top + 42], [CX + 30, top + 74], [CX + 2, top + 72]]), { line: 3 }); pen.line("#cbb58a", 5, [CX - s, top - 4], [CX + 26, HIP]); for (const [x, y] of [[-26, 14], [4, 40], [34, 36]]) pen.line(INK, 2.5, [CX + x, top + y], [CX + x + 5, top + y + 8]);
  } else if (cloth === "pelz" || cloth === "poncho") {
    pen.shape(shade(second, .1), poly([[CX - 14, top - 14], [CX + 14, top - 14], [CX + 8, HIP + 10], [CX - 8, HIP + 10]]), { line: 3 });
  } else {
    pen.shape(shade(second, .1), poly([[CX - 20, top - 14], [CX + 20, top - 14], [CX, top + 40]]), { line: 3 });
    pen.line(shade(main, -.3), 4, [CX, top + 40], [CX - 6, HIP + 6]);
  }
  c.restore();
  c.beginPath(); torso(c); c.strokeStyle = INK; c.lineWidth = 5; c.stroke();
  pen.shape("#3f2c22", round(CX - h - 5, HIP - 12, 2 * h + 10, 14, 4), { line: 4 });
  pen.shape("#e5a93c", round(CX - 8, HIP - 13, 16, 16, 3), { line: 3 });
  if (cloth === "poncho") {
    pen.shape(main, poly([[CX - 20, top - 8], [CX + 20, top - 8], [CX + s + 20, top + 62], [CX + 30, top + 76], [CX, top + 92], [CX - 30, top + 76], [CX - s - 20, top + 62]])); for (const [y, color] of [[44, second], [56, GOLD]]) pen.line(color, 5, [CX - s - 6 + (56 - y) * .5, top + y - 4], [CX, top + y + 20], [CX + s + 6 - (56 - y) * .5, top + y - 4]);
  }
  if (cloth === "pelz") for (const [x, y, r] of [[-46, 6, 17], [-28, -4, 16], [-8, -6, 15], [12, -6, 15], [30, -3, 16], [46, 8, 17]]) pen.shape(y % 4 ? "#cbb59a" : "#b99f82", (c2) => c2.arc(CX + x * w, top + y, r, 0, 7), { line: 4 });
  if (cloth === "lumpen") pen.shape(shade(second, -.3), poly([[CX - h, HIP], [CX + h, HIP], [CX + h - 4, HIP + 30], [CX + 14, HIP + 18], [CX + 2, HIP + 34], [CX - 14, HIP + 20], [CX - h + 2, HIP + 32]]), { line: 4 });
  if (cloth === "tunika") pen.shape(shade(main, -.1), poly([[CX - h - 2, HIP + 2], [CX + h + 2, HIP + 2], [CX + h + 12, HIP + 46], [CX - h - 12, HIP + 46]]));
}

function arm(pen, look, id, w) {
  const main = COLORS[look.farbe] || COLORS.petrol, skin = skinOf(look), droid = look.art === "droide", [x, y] = ARM;
  const sleeve = droid && !["raumanzug", "anzug", "kittel", "pelz"].includes(look.kleidung) ? skin : look.kleidung === "kittel" ? "#e8e6dc" : look.kleidung === "lederkluft" ? "#4c3b38" : ["tunika", "lumpen", "poncho"].includes(look.kleidung) ? skin : look.kleidung === "weste" ? shade(COLORS[look.farbe2] || COLORS.sand, .2) : shade(main, .06);
  if (id) weapon(pen, id, x + 52, y + 46);
  pen.shape(sleeve, (c) => { c.moveTo(x - 14 * w, y - 10); c.quadraticCurveTo(x + 14 * w, y - 20, x + 16 * w, y + 6); c.lineTo(x + 48, y + 30); c.lineTo(x + 38, y + 52); c.lineTo(x - 4, y + 30); c.quadraticCurveTo(x - 20 * w, y + 14, x - 14 * w, y - 10); });
  if (look.kleidung === "pelz") pen.shape("#cbb59a", (c) => c.arc(x + 2, y - 6, 17 * w, 0, 7), { line: 4 });
  if (look.kleidung === "poncho") pen.shape(shade(main, .06), poly([[x - 20 * w, y - 16], [x + 6, y - 16], [x + 34 * w, y + 22], [x + 6, y + 40], [x - 22, y + 24]]));
  if (look.kleidung === "panzer") pen.shape(shade(main, .25), (c) => c.arc(x + 1, y - 2, 18 * w, 0, 7), { line: 4 });
  pen.dot(droid ? shade(skin, -.25) : skin, x + 48, y + 45, 12, 5);
}

const width = (look) => ({ schmal: .86, breit: 1.24, klein: 1.08, gross: 1.12 }[look.statur] || 1);
/** The height of the figure in comparison with a normal figure. */
export const tall = (look) => ({ klein: .78, gross: 1.14 }[look.statur] || 1);

/** Return the canvases of the body, the head and the arm. All have the same size and the same origin. */
export function parts(look, weaponId, scale = 1.5) {
  const w = width(look), pens = [new Pen(scale), new Pen(scale), new Pen(scale)];
  body(pens[0], look, w); head(pens[1], look); arm(pens[2], look, weaponId, w);
  return { body: pens[0].edge(5), head: pens[1].edge(5), arm: pens[2].edge(5) };
}

/** Draw the complete figure, only the portrait, or a part of the figure as [x, y, width, height]. */
export function draw(canvas, look, weaponId, portrait = true, s = 1.5) {
  const layers = parts(look, weaponId, s), c = canvas.getContext("2d");
  c.clearRect(0, 0, canvas.width, canvas.height);
  const box = Array.isArray(portrait) ? portrait : portrait ? [32, 6, 176, 176] : [0, 0, WIDTH, HEIGHT];
  const fit = Math.min(canvas.width / box[2], canvas.height / box[3]);
  const x = (canvas.width - box[2] * fit) / 2, y = canvas.height - box[3] * fit;
  for (const layer of [layers.body, layers.head, ...(portrait === true ? [] : [layers.arm])]) {
    c.drawImage(layer, box[0] * s, box[1] * s, box[2] * s, box[3] * s, x, y, box[2] * fit, box[3] * fit);
  }
  return canvas;
}
