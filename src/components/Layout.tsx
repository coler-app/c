import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Scissors, Sparkles, Loader2, CheckCircle2 } from 'lucide-react';
import { useProject } from '../lib/project';
import { useEffect } from 'react';

export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-label="قطّاع">
      <rect width="64" height="64" rx="15" fill="#14141f" />
      <rect x="2.5" y="2.5" width="59" height="59" rx="12.5" stroke="#a78bfa" strokeOpacity="0.4" strokeWidth="2" />
      <g stroke="url(#lg)" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="19" cy="17" r="6.2" />
        <circle cx="19" cy="47" r="6.2" />
        <path d="M23.5 21.5 50 46M23.5 42.5 50 18" />
      </g>
      <path d="M36 9.5l1.9 4.7 4.7 1.9-4.7 1.9L36 22.7l-1.9-4.7-4.7-1.9 4.7-1.9z" fill="#f5d76e" />
      <defs>
        <linearGradient id="lg" x1="14" y1="12" x2="52" y2="52">
          <stop stopColor="#c4b5fd" /><stop offset="0.5" stopColor="#a78bfa" /><stop offset="1" stopColor="#e879f9" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function Navbar() {
  const { project, reset } = useProject();
  const loc = useLocation();
  const nav = useNavigate();
  const onStudio = loc.pathname.startsWith('/studio') || loc.pathname.startsWith('/preview');
  return (
    <header className="fixed top-0 inset-x-0 z-40">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="mt-3 flex h-14 items-center justify-between rounded-2xl border border-white/[0.06] bg-[#12121c]/80 backdrop-blur-xl px-4 shadow-[0_8px_40px_-12px_rgba(139,92,246,0.35)]">
          <button onClick={() => { reset(); nav('/'); }} className="flex items-center gap-2.5 group">
            <Logo size={34} />
            <div className="leading-tight text-right">
              <div className="font-black text-[17px] tracking-tight text-white group-hover:text-violet-200 transition-colors" style={{ fontFamily: 'Cairo' }}>قطّاع<span className="text-fuchsia-400">.</span></div>
              <div className="text-[9px] text-violet-300/70 font-medium -mt-0.5">QaTTa' · AI Clips Studio</div>
            </div>
          </button>
          <nav className="flex items-center gap-1.5 sm:gap-2 text-[12px] sm:text-[13px] font-semibold">
            {!onStudio && <>
              <a href="#how" className="hidden sm:inline-block px-3 py-2 rounded-xl text-zinc-300 hover:text-white hover:bg-white/5 transition-colors">كيف يعمل</a>
              <a href="#templates" className="hidden sm:inline-block px-3 py-2 rounded-xl text-zinc-300 hover:text-white hover:bg-white/5 transition-colors">القوالب</a>
              <a href="#pricing" className="hidden sm:inline-block px-3 py-2 rounded-xl text-zinc-300 hover:text-white hover:bg-white/5 transition-colors">الأسعار</a>
            </>}
            {project ? (
              <button onClick={() => nav('/studio')} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-l from-violet-600 to-fuchsia-600 text-white shadow-lg shadow-violet-900/40 hover:from-violet-500 hover:to-fuchsia-500 transition-all">
                <Scissors size={14} /> استوديو المونتاج
              </button>
            ) : (
              <button onClick={() => document.getElementById('upload-cta')?.scrollIntoView({ behavior: 'smooth' })} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-l from-violet-600 to-fuchsia-600 text-white shadow-lg shadow-violet-900/40 hover:from-violet-500 hover:to-fuchsia-500 transition-all">
                <Sparkles size={14} /> جرّب مجاناً
              </button>
            )}
          </nav>
        </div>
      </div>
    </header>
  );
}

export function ProcessingOverlay() {
  const { loading, loadingStage, loadingProgress, project } = useProject();
  const nav = useNavigate();
  useEffect(() => {
    if (!loading && project) {
      const t = setTimeout(() => nav('/studio'), 250);
      return () => clearTimeout(t);
    }
  }, [loading, project, nav]);
  if (!loading) return null;
  const steps = ['قراءة الفيديو', 'التفريغ الصوتي', 'تحليل الكلام', 'التقسيم الذكي', 'تجهيز القوالب'];
  const active = Math.min(steps.length - 1, Math.floor((loadingProgress / 100) * steps.length - 0.001));
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08080f]/85 backdrop-blur-md" dir="rtl">
      <div className="relative w-[min(520px,92vw)] rounded-3xl border border-violet-500/20 bg-[#15151f] p-7 text-center card-ring overflow-hidden">
        <div className="absolute inset-0 shimmer pointer-events-none" />
        <div className="relative">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600/30 to-fuchsia-600/20 border border-violet-400/30">
            <Loader2 className="animate-spin text-violet-300" size={30} />
          </div>
          <h3 className="font-black text-xl text-white mb-1" style={{ fontFamily: 'Cairo' }}>الذكاء الاصطناعي يعمل…</h3>
          <p className="text-[13px] text-violet-200/80 min-h-[20px] font-medium">{loadingStage}</p>
          <div className="mt-4 h-2.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
            <div className="h-full rounded-full bg-gradient-to-l from-violet-400 via-fuchsia-400 to-rose-400 transition-all duration-500" style={{ width: `${loadingProgress}%` }} />
          </div>
          <div className="mt-5 flex items-center justify-center gap-1.5 sm:gap-3">
            {steps.map((s, i) => (
              <div key={s} className="flex flex-col items-center gap-1">
                <div className={`flex h-6 w-6 items-center justify-center rounded-full border text-[9px] font-bold transition-all duration-300 ${i < active ? 'border-emerald-400/50 bg-emerald-400/20 text-emerald-300' : i === active ? 'border-fuchsia-400/60 bg-fuchsia-400/20 text-fuchsia-300 pulse-glow' : 'border-white/10 bg-white/[0.03] text-zinc-500'}`}>
                  {i < active ? <CheckCircle2 size={12} /> : i + 1}
                </div>
                <span className={`text-[8.5px] ${i <= active ? 'text-violet-200' : 'text-zinc-600'}`}>{s}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-white/[0.06] bg-[#0b0b13] py-10" dir="rtl">
      <div className="mx-auto max-w-7xl px-6 flex flex-col sm:flex-row items-center justify-between gap-5 text-[12px] text-zinc-500">
        <div className="flex items-center gap-2">
          <Logo size={26} />
          <span className="font-bold text-zinc-300">قطّاع</span> — حوّل أي فيديو طويل إلى لقطات فيروسية خلال دقائق.
        </div>
        <div className="flex items-center gap-4">
          <span>يعمل بالكامل داخل متصفحك</span>
          <span className="text-zinc-700">•</span>
          <span>نماذج مجانية: Whisper + Transformers.js</span>
        </div>
      </div>
    </footer>
  );
}
