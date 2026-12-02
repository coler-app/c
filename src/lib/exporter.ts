// ════════════════════════════════════════════════════════════
//  التصدير الحقيقي — Canvas 9:16 + MediaRecorder → MP4/WebM
//  يمزج: صوت الفيديو + الموسيقى الخلفية المولّدة + المؤثرات الانتقالية
// ════════════════════════════════════════════════════════════
import { Segment, Project, EditSettings, templateById } from './engine';
import { drawScene } from './renderer';

export interface ExportProgress {
  stage: 'starting' | 'recording' | 'finalizing' | 'done' | 'error';
  segmentIndex: number; totalSegments: number;
  percent: number; message: string;
  objectUrl?: string; fileName?: string; mime?: string; sizeMB?: number;
}

const pickMime = (): { mime: string; ext: string } => {
  const candidates = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const m of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) {
      return { mime: m, ext: m.includes('mp4') ? 'mp4' : 'webm' };
    }
  }
  return { mime: '', ext: 'webm' };
};

export function supportsExport() {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined'
    && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

export async function exportSegment(
  sourceVideo: HTMLVideoElement,
  seg: Segment,
  project: Project,
  settings: EditSettings,
  segIndexInProject: number,
  totalSegments: number,
  onProgress: (p: ExportProgress) => void,
  abortSignal?: AbortSignal,
): Promise<{ blob: Blob; url: string; ext: string; mime: string; sizeMB: number; fileName: string }> {
  const W = 540, H = 960;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const template = templateById(settings.templateId);

  onProgress({ stage: 'starting', segmentIndex: segIndexInProject, totalSegments, percent: 1, message: 'تجهيز مسار الفيديو والصوت…' });

  // ─── الصوت: خلط مباشر عبر Web Audio ───────────────────────
  let audioDest: MediaStreamAudioDestinationNode | null = null;
  let actx: AudioContext | null = null;
  const musicGain = { oscs: [] as OscillatorNode[] };
  try {
    actx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 48000 });
    if (actx.state === 'suspended') await actx.resume().catch(() => {});
    audioDest = actx.createMediaStreamDestination();
    const vidGain = actx.createGain(); vidGain.gain.value = 0.92; vidGain.connect(audioDest);
    try {
      const src = actx.createMediaElementSource(sourceVideo);
      src.connect(vidGain);
    } catch { /* العنصر مربوط بسياق آخر — نتابع بدون صوت الفيديو */ }

    // موسيقى خلفية مولّدة
    if (settings.music !== 'none') {
      const master = actx.createGain(); master.gain.value = 0.085; master.connect(audioDest);
      const mkPad = (freqs: number[], type: OscillatorType, gain: number) => {
        freqs.forEach(f => {
          const o = actx!.createOscillator(); o.type = type; o.frequency.value = f;
          const g = actx!.createGain(); g.gain.value = gain;
          o.connect(g); g.connect(master); o.start(); musicGain.oscs.push(o);
        });
      };
      if (settings.music === 'lofi') mkPad([110, 164.81, 220], 'triangle', 0.5);
      else if (settings.music === 'cinema') mkPad([98, 146.83, 196, 293.66], 'sine', 0.55);
      else if (settings.music === 'pulse') mkPad([130.81, 196, 261.63], 'sawtooth', 0.30);
      // نبضة خفيفة كل 0.65 ث
      const pulse = setInterval(() => {
        if (!actx) return;
        const t = actx.currentTime;
        const o = actx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.16);
        const g = actx.createGain(); g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.5, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.25);
      }, 645);
      const stopPulse = () => clearInterval(pulse);
      (musicGain as any).stopPulse = stopPulse;
    }

    // مؤثرات الانتقال: Whoosh عند البداية + Riser قبل الهوك
    const t0 = Math.max(actx.currentTime + 0.15, 0.2);
    const whoosh = (at: number) => {
      const dur = 0.62; const b = actx!.createBuffer(1, actx!.sampleRate * dur, actx!.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / d.length) * Math.PI);
      const s = actx!.createBufferSource(); s.buffer = b;
      const bp = actx!.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.5;
      bp.frequency.setValueAtTime(300, at); bp.frequency.exponentialRampToValueAtTime(3400, at + dur * 0.5); bp.frequency.exponentialRampToValueAtTime(420, at + dur);
      const g = actx!.createGain(); g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.8, at + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      s.connect(bp); bp.connect(g); g.connect(audioDest!); s.start(at); s.stop(at + dur);
    };
    whoosh(t0 + 0.02);
    if (settings.hook) whoosh(t0 + Math.min(seg.end - seg.start - 1, 2.4));
  } catch {
    actx = null; audioDest = null;
  }

  // ─── مسار الفيديو من الكانفاس ──────────────────────────────
  const vStream = canvas.captureStream(30);
  const tracks = [...vStream.getVideoTracks()];
  if (audioDest) tracks.push(...audioDest.stream.getAudioTracks());
  const combined = new MediaStream(tracks);

  const { mime, ext } = pickMime();
  const recorder = new MediaRecorder(combined, {
    mimeType: mime || undefined,
    videoBitsPerSecond: 5_200_000,
    audioBitsPerSecond: 160_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };

  const finished = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mime || 'video/webm' }));
    recorder.onerror = (e: any) => reject(new Error(e?.error?.message ?? 'سجل التسجيل خطأ'));
  });

  // ─── تشغيل المقطع من بدايته حتى نهايته مع الرسم ────────────
  const onReady = () => new Promise<void>(res => {
    if (sourceVideo.readyState >= 2 && !Number.isNaN(sourceVideo.duration)) res();
    else sourceVideo.addEventListener('canplay', () => res(), { once: true });
  });

  await onReady();
  fuenteSeek(sourceVideo, seg.start);
  await new Promise<void>(res => {
    const h = () => { res(); };
    sourceVideo.addEventListener('seeked', h, { once: true });
    setTimeout(h, 1500); // أمان للمتصفحات
  });

  recorder.start(250);
  onProgress({ stage: 'recording', segmentIndex: segIndexInProject, totalSegments, percent: 5, message: 'يسجّل المقطع الآن مع الزوم والانتقالات والترجمة…' });

  const segDur = seg.end - seg.start;
  await sourceVideo.play().catch(() => {});

  let raf = 0;
  let stopped = false;
  const stop = (reason: 'done' | 'abort') => {
    if (stopped) return; stopped = true;
    cancelAnimationFrame(raf);
    sourceVideo.pause();
    try { recorder.state !== 'inactive' && recorder.stop(); } catch { /* noop */ }
  };

  await new Promise<void>((resolve) => {
    const tick = () => {
      if (abortSignal?.aborted) { stop('abort'); resolve(); return; }
      const t = sourceVideo.currentTime;
      drawScene(ctx, {
        template, seg, captions: project.captions, settings,
        video: sourceVideo, time: t,
        width: W, height: H,
        segIndex: segIndexInProject, totalSegments,
        projectTitle: project.title,
      });
      const done = t >= seg.end - 0.045 || sourceVideo.ended;
      onProgress({
        stage: 'recording', segmentIndex: segIndexInProject, totalSegments,
        percent: Math.min(96, Math.round(((t - seg.start) / segDur) * 92) + 5),
        message: 'يسجّل المقطع الآن مع الزوم والانتقالات والترجمة…',
      });
      if (done) { stop('done'); resolve(); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  });

  onProgress({ stage: 'finalizing', segmentIndex: segIndexInProject, totalSegments, percent: 97, message: 'ضغط ودمج المسار النهائي…' });
  const blob = await finished;
  musicGain.oscs.forEach(o => { try { o.stop(); } catch { /* noop */ } });
  if ((musicGain as any).stopPulse) (musicGain as any).stopPulse();
  try { await actx?.close(); } catch { /* noop */ }

  const url = URL.createObjectURL(blob);
  const sizeMB = Math.round((blob.size / 1048576) * 10) / 10;
  const fileName = `qattaa_${slugify(project.title)}_part${String(segIndexInProject + 1).padStart(2, '0')}.${ext}`;
  onProgress({ stage: 'done', segmentIndex: segIndexInProject, totalSegments, percent: 100, message: 'اكتمل التصدير', objectUrl: url, fileName, mime: mime || 'video/webm', sizeMB });
  return { blob, url, ext, mime: mime || 'video/webm', sizeMB, fileName };
}

function fuenteSeek(video: HTMLVideoElement, t: number) {
  try { video.currentTime = t; } catch { /* noop */ }
}
const slugify = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 34) || 'video';
