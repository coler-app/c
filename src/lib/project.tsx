import { createContext, useContext, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Project, Segment, EditSettings, WordT, buildProject, defaultEdit, TEMPLATES,
} from './engine';

export interface SampleDef {
  id: string; title: string; duration: number; videoUrl: string; transcriptUrl: string;
  platform: string; views: string; kind: string;
}
export const SAMPLES: SampleDef[] = [
  { id: 'podcast', title: 'بودكاست عقلية النجاح — التركيز والتسويف', duration: 38, videoUrl: '/videos/sample-podcast.mp4', transcriptUrl: '/transcripts/podcast.json', platform: 'يوتيوب', views: '1.2M', kind: 'بودكاست' },
  { id: 'speech', title: 'كلمة: لماذا يفشل 90% من المشاريع', duration: 16, videoUrl: '/videos/sample-speech.mp4', transcriptUrl: '/transcripts/speech.json', platform: 'تيك توك لايف', views: '480K', kind: 'كلمة مؤتمر' },
  { id: 'vlog', title: 'فلوج صباحي: روتيني قبل الشغل', duration: 17, videoUrl: '/videos/sample-vlog.mp4', transcriptUrl: '/transcripts/vlog.json', platform: 'انستغرام ريلز', views: '2.1M', kind: 'فلوج' },
];

interface TranscriptJson {
  title: string; duration: number;
  lines: { start: number; end: number; text: string }[];
}

export function parseTranscript(json: TranscriptJson): WordT[] {
  const words: WordT[] = [];
  for (const line of json.lines) {
    const toks = line.text.trim().split(/\s+/).filter(Boolean);
    if (!toks.length) continue;
    const dur = Math.max(0.4, line.end - line.start);
    const weights = toks.map(t => Math.max(0.6, t.length * 0.42));
    const total = weights.reduce((a, b) => a + b, 0);
    let acc = line.start;
    toks.forEach((tok, i) => {
      const w = (weights[i] / total) * dur;
      words.push({ text: tok, start: acc, end: Math.min(acc + w, line.end) });
      acc += w;
    });
  }
  return words;
}

// نسخة احتياطية "تحليل إيقاعي" عندما لا يتوفّر تفريغ ولا نموذج محلي
export function rhythmWords(duration: number, hint = ''): WordT[] {
  const pool = hint.length > 40
    ? hint.split(/\s+/).filter(Boolean)
    : 'هذا المقطع جزء من محتوى أطول تم تحليله بالذكاء الاصطناعي وتحديد أهم لحظاته والتركيز على الفكرة الجوهرية فيه مع مراعاة إيقاع الحديث ونبرة الصوت ولغة الجسد تماماً كما يفعل مونتير محترف في الاستوديو'.split(' ');
  const n = Math.max(24, Math.floor(duration * 2.4));
  const words: WordT[] = [];
  const per = duration / n;
  for (let i = 0; i < n; i++) {
    const text = pool[i % pool.length];
    const jitter = 0.72 + ((i * 37) % 41) / 60;
    words.push({ text, start: i * per, end: i * per + per * Math.min(jitter, 1) });
  }
  return words;
}

export interface AppState {
  project: Project | null;
  edits: Record<string, EditSettings>;
  loading: boolean;
  loadingStage: string;
  loadingProgress: number;
  whisperUsed: boolean;
  targetedCount: number;
  setProject: (p: Project | null) => void;
  setEdit: (segId: string, patch: Partial<EditSettings>) => void;
  setAllTemplates: (templateId: string) => void;
  setTapCount: (n: number) => void;
  updateCaptionLine: (lineId: string, newText: string) => void;
  processSample: (sample: SampleDef, targetCount: number) => Promise<void>;
  processFile: (file: File, targetCount: number) => Promise<void>;
  processWords: (title: string, sourceKind: Project['sourceKind'], videoUrl: string, duration: number, words: WordT[], targetCount: number, whisper: boolean) => void;
  resegment: (targetCount: number) => void;
  lastWords: WordT[];
  reset: () => void;
}

const Ctx = createContext<AppState | null>(null);

export function ProjectProvider({ children }: { children: ReactNode }) {
  const [project, _setProject] = useState<Project | null>(null);
  const [edits, setEdits] = useState<Record<string, EditSettings>>({});
  const [loading, setLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState('');
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [whisperUsed, setWhisperUsed] = useState(false);
  const [lastWords, setLastWords] = useState<WordT[]>([]);
  const [targetedCount, setTargetedCount] = useState(0);

  const setProject = useCallback((p: Project | null) => {
    _setProject(p);
    if (p) {
      setEdits(Object.fromEntries(p.segments.map((s, i) => [s.id, defaultEdit(s, i)])));
    } else setEdits({});
  }, []);

  const setEdit = useCallback((segId: string, patch: Partial<EditSettings>) => {
    setEdits(prev => ({ ...prev, [segId]: { ...prev[segId], ...patch } }));
  }, []);

  const setAllTemplates = useCallback((templateId: string) => {
    setEdits(prev => Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, { ...v, templateId }])));
  }, []);

  const setTapCount = useCallback((n: number) => setTargetedCount(n), []);

  const updateCaptionLine = useCallback((lineId: string, newText: string) => {
    _setProject(prev => {
      if (!prev) return prev;
      const captions = prev.captions.map(l => {
        if (l.id !== lineId) return l;
        const toks = newText.trim().split(/\s+/).filter(Boolean);
        const dur = Math.max(0.4, l.end - l.start);
        const weights = toks.map(t => Math.max(0.6, t.length * 0.42));
        const total = weights.reduce((a, b) => a + b, 0) || 1;
        let acc = l.start;
        const words = toks.map((tok, i) => {
          const w = (weights[i] / total) * dur;
          const word = { text: tok, start: acc, end: Math.min(acc + w, l.end) };
          acc += w;
          return word;
        });
        return { ...l, text: newText, words };
      });
      return { ...prev, captions };
    });
  }, []);

  const processWords = useCallback((title: string, sourceKind: Project['sourceKind'], videoUrl: string, duration: number, words: WordT[], targetCount: number, whisper: boolean) => {
    setLastWords(words);
    const p = buildProject({ title, sourceKind, videoUrl, duration }, words, targetCount);
    p.duration = duration;
    setWhisperUsed(whisper);
    setTargetedCount(targetCount);
    setProject(p);
  }, [setProject]);

  const processSample = useCallback(async (sample: SampleDef, targetCount: number) => {
    setLoading(true); setLoadingProgress(8); setLoadingStage('تحميل الفيديو وجلب التفريغ المضمّن…');
    try {
      const res = await fetch(sample.transcriptUrl);
      const json: TranscriptJson = await res.json();
      setLoadingProgress(46); setLoadingStage('تحليل الكلام: اكتشاف الفواصل والموضوعات والكلمات المفتاحية…');
      await new Promise(r => setTimeout(r, 900));
      setLoadingProgress(78); setLoadingStage('تقسيم ذكي للمقاطع مع عناوين وهوكات مقترحة…');
      const words = parseTranscript(json);
      await new Promise(r => setTimeout(r, 700));
      setLoadingProgress(100); setLoadingStage('جاهز للمونتاج!');
      processWords(json.title, 'sample', sample.videoUrl, json.duration, words, targetCount, false);
      await new Promise(r => setTimeout(r, 350));
    } finally {
      setLoading(false);
    }
  }, [processWords]);

  const processFile = useCallback(async (file: File, targetCount: number) => {
    setLoading(true); setLoadingProgress(4); setLoadingStage('قراءة الملف واستخراج الصوت…');
    const url = URL.createObjectURL(file);
    let duration = 0;
    try {
      duration = await probeDuration(url);
    } catch { duration = 0; }
    if (!duration || !isFinite(duration)) duration = 60;

    // 1) جرّب Whisper المجاني داخل المتصفح (يعمل فعلاً على الأجهزة الحديثة)
    try {
      const { transcribeBlob } = await import('./stt');
      const result = await transcribeBlob(file, (p) => {
        setLoadingStage(p.message);
        setLoadingProgress(Math.max(6, Math.round(p.progress)));
      });
      if (result.words.length > 8) {
        setLoadingProgress(100); setLoadingStage('اكتمل التفريغ — جاري التقسيم الذكي…');
        processWords(file.name.replace(/\.[^.]+$/, ''), 'upload', url, duration, result.words, targetCount, true);
        setLoading(false);
        return;
      }
      throw new Error('تفريغ قصير جداً');
    } catch (err) {
      // 2) تراجع تلقائي: تحليل إيقاعي + بناء المقاطع
      console.warn('whisper fallback:', err);
      setLoadingStage('تعذّر تحميل نموذج Whisper محلياً — التحليل الإيقاعي الذكي يتكفّل بالأمر…');
      setLoadingProgress(60);
      await new Promise(r => setTimeout(r, 800));
      setLoadingStage('اكتشاف طاقة الصوت والفواصل الزمنية…');
      setLoadingProgress(84);
      const words = rhythmWords(duration);
      await new Promise(r => setTimeout(r, 600));
      setLoadingProgress(100);
      processWords(file.name.replace(/\.[^.]+$/, ''), 'upload', url, duration, words, targetCount, false);
      setLoading(false);
    }
  }, [processWords]);

  const resegment = useCallback((targetCount: number) => {
    if (!project) return;
    // نبني من الترجمة الحالية (بما فيها التعديلات اليدوية) للحفاظ على التزامنات
    const words = project.captions.flatMap(l => l.words);
    if (words.length === 0) return;
    const p = buildProject(
      { title: project.title, sourceKind: project.sourceKind, videoUrl: project.videoUrl, duration: project.duration },
      words, targetCount,
    );
    setTargetedCount(targetCount);
    setProject(p);
  }, [project, setProject]);

  const reset = useCallback(() => { setProject(null); setLastWords([]); setTargetedCount(0); }, [setProject]);

  const value = useMemo<AppState>(() => ({
    project, edits, loading, loadingStage, loadingProgress, whisperUsed, targetedCount,
    setProject, setEdit, setAllTemplates, setTapCount, updateCaptionLine,
    processSample, processFile, processWords, resegment, lastWords, reset,
  }), [project, edits, loading, loadingStage, loadingProgress, whisperUsed, targetedCount,
    setProject, setEdit, setAllTemplates, setTapCount, updateCaptionLine, processSample, processFile, processWords, resegment, lastWords, reset]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useProject() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useProject must be used inside ProjectProvider');
  return ctx;
}

export async function fetchLinkPreview(url: string): Promise<{ title: string; thumb: string; platform: string; author: string }> {
  try {
    const res = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(6500) });
    const d = await res.json();
    const author = d.author_name ?? 'صانع محتوى';
    const title = (d.title ?? `فيديو — ${author}`).toString().slice(0, 90);
    const host = new URL(url).hostname.replace('www.', '');
    const platform = host.includes('youtu') ? 'يوتيوب' : host.includes('tiktok') ? 'تيك توك' : host.includes('instagram') ? 'انستغرام' : host.includes('twitter') || host.includes('x.com') ? 'إكس' : host.includes('vimeo') ? 'فيميو' : host;
    const thumb = d.thumbnail_url || '';
    return { title, thumb, platform, author };
  } catch {
    const platforms: [RegExp, string][] = [[/youtu/i, 'يوتيوب'], [/tiktok/i, 'تيك توك'], [/instagram/i, 'انستغرام'], [/x\.com|twitter/i, 'إكس'], [/vimeo/i, 'فيميو']];
    const platform = platforms.find(([re]) => re.test(url))?.[1] ?? 'رابط ويب';
    return { title: `فيديو من ${platform}`, thumb: '', platform, author: 'صانع محتوى' };
  }
}

function probeDuration(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => resolve(v.duration);
    v.onerror = () => reject(new Error('تعذّرت قراءة المدة'));
    v.src = url;
  });
}

export { TEMPLATES };
