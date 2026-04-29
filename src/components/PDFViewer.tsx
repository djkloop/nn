'use client';

import { FileText, Languages, ChevronLeft, ChevronRight, Eye, Loader2, Sparkles, X, File, Download } from 'lucide-react';
import type { AIProvider } from '@/lib/ai-providers/types';
import { PROVIDER_DISPLAY_NAMES } from '@/lib/ai-providers/types';
import PDFPreview from './PDFPreview';

interface TranslatedPage {
  text: string;
  translatedText: string;
  isTranslating?: boolean;
}

interface PDFViewerProps {
  file: File;
  pages: { text: string }[];
  translatedPages: TranslatedPage[];
  currentPage: number;
  showPreview: 'text' | 'pdf';
  previewMode: 'original' | 'translated';
  isTranslating: boolean;
  translationProgress: number;
  translationPhase: string;
  selectedProvider: AIProvider;
  isMounted: boolean;
  isLoading: boolean;
  translatedPDFBytes: Uint8Array | null;
  error: string | null;
  onPageChange: (newPage: number) => void;
  onNewFile: () => void;
  onTranslate: () => void;
  onSetShowPreview: (preview: 'text' | 'pdf') => void;
  onSetPreviewMode: (mode: 'original' | 'translated') => void;
  onExportPDF: () => void;
}

export default function PDFViewer({
  file,
  pages,
  translatedPages,
  currentPage,
  showPreview,
  previewMode,
  isTranslating,
  translationProgress,
  translationPhase,
  selectedProvider,
  isMounted,
  isLoading,
  translatedPDFBytes,
  error,
  onPageChange,
  onNewFile,
  onTranslate,
  onSetShowPreview,
  onSetPreviewMode,
  onExportPDF,
}: PDFViewerProps) {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between rounded-2xl border border-zinc-200/80 bg-white/80 px-5 py-3 backdrop-blur-sm dark:border-zinc-800/80 dark:bg-zinc-900/80">
        <div className="flex items-center gap-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400">
            <File className="h-5 w-5" />
          </div>
          <div>
            <p className="font-medium">{file.name}</p>
            <p className="text-xs text-zinc-500">{(file.size / 1024 / 1024).toFixed(2)} MB · {pages.length} 页</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {translatedPDFBytes && (
            <button
              onClick={onExportPDF}
              className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-600 px-4 py-2 text-sm font-medium text-white shadow-md transition-all hover:shadow-lg hover:-translate-y-0.5"
            >
              <Download className="h-4 w-4" />
              导出PDF
            </button>
          )}
          <button
            onClick={onNewFile}
            className="rounded-lg p-2 text-zinc-400 transition-all hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200/50 bg-red-50/50 p-4 text-sm text-red-600 backdrop-blur-sm dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-400">
          {error}
        </div>
      )}

      {isLoading ? (
        <LoadingState />
      ) : pages.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          <OriginalPanel
            file={file}
            pages={pages}
            currentPage={currentPage}
            showPreview={showPreview}
            previewMode={previewMode}
            onPageChange={onPageChange}
            onSetShowPreview={onSetShowPreview}
            onSetPreviewMode={onSetPreviewMode}
            totalPages={pages.length}
          />
          <TranslationPanel
            translatedPages={translatedPages}
            pages={pages}
            currentPage={currentPage}
            showPreview={showPreview}
            previewMode={previewMode}
            isTranslating={isTranslating}
            translationProgress={translationProgress}
            translationPhase={translationPhase}
            selectedProvider={selectedProvider}
            isMounted={isMounted}
            translatedPDFBytes={translatedPDFBytes}
            onPageChange={onPageChange}
            onTranslate={onTranslate}
            onSetShowPreview={onSetShowPreview}
            onSetPreviewMode={onSetPreviewMode}
            totalPages={translatedPages.length}
          />
        </div>
      )}
    </div>
  );
}

function LoadingState() {
  return (
    <div className="flex min-h-[600px] flex-col items-center justify-center gap-5 rounded-3xl border border-zinc-200/80 bg-white/80 backdrop-blur-sm dark:border-zinc-800/80 dark:bg-zinc-900/80">
      <div className="relative">
        <div className="h-16 w-16 animate-spin rounded-full border-4 border-zinc-200 border-t-amber-500" />
      </div>
      <div className="text-center">
        <p className="text-base font-medium">正在解析 PDF</p>
        <p className="mt-1 text-sm text-zinc-500">请稍候...</p>
      </div>
    </div>
  );
}

interface PanelProps {
  file?: File;
  pages: { text: string }[];
  currentPage: number;
  showPreview: 'text' | 'pdf';
  previewMode: 'original' | 'translated';
  onPageChange: (newPage: number) => void;
  onSetShowPreview: (preview: 'text' | 'pdf') => void;
  onSetPreviewMode: (mode: 'original' | 'translated') => void;
  totalPages: number;
}

function OriginalPanel({ file, pages, currentPage, showPreview, previewMode, onPageChange, onSetShowPreview, onSetPreviewMode, totalPages }: PanelProps) {
  return (
    <div className="flex h-[calc(100vh-16rem)] flex-col rounded-2xl border border-zinc-200/80 bg-white dark:border-zinc-800/80 dark:bg-zinc-900">
      <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-3 dark:border-zinc-800/80">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
            <FileText className="h-4 w-4" />
          </div>
          <span className="font-medium">原文</span>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-zinc-200/80 bg-white/80 p-1 dark:border-zinc-800/80 dark:bg-zinc-900/80">
          <button
            onClick={() => { onSetShowPreview('text'); onSetPreviewMode('original'); }}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
              showPreview === 'text' && previewMode === 'original'
                ? 'bg-zinc-900 text-white shadow-sm dark:bg-zinc-100 dark:text-zinc-900'
                : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <FileText className="h-3 w-3" />
            文本
          </button>
          <button
            onClick={() => { onSetShowPreview('pdf'); onSetPreviewMode('original'); }}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
              showPreview === 'pdf' && previewMode === 'original'
                ? 'bg-zinc-900 text-white shadow-sm dark:bg-zinc-100 dark:text-zinc-900'
                : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Eye className="h-3 w-3" />
            预览
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col">
        <PageNavigator
          currentPage={currentPage}
          totalPages={totalPages}
          label={showPreview === 'pdf' ? 'PDF 预览' : '页面内容'}
          onPageChange={onPageChange}
        />
        <div className="flex-1 overflow-hidden">
          {showPreview === 'pdf' ? (
            <PDFPreview file={file} currentPage={currentPage + 1} onPageChange={(p) => onPageChange(p - 1)} />
          ) : (
            <div className="h-full overflow-y-auto p-6">
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                {pages[currentPage]?.text || '无内容'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface TranslationPanelProps extends PanelProps {
  translatedPages: TranslatedPage[];
  isTranslating: boolean;
  translationProgress: number;
  translationPhase: string;
  selectedProvider: AIProvider;
  isMounted: boolean;
  translatedPDFBytes: Uint8Array | null;
  onTranslate: () => void;
}

function TranslationPanel({
  translatedPages,
  currentPage,
  showPreview,
  previewMode,
  isTranslating,
  translationProgress,
  translationPhase,
  selectedProvider,
  isMounted,
  translatedPDFBytes,
  onPageChange,
  onTranslate,
  onSetShowPreview,
  onSetPreviewMode,
  totalPages,
}: TranslationPanelProps) {
  const currentTranslatedPage = translatedPages[currentPage];

  if (!translatedPDFBytes && !isTranslating) {
    return (
      <div className="flex h-[calc(100vh-16rem)] flex-col rounded-2xl border border-zinc-200/80 bg-white dark:border-zinc-800/80 dark:bg-zinc-900">
        <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-3 dark:border-zinc-800/80">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400">
              <Languages className="h-4 w-4" />
            </div>
            <span className="font-medium">中文翻译</span>
          </div>
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
            {isMounted ? PROVIDER_DISPLAY_NAMES[selectedProvider] : '...'}
          </span>
        </div>

        <TranslationReadyState
          pagesLength={totalPages}
          selectedProvider={selectedProvider}
          isMounted={isMounted}
          isTranslating={isTranslating}
          onTranslate={onTranslate}
          translationProgress={translationProgress}
        />
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-16rem)] flex-col rounded-2xl border border-zinc-200/80 bg-white dark:border-zinc-800/80 dark:bg-zinc-900">
      <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-3 dark:border-zinc-800/80">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400">
            <Languages className="h-4 w-4" />
          </div>
          <span className="font-medium">中文翻译</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
            {isMounted ? PROVIDER_DISPLAY_NAMES[selectedProvider] : '...'}
          </span>
          {isTranslating && (
            <span className="text-xs text-zinc-500">{translationProgress}%</span>
          )}
        </div>
      </div>

      {isTranslating ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-amber-500" />
          <div className="text-center">
            <p className="font-medium">{translationPhase || '翻译中...'}</p>
            <p className="text-sm text-zinc-500">{translationProgress}%</p>
          </div>
          <div className="w-48 h-2 overflow-hidden rounded-full bg-zinc-200/80 dark:bg-zinc-800/80">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-600 transition-all duration-300"
              style={{ width: `${translationProgress}%` }}
            />
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-center gap-1 border-b border-zinc-200/80 bg-white/80 p-2 dark:border-zinc-800/80 dark:bg-zinc-900/80">
            <button
              onClick={() => { onSetShowPreview('text'); onSetPreviewMode('translated'); }}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
                showPreview === 'text' && previewMode === 'translated'
                  ? 'bg-zinc-900 text-white shadow-sm dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <FileText className="h-3 w-3" />
              文本
            </button>
            <button
              onClick={() => { onSetShowPreview('pdf'); onSetPreviewMode('translated'); }}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
                showPreview === 'pdf' && previewMode === 'translated'
                  ? 'bg-zinc-900 text-white shadow-sm dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Eye className="h-3 w-3" />
              PDF预览
            </button>
          </div>

          <div className="flex flex-1 flex-col">
            <PageNavigator
              currentPage={currentPage}
              totalPages={totalPages}
              label={showPreview === 'pdf' && translatedPDFBytes ? '翻译后 PDF' : '译文'}
              onPageChange={onPageChange}
            />
            <div className="flex-1 overflow-hidden">
              {showPreview === 'pdf' && translatedPDFBytes ? (
                <PDFPreview pdfBytes={translatedPDFBytes} currentPage={currentPage + 1} onPageChange={(p) => onPageChange(p - 1)} />
              ) : (
                <div className="h-full overflow-y-auto p-6">
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                    {currentTranslatedPage?.translatedText || '翻译完成，请切换到PDF预览查看结果'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

interface TranslationReadyStateProps {
  pagesLength: number;
  selectedProvider: AIProvider;
  isMounted: boolean;
  isTranslating: boolean;
  onTranslate: () => void;
  translationProgress: number;
}

function TranslationReadyState({
  pagesLength,
  selectedProvider,
  isMounted,
  isTranslating,
  onTranslate,
  translationProgress,
}: TranslationReadyStateProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6">
      <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-100 to-orange-100 shadow-inner dark:from-amber-950/30 dark:to-orange-950/30">
        <Sparkles className="h-10 w-10 text-amber-600 dark:text-amber-400" />
      </div>
      <div className="text-center">
        <p className="text-lg font-semibold">准备翻译</p>
        <p className="mt-2 text-sm text-zinc-500">
          已提取 {pagesLength} 页内容
        </p>
        <p className="mt-1 text-xs text-zinc-400">
          使用模型: {isMounted ? PROVIDER_DISPLAY_NAMES[selectedProvider] : '...'}
        </p>
      </div>
      <button
        onClick={onTranslate}
        disabled={isTranslating}
        className="mt-2 flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-8 py-3.5 font-semibold text-white shadow-lg shadow-amber-500/25 transition-all hover:shadow-xl hover:shadow-amber-500/35 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-lg"
      >
        {isTranslating ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" />
            翻译中... {translationProgress}%
          </>
        ) : (
          <>
            <Languages className="h-5 w-5" />
            开始翻译
          </>
        )}
      </button>
    </div>
  );
}

interface PageNavigatorProps {
  currentPage: number;
  totalPages: number;
  label: string;
  onPageChange: (newPage: number) => void;
}

function PageNavigator({ currentPage, totalPages, label, onPageChange }: PageNavigatorProps) {
  return (
    <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-2 dark:border-zinc-800/80">
      <span className="text-xs text-zinc-500">{label}</span>
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onPageChange(Math.max(0, currentPage - 1))}
          disabled={currentPage === 0}
          className="rounded-md p-1.5 transition-all hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-zinc-800"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="min-w-[60px] text-center text-xs text-zinc-500">
          {currentPage + 1} / {totalPages}
        </span>
        <button
          onClick={() => onPageChange(Math.min(totalPages - 1, currentPage + 1))}
          disabled={currentPage === totalPages - 1}
          className="rounded-md p-1.5 transition-all hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-zinc-800"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
