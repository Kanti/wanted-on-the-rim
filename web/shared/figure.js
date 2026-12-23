// The figures: the parts of the library become drawn layers. The TV and the phone use the same code.
import { ARM, CENTER, COLORS, GOLD, HEIGHT, INK, NECK, Pen, WIDTH, poly, round, shade, skinOf } from "./paper.js";
import { head } from "./heads.js";
import { drawWeapon, weapon } from "./weapons.js";

export { ARM, CENTER, HEIGHT, NECK, WIDTH, drawWeapon };
const CX = CENTER, SHOULDER = 154, HIP = 252, FEET = 412;

const ALL_ONE = ["overall", "uniform", "raumanzug"], FUR = "#a8957a", LONG_BACK = ["mantel", "robe", "kittel", "pelz"];

const hand = (pen, color, x, y, turn) => { pen.shape(color, (c) => c.ellipse(x, y, 9, 12, turn, 0, 7), { line: 4 }); pen.line("rgba(12,8,18,.5)", 2.5, [x - 3, y + 5], [x + 5, y + 3]); };

function body(pen, look, w) {
  const main = COLORS[look.farbe] || COLORS.petrol, second = COLORS[look.farbe2] || COLORS.sand;
  const skin = skinOf(look), droid = look.art === "droide";
  const cloth = look.kleidung, top = SHOULDER - 8, s = 46 * w, h = 31 * w;
  const pants = ALL_ONE.includes(cloth) || cloth === "anzug" ? main : cloth === "lederkluft" ? "#33292b" : droid ? shade(skin, -.3) : shade(second, -.35);

  if (look.art === "echse") pen.shape(skin, (c) => { c.moveTo(CX - 20, HIP - 10); c.quadraticCurveTo(CX - 104, HIP + 40, CX - 96, FEET - 30); c.quadraticCurveTo(CX - 70, HIP + 70, CX + 6, HIP + 24); });
  if (look.art === "katze") pen.shape(skin, (c) => { c.moveTo(CX - 24, HIP); c.quadraticCurveTo(CX - 88, HIP + 30, CX - 84, HIP - 40); c.quadraticCurveTo(CX - 82, HIP - 58, CX - 68, HIP - 48); c.quadraticCurveTo(CX - 72, HIP + 4, CX - 14, HIP - 16); });
  if (look.art === "vogel") for (const k of [0, 1, 2]) pen.shape(shade(skin, -.12 * k), poly([[CX - 20, HIP - 8], [CX - 78 + k * 14, HIP + 44 + k * 14], [CX - 54 + k * 16, HIP + 52 + k * 12], [CX + 4, HIP + 14]]), { line: 4 });
  if (look.art === "kaefer") for (const k of [-1, 1]) pen.shape("rgba(170,230,240,.55)", (c) => c.ellipse(CX - 44, SHOULDER + 52 + k * 8, 62, 20, k * .5 + 1.1, 0, 7), { line: 3 });
  if (LONG_BACK.includes(cloth)) pen.shape(shade(cloth === "kittel" ? "#e8e6dc" : main, -.28), poly([[CX - s, top + 20], [CX + s, top + 20], [CX + s + 20, FEET - 40], [CX - s - 20, FEET - 40]]));

  for (const side of [-1, 1]) {
    const x = (inner, outer = 0) => CX + side * (inner + outer * w), boot = droid ? shade(skin, -.12) : "#372822", heel = side < 0 ? x(5, 30) : x(10), toe = side < 0 ? x(8) : x(5, 30);
    pen.shape(pants, (c) => { c.moveTo(x(1), HIP - 8); c.lineTo(x(0, 31), HIP - 8); c.quadraticCurveTo(x(5, 31), HIP + 40, x(0, 30), HIP + 74); c.quadraticCurveTo(x(5, 30), HIP + 100, x(3, 27), FEET - 30); c.lineTo(x(11), FEET - 30); c.lineTo(x(5), HIP + 26); });
    pen.line("rgba(12,8,18,.45)", 3, [x(9), HIP + 78], [x(0, 20), HIP + 74]); pen.line("rgba(12,8,18,.35)", 3, [x(10), HIP + 87], [x(0, 14), HIP + 85]);
    // The boots show to the right side, as the head does.
    pen.shape(boot, (c) => { c.moveTo(heel, FEET - 48); c.lineTo(toe - 3, FEET - 48); c.lineTo(toe - 2, FEET - 19); c.quadraticCurveTo(toe + 11, FEET - 17, toe + 12, FEET - 4); c.lineTo(heel - 1, FEET - 4); });
    pen.line(droid ? "#38d6e0" : shade(second, -.2), 4, [heel + 2, FEET - 40], [toe - 5, FEET - 40]); pen.line(INK, 6, [heel, FEET - 5], [toe + 11, FEET - 5]);
  }
  // The rear arm hangs behind the body.
  pen.shape(droid ? skin : main, (c) => { c.moveTo(CX - s + 6, top + 8); c.quadraticCurveTo(CX - s - 26, top + 40, CX - s - 14, HIP - 6); c.lineTo(CX - s + 8, HIP - 6); c.lineTo(CX - s + 16, top + 42); });
  hand(pen, droid ? shade(skin, -.25) : skin, CX - s - 2, HIP + 6, .15);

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
    pen.shape("#efe2c6", poly([[CX - 13, top - 14], [CX + 13, top - 14], [CX + 9, HIP + 10], [CX - 9, HIP + 10]]), { line: 3 }); for (const k of [-1, 1]) pen.shape(FUR, poly([[36, -12], [12, -17], [6, 8], [13, 11], [7, 24], [14, 25], [10, 40], [20, 28], [19, 16], [29, 14], [28, 3], [40, 2]].map(([x, y]) => [CX + k * x, top + y])), { line: 4 }); pen.shape(second, round(CX - 34, top + 44, 18, 14, 3), { line: 3 }); pen.line(shade(main, -.35), 6, [CX - s, HIP - 18], [CX + s, HIP - 18]);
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
  // Folds in the clothes.
  if (!droid && cloth !== "panzer") for (const [a, b, d, e] of [[-h, 62, -h + 17, 72], [-h, 76, -h + 12, 83], [h, 58, h - 15, 70], [h, 73, h - 19, 84]]) pen.line("rgba(12,8,18,.42)", 3, [CX + a, top + b], [CX + d, top + e]);
  c.restore();
  c.beginPath(); torso(c); c.strokeStyle = INK; c.lineWidth = 2.8; c.stroke();
  pen.shape("#2e2220", round(CX - h - 3, HIP - 10, 2 * h + 6, 11, 3), { line: 4 });
  pen.shape("#a98242", round(CX - 6, HIP - 11, 12, 13, 2), { line: 3 });
  if (cloth === "poncho") {
    pen.shape(main, poly([[CX - 20, top - 8], [CX + 20, top - 8], [CX + s + 20, top + 62], [CX + 30, top + 76], [CX, top + 92], [CX - 30, top + 76], [CX - s - 20, top + 62]])); for (const [y, color] of [[44, second], [56, GOLD]]) pen.line(color, 5, [CX - s - 6 + (56 - y) * .5, top + y - 4], [CX, top + y + 20], [CX + s + 6 - (56 - y) * .5, top + y - 4]);
  }
  if (cloth === "pelz") {
    const edge = [[56, 26], [49, 18], [44, 38], [36, 24], [31, 44], [23, 28], [18, 48], [11, 30], [7, 50], [0, 22], [-7, 50], [-11, 30], [-18, 48], [-23, 28], [-31, 44], [-36, 24], [-44, 38], [-49, 18], [-56, 26]];
    pen.shape(FUR, poly([[-52, 6], [-32, -10], [-14, -18], [0, -8], [14, -18], [32, -10], [52, 6], ...edge].map(([x, y]) => [CX + x * w, top + y]))); for (const x of [-40, -27, -14, 14, 27, 40]) pen.line("rgba(40,28,22,.5)", 3, [CX + x * w, top + 2], [CX + (x - 3) * w, top + 16]);
  }
  if (cloth === "lumpen") pen.shape(shade(second, -.3), poly([[CX - h, HIP], [CX + h, HIP], [CX + h - 4, HIP + 30], [CX + 14, HIP + 18], [CX + 2, HIP + 34], [CX - 14, HIP + 20], [CX - h + 2, HIP + 32]]), { line: 4 });
  if (cloth === "tunika") pen.shape(shade(main, -.1), poly([[CX - h - 2, HIP + 2], [CX + h + 2, HIP + 2], [CX + h + 12, HIP + 46], [CX - h - 12, HIP + 46]]));
}

function arm(pen, look, id, w) {
  const main = COLORS[look.farbe] || COLORS.petrol, skin = skinOf(look), droid = look.art === "droide", [x, y] = ARM;
  const sleeve = droid && !["raumanzug", "anzug", "kittel", "pelz"].includes(look.kleidung) ? skin : look.kleidung === "kittel" ? "#e8e6dc" : look.kleidung === "lederkluft" ? "#4c3b38" : ["tunika", "lumpen", "poncho"].includes(look.kleidung) ? skin : look.kleidung === "weste" ? shade(COLORS[look.farbe2] || COLORS.sand, .2) : shade(main, .06);
  const [hx, hy] = [x + 57, y + 58];
  if (id) { pen.c.save(); pen.zoom(1.12, [hx, hy], [hx + 3, hy]); weapon(pen, id, hx, hy); pen.c.restore(); }
  pen.shape(sleeve, (c) => { c.moveTo(x - 15 * w, y - 6); c.quadraticCurveTo(x + 2 * w, y - 24, x + 15 * w, y - 3); c.lineTo(x + 20 * w, y + 32); c.lineTo(hx - 3, hy - 9); c.lineTo(hx - 8, hy + 9); c.lineTo(x + 6, y + 58); c.quadraticCurveTo(x - 9 * w, y + 54, x - 9 * w, y + 38); });
  if (!droid) { pen.line("rgba(12,8,18,.42)", 3, [x + 18 * w, y + 33], [x + 5, y + 38]); pen.line("rgba(12,8,18,.42)", 3, [x + 19 * w, y + 36], [x + 9, y + 47]); }
  if (look.kleidung === "pelz") pen.shape(FUR, poly([[-20, 0], [-8, -20], [10, -18], [22, -2], [23, 16], [16, 8], [12, 24], [5, 10], [-1, 26], [-6, 10], [-14, 20], [-15, 6]].map(([a, b]) => [x + a * w, y + b])), { line: 4 });
  if (look.kleidung === "poncho") pen.shape(shade(main, .06), poly([[x - 20 * w, y - 16], [x + 6, y - 16], [x + 34 * w, y + 22], [x + 6, y + 40], [x - 22, y + 24]]));
  if (look.kleidung === "panzer") pen.shape(shade(main, .25), (c) => c.arc(x + 1, y - 2, 18 * w, 0, 7), { line: 4 });
  hand(pen, droid ? shade(skin, -.25) : skin, hx, hy, -1.1);
}

const width = (look) => ({ schmal: .86, breit: 1.24, klein: 1.08, gross: 1.12 }[look.statur] || 1);
/** The height of the figure in comparison with a normal figure. */
export const tall = (look) => ({ klein: .78, gross: 1.14 }[look.statur] || 1);

/** Return the canvases of the body, the head and the arm. All show the same box and have the same size. */
export function parts(look, weaponId, scale = 1.5, box = undefined) {
  const w = width(look), pens = [0, 1, 2].map(() => new Pen(scale, box));
  body(pens[0], look, w); arm(pens[2], look, weaponId, w);
  // An adult has a small head. The neck of the drawing is at y = 158.
  pens[1].shadow = 15; pens[1].zoom(.66, [CENTER, 158], NECK); head(pens[1], look);
  return { body: pens[0].edge(), head: pens[1].edge(), arm: pens[2].edge() };
}

/** Draw the complete figure, only the portrait, or a part of the figure as [x, y, width, height]. */
export function draw(canvas, look, weaponId, portrait = true) {
  const box = Array.isArray(portrait) ? portrait : portrait ? [59, 37, 122, 122] : [0, 0, WIDTH, HEIGHT], c = canvas.getContext("2d");
  const fit = Math.min(canvas.width / box[2], canvas.height / box[3]), layers = parts(look, weaponId, fit, box);
  c.clearRect(0, 0, canvas.width, canvas.height);
  for (const layer of [layers.body, layers.head, ...(portrait === true ? [] : [layers.arm])]) c.drawImage(layer, (canvas.width - layer.width) / 2, canvas.height - layer.height);
  return canvas;
}
