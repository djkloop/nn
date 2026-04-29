<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Cyber Trans - PDF 智能翻译项目开发规范

## 一、项目现状总览

当前项目基于 `Next.js 16`、`React 19`、`Tailwind CSS 4`，核心目标是：

1. 上传 PDF
2. 解析页面文本与坐标信息
3. 调用 AI 批量翻译
4. 在原 PDF 上覆盖写入译文
5. 导出翻译后的 PDF 与文本结果

当前实际目录以仓库现状为准：

```text
cyber-trans/
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   └── translate/
│   │   │       └── route.ts                # 翻译 API
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx                        # 首页入口
│   ├── components/
│   │   ├── FileUploader.tsx                # 文件上传
│   │   ├── Header.tsx                      # 顶部操作栏
│   │   ├── PDFPreview.tsx                  # PDF 页面预览
│   │   └── PDFViewer.tsx                   # 原文/译文双栏查看
│   ├── hooks/
│   │   └── usePDFTranslator.ts             # 页面主流程状态管理
│   └── lib/
│       ├── ai-providers/
│       │   ├── BaseAIProvider.ts
│       │   ├── DeepSeekProvider.ts
│       │   ├── MinimaxProvider.ts
│       │   ├── OpenAIProvider.ts
│       │   ├── ZhipuProvider.ts
│       │   ├── factory.ts
│       │   ├── index.ts
│       │   └── types.ts
│       ├── pdf/
│       │   ├── index.ts
│       │   ├── parser.ts                   # 结构化解析
│       │   ├── renderer.ts                 # 高保真渲染
│       │   └── types.ts
│       ├── translation/
│       │   ├── client.ts                   # 前端批量翻译客户端
│       │   └── index.ts
│       ├── utils/
│       │   ├── adaptive-layout.ts          # 自适应排版
│       │   ├── font-loader.ts              # 字体加载
│       │   ├── overflow-handler.ts         # 溢出处理
│       │   ├── special-scenes.ts           # 特殊场景处理
│       │   ├── text-mapper.ts              # 原文译文映射
│       │   ├── text-merger.ts              # 文本块合并
│       │   ├── text-preprocessor.ts        # 风险预处理
│       │   └── translation-optimizer.ts    # Prompt/结果优化
│       ├── pdf-translator.ts               # 端到端 PDF 翻译门面
│       ├── pdf.ts                          # PDF 预览辅助
│       ├── translation-controller.ts       # 分阶段翻译控制器
│       └── translation.ts                  # 文本翻译封装
├── public/
├── package.json
└── AGENTS.md
```

## 二、核心模块职责

### 1. 页面与交互层

#### `src/app/page.tsx`

1. 负责组装 `Header`、`FileUploader`、`PDFViewer`
2. 不承载复杂业务逻辑
3. 所有翻译、导出、预览状态优先从 `usePDFTranslator` 获取

#### `src/components/FileUploader.tsx`

1. 仅接收 PDF 文件
2. 提供点击上传与拖拽上传
3. 负责基础文件校验与交互反馈

#### `src/components/PDFViewer.tsx`

1. 负责原文与译文双栏展示
2. 支持 `text` / `pdf` 两种预览模式
3. 支持页码切换、翻译状态、导出入口

#### `src/components/PDFPreview.tsx`

1. 负责单页 PDF 预览
2. 使用 `pdfjs-dist` 渲染页面
3. 修改预览逻辑时，必须同步关注 worker 配置与分页状态

### 2. 页面流程状态层

#### `src/hooks/usePDFTranslator.ts`

这是当前页面主流程入口，负责：

1. 文件选择与重置
2. PDF 文本提取
3. 翻译进度展示
4. 导出 TXT
5. 导出翻译后的 PDF
6. 预览模式切换

修改该 Hook 时必须遵守：

1. 清理 `translatedPDFUrl`，避免 Blob URL 泄漏
2. 发生异常时统一设置 `error`
3. 文件切换时重置翻译态、预览态和分页态

### 3. PDF 翻译主流程

#### `src/lib/pdf-translator.ts`

这是当前前端侧 PDF 翻译门面，负责串联：

1. PDF 解析
2. 文本预处理
3. 批量翻译
4. 字体加载
5. 原文遮挡与译文写回
6. 导出 PDF Blob

相关要求：

1. 保留基于坐标的高保真思路，禁止只抽纯文本后整页重排
2. 写入译文前必须先覆盖原文区域
3. 中文字体加载失败时必须降级，不可直接中断整个流程
4. 批量翻译默认按小批次处理，避免超长请求

#### `src/lib/translation-controller.ts`

该控制器用于更清晰的分阶段流程：

1. `parse`
2. `preprocess`
3. `translate`
4. `render`

修改时要求：

1. 进度回调必须保持阶段语义稳定
2. 翻译失败时优先降级保留原文
3. 新增策略时同步更新 `text-preprocessor.ts` 和 `translation-optimizer.ts`

### 4. PDF 解析与渲染层

#### `src/lib/pdf/parser.ts`

职责：提取页面尺寸、文本块、样式、坐标、旋转和变换矩阵。

要求：

1. 每个 `TextBlock` 都必须保留完整定位信息
2. 文本块合并优先走 `src/lib/utils/text-merger.ts`
3. 保持 `pdfjs-dist` worker 配置有效
4. 避免把页眉页脚、水印、纯噪声文本直接送翻译

#### `src/lib/pdf/renderer.ts`

职责：根据 `TextMapping` 在原 PDF 上渲染译文。

要求：

1. 先遮挡原文，再绘制译文
2. 保留字号、颜色、对齐方式等视觉属性
3. 出现溢出时优先走 `overflow-handler.ts` 与 `adaptive-layout.ts`
4. 不得破坏图片、表格边框、图形结构

### 5. 翻译与 Provider 层

#### `src/app/api/translate/route.ts`

职责：

1. 初始化可用 AI Provider
2. 暴露统一翻译接口
3. 在请求 Provider 不可用时执行降级切换

要求：

1. 仅使用已配置 API Key 的 Provider
2. 返回错误时提供可定位的信息，但不要泄露敏感配置
3. 新增 Provider 时同步更新：
   `src/lib/ai-providers/types.ts`
   `src/lib/ai-providers/factory.ts`
   `src/app/api/translate/route.ts`

#### `src/lib/translation/client.ts`

1. 负责前端请求 `/api/translate`
2. 负责批量翻译请求的组织与响应清洗
3. 接口变更时必须同步更新调用方与返回类型

## 三、关键工程约束

1. 禁止把 PDF 翻译实现成“提取全文 -> 整体翻译 -> 重新生成新排版文档”的低保真方案
2. 必须保留坐标、文本框宽高、样式、页码等结构化信息
3. 默认按块或按小批次翻译，避免逐字翻译和超长请求
4. 原文覆盖必须使用不透明白底或等效安全方案，避免重影
5. 对译文长度变化必须做自适应处理，优先使用已有工具：
   `adaptive-layout.ts`
   `overflow-handler.ts`
   `text-mapper.ts`
6. 修改 PDF 渲染逻辑时，优先保证“不破坏原布局”而不是“绝对翻译完整”
7. 图片、图表、表格边框、装饰线条默认不改动
8. 单页文本块很多时必须分批，避免阻塞主线程或触发超时
9. 任何导出逻辑都要做好 URL/内存清理

## 四、环境变量

当前项目涉及的环境变量包括：

```env
OPENAI_API_KEY=
OPENAI_MODEL=

DEEPSEEK_API_KEY=
DEEPSEEK_MODEL=

MINIMAX_API_KEY=
MINIMAX_GROUP_ID=
MINIMAX_MODEL=

ZHIPU_API_KEY=
ZHIPU_MODEL=

DEFAULT_TARGET_LANG=zh
MAX_FILE_SIZE_MB=50
```

说明：

1. `route.ts` 当前实际读取了各 Provider 的 `*_API_KEY` 和 `*_MODEL`
2. `MINIMAX` 额外依赖 `MINIMAX_GROUP_ID`
3. 新增环境变量时，同步更新本文件与相关读取代码

## 五、修改建议

处理此仓库代码时，优先遵守以下顺序：

1. 先看 `page.tsx` 和 `usePDFTranslator.ts`，确认用户主流程
2. 再看 `pdf-translator.ts`、`translation-controller.ts`，确认业务主链路
3. 最后再改 `parser.ts`、`renderer.ts`、`utils/*` 的细节策略

如果任务涉及 UI：

1. 保持现有深浅色、圆角卡片、双栏预览的设计语言
2. 不要凭空引入新的状态管理方案
3. 优先做小改动，避免打散当前页面结构

如果任务涉及翻译质量：

1. 优先改预处理、批量策略、长度控制
2. 不要轻易修改核心坐标数据结构
3. 新增兜底时要明确“失败后保留原文”的行为

## 六、代码风格规范

1. 使用 TypeScript 严格模式
2. 禁止滥用 `any`，优先使用精确类型或 `unknown`
3. 代码注释使用中文，且只写必要注释
4. 所有异步主流程都要有明确错误处理
5. 错误日志使用 `console.error`，告警使用 `console.warn`
6. 修改 Next.js 相关代码前，先参考 `node_modules/next/dist/docs/` 对应文档
7. 优先做最小正确修改，不要无必要地扩展抽象层
