import type { ParsedPDF, TextBlock, TextMapping, ParsedPage } from '@/lib/pdf/types';
import { parsePDF } from '@/lib/pdf/parser';
import { preprocessTextBlocks, groupBlocksByRisk, type PreprocessResult, type RiskAssessment } from '@/lib/utils/text-preprocessor';
import {
  buildTranslationPrompt,
  buildBatchTranslationPrompt,
  validateTranslationOutput,
  cleanTranslationOutput,
} from '@/lib/utils/translation-optimizer';
import type { TranslationStrategy } from '@/lib/utils/text-preprocessor';
import { createMapping, groupMappingsByPage, calculateMappingStatistics } from '@/lib/utils/text-mapper';
import { translateAndRenderPDF, type RenderCallbacks, type RenderProgress } from '@/lib/pdf/renderer';
import { handleOverflowWithFallback } from '@/lib/utils/overflow-handler';
import { detectSpecialScene, applySpecialSceneHandling } from '@/lib/utils/special-scenes';
import { loadBestAvailableFont } from '@/lib/utils/font-loader';

export interface TranslationProgress {
  phase: 'parsing' | 'preprocessing' | 'translating' | 'rendering' | 'complete' | 'error';
  currentStep: number;
  totalSteps: number;
  message: string;
  percentage: number;
}

export interface TranslationResult {
  success: boolean;
  pdfBytes?: Uint8Array;
  statistics: {
    totalPages: number;
    totalBlocks: number;
    translatedBlocks: number;
    overflowCount: number;
    avgCompressionLevel: number;
    highRiskBlocks: number;
  };
  errors: string[];
}

export interface TranslationOptions {
  sourceLang: string;
  targetLang: string;
  provider: string;
  enablePreprocessing: boolean;
  enableOverflowDetection: boolean;
  enableSpecialScenes: boolean;
  maxRetries: number;
}

const DEFAULT_OPTIONS: TranslationOptions = {
  sourceLang: 'auto',
  targetLang: 'zh',
  provider: 'openai',
  enablePreprocessing: true,
  enableOverflowDetection: true,
  enableSpecialScenes: true,
  maxRetries: 3,
};

export class PDFTranslationController {
  private options: TranslationOptions;
  private onProgress?: (progress: TranslationProgress) => void;
  private translateFn?: (text: string, options: {
    sourceLang: string;
    targetLang: string;
    provider: string;
    strategy?: TranslationStrategy;
    maxOutputLength?: number;
  }) => Promise<string>;

  constructor(
    options: Partial<TranslationOptions> = {},
    onProgress?: (progress: TranslationProgress) => void,
    translateFn?: (text: string, options: {
      sourceLang: string;
      targetLang: string;
      provider: string;
      strategy?: TranslationStrategy;
      maxOutputLength?: number;
    }) => Promise<string>
  ) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
    this.onProgress = onProgress;
    this.translateFn = translateFn;
  }

  private reportProgress(
    phase: TranslationProgress['phase'],
    currentStep: number,
    totalSteps: number,
    message: string
  ): void {
    if (this.onProgress) {
      const percentage = totalSteps > 0 ? Math.round((currentStep / totalSteps) * 100) : 0;
      this.onProgress({
        phase,
        currentStep,
        totalSteps,
        message,
        percentage,
      });
    }
  }

  async parse(arrayBuffer: ArrayBuffer): Promise<ParsedPDF> {
    this.reportProgress('parsing', 0, 100, '正在解析PDF结构...');

    const parsed = await parsePDF(
      arrayBuffer,
      (current, total) => {
        this.reportProgress('parsing', current, total, `正在解析第 ${current}/${total} 页`);
      },
      this.options.sourceLang,
      this.options.targetLang
    );

    this.reportProgress('parsing', 100, 100, 'PDF解析完成');
    return parsed;
  }

  async preprocess(parsed: ParsedPDF): Promise<{
    preprocessedBlocks: Map<number, TextBlock[]>;
    riskAssessments: Map<string, RiskAssessment>;
    strategyMap: Map<string, TranslationStrategy>;
  }> {
    this.reportProgress('preprocessing', 0, parsed.pages.length, '正在预处理文本块...');

    const preprocessedBlocks = new Map<number, TextBlock[]>();
    const riskAssessments = new Map<string, RiskAssessment>();
    const strategyMap = new Map<string, TranslationStrategy>();

    for (let i = 0; i < parsed.pages.length; i++) {
      const page = parsed.pages[i];

      const preprocessResult = preprocessTextBlocks(page.textBlocks, {
        sourceLang: this.options.sourceLang,
        targetLang: this.options.targetLang,
      });

      preprocessedBlocks.set(page.pageNumber, preprocessResult.blocks);

      for (const [blockId, assessment] of preprocessResult.riskBlocks) {
        riskAssessments.set(blockId, assessment);
        strategyMap.set(blockId, assessment.recommendedStrategy);
      }

      this.reportProgress(
        'preprocessing',
        i + 1,
        parsed.pages.length,
        `预处理第 ${i + 1}/${parsed.pages.length} 页`
      );
    }

    this.reportProgress('preprocessing', parsed.pages.length, parsed.pages.length, '预处理完成');
    return { preprocessedBlocks, riskAssessments, strategyMap };
  }

  async translate(
    preprocessedBlocks: Map<number, TextBlock[]>,
    strategyMap: Map<string, TranslationStrategy>,
    riskAssessments: Map<string, RiskAssessment>
  ): Promise<Map<number, TextMapping[]>> {
    if (!this.translateFn) {
      throw new Error('Translation function not provided');
    }

    const allBlocks: TextBlock[] = [];
    for (const blocks of preprocessedBlocks.values()) {
      allBlocks.push(...blocks);
    }

    const totalBlocks = allBlocks.length;
    this.reportProgress('translating', 0, totalBlocks, '开始翻译...');

    const translatedTexts = new Map<string, string>();
    let translatedCount = 0;

    const batchSize = 10;
    for (let i = 0; i < allBlocks.length; i += batchSize) {
      const batch = allBlocks.slice(i, i + batchSize);

      const batchPromises = batch.map(async (block) => {
        const strategy = strategyMap.get(block.id) || 'normal';
        const assessment = riskAssessments.get(block.id);

        const prompt = buildTranslationPrompt(
          block.text,
          this.options.sourceLang,
          this.options.targetLang,
          strategy,
          assessment
        );

        try {
          const translated = await this.translateFn!(block.text, {
            sourceLang: this.options.sourceLang,
            targetLang: this.options.targetLang,
            provider: this.options.provider,
            strategy,
            maxOutputLength: prompt.maxOutputLength,
          });

          const cleaned = cleanTranslationOutput(translated);
          const validation = validateTranslationOutput(block.text, cleaned, prompt.maxOutputLength);

          if (validation.isValid || validation.suggestedAction === 'accept') {
            return { blockId: block.id, text: cleaned, success: true };
          } else {
            return { blockId: block.id, text: block.text, success: false };
          }
        } catch (error) {
          console.error(`Translation failed for block ${block.id}:`, error);
          return { blockId: block.id, text: block.text, success: false };
        }
      });

      const results = await Promise.all(batchPromises);

      for (const result of results) {
        if (result.success) {
          translatedTexts.set(result.blockId, result.text);
        }
        translatedCount++;
        this.reportProgress(
          'translating',
          translatedCount,
          totalBlocks,
          `已翻译 ${translatedCount}/${totalBlocks} 个文本块`
        );
      }
    }

    const mappingsByPage = new Map<number, TextMapping[]>();

    for (const [pageNum, blocks] of preprocessedBlocks) {
      const pageMappings: TextMapping[] = [];

      for (const block of blocks) {
        const translatedText = translatedTexts.get(block.id) || block.text;

        pageMappings.push({
          originalBlock: block,
          translatedText,
          mappingRatio: translatedText.length / block.text.length,
          adjustment: {
            adjustedFontSize: block.style.fontSize,
            adjustedCharSpacing: 0,
            adjustedLineHeight: block.style.lineHeight,
            adjustedWordSpacing: 0,
            strategy: 'none',
            compressionLevel: 0,
          },
          overflowDetected: false,
          retryCount: 0,
        });
      }

      mappingsByPage.set(pageNum, pageMappings);
    }

    this.reportProgress('translating', totalBlocks, totalBlocks, '翻译完成');
    return mappingsByPage;
  }

  async render(
    arrayBuffer: ArrayBuffer,
    mappingsByPage: Map<number, TextMapping[]>
  ): Promise<Uint8Array> {
    this.reportProgress('rendering', 0, 100, '开始渲染翻译后的PDF...');

    const pdfBytes = await translateAndRenderPDF({
      originalArrayBuffer: arrayBuffer,
      allMappings: mappingsByPage,
      callbacks: {
        onProgress: (progress: RenderProgress) => {
          this.reportProgress(
            'rendering',
            progress.blocksProcessed,
            progress.totalBlocks,
            `渲染第 ${progress.currentPage}/${progress.totalPages} 页`
          );
        },
        onOverflowDetected: (blockId, overflow) => {
          console.warn(`Overflow detected in block ${blockId}:`, overflow);
        },
      },
    });

    this.reportProgress('rendering', 100, 100, '渲染完成');
    return pdfBytes;
  }

  async translatePDF(arrayBuffer: ArrayBuffer): Promise<TranslationResult> {
    const errors: string[] = [];

    try {
      const parsed = await this.parse(arrayBuffer);

      const { preprocessedBlocks, riskAssessments, strategyMap } = await this.preprocess(parsed);

      const mappingsByPage = await this.translate(preprocessedBlocks, strategyMap, riskAssessments);

      const pdfBytes = await this.render(arrayBuffer, mappingsByPage);

      const allMappings: TextMapping[] = [];
      for (const mappings of mappingsByPage.values()) {
        allMappings.push(...mappings);
      }

      const stats = calculateMappingStatistics(allMappings);

      this.reportProgress('complete', 100, 100, '翻译完成');

      return {
        success: true,
        pdfBytes,
        statistics: {
          totalPages: parsed.totalPages,
          totalBlocks: stats.totalMappings,
          translatedBlocks: stats.totalMappings - stats.overflowCount,
          overflowCount: stats.overflowCount,
          avgCompressionLevel: stats.avgCompressionLevel,
          highRiskBlocks: stats.highRiskCount,
        },
        errors,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      errors.push(errorMessage);

      this.reportProgress('error', 0, 100, `翻译失败: ${errorMessage}`);

      return {
        success: false,
        statistics: {
          totalPages: 0,
          totalBlocks: 0,
          translatedBlocks: 0,
          overflowCount: 0,
          avgCompressionLevel: 0,
          highRiskBlocks: 0,
        },
        errors,
      };
    }
  }
}

export async function translatePDFFile(
  arrayBuffer: ArrayBuffer,
  options: Partial<TranslationOptions> = {},
  onProgress?: (progress: TranslationProgress) => void,
  translateFn?: (text: string, options: {
    sourceLang: string;
    targetLang: string;
    provider: string;
    strategy?: TranslationStrategy;
    maxOutputLength?: number;
  }) => Promise<string>
): Promise<TranslationResult> {
  const controller = new PDFTranslationController(options, onProgress, translateFn);
  return controller.translatePDF(arrayBuffer);
}
