// محرّك الصوت: موسيقى خلفية مولّدة بكلمات المرور (MusicGen-Lite عبر Web Audio)،
// انتقالات صوتية بأشكال أمواج مختلفة (whoosh / chime / riser / boom)،
// مؤثرات UI، ودقّات نبض تُستعمل لإطلاق الزومات عند التصدير.
export type MusicKind = 'none' | 'lofi' | 'cinema' | 'pulse';
export type SfxKind = 'whoosh' | 'chime' | 'switch' | 'riser' | 'boom' | 'click' | 'pop';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicNodes: AudioScheduledSourceNode[] = [];
  private musicTimer: number | null = null;
  private currentMusic: MusicKind = 'none';

  private ac(): AudioContext {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.8;
      this.master.connect(this.ctx.destination);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.16;
      this.musicBus.connect(this.master);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.5;
      this.sfxBus.connect(this.master);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  setMaster(v: number) { this.ac(); this.master!.gain.value = v; }

  // ─── مؤثرات ───────────────────────────────────────────────
  sfx(kind: SfxKind, when = 0, gain = 1) {
    const ctx = this.ac();
    const t = Math.max(ctx.currentTime + 0.01, when || ctx.currentTime);
    const g = ctx.createGain();
    g.connect(this.sfxBus!);
    g.gain.value = gain;
    switch (kind) {
      case 'whoosh': { // ضجيج مُرشّح صاعد ثم هابط — التوقيع الذهبي للانتقال
        const dur = 0.62;
        const src = ctx.createBufferSource();
        const buf = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (0.4 + 0.6 * Math.sin((i / d.length) * Math.PI));
        src.buffer = buf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass'; bp.Q.value = 1.6;
        bp.frequency.setValueAtTime(320, t);
        bp.frequency.exponentialRampToValueAtTime(3200, t + dur * 0.55);
        bp.frequency.exponentialRampToValueAtTime(500, t + dur);
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.001, t);
        env.gain.exponentialRampToValueAtTime(0.9, t + dur * 0.32);
        env.gain.exponentialRampToValueAtTime(0.001, t + dur);
        src.connect(bp).connect(env).connect(g);
        src.start(t); src.stop(t + dur + 0.02);
        break;
      }
      case 'switch': { // مفتاح رقمي قصير
        const o = ctx.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(1320, t + 0.07);
        const env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.35, t + 0.008); env.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        o.connect(env).connect(g); o.start(t); o.stop(t + 0.2);
        break;
      }
      case 'chime': { // رنين جرس — لزوم الترجمة المهمة
        [660, 990].forEach((f, i) => {
          const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
          const env = ctx.createGain();
          env.gain.setValueAtTime(0.0001, t + i * 0.045);
          env.gain.exponentialRampToValueAtTime(0.4, t + i * 0.045 + 0.012);
          env.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.045 + 1.4);
          o.connect(env).connect(g); o.start(t + i * 0.045); o.stop(t + i * 0.045 + 1.5);
        });
        break;
      }
      case 'riser': { // توتر صاعد قبل الهوك
        const o = ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(900, t + 0.9);
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
        lp.frequency.setValueAtTime(400, t); lp.frequency.exponentialRampToValueAtTime(5200, t + 0.95);
        const env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.28, t + 0.85); env.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
        o.connect(lp).connect(env).connect(g); o.start(t); o.stop(t + 1.2);
        break;
      }
      case 'boom': { // دفعة نهائية
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.7);
        const env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.85, t + 0.02); env.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
        o.connect(env).connect(g); o.start(t); o.stop(t + 1.05);
        break;
      }
      case 'click': {
        const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 1700;
        const env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.22, t + 0.004); env.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
        o.connect(env).connect(g); o.start(t); o.stop(t + 0.07);
        break;
      }
      case 'pop': {
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(720, t + 0.09);
        const env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.3, t + 0.01); env.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        o.connect(env).connect(g); o.start(t); o.stop(t + 0.25);
        break;
      }
    }
  }

  // ─── موسيقى خلفية (Progressive-House كامنة بسيطة مولّدة) ─────
  startMusic(kind: MusicKind) {
    const ctx = this.ac();
    if (this.currentMusic === kind) return;
    this.stopMusic();
    this.currentMusic = kind;
    if (kind === 'none') return;
    const out = this.musicBus!;
    const mkOsc = (type: OscillatorType, freq: number, gain: number) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
      const g = ctx.createGain(); g.gain.value = gain;
      o.connect(g); g.connect(out); o.start();
      this.musicNodes.push(o);
      return { o, g };
    };
    const chordHz = MusicKind_chords[kind];
    // طبقة هادئة من الأوتار + نبض
    chordHz.roots.forEach((f, i) => mkOsc('sine', f, 0.05 - i * 0.012));
    const pad = ctx.createGain(); pad.gain.value = 0.05; pad.connect(out);
    chordHz.pad.forEach(f => { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = 0.4; o.connect(g); g.connect(pad); o.start(); this.musicNodes.push(o); });
    // نبض إيقاعي بجدولة خطوة-خطوة
    let step = 0;
    const bpm = chordHz.bpm;
    const stepDur = 60 / bpm / 2; // eighth notes
    const scheduleStep = () => {
      if (this.currentMusic !== kind) return;
      const t = ctx.currentTime;
      const kick = step % 4 === 0;
      const hat = step % 2 === 1;
      if (kick) {
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.16);
        const env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.9, t + 0.01); env.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        o.connect(env).connect(out); o.start(t); o.stop(t + 0.3); this.musicNodes.push(o);
      }
      if (hat) {
        const src = ctx.createBufferSource(); const buf = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate);
        const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
        src.buffer = buf; const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
        const env = ctx.createGain(); env.gain.setValueAtTime(0.35, t); env.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        src.connect(hp).connect(env).connect(out); src.start(t); this.musicNodes.push(src);
      }
      const bass = chordHz.roots[Math.floor(step / 16) % chordHz.roots.length];
      if (step % 2 === 0) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = bass * 2;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700 + 350 * Math.sin(step * 0.7);
        const env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.16, t + 0.01); env.gain.exponentialRampToValueAtTime(0.0001, t + stepDur * 1.7);
        o.connect(lp).connect(env).connect(out); o.start(t); o.stop(t + stepDur * 1.8); this.musicNodes.push(o);
      }
      step++;
      this.musicTimer = window.setTimeout(scheduleStep, stepDur * 1000);
    };
    scheduleStep();
  }

  stopMusic() {
    this.currentMusic = 'none';
    if (this.musicTimer) { clearTimeout(this.musicTimer); this.musicTimer = null; }
    const ctx = this.ctx;
    this.musicNodes.forEach(n => { try { n.stop(); } catch { /* noop */ } });
    this.musicNodes = [];
    if (ctx) { /* buses persist */ }
  }

  /** نبض التصدير: يُعيد جدول نغمات كما ستُكسر على الفيديو لاحقاً داخل MediaRecorder (عبر destination) */
  clickTick() { this.sfx('click', 0, 0.4); }
}

const MusicKind_chords: Record<Exclude<MusicKind, 'none'>, { roots: number[]; pad: number[]; bpm: number }> = {
  lofi: { roots: [110, 87.31, 98, 130.81], pad: [220, 277.18, 329.63], bpm: 76 },
  cinema: { roots: [98, 73.42, 87.31, 110], pad: [196, 246.94, 293.66, 392], bpm: 64 },
  pulse: { roots: [130.81, 98, 116.54, 123.47], pad: [261.63, 329.63, 392], bpm: 104 },
};

export const audio = new AudioEngine();
