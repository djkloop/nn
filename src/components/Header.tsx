'use client';

import { Languages, Bot, Settings, Download, FileDown, Loader2 } from 'lucide-react';
import type { AIProvider } from '@/lib/ai-providers/types';
import { PROVIDER_DISPLAY_NAMES } from '@/lib/ai-providers/types';

interface HeaderProps {
  selectedProvider: AIProvider;
  showSettings: boolean;
  setShowSettings: (show: boolean) => void;
  onProviderChange: (provider: AIProvider) => void;
  file: File | null;
  translatedPagesLength: number;
  somePagesNotTranslated: boolean;
  onNewFile: () => void;
  onExport: () => void;
  onExportPDF: () => void;
  isGeneratingPDF: boolean;
  isMounted?: boolean;
}

export default function Header({
  selectedProvider,
  showSettings,
  setShowSettings,
  onProviderChange,
  file,
  translatedPagesLength,
  somePagesNotTranslated,
  onNewFile,
  onExport,
  onExportPDF,
  isGeneratingPDF,
  isMounted = true,
}: HeaderProps) {
  const providers: AIProvider[] = ['openai', 'deepseek', 'minimax', 'zhipu'];

  return (
    <header className="sticky top-0 z-50 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md dark:border-zinc-800/80 dark:bg-zinc-950/90">
      <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-lg shadow-amber-500/25">
            <Languages className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Cyber Trans</h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">AI 文档翻译</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <button
              onClick={() => setShowSettings(!showSettings)}
              className="flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-sm font-medium transition-all hover:bg-zinc-100 dark:border-zinc-800 dark:hover:bg-zinc-900"
            >
              <Bot className="h-4 w-4" />
              <span className="hidden sm:inline">
                {isMounted ? PROVIDER_DISPLAY_NAMES[selectedProvider] : 'Loading...'}
              </span>
              <Settings className="h-3 w-3" />
            </button>

            {showSettings && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowSettings(false)} />
                <div className="absolute right-0 top-full z-50 mt-2 w-48 rounded-xl border border-zinc-200 bg-white py-2 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="px-3 py-2 text-xs font-medium text-zinc-500">选择 AI 模型</div>
                  {providers.map((provider) => (
                    <button
                      key={provider}
                      onClick={() => {
                        onProviderChange(provider);
                        setShowSettings(false);
                      }}
                      className={`flex w-full items-center gap-2 px-3 py-2 text-sm transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800 ${
                        selectedProvider === provider ? 'text-amber-600 dark:text-amber-400' : ''
                      }`}
                    >
                      <div className={`h-2 w-2 rounded-full ${
                        selectedProvider === provider ? 'bg-amber-500' : 'bg-zinc-300 dark:bg-zinc-600'
                      }`} />
                      {PROVIDER_DISPLAY_NAMES[provider]}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {file && (
            <>
              <button
                onClick={onNewFile}
                className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium transition-all hover:bg-zinc-100 dark:border-zinc-800 dark:hover:bg-zinc-900"
              >
                新文件
              </button>
              <button
                onClick={onExport}
                disabled={translatedPagesLength === 0 || somePagesNotTranslated}
                className="flex items-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium transition-all hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
              >
                <Download className="h-4 w-4" />
                TXT
              </button>
              <button
                onClick={onExportPDF}
                disabled={translatedPagesLength === 0 || isGeneratingPDF || somePagesNotTranslated}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-5 py-2 text-sm font-semibold text-white shadow-lg shadow-amber-500/20 transition-all hover:shadow-xl hover:shadow-amber-500/30 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-lg"
              >
                {isGeneratingPDF ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    生成中...
                  </>
                ) : (
                  <>
                    <FileDown className="h-4 w-4" />
                    导出 PDF
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
