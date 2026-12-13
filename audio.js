/* 第七产房 — 程序化恐怖音效引擎（Web Audio，无外部文件） */
window.HorrorAudio = (function () {
  'use strict';

  var ctx = null;
  var master = null;
  var comp = null;
  var reverb = null;
  var noiseBuf = null;
  var drone = null;
  var muted = false;
  var failed = false;

  /* ---------- 基础 ---------- */

  function ensure() {
    if (ctx || failed) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { failed = true; return null; }
    try {
      ctx = new AC();
    } catch (e) { failed = true; return null; }

    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 18;
    comp.ratio.value = 7;
    comp.attack.value = 0.004;
    comp.release.value = 0.24;

    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(comp);
    comp.connect(ctx.destination);

    reverb = ctx.createConvolver();
    reverb.buffer = impulse(2.6, 3.1);
    var rg = ctx.createGain();
    rg.gain.value = 0.34;
    reverb.connect(rg);
    rg.connect(master);

    noiseBuf = whiteNoise(3.5);
    return ctx;
  }

  function impulse(dur, decay) {
    var rate = ctx.sampleRate;
    var len = Math.max(1, Math.floor(rate * dur));
    var buf = ctx.createBuffer(2, len, rate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      for (var i = 0; i < len; i++) {
        var t = i / len;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
      }
    }
    return buf;
  }

  function whiteNoise(dur) {
    var rate = ctx.sampleRate;
    var len = Math.max(1, Math.floor(rate * dur));
    var buf = ctx.createBuffer(2, len, rate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  function out(node, wet, pan) {
    var p = ctx.createStereoPanner();
    p.pan.value = pan || 0;
    node.connect(p);
    p.connect(master);
    if (wet) {
      var w = ctx.createGain();
      w.gain.value = wet;
      p.connect(w);
      w.connect(reverb);
    }
    return p;
  }

  /* ---------- 噪声与音调原语 ---------- */

  function nz(o) {
    if (!ctx) return;
    var t0 = ctx.currentTime + (o.delay || 0);
    var dur = o.dur || 0.3;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    src.playbackRate.value = o.rate || 1;

    var f = ctx.createBiquadFilter();
    f.type = o.filter || 'bandpass';
    f.frequency.value = o.freq || 500;
    f.Q.value = (o.q === undefined) ? 1 : o.q;
    if (o.freq2) {
      f.frequency.setValueAtTime(o.freq, t0);
      f.frequency.exponentialRampToValueAtTime(Math.max(20, o.freq2), t0 + dur);
    }

    var g = ctx.createGain();
    var peak = Math.max(0.0002, o.gain || 0.1);
    var atk = o.attack || 0.01;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(atk, dur * 0.6));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(f);
    f.connect(g);
    out(g, o.wet || 0, o.pan || 0);

    src.start(t0);
    src.stop(t0 + dur + 0.08);
  }

  function tone(o) {
    if (!ctx) return;
    var t0 = ctx.currentTime + (o.delay || 0);
    var dur = o.dur || 0.4;
    var osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(8, o.freq || 220), t0);
    if (o.freq2) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(8, o.freq2), t0 + dur * (o.glide || 1));
    }
    if (o.detune) osc.detune.value = o.detune;

    var g = ctx.createGain();
    var peak = Math.max(0.0002, o.gain || 0.1);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + (o.attack || 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    var node = osc;
    if (o.filter) {
      var f = ctx.createBiquadFilter();
      f.type = o.filter;
      f.frequency.value = o.ffreq || 800;
      f.Q.value = o.fq || 1;
      osc.connect(f);
      node = f;
    }
    node.connect(g);
    out(g, o.wet || 0, o.pan || 0);

    osc.start(t0);
    osc.stop(t0 + dur + 0.08);
  }

  /* ---------- 环境底噪 ---------- */

  function start() {
    if (!ensure()) return;
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
    if (drone) return;

    var t0 = ctx.currentTime;

    var o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 38.2;
    var o2 = ctx.createOscillator(); o2.type = 'sine';     o2.frequency.value = 27.5;
    var o3 = ctx.createOscillator(); o3.type = 'triangle'; o3.frequency.value = 54.9;

    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 170;
    lp.Q.value = 4;

    var dg = ctx.createGain();
    dg.gain.value = 0.0001;
    dg.gain.exponentialRampToValueAtTime(0.11, t0 + 5);

    o1.connect(lp); o2.connect(lp); o3.connect(lp);
    lp.connect(dg);
    dg.connect(master);

    var bsrc = ctx.createBufferSource();
    bsrc.buffer = noiseBuf;
    bsrc.loop = true;
    var bf = ctx.createBiquadFilter();
    bf.type = 'bandpass'; bf.frequency.value = 480; bf.Q.value = 0.65;
    var bg = ctx.createGain();
    bg.gain.value = 0.0001;
    bsrc.connect(bf); bf.connect(bg); bg.connect(master);
    bg.gain.setValueAtTime(0.0001, t0);
    bg.gain.linearRampToValueAtTime(0.012, t0 + 7);

    /* 呼吸 LFO */
    var lfo = ctx.createOscillator();
    lfo.frequency.value = 0.10;
    var lfoG = ctx.createGain();
    lfoG.gain.value = 0.011;
    lfo.connect(lfoG);
    lfoG.connect(bg.gain);

    o1.start(t0); o2.start(t0); o3.start(t0);
    bsrc.start(t0); lfo.start(t0);

    drone = { o1: o1, o2: o2, o3: o3, lp: lp, dg: dg, bg: bg, bsrc: bsrc, bf: bf, lfo: lfo };
  }

  function setTension(v) {
    if (!drone || !ctx) return;
    v = Math.max(0, Math.min(1, v));
    var t = ctx.currentTime;
    try {
      drone.dg.gain.setTargetAtTime(0.085 + v * 0.24, t, 0.5);
      drone.lp.frequency.setTargetAtTime(150 + v * 1100, t, 0.5);
      drone.o1.detune.setTargetAtTime(v * 110, t, 0.8);
      drone.bsrc.playbackRate.setTargetAtTime(1 + v * 0.35, t, 1.0);
      drone.bg.gain.setTargetAtTime(0.008 + v * 0.05, t, 0.7);
      drone.lfo.frequency.setTargetAtTime(0.1 + v * 0.55, t, 0.9);
    } catch (e) {}
  }

  /* ---------- 具体音效 ---------- */

  function heart(strength) {
    if (!ctx) return;
    var s = strength === undefined ? 1 : strength;
    tone({ type: 'sine', freq: 76, freq2: 33, dur: 0.28, gain: 0.3 * s, attack: 0.008 });
    tone({ type: 'sine', freq: 58, freq2: 27, dur: 0.24, gain: 0.22 * s, attack: 0.012, delay: 0.17 });
    nz({ dur: 0.13, gain: 0.05 * s, filter: 'lowpass', freq: 280, q: 0.8 });
  }

  function step(running) {
    if (!ctx) return;
    var g = running ? 0.055 : 0.024;
    nz({ dur: 0.085, gain: g, filter: 'lowpass', freq: 620 + Math.random() * 420, q: 1.3,
         pan: (Math.random() * 0.4 - 0.2) });
    nz({ dur: 0.05, gain: g * 0.5, filter: 'highpass', freq: 2400, q: 0.7, delay: 0.02,
         pan: (Math.random() * 0.4 - 0.2) });
  }

  function whisper(pan) {
    if (!ctx) return;
    var p = pan || 0;
    var n = 4 + Math.floor(Math.random() * 4);
    for (var i = 0; i < n; i++) {
      var f = 700 + Math.random() * 1200;
      nz({
        dur: 0.07 + Math.random() * 0.1,
        gain: 0.05,
        filter: 'bandpass',
        freq: f, freq2: f * 0.72,
        q: 9,
        pan: p + (Math.random() * 0.36 - 0.18),
        wet: 0.7,
        delay: i * (0.11 + Math.random() * 0.1)
      });
    }
  }

  function growl(pan) {
    if (!ctx) return;
    var d = 1.1 + Math.random() * 0.9;
    tone({ type: 'sawtooth', freq: 64, freq2: 43, dur: d, gain: 0.13,
           filter: 'lowpass', ffreq: 420, fq: 7, pan: pan || 0, wet: 0.4 });
    nz({ dur: d, gain: 0.06, filter: 'lowpass', freq: 320, q: 2.5,
         pan: (pan || 0) * 0.6, wet: 0.35 });
  }

  function scream() {
    if (!ctx) return;
    var p = Math.random() * 1.4 - 0.7;
    nz({ dur: 1.15, gain: 0.5, filter: 'bandpass', freq: 260, freq2: 2700, q: 1.1,
         pan: p, wet: 0.85, attack: 0.004 });
    nz({ dur: 0.5, gain: 0.34, filter: 'highpass', freq: 2100, q: 0.6, pan: -p, wet: 0.5 });
    tone({ type: 'sawtooth', freq: 470, freq2: 1550, dur: 1.0, gain: 0.17,
           filter: 'bandpass', ffreq: 1700, fq: 2, pan: p, wet: 0.7 });
    tone({ type: 'square', freq: 231, freq2: 880, dur: 0.9, gain: 0.09,
           filter: 'lowpass', ffreq: 2200, pan: -p, wet: 0.6 });
    tone({ type: 'sine', freq: 92, freq2: 26, dur: 1.7, gain: 0.5, wet: 0.4 });
    for (var i = 0; i < 6; i++) {
      nz({ dur: 0.07, gain: 0.16, filter: 'bandpass', freq: 380 + i * 430, q: 4,
           delay: i * 0.065, pan: p * 0.5 });
    }
  }

  function sting() {
    if (!ctx) return;
    var f = 1700 + Math.random() * 700;
    tone({ type: 'sawtooth', freq: f, freq2: f * 1.5, dur: 1.5, gain: 0.05,
           filter: 'highpass', ffreq: 900, wet: 0.9, attack: 0.01 });
    tone({ type: 'sawtooth', freq: f * 1.07, freq2: f * 1.62, dur: 1.5, gain: 0.045,
           filter: 'highpass', ffreq: 900, wet: 0.9, attack: 0.012 });
    tone({ type: 'sine', freq: 57, freq2: 31, dur: 2.1, gain: 0.34, wet: 0.5 });
  }

  function pickup() {
    if (!ctx) return;
    nz({ dur: 0.34, gain: 0.13, filter: 'bandpass', freq: 1250, freq2: 170, q: 2.4, wet: 0.55 });
    tone({ type: 'sine', freq: 185, freq2: 68, dur: 0.5, gain: 0.12 });
    tone({ type: 'triangle', freq: 300, freq2: 880, dur: 0.55, gain: 0.045, delay: 0.05, wet: 0.85 });
    tone({ type: 'sine', freq: 1240, freq2: 620, dur: 0.28, gain: 0.03, delay: 0.12, wet: 0.9 });
  }

  function door() {
    if (!ctx) return;
    nz({ dur: 1.9, gain: 0.1, filter: 'bandpass', freq: 420, freq2: 110, q: 3, wet: 1.0, attack: 0.35 });
    tone({ type: 'sawtooth', freq: 108, freq2: 52, dur: 2.0, gain: 0.07,
           filter: 'lowpass', ffreq: 620, fq: 8, wet: 0.85, attack: 0.3 });
    nz({ dur: 0.4, gain: 0.12, filter: 'highpass', freq: 3200, q: 0.6, delay: 1.1, wet: 0.6 });
  }

  function breath() {
    if (!ctx) return;
    nz({ dur: 1.1, gain: 0.055, filter: 'bandpass', freq: 720, freq2: 300, q: 1.5,
         attack: 0.28, wet: 0.6 });
    nz({ dur: 0.9, gain: 0.03, filter: 'bandpass', freq: 480, freq2: 200, q: 2,
         attack: 0.35, wet: 0.5, delay: 1.35 });
  }

  function pa() {
    if (!ctx) return;
    tone({ type: 'sine', freq: 880, dur: 0.12, gain: 0.05, wet: 0.4 });
    tone({ type: 'sine', freq: 660, dur: 0.2, gain: 0.045, delay: 0.13, wet: 0.4 });
    nz({ dur: 0.6, gain: 0.028, filter: 'bandpass', freq: 1400, q: 1.4, wet: 0.9, delay: 0.36, attack: 0.06 });
    nz({ dur: 1.8, gain: 0.007, filter: 'highpass', freq: 3200, wet: 0.5, delay: 0.3 });
    tone({ type: 'sawtooth', freq: 120, freq2: 96, dur: 1.4, gain: 0.012,
           filter: 'bandpass', ffreq: 700, fq: 3, wet: 0.8, delay: 0.4 });
  }

  function click() {
    if (!ctx) return;
    tone({ type: 'square', freq: 1250, freq2: 380, dur: 0.07, gain: 0.025 });
  }

  function squelch() {
    if (!ctx) return;
    nz({ dur: 0.5, gain: 0.08, filter: 'bandpass', freq: 380, freq2: 90, q: 4, wet: 0.3, attack: 0.02 });
    tone({ type: 'sine', freq: 120, freq2: 40, dur: 0.6, gain: 0.07 });
  }

  function setMuted(m) {
    muted = !!m;
    if (master && ctx) {
      try {
        master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.08);
      } catch (e) {}
    }
    return muted;
  }

  function resume() {
    if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
  }

  return {
    start: start, resume: resume,
    setTension: setTension,
    heart: heart, step: step, whisper: whisper, growl: growl,
    scream: scream, sting: sting, pickup: pickup, door: door,
    breath: breath, click: click, squelch: squelch, pa: pa,
    setMuted: setMuted,
    isMuted: function () { return muted; }
  };
})();
