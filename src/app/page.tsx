'use client';

import { useState } from 'react';
import { usePDFTranslator } from '@/hooks/usePDFTranslator';
import Header from '@/components/Header';
import FileUploader from '@/components/FileUploader';
import PDFViewer from '@/components/PDFViewer';

export default function Home() {
  const [showSettings, setShowSettings] = useState(false);

  const {
    file,
    pages,
    translatedPages,
    isLoading,
    isTranslating,
    error,
    currentPage,
    translationProgress,
    translationPhase,
    selectedProvider,
    isMounted,
    isGeneratingPDF,
    translatedPDFBytes,
    showPreview,
    previewMode,
    fileInputRef,
    setError,
    handleProviderChange,
    handleFileSelect,
    handleDrop,
    handleDragOver,
    handleTranslate,
    handleExport,
    handleExportPDF,
    handleNewFile,
    handlePageChange,
    setShowPreview,
    setPreviewMode,
  } = usePDFTranslator();

  const somePagesNotTranslated = translatedPages.some(p => !p.translatedText);

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <Header
        selectedProvider={selectedProvider}
        showSettings={showSettings}
        setShowSettings={setShowSettings}
        onProviderChange={handleProviderChange}
        file={file}
        translatedPagesLength={translatedPages.length}
        somePagesNotTranslated={somePagesNotTranslated}
        onNewFile={handleNewFile}
        onExport={handleExport}
        onExportPDF={handleExportPDF}
        isGeneratingPDF={isGeneratingPDF}
        isMounted={isMounted}
      />

      <main className="mx-auto max-w-[1600px] px-6 py-8">
        {!file ? (
          <FileUploader
            inputRef={fileInputRef}
            onFileSelect={handleFileSelect}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
          />
        ) : (
          <PDFViewer
            file={file}
            pages={pages}
            translatedPages={translatedPages}
            currentPage={currentPage}
            showPreview={showPreview}
            previewMode={previewMode}
            isTranslating={isTranslating}
            translationProgress={translationProgress}
            translationPhase={translationPhase}
            selectedProvider={selectedProvider}
            isMounted={isMounted}
            isLoading={isLoading}
            translatedPDFBytes={translatedPDFBytes}
            error={error}
            onPageChange={handlePageChange}
            onNewFile={handleNewFile}
            onTranslate={handleTranslate}
            onSetShowPreview={setShowPreview}
            onSetPreviewMode={setPreviewMode}
            onExportPDF={handleExportPDF}
          />
        )}
      </main>

      <footer className="border-t border-zinc-200/80 py-6 text-center text-sm text-zinc-500 dark:border-zinc-800/80">
        <p>Cyber Trans - 智能 PDF 多语言翻译</p>
      </footer>
    </div>
  );
}
