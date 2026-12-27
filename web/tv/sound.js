// Sound effects, quiet music and the playback of the voices. The effects need no files.
let ctx, master, music, effectsOut, voices, mood = "", timers = [], held = false;
const volume = { stimmen: 1, musik: 1, effekte: 1 }, MUSIC = .12;
const loudness = (quiet) => (mood ? (quiet ? MUSIC * .38 : MUSIC) * volume.musik : 0);

export function unlock() {
  if (ctx) { if (!held) ctx.resume(); return; }
  ctx = new AudioContext(); master = ctx.createGain(); master.connect(ctx.destination);
  music = ctx.createGain(); music.gain.value = 0; voices = ctx.createGain(); effectsOut = ctx.createGain();
  for (const part of [music, voices, effectsOut]) part.connect(master);
  setVolume(volume); if (held) ctx.suspend();
}
/** Hold all sounds, also in the middle of a sentence. Later they continue at the same place. */
export function hold(next) {
  if (next === held) return; held = next;
  if (held) { ctx?.suspend(); window.speechSynthesis?.pause(); return; }
  ctx?.resume(); window.speechSynthesis?.resume(); const last = mood; mood = null; setMood(last);
}
/** Set the volume of the voices, the music and the effects. Each value is from 0 to 1. */
export function setVolume(next) {
  Object.assign(volume, next); if (!ctx) return; const t = ctx.currentTime;
  voices.gain.setTargetAtTime(volume.stimmen, t, .05); effectsOut.gain.setTargetAtTime(volume.effekte, t, .05); music.gain.setTargetAtTime(loudness(Boolean(current)), t, .05);
}

function tone(type, from, to, length, gain = .2, delay = 0) {
  if (!ctx || held) return; const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + length); o.connect(g).connect(effectsOut); o.start(t); o.stop(t + length);
}
let noiseBuffer;
function noise(length, gain, frequency, delay = 0, q = 1) {
  if (!ctx || held) return; if (!noiseBuffer) { noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuffer.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuffer; s.loop = true; f.type = "bandpass"; f.frequency.value = frequency; f.Q.value = q;
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + length); s.connect(f).connect(g).connect(effectsOut); s.start(t, Math.random() * .5); s.stop(t + length);
}

export const effects = {
  schuss() { for (const d of [0, .13]) { tone("sawtooth", 1500, 170, .2, .1, d); tone("square", 900, 90, .16, .05, d); } },
  wurf() { for (const d of [0, .1, .2]) noise(.09, .16, 1500 + d * 3000, d, 5); },
  strahl() { tone("sawtooth", 2600, 300, .35, .09); noise(.2, .12, 4200); },
  pfeil() { tone("triangle", 260, 120, .12, .25); noise(.22, .14, 3000, .02, 4); },
  leine() { tone("triangle", 200, 90, .14, .3); noise(.35, .12, 2300, .04, 6); },
  blitz() { for (const d of [0, .07, .14]) { tone("square", 1900 - d * 4000, 260, .09, .07, d); noise(.07, .16, 5200, d, 2); } },
  kugel() { tone("sine", 900, 120, .42, .22); tone("sawtooth", 240, 90, .35, .06); },
  bogen() { noise(.12, .3, 300); tone("sine", 220, 90, .16, .35); noise(.6, .5, 160, .55, .6); tone("sine", 95, 30, .5, .5, .55); },
  flamme() { noise(.75, .32, 520, 0, .6); noise(.5, .14, 1600, .1, .7); },
  netz() { tone("triangle", 420, 160, .16, .16); noise(.3, .12, 900, .05, 2); },
  welle() { for (const d of [0, .09, .18]) tone("sine", 150 - d * 200, 48, .4, .3, d); },
  schlag() { noise(.12, .3, 900, .38); tone("sine", 170, 50, .2, .4, .4); },
  treffer() { noise(.25, .35, 700, .05); tone("sine", 140, 40, .3, .4, .05); },
  daneben() { noise(.3, .12, 3400, .1, 4); },
  wuerfel() { for (let i = 0; i < 13; i++) noise(.05, .2, 1800 + Math.random() * 1800, i * .075 + Math.random() * .03, 3); },
  klack(i = 0) { noise(.05, .28, 1500 + i * 120, 0, 2); tone("sine", 320 + i * 30, 180, .07, .14); },
  ja() { [392, 523, 659].forEach((f, i) => tone("triangle", f, f, .45, .13, i * .08)); },
  nein() { [311, 233].forEach((f, i) => tone("triangle", f, f * .97, .5, .15, i * .16)); },
  wendepunkt() { [262, 330, 392, 523, 659].forEach((f, i) => tone("triangle", f, f, 1.3, .1, i * .13)); },
  kampf() { [0, .28, .56].forEach((d) => { tone("sine", 110, 38, .4, .5, d); noise(.15, .2, 240, d); }); },
  ruhe() { tone("sine", 330, 220, 1.4, .1); },
  bestaetigung() { tone("sine", 660, 880, .09, .07); },
  tuer() { noise(.5, .16, 700, 0, .7); tone("sine", 90, 160, .4, .12); },
};
export function alarm() { tone("sawtooth", 520, 760, .45, .035); tone("sawtooth", 760, 520, .45, .035, .45); }

// The music is a slow row of chords. In a fight, a pulse comes in addition.
const CHORDS = { ruhe: [[110, 165, 220, 277], [98, 147, 196, 294], [82, 123, 196, 247], [92, 139, 185, 277]], kampf: [[73, 110, 147, 175], [78, 117, 147, 185], [73, 110, 139, 175], [65, 98, 131, 156]] };
export function setMood(next) {
  if (!ctx || next === mood) return; mood = next; timers.forEach(clearInterval); timers = [];
  music.gain.setTargetAtTime(loudness(false), ctx.currentTime, 1.5); if (!next) return;
  let i = 0; const length = next === "kampf" ? 3.4 : 8;
  const chord = () => { if (held) return; const t = ctx.currentTime; for (const f of CHORDS[next][i++ % 4]) for (const detune of [-5, 5]) { const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createBiquadFilter(); o.type = "sawtooth"; o.frequency.value = f; o.detune.value = detune; l.type = "lowpass"; l.frequency.setValueAtTime(260, t); l.frequency.linearRampToValueAtTime(next === "kampf" ? 900 : 620, t + length / 2); l.frequency.linearRampToValueAtTime(240, t + length + 1.5); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.12, t + length * .35); g.gain.linearRampToValueAtTime(0, t + length + 1.5); o.connect(l).connect(g).connect(music); o.start(t); o.stop(t + length + 1.6); } };
  chord(); timers.push(setInterval(chord, length * 1000));
  if (next === "kampf") timers.push(setInterval(() => { if (held) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(38, t + .16); g.gain.setValueAtTime(.8, t); g.gain.exponentialRampToValueAtTime(.001, t + .24); o.connect(g).connect(music); o.start(t); o.stop(t + .25); }, 425));
}

/** Wait for this time or until somebody stops the sentence. The time stands still while the sounds are on hold. */
async function rest(seconds, stopped) {
  let done = false; stopped.then(() => { done = true; });
  for (let left = seconds; left > 0 && !done; left -= held ? 0 : .1) await new Promise((r) => setTimeout(r, 100));
}

let current = null;
/** Play one sentence. The promise ends when the sentence is complete or when somebody stops it. */
export async function speak(line, robot) {
  const quiet = (on) => ctx && music.gain.setTargetAtTime(loudness(on), ctx.currentTime, .2);
  let stop = () => {}; const stopped = new Promise((r) => { stop = r; }); current = { id: line.id, stop }; quiet(true);
  try {
    const data = line.data && await Promise.race([line.data, stopped]);
    if (data && ctx) {
      const buffer = await ctx.decodeAudioData(data), s = ctx.createBufferSource(); s.buffer = buffer;
      if (robot) { const f = ctx.createBiquadFilter(), d = ctx.createDelay(), w = ctx.createGain(); f.type = "peaking"; f.frequency.value = 1700; f.gain.value = 9; d.delayTime.value = .011; w.gain.value = .55; s.connect(f); f.connect(voices); f.connect(d).connect(w).connect(voices); } else s.connect(voices);
      const ended = new Promise((r) => { s.onended = r; }); s.start(); await Promise.race([ended, stopped]); try { s.stop(); } catch { /* It is already complete. */ }
    } else {
      const german = window.speechSynthesis?.getVoices().find((v) => v.lang.startsWith("de") && v.localService);
      if (german && volume.stimmen > 0) { const u = new SpeechSynthesisUtterance(line.text); u.voice = german; u.lang = "de-DE"; const ended = new Promise((r) => { u.onend = u.onerror = r; rest(line.dauer + 6, stopped).then(r); }); speechSynthesis.speak(u); await Promise.race([ended, stopped]); speechSynthesis.cancel(); } else await rest(line.dauer, stopped);
    }
  } catch (error) { console.info("no voice:", error.message); await rest(line.dauer, stopped); }
  current = null; quiet(false);
}
export function hush(ids) { if (current && ids.includes(current.id)) current.stop(); }
