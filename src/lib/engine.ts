// ════════════════════════════════════════════════════════════
//  قطّاع Engine — تحليل التفريغ، اكتشاف الفواصل والموضوعات،
//  التقسيم الذكي، القوالب، وأدوات الوقت. بلا أي اعتماد على DOM.
// ════════════════════════════════════════════════════════════

export interface WordT { text: string; start: number; end: number }
export interface CaptionLine { id: string; start: number; end: number; text: string; words: WordT[] }
export interface Segment {
  id: string; index: number; title: string; topic: string;
  start: number; end: number; keywords: string[]; hook: boolean;
}
export interface Project {
  id: string; title: string; sourceKind: 'sample' | 'upload' | 'link';
  videoUrl: string; duration: number; createdAt: number;
  captions: CaptionLine[]; words: WordT[];
  segments: Segment[]; keywords: string[]; suggestedCount: number;
}
export type ZoomMode = 'face' | 'calm' | 'dynamic';
export type MusicKind = 'none' | 'lofi' | 'cinema' | 'pulse';
export interface EditSettings {
  templateId: string; zoom: ZoomMode; reframe: boolean;
  captions: boolean; lowerThird: boolean; hook: boolean; music: MusicKind;
}

// ───────────────────────── القوالب الاحترافية ─────────────────────────
export type CaptionStyle = 'karaoke' | 'neon' | 'pop' | 'clean' | 'royal' | 'study';
export interface Template {
  id: string; name: string; desc: string; style: CaptionStyle;
  accent: string; accent2: string; caption: string; panel: string;
  gradient: string; dark: boolean; transition: 'sweep' | 'zoom' | 'flash' | 'fade';
}

export const TEMPLATES: Template[] = [
  { id: 'scarlet', name: 'الشارة القرمزية', desc: 'شارة إخبارية جريئة مع ترام أحمر وكتابة كرتونية', style: 'karaoke', accent: '#ef4444', accent2: '#f97316', caption: '#fde047', panel: '#171310', gradient: 'linear-gradient(165deg,#2b1210 0%,#1a0d10 55%,#120a0c 100%)', dark: true, transition: 'sweep' },
  { id: 'midnight', name: 'نبض منتصف الليل', desc: 'نيون سماوي ووردي على كحل — للحوارات العميقة', style: 'neon', accent: '#22d3ee', accent2: '#e879f9', caption: '#a5f3fc', panel: '#0a1220', gradient: 'linear-gradient(170deg,#0b1526 0%,#120a24 55%,#070b18 100%)', dark: true, transition: 'zoom' },
  { id: 'paper', name: 'الورقة النظيفة', desc: 'أبيض راقٍ بخط أسود — للمحتوى التعليمي والمهني', style: 'clean', accent: '#18181b', accent2: '#6366f1', caption: '#18181b', panel: '#f7f5f0', gradient: 'linear-gradient(170deg,#f6f4ee 0%,#eceae3 100%)', dark: false, transition: 'fade' },
  { id: 'sunset', name: 'الغروب المتدرّج', desc: 'تدرج برتقالي وردي دافئ مع كتابة ضخمة بيضاء', style: 'pop', accent: '#fb923c', accent2: '#f43f5e', caption: '#ffffff', panel: '#2a1417', gradient: 'linear-gradient(160deg,#3b1230 0%,#571d24 55%,#2a1020 100%)', dark: true, transition: 'flash' },
  { id: 'forest', name: 'ذهن هادئ', desc: 'أخضر عميق وكريمي — جلسات تأمل ووعي وإنتاجية', style: 'study', accent: '#34d399', accent2: '#fbbf24', caption: '#fef3c7', panel: '#0f1d17', gradient: 'linear-gradient(170deg,#12241b 0%,#0e1a24 60%,#0c1410 100%)', dark: true, transition: 'fade' },
  { id: 'electric', name: 'الصدمة الكهربائية', desc: 'أصفر وأسود بطابع ملصقات رياضية عدوانية', style: 'pop', accent: '#facc15', accent2: '#fde047', caption: '#facc15', panel: '#131313', gradient: 'linear-gradient(165deg,#1c1a08 0%,#141414 55%,#0d0d0d 100%)', dark: true, transition: 'flash' },
  { id: 'royal', name: 'فخامة ملكية', desc: 'كحلي وذهبي مع خط كلاسيكي — للثقلاء والأعمال', style: 'royal', accent: '#e3b959', accent2: '#f5d98c', caption: '#f5d98c', panel: '#0e1530', gradient: 'linear-gradient(165deg,#101733 0%,#0c1024 55%,#090c1c 100%)', dark: true, transition: 'zoom' },
  { id: 'glitch', name: 'شفرة المستقبل', desc: 'سايبير أخضر مع شبكة تقنية — للتقنية والذكاء', style: 'neon', accent: '#4ade80', accent2: '#22d3ee', caption: '#bbf7d0', panel: '#060f0a', gradient: 'linear-gradient(170deg,#08120c 0%,#071016 60%,#050d0a 100%)', dark: true, transition: 'sweep' },
];
export const templateById = (id: string) => TEMPLATES.find(t => t.id === id) ?? TEMPLATES[0];

// ───────────────────────── كلمات الوقف ─────────────────────────
const AR_STOP = new Set('من في على عن الى إلى ان أن انه أنها اني أنا هو هي هم هن نحن انت أنت ما هذا هذه ذلك التي الذي اللتي لكم لنا لهم كل بعض ايضا أيضا قد كان كانت يكون بين عند ثم او أو لا لن لم بعد قبل فوق تحت حيث هنا هناك حتي حتى مثل ربما حول خلال ضد فكيف فهو فهي هذا الي كيف ليه مش عشان مع بس جدا يعني هيك hey'.split(' '));
const EN_STOP = new Set('the a an and or to of in on for with is are was were this that it you your we i he she they them his her its as at by from be have has had not but they he ll ve re s t'.split(' '));
export const tokenize = (text: string): string[] =>
  text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/)
    .filter(w => w.length > 2 && !AR_STOP.has(w) && !EN_STOP.has(w));

const hasArabic = (s: string) => /[\u0600-\u06FF]/.test(s);

// ───────────────────────── تقطيع الترجمة للأسطر ─────────────────────────
export function chunkCaptions(words: WordT[], maxDur = 2.7, maxWords = 9): CaptionLine[] {
  if (!words.length) return [];
  const lines: CaptionLine[] = [];
  let cur: WordT[] = [];
  let lineStart = words[0].start;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    cur.push(w);
    const next = words[i + 1];
    const tooLong = next ? (next.end - lineStart > maxDur || cur.length >= maxWords) : true;
    const gapBreak = next ? (next.start - w.end) > 0.85 : false;
    if (!next || tooLong || gapBreak) {
      lines.push({ id: 'l' + i, start: lineStart, end: Math.max(w.end, lineStart + 0.6), text: cur.map(x => x.text).join(' '), words: [...cur] });
      cur = [];
      if (next) lineStart = next.start;
    }
  }
  return lines;
}

export const activeLineIndex = (lines: CaptionLine[], t: number): number => {
  for (let i = 0; i < lines.length; i++) if (t >= lines[i].start && t <= lines[i].end + 0.15) return i;
  return -1;
};

// ───────────────────────── التقسيم الذكي للموضوعات ─────────────────────────
const arabicTitleBank = [(k: string) => `الحقيقة عن ${k}`, (k: string) => `لماذا الجميع يتحدث عن ${k}`, (k: string) => `${k}: الدليل الكامل`, (k: string) => `كيف تتقن ${k} خطوة خطوة`, (k: string) => `سر ${k} الذي لا يخبرك به أحد`];
const englishTitleBank = [(k: string) => `The truth about ${k}`, (k: string) => `Why everyone is talking about ${k}`, (k: string) => `${k}: the complete guide`, (k: string) => `How to master ${k} step by step`, (k: string) => `The ${k} secret nobody tells you`];

const TOPIC_BANKS: [RegExp, string][] = [
  [/نجاح|هدف|اهداف|تطوير|ذات|success|goal|habit/i, 'تطوير الذات'],
  [/مال|ربح|فلوس|دخل|ثرو|money|profit|income|wealth/i, 'المال والأعمال'],
  [/تسويق|brand|market|اعلان|إعلان/i, 'التسويق'],
  [/تقنية|ذكاء|ai|برمج|tech|smart/i, 'التقنية'],
  [/صح|طعام|نوم|رياض|health|food|sleep/i, 'الصحة'],
  [/وقت|انتاج|إنتاج|تركيز|time|focus|productiv/i, 'الإنتاجية'],
  [/مشروع|رياد|ابداع|إبداع|عمل|startup|business/i, 'ريادة الأعمال'],
  [/علاقات?|اصدقاء|أصدقاء|social|relation/i, 'العلاقات'],
];
const topicFor = (keys: string[]) => {
  for (const k of keys) for (const [re, label] of TOPIC_BANKS) if (re.test(k)) return label;
  return 'حوار مركز';
};

export interface Analysis { segments: Segment[]; keywords: string[]; suggestedCount: number }

export function analyzeTranscript(lines: CaptionLine[], targetCount: number): Analysis {
  const duration = lines.length ? lines[lines.length - 1].end - lines[0].start : 0;
  const fullText = lines.map(l => l.text).join(' ');
  const tokens = tokenize(fullText);
  const freq = new Map<string, number>();
  tokens.forEach(t => freq.set(t, (freq.get(t) ?? 0) + 1));
  const keywords = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(e => e[0]);
  const suggestedCount = Math.max(3, Math.min(10, Math.round(duration / 9)));
  let k = targetCount <= 0 ? suggestedCount : targetCount;
  k = Math.max(1, Math.min(k, Math.max(1, lines.length)));

  const minDur = Math.max(4.5, (duration / k) * 0.55);
  const novelty = (i: number) => {
    const before = new Set(tokenize(lines.slice(Math.max(0, i - 2), i + 1).map(l => l.text).join(' ')));
    const after = tokenize(lines.slice(i + 1, i + 4).map(l => l.text).join(' '));
    if (!after.length) return 0;
    return after.filter(t => !before.has(t)).length / after.length;
  };
  const gapAt = (i: number) => lines[i + 1].start - lines[i].end;

  const candidates = Array.from({ length: Math.max(0, lines.length - 1) }, (_, i) => ({
    i, score: gapAt(i) * 3 + novelty(i) * 1.7,
  })).sort((a, b) => b.score - a.score);

  const chosen: number[] = [];
  for (const c of candidates) {
    if (chosen.length >= k - 1) break;
    const sorted = [...chosen, c.i].sort((a, b) => a - b);
    const pounds = [lines[0].start, ...sorted.map(j => lines[j].end), lines[lines.length - 1].end];
    let ok = true;
    for (let j = 0; j < pounds.length - 1; j++) if (pounds[j + 1] - pounds[j] < minDur) { ok = false; break; }
    if (ok) chosen.push(c.i);
  }
  if (chosen.length < k - 1) {
    chosen.length = 0;
    for (let j = 1; j < k; j++) {
      const target = lines[0].start + (duration * j) / k;
      let best = 0, bd = Infinity;
      for (let i = 0; i < lines.length - 1; i++) { const d = Math.abs(lines[i].end - target); if (d < bd) { bd = d; best = i; } }
      if (!chosen.includes(best)) chosen.push(best);
    }
  }
  const cuts = [...chosen].sort((a, b) => a - b);
  const bounds = [0, ...cuts.map(i => i + 1), lines.length];
  const ar = hasArabic(fullText);
  const bank = ar ? arabicTitleBank : englishTitleBank;

  const segments: Segment[] = [];
  for (let s = 0; s < bounds.length - 1; s++) {
    const a = bounds[s], b = bounds[s + 1];
    if (a >= b) continue;
    const segLines = lines.slice(a, b);
    const segTokens = tokenize(segLines.map(l => l.text).join(' '));
    const sf = new Map<string, number>();
    segTokens.forEach(t => sf.set(t, (sf.get(t) ?? 0) + 1));
    const segKeys = [...sf.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3).map(e => e[0]);
    const lead = segKeys[0] ?? (ar ? 'المحتوى' : 'content');
    const exciting = segLines.some(l => /[!?؟]/.test(l.text)) || segKeys.some(key => (freq.get(key) ?? 0) >= 3);
    segments.push({
      id: 'seg_' + s + '_' + Math.random().toString(36).slice(2, 8),
      index: s + 1,
      title: bank[s % bank.length](lead),
      topic: topicFor(segKeys),
      start: segLines[0].start,
      end: segLines[segLines.length - 1].end,
      keywords: segKeys,
      hook: s === 0 || s === 1 || exciting,
    });
  }
  return { segments, keywords, suggestedCount };
}

// ───────────────────────── بناء مشروع كامل ─────────────────────────
export function buildProject(
  meta: { title: string; sourceKind: Project['sourceKind']; videoUrl: string; duration: number },
  words: WordT[],
  targetCount: number,
): Project {
  const captions = chunkCaptions(words);
  const { segments, keywords, suggestedCount } = analyzeTranscript(captions, targetCount);
  return {
    id: 'prj_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
    title: meta.title, sourceKind: meta.sourceKind, videoUrl: meta.videoUrl,
    duration: meta.duration, createdAt: Date.now(),
    captions, words, segments, keywords, suggestedCount,
  };
}

// ───────────────────────── إعدادات افتراضية مختلفة لكل جزء ─────────────────────────
const ZOOM_ROT: ZoomMode[] = ['dynamic', 'face', 'dynamic', 'calm', 'face', 'dynamic'];
const MUSIC_ROT: MusicKind[] = ['pulse', 'lofi', 'cinema', 'lofi', 'pulse', 'cinema'];
export const defaultEdit = (seg: Segment, idx: number): EditSettings => ({
  templateId: TEMPLATES[(idx * 3 + 2) % TEMPLATES.length].id,
  zoom: ZOOM_ROT[idx % ZOOM_ROT.length],
  reframe: true, captions: true, lowerThird: true,
  hook: seg.hook, music: MUSIC_ROT[idx % MUSIC_ROT.length],
});

// ───────────────────────── أدوات ─────────────────────────
export const fmtTime = (s: number) => {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
};
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smoothstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** الزوم الديناميكي الذكي: لكمة افتتاحية ثم دفعات دفع متتابعة حسب الإيقاع + نبض عند كلمات التركيز */
export function zoomAt(tRel: number, duration: number, mode: ZoomMode, segIndex: number): number {
  if (mode === 'calm') return 1.08 + 0.07 * smoothstep(0, duration, tRel);
  let zoom = 1.32 - 0.34 * smoothstep(0, Math.min(0.9, duration * 0.25), tRel); // اللكمة الافتتاحية
  const pulses = Math.max(2, Math.floor(duration / 3.2));
  for (let i = 1; i <= pulses; i++) {
    const pt = (duration / (pulses + 1)) * i + ((segIndex * 0.7 + i * 0.9) % 1.3);
    const amp = mode === 'dynamic' ? 0.22 : 0.13;
    const w = 0.85 + ((i * 13 + segIndex * 7) % 10) / 22;
    const up = smoothstep(pt - w * 0.45, pt, tRel);
    const down = smoothstep(pt, pt + w, tRel);
    zoom += amp * (up - down);
  }
  return clamp(zoom, 0.97, 1.6);
}
/** نقطة التركيز الأفقية (تتبّع وجه مُحاكى بمنحنيات ناعمة حتمية) */
export function focalAt(tRel: number, mode: ZoomMode, segIndex: number): number {
  const drift = mode === 'calm' ? 0.03 : mode === 'face' ? 0.075 : 0.11;
  return 0.5 + drift * Math.sin(tRel * 0.6 + segIndex * 1.7) + drift * 0.55 * Math.sin(tRel * 1.35 + segIndex * 0.6);
}

export const totalDuration = (p: Project) => p.segments.reduce((a, s) => a + (s.end - s.start), 0);
export const cn = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' ');
