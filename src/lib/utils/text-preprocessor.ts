import type { TextBlock, ContainerRisk } from '@/lib/pdf/types';
import { TRANSLATION_CONSTRAINTS } from '@/lib/pdf/types';

export interface PreprocessResult {
  blocks: TextBlock[];
  filteredCount: number;
  mergedCount: number;
  riskBlocks: Map<string, RiskAssessment>;
}

export interface RiskAssessment {
  blockId: string;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  riskFactors: string[];
  recommendedStrategy: TranslationStrategy;
  estimatedExpansion: number;
}

export type TranslationStrategy = 
  | 'normal'
  | 'compact'
  | 'ultra-compact'
  | 'extreme-compact';

export interface PreprocessOptions {
  filterWatermarks: boolean;
  filterEmptyBlocks: boolean;
  filterNumbersOnly: boolean;
  filterSymbolsOnly: boolean;
  mergeFragments: boolean;
  assessRisk: boolean;
  sourceLang: string;
  targetLang: string;
}

const DEFAULT_PREPROCESS_OPTIONS: PreprocessOptions = {
  filterWatermarks: true,
  filterEmptyBlocks: true,
  filterNumbersOnly: true,
  filterSymbolsOnly: true,
  mergeFragments: true,
  assessRisk: true,
  sourceLang: 'auto',
  targetLang: 'zh',
};

const WATERMARK_PATTERNS = [
  /confidential/i,
  /draft/i,
  /sample/i,
  /副本/i,
  /草稿/i,
  /样本/i,
  /机密/i,
  /内部资料/i,
];

const ABBREVIATION_PATTERNS = [
  /^[A-Z]{2,5}$/,
  /^[A-Z]+[0-9]+$/,
  /^[a-z]+\.[a-z]+/,
  /^[\u4e00-\u9fa5]{1,2}$/,
];

const NUMBER_PATTERNS = [
  /^\d+$/,
  /^\d+[.,]\d+$/,
  /^\d{1,3}(,\d{3})*(\.\d+)?$/,
  /^\$?\d+(\.\d{2})?$/,
  /^\d+%$/,
  /^\d+\s*(KB|MB|GB|TB)$/i,
];

const SYMBOL_PATTERNS = [
  /^[^\w\u4e00-\u9fa5\s]+$/,
  /^[-—–]+$/,
  /^[•·●○◆◇]+$/,
];

export function isWatermark(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 3) return false;

  for (const pattern of WATERMARK_PATTERNS) {
    if (pattern.test(trimmed)) return true;
  }

  return false;
}

export function isEmptyOrWhitespace(text: string): boolean {
  return text.trim().length === 0 || /^[\s\n\r\t]+$/.test(text);
}

export function isNumbersOnly(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0) return false;

  for (const pattern of NUMBER_PATTERNS) {
    if (pattern.test(trimmed)) return true;
  }

  return false;
}

export function isSymbolsOnly(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0) return false;

  for (const pattern of SYMBOL_PATTERNS) {
    if (pattern.test(trimmed)) return true;
  }

  return false;
}

export function isAbbreviation(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2 || trimmed.length > 10) return false;

  for (const pattern of ABBREVIATION_PATTERNS) {
    if (pattern.test(trimmed)) return true;
  }

  return false;
}

export function isFormula(text: string): boolean {
  const formulaIndicators = /[∑∫∏√∂α-ωΑ-Ω∞≈≠≤≥±×÷]/;
  return formulaIndicators.test(text);
}

export function shouldTranslate(text: string, blockType: string): boolean {
  if (blockType === 'watermark') return false;
  if (blockType === 'formula' && !/[a-zA-Z\u4e00-\u9fa5]/.test(text)) return false;

  if (isEmptyOrWhitespace(text)) return false;
  if (isWatermark(text)) return false;
  if (isSymbolsOnly(text)) return false;
  if (isNumbersOnly(text) && text.length < 5) return false;

  return true;
}

export function assessContainerRisk(block: TextBlock): RiskAssessment {
  const riskFactors: string[] = [];
  let riskLevel: 'low' | 'medium' | 'high' | 'critical' = 'low';
  let recommendedStrategy: TranslationStrategy = 'normal';
  let estimatedExpansion = block.expansionRatio;

  if (block.containerRisk === 'narrow') {
    riskFactors.push('窄容器');
    riskLevel = 'high';
    estimatedExpansion *= 1.1;
  }

  if (block.containerRisk === 'table-cell') {
    riskFactors.push('表格单元格');
    riskLevel = 'high';
    estimatedExpansion *= 1.15;
  }

  if (block.containerRisk === 'sidebar') {
    riskFactors.push('侧边栏');
    riskLevel = 'medium';
    estimatedExpansion *= 1.05;
  }

  if (block.containerRisk === 'small-font') {
    riskFactors.push('小字体');
    if (riskLevel === 'low') riskLevel = 'medium';
    estimatedExpansion *= 1.1;
  }

  if (block.containerRisk === 'multi-column') {
    riskFactors.push('多栏布局');
    riskLevel = 'medium';
  }

  if (block.width < TRANSLATION_CONSTRAINTS.NARROW_CONTAINER_THRESHOLD * 0.5) {
    riskFactors.push('极窄容器');
    riskLevel = 'critical';
    estimatedExpansion *= 1.2;
  }

  if (block.style.fontSize < TRANSLATION_CONSTRAINTS.SMALL_FONT_THRESHOLD) {
    riskFactors.push('极小字体');
    if (riskLevel !== 'critical') riskLevel = 'high';
  }

  if (block.blockType === 'footnote') {
    riskFactors.push('脚注');
    if (riskLevel === 'low') riskLevel = 'medium';
  }

  if (block.blockType === 'caption') {
    riskFactors.push('图注/表注');
    if (riskLevel === 'low') riskLevel = 'medium';
  }

  if (estimatedExpansion > 1.3) {
    riskFactors.push(`高膨胀风险(${estimatedExpansion.toFixed(2)}x)`);
    if (riskLevel === 'low') riskLevel = 'medium';
  }

  switch (riskLevel) {
    case 'critical':
      recommendedStrategy = 'extreme-compact';
      break;
    case 'high':
      recommendedStrategy = 'ultra-compact';
      break;
    case 'medium':
      recommendedStrategy = 'compact';
      break;
    default:
      recommendedStrategy = 'normal';
  }

  return {
    blockId: block.id,
    riskLevel,
    riskFactors,
    recommendedStrategy,
    estimatedExpansion,
  };
}

export function mergeTextFragments(
  blocks: TextBlock[],
  options: {
    horizontalThreshold: number;
    verticalThreshold: number;
    maxMergeDistance: number;
  }
): { blocks: TextBlock[]; mergedCount: number } {
  if (blocks.length === 0) return { blocks: [], mergedCount: 0 };

  const sorted = [...blocks].sort((a, b) => {
    const yDiff = b.y - a.y;
    if (Math.abs(yDiff) > options.verticalThreshold) {
      return yDiff;
    }
    return a.x - b.x;
  });

  const merged: TextBlock[] = [];
  let current = { ...sorted[0] };
  let mergedCount = 0;

  for (let i = 1; i < sorted.length; i++) {
    const next = sorted[i];

    if (
      current.blockType === next.blockType &&
      current.containerRisk === next.containerRisk &&
      current.tableId === next.tableId
    ) {
      const verticalDiff = Math.abs(current.y - next.y);
      const horizontalGap = next.x - (current.x + current.width);

      if (
        verticalDiff <= options.verticalThreshold &&
        horizontalGap >= 0 &&
        horizontalGap <= options.horizontalThreshold
      ) {
        const gap = next.x - (current.x + current.width);
        const spaceCount = Math.max(1, Math.round(gap / (current.style.fontSize * 0.3)));
        current.text = current.text + ' '.repeat(spaceCount) + next.text;
        current.width = next.x + next.width - current.x;
        current.height = Math.max(current.height, next.height);
        mergedCount++;
        continue;
      }
    }

    merged.push(current);
    current = { ...next };
  }

  merged.push(current);

  return { blocks: merged, mergedCount };
}

export function classifyTextBlock(block: TextBlock): {
  category: 'title' | 'body' | 'table' | 'footnote' | 'annotation';
  priority: number;
} {
  let category: 'title' | 'body' | 'table' | 'footnote' | 'annotation' = 'body';
  let priority = 5;

  switch (block.blockType) {
    case 'title':
      category = 'title';
      priority = 1;
      break;
    case 'table-cell':
      category = 'table';
      priority = 3;
      break;
    case 'footnote':
      category = 'footnote';
      priority = 4;
      break;
    case 'sidebar':
    case 'caption':
      category = 'annotation';
      priority = 4;
      break;
    default:
      category = 'body';
      priority = 2;
  }

  return { category, priority };
}

export function preprocessTextBlocks(
  blocks: TextBlock[],
  options: Partial<PreprocessOptions> = {}
): PreprocessResult {
  const opts: PreprocessOptions = { ...DEFAULT_PREPROCESS_OPTIONS, ...options };

  let filteredCount = 0;
  let mergedCount = 0;

  let processedBlocks = blocks.filter((block) => {
    if (!shouldTranslate(block.text, block.blockType)) {
      filteredCount++;
      return false;
    }
    return true;
  });

  if (opts.mergeFragments) {
    const mergeResult = mergeTextFragments(processedBlocks, {
      horizontalThreshold: TRANSLATION_CONSTRAINTS.MERGE_HORIZONTAL_THRESHOLD,
      verticalThreshold: TRANSLATION_CONSTRAINTS.MERGE_VERTICAL_THRESHOLD,
      maxMergeDistance: 20,
    });
    processedBlocks = mergeResult.blocks;
    mergedCount = mergeResult.mergedCount;
  }

  const riskBlocks = new Map<string, RiskAssessment>();
  if (opts.assessRisk) {
    for (const block of processedBlocks) {
      const assessment = assessContainerRisk(block);
      riskBlocks.set(block.id, assessment);
    }
  }

  return {
    blocks: processedBlocks,
    filteredCount,
    mergedCount,
    riskBlocks,
  };
}

export function groupBlocksByRisk(
  blocks: TextBlock[],
  riskAssessments: Map<string, RiskAssessment>
): Map<TranslationStrategy, TextBlock[]> {
  const groups = new Map<TranslationStrategy, TextBlock[]>();
  groups.set('normal', []);
  groups.set('compact', []);
  groups.set('ultra-compact', []);
  groups.set('extreme-compact', []);

  for (const block of blocks) {
    const assessment = riskAssessments.get(block.id);
    const strategy = assessment?.recommendedStrategy || 'normal';
    groups.get(strategy)!.push(block);
  }

  return groups;
}

export function calculateEstimatedExpansion(
  text: string,
  sourceLang: string,
  targetLang: string
): number {
  const chineseCount = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
  const englishCount = (text.match(/[a-zA-Z]/g) || []).length;
  const japaneseCount = (text.match(/[\u3040-\u309f\u30a0-\u30ff]/g) || []).length;
  const koreanCount = (text.match(/[\uac00-\ud7af]/g) || []).length;
  const totalChars = text.replace(/\s/g, '').length;

  if (totalChars === 0) return 1.0;

  if (targetLang === 'zh') {
    if (englishCount > totalChars * 0.5) return 0.8;
    if (japaneseCount > totalChars * 0.5) return 0.9;
    if (koreanCount > totalChars * 0.5) return 0.85;
    return 1.0;
  }

  if (targetLang === 'en') {
    if (chineseCount > totalChars * 0.5) return 1.5;
    if (japaneseCount > totalChars * 0.5) return 1.3;
    if (koreanCount > totalChars * 0.5) return 1.4;
    return 1.0;
  }

  if (targetLang === 'ja') {
    if (chineseCount > totalChars * 0.5) return 1.1;
    if (englishCount > totalChars * 0.5) return 1.2;
    return 1.0;
  }

  if (targetLang === 'ko') {
    if (chineseCount > totalChars * 0.5) return 1.05;
    if (englishCount > totalChars * 0.5) return 1.1;
    return 1.0;
  }

  return 1.0;
}

export function markHighRiskBlocks(
  blocks: TextBlock[],
  riskAssessments: Map<string, RiskAssessment>
): TextBlock[] {
  return blocks.map((block) => {
    const assessment = riskAssessments.get(block.id);
    if (assessment && (assessment.riskLevel === 'high' || assessment.riskLevel === 'critical')) {
      return {
        ...block,
        containerRisk: assessment.riskLevel === 'critical' ? 'narrow' : block.containerRisk,
      };
    }
    return block;
  });
}
