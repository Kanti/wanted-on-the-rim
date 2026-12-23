// The pictures of armor and gadgets for the lists on the phone. Weapons have their own drawings.
import { drawWeapon } from "/web/shared/weapons.js";
import { INK } from "/web/shared/paper.js";

const RUST = "#9a533b", TEAL = "#3d7f7e", SAND = "#b6a07c", CREAM = "#cfc5b2", STEEL = "#8a9196", DARK = "#433f4a", GOLD = "#bb9653", PLUM = "#695479", GREEN = "#678252", GLASS = "#9fc0c3";
const round = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const box = (x, y, w, h) => `M${x} ${y}h${w}v${h}h${-w}z`;

// Each picture is a row of pieces: color, path and width of the outline. The canvas has 100 x 100 units.
const PICTURES = {
  jacke: [[RUST, "M32 16L14 30L6 66L20 72L24 50V88H76V50L80 72L94 66L86 30L68 16L50 26z"], [CREAM, "M38 14L50 30L62 14z"], [INK, "M50 30V88", 4], [SAND, box(30, 60, 13, 12)], [SAND, box(57, 60, 13, 12)]],
  weste: [[TEAL, "M30 12L20 22V88H80V22L70 12L62 12Q50 34 38 12z"], [STEEL, "M28 38H46V56H28z"], [STEEL, "M54 38H72V56H54z"], [STEEL, "M28 62H46V80H28z"], [STEEL, "M54 62H72V80H54z"]],
  umhang: [[PLUM, "M36 14Q50 6 64 14L74 30L90 88Q70 80 62 90Q50 80 38 90Q30 80 10 88L26 30z"], [DARK, "M40 20Q50 40 60 20L56 88Q50 82 44 88z"], [GOLD, round(50, 24, 5)]],
  schild: [[STEEL, "M50 6L86 18V48Q84 80 50 96Q16 80 14 48V18z"], [TEAL, "M50 18L74 26V48Q72 70 50 82Q28 70 26 48V26z"], [GOLD, "M50 30L56 44L70 45L59 54L63 68L50 60L37 68L41 54L30 45L44 44z"]],
  helm: [[CREAM, "M14 58Q12 12 50 12Q88 12 86 58L80 82H20z"], [GLASS, "M26 44Q28 26 50 26Q72 26 74 44L70 64H30z"], [RUST, box(34, 72, 32, 14)], [DARK, round(16, 60, 7)], [DARK, round(84, 60, 7)]],
  guertel: [[DARK, "M6 38Q50 54 94 38V60Q50 76 6 60z"], [GOLD, box(38, 40, 24, 30)], [TEAL, round(50, 55, 8)], [RUST, box(16, 44, 13, 20)], [RUST, box(71, 44, 13, 20)]],
  chip: [[DARK, "M22 10V2M36 10V2M50 10V2M64 10V2M78 10V2M22 98V90M36 98V90M50 98V90M64 98V90M78 98V90M10 22H2M10 40H2M10 60H2M10 78H2M98 22H90M98 40H90M98 60H90M98 78H90", 5], [GREEN, box(10, 10, 80, 80)], [DARK, box(30, 30, 40, 40)], [GOLD, "M30 40H18V24M70 40H82V24M30 60H18V78M70 60H82V78", 4], [TEAL, box(40, 40, 20, 20)]],
  schluessel: [[GOLD, "M42 40L88 86L80 94L70 84L62 92L52 82L60 74L34 48z"], [GOLD, round(28, 28, 22)], [DARK, round(24, 24, 8)]],
  haken: [[SAND, "M50 22Q78 14 84 34T92 74", 6], [STEEL, "M50 26V82M50 82Q20 80 18 50M50 82Q80 80 82 50", 9], [STEEL, "M18 38L8 56H28zM82 38L72 56H92z"], [RUST, box(40, 34, 20, 12)], [GOLD, round(50, 16, 10)], [INK, round(50, 16, 3)]],
  lupe: [[RUST, "M60 56L92 86L84 96L52 66z"], [STEEL, round(38, 38, 32)], [GLASS, round(38, 38, 22)], ["#ffffff", "M24 36Q26 24 38 22", 5]],
  bombe: [[DARK, box(26, 26, 48, 66)], [STEEL, box(34, 12, 32, 14)], [RUST, box(26, 40, 48, 12)], [STEEL, box(26, 72, 48, 8)], [GLASS, box(40, 56, 20, 10)], [GOLD, "M66 18H84V44", 5]],
  sprechen: [[CREAM, "M10 12H90V66H52L30 90V66H10z"], [TEAL, "M24 30H76M24 46H60", 7]],
  papier: [[CREAM, "M18 6H66L84 24V94H18z"], [SAND, "M66 6V24H84z"], [DARK, "M30 36H70M30 48H70M30 60H54", 5], [RUST, round(62, 76, 10)]],
  werkzeug: [[SAND, "M34 34V18H66V34", 8], [RUST, box(8, 34, 84, 52)], [DARK, box(8, 52, 84, 8)], [GOLD, box(42, 48, 16, 16)]],
  projektor: [["#bdeef0", "M36 66L12 8H88L64 66z", 2], [TEAL, "M50 16L56 30L66 34L58 42L60 56L50 48L40 56L42 42L34 34L44 30z", 3], [DARK, "M20 66H80L88 92H12z"], [GOLD, round(50, 79, 7)]],
  karten: [[CREAM, "M12 24L48 12L70 78L34 90z"], [RUST, "M34 22L78 22V92H34z"], [CREAM, box(42, 30, 28, 54)], [RUST, "M56 42L66 57L56 72L46 57z"]],
  stein: [[TEAL, "M28 14H72L94 40L50 94L6 40z"], [GLASS, "M28 14L36 40H64L72 14z"], ["#7fd0d0", "M36 40H64L50 94z"], ["#ffffff", "M16 36L26 22", 5]],
  flasche: [[STEEL, box(40, 4, 20, 14)], [GLASS, "M42 18H58V34L78 66V94H22V66L42 34z"], [GREEN, "M28 62H72L78 72V94H22V72z", 3], [CREAM, box(34, 70, 32, 14)]],
  brille: [[DARK, "M4 40H96", 9], [STEEL, round(28, 52, 24)], [STEEL, round(72, 52, 24)], [GREEN, round(28, 52, 14)], [GREEN, round(72, 52, 14)], ["#ffffff", "M20 50Q22 42 28 42M64 50Q66 42 72 42", 4]],
  drohne: [[STEEL, "M8 20H38M62 20H92M23 20V40M77 20V40", 7], [RUST, "M18 40H82L74 72H26z"], [GLASS, round(50, 56, 13)], [DARK, round(50, 56, 5)], [DARK, "M34 72L26 90M66 72L74 90", 6]],
  antenne: [[STEEL, "M50 34V74", 7], [DARK, "M26 74H74L82 94H18z"], [RUST, round(50, 28, 9)], [GOLD, "M32 46Q22 28 32 10M68 46Q78 28 68 10", 6], [GOLD, "M18 54Q2 28 18 2M82 54Q98 28 82 2", 6]],
  koffer: [[DARK, "M36 28V12H64V28", 8], [SAND, box(6, 28, 88, 60)], [RUST, box(20, 28, 10, 60)], [RUST, box(70, 28, 10, 60)], [GOLD, box(43, 48, 14, 14)]],
  musik: [[RUST, box(6, 26, 24, 54)], [CREAM, "M30 26L40 32V74L30 80zM40 32L50 26V80L40 74zM50 26L60 32V74L50 80zM60 32L70 26V80L60 74z"], [TEAL, box(70, 26, 24, 54)], [INK, "M12 38H22M12 50H22M12 62H22", 4], [CREAM, round(82, 42, 4)], [CREAM, round(82, 56, 4)]],
  kessel: [[RUST, "M20 88Q30 70 38 88Q46 66 54 88Q62 70 80 88z"], [DARK, "M12 34H88Q90 78 50 80Q10 78 12 34z"], [STEEL, box(8, 28, 84, 10)], [CREAM, "M36 20Q30 12 38 4M56 20Q50 12 58 4", 5]],
  tier: [[SAND, "M50 48Q72 50 78 72Q80 92 62 88Q50 82 38 88Q20 92 22 72Q28 50 50 48z"], [SAND, round(16, 46, 10)], [SAND, round(37, 26, 11)], [SAND, round(63, 26, 11)], [SAND, round(84, 46, 10)]],
  stiefel: [[DARK, "M30 8H64V52L88 64Q94 68 94 84H30z"], [STEEL, box(26, 84, 70, 10)], [RUST, box(26, 14, 42, 12)], [GOLD, "M34 40H60M34 52H62", 5]],
};

export const DRAWN_ITEMS = Object.keys(PICTURES);

/** Draw the picture of an item. A weapon has its own ID, all other items use the group in `bild`. */
export function drawItem(canvas, item, slot) {
  if (slot === "waffe" && drawWeapon(canvas, item.id)) return canvas;
  const c = canvas.getContext("2d"), size = Math.min(canvas.width, canvas.height) / 112;
  c.setTransform(size, 0, 0, size, (canvas.width - 100 * size) / 2, (canvas.height - 100 * size) / 2); c.lineJoin = c.lineCap = "round";
  for (const [color, path, line] of PICTURES[item.bild] || PICTURES.koffer) {
    const shape = new Path2D(path);
    // A path without an area is a line. The dark line below makes its outline.
    if (!/z/i.test(path)) { for (const [stroke, width] of [[INK, line + 5], [color, line]]) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(shape); } continue; }
    c.fillStyle = color; c.fill(shape);
    // The same hard shadow at the right side as on the figures.
    c.save(); c.clip(shape); c.fillStyle = "rgba(18,12,30,.42)"; c.fillRect(0, 0, 100, 100); c.translate(-6, -3); c.fillStyle = color; c.fill(shape); c.restore();
    c.strokeStyle = INK; c.lineWidth = (line ?? 4) * .7; c.stroke(shape);
  }
  c.setTransform(1, 0, 0, 1, 0, 0); return canvas;
}
