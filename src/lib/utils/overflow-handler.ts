import type { TextBlock, FontAdjustment } from '@/lib/pdf/types';
import type { PDFFont } from 'pdf-lib';
import {
  measureTextWidth,
  semanticTextWrap,
  detectOverflow,
} from './adaptive-layout';
import { TRANSLATION_CONSTRAINTS } from '@/lib/pdf/types';

export interface OverflowDetectionResult {
  isOverflowing: boolean;
  horizontalOverflow: number;
  verticalOverflow: number;
  overflowPercentage: number;
  severity: 'none' | 'minor' | 'moderate' | 'severe' | 'critical';
  recommendedAction: 'accept' | 'adjust-spacing' | 'adjust-size' | 'retranslate' | 'truncate';
}

export interface RetryTranslationRequest {
  originalText: string;
  previousTranslation: string;
  overflowAmount: number;
  containerWidth: number;
  containerHeight: number;
  compressionTarget: number;
}

export interface FallbackResult {
  finalText: string;
  finalAdjustment: FontAdjustment;
  attempts: number;
  strategy: 'original' | 'compressed' | 'retranslated' | 'truncated';
  success: boolean;
}

export function detectOverflowSeverity(
  horizontalOverflow: number,
  verticalOverflow: number,
  containerWidth: number,
  containerHeight: number
): OverflowDetectionResult {
  const horizontalPercentage = horizontalOverflow / containerWidth;
  const verticalPercentage = verticalOverflow / containerHeight;
  const totalPercentage = (horizontalPercentage + verticalPercentage) / 2;

  let severity: 'none' | 'minor' | 'moderate' | 'severe' | 'critical' = 'none';
  let recommendedAction: 'accept' | 'adjust-spacing' | 'adjust-size' | 'retranslate' | 'truncate' = 'accept';

  if (horizontalOverflow <= 0 && verticalOverflow <= 0) {
    return {
      isOverflowing: false,
      horizontalOverflow: 0,
      verticalOverflow: 0,
      overflowPercentage: 0,
      severity: 'none',
      recommendedAction: 'accept',
    };
  }

  if (totalPercentage < 0.05) {
    severity = 'minor';
    recommendedAction = 'adjust-spacing';
  } else if (totalPercentage < 0.15) {
    severity = 'moderate';
    recommendedAction = 'adjust-size';
  } else if (totalPercentage < 0.30) {
    severity = 'severe';
    recommendedAction = 'retranslate';
  } else {
    severity = 'critical';
    recommendedAction = 'truncate';
  }

  return {
    isOverflowing: true,
    horizontalOverflow,
    verticalOverflow,
    overflowPercentage: totalPercentage,
    severity,
    recommendedAction,
  };
}

export function applySecondaryAdjustment(
  text: string,
  block: TextBlock,
  font: PDFFont,
  currentAdjustment: FontAdjustment,
  overflowResult: OverflowDetectionResult
): FontAdjustment {
  let newAdjustment = { ...currentAdjustment };

  switch (overflowResult.severity) {
    case 'minor':
      newAdjustment.adjustedCharSpacing = Math.max(
        TRANSLATION_CONSTRAINTS.MIN_CHAR_SPACING,
        newAdjustment.adjustedCharSpacing - 0.3
      );
      break;

    case 'moderate':
      newAdjustment.adjustedCharSpacing = Math.max(
        TRANSLATION_CONSTRAINTS.MIN_CHAR_SPACING,
        newAdjustment.adjustedCharSpacing - 0.5
      );
      newAdjustment.adjustedLineHeight *= 0.95;
      break;

    case 'severe':
      newAdjustment.adjustedFontSize *= 0.9;
      newAdjustment.adjustedCharSpacing = Math.max(
        TRANSLATION_CONSTRAINTS.MIN_CHAR_SPACING,
        newAdjustment.adjustedCharSpacing - 0.8
      );
      newAdjustment.adjustedLineHeight *= 0.9;
      newAdjustment.compressionLevel += 2;
      break;

    case 'critical':
      newAdjustment.adjustedFontSize *= 0.8;
      newAdjustment.adjustedCharSpacing = TRANSLATION_CONSTRAINTS.MIN_CHAR_SPACING;
      newAdjustment.adjustedLineHeight *= 0.85;
      newAdjustment.compressionLevel += 3;
      break;
  }

  newAdjustment.adjustedFontSize = Math.max(
    TRANSLATION_CONSTRAINTS.MIN_FONT_SIZE,
    newAdjustment.adjustedFontSize
  );

  return newAdjustment;
}

export function truncateTextToFit(
  text: string,
  maxWidth: number,
  maxHeight: number,
  font: PDFFont,
  fontSize: number,
  lineHeight: number
): string {
  const maxLines = Math.floor(maxHeight / lineHeight);
  const lines = semanticTextWrap(text, maxWidth, font, fontSize);

  if (lines.length <= maxLines) {
    return text;
  }

  const truncatedLines = lines.slice(0, maxLines);
  const lastLine = truncatedLines[maxLines - 1];

  const ellipsis = '...';
  let truncatedLastLine = lastLine;

  while (
    measureTextWidth(truncatedLastLine + ellipsis, font, fontSize) > maxWidth &&
    truncatedLastLine.length > 0
  ) {
    truncatedLastLine = truncatedLastLine.slice(0, -1);
  }

  truncatedLines[maxLines - 1] = truncatedLastLine + ellipsis;

  return truncatedLines.join('');
}

export function calculateCompressionTarget(
  overflowResult: OverflowDetectionResult
): number {
  switch (overflowResult.severity) {
    case 'minor':
      return 0.95;
    case 'moderate':
      return 0.85;
    case 'severe':
      return 0.75;
    case 'critical':
      return 0.65;
    default:
      return 1.0;
  }
}

export async function requestRetranslation(
  request: RetryTranslationRequest,
  translateFn: (text: string, options: {
    maxOutputLength?: number;
    strategy: 'compact' | 'ultra-compact' | 'extreme-compact';
  }) => Promise<string>
): Promise<string> {
  const compressionTarget = request.compressionTarget;
  const targetLength = Math.floor(request.previousTranslation.length * compressionTarget);

  let strategy: 'compact' | 'ultra-compact' | 'extreme-compact' = 'compact';

  if (compressionTarget < 0.7) {
    strategy = 'extreme-compact';
  } else if (compressionTarget < 0.85) {
    strategy = 'ultra-compact';
  }

  const retranslated = await translateFn(request.originalText, {
    maxOutputLength: targetLength,
    strategy,
  });

  return retranslated;
}

export async function handleOverflowWithFallback(
  text: string,
  block: TextBlock,
  font: PDFFont,
  initialAdjustment: FontAdjustment,
  translateFn?: (request: RetryTranslationRequest) => Promise<string>,
  maxAttempts: number = 3
): Promise<FallbackResult> {
  let currentText = text;
  let currentAdjustment = { ...initialAdjustment };
  let attempts = 0;
  let strategy: 'original' | 'compressed' | 'retranslated' | 'truncated' = 'original';

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    attempts = attempt + 1;

    const overflow = detectOverflow(
      currentText,
      block,
      font,
      currentAdjustment.adjustedFontSize,
      currentAdjustment.adjustedLineHeight
    );

    const overflowResult = detectOverflowSeverity(
      overflow.horizontalOverflow,
      overflow.verticalOverflow,
      block.width,
      block.height
    );

    if (!overflowResult.isOverflowing) {
      return {
        finalText: currentText,
        finalAdjustment: currentAdjustment,
        attempts,
        strategy,
        success: true,
      };
    }

    if (attempt === 0) {
      currentAdjustment = applySecondaryAdjustment(
        currentText,
        block,
        font,
        currentAdjustment,
        overflowResult
      );
      strategy = 'compressed';
      continue;
    }

    if (attempt === 1 && translateFn && overflowResult.severity !== 'critical') {
      try {
        const compressionTarget = calculateCompressionTarget(overflowResult);
        const retranslated = await translateFn({
          originalText: block.text,
          previousTranslation: currentText,
          overflowAmount: overflow.totalOverflow,
          containerWidth: block.width,
          containerHeight: block.height,
          compressionTarget,
        });

        currentText = retranslated;
        strategy = 'retranslated';
        continue;
      } catch (error) {
        console.warn('Retranslation failed:', error);
      }
    }

    if (overflowResult.severity === 'critical' || attempt === maxAttempts - 1) {
      currentText = truncateTextToFit(
        currentText,
        block.width,
        block.height,
        font,
        currentAdjustment.adjustedFontSize,
        currentAdjustment.adjustedLineHeight
      );
      strategy = 'truncated';
    }
  }

  return {
    finalText: currentText,
    finalAdjustment: currentAdjustment,
    attempts,
    strategy,
    success: false,
  };
}

export function validateFinalResult(
  text: string,
  block: TextBlock,
  font: PDFFont,
  adjustment: FontAdjustment
): {
  isValid: boolean;
  issues: string[];
  qualityScore: number;
} {
  const issues: string[] = [];
  let qualityScore = 100;

  const overflow = detectOverflow(
    text,
    block,
    font,
    adjustment.adjustedFontSize,
    adjustment.adjustedLineHeight
  );

  if (overflow.isOverflowing) {
    issues.push('文本溢出容器');
    qualityScore -= 30;
  }

  if (adjustment.adjustedFontSize < TRANSLATION_CONSTRAINTS.MIN_FONT_SIZE * 1.2) {
    issues.push('字号过小，可能影响阅读');
    qualityScore -= 20;
  }

  if (adjustment.compressionLevel > 3) {
    issues.push('压缩级别过高，可能影响美观');
    qualityScore -= 15;
  }

  if (text.includes('...')) {
    issues.push('文本被截断');
    qualityScore -= 10;
  }

  const lines = semanticTextWrap(text, block.width, font, adjustment.adjustedFontSize);
  if (lines.length > 10) {
    issues.push('行数过多');
    qualityScore -= 10;
  }

  return {
    isValid: issues.length === 0,
    issues,
    qualityScore: Math.max(0, qualityScore),
  };
}

export function generateOverflowReport(
  blockId: string,
  overflowResult: OverflowDetectionResult,
  fallbackResult: FallbackResult
): string {
  const lines: string[] = [];
  lines.push(`溢出检测报告 - 块ID: ${blockId}`);
  lines.push(`- 严重程度: ${overflowResult.severity}`);
  lines.push(`- 水平溢出: ${overflowResult.horizontalOverflow.toFixed(2)}pt`);
  lines.push(`- 垂直溢出: ${overflowResult.verticalOverflow.toFixed(2)}pt`);
  lines.push(`- 溢出百分比: ${(overflowResult.overflowPercentage * 100).toFixed(1)}%`);
  lines.push(`- 处理策略: ${fallbackResult.strategy}`);
  lines.push(`- 尝试次数: ${fallbackResult.attempts}`);
  lines.push(`- 最终结果: ${fallbackResult.success ? '成功' : '失败'}`);

  return lines.join('\n');
}
