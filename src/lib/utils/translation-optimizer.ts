import type { TextBlock } from '@/lib/pdf/types';
import type { TranslationStrategy, RiskAssessment } from './text-preprocessor';

export interface TranslationPrompt {
  systemPrompt: string;
  userPrompt: string;
  constraints: string[];
  maxOutputLength?: number;
}

export interface TerminologyEntry {
  source: string;
  target: string;
  context?: string;
}

const TERMINOLOGY_DATABASE: TerminologyEntry[] = [
  { source: 'API', target: 'API' },
  { source: 'SDK', target: 'SDK' },
  { source: 'HTTP', target: 'HTTP' },
  { source: 'JSON', target: 'JSON' },
  { source: 'XML', target: 'XML' },
  { source: 'HTML', target: 'HTML' },
  { source: 'CSS', target: 'CSS' },
  { source: 'JavaScript', target: 'JavaScript' },
  { source: 'TypeScript', target: 'TypeScript' },
  { source: 'Python', target: 'Python' },
  { source: 'Java', target: 'Java' },
  { source: 'database', target: '数据库' },
  { source: 'server', target: '服务器' },
  { source: 'client', target: '客户端' },
  { source: 'interface', target: '接口' },
  { source: 'function', target: '函数' },
  { source: 'variable', target: '变量' },
  { source: 'parameter', target: '参数' },
  { source: 'algorithm', target: '算法' },
  { source: 'performance', target: '性能' },
];

const BASE_SYSTEM_PROMPT = `你是一位专业的技术文档翻译专家。你的任务是将文本翻译成目标语言，同时遵循以下严格规则：

1. 语义完整性：保持原文的核心含义和逻辑结构
2. 句式精简：使用简洁明了的表达方式
3. 删减冗余：去除不必要的修饰词和语气助词
4. 不扩写：不添加原文没有的解释或备注
5. 专业术语：保持技术术语的准确性
6. 格式要求：只输出翻译结果，不要添加任何额外内容`;

const COMPACT_SYSTEM_PROMPT = `${BASE_SYSTEM_PROMPT}

额外要求（紧凑模式）：
- 使用最简洁的表达方式
- 优先选择短词和短语
- 合并可省略的修饰成分
- 确保译文长度不超过原文的120%`;

const ULTRA_COMPACT_SYSTEM_PROMPT = `${BASE_SYSTEM_PROMPT}

额外要求（超紧凑模式）：
- 极度精简，只保留核心信息
- 使用最短的词汇和表达
- 删除所有非必要的修饰词
- 确保译文长度不超过原文的100%`;

const EXTREME_COMPACT_SYSTEM_PROMPT = `${BASE_SYSTEM_PROMPT}

额外要求（极限紧凑模式）：
- 仅保留最关键的核心含义
- 使用最简短的表达方式
- 大幅压缩句子结构
- 确保译文长度不超过原文的80%
- 可以适当省略次要信息`;

const OUTPUT_FORMAT_INSTRUCTION = `
输出格式要求：
- 不要添加任何引号、括号或标记符号
- 不要添加换行符
- 不要添加翻译说明或注释
- 只输出纯翻译文本`;

const NO_EXPLANATION_RULE = `
严格禁止：
- 不要解释翻译选择
- 不要添加"翻译："等前缀
- 不要添加任何形式的说明`;

export function buildTranslationPrompt(
  text: string,
  sourceLang: string,
  targetLang: string,
  strategy: TranslationStrategy,
  riskAssessment?: RiskAssessment
): TranslationPrompt {
  const constraints: string[] = [];
  let systemPrompt = BASE_SYSTEM_PROMPT;
  let maxOutputLength: number | undefined;

  switch (strategy) {
    case 'extreme-compact':
      systemPrompt = EXTREME_COMPACT_SYSTEM_PROMPT;
      maxOutputLength = Math.floor(text.length * 0.8);
      constraints.push('极限压缩模式');
      break;
    case 'ultra-compact':
      systemPrompt = ULTRA_COMPACT_SYSTEM_PROMPT;
      maxOutputLength = Math.floor(text.length * 1.0);
      constraints.push('超紧凑模式');
      break;
    case 'compact':
      systemPrompt = COMPACT_SYSTEM_PROMPT;
      maxOutputLength = Math.floor(text.length * 1.2);
      constraints.push('紧凑模式');
      break;
    default:
      maxOutputLength = Math.floor(text.length * 1.5);
  }

  if (riskAssessment) {
    if (riskAssessment.riskFactors.includes('窄容器')) {
      constraints.push('窄容器约束：译文必须非常紧凑');
      maxOutputLength = Math.min(maxOutputLength || text.length, Math.floor(text.length * 0.9));
    }
    if (riskAssessment.riskFactors.includes('表格单元格')) {
      constraints.push('表格单元格约束：保持极简，避免换行');
      maxOutputLength = Math.min(maxOutputLength || text.length, Math.floor(text.length * 0.85));
    }
    if (riskAssessment.riskFactors.includes('侧边栏')) {
      constraints.push('侧边栏约束：适度精简');
    }
  }

  const terminologyContext = buildTerminologyContext(text);
  const userPrompt = buildUserPrompt(text, sourceLang, targetLang, terminologyContext);

  return {
    systemPrompt: systemPrompt + OUTPUT_FORMAT_INSTRUCTION + NO_EXPLANATION_RULE,
    userPrompt,
    constraints,
    maxOutputLength,
  };
}

function buildTerminologyContext(text: string): string {
  const relevantTerms: TerminologyEntry[] = [];

  for (const term of TERMINOLOGY_DATABASE) {
    if (text.toLowerCase().includes(term.source.toLowerCase())) {
      relevantTerms.push(term);
    }
  }

  if (relevantTerms.length === 0) return '';

  const termList = relevantTerms
    .map((t) => `${t.source} → ${t.target}`)
    .join('\n');

  return `\n\n术语对照表：\n${termList}`;
}

function buildUserPrompt(
  text: string,
  sourceLang: string,
  targetLang: string,
  terminologyContext: string
): string {
  const sourceLangName = getLanguageName(sourceLang);
  const targetLangName = getLanguageName(targetLang);

  return `请将以下${sourceLangName}文本翻译成${targetLangName}：${terminologyContext}

原文：
${text}

翻译结果：`;
}

function getLanguageName(langCode: string): string {
  const names: Record<string, string> = {
    zh: '中文',
    en: '英文',
    ja: '日文',
    ko: '韩文',
    auto: '自动检测',
  };
  return names[langCode] || langCode;
}

export function buildBatchTranslationPrompt(
  blocks: TextBlock[],
  sourceLang: string,
  targetLang: string,
  strategyMap: Map<string, TranslationStrategy>,
  riskMap: Map<string, RiskAssessment>
): TranslationPrompt {
  const constraints: string[] = [];
  let totalMaxLength = 0;

  const batchItems = blocks.map((block) => {
    const strategy = strategyMap.get(block.id) || 'normal';
    const risk = riskMap.get(block.id);

    if (strategy !== 'normal') {
      constraints.push(`块 ${block.id}: ${strategy} 模式`);
    }

    const estimatedLength = risk?.estimatedExpansion
      ? Math.floor(block.text.length * risk.estimatedExpansion)
      : Math.floor(block.text.length * 1.3);

    totalMaxLength += estimatedLength;

    return `[ID:${block.id}]\n${block.text}`;
  });

  const systemPrompt = `${BASE_SYSTEM_PROMPT}

批量翻译规则：
- 每个文本块用 [ID:xxx] 标识
- 翻译结果保持相同的ID格式
- 按原顺序输出
- 各块之间用空行分隔`;

  const userPrompt = `请将以下文本块翻译成${getLanguageName(targetLang)}：

${batchItems.join('\n\n')}

翻译结果（保持ID格式）：`;

  return {
    systemPrompt: systemPrompt + OUTPUT_FORMAT_INSTRUCTION,
    userPrompt,
    constraints,
    maxOutputLength: totalMaxLength,
  };
}

export function optimizePromptForRetranslation(
  originalText: string,
  previousTranslation: string,
  overflowAmount: number,
  containerWidth: number
): TranslationPrompt {
  const compressionRatio = containerWidth / (containerWidth + overflowAmount);
  let strategy: TranslationStrategy = 'compact';

  if (compressionRatio < 0.7) {
    strategy = 'extreme-compact';
  } else if (compressionRatio < 0.85) {
    strategy = 'ultra-compact';
  }

  const systemPrompt = strategy === 'extreme-compact'
    ? EXTREME_COMPACT_SYSTEM_PROMPT
    : strategy === 'ultra-compact'
      ? ULTRA_COMPACT_SYSTEM_PROMPT
      : COMPACT_SYSTEM_PROMPT;

  const userPrompt = `原文本：
${originalText}

前次翻译（过长）：
${previousTranslation}

问题：译文超出容器 ${(overflowAmount / containerWidth * 100).toFixed(1)}%

请重新翻译，使用更简洁的表达，确保译文长度大幅缩短：`;

  return {
    systemPrompt: systemPrompt + OUTPUT_FORMAT_INSTRUCTION + NO_EXPLANATION_RULE,
    userPrompt,
    constraints: ['二次优化', `目标压缩率: ${(compressionRatio * 100).toFixed(0)}%`],
    maxOutputLength: Math.floor(previousTranslation.length * compressionRatio),
  };
}

export function buildSpecializedPrompt(
  text: string,
  blockType: string,
  sourceLang: string,
  targetLang: string
): TranslationPrompt {
  let specializedInstruction = '';

  switch (blockType) {
    case 'title':
      specializedInstruction = `
标题翻译要求：
- 保持简洁有力
- 突出核心主题
- 适合作为标题`;
      break;
    case 'table-cell':
      specializedInstruction = `
表格单元格翻译要求：
- 极度精简
- 避免换行
- 保持数据对齐`;
      break;
    case 'footnote':
      specializedInstruction = `
脚注翻译要求：
- 保持简短
- 突出关键信息
- 适合小字体显示`;
      break;
    case 'caption':
      specializedInstruction = `
图注/表注翻译要求：
- 简洁描述
- 突出重点
- 适合作为说明文字`;
      break;
    case 'list-item':
      specializedInstruction = `
列表项翻译要求：
- 保持条理清晰
- 适合列表格式
- 简洁明了`;
      break;
  }

  const systemPrompt = BASE_SYSTEM_PROMPT + specializedInstruction + OUTPUT_FORMAT_INSTRUCTION;
  const terminologyContext = buildTerminologyContext(text);
  const userPrompt = buildUserPrompt(text, sourceLang, targetLang, terminologyContext);

  return {
    systemPrompt,
    userPrompt,
    constraints: [`特殊类型: ${blockType}`],
    maxOutputLength: Math.floor(text.length * 1.3),
  };
}

export function validateTranslationOutput(
  originalText: string,
  translatedText: string,
  maxLength?: number
): {
  isValid: boolean;
  issues: string[];
  suggestedAction?: 'retry' | 'trim' | 'accept';
} {
  const issues: string[] = [];

  if (!translatedText || translatedText.trim().length === 0) {
    return {
      isValid: false,
      issues: ['翻译结果为空'],
      suggestedAction: 'retry',
    };
  }

  if (translatedText.startsWith('[翻译失败]') || translatedText.startsWith('[Translation failed]')) {
    return {
      isValid: false,
      issues: ['翻译失败标记'],
      suggestedAction: 'retry',
    };
  }

  if (maxLength && translatedText.length > maxLength) {
    const overflowRatio = (translatedText.length - maxLength) / maxLength;
    issues.push(`译文超出限制 ${overflowRatio * 100}%`);

    if (overflowRatio > 0.3) {
      return {
        isValid: false,
        issues,
        suggestedAction: 'retry',
      };
    }
    return {
      isValid: true,
      issues,
      suggestedAction: 'trim',
    };
  }

  const hasExplanation = translatedText.includes('翻译：') || 
    translatedText.includes('Translation:') ||
    translatedText.includes('注：') ||
    translatedText.includes('Note:');

  if (hasExplanation) {
    issues.push('译文包含解释性内容');
    return {
      isValid: false,
      issues,
      suggestedAction: 'retry',
    };
  }

  return {
    isValid: true,
    issues,
    suggestedAction: 'accept',
  };
}

export function cleanTranslationOutput(text: string): string {
  let cleaned = text.trim();

  cleaned = cleaned.replace(/^[「『"']+/, '');
  cleaned = cleaned.replace(/[」』"']+$/, '');

  cleaned = cleaned.replace(/^翻译[：:]\s*/i, '');
  cleaned = cleaned.replace(/^Translation[：:]\s*/i, '');

  cleaned = cleaned.replace(/\n+/g, ' ');

  cleaned = cleaned.trim();

  return cleaned;
}
