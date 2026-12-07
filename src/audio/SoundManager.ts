import type { MoveDefinition, SpecialId } from '../configs/fighters/schema';
import type { CombatEvent, FighterRuntime } from '../engine/types';

export type FoleyKey =
  | 'jab'
  | 'heavy_punch'
  | 'kick'
  | 'heavy_kick'
  | 'block'
  | 'whiff'
  | 'knockdown'
  | 'hulk_smash'
  | 'ghost_chain'
  | 'doom_portal'
  | 'spider_missile';

const FOLEY_BASES: FoleyKey[] = [
  'jab',
  'heavy_punch',
  'kick',
  'heavy_kick',
  'block',
  'whiff',
  'knockdown',
  'hulk_smash',
  'ghost_chain',
  'doom_portal',
  'spider_missile'
];

// Discover any optional .mp3 / .wav files present in public/sfx/ at build time (zero 404s when absent)
const sfxAssets = import.meta.glob<string>('/public/sfx/*.{mp3,wav}', {
  eager: true,
  query: '?url',
  import: 'default'
});

export class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private distortionCurve: Float32Array<ArrayBuffer> | null = null;

  private foleyBuffers = new Map<FoleyKey, AudioBuffer>();
  private foleyLoadStarted = false;
  private muted = false;
  private triggeredSounds: string[] = [];

  public getDebugStatus(): { unlocked: boolean; state: string; muted: boolean; recentSounds: string[] } {
    return {
      unlocked: Boolean(this.ctx && this.ctx.state === 'running'),
      state: this.ctx?.state ?? 'uninitialized',
      muted: this.muted,
      recentSounds: this.triggeredSounds.slice(-12)
    };
  }

  private recordSound(tag: string): void {
    this.triggeredSounds.push(tag);
    if (this.triggeredSounds.length > 40) {
      this.triggeredSounds.shift();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : 0.9,
        this.ctx.currentTime,
        0.015
      );
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock(): void {
    const ctx = this.ensureGraph();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    if (!this.foleyLoadStarted) {
      this.foleyLoadStarted = true;
      void this.preloadOptionalFoley(ctx);
    }
  }

  private ensureGraph(): AudioContext | null {
    if (typeof AudioContext === 'undefined') return null;
    if (!this.ctx) {
      const ctx = new AudioContext();
      this.ctx = ctx;

      // Master compressor for punchy, non-clipping arcade impacts
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-14, ctx.currentTime);
      comp.knee.setValueAtTime(12, ctx.currentTime);
      comp.ratio.setValueAtTime(8, ctx.currentTime);
      comp.attack.setValueAtTime(0.002, ctx.currentTime);
      comp.release.setValueAtTime(0.14, ctx.currentTime);

      const master = ctx.createGain();
      master.gain.setValueAtTime(this.muted ? 0 : 0.9, ctx.currentTime);

      master.connect(comp);
      comp.connect(ctx.destination);

      // Subtle dark arena stereo reverb tail
      const convolver = ctx.createConvolver();
      convolver.buffer = this.createArenaImpulse(ctx, 0.28);
      const revSend = ctx.createGain();
      revSend.gain.setValueAtTime(0.22, ctx.currentTime);
      revSend.connect(convolver);
      convolver.connect(master);

      this.masterGain = master;
      this.reverbSend = revSend;

      this.whiteNoiseBuffer = this.createNoiseBuffer(ctx, 'white', 1.5);
      this.pinkNoiseBuffer = this.createNoiseBuffer(ctx, 'pink', 1.5);
      this.distortionCurve = this.createDistortionCurve(26);
    }
    return this.ctx;
  }

  private async preloadOptionalFoley(ctx: AudioContext): Promise<void> {
    for (const key of FOLEY_BASES) {
      const url =
        sfxAssets[`/public/sfx/${key}.mp3`] ??
        sfxAssets[`/public/sfx/${key}.wav`];
      if (!url) continue;
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        this.foleyBuffers.set(key, decoded);
      } catch {
        // Ignore malformed optional file and keep synthesis fallback
      }
    }
  }

  private playFoleySample(key: FoleyKey, baseGain = 0.88): boolean {
    const ctx = this.ensureGraph();
    const buf = this.foleyBuffers.get(key);
    if (!ctx || !buf || !this.masterGain || this.muted) return false;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    // Randomized micro-pitch (0.93..1.07) & subtle gain variance so hits never sound robotic
    src.playbackRate.value = 0.93 + Math.random() * 0.14;

    const gain = ctx.createGain();
    const jitter = 0.9 + Math.random() * 0.16;
    gain.gain.setValueAtTime(baseGain * jitter, ctx.currentTime);

    src.connect(gain);
    gain.connect(this.masterGain);
    src.start(ctx.currentTime);
    return true;
  }

  // ===== UI SOUNDS =====
  public playCoin(): void {
    const ctx = this.ensureGraph();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    this.tone(ctx, 220, 'triangle', now, 0.08, 0.14, 440);
    this.tone(ctx, 660, 'sine', now + 0.05, 0.14, 0.12);
  }

  public playSelect(): void {
    const ctx = this.ensureGraph();
    if (!ctx || this.muted) return;
    this.tone(ctx, 460, 'triangle', ctx.currentTime, 0.045, 0.08, 540);
  }

  public playConfirm(): void {
    const ctx = this.ensureGraph();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    this.tone(ctx, 320, 'triangle', now, 0.07, 0.12, 480);
    this.tone(ctx, 640, 'sine', now + 0.04, 0.12, 0.1);
  }

  // ===== COMBAT HOOKS =====
  public playAttackStartup(_fighter: FighterRuntime, move: MoveDefinition): void {
    if (this.muted) return;
    this.recordSound(`whiff:${move.id}`);
    if (this.playFoleySample('whiff', 0.45)) return;

    const ctx = this.ensureGraph();
    if (!ctx) return;

    const isKick = move.limb === 'leftFoot' || move.limb === 'rightFoot';
    const isHeavy = move.damage >= 110 || move.animStyle === 'overhead_slam';
    const now = ctx.currentTime;

    // Bandpass-filtered pink/white noise sweep (800Hz -> 250Hz, 90-125ms)
    const startHz = (isKick ? 680 : 820) * (0.94 + Math.random() * 0.12);
    const endHz = isKick ? 190 : 250;
    const dur = isHeavy ? 0.125 : 0.09;

    this.filteredNoise(
      ctx,
      this.pinkNoiseBuffer ?? this.whiteNoiseBuffer,
      now,
      dur,
      'bandpass',
      startHz,
      endHz,
      2.2,
      isHeavy ? 0.24 : 0.18
    );
  }

  public playHit(ev: CombatEvent, move: MoveDefinition | null): void {
    if (this.muted) return;

    const isKick = move?.limb === 'leftFoot' || move?.limb === 'rightFoot';
    const isHeavy =
      (move?.damage ?? ev.damage) >= 105 ||
      Boolean(move?.launchVelocityY) ||
      ev.type === 'COUNTER_HIT' ||
      ev.type === 'WALL_SPLAT' ||
      ev.type === 'LAUNCH' ||
      ev.type === 'THROW' ||
      ev.type === 'KO';

    const foleyKey: FoleyKey = isKick
      ? isHeavy
        ? 'heavy_kick'
        : 'kick'
      : isHeavy
      ? 'heavy_punch'
      : 'jab';

    this.recordSound(`hit:${foleyKey}`);

    if (this.playFoleySample(foleyKey, isHeavy ? 0.98 : 0.84)) {
      if (ev.type === 'KO') this.playKOStinger();
      return;
    }

    const ctx = this.ensureGraph();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pitchVar = 0.93 + Math.random() * 0.14;

    if (isKick) {
      // Kick: air-whoosh lead-in + heavier low-end body thud + sharp 2.2kHz snap
      this.filteredNoise(
        ctx,
        this.pinkNoiseBuffer,
        now,
        0.07,
        'bandpass',
        600 * pitchVar,
        220,
        1.8,
        0.22
      );
      this.tone(
        ctx,
        (isHeavy ? 145 : 155) * pitchVar,
        'sine',
        now + 0.012,
        isHeavy ? 0.175 : 0.125,
        isHeavy ? 0.62 : 0.48,
        36
      );
      this.filteredNoise(
        ctx,
        this.whiteNoiseBuffer,
        now + 0.01,
        0.06,
        'bandpass',
        2200 * pitchVar,
        1250,
        2.5,
        isHeavy ? 0.42 : 0.32,
        isHeavy
      );
    } else if (isHeavy) {
      // Heavy Punch / Launcher: deep sub-bass chest thump (120Hz -> 32Hz, 160ms) + crunchy 900Hz crack + reverb
      this.tone(ctx, 122 * pitchVar, 'sine', now, 0.165, 0.72, 32);
      this.tone(ctx, 175 * pitchVar, 'triangle', now, 0.085, 0.32, 48);
      this.distortedNoiseCrack(
        ctx,
        now,
        0.095,
        900 * pitchVar,
        0.44,
        true
      );
    } else {
      // Light Jab: crisp skin-slap transient (180Hz -> 65Hz) + 45ms bandpass at 1.4kHz
      this.tone(ctx, 182 * pitchVar, 'sine', now, 0.085, 0.46, 65);
      this.filteredNoise(
        ctx,
        this.whiteNoiseBuffer,
        now,
        0.048,
        'bandpass',
        1420 * pitchVar,
        950,
        2.6,
        0.34
      );
    }

    if (ev.type === 'COUNTER_HIT' || ev.type === 'WALL_SPLAT') {
      // Counter Hit / Wall Splat crunch boost
      this.tone(ctx, 96 * pitchVar, 'sine', now, 0.21, 0.52, 26);
      this.distortedNoiseCrack(ctx, now + 0.008, 0.12, 1300, 0.34, true);
    }

    if (ev.type === 'KO') {
      this.playKOStinger();
    }
  }

  public playBlock(_ev: CombatEvent): void {
    if (this.muted) return;
    this.recordSound('block');
    if (this.playFoleySample('block', 0.85)) return;

    const ctx = this.ensureGraph();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pitchVar = 0.94 + Math.random() * 0.12;

    // Tight damped thud (240Hz -> 110Hz, 60ms) + metallic forearm/armor resonance
    this.tone(ctx, 240 * pitchVar, 'triangle', now, 0.062, 0.38, 110);
    this.tone(ctx, 1180 * pitchVar, 'sine', now, 0.045, 0.12, 820);
    this.filteredNoise(
      ctx,
      this.whiteNoiseBuffer,
      now,
      0.055,
      'bandpass',
      2100 * pitchVar,
      1400,
      4.5,
      0.24
    );
  }

  public playKnockdown(_fighter: FighterRuntime): void {
    if (this.muted) return;
    this.recordSound('knockdown');
    if (this.playFoleySample('knockdown', 0.9)) return;

    const ctx = this.ensureGraph();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Heavy low-frequency sub-boom (85Hz -> 24Hz, 300ms) + gravel/debris scatter
    this.tone(ctx, 85, 'sine', now, 0.3, 0.65, 24);
    this.filteredNoise(
      ctx,
      this.pinkNoiseBuffer,
      now + 0.015,
      0.24,
      'bandpass',
      460,
      140,
      1.6,
      0.32,
      true
    );
  }

  public playSpecialMove(stage: 'START' | 'HIT', ev: CombatEvent): void {
    if (this.muted) return;
    const id: SpecialId = ev.specialId ?? 'generic_hellfire';
    this.recordSound(`special:${id}:${stage}`);
    const ctx = this.ensureGraph();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (id === 'hulk_smash') {
      if (stage === 'START') {
        if (this.playFoleySample('hulk_smash', 0.95)) return;
        // Deep primal roar bass growl
        this.tone(ctx, 118, 'sawtooth', now, 0.55, 0.38, 72);
        this.tone(ctx, 64, 'sine', now, 0.6, 0.45, 42);
        this.distortedNoiseCrack(ctx, now + 0.04, 0.45, 340, 0.25, true);
      } else {
        // Earth-shattering concrete/rock fracture crash (40Hz sub-drop + layered debris crackle)
        this.tone(ctx, 68, 'sine', now, 0.55, 0.82, 22);
        this.distortedNoiseCrack(ctx, now, 0.42, 620, 0.58, true);
        this.filteredNoise(
          ctx,
          this.whiteNoiseBuffer,
          now + 0.06,
          0.48,
          'bandpass',
          1500,
          380,
          1.4,
          0.3,
          true
        );
      }
      return;
    }

    if (id === 'penance_chain') {
      if (stage === 'START') {
        if (this.playFoleySample('ghost_chain', 0.92)) return;
        // Metallic chain rattle + whip-crack sweep + roaring fire whoosh
        for (let i = 0; i < 4; i++) {
          const t = now + i * 0.065;
          this.filteredNoise(
            ctx,
            this.whiteNoiseBuffer,
            t,
            0.05,
            'bandpass',
            3200 + i * 240,
            2200,
            5.0,
            0.22
          );
          this.tone(ctx, 1650 + i * 190, 'triangle', t, 0.04, 0.12, 900);
        }
        this.filteredNoise(
          ctx,
          this.pinkNoiseBuffer,
          now + 0.16,
          0.5,
          'bandpass',
          420,
          150,
          1.5,
          0.34,
          true
        );
      } else {
        // Roaring fire impact + eerie high-frequency soul-extraction shimmer
        this.tone(ctx, 92, 'sine', now, 0.36, 0.68, 28);
        this.distortedNoiseCrack(ctx, now, 0.3, 750, 0.38, true);
        this.tone(ctx, 1180, 'sine', now + 0.04, 0.65, 0.16, 1340);
        this.tone(ctx, 1770, 'triangle', now + 0.06, 0.65, 0.12, 1620);
        this.tone(ctx, 2360, 'sine', now + 0.08, 0.6, 0.09, 2100);
      }
      return;
    }

    if (id === 'latverian_rift') {
      if (stage === 'START') {
        if (this.playFoleySample('doom_portal', 0.92)) return;
        // Crisp metallic finger-snap transient + 60Hz modulated portal drone
        this.tone(ctx, 2600, 'triangle', now, 0.032, 0.32, 720);
        this.filteredNoise(
          ctx,
          this.whiteNoiseBuffer,
          now,
          0.035,
          'bandpass',
          2800,
          1600,
          4.0,
          0.32
        );
        this.fmDrone(ctx, now + 0.08, 0.68, 60, 120, 38, 0.42);
      } else {
        // Dimensional warp burst
        this.tone(ctx, 88, 'sine', now, 0.38, 0.72, 26);
        this.filteredNoise(
          ctx,
          this.pinkNoiseBuffer,
          now,
          0.42,
          'bandpass',
          1400,
          110,
          2.2,
          0.45,
          true
        );
      }
      return;
    }

    if (id === 'airstrike_lockon') {
      if (stage === 'START') {
        if (this.playFoleySample('spider_missile', 0.92)) return;
        // Tactical wrist-com double-beep -> high-velocity missile Doppler whistle (1800Hz -> 300Hz)
        this.tone(ctx, 1680, 'sine', now, 0.06, 0.16);
        this.tone(ctx, 2120, 'sine', now + 0.08, 0.07, 0.16);
        this.tone(ctx, 1800, 'sine', now + 0.32, 0.65, 0.22, 300);
        this.filteredNoise(
          ctx,
          this.pinkNoiseBuffer,
          now + 0.34,
          0.6,
          'bandpass',
          1200,
          320,
          2.0,
          0.2
        );
      } else {
        // Massive concussive missile explosion
        this.tone(ctx, 78, 'sine', now, 0.55, 0.85, 22);
        this.distortedNoiseCrack(ctx, now, 0.52, 540, 0.62, true);
      }
      return;
    }

    // Generic fallback special
    this.tone(ctx, 120, 'sine', now, 0.32, 0.6, 32);
    this.distortedNoiseCrack(ctx, now, 0.25, 800, 0.38, true);
  }

  private playKOStinger(): void {
    const ctx = this.ensureGraph();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, 74, 'sine', now, 0.5, 0.78, 22);
    this.distortedNoiseCrack(ctx, now, 0.34, 480, 0.45, true);
  }

  // ===== SYNTHESIS PRIMITIVES =====
  private tone(
    ctx: AudioContext,
    freq: number,
    type: OscillatorType,
    startTime: number,
    duration: number,
    volume: number,
    endFreq?: number
  ): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(18, endFreq),
        startTime + duration
      );
    }
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration);
  }

  private fmDrone(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    carrierHz: number,
    modHz: number,
    modDepth: number,
    volume: number
  ): void {
    if (!this.masterGain) return;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const outGain = ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(carrierHz, startTime);
    mod.type = 'triangle';
    mod.frequency.setValueAtTime(modHz, startTime);
    modGain.gain.setValueAtTime(modDepth, startTime);

    outGain.gain.setValueAtTime(0.01, startTime);
    outGain.gain.linearRampToValueAtTime(volume, startTime + 0.08);
    outGain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(outGain);
    outGain.connect(this.masterGain);
    if (this.reverbSend) outGain.connect(this.reverbSend);

    mod.start(startTime);
    carrier.start(startTime);
    mod.stop(startTime + duration);
    carrier.stop(startTime + duration);
  }

  private filteredNoise(
    ctx: AudioContext,
    buffer: AudioBuffer | null,
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    startHz: number,
    endHz: number,
    q: number,
    volume: number,
    sendReverb = false
  ): void {
    if (!buffer || !this.masterGain) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, startTime);
    filter.frequency.setValueAtTime(startHz, startTime);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, endHz),
      startTime + duration
    );

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    if (sendReverb && this.reverbSend) {
      gain.connect(this.reverbSend);
    }

    src.start(startTime);
    src.stop(startTime + duration);
  }

  private distortedNoiseCrack(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    centerHz: number,
    volume: number,
    sendReverb = false
  ): void {
    if (!this.whiteNoiseBuffer || !this.masterGain) return;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerHz, startTime);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(120, centerHz * 0.42),
      startTime + duration
    );
    filter.Q.setValueAtTime(1.4, startTime);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.distortionCurve;
    shaper.oversample = '2x';

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(filter);
    filter.connect(shaper);
    shaper.connect(gain);
    gain.connect(this.masterGain);
    if (sendReverb && this.reverbSend) {
      gain.connect(this.reverbSend);
    }

    src.start(startTime);
    src.stop(startTime + duration);
  }

  private createNoiseBuffer(
    ctx: AudioContext,
    kind: 'white' | 'pink',
    seconds: number
  ): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (kind === 'white') {
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    // Paul Kellet's pink noise approximation
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private createArenaImpulse(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const decay = Math.pow(1 - i / length, 2.6);
        data[i] = (Math.random() * 2 - 1) * decay;
      }
    }
    return impulse;
  }

  private createDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
    const n = 256;
    const buffer = new ArrayBuffer(n * 4);
    const curve = new Float32Array(buffer);
    const deg = Math.PI / 180;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }
}
