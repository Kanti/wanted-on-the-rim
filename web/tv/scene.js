// The 3D room with the paper figures.
import * as T from "/web/vendor/three/three.min.js";
import { parts, tall, WIDTH, HEIGHT, CENTER, NECK, ARM } from "/web/shared/figure.js";
import { mat, mesh, box, tube, canvasTexture, random } from "./kit.js";
import { buildBlock } from "./blocks.js";

const SCALE = 2.04 / HEIGHT;
// The figures have some light of their own. Thus the players can see them in a dark room.
const GLOW = .6;
const ZONE_COLORS = ["#5bb8bc", "#d6a04a", "#a98ac8", "#8fb37c", "#cc8296"];
// The look of a shot or a throw: kind and color. A weapon that is not in this list fires bolts.
const SHOTS = {
  betaeuber: ["blitz", "#7dff9a"], ionenkarabiner: ["blitz", "#a88aff"], praezisionsgewehr: ["strahl", "#8af4ff"], armbrust: ["pfeil", "#ffe08a"], harpune: ["leine", "#d5dde2"],
  plasmawerfer: ["kugel", "#b6ff5a"], granatwerfer: ["bogen", "#ff7a3a"], flammenwerfer: ["flamme", "#ff8a3a"], netzwerfer: ["netz", "#eaf4ff"], schallkanone: ["welle", "#8ae6ff"],
  wurfmesser: ["wurf", "#d5dde2"], bumerang: ["wurf", "#2fb8b4"],
};
const ease = (t) => t * t * (3 - 2 * t);

// Each style has a floor pattern, a wall pattern, colors and the behavior in the light.
const STYLES = {
  metall: { floor: "#4b5058", line: "#2b2f36", wall: "#59606b", trim: "#8a5a38", ground: "platten", walls: "paneele", rough: .5, metal: .35 },
  weiss: { floor: "#606b6e", line: "#434f53", wall: "#6f7b7d", trim: "#2f8f92", ground: "platten", walls: "paneele", rough: .6, metal: .05 },
  rost: { floor: "#5a463c", line: "#2f221e", wall: "#75503c", trim: "#c9862c", ground: "platten", walls: "paneele", rough: .75, metal: .3 },
  beton: { floor: "#5f5a58", line: "#443f3e", wall: "#6b6461", trim: "#3f6a70", ground: "platten", walls: "paneele", rough: .9, metal: .05 },
  edel: { floor: "#4a2f3c", line: "#c9993f", wall: "#5c2f42", trim: "#d3a24a", ground: "karo", walls: "tapete", rough: .55, metal: .05 },
  holz: { floor: "#7a5236", line: "#4a2f20", wall: "#6b4a38", trim: "#3f2a20", ground: "dielen", walls: "tapete", rough: .7, metal: 0 },
  stein: { floor: "#57525c", line: "#3b3742", wall: "#5b5560", trim: "#4a4550", ground: "natur", walls: "fels", rough: 1, metal: 0 },
  sand: { floor: "#b98a58", line: "#9c7146", wall: "#a87a50", trim: "#7d5234", ground: "wellen", walls: "fels", rough: 1, metal: 0 },
  eis: { floor: "#7f9cad", line: "#6a8da0", wall: "#7f9fb2", trim: "#6a98b0", ground: "wellen", walls: "fels", rough: .55, metal: 0 },
  dschungel: { floor: "#4a5a38", line: "#32422c", wall: "#5a6b58", trim: "#39503a", ground: "natur", walls: "paneele", rough: 1, metal: 0 },
};

function floorTexture(style, r) {
  return canvasTexture(512, 512, (c, w, h) => {
    c.fillStyle = style.floor; c.fillRect(0, 0, w, h); const kind = style.ground;
    if (kind === "karo") { c.fillStyle = "#38222e"; for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) if ((i + k) % 2) c.fillRect(i * 128, k * 128, 128, 128); c.strokeStyle = style.line; c.lineWidth = 3; for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * 128, 0); c.lineTo(i * 128, h); c.moveTo(0, i * 128); c.lineTo(w, i * 128); c.stroke(); } }
    if (kind === "dielen") for (let y = 0, i = 0; y < h; y += 64, i++) { c.fillStyle = `rgba(${i % 2 ? "255,225,180" : "30,12,5"},${.05 + r() * .08})`; c.fillRect(0, y, w, 64); c.strokeStyle = style.line; c.lineWidth = 4; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); const x = (i * 197) % w; c.moveTo(x, y); c.lineTo(x, y + 64); c.stroke(); c.lineWidth = 1.5; c.strokeStyle = "rgba(40,18,8,.3)"; for (let k = 0; k < 4; k++) { c.beginPath(); const v = y + 10 + k * 14; c.moveTo(0, v); c.bezierCurveTo(w * .3, v + r() * 10 - 5, w * .6, v - r() * 10 + 5, w, v); c.stroke(); } }
    for (let i = 0; i < 900; i++) { c.fillStyle = r() > .5 ? "rgba(255,240,210,.05)" : "rgba(10,5,20,.08)"; const s = 2 + r() * 26; c.fillRect(r() * w, r() * h, s, s * (.2 + r())); }
    if (kind === "platten") {
      c.strokeStyle = style.line; c.lineWidth = 5; for (let i = 0; i <= 2; i++) { c.beginPath(); c.moveTo(i * 256, 0); c.lineTo(i * 256, h); c.moveTo(0, i * 256); c.lineTo(w, i * 256); c.stroke(); }
      c.fillStyle = style.line; for (const x of [20, 236, 276, 492]) for (const y of [20, 236, 276, 492]) { c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill(); }
      c.strokeStyle = "rgba(20,10,10,.25)"; c.lineWidth = 2; for (let i = 0; i < 40; i++) { const x = r() * w, y = r() * h; c.beginPath(); c.moveTo(x, y); c.lineTo(x + r() * 60 - 30, y + r() * 24 - 12); c.stroke(); }
    }
    if (kind === "wellen") { c.strokeStyle = style.line; c.globalAlpha = .45; c.lineWidth = 4; for (let y = 0; y < h; y += 26) { c.beginPath(); for (let x = 0; x <= w; x += 16) c.lineTo(x, y + Math.sin(x / 40 + y) * 7); c.stroke(); } c.globalAlpha = 1; }
    if (kind === "natur") for (let i = 0; i < 160; i++) { const x = r() * w, y = r() * h, s = 5 + r() * 20; c.fillStyle = r() > .5 ? style.line : "rgba(255,245,200,.08)"; c.globalAlpha = .5; c.beginPath(); c.ellipse(x, y, s, s * .6, r() * 3, 0, 7); c.fill(); c.globalAlpha = 1; }
  }, [1, 1]);
}

function wallTexture(style, r) {
  return canvasTexture(1024, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#2a2730"); g.addColorStop(.35, style.wall); g.addColorStop(1, style.wall); c.fillStyle = g; c.fillRect(0, 0, w, h);
    if (style.walls === "fels") {
      for (let i = 0; i < 190; i++) { const x = r() * w, y = r() * h, s = 24 + r() * 74; c.fillStyle = r() > .55 ? "rgba(255,240,215,.07)" : "rgba(15,8,22,.16)"; c.beginPath(); for (let k = 0; k < 6; k++) { const t = k * 1.05 + r() * .5; c.lineTo(x + Math.cos(t) * s, y + Math.sin(t) * s * .6); } c.closePath(); c.fill(); }
      c.strokeStyle = "rgba(15,8,22,.4)"; c.lineWidth = 4; for (let i = 0; i < 12; i++) { let x = r() * w, y = r() * h * .6; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 5; k++) c.lineTo(x += r() * 50 - 25, y += 20 + r() * 34); c.stroke(); } return;
    }
    if (style.walls === "tapete") {
      c.fillStyle = "rgba(255,225,170,.07)"; for (let x = 0; x < w; x += 64) for (let y = 30; y < 330; y += 64) { const o = (y / 64 | 0) % 2 * 32; c.beginPath(); c.moveTo(x + o + 32, y); c.lineTo(x + o + 46, y + 24); c.lineTo(x + o + 32, y + 48); c.lineTo(x + o + 18, y + 24); c.fill(); }
      c.fillStyle = "rgba(20,8,10,.42)"; c.fillRect(0, 344, w, h); c.strokeStyle = style.trim; c.lineWidth = 7; c.beginPath(); c.moveTo(0, 344); c.lineTo(w, 344); c.moveTo(0, 498); c.lineTo(w, 498); c.stroke(); c.lineWidth = 3; for (let x = 16; x < w; x += 128) c.strokeRect(x, 366, 96, 112); return;
    }
    c.strokeStyle = "rgba(15,10,20,.5)"; c.lineWidth = 6; for (let x = 0; x <= w; x += 128) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); } c.beginPath(); c.moveTo(0, 330); c.lineTo(w, 330); c.stroke();
    c.fillStyle = style.trim; c.fillRect(0, 344, w, 26); c.fillStyle = "rgba(255,240,210,.08)"; for (let x = 0; x < w; x += 128) c.fillRect(x + 8, 10, 6, h);
    const dirt = style === STYLES.weiss ? .1 : style === STYLES.rost ? .5 : .32;
    for (let i = 0; i < 34; i++) { const x = r() * w, y = r() * 300, l = 40 + r() * 120, d = c.createLinearGradient(0, y, 0, y + l); d.addColorStop(0, `rgba(60,25,12,${dirt})`); d.addColorStop(1, "rgba(60,25,12,0)"); c.fillStyle = d; c.fillRect(x, y, 3 + r() * 8, l); }
    c.strokeStyle = "#2b2f36"; c.lineWidth = 14; c.beginPath(); c.moveTo(0, 60); c.lineTo(w, 60); c.moveTo(0, 88); c.lineTo(w, 88); c.stroke();
  }, [1, 1]);
}

/** Old saved rooms have no scenery. */
const scenery = (room) => room.kulisse || (room.ort === "wuestenlager" ? "wueste" : "stadt");
const HORIZON = { wueste: "#c2603f", eis: "#7a8fc0", wald: "#5a7a5a", meer: "#4a6a8a" };
const LAYERS = { eis: ["#7f9cc4", "#5c78a4", "#3e5682"], wald: ["#34503f", "#253d33", "#172a26"], meer: ["#2f4a6a", "#223a58", "#172a44"] };

function skyTexture(room, r) {
  const [a, b] = room.licht, kind = scenery(room);
  return canvasTexture(1600, 800, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h * .8); g.addColorStop(0, "#130f26"); g.addColorStop(.5, kind === "eis" ? "#2a3560" : kind === "wald" ? "#24383f" : "#3c2347"); g.addColorStop(.85, HORIZON[kind] || "#6a3550"); g.addColorStop(1, a); c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(255,245,225,${r() * .8})`; const s = r() * 2.4 + .6; c.fillRect(r() * w, r() * h * .5, s, s); }
    if (kind === "eis") for (let i = 0; i < 3; i++) { const l = c.createLinearGradient(0, 60, 0, 330); l.addColorStop(0, "rgba(90,255,190,0)"); l.addColorStop(.6, i % 2 ? "rgba(150,120,255,.22)" : "rgba(90,255,190,.25)"); l.addColorStop(1, "rgba(90,255,190,0)"); c.fillStyle = l; c.beginPath(); for (let x = 0; x <= w; x += 20) c.lineTo(x, 110 + i * 40 + Math.sin(x / 130 + i * 2) * 46); for (let x = w; x >= 0; x -= 20) c.lineTo(x, 270 + i * 34 + Math.sin(x / 150 + i) * 40); c.fill(); }
    const moon = (x, y, s, color) => { const m = c.createRadialGradient(x - s * .3, y - s * .3, s * .1, x, y, s); m.addColorStop(0, "#fff3da"); m.addColorStop(.5, color); m.addColorStop(1, "#3a2340"); c.fillStyle = m; c.beginPath(); c.arc(x, y, s, 0, 7); c.fill(); };
    const big = w * (.62 + r() * .2); moon(big, 190, 60 + r() * 60, "#e0a070"); moon(w * (.2 + r() * .15), 130, 38, b);
    if (r() > .4) { c.save(); c.translate(big, 190); c.rotate(-.35); c.strokeStyle = "rgba(255,225,180,.45)"; c.lineWidth = 7; c.beginPath(); c.ellipse(0, 0, 170, 26, 0, 0, 7); c.stroke(); c.restore(); }
    const colors = LAYERS[kind] || ["#4a2b4a", "#33203c", "#1f1629"], dune = (layer, base) => { c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 20) c.lineTo(x, base - Math.sin(x / 190 + layer * 2 + r() * .04) * 46 - Math.max(0, Math.sin(x / 77 + layer)) * 30); c.lineTo(w, h); c.fill(); };
    for (let layer = 0; layer < 3; layer++) {
      c.fillStyle = colors[layer]; const base = h * (.6 + layer * .06);
      if (kind === "wueste") dune(layer, base);
      else if (kind === "eis") { c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 60 + r() * 50) c.lineTo(x, base - (r() > .5 ? 60 + r() * 150 : r() * 30) + layer * 24); c.lineTo(w, h); c.fill(); }
      else if (kind === "wald") for (let x = -30; x < w; x += 26 + r() * 40) { const t = base - 60 - r() * 170, s = 40 + r() * 60; c.fillRect(x + s / 2 - 7, t, 14, h); for (let k = 0; k < 4; k++) { c.beginPath(); c.ellipse(x + s / 2 + (r() - .5) * s, t + (r() - .3) * 60, s * .7, s * .42, 0, 0, 7); c.fill(); } }
      else if (kind === "meer") { c.fillRect(0, base + 30, w, h); c.strokeStyle = "rgba(200,235,255,.22)"; c.lineWidth = 3; for (let i = 0; i < 46; i++) { const x = r() * w, y = base + 40 + r() * 60; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 20 + r() * 60, y); c.stroke(); } c.fillStyle = colors[layer]; }
      else for (let x = -40; x < w;) {
        const bw = 50 + r() * 110, bh = 60 + r() * 210 - layer * 24; c.fillStyle = colors[layer]; c.fillRect(x, base - bh, bw, h);
        if (r() > .6) { c.beginPath(); c.arc(x + bw / 2, base - bh, bw / 2, Math.PI, 0); c.fill(); }
        for (let k = 0; k < bh * bw / 900; k++) if (r() > .45) { c.fillStyle = r() > .5 ? a : b; c.globalAlpha = .3 + r() * .6; c.fillRect(x + 6 + r() * (bw - 14), base - bh + 10 + r() * (bh - 14), 5, 7); c.globalAlpha = 1; }
        x += bw + r() * 18;
      }
    }
  });
}

/** Put large objects behind an open place. */
function backdrop(g, room, r) {
  const kind = scenery(room), w = room.breite, [a, b] = room.licht, any = (list) => list[Math.floor(r() * list.length)];
  if (kind === "stadt" || kind === "hafen") for (let x = -5; x < w + 5;) {
    if (kind === "hafen" && r() > .5) { const m = mat(any(["#8a4a3a", "#3f6068", "#7a6a4a", "#5a5f7a"]), { metal: .4, rough: .6 }), l = 4 + r() * 2.4; const hull = mesh(new T.CapsuleGeometry(1.05, l - 2.1, 8, 20), m, x + l / 2, 1.5, -2.6); hull.rotation.z = Math.PI / 2; hull.scale.set(.85, 1, .9); g.add(hull, box(1.3, .8, 1.2, m, x + l * .68, 2.6, -2.6), box(.9, .3, 1.25, mat(b, { glow: .9 }), x + l * .72, 2.66, -2.58, false), box(l * .5, .08, .1, mat(a, { glow: 1.4 }), x + l * .4, 1.5, -1.64, false)); for (const k of [.25, .75]) g.add(tube(.09, 1, mat("#3a3f47", { metal: .6 }), x + l * k, .45, -2.2)); x += l + .4; continue; }
    const bw = 2.5 + r() * 2.5, bh = 2.2 + r() * 2.6; g.add(box(bw, bh, 2, mat(any(room.stil === "sand" ? ["#a87a50", "#94683f", "#b88a60"] : ["#57505a", "#4a4650", "#645a5a"]), { rough: .95 }), x + bw / 2, bh / 2, -1.3 - r() * .4));
    if (room.stil === "sand" && r() > .5) g.add(mesh(new T.SphereGeometry(bw * .32, 18, 12), mat("#b88a60", { rough: .95 }), x + bw / 2, bh, -1.4));
    for (let k = 0; k < bw - 1; k++) if (r() > .35) g.add(box(.4, .55, .05, mat(r() > .5 ? a : b, { glow: r() > .4 ? 1.1 : .25 }), x + .7 + k, bh * .68, -.27, false)); x += bw + .1;
  }
  else if (kind === "wueste" || kind === "eis") for (let i = 0; i < 14; i++) { const s = .5 + r() * 1.6, m = mesh(new T.IcosahedronGeometry(s, 1), mat(kind === "eis" ? any(["#8fb0c2", "#7698ad"]) : "#96643f", { rough: kind === "eis" ? .5 : 1, metal: 0 }), -6 + r() * (w + 12), s * .3, -1.5 - r() * 6); m.scale.y = kind === "eis" ? 1.7 : 1.3; g.add(m); }
  else if (kind === "wald") for (let i = 0; i < 17; i++) { const x = -6 + (i + r()) * (w + 12) / 17, z = -1.2 - r() * 4, h = 3 + r() * 3; g.add(tube(.16, h, mat("#3f3028", { rough: 1, metal: 0 }), x, h / 2, z, .34)); for (let k = 0; k < 3; k++) { const s = .7 + r() * .6, m = mesh(new T.IcosahedronGeometry(s, 1), mat(any(["#33523a", "#3f6640", "#28453a"]), { rough: 1, metal: 0 }), x + r() - .5, h - .3 + r() * .6, z + r() * .5); m.scale.y = .7; g.add(m); } }
  else if (kind === "meer") { const sea = mesh(new T.PlaneGeometry(80, 24), mat("#1d4a66", { rough: .18, metal: .5 }), w / 2, -.5, -12.6, false); sea.rotation.x = -Math.PI / 2; g.add(sea); for (let x = .4; x < w; x += 1.6) g.add(tube(.035, 1.05, mat("#d99a2b"), x, .52, .04)); for (const y of [.55, 1.03]) { const rail = tube(.03, w, mat("#d99a2b"), w / 2, y, .04); rail.rotation.z = Math.PI / 2; g.add(rail); } }
}

// Weather: number of particles, color, size, speed down, speed to the side.
const WEATHER = { schnee: [420, "#ffffff", .055, .9, .5], regen: [520, "#a8cfe8", .045, 9, .8], staub: [260, "#ffd8a0", .045, .1, 2.4], sporen: [220, "#d8ff9a", .05, -.22, .25] };

function sign(text, color) {
  const w = 128 + text.length * 74, t = canvasTexture(w, 192, (c) => {
    c.clearRect(0, 0, w, 192); c.font = "900 128px 'Big Shoulders Display', sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.lineWidth = 9; c.strokeStyle = color; c.shadowColor = color; c.shadowBlur = 26; c.strokeText(text, w / 2, 100); c.strokeText(text, w / 2, 100); c.shadowBlur = 0; c.lineWidth = 3; c.strokeStyle = "#fff"; c.strokeText(text, w / 2, 100);
  });
  const m = new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false });
  return mesh(new T.PlaneGeometry(w / 130, 192 / 130), m, 0, 0, 0, false);
}

class Paper {
  constructor(data) {
    this.id = data.id; this.data = data; this.key = JSON.stringify([data.aussehen, data.waffe]);
    this.group = new T.Group(); this.tilt = new T.Group(); this.flip = new T.Group(); this.fall = new T.Group();
    this.group.add(this.tilt); this.tilt.add(this.fall); this.fall.add(this.flip);
    this.seed = Math.random() * 10; this.face = data.art === "npc" ? -1 : 1; this.turn = this.face; this.lie = data.liegt ? 1 : 0; this.aim = 0; this.hurt = 0; this.talk = 0; this.jump = 1; this.from = this.to = null;
    const shadow = mesh(new T.CircleGeometry(.4, 24), new T.MeshBasicMaterial({ color: "#000", transparent: true, opacity: .35, depthWrite: false }), 0, .012, 0, false); shadow.rotation.x = -Math.PI / 2; this.group.add(shadow);
    this.ring = mesh(new T.RingGeometry(.44, .54, 40), new T.MeshBasicMaterial({ color: "#ffb03a", transparent: true, opacity: .9, depthWrite: false, toneMapped: false }), 0, .02, 0, false); this.ring.rotation.x = -Math.PI / 2; this.ring.visible = false; this.group.add(this.ring);
    this.build();
  }

  build() {
    this.flip.clear(); this.size = tall(this.data.aussehen);
    const layers = parts(this.data.aussehen, this.data.waffe, 1.5), make = (canvas, pivot, z) => {
      const t = new T.CanvasTexture(canvas); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
      const m = new T.MeshStandardMaterial({ map: t, alphaTest: .5, side: T.DoubleSide, color: "#8d8782", roughness: 1, metalness: 0, emissive: "#ffffff", emissiveMap: t, emissiveIntensity: GLOW });
      const joint = new T.Group(), plane = new T.Mesh(new T.PlaneGeometry(WIDTH * SCALE, HEIGHT * SCALE), m); plane.castShadow = true;
      const px = (pivot[0] - CENTER) * SCALE, py = (HEIGHT - 8 - pivot[1]) * SCALE;
      joint.position.set(px, py, z); plane.position.set((WIDTH / 2 - CENTER) * SCALE - px, (HEIGHT / 2 - 8) * SCALE - py, 0); joint.add(plane); joint.userData.plane = plane; this.flip.add(joint); return joint;
    };
    this.body = make(layers.body, [CENTER, HEIGHT - 8], 0); this.head = make(layers.head, NECK, .02); this.arm = make(layers.arm, ARM, .045);
  }

  update(data) {
    const key = JSON.stringify([data.aussehen, data.waffe]);
    this.data = data;
    if (key !== this.key) { this.key = key; this.build(); }
    if (data.platz) {
      const goal = new T.Vector3(data.platz[0] + .5, 0, data.platz[1] + .5);
      if (!this.to) { this.group.position.copy(goal); this.to = goal; } else if (goal.distanceTo(this.to) > .05) { this.from = this.group.position.clone(); this.to = goal; this.jump = 0; this.turn = goal.x > this.from.x ? 1 : -1; }
    }
  }

  frame(time, dt, camera) {
    const t = time + this.seed, d = this.data;
    if (this.jump < 1 && this.from) {
      const length = Math.max(1, this.from.distanceTo(this.to)); this.jump = Math.min(1, this.jump + dt * 3.4 / length); const p = ease(this.jump);
      this.group.position.lerpVectors(this.from, this.to, p); this.group.position.y = Math.abs(Math.sin(p * length * Math.PI)) * .16; this.fall.rotation.z = Math.sin(p * length * Math.PI) * .07;
    } else { this.group.position.y = 0; this.fall.rotation.z = 0; }
    this.face += (this.turn - this.face) * Math.min(1, dt * 9); this.flip.scale.set(this.size * (Math.abs(this.face) < .08 ? .08 : this.face), this.size, 1);
    this.lie += ((d.liegt ? 1 : 0) - this.lie) * Math.min(1, dt * 5); this.fall.rotation.z += this.lie * 1.5 * Math.sign(this.turn || 1); this.fall.position.y = this.lie * .16;
    this.talk = Math.max(0, this.talk - dt * 2); this.aim = Math.max(0, this.aim - dt * 1.4); this.hurt = Math.max(0, this.hurt - dt * 2);
    const breath = Math.sin(t * 1.9) * (1 - this.lie); this.body.scale.y = 1 + breath * .008; this.head.position.y = (HEIGHT - 8 - NECK[1]) * SCALE + breath * .011 + Math.abs(Math.sin(time * 13)) * .02 * this.talk; this.head.rotation.z = Math.sin(t * .8) * .035 + Math.sin(time * 9) * .05 * this.talk;
    this.arm.rotation.z = -.5 + Math.sin(t * 1.3) * .03 + Math.min(1, this.aim * 2) * .62 + (d.feind ? .28 : 0) + Math.sin(time * 7) * .08 * this.talk;
    this.flip.position.x = Math.sin(time * 60) * .05 * this.hurt;
    for (const j of [this.body, this.head, this.arm]) { const m = j.userData.plane.material; m.emissiveIntensity = GLOW + this.hurt * 1.4 - (d.tot ? .25 : 0); }
    // Lean back when the camera is above, so that the faces stay visible.
    const height = Math.atan2(camera.position.y - 1, camera.position.z - this.group.position.z); this.tilt.rotation.x = -Math.min(.8, Math.max(0, height - .25)) * .85;
    this.ring.scale.setScalar(1 + Math.sin(time * 4) * .05);
  }

  point(height = 1.1) { return this.group.position.clone().add(new T.Vector3(0, height * (this.data.liegt ? 1 : this.size), .1)); }
  dispose() { this.flip.traverse((o) => { if (o.material) { o.material.map?.dispose(); o.material.dispose(); o.geometry.dispose(); } }); }
}

/** The last step of each picture: less color, more contrast, and dark corners. */
function graded(pass) {
  const m = pass.material, grade = "float grey = dot(gl_FragColor.rgb, vec3(.3, .59, .11)); gl_FragColor.rgb = (mix(vec3(grey), gl_FragColor.rgb, .8) - .5) * 1.1 + .5; gl_FragColor.rgb *= 1. - .5 * smoothstep(.45, .95, length(vUv - .5) * 1.25);";
  m.fragmentShader = m.fragmentShader.replace(/}\s*$/, `${grade}}`); return pass;
}

export class Scene {
  constructor(canvas, labels) {
    this.canvas = canvas; this.labels = labels; this.figures = new Map(); this.tags = new Map(); this.effects = []; this.quality = 2; this.slow = 0; this.fight = 0; this.shake = 0;
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.toneMapping = T.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1; this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.scene = new T.Scene(); this.camera = new T.PerspectiveCamera(36, 16 / 9, .1, 200); this.look = new T.Vector3(6, 1, 3); this.focus = 0;
    this.composer = new T.EffectComposer(this.renderer); this.composer.addPass(new T.RenderPass(this.scene, this.camera)); this.bloom = new T.UnrealBloomPass(new T.Vector2(640, 360), .55, .6, .82); this.composer.addPass(this.bloom); this.composer.addPass(graded(new T.OutputPass()));
    this.flashes = [1, 2, 3].map(() => { const light = new T.PointLight("#ffffff", 0, 5, 1.5); this.scene.add(light); return light; });
    this.last = performance.now(); this.time = 0;
    addEventListener("resize", () => this.resize()); this.resize();
    const loop = () => { requestAnimationFrame(loop); this.frame(); }; loop();
  }

  setQuality(level) {
    this.quality = level; this.renderer.shadowMap.enabled = level > 1; this.resize();
    this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  }

  resize() {
    const w = innerWidth, h = innerHeight, ratio = [.6, 1, Math.min(devicePixelRatio, 1.5)][this.quality];
    this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false); this.composer.setPixelRatio(ratio); this.composer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  build(room) {
    const old = this.world; if (old) { this.scene.remove(old); old.traverse((o) => o.geometry?.dispose()); }
    for (const f of this.figures.values()) { this.scene.remove(f.group); f.dispose(); } this.figures.clear(); for (const t of this.tags.values()) t.remove(); this.tags.clear();
    this.room = room; const g = this.world = new T.Group(), w = room.breite, d = room.tiefe, r = random(room.id), style = STYLES[room.stil] || STYLES.metall, [a, b] = room.licht; this.scene.add(g);
    const dark = room.aussen ? "#2a1a34" : "#0e0b12"; this.scene.background = new T.Color(dark); this.scene.fog = new T.FogExp2(dark, room.wetter ? .022 : room.aussen ? .012 : .02);
    const floor = floorTexture(style, r), out = room.aussen ? 30 : 0; floor.wrapS = floor.wrapT = T.RepeatWrapping; floor.repeat.set((w + out) / 2, (d + out + 4) / 2);
    const ground = mesh(new T.PlaneGeometry(w + out, d + out + 4), new T.MeshStandardMaterial({ map: floor, roughness: style.rough, metalness: style.metal }), w / 2, 0, d / 2 + (room.aussen ? 0 : 2), false); ground.rotation.x = -Math.PI / 2; g.add(ground);
    const signX = room.tueren[0].x < w / 2 ? w * .72 : w * .28, wild = ["wueste", "eis", "wald"].includes(room.kulisse);
    const wallMat = (length) => { const t = wallTexture(style, r); t.wrapS = T.RepeatWrapping; t.repeat.set(length / 8, 1); return new T.MeshStandardMaterial({ map: t, roughness: .85, metalness: .1 }); };
    if (!room.aussen) {
      const H = 4.2; g.add(mesh(new T.PlaneGeometry(w, H), wallMat(w), w / 2, H / 2, 0, false));
      for (const s of [0, 1]) { const m = mesh(new T.PlaneGeometry(d + 4, H), wallMat(d + 4), s * w, H / 2, d / 2 + 2, false); m.rotation.y = s ? -Math.PI / 2 : Math.PI / 2; g.add(m); }
      if (style.walls === "fels") for (let i = 0; i < w * 2.2; i++) { const l = .4 + r() * 1.1, m = mesh(new T.ConeGeometry(.12 + r() * .2, l, 6), mat(["#4a4652", "#57525f", "#3f3b47"][i % 3], { rough: 1, metal: 0 }), r() * w, H - l / 2, .15 + r() * r() * 2.4); m.rotation.x = Math.PI; g.add(m); }
      else {
        g.add(box(w, .06, .06, mat(a, { glow: 1.6 }), w / 2, 3.1, .05, false), box(.06, .06, d, mat(b, { glow: 1.2 }), .05, 3.1, d / 2, false), box(.06, .06, d, mat(b, { glow: 1.2 }), w - .05, 3.1, d / 2, false));
        if (style.walls === "tapete") {
          g.add(box(w, .34, .22, mat(style.trim, { rough: .5 }), w / 2, 3.86, .11), box(w, .12, .34, mat(style.trim, { rough: .5 }), w / 2, 3.62, .17));
          const y = 3.5, z = d * .42, lamp = mesh(new T.TorusGeometry(.62, .035, 8, 40), mat("#d3a24a", { metal: .7, rough: .3 }), w / 2, y, z); lamp.rotation.x = Math.PI / 2; g.add(lamp, tube(.015, 1.2, mat("#d3a24a"), w / 2, y + .6, z)); for (let i = 0; i < 8; i++) { const t = i / 8 * 6.283; g.add(mesh(new T.SphereGeometry(.07, 10, 8), mat("#ffe0a8", { glow: 2.6 }), w / 2 + Math.cos(t) * .62, y + .08, z + Math.sin(t) * .62, false)); }
        } else for (let i = 0; i < 3; i++) { const p = tube(.09, w, mat(room.stil === "weiss" ? "#8a979c" : "#7a4a34", { metal: .6, rough: .4 }), w / 2, 3.5 + i * .24, .18 + i * .1); p.rotation.z = Math.PI / 2; g.add(p); }
      }
      if (style.walls !== "fels") for (let x = 2.4; x < w - 1; x += 3.2) { if (Math.abs(x - room.tueren[0].x - .5) < 1.6 || (room.schild && Math.abs(x - signX) < 2.2) || r() > .75) continue; const glass = mesh(new T.PlaneGeometry(1.7, .9), new T.MeshBasicMaterial({ map: skyTexture({ licht: room.licht, kulisse: "stadt" }, r) }), x, 2.35, .02, false); g.add(glass, box(1.9, .1, .12, mat("#3a3f47", { metal: .6 }), x, 2.85, .04), box(1.9, .1, .12, mat("#3a3f47", { metal: .6 }), x, 1.85, .04), box(.1, 1, .12, mat("#3a3f47", { metal: .6 }), x - .9, 2.35, .04), box(.1, 1, .12, mat("#3a3f47", { metal: .6 }), x + .9, 2.35, .04)); }
    } else { g.add(mesh(new T.PlaneGeometry(70, 35), new T.MeshBasicMaterial({ map: skyTexture(room, r), fog: false, toneMapped: false }), w / 2, 8.5, -16, false)); backdrop(g, room, r); }
    for (const door of room.tueren) g.add(wild ? this.path(door, room, a) : this.door(door, room, a, b));
    let lamps = 0; for (const block of room.bloecke) { const m = buildBlock(block, room.licht, room.stil); g.add(m); const [color, y, power] = m.userData.light || []; if (color && lamps++ < 3) { const l = new T.PointLight(color, power, 6, 1.6); l.position.set(m.position.x, y, m.position.z + .3); g.add(l); } }
    if (room.schild) { const s = sign(room.schild, b); s.position.set(signX, room.aussen ? 3.3 : 2.62, room.aussen ? .1 : .24); s.scale.setScalar(.72); if (wild) g.add(tube(.05, 3, mat("#5b4030"), signX - .9, 1.5, .02), tube(.05, 3, mat("#5b4030"), signX + .9, 1.5, .02)); this.neon = s; g.add(s); } else this.neon = null;
    g.add(new T.HemisphereLight(room.aussen ? "#a98ad0" : "#8a90b0", "#4a3428", room.aussen ? .95 : .7));
    const sun = new T.DirectionalLight(room.aussen ? "#ffd2a0" : "#ffe8cc", room.aussen ? 1.8 : 1.2); sun.position.set(w * .2, 9, d + 5); sun.target.position.set(w / 2, 0, d / 2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -w, right: w, top: 10, bottom: -10, far: 40 }); sun.shadow.bias = -.0008; sun.shadow.normalBias = .03; g.add(sun, sun.target);
    for (const [color, x, z] of [[a, w * .2, 1.6], [b, w * .82, d * .55]]) { const l = new T.PointLight(color, 34, 14, 1.5); l.position.set(x, 2.9, z); g.add(l); }
    this.alarm = new T.PointLight("#ff2a1a", 0, 26, 1.1); this.alarm.position.set(w / 2, 3.6, d / 2); g.add(this.alarm);
    const dust = new T.BufferGeometry(), p = new Float32Array(420); for (let i = 0; i < 420; i += 3) { p[i] = r() * w; p[i + 1] = r() * 3.6; p[i + 2] = r() * d; } dust.setAttribute("position", new T.BufferAttribute(p, 3)); this.dust = new T.Points(dust, new T.PointsMaterial({ color: "#ffe2b8", size: .028, transparent: true, opacity: .5, depthWrite: false })); g.add(this.dust);
    this.weather = null; if (WEATHER[room.wetter]) { const [n, color, size] = WEATHER[room.wetter], points = new T.BufferGeometry(), q = new Float32Array(n * 3); for (let i = 0; i < n; i++) { q[i * 3] = -2 + r() * (w + 4); q[i * 3 + 1] = r() * 6; q[i * 3 + 2] = -1 + r() * (d + 3); } points.setAttribute("position", new T.BufferAttribute(q, 3)); this.weather = new T.Points(points, new T.PointsMaterial({ color, size, transparent: true, opacity: .75, depthWrite: false })); g.add(this.weather); }
    this.zones = new T.Group(); this.zoneTags = [];
    room.zonen.forEach((zone, i) => {
      const color = ZONE_COLORS[i % 5]; for (const [x, z] of zone.zellen) { const m = mesh(new T.PlaneGeometry(.94, .94), new T.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }), x + .5, .016, z + .5, false); m.rotation.x = -Math.PI / 2; this.zones.add(m); }
      const tag = document.createElement("div"); tag.className = "zone"; tag.style.setProperty("--c", color); tag.textContent = zone.name; if (zone.deckung) { const s = document.createElement("small"); s.textContent = "Deckung"; tag.append(s); } this.labels.append(tag); this.tags.set("z" + zone.id, tag);
      const front = Math.max(...zone.zellen.map((c) => c[1])); this.zoneTags.push([tag, new T.Vector3(zone.x + .5, 0, front + .9)]);
    }); g.add(this.zones);
    this.overview = this.time + 9; const [pos, look] = this.view(0); this.camera.position.copy(pos).add(new T.Vector3(0, 1.5, 3)); this.look.copy(look);
  }

  door(door, room, a, b) {
    const g = new T.Group(), frame = mat("#2f343b", { metal: .6, rough: .4 }), w = 1.15, h = 2.3;
    g.add(box(.16, h, .3, frame, -w / 2, h / 2, 0), box(.16, h, .3, frame, w / 2, h / 2, 0), box(w + .3, .2, .3, frame, 0, h, 0), box(w - .1, h - .1, .08, mat("#59443a", { metal: .3 }), 0, h / 2, -.06), box(.04, h - .2, .1, mat("#14110f"), 0, h / 2, -.02), box(w - .1, .05, .06, mat(b, { glow: 2.2 }), 0, h + .16, .14, false), box(.1, .16, .06, mat("#5affc0", { glow: 2 }), w / 2 + .2, 1.15, .1, false));
    if (door.seite === "hinten") g.position.set(door.x + .5, 0, .02); else { g.position.set(door.seite === "links" ? .02 : room.breite - .02, 0, door.z + .5); g.rotation.y = door.seite === "links" ? Math.PI / 2 : -Math.PI / 2; } return g;
  }

  /** In the wild, two torches show the way out. */
  path(door, room, a) {
    const g = new T.Group(), wood = mat("#5b4030", { rough: 1, metal: 0 }); for (const x of [-.6, .6]) g.add(tube(.045, 1.5, wood, x, .75, 0, .06), tube(.09, .14, mat("#2f343b", { metal: .5 }), x, 1.5, 0, .05), (() => { const f = mesh(new T.ConeGeometry(.09, .34, 10), mat("#ff9a3a", { glow: 2.6 }), x, 1.72, 0, false); f.name = "flamme"; return f; })());
    for (let i = 0; i < 4; i++) { const p = mesh(new T.CircleGeometry(.22, 10), new T.MeshBasicMaterial({ color: "#1c1210", transparent: true, opacity: .22, depthWrite: false }), i % 2 ? .16 : -.16, .014, -.7 + i * .42, false); p.rotation.x = -Math.PI / 2; p.scale.y = 1.5; g.add(p); }
    if (door.seite === "hinten") g.position.set(door.x + .5, 0, .1); else { g.position.set(door.seite === "links" ? .1 : room.breite - .1, 0, door.z + .5); g.rotation.y = door.seite === "links" ? Math.PI / 2 : -Math.PI / 2; } return g;
  }

  view(fight) {
    const { breite: w, tiefe: d } = this.room, half = Math.tan(this.camera.fov * Math.PI / 360) * this.camera.aspect;
    if (fight) { const far = Math.max((w / 2 + 1) / half, d * 1.25) + 1; return [new T.Vector3(w / 2, far * .8, d / 2 + far * .62), new T.Vector3(w / 2, 0, d / 2 + .5)]; }
    // Show the complete room at the start of a scene. After that, come nearer to the figures.
    const people = [...this.figures.values()].map((f) => f.to || f.group.position), near = Math.max(0, ...people.map((p) => p.z)); let left = 0, right = w;
    if (people.length && this.time > this.overview) { left = Math.max(0, Math.min(...people.map((p) => p.x)) - 2); right = Math.min(w, Math.max(...people.map((p) => p.x)) + 2); }
    const span = Math.min(w, Math.max(8.5, right - left)), x = Math.min(w - span / 2, Math.max(span / 2, (left + right) / 2)), far = (span / 2 + .2) / half, z = Math.max(d * .45 + far, near + 6.8);
    return [new T.Vector3(x, 3.3, z), new T.Vector3(x, .75, d * .3)];
  }

  update(state) {
    const room = state.raum; if (!room) return;
    if (!this.room || this.room.id !== room.id) this.build(room);
    this.room.alarm = room.alarm; this.fight = state.kampf ? 1 : 0;
    const shown = state.figuren.filter((f) => !f.weg && f.platz), ids = new Set(shown.map((f) => f.id));
    for (const [id, f] of this.figures) if (!ids.has(id)) { this.scene.remove(f.group); f.dispose(); this.figures.delete(id); this.tags.get(id)?.remove(); this.tags.delete(id); }
    for (const data of shown) {
      let f = this.figures.get(data.id);
      if (!f) { f = new Paper(data); this.figures.set(data.id, f); this.scene.add(f.group); const tag = document.createElement("div"); tag.className = "tag " + (data.art === "npc" ? "npc" : "crew"); this.labels.append(tag); this.tags.set(data.id, tag); }
      f.update(data); const tag = this.tags.get(data.id); tag.textContent = data.name; tag.classList.toggle("feind", data.feind); tag.classList.toggle("tot", data.tot);
    }
    const middle = (kind) => { const list = shown.filter((f) => (f.art === "npc") === kind && !f.liegt); return list.length ? list.reduce((s, f) => s + f.platz[0], 0) / list.length : null; }, npc = middle(true), crew = middle(false);
    for (const f of this.figures.values()) { const other = f.data.art === "npc" ? crew : npc; if (f.jump >= 1 && other !== null) f.turn = other + .5 >= f.group.position.x ? 1 : -1; }
    const active = state.angebot?.figur, open = new Set(state.kampf?.offen || []);
    for (const f of this.figures.values()) { f.ring.visible = f.id === active || open.has(f.id); f.ring.material.color.set(f.id === active ? "#ffffff" : "#ffb03a"); }
  }

  speak(id) { const f = this.figures.get(id); if (f) f.talk = 1; this.speaker = id; }

  action({ art, von, nach, treffer, waffe }) {
    const from = this.figures.get(von), to = this.figures.get(nach); if (!from) return; from.aim = 1;
    const goal = to ? to.point(1.15) : from.point().add(new T.Vector3(from.turn * 4, 0, 0)); from.turn = goal.x >= from.group.position.x ? 1 : -1;
    if (!treffer) goal.add(new T.Vector3(from.turn * 1.6, .7, -.6));
    if (art === "schlag") { const back = from.group.position.clone(); from.from = back; from.to = goal.clone().setY(0).lerp(back, .25); from.jump = 0; setTimeout(() => { this.hit(goal, to, treffer); from.from = from.group.position.clone(); from.to = back; from.jump = 0; }, 420); return "schlag"; }
    const [kind, color] = SHOTS[waffe] || ["bolzen", from.data.art === "npc" ? "#ff4a3a" : "#5af0ff"], start = from.point(1.05).add(new T.Vector3(from.turn * .5, 0, .1));
    this.shot(kind, color, start, goal, () => this.hit(goal, to, treffer, color)); return kind;
  }

  /** Lend a light to an effect. The number of lights in the scene stays the same, because a new light makes the browser build all materials again. */
  flash(color, power, reach) {
    const light = this.flashes.find((l) => !l.intensity); if (!light) return null;
    light.color.set(color); light.intensity = power; light.distance = reach; return light;
  }

  /** Add an object that moves for some time and then goes away. */
  effect(object, life, step, end, light) {
    this.scene.add(object); light?.position.copy(object.position);
    this.effects.push({ t: 0, life, step: (p) => { step(p, object); light?.position.copy(object.position); }, end: () => { this.scene.remove(object); object.geometry.dispose(); if (light) light.intensity = 0; end?.(); } });
  }

  /** Show one shot. `done` runs when the shot arrives. */
  shot(kind, color, start, goal, done) {
    const glow = (more = {}) => new T.MeshBasicMaterial({ color, toneMapped: false, transparent: true, depthWrite: false, ...more }), way = goal.clone().sub(start), turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), way.clone().normalize());
    const fly = (object, life, step, end = done, light = true) => {
      object.position.copy(start); this.effect(object, life, step, end, light ? this.flash(color, 7, 5) : null);
    }, along = (p, o) => o.position.lerpVectors(start, goal, p);
    const rod = (r, l) => { const m = mesh(new T.CylinderGeometry(r, r, l, 8), glow(), 0, 0, 0, false); m.quaternion.copy(turn); return m; };
    const line = (points, life, lit = false) => { const g = new T.BufferGeometry().setFromPoints(points.map((p) => p.clone().sub(start))); fly(new T.Line(g, new T.LineBasicMaterial({ color, toneMapped: false, transparent: true })), life, (p, o) => { o.material.opacity = 1 - p; }, null, lit); };
    if (kind === "strahl") { const beam = rod(.03, way.length()); fly(beam, .3, (p, o) => { o.position.copy(start).addScaledVector(way, .5); o.material.opacity = 1 - p * p; }); }
    else if (kind === "pfeil") fly(rod(.022, .9), .26, along);
    else if (kind === "leine") fly(rod(.03, .6), .24, (p, o) => { along(p, o); line([start, o.position], .09); });
    else if (kind === "blitz") for (let i = 0; i < 3; i++) setTimeout(() => line([...Array(9)].map((_, k) => start.clone().addScaledVector(way, k / 8).add(new T.Vector3(0, k % 8 ? Math.random() * .4 - .2 : 0, k % 8 ? Math.random() * .3 - .15 : 0))), .16, !i), i * 70), i === 2 && setTimeout(done, 200);
    else if (kind === "kugel") fly(mesh(new T.SphereGeometry(.17, 16, 12), glow(), 0, 0, 0, false), .38, (p, o) => { along(p, o); o.scale.setScalar(1 + Math.sin(p * 30) * .2); });
    else if (kind === "bogen") fly(mesh(new T.SphereGeometry(.1, 12, 8), glow(), 0, 0, 0, false), .55, (p, o) => { along(p, o); o.position.y += Math.sin(p * Math.PI) * 1.3; }, () => { this.blast(goal, color); done(); });
    else if (kind === "netz") fly(mesh(new T.PlaneGeometry(1, 1, 5, 5), glow({ wireframe: true, side: T.DoubleSide }), 0, 0, 0, false), .4, (p, o) => { along(p, o); o.scale.setScalar(.2 + p * 1.3); o.rotation.z = p * 2; });
    else if (kind === "welle") for (let i = 0; i < 3; i++) setTimeout(() => { const ring = mesh(new T.RingGeometry(.82, 1, 32), glow({ side: T.DoubleSide }), 0, 0, 0, false); ring.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), way.clone().normalize()); fly(ring, .4, (p, o) => { along(p, o); o.scale.setScalar(.15 + p * .8); o.material.opacity = 1 - p * .6; }, i === 2 ? done : null, i === 0); }, i * 90);
    else if (kind === "flamme") for (let i = 0; i < 16; i++) setTimeout(() => { const end = goal.clone().add(new T.Vector3(Math.random() - .5, Math.random() * .7 - .3, Math.random() - .5)); fly(mesh(new T.SphereGeometry(.12, 8, 6), glow({ color: ["#ffd27a", "#ff8a3a", "#ff5a2a"][i % 3], opacity: .8 }), 0, 0, 0, false), .42, (p, o) => { o.position.lerpVectors(start, end, p); o.scale.setScalar(.5 + p * 2.2); o.material.opacity = .8 * (1 - p); }, i === 15 ? done : null, i % 6 === 0); }, i * 28);
    else if (kind === "wurf") { const o = mesh(new T.BoxGeometry(.42, .1, .03), glow(), 0, 0, 0, false); fly(o, .42, (p) => { along(p, o); o.position.y += Math.sin(p * Math.PI) * .25; o.rotation.z = p * 22; }, done, false); }
    else for (let i = 0; i < 2; i++) setTimeout(() => fly(rod(.035, .7), .22, along, i ? done : null), i * 130);
  }

  blast(point, color) {
    const ball = mesh(new T.SphereGeometry(.5, 20, 14), new T.MeshBasicMaterial({ color, toneMapped: false, transparent: true, depthWrite: false }), point.x, point.y, point.z, false);
    this.effect(ball, .4, (p) => { ball.scale.setScalar(.3 + p * 2.2); ball.material.opacity = .8 * (1 - p); }, null, this.flash(color, 32, 9)); this.shake = .8;
  }

  hit(point, figure, treffer, color = "#ffd27a") {
    if (treffer && figure) figure.hurt = 1; this.shake = Math.max(this.shake, treffer ? .5 : .15);
    const n = treffer ? 26 : 12, dirs = [...Array(n)].map(() => new T.Vector3(Math.random() - .5, Math.random() * .9, Math.random() - .3).multiplyScalar(treffer ? 3 : 1.8)), geo = new T.BufferGeometry(); geo.setAttribute("position", new T.BufferAttribute(new Float32Array(n * 3), 3));
    const sparks = new T.Points(geo, new T.PointsMaterial({ color, size: .09, transparent: true, depthWrite: false, toneMapped: false })); sparks.position.copy(point);
    this.effect(sparks, .6, (p) => { const a = geo.attributes.position; dirs.forEach((v, i) => a.setXYZ(i, v.x * p, v.y * p - p * p * 1.2, v.z * p)); a.needsUpdate = true; sparks.material.opacity = 1 - p; });
  }

  place(tag, point, dy = 0) {
    const p = point.clone().project(this.camera); if (p.z > 1) { tag.style.opacity = 0; return null; } const x = (p.x + 1) / 2 * innerWidth, y = (1 - p.y) / 2 * innerHeight + dy;
    tag.style.transform = `translate(-50%,-50%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; return [x, y];
  }

  /** Move name tags up until no tag covers another tag. The tags of the figures in front stay in their places. */
  separate(spots) {
    const done = []; for (const [tag, , at] of spots.filter((s) => s[2]).sort((a, b) => b[1] - a[1])) {
      if (!tag.size || tag.size[2] !== tag.textContent) tag.size = [tag.offsetWidth, tag.offsetHeight, tag.textContent]; const [w, h] = tag.size, x = Math.min(innerWidth - w / 2 - 4, Math.max(w / 2 + 4, at[0])); let y = at[1];
      for (let i = 0; i < 8; i++) { const hit = done.find((o) => Math.abs(o[0] - x) < (o[2] + w) / 2 + 2 && Math.abs(o[1] - y) < (o[3] + h) / 2 + 1); if (!hit) break; y = hit[1] - (hit[3] + h) / 2 - 2; }
      done.push([x, y, w, h]); tag.lift = (tag.lift ?? y - at[1]) + (y - at[1] - (tag.lift ?? 0)) * .2; tag.style.transform = `translate(-50%,-50%) translate(${x.toFixed(1)}px,${(at[1] + tag.lift).toFixed(1)}px)`;
    }
  }

  frame() {
    const now = performance.now(), raw = (now - this.last) / 1000; this.last = now; const dt = Math.min(.05, raw); this.time += dt; if (!this.room || document.hidden) return;
    // If the pictures are slow for some seconds, use a lower quality.
    if (this.quality && this.auto !== false) { this.slow = raw > .045 ? this.slow + raw : Math.max(0, this.slow - raw * 2); if (this.slow > 4) { this.slow = 0; this.setQuality(this.quality - 1); } }
    const [pos, look] = this.view(this.fight), k = 1 - Math.exp(-dt * 1.9), speaker = this.figures.get(this.speaker);
    if (!this.fight) { pos.x += Math.sin(this.time * .13) * .5; if (speaker && speaker.talk > 0) { look.x += (speaker.group.position.x - look.x) * .22; pos.z -= .5; } }
    this.camera.position.lerp(pos, k); this.look.lerp(look, k); this.shake = Math.max(0, this.shake - dt * 1.6); this.camera.position.x += Math.sin(this.time * 70) * .05 * this.shake; this.camera.lookAt(this.look);
    const spots = []; for (const f of this.figures.values()) { f.frame(this.time, dt, this.camera); const tag = this.tags.get(f.id); if (tag) spots.push([tag, f.group.position.z, this.place(tag, f.data.liegt ? f.point(.75) : f.tilt.localToWorld(new T.Vector3(0, 1.98, 0)), f.data.liegt ? 0 : -innerHeight * .022)]); }
    this.separate(spots);
    for (const [tag, point] of this.zoneTags) { this.place(tag, point); tag.style.opacity = this.fight; }
    for (const m of this.zones.children) m.material.opacity += ((this.fight ? .2 : 0) - m.material.opacity) * k;
    this.alarm.intensity = this.room.alarm ? 60 * Math.max(0, Math.sin(this.time * 5)) : 0;
    if (this.neon) this.neon.material.opacity = Math.sin(this.time * 2.7) > .985 || Math.sin(this.time * 17) * Math.sin(this.time * 1.1) > .97 ? .35 : 1;
    this.dust.rotation.y = Math.sin(this.time * .05) * .02; this.dust.position.y = Math.sin(this.time * .2) * .15;
    if (this.weather) { const [, , , down, side] = WEATHER[this.room.wetter], q = this.weather.geometry.attributes.position, w = this.room.breite; for (let i = 0; i < q.count; i++) { let x = q.getX(i) + (side + Math.sin(this.time + i) * .3) * dt, y = q.getY(i) - down * dt * (.7 + (i % 7) * .1); if (y < 0) y += 6; if (y > 6) y -= 6; if (x > w + 2) x -= w + 4; q.setXYZ(i, x, y, q.getZ(i)); } q.needsUpdate = true; }
    this.world.traverse((o) => { if (o.name === "spin") o.rotation.y += dt * .6; if (o.name === "flamme") o.scale.y = 1 + Math.sin(this.time * 11 + o.position.x * 40) * .18; if (o.userData.float) o.position.y = Math.sin(this.time * 1.4) * .05 + .05; });
    // An effect can start other effects. Because of this, the list must be new before the loop starts.
    const running = this.effects; this.effects = [];
    for (const e of running) { e.t += dt; e.step(Math.min(1, e.t / e.life)); if (e.t >= e.life) e.end(); else this.effects.push(e); }
    if (this.quality > 0) this.composer.render(); else this.renderer.render(this.scene, this.camera);
  }
}
