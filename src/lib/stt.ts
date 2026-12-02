// تحميل Whisper مجاني في المتصفح عبر Transformers.js (ONNX Runtime)
// والتعرّف على الكلام محلياً بدون خادم. عند تعذّر التحميل يتراجع
// المُستدعي إلى تحليل إيقاعي ذكي تلقائياً.
export interface STTProgress { status: 'loading' | 'transcribing' | 'done' | 'error'; progress: number; message: string }
export interface STTWord { text: string; start: number; end: number }
export interface STTResult { text: string; words: STTWord[]; language: string }

export async function transcribeBlob(
  blob: Blob,
  onProgress: (p: STTProgress) => void,
  language: 'arabic' | 'english' | 'auto' = 'auto',
): Promise<STTResult> {
  let pipeline: any;
  try {
    onProgress({ status: 'loading', progress: 2, message: 'جاري تحميل نموذج Whisper-base (مجاني · مرة واحدة فقط)…' });
    const { pipeline: makePipeline, env } = await import('@xenova/transformers');
    env.allowLocalModels = false;
    env.backends.onnx.wasm.numThreads = 1;
    pipeline = await makePipeline('automatic-speech-recognition', 'Xenova/whisper-base', {
      progress_callback: (info: any) => {
        if (info?.status === 'progress' && typeof info.progress === 'number') {
          onProgress({ status: 'loading', progress: Math.min(60, 2 + info.progress * 0.58), message: `تحميل النموذج… ${Math.round(info.progress)}%` });
        }
      },
    } as any);
  } catch (e) {
    onProgress({ status: 'error', progress: 0, message: 'تعذّر تحميل النموذج' });
    throw e;
  }

  onProgress({ status: 'transcribing', progress: 64, message: 'جاري تفريغ الكلام وتحديد الكلمات والتوقيتات…' });
  const arrayBuffer = await blob.arrayBuffer();
  const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
  const decoded = await audioCtx.decodeAudioData(arrayBuffer);
  const mono = decoded.getChannelData(0).slice();
  audioCtx.close().catch(() => {});

  const out: any = await pipeline(mono, {
    chunk_length_s: 29,
    stride_length_s: 4,
    return_timestamps: 'word',
    language: language === 'auto' ? undefined : language,
  });

  const chunks: { text: string; timestamp: [number, number] }[] = out?.chunks ?? [];
  const words: STTWord[] = chunks.map(c => ({
    text: (c.text ?? '').trim(),
    start: c.timestamp?.[0] ?? 0,
    end: Math.max(c.timestamp?.[1] ?? (c.timestamp?.[0] ?? 0) + 0.3, (c.timestamp?.[0] ?? 0) + 0.12),
  })).filter(w => w.text.length > 0);

  onProgress({ status: 'done', progress: 100, message: 'اكتمل التفريغ بنجاح' });
  return { text: out?.text ?? '', words, language };
}
