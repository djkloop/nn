import type { TextBlock, FontAdjustment } from '@/lib/pdf/types';
import { TRANSLATION_CONSTRAINTS } from '@/lib/pdf/types';
import type { PDFFont } from 'pdf-lib';

export interface ContainerConstraints {
  maxWidth: number;
  maxHeight: number;
  originalFontSize: number;
  originalLineHeight: number;
  originalCharSpacing: number;
  minFontSize: number;
  minLineHeight: number;
  minCharSpacing: number;
}

export interface AdjustmentResult {
  fontSize: number;
  lineHeight: number;
  charSpacing: number;
  wordSpacing: number;
  lines: string[];
  totalHeight: number;
  overflow: boolean;
  strategy: 'none' | 'spacing' | 'line-height' | 'font-size' | 'combined';
  compressionLevel: number;
}

export interface AdaptiveAdjustmentOptions {
  enableSemanticWrap: boolean;
  enableCharSpacing: boolean;
  enableLineHeight: boolean;
  enableFontSize: boolean;
  preserveReadability: boolean;
  maxCompressionLevel: number;
}

const DEFAULT_OPTIONS: AdaptiveAdjustmentOptions = {
  enableSemanticWrap: true,
  enableCharSpacing: true,
  enableLineHeight: true,
  enableFontSize: true,
  preserveReadability: true,
  maxCompressionLevel: 5,
};

export function measureTextWidth(
  text: string,
  font: PDFFont,
  fontSize: number
): number {
  try {
    return font.widthOfTextAtSize(text, fontSize);
  } catch {
    return text.length * fontSize * 0.5;
  }
}

export function semanticTextWrap(
  text: string,
  maxWidth: number,
  font: PDFFont,
  fontSize: number
): string[] {
  const lines: string[] = [];
  const paragraphs = text.split(/\n+/);

  for (const paragraph of paragraphs) {
    if (paragraph.trim().length === 0) continue;

    const sentences = paragraph.split(/([。！？.!?]+)/);

    let currentLine = '';

    for (let i = 0; i < sentences.length; i++) {
      const segment = sentences[i];

      if (!segment) continue;

      const testLine = currentLine + segment;
      const testWidth = measureTextWidth(testLine, font, fontSize);

      if (testWidth <= maxWidth) {
        currentLine = testLine;
      } else {
        if (currentLine.length > 0) {
          lines.push(currentLine);
          currentLine = '';
        }

        if (measureTextWidth(segment, font, fontSize) > maxWidth) {
          const subLines = breakLongSegment(segment, maxWidth, font, fontSize);
          lines.push(...subLines.slice(0, -1));
          currentLine = subLines[subLines.length - 1] || '';
        } else {
          currentLine = segment;
        }
      }
    }

    if (currentLine.length > 0) {
      lines.push(currentLine);
    }
  }

  return lines.length > 0 ? lines : [''];
}

function breakLongSegment(
  text: string,
  maxWidth: number,
  font: PDFFont,
  fontSize: number
): string[] {
  const lines: string[] = [];
  let currentLine = '';

  const breakPoints = findBreakPoints(text);

  let lastIndex = 0;
  for (const breakPoint of breakPoints) {
    const segment = text.slice(lastIndex, breakPoint);
    const testLine = currentLine + segment;
    const testWidth = measureTextWidth(testLine, font, fontSize);

    if (testWidth <= maxWidth) {
      currentLine = testLine;
    } else {
      if (currentLine.length > 0) {
        lines.push(currentLine);
      }
      currentLine = segment;
    }

    lastIndex = breakPoint;
  }

  const remaining = text.slice(lastIndex);
  if (remaining.length > 0) {
    const testWidth = measureTextWidth(currentLine + remaining, font, fontSize);
    if (testWidth <= maxWidth) {
      currentLine += remaining;
    } else {
      if (currentLine.length > 0) {
        lines.push(currentLine);
      }
      currentLine = remaining;
    }
  }

  if (currentLine.length > 0) {
    lines.push(currentLine);
  }

  return lines.length > 0 ? lines : [text];
}

function findBreakPoints(text: string): number[] {
  const breakPoints: number[] = [];

  const breakChars = [' ', '　', ',', '，', ';', '；', ':', '：', '、'];

  for (let i = 0; i < text.length; i++) {
    if (breakChars.includes(text[i])) {
      breakPoints.push(i + 1);
    }
  }

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (isCJKCharacter(char) && nextChar && isCJKCharacter(nextChar)) {
      if (i % 3 === 0) {
        breakPoints.push(i + 1);
      }
    }
  }

  return [...new Set(breakPoints)].sort((a, b) => a - b);
}

function isCJKCharacter(char: string): boolean {
  const code = char.charCodeAt(0);
  return (
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0x20000 && code <= 0x2a6df) ||
    (code >= 0x2a700 && code <= 0x2b73f) ||
    (code >= 0x2b740 && code <= 0x2b81f) ||
    (code >= 0x2b820 && code <= 0x2ceaf) ||
    (code >= 0x3040 && code <= 0x309f) ||
    (code >= 0x30a0 && code <= 0x30ff) ||
    (code >= 0xac00 && code <= 0xd7af)
  );
}

export function applyLevel1_SemanticWrap(
  text: string,
  constraints: ContainerConstraints,
  font: PDFFont
): AdjustmentResult {
  const lines = semanticTextWrap(text, constraints.maxWidth, font, constraints.originalFontSize);
  const totalHeight = lines.length * constraints.originalLineHeight;

  return {
    fontSize: constraints.originalFontSize,
    lineHeight: constraints.originalLineHeight,
    charSpacing: constraints.originalCharSpacing,
    wordSpacing: 0,
    lines,
    totalHeight,
    overflow: totalHeight > constraints.maxHeight,
    strategy: 'none',
    compressionLevel: 0,
  };
}

export function applyLevel2_CharSpacing(
  text: string,
  constraints: ContainerConstraints,
  font: PDFFont,
  targetCompression: number = 0.9
): AdjustmentResult {
  let adjustedCharSpacing = constraints.originalCharSpacing;
  let adjustedFontSize = constraints.originalFontSize;

  const compressionSteps = [-0.2, -0.4, -0.6, -0.8, -1.0, -1.5, -2.0];
  let bestResult: AdjustmentResult | null = null;

  for (const spacing of compressionSteps) {
    adjustedCharSpacing = spacing;

    const lines = semanticTextWrap(text, constraints.maxWidth, font, adjustedFontSize);
    const totalHeight = lines.length * constraints.originalLineHeight;

    const result: AdjustmentResult = {
      fontSize: adjustedFontSize,
      lineHeight: constraints.originalLineHeight,
      charSpacing: adjustedCharSpacing,
      wordSpacing: 0,
      lines,
      totalHeight,
      overflow: totalHeight > constraints.maxHeight,
      strategy: 'spacing',
      compressionLevel: Math.abs(spacing),
    };

    if (!result.overflow) {
      return result;
    }

    if (!bestResult || result.totalHeight < bestResult.totalHeight) {
      bestResult = result;
    }
  }

  return bestResult || applyLevel1_SemanticWrap(text, constraints, font);
}

export function applyLevel3_LineHeight(
  text: string,
  constraints: ContainerConstraints,
  font: PDFFont
): AdjustmentResult {
  const spacingResult = applyLevel2_CharSpacing(text, constraints, font);

  if (!spacingResult.overflow) {
    return spacingResult;
  }

  const lineHeightSteps = [1.3, 1.2, 1.15, 1.1, 1.05, 1.0];
  let bestResult: AdjustmentResult | null = spacingResult;

  for (const ratio of lineHeightSteps) {
    const adjustedLineHeight = constraints.originalFontSize * ratio;
    const totalHeight = spacingResult.lines.length * adjustedLineHeight;

    const result: AdjustmentResult = {
      ...spacingResult,
      lineHeight: adjustedLineHeight,
      totalHeight,
      overflow: totalHeight > constraints.maxHeight,
      strategy: 'line-height',
      compressionLevel: spacingResult.compressionLevel + (1.4 - ratio) * 10,
    };

    if (!result.overflow) {
      return result;
    }

    if (result.totalHeight < bestResult.totalHeight) {
      bestResult = result;
    }
  }

  return bestResult;
}

export function applyLevel4_FontSize(
  text: string,
  constraints: ContainerConstraints,
  font: PDFFont
): AdjustmentResult {
  const lineHeightResult = applyLevel3_LineHeight(text, constraints, font);

  if (!lineHeightResult.overflow) {
    return lineHeightResult;
  }

  const fontSizeSteps = [0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6];
  let bestResult: AdjustmentResult | null = lineHeightResult;

  for (const ratio of fontSizeSteps) {
    const adjustedFontSize = constraints.originalFontSize * ratio;

    if (adjustedFontSize < constraints.minFontSize) {
      break;
    }

    const adjustedLineHeight = adjustedFontSize * (lineHeightResult.lineHeight / lineHeightResult.fontSize);
    const lines = semanticTextWrap(text, constraints.maxWidth, font, adjustedFontSize);
    const totalHeight = lines.length * adjustedLineHeight;

    const result: AdjustmentResult = {
      fontSize: adjustedFontSize,
      lineHeight: adjustedLineHeight,
      charSpacing: lineHeightResult.charSpacing,
      wordSpacing: 0,
      lines,
      totalHeight,
      overflow: totalHeight > constraints.maxHeight,
      strategy: 'font-size',
      compressionLevel: lineHeightResult.compressionLevel + (1 - ratio) * 20,
    };

    if (!result.overflow) {
      return result;
    }

    if (result.totalHeight < bestResult.totalHeight) {
      bestResult = result;
    }
  }

  return bestResult;
}

export function applyCombinedStrategy(
  text: string,
  constraints: ContainerConstraints,
  font: PDFFont,
  options: Partial<AdaptiveAdjustmentOptions> = {}
): AdjustmentResult {
  const opts: AdaptiveAdjustmentOptions = { ...DEFAULT_OPTIONS, ...options };

  if (opts.enableSemanticWrap) {
    const result = applyLevel1_SemanticWrap(text, constraints, font);
    if (!result.overflow) return result;
  }

  if (opts.enableCharSpacing) {
    const result = applyLevel2_CharSpacing(text, constraints, font);
    if (!result.overflow) return result;
  }

  if (opts.enableLineHeight) {
    const result = applyLevel3_LineHeight(text, constraints, font);
    if (!result.overflow) return result;
  }

  if (opts.enableFontSize) {
    const result = applyLevel4_FontSize(text, constraints, font);
    if (!result.overflow) return result;
    return result;
  }

  return applyLevel1_SemanticWrap(text, constraints, font);
}

export function calculateContainerConstraints(
  block: TextBlock
): ContainerConstraints {
  return {
    maxWidth: block.width,
    maxHeight: block.height,
    originalFontSize: block.style.fontSize,
    originalLineHeight: block.style.lineHeight,
    originalCharSpacing: block.style.charSpacing,
    minFontSize: TRANSLATION_CONSTRAINTS.MIN_FONT_SIZE,
    minLineHeight: block.style.fontSize * TRANSLATION_CONSTRAINTS.MIN_LINE_HEIGHT_RATIO,
    minCharSpacing: TRANSLATION_CONSTRAINTS.MIN_CHAR_SPACING,
  };
}

export function calculateFontAdjustment(
  originalBlock: TextBlock,
  translatedText: string,
  font: PDFFont,
  options: Partial<AdaptiveAdjustmentOptions> = {}
): FontAdjustment {
  const constraints = calculateContainerConstraints(originalBlock);
  const result = applyCombinedStrategy(translatedText, constraints, font, options);

  return {
    adjustedFontSize: result.fontSize,
    adjustedCharSpacing: result.charSpacing,
    adjustedLineHeight: result.lineHeight,
    adjustedWordSpacing: result.wordSpacing,
    strategy: result.strategy,
    compressionLevel: result.compressionLevel,
  };
}

export function detectOverflow(
  text: string,
  block: TextBlock,
  font: PDFFont,
  fontSize: number,
  lineHeight: number
): {
  horizontalOverflow: number;
  verticalOverflow: number;
  totalOverflow: number;
  isOverflowing: boolean;
} {
  const lines = semanticTextWrap(text, block.width, font, fontSize);

  let maxLineWidth = 0;
  for (const line of lines) {
    const lineWidth = measureTextWidth(line, font, fontSize);
    maxLineWidth = Math.max(maxLineWidth, lineWidth);
  }

  const totalHeight = lines.length * lineHeight;

  const horizontalOverflow = Math.max(0, maxLineWidth - block.width);
  const verticalOverflow = Math.max(0, totalHeight - block.height);

  return {
    horizontalOverflow,
    verticalOverflow,
    totalOverflow: horizontalOverflow + verticalOverflow,
    isOverflowing: horizontalOverflow > 0 || verticalOverflow > 0,
  };
}

export function getAdjustmentForRiskLevel(
  block: TextBlock,
  translatedText: string,
  font: PDFFont
): FontAdjustment {
  const constraints = calculateContainerConstraints(block);

  let options: Partial<AdaptiveAdjustmentOptions> = {
    ...DEFAULT_OPTIONS,
  };

  switch (block.containerRisk) {
    case 'narrow':
      options.maxCompressionLevel = 4;
      break;
    case 'table-cell':
      options.maxCompressionLevel = 5;
      options.preserveReadability = false;
      break;
    case 'small-font':
      options.maxCompressionLevel = 3;
      break;
    case 'sidebar':
      options.maxCompressionLevel = 3;
      break;
    default:
      options.maxCompressionLevel = 2;
  }

  return calculateFontAdjustment(block, translatedText, font, options);
}
