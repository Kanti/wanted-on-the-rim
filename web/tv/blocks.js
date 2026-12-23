// The 3D blocks of the library. All blocks use a grid of one meter.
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
const box = (w, h, d, m, x, y, z, s) => mesh(new T.BoxGeometry(w, h, d), m, x, y, z, s);
const tube = (r, h, m, x, y, z, r2 = r, n = 20) => mesh(new T.CylinderGeometry(r2, r, h, n), m, x, y, z);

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

let crateMap, hazardMap, screenMap;
function textures() {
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
const screen = (w, h, x, y, z, tilt = 0) => {
  const m = new T.MeshStandardMaterial({ color: "#000", emissive: "#fff", emissiveMap: screenMap, emissiveIntensity: 1.3 });
  const s = mesh(new T.PlaneGeometry(w, h), m, x, y, z, false); s.rotation.x = tilt; return s;
};

// Each builder gets the group, the width, the height, the depth, a random function and the two light colors.
const BUILD = {
  theke(g, w, h, d, r, [a, b]) {
    g.add(box(w - .1, h - .12, d * .62, mat("#5b3426"), 0, (h - .12) / 2, 0), box(w, .1, d * .85, mat("#c98d4e", { rough: .35 }), 0, h - .05, 0));
    g.add(box(w - .3, .05, .04, mat(a, { glow: 2.2 }), 0, h - .22, d * .33, false), box(w - .3, .05, .04, mat(b, { glow: 1.6 }), 0, .14, d * .33, false));
    for (let i = 0; i < w * 2; i++) { const x = -w / 2 + .3 + i * .48; g.add(tube(.05, .26, mat(["#3fae8f", "#d9822b", "#8a5ac2", "#d6c27a"][i % 4], { rough: .15, clear: .85 }), x, h + .13, -.12 + r() * .24, .03)); }
    for (let i = 0; i < w; i++) g.add(box(.7, .5, .03, mat("#44271c"), -w / 2 + .5 + i, .5, d * .32));
  },
  regal(g, w, h, d, r) {
    g.add(box(.08, h, d * .7, mat("#4d5560"), -w / 2 + .05, h / 2, 0), box(.08, h, d * .7, mat("#4d5560"), w / 2 - .05, h / 2, 0), box(w - .1, h, .04, mat("#2c3038"), 0, h / 2, -d * .33));
    for (let k = 0; k < 4; k++) {
      const y = .12 + k * (h - .2) / 3.4; g.add(box(w - .1, .05, d * .68, mat("#6b7480"), 0, y, 0));
      if (k < 4) for (let x = -w / 2 + .3; x < w / 2 - .2; x += .34 + r() * .12) if (r() > .2) { const s = .16 + r() * .2; g.add(r() > .5 ? box(.22, s, .3, mat(["#a8542f", "#2c7f86", "#c99a3c", "#6b4a86", "#8b8f6a"][Math.floor(r() * 5)]), x, y + s / 2 + .03, 0) : tube(.1, s, mat(["#c0c6c8", "#4f9a86"][Math.floor(r() * 2)], { metal: .5, rough: .35 }), x, y + s / 2 + .03, 0)); }
    }
  },
  tisch(g, w, h, d, r, [a]) {
    g.add(tube(.55, .06, mat("#3a3f47", { metal: .6 }), 0, .03, 0), tube(.12, h, mat("#3a3f47", { metal: .6 }), 0, h / 2, 0), tube(.82, .09, mat("#8a5a38", { rough: .4 }), 0, h, 0, .82, 32), tube(.84, .04, mat(a, { glow: 1.1 }), 0, h - .05, 0, .84, 32));
    for (let i = 0; i < 3; i++) { const t = r() * 6.3; g.add(tube(.06, .18, mat("#d9b25a", { rough: .2 }), Math.cos(t) * .45, h + .13, Math.sin(t) * .45)); }
    for (const t of [.6, 2.7, 4.6]) g.add(tube(.2, .44, mat("#6e3f2b"), Math.cos(t) * 1.02 * .8, .22, Math.sin(t) * .8, .24));
  },
  hocker(g, w, h) { g.add(tube(.22, .05, mat("#3a3f47", { metal: .6 }), 0, .03, 0), tube(.05, h, mat("#8d969e", { metal: .8 }), 0, h / 2, 0), tube(.26, .12, mat("#a8462a"), 0, h, 0)); },
  kiste(g, w, h, d, r) { textures(); const c = box(.86, h, .86, mat(["#d8b98c", "#a9c0b0", "#c99a86"][Math.floor(r() * 3)], { map: crateMap }), 0, h / 2, 0); c.rotation.y = (r() - .5) * .3; g.add(c); },
  kistenstapel(g, w, h, d, r) {
    textures(); const tint = ["#d8b98c", "#a9c0b0", "#c99a86", "#b8b0c8"];
    const put = (s, x, y, z) => { const c = box(s, s, s, mat(tint[Math.floor(r() * 4)], { map: crateMap }), x, y + s / 2, z); c.rotation.y = (r() - .5) * .22; g.add(c); };
    put(.92, -.48, 0, -.46); put(.92, .48, 0, -.46); put(.86, -.46, 0, .46); if (r() > .4) put(.62, .5, 0, .5); put(.82, -.3, .92, -.42); if (r() > .5) put(.5, .52, .92, -.4);
  },
  truhe(g, w, h) {
    g.add(box(.86, h * .62, .56, mat("#6a3d28"), 0, h * .31, 0)); const lid = tube(.28, .86, mat("#7d4a30"), 0, h * .62, 0); lid.rotation.z = Math.PI / 2; g.add(lid);
    for (const x of [-.32, .32]) g.add(box(.08, h * .64, .6, mat("#d3a24a", { metal: .7, rough: .3 }), x, h * .32, 0)); g.add(box(.16, .18, .06, mat("#5affc0", { glow: 1.5 }), 0, h * .55, .29, false));
  },
  fass(g, w, h, d, r) { const c = ["#8a3f28", "#2c6c72", "#7c7a45"][Math.floor(r() * 3)]; g.add(tube(.36, h, mat(c, { metal: .4, rough: .5 }), 0, h / 2, 0)); for (const y of [.08, h / 2, h - .08]) g.add(tube(.385, .06, mat("#3a3f47", { metal: .7 }), 0, y, 0)); g.add(box(.2, .26, .02, mat("#e5a93c"), 0, h * .7, .365)); },
  spind(g, w, h, d) { g.add(box(.84, h, .6, mat("#5a6b74", { metal: .5, rough: .5 }), 0, h / 2, -.1)); for (const x of [-.21, .21]) { g.add(box(.38, h - .16, .03, mat("#6f838d", { metal: .4 }), x, h / 2, .21)); for (let i = 0; i < 3; i++) g.add(box(.22, .02, .02, mat("#20262b"), x, h - .35 - i * .08, .235)); } g.add(box(.05, .05, .03, mat("#ff6a4a", { glow: 2 }), 0, h * .5, .24, false)); },
  konsole(g, w, h, d) { textures(); g.add(box(w - .2, h * .7, d * .6, mat("#39424c", { metal: .4 }), 0, h * .35, 0)); const top = box(w - .15, .1, d * .7, mat("#4d5863", { metal: .4 }), 0, h * .74, .04); top.rotation.x = .3; g.add(top, box(w - .3, h * .55, .08, mat("#2a3037"), 0, h + .1, -.2), screen(w - .42, h * .45, 0, h + .1, -.15)); for (let i = 0; i < 7; i++) g.add(box(.08, .03, .08, mat(["#ff6a4a", "#5affc0", "#ffc03a"][i % 3], { glow: 1.6 }), -w / 2 + .35 + i * .22, h * .82, .12, false)); },
  steuerpult(g, w, h, d) { textures(); g.add(box(w, h * .6, d * .7, mat("#333c46", { metal: .4 }), 0, h * .3, 0)); const top = box(w, .1, d * .9, mat("#4a5661", { metal: .4 }), 0, h * .7, 0); top.rotation.x = .25; g.add(top); for (let i = 0; i < w; i++) g.add(screen(.78, .4, -w / 2 + .5 + i, h * .98, -.22, -.25)); for (let i = 0; i < w * 4; i++) g.add(box(.09, .03, .07, mat(["#ff6a4a", "#5affc0", "#ffc03a", "#4aa8ff"][(i * 7) % 4], { glow: 1.5 }), -w / 2 + .14 + i * .25, h * .74, .2, false)); },
  sitz(g, w, h) { g.add(tube(.24, .3, mat("#3a3f47", { metal: .6 }), 0, .15, 0), box(.62, .16, .6, mat("#7a3a28"), 0, .42, 0), box(.62, h * .62, .14, mat("#8a4630"), 0, .82, .28), box(.1, .1, .5, mat("#2a2f36"), -.34, .62, 0), box(.1, .1, .5, mat("#2a2f36"), .34, .62, 0)); },
  reaktor(g, w, h, d, r, [, b]) { g.add(tube(.92, .24, mat("#39424c", { metal: .6 }), 0, .12, 0, .86, 8), tube(.92, .26, mat("#39424c", { metal: .6 }), 0, h - .13, 0, .86, 8), tube(.42, h - .4, mat(b, { glow: 2.4 }), 0, h / 2, 0)); for (let i = 0; i < 6; i++) { const t = i / 6 * 6.283; g.add(tube(.06, h - .4, mat("#8d969e", { metal: .8, rough: .3 }), Math.cos(t) * .7, h / 2, Math.sin(t) * .7)); } g.userData.pulse = true; },
  koje(g, w, h, d) { g.add(box(w - .1, .3, d * .9, mat("#4a525b", { metal: .3 }), 0, .15, 0), box(w - .2, .2, d * .78, mat("#d8cbb0"), 0, .4, 0), box(w * .55, .08, d * .8, mat("#2c7f86"), w * .14, .53, 0), box(.36, .14, d * .55, mat("#f3e9d2"), -w / 2 + .34, .56, 0)); },
  marktstand(g, w, h, d, r) {
    g.add(box(w - .3, .85, d * .45, mat("#7d5234"), 0, .42, .2)); for (const x of [-w / 2 + .15, w / 2 - .15]) for (const z of [-d / 2 + .15, d / 2 - .15]) g.add(tube(.05, h, mat("#5a3a26"), x, h / 2, z));
    for (let i = 0; i < 6; i++) { const s = box(w / 6, .06, d + .3, mat(i % 2 ? "#e6d6b4" : "#b4472b"), -w / 2 + (i + .5) * w / 6, h + .08, .1); s.rotation.x = .16; g.add(s); }
    for (let i = 0; i < 9; i++) g.add(mesh(new T.SphereGeometry(.11 + r() * .05, 12, 10), mat(["#d9822b", "#8a5ac2", "#74a83a", "#c43c3c"][i % 4], { rough: .5 }), -w / 2 + .45 + i * (w - .9) / 8, .95, .1 + r() * .3));
    g.add(mesh(new T.SphereGeometry(.12, 12, 10), mat("#ffd890", { glow: 2.5 }), 0, h - .3, .4, false));
  },
  saeule(g, w, h) { textures(); g.add(box(.7, h, .7, mat("#8a8078"), 0, h / 2, 0), box(.86, .24, .86, mat("#6d645e"), 0, .12, 0), box(.86, .24, .86, mat("#6d645e"), 0, h - .12, 0), box(.72, .26, .72, mat("#ffffff", { map: hazardMap }), 0, .9, 0)); },
  felsen(g, w, h, d, r) { for (let i = 0; i < 4; i++) { const s = .38 + r() * .4, m = mesh(new T.IcosahedronGeometry(s, 1), mat(["#a8734a", "#8f5f3e", "#b98458"][i % 3], { rough: 1, metal: 0 }), -w / 2 + .4 + i * (w - .8) / 3, s * .55, (r() - .5) * .3); m.scale.y = .9 + r() * h * .6; m.rotation.y = r() * 6; m.material.flatShading = true; g.add(m); } },
  kaktus(g, w, h) { const m = mat("#5b8a4a", { rough: .9, metal: 0 }); const c = (r, l, x, y, z = 0) => mesh(new T.CapsuleGeometry(r, l, 6, 12), m, x, y, z); g.add(c(.17, h - .5, 0, h / 2)); const arm = c(.1, .4, .34, h * .62); g.add(arm); const a2 = c(.09, .16, .2, h * .45); a2.rotation.z = Math.PI / 2; g.add(a2, c(.09, .3, -.3, h * .72), mesh(new T.SphereGeometry(.1, 10, 8), mat("#ff7a9a", { glow: .8 }), 0, h + .02, 0)); },
  gleiter(g, w, h, d, r, [a, b]) {
    const shell = mat(["#b4472b", "#2c7f86", "#c99a3c"][Math.floor(r() * 3)], { metal: .45, rough: .35 }), body = mesh(new T.CapsuleGeometry(.5, w - 1.3, 8, 20), shell, 0, .62, 0);
    body.rotation.z = Math.PI / 2; body.scale.set(.62, 1, 1.15); g.add(body); const glass = mesh(new T.SphereGeometry(.45, 20, 14), mat("#8adfe6", { clear: .45, rough: .1 }), .25, .82, 0); glass.scale.set(1.2, .8, .85); g.add(glass);
    for (const z of [-.72, .72]) { const e = tube(.2, 1, mat("#4a525b", { metal: .7, rough: .3 }), -w * .28, .62, z, .24); e.rotation.z = Math.PI / 2; g.add(e, (() => { const f = tube(.17, .05, mat(a, { glow: 3 }), -w * .28 - .52, .62, z); f.rotation.z = Math.PI / 2; return f; })()); g.add(box(.5, .06, .3, shell, -w * .2, .62, z * .7)); }
    g.add(box(w * .5, .03, .5, mat(b, { glow: 1.4 }), 0, .22, 0, false)); g.userData.float = true;
  },
  kaefig(g, w, h, d, r, [a]) { g.add(box(w - .1, .1, d - .1, mat("#3a3f47", { metal: .6 }), 0, .05, 0), box(w - .1, .1, d - .1, mat("#3a3f47", { metal: .6 }), 0, h, 0)); for (let i = 0; i < 9; i++) for (const [x, z] of [[-w / 2 + .1 + i * (w - .2) / 8, d / 2 - .1], [-w / 2 + .1 + i * (w - .2) / 8, -d / 2 + .1], [-w / 2 + .1, -d / 2 + .1 + i * (d - .2) / 8], [w / 2 - .1, -d / 2 + .1 + i * (d - .2) / 8]]) g.add(tube(.03, h, mat("#9aa3a8", { metal: .8, rough: .3 }), x, h / 2, z, .03, 8)); g.add(box(.2, .2, .08, mat(a, { glow: 2 }), .5, h / 2, d / 2 - .05, false)); },
  holotisch(g, w, h, d, r, [, b]) { g.add(tube(.5, h, mat("#39424c", { metal: .5 }), 0, h / 2, 0, .8, 8), tube(.86, .08, mat("#556270", { metal: .5 }), 0, h, 0, .86, 8), tube(.68, .02, mat(b, { glow: 1.6 }), 0, h + .05, 0, .68, 32)); const planet = mesh(new T.IcosahedronGeometry(.32, 2), new T.MeshBasicMaterial({ color: b, wireframe: true, transparent: true, opacity: .55 }), 0, h + .62, 0, false); planet.name = "spin"; const ring = mesh(new T.TorusGeometry(.5, .012, 6, 48), mat(b, { glow: 2 }), 0, h + .62, 0, false); ring.rotation.x = 1.3; g.add(planet, ring); },
  lampe(g, w, h, d, r, [a]) { g.add(tube(.2, .06, mat("#3a3f47", { metal: .6 }), 0, .03, 0), tube(.035, h, mat("#6b7480", { metal: .7 }), 0, h / 2, 0), mesh(new T.SphereGeometry(.17, 16, 12), mat(a, { glow: 3 }), 0, h, 0, false)); },
};

export function buildBlock(block, lights) {
  const group = new T.Group(), turned = block.dreh === 90 || block.dreh === 270;
  const w = turned ? block.t : block.b, d = turned ? block.b : block.t;
  textures();
  (BUILD[block.typ] || BUILD.kiste)(group, w, block.h, d, random(block.id + block.typ + block.x + block.z), lights);
  group.position.set(block.x + block.b / 2, 0, block.z + block.t / 2);
  group.rotation.y = block.dreh * Math.PI / 180;
  return group;
}

export { box, tube };
