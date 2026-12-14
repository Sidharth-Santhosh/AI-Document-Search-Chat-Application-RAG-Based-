import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  X,
  ZoomIn,
  ZoomOut,
  AlertCircle,
} from 'lucide-react';
import { fetchDocumentBytes } from '../services/documentService';
import { extractErrorMessage } from '../services/api';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function normalizeForMatch(str) {
  return (str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Find text item indices on the current PDF page that match the retrieved excerpt.
 */
function findMatchingItemIndices(items, excerpt) {
  const normalizedExcerpt = normalizeForMatch(excerpt);
  if (!normalizedExcerpt) return new Set();

  let combined = '';
  const itemSpans = [];

  items.forEach((item, idx) => {
    const clean = normalizeForMatch(item.str);
    if (!clean) return;
    if (combined.length > 0) combined += ' ';
    const start = combined.length;
    combined += clean;
    const end = combined.length;
    itemSpans.push({ idx, start, end });
  });

  if (!combined) return new Set();

  const matched = new Set();

  const markRange = (matchStart, matchLen) => {
    const matchEnd = matchStart + matchLen;
    for (const span of itemSpans) {
      if (span.end > matchStart && span.start < matchEnd) {
        matched.add(span.idx);
      }
    }
  };

  const candidates = [
    normalizedExcerpt,
    normalizedExcerpt.slice(0, 140).trim(),
    normalizedExcerpt.slice(-140).trim(),
  ].filter((c) => c.length >= 16);

  for (const cand of candidates) {
    const pos = combined.indexOf(cand);
    if (pos !== -1) {
      markRange(pos, cand.length);
    }
  }

  if (matched.size === 0) {
    const words = normalizedExcerpt.split(' ').filter(Boolean);
    const windowSize = Math.min(5, words.length);
    if (windowSize >= 2) {
      for (let i = 0; i <= words.length - windowSize; i++) {
        const phrase = words.slice(i, i + windowSize).join(' ');
        if (phrase.length < 10) continue;
        let searchFrom = 0;
        while (searchFrom < combined.length) {
          const pos = combined.indexOf(phrase, searchFrom);
          if (pos === -1) break;
          markRange(pos, phrase.length);
          searchFrom = pos + phrase.length;
        }
      }
    }
  }

  return matched;
}

const MIN_SCALE = 0.5;
const MAX_SCALE = 3.0;
const clampScale = (val) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, +val.toFixed(2)));

export default function PdfViewerPanel({
  documents = [],
  activeDocumentId,
  targetPage = 1,
  highlightText = '',
  onSelectDocument,
  onClose,
}) {
  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(targetPage || 1);
  const [scale, setScale] = useState(1.0);
  const [renderedScale, setRenderedScale] = useState(1.0);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [error, setError] = useState('');
  const [highlights, setHighlights] = useState([]);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });

  const canvasRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const firstHighlightRef = useRef(null);
  const pdfCacheRef = useRef(new Map());
  const pinchStartRef = useRef(null);
  const scaleRef = useRef(scale);

  useEffect(() => {
    scaleRef.current = scale;
    const timer = setTimeout(() => {
      setRenderedScale(scale);
    }, 90);
    return () => clearTimeout(timer);
  }, [scale]);

  const activeDoc =
    documents.find((d) => d.id === activeDocumentId) || documents[0] || null;

  useEffect(() => {
    if (targetPage && targetPage >= 1) {
      setCurrentPage(targetPage);
    }
  }, [targetPage, highlightText, activeDocumentId]);

  // Trackpad pinch-to-zoom & Ctrl+MouseWheel zoom inside the PDF viewing area
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const handleWheel = (e) => {
      // Browsers set ctrlKey=true for trackpad pinch gestures and Ctrl+Scroll
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = Math.exp(-e.deltaY * 0.0025);
        setScale((prev) => clampScale(prev * factor));
      }
    };

    const getTouchDist = (t1, t2) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const handleTouchStart = (e) => {
      if (e.touches.length === 2) {
        pinchStartRef.current = {
          dist: getTouchDist(e.touches[0], e.touches[1]),
          baseScale: scaleRef.current,
        };
      }
    };

    const handleTouchMove = (e) => {
      if (e.touches.length === 2 && pinchStartRef.current) {
        e.preventDefault();
        const dist = getTouchDist(e.touches[0], e.touches[1]);
        const ratio = dist / (pinchStartRef.current.dist || dist);
        setScale(clampScale(pinchStartRef.current.baseScale * ratio));
      }
    };

    const handleTouchEnd = () => {
      pinchStartRef.current = null;
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    container.addEventListener('touchstart', handleTouchStart, { passive: true });
    container.addEventListener('touchmove', handleTouchMove, { passive: false });
    container.addEventListener('touchend', handleTouchEnd);

    return () => {
      container.removeEventListener('wheel', handleWheel);
      container.removeEventListener('touchstart', handleTouchStart);
      container.removeEventListener('touchmove', handleTouchMove);
      container.removeEventListener('touchend', handleTouchEnd);
    };
  }, []);

  // Load PDF binary when active document changes
  useEffect(() => {
    if (!activeDoc?.id) {
      setPdfDoc(null);
      setNumPages(0);
      return;
    }

    let cancelled = false;

    const loadPdf = async () => {
      setError('');
      setHighlights([]);

      const cached = pdfCacheRef.current.get(activeDoc.id);
      if (cached) {
        setPdfDoc(cached);
        setNumPages(cached.numPages);
        setCurrentPage((prev) =>
          targetPage >= 1 && targetPage <= cached.numPages
            ? targetPage
            : Math.min(Math.max(1, prev), cached.numPages)
        );
        return;
      }

      setLoadingPdf(true);
      try {
        const buffer = await fetchDocumentBytes(activeDoc.id);
        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        const loaded = await loadingTask.promise;
        if (cancelled) return;

        pdfCacheRef.current.set(activeDoc.id, loaded);
        setPdfDoc(loaded);
        setNumPages(loaded.numPages);
        setCurrentPage(
          targetPage >= 1 && targetPage <= loaded.numPages ? targetPage : 1
        );
      } catch (err) {
        if (!cancelled) {
          setError(extractErrorMessage(err, 'Unable to load PDF preview.'));
        }
      } finally {
        if (!cancelled) setLoadingPdf(false);
      }
    };

    loadPdf();
    return () => {
      cancelled = true;
    };
  }, [activeDoc?.id]);

  // Render active page + compute highlight boxes
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;

    let cancelled = false;
    let renderTask = null;

    const renderPage = async () => {
      const safePage = Math.min(Math.max(1, currentPage), pdfDoc.numPages);

      try {
        const page = await pdfDoc.getPage(safePage);
        if (cancelled) return;

        const viewport = page.getViewport({ scale: renderedScale });
        const outputScale = window.devicePixelRatio || 1;
        const canvas = canvasRef.current;
        if (!canvas) return;

        const ctx = canvas.getContext('2d');
        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        setCanvasSize({ width: viewport.width, height: viewport.height });

        const transform =
          outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : null;

        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          transform,
        });
        await renderTask.promise;
        if (cancelled) return;

        if (highlightText && safePage === (targetPage || safePage)) {
          const textContent = await page.getTextContent();
          if (cancelled) return;

          const matchedSet = findMatchingItemIndices(
            textContent.items,
            highlightText
          );

          const boxes = [];
          textContent.items.forEach((item, idx) => {
            if (!matchedSet.has(idx) || !item.str.trim()) return;
            const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
            const fontHeight =
              Math.hypot(tx[2], tx[3]) || item.height * renderedScale || 12;
            const width = Math.max(item.width * renderedScale, 6);
            const height = fontHeight * 1.15;
            const left = tx[4];
            const top = tx[5] - fontHeight * 0.9;

            boxes.push({
              id: idx,
              left,
              top,
              width,
              height,
            });
          });
          setHighlights(boxes);
        } else {
          setHighlights([]);
        }
      } catch (err) {
        if (err?.name !== 'RenderingCancelledException' && !cancelled) {
          setError('Failed to render this PDF page.');
        }
      }
    };

    renderPage();
    return () => {
      cancelled = true;
      renderTask?.cancel?.();
    };
  }, [pdfDoc, currentPage, renderedScale, highlightText, targetPage]);

  // Smoothly scroll highlighted section into view when target changes
  useEffect(() => {
    if (highlights.length > 0 && firstHighlightRef.current) {
      firstHighlightRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [highlightText, targetPage, activeDocumentId, highlights.length > 0]);

  return (
    <aside className="flex h-full flex-col border-l border-white/10 bg-[#11141C]">
      {/* Single Clean Compact Top Bar */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#11141C]">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <FileText className="h-4 w-4 shrink-0 text-[#7C6CFF]" />
          {documents.length > 1 ? (
            <select
              value={activeDoc?.id || ''}
              onChange={(e) => onSelectDocument?.(e.target.value)}
              className="w-full max-w-[180px] truncate rounded-md bg-[#171B25] px-2 py-1 text-xs font-medium text-[#F5F5F7] focus:outline-none"
            >
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.filename}
                </option>
              ))}
            </select>
          ) : (
            <span className="truncate text-xs font-medium text-[#F5F5F7]">
              {activeDoc?.filename || 'PDF Viewer'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0 text-xs text-[#969BAA]">
          {pdfDoc && (
            <>
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="rounded p-1 hover:bg-white/10 hover:text-[#F5F5F7] disabled:opacity-30"
                aria-label="Previous page"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="font-mono text-[11px] text-[#F5F5F7]">
                {currentPage}/{numPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= numPages}
                onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
                className="rounded p-1 hover:bg-white/10 hover:text-[#F5F5F7] disabled:opacity-30"
                aria-label="Next page"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>

              <span className="mx-1 text-white/15">|</span>

              <button
                type="button"
                onClick={() => setScale((s) => clampScale(s - 0.15))}
                className="rounded p-1 hover:bg-white/10 hover:text-[#F5F5F7]"
                aria-label="Zoom out"
                title="Zoom out (or Ctrl + Scroll / Pinch)"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setScale(1.0)}
                title="Reset zoom to 100%"
                className="w-10 text-center font-mono text-[11px] hover:text-[#F5F5F7]"
              >
                {Math.round(scale * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setScale((s) => clampScale(s + 0.15))}
                className="rounded p-1 hover:bg-white/10 hover:text-[#F5F5F7]"
                aria-label="Zoom in"
                title="Zoom in (or Ctrl + Scroll / Pinch)"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onClose}
            title="Close PDF panel"
            className="ml-1 rounded-md p-1 text-[#969BAA] hover:bg-white/10 hover:text-[#F5F5F7] transition-colors"
            aria-label="Close PDF panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* PDF Canvas Area (Supports trackpad pinch & Ctrl+Wheel zoom) */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-auto bg-[#0B0D12] p-4 flex justify-center items-start"
      >
        {loadingPdf ? (
          <div className="flex flex-col items-center justify-center py-20 gap-2 text-xs text-[#969BAA]">
            <Loader2 className="h-5 w-5 animate-spin text-[#7C6CFF]" />
            <span>Loading PDF...</span>
          </div>
        ) : error ? (
          <div className="mt-10 flex items-start gap-2 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : !activeDoc ? (
          <p className="py-20 text-xs text-[#686E80]">No document selected.</p>
        ) : (
          <div
            className="relative shadow-2xl rounded-sm overflow-hidden bg-white shrink-0 origin-top transition-transform duration-75 ease-out"
            style={{
              width: canvasSize.width ? `${canvasSize.width}px` : 'auto',
              height: canvasSize.height ? `${canvasSize.height}px` : 'auto',
              transform:
                renderedScale && scale !== renderedScale
                  ? `scale(${scale / renderedScale})`
                  : undefined,
            }}
          >
            <canvas ref={canvasRef} className="block" />

            {/* Highlight Overlays */}
            {highlights.map((box, i) => (
              <div
                key={box.id}
                ref={i === 0 ? firstHighlightRef : null}
                style={{
                  left: `${box.left}px`,
                  top: `${box.top}px`,
                  width: `${box.width}px`,
                  height: `${box.height}px`,
                }}
                className="pointer-events-none absolute rounded-[2px] bg-[#7C6CFF]/35 ring-1 ring-[#7C6CFF]/70 mix-blend-multiply transition-opacity duration-200"
              />
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
