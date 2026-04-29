import type { AIProvider } from '@/lib/ai-providers/types';

export interface TranslationResult {
  translatedText: string;
  sourceLang: string;
  targetLang: string;
  provider?: AIProvider;
  model?: string;
}

export interface TranslateOptions {
  sourceLang?: string;
  targetLang?: string;
  provider?: AIProvider;
  model?: string;
}

export interface BlockTranslationRequest {
  id: string;
  text: string;
}

export interface BlockTranslationResult {
  id: string;
  originalText: string;
  translatedText: string;
  success: boolean;
  error?: string;
}

export interface BatchTranslationResult {
  results: BlockTranslationResult[];
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

export async function translateText(
  text: string,
  options: TranslateOptions = {}
): Promise<TranslationResult> {
  const { sourceLang = 'auto', targetLang = 'zh', provider, model } = options;

  const response = await fetch('/api/translate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text,
      sourceLang,
      targetLang,
      provider,
      model,
    }),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || error.details || `Translation failed: ${response.statusText}`);
  }

  return response.json();
}

export async function translateBatch(
  blocks: BlockTranslationRequest[],
  options: TranslateOptions = {}
): Promise<BatchTranslationResult> {
  const { sourceLang = 'auto', targetLang = 'zh' } = options;

  const results: BlockTranslationResult[] = [];
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;

  for (const block of blocks) {
    try {
      const result = await translateText(block.text, options);
      
      results.push({
        id: block.id,
        originalText: block.text,
        translatedText: result.translatedText,
        success: true,
      });
    } catch (error) {
      console.error(`Translation failed for block ${block.id}:`, error);
      
      results.push({
        id: block.id,
        originalText: block.text,
        translatedText: block.text,
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  return {
    results,
    usage: {
      promptTokens: totalPromptTokens,
      completionTokens: totalCompletionTokens,
      totalTokens: totalPromptTokens + totalCompletionTokens,
    },
  };
}

export function splitTextIntoChunks(text: string, maxChars: number = 3000): string[] {
  if (text.length <= maxChars) {
    return [text];
  }

  const chunks: string[] = [];
  const sentences = text.match(/[^.!?。！？]+[.!?。！？]+/g) || [text];

  let currentChunk = '';

  for (const sentence of sentences) {
    if ((currentChunk + sentence).length <= maxChars) {
      currentChunk += sentence;
    } else {
      if (currentChunk) {
        chunks.push(currentChunk);
      }
      currentChunk = sentence;
    }
  }

  if (currentChunk) {
    chunks.push(currentChunk);
  }

  return chunks;
}

export async function translateWithRetry(
  text: string,
  options: TranslateOptions = {},
  maxRetries: number = 3
): Promise<TranslationResult> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await translateText(text, options);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (attempt < maxRetries - 1) {
        const delay = Math.pow(2, attempt) * 1000;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  throw lastError || new Error('Translation failed after retries');
}
