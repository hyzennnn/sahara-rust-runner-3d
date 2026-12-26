export class DesertAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;

  // Multi-layered V8 muscle engine nodes
  private engineSubOsc: OscillatorNode | null = null;
  private engineSawOscA: OscillatorNode | null = null;
  private engineSawOscB: OscillatorNode | null = null;
  private engineTriOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private lfoGain: GainNode | null = null;

  // Environmental & action loops
  private nitroGain: GainNode | null = null;
  private nitroFilter: BiquadFilterNode | null = null;
  private skidGain: GainNode | null = null;
  private skidFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private sfxEnabled = true;
  private musicEnabled = true;
  private started = false;

  // Procedural desert-rock / synthwave sequencer state
  private musicTimer: number | null = null;
  private stepIdx = 0;
  private musicActive = false;

  public isSfxEnabled(): boolean {
    return this.sfxEnabled;
  }

  public isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  public setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(enabled ? 0.65 : 0.0001, this.ctx.currentTime, 0.04);
    }
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(
        enabled && this.musicActive ? 0.3 : 0.0001,
        this.ctx.currentTime,
        0.08,
      );
    }
  }

  public toggleSfx(): boolean {
    this.setSfxEnabled(!this.sfxEnabled);
    return this.sfxEnabled;
  }

  public toggleMusic(): boolean {
    this.setMusicEnabled(!this.musicEnabled);
    return this.musicEnabled;
  }

  private createDistortionCurve(amount = 24): Float32Array<ArrayBuffer> {
    const samples = 256;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    const deg = Math.PI / 180;
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  public unlock(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = 0.72;
      master.connect(ctx.destination);
      this.masterGain = master;

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = this.sfxEnabled ? 0.65 : 0.0001;
      sfxBus.connect(master);
      this.sfxGain = sfxBus;

      const musicBus = ctx.createGain();
      musicBus.gain.value = this.musicEnabled && this.musicActive ? 0.3 : 0.0001;
      musicBus.connect(master);
      this.musicGain = musicBus;

      // Build rich pink-brown noise buffer (2.5 seconds) for wind, tire skids, sandstorm & crashes
      const bufferSize = Math.floor(ctx.sampleRate * 2.5);
      const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.14) * 1.65;
      }
      this.noiseBuffer = noiseBuf;

      // === 1. REALISTIC V8 MUSCLE ENGINE (layered detuned oscillators + warm distortion + dynamic LPF) ===
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 175;
      engineFilter.Q.value = 2.6;

      const shaper = ctx.createWaveShaper();
      shaper.curve = this.createDistortionCurve(16);
      shaper.oversample = '2x';

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.0001;

      const subOsc = ctx.createOscillator();
      subOsc.type = 'triangle';
      subOsc.frequency.value = 34;

      const sawA = ctx.createOscillator();
      sawA.type = 'sawtooth';
      sawA.frequency.value = 52;
      sawA.detune.value = -9;

      const sawB = ctx.createOscillator();
      sawB.type = 'sawtooth';
      sawB.frequency.value = 52;
      sawB.detune.value = 11;

      const triOsc = ctx.createOscillator();
      triOsc.type = 'triangle';
      triOsc.frequency.value = 104;
      triOsc.detune.value = -4;

      // Subtle V8 cam lope rumble (LFO modulating gain slightly at idle/cruise)
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 11;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.025;
      lfo.connect(lfoGain);
      lfoGain.connect(engineGain.gain);

      const subMix = ctx.createGain();
      subMix.gain.value = 0.52;
      const sawMix = ctx.createGain();
      sawMix.gain.value = 0.28;
      const triMix = ctx.createGain();
      triMix.gain.value = 0.24;

      subOsc.connect(subMix);
      sawA.connect(sawMix);
      sawB.connect(sawMix);
      triOsc.connect(triMix);

      subMix.connect(shaper);
      sawMix.connect(shaper);
      triMix.connect(shaper);

      shaper.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(sfxBus);

      subOsc.start();
      sawA.start();
      sawB.start();
      triOsc.start();
      lfo.start();

      this.engineSubOsc = subOsc;
      this.engineSawOscA = sawA;
      this.engineSawOscB = sawB;
      this.engineTriOsc = triOsc;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;
      this.lfoGain = lfoGain;

      // === 2. NITRO JET WHOOSH ===
      const nitroSrc = ctx.createBufferSource();
      nitroSrc.buffer = noiseBuf;
      nitroSrc.loop = true;
      const nitroFilter = ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 580;
      nitroFilter.Q.value = 0.75;
      const nitroGain = ctx.createGain();
      nitroGain.gain.value = 0.0001;
      nitroSrc.connect(nitroFilter);
      nitroFilter.connect(nitroGain);
      nitroGain.connect(sfxBus);
      nitroSrc.start();
      this.nitroFilter = nitroFilter;
      this.nitroGain = nitroGain;

      // === 3. TIRE SCREECH & SAND SKID ===
      const skidSrc = ctx.createBufferSource();
      skidSrc.buffer = noiseBuf;
      skidSrc.loop = true;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 1350;
      skidFilter.Q.value = 3.2;
      const skidGain = ctx.createGain();
      skidGain.gain.value = 0.0001;
      skidSrc.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(sfxBus);
      skidSrc.start();
      this.skidFilter = skidFilter;
      this.skidGain = skidGain;

      // === 4. WIND & SANDSTORM AMBIENCE ===
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 260;
      windFilter.Q.value = 1.6;
      const windGain = ctx.createGain();
      windGain.gain.value = 0.0001;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(sfxBus);
      windSrc.start();
      this.windFilter = windFilter;
      this.windGain = windGain;

      this.started = true;
      this.startMusicSequencer();
    } catch {
      // Ignore Web Audio failures in restricted contexts
    }
  }

  /**
   * Groovy procedural desert-rock / synthwave background loop (124 BPM, D Phrygian desert vibe).
   */
  private startMusicSequencer(): void {
    if (this.musicTimer !== null) return;
    const stepMs = 121; // ~124 BPM sixteenth notes
    // D2 Phrygian bass riff (MIDI -> Hz)
    const bassPattern = [
      38, 0, 38, 38, 39, 0, 38, 0, 38, 0, 41, 0, 40, 0, 39, 0,
      38, 0, 38, 38, 39, 0, 38, 0, 43, 0, 41, 0, 39, 0, 38, 0,
    ];
    // Atmospheric desert guitar-style pluck melody
    const pluckPattern = [
      62, 0, 0, 65, 0, 63, 0, 62, 0, 0, 58, 0, 62, 0, 0, 0,
      62, 0, 0, 67, 0, 65, 0, 63, 0, 62, 0, 60, 0, 58, 0, 0,
    ];

    const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || !this.musicActive || !this.musicEnabled) return;
      if (this.ctx.state !== 'running') return;

      const t = this.ctx.currentTime;
      const step = this.stepIdx % 32;
      const barStep = step % 16;

      // Kick drum on 0, 4, 8, 12 + syncopated rock kick on 10
      if (barStep === 0 || barStep === 4 || barStep === 8 || barStep === 10 || barStep === 12) {
        this.triggerKick(t);
      }
      // Punchy snare on 4, 12
      if (barStep === 4 || barStep === 12) {
        this.triggerSnare(t);
      }
      // Subtle driving hi-hat ticks on offbeats
      if (barStep % 2 === 1) {
        this.triggerHat(t, barStep % 4 === 3 ? 0.08 : 0.04);
      }

      // Driving analog bassline
      const bNote = bassPattern[step];
      if (bNote > 0) {
        this.triggerBass(t, midiToHz(bNote));
      }

      // Atmospheric desert pluck melody
      const pNote = pluckPattern[step];
      if (pNote > 0) {
        this.triggerPluck(t, midiToHz(pNote));
      }

      this.stepIdx = (this.stepIdx + 1) % 32;
    }, stepMs);
  }

  private triggerKick(t: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.14);
    g.gain.setValueAtTime(0.46, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  private triggerSnare(t: number): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1850;
    filter.Q.value = 1.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);
    src.start(t);
    src.stop(t + 0.13);
  }

  private triggerHat(t: number, level: number): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);
    src.start(t);
    src.stop(t + 0.05);
  }

  private triggerBass(t: number, freq: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, t);
    filter.frequency.exponentialRampToValueAtTime(160, t + 0.11);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  private triggerPluck(t: number, freq: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, t);
    filter.frequency.exponentialRampToValueAtTime(420, t + 0.24);
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + 0.28);
  }

  public updateLoop(
    active: boolean,
    speedNorm: number,
    nitroActive: boolean,
    skidIntensity: number,
    grounded: boolean,
    sandstormIntensity: number,
    inTunnel = false,
    enginePitchMult = 1,
  ): void {
    this.musicActive = active;
    if (!this.started || !this.ctx || !this.musicGain || !this.engineGain || !this.engineSubOsc || !this.engineSawOscA || !this.engineSawOscB || !this.engineTriOsc || !this.engineFilter || !this.lfoGain || !this.nitroGain || !this.nitroFilter || !this.skidGain || !this.skidFilter || !this.windGain || !this.windFilter) {
      return;
    }

    const now = this.ctx.currentTime;
    this.musicGain.gain.setTargetAtTime(
      active && this.musicEnabled ? 0.3 : 0.0001,
      now,
      0.12,
    );

    if (!active) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.09);
      this.nitroGain.gain.setTargetAtTime(0.0001, now, 0.06);
      this.skidGain.gain.setTargetAtTime(0.0001, now, 0.05);
      this.windGain.gain.setTargetAtTime(0.0001, now, 0.14);
      return;
    }

    const clamped = Math.max(0, Math.min(1.45, speedNorm));
    // Deep idle rumble rising into throaty V8/buggy/diesel roar tuned per vehicle!
    const gearMod = (clamped * 4.5) % 1;
    const baseHz =
      (36 + clamped * 68 + gearMod * 18 + (nitroActive ? 22 : 0) + (grounded ? 0 : 12)) *
      enginePitchMult;

    this.engineSubOsc.frequency.setTargetAtTime(baseHz * 0.5, now, 0.05);
    this.engineSawOscA.frequency.setTargetAtTime(baseHz, now, 0.045);
    this.engineSawOscB.frequency.setTargetAtTime(baseHz * 1.008, now, 0.045);
    this.engineTriOsc.frequency.setTargetAtTime(baseHz * 2.0, now, 0.05);

    // Inside underground tunnel: boost resonance Q + widen filter slightly for echoing concrete bunker rumble!
    this.engineFilter.Q.setTargetAtTime(inTunnel ? 5.6 : 2.6, now, 0.14);
    this.engineFilter.frequency.setTargetAtTime(
      145 + clamped * 520 + (nitroActive ? 420 : 0) + (inTunnel ? 180 : 0),
      now,
      0.06,
    );
    this.lfoGain.gain.setTargetAtTime(0.04 * (1 - Math.min(1, clamped)), now, 0.08);
    this.engineGain.gain.setTargetAtTime(
      (0.16 + clamped * 0.18 + (nitroActive ? 0.06 : 0)) * (inTunnel ? 1.28 : 1),
      now,
      0.06,
    );

    // Nitro turbine whoosh
    this.nitroGain.gain.setTargetAtTime(nitroActive ? 0.34 * (inTunnel ? 1.22 : 1) : 0.0001, now, 0.06);
    this.nitroFilter.frequency.setTargetAtTime(nitroActive ? 740 + clamped * 420 : 380, now, 0.06);

    // Tire screech & sand skid (sharper echo in tunnel)
    const skidVol = grounded ? Math.max(0, Math.min(1, skidIntensity)) * (inTunnel ? 0.3 : 0.24) : 0;
    this.skidGain.gain.setTargetAtTime(Math.max(0.0001, skidVol), now, 0.05);
    this.skidFilter.frequency.setTargetAtTime(1180 + skidIntensity * 420 + (inTunnel ? 240 : 0), now, 0.05);

    // Wind & sandstorm rushing noise (muffled inside tunnel bunker!)
    const windLevel = inTunnel
      ? 0.03 + clamped * 0.055
      : 0.025 + clamped * 0.095 + sandstormIntensity * 0.26;
    this.windGain.gain.setTargetAtTime(windLevel, now, 0.12);
    this.windFilter.frequency.setTargetAtTime(
      inTunnel ? 165 + clamped * 160 : 210 + clamped * 380 + sandstormIntensity * 520,
      now,
      0.14,
    );
  }

  /**
   * Turbocharger blow-off valve flutter / exhaust pop on throttle lift or nitro activation.
   */
  public playBlowOffPop(isNitroIgnite = false): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || !this.sfxEnabled) return;
    const now = this.ctx.currentTime;

    // Sharp exhaust backfire thump
    const pop = this.ctx.createOscillator();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(isNitroIgnite ? 170 : 120, now);
    pop.frequency.exponentialRampToValueAtTime(34, now + 0.14);
    const pg = this.ctx.createGain();
    pg.gain.setValueAtTime(isNitroIgnite ? 0.42 : 0.28, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    pop.connect(pg);
    pg.connect(this.sfxGain);
    pop.start(now);
    pop.stop(now + 0.17);

    // High turbo BOV hiss flutter
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(isNitroIgnite ? 1600 : 2400, now);
    f.frequency.exponentialRampToValueAtTime(750, now + 0.28);
    f.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(isNitroIgnite ? 0.34 : 0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.32);
  }

  public playCrash(heavy: boolean): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || !this.sfxEnabled) return;
    const now = this.ctx.currentTime;

    // Metallic crunch noise burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(heavy ? 1900 : 1400, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + (heavy ? 0.52 : 0.34));
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.85 : 0.58, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.54 : 0.36));
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.56);

    // Sub impact crunch thump
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(heavy ? 115 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.32);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(heavy ? 0.78 : 0.52, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(og);
    og.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playJump(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || !this.sfxEnabled) return;
    const now = this.ctx.currentTime;
    // Soft rushing takeoff wind whoosh (no robotic synth beep!)
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(980, now + 0.24);
    filter.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.34);
  }

  public playLand(impact: number): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || !this.sfxEnabled) return;
    const now = this.ctx.currentTime;

    // Deep sub-bass suspension landing thud
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(86 + impact * 22, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.24);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32 + impact * 0.44, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.3);

    // Gravel crunch puff
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 620;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.18 + impact * 0.22, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(f);
    f.connect(ng);
    ng.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.2);
  }

  public playNearMiss(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || !this.sfxEnabled) return;
    const now = this.ctx.currentTime;
    // Doppler wind rush pass-by
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.22);
    filter.Q.value = 2.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.26);
  }

  public playStartSting(): void {
    if (!this.ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = this.ctx.currentTime;
    // Beefy V8 ignition rev
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(42, now);
    osc.frequency.exponentialRampToValueAtTime(132, now + 0.22);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.44);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 540;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public dispose(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.started = false;
  }
}
