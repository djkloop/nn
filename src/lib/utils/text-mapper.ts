import type { TextBlock, TextMapping, FontAdjustment } from '@/lib/pdf/types';
import { TRANSLATION_CONSTRAINTS } from '@/lib/pdf/types';
import type { PDFFont } from 'pdf-lib';
import { calculateFontAdjustment } from './adaptive-layout';

export interface TextMapperOptions {
  shrinkThreshold: number;
  expandThreshold: number;
  minFontSize: number;
  defaultFontSize: number;
}

const DEFAULT_MAPPER_OPTIONS: TextMapperOptions = {
  shrinkThreshold: 1.3,
  expandThreshold: 0.7,
  minFontSize: TRANSLATION_CONSTRAINTS.MIN_FONT_SIZE,
  defaultFontSize: 12,
};

export function createMapping(
  originalBlocks: TextBlock[],
  translatedTexts: string[],
  font: PDFFont
): TextMapping[] {
  if (originalBlocks.length !== translatedTexts.length) {
    console.error(
      `Mapping mismatch: ${originalBlocks.length} blocks vs ${translatedTexts.length} translations`
    );
  }

  const minLength = Math.min(originalBlocks.length, translatedTexts.length);
  const mappings: TextMapping[] = [];

  for (let i = 0; i < minLength; i++) {
    const originalBlock = originalBlocks[i];
    const translatedText = translatedTexts[i];

    const originalLength = originalBlock.text.length;
    const translatedLength = translatedText.length;
    const ratio = translatedLength / (originalLength || 1);

    const adjustment = calculateFontAdjustment(originalBlock, translatedText, font);

    mappings.push({
      originalBlock,
      translatedText,
      mappingRatio: ratio,
      adjustment,
      overflowDetected: false,
      retryCount: 0,
    });
  }

  return mappings;
}

export function createMappingFromResults(
  results: Array<{
    id: string;
    originalText: string;
    translatedText: string;
    success: boolean;
  }>,
  originalBlocks: TextBlock[],
  font: PDFFont
): TextMapping[] {
  const blockMap = new Map<string, TextBlock>();
  for (const block of originalBlocks) {
    blockMap.set(block.id, block);
  }

  return results
    .filter((r) => r.success && r.translatedText)
    .map((r) => {
      const originalBlock = blockMap.get(r.id);
      if (!originalBlock) {
        console.warn(`No original block found for id: ${r.id}`);
        return null;
      }

      const originalLength = originalBlock.text.length;
      const translatedLength = r.translatedText.length;
      const ratio = translatedLength / (originalLength || 1);

      const adjustment = calculateFontAdjustment(originalBlock, r.translatedText, font);

      return {
        originalBlock,
        translatedText: r.translatedText,
        mappingRatio: ratio,
        adjustment,
        overflowDetected: false,
        retryCount: 0,
      };
    })
    .filter((m): m is TextMapping => m !== null);
}

export function updateMappingWithAdjustment(
  mapping: TextMapping,
  newAdjustment: FontAdjustment,
  newTranslatedText?: string
): TextMapping {
  return {
    ...mapping,
    translatedText: newTranslatedText || mapping.translatedText,
    adjustment: newAdjustment,
    mappingRatio: (newTranslatedText || mapping.translatedText).length / mapping.originalBlock.text.length,
  };
}

export function markMappingOverflow(
  mapping: TextMapping,
  overflowDetected: boolean
): TextMapping {
  return {
    ...mapping,
    overflowDetected,
    retryCount: overflowDetected ? mapping.retryCount + 1 : mapping.retryCount,
  };
}

export function filterInvalidMappings(
  mappings: TextMapping[]
): TextMapping[] {
  return mappings.filter((mapping) => {
    if (!mapping.translatedText || mapping.translatedText.trim().length === 0) {
      return false;
    }

    if (mapping.originalBlock.width <= 0 || mapping.originalBlock.height <= 0) {
      return false;
    }

    if (mapping.mappingRatio > 5 || mapping.mappingRatio < 0.1) {
      console.warn(
        `Suspicious ratio ${mapping.mappingRatio} for block ${mapping.originalBlock.id}`
      );
    }

    return true;
  });
}

export function groupMappingsByPage(
  mappings: TextMapping[]
): Map<number, TextMapping[]> {
  const pageMap = new Map<number, TextMapping[]>();

  for (const mapping of mappings) {
    const pageNum = mapping.originalBlock.pageNumber;
    if (!pageMap.has(pageNum)) {
      pageMap.set(pageNum, []);
    }
    pageMap.get(pageNum)!.push(mapping);
  }

  return pageMap;
}

export function sortMappingsByPosition(
  mappings: TextMapping[]
): TextMapping[] {
  return [...mappings].sort((a, b) => {
    const pageDiff = a.originalBlock.pageNumber - b.originalBlock.pageNumber;
    if (pageDiff !== 0) return pageDiff;

    const yDiff = b.originalBlock.y - a.originalBlock.y;
    if (Math.abs(yDiff) > 5) return yDiff;

    return a.originalBlock.x - b.originalBlock.x;
  });
}

export function getMappingsByBlockType(
  mappings: TextMapping[],
  blockType: string
): TextMapping[] {
  return mappings.filter((m) => m.originalBlock.blockType === blockType);
}

export function getMappingsByContainerRisk(
  mappings: TextMapping[],
  risk: string
): TextMapping[] {
  return mappings.filter((m) => m.originalBlock.containerRisk === risk);
}

export function getOverflowMappings(
  mappings: TextMapping[]
): TextMapping[] {
  return mappings.filter((m) => m.overflowDetected);
}

export function getHighCompressionMappings(
  mappings: TextMapping[],
  threshold: number = 3
): TextMapping[] {
  return mappings.filter((m) => m.adjustment.compressionLevel >= threshold);
}

export function calculateMappingStatistics(
  mappings: TextMapping[]
): {
  totalMappings: number;
  overflowCount: number;
  avgCompressionLevel: number;
  avgMappingRatio: number;
  highRiskCount: number;
} {
  if (mappings.length === 0) {
    return {
      totalMappings: 0,
      overflowCount: 0,
      avgCompressionLevel: 0,
      avgMappingRatio: 0,
      highRiskCount: 0,
    };
  }

  const overflowCount = mappings.filter((m) => m.overflowDetected).length;
  const totalCompression = mappings.reduce((sum, m) => sum + m.adjustment.compressionLevel, 0);
  const totalRatio = mappings.reduce((sum, m) => sum + m.mappingRatio, 0);
  const highRiskCount = mappings.filter(
    (m) =>
      m.originalBlock.containerRisk === 'narrow' ||
      m.originalBlock.containerRisk === 'table-cell'
  ).length;

  return {
    totalMappings: mappings.length,
    overflowCount,
    avgCompressionLevel: totalCompression / mappings.length,
    avgMappingRatio: totalRatio / mappings.length,
    highRiskCount,
  };
}
