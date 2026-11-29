/** Procedural WebAudio: synthesized SFX + an evolving dark ambient score. No files to download. */
export class Audio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private noiseBuf!: AudioBuffer;
  private tension = 0;
  private tensionGain: GainNode | null = null;
  private last = new Map<string, number>();
  volume = { music: 0.55, sfx: 0.8 };

  unlock() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC();
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0.9;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp).connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = this.volume.sfx; this.sfx.connect(this.master);
    this.music = c.createGain(); this.music.gain.value = this.volume.music; this.music.connect(this.master);
    this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.startScore();
  }

  setVolumes(music: number, sfx: number) {
    this.volume = { music, sfx };
    if (!this.ctx) return;
    this.music.gain.value = music;
    this.sfx.gain.value = sfx;
  }

  /** 0..1 — combat intensity raises the score's pulse layer. */
  setTension(t: number) {
    this.tension = t;
    if (this.tensionGain && this.ctx) this.tensionGain.gain.setTargetAtTime(t * 0.35, this.ctx.currentTime, 1.2);
  }

  private env(g: GainNode, t: number, a: number, peak: number, dec: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }

  private noise(dur: number, filterType: BiquadFilterType, freq: number, q = 1, gain = 0.5, out?: AudioNode, pan = 0) {
    const c = this.ctx!, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); this.env(g, t, 0.003, gain, dur);
    const p = c.createStereoPanner(); p.pan.value = pan;
    s.connect(f).connect(g).connect(p).connect(out ?? this.sfx);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
    return f;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, gain: number, pan = 0) {
    const c = this.ctx!, t = c.currentTime;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    const g = c.createGain(); this.env(g, t, 0.004, gain, dur);
    const p = c.createStereoPanner(); p.pan.value = pan;
    o.connect(g).connect(p).connect(this.sfx);
    o.start(t); o.stop(t + dur + 0.05);
  }

  /** Shard pickup: each pickup in a streak climbs a major scale, which is what makes trails so moreish. */
  chime(step: number, prime = false) {
    if (!this.ctx) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const n = scale[Math.min(step, scale.length - 1)] + Math.floor(Math.max(0, step - scale.length + 1) / 3);
    const f = 880 * Math.pow(2, n / 12);
    this.tone("sine", f, f, 0.16, 0.13);
    this.tone("triangle", f * 2, f * 2, 0.08, 0.05);
    if (prime) [0, 4, 7, 12].forEach((k, i) => setTimeout(() => this.tone("triangle", 660 * Math.pow(2, k / 12), 660 * Math.pow(2, k / 12), 0.3, 0.16), i * 70));
  }

  /** pan: -1..1, dist: attenuates distant sounds */
  play(name: string, pan = 0, dist = 0) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if ((this.last.get(name) ?? 0) > now - 0.03) return; // de-dupe bursts
    this.last.set(name, now);
    const v = Math.max(0.08, 1 - dist / 70);
    switch (name) {
      case "shot": this.tone("sawtooth", 1400, 180, 0.12, 0.25 * v, pan); this.noise(0.08, "highpass", 2500, 1, 0.25 * v, undefined, pan); break;
      case "enemyShot": this.tone("square", 520, 90, 0.22, 0.12 * v, pan); break;
      case "hit": this.noise(0.06, "bandpass", 3200, 4, 0.35 * v, undefined, pan); this.tone("square", 900, 400, 0.05, 0.08 * v, pan); break;
      case "hurt": this.tone("sawtooth", 220, 60, 0.25, 0.3); this.noise(0.2, "lowpass", 900, 1, 0.4); break;
      case "punch": this.noise(0.12, "lowpass", 600, 1, 0.8 * v, undefined, pan); this.tone("sine", 140, 40, 0.15, 0.6 * v, pan); break;
      case "whoosh": this.noise(0.22, "bandpass", 1200, 2, 0.25); break;
      case "explode": this.noise(0.9, "lowpass", 700, 0.8, 0.9 * v, undefined, pan); this.tone("sine", 90, 25, 0.8, 0.7 * v, pan); break;
      case "step": this.noise(0.05, "lowpass", 380, 1, 0.12); break;
      case "land": this.noise(0.12, "lowpass", 300, 1, 0.35); break;
      case "jump": this.tone("triangle", 200, 420, 0.12, 0.12); break;
      case "dash": this.noise(0.3, "bandpass", 800, 1.5, 0.4); this.tone("sawtooth", 160, 640, 0.2, 0.08); break;
      case "pickup": this.tone("triangle", 880, 1760, 0.12, 0.2); break;
      case "battery": this.tone("sine", 440, 880, 0.25, 0.25); this.tone("sine", 660, 1320, 0.3, 0.15); break;
      case "repair": this.tone("sine", 523, 1046, 0.3, 0.22); break;
      case "empty": this.tone("square", 180, 160, 0.08, 0.1); break;
      case "alarm": for (let i = 0; i < 3; i++) setTimeout(() => this.tone("square", 760, 520, 0.35, 0.15), i * 420); break;
      case "uplink": this.tone("sine", 330, 990, 1.2, 0.25); this.tone("triangle", 495, 1485, 1.4, 0.15); break;
      case "upgrade": [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone("triangle", f, f, 0.25, 0.2), i * 90)); break;
      case "death": this.tone("sawtooth", 400, 30, 1.6, 0.35); this.noise(1.2, "lowpass", 500, 1, 0.5); break;
      case "confirmOpen": this.tone("sine", 196, 164, 0.2, 0.09); break;
      // short power-down: the death cue, quieter, for a confirmed save wipe
      case "powerdown": this.tone("sawtooth", 400, 30, 0.85, 0.14); this.noise(0.6, "lowpass", 500, 1, 0.18); break;
      case "trail": [784, 988, 1175, 1568].forEach((f, i) => setTimeout(() => this.tone("sine", f, f, 0.18, 0.14), i * 55)); break;
      case "core": [392, 523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => { this.tone("triangle", f, f, 0.5, 0.18); this.tone("sine", f * 2, f * 2, 0.4, 0.06); }, i * 85)); break;
      case "ui": this.tone("triangle", 1200, 1000, 0.05, 0.08); break;
    }
  }

  // ------------------------------------------------------------- score

  private startScore() {
    const c = this.ctx!;
    const verb = c.createConvolver();
    const len = c.sampleRate * 4, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    verb.buffer = ir;
    const wet = c.createGain(); wet.gain.value = 0.6;
    verb.connect(wet).connect(this.music);

    // drone: detuned saws through a slowly sweeping filter
    const filt = c.createBiquadFilter(); filt.type = "lowpass"; filt.frequency.value = 380; filt.Q.value = 3;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.035;
    const lfoAmt = c.createGain(); lfoAmt.gain.value = 260;
    lfo.connect(lfoAmt).connect(filt.frequency); lfo.start();
    const droneGain = c.createGain(); droneGain.gain.value = 0.12;
    filt.connect(droneGain); droneGain.connect(this.music); droneGain.connect(verb);
    for (const [f, det] of [[41.2, 0], [41.2, 7], [61.7, -5], [82.4, 3]]) {
      const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; o.detune.value = det;
      o.connect(filt); o.start();
    }
    // tension pulse: filtered 16th-note throb that rises during combat
    this.tensionGain = c.createGain(); this.tensionGain.gain.value = 0;
    const pulseFilt = c.createBiquadFilter(); pulseFilt.type = "lowpass"; pulseFilt.frequency.value = 900;
    const pulseOsc = c.createOscillator(); pulseOsc.type = "square"; pulseOsc.frequency.value = 82.4;
    const pulseAmp = c.createGain(); pulseAmp.gain.value = 0;
    const trem = c.createOscillator(); trem.type = "square"; trem.frequency.value = 7.5;
    const tremAmt = c.createGain(); tremAmt.gain.value = 0.5;
    trem.connect(tremAmt).connect(pulseAmp.gain);
    pulseOsc.connect(pulseAmp).connect(pulseFilt).connect(this.tensionGain).connect(this.music);
    pulseOsc.start(); trem.start();

    // sparse, melancholic bell notes over the drone
    const scale = [329.6, 392, 440, 493.9, 587.3, 659.3, 784];
    const bell = () => {
      if (!this.ctx) return;
      const t = c.currentTime, f = scale[Math.floor(Math.random() * scale.length)] / (Math.random() < 0.5 ? 2 : 1);
      for (const [mul, g0] of [[1, 0.06], [2.76, 0.02], [5.4, 0.008]]) {
        const o = c.createOscillator(); o.type = "sine"; o.frequency.value = f * mul;
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(g0, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 5);
        o.connect(g); g.connect(verb); g.connect(this.music);
        o.start(t); o.stop(t + 5.2);
      }
      setTimeout(bell, 2500 + Math.random() * 6000 * (1 - this.tension * 0.6));
    };
    setTimeout(bell, 3000);
    // distant city: wind + occasional sirens
    const wind = c.createBufferSource(); wind.buffer = this.noiseBuf; wind.loop = true;
    const wf = c.createBiquadFilter(); wf.type = "bandpass"; wf.frequency.value = 400; wf.Q.value = 0.6;
    const wg = c.createGain(); wg.gain.value = 0.05;
    wind.connect(wf).connect(wg).connect(this.music); wind.start();
    const siren = () => {
      if (!this.ctx) return;
      const t = c.currentTime, o = c.createOscillator(); o.type = "triangle";
      o.frequency.setValueAtTime(500, t);
      for (let k = 0; k < 4; k++) { o.frequency.linearRampToValueAtTime(760, t + k * 1.6 + 0.8); o.frequency.linearRampToValueAtTime(500, t + k * 1.6 + 1.6); }
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.012, t + 1.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 6.4);
      const p = c.createStereoPanner(); p.pan.value = Math.random() * 2 - 1;
      o.connect(g).connect(p).connect(verb); o.start(t); o.stop(t + 6.5);
      setTimeout(siren, 25000 + Math.random() * 40000);
    };
    setTimeout(siren, 12000);
  }
}

export const audio = new Audio();
