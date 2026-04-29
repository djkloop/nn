'use client';

import { Upload, Sparkles } from 'lucide-react';

interface FileUploaderProps {
  inputRef: React.RefObject<HTMLInputElement | null>;
  onFileSelect: (file: File) => void;
  onDrop: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
}

export default function FileUploader({
  inputRef,
  onFileSelect,
  onDrop,
  onDragOver,
}: FileUploaderProps) {
  return (
    <div
      onDrop={onDrop}
      onDragOver={onDragOver}
      className="flex min-h-[calc(100vh-12rem)] flex-col items-center justify-center rounded-3xl border-2 border-dashed border-zinc-300 bg-white transition-all hover:border-amber-400 hover:shadow-lg hover:shadow-amber-500/10 dark:border-zinc-800 dark:bg-zinc-900/50 dark:hover:border-amber-500/50"
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf"
        onChange={(e) => e.target.files?.[0] && onFileSelect(e.target.files[0])}
        className="hidden"
        id="pdf-input"
      />
      <label htmlFor="pdf-input" className="cursor-pointer">
        <div className="flex flex-col items-center gap-6 p-16">
          <div className="flex h-28 w-28 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50 shadow-inner dark:from-amber-950/30 dark:to-orange-950/30">
            <Upload className="h-12 w-12 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="text-center">
            <p className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
              拖拽 PDF 文件到这里
            </p>
            <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
              或者点击选择文件
            </p>
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-zinc-400">
            <Sparkles className="h-3 w-3 text-amber-500" />
            支持多语言 PDF 自动识别翻译
          </div>
        </div>
      </label>
    </div>
  );
}
