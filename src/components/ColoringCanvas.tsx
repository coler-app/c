import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { motion, useAnimationControls } from 'framer-motion';
import { Loader2, ChevronRight, ChevronLeft } from 'lucide-react';
import { PageDrawingState, PageHistoryEntry, ToolType } from '../types/coloring';
import {
  extractLineArtOverlay,
  loadImageFromUrl,
  PdfJsDocument,
  renderPdfPageToCanvas,
} from '../lib/pdfService';
import { performSmartFloodFill } from '../lib/floodFill';

export interface ColoringCanvasHandle {
  undo: () => void;
  redo: () => void;
  clearPage: () => void;
  flushCurrentPage: () => PageDrawingState | null;
  resetView: () => void;
}

interface ColoringCanvasProps {
  pdfDoc: PdfJsDocument;
  pageNumber: number;
  numPages: number;
  flipDirection: number; // +1 next, -1 prev
  savedDrawing?: PageDrawingState;
  tool: ToolType;
  color: string;
  brushSize: number;
  brushOpacity: number;
  zoom: number;
  onZoomChange: (nextZoom: number) => void;
  onSaveDrawing: (pageNumber: number, drawing: PageDrawingState) => void;
  onHistoryStateChange: (canUndo: boolean, canRedo: boolean) => void;
  onPrevPage: () => void;
  onNextPage: () => void;
}

interface Point {
  x: number;
  y: number;
}

const MAX_HISTORY = 24;
// Move touch drawing 48 CSS pixels above the fingertip so the finger does not hide the target.
const TOUCH_CURSOR_OFFSET = 48;

export const ColoringCanvas = forwardRef<ColoringCanvasHandle, ColoringCanvasProps>(
  (
    {
      pdfDoc,
      pageNumber,
      numPages,
      flipDirection,
      savedDrawing,
      tool,
      color,
      brushSize,
      brushOpacity,
      zoom,
      onZoomChange,
      onSaveDrawing,
      onHistoryStateChange,
      onPrevPage,
      onNextPage,
    },
    ref
  ) => {
    const stageRef = useRef<HTMLDivElement>(null);
    const pdfCanvasRef = useRef<HTMLCanvasElement>(null);
    const multiplyCanvasRef = useRef<HTMLCanvasElement>(null);
    const opaqueCanvasRef = useRef<HTMLCanvasElement>(null);
    const liveStrokeCanvasRef = useRef<HTMLCanvasElement>(null);
    const lineArtCanvasRef = useRef<HTMLCanvasElement>(null);

    const [isRenderingPage, setIsRenderingPage] = useState(true);
    const [canvasDims, setCanvasDims] = useState<{ width: number; height: number }>({
      width: 1190,
      height: 1684,
    });
    const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
    const [cursorPos, setCursorPos] = useState<{
      x: number;
      y: number;
      visible: boolean;
      active: boolean;
      displayRadius: number;
    }>({ x: 0, y: 0, visible: false, active: false, displayRadius: 10 });

    // Per-page undo/redo history preserved across page flips!
    const historyMapRef = useRef<Record<number, { past: PageHistoryEntry[]; future: PageHistoryEntry[] }>>({});
    const currentSnapshotRef = useRef<PageHistoryEntry>({
      multiplyDataUrl: null,
      opaqueDataUrl: null,
      hasStrokes: false,
    });
    const activePageRef = useRef<number>(pageNumber);
    const renderJobIdRef = useRef<number>(0);
    const flipControls = useAnimationControls();
    const hasMountedOnceRef = useRef(false);

    // Drawing pointer state
    const isDrawingRef = useRef(false);
    const activePointerIdRef = useRef<number | null>(null);
    const strokePointsRef = useRef<Point[]>([]);
    const lastErasePtRef = useRef<Point | null>(null);

    // Multi-touch pinch/pan & single-finger pan state
    const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
    const panDragStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(
      null
    );
    const pinchStartRef = useRef<{ dist: number; startZoom: number } | null>(null);

    const getOrCreateHistory = (pg: number) => {
      if (!historyMapRef.current[pg]) {
        historyMapRef.current[pg] = { past: [], future: [] };
      }
      return historyMapRef.current[pg];
    };

    const syncHistoryButtons = useCallback(
      (pg: number) => {
        const hist = getOrCreateHistory(pg);
        onHistoryStateChange(hist.past.length > 0, hist.future.length > 0);
      },
      [onHistoryStateChange]
    );

    // Capture current canvas layers into a snapshot object
    const captureCurrentSnapshot = useCallback((): PageDrawingState | null => {
      const mul = multiplyCanvasRef.current;
      const opq = opaqueCanvasRef.current;
      if (!mul || !opq || mul.width === 0 || mul.height === 0) return null;

      // Fast check if any pixels have non-zero alpha on each layer
      const hasAlphaPixels = (canvas: HTMLCanvasElement): boolean => {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return false;
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        // Sample alpha channel cleanly
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] !== 0) return true;
        }
        return false;
      };

      const mulHas = hasAlphaPixels(mul);
      const opqHas = hasAlphaPixels(opq);
      const multiplyDataUrl = mulHas ? mul.toDataURL('image/png') : null;
      const opaqueDataUrl = opqHas ? opq.toDataURL('image/png') : null;
      const hasStrokes = mulHas || opqHas;

      return {
        multiplyDataUrl,
        opaqueDataUrl,
        hasStrokes,
        width: mul.width,
        height: mul.height,
      };
    }, []);

    // Restore a snapshot onto both drawing canvases
    const restoreSnapshotToCanvases = useCallback(
      async (snap: PageHistoryEntry, jobId: number) => {
        const mul = multiplyCanvasRef.current;
        const opq = opaqueCanvasRef.current;
        if (!mul || !opq) return;
        const mulCtx = mul.getContext('2d');
        const opqCtx = opq.getContext('2d');
        if (!mulCtx || !opqCtx) return;

        mulCtx.clearRect(0, 0, mul.width, mul.height);
        opqCtx.clearRect(0, 0, opq.width, opq.height);

        if (snap.multiplyDataUrl) {
          const img = await loadImageFromUrl(snap.multiplyDataUrl);
          if (renderJobIdRef.current !== jobId) return;
          mulCtx.drawImage(img, 0, 0, mul.width, mul.height);
        }
        if (snap.opaqueDataUrl) {
          const img = await loadImageFromUrl(snap.opaqueDataUrl);
          if (renderJobIdRef.current !== jobId) return;
          opqCtx.drawImage(img, 0, 0, opq.width, opq.height);
        }
      },
      []
    );

    // Commit an action to history and notify parent
    const commitChange = useCallback(() => {
      const pg = activePageRef.current;
      const prevSnap = currentSnapshotRef.current;
      const nextState = captureCurrentSnapshot();
      if (!nextState) return;

      const hist = getOrCreateHistory(pg);
      hist.past.push({
        multiplyDataUrl: prevSnap.multiplyDataUrl,
        opaqueDataUrl: prevSnap.opaqueDataUrl,
        hasStrokes: prevSnap.hasStrokes,
      });
      if (hist.past.length > MAX_HISTORY) {
        hist.past.shift();
      }
      hist.future = [];

      currentSnapshotRef.current = {
        multiplyDataUrl: nextState.multiplyDataUrl,
        opaqueDataUrl: nextState.opaqueDataUrl,
        hasStrokes: nextState.hasStrokes,
      };

      onSaveDrawing(pg, nextState);
      syncHistoryButtons(pg);
    }, [captureCurrentSnapshot, onSaveDrawing, syncHistoryButtons]);

    // Render PDF page & restore saved coloring whenever pageNumber or pdfDoc changes
    useEffect(() => {
      activePageRef.current = pageNumber;
      const jobId = ++renderJobIdRef.current;
      setIsRenderingPage(true);
      setPanOffset({ x: 0, y: 0 });

      // Smooth 3D book page-turn motion without unmounting canvases or detaching refs!
      if (hasMountedOnceRef.current) {
        flipControls.set({
          opacity: 0.65,
          x: flipDirection >= 0 ? -30 : 30,
          rotateY: flipDirection >= 0 ? -7 : 7,
        });
        void flipControls.start({
          opacity: 1,
          x: 0,
          rotateY: 0,
          transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
        });
      } else {
        hasMountedOnceRef.current = true;
      }

      const loadPage = async () => {
        try {
          const pdfCanvas = pdfCanvasRef.current;
          const mulCanvas = multiplyCanvasRef.current;
          const opqCanvas = opaqueCanvasRef.current;
          const liveCanvas = liveStrokeCanvasRef.current;
          const lineArtCanvas = lineArtCanvasRef.current;
          if (!pdfCanvas || !mulCanvas || !opqCanvas || !liveCanvas || !lineArtCanvas) return;

          // Compute optimal scale so max dimension stays sharp (~1800px) & responsive
          const rawPage = await pdfDoc.getPage(pageNumber);
          if (renderJobIdRef.current !== jobId) return;
          const baseVp = rawPage.getViewport({ scale: 1 });
          const maxSide = Math.max(baseVp.width, baseVp.height);
          const targetScale = Math.min(2.2, Math.max(1.2, 1650 / maxSide));

          const { width, height } = await renderPdfPageToCanvas(
            pdfDoc,
            pageNumber,
            pdfCanvas,
            targetScale
          );
          if (renderJobIdRef.current !== jobId) return;

          mulCanvas.width = width;
          mulCanvas.height = height;
          opqCanvas.width = width;
          opqCanvas.height = height;
          liveCanvas.width = width;
          liveCanvas.height = height;

          // Extract crisp dark lines onto top overlay so ALL coloring stays strictly UNDERNEATH lines!
          extractLineArtOverlay(pdfCanvas, lineArtCanvas);

          setCanvasDims({ width, height });

          const snap: PageHistoryEntry = {
            multiplyDataUrl: savedDrawing?.multiplyDataUrl ?? null,
            opaqueDataUrl: savedDrawing?.opaqueDataUrl ?? null,
            hasStrokes: savedDrawing?.hasStrokes ?? false,
          };

          currentSnapshotRef.current = snap;
          await restoreSnapshotToCanvases(snap, jobId);

          if (renderJobIdRef.current === jobId) {
            syncHistoryButtons(pageNumber);
            setIsRenderingPage(false);
          }
        } catch (err) {
          console.error('Error rendering PDF page:', err);
          if (renderJobIdRef.current === jobId) {
            setIsRenderingPage(false);
          }
        }
      };

      void loadPage();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pdfDoc, pageNumber]);

    // Imperative methods exposed to parent header/dock
    useImperativeHandle(
      ref,
      () => ({
        undo: () => {
          const pg = activePageRef.current;
          const hist = getOrCreateHistory(pg);
          if (hist.past.length === 0) return;

          const previous = hist.past.pop()!;
          hist.future.push({ ...currentSnapshotRef.current });
          currentSnapshotRef.current = previous;

          const jobId = renderJobIdRef.current;
          void restoreSnapshotToCanvases(previous, jobId).then(() => {
            const mul = multiplyCanvasRef.current;
            onSaveDrawing(pg, {
              ...previous,
              width: mul?.width || canvasDims.width,
              height: mul?.height || canvasDims.height,
            });
            syncHistoryButtons(pg);
          });
        },
        redo: () => {
          const pg = activePageRef.current;
          const hist = getOrCreateHistory(pg);
          if (hist.future.length === 0) return;

          const next = hist.future.pop()!;
          hist.past.push({ ...currentSnapshotRef.current });
          currentSnapshotRef.current = next;

          const jobId = renderJobIdRef.current;
          void restoreSnapshotToCanvases(next, jobId).then(() => {
            const mul = multiplyCanvasRef.current;
            onSaveDrawing(pg, {
              ...next,
              width: mul?.width || canvasDims.width,
              height: mul?.height || canvasDims.height,
            });
            syncHistoryButtons(pg);
          });
        },
        clearPage: () => {
          const mul = multiplyCanvasRef.current;
          const opq = opaqueCanvasRef.current;
          if (!mul || !opq) return;
          if (!currentSnapshotRef.current.hasStrokes) return;
          mul.getContext('2d')?.clearRect(0, 0, mul.width, mul.height);
          opq.getContext('2d')?.clearRect(0, 0, opq.width, opq.height);
          commitChange();
        },
        flushCurrentPage: () => {
          const state = captureCurrentSnapshot();
          if (state) {
            onSaveDrawing(activePageRef.current, state);
          }
          return state;
        },
        resetView: () => {
          setPanOffset({ x: 0, y: 0 });
          onZoomChange(1);
        },
      }),
      [
        canvasDims.height,
        canvasDims.width,
        captureCurrentSnapshot,
        commitChange,
        onSaveDrawing,
        onZoomChange,
        restoreSnapshotToCanvases,
        syncHistoryButtons,
      ]
    );

    // Helper: convert client coordinates into exact natural canvas pixel coordinates
    const getCanvasPoint = (
      clientX: number,
      clientY: number,
      pointerType: string = 'mouse'
    ): Point | null => {
      const canvas = liveStrokeCanvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      // Stylus and mouse use their exact tip position. Finger input is offset upward.
      const adjustedY = pointerType === 'touch' ? clientY - TOUCH_CURSOR_OFFSET : clientY;
      return {
        x: ((clientX - rect.left) / rect.width) * canvas.width,
        y: ((adjustedY - rect.top) / rect.height) * canvas.height,
      };
    };

    // Scale brush diameter smoothly according to canvas natural resolution
    const getEffectiveBrushWidth = useCallback(() => {
      const baseScale = canvasDims.width / 820;
      return Math.max(2, brushSize * baseScale);
    }, [brushSize, canvasDims.width]);

    // Draw smooth Bezier curve on the live stroke preview canvas (zero overlap artifacts!)
    const redrawLiveStroke = useCallback(
      (points: Point[]) => {
        const live = liveStrokeCanvasRef.current;
        if (!live) return;
        const ctx = live.getContext('2d');
        if (!ctx) return;

        ctx.clearRect(0, 0, live.width, live.height);
        if (points.length === 0) return;

        const strokeW = getEffectiveBrushWidth();
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = strokeW;

        if (tool === 'soft') {
          ctx.shadowColor = color;
          ctx.shadowBlur = strokeW * 0.42;
        } else {
          ctx.shadowBlur = 0;
        }

        if (points.length === 1) {
          ctx.beginPath();
          ctx.arc(points[0].x, points[0].y, strokeW / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(points[0].x, points[0].y);
          for (let i = 1; i < points.length - 1; i++) {
            const midX = (points[i].x + points[i + 1].x) / 2;
            const midY = (points[i].y + points[i + 1].y) / 2;
            ctx.quadraticCurveTo(points[i].x, points[i].y, midX, midY);
          }
          const last = points[points.length - 1];
          ctx.lineTo(last.x, last.y);
          ctx.stroke();
        }
        ctx.restore();
      },
      [color, getEffectiveBrushWidth, tool]
    );

    // Erase directly across both coloring layers smoothly
    const eraseSegment = useCallback(
      (from: Point, to: Point) => {
        const strokeW = getEffectiveBrushWidth() * 1.15;
        const canvases = [multiplyCanvasRef.current, opaqueCanvasRef.current];
        for (const c of canvases) {
          if (!c) continue;
          const ctx = c.getContext('2d');
          if (!ctx) continue;
          ctx.save();
          ctx.globalCompositeOperation = 'destination-out';
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.lineWidth = strokeW;
          ctx.beginPath();
          ctx.moveTo(from.x, from.y);
          ctx.lineTo(to.x, to.y);
          ctx.stroke();
          ctx.restore();
        }
      },
      [getEffectiveBrushWidth]
    );

    // Update floating cursor ring visual indicator
    const updateCursorRing = (
      clientX: number,
      clientY: number,
      visible: boolean,
      active: boolean,
      pointerType: string = 'mouse'
    ) => {
      const stage = stageRef.current;
      const canvas = liveStrokeCanvasRef.current;
      if (!stage || !canvas) return;
      const stageRect = stage.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      const cssScale = canvasRect.width / Math.max(1, canvas.width);
      const displayRadius = Math.max(5, (getEffectiveBrushWidth() * cssScale) / 2);

      setCursorPos({
        x: clientX - stageRect.left,
        y: clientY - stageRect.top - (pointerType === 'touch' ? TOUCH_CURSOR_OFFSET : 0),
        visible,
        active,
        displayRadius,
      });
    };

    const cancelActiveStroke = () => {
      isDrawingRef.current = false;
      activePointerIdRef.current = null;
      strokePointsRef.current = [];
      lastErasePtRef.current = null;
      const live = liveStrokeCanvasRef.current;
      live?.getContext('2d')?.clearRect(0, 0, live.width, live.height);
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (isRenderingPage) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);

      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // Two-finger pinch/pan detected on touch devices -> cancel single stroke and start pinch
      if (activePointersRef.current.size === 2) {
        cancelActiveStroke();
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        pinchStartRef.current = { dist, startZoom: zoom };
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        panDragStartRef.current = { x: midX, y: midY, origX: panOffset.x, origY: panOffset.y };
        return;
      }

      if (tool === 'pan') {
        panDragStartRef.current = {
          x: e.clientX,
          y: e.clientY,
          origX: panOffset.x,
          origY: panOffset.y,
        };
        return;
      }

      const pt = getCanvasPoint(e.clientX, e.clientY, e.pointerType);
      if (!pt) return;

      // Smart Flood Fill tool
      if (tool === 'fill') {
        const pdfCanvas = pdfCanvasRef.current;
        const mulCanvas = multiplyCanvasRef.current;
        if (pdfCanvas && mulCanvas) {
          const filled = performSmartFloodFill(
            pdfCanvas,
            mulCanvas,
            pt.x,
            pt.y,
            color,
            brushOpacity
          );
          if (filled) {
            commitChange();
          }
        }
        return;
      }

      // Pen / Soft Brush / Opaque / Eraser drawing start
      isDrawingRef.current = true;
      activePointerIdRef.current = e.pointerId;
      updateCursorRing(e.clientX, e.clientY, true, true, e.pointerType);

      if (tool === 'eraser') {
        lastErasePtRef.current = pt;
        eraseSegment(pt, { x: pt.x + 0.1, y: pt.y + 0.1 });
      } else {
        strokePointsRef.current = [pt];
        redrawLiveStroke(strokePointsRef.current);
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activePointersRef.current.has(e.pointerId)) {
        activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      // Two-finger pinch zoom & pan
      if (activePointersRef.current.size === 2 && pinchStartRef.current && panDragStartRef.current) {
        e.preventDefault();
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const scaleFactor = dist / Math.max(10, pinchStartRef.current.dist);
        const nextZoom = Math.min(3, Math.max(0.6, pinchStartRef.current.startZoom * scaleFactor));
        onZoomChange(Number(nextZoom.toFixed(2)));

        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        setPanOffset({
          x: panDragStartRef.current.origX + (midX - panDragStartRef.current.x),
          y: panDragStartRef.current.origY + (midY - panDragStartRef.current.y),
        });
        return;
      }

      // Single-finger pan mode
      if (tool === 'pan' && panDragStartRef.current && activePointersRef.current.has(e.pointerId)) {
        e.preventDefault();
        setPanOffset({
          x: panDragStartRef.current.origX + (e.clientX - panDragStartRef.current.x),
          y: panDragStartRef.current.origY + (e.clientY - panDragStartRef.current.y),
        });
        return;
      }

      // Show pen cursor indicator smoothly following pointer/finger
      if (tool !== 'pan' && tool !== 'fill') {
        updateCursorRing(
          e.clientX,
          e.clientY,
          e.pointerType === 'mouse' || e.pointerType === 'pen' || isDrawingRef.current,
          isDrawingRef.current,
          e.pointerType
        );
      }

      if (!isDrawingRef.current || activePointerIdRef.current !== e.pointerId) return;
      e.preventDefault();

      // Use coalesced events when available for ultra-fluid high-refresh finger tracking
      const nativeEvent = e.nativeEvent as PointerEvent;
      const events =
        typeof nativeEvent.getCoalescedEvents === 'function'
          ? nativeEvent.getCoalescedEvents()
          : [nativeEvent];

      if (tool === 'eraser') {
        for (const ev of events) {
          const pt = getCanvasPoint(ev.clientX, ev.clientY, ev.pointerType);
          if (pt && lastErasePtRef.current) {
            eraseSegment(lastErasePtRef.current, pt);
            lastErasePtRef.current = pt;
          }
        }
      } else {
        let added = false;
        for (const ev of events) {
          const pt = getCanvasPoint(ev.clientX, ev.clientY, ev.pointerType);
          if (!pt) continue;
          const prev = strokePointsRef.current[strokePointsRef.current.length - 1];
          if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 1.5) {
            strokePointsRef.current.push(pt);
            added = true;
          }
        }
        if (added) {
          redrawLiveStroke(strokePointsRef.current);
        }
      }
    };

    const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
      activePointersRef.current.delete(e.pointerId);
      if (activePointersRef.current.size < 2) {
        pinchStartRef.current = null;
      }
      if (activePointersRef.current.size === 0) {
        panDragStartRef.current = null;
      }

      if (e.pointerType !== 'mouse') {
        setCursorPos((prev) => ({ ...prev, visible: false, active: false }));
      } else {
        setCursorPos((prev) => ({ ...prev, active: false }));
      }

      if (!isDrawingRef.current || activePointerIdRef.current !== e.pointerId) return;

      isDrawingRef.current = false;
      activePointerIdRef.current = null;

      if (tool === 'eraser') {
        lastErasePtRef.current = null;
        commitChange();
        return;
      }

      // Composite live stroke onto target persistent canvas with exact opacity
      const live = liveStrokeCanvasRef.current;
      const target = tool === 'opaque' ? opaqueCanvasRef.current : multiplyCanvasRef.current;
      if (live && target && strokePointsRef.current.length > 0) {
        const ctx = target.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.globalAlpha = brushOpacity;
          ctx.drawImage(live, 0, 0);
          ctx.restore();
        }
        live.getContext('2d')?.clearRect(0, 0, live.width, live.height);
        strokePointsRef.current = [];
        commitChange();
      }
    };

    const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY > 0 ? -0.12 : 0.12;
        const next = Math.min(3, Math.max(0.6, Number((zoom + delta).toFixed(2))));
        onZoomChange(next);
      }
    };

    const cursorStyle =
      tool === 'pan'
        ? 'grab'
        : tool === 'fill'
          ? 'crosshair'
          : 'none';

    return (
      <div
        ref={stageRef}
        onWheel={handleWheel}
        className="relative flex flex-1 items-center justify-center overflow-hidden studio-desk-bg p-3 pb-36 sm:p-6 sm:pb-36"
      >
        {/* Quick side page-flip arrows on desktop */}
        <button
          type="button"
          onClick={onPrevPage}
          disabled={pageNumber <= 1}
          aria-label="الصفحة السابقة"
          title="الصفحة السابقة"
          className="hidden md:flex absolute right-4 top-1/2 z-20 -translate-y-1/2 h-11 w-11 items-center justify-center rounded-full border border-[#E7E1D7] bg-[#FFFDF9]/95 text-[#1E1B18] shadow-md backdrop-blur-xs transition hover:scale-105 hover:border-[#E45735] hover:text-[#E45735] disabled:pointer-events-none disabled:opacity-30"
        >
          <ChevronRight className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={onNextPage}
          disabled={pageNumber >= numPages}
          aria-label="الصفحة التالية"
          title="الصفحة التالية"
          className="hidden md:flex absolute left-4 top-1/2 z-20 -translate-y-1/2 h-11 w-11 items-center justify-center rounded-full border border-[#E7E1D7] bg-[#FFFDF9]/95 text-[#1E1B18] shadow-md backdrop-blur-xs transition hover:scale-105 hover:border-[#E45735] hover:text-[#E45735] disabled:pointer-events-none disabled:opacity-30"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        {/* Page flip animated book sheet wrapper (persistently mounted so refs never detach) */}
        <div
          className="relative flex items-center justify-center"
          style={{
            transform: `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) scale(${zoom})`,
            transformOrigin: 'center center',
            transition: isDrawingRef.current || panDragStartRef.current ? 'none' : 'transform 0.16s ease-out',
            perspective: '1400px',
          }}
        >
          <motion.div
            animate={flipControls}
            className="relative overflow-hidden rounded-lg bg-white book-page-shadow"
            style={{
              aspectRatio: `${canvasDims.width} / ${canvasDims.height}`,
              height: 'min(calc(100vh - 220px), 780px)',
              maxWidth: 'calc(100vw - 28px)',
            }}
          >
              {/* Layer 1: Crisp rendered PDF page */}
              <canvas
                ref={pdfCanvasRef}
                className="pointer-events-none block h-full w-full"
              />

              {/* Layer 2: Multiply coloring layer (preserves crisp black PDF outlines!) */}
              <canvas
                ref={multiplyCanvasRef}
                className="pointer-events-none absolute inset-0 h-full w-full"
                style={{ mixBlendMode: 'multiply' }}
              />

              {/* Layer 3: Opaque pen layer */}
              <canvas
                ref={opaqueCanvasRef}
                className="pointer-events-none absolute inset-0 h-full w-full"
              />

              {/* Layer 4: Live interactive finger/pointer drawing surface */}
              <canvas
                ref={liveStrokeCanvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={finishPointer}
                onPointerCancel={finishPointer}
                onPointerLeave={() =>
                  setCursorPos((prev) => ({ ...prev, visible: false, active: false }))
                }
                className="no-select-touch absolute inset-0 h-full w-full"
                style={{
                  cursor: cursorStyle,
                  opacity: tool === 'eraser' ? 1 : brushOpacity,
                  mixBlendMode: tool === 'opaque' || tool === 'eraser' ? 'normal' : 'multiply',
                }}
              />

              {/* Layer 5 (ALWAYS ON TOP): Crisp extracted drawing outlines so color ALWAYS stays under the lines */}
              <canvas
                ref={lineArtCanvasRef}
                className="pointer-events-none absolute inset-0 h-full w-full"
              />

              {/* Subtle loading veil during initial page render */}
              {isRenderingPage && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/80 backdrop-blur-[1px]">
                  <Loader2 className="h-8 w-8 animate-spin text-[#E45735]" />
                  <span className="mt-2 text-xs font-bold text-[#6E665E]">
                    جاري فتح الصفحة {pageNumber}...
                  </span>
                </div>
              )}
          </motion.div>
        </div>

        {/* Live pen tip indicator that follows finger/cursor in real time */}
        {cursorPos.visible && tool !== 'pan' && tool !== 'fill' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute z-30 rounded-full transition-transform duration-75"
            style={{
              left: cursorPos.x,
              top: cursorPos.y,
              width: cursorPos.displayRadius * 2,
              height: cursorPos.displayRadius * 2,
              transform: `translate(-50%, -50%) scale(${cursorPos.active ? 1.06 : 1})`,
              border:
                tool === 'eraser'
                  ? '2px dashed #1E1B18'
                  : `2.5px solid ${color === '#FFFFFF' ? '#1E1B18' : color}`,
              backgroundColor:
                tool === 'eraser'
                  ? 'rgba(255, 255, 255, 0.55)'
                  : `${color}28`,
              boxShadow: cursorPos.active
                ? `0 0 0 4px ${tool === 'eraser' ? 'rgba(30,27,24,0.12)' : `${color}22`}`
                : '0 1px 4px rgba(0,0,0,0.15)',
            }}
          />
        )}
      </div>
    );
  }
);

ColoringCanvas.displayName = 'ColoringCanvas';
