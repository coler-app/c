// ════════════════════════════════════════════════════════════
//  محرّك إعادة التأطير والتصيير — يرسم إطار 9:16 كاملاً على Canvas
//  (خلفية القالب، قصّ ذكي حول المتحدث + زوم ديناميكي، ترجمة كاراوكي
//  كلمة-كلمة، ثلث سفلي، هوك، انتقالات، شريط إخباري، شارة المونتاج)
// ════════════════════════════════════════════════════════════
import {
  Template, Segment, CaptionLine, EditSettings, activeLineIndex,
  clamp, fmtTime, zoomAt, focalAt,
} from './engine';

export interface RenderOptions {
  template: Template;
  seg: Segment;
  captions: CaptionLine[];
  settings: EditSettings;
  video: HTMLVideoElement;
  time: number;           // زمن الفيديو المصدري بالثواني
  width: number; height: number;
  segIndex: number; totalSegments: number;
  projectTitle: string;
}

const easeOutBack = (x: number) => { const c = 1.70158; const t = clamp(x, 0, 1) - 1; return 1 + (c + 1) * t * t * t + c * t * t; };
const easeOutCubic = (x: number) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const hashN = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; };
const rnd = (seed: string, i: number) => hashN(seed + ':' + i);

export function drawScene(ctx: CanvasRenderingContext2D, o: RenderOptions) {
  const { width: W, height: H, template: T, seg, settings } = o;
  const u = W / 540; // وحدة أساسية
  const tRel = o.time - seg.start;
  const segDur = seg.end - seg.start;

  // ─── 1) خلفية القالب ─────────────────────────────────────
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, W * 0.35, H);
  if (T.dark) { g.addColorStop(0, shade(T.panel, 28)); g.addColorStop(0.5, T.panel); g.addColorStop(1, '#07070d'); }
  else { g.addColorStop(0, '#f7f5f0'); g.addColorStop(1, '#e9e7df'); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // هالة ضوء خلف المحتوى
  const halo = ctx.createRadialGradient(W * 0.5, H * 0.34, 10, W * 0.5, H * 0.34, W * 0.9);
  halo.addColorStop(0, hexA(T.accent, T.dark ? 0.30 : 0.20));
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo; ctx.fillRect(0, 0, W, H);
  // زخارف القالب (خطوط شبكة / نقاط)
  drawTemplateBackdrop(ctx, T, W, H, u, o.time);
  ctx.restore();

  // ─── 2) الفيديو مُعاد تأطيره 9:16 مع الزوم الذكي ───────────
  const zoomMode = settings.zoom;
  let zoom = zoomAt(clamp(tRel, 0, segDur), segDur, zoomMode, o.segIndex);
  // لكمة الافتتاح مع الانتقال
  const tp = clamp(tRel / 0.65, 0, 1);
  if (tRel < 0.65) zoom += (1 - easeOutCubic(tp)) * 0.22;
  const focal = settings.reframe ? focalAt(clamp(tRel, 0, segDur), zoomMode, o.segIndex) : 0.5;

  if (settings.reframe) {
    drawVideoCover(ctx, o.video, focal, zoom, W, H);
  } else {
    // وضع "إطار مُموّع": فيديو contain + ضبابية للخلف
    ctx.save();
    try { (ctx as any).filter = 'blur(22px) brightness(0.42) saturate(1.1)'; } catch { /* noop */ }
    drawVideoCover(ctx, o.video, 0.5, 1.35, W, H);
    try { (ctx as any).filter = 'none'; } catch { /* noop */ }
    ctx.restore();
    const vw = o.video.videoWidth || 1280, vh = o.video.videoHeight || 720;
    const s = Math.min(W / vw, (H * 0.52) / vh);
    const dw = vw * s, dh = vh * s;
    const x = (W - dw) / 2, y = H * 0.315 - dh / 2 + H * 0.06;
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, y - 6 * u, W, 6 * u); ctx.fillRect(0, y + dh, W, 6 * u);
    ctx.drawImage(o.video, x, y, dw, dh);
  }

  // تدرّج لوني سينمائي (تصحيح ألوان)
  const grade = ctx.createLinearGradient(0, 0, 0, H);
  grade.addColorStop(0, 'rgba(0,0,0,0.42)');
  grade.addColorStop(0.16, 'rgba(0,0,0,0)');
  grade.addColorStop(0.66, 'rgba(0,0,0,0)');
  grade.addColorStop(0.88, 'rgba(0,0,0,0.55)');
  grade.addColorStop(1, 'rgba(0,0,0,0.72)');
  ctx.fillStyle = grade; ctx.fillRect(0, 0, W, H);
  if (!T.dark) { ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(0, 0, W, H); }

  // فينييت
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(5,5,12,0.5)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

  // ─── 3) الانتقالات عند بداية المقطع ───────────────────────
  if (tRel < 0.7) drawTransition(ctx, T, W, H, u, easeOutCubic(tp), tRel);

  // ─── 4) الشريط العلوي: الشعار + الاشتراك ───────────────────
  drawTopBar(ctx, T, W, H, u, o.time);

  // شارة المقطع
  drawSegmentChip(ctx, W, u, o.segIndex + 1, o.totalSegments, seg, o.time);

  // ─── 5) الهوك ─────────────────────────────────────────────
  if (settings.hook && tRel > 0.65 && tRel < 3.1) {
    const hp = easeOutBack((tRel - 0.65) / 0.5);
    const fade = tRel > 2.5 ? 1 - (tRel - 2.5) / 0.6 : 1;
    ctx.save();
    ctx.globalAlpha = clamp(fade, 0, 1);
    ctx.translate(W / 2, H * 0.30);
    ctx.scale(hp, hp);
    // شارة "أهم لحظة"
    chip(ctx, 0, -u * 40, `✦ أهم لحظة`, T.accent, T.dark ? '#111' : '#fff', u, true);
    // العنوان الضخم
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(30 * u)}px Cairo, "IBM Plex Sans Arabic"`;
    strokeText(ctx, trimTo(seg.title, 44), 0, 6 * u, '#ffffff', 'rgba(0,0,0,0.92)', 7 * u);
    ctx.restore();
  }

  // ─── 6) الترجمة المتزامنة (كاراوكي كلمة-كلمة) ─────────────
  if (settings.captions) {
    const lineIdx = activeLineIndex(o.captions.filter(l => l.start < seg.end && l.end > seg.start), o.time);
    const local = o.captions.filter(l => l.start < seg.end && l.end > seg.start);
    const line = lineIdx >= 0 ? local[lineIdx] : null;
    if (line) drawKaraoke(ctx, T, line, o.time, W, H, u, trimTo(seg.title, 20));
  }

  // ─── 7) الثلث السفلي (Lower Third) ─────────────────────────
  if (settings.lowerThird) {
    const lt = clamp((tRel - 0.9) / 0.45, 0, 1);
    const out = tRel > segDur - 0.55 ? clamp((segDur - tRel) / 0.45, 0, 1) : 1;
    const a = Math.min(easeOutBack(lt), out);
    if (a > 0.02) {
      ctx.save();
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.translate(-(1 - easeOutCubic(Math.min(lt, out))) * W * 0.55, 0);
      drawLowerThird(ctx, T, W, H, u, o.projectTitle);
      ctx.restore();
    }
  }

  // ─── 8) شريط سفلي/تقدّم حسب القالب ────────────────────────
  drawFooter(ctx, T, W, H, u, o.time, clamp(tRel / segDur, 0, 1), o.segIndex, o.totalSegments);

  // ─── 9) زخارف توقيع القالب ────────────────────────────────
  drawTemplateSignature(ctx, T, W, H, u, o.time, o.segIndex);
}

// ═══════════════════════════ فروع الرسم ═══════════════════════════

function drawVideoCover(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, focalX: number, zoom: number, W: number, H: number) {
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
  const scale = Math.max(W / vw, H / vh) * zoom;
  const dw = vw * scale, dh = vh * scale;
  let dx = W / 2 - focalX * dw;
  dx = clamp(dx, W - dw, 0);
  const dy = H / 2 - (vh * scale) / 2 - H * 0.045; // الرأس أعلى بقليل (قاعدة الثلثين)
  try { ctx.drawImage(video, dx, clamp(dy, H - dh, 0), dw, dh); }
  catch { /* الفيديو غير جاهز */ ctx.fillStyle = '#1a1a28'; ctx.fillRect(0, 0, W, H); }
}

function drawTemplateBackdrop(ctx: CanvasRenderingContext2D, T: Template, W: number, H: number, u: number, time: number) {
  ctx.save();
  switch (T.id) {
    case 'midnight':
      ctx.strokeStyle = 'rgba(125,211,252,0.08)'; ctx.lineWidth = 1;
      for (let y = H * 0.09; y < H; y += 54 * u) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      break;
    case 'glitch':
      ctx.strokeStyle = 'rgba(74,222,128,0.10)'; ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 34 * u) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = 0; y < H; y += 34 * u) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      break;
    case 'forest':
      ctx.fillStyle = 'rgba(251,191,36,0.10)';
      for (let i = 0; i < 7; i++) {
        const x = rnd('forest', i) * W, y = rnd('forest', i + 40) * H, r = (3 + rnd('forest', i + 80) * 5) * u;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
      break;
    case 'royal':
      ctx.strokeStyle = 'rgba(227,185,89,0.16)'; ctx.lineWidth = 1.2 * u;
      ctx.strokeRect(10 * u, 10 * u, W - 20 * u, H - 20 * u);
      break;
    case 'sunset': {
      const sun = ctx.createRadialGradient(W * 0.5, H * 0.20, 2, W * 0.5, H * 0.20, W * 0.5);
      sun.addColorStop(0, 'rgba(255,214,150,0.5)'); sun.addColorStop(1, 'rgba(255,150,120,0)');
      ctx.fillStyle = sun; ctx.fillRect(0, 0, W, H * 0.6);
      break;
    }
    case 'paper':
      ctx.strokeStyle = 'rgba(24,24,27,0.06)'; ctx.lineWidth = 1;
      for (let y = 120 * u; y < H; y += 44 * u) { ctx.beginPath(); ctx.moveTo(30 * u, y); ctx.lineTo(W - 30 * u, y); ctx.stroke(); }
      break;
    case 'electric':
      hazardStripes(ctx, 0, 0, W, 14 * u, time); hazardStripes(ctx, 0, H - 14 * u, W, 14 * u, time + 30);
      break;
    case 'scarlet':
      ctx.fillStyle = 'rgba(239,68,68,0.14)';
      ctx.beginPath(); ctx.arc(W * 0.88, H * 0.16 + Math.sin(time * 2) * 4 * u, 5 * u, 0, Math.PI * 2); ctx.fill();
      break;
  }
  ctx.restore();
}

function drawTransition(ctx: CanvasRenderingContext2D, T: Template, W: number, H: number, u: number, p: number, tRel: number) {
  ctx.save();
  if (T.transition === 'sweep') {
    const off = easeOutCubic(clamp(tRel / 0.62, 0, 1));
    const sw = W * 1.35;
    const x = sw - off * (sw + W * 0.4);
    ctx.transform(1, 0, -0.25, 1, 0, 0);
    ctx.fillStyle = T.accent; ctx.fillRect(x - sw * 0.42, -H * 0.2, sw * 0.34, H * 1.4);
    ctx.fillStyle = T.accent2; ctx.fillRect(x - sw * 0.10, -H * 0.2, sw * 0.10, H * 1.4);
  } else if (T.transition === 'flash') {
    ctx.globalAlpha = (1 - p) * 0.9;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-W * 0.2, -H * 0.2, W * 1.4, H * 1.4);
  } else if (T.transition === 'zoom') {
    ctx.globalAlpha = (1 - p) * 0.55;
    const r = easeOutCubic(p) * W * 1.3;
    const ring = ctx.createRadialGradient(W / 2, H * 0.42, r * 0.55, W / 2, H * 0.42, r);
    ring.addColorStop(0, hexA(T.accent, 0)); ring.addColorStop(0.8, hexA(T.accent, 0.75)); ring.addColorStop(1, hexA(T.accent, 0));
    ctx.fillStyle = ring; ctx.fillRect(0, 0, W, H);
  } else {
    ctx.globalAlpha = 1 - p;
    ctx.fillStyle = '#05050a'; ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

function drawTopBar(ctx: CanvasRenderingContext2D, T: Template, W: number, H: number, u: number, time: number) {
  ctx.save();
  const barH = 62 * u;
  const g = ctx.createLinearGradient(0, 0, 0, barH + 30 * u);
  g.addColorStop(0, 'rgba(6,6,12,0.78)'); g.addColorStop(1, 'rgba(6,6,12,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, barH + 30 * u);
  // صورة القناة
  const cx = W - 34 * u, cy = barH / 2;
  const ag = ctx.createLinearGradient(cx - 20 * u, cy - 20 * u, cx + 20 * u, cy + 20 * u);
  ag.addColorStop(0, T.accent); ag.addColorStop(1, T.accent2);
  ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(cx, cy, 19 * u, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = T.dark ? '#0d0d16' : '#ffffff';
  ctx.font = `900 ${Math.round(20 * u)}px Cairo`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('ق', cx, cy + 1 * u);
  // اسم القناة + علامة توثيق
  ctx.fillStyle = '#f4f2fa'; ctx.textAlign = 'right';
  ctx.font = `700 ${Math.round(14.5 * u)}px "IBM Plex Sans Arabic"`;
  const nameX = cx - 30 * u;
  ctx.fillText('بودكاست عقلية النجاح', nameX, cy - 7 * u);
  // علامة التحقق
  const nw = ctx.measureText('بودكاست عقلية النجاح').width;
  const bx = nameX - nw - 8 * u;
  ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.arc(bx, cy - 7 * u, 7.4 * u, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#0d0d16'; ctx.lineWidth = 1.6 * u;
  ctx.beginPath(); ctx.moveTo(bx - 3.4 * u, cy - 7 * u); ctx.lineTo(bx - 0.8 * u, cy - 4.2 * u); ctx.lineTo(bx + 3.8 * u, cy - 9.6 * u); ctx.stroke();
  ctx.fillStyle = 'rgba(235,233,245,0.75)';
  ctx.font = `400 ${Math.round(11.5 * u)}px "IBM Plex Sans Arabic"`;
  ctx.fillText('@arabmindset · ٢٫٤ مليون مشترك', nameX, cy + 9 * u);
  // زر الاشتراك
  const btnW = 84 * u, btnH = 28 * u, btnX = 26 * u, btnY = cy - btnH / 2;
  ctx.fillStyle = '#e11d48';
  rr(ctx, btnX, btnY, btnW, btnH, 14 * u); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
  ctx.font = `700 ${Math.round(13 * u)}px "IBM Plex Sans Arabic"`;
  ctx.fillText('اشتراك', btnX + btnW / 2, cy + 1 * u);
  ctx.restore();
}

function drawSegmentChip(ctx: CanvasRenderingContext2D, W: number, u: number, n: number, total: number, seg: Segment, time: number) {
  ctx.save();
  ctx.translate(W / 2, 84 * u);
  const tw = 168 * u;
  ctx.fillStyle = 'rgba(10,10,18,0.72)'; rr(ctx, -tw / 2, -13 * u, tw, 26 * u, 13 * u); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1; rr(ctx, -tw / 2, -13 * u, tw, 26 * u, 13 * u); ctx.stroke();
  ctx.fillStyle = '#fde68a';
  ctx.beginPath(); ctx.arc(-tw / 2 + 13 * u, 0, 4.4 * u, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f4f2fa'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `600 ${Math.round(11.5 * u)}px "IBM Plex Sans Arabic"`;
  ctx.fillText(`الجزء ${n} من ${total}  ·  ${fmtTime(seg.end - seg.start)}`, 6 * u, 1 * u);
  ctx.restore();
}

function drawKaraoke(ctx: CanvasRenderingContext2D, T: Template, line: CaptionLine, time: number, W: number, H: number, u: number, _tag: string) {
  const baseSize = T.style === 'royal' ? 25 : T.style === 'clean' ? 29 : 30;
  const fontSize = Math.round(baseSize * u * (T.style === 'pop' ? 1.08 : 1));
  const weight = T.style === 'royal' ? 600 : T.style === 'clean' ? 600 : 900;
  const family = T.style === 'royal' ? '"El Messiri"' : T.style === 'clean' ? '"IBM Plex Sans Arabic"' : 'Cairo';
  const font = `${weight} ${fontSize}px ${family}, "IBM Plex Sans Arabic", sans-serif`;
  ctx.font = font;
  const maxW = W * 0.84;
  // تقطيع الأسطر حسب القياس
  const words = line.words;
  const rows: { w: { text: string; start: number; end: number }; width: number }[][] = [];
  let row: { text: string; start: number; end: number }[] = [], rowW = 0;
  for (const w of words) {
    const ww = ctx.measureText(w.text).width;
    if (row.length && rowW + ww + fontSize * 0.35 > maxW) {
      rows.push(row.map(x => ({ w: x, width: ctx.measureText(x.text).width })));
      row = []; rowW = 0;
    }
    row.push(w); rowW += ww + fontSize * 0.35;
  }
  if (row.length) rows.push(row.map(x => ({ w: x, width: ctx.measureText(x.text).width })));
  const lineH = fontSize * 1.34;
  const totalH = rows.length * lineH;
  const yBase = H * 0.655 - totalH / 2;

  // لوح خلفي للقراءة
  ctx.save();
  if (T.style !== 'clean') {
    ctx.fillStyle = 'rgba(8,8,14,0.52)';
    const plateH = totalH + 22 * u, plateW = maxW + 26 * u;
    rr(ctx, W / 2 - plateW / 2, yBase - 11 * u, plateW, plateH, 16 * u); ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.shadowColor = 'rgba(30,27,75,0.25)'; ctx.shadowBlur = 18 * u;
    const plateH = totalH + 26 * u, plateW = maxW + 30 * u;
    rr(ctx, W / 2 - plateW / 2, yBase - 13 * u, plateW, plateH, 14 * u); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = T.accent2; rr(ctx, W / 2 - plateW / 2, yBase - 13 * u, 7 * u, plateH, 4 * u); ctx.fill();
  }
  ctx.restore();

  // رسم الكلمات (RTL)
  ctx.textBaseline = 'middle';
  rows.forEach((r, ri) => {
    const rowWidth = r.reduce((a, x) => a + x.width, 0) + (r.length - 1) * fontSize * 0.35;
    let x = W / 2 + rowWidth / 2; // بداية من اليمين
    const y = yBase + ri * lineH + fontSize / 2;
    for (const { w, width } of r) {
      const spoken = time >= w.start;
      const isActive = time >= w.start && time <= w.end + 0.18;
      const pop = isActive ? 1 + 0.42 * Math.sin(clamp((time - w.start) / 0.3, 0, 1) * Math.PI) : 1;
      const cx = x - width / 2;
      ctx.save();
      ctx.translate(cx, y);
      ctx.scale(pop, pop);
      ctx.textAlign = 'center';
      ctx.font = font;
      const drawW = (fill: string, stroke?: string, lw = 0) => {
        if (stroke) { ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.strokeText(w.text, 0, 0); }
        ctx.fillStyle = fill; ctx.fillText(w.text, 0, 0);
      };
      if (T.style === 'karaoke') {
        drawW(spoken ? T.caption : 'rgba(255,255,255,0.92)', 'rgba(0,0,0,0.95)', 5.5 * u);
        if (isActive) { ctx.globalAlpha = 0.9; drawW(T.accent2, undefined); }
      } else if (T.style === 'neon') {
        if (isActive || spoken) { ctx.shadowColor = T.accent; ctx.shadowBlur = 16 * u; }
        drawW(spoken ? T.caption : 'rgba(226,232,240,0.88)', 'rgba(2,6,23,0.9)', 4.5 * u);
      } else if (T.style === 'pop') {
        drawW(spoken ? T.caption : 'rgba(255,255,255,0.9)', 'rgba(0,0,0,0.96)', 7 * u);
        if (isActive) drawW(T.accent, undefined);
      } else if (T.style === 'clean') {
        drawW(spoken ? T.caption : 'rgba(24,24,27,0.42)');
        if (isActive) { ctx.fillStyle = T.accent2; ctx.fillRect(-width / 2, fontSize * 0.32, width, 3.4 * u); }
      } else if (T.style === 'royal') {
        drawW(spoken ? T.caption : 'rgba(226,232,255,0.85)', 'rgba(2,6,23,0.85)', 3.5 * u);
        if (isActive) { ctx.fillStyle = T.accent2; ctx.fillRect(-width / 2, fontSize * 0.34, width, 2.6 * u); }
      } else if (T.style === 'study') {
        drawW(spoken ? T.caption : 'rgba(254,243,199,0.55)', 'rgba(6,20,14,0.85)', 4 * u);
        if (isActive) drawW(T.accent2, undefined);
      }
      ctx.restore();
      x -= width + fontSize * 0.35;
    }
  });
}

function drawLowerThird(ctx: CanvasRenderingContext2D, T: Template, W: number, H: number, u: number, projectTitle: string) {
  const y = H * 0.815;
  const h = 46 * u, wBox = W * 0.56;
  const x = 26 * u;
  ctx.save();
  const g = ctx.createLinearGradient(x, y, x + wBox, y);
  if (T.dark) { g.addColorStop(0, hexA(T.accent, 0.96)); g.addColorStop(0.16, T.panel); g.addColorStop(1, hexA(T.panel, 0.88)); }
  else { g.addColorStop(0, T.accent); g.addColorStop(0.16, '#ffffff'); g.addColorStop(1, 'rgba(255,255,255,0.94)'); }
  ctx.fillStyle = g; rr(ctx, x, y, wBox, h, 10 * u); ctx.fill();
  // شريط اللكنة + النص
  ctx.fillStyle = T.accent2; ctx.fillRect(x, y + h - 4 * u, wBox, 4 * u);
  const textColor = T.dark ? '#f5f3ff' : '#18181b';
  const subColor = T.dark ? 'rgba(226,232,255,0.66)' : 'rgba(24,24,27,0.6)';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = textColor; ctx.font = `700 ${Math.round(13.5 * u)}px "IBM Plex Sans Arabic"`;
  ctx.fillText(trimTo(projectTitle, 34), x + 16 * u, y + 15 * u);
  ctx.fillStyle = subColor; ctx.font = `400 ${Math.round(10.5 * u)}px "IBM Plex Sans Arabic"`;
  ctx.fillText('ملخص ذكي بالذكاء الاصطناعي · قطّاع', x + 16 * u, y + 33 * u);
  // أيقونة تشغيل صغيرة
  ctx.fillStyle = T.accent2; ctx.beginPath(); ctx.arc(x + wBox - 22 * u, y + h / 2, 12 * u, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = T.dark ? '#111' : '#fff';
  ctx.beginPath(); ctx.moveTo(x + wBox - 25 * u, y + h / 2 - 5 * u); ctx.lineTo(x + wBox - 25 * u, y + h / 2 + 5 * u); ctx.lineTo(x + wBox - 17 * u, y + h / 2); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawFooter(ctx: CanvasRenderingContext2D, T: Template, W: number, H: number, u: number, time: number, progress: number, segIndex: number, totalSegments: number) {
  const y = H - 30 * u;
  ctx.save();
  if (T.id === 'scarlet') {
    // ترام الأخبار العاجلة
    const tickerH = 34 * u, ty = H - tickerH;
    ctx.fillStyle = '#b91c1c'; ctx.fillRect(0, ty, 74 * u, tickerH);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(15 * u)}px Cairo`; ctx.fillText('عاجل', 37 * u, ty + tickerH / 2 + 1 * u);
    ctx.fillStyle = '#170b0b'; ctx.fillRect(74 * u, ty, W - 74 * u, tickerH);
    const msg = 'الذكاء الاصطناعي يلتقط أفضل المقاطع من فيديوهاتك الطويلة تلقائياً — قطّاع يحوّل الساعات إلى ثوانٍ من الذهب   •   تابع للجزء القادم   •   لا تنس الاشتراك   •   ';
    ctx.font = `600 ${Math.round(13 * u)}px "IBM Plex Sans Arabic"`; ctx.textAlign = 'left';
    const tw = ctx.measureText(msg).width;
    const off = (time * 130 * u) % tw;
    ctx.fillStyle = '#fecaca';
    ctx.fillText(msg, 74 * u + W - off, ty + tickerH / 2 + 1 * u);
    ctx.fillText(msg, 74 * u + W - off + tw, ty + tickerH / 2 + 1 * u);
  } else {
    // شريط تقدّم المقطع
    const barW = W * 0.62, bx = (W - barW) / 2;
    ctx.fillStyle = 'rgba(255,255,255,0.16)'; rr(ctx, bx, y, barW, 5 * u, 3 * u); ctx.fill();
    const pg = ctx.createLinearGradient(bx, 0, bx + barW, 0);
    pg.addColorStop(0, T.accent); pg.addColorStop(1, T.accent2);
    ctx.fillStyle = pg; rr(ctx, bx, y, barW * progress, 5 * u, 3 * u); ctx.fill();
    // نقاط الأجزاء
    const dotY = H - 12 * u, gap = 12 * u, dw = (totalSegments - 1) * gap;
    for (let i = 0; i < totalSegments; i++) {
      ctx.fillStyle = i === segIndex ? T.accent2 : 'rgba(255,255,255,0.28)';
      ctx.beginPath(); ctx.arc(W / 2 - dw / 2 + i * gap, dotY, i === segIndex ? 3.4 * u : 2.2 * u, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function drawTemplateSignature(ctx: CanvasRenderingContext2D, T: Template, W: number, H: number, u: number, time: number, segIndex: number) {
  ctx.save();
  ctx.textBaseline = 'middle';
  switch (T.id) {
    case 'midnight': {
      // أقواس نيون في الزوايا
      ctx.strokeStyle = hexA(T.accent, 0.85); ctx.lineWidth = 2.4 * u; ctx.shadowColor = T.accent; ctx.shadowBlur = 12 * u;
      const m = 14 * u, l = 34 * u;
      corner(ctx, m, H * 0.105, l, 1, 1); corner(ctx, W - m, H * 0.105, l, -1, 1);
      corner(ctx, m, H * 0.62, l, 1, -1); corner(ctx, W - m, H * 0.62, l, -1, -1);
      break;
    }
    case 'glitch': {
      ctx.shadowBlur = 0; ctx.fillStyle = hexA(T.accent, 0.75);
      ctx.font = `500 ${Math.round(9.5 * u)}px "Courier New", monospace`; ctx.textAlign = 'left';
      ctx.fillText(`AI.SEGMENT_${String(segIndex + 1).padStart(2, '0')} :: OK`, 12 * u, H * 0.095);
      ctx.textAlign = 'right'; ctx.fillText(`${(time * 1.7).toFixed(2)}s`, W - 12 * u, H * 0.095);
      const sy = H * 0.12 + ((time * 220 * u) % (H * 0.5));
      ctx.fillStyle = hexA(T.accent, 0.16); ctx.fillRect(0, sy, W, 3 * u);
      break;
    }
    case 'forest':
      ctx.fillStyle = hexA(T.accent2, 0.9);
      ctx.font = `${Math.round(15 * u)}px serif`; ctx.textAlign = 'center';
      ctx.fillText('✦', W / 2, H * 0.135);
      break;
    case 'royal':
      ctx.strokeStyle = hexA(T.accent, 0.9); ctx.lineWidth = 1.4 * u;
      const y = H * 0.135;
      ctx.beginPath(); ctx.moveTo(W / 2 - 110 * u, y); ctx.lineTo(W / 2 - 18 * u, y); ctx.moveTo(W / 2 + 18 * u, y); ctx.lineTo(W / 2 + 110 * u, y); ctx.stroke();
      ctx.fillStyle = T.accent; ctx.font = `${Math.round(13 * u)}px serif`; ctx.textAlign = 'center'; ctx.fillText('◆', W / 2, y);
      break;
    case 'paper':
      ctx.fillStyle = T.accent2; ctx.textAlign = 'center';
      ctx.font = `800 ${Math.round(11 * u)}px "IBM Plex Sans Arabic"`;
      const wTag = 92 * u;
      rr(ctx, W / 2 - wTag / 2, H * 0.105, wTag, 20 * u, 10 * u); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText('ملخص المحاضرة', W / 2, H * 0.105 + 10.5 * u);
      break;
    case 'electric':
      ctx.fillStyle = T.accent; ctx.textAlign = 'center';
      ctx.font = `900 ${Math.round(13.5 * u)}px Cairo`;
      ctx.save(); ctx.translate(W / 2, H * 0.115); ctx.rotate(-0.018);
      ctx.fillRect(-104 * u, -11 * u, 208 * u, 22 * u);
      ctx.fillStyle = '#111'; ctx.fillText('شاهد للنهاية', 0, 1 * u);
      ctx.restore();
      break;
    case 'sunset':
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.textAlign = 'center';
      ctx.font = `700 ${Math.round(11 * u)}px "IBM Plex Sans Arabic"`;
      ctx.fillText('— لحظات تستحق المشاهدة —', W / 2, H * 0.115);
      break;
    case 'scarlet':
      ctx.fillStyle = '#fff'; ctx.textAlign = 'left';
      ctx.font = `900 ${Math.round(11 * u)}px Cairo`;
      ctx.fillText('قطّاع NEWS', 12 * u, H * 0.098);
      break;
  }
  ctx.restore();
}

// ═══════════════════════════ أدوات رسم ═══════════════════════════
const rr = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
};
const corner = (ctx: CanvasRenderingContext2D, x: number, y: number, len: number, sx: number, sy: number) => {
  ctx.beginPath(); ctx.moveTo(x + len * sx, y); ctx.lineTo(x, y); ctx.lineTo(x, y + len * sy); ctx.stroke();
};
const hazardStripes = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, phase: number) => {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = '#facc15'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#111';
  const s = 26, off = phase % 52;
  for (let i = -2; i < w / s + 2; i++) {
    ctx.beginPath();
    const bx = x + i * s + off;
    ctx.moveTo(bx, y + h); ctx.lineTo(bx + h, y); ctx.lineTo(bx + h + s / 2, y); ctx.lineTo(bx + s / 2, y + h);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
};
const strokeText = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, stroke: string, lw: number) => {
  ctx.lineJoin = 'round'; ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.strokeText(text, x, y); ctx.fillStyle = fill; ctx.fillText(text, x, y);
};
const chip = (ctx: CanvasRenderingContext2D, x: number, y: number, text: string, bg: string, fg: string, u: number, center = false) => {
  ctx.save(); ctx.font = `800 ${Math.round(11.5 * u)}px "IBM Plex Sans Arabic"`;
  const tw = ctx.measureText(text).width + 24 * u;
  const px = center ? x - tw / 2 : x;
  ctx.fillStyle = bg; rr(ctx, px, y - 10 * u, tw, 20 * u, 10 * u); ctx.fill();
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, px + tw / 2, y + 1 * u);
  ctx.restore();
};
const trimTo = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1) + '…' : s);

function hexA(hex: string, alpha: number): string {
  const m = hex.replace('#', '');
  const full = m.length === 3 ? m.split('').map(c => c + c).join('') : m;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
function shade(hex: string, amt: number): string {
  const m = hex.replace('#', '');
  const full = m.length === 3 ? m.split('').map(c => c + c).join('') : m;
  const n = parseInt(full, 16);
  const cl = (v: number) => Math.max(0, Math.min(255, v + amt));
  return `rgb(${cl((n >> 16) & 255)},${cl((n >> 8) & 255)},${cl(n & 255)})`;
}
