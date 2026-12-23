// The 3D room with the paper figures.
import * as T from "/web/vendor/three/three.min.js";
import { parts, WIDTH, HEIGHT, CENTER, NECK, ARM } from "/web/shared/figure.js";
import { mat, mesh, box, tube, canvasTexture, buildBlock, random } from "./blocks.js";

const SCALE = 1.95 / HEIGHT;
const ZONE_COLORS = ["#3ad0d8", "#ffb03a", "#c06aff", "#7ddc6a", "#ff7a9a"];
const ease = (t) => t * t * (3 - 2 * t);

const STYLES = {
  metall: { floor: "#4b5058", line: "#2b2f36", wall: "#59606b", trim: "#8a5a38", rough: .5, metal: .35 },
  beton: { floor: "#5f5a58", line: "#443f3e", wall: "#6b6461", trim: "#3f6a70", rough: .9, metal: .05 },
  sand: { floor: "#b98a58", line: "#9c7146", wall: "#a87a50", trim: "#7d5234", rough: 1, metal: 0 },
};

function floorTexture(style, r) {
  return canvasTexture(512, 512, (c, w, h) => {
    c.fillStyle = style.floor; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { c.fillStyle = r() > .5 ? "rgba(255,240,210,.05)" : "rgba(10,5,20,.08)"; const s = 2 + r() * 26; c.fillRect(r() * w, r() * h, s, s * (.2 + r())); }
    if (style !== STYLES.sand) {
      c.strokeStyle = style.line; c.lineWidth = 5;
      for (let i = 0; i <= 2; i++) { c.beginPath(); c.moveTo(i * 256, 0); c.lineTo(i * 256, h); c.moveTo(0, i * 256); c.lineTo(w, i * 256); c.stroke(); }
      c.fillStyle = style.line; for (const x of [20, 236, 276, 492]) for (const y of [20, 236, 276, 492]) { c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill(); }
      c.strokeStyle = "rgba(20,10,10,.25)"; c.lineWidth = 2; for (let i = 0; i < 40; i++) { const x = r() * w, y = r() * h; c.beginPath(); c.moveTo(x, y); c.lineTo(x + r() * 60 - 30, y + r() * 24 - 12); c.stroke(); }
    } else { c.strokeStyle = "rgba(90,50,20,.18)"; c.lineWidth = 4; for (let y = 0; y < h; y += 26) { c.beginPath(); for (let x = 0; x <= w; x += 16) c.lineTo(x, y + Math.sin(x / 40 + y) * 7); c.stroke(); } }
  }, [1, 1]);
}

function wallTexture(style, r) {
  return canvasTexture(1024, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#2a2730"); g.addColorStop(.35, style.wall); g.addColorStop(1, style.wall); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.strokeStyle = "rgba(15,10,20,.5)"; c.lineWidth = 6; for (let x = 0; x <= w; x += 128) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); } c.beginPath(); c.moveTo(0, 330); c.lineTo(w, 330); c.stroke();
    c.fillStyle = style.trim; c.fillRect(0, 344, w, 26); c.fillStyle = "rgba(255,240,210,.08)"; for (let x = 0; x < w; x += 128) c.fillRect(x + 8, 10, 6, h);
    for (let i = 0; i < 34; i++) { const x = r() * w, y = r() * 300, l = 40 + r() * 120, d = c.createLinearGradient(0, y, 0, y + l); d.addColorStop(0, "rgba(60,25,12,.32)"); d.addColorStop(1, "rgba(60,25,12,0)"); c.fillStyle = d; c.fillRect(x, y, 3 + r() * 8, l); }
    c.strokeStyle = "#2b2f36"; c.lineWidth = 14; c.beginPath(); c.moveTo(0, 60); c.lineTo(w, 60); c.moveTo(0, 88); c.lineTo(w, 88); c.stroke();
  }, [1, 1]);
}

function skyTexture(room, r) {
  const [a, b] = room.licht, desert = room.stil === "sand";
  return canvasTexture(1600, 800, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h * .8); g.addColorStop(0, "#130f26"); g.addColorStop(.5, "#3c2347"); g.addColorStop(.85, desert ? "#c2603f" : "#6a3550"); g.addColorStop(1, a); c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(255,245,225,${r() * .8})`; const s = r() * 2.4 + .6; c.fillRect(r() * w, r() * h * .5, s, s); }
    const moon = (x, y, s, color) => { const m = c.createRadialGradient(x - s * .3, y - s * .3, s * .1, x, y, s); m.addColorStop(0, "#fff3da"); m.addColorStop(.5, color); m.addColorStop(1, "#3a2340"); c.fillStyle = m; c.beginPath(); c.arc(x, y, s, 0, 7); c.fill(); };
    moon(w * (.62 + r() * .2), 190, 96, "#e0a070"); moon(w * (.2 + r() * .15), 130, 38, b);
    c.save(); c.translate(w * .7, 190); c.rotate(-.35); c.strokeStyle = "rgba(255,225,180,.45)"; c.lineWidth = 7; c.beginPath(); c.ellipse(0, 0, 170, 26, 0, 0, 7); c.stroke(); c.restore();
    for (let layer = 0; layer < 3; layer++) {
      c.fillStyle = ["#4a2b4a", "#33203c", "#1f1629"][layer]; const base = h * (.6 + layer * .06);
      if (desert) { c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 20) c.lineTo(x, base - Math.sin(x / 190 + layer * 2 + r() * .04) * 46 - Math.max(0, Math.sin(x / 77 + layer)) * 30); c.lineTo(w, h); c.fill(); } else for (let x = -40; x < w;) {
        const bw = 50 + r() * 110, bh = 60 + r() * 210 - layer * 24; c.fillStyle = ["#4a2b4a", "#33203c", "#1f1629"][layer]; c.fillRect(x, base - bh, bw, h);
        if (r() > .6) { c.beginPath(); c.arc(x + bw / 2, base - bh, bw / 2, Math.PI, 0); c.fill(); }
        for (let k = 0; k < bh * bw / 900; k++) if (r() > .45) { c.fillStyle = r() > .5 ? a : b; c.globalAlpha = .3 + r() * .6; c.fillRect(x + 6 + r() * (bw - 14), base - bh + 10 + r() * (bh - 14), 5, 7); c.globalAlpha = 1; }
        x += bw + r() * 18;
      }
    }
  });
}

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
    this.flip.clear();
    const layers = parts(this.data.aussehen, this.data.waffe, 1.5), make = (canvas, pivot, z) => {
      const t = new T.CanvasTexture(canvas); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
      const m = new T.MeshStandardMaterial({ map: t, alphaTest: .5, side: T.DoubleSide, color: "#8d8782", roughness: 1, metalness: 0, emissive: "#ffffff", emissiveMap: t, emissiveIntensity: .4 });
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
    this.face += (this.turn - this.face) * Math.min(1, dt * 9); this.flip.scale.x = Math.abs(this.face) < .08 ? .08 : this.face;
    this.lie += ((d.liegt ? 1 : 0) - this.lie) * Math.min(1, dt * 5); this.fall.rotation.z += this.lie * 1.5 * Math.sign(this.turn || 1); this.fall.position.y = this.lie * .16;
    this.talk = Math.max(0, this.talk - dt * 2); this.aim = Math.max(0, this.aim - dt * 1.4); this.hurt = Math.max(0, this.hurt - dt * 2);
    const breath = Math.sin(t * 1.9) * (1 - this.lie); this.body.scale.y = 1 + breath * .008; this.head.position.y = (HEIGHT - 8 - NECK[1]) * SCALE + breath * .011 + Math.abs(Math.sin(time * 13)) * .02 * this.talk; this.head.rotation.z = Math.sin(t * .8) * .035 + Math.sin(time * 9) * .05 * this.talk;
    this.arm.rotation.z = -.5 + Math.sin(t * 1.3) * .03 + Math.min(1, this.aim * 2) * .62 + (d.feind ? .28 : 0) + Math.sin(time * 7) * .08 * this.talk;
    this.flip.position.x = Math.sin(time * 60) * .05 * this.hurt;
    for (const j of [this.body, this.head, this.arm]) { const m = j.userData.plane.material; m.emissiveIntensity = .4 + this.hurt * 1.4 - (d.tot ? .25 : 0); }
    // Lean back when the camera is above, so that the faces stay visible.
    const height = Math.atan2(camera.position.y - 1, camera.position.z - this.group.position.z); this.tilt.rotation.x = -Math.min(.8, Math.max(0, height - .25)) * .85;
    this.ring.scale.setScalar(1 + Math.sin(time * 4) * .05);
  }

  point(height = 1.1) { return this.group.position.clone().add(new T.Vector3(0, height, .1)); }
  dispose() { this.flip.traverse((o) => { if (o.material) { o.material.map?.dispose(); o.material.dispose(); o.geometry.dispose(); } }); }
}

export class Scene {
  constructor(canvas, labels) {
    this.canvas = canvas; this.labels = labels; this.figures = new Map(); this.tags = new Map(); this.effects = []; this.quality = 2; this.slow = 0; this.fight = 0; this.shake = 0;
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.toneMapping = T.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.15; this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.scene = new T.Scene(); this.camera = new T.PerspectiveCamera(36, 16 / 9, .1, 200); this.look = new T.Vector3(6, 1, 3); this.focus = 0;
    this.composer = new T.EffectComposer(this.renderer); this.composer.addPass(new T.RenderPass(this.scene, this.camera)); this.bloom = new T.UnrealBloomPass(new T.Vector2(640, 360), .55, .6, .82); this.composer.addPass(this.bloom); this.composer.addPass(new T.OutputPass());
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
    this.room = room; const g = this.world = new T.Group(), w = room.breite, d = room.tiefe, r = random(room.id), style = STYLES[room.stil], [a, b] = room.licht; this.scene.add(g);
    const dark = room.aussen ? "#2a1a34" : "#0e0b12"; this.scene.background = new T.Color(dark); this.scene.fog = new T.FogExp2(dark, room.aussen ? .012 : .02);
    const floor = floorTexture(style, r), out = room.aussen ? 30 : 0; floor.wrapS = floor.wrapT = T.RepeatWrapping; floor.repeat.set((w + out) / 2, (d + out + 4) / 2);
    const ground = mesh(new T.PlaneGeometry(w + out, d + out + 4), new T.MeshStandardMaterial({ map: floor, roughness: style.rough, metalness: style.metal }), w / 2, 0, d / 2 + (room.aussen ? 0 : 2), false); ground.rotation.x = -Math.PI / 2; g.add(ground);
    const wallMat = (length) => { const t = wallTexture(style, r); t.wrapS = T.RepeatWrapping; t.repeat.set(length / 8, 1); return new T.MeshStandardMaterial({ map: t, roughness: .85, metalness: .1 }); };
    if (!room.aussen) {
      const H = 4.2; g.add(mesh(new T.PlaneGeometry(w, H), wallMat(w), w / 2, H / 2, 0, false));
      for (const s of [0, 1]) { const m = mesh(new T.PlaneGeometry(d + 4, H), wallMat(d + 4), s * w, H / 2, d / 2 + 2, false); m.rotation.y = s ? -Math.PI / 2 : Math.PI / 2; g.add(m); }
      g.add(box(w, .06, .06, mat(a, { glow: 1.6 }), w / 2, 3.1, .05, false), box(.06, .06, d, mat(b, { glow: 1.2 }), .05, 3.1, d / 2, false), box(.06, .06, d, mat(b, { glow: 1.2 }), w - .05, 3.1, d / 2, false));
      for (let i = 0; i < 3; i++) { const p = tube(.09, w, mat("#7a4a34", { metal: .6, rough: .4 }), w / 2, 3.5 + i * .24, .18 + i * .1); p.rotation.z = Math.PI / 2; g.add(p); }
      for (let x = 2.4; x < w - 1; x += 3.2) { if (Math.abs(x - room.tueren[0].x - .5) < 1.6 || r() > .75) continue; const glass = mesh(new T.PlaneGeometry(1.7, .9), new T.MeshBasicMaterial({ map: skyTexture({ licht: room.licht, stil: "metall" }, r) }), x, 2.35, .02, false); g.add(glass, box(1.9, .1, .12, mat("#3a3f47", { metal: .6 }), x, 2.85, .04), box(1.9, .1, .12, mat("#3a3f47", { metal: .6 }), x, 1.85, .04), box(.1, 1, .12, mat("#3a3f47", { metal: .6 }), x - .9, 2.35, .04), box(.1, 1, .12, mat("#3a3f47", { metal: .6 }), x + .9, 2.35, .04)); }
    } else {
      const sky = mesh(new T.PlaneGeometry(70, 35), new T.MeshBasicMaterial({ map: skyTexture(room, r), fog: false, toneMapped: false }), w / 2, 8.5, -16, false); g.add(sky);
      if (room.ort !== "wuestenlager") for (let x = -5; x < w + 5;) { const bw = 2.5 + r() * 2.5, bh = 2.2 + r() * 2.6, m = box(bw, bh, 2, mat(room.stil === "sand" ? ["#a87a50", "#94683f", "#b88a60"][Math.floor(r() * 3)] : ["#57505a", "#4a4650", "#645a5a"][Math.floor(r() * 3)], { rough: .95 }), x + bw / 2, bh / 2, -1.3 - r() * .4); g.add(m); for (let k = 0; k < bw - 1; k++) if (r() > .35) g.add(box(.4, .55, .05, mat(r() > .5 ? a : b, { glow: r() > .4 ? 1.1 : .25 }), x + .7 + k, bh * .68, -.27, false)); x += bw + .1; }
      else for (let i = 0; i < 14; i++) { const s = .5 + r() * 1.6, m = mesh(new T.IcosahedronGeometry(s, 1), mat("#96643f", { rough: 1, metal: 0 }), -6 + r() * (w + 12), s * .3, -1.5 - r() * 6); m.scale.y = 1.3; g.add(m); }
    }
    for (const door of room.tueren) g.add(this.door(door, room, a, b));
    for (const block of room.bloecke) { const m = buildBlock(block, room.licht); g.add(m); if (block.typ === "lampe") { const l = new T.PointLight(a, 9, 6, 1.6); l.position.set(m.position.x, block.h, m.position.z + .3); g.add(l); } }
    if (room.schild) { const s = sign(room.schild, b); const x = room.tueren[0].x < w / 2 ? w * .72 : w * .28; s.position.set(x, room.aussen ? 3.5 : 3.05, room.aussen ? .1 : .24); s.scale.setScalar(.72); this.neon = s; g.add(s); } else this.neon = null;
    g.add(new T.HemisphereLight(room.aussen ? "#a98ad0" : "#8a90b0", "#4a3428", room.aussen ? 1.35 : 1.0));
    const sun = new T.DirectionalLight(room.aussen ? "#ffd2a0" : "#ffe8cc", room.aussen ? 2.2 : 1.5); sun.position.set(w * .2, 9, d + 5); sun.target.position.set(w / 2, 0, d / 2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -w, right: w, top: 10, bottom: -10, far: 40 }); sun.shadow.bias = -.0008; sun.shadow.normalBias = .03; g.add(sun, sun.target);
    for (const [color, x, z] of [[a, w * .2, 1.6], [b, w * .82, d * .55]]) { const l = new T.PointLight(color, 34, 14, 1.5); l.position.set(x, 2.9, z); g.add(l); }
    this.alarm = new T.PointLight("#ff2a1a", 0, 26, 1.1); this.alarm.position.set(w / 2, 3.6, d / 2); g.add(this.alarm);
    const dust = new T.BufferGeometry(), p = new Float32Array(420); for (let i = 0; i < 420; i += 3) { p[i] = r() * w; p[i + 1] = r() * 3.6; p[i + 2] = r() * d; } dust.setAttribute("position", new T.BufferAttribute(p, 3)); this.dust = new T.Points(dust, new T.PointsMaterial({ color: "#ffe2b8", size: .028, transparent: true, opacity: .5, depthWrite: false })); g.add(this.dust);
    this.zones = new T.Group(); this.zoneTags = [];
    room.zonen.forEach((zone, i) => {
      const color = ZONE_COLORS[i % 5]; for (const [x, z] of zone.zellen) { const m = mesh(new T.PlaneGeometry(.94, .94), new T.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }), x + .5, .016, z + .5, false); m.rotation.x = -Math.PI / 2; this.zones.add(m); }
      const tag = document.createElement("div"); tag.className = "zone"; tag.style.setProperty("--c", color); tag.textContent = zone.name; if (zone.deckung) { const s = document.createElement("small"); s.textContent = "Deckung"; tag.append(s); } this.labels.append(tag); this.tags.set("z" + zone.id, tag);
      const front = Math.max(...zone.zellen.map((c) => c[1])); this.zoneTags.push([tag, new T.Vector3(zone.x + .5, 0, front + .9)]);
    }); g.add(this.zones);
    const [pos, look] = this.view(0); this.camera.position.copy(pos).add(new T.Vector3(0, 1.5, 3)); this.look.copy(look);
  }

  door(door, room, a, b) {
    const g = new T.Group(), frame = mat("#2f343b", { metal: .6, rough: .4 }), w = 1.15, h = 2.3;
    g.add(box(.16, h, .3, frame, -w / 2, h / 2, 0), box(.16, h, .3, frame, w / 2, h / 2, 0), box(w + .3, .2, .3, frame, 0, h, 0), box(w - .1, h - .1, .08, mat("#59443a", { metal: .3 }), 0, h / 2, -.06), box(.04, h - .2, .1, mat("#14110f"), 0, h / 2, -.02), box(w - .1, .05, .06, mat(b, { glow: 2.2 }), 0, h + .16, .14, false), box(.1, .16, .06, mat("#5affc0", { glow: 2 }), w / 2 + .2, 1.15, .1, false));
    if (door.seite === "hinten") g.position.set(door.x + .5, 0, .02); else { g.position.set(door.seite === "links" ? .02 : room.breite - .02, 0, door.z + .5); g.rotation.y = door.seite === "links" ? Math.PI / 2 : -Math.PI / 2; } return g;
  }

  view(fight) {
    const { breite: w, tiefe: d } = this.room, half = Math.tan(this.camera.fov * Math.PI / 360) * this.camera.aspect;
    if (fight) { const far = Math.max((w / 2 + 1) / half, d * 1.25) + 1; return [new T.Vector3(w / 2, far * .8, d / 2 + far * .62), new T.Vector3(w / 2, 0, d / 2 + .5)]; }
    const far = (w / 2 + .2) / half; return [new T.Vector3(w / 2, 3.3, d * .45 + far), new T.Vector3(w / 2, .75, d * .3)];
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

  action({ art, von, nach, treffer }) {
    const from = this.figures.get(von), to = this.figures.get(nach); if (!from) return; from.aim = 1;
    const goal = to ? to.point(1.15) : from.point().add(new T.Vector3(from.turn * 4, 0, 0)); from.turn = goal.x >= from.group.position.x ? 1 : -1;
    if (!treffer) goal.add(new T.Vector3(from.turn * 1.6, .7, -.6));
    if (art === "schlag") { const back = from.group.position.clone(); from.from = back; from.to = goal.clone().setY(0).lerp(back, .25); from.jump = 0; setTimeout(() => { this.hit(goal, to, treffer); from.from = from.group.position.clone(); from.to = back; from.jump = 0; }, 420); return; }
    const color = from.data.art === "npc" ? "#ff4a3a" : "#5af0ff", start = from.point(1.05).add(new T.Vector3(from.turn * .5, 0, .1));
    for (let i = 0; i < 2; i++) setTimeout(() => {
      const bolt = mesh(new T.CylinderGeometry(.035, .035, .7, 8), new T.MeshBasicMaterial({ color, toneMapped: false }), 0, 0, 0, false); bolt.position.copy(start); bolt.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), goal.clone().sub(start).normalize());
      const light = new T.PointLight(color, 14, 5, 1.5); bolt.add(light); this.scene.add(bolt); this.effects.push({ t: 0, life: .22, step: (p) => bolt.position.lerpVectors(start, goal, p), end: () => { this.scene.remove(bolt); if (i) this.hit(goal, to, treffer); } });
    }, i * 130);
  }

  hit(point, figure, treffer) {
    if (treffer && figure) figure.hurt = 1; this.shake = treffer ? .5 : .15;
    const n = treffer ? 26 : 12, dirs = [...Array(n)].map(() => new T.Vector3(Math.random() - .5, Math.random() * .9, Math.random() - .3).multiplyScalar(treffer ? 3 : 1.8)), geo = new T.BufferGeometry(); geo.setAttribute("position", new T.BufferAttribute(new Float32Array(n * 3), 3));
    const sparks = new T.Points(geo, new T.PointsMaterial({ color: "#ffd27a", size: .09, transparent: true, depthWrite: false, toneMapped: false })); sparks.position.copy(point); this.scene.add(sparks);
    this.effects.push({ t: 0, life: .6, step: (p) => { const a = geo.attributes.position; dirs.forEach((v, i) => a.setXYZ(i, v.x * p, v.y * p - p * p * 1.2, v.z * p)); a.needsUpdate = true; sparks.material.opacity = 1 - p; }, end: () => this.scene.remove(sparks) });
  }

  place(tag, point, dy = 0) {
    const p = point.clone().project(this.camera); if (p.z > 1) { tag.style.opacity = 0; return; }
    tag.style.transform = `translate(-50%,-50%) translate(${((p.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - p.y) / 2 * innerHeight + dy).toFixed(1)}px)`;
  }

  frame() {
    const now = performance.now(), raw = (now - this.last) / 1000; this.last = now; const dt = Math.min(.05, raw); this.time += dt; if (!this.room || document.hidden) return;
    // If the pictures are slow for some seconds, use a lower quality.
    if (this.quality && this.auto !== false) { this.slow = raw > .045 ? this.slow + raw : Math.max(0, this.slow - raw * 2); if (this.slow > 4) { this.slow = 0; this.setQuality(this.quality - 1); } }
    const [pos, look] = this.view(this.fight), k = 1 - Math.exp(-dt * 1.9), speaker = this.figures.get(this.speaker);
    if (!this.fight) { pos.x += Math.sin(this.time * .13) * .5; if (speaker && speaker.talk > 0) { look.x += (speaker.group.position.x - look.x) * .22; pos.z -= .5; } }
    this.camera.position.lerp(pos, k); this.look.lerp(look, k); this.shake = Math.max(0, this.shake - dt * 1.6); this.camera.position.x += Math.sin(this.time * 70) * .05 * this.shake; this.camera.lookAt(this.look);
    for (const f of this.figures.values()) { f.frame(this.time, dt, this.camera); const tag = this.tags.get(f.id); if (tag) this.place(tag, f.data.liegt ? f.point(.75) : f.tilt.localToWorld(new T.Vector3(0, 1.98, 0)), f.data.liegt ? 0 : -innerHeight * .022); }
    for (const [tag, point] of this.zoneTags) { this.place(tag, point); tag.style.opacity = this.fight; }
    for (const m of this.zones.children) m.material.opacity += ((this.fight ? .2 : 0) - m.material.opacity) * k;
    this.alarm.intensity = this.room.alarm ? 60 * Math.max(0, Math.sin(this.time * 5)) : 0;
    if (this.neon) this.neon.material.opacity = Math.sin(this.time * 2.7) > .985 || Math.sin(this.time * 17) * Math.sin(this.time * 1.1) > .97 ? .35 : 1;
    this.dust.rotation.y = Math.sin(this.time * .05) * .02; this.dust.position.y = Math.sin(this.time * .2) * .15;
    this.world.traverse((o) => { if (o.name === "spin") o.rotation.y += dt * .6; if (o.userData.float) o.position.y = Math.sin(this.time * 1.4) * .05 + .05; });
    this.effects = this.effects.filter((e) => { e.t += dt; e.step(Math.min(1, e.t / e.life)); if (e.t >= e.life) { e.end(); return false; } return true; });
    if (this.quality > 0) this.composer.render(); else this.renderer.render(this.scene, this.camera);
  }
}
