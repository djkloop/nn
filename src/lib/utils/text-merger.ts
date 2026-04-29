import type { TextBlock } from '@/lib/pdf/types';

export interface MergeOptions {
  horizontalMergeThreshold: number;
  verticalAlignThreshold: number;
  preserveLineBreaks: boolean;
  minBlockLength: number;
}

const DEFAULT_MERGE_OPTIONS: MergeOptions = {
  horizontalMergeThreshold: 5,
  verticalAlignThreshold: 3,
  preserveLineBreaks: false,
  minBlockLength: 1,
};

function calculateGap(
  current: TextBlock,
  next: TextBlock
): number {
  return next.x - (current.x + current.width);
}

function shouldMergeWithPrevious(
  current: TextBlock,
  previous: TextBlock,
  options: MergeOptions
): boolean {
  const verticalDiff = Math.abs(current.y - previous.y);
  if (verticalDiff > options.verticalAlignThreshold) {
    return false;
  }

  const gap = calculateGap(current, previous);
  if (gap < 0 || gap > options.horizontalMergeThreshold) {
    return false;
  }

  const heightDiff = Math.abs(current.height - previous.height);
  const maxHeight = Math.max(current.height, previous.height);
  if (maxHeight > 0 && heightDiff / maxHeight > 0.2) {
    return false;
  }

  return true;
}

export function mergeTextBlocks(
  blocks: TextBlock[],
  options: Partial<MergeOptions> = {}
): TextBlock[] {
  if (blocks.length === 0) return [];

  const opts: MergeOptions = { ...DEFAULT_MERGE_OPTIONS, ...options };

  const sorted = [...blocks].sort((a, b) => {
    const yDiff = b.y - a.y;
    if (Math.abs(yDiff) > opts.verticalAlignThreshold) {
      return yDiff;
    }
    return a.x - b.x;
  });

  const merged: TextBlock[] = [];
  let current: TextBlock = { ...sorted[0] };

  for (let i = 1; i < sorted.length; i++) {
    const next = sorted[i];

    if (shouldMergeWithPrevious(next, current, opts)) {
      const gap = calculateGap(current, next);

      if (gap > 0) {
        const avgCharWidth = current.style.fontSize * 0.5;
        const spacesCount = Math.max(1, Math.round(gap / avgCharWidth));
        current.text = current.text + ' '.repeat(spacesCount) + next.text;
      } else {
        current.text = current.text + next.text;
      }

      const nextRight = next.x + next.width;
      const currentRight = current.x + current.width;
      current.width = Math.max(nextRight, currentRight) - current.x;
      current.height = Math.max(current.height, next.height);

      current.style.charSpacing = 0;
    } else {
      merged.push(current);
      current = { ...next };
    }
  }

  merged.push(current);

  return merged.filter((block) => block.text.length >= opts.minBlockLength);
}

export function mergeBlocksByLine(
  blocks: TextBlock[],
  lineThreshold: number = 2
): TextBlock[] {
  const sorted = [...blocks].sort((a, b) => b.y - a.y);

  const lines: TextBlock[][] = [];
  let currentLine: TextBlock[] = [];

  for (const block of sorted) {
    if (currentLine.length === 0) {
      currentLine.push(block);
    } else {
      const lastBlock = currentLine[currentLine.length - 1];
      const yDiff = Math.abs(block.y - lastBlock.y);

      if (yDiff <= lineThreshold) {
        currentLine.push(block);
      } else {
        lines.push(currentLine);
        currentLine = [block];
      }
    }
  }

  if (currentLine.length > 0) {
    lines.push(currentLine);
  }

  return lines.map((lineBlocks) => {
    const sortedLine = lineBlocks.sort((a, b) => a.x - b.x);

    const first = sortedLine[0];
    const last = sortedLine[sortedLine.length - 1];

    const combinedText = sortedLine.map((b) => b.text).join(' ');

    return {
      id: first.id,
      text: combinedText,
      x: first.x,
      y: first.y,
      width: last.x + last.width - first.x,
      height: Math.max(...sortedLine.map((b) => b.height)),
      style: { ...first.style },
      pageNumber: first.pageNumber,
      rotation: first.rotation,
      transformMatrix: [...first.transformMatrix],
      blockType: first.blockType,
      containerRisk: first.containerRisk,
      isTranslatable: first.isTranslatable,
      expansionRatio: first.expansionRatio,
      zIndex: first.zIndex,
      parentId: first.parentId,
      columnId: first.columnId,
      tableId: first.tableId,
    };
  });
}

export function splitTextBySentences(text: string): string[] {
  const sentenceEnders = /([.!?。！？]+[\s\n]+)/g;
  const parts = text.split(sentenceEnders);

  const sentences: string[] = [];
  let current = '';

  for (const part of parts) {
    if (sentenceEnders.test(part)) {
      current += part;
      if (current.trim()) {
        sentences.push(current.trim());
      }
      current = '';
    } else {
      current += part;
    }
  }

  if (current.trim()) {
    sentences.push(current.trim());
  }

  return sentences;
}

export function groupBlocksForTranslation(
  blocks: TextBlock[],
  maxCharsPerBatch: number = 3000
): TextBlock[][] {
  if (blocks.length === 0) return [];

  const batches: TextBlock[][] = [];
  let currentBatch: TextBlock[] = [];
  let currentCharCount = 0;

  for (const block of blocks) {
    const blockTextLength = block.text.length;

    if (currentCharCount + blockTextLength > maxCharsPerBatch && currentBatch.length > 0) {
      batches.push(currentBatch);
      currentBatch = [block];
      currentCharCount = blockTextLength;
    } else {
      currentBatch.push(block);
      currentCharCount += blockTextLength;
    }
  }

  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  return batches;
}
