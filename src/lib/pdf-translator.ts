import * as pdfjsLib from 'pdfjs-dist';
import { PDFDocument, rgb, StandardFonts, type PDFFont } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type { TextBlock, ParsedPDF, TextMapping, FontAdjustment } from './pdf/types';
import { TRANSLATION_CONSTRAINTS } from './pdf/types';
import { parsePDF } from './pdf/parser';
import { preprocessTextBlocks, type TranslationStrategy, type RiskAssessment } from './utils/text-preprocessor';
import { buildTranslationPrompt, validateTranslationOutput, cleanTranslationOutput } from './utils/translation-optimizer';
import { calculateFontAdjustment, semanticTextWrap, measureTextWidth } from './utils/adaptive-layout';
import { translateBatch, type BlockTranslationResult } from './translation/client';

pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

export interface TextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize?: number;
}

export interface PDFPage {
  pageNumber: number;
  text: string;
  width: number;
  height: number;
  textItems?: TextItem[];
}

export interface TranslatedPDFResult {
  pdfBytes: Uint8Array;
  pageCount: number;
  statistics?: {
    totalBlocks: number;
    translatedBlocks: number;
    overflowCount: number;
  };
}

let cachedChineseFont: Uint8Array | null = null;

function clonePDFBytes(pdfBytes: Uint8Array): Uint8Array {
  return Uint8Array.from(pdfBytes);
}

async function fetchChineseFont(): Promise<Uint8Array> {
  if (cachedChineseFont) {
    return cachedChineseFont;
  }

  const fontUrls = [
    'https://cdn.jsdelivr.net/npm/@fontsource/noto-sans-sc@5.0.3/files/noto-sans-sc-chinese-simplified-400-normal.woff2',
    'https://fonts.gstatic.com/s/notosanssc/v36/k3kCo84MPvpLmixcA63oeALhLOCT-8kKpA.woff2',
  ];

  for (const url of fontUrls) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        cachedChineseFont = new Uint8Array(await response.arrayBuffer());
        return cachedChineseFont;
      }
    } catch {
      console.warn(`Failed to fetch Chinese font from: ${url}`);
    }
  }

  throw new Error('Could not fetch Chinese font from any source');
}

export async function extractTextWithPositions(file: File): Promise<PDFPage[]> {
  const arrayBuffer = await file.arrayBuffer();
  const clonedArrayBuffer = arrayBuffer.slice(0);
  const pdfData = new Uint8Array(clonedArrayBuffer);
  const pdf = await pdfjsLib.getDocument({ data: pdfData }).promise;

  const pages: PDFPage[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const viewport = page.getViewport({ scale: 1.0 });

    const textItems: TextItem[] = [];
    let fullText = '';

    for (const item of textContent.items) {
      if ('str' in item && item.str) {
        const tx = item.transform[4];
        const ty = item.transform[5];

        textItems.push({
          text: item.str,
          x: tx,
          y: ty,
          width: item.width || item.str.length * 5,
          height: item.height || 10,
        });

        fullText += item.str + ' ';
      }
    }

    pages.push({
      pageNumber: i,
      text: fullText.trim(),
      width: viewport.width,
      height: viewport.height,
      textItems,
    });
  }

  return pages;
}

async function loadFont(pdfDoc: PDFDocument): Promise<PDFFont> {
  pdfDoc.registerFontkit(fontkit);

  try {
    const fontBytes = await fetchChineseFont();
    return await pdfDoc.embedFont(fontBytes);
  } catch {
    console.warn('Failed to load Chinese font, using Helvetica as fallback');
    return await pdfDoc.embedFont(StandardFonts.Helvetica);
  }
}

function drawWhiteRectangle(
  page: any,
  x: number,
  y: number,
  width: number,
  height: number,
  pageHeight: number
): void {
  const pdfY = pageHeight - y;

  page.drawRectangle({
    x,
    y: pdfY - height,
    width,
    height,
    color: rgb(1, 1, 1),
    opacity: 1,
  });
}

function drawTranslatedText(
  page: any,
  block: TextBlock,
  translatedText: string,
  font: PDFFont,
  adjustment: FontAdjustment,
  pageHeight: number
): void {
  const lines = semanticTextWrap(translatedText, block.width, font, adjustment.adjustedFontSize);

  let currentY = block.y;
  const lineHeight = adjustment.adjustedLineHeight;

  for (const line of lines) {
    if (currentY > block.y + block.height) {
      break;
    }

    const pdfY = pageHeight - currentY;

    let xOffset = block.x;
    if (block.style.textAlign === 'center') {
      const textWidth = measureTextWidth(line, font, adjustment.adjustedFontSize);
      xOffset = block.x + (block.width - textWidth) / 2;
    } else if (block.style.textAlign === 'right') {
      const textWidth = measureTextWidth(line, font, adjustment.adjustedFontSize);
      xOffset = block.x + block.width - textWidth;
    }

    page.drawText(line, {
      x: xOffset,
      y: pdfY,
      size: adjustment.adjustedFontSize,
      font,
      color: rgb(
        block.style.fontColor.r,
        block.style.fontColor.g,
        block.style.fontColor.b
      ),
    });

    currentY += lineHeight;
  }
}

export async function translateAndGeneratePDF(
  file: File,
  translatedPages: string[],
  onProgress?: (page: number, total: number) => void,
  translateFn?: (text: string, options: {
    sourceLang: string;
    targetLang: string;
    provider: string;
    strategy?: TranslationStrategy;
    maxOutputLength?: number;
  }) => Promise<string>
): Promise<TranslatedPDFResult> {
  const originalArrayBuffer = await file.arrayBuffer();
  const originalBuffer = new Uint8Array(originalArrayBuffer);

  const parseBuffer = originalBuffer.slice();
  const parsed = await parsePDF(parseBuffer, undefined, 'auto', 'zh');

  const pdfDoc = await PDFDocument.load(originalBuffer);
  const font = await loadFont(pdfDoc);
  const pages = pdfDoc.getPages();

  let totalBlocks = 0;
  let translatedBlocks = 0;
  let overflowCount = 0;

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const pageHeight = page.getHeight();
    const parsedPage = parsed.pages[i];

    if (!parsedPage || parsedPage.textBlocks.length === 0) {
      if (onProgress) {
        onProgress(i + 1, pages.length);
      }
      continue;
    }

    const preprocessResult = preprocessTextBlocks(parsedPage.textBlocks, {
      sourceLang: 'auto',
      targetLang: 'zh',
    });

    const blocksToTranslate = preprocessResult.blocks;
    totalBlocks += blocksToTranslate.length;

    const blockTranslations = new Map<string, string>();

    if (blocksToTranslate.length > 0) {
      const batchSize = 10;
      for (let j = 0; j < blocksToTranslate.length; j += batchSize) {
        const batch = blocksToTranslate.slice(j, j + batchSize);

        const blockRequests = batch.map((block) => ({
          id: block.id,
          text: block.text,
        }));

        try {
          const batchResult = await translateBatch(blockRequests, {
            sourceLang: 'auto',
            targetLang: 'zh',
            provider: 'openai',
          });

          for (const result of batchResult.results) {
            if (result.success) {
              const cleaned = cleanTranslationOutput(result.translatedText);
              blockTranslations.set(result.id, cleaned);
              translatedBlocks++;
            } else {
              blockTranslations.set(result.id, result.originalText);
            }
          }
        } catch (error) {
          console.error('Batch translation failed:', error);
          for (const block of batch) {
            blockTranslations.set(block.id, block.text);
          }
        }
      }
    }

    for (const block of blocksToTranslate) {
      const translatedText = blockTranslations.get(block.id) || block.text;

      const adjustment = calculateFontAdjustment(block, translatedText, font);

      drawWhiteRectangle(page, block.x, block.y, block.width, block.height, pageHeight);

      drawTranslatedText(page, block, translatedText, font, adjustment, pageHeight);
    }

    if (onProgress) {
      onProgress(i + 1, pages.length);
    }
  }

  const pdfBytes = clonePDFBytes(await pdfDoc.save());

  return {
    pdfBytes,
    pageCount: pages.length,
    statistics: {
      totalBlocks,
      translatedBlocks,
      overflowCount,
    },
  };
}

export async function translateAndGeneratePDFHighFidelity(
  file: File,
  onProgress?: (phase: string, current: number, total: number) => void,
  translateFn?: (text: string, options: {
    sourceLang: string;
    targetLang: string;
    provider: string;
    strategy?: TranslationStrategy;
    maxOutputLength?: number;
  }) => Promise<string>
): Promise<TranslatedPDFResult> {
  const originalArrayBuffer = await file.arrayBuffer();
  const originalBuffer = new Uint8Array(originalArrayBuffer);

  onProgress?.('parsing', 0, 100);

  const parseBuffer = originalBuffer.slice();
  const parsed = await parsePDF(
    parseBuffer,
    (current, total) => onProgress?.('parsing', current, total),
    'auto',
    'zh'
  );

  onProgress?.('parsing', 100, 100);

  const pdfDoc = await PDFDocument.load(originalBuffer);
  const font = await loadFont(pdfDoc);
  const pages = pdfDoc.getPages();

  let totalBlocks = 0;
  let translatedBlocks = 0;
  let overflowCount = 0;

  onProgress?.('preprocessing', 0, parsed.pages.length);

  const allBlocks: TextBlock[] = [];
  const pageBlockMap = new Map<number, TextBlock[]>();

  for (let i = 0; i < parsed.pages.length; i++) {
    const page = parsed.pages[i];
    const preprocessResult = preprocessTextBlocks(page.textBlocks, {
      sourceLang: 'auto',
      targetLang: 'zh',
    });

    allBlocks.push(...preprocessResult.blocks);
    pageBlockMap.set(i, preprocessResult.blocks);

    onProgress?.('preprocessing', i + 1, parsed.pages.length);
  }

  totalBlocks = allBlocks.length;

  onProgress?.('translating', 0, totalBlocks);

  const blockTranslations = new Map<string, string>();
  const batchSize = 10;
  let translatedCount = 0;

  for (let i = 0; i < allBlocks.length; i += batchSize) {
    const batch = allBlocks.slice(i, i + batchSize);

    const blockRequests = batch.map((block) => ({
      id: block.id,
      text: block.text,
    }));

    try {
      const batchResult = await translateBatch(blockRequests, {
        sourceLang: 'auto',
        targetLang: 'zh',
        provider: 'openai',
      });

      for (const result of batchResult.results) {
        if (result.success) {
          const cleaned = cleanTranslationOutput(result.translatedText);
          blockTranslations.set(result.id, cleaned);
          translatedBlocks++;
        } else {
          blockTranslations.set(result.id, result.originalText);
        }
      }
    } catch (error) {
      console.error('Batch translation failed:', error);
      for (const block of batch) {
        blockTranslations.set(block.id, block.text);
      }
    }

    translatedCount += batch.length;
    onProgress?.('translating', translatedCount, totalBlocks);
  }

  onProgress?.('rendering', 0, pages.length);

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const pageHeight = page.getHeight();
    const blocks = pageBlockMap.get(i) || [];

    for (const block of blocks) {
      const translatedText = blockTranslations.get(block.id) || block.text;

      const adjustment = calculateFontAdjustment(block, translatedText, font);

      drawWhiteRectangle(page, block.x, block.y, block.width, block.height, pageHeight);

      drawTranslatedText(page, block, translatedText, font, adjustment, pageHeight);
    }

    onProgress?.('rendering', i + 1, pages.length);
  }

  const pdfBytes = clonePDFBytes(await pdfDoc.save());

  return {
    pdfBytes,
    pageCount: pages.length,
    statistics: {
      totalBlocks,
      translatedBlocks,
      overflowCount,
    },
  };
}

export function downloadPDF(pdfBytes: Uint8Array, filename: string): void {
  const copy = clonePDFBytes(pdfBytes);
  const blob = new Blob([copy], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function extractTextFromPDF(file: File): Promise<PDFPage[]> {
  const pages = await extractTextWithPositions(file);
  return pages.map((p) => ({
    pageNumber: p.pageNumber,
    text: p.text,
    width: p.width,
    height: p.height,
  }));
}

export function isValidPDF(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

export function createPDFBlobUrl(pdfBytes: Uint8Array): string {
  const copy = clonePDFBytes(pdfBytes);
  const blob = new Blob([copy], { type: 'application/pdf' });
  return URL.createObjectURL(blob);
}

export function revokePDFBlobUrl(url: string): void {
  URL.revokeObjectURL(url);
}
