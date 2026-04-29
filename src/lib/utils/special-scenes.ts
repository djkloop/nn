import type { TextBlock, FontAdjustment, TableInfo, ColumnInfo } from '@/lib/pdf/types';
import type { PDFFont } from 'pdf-lib';
import { TRANSLATION_CONSTRAINTS } from '@/lib/pdf/types';
import {
  measureTextWidth,
  semanticTextWrap,
  applyCombinedStrategy,
  calculateContainerConstraints,
} from './adaptive-layout';
import type { TranslationStrategy } from './text-preprocessor';

export interface SpecialSceneConfig {
  sceneType: 'table' | 'image-text' | 'dual-column' | 'ocr' | 'annotation';
  translationStrategy: TranslationStrategy;
  layoutConstraints: LayoutConstraints;
  preserveElements: string[];
}

export interface LayoutConstraints {
  maxWidth: number;
  maxHeight: number;
  minFontSize: number;
  maxCompression: number;
  avoidLineBreak: boolean;
  preserveSpacing: boolean;
}

export interface TableTranslationConfig {
  cellPadding: number;
  maxCellLines: number;
  preserveHeaderStyle: boolean;
  compactMode: boolean;
}

const DEFAULT_TABLE_CONFIG: TableTranslationConfig = {
  cellPadding: TRANSLATION_CONSTRAINTS.TABLE_CELL_PADDING,
  maxCellLines: 5,
  preserveHeaderStyle: true,
  compactMode: true,
};

export function handleTableCell(
  block: TextBlock,
  translatedText: string,
  font: PDFFont,
  tableInfo?: TableInfo,
  config: Partial<TableTranslationConfig> = {}
): {
  adjustedText: string;
  adjustment: FontAdjustment;
  cellOverflow: boolean;
} {
  const cfg: TableTranslationConfig = { ...DEFAULT_TABLE_CONFIG, ...config };

  const constraints = calculateContainerConstraints(block);
  constraints.maxWidth -= cfg.cellPadding * 2;
  constraints.maxHeight -= cfg.cellPadding * 2;
  constraints.minFontSize = Math.max(TRANSLATION_CONSTRAINTS.MIN_FONT_SIZE, constraints.originalFontSize * 0.7);

  const adjustmentResult = applyCombinedStrategy(
    translatedText,
    constraints,
    font,
    {
      enableSemanticWrap: true,
      enableCharSpacing: true,
      enableLineHeight: true,
      enableFontSize: true,
      maxCompressionLevel: 5,
      preserveReadability: false,
    }
  );

  const lines = semanticTextWrap(
    translatedText,
    constraints.maxWidth,
    font,
    adjustmentResult.fontSize
  );

  const cellOverflow = lines.length > cfg.maxCellLines;

  let adjustedText = translatedText;
  if (cellOverflow) {
    adjustedText = truncateToMaxLines(
      translatedText,
      constraints.maxWidth,
      cfg.maxCellLines,
      font,
      adjustmentResult.fontSize
    );
  }

  return {
    adjustedText,
    adjustment: {
      adjustedFontSize: adjustmentResult.fontSize,
      adjustedCharSpacing: adjustmentResult.charSpacing,
      adjustedLineHeight: adjustmentResult.lineHeight,
      adjustedWordSpacing: adjustmentResult.wordSpacing,
      strategy: adjustmentResult.strategy,
      compressionLevel: adjustmentResult.compressionLevel,
    },
    cellOverflow,
  };
}

function truncateToMaxLines(
  text: string,
  maxWidth: number,
  maxLines: number,
  font: PDFFont,
  fontSize: number
): string {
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

export function handleImageTextMix(
  block: TextBlock,
  translatedText: string,
  font: PDFFont,
  imageBoundary: { x: number; y: number; width: number; height: number }
): {
  adjustedText: string;
  adjustment: FontAdjustment;
  imageAvoided: boolean;
} {
  const constraints = calculateContainerConstraints(block);

  if (
    block.x < imageBoundary.x + imageBoundary.width &&
    block.x + block.width > imageBoundary.x &&
    block.y < imageBoundary.y + imageBoundary.height &&
    block.y + block.height > imageBoundary.y
  ) {
    const overlapLeft = Math.max(0, imageBoundary.x - block.x);
    const overlapRight = Math.max(0, block.x + block.width - (imageBoundary.x + imageBoundary.width));

    if (overlapLeft > overlapRight && overlapLeft > block.width * 0.3) {
      constraints.maxWidth = imageBoundary.x - block.x - 5;
    } else if (overlapRight > block.width * 0.3) {
      constraints.maxWidth = block.x + block.width - (imageBoundary.x + imageBoundary.width) - 5;
    }
  }

  const adjustmentResult = applyCombinedStrategy(
    translatedText,
    constraints,
    font,
    {
      enableSemanticWrap: true,
      enableCharSpacing: true,
      enableLineHeight: true,
      enableFontSize: true,
      maxCompressionLevel: 3,
    }
  );

  return {
    adjustedText: translatedText,
    adjustment: {
      adjustedFontSize: adjustmentResult.fontSize,
      adjustedCharSpacing: adjustmentResult.charSpacing,
      adjustedLineHeight: adjustmentResult.lineHeight,
      adjustedWordSpacing: adjustmentResult.wordSpacing,
      strategy: adjustmentResult.strategy,
      compressionLevel: adjustmentResult.compressionLevel,
    },
    imageAvoided: true,
  };
}

export function handleDualColumn(
  block: TextBlock,
  translatedText: string,
  font: PDFFont,
  columnInfo: ColumnInfo
): {
  adjustedText: string;
  adjustment: FontAdjustment;
  columnPreserved: boolean;
} {
  const constraints = calculateContainerConstraints(block);

  constraints.maxWidth = Math.min(constraints.maxWidth, columnInfo.width - 10);
  constraints.minFontSize = Math.max(
    TRANSLATION_CONSTRAINTS.MIN_FONT_SIZE,
    constraints.originalFontSize * 0.75
  );

  const adjustmentResult = applyCombinedStrategy(
    translatedText,
    constraints,
    font,
    {
      enableSemanticWrap: true,
      enableCharSpacing: true,
      enableLineHeight: true,
      enableFontSize: true,
      maxCompressionLevel: 4,
    }
  );

  return {
    adjustedText: translatedText,
    adjustment: {
      adjustedFontSize: adjustmentResult.fontSize,
      adjustedCharSpacing: adjustmentResult.charSpacing,
      adjustedLineHeight: adjustmentResult.lineHeight,
      adjustedWordSpacing: adjustmentResult.wordSpacing,
      strategy: adjustmentResult.strategy,
      compressionLevel: adjustmentResult.compressionLevel,
    },
    columnPreserved: true,
  };
}

export function handleOCRText(
  block: TextBlock,
  translatedText: string,
  font: PDFFont
): {
  adjustedText: string;
  adjustment: FontAdjustment;
  coordinatesPreserved: boolean;
} {
  const constraints = calculateContainerConstraints(block);

  constraints.maxWidth *= 1.1;
  constraints.maxHeight *= 1.1;

  const adjustmentResult = applyCombinedStrategy(
    translatedText,
    constraints,
    font,
    {
      enableSemanticWrap: true,
      enableCharSpacing: true,
      enableLineHeight: true,
      enableFontSize: true,
      maxCompressionLevel: 2,
    }
  );

  return {
    adjustedText: translatedText,
    adjustment: {
      adjustedFontSize: adjustmentResult.fontSize,
      adjustedCharSpacing: adjustmentResult.charSpacing,
      adjustedLineHeight: adjustmentResult.lineHeight,
      adjustedWordSpacing: adjustmentResult.wordSpacing,
      strategy: adjustmentResult.strategy,
      compressionLevel: adjustmentResult.compressionLevel,
    },
    coordinatesPreserved: true,
  };
}

export function handleAnnotation(
  block: TextBlock,
  translatedText: string,
  font: PDFFont
): {
  adjustedText: string;
  adjustment: FontAdjustment;
  compacted: boolean;
} {
  const constraints = calculateContainerConstraints(block);

  constraints.minFontSize = Math.max(
    TRANSLATION_CONSTRAINTS.MIN_FONT_SIZE,
    constraints.originalFontSize * 0.6
  );

  const adjustmentResult = applyCombinedStrategy(
    translatedText,
    constraints,
    font,
    {
      enableSemanticWrap: true,
      enableCharSpacing: true,
      enableLineHeight: true,
      enableFontSize: true,
      maxCompressionLevel: 5,
      preserveReadability: false,
    }
  );

  const lines = semanticTextWrap(
    translatedText,
    constraints.maxWidth,
    font,
    adjustmentResult.fontSize
  );

  const compacted = lines.length > 3 || adjustmentResult.compressionLevel > 2;

  return {
    adjustedText: translatedText,
    adjustment: {
      adjustedFontSize: adjustmentResult.fontSize,
      adjustedCharSpacing: adjustmentResult.charSpacing,
      adjustedLineHeight: adjustmentResult.lineHeight,
      adjustedWordSpacing: adjustmentResult.wordSpacing,
      strategy: adjustmentResult.strategy,
      compressionLevel: adjustmentResult.compressionLevel,
    },
    compacted,
  };
}

export function detectSpecialScene(
  block: TextBlock,
  tables: TableInfo[],
  columns: ColumnInfo[],
  images: { x: number; y: number; width: number; height: number }[]
): SpecialSceneConfig | null {
  if (block.blockType === 'table-cell' || block.tableId) {
    const table = tables.find((t) => t.id === block.tableId);
    return {
      sceneType: 'table',
      translationStrategy: 'ultra-compact',
      layoutConstraints: {
        maxWidth: block.width,
        maxHeight: block.height,
        minFontSize: TRANSLATION_CONSTRAINTS.MIN_FONT_SIZE,
        maxCompression: 5,
        avoidLineBreak: true,
        preserveSpacing: false,
      },
      preserveElements: ['table-structure'],
    };
  }

  for (const image of images) {
    if (
      block.x < image.x + image.width &&
      block.x + block.width > image.x &&
      block.y < image.y + image.height &&
      block.y + block.height > image.y
    ) {
      return {
        sceneType: 'image-text',
        translationStrategy: 'compact',
        layoutConstraints: {
          maxWidth: block.width,
          maxHeight: block.height,
          minFontSize: TRANSLATION_CONSTRAINTS.MIN_FONT_SIZE,
          maxCompression: 3,
          avoidLineBreak: false,
          preserveSpacing: true,
        },
        preserveElements: ['image-boundary'],
      };
    }
  }

  if (columns.length > 1) {
    const column = columns.find(
      (col) =>
        block.x >= col.x &&
        block.x + block.width <= col.x + col.width
    );

    if (column) {
      return {
        sceneType: 'dual-column',
        translationStrategy: 'compact',
        layoutConstraints: {
          maxWidth: column.width,
          maxHeight: block.height,
          minFontSize: TRANSLATION_CONSTRAINTS.MIN_FONT_SIZE,
          maxCompression: 4,
          avoidLineBreak: false,
          preserveSpacing: true,
        },
        preserveElements: ['column-boundary'],
      };
    }
  }

  if (block.blockType === 'footnote' || block.blockType === 'caption' || block.blockType === 'sidebar') {
    return {
      sceneType: 'annotation',
      translationStrategy: 'compact',
      layoutConstraints: {
        maxWidth: block.width,
        maxHeight: block.height,
        minFontSize: TRANSLATION_CONSTRAINTS.MIN_FONT_SIZE,
        maxCompression: 5,
        avoidLineBreak: false,
        preserveSpacing: false,
      },
      preserveElements: [],
    };
  }

  return null;
}

export function applySpecialSceneHandling(
  block: TextBlock,
  translatedText: string,
  font: PDFFont,
  sceneConfig: SpecialSceneConfig,
  context?: {
    tables?: TableInfo[];
    columns?: ColumnInfo[];
    images?: { x: number; y: number; width: number; height: number }[];
  }
): {
  adjustedText: string;
  adjustment: FontAdjustment;
  sceneType: string;
  success: boolean;
} {
  switch (sceneConfig.sceneType) {
    case 'table':
      const tableResult = handleTableCell(
        block,
        translatedText,
        font,
        context?.tables?.find((t) => t.id === block.tableId)
      );
      return {
        ...tableResult,
        sceneType: 'table',
        success: !tableResult.cellOverflow,
      };

    case 'image-text':
      const image = context?.images?.[0];
      const imageResult = handleImageTextMix(
        block,
        translatedText,
        font,
        image || { x: 0, y: 0, width: 0, height: 0 }
      );
      return {
        ...imageResult,
        sceneType: 'image-text',
        success: true,
      };

    case 'dual-column':
      const column = context?.columns?.find(
        (col) => block.x >= col.x && block.x + block.width <= col.x + col.width
      );
      const columnResult = handleDualColumn(
        block,
        translatedText,
        font,
        column || { id: '', x: 0, y: 0, width: block.width, height: block.height, columnIndex: 0, textBlockIds: [] }
      );
      return {
        ...columnResult,
        sceneType: 'dual-column',
        success: true,
      };

    case 'ocr':
      const ocrResult = handleOCRText(block, translatedText, font);
      return {
        ...ocrResult,
        sceneType: 'ocr',
        success: true,
      };

    case 'annotation':
      const annotationResult = handleAnnotation(block, translatedText, font);
      return {
        ...annotationResult,
        sceneType: 'annotation',
        success: true,
      };

    default:
      const constraints = calculateContainerConstraints(block);
      const adjustmentResult = applyCombinedStrategy(translatedText, constraints, font);
      return {
        adjustedText: translatedText,
        adjustment: {
          adjustedFontSize: adjustmentResult.fontSize,
          adjustedCharSpacing: adjustmentResult.charSpacing,
          adjustedLineHeight: adjustmentResult.lineHeight,
          adjustedWordSpacing: adjustmentResult.wordSpacing,
          strategy: adjustmentResult.strategy,
          compressionLevel: adjustmentResult.compressionLevel,
        },
        sceneType: 'normal',
        success: true,
      };
  }
}
