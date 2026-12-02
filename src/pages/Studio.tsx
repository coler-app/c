import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight, Play, Pause, RotateCcw, Scissors, Layers, Sparkles, Wand2, Type, ZoomIn,
  Music4, Download, Loader2, CheckCircle2, AlertTriangle, FileVideo, Mic, BadgeCheck, X,
  ChevronDown, Zap, Film, ListMusic, Volume2, Circle, Maximize2, Pencil, Captions, Gauge, StopCircle,
} from 'lucide-react';
import { Navbar } from '../components/Layout';
import { useProject } from '../lib/project';
import {
  fmtTime, activeLineIndex, TEMPLATES, templateById, type EditSettings, type MusicKind, type ZoomMode,
} from '../lib/engine';
import { drawScene } from '../lib/renderer';
import { exportSegment, supportsExport, type ExportProgress } from '../lib/exporter';
import { audio } from '../lib/audio';

type Tab = 'templates' | 'captions' | 'style' | 'audio';
interface SegExport { status: 'idle' | 'working' | 'done' | 'error'; percent: number; url?: string; fileName?: string; sizeMB?: number; mime?: string; error?: string }

export default function Studio() {
  const nav = useNavigate();
  const { project, edits, setEdit, setAllTemplates, resegment, updateCaptionLine, reset, whisperUsed } = useProject();

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const timeLabelRef = useRef<HTMLSpanElement>(null);
  const saveVideoRef = useRef<HTMLVideoElement | null>(null);
  const exportAbort = useRef<AbortController | null>(null);

  const [selectedId, setSelectedId] = useState<string>('');
  const [tab, setTab] = useState<Tab>('templates');
  const [playing, setPlaying] = useState(false);
  const [exports, setExports] = useState<Record<string, SegExport>>({});
  const [exportWave, setExportWave] = useState<{ current: number; total: number } | null>(null);
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);
  const [resegCount, setResegCount] = useState(0);
  const [tick, setTick] = useState(0);

  const segments = project?.segments ?? [];
  const seg = segments.find(s => s.id === selectedId) ?? segments[0];
  const edit: EditSettings | undefined = seg ? edits[seg.id] : undefined;

  useEffect(() => { if (!project) nav('/'); }, [project, nav]);
  useEffect(() => { if (segments.length && !segments.find(s => s.id === selectedId)) setSelectedId(segments[0].id); }, [segments, selectedId]);
  useEffect(() => { setResegCount(project ? project.segments.length : 0); setExports({}); }, [project?.id]); // eslint-disable-line

  // إيقاف الموسيقى عند مغادرة الاستوديو
  useEffect(() => () => audio.stopMusic(), []);

  // ─── حلقة الرسم + إدارة التشغيل ─────────────────────────────
  useEffect(() => {
    const v = videoRef.current; const c = canvasRef.current;
    if (!v || !c || !seg || !project || !edit) return;
    const ctx = c.getContext('2d', { alpha: false });
    if (!ctx) return;
    let raf = 0;
    const tick = () => {
      const t = v.currentTime;
      if (t >= seg.end && !v.paused) { v.pause(); setPlaying(false); }
      try {
        drawScene(ctx, {
          template: templateById(edit.templateId), seg, captions: project.captions, settings: edit,
          video: v, time: Math.min(t, seg.end - 0.001), width: 540, height: 960,
          segIndex: seg.index - 1, totalSegments: segments.length, projectTitle: project.title,
        });
      } catch { /* الإطار غير جاهز */ }
      if (progressRef.current) progressRef.current.style.width = `${(Math.min(Math.max(t - seg.start, 0), seg.end - seg.start) / (seg.end - seg.start)) * 100}%`;
      if (timeLabelRef.current) timeLabelRef.current.textContent = fmtTime(Math.max(0, t - seg.start));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [seg?.id, project, edit, segments.length]); // eslint-disable-line

  // تحريك الفيديو عند تغيير الجزء المحدد
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !seg) return;
    v.pause(); setPlaying(false);
    const doSeek = () => { try { v.currentTime = seg.start + 0.001; } catch { /* noop */ } };
    if (v.readyState >= 1) doSeek();
    else v.addEventListener('loadedmetadata', doSeek, { once: true });
  }, [seg?.id]); // eslint-disable-line

  // نبضة زمنية هادئة لتحديث تظليل سطور الترجمة النشطة
  useEffect(() => { const id = setInterval(() => setTick(t => t + 1), 220); return () => clearInterval(id); }, []);

  const togglePlay = useCallback(() => {
    const v = videoRef.current; if (!v || !seg) return;
    if (v.paused) {
      if (v.currentTime >= seg.end - 0.05 || v.currentTime < seg.start) v.currentTime = seg.start + 0.001;
      v.play().catch(() => { });
      setPlaying(true);
      if (edit?.music && edit.music !== 'none') audio.startMusic(edit.music);
    } else {
      v.pause(); setPlaying(false); audio.stopMusic();
    }
  }, [seg, edit?.music]);

  const restart = useCallback(() => {
    const v = videoRef.current; if (!v || !seg) return;
    v.currentTime = seg.start + 0.001; v.play().catch(() => { }); setPlaying(true);
  }, [seg]);

  useEffect(() => () => audio.stopMusic(), [seg?.id]); // إعادة ضبط الموسيقى عند تبديل الجزء

  const seekBy = useCallback((frac: number) => {
    const v = videoRef.current; if (!v || !seg) return;
    v.currentTime = seg.start + frac * (seg.end - seg.start);
  }, [seg]);

  const pushToast = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts(ts => [...ts, { id, text }]);
    setTimeout(() => setToasts(ts => ts.filter(t => t.id !== id)), 3800);
  }, []);

  // ─── التصدير ───────────────────────────────────────────────
  const runExport = useCallback(async (segIds: string[]) => {
    if (!project) return;
    const v = videoRef.current;
    if (v) { v.pause(); setPlaying(false); }
    audio.stopMusic();
    const target = segIds.filter(id => exports[id]?.status !== 'done');
    if (!target.length) { pushToast('كل الأجزاء مُصدّرة بالفعل'); return; }

    const env = document.createElement('video');
    env.src = project.videoUrl; env.preload = 'auto'; env.crossOrigin = 'anonymous';
    env.muted = false; env.playsInline = true;
    env.style.cssText = 'position:fixed;bottom:0;right:0;width:2px;height:2px;opacity:0;pointer-events:none;z-index:-1';
    document.body.appendChild(env);
    saveVideoRef.current = env;
    setExportWave({ current: 0, total: target.length });

    for (let i = 0; i < target.length; i++) {
      const id = target[i];
      const s = project.segments.find(x => x.id === id)!;
      const settings = edits[id];
      setExportWave({ current: i + 1, total: target.length });
      setExports(prev => ({ ...prev, [id]: { status: 'working', percent: 0 } }));
      const ac = new AbortController(); exportAbort.current = ac;
      try {
        // إيقاف الموسيقى يعمل على سياق منفصل داخل المُصدّر
        const result = await exportSegment(env, s, project, settings, s.index - 1, project.segments.length, (p: ExportProgress) => {
          setExports(prev => ({ ...prev, [id]: { ...prev[id], status: 'working', percent: p.percent } }));
        }, ac.signal);
        setExports(prev => ({
          ...prev, [id]: { status: 'done', percent: 100, url: result.url, fileName: result.fileName, sizeMB: result.sizeMB, mime: result.mime },
        }));
        // تنزيل تلقائي عند تصدير الكل
        if (target.length > 1) {
          const a = document.createElement('a'); a.href = result.url; a.download = result.fileName; a.click();
        }
        pushToast(`تم تصدير الجزء ${s.index} بنجاح`);
      } catch (err: any) {
        setExports(prev => ({ ...prev, [id]: { status: 'error', percent: 0, error: err?.message ?? 'فشل التصدير' } }));
        pushToast(`تعذّر تصدير الجزء ${s.index}`);
      }
    }
    setExportWave(null);
    exportAbort.current = null;
    if (saveVideoRef.current) { saveVideoRef.current.remove(); saveVideoRef.current = null; }
  }, [project, edits, exports, pushToast]);

  const doneCount = useMemo(() => Object.values(exports).filter(e => e.status === 'done').length, [exports]);
  const isExporting = exportWave !== null;

  if (!project || !seg || !edit) return <div className="min-h-screen bg-[#0d0d16]" />;

  const segDuration = seg.end - seg.start;
  const nowT = Math.min(videoRef.current?.currentTime ?? seg.start, seg.end);
  void tick; // الاعتماد على النبضة يحدّث هذا السطر دورياً
  const activeLineIdx = activeLineIndex(project.captions.filter(l => l.start < seg.end && l.end > seg.start), nowT);
  const segLines = project.captions.filter(l => l.start < seg.end && l.end > seg.start);
  const localToSource = (l: { start: number; end: number }) => ({ start: l.start - seg.start, end: l.end - seg.start });

  return (
    <div className="min-h-screen bg-[#0d0d16] text-[#eceaf4]" dir="rtl">
      <Navbar />

      <div className="pt-[76px] pb-10">
        {/* ─── شريط عنوان المشروع ─── */}
        <div className="border-b border-white/[0.06] bg-[#101018]/70 backdrop-blur">
          <div className="mx-auto max-w-[1500px] px-3 sm:px-5 h-14 flex items-center gap-3 overflow-x-auto nice-scroll">
            <button onClick={() => { reset(); nav('/'); }} className="shrink-0 flex items-center gap-1.5 text-[12px] font-bold text-zinc-400 hover:text-white transition-colors">
              <ArrowRight size={15} /> رجوع
            </button>
            <span className="shrink-0 h-5 w-px bg-white/10" />
            <div className="shrink-0 flex items-center gap-2 min-w-0">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-600/25 border border-violet-500/30"><Scissors size={13} className="text-violet-300" /></span>
              <div className="leading-tight">
                <div className="text-[11.5px] font-bold text-zinc-100 max-w-[280px] sm:max-w-[420px] truncate">{project.title}</div>
                <div className="text-[9px] text-zinc-500">{segments.length} مقاطع · {fmtTime(project.duration)} · {whisperUsed ? 'تفريغ Whisper حقيقي' : 'تحليل ذكي'}</div>
              </div>
            </div>
            <span className="flex-1" />
            <div className="shrink-0 hidden md:flex items-center gap-1.5">
              {project.keywords.slice(0, 5).map(k => <span key={k} className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[9.5px] text-zinc-400">#{k}</span>)}
            </div>
            <span className="shrink-0 flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-1 text-[9px] font-bold text-emerald-300"><BadgeCheck size={11} /> كل شيء يعمل محلياً</span>
          </div>
        </div>

        <div className="mx-auto max-w-[1500px] px-3 sm:px-5 mt-4 grid grid-cols-1 lg:grid-cols-[400px_minmax(0,1fr)] gap-4">

          {/* ══════════ العمود الأيسر: الأجزاء ══════════ */}
          <div className="space-y-3">
            {/* اقتراح الذكاء الاصطناعي */}
            <div className="rounded-2xl border border-amber-400/20 bg-gradient-to-l from-amber-500/[0.09] to-fuchsia-500/[0.06] p-3.5 flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 border border-amber-400/25"><Sparkles size={18} className="text-amber-300" /></span>
              <div className="min-w-0 flex-1">
                <div className="text-[11.5px] font-black text-amber-200">الذكاء الاصطناعي يقترح {project.suggestedCount} مقاطع لهذا الفيديو</div>
                <div className="text-[9.5px] text-zinc-400 mt-0.5">بناءً على كثافة الموضوعات والتغيرات في الإيقاع والوقفات الصوتية</div>
                <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                  {[0, 3, 5, 10].map(n => (
                    <button key={n} onClick={() => { setResegCount(n); resegment(n); audio.sfx('pop'); }}
                      className={`h-7 min-w-8 px-2 rounded-lg text-[10.5px] font-black border transition-all ${resegCount === n ? 'border-amber-400/60 bg-amber-400/20 text-amber-200' : 'border-white/[0.08] text-zinc-400 hover:text-white'}`}>
                      {n === 0 ? 'تلقائي' : n}
                    </button>
                  ))}
                  <span className="text-[9px] text-zinc-500 mr-1">أعد التقسيم الآن</span>
                </div>
              </div>
            </div>

            {/* ترويسة القائمة + تصدير الكل */}
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2 text-[12px] font-black text-zinc-200"><Layers size={14} className="text-violet-300" /> الأجزاء ({segments.length})</div>
              <button onClick={() => runExport(segments.map(s => s.id))} disabled={isExporting}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-l from-emerald-600 to-teal-600 px-3 py-2 text-[11px] font-black text-white shadow hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all">
                {isExporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                {isExporting ? `يصدّر ${exportWave!.current}/${exportWave!.total}…` : 'تصدير الكل MP4'}
              </button>
            </div>

            {/* قائمة الأجزاء */}
            <div className="space-y-2 max-h-[62vh] lg:max-h-[70vh] overflow-y-auto nice-scroll pl-0.5">
              {segments.map(s => {
                const e = edits[s.id];
                const ex = exports[s.id];
                const active = s.id === seg.id;
                const t = e ? templateById(e.templateId) : TEMPLATES[0];
                return (
                  <button key={s.id} onClick={() => setSelectedId(s.id)}
                    className={`w-full text-right rounded-2xl border p-2.5 flex gap-2.5 transition-all duration-200 ${active ? 'border-violet-500/50 bg-violet-600/[0.13] shadow-[0_0_0_1px_rgba(167,139,250,0.35),0_14px_44px_-18px_rgba(139,92,246,0.55)]' : 'border-white/[0.06] bg-[#14141f] hover:border-white/[0.14]'}`}>
                    {/* صورة مصغرة للقالب */}
                    <div className="relative w-[62px] h-[104px] shrink-0 rounded-xl overflow-hidden border border-white/10 flex flex-col items-center justify-center gap-1" style={{ background: t.gradient }}>
                      <span className="text-[14px] font-black" style={{ color: t.caption, fontFamily: 'Cairo' }}>{s.index}</span>
                      <span className="h-[2px] w-8 rounded-full" style={{ background: t.accent }} />
                      <span className="text-[6.5px] font-bold opacity-80" style={{ color: t.accent2 }}>{t.name}</span>
                      {s.hook && <span className="absolute top-1 right-1 rounded bg-fuchsia-600 px-1 py-0.5 text-[6px] font-black text-white">هوك</span>}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[9px] font-black text-violet-300">الجزء {s.index}</span>
                        <span className="rounded-full bg-white/[0.05] border border-white/[0.07] px-1.5 py-0.5 text-[8.5px] text-zinc-400">{fmtTime(s.end - s.start)}</span>
                        <span className="rounded-full bg-white/[0.05] border border-white/[0.07] px-1.5 py-0.5 text-[8.5px] text-zinc-400 hidden sm:inline">{s.topic}</span>
                      </div>
                      <div className="mt-1 text-[11px] font-bold text-zinc-100 leading-5 line-clamp-2 min-h-[40px]">{s.title}</div>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <div className="flex gap-1 flex-wrap">{s.keywords.slice(0, 2).map(k => <span key={k} className="text-[8.5px] text-zinc-500">#{k}</span>)}</div>
                        {ex?.status === 'done' ? (
                          <span className="flex items-center gap-1 text-[9px] font-black text-emerald-300"><CheckCircle2 size={11} /> جاهز</span>
                        ) : ex?.status === 'working' ? (
                          <span className="flex items-center gap-1 text-[9px] font-black text-amber-300"><Loader2 size={11} className="animate-spin" /> {ex.percent}%</span>
                        ) : (
                          <span className="text-[8.5px] text-zinc-600">{fmtTime(s.start)} ← {fmtTime(s.end)}</span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ══════════ العمود الأيمن: المعاينة + المحرر ══════════ */}
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,auto)_1fr] gap-4 items-start">

            {/* ─── المعاينة 9:16 ─── */}
            <div className="mx-auto w-full max-w-[340px]">
              <div className="relative rounded-[30px] border border-white/[0.1] bg-[#101018] p-2 shadow-[0_30px_80px_-30px_rgba(139,92,246,0.5)]">
                <div className="relative overflow-hidden rounded-[22px] bg-black">
                  <canvas ref={canvasRef} width={540} height={960} className="block w-full h-auto cursor-pointer" onClick={togglePlay} />
                  <video ref={videoRef} src={project.videoUrl} playsInline preload="auto" aria-hidden className="pointer-events-none absolute bottom-0 right-0 h-px w-px opacity-0" />
                  {/* أزرار عائمة */}
                  <button onClick={togglePlay} className="absolute bottom-4 left-1/2 -translate-x-1/2 flex h-14 w-14 items-center justify-center rounded-full bg-black/55 backdrop-blur border border-white/25 text-white hover:bg-black/75 hover:scale-105 transition-all shadow-xl">
                    {playing ? <Pause size={22} fill="white" /> : <Play size={22} fill="white" className="mr-[-2px]" />}
                  </button>
                  <span className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-black/60 backdrop-blur px-2 py-1 text-[8px] font-bold text-zinc-300 border border-white/10"><Circle size={6} fill="#f43f5e" className="text-rose-500" /> معاينة حية 9:16</span>
                </div>
                {/* شريط النقل */}
                <div className="px-1.5 pt-2 pb-1">
                  <div className="relative h-2.5 rounded-full bg-white/[0.08] overflow-hidden cursor-pointer" onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    seekBy(1 - (e.clientX - r.left) / r.width); // RTL
                  }}>
                    <div ref={progressRef} className="absolute top-0 right-0 h-full rounded-full bg-gradient-to-l from-violet-400 to-fuchsia-500" style={{ width: '0%' }} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[9.5px] text-zinc-500 font-mono">
                    <span ref={timeLabelRef}>0:00</span>
                    <button onClick={restart} className="flex items-center gap-1 text-zinc-400 hover:text-white transition-colors"><RotateCcw size={11} /> إعادة</button>
                    <span>{fmtTime(segDuration)}</span>
                  </div>
                </div>
              </div>

              {/* زر التصدير الرئيسي */}
              <div className="mt-3">
                {exports[seg.id]?.status === 'done' ? (
                  <a href={exports[seg.id].url} download={exports[seg.id].fileName ?? `qattaa_part${seg.index}.mp4`}
                    className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-emerald-600 to-teal-600 font-black text-[13px] text-white shadow-lg shadow-emerald-950/50 hover:from-emerald-500 hover:to-teal-500 transition-all">
                    <Download size={17} /> تحميل الجزء {seg.index} — {exports[seg.id].sizeMB ? `${exports[seg.id].sizeMB} م.ب` : 'جاهز'}
                  </a>
                ) : (
                  <button onClick={() => runExport([seg.id])} disabled={isExporting}
                    className="relative flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-l from-violet-600 to-fuchsia-600 font-black text-[13px] text-white shadow-lg shadow-fuchsia-950/40 hover:from-violet-500 hover:to-fuchsia-500 disabled:cursor-wait transition-all">
                    {exports[seg.id]?.status === 'working' && (
                      <span className="absolute inset-y-0 right-0 bg-white/15 transition-all duration-150" style={{ width: `${exports[seg.id].percent}%` }} />
                    )}
                    <span className="relative flex items-center gap-2">
                      {exports[seg.id]?.status === 'working'
                        ? <><Loader2 size={16} className="animate-spin" /> يصدر الجزء {seg.index}… {exports[seg.id].percent}%</>
                        : <><FileVideo size={17} /> تصدير الجزء {seg.index} — MP4 9:16</>}
                    </span>
                  </button>
                )}
                {exports[seg.id]?.status === 'working' && (
                  <button onClick={() => exportAbort.current?.abort()} className="mt-1.5 flex w-full items-center justify-center gap-1.5 text-[10px] font-bold text-zinc-500 hover:text-rose-300 transition-colors"><StopCircle size={12} /> إيقاف التصدير</button>
                )}
                {doneCount > 0 && <div className="mt-1.5 text-center text-[9.5px] text-emerald-400/80 font-bold">تم تصدير {doneCount} من {segments.length} مقاطع — جاهزة للنشر الآن</div>}
                <div className="mt-1 text-center text-[8.5px] text-zinc-600">يُسجَّل مقطعاً مقطعاً بالكامل داخل جهازك: زوم + انتقالات + ترجمة + موسيقى → ملف MP4/WebM</div>
              </div>
            </div>

            {/* ─── لوحة التحرير ─── */}
            <div className="rounded-3xl border border-white/[0.07] bg-[#12121b] overflow-hidden min-w-0">
              {/* التبويبات */}
              <div className="flex border-b border-white/[0.06] bg-[#0f0f18] overflow-x-auto nice-scroll">
                {([
                  { id: 'templates', label: 'القوالب', icon: Wand2 },
                  { id: 'captions', label: 'الترجمة', icon: Captions },
                  { id: 'style', label: 'الزوم والمشهد', icon: ZoomIn },
                  { id: 'audio', label: 'الصوت والمؤثرات', icon: ListMusic },
                ] as { id: Tab; label: string; icon: any }[]).map(({ id, label, icon: Icon }) => (
                  <button key={id} onClick={() => setTab(id)}
                    className={`flex items-center gap-1.5 px-4 sm:px-5 h-12 text-[12px] font-black whitespace-nowrap border-b-2 transition-all ${tab === id ? 'border-fuchsia-500 text-fuchsia-300 bg-fuchsia-500/[0.06]' : 'border-transparent text-zinc-500 hover:text-zinc-200'}`}>
                    <Icon size={14} /> {label}
                  </button>
                ))}
              </div>

              <div className="p-4 max-h-[560px] overflow-y-auto nice-scroll">
                {/* ════ القوالب ════ */}
                {tab === 'templates' && (
                  <div>
                    <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
                      <div className="text-[11.5px] font-bold text-zinc-400">اختر قالباً مختلفاً لكل جزء — كل قالب له زخارف وانتقالات وهوية كاملة</div>
                      <button onClick={() => { setAllTemplates(edit.templateId); pushToast('طُبّق هذا القالب على كل الأجزاء'); }}
                        className="shrink-0 text-[10px] font-black text-violet-300 border border-violet-500/30 bg-violet-500/10 rounded-lg px-2 py-1.5 hover:bg-violet-500/20 transition-colors">تطبيق على كل الأجزاء</button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {TEMPLATES.map(t => {
                        const selected = edit.templateId === t.id;
                        return (
                          <button key={t.id} onClick={() => { setEdit(seg.id, { templateId: t.id }); audio.sfx('click'); }}
                            className={`relative rounded-2xl overflow-hidden border text-right transition-all duration-200 ${selected ? 'border-fuchsia-400/70 ring-2 ring-fuchsia-500/40 -translate-y-0.5 shadow-[0_16px_40px_-16px_rgba(217,70,239,0.5)]' : 'border-white/[0.08] hover:border-white/[0.18]'}`}>
                            <div className="h-24 flex flex-col items-center justify-center gap-1 px-1" style={{ background: t.gradient }}>
                              <span className="text-[12px] font-black text-center leading-4" style={{ color: t.caption, textShadow: t.dark ? '0 1px 4px rgba(0,0,0,0.8)' : 'none', fontFamily: 'Cairo' }}>
                                <span style={{ color: t.accent }}>الكلمة</span> تضيء<br />لحظة نطقها
                              </span>
                              <span className="h-[2.5px] w-10 rounded-full" style={{ background: t.accent }} />
                            </div>
                            <div className="p-2 bg-[#16161f]">
                              <div className="text-[10px] font-black text-zinc-100">{t.name}</div>
                              <div className="text-[7.5px] text-zinc-500 leading-3 mt-0.5 line-clamp-2 min-h-[22px]">{t.desc}</div>
                            </div>
                            {selected && <span className="absolute top-1.5 left-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-fuchsia-500 shadow"><CheckCircle2 size={13} className="text-white" /></span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* ════ الترجمة ════ */}
                {tab === 'captions' && (
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                      <div className="flex items-center gap-2 text-[11.5px] font-bold text-zinc-400"><Pencil size={12} /> عدّل أي سطر — تُعاد مزامنة الكلمات تلقائياً أثناء المعاينة والتصدير</div>
                      <button onClick={() => setEdit(seg.id, { captions: !edit.captions })}
                        className={`shrink-0 flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10.5px] font-black transition-all ${edit.captions ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300' : 'border-white/10 text-zinc-500'}`}>
                        <Captions size={12} /> الترجمة {edit.captions ? 'مفعّلة' : 'معطّلة'}
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {segLines.map((l, i) => {
                        const local = localToSource(l);
                        const isActive = activeLineIdx === i;
                        return (
                          <div key={l.id} className={`rounded-2xl border p-2 transition-all ${isActive ? 'border-amber-400/40 bg-amber-400/[0.06]' : 'border-white/[0.06] bg-[#15151f]'}`}>
                            <div className="flex items-center gap-2">
                              <span className="shrink-0 font-mono text-[9px] text-zinc-500 w-14">{fmtTime(local.start)}–{fmtTime(local.end)}</span>
                              <input
                                value={l.text}
                                onChange={e => updateCaptionLine(l.id, e.target.value)}
                                className="w-full bg-transparent border-0 text-[12px] font-semibold text-zinc-100 h-8 leading-8"
                                dir="rtl"
                              />
                            </div>
                          </div>
                        );
                      })}
                      {segLines.length === 0 && <div className="py-8 text-center text-[12px] text-zinc-500">لا توجد سطور في هذا المقطع</div>}
                    </div>
                  </div>
                )}

                {/* ════ الزوم والمشهد ════ */}
                {tab === 'style' && (
                  <div className="space-y-4">
                    <div>
                      <div className="text-[11.5px] font-bold text-zinc-400 mb-2 flex items-center gap-1.5"><ZoomIn size={12} /> نمط الزوم الذكي (يتبع إيقاع الحديث)</div>
                      <div className="grid grid-cols-3 gap-2">
                        {([
                          { id: 'dynamic', name: 'ديناميكي', desc: 'لكمة افتتاحية + نبضات دفع إيقاعية ونقاط تركيز', mult: 1.32 },
                          { id: 'face', name: 'تتبّع الوجه', desc: 'تقريب ناعم ثابت على منطقة المتحدث', mult: 1.18 },
                          { id: 'calm', name: 'هادئ', desc: 'اقتراب بطيء سينمائي بدون نبضات', mult: 1.1 },
                        ] as { id: ZoomMode; name: string; desc: string; mult: number }[]).map(z => {
                          const selected = edit.zoom === z.id;
                          return (
                            <button key={z.id} onClick={() => { setEdit(seg.id, { zoom: z.id }); audio.sfx('pop'); }}
                              className={`rounded-2xl border p-2.5 text-center transition-all ${selected ? 'border-fuchsia-400/60 bg-fuchsia-500/[0.1] ring-1 ring-fuchsia-500/40' : 'border-white/[0.07] bg-[#15151f] hover:border-white/[0.15]'}`}>
                              <span className="mx-auto block h-16 w-12 rounded-lg border border-white/15 bg-gradient-to-b from-[#23232f] to-[#14141c] relative overflow-hidden">
                                <span className="absolute left-1/2 top-1/2 rounded-full border-2 border-fuchsia-300/90" style={{ width: 34 * z.mult / 1.32, height: 34 * z.mult / 1.32, transform: 'translate(-50%,-50%)' }} />
                              </span>
                              <span className="block mt-1.5 text-[10.5px] font-black text-zinc-100">{z.name}</span>
                              <span className="block mt-0.5 text-[7.5px] leading-3 text-zinc-500">{z.desc}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11.5px] font-bold text-zinc-400 mb-2 flex items-center gap-1.5"><Maximize2 size={12} /> إعادة التأطير والمشهد</div>
                      <div className="space-y-1.5">
                        {([
                          { key: 'reframe', label: 'تأطير ذكي 9:16 يتبع المتحدث', desc: 'الوجه يبقى في الثلث العلوي دائماً', icon: ScanFaceLike },
                          { key: 'hook', label: 'شاشة هوك افتتاحية', desc: 'بطاقة «أهم لحظة» مع العنوان خلال أول 3 ثوانٍ', icon: Zap },
                          { key: 'lowerThird', label: 'ثلث سفلي (Lower Third)', desc: 'شريط عنوان باسم المشروع والمصدر', icon: Type },
                        ] as { key: 'reframe' | 'hook' | 'lowerThird'; label: string; desc: string; icon: any }[]).map(({ key, label, desc, icon: Icon }) => (
                          <button key={key} onClick={() => setEdit(seg.id, { [key]: !edit[key] } as any)}
                            className="w-full flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-[#15151f] p-2.5 text-right hover:border-white/[0.14] transition-all">
                            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${edit[key] ? 'border-violet-400/40 bg-violet-500/15 text-violet-300' : 'border-white/[0.07] text-zinc-500'}`}><Icon size={16} /></span>
                            <span className="flex-1 min-w-0"><span className="block text-[11px] font-bold text-zinc-100">{label}</span><span className="block text-[8.5px] text-zinc-500">{desc}</span></span>
                            <span className={`relative h-5.5 w-10 shrink-0 rounded-full transition-colors ${edit[key] ? 'bg-fuchsia-600' : 'bg-zinc-700'}`} style={{ height: 22 }}>
                              <span className={`absolute top-[3px] h-4 w-4 rounded-full bg-white shadow transition-all ${edit[key] ? 'right-[22px]' : 'right-[3px]'}`} />
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-white/[0.06] bg-[#0f0f18] p-3 flex items-center gap-2.5">
                      <Gauge size={15} className="text-zinc-500 shrink-0" />
                      <p className="text-[9.5px] leading-5 text-zinc-500">المدة: <b className="text-zinc-300">{fmtTime(segDuration)}</b> — القرار النهائي حول المقطع يبدأ عند الثانية {fmtTime(Math.max(0, seg.start))} من المصدر.</p>
                    </div>
                  </div>
                )}

                {/* ════ الصوت والمؤثرات ════ */}
                {tab === 'audio' && (
                  <div className="space-y-4">
                    <div>
                      <div className="text-[11.5px] font-bold text-zinc-400 mb-2 flex items-center gap-1.5"><Music4 size={12} /> موسيقى خلفية (مولّدة بالذكاء الاصطناعي — royalty-free)</div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {([
                          { id: 'none', name: 'بدون موسيقى', desc: 'الصوت الأصلي فقط', bpm: '' },
                          { id: 'lofi', name: 'لوفي هادئ', desc: 'جيتار دافئ وإيقاع بطيء', bpm: '76' },
                          { id: 'cinema', name: 'سينمائي', desc: 'أوركسترا مشحونة', bpm: '64' },
                          { id: 'pulse', name: 'نبض إلكتروني', desc: 'Haus تقدمي للحماس', bpm: '104' },
                        ] as { id: MusicKind; name: string; desc: string; bpm: string }[]).map(m => {
                          const selected = edit.music === m.id;
                          return (
                            <button key={m.id} onClick={() => { setEdit(seg.id, { music: m.id }); if (m.id !== 'none') audio.startMusic(m.id); else audio.stopMusic(); }}
                              className={`rounded-2xl border p-2.5 text-center transition-all ${selected ? 'border-emerald-400/50 bg-emerald-500/[0.09] ring-1 ring-emerald-400/40' : 'border-white/[0.07] bg-[#15151f] hover:border-white/[0.15]'}`}>
                              {selected && m.id !== 'none'
                                ? <span className="flex items-end justify-center gap-[3px] h-6"><i className="eq-1 w-[3px] rounded bg-emerald-400 inline-block" /><i className="eq-2 w-[3px] rounded bg-emerald-400 inline-block" /><i className="eq-3 w-[3px] rounded bg-emerald-400 inline-block" /><i className="eq-4 w-[3px] rounded bg-emerald-400 inline-block" /></span>
                                : <Volume2 size={18} className="mx-auto text-zinc-500" />}
                              <span className="block mt-1.5 text-[10px] font-black text-zinc-100">{m.name}</span>
                              <span className="block text-[7.5px] text-zinc-500">{m.desc}{m.bpm && ` · ${m.bpm} BPM`}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11.5px] font-bold text-zinc-400 mb-2 flex items-center gap-1.5"><Zap size={12} /> مؤثرات الانتقال (تُحقن تلقائياً عند التصدير)</div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {([
                          { id: 'whoosh', name: 'Whoosh', desc: 'انطلاق المقطع' },
                          { id: 'riser', name: 'Riser', desc: 'قبل الهوك' },
                          { id: 'boom', name: 'Boom', desc: 'النهاية' },
                          { id: 'chime', name: 'Chime', desc: 'كلمة مهمة' },
                          { id: 'switch', name: 'Switch', desc: 'تبديل سريع' },
                        ] as const).map(s => (
                          <button key={s.id} onClick={() => audio.sfx(s.id)}
                            className="rounded-2xl border border-white/[0.07] bg-[#15151f] py-2.5 flex flex-col items-center gap-1 hover:border-amber-400/40 hover:bg-amber-400/[0.06] transition-all group">
                            <Mic size={15} className="text-amber-300 group-hover:scale-110 transition-transform" />
                            <span className="text-[10px] font-black text-zinc-100">{s.name}</span>
                            <span className="text-[7.5px] text-zinc-500">{s.desc}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-sky-400/15 bg-sky-400/[0.05] p-3 flex items-start gap-2.5">
                      <BadgeCheck size={15} className="text-sky-300 shrink-0 mt-0.5" />
                      <p className="text-[9.5px] leading-5 text-sky-100/80">عند التصدير: تُمزج <b>موسيقى الخلفية</b> + <b>Whoosh عند البداية والانتقال</b> + <b>Riser قبل الهوك</b> مباشرة داخل ملف MP4 النهائي مع صوت الفيديو الأصلي.</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* تنبيه دقة التصدير */}
        {!supportsExport() && (
          <div className="mx-auto max-w-[1500px] px-5 mt-3 flex items-center gap-2 text-[11px] text-amber-300/90"><AlertTriangle size={13} /> متصفحك لا يدعم MediaRecorder — جرّب Chrome أو Edge على الأندرويد/الحاسوب.</div>
        )}
      </div>

      {/* ─── التنبيهات ─── */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 space-y-2 w-[min(420px,92vw)]">
        <AnimatePresence>
          {toasts.map(t => (
            <motion.div key={t.id} initial={{ opacity: 0, y: 24, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10 }}
              className="flex items-center gap-2 rounded-2xl border border-emerald-400/30 bg-[#0f1a14]/95 backdrop-blur px-4 py-2.5 text-[12px] font-bold text-emerald-200 shadow-xl">
              <CheckCircle2 size={15} className="shrink-0" /> {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* موجة التصدير الكامل */}
      <AnimatePresence>
        {exportWave && exportWave.total > 1 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 pointer-events-none flex items-end justify-center pb-20">
            <div className="rounded-2xl border border-violet-400/30 bg-[#14101f]/90 backdrop-blur px-6 py-3 flex items-center gap-3 shadow-2xl">
              <Film size={17} className="text-violet-300" />
              <span className="text-[12px] font-black text-violet-100">تصدير جماعي: الجزء {exportWave.current} من {exportWave.total} — تُنزَّل الملفات تلقائياً واحداً واحداً</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// أيقونة مساعدة (وجه داخل إطار)
const ScanFaceLike = ({ size = 16, className = '' }: { size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M3 7V5a2 2 0 0 1 2-2h2" /><path d="M17 3h2a2 2 0 0 1 2 2v2" /><path d="M21 17v2a2 2 0 0 1-2 2h-2" /><path d="M7 21H5a2 2 0 0 1-2-2v-2" />
    <circle cx="12" cy="10" r="3" /><path d="M7 20v-1a5 5 0 0 1 10 0v1" />
  </svg>
);
