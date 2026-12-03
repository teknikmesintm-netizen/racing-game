// Synthesised sound: no audio files, no network. A WebAudio engine hum whose pitch
// follows speed, a filtered-noise skid, and countdown beeps. Silent (and safe) anywhere
// there is no AudioContext — the smoke test runs this module in Node.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let skidSource = null;
  let skidGain = null;
  let skidFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (ctx || typeof window === 'undefined') return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineGain.connect(ctx.destination);
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 60;
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.frequency.value = 30;
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.4;
    engineOsc.connect(engineGain);
    engineOsc2.connect(osc2Gain);
    osc2Gain.connect(engineGain);
    engineOsc.start();
    engineOsc2.start();
    // Skid: looped white noise through a band-pass filter.
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    skidSource = ctx.createBufferSource();
    skidSource.buffer = buffer;
    skidSource.loop = true;
    skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 900;
    skidFilter.Q.value = 1.2;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    skidSource.connect(skidFilter);
    skidFilter.connect(skidGain);
    skidGain.connect(ctx.destination);
    skidSource.start();
    started = true;
  }

  function beep(freq, when, dur) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(0.25, when + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(when);
    osc.stop(when + dur + 0.05);
  }

  return {
    /** Call from a user gesture: browsers only let audio start after one. */
    unlock() {
      ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = muted ? 0 : engineGain.gain.value;
      if (skidGain) skidGain.gain.value = 0;
      return muted;
    },
    /** Engine pitch follows speed; call every frame while racing. */
    engine(speed, racing) {
      if (!ctx || muted || !started) return;
      const t = ctx.currentTime;
      const f = 55 + (speed / 320) * 165;
      engineOsc.frequency.setTargetAtTime(f, t, 0.05);
      engineOsc2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
      engineGain.gain.setTargetAtTime(racing ? 0.05 + (speed / 320) * 0.05 : 0.02, t, 0.1);
    },
    skid(on) {
      if (!ctx || !skidGain) return;
      skidGain.gain.setTargetAtTime(on && !muted ? 0.08 : 0, ctx.currentTime, 0.06);
    },
    countdownBeep(final) {
      ensure();
      if (!ctx) return;
      beep(final ? 880 : 440, ctx.currentTime, final ? 0.5 : 0.18);
    },
    wallThud() {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(120, t);
      osc.frequency.exponentialRampToValueAtTime(45, t + 0.15);
      gain.gain.setValueAtTime(0.3, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    },
  };
}
