// All sound is synthesised live with the Web Audio API. One 16th-note
// sequencer runs for the whole game on its own look-ahead timer (independent
// of physics and rendering); stages only switch layers on and off, and they
// do so on bar lines so the music never restarts or stumbles.

const A1 = 55;
const hz = (semi) => A1 * Math.pow(2, semi / 12);
const _ = null;
const PENT = [0, 3, 5, 7, 10];          // A minor pentatonic
const PENT_MAJ = [0, 2, 4, 7, 9];       // A major pentatonic (xmas)
const BPM = [126, 126, 132, 138, 138, 140, 148, 138];

const BEEP_BASS = [0, _, _, 0, _, _, 0, _, 3, _, _, 0, _, 5, _, _];
const ACID_A = [0, 0, 12, 0, 3, 0, 0, 10, 0, 12, 0, 3, 5, 0, 7, _];
const ACID_B = [0, 12, 0, 0, 7, 0, 10, 0, 0, 12, 3, 0, 5, 5, 7, 12];
const ACID_C = [0, 12, 0, 15, 0, 12, 10, 0, 12, 0, 7, 12, 0, 3, 5, 10];
const ACCENT = [0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0];
const SLIDE = [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0];
const ARP = [24, 27, 31, 34, 36, 34, 31, 27];
const DESK_BASS = [0, _, 7, _, 12, _, 7, _, 5, _, 12, _, 7, _, 10, 12];
const DESK_CHORDS = [[3, 7, 10, 14], [0, 3, 7, 10], [-4, 0, 3, 7], [-2, 2, 5, 9]]; // C, Am, F, G colours
const XMAS_ROOTS = [0, -3, 5, 7];        // A, F#m, D, E
const XMAS_BASS = [0, _, 12, _, 0, _, 12, 0, _, 0, 12, _, 7, _, 12, _];
// Original eight-bar bell tune, one entry per 8th note, semitones above A4.
const XMAS_TUNE = [
  7, _, 4, 7, 12, _, 7, _,   9, _, 12, 9, 4, _, _, _,
  5, _, 9, 12, 17, _, 12, 9,   7, _, 11, 14, 19, _, _, _,
  16, _, 12, 7, 16, _, 14, 12,   12, _, 9, 4, 12, _, 11, 9,
  9, 12, 17, _, 16, 14, 12, _,   14, _, 11, 14, 12, _, _, _,
];

export class AudioEngine {
  constructor() {
    this.ctx = null; this.muted = false;
    this.stage = 0; this.pending = 0; this.step = 0; this.next = 0; this.bpm = BPM[0];
    this.beats = []; this.lastSfx = {}; this.lastBass = hz(12);
  }

  /** Must be called from a user gesture. Safe to call repeatedly (also resumes). */
  async init() {
    if (!this.ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return;
      const ctx = (this.ctx = new AC());
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -14; limiter.knee.value = 6; limiter.ratio.value = 14;
      limiter.attack.value = 0.003; limiter.release.value = 0.12;
      this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.55;
      this.master.connect(limiter); limiter.connect(ctx.destination);
      this.delay = ctx.createDelay(1); this.delay.delayTime.value = 0.33;
      const fb = ctx.createGain(); fb.gain.value = 0.36;
      const wet = ctx.createGain(); wet.gain.value = 0.3;
      this.delay.connect(fb); fb.connect(this.delay); this.delay.connect(wet); wet.connect(this.master);
      const len = ctx.sampleRate * 1.5;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.timer = setInterval(() => this.tick(), 25);
    }
    await this.ctx.resume();
  }

  suspend() { this.ctx?.suspend(); }
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.02);
  }
  /** Queue a stage change; it takes effect on the next bar line. */
  setStage(n, now = false) {
    this.pending = n;
    if (now) { this.stage = n; this.bpm = BPM[n]; }
  }

  /** 0..1 pulse that peaks on every beat, for beat-synced visuals. */
  pulse() {
    if (!this.ctx || !this.stage || this.ctx.state !== 'running') return 0;
    const now = this.ctx.currentTime;
    while (this.beats.length > 1 && this.beats[1] <= now) this.beats.shift();
    const t = this.beats[0];
    if (t === undefined || t > now) return 0;
    return Math.exp(-(now - t) * this.bpm / 60 * 3.2);
  }

  // ---- voices ----------------------------------------------------------
  tone(type, f, t, dur, vol, o = {}) {
    const ctx = this.ctx;
    if (!ctx) return;
    t = Math.max(t ?? ctx.currentTime, ctx.currentTime);
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(o.from ?? f, t);
    if (o.from) osc.frequency.exponentialRampToValueAtTime(f, t + (o.glide ?? dur));
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + dur);
    if (o.hard) { // 1-bit beeper: no envelope, just on/off
      g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(0, t + dur);
    } else {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + (o.attack ?? 0.004));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    let out = osc;
    if (o.cutoff) {
      const fl = ctx.createBiquadFilter();
      fl.type = 'lowpass'; fl.Q.value = o.q ?? 1;
      fl.frequency.setValueAtTime(Math.min(12000, o.cutoff * (o.env ?? 1)), t);
      if (o.env) fl.frequency.exponentialRampToValueAtTime(o.cutoff, t + dur * 0.7);
      osc.connect(fl); out = fl;
    }
    out.connect(g); g.connect(this.master);
    if (o.send) { const s = ctx.createGain(); s.gain.value = o.send; g.connect(s); s.connect(this.delay); }
    osc.start(t); osc.stop(t + dur + 0.03);
  }

  hiss(t, dur, vol, freq, type = 'highpass', q = 0.7, sweepTo) {
    const ctx = this.ctx;
    if (!ctx) return;
    t = Math.max(t ?? ctx.currentTime, ctx.currentTime);
    const src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; src.loop = true;
    fl.type = type; fl.frequency.setValueAtTime(freq, t); fl.Q.value = q;
    if (sweepTo) fl.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl); fl.connect(g); g.connect(this.master);
    src.start(t, Math.random()); src.stop(t + dur + 0.02);
  }

  kick(t, vol = 0.9) {
    this.tone('sine', 46, t, 0.24, vol, { from: 165, glide: 0.07, attack: 0.002 });
    this.tone('triangle', 60, t, 0.03, vol * 0.35, { from: 900, glide: 0.02, attack: 0.001 });
  }
  clap(t, vol = 0.3) {
    for (const d of [0, 0.011, 0.023]) this.hiss(t + d, 0.11, vol * (d ? 0.6 : 1), 1500, 'bandpass', 1.2);
  }
  bell(t, f, vol = 0.14) {
    const ctx = this.ctx;
    if (!ctx) return;
    t = Math.max(t ?? ctx.currentTime, ctx.currentTime);
    const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain(), s = ctx.createGain();
    car.frequency.value = f; mod.frequency.value = f * 3.51;
    mg.gain.setValueAtTime(f * 2.2, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.7);
    mod.connect(mg); mg.connect(car.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    s.gain.value = 0.35;
    car.connect(g); g.connect(this.master); g.connect(s); s.connect(this.delay);
    car.start(t); mod.start(t); car.stop(t + 1); mod.stop(t + 1);
  }
  acid(t, semi, stepDur, bar, i, bright) {
    const f = hz(semi + 12);
    const sweep = 0.5 + 0.5 * Math.sin(bar * 0.39 + i * 0.05);
    const cutoff = 260 + (700 + bright * 1500) * sweep;
    const acc = ACCENT[i];
    this.tone('sawtooth', f, t, stepDur * (SLIDE[i] ? 1.6 : 0.92), acc ? 0.3 : 0.2, {
      cutoff, q: 13 + bright * 5, env: acc ? 6 : 3.2,
      from: SLIDE[i] ? this.lastBass : undefined, glide: stepDur * 0.5,
    });
    this.lastBass = f;
  }

  // ---- sequencer -------------------------------------------------------
  tick() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (this.next < now - 0.25) this.next = now + 0.03;
    while (this.next < now + 0.13) {
      const i = this.step % 16;
      if (i === 0 && this.pending !== this.stage) {
        this.stage = this.pending; this.bpm = BPM[this.stage];
        this.delay.delayTime.setTargetAtTime(60 / this.bpm * 0.75, this.next, 0.05);
      }
      if (i % 4 === 0) { this.beats.push(this.next); if (this.beats.length > 12) this.beats.shift(); }
      try { this.playStep(this.step, i, this.next); } catch { /* never let one bad voice stop the clock */ }
      this.next += 60 / this.bpm / 4;
      this.step++;
    }
  }

  playStep(step, i, t) {
    const st = this.stage, bar = step >> 4, sd = 60 / this.bpm / 4;
    if (!st) return;
    const turning = this.pending !== st && i >= 8;
    if (turning) { // fill into the next stage: snare roll plus a noise riser
      if (i === 8) this.hiss(t, sd * 8, 0.12, 400, 'bandpass', 2, 9000);
      if (i >= 12 || i % 2 === 0) this.hiss(t, 0.07, 0.1 + (i - 8) * 0.02, 2200, 'bandpass', 0.9);
    }
    if (st === 1) {
      // The beeper is still in charge: square waves only, no envelopes.
      if (i % 4 === 0) this.tone('square', 45, t, 0.05, 0.16, { from: 130, glide: 0.04, hard: true });
      if (i % 4 === 2) this.tone('square', 3520, t, 0.012, 0.03, { hard: true });
      const n = BEEP_BASS[i];
      if (n !== null) this.tone('square', hz(n + 12), t, sd * 0.8, 0.1, { hard: true });
      if (bar >= 4 && bar % 2 === 1 && i >= 8) this.tone('square', hz([36, 39, 43, 48][i % 4]), t, sd * 0.5, 0.045, { hard: true });
      return;
    }
    // Drums
    const four = i % 4 === 0;
    if (st === 5) { if (i === 0 || i === 8 || i === 11) this.kick(t, 0.8); }
    else if (four || (st === 6 && i === 14 && bar % 2)) this.kick(t, st === 4 ? 0.7 : 0.9);
    if (i % 4 === 2) this.hiss(t, st >= 3 && i % 8 === 6 ? 0.16 : 0.045, 0.085, 7000);
    else if (!four && st !== 4) this.hiss(t, 0.02, 0.03, 9000);
    if ((i === 4 || i === 12) && st !== 5) this.clap(t, st === 4 ? 0.2 : 0.3);
    if (st === 6 && bar % 4 === 3 && i >= 8) this.hiss(t, 0.06, 0.12, 2400, 'bandpass', 0.9);

    // Bass and leads
    if (st === 2) { const n = ACID_A[i]; if (n !== null) this.acid(t, n, sd, bar, i, 0.25); }
    else if (st === 3) {
      const n = (bar % 4 < 2 ? ACID_A : ACID_B)[i];
      if (n !== null) this.acid(t, n, sd, bar, i, 0.55);
      if (i % 2 === 0 && bar % 4 >= 2) this.tone('square', hz(ARP[(step >> 1) % 8]), t, sd * 1.4, 0.04, { cutoff: 2600, send: 0.5 });
    } else if (st === 4) {
      const n = DESK_BASS[i];
      if (n !== null) this.tone('triangle', hz(n + 15), t, sd * 1.5, 0.3, {});
      if (i === 0 || i === 6) for (const c of DESK_CHORDS[bar % 4]) this.tone('triangle', hz(c + 36), t, sd * 5, 0.05, { attack: 0.02, send: 0.6 });
      if (bar % 2 === 1 && i >= 10 && i % 2 === 0) this.tone('sine', hz(DESK_CHORDS[bar % 4][(i >> 1) % 4] + 48), t, 0.25, 0.06, { send: 0.7 });
    } else if (st === 5) {
      if (bar >= 2) { const n = ACID_A[i]; if (n !== null && i % 2 === 0) this.acid(t, n, sd, bar, i, 0.1); }
      if ((step * 7) % 5 === 0) {
        const f = hz(36 + PENT[(step * 3) % 5] + 12 * ((step >> 2) % 2));
        this.tone('square', f * 0.5, t, 0.12, 0.035, { from: f, glide: 0.1, send: 0.6, cutoff: 3000 });
      }
    } else if (st === 6) {
      const n = (bar % 2 ? ACID_C : ACID_B)[i];
      if (n !== null) this.acid(t, n, sd, bar, i, 1);
      this.tone('square', hz(ARP[(step + (bar % 2 ? 3 : 0)) % 8] + (i % 4 === 3 ? 12 : 0)), t, sd * 0.8, 0.032, { cutoff: 3400, send: 0.5 });
    } else if (st === 7) {
      const root = XMAS_ROOTS[bar % 4];
      const n = XMAS_BASS[i];
      if (n !== null) this.tone('sawtooth', hz(root + n + 12), t, sd * 0.9, 0.2, { cutoff: 500 + 700 * (0.5 + 0.5 * Math.sin(bar * 0.5)), q: 10, env: 3.5 });
      if (i % 2 === 0) {
        this.hiss(t, 0.05, i % 4 === 2 ? 0.06 : 0.035, 8200, 'bandpass', 3); // sleigh shake
        const m = XMAS_TUNE[((bar % 8) * 8 + (i >> 1))];
        if (m !== null) this.bell(t, hz(m + 36));
      }
    }
  }

  // ---- sound effects ---------------------------------------------------
  ok(name, gap) {
    if (!this.ctx || this.ctx.state !== 'running') return false;
    const now = this.ctx.currentTime;
    if (now - (this.lastSfx[name] ?? -1) < gap) return false;
    this.lastSfx[name] = now;
    return true;
  }
  /** Classic stages use the raw on/off beeper; later stages are filtered and tuned to the track. */
  brick(stage, combo, dead) {
    if (!this.ok('brick', 0.028)) return;
    if (stage === 0) return this.tone('square', dead ? 880 : 440, null, 0.04, 0.11, { hard: true });
    const scale = stage === 7 ? PENT_MAJ : PENT;
    const k = Math.min(combo, 17);
    const f = hz(24 + scale[k % 5] + 12 * Math.floor(k / 5));
    if (stage === 1) return this.tone('square', f, null, 0.05, 0.1, { hard: true });
    if (stage === 7) return this.bell(null, f * 2, 0.09);
    this.tone('square', f, null, dead ? 0.11 : 0.05, 0.085, { cutoff: 2600 + combo * 120, send: 0.35 });
  }
  paddle(stage) {
    if (!this.ok('paddle', 0.03)) return;
    if (stage <= 1) return this.tone('square', 330, null, 0.045, 0.11, { hard: true });
    this.tone('triangle', 110, null, 0.09, 0.3, { from: 300, glide: 0.05 });
  }
  wall(stage) {
    if (!this.ok('wall', 0.05)) return;
    if (stage <= 1) return this.tone('square', 165, null, 0.025, 0.09, { hard: true });
    this.tone('square', 1320, null, 0.02, 0.025, { cutoff: 3000 });
  }
  launch(stage) { this.tone('square', 660, null, 0.09, 0.09, { from: 220, glide: 0.08, hard: stage <= 1 }); }
  lost(stage) {
    const t = this.ctx?.currentTime;
    if (t === undefined) return;
    if (stage <= 1) [392, 330, 262, 196, 131].forEach((f, k) => this.tone('square', f, t + k * 0.09, 0.085, 0.12, { hard: true }));
    else { this.tone('sawtooth', 50, t, 0.6, 0.25, { from: 520, glide: 0.55, cutoff: 1800 }); this.hiss(t, 0.4, 0.12, 3000, 'lowpass', 1, 200); }
  }
  power(kind) {
    const t = this.ctx?.currentTime;
    if (t === undefined) return;
    const notes = kind === 'L' || kind === 'D' ? [36, 40, 43, 48, 52, 55] : kind === 'S' ? [48, 43, 40, 36] : [36, 43, 48, 55];
    notes.forEach((n, k) => this.tone('square', hz(n), t + k * 0.055, 0.09, 0.07, { cutoff: 4000, send: 0.4 }));
  }
  invader() {
    if (!this.ok('inv', 0.04)) return;
    const t = this.ctx.currentTime;
    this.tone('square', 90, t, 0.18, 0.1, { from: 1400, glide: 0.16, cutoff: 3500, send: 0.3 });
    this.hiss(t, 0.12, 0.1, 1800, 'bandpass', 1);
  }
  march(n) { this.tone('square', hz([12, 15, 10, 13][n % 4]), null, 0.07, 0.13, { cutoff: 700 }); }
  /** A stern two-note system chord for the giant error window. */
  error() {
    if (!this.ok('error', 0.06)) return;
    const t = this.ctx.currentTime;
    for (const f of [311, 233, 156]) this.tone('square', f, t, 0.22, 0.09, { cutoff: 1800, send: 0.3 });
  }
  shot() { this.tone('square', 180, null, 0.14, 0.08, { from: 1500, glide: 0.13, cutoff: 5000 }); }
  /** Soft patter under the bullet curtain, climbing as it goes. */
  danmaku(n) { this.tone('triangle', hz(36 + PENT[(n >> 1) % 5] + 12 * ((n >> 3) % 2)), null, 0.06, 0.06, { send: 0.4 }); }
  bauble() { const t = this.ctx?.currentTime; if (t === undefined) return; this.bell(t, 1760, 0.12); this.bell(t + 0.07, 2637, 0.09); }
  glitch() {
    const t = this.ctx?.currentTime;
    if (t === undefined || !this.ok('glitch', 0.2)) return;
    for (let k = 0; k < 7; k++) this.tone('square', 110 * (1 + ((k * 7) % 11)), t + k * 0.022, 0.02, 0.06, { hard: true });
  }
  clear() {
    const t = this.ctx?.currentTime;
    if (t === undefined) return;
    [36, 40, 43, 48, 43, 48, 52, 60].forEach((n, k) => this.tone('square', hz(n), t + k * 0.06, 0.08, 0.08, { cutoff: 5000, send: 0.4 }));
  }
  /** Opening beeper fanfare: fast alternation fakes chords on a 1-bit speaker. */
  jingle() {
    const t = this.ctx?.currentTime;
    if (t === undefined) return;
    const seq = [[31, 36], [31, 36], [34, 38], [36, 43], [38, 43], [36, 43], [43, 48], [43, 48]];
    seq.forEach(([a, b], k) => {
      for (let j = 0; j < 4; j++) this.tone('square', hz(j % 2 ? b : a), t + k * 0.11 + j * 0.026, 0.024, 0.1, { hard: true });
    });
  }
}
