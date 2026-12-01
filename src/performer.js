// The performer: Tone.js instruments that play what the composer decides.
import * as Tone from 'tone';
import { mtof, mulberry32 } from './composer.js';

export const LAYERS = ['dawn', 'quake', 'iss', 'moon', 'solarwind', 'aurora', 'humanity', 'asteroid'];
const LEVELS = { dawn: 0.6, quake: 0.85, iss: 0.42, moon: 0.17, solarwind: 0.24, aurora: 0.16, humanity: 0.5, asteroid: 0.6 };
const SENDS = { dawn: 0.5, quake: 0.55, iss: 0.6, moon: 0.22, solarwind: 0.35, aurora: 0.75, humanity: 0.35, asteroid: 0.6 };

// Seeded impulse response: a dark 4 s hall. Tone.Reverb uses random noise; this doesn't.
function makeImpulse(raw, seconds = 4.2, seed = 0x5eed) {
  const sr = raw.sampleRate, len = Math.floor(sr * seconds);
  const buf = raw.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const rnd = mulberry32(seed + ch * 7919);
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = t < 0.015 ? 0 : Math.exp(-6.9 * t / 3.4);
      const a = 0.08 + 0.8 * Math.exp(-t * 1.3);
      lp += a * ((rnd() * 2 - 1) * env - lp);
      d[i] = lp;
    }
  }
  return buf;
}

class Pool {
  constructor(n, make, out) {
    this.v = [];
    this.i = 0;
    for (let k = 0; k < n; k++) {
      const pan = new Tone.Panner(0).connect(out);
      const s = make();
      s.connect(pan);
      this.v.push({ s, pan, until: 0 });
    }
  }
  get(time) {
    for (const v of this.v) if (v.until <= time) return v;
    return this.v[this.i++ % this.v.length];
  }
}

export class Performer {
  constructor() {
    this.started = false;
    this.built = false;
    this.muted = Object.fromEntries(LAYERS.map(k => [k, false]));
    this.gains = Object.fromEntries(LAYERS.map(k => [k, LEVELS[k]]));
  }

  // Must be called straight from the tap handler (iOS needs the gesture).
  unlock() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* not supported */ }
    return Tone.start();
  }

  build(key, moon) {
    const raw = Tone.getContext().rawContext;
    this.out = new Tone.Gain(0);
    this.comp = new Tone.Compressor({ threshold: -20, ratio: 3, attack: 0.03, release: 0.35 });
    this.limiter = new Tone.Limiter(-3);
    this.trim = new Tone.Gain(0.78);   // the limiter can overshoot ~2.5 dB when gongs stack
    this.out.chain(this.comp, this.limiter, this.trim, Tone.getDestination());
    this.reverb = new Tone.Convolver({ url: makeImpulse(raw), normalize: true });
    this.reverb.connect(this.out);

    this.bus = {};
    for (const k of LAYERS) {
      const g = new Tone.Gain(this.muted[k] ? 0 : this.gains[k]);
      g.connect(this.out);
      const s = new Tone.Gain(SENDS[k]);
      g.connect(s);
      s.connect(this.reverb);
      this.bus[k] = g;
    }

    // Dawn: glassy FM bells + a soft continuous tone that follows how many people are at sunrise.
    this.dawnPool = new Pool(6, () => new Tone.FMSynth({
      harmonicity: 3.01, modulationIndex: 1.8,
      oscillator: { type: 'sine' }, modulation: { type: 'sine' },
      envelope: { attack: 0.004, decay: 2.0, sustain: 0, release: 1.6 },
      modulationEnvelope: { attack: 0.002, decay: 0.5, sustain: 0, release: 0.5 },
    }), this.bus.dawn);
    this.dawnToneGain = new Tone.Gain(0).connect(this.bus.dawn);
    this.dawnFilter = new Tone.Filter({ type: 'lowpass', frequency: 1400, Q: 0.3 }).connect(this.dawnToneGain);
    this.dawnOscs = [
      new Tone.Oscillator({ type: 'triangle', frequency: 262, volume: -6 }),
      new Tone.Oscillator({ type: 'triangle', frequency: 392, volume: -11 }),
    ];
    this.dawnOscs.forEach(o => o.connect(this.dawnFilter));

    // Earthquakes: inharmonic FM bells; tiny quakes are quiet ticks; M6+ adds a gong.
    this.quakePool = new Pool(5, () => new Tone.FMSynth({
      harmonicity: 1.41, modulationIndex: 9,
      oscillator: { type: 'sine' }, modulation: { type: 'sine' },
      envelope: { attack: 0.002, decay: 3, sustain: 0, release: 3 },
      modulationEnvelope: { attack: 0.002, decay: 0.8, sustain: 0.05, release: 1.2 },
    }), this.bus.quake);
    this.tickPool = new Pool(4, () => new Tone.Synth({
      oscillator: { type: 'sine' }, envelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.05 },
    }), this.bus.quake);
    this.gongPan = new Tone.Panner(0).connect(this.bus.quake);
    this.gong = new Tone.FMSynth({
      harmonicity: 1.4, modulationIndex: 14,
      oscillator: { type: 'sine' }, modulation: { type: 'triangle' },
      envelope: { attack: 0.004, decay: 14, sustain: 0, release: 10 },
      modulationEnvelope: { attack: 0.01, decay: 5, sustain: 0.1, release: 6 },
    }).connect(this.gongPan);
    this.gongSub = new Tone.Synth({
      oscillator: { type: 'sine' }, envelope: { attack: 0.02, decay: 10, sustain: 0, release: 6 },
    }).connect(this.gongPan);

    // ISS: one high voice; chimes at orbital sunrise and sunset.
    this.issPan = new Tone.Panner(0).connect(this.bus.iss);
    this.issFilter = new Tone.Filter({ type: 'lowpass', frequency: 2600, Q: 0.2 });
    this.issVib = new Tone.Vibrato({ frequency: 4.6, depth: 0.06 });
    this.iss = new Tone.Synth({
      oscillator: { type: 'triangle' }, envelope: { attack: 0.7, decay: 0.5, sustain: 0.6, release: 3.2 },
    });
    this.iss.chain(this.issVib, this.issFilter, this.issPan);
    this.chimePool = new Pool(2, () => new Tone.FMSynth({
      harmonicity: 3.5, modulationIndex: 3,
      envelope: { attack: 0.002, decay: 2.5, sustain: 0, release: 2 },
      modulationEnvelope: { attack: 0.002, decay: 0.4, sustain: 0, release: 0.4 },
    }), this.bus.iss);

    // Moon: the drone everything sits on. Fuller as the Moon fills.
    this.moonLevel = new Tone.Gain(1).connect(this.bus.moon);
    this.moonBreath = new Tone.Gain(0).connect(this.moonLevel);
    this.moonLfo = new Tone.LFO({ frequency: 0.045, min: 0.75, max: 1 }).connect(this.moonBreath.gain);
    this.moonPartials = [0.5, 0.2, 0.1].map((amp, i) => {
      const o = new Tone.Oscillator({ type: 'sine', frequency: 65 * (i + 1) });
      const g = new Tone.Gain(amp);
      o.connect(g);
      g.connect(this.moonBreath);
      return { o, g, h: i + 1 };
    });
    this.moonSaw = new Tone.Oscillator({ type: 'sawtooth', frequency: 65 });
    this.moonSawFilter = new Tone.Filter({ type: 'lowpass', frequency: 500, Q: 0.4 });
    this.moonSawGain = new Tone.Gain(0);
    this.moonSaw.chain(this.moonSawFilter, this.moonSawGain, this.moonBreath);

    // Solar wind: a slow pad. Brightness, thickness and tension follow the real wind.
    this.padFilter = new Tone.Filter({ type: 'lowpass', frequency: 600, Q: 0.7, rolloff: -24 });
    this.padTrem = new Tone.Tremolo({ frequency: 0.25, depth: 0, spread: 0 });
    this.padOut = new Tone.Gain(0);
    this.padFilter.chain(this.padTrem, this.padOut, this.bus.solarwind);
    this.padVoices = [0, 1, 2, 3, 4].map(() => {
      const o = new Tone.FatOscillator({ type: 'sawtooth', count: 3, spread: 14, frequency: 130 });
      const g = new Tone.Gain(0);
      o.connect(g);
      g.connect(this.padFilter);
      return { o, g };
    });

    // Aurora: a high, glassy shimmer. Each partial breathes on its own slow LFO.
    this.auroraOut = new Tone.Gain(0).connect(this.bus.aurora);
    this.auroraHp = new Tone.Filter({ type: 'highpass', frequency: 700, Q: 0.3 }).connect(this.auroraOut);
    this.auroraVoices = [0.11, 0.17, 0.23, 0.31].map((rate, i) => {
      const o = new Tone.Oscillator({ type: 'sine', frequency: 880 + i * 110 });
      const g = new Tone.Gain(0);
      const lfo = new Tone.LFO({ frequency: rate, min: 0, max: 0.25, phase: i * 90 }).connect(g.gain);
      o.connect(g);
      g.connect(this.auroraHp);
      return { o, g, lfo };
    });

    // Wikipedia: soft triangle plucks (deterministic: no noise-excited strings).
    this.pluckFilter = new Tone.Filter({ type: 'lowpass', frequency: 3000, Q: 0.2 }).connect(this.bus.humanity);
    this.pluckPool = new Pool(6, () => new Tone.Synth({
      oscillator: { type: 'triangle' }, envelope: { attack: 0.002, decay: 0.35, sustain: 0, release: 0.25 },
    }), this.pluckFilter);

    // Asteroids: one deep metallic gong per close approach.
    this.rockPan = new Tone.Panner(0).connect(this.bus.asteroid);
    this.rock = new Tone.FMSynth({
      harmonicity: 2.76, modulationIndex: 8,
      oscillator: { type: 'sine' }, modulation: { type: 'sine' },
      envelope: { attack: 0.01, decay: 12, sustain: 0, release: 8 },
      modulationEnvelope: { attack: 0.02, decay: 6, sustain: 0.05, release: 6 },
    }).connect(this.rockPan);
    this.rockSub = new Tone.Synth({
      oscillator: { type: 'sine' }, envelope: { attack: 0.05, decay: 9, sustain: 0, release: 6 },
    }).connect(this.rockPan);

    this.built = true;
    this.setKey(key, moon, 0);
  }

  startSources() {
    this.auroraVoices.forEach(v => { v.o.start(); v.lfo.start(); });
    this.padVoices.forEach(v => v.o.start());
    this.padTrem.start();
    this.dawnOscs.forEach(o => o.start());
    this.moonPartials.forEach(p => p.o.start());
    this.moonSaw.start();
    this.moonLfo.start();
  }

  async start(key, moon) {
    if (this.started) return;
    if (!this.built) this.build(key, moon);
    this.startSources();
    this.out.gain.rampTo(1.25, 2.5);
    this.started = true;
  }

  now() { return Tone.now(); }

  // `at` (seconds on the audio clock) lets a whole score be scheduled ahead (Day of Earth).
  setKey(key, voice, rampSec = 8, at = Tone.now()) {
    if (!this.built) return;
    const t = at;
    const f = mtof(voice.midi);
    const ramp = (param, v) => rampSec > 0 ? param.rampTo(v, rampSec, t) : param.setValueAtTime(v, t);
    this.moonPartials.forEach(p => ramp(p.o.frequency, f * p.h));
    ramp(this.moonSaw.frequency, f);
    ramp(this.moonPartials[1].g.gain, 0.14 + 0.12 * voice.richness);
    ramp(this.moonPartials[2].g.gain, 0.05 + 0.1 * voice.richness);
    ramp(this.moonSawGain.gain, 0.02 + 0.09 * voice.richness);
    ramp(this.moonSawFilter.frequency, 320 + 700 * voice.richness);
    ramp(this.moonLevel.gain, voice.level);
    ramp(this.dawnOscs[0].frequency, mtof(60 + key.rootPc));
    ramp(this.dawnOscs[1].frequency, mtof(67 + key.rootPc));
  }

  setDawnLevel(level, at) {
    if (!this.started) return;
    this.dawnToneGain.gain.rampTo(0.015 + level * 0.085, 3, at);
  }

  // mix: { layer: { vol 0..1, mute, solo } }. Any solo silences every layer that isn't soloed.
  setMix(mix) {
    const anySolo = LAYERS.some(k => mix[k] && mix[k].solo);
    for (const k of LAYERS) {
      const m = mix[k] || { vol: 1 };
      const on = anySolo ? !!m.solo : !m.mute;
      this.muted[k] = !on;
      this.gains[k] = LEVELS[k] * (m.vol ?? 1);
      if (this.built) this.bus[k].gain.rampTo(on ? this.gains[k] : 0, 0.25);
    }
  }

  // Aurora shimmer: level 0..1 (from composer.auroraLevel), pitched to the key.
  setAurora(level, midis, rampSec = 20, at = Tone.now()) {
    if (!this.built) return;
    const t = at;
    this.auroraOut.gain.rampTo(level == null ? 0 : 0.05 + 0.95 * level, rampSec, t);
    if (midis) this.auroraVoices.forEach((v, i) => v.o.frequency.rampTo(mtof(midis[i]), Math.min(rampSec, 8), t));
  }

  playPluck(note, time) {
    if (!this.started || this.muted.humanity) return;
    const v = this.pluckPool.get(time);
    v.pan.pan.setValueAtTime(note.pan, time);
    v.until = time + note.dur + 0.3;
    v.s.envelope.decay = note.dur;
    v.s.triggerAttackRelease(mtof(note.midi), note.dur, time, note.vel);
  }

  playAsteroid(note, time) {
    if (!this.started || this.muted.asteroid) return;
    this.rock.envelope.decay = note.decay;
    this.rock.triggerAttackRelease(mtof(note.midi), note.decay * 0.5, time, note.vel);
    this.rockSub.triggerAttackRelease(mtof(note.midi - 12), note.decay * 0.4, time + 0.05, note.vel * 0.6);
  }

  // pad: from composer.solarPad(); null = no data (fade out).
  setPad(pad, rampSec = 20, at = Tone.now()) {
    if (!this.built) return;
    const t = at;
    if (!pad) { this.padOut.gain.rampTo(0, 6, t); return; }
    this.padOut.gain.rampTo(1, rampSec, t);
    this.padFilter.frequency.rampTo(pad.cutoff, rampSec, t);
    const vs = [...pad.voices, pad.tensionVoice];
    vs.forEach((v, i) => {
      const pv = this.padVoices[i];
      pv.o.frequency.rampTo(mtof(v.midi), Math.min(rampSec, 8), t);
      pv.g.gain.rampTo(v.gain, rampSec, t);
      pv.o.spread = pad.spread;
    });
    this.padTrem.depth.rampTo(0.15 + 0.45 * pad.wobble, rampSec, t);
    this.padTrem.frequency.rampTo(0.2 + 1.2 * pad.wobble, rampSec, t);
  }

  playDawn(note, sp, time) {
    if (!this.started || this.muted.dawn) return;
    const v = this.dawnPool.get(time);
    v.pan.pan.setValueAtTime(sp.pan, time);
    v.until = time + note.dur + 1.6;
    v.s.triggerAttackRelease(mtof(note.midi), note.dur, time, note.vel * sp.gain);
  }

  playQuake(note, sp, time) {
    if (!this.started || this.muted.quake) return;
    if (note.kind === 'tick') {
      const v = this.tickPool.get(time);
      v.pan.pan.setValueAtTime(sp.pan, time);
      v.until = time + 0.3;
      v.s.triggerAttackRelease(mtof(note.midi), 0.15, time, note.vel * sp.gain);
      return;
    }
    const v = this.quakePool.get(time);
    v.pan.pan.setValueAtTime(sp.pan, time);
    v.s.envelope.decay = note.decay;
    v.s.envelope.release = note.decay * 0.8;
    v.s.modulationEnvelope.decay = Math.min(1.6, 0.3 + note.decay * 0.25);
    v.until = time + note.decay * 1.4;
    v.s.triggerAttackRelease(mtof(note.midi), note.decay * 0.6, time, note.vel * sp.gain);
    if (note.kind === 'gong') {
      this.gongPan.pan.setValueAtTime(sp.pan, time);
      this.gong.triggerAttackRelease(mtof(note.gongMidi), 8, time + 0.04, 0.8 * sp.gain);
      this.gongSub.triggerAttackRelease(mtof(note.gongMidi - 12), 6, time + 0.04, 0.6 * sp.gain);
    }
  }

  // The finished mix as a MediaStream (Earth Radio records this with MediaRecorder).
  captureStream() {
    const raw = Tone.getContext().rawContext;
    const dest = raw.createMediaStreamDestination();
    Tone.connect(this.trim, dest);
    return dest.stream;
  }

  // A sped-up seismogram (seismo.js) under the quake gong, on the quake layer's bus.
  playSeismo(res, time) {
    if (!this.started || this.muted.quake || !res || !res.samples.length) return;
    const raw = Tone.getContext().rawContext;
    const buf = raw.createBuffer(1, res.samples.length, res.sampleRate);
    buf.copyToChannel(res.samples, 0);
    const src = raw.createBufferSource();
    src.buffer = buf;
    const g = raw.createGain();
    g.gain.value = 0.5;
    src.connect(g);
    Tone.connect(g, this.bus.quake);
    src.start(time);
  }

  playIss(note, sp, time) {
    if (!this.started || this.muted.iss) return;
    this.issPan.pan.rampTo(sp.pan, 0.6, time);
    this.iss.triggerAttackRelease(mtof(note.midi), note.dur, time, note.vel * sp.gain);
  }

  issFollow(pan) {
    if (this.started) this.issPan.pan.rampTo(pan, 0.4);
  }

  chime(midis, sp, time) {
    if (!this.started || this.muted.iss) return;
    midis.forEach((m, i) => {
      const v = this.chimePool.get(time + i * 0.38);
      v.pan.pan.setValueAtTime(sp.pan, time);
      v.until = time + i * 0.38 + 3;
      v.s.triggerAttackRelease(mtof(m), 1.2, time + i * 0.38, 0.22 * sp.gain);
    });
  }
}

// Used by tests: render a scripted passage offline and return the samples.
export async function renderOffline(seconds, key, moon, script) {
  const buf = await Tone.Offline(async () => {
    const p = new Performer();
    p.build(key, moon);
    p.startSources();
    p.out.gain.value = 1.25;
    p.started = true;
    p.setDawnLevel(0.8);
    p.setMix({});
    script(p);
  }, seconds, 2);
  return buf.toArray();
}
