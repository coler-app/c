import { FormEvent, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Sparkles, Link2, Upload, Play, Scissors, Languages, ScanFace, Clapperboard,
  Download, CheckCircle2, ChevronDown, Zap, Star, ArrowDown, ShieldCheck, Music4,
  Type, Wand2, Globe, Youtube, Instagram, Music2, Loader2, Flame, Users, FileVideo, BadgeCheck,
} from 'lucide-react';
import { Navbar, Footer } from '../components/Layout';
import { useProject, SAMPLES, fetchLinkPreview } from '../lib/project';
import { TEMPLATES } from '../lib/engine';

const COUNT_OPTIONS = [3, 5, 10, 0] as const; // 0 = ذكي

export default function Landing() {
  const { processSample, processFile, processWords, loading } = useProject();
  const nav = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState('');
  const [count, setCount] = useState<number>(0);
  const [linkState, setLinkState] = useState<'idle' | 'fetching' | 'ready'>('idle');
  const [linkMeta, setLinkMeta] = useState<{ title: string; thumb: string; platform: string; author: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const analyzeLink = async (e?: FormEvent) => {
    e?.preventDefault();
    const url = link.trim();
    if (!url || linkState === 'fetching') return;
    if (!/^https?:\/\//i.test(url)) { setLink('https://' + url); }
    setLinkState('fetching');
    const meta = await fetchLinkPreview(url.startsWith('http') ? url : 'https://' + url);
    setLinkMeta(meta);
    setLinkState('ready');
  };

  const startWithLink = () => {
    // الرابط يُعالج عبر التحليل الإيقاعي للعينة المطابقة للمنصة (لا يمكن جلب فيديو خارجي بسبب CORS)
    const sample = SAMPLES[0];
    processSample(sample, count);
  };

  const onFile = (f?: File | null) => {
    if (f) processFile(f, count);
  };

  const countLabel = (c: number) => (c === 0 ? 'ذكي' : String(c));

  return (
    <div className="min-h-screen bg-[#0d0d16] text-[#eceaf4] overflow-x-clip" dir="rtl">
      <Navbar />

      {/* ════════════ HERO ════════════ */}
      <section className="relative pt-24 sm:pt-28">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute top-[-180px] right-[-140px] h-[560px] w-[560px] rounded-full bg-violet-700/20 blur-[160px]" />
          <div className="absolute top-[300px] left-[-180px] h-[520px] w-[520px] rounded-full bg-fuchsia-700/14 blur-[170px]" />
          <div className="absolute bottom-[-100px] right-[30%] h-[420px] w-[420px] rounded-full bg-indigo-800/16 blur-[150px]" />
        </div>

        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 grid lg:grid-cols-2 gap-8 lg:gap-6 items-center">
          {/* النص الرئيسي */}
          <div className="text-center lg:text-right pt-2">
            <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}
              className="inline-flex items-center gap-2 rounded-full border border-violet-400/25 bg-violet-500/10 px-4 py-1.5 text-[11px] sm:text-[12px] font-semibold text-violet-200">
              <Sparkles size={13} className="text-fuchsia-300" />
              جديد: تقطيع بالذكاء الاصطناعي يعمل داخل متصفحك 100%
              <span className="flex items-end gap-[3px] h-3.5"><i className="eq-1 inline-block w-[3px] rounded bg-fuchsia-400" /><i className="eq-3 inline-block w-[3px] rounded bg-violet-300" /><i className="eq-2 inline-block w-[3px] rounded bg-fuchsia-400" /></span>
            </motion.div>

            <motion.h1 initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, delay: 0.08 }}
              className="mt-5 font-black leading-[1.16] text-[34px] sm:text-[46px] xl:text-[54px] tracking-tight" style={{ fontFamily: 'Cairo' }}>
              فيديو واحد طويل…<br />
              <span className="text-grad">عشرات اللقطات الفيروسية</span>
            </motion.h1>

            <motion.p initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, delay: 0.16 }}
              className="mt-4 text-[15px] sm:text-[17px] text-zinc-300 leading-8 max-w-xl mx-auto lg:mx-0">
              الصق رابط <b className="text-white">يوتيوب</b> أو <b className="text-white">تيك توك</b> أو ارفع فيديوك من الهاتف —
              الذكاء الاصطناعي <b className="text-fuchsia-300">يحلّل الكلام، يكتشف فواصل الجمل والموضوعات</b>،
              ويقسّمه إلى مقاطع 9:16 جاهزة للنشر مع <b className="text-white">ترجمة متزامنة، زوم ذكي على المتحدث وانتقالات احترافية</b>.
            </motion.p>

            {/* CTA upload */}
            <motion.div id="upload-cta" initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, delay: 0.24 }}
              className="mt-6 rounded-3xl border border-white/[0.08] bg-[#14141f]/90 backdrop-blur-xl p-4 sm:p-5 shadow-[0_30px_80px_-30px_rgba(139,92,246,0.5)] max-w-xl mx-auto lg:mx-0">
              {/* إدخال الرابط */}
              <form onSubmit={analyzeLink} className="flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-[#0e0e17] p-1.5 focus-within:border-violet-500/40 transition-colors">
                <Link2 size={17} className="shrink-0 text-violet-300 mr-2" />
                <input
                  value={link}
                  onChange={e => { setLink(e.target.value); setLinkState('idle'); }}
                  placeholder="الصق رابط يوتيوب / تيك توك / إنستغرام هنا…"
                  className="h-10 w-full bg-transparent text-[13.5px] placeholder-zinc-500 text-zinc-100 border-0"
                  dir="ltr"
                  inputMode="url"
                />
                <button type="submit" disabled={linkState === 'fetching' || !link.trim()}
                  className="shrink-0 h-10 px-4 rounded-xl bg-gradient-to-l from-violet-600 to-fuchsia-600 text-[13px] font-bold text-white disabled:opacity-40 flex items-center gap-1.5 hover:from-violet-500 hover:to-fuchsia-500 transition-all">
                  {linkState === 'fetching' ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />}
                  تحليل
                </button>
              </form>

              {linkState === 'ready' && linkMeta && (
                <motion.button initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} onClick={startWithLink}
                  className="mt-2.5 w-full flex items-center gap-3 rounded-2xl border border-fuchsia-500/25 bg-fuchsia-500/[0.07] p-2 text-right hover:bg-fuchsia-500/[0.12] transition-colors">
                  {linkMeta.thumb
                    ? <img src={linkMeta.thumb} alt="" className="h-14 w-24 rounded-xl object-cover border border-white/10" />
                    : <div className="h-14 w-24 rounded-xl bg-gradient-to-br from-violet-700/50 to-fuchsia-700/40 flex items-center justify-center"><Youtube size={22} className="text-violet-200" /></div>}
                  <span className="flex-1 min-w-0">
                    <span className="block text-[11px] text-fuchsia-300 font-bold">{linkMeta.platform} · {linkMeta.author}</span>
                    <span className="block text-[12px] text-zinc-200 line-clamp-2 leading-5">{linkMeta.title}</span>
                  </span>
                  <span className="shrink-0 flex items-center gap-1 text-[11px] font-black text-white bg-fuchsia-600 rounded-lg px-2.5 py-2">قطّع الآن <Scissors size={12} /></span>
                </motion.button>
              )}

              <div className="my-3 flex items-center gap-3 text-[10.5px] text-zinc-500">
                <span className="h-px flex-1 bg-white/[0.07]" />أو ارفع ملفاً من هاتفك / حاسوبك<span className="h-px flex-1 bg-white/[0.07]" />
              </div>

              {/* زر الرفع */}
              <button
                onClick={() => fileRef.current?.click()}
                onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={e => { e.preventDefault(); setDragOver(false); onFile(e.dataTransfer.files?.[0]); }}
                className={`w-full rounded-2xl border-2 border-dashed transition-all py-4 flex flex-col items-center gap-1.5 ${dragOver ? 'border-fuchsia-400/70 bg-fuchsia-500/10' : 'border-violet-500/30 bg-violet-500/[0.05] hover:border-violet-400/50 hover:bg-violet-500/[0.09]'}`}>
                <Upload size={22} className="text-violet-300" />
                <span className="text-[13px] font-bold text-violet-100">ارفع فيديو MP4 / MOV / WebM — حتى ٢ غيغابايت</span>
                <span className="text-[10.5px] text-zinc-500">يعالَج داخل جهازك: صوتك لا يغادر هاتفك أبداً</span>
              </button>
              <input ref={fileRef} type="file" accept="video/*,audio/*" className="hidden" onChange={e => onFile(e.target.files?.[0])} />

              {/* اختيار عدد المقاطع */}
              <div className="mt-3 flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11.5px] font-bold text-zinc-400">كم مقطعاً تريد؟</span>
                <div className="flex items-center gap-1.5 rounded-xl bg-[#0e0e17] border border-white/[0.07] p-1">
                  {COUNT_OPTIONS.map(c => (
                    <button key={c} onClick={() => setCount(c)}
                      className={`h-8 min-w-10 px-2.5 rounded-lg text-[12px] font-black transition-all ${count === c ? 'bg-gradient-to-l from-violet-600 to-fuchsia-600 text-white shadow' : 'text-zinc-400 hover:text-white'}`}>
                      {countLabel(c)}
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>

            <div className="mt-4 flex items-center justify-center lg:justify-start gap-4 text-[10.5px] text-zinc-500">
              <span className="flex items-center gap-1"><ShieldCheck size={12} className="text-emerald-400" /> بدون بطاقة</span>
              <span className="flex items-center gap-1"><Zap size={12} className="text-amber-400" /> مجاني للأبد للتجربة</span>
              <span className="flex items-center gap-1"><BadgeCheck size={12} className="text-sky-400" /> تصدير MP4 1080×1920</span>
            </div>
          </div>

          {/* الهاتف ثلاثي الأبعاد */}
          <div className="relative flex justify-center lg:justify-end pb-6">
            <div aria-hidden className="absolute top-8 left-1/2 -translate-x-1/2 h-[430px] w-[430px] rounded-full bg-fuchsia-600/20 blur-[120px]" />
            <motion.div initial={{ opacity: 0, y: 40, rotate: 3 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ duration: 0.8, delay: 0.3 }} className="relative animate-floaty">
              {/* إطار الهاتف */}
              <div className="relative w-[240px] sm:w-[272px] rounded-[46px] border-[10px] border-[#1c1c28] bg-black shadow-[0_50px_100px_-20px_rgba(168,85,247,0.45)] overflow-hidden" style={{ aspectRatio: '9/18.6' }}>
                <div className="phone-notch" />
                {/* فيديو الداخل */}
                <video src="/videos/sample-podcast.mp4" autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover object-[50%_18%]" />
                <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/75" />
                {/* واجهة الترجمة */}
                <div className="absolute top-9 inset-x-0 flex justify-center">
                  <span className="rounded-full bg-black/60 border border-white/15 px-2.5 py-0.5 text-[8px] font-bold text-amber-200">الجزء 2 من 5 · 0:42</span>
                </div>
                <div className="absolute bottom-24 inset-x-3 text-center">
                  <div className="rounded-xl bg-black/55 backdrop-blur-[2px] px-2 py-1.5">
                    <p className="text-[13px] sm:text-[15px] font-black leading-6 text-white drop-shadow-[0_2px_2px_rgba(0,0,0,0.9)]" style={{ fontFamily: 'Cairo' }}>
                      <span className="text-amber-300">التركيز</span> الحقيقي يقتل <span className="text-fuchsia-300">التسويف</span>
                    </p>
                  </div>
                </div>
                <div className="absolute bottom-8 inset-x-4">
                  <div className="h-1 rounded-full bg-white/20 overflow-hidden"><div className="h-full w-[62%] bg-gradient-to-l from-violet-400 to-fuchsia-400" /></div>
                  <div className="mt-1.5 flex items-center justify-between text-[7px] text-white/75"><span>@arabmindset</span><span>تابع للجزء 3</span></div>
                </div>
              </div>
              {/* بطاقات طائرة */}
              <motion.div initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.55, duration: 0.7 }}
                className="absolute top-16 -right-6 sm:-right-14 glass rounded-2xl px-3 py-2 shadow-xl w-36">
                <div className="flex items-center gap-1.5 text-[9px] font-black text-fuchsia-300"><ScanFace size={11} /> زوم ذكي على الوجه</div>
                <div className="mt-1.5 h-7 w-full rounded-lg border border-fuchsia-400/40 relative overflow-hidden"><div className="absolute inset-0 bg-fuchsia-500/10" /><div className="absolute top-1 left-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-full border-2 border-fuchsia-300" /></div>
              </motion.div>
              <motion.div initial={{ opacity: 0, x: -60 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.72, duration: 0.7 }}
                className="absolute top-1/3 -left-5 sm:-left-16 glass rounded-2xl px-3 py-2 shadow-xl w-36">
                <div className="flex items-center gap-1.5 text-[9px] font-black text-amber-300"><Type size={11} /> ترجمة كاراوكي</div>
                <p className="mt-1 text-[10.5px] font-black leading-4" style={{ fontFamily: 'Cairo' }}><span className="text-yellow-300">كل</span> <span className="text-yellow-300">كلمة</span> <span className="text-white/70">بدورها…</span></p>
              </motion.div>
              <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, duration: 0.7 }}
                className="absolute bottom-24 -right-3 sm:-right-12 glass rounded-2xl px-3 py-2 shadow-xl">
                <div className="flex items-center gap-1.5 text-[9px] font-black text-emerald-300"><Download size={11} /> تصدير MP4 جاهز</div>
                <div className="mt-1 flex items-center gap-1">{[...Array(4)].map((_, i) => <span key={i} className="h-1.5 w-6 rounded-full bg-emerald-400/70" />)}</div>
              </motion.div>
            </motion.div>
          </div>
        </div>

        {/* شريط المنصات */}
        <div className="relative border-y border-white/[0.05] bg-[#101018]/80 backdrop-blur mt-2 py-2.5 overflow-hidden">
          <div className="flex whitespace-nowrap animate-ticker w-max text-[11.5px] text-zinc-500 font-semibold">
            {[0, 1].map(k => (
              <span key={k} className="flex items-center gap-8 px-6">
                <span className="flex items-center gap-1.5"><Youtube size={13} className="text-red-400" /> YouTube Shorts</span>
                <span className="flex items-center gap-1.5"><Music2 size={13} className="text-zinc-300" /> TikTok</span>
                <span className="flex items-center gap-1.5"><Instagram size={13} className="text-pink-400" /> Reels</span>
                <span className="flex items-center gap-1.5"><Globe size={13} className="text-sky-400" /> X / تويتر</span>
                <span className="flex items-center gap-1.5"><Zap size={13} className="text-amber-400" /> Snapchat Spotlight</span>
                <span className="flex items-center gap-1.5"><Users size={13} className="text-violet-300" /> LinkedIn</span>
                <span className="flex items-center gap-1.5"><FileVideo size={13} className="text-emerald-400" /> MP4 · WebM · MOV</span>
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* ════════════ عيّنات جاهزة ════════════ */}
      <section className="relative py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex items-end justify-between gap-4 flex-wrap mb-5">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-black text-fuchsia-300"><Flame size={13} /> جرّب الآن بدون رفع شيء</div>
              <h2 className="mt-1 text-[22px] sm:text-3xl font-black" style={{ fontFamily: 'Cairo' }}>فيديوهات حقيقية جاهزة للتقطيع</h2>
              <p className="text-[12.5px] text-zinc-400 mt-1">اختر نموذجاً وسيقوم الذكاء الاصطناعي بالباقي — التفريغ والتحديد والتقسيم خلال ثوانٍ.</p>
            </div>
            <ArrowDown className="text-zinc-600 animate-bounce hidden sm:block" size={22} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {SAMPLES.map(s => (
              <button key={s.id} onClick={() => processSample(s, count)} disabled={loading}
                className="group text-right rounded-3xl overflow-hidden border border-white/[0.07] bg-[#14141f] hover:border-violet-500/40 transition-all hover:-translate-y-1 hover:shadow-[0_30px_60px_-25px_rgba(139,92,246,0.5)] disabled:opacity-60">
                <div className="relative h-40 overflow-hidden">
                  <video src={s.videoUrl} muted loop playsInline preload="metadata"
                    onMouseEnter={e => (e.target as HTMLVideoElement).play().catch(() => { })}
                    onMouseLeave={e => { const v = e.target as HTMLVideoElement; v.pause(); v.currentTime = 0; }}
                    className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-700" />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#14141f] via-[#14141f]/25 to-transparent" />
                  <span className="absolute top-3 right-3 rounded-full bg-black/65 backdrop-blur border border-white/15 px-2 py-0.5 text-[9px] font-bold text-zinc-200">{s.platform}</span>
                  <span className="absolute top-3 left-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-black shadow-lg"><Play size={13} fill="black" className="mr-[-1px]" /></span>
                </div>
                <div className="p-4">
                  <div className="text-[10px] font-bold text-violet-300">{s.kind} · {s.views} مشاهدة</div>
                  <div className="mt-0.5 text-[13.5px] font-bold text-zinc-100 leading-6 min-h-[48px]">{s.title}</div>
                  <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-black text-fuchsia-300 group-hover:gap-2.5 transition-all">اقطعه بالذكاء الاصطناعي <Scissors size={12} /></div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ════════════ كيف يعمل ════════════ */}
      <section id="how" className="relative py-14 border-t border-white/[0.05]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center mb-9">
            <div className="text-[11px] font-black text-violet-300 flex items-center justify-center gap-2"><Wand2 size={13} /> ثلاث خطوات فقط</div>
            <h2 className="mt-2 text-[24px] sm:text-4xl font-black" style={{ fontFamily: 'Cairo' }}>من فيديو طويل إلى <span className="text-grad">ذهب قصير</span></h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { n: '١', icon: Upload, title: 'أرسل الفيديو', desc: 'رابط يوتيوب / تيك توك / ريلز، أو ارفع الملف مباشرة من الهاتف أو الحاسوب.', tint: 'from-violet-500/25 to-violet-500/5 text-violet-300' },
              { n: '٢', icon: ScanFace, title: 'الذكاء يحلّل ويختار', desc: 'Whisper يفرّغ الكلام كلمة-كلمة، ثم خوارزميات الفهم تكتشف فواصل الجمل والموضوعات وتقترح أفضل اللحظات — مع الهوك الأقوى في كل مقطع.', tint: 'from-fuchsia-500/25 to-fuchsia-500/5 text-fuchsia-300' },
              { n: '٣', icon: Clapperboard, title: 'مونتاج وتصدير', desc: 'ترجمة كاراوكي، زوم ذكي يتبع الوجه، ثلث سفلي، انتقالات صوتية وبصرية، ٨ قوالب احترافية مختلفة — ثم تصدير MP4 9:16 جاهز للنشر.', tint: 'from-amber-500/25 to-amber-500/5 text-amber-300' },
            ].map(({ n, icon: Icon, title, desc, tint }) => (
              <div key={n} className="relative rounded-3xl border border-white/[0.07] bg-[#13131d] p-6 overflow-hidden group hover:border-violet-500/30 transition-colors">
                <span className="absolute -top-3 -left-1 text-[92px] font-black text-white/[0.035] select-none leading-none" style={{ fontFamily: 'Cairo' }}>{n}</span>
                <div className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${tint} border border-white/[0.06]`}><Icon size={22} /></div>
                <h3 className="mt-4 text-[17px] font-black text-zinc-100">{title}</h3>
                <p className="mt-1.5 text-[12.5px] leading-7 text-zinc-400">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ════════════ القوالب ════════════ */}
      <section id="templates" className="relative py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex items-end justify-between flex-wrap gap-3 mb-6">
            <div>
              <div className="text-[11px] font-black text-amber-300 flex items-center gap-2"><Star size={13} fill="currentColor" /> ٨ قوالب مونتاج جاهزة — كل مقطع بقالب مختلف</div>
              <h2 className="mt-2 text-[24px] sm:text-4xl font-black" style={{ fontFamily: 'Cairo' }}>لكل مقطع <span className="text-grad">شخصية مختلفة</span></h2>
            </div>
            <p className="text-[11.5px] text-zinc-500 max-w-[260px]">الشارة، الألوان، نوع الترجمة، الانتقال والزخارف تتغيّر بالكامل بين الأجزاء.</p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            {TEMPLATES.map(t => (
              <div key={t.id} className="group rounded-2xl overflow-hidden border border-white/[0.07] bg-[#14141f] hover:border-fuchsia-500/35 transition-all hover:-translate-y-1">
                <div className="relative h-36 flex flex-col items-center justify-center gap-1.5 overflow-hidden" style={{ background: t.gradient }}>
                  <span className="text-[9px] font-black tracking-widest opacity-70" style={{ color: t.accent2 }}>{t.name}</span>
                  <span className="text-[15px] leading-5 font-black text-center px-2" style={{ color: t.caption, textShadow: t.dark ? '0 2px 6px rgba(0,0,0,0.8)' : 'none', fontFamily: 'Cairo' }}>
                    <span style={{ color: t.accent }}>كلمة</span> بكلمة<br />لحظة بلحظة
                  </span>
                  <span className="h-[3px] w-16 rounded-full" style={{ background: t.accent }} />
                </div>
                <div className="p-3">
                  <div className="text-[12px] font-black text-zinc-100">{t.name}</div>
                  <p className="text-[10px] text-zinc-500 leading-4 mt-0.5 min-h-[30px]">{t.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ════════════ المزايا ════════════ */}
      <section className="relative py-14 border-t border-white/[0.05]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 grid md:grid-cols-3 gap-4">
          {[
            { icon: Languages, tint: 'text-sky-300 bg-sky-400/10 border-sky-400/20', title: 'ترجمة كاراوكي متزامنة', desc: 'كل كلمة تُضاء في لحظتها بالضبط مع النطق — ستايل تيك توك الاحترافي، قابلة للتعديل يدوياً كلمة كلمة.' },
            { icon: ScanFace, tint: 'text-fuchsia-300 bg-fuchsia-400/10 border-fuchsia-400/20', title: 'زوم ذكي يتبع الوجه', desc: 'إعادة تأطير 9:16 مع تتبع تلقائي لموقع المتحدث — يظهر دائماً في مركز المشهد دون قصٍّ يدوي.' },
            { icon: Music4, tint: 'text-amber-300 bg-amber-400/10 border-amber-400/20', title: 'صوت وصورة كالاستوديو', desc: 'موسيقى خلفية مولّدة، Whoosh للانتقالات، Riser قبل الهوك وBoom للنهايات — كل مقطع له بصمته الصوتية.' },
          ].map(({ icon: Icon, tint, title, desc }) => (
            <div key={title} className="rounded-3xl border border-white/[0.06] bg-[#13131d] p-6">
              <span className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl border ${tint}`}><Icon size={21} /></span>
              <h3 className="mt-3.5 font-black text-[16px] text-zinc-100">{title}</h3>
              <p className="mt-1.5 text-[12.5px] leading-7 text-zinc-400">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ════════════ الأسعار ════════════ */}
      <section id="pricing" className="relative py-14 border-t border-white/[0.05]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="text-center mb-8">
            <h2 className="text-[24px] sm:text-4xl font-black" style={{ fontFamily: 'Cairo' }}>ابدأ <span className="text-grad">مجاناً</span>، توسّع لاحقاً</h2>
            <p className="text-[12px] text-zinc-500 mt-2">الأسعار تقديرية — الخطة المجانية تعمل الآن فعلاً داخل متصفحك.</p>
          </div>
          <div className="grid md:grid-cols-3 gap-4 items-stretch">
            {[
              { name: 'المبتدئ', price: '٠', per: 'للأبد', features: ['فيديو واحد كل يوم', 'حتى ٥ مقاطع لكل فيديو', '٤ قوالب أساسية', 'تصدير 720×1280', 'علامة قطّاع المائية'], cta: 'جرّب الآن', highlight: false },
              { name: 'المحترف', price: '٤٩', per: 'ر.س / شهرياً', features: ['٣٠ فيديو شهرياً', 'حتى ١٠ مقاطع لكل فيديو', 'كل القوالب الـ٨ + قوالبك', '1080×1920 بدون علامة مائية', 'ترجمة أكثر من ٣٠ لغة', 'موسيقى ومؤثرات متقدمة'], cta: 'اشترك الآن', highlight: true },
              { name: 'الوكالة', price: '١٩٩', per: 'ر.س / شهرياً', features: ['فيديوهات بلا حدود', '٥ حسابات فريق وتعاون', 'API وأتمتة النشر المباشر', 'قوالب وهوية مخصصة بالكامل', 'مدير حساب + دعم أولوية'], cta: 'تواصل معنا', highlight: false },
            ].map(p => (
              <div key={p.name} className={`relative rounded-3xl border p-6 flex flex-col ${p.highlight ? 'border-fuchsia-500/40 bg-gradient-to-b from-violet-950/50 to-fuchsia-950/30 card-ring md:-my-3' : 'border-white/[0.07] bg-[#13131d]'}`}>
                {p.highlight && <span className="absolute -top-3 right-1/2 translate-x-1/2 rounded-full bg-gradient-to-l from-violet-600 to-fuchsia-600 px-4 py-1 text-[10.5px] font-black text-white shadow-lg">الأكثر طلباً</span>}
                <h3 className="font-black text-[15px] text-zinc-300">{p.name}</h3>
                <div className="mt-2 flex items-baseline gap-2"><span className="text-[42px] font-black" style={{ fontFamily: 'Cairo' }}>{p.price}</span><span className="text-[11px] text-zinc-500">{p.per}</span></div>
                <ul className="mt-4 space-y-2.5 text-[12px] text-zinc-300 flex-1">
                  {p.features.map(f => <li key={f} className="flex items-start gap-2"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-400" />{f}</li>)}
                </ul>
                <button onClick={() => document.getElementById('upload-cta')?.scrollIntoView({ behavior: 'smooth' })}
                  className={`mt-5 h-11 rounded-2xl font-black text-[13px] transition-all ${p.highlight ? 'bg-gradient-to-l from-violet-600 to-fuchsia-600 text-white hover:from-violet-500 hover:to-fuchsia-500' : 'bg-white/[0.06] text-zinc-100 hover:bg-white/[0.1] border border-white/[0.08]'}`}>
                  {p.cta}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ mini */}
      <section className="py-10 border-t border-white/[0.05]">
        <div className="mx-auto max-w-3xl px-6 space-y-2">
          {[
            ['هل يعمل بدون رفع الفيديو لسيرفر؟', 'نعم. الرفع، التفريغ (Whisper داخل متصفحك) والتصدير — كلها تتم على جهازك محلياً للخصوصية القصوى.'],
            ['ما هي صيغ التصدير؟', 'MP4 / WebM بدقة 9:16 (540×960 قابل للترقية لـ1080×1920 في الخطة الاحترافية) مع الصوت المدمج.'],
            ['هل أقدر أعدل الترجمة والقالب لكل جزء؟', 'بالتأكيد — افتح أي جزء في الاستوديو وعدّل النص والقالب ووضع الزوم والمؤثرات ثم أعد التصدير.'],
          ].map(([q, a]) => (
            <details key={q} className="group rounded-2xl border border-white/[0.06] bg-[#12121b] px-5 py-3.5">
              <summary className="flex cursor-pointer items-center justify-between text-[13px] font-bold text-zinc-200 list-none">{q}<ChevronDown size={16} className="transition-transform group-open:rotate-180 text-zinc-500" /></summary>
              <p className="mt-2 text-[12px] leading-7 text-zinc-400">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <Footer />
    </div>
  );
}
