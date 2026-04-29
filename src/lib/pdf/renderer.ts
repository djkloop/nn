import { PDFDocument, rgb, type PDFPage, type PDFFont } from 'pdf-lib';
import type { TextMapping, TextBlock, FontAdjustment } from '@/lib/pdf/types';
import {
  wrapTextToLines,
  calculateXOffset,
  loadBestAvailableFont,
  type FontLoadResult,
} from '@/lib/utils/font-loader';
import {
  semanticTextWrap,
  measureTextWidth,
  applyCombinedStrategy,
  calculateContainerConstraints,
  detectOverflow,
} from '@/lib/utils/adaptive-layout';
import { TRANSLATION_CONSTRAINTS } from '@/lib/pdf/types';

export interface RenderProgress {
  currentPage: number;
  totalPages: number;
  blocksProcessed: number;
  totalBlocks: number;
  overflowDetected: number;
  retryCount: number;
}

export interface RenderCallbacks {
  onProgress?: (progress: RenderProgress) => void;
  onOverflowDetected?: (blockId: string, overflow: {
    horizontal: number;
    vertical: number;
  }) => void;
  onRetry?: (blockId: string, attempt: number) => void;
}

export interface RenderContext {
  pdfDoc: PDFDocument;
  page: PDFPage;
  font: PDFFont;
  pageIndex: number;
  pageHeight: number;
  pageWidth: number;
}

function drawWhiteRectangle(
  page: PDFPage,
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
  context: RenderContext,
  mapping: TextMapping
): {
  success: boolean;
  overflow: { horizontal: number; vertical: number };
} {
  const { page, font, pageHeight } = context;
  const block = mapping.originalBlock;
  const translatedText = mapping.translatedText;
  const adjustment = mapping.adjustment;

  const constraints = calculateContainerConstraints(block);
  const lines = semanticTextWrap(
    translatedText,
    constraints.maxWidth,
    font,
    adjustment.adjustedFontSize
  );

  let currentY = block.y;
  const lineHeight = adjustment.adjustedLineHeight;

  for (const line of lines) {
    const pdfY = pageHeight - currentY;

    if (currentY > block.y + block.height) {
      break;
    }

    const xOffset = calculateXOffset(
      block.x,
      block.width,
      line,
      font,
      adjustment.adjustedFontSize,
      block.style.textAlign
    );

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

  const overflow = detectOverflow(
    translatedText,
    block,
    font,
    adjustment.adjustedFontSize,
    lineHeight
  );

  return {
    success: !overflow.isOverflowing,
    overflow: {
      horizontal: overflow.horizontalOverflow,
      vertical: overflow.verticalOverflow,
    },
  };
}

function alignBaseline(
  lines: string[],
  block: TextBlock,
  font: PDFFont,
  fontSize: number
): number[] {
  const yPositions: number[] = [];
  const lineHeight = block.style.lineHeight;

  let currentY = block.y;

  for (let i = 0; i < lines.length; i++) {
    yPositions.push(currentY);
    currentY += lineHeight;
  }

  return yPositions;
}

function balanceLineDistribution(
  lines: string[],
  maxWidth: number,
  font: PDFFont,
  fontSize: number
): string[] {
  if (lines.length <= 1) return lines;

  const lineWidths = lines.map((line) => measureTextWidth(line, font, fontSize));
  const avgWidth = lineWidths.reduce((a, b) => a + b, 0) / lineWidths.length;

  const balanced: string[] = [];
  let currentLine = '';

  for (const line of lines) {
    const testLine = currentLine + (currentLine ? ' ' : '') + line;
    const testWidth = measureTextWidth(testLine, font, fontSize);

    if (testWidth <= maxWidth && testWidth < avgWidth * 1.2) {
      currentLine = testLine;
    } else {
      if (currentLine) {
        balanced.push(currentLine);
      }
      currentLine = line;
    }
  }

  if (currentLine) {
    balanced.push(currentLine);
  }

  return balanced.length > 0 ? balanced : lines;
}

function shrinkInternalPadding(
  block: TextBlock,
  adjustment: FontAdjustment
): { x: number; y: number; width: number; height: number } {
  const paddingReduction = Math.min(
    adjustment.compressionLevel * 0.5,
    2
  );

  return {
    x: block.x + paddingReduction,
    y: block.y + paddingReduction,
    width: block.width - paddingReduction * 2,
    height: block.height - paddingReduction * 2,
  };
}

export async function renderTranslatedPage(
  pdfDoc: PDFDocument,
  pageIndex: number,
  mappings: TextMapping[],
  fontLoadResult: FontLoadResult,
  callbacks?: RenderCallbacks
): Promise<{
  success: boolean;
  overflowCount: number;
  retryCount: number;
}> {
  const pages = pdfDoc.getPages();
  if (pageIndex < 0 || pageIndex >= pages.length) {
    throw new Error(`Invalid page index: ${pageIndex}`);
  }

  const page = pages[pageIndex];
  const font = fontLoadResult.font;
  const pageHeight = page.getHeight();
  const pageWidth = page.getWidth();

  const context: RenderContext = {
    pdfDoc,
    page,
    font,
    pageIndex,
    pageHeight,
    pageWidth,
  };

  let overflowCount = 0;
  let retryCount = 0;
  const totalBlocks = mappings.length;

  for (let i = 0; i < mappings.length; i++) {
    const mapping = mappings[i];
    const block = mapping.originalBlock;

    drawWhiteRectangle(page, block.x, block.y, block.width, block.height, pageHeight);

    const result = drawTranslatedText(context, mapping);

    if (!result.success) {
      overflowCount++;

      if (callbacks?.onOverflowDetected) {
        callbacks.onOverflowDetected(block.id, result.overflow);
      }

      if (mapping.retryCount < TRANSLATION_CONSTRAINTS.MAX_RETRY_COUNT) {
        retryCount++;

        if (callbacks?.onRetry) {
          callbacks.onRetry(block.id, mapping.retryCount + 1);
        }
      }
    }

    if (callbacks?.onProgress) {
      callbacks.onProgress({
        currentPage: pageIndex + 1,
        totalPages: pages.length,
        blocksProcessed: i + 1,
        totalBlocks,
        overflowDetected: overflowCount,
        retryCount,
      });
    }
  }

  return {
    success: overflowCount === 0,
    overflowCount,
    retryCount,
  };
}

export async function renderAllTranslatedPages(
  pdfDoc: PDFDocument,
  allMappings: Map<number, TextMapping[]>,
  callbacks?: RenderCallbacks
): Promise<{
  totalPages: number;
  totalBlocks: number;
  totalOverflow: number;
  totalRetries: number;
}> {
  const pages = pdfDoc.getPages();
  const totalPages = pages.length;
  let totalBlocks = 0;
  let totalOverflow = 0;
  let totalRetries = 0;

  for (const mappings of allMappings.values()) {
    totalBlocks += mappings.length;
  }

  let processedBlocks = 0;

  for (let pageIndex = 0; pageIndex < totalPages; pageIndex++) {
    const mappings = allMappings.get(pageIndex + 1) || [];

    if (mappings.length === 0) {
      if (callbacks?.onProgress) {
        callbacks.onProgress({
          currentPage: pageIndex + 1,
          totalPages,
          blocksProcessed: processedBlocks,
          totalBlocks,
          overflowDetected: totalOverflow,
          retryCount: totalRetries,
        });
      }
      continue;
    }

    const fontLoadResult = await loadBestAvailableFont(pdfDoc);

    const result = await renderTranslatedPage(pdfDoc, pageIndex, mappings, fontLoadResult, {
      onProgress: (progress) => {
        processedBlocks = progress.blocksProcessed;
        if (callbacks?.onProgress) {
          callbacks.onProgress({
            currentPage: pageIndex + 1,
            totalPages,
            blocksProcessed: processedBlocks,
            totalBlocks,
            overflowDetected: totalOverflow + progress.overflowDetected,
            retryCount: totalRetries + progress.retryCount,
          });
        }
      },
      onOverflowDetected: (blockId, overflow) => {
        if (callbacks?.onOverflowDetected) {
          callbacks.onOverflowDetected(blockId, overflow);
        }
      },
      onRetry: (blockId, attempt) => {
        if (callbacks?.onRetry) {
          callbacks.onRetry(blockId, attempt);
        }
      },
    });

    totalOverflow += result.overflowCount;
    totalRetries += result.retryCount;
  }

  return {
    totalPages,
    totalBlocks,
    totalOverflow,
    totalRetries,
  };
}

export interface TranslateAndRenderOptions {
  originalArrayBuffer: ArrayBuffer;
  allMappings: Map<number, TextMapping[]>;
  callbacks?: RenderCallbacks;
}

export async function translateAndRenderPDF(
  options: TranslateAndRenderOptions
): Promise<Uint8Array> {
  const { originalArrayBuffer, allMappings, callbacks } = options;

  const pdfDoc = await PDFDocument.load(originalArrayBuffer);

  await renderAllTranslatedPages(pdfDoc, allMappings, callbacks);

  const pdfBytes = await pdfDoc.save();
  return pdfBytes;
}

export function downloadPDFBytes(pdfBytes: Uint8Array, filename: string): void {
  const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function generateOutputFilename(originalFilename: string): string {
  const baseName = originalFilename.replace(/\.pdf$/i, '');
  return `${baseName}【翻译版】.pdf`;
}

export function renderWithOverflowHandling(
  context: RenderContext,
  mapping: TextMapping,
  maxRetries: number = 3
): {
  success: boolean;
  finalAdjustment: FontAdjustment;
  attempts: number;
} {
  let currentMapping = { ...mapping };
  let attempts = 0;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    attempts = attempt + 1;

    const block = currentMapping.originalBlock;
    drawWhiteRectangle(
      context.page,
      block.x,
      block.y,
      block.width,
      block.height,
      context.pageHeight
    );

    const result = drawTranslatedText(context, currentMapping);

    if (result.success) {
      return {
        success: true,
        finalAdjustment: currentMapping.adjustment,
        attempts,
      };
    }

    if (attempt < maxRetries) {
      const additionalCompression = (attempt + 1) * 0.1;
      currentMapping = {
        ...currentMapping,
        adjustment: {
          ...currentMapping.adjustment,
          adjustedFontSize: Math.max(
            TRANSLATION_CONSTRAINTS.MIN_FONT_SIZE,
            currentMapping.adjustment.adjustedFontSize * (1 - additionalCompression)
          ),
          adjustedCharSpacing: Math.max(
            TRANSLATION_CONSTRAINTS.MIN_CHAR_SPACING,
            currentMapping.adjustment.adjustedCharSpacing - 0.2
          ),
          adjustedLineHeight: currentMapping.adjustment.adjustedLineHeight * 0.95,
          compressionLevel: currentMapping.adjustment.compressionLevel + 1,
        },
      };
    }
  }

  return {
    success: false,
    finalAdjustment: currentMapping.adjustment,
    attempts,
  };
}
