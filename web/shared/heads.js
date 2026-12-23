// The heads of all peoples with hair, hats and special features.
import { CENTER, COLORS, GOLD, HAIR, HAIRY, HATS, INK, path, poly, round, shade, skinOf } from "./paper.js";

// All coordinates are relative to the center of the head. The figure looks to the right. The eyes are at (6, -2) and (30, -2).
const CX = CENTER, Y = 100, P = (text) => path(CX, Y, text), at = (x, y) => [CX + x, Y + y];
const FACE = "M-38 -8 Q-40 -46 0 -46 Q39 -46 40 -12 L40 10 Q41 26 32 42 Q24 54 10 53 Q-6 50 -20 36 Q-36 18 -38 -8";

const FLAT = { line: 0, soft: false };
// A narrow eye with a dark lid in the shadow of the brow. The size is half of the width.
function eye(pen, x, y, size, iris = "#4a3a30", white = "#d9d0c0") {
  pen.shape("rgba(20,10,22,.34)", (c) => c.ellipse(...at(x, y - 2), size * 1.35, size * .95, 0, 0, 7), FLAT);
  pen.shape(white, P(`M${x - size} ${y + 1} Q${x - 1} ${y - size * .8} ${x + size} ${y - 1} Q${x + 1} ${y + size * .62} ${x - size} ${y + 1}`), FLAT);
  pen.dot(iris, ...at(x + 1.5, y - .6), size * .42); pen.dot(INK, ...at(x + 1.8, y - .6), size * .22); pen.line(INK, 4.2, at(x - size - 1, y + 1), at(x - 1, y - size * .52), at(x + size + 1, y - 2));
}
function eyes(pen, brow) {
  eye(pen, 6, 0, 9); eye(pen, 31, 0, 7.5); pen.line(brow, 7.5, at(-7, -12), at(4, -14), at(15, -8)); pen.line(brow, 7, at(23, -8), at(33, -13), at(40, -11));
}
const nose = (pen, skin) => { pen.shape(shade(skin, -.3), P("M21 -4 L29 15 L18 17 Q22 8 21 -4"), FLAT); pen.line(INK, 2.6, at(29, 14), at(23, 18), at(18, 16)); };
const mouth = (pen) => { pen.line(INK, 3.6, at(9, 30), at(20, 29), at(31, 30)); pen.line("rgba(15,10,20,.4)", 3, at(15, 36), at(26, 36)); };

const PEOPLES = {
  mensch(pen, look, skin, hair) { pen.shape(skin, P(FACE)); if (!HATS.includes(look.frisur)) pen.dot(skin, ...at(-36, 4), 10, 4); eyes(pen, shade(hair, -.3)); nose(pen, skin); mouth(pen); },
  blauhaut(pen, look, skin, hair) { pen.shape(skin, P("M-34 -2 L-72 -24 L-36 18")); pen.shape(skin, P("M36 -6 L62 -26 L40 14")); pen.shape(skin, P(FACE)); eyes(pen, shade(hair, -.3)); nose(pen, skin); mouth(pen); for (const x of [-14, 0, 14]) pen.dot(shade(skin, .55), ...at(x + 6, -32), 3.5); },
  einauge(pen, look, skin, hair) { pen.shape(skin, P(FACE)); pen.dot(skin, ...at(-36, 4), 11, 4); eye(pen, 20, -3, 17, "#3f7a68"); pen.line(shade(hair, -.3), 8, at(-2, -18), at(20, -21), at(40, -15)); mouth(pen); pen.line("#fff8ea", 4, at(11, 25), at(12, 20)); },
  echse(pen, look, skin) {
    if (!HATS.includes(look.frisur)) for (const [x, a, b] of [[-30, -44, -46], [-12, -52, -66], [8, -52, -66]]) pen.shape(shade(skin, -.3), P(`M${x - 9} ${a + 12} L${x - 8} ${b} L${x + 9} ${a + 8}`), { line: 4 });
    pen.shape(skin, P("M-40 -8 Q-38 -44 4 -44 Q38 -40 46 -4 Q72 4 66 22 Q40 42 0 42 Q-38 36 -40 -8")); pen.line(INK, 4, at(14, 24), at(62, 18)); pen.dot("#c9a640", ...at(20, -7), 8, 4); pen.line(INK, 4, at(21, -12), at(21, -2)); pen.line(shade(skin, -.5), 10, at(4, -16), at(34, -14)); pen.dot(INK, ...at(57, 6), 2.5);
  },
  droide(pen, look, skin, hair, main) {
    pen.shape(skin, round(CX - 42, Y - 42, 84, 84, 22)); pen.shape(main, P("M-42 -20 Q-40 -44 0 -44 Q40 -44 42 -20"), { line: 4 }); pen.shape("#15181f", round(CX - 22, Y - 12, 60, 22, 11), { line: 4 });
    pen.c.shadowColor = "#38f0ff"; pen.c.shadowBlur = 14; pen.dot("#7ff6ff", ...at(18, -1), 6); pen.dot("#7ff6ff", ...at(-4, -1), 6); pen.c.shadowBlur = 0; for (let i = 0; i < 4; i++) pen.line(shade(skin, -.4), 4, at(-8 + i * 10, 20), at(-8 + i * 10, 31));
    if (!HATS.includes(look.frisur)) { pen.line(INK, 5, at(-28, -42), at(-34, -72)); pen.line("#c8543c", 5, at(-33, -66), at(-34, -73)); }
  },
  katze(pen, look, skin) {
    if (!HATS.includes(look.frisur)) for (const [a, b] of [["M-40 -18 L-42 -72 L-6 -42", "M-34 -30 L-36 -58 L-16 -41"], ["M4 -42 L36 -70 L42 -20", "M14 -40 L33 -57 L36 -30"]]) { pen.shape(skin, P(a)); pen.shape("#d98a90", P(b), { line: 0 }); }
    pen.shape(skin, P("M-44 -4 Q-42 -44 0 -44 Q44 -44 44 -4 Q50 16 34 30 Q18 44 0 42 Q-38 40 -44 -4")); for (const x of [-30, -16, -2]) pen.line(shade(skin, -.35), 5, at(x, -40 - (x + 30) * .1), at(x + 4, -26));
    pen.shape(shade(skin, .5), P("M4 12 Q22 2 42 12 Q46 32 24 36 Q2 34 4 12"), { line: 3 }); for (const x of [6, 32]) eye(pen, x, -4, 9.5, INK, "#a8b85a");
    pen.shape("#5a2f38", P("M18 9 L30 9 L24 16"), { line: 2 }); pen.line(INK, 3, at(24, 16), at(24, 22), at(16, 27)); pen.line(INK, 3, at(24, 22), at(33, 26)); for (const k of [15, 23]) { pen.line("#fff8ea", 2, at(38, k), at(66, k - 5)); pen.line("#fff8ea", 2, at(8, k), at(-18, k + 2)); }
  },
  vogel(pen, look, skin, hair, main) {
    if (!HATS.includes(look.frisur)) for (const [x, l] of [[-34, 30], [-20, 42], [-4, 36]]) pen.shape(x === -20 ? main : shade(skin, -.2), P(`M${x - 6} -30 Q${x - 26} ${-44 - l * .5} ${x - 18} ${-40 - l} Q${x + 8} ${-44 - l * .4} ${x + 12} -34`), { line: 4 });
    pen.shape(skin, P("M-40 -6 Q-40 -46 2 -46 Q40 -44 40 -6 Q42 30 14 44 Q-10 58 -30 50 Q-42 30 -40 -6")); pen.shape("#e5a33c", P("M34 -8 Q72 -6 80 24 Q58 18 34 20")); pen.shape("#c47f24", P("M34 18 Q54 20 62 24 Q50 34 32 28"), { line: 4 });
    pen.dot("#c98a2e", ...at(18, -8), 8, 4); pen.dot(INK, ...at(20, -8), 4); pen.line(shade(skin, -.55), 11, at(2, -20), at(33, -13)); for (const [x, y] of [[-24, 8], [-14, 20], [-26, 28], [-6, 34]]) pen.line(shade(skin, -.25), 4, at(x, y), at(x + 6, y + 7), at(x + 13, y + 1));
  },
  kaefer(pen, look, skin, hair, main) {
    if (!HATS.includes(look.frisur)) for (const [x, z] of [[-8, -34], [16, 24]]) { pen.line(INK, 7, at(x, -40), at(x + z * .5, -66), at(x + z, -78)); pen.line(shade(skin, -.2), 3, at(x, -40), at(x + z * .5, -66), at(x + z, -78)); pen.dot(main, ...at(x + z, -79), 6, 4); }
    pen.shape(shade(skin, -.3), P("M22 24 Q46 26 44 48 Q32 44 18 36"), { line: 4 }); pen.shape(shade(skin, -.3), P("M-2 28 Q4 48 20 54 Q20 40 14 30"), { line: 4 }); pen.shape(skin, P("M-38 -10 Q-34 -46 4 -46 Q42 -44 42 -8 Q40 28 6 38 Q-32 30 -38 -10")); pen.line(shade(skin, -.4), 4, at(-6, -44), at(-10, 34));
    for (const [x, r] of [[2, 15], [32, 12]]) { pen.dot("#8a2436", ...at(x, -4), r, 4); pen.dot("rgba(255,190,180,.55)", ...at(x - 4, -9), r * .34); pen.dot("rgba(255,190,180,.3)", ...at(x + 4, 1), r * .22); }
  },
  tentakel(pen, look, skin) {
    pen.shape(skin, P("M-44 0 Q-52 -56 0 -58 Q50 -56 44 0 Q44 22 26 26 L-22 26 Q-42 22 -44 0")); for (const [x, l, k] of [[-22, 34, -10], [-6, 44, -4], [10, 48, 4], [25, 38, 12]]) { pen.shape(skin, P(`M${x - 9} 14 Q${x - 12 + k} ${20 + l * .6} ${x + k - 3} ${20 + l} Q${x + 12 + k} ${18 + l * .5} ${x + 9} 14`), { line: 4 }); for (let i = 0; i < 2; i++) pen.dot(shade(skin, .5), ...at(x + k * .4, 28 + i * 13), 2.6); }
    for (const x of [4, 31]) eye(pen, x, -7, 10, INK, "#c9b45a"); for (const [x, y, r] of [[-26, -34, 6], [-14, -44, 4], [-32, -18, 4]]) pen.dot(shade(skin, -.2), ...at(x, y), r);
  },
  fels(pen, look, skin, hair, main) {
    pen.shape(skin, P("M-42 -14 L-30 -44 L-2 -54 L30 -46 L46 -20 L44 14 L28 40 L-4 46 L-34 32")); pen.shape(shade(skin, .22), P("M-30 -44 L-2 -54 L6 -26 L-22 -18"), { line: 3 }); pen.shape(shade(skin, -.2), P("M28 40 L44 14 L22 14 L-4 46"), { line: 3 }); pen.shape(shade(skin, -.12), P("M-12 -20 L46 -20 L42 -8 L-8 -8"), { line: 3 });
    pen.c.shadowColor = "#ffb040"; pen.c.shadowBlur = 12; for (const x of [6, 30]) pen.dot("#ffd27a", ...at(x, -1), 5.5); pen.line("#ffb040", 3, at(-34, 4), at(-24, 12), at(-28, 24)); pen.c.shadowBlur = 0; pen.line(INK, 5, at(4, 25), at(32, 22));
  },
};

// Hair behind the head.
const BEHIND = {
  lang: "M-46 -10 Q-62 40 -44 70 L10 62 L30 -20", locken: "M-46 -10 Q-62 40 -44 70 L10 62 L30 -20", zopf: "M-36 -22 Q-84 -4 -66 62 Q-56 20 -30 6", vokuhila: "M-40 -14 Q-66 30 -60 66 Q-40 58 -14 60 L10 0", dutt: "M-46 -46 Q-60 -72 -34 -80 Q-8 -82 -12 -54 Q-22 -36 -46 -46",
};
const SHORT = "M-44 2 Q-52 -54 2 -56 Q48 -54 44 -18 Q22 -34 -8 -28 Q-28 -24 -30 2", LONG = "M-46 14 Q-54 -58 4 -58 Q50 -54 46 -12 Q14 -46 -20 -20 Q-32 -8 -30 14";
const FRONT = {
  kurz: SHORT, lang: LONG, zopf: LONG, vokuhila: SHORT, dutt: "M-44 4 Q-50 -56 2 -57 Q46 -55 43 -22 Q10 -44 -24 -24 Q-32 -12 -32 4", seitenscheitel: "M-44 6 Q-54 -52 -14 -58 Q40 -68 50 -20 Q34 -22 18 -40 Q-6 -18 -30 -20 Q-34 -8 -32 6", pony: "M-46 20 Q-54 -58 4 -58 Q52 -56 46 -14 L38 -19 L28 -14 L18 -20 L6 -14 L-6 -20 L-20 -14 Q-32 0 -30 20",
  irokese: "M-34 -26 L-46 -62 L-26 -56 L-18 -84 L-2 -64 L14 -86 L20 -60 L38 -70 L30 -36 L0 -44", stacheln: "M-40 0 L-64 -18 L-46 -28 L-60 -54 L-34 -50 L-30 -78 L-8 -58 L8 -82 L20 -56 L44 -64 L44 -22 Q18 -36 -8 -28 Q-30 -22 -40 0",
};

function hairstyle(pen, style, hair) {
  if (FRONT[style]) pen.shape(hair, P(FRONT[style]));
  if (style === "dutt") pen.line(GOLD, 5, at(-42, -48), at(-14, -58));
  if (style === "vokuhila") pen.line(shade(hair, -.3), 4, at(-40, 10), at(-46, 44));
  if (style === "locken") for (const [x, z] of [[-38, -6], [-40, -28], [-24, -46], [-2, -54], [20, -50], [38, -34], [42, -16]]) pen.shape(hair, (c) => c.arc(...at(x, z), 17, 0, 7), { line: 4 });
  if (style === "undercut") { pen.shape(shade(hair, .25), P("M-43 4 Q-48 -30 -30 -40 L-26 -14 L-32 4"), { line: 3 }); pen.shape(hair, P("M-36 -30 Q-34 -70 14 -66 Q56 -62 50 -30 Q30 -44 4 -36 Q-16 -30 -36 -30")); }
  if (style === "dreads") { for (const [x, l, k] of [[-46, 62, -12], [-36, 74, -8], [-26, 58, -4]]) { pen.shape(hair, P(`M${x - 7} -20 Q${x - 12 + k} 20 ${x + k - 5} ${l} L${x + k + 7} ${l} Q${x + 8} 20 ${x + 8} -20`), { line: 4 }); pen.line(GOLD, 4, at(x + k - 6, l - 12), at(x + k + 7, l - 12)); } pen.shape(hair, P(LONG)); for (const x of [-20, -2, 16]) pen.line(shade(hair, -.4), 3, at(x, -52), at(x - 12, -24)); }
  if (style === "zoepfe") { pen.shape(hair, P(LONG)); for (const [x, z] of [[-42, 10], [44, 4]]) { for (let i = 0; i < 3; i++) pen.shape(hair, (c) => c.ellipse(...at(x + (x < 0 ? -i * 2 : i), z + i * 17), 10, 11, 0, 0, 7), { line: 4 }); pen.line(GOLD, 6, at(x - 7, z + 46), at(x + 5, z + 46)); } }
}

const HAT = {
  kapuze(pen, main) { pen.shape(main, P("M-52 60 Q-64 -60 -2 -62 Q52 -60 50 -10 Q26 -44 -8 -38 Q-36 -24 -26 58")); },
  hut(pen, main) { pen.shape(shade(main, -.35), P("M-34 -28 Q-34 -82 -8 -72 Q2 -66 14 -74 Q36 -80 36 -28")); pen.line(GOLD, 8, at(-31, -38), at(33, -38)); pen.shape(shade(main, -.25), P("M-74 -30 Q-40 -14 0 -22 Q44 -14 78 -34 Q40 -38 0 -36 Q-40 -38 -74 -30")); },
  kappe(pen, main, second) { pen.shape(main, P("M-46 -16 Q-46 -62 2 -62 Q46 -60 46 -24")); pen.shape(shade(main, -.3), P("M20 -30 Q60 -34 84 -16 Q56 -14 22 -18")); pen.shape(second, round(CX + 4, Y - 52, 24, 18, 4), { line: 3 }); pen.line(shade(main, -.35), 4, at(-44, -20), at(28, -22)); },
  muetze(pen, main, second) { pen.shape(main, P("M-46 -14 Q-52 -78 0 -76 Q48 -74 46 -22")); pen.shape(shade(main, .22), P("M-52 -8 Q0 -34 50 -18 L50 -36 Q0 -52 -52 -26")); for (const x of [-36, -20, -4, 12, 28]) pen.line(shade(main, -.2), 3, at(x, -17 - (x + 36) * .1), at(x, -34 - (x + 36) * .1)); },
  turban(pen, main, second) { pen.shape(main, P("M-52 -18 Q-58 -76 2 -78 Q58 -74 50 -20 Q24 -34 -4 -30 Q-32 -28 -52 -18")); for (const [a, b] of [["M-50 -30 Q-10 -70 44 -58", 1], ["M-46 -52 Q0 -40 50 -34", 1], ["M-30 -70 Q10 -60 50 -46", 1]]) { pen.c.beginPath(); P(a)(pen.c); pen.c.strokeStyle = shade(main, -.35); pen.c.lineWidth = 4; pen.c.stroke(); } pen.dot(second, ...at(10, -46), 9, 4); pen.dot("#fff6da", ...at(8, -49), 3); },
  helm(pen, main, second) { pen.shape(shade(main, .12), P("M-50 26 Q-60 -64 0 -66 Q52 -64 48 -20 L-10 -20 L-14 26")); pen.line(second, 9, at(0, -64), at(4, -22)); pen.shape(shade(main, -.25), round(CX - 46, Y - 6, 26, 26, 8), { line: 4 }); pen.line(GOLD, 5, at(-10, -21), at(47, -21)); },
  kopftuch(pen, main, second) { pen.shape(main, P("M-46 6 Q-52 -60 2 -62 Q48 -60 46 -20 Q10 -36 -20 -24 Q-34 -14 -46 6")); pen.shape(shade(main, -.2), P("M-42 -4 Q-74 4 -76 34 L-60 26 L-54 40 Q-48 16 -36 6"), { line: 4 }); for (const [x, z] of [[-22, -40], [0, -48], [22, -42], [-34, -20]]) pen.dot(second, ...at(x, z), 4); },
};

function beard(pen, look, hair) {
  if (look.extra === "bart") { pen.shape(hair, P("M-32 12 Q2 24 40 10 Q36 58 8 62 Q-26 52 -32 12"), { line: 4 }); pen.line(shade(skinOf(look), -.45), 4.5, at(11, 31), at(27, 31)); }
  if (look.extra === "schnurrbart") pen.shape(hair, P("M18 14 Q34 12 50 22 Q34 28 20 21 Q8 30 -8 24 Q4 12 18 14"), { line: 3 });
}

const EXTRA = {
  narbe(pen) { pen.line("#8e3b34", 4, at(34, -20), at(30, -2), at(36, 14)); },
  brille(pen) { const c = pen.c; for (const x of [4, 31]) { pen.dot("rgba(120,220,230,.45)", ...at(x, -2), 13); c.beginPath(); c.arc(...at(x, -2), 13, 0, 7); c.strokeStyle = GOLD; c.lineWidth = 5; c.stroke(); } pen.line(GOLD, 5, at(-9, -4), at(-38, -8)); },
  monokel(pen) { const c = pen.c; pen.dot("rgba(150,230,240,.4)", ...at(31, -2), 14); c.beginPath(); c.arc(...at(31, -2), 14, 0, 7); c.strokeStyle = GOLD; c.lineWidth = 5; c.stroke(); pen.line(GOLD, 2.5, at(42, 8), at(46, 30), at(34, 58)); },
  visier(pen) { pen.shape("#ff7a3c", round(CX - 26, Y - 14, 70, 20, 9), { line: 4 }); pen.line("rgba(255,255,255,.7)", 4, at(-14, -8), at(14, -8)); },
  augenklappe(pen) { pen.line(INK, 5, at(-38, -26), at(40, 2)); pen.dot(INK, ...at(31, -2), 13); },
  cyberauge(pen) { pen.shape("#8a949b", P("M16 -18 L44 -20 L46 14 L22 12"), { line: 4 }); pen.c.shadowColor = "#ff4a3a"; pen.c.shadowBlur = 14; pen.dot("#ff6a4a", ...at(31, -3), 7, 3); pen.c.shadowBlur = 0; for (const y of [-14, 8]) pen.dot(INK, ...at(41, y), 2); },
  kopfhoerer(pen) { const c = pen.c; c.beginPath(); c.arc(CX, Y - 6, 50, Math.PI * 1.02, Math.PI * 1.9); c.strokeStyle = INK; c.lineWidth = 12; c.stroke(); c.strokeStyle = GOLD; c.lineWidth = 5; c.stroke(); pen.shape(GOLD, round(CX - 54, Y - 16, 20, 34, 8)); },
  schutzbrille(pen) { pen.line("#4a3428", 10, at(-44, -30), at(44, -34)); for (const x of [0, 28]) { pen.dot(GOLD, ...at(x, -35), 14, 4); pen.dot("#8adfe6", ...at(x, -35), 8.5, 2); pen.dot("#f2ffff", ...at(x - 3, -38), 2.5); } },
  atemmaske(pen) { pen.line("#33383f", 7, at(-40, 2), at(4, 18)); pen.shape("#59626b", P("M0 10 Q20 4 42 10 Q46 34 22 42 Q0 36 0 10")); pen.dot("#33383f", ...at(20, 25), 10, 3); for (const y of [20, 25, 30]) pen.line("#aab4ba", 2.5, at(13, y), at(27, y)); pen.dot(GOLD, ...at(-2, 30), 8, 4); },
  halstuch(pen, look, main, second) { pen.shape(second, P("M-42 16 Q0 34 44 14 Q42 42 22 58 L12 70 L0 56 Q-34 46 -42 16")); for (const [x, y] of [[-20, 32], [4, 40], [24, 32]]) pen.dot(shade(second, -.4), ...at(x, y), 3); },
  kriegsbemalung(pen, look, main, second) { pen.line(second, 6, at(-6, 14), at(12, 10)); pen.line(second, 6, at(-4, 22), at(10, 19)); pen.line(second, 6, at(30, 12), at(40, 14)); pen.line(second, 7, at(16, -44), at(18, -24)); },
  tattoo(pen) { const c = pen.c; c.beginPath(); c.arc(...at(-18, 4), 9, .4, 5.6); c.strokeStyle = "#1f5f78"; c.lineWidth = 4; c.stroke(); pen.dot("#1f5f78", ...at(-18, 4), 2.5); pen.line("#1f5f78", 4, at(-18, 14), at(-14, 30)); pen.line("#1f5f78", 4, at(-22, 20), at(-10, 24)); },
  ohrring(pen) { const c = pen.c; c.beginPath(); c.arc(...at(-37, 21), 8, 0, 7); c.strokeStyle = INK; c.lineWidth = 7; c.stroke(); c.strokeStyle = GOLD; c.lineWidth = 3.5; c.stroke(); },
  sommersprossen(pen, look) { const color = shade(skinOf(look), -.35); for (const [x, y] of [[-4, 12], [2, 16], [8, 12], [32, 11], [38, 14], [14, 17]]) pen.dot(color, ...at(x, y), 2.2); },
  pflaster(pen) { const c = pen.c; c.save(); c.translate(...at(-8, 12)); c.rotate(-.5); pen.shape("#f2d3b0", (k) => k.roundRect(-14, -6, 28, 12, 5), { line: 3, soft: false }); c.restore(); pen.dot("#c99a78", ...at(-8, 12), 2.5); },
  blume(pen) { for (let i = 0; i < 5; i++) pen.dot("#a8506a", CX - 34 + Math.cos(i * 1.257) * 9, Y - 22 + Math.sin(i * 1.257) * 9, 7, 3); pen.dot("#d9b06a", ...at(-34, -22), 5, 2); },
};
export const DRAWN = { art: Object.keys(PEOPLES), frisur: [...Object.keys(FRONT), "locken", "undercut", "dreads", "zoepfe", "glatze", ...Object.keys(HAT)], extra: ["nichts", "bart", "schnurrbart", ...Object.keys(EXTRA)] };

export function head(pen, look) {
  const skin = skinOf(look), hair = HAIR[look.haarfarbe] || HAIR.braun, main = COLORS[look.farbe] || COLORS.petrol, second = COLORS[look.farbe2] || COLORS.sand, hairy = HAIRY.includes(look.art), covered = HATS.includes(look.frisur);
  pen.shape(shade(skin, look.art === "droide" ? -.35 : -.2), look.art === "droide" ? round(CX - 10, 138, 20, 28, 4) : round(CX - 17, 130, 34, 40, 8));
  if (hairy && BEHIND[look.frisur]) pen.shape(shade(hair, -.2), P(BEHIND[look.frisur]));
  if (look.frisur === "kapuze") pen.shape(shade(main, -.3), P("M-56 58 Q-66 -62 0 -62 Q56 -60 46 58"));
  (PEOPLES[look.art] || PEOPLES.mensch)(pen, look, skin, hair, main);
  if (hairy) { beard(pen, look, hair); hairstyle(pen, look.frisur, hair); }
  if (covered) HAT[look.frisur](pen, main, second);
  EXTRA[look.extra]?.(pen, look, main, second);
}
