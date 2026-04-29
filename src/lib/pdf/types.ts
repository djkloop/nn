export interface TextStyle {
  fontName: string;
  fontSize: number;
  fontColor: {
    r: number;
    g: number;
    b: number;
    a?: number;
  };
  isBold: boolean;
  isItalic: boolean;
  textAlign: 'left' | 'center' | 'right' | 'justify';
  lineHeight: number;
  charSpacing: number;
  wordSpacing: number;
}

export type TextBlockType = 
  | 'title'
  | 'body'
  | 'table-cell'
  | 'footnote'
  | 'sidebar'
  | 'caption'
  | 'header'
  | 'footer'
  | 'watermark'
  | 'formula'
  | 'list-item';

export type ContainerRisk = 
  | 'none'
  | 'narrow'
  | 'small-font'
  | 'table-cell'
  | 'sidebar'
  | 'multi-column';

export interface TextBlock {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  style: TextStyle;
  pageNumber: number;
  rotation: number;
  transformMatrix: number[];
  blockType: TextBlockType;
  containerRisk: ContainerRisk;
  isTranslatable: boolean;
  expansionRatio: number;
  zIndex: number;
  parentId?: string;
  columnId?: string;
  tableId?: string;
}

export interface ImageInfo {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  imageData?: string;
  preserveExactly: boolean;
}

export interface VectorGraphics {
  id: string;
  type: 'line' | 'rect' | 'path' | 'curve' | 'polygon';
  x: number;
  y: number;
  width?: number;
  height?: number;
  points?: { x: number; y: number }[];
  strokeColor?: { r: number; g: number; b: number; a?: number };
  fillColor?: { r: number; g: number; b: number; a?: number };
  lineWidth?: number;
  zIndex: number;
  preserveExactly: boolean;
}

export interface TableInfo {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rows: number;
  cols: number;
  cells: TableCell[];
  zIndex: number;
  preserveStructure: boolean;
}

export interface TableCell {
  id: string;
  rowIndex: number;
  colIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  textBlockIds: string[];
  isHeader: boolean;
}

export interface FormulaInfo {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  latex?: string;
  imageData?: string;
  zIndex: number;
  preserveExactly: boolean;
}

export interface ColumnInfo {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  columnIndex: number;
  textBlockIds: string[];
}

export interface WatermarkInfo {
  id: string;
  text?: string;
  imageData?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  zIndex: number;
}

export interface BackgroundLayer {
  type: 'color' | 'gradient' | 'image';
  color?: { r: number; g: number; b: number };
  gradientData?: unknown;
  imageData?: string;
  zIndex: number;
}

export interface ParsedPage {
  pageNumber: number;
  width: number;
  height: number;
  textBlocks: TextBlock[];
  images: ImageInfo[];
  graphics: VectorGraphics[];
  tables: TableInfo[];
  formulas: FormulaInfo[];
  columns: ColumnInfo[];
  watermarks: WatermarkInfo[];
  background: BackgroundLayer | null;
  margins: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
  layoutType: 'single-column' | 'multi-column' | 'mixed';
}

export interface ParsedPDF {
  totalPages: number;
  pages: ParsedPage[];
  metadata: {
    title?: string;
    author?: string;
    creator?: string;
    producer?: string;
    creationDate?: string;
  };
  globalZIndex: number;
}

export interface TextMapping {
  originalBlock: TextBlock;
  translatedText: string;
  mappingRatio: number;
  adjustment: FontAdjustment;
  overflowDetected: boolean;
  retryCount: number;
}

export interface FontAdjustment {
  adjustedFontSize: number;
  adjustedCharSpacing: number;
  adjustedLineHeight: number;
  adjustedWordSpacing: number;
  strategy: 'none' | 'spacing' | 'line-height' | 'font-size' | 'combined';
  compressionLevel: number;
}

export interface RenderOptions {
  font: unknown;
  defaultColor?: { r: number; g: number; b: number };
  enableOverflowDetection: boolean;
  maxRetryCount: number;
}

export interface TranslatedPage {
  pageNumber: number;
  originalBlocks: TextBlock[];
  mappings: TextMapping[];
}

export interface ExpansionModel {
  sourceLang: string;
  targetLang: string;
  averageRatio: number;
  maxRatio: number;
  minRatio: number;
}

export const EXPANSION_MODELS: ExpansionModel[] = [
  { sourceLang: 'en', targetLang: 'zh', averageRatio: 0.8, maxRatio: 1.2, minRatio: 0.5 },
  { sourceLang: 'zh', targetLang: 'en', averageRatio: 1.5, maxRatio: 2.5, minRatio: 1.0 },
  { sourceLang: 'ja', targetLang: 'zh', averageRatio: 0.9, maxRatio: 1.1, minRatio: 0.7 },
  { sourceLang: 'ko', targetLang: 'zh', averageRatio: 0.85, maxRatio: 1.0, minRatio: 0.6 },
  { sourceLang: 'en', targetLang: 'ja', averageRatio: 1.2, maxRatio: 1.8, minRatio: 0.8 },
  { sourceLang: 'en', targetLang: 'ko', averageRatio: 1.1, maxRatio: 1.6, minRatio: 0.7 },
];

export const TRANSLATION_CONSTRAINTS = {
  MAX_RETRY_COUNT: 3,
  MIN_FONT_SIZE: 6,
  MAX_FONT_SIZE: 72,
  MIN_CHAR_SPACING: -2,
  MAX_CHAR_SPACING: 2,
  MIN_LINE_HEIGHT_RATIO: 1.0,
  MAX_LINE_HEIGHT_RATIO: 2.0,
  OVERFLOW_THRESHOLD: 1.05,
  NARROW_CONTAINER_THRESHOLD: 150,
  SMALL_FONT_THRESHOLD: 8,
  TABLE_CELL_PADDING: 2,
  MERGE_HORIZONTAL_THRESHOLD: 5,
  MERGE_VERTICAL_THRESHOLD: 3,
};
