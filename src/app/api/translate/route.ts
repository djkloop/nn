import { NextRequest, NextResponse } from 'next/server';
import { aiProviderFactory, type AIProvider, type TranslateOptions } from '@/lib/ai-providers';
import { PROVIDER_DEFAULT_MODELS } from '@/lib/ai-providers/types';

interface TranslateRequest {
  text: string;
  sourceLang?: string;
  targetLang?: string;
  provider?: AIProvider;
  model?: string;
  temperature?: number;
}

function initProviders() {
  const configs = [];

  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey && openaiKey !== 'your-openai-api-key') {
    configs.push({
      provider: 'openai' as AIProvider,
      apiKey: openaiKey,
      model: process.env.OPENAI_MODEL || PROVIDER_DEFAULT_MODELS.openai,
    });
  }

  const deepseekKey = process.env.DEEPSEEK_API_KEY;
  if (deepseekKey && deepseekKey !== 'your-deepseek-api-key') {
    configs.push({
      provider: 'deepseek' as AIProvider,
      apiKey: deepseekKey,
      model: process.env.DEEPSEEK_MODEL || PROVIDER_DEFAULT_MODELS.deepseek,
    });
  }

  const minimaxKey = process.env.MINIMAX_API_KEY;
  const minimaxGroupId = process.env.MINIMAX_GROUP_ID;
  if (minimaxKey && minimaxKey !== 'your-minimax-api-key' && minimaxGroupId && minimaxGroupId !== 'your-minimax-group-id') {
    const baseURL = `https://api.minimax.chat/v1/text/chatcompletion_v2?GroupId=${minimaxGroupId}`;
    configs.push({
      provider: 'minimax' as AIProvider,
      apiKey: minimaxKey,
      baseURL,
      model: process.env.MINIMAX_MODEL || PROVIDER_DEFAULT_MODELS.minimax,
    });
  }

  const zhipuKey = process.env.ZHIPU_API_KEY;
  if (zhipuKey && zhipuKey !== 'your-zhipu-api-key') {
    configs.push({
      provider: 'zhipu' as AIProvider,
      apiKey: zhipuKey,
      model: process.env.ZHIPU_MODEL || PROVIDER_DEFAULT_MODELS.zhipu,
    });
  }

  if (configs.length > 0) {
    aiProviderFactory.configure(configs);
    
    const firstConfiguredProvider = configs[0].provider;
    aiProviderFactory.setCurrentProvider(firstConfiguredProvider);
    console.log(`[Translation API] Configured providers: ${configs.map(c => c.provider).join(', ')}`);
    console.log(`[Translation API] Default provider set to: ${firstConfiguredProvider}`);
  } else {
    console.warn('[Translation API] No API keys configured!');
  }
}

let providersInitialized = false;

export async function POST(request: NextRequest) {
  try {
    if (!providersInitialized) {
      initProviders();
      providersInitialized = true;
    }

    const {
      text,
      sourceLang = 'auto',
      targetLang = 'zh',
      provider,
      model,
      temperature = 0.3,
    } = await request.json() as TranslateRequest;

    if (!text) {
      return NextResponse.json({ error: 'No text provided' }, { status: 400 });
    }

    const allProviders = aiProviderFactory.getAllProviders();
    const configuredProviders = allProviders.filter(p => p.configured);

    if (configuredProviders.length === 0) {
      return NextResponse.json({
        error: 'No AI providers configured. Please set at least one API key in .env.local',
        hint: 'Set OPENAI_API_KEY, DEEPSEEK_API_KEY, MINIMAX_API_KEY, or ZHIPU_API_KEY',
      }, { status: 400 });
    }

    const targetProvider = provider || aiProviderFactory.getCurrentProvider();

    if (!aiProviderFactory.isProviderConfigured(targetProvider)) {
      const availableProviders = configuredProviders.map(p => p.provider);
      const fallbackProvider = availableProviders[0];
      
      console.log(`[Translation API] Provider "${targetProvider}" not configured, falling back to "${fallbackProvider}"`);
      aiProviderFactory.setCurrentProvider(fallbackProvider);
    }

    const actualProvider = aiProviderFactory.getCurrentProvider();

    aiProviderFactory.setCurrentProvider(actualProvider);

    const options: TranslateOptions = {
      sourceLang,
      targetLang,
      model,
      temperature,
    };

    console.log(`[Translation API] Translating with provider: ${actualProvider}, model: ${model || 'default'}`);

    const result = await aiProviderFactory.translate(text, options);

    return NextResponse.json(result);

  } catch (error) {
    console.error('Translation error:', error);
    return NextResponse.json(
      { 
        error: 'Translation failed', 
        details: error instanceof Error ? error.message : 'Unknown error',
        stack: process.env.NODE_ENV === 'development' ? (error instanceof Error ? error.stack : undefined) : undefined,
      },
      { status: 500 }
    );
  }
}

export async function GET() {
  if (!providersInitialized) {
    initProviders();
    providersInitialized = true;
  }

  const allProviders = aiProviderFactory.getAllProviders();
  const configuredProviders = allProviders.filter(p => p.configured);

  return NextResponse.json({
    status: 'ok',
    message: 'Translation API is running',
    endpoint: '/api/translate',
    method: 'POST',
    providers: allProviders,
    configuredProviders: configuredProviders.map(p => p.provider),
    defaultProvider: aiProviderFactory.getCurrentProvider(),
    body: {
      text: 'string (required) - text to translate',
      sourceLang: 'string (optional) - source language, default: auto',
      targetLang: 'string (optional) - target language, default: zh',
      provider: `string (optional) - AI provider: ${allProviders.map(p => p.provider).join(', ')}, default: ${aiProviderFactory.getCurrentProvider()}`,
      model: 'string (optional) - specific model to use',
      temperature: 'number (optional) - temperature for generation, default: 0.3',
    },
  });
}
