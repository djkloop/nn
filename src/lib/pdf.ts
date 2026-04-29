import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

export interface PDFPage {
  pageNumber: number;
  text: string;
  width: number;
  height: number;
}

export async function extractTextFromPDF(file: File): Promise<PDFPage[]> {
  const arrayBuffer = await file.arrayBuffer();
  const clonedArrayBuffer = arrayBuffer.slice(0);
  const pdf = await pdfjsLib.getDocument({ data: clonedArrayBuffer }).promise;

  const pages: PDFPage[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const viewport = page.getViewport({ scale: 1.0 });

    const textItems = textContent.items as Array<{ str?: string }>;
    const text = textItems
      .map((item) => item.str || '')
      .join(' ');

    pages.push({
      pageNumber: i,
      text: text.trim(),
      width: viewport.width,
      height: viewport.height
    });
  }

  return pages;
}

export async function extractTextFromPDFFromArrayBuffer(data: ArrayBuffer): Promise<PDFPage[]> {
  const clonedData = data.slice(0);
  const pdf = await pdfjsLib.getDocument({ data: clonedData }).promise;

  const pages: PDFPage[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const viewport = page.getViewport({ scale: 1.0 });

    const textItems = textContent.items as Array<{ str?: string }>;
    const text = textItems
      .map((item) => item.str || '')
      .join(' ');

    pages.push({
      pageNumber: i,
      text: text.trim(),
      width: viewport.width,
      height: viewport.height
    });
  }

  return pages;
}

export function getFileSizeMB(file: File): number {
  return file.size / (1024 * 1024);
}

export function isValidPDF(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}