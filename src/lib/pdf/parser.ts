import * as pdfjsLib from 'pdfjs-dist';
import type {
  TextBlock,
  TextStyle,
  ParsedPage,
  ParsedPDF,
  TextBlockType,
  ContainerRisk,
  ImageInfo,
  VectorGraphics,
  TableInfo,
  FormulaInfo,
  ColumnInfo,
  WatermarkInfo,
  BackgroundLayer,
} from './types';
import { TRANSLATION_CONSTRAINTS, EXPANSION_MODELS } from './types';

pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

let globalZIndexCounter = 0;

function generateId(prefix: string = 'elem'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

function createTextStyle(
  fontName: string,
  fontSize: number,
  color: { r: number; g: number; b: number }
): TextStyle {
  const lowerName = fontName.toLowerCase();
  const isBold = lowerName.includes('bold') || lowerName.includes('bd') || lowerName.includes('heavy');
  const isItalic = lowerName.includes('italic') || lowerName.includes('oblique') || lowerName.includes('slant');

  return {
    fontName: fontName || 'Helvetica',
    fontSize: fontSize || 12,
    fontColor: color,
    isBold: isBold || false,
    isItalic: isItalic || false,
    textAlign: 'left',
    lineHeight: (fontSize || 12) * 1.4,
    charSpacing: 0,
    wordSpacing: 0,
  };
}

function detectTextBlockType(
  block: { text: string; y: number; height: number; style: TextStyle },
  pageHeight: number
): TextBlockType {
  const text = block.text.trim();
  const relativeY = block.y / pageHeight;

  if (relativeY > 0.92 || relativeY < 0.08) {
    return relativeY > 0.92 ? 'footer' : 'header';
  }

  if (block.style.fontSize > 18 || block.style.isBold) {
    if (text.length < 100) {
      return 'title';
    }
  }

  if (block.style.fontSize < 9) {
    return 'footnote';
  }

  if (text.match(/^[\d\w]+\s*[.、)]\s/) || text.match(/^[-•·]\s/)) {
    return 'list-item';
  }

  if (text.match(/^\(?\d+\)?\s*$/) || text.match(/^[a-zA-Z]\s*$/)) {
    return 'footnote';
  }

  if (text.match(/[∑∫∏√∂α-ωΑ-Ω]/)) {
    return 'formula';
  }

  return 'body';
}

function detectContainerRisk(
  block: { width: number; height: number; style: TextStyle; x: number },
  pageWidth: number
): ContainerRisk {
  if (block.width < TRANSLATION_CONSTRAINTS.NARROW_CONTAINER_THRESHOLD) {
    return 'narrow';
  }

  if (block.style.fontSize < TRANSLATION_CONSTRAINTS.SMALL_FONT_THRESHOLD) {
    return 'small-font';
  }

  const relativeX = block.x / pageWidth;
  if (relativeX < 0.15 || relativeX > 0.85) {
    return 'sidebar';
  }

  if (block.width < pageWidth * 0.4) {
    return 'multi-column';
  }

  return 'none';
}

function calculateExpansionRatio(
  text: string,
  sourceLang: string = 'auto',
  targetLang: string = 'zh'
): number {
  const model = EXPANSION_MODELS.find(
    (m) => m.sourceLang === sourceLang && m.targetLang === targetLang
  );

  if (model) {
    const hasChinese = /[\u4e00-\u9fa5]/.test(text);
    const hasEnglish = /[a-zA-Z]/.test(text);
    const hasJapanese = /[\u3040-\u309f\u30a0-\u30ff]/.test(text);
    const hasKorean = /[\uac00-\ud7af]/.test(text);

    if (hasChinese && targetLang === 'en') return model.averageRatio;
    if (hasEnglish && targetLang === 'zh') return model.averageRatio;
    if (hasJapanese && targetLang === 'zh') return model.averageRatio;
    if (hasKorean && targetLang === 'zh') return model.averageRatio;
  }

  const chineseCount = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
  const englishCount = (text.match(/[a-zA-Z]/g) || []).length;
  const totalChars = text.replace(/\s/g, '').length;

  if (totalChars === 0) return 1.0;

  const chineseRatio = chineseCount / totalChars;
  const englishRatio = englishCount / totalChars;

  if (targetLang === 'zh') {
    if (englishRatio > 0.5) return 0.8;
    if (chineseRatio > 0.5) return 1.0;
  }

  if (targetLang === 'en') {
    if (chineseRatio > 0.5) return 1.5;
    if (englishRatio > 0.5) return 1.0;
  }

  return 1.0;
}

function isValidTextBlock(block: TextBlock, pageHeight: number, pageWidth: number): boolean {
  const text = block.text.trim();
  if (!text || text.length === 0) return false;

  const isWhitespaceOnly = /^[\s\n\r\t]+$/.test(text);
  if (isWhitespaceOnly) return false;

  if (block.width <= 0 || block.height <= 0) return false;

  if (block.blockType === 'watermark') return false;

  if (block.blockType === 'formula' && !block.text.match(/[a-zA-Z\u4e00-\u9fa5]/)) {
    return false;
  }

  const isOnlyNumbers = /^[\d\s.,\-+×÷=]+$/.test(text);
  if (isOnlyNumbers && text.length < 5) return false;

  const isOnlySymbols = /^[^\w\u4e00-\u9fa5\s]+$/.test(text);
  if (isOnlySymbols) return false;

  return true;
}

function shouldMergeWithPrevious(
  current: TextBlock,
  previous: TextBlock,
  threshold: number
): boolean {
  if (current.blockType === 'table-cell' || previous.blockType === 'table-cell') {
    return false;
  }

  if (current.blockType !== previous.blockType) {
    return false;
  }

  if (Math.abs(current.y - previous.y) > threshold) return false;

  const horizontalGap = current.x - (previous.x + previous.width);
  if (horizontalGap < 0 || horizontalGap > threshold) return false;

  const heightDiff = Math.abs(current.height - previous.height);
  const maxHeight = Math.max(current.height, previous.height);
  if (heightDiff / maxHeight > 0.2) return false;

  const fontSizeDiff = Math.abs(current.style.fontSize - previous.style.fontSize);
  if (fontSizeDiff > 2) return false;

  return true;
}

interface RawTextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontName: string;
  fontSize: number;
  color: { r: number; g: number; b: number };
  transform: number[];
}

async function extractRawTextItems(
  page: pdfjsLib.PDFPageProxy
): Promise<RawTextItem[]> {
  const textContent = await page.getTextContent();
  const items: RawTextItem[] = [];

  for (const item of textContent.items) {
    if (!('str' in item) || !item.str) continue;

    const tx = item.transform[4];
    const ty = item.transform[5];

    const rawItem = item as Record<string, unknown>;

    let color = { r: 0, g: 0, b: 0 };
    if (rawItem.color && typeof rawItem.color === 'object') {
      const c = rawItem.color as Record<string, number>;
      color = {
        r: Math.max(0, Math.min(1, c.r ?? 0)),
        g: Math.max(0, Math.min(1, c.g ?? 0)),
        b: Math.max(0, Math.min(1, c.b ?? 0)),
      };
    }

    const fontName = (rawItem.fontName as string) || 'Helvetica';
    const fontSize = (rawItem.fontSize as number) || 12;

    items.push({
      text: item.str,
      x: tx,
      y: ty,
      width: item.width || item.str.length * fontSize * 0.5,
      height: item.height || fontSize * 1.2,
      fontName,
      fontSize,
      color,
      transform: item.transform,
    });
  }

  return items;
}

async function extractImages(page: pdfjsLib.PDFPageProxy): Promise<ImageInfo[]> {
  const images: ImageInfo[] = [];

  try {
    const operatorList = await page.getOperatorList();

    for (let i = 0; i < operatorList.fnArray.length; i++) {
      const fn = operatorList.fnArray[i];
      const args = operatorList.argsArray[i];

      if (fn === pdfjsLib.OPS.paintImageXObject || fn === pdfjsLib.OPS.paintXObject) {
        const imageName = args[0] as string;

        images.push({
          id: generateId('img'),
          x: 0,
          y: 0,
          width: 100,
          height: 100,
          rotation: 0,
          zIndex: globalZIndexCounter++,
          preserveExactly: true,
        });
      }
    }
  } catch (error) {
    console.warn('Failed to extract images:', error);
  }

  return images;
}

async function extractGraphics(page: pdfjsLib.PDFPageProxy): Promise<VectorGraphics[]> {
  const graphics: VectorGraphics[] = [];

  try {
    const operatorList = await page.getOperatorList();

    for (let i = 0; i < operatorList.fnArray.length; i++) {
      const fn = operatorList.fnArray[i];
      const args = operatorList.argsArray[i];

      if (fn === pdfjsLib.OPS.moveTo || fn === pdfjsLib.OPS.lineTo) {
        graphics.push({
          id: generateId('gfx'),
          type: 'line',
          x: args[0] as number,
          y: args[1] as number,
          zIndex: globalZIndexCounter++,
          preserveExactly: true,
        });
      }

      if (fn === pdfjsLib.OPS.rectangle) {
        graphics.push({
          id: generateId('gfx'),
          type: 'rect',
          x: args[0] as number,
          y: args[1] as number,
          width: args[2] as number,
          height: args[3] as number,
          zIndex: globalZIndexCounter++,
          preserveExactly: true,
        });
      }
    }
  } catch (error) {
    console.warn('Failed to extract graphics:', error);
  }

  return graphics;
}

function detectColumns(blocks: TextBlock[], pageWidth: number): ColumnInfo[] {
  const columns: ColumnInfo[] = [];

  const sortedByX = [...blocks].sort((a, b) => a.x - b.x);

  const xPositions = sortedByX.map((b) => b.x);
  const gaps: number[] = [];

  for (let i = 1; i < xPositions.length; i++) {
    gaps.push(xPositions[i] - xPositions[i - 1]);
  }

  const avgGap = gaps.length > 0 ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;
  const largeGaps = gaps.filter((g) => g > avgGap * 3);

  if (largeGaps.length > 0 && sortedByX.length > 5) {
    const columnCount = largeGaps.length + 1;
    const columnWidth = pageWidth / columnCount;

    for (let i = 0; i < columnCount; i++) {
      columns.push({
        id: generateId('col'),
        x: i * columnWidth,
        y: 0,
        width: columnWidth,
        height: 0,
        columnIndex: i,
        textBlockIds: [],
      });
    }
  }

  return columns;
}

function detectTables(blocks: TextBlock[], graphics: VectorGraphics[]): TableInfo[] {
  const tables: TableInfo[] = [];

  const rectangles = graphics.filter((g) => g.type === 'rect' && g.width && g.height);

  for (const rect of rectangles) {
    if (rect.width! > 100 && rect.height! > 50) {
      const cellsInRect = blocks.filter(
        (b) =>
          b.x >= rect.x &&
          b.x + b.width <= rect.x + rect.width! &&
          b.y >= rect.y &&
          b.y + b.height <= rect.y + rect.height!
      );

      if (cellsInRect.length >= 2) {
        const tableId = generateId('tbl');

        cellsInRect.forEach((cell) => {
          cell.blockType = 'table-cell';
          cell.containerRisk = 'table-cell';
          cell.tableId = tableId;
        });

        tables.push({
          id: tableId,
          x: rect.x,
          y: rect.y,
          width: rect.width!,
          height: rect.height!,
          rows: 0,
          cols: 0,
          cells: [],
          zIndex: rect.zIndex,
          preserveStructure: true,
        });
      }
    }
  }

  return tables;
}

function detectWatermarks(
  blocks: TextBlock[],
  pageWidth: number,
  pageHeight: number
): WatermarkInfo[] {
  const watermarks: WatermarkInfo[] = [];

  for (const block of blocks) {
    const centerX = block.x + block.width / 2;
    const centerY = block.y + block.height / 2;
    const relativeX = centerX / pageWidth;
    const relativeY = centerY / pageHeight;

    const isCentered = relativeX > 0.35 && relativeX < 0.65 && relativeY > 0.35 && relativeY < 0.65;

    const isLargeDiagonal =
      block.rotation !== 0 &&
      block.style.fontSize > 30 &&
      block.style.fontColor.a !== undefined &&
      block.style.fontColor.a < 0.3;

    if (isCentered && (isLargeDiagonal || block.style.fontColor.a !== undefined)) {
      watermarks.push({
        id: generateId('wm'),
        text: block.text,
        x: block.x,
        y: block.y,
        width: block.width,
        height: block.height,
        rotation: block.rotation,
        opacity: block.style.fontColor.a || 1,
        zIndex: block.zIndex,
      });

      block.blockType = 'watermark';
      block.isTranslatable = false;
    }
  }

  return watermarks;
}

function detectBackground(page: pdfjsLib.PDFPageProxy): BackgroundLayer | null {
  return {
    type: 'color',
    color: { r: 1, g: 1, b: 1 },
    zIndex: -1,
  };
}

function calculateMargins(blocks: TextBlock[], pageWidth: number, pageHeight: number): {
  top: number;
  right: number;
  bottom: number;
  left: number;
} {
  if (blocks.length === 0) {
    return { top: 50, right: 50, bottom: 50, left: 50 };
  }

  const minX = Math.min(...blocks.map((b) => b.x));
  const maxX = Math.max(...blocks.map((b) => b.x + b.width));
  const minY = Math.min(...blocks.map((b) => b.y));
  const maxY = Math.max(...blocks.map((b) => b.y + b.height));

  return {
    left: minX,
    right: pageWidth - maxX,
    top: minY,
    bottom: pageHeight - maxY,
  };
}

function mergeTextBlocks(
  blocks: TextBlock[],
  options: {
    horizontalMergeThreshold: number;
    verticalAlignThreshold: number;
  }
): TextBlock[] {
  if (blocks.length === 0) return [];

  const sorted = [...blocks].sort((a, b) => {
    if (Math.abs(a.y - b.y) > options.verticalAlignThreshold) {
      return b.y - a.y;
    }
    return a.x - b.x;
  });

  const merged: TextBlock[] = [];
  let current = { ...sorted[0] };

  for (let i = 1; i < sorted.length; i++) {
    const next = sorted[i];

    if (shouldMergeWithPrevious(next, current, options.horizontalMergeThreshold)) {
      const gap = next.x - (current.x + current.width);
      current.text = current.text + ' '.repeat(Math.ceil(gap / (current.style.fontSize * 0.3))) + next.text;
      current.width = (next.x + next.width) - current.x;
      current.height = Math.max(current.height, next.height);
      current.style.charSpacing = 0;
    } else {
      merged.push(current);
      current = { ...next };
    }
  }

  merged.push(current);

  return merged;
}

export async function parsePDF(
  data: ArrayBuffer | Uint8Array,
  onProgress?: (current: number, total: number) => void,
  sourceLang: string = 'auto',
  targetLang: string = 'zh'
): Promise<ParsedPDF> {
  globalZIndexCounter = 0;

  const pdfData = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
  const pdf = await pdfjsLib.getDocument({ data: pdfData }).promise;
  const numPages = pdf.numPages;
  const pages: ParsedPage[] = [];

  for (let i = 1; i <= numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 1.0 });

    const rawItems = await extractRawTextItems(page);

    const rawBlocks: TextBlock[] = rawItems.map((item) => {
      const style = createTextStyle(item.fontName, item.fontSize, item.color);

      const tempBlock = {
        text: item.text,
        y: item.y,
        height: item.height,
        width: item.width,
        style,
        x: item.x,
      };

      const blockType = detectTextBlockType(tempBlock, viewport.height);
      const containerRisk = detectContainerRisk(tempBlock, viewport.width);
      const expansionRatio = calculateExpansionRatio(item.text, sourceLang, targetLang);

      return {
        id: generateId('tb'),
        text: item.text,
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        style,
        pageNumber: i,
        rotation: 0,
        transformMatrix: item.transform,
        blockType,
        containerRisk,
        isTranslatable: blockType !== 'watermark' && blockType !== 'formula',
        expansionRatio,
        zIndex: globalZIndexCounter++,
      };
    });

    const mergedBlocks = mergeTextBlocks(rawBlocks, {
      horizontalMergeThreshold: TRANSLATION_CONSTRAINTS.MERGE_HORIZONTAL_THRESHOLD,
      verticalAlignThreshold: TRANSLATION_CONSTRAINTS.MERGE_VERTICAL_THRESHOLD,
    });

    const images = await extractImages(page);
    const graphics = await extractGraphics(page);

    const columns = detectColumns(mergedBlocks, viewport.width);
    const tables = detectTables(mergedBlocks, graphics);
    const watermarks = detectWatermarks(mergedBlocks, viewport.width, viewport.height);
    const background = detectBackground(page);
    const margins = calculateMargins(mergedBlocks, viewport.width, viewport.height);

    const validBlocks = mergedBlocks.filter((block) =>
      isValidTextBlock(block, viewport.height, viewport.width)
    );

    const layoutType: 'single-column' | 'multi-column' | 'mixed' =
      columns.length > 1 ? 'multi-column' : 'single-column';

    const parsedPage: ParsedPage = {
      pageNumber: i,
      width: viewport.width,
      height: viewport.height,
      textBlocks: validBlocks,
      images,
      graphics,
      tables,
      formulas: [],
      columns,
      watermarks,
      background,
      margins,
      layoutType,
    };

    pages.push(parsedPage);

    if (onProgress) {
      onProgress(i, numPages);
    }
  }

  let metadata: ParsedPDF['metadata'] = {};
  try {
    const meta = await pdf.getMetadata();
    const info = meta.info as Record<string, string> | undefined;
    metadata = {
      title: info?.Title,
      author: info?.Author,
      creator: info?.Creator,
      producer: info?.Producer,
      creationDate: info?.CreationDate,
    };
  } catch {
    console.warn('Failed to extract PDF metadata');
  }

  return {
    totalPages: numPages,
    pages,
    metadata,
    globalZIndex: globalZIndexCounter,
  };
}

export async function parsePDFFile(
  file: File,
  onProgress?: (current: number, total: number) => void,
  sourceLang?: string,
  targetLang?: string
): Promise<ParsedPDF> {
  const arrayBuffer = await file.arrayBuffer();
  return parsePDF(arrayBuffer, onProgress, sourceLang, targetLang);
}
