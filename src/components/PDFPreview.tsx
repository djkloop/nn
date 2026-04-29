'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { ZoomIn, ZoomOut, Loader2 } from 'lucide-react';

interface PDFPreviewProps {
  file?: File | null;
  pdfBytes?: Uint8Array | null;
  currentPage?: number;
  onPageChange?: (page: number) => void;
}

export default function PDFPreview({ file, pdfBytes, currentPage = 1, onPageChange }: PDFPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);
  const pdfDocRef = useRef<unknown>(null);

  const [scale, setScale] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [pdfError, setPdfError] = useState(false);

  const onPageChangeRef = useRef(onPageChange);

  useEffect(() => {
    onPageChangeRef.current = onPageChange;
  }, [onPageChange]);

  const cancelRender = useCallback(() => {
    if (renderTaskRef.current) {
      renderTaskRef.current.cancel();
      renderTaskRef.current = null;
    }
  }, []);

  const renderPage = useCallback(async (pdf: unknown, pageNum: number) => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    console.log('[PDFPreview] renderPage called:', { pageNum, hasCanvas: !!canvas, hasContainer: !!container });

    if (!canvas || !container) {
      console.log('[PDFPreview] Missing canvas or container, skipping render');
      return;
    }

    cancelRender();
    console.log('[PDFPreview] Starting render for page', pageNum);

    let retries = 0;
    const maxRetries = 10;
    while (!canvasRef.current && retries < maxRetries) {
      console.log('[PDFPreview] Canvas not ready, waiting... attempt', retries + 1);
      await new Promise(resolve => setTimeout(resolve, 50));
      retries++;
    }

    if (!canvasRef.current) {
      console.log('[PDFPreview] Canvas still not available after retries');
      return;
    }

    try {
      const page = await (pdf as { getPage: (n: number) => Promise<unknown> }).getPage(pageNum);
      console.log('[PDFPreview] Got page object for page', pageNum);

      const unscaledViewport = (page as unknown as { getViewport: (opts: { scale: number }) => { width: number; height: number } }).getViewport({ scale: 1 });
      console.log('[PDFPreview] Viewport:', unscaledViewport);

      const availableWidth = (containerRef.current?.offsetWidth || 600) - 32;
      const availableHeight = container.clientHeight - 32;
      console.log('[PDFPreview] Container dimensions:', { availableWidth, availableHeight });

      const scaleX = availableWidth / unscaledViewport.width;
      const scaleY = availableHeight / unscaledViewport.height;
      const fittedScale = Math.min(scaleX, scaleY, 1) * 0.95;
      console.log('[PDFPreview] Calculated scale:', fittedScale);

      const viewport = (page as unknown as { getViewport: (opts: { scale: number }) => { width: number; height: number } }).getViewport({ scale: fittedScale });

      canvas.height = viewport.height;
      canvas.width = viewport.width;
      console.log('[PDFPreview] Canvas sized:', { width: viewport.width, height: viewport.height });

      const context = canvas.getContext('2d');
      if (!context) {
        console.log('[PDFPreview] Failed to get 2d context');
        return;
      }

      context.clearRect(0, 0, canvas.width, canvas.height);

      const renderContext = {
        canvasContext: context,
        viewport,
      };

      const renderTask = (page as unknown as { render: (ctx: unknown) => { promise: Promise<void>; cancel: () => void } }).render(renderContext);
      renderTaskRef.current = renderTask;
      console.log('[PDFPreview] Render task started');

      await renderTask.promise;
      renderTaskRef.current = null;
      setScale(fittedScale);
      console.log('[PDFPreview] Render completed successfully');
    } catch (error) {
      if ((error as Error).name !== 'RenderingCancelledException') {
        console.error('[PDFPreview] Failed to render page:', error);
        setPdfError(true);
      } else {
        console.log('[PDFPreview] Render cancelled');
      }
    }
  }, [cancelRender]);

  const clonePDFBytes = useCallback((source: Uint8Array) => {
    return Uint8Array.from(source);
  }, []);

  const loadPDF = useCallback(async (pdfFile: File | null, pdfBytesData: Uint8Array | null, renderFn: typeof renderPage, onPageChangeFn: typeof onPageChangeRef) => {
    if (!pdfFile && !pdfBytesData) return;

    setIsLoading(true);
    setPdfError(false);

    try {
      const pdfjsLib = await import('pdfjs-dist');
      pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

      let loadingTask;
      if (pdfFile) {
        console.log('[PDFPreview] Loading from file:', pdfFile.name);
        const arrayBuffer = await pdfFile.arrayBuffer();
        console.log('[PDFPreview] File arrayBuffer loaded, size:', arrayBuffer.byteLength);
        const clonedArrayBuffer = arrayBuffer.slice(0); // Clone before passing to PDFJS to prevent detachment
        loadingTask = pdfjsLib.getDocument({ data: clonedArrayBuffer });
      } else if (pdfBytesData) {
        console.log('[PDFPreview] Loading from pdfBytes, size:', pdfBytesData.length);
        loadingTask = pdfjsLib.getDocument({ data: clonePDFBytes(pdfBytesData) });
      }

      if (!loadingTask) {
        console.log('[PDFPreview] No loadingTask created');
        return;
      }

      console.log('[PDFPreview] Waiting for PDF to load...');
      const pdf = await loadingTask.promise;
      console.log('[PDFPreview] PDF loaded, numPages:', pdf.numPages);
      pdfDocRef.current = pdf;

      onPageChangeFn.current?.(1);

      renderFn(pdf, 1);
    } catch (error) {
      console.error('[PDFPreview] Failed to load PDF:', error);
      setPdfError(true);
    } finally {
      setIsLoading(false);
    }
  }, [clonePDFBytes]);

  useEffect(() => {
    console.log('[PDFPreview] PDF load effect triggered', { hasFile: !!file, hasPdfBytes: !!pdfBytes });
    loadPDF(file ?? null, pdfBytes ?? null, renderPage, onPageChangeRef);

    return () => {
      console.log('[PDFPreview] Cleanup: cancelling render and destroying PDF');
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
      if (pdfDocRef.current) {
        console.log('[PDFPreview] Destroying PDF document');
        (pdfDocRef.current as { destroy?: () => void }).destroy?.();
        pdfDocRef.current = null;
      }
    };
  }, [file, pdfBytes, loadPDF, renderPage]);

  useEffect(() => {
    console.log('[PDFPreview] currentPage effect triggered:', currentPage, 'pdfDocRef:', !!pdfDocRef.current);
    if (pdfDocRef.current) {
      console.log('[PDFPreview] Calling renderPage with page:', currentPage);
      renderPage(pdfDocRef.current, currentPage);
    } else {
      console.log('[PDFPreview] pdfDocRef is null, cannot render');
    }
  }, [currentPage, renderPage]);

  const zoomIn = () => {
    setScale(prev => Math.min(prev + 0.1, 2));
  };

  const zoomOut = () => {
    setScale(prev => Math.max(prev - 0.1, 0.3));
  };

  if (!file && !pdfBytes) {
    return null;
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-2 dark:border-zinc-800/80">
        <div className="flex items-center gap-2">
          <button
            onClick={zoomOut}
            className="rounded-md p-1.5 transition-all hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="min-w-[48px] text-center text-xs text-zinc-500">
            {Math.round(scale * 100)}%
          </span>
          <button
            onClick={zoomIn}
            className="rounded-md p-1.5 transition-all hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div ref={containerRef} className="flex-1 overflow-hidden bg-zinc-100/80 p-4 dark:bg-zinc-900/80">
        {isLoading ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-amber-500" />
          </div>
        ) : pdfError ? (
          <div className="flex h-full items-center justify-center text-sm text-zinc-500">
            PDF 加载失败
          </div>
        ) : (
          <div className="flex h-full items-center justify-center">
            <canvas ref={canvasRef} className="max-w-full object-contain" />
          </div>
        )}
      </div>
    </div>
  );
}
