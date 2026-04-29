import type { AIProvider } from './ai-providers/types';

interface TranslationResult {
  translatedText: string;
  sourceLang: string;
  targetLang: string;
  provider?: AIProvider;
  model?: string;
}

interface TranslateOptions {
  sourceLang?: string;
  targetLang?: string;
  provider?: AIProvider;
  model?: string;
}

export async function translateText(
  text: string,
  options: TranslateOptions = {}
): Promise<TranslationResult> {
  const { sourceLang = 'auto', targetLang = 'zh', provider = 'openai', model } = options;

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
    throw new Error(error.error || `Translation failed: ${response.statusText}`);
  }

  return response.json();
}

export async function translateBatch(
  texts: string[],
  options: TranslateOptions = {}
): Promise<TranslationResult[]> {
  const results: TranslationResult[] = [];

  for (const text of texts) {
    if (text.trim()) {
      try {
        const result = await translateText(text, options);
        results.push(result);
      } catch (error) {
        console.error('Batch translation error:', error);
        results.push({
          translatedText: `[翻译失败] ${text}`,
          sourceLang: 'unknown',
          targetLang: options.targetLang || 'zh'
        });
      }
    } else {
      results.push({
        translatedText: '',
        sourceLang: 'unknown',
        targetLang: options.targetLang || 'zh'
      });
    }
  }

  return results;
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