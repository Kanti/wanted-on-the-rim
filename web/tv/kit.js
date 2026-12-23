// Small helpers for the 3D models: materials, simple shapes and drawn textures.
import * as T from "/web/vendor/three/three.min.js";

const materials = new Map();
export function mat(color, { rough = .75, metal = .15, glow = 0, map = null, clear = 1 } = {}) {
  const key = [color, rough, metal, glow, map && map.uuid, clear].join();
  if (!materials.has(key)) {
    const m = new T.MeshStandardMaterial({ color: glow ? "#000" : color, roughness: rough, metalness: metal, map, transparent: clear < 1, opacity: clear });
    if (glow) { m.emissive = new T.Color(color); m.emissiveIntensity = glow; }
    materials.set(key, m);
  }
  return materials.get(key);
}

export function mesh(geometry, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new T.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
}
export const box = (w, h, d, m, x, y, z, s) => mesh(new T.BoxGeometry(w, h, d), m, x, y, z, s);
export const tube = (r, h, m, x, y, z, r2 = r, n = 20) => mesh(new T.CylinderGeometry(r2, r, h, n), m, x, y, z);

export function canvasTexture(w, h, draw, repeat) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

export function random(seed) {
  let s = [...String(seed)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export let crateMap, hazardMap, screenMap;
export function textures() {
  if (crateMap) return;
  crateMap = canvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = "#c8b898"; c.fillRect(0, 0, w, h);
    c.strokeStyle = "#54463a"; c.lineWidth = 14; c.strokeRect(10, 10, w - 20, h - 20);
    c.lineWidth = 5; c.strokeRect(34, 34, w - 68, h - 68);
    c.fillStyle = "#54463a"; [[22, 22], [w - 22, 22], [22, h - 22], [w - 22, h - 22]].forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill(); });
    c.globalAlpha = .55; c.fillStyle = "#a8462a"; c.fillRect(60, 104, 136, 44); c.globalAlpha = 1;
    c.fillStyle = "#f3e6c8"; c.font = "700 30px Barlow, sans-serif"; c.textAlign = "center"; c.fillText("FRACHT", w / 2, 137);
    c.globalAlpha = .25; c.strokeStyle = "#2a2018"; c.lineWidth = 2;
    for (let i = 0; i < 26; i++) { const x = (i * 71) % w, y = (i * 113) % h; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 18, y - 9); c.stroke(); }
  });
  hazardMap = canvasTexture(128, 32, (c, w, h) => { c.fillStyle = "#e5a93c"; c.fillRect(0, 0, w, h); c.fillStyle = "#1c1620"; for (let i = -1; i < 5; i++) { c.beginPath(); c.moveTo(i * 32, h); c.lineTo(i * 32 + 16, h); c.lineTo(i * 32 + 32, 0); c.lineTo(i * 32 + 16, 0); c.fill(); } });
  screenMap = canvasTexture(256, 128, (c, w, h) => {
    c.fillStyle = "#03181c"; c.fillRect(0, 0, w, h); c.strokeStyle = "#49e6e0"; c.lineWidth = 3;
    c.beginPath(); for (let x = 0; x < 150; x++) c.lineTo(x + 10, 64 + Math.sin(x / 9) * 22 * Math.sin(x / 31)); c.stroke();
    c.fillStyle = "#ffb03a"; for (let i = 0; i < 6; i++) c.fillRect(176, 18 + i * 17, 20 + ((i * 37) % 46), 8);
    c.beginPath(); c.arc(212, 64, 0, 0, 7); c.stroke();
  });
}
export const screen = (w, h, x, y, z, tilt = 0) => {
  const m = new T.MeshStandardMaterial({ color: "#000", emissive: "#fff", emissiveMap: screenMap, emissiveIntensity: 1.3 });
  const s = mesh(new T.PlaneGeometry(w, h), m, x, y, z, false); s.rotation.x = tilt; return s;
};

export const ball = (r, m, x, y, z, s) => mesh(new T.SphereGeometry(r, 18, 14), m, x, y, z, s);
export const pill = (r, l, m, x, y, z) => mesh(new T.CapsuleGeometry(r, l, 6, 14), m, x, y, z);
export const cone = (r, h, m, x, y, z, n = 18) => mesh(new T.ConeGeometry(r, h, n), m, x, y, z);
export const ring = (r, t, m, x, y, z, s) => mesh(new T.TorusGeometry(r, t, 8, 36), m, x, y, z, s);
/** Turn an object and return it. */
export const turn = (o, x = 0, y = 0, z = 0) => { o.rotation.set(x, y, z); return o; };
export const size = (o, x, y, z) => { o.scale.set(x, y, z); return o; };
/** A stone with flat faces. */
export function stone(r, m, x, y, z, flat = 1) { m.flatShading = true; const o = mesh(new T.IcosahedronGeometry(r, 1), m, x, y, z); o.scale.y = flat; o.rotation.y = x * 7 + z * 3; return o; }
export const pick = (list, r) => list[Math.floor(r() * list.length)];
