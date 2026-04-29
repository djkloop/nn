import { PDFDocument, StandardFonts, type PDFFont } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

export interface FontLoadResult {
  font: PDFFont;
  isEmbedded: boolean;
  supportsChinese: boolean;
}

export interface FontLoaderOptions {
  embedChinese: boolean;
  fallbackToHelvetica: boolean;
}

const DEFAULT_OPTIONS: FontLoaderOptions = {
  embedChinese: true,
  fallbackToHelvetica: true,
};

const CHINESE_FONT_CDN_URLS = [
  'https://cdn.jsdelivr.net/npm/@fontsource/noto-sans-sc@5.0.3/files/noto-sans-sc-chinese-simplified-400-normal.woff2',
  'https://fonts.gstatic.com/s/notosanssc/v36/k3kCo84MPvpLmixcA63oeALhLOCT-8kKpA.woff2',
];

let cachedChineseFont: Uint8Array | null = null;

async function fetchChineseFont(): Promise<Uint8Array> {
  if (cachedChineseFont) {
    return cachedChineseFont;
  }

  for (const url of CHINESE_FONT_CDN_URLS) {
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

export async function loadChineseFont(
  pdfDoc: PDFDocument
): Promise<FontLoadResult> {
  try {
    const fontBytes = await fetchChineseFont();
    pdfDoc.registerFontkit(fontkit);
    const font = await pdfDoc.embedFont(fontBytes);

    return {
      font,
      isEmbedded: true,
      supportsChinese: true,
    };
  } catch (error) {
    console.warn('Failed to load Chinese font:', error);
    throw error;
  }
}

export async function loadHelvetica(
  pdfDoc: PDFDocument
): Promise<FontLoadResult> {
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  return {
    font,
    isEmbedded: false,
    supportsChinese: false,
  };
}

export async function loadBestAvailableFont(
  pdfDoc: PDFDocument,
  options: Partial<FontLoaderOptions> = {}
): Promise<FontLoadResult> {
  const opts: FontLoaderOptions = { ...DEFAULT_OPTIONS, ...options };

  if (opts.embedChinese) {
    try {
      return await loadChineseFont(pdfDoc);
    } catch {
      console.warn('Chinese font load failed, falling back to Helvetica');
    }
  }

  if (opts.fallbackToHelvetica) {
    return await loadHelvetica(pdfDoc);
  }

  throw new Error('No suitable font available');
}

export function registerFontkit(pdfDoc: PDFDocument): void {
  pdfDoc.registerFontkit(fontkit);
}

export function getFontForRendering(
  fontLoadResult: FontLoadResult,
  _originalFontName: string
): PDFFont {
  return fontLoadResult.font;
}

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

export function wrapTextToLines(
  text: string,
  maxWidth: number,
  font: PDFFont,
  fontSize: number
): string[] {
  const lines: string[] = [];
  let currentLine = '';
  let currentWidth = 0;

  for (const char of text) {
    const charWidth = measureTextWidth(char, font, fontSize);

    if (currentWidth + charWidth > maxWidth && currentLine.length > 0) {
      lines.push(currentLine);
      currentLine = char;
      currentWidth = charWidth;
    } else {
      currentLine += char;
      currentWidth += charWidth;
    }
  }

  if (currentLine.length > 0) {
    lines.push(currentLine);
  }

  return lines.length > 0 ? lines : [''];
}

export function calculateXOffset(
  blockX: number,
  blockWidth: number,
  text: string,
  font: PDFFont,
  fontSize: number,
  textAlign: 'left' | 'center' | 'right' | 'justify'
): number {
  const textWidth = measureTextWidth(text, font, fontSize);
  const availableWidth = blockWidth;

  switch (textAlign) {
    case 'center':
      return blockX + (availableWidth - textWidth) / 2;
    case 'right':
      return blockX + availableWidth - textWidth;
    case 'justify':
    case 'left':
    default:
      return blockX;
  }
}

export function selectCompactFont(
  originalFontName: string,
  fontSize: number
): string {
  const lowerName = originalFontName.toLowerCase();

  if (lowerName.includes('condensed') || lowerName.includes('narrow')) {
    return originalFontName;
  }

  if (lowerName.includes('arial')) {
    return 'Arial Narrow';
  }

  if (lowerName.includes('helvetica')) {
    return 'Helvetica';
  }

  return originalFontName;
}

export function estimateTextWidth(
  text: string,
  fontSize: number,
  isChinese: boolean
): number {
  if (isChinese) {
    return text.length * fontSize;
  }

  return text.length * fontSize * 0.5;
}

export function calculateOptimalFontSize(
  text: string,
  maxWidth: number,
  maxHeight: number,
  font: PDFFont,
  originalFontSize: number,
  minFontSize: number = 6
): number {
  let fontSize = originalFontSize;

  while (fontSize >= minFontSize) {
    const lines = wrapTextToLines(text, maxWidth, font, fontSize);
    const totalHeight = lines.length * fontSize * 1.4;

    if (totalHeight <= maxHeight) {
      return fontSize;
    }

    fontSize -= 0.5;
  }

  return minFontSize;
}
