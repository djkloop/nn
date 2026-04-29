'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { extractTextFromPDF, isValidPDF, type PDFPage } from '@/lib/pdf-translator';
import { translateText, splitTextIntoChunks } from '@/lib/translation';
import { translateAndGeneratePDF, translateAndGeneratePDFHighFidelity, downloadPDF, createPDFBlobUrl, revokePDFBlobUrl } from '@/lib/pdf-translator';
import type { AIProvider } from '@/lib/ai-providers/types';

export interface TranslatedPage extends PDFPage {
  translatedText: string;
  isTranslating?: boolean;
}

interface UsePDFTranslatorOptions {
  onError?: (error: string) => void;
}

export function usePDFTranslator(options: UsePDFTranslatorOptions = {}) {
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState<PDFPage[]>([]);
  const [translatedPages, setTranslatedPages] = useState<TranslatedPage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [showTranslation, setShowTranslation] = useState(false);
  const [translationProgress, setTranslationProgress] = useState(0);
  const [translationPhase, setTranslationPhase] = useState<string>('');
  const [selectedProvider, setSelectedProvider] = useState<AIProvider>('openai');
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
    const savedProvider = localStorage.getItem('ai-provider') as AIProvider | null;
    if (savedProvider) {
      setSelectedProvider(savedProvider);
    }
  }, []);

  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [translatedPDFBytes, setTranslatedPDFBytes] = useState<Uint8Array | null>(null);
  const [translatedPDFUrl, setTranslatedPDFUrl] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState<'text' | 'pdf'>('pdf');
  const [previewMode, setPreviewMode] = useState<'original' | 'translated'>('original');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const clonePDFBytes = useCallback((pdfBytes: Uint8Array) => Uint8Array.from(pdfBytes), []);

  const selectedProviderRef = useRef(selectedProvider);

  useEffect(() => {
    selectedProviderRef.current = selectedProvider;
  }, [selectedProvider]);

  useEffect(() => {
    return () => {
      if (translatedPDFUrl) {
        revokePDFBlobUrl(translatedPDFUrl);
      }
    };
  }, [translatedPDFUrl]);

  const handleProviderChange = useCallback((provider: AIProvider) => {
    setSelectedProvider(provider);
    localStorage.setItem('ai-provider', provider);
  }, []);

  const handleFileSelect = useCallback(async (selectedFile: File) => {
    if (!isValidPDF(selectedFile)) {
      const errorMsg = '请选择有效的 PDF 文件';
      setError(errorMsg);
      options.onError?.(errorMsg);
      return;
    }

    setFile(selectedFile);
    setError(null);
    setIsLoading(true);
    setPages([]);
    setTranslatedPages([]);
    setShowTranslation(false);
    setCurrentPage(0);
    setShowPreview('pdf');
    setPreviewMode('original');
    setTranslatedPDFBytes(null);
    if (translatedPDFUrl) {
      revokePDFBlobUrl(translatedPDFUrl);
      setTranslatedPDFUrl(null);
    }

    try {
      const extractedPages = await extractTextFromPDF(selectedFile);
      setPages(extractedPages);
      setTranslatedPages(extractedPages.map(p => ({ ...p, translatedText: '' })));
    } catch (err) {
      const errorMsg = `PDF 解析失败: ${err instanceof Error ? err.message : '未知错误'}`;
      setError(errorMsg);
      options.onError?.(errorMsg);
      console.error('PDF extraction error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [options, translatedPDFUrl]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile) {
      handleFileSelect(droppedFile);
    }
  }, [handleFileSelect]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
  }, []);

  const handleTranslate = useCallback(async () => {
    if (!file || pages.length === 0) return;

    setIsTranslating(true);
    setShowTranslation(true);
    setTranslationProgress(0);
    setTranslationPhase('准备中...');
    setError(null);
    setPreviewMode('translated');
    setTranslatedPDFBytes(null);
    if (translatedPDFUrl) {
      revokePDFBlobUrl(translatedPDFUrl);
      setTranslatedPDFUrl(null);
    }

    try {
      const result = await translateAndGeneratePDFHighFidelity(
        file,
        (phase, current, total) => {
          setTranslationPhase(phase);
          if (total > 0) {
            setTranslationProgress(Math.round((current / total) * 100));
          }
        }
      );

      const pdfBytes = clonePDFBytes(result.pdfBytes);
      setTranslatedPDFBytes(pdfBytes);
      const url = createPDFBlobUrl(pdfBytes);
      setTranslatedPDFUrl(url);

      const updatedTranslatedPages: TranslatedPage[] = pages.map((page, index) => ({
        ...page,
        translatedText: `[已翻译] 第 ${index + 1} 页内容已翻译并渲染到PDF中`,
      }));
      setTranslatedPages(updatedTranslatedPages);

      console.log('Translation statistics:', result.statistics);
    } catch (err) {
      const errorMsg = `翻译失败: ${err instanceof Error ? err.message : '未知错误'}`;
      setError(errorMsg);
      options.onError?.(errorMsg);
      console.error('Translation error:', err);
    } finally {
      setIsTranslating(false);
      setTranslationPhase('');
    }
  }, [clonePDFBytes, file, pages, options, translatedPDFUrl]);

  const handleExport = useCallback(() => {
    const content = translatedPages
      .map((page, index) => `--- 第 ${index + 1} 页 ---\n\n原文:\n${page.text}\n\n译文:\n${page.translatedText}\n`)
      .join('\n\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file ? `${file.name}_中文翻译.txt` : 'translation.txt';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [translatedPages, file]);

  const handleExportPDF = useCallback(() => {
    if (!translatedPDFBytes || !file) {
      setError('请先翻译PDF');
      return;
    }

    const outputName = file.name.replace('.pdf', '_中文翻译.pdf');
    downloadPDF(translatedPDFBytes, outputName);
  }, [translatedPDFBytes, file]);

  const handleNewFile = useCallback(() => {
    setFile(null);
    setPages([]);
    setTranslatedPages([]);
    setError(null);
    setCurrentPage(0);
    setShowTranslation(false);
    setTranslationProgress(0);
    setTranslatedPDFBytes(null);
    if (translatedPDFUrl) {
      revokePDFBlobUrl(translatedPDFUrl);
      setTranslatedPDFUrl(null);
    }
    setShowPreview('pdf');
    setPreviewMode('original');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [translatedPDFUrl]);

  const handlePageChange = useCallback((newPage: number) => {
    setCurrentPage(newPage);
  }, []);

  return {
    file,
    pages,
    translatedPages,
    isLoading,
    isTranslating,
    error,
    currentPage,
    showTranslation,
    translationProgress,
    translationPhase,
    selectedProvider,
    isMounted,
    isGeneratingPDF,
    translatedPDFBytes,
    translatedPDFUrl,
    showPreview,
    previewMode,
    fileInputRef,
    setError,
    setShowSettings: () => {},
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
  };
}
