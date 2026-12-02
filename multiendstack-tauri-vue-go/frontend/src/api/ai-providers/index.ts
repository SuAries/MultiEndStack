export interface AiProviderPreset {
  providerId: string;
  name: string;
  baseUrl: string;
  model: string;
  /** Offline suggestions before probing the provider `/models` API. */
  models?: string[];
  description: string;
  builtin: boolean;
}

export const AI_ENVIRONMENT_TAGS = [
  { value: 'personal', label: '个人' },
  { value: 'company', label: '公司' },
  { value: 'testing', label: '测试' },
  { value: 'production', label: '生产' },
] as const;

export type AiEnvironmentTag = (typeof AI_ENVIRONMENT_TAGS)[number]['value'];

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    providerId: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'o4-mini'],
    description: '官方 OpenAI Compatible Chat Completions',
    builtin: true,
  },
  {
    providerId: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    description: 'DeepSeek OpenAI 兼容接口',
    builtin: true,
  },
  {
    providerId: 'qwen',
    name: '通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    models: ['qwen-plus', 'qwen-turbo', 'qwen-max'],
    description: '阿里云 DashScope 兼容模式',
    builtin: true,
  },
  {
    providerId: 'kimi',
    name: 'Kimi',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k',
    models: ['moonshot-v1-8k', 'moonshot-v1-32k', 'moonshot-v1-128k'],
    description: '月之暗面 Moonshot OpenAI 兼容接口',
    builtin: true,
  },
  {
    providerId: 'glm',
    name: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4-flash',
    models: ['glm-4-flash', 'glm-4-air', 'glm-4'],
    description: '智谱 OpenAI 兼容接口',
    builtin: true,
  },
  {
    providerId: 'siliconflow',
    name: 'SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'deepseek-ai/DeepSeek-V3',
    models: ['deepseek-ai/DeepSeek-V3', 'Qwen/Qwen2.5-7B-Instruct'],
    description: '硅基流动聚合模型',
    builtin: true,
  },
  {
    providerId: 'grok',
    name: 'Grok',
    baseUrl: 'https://api.x.ai/v1',
    model: 'grok-2-latest',
    models: ['grok-2-latest', 'grok-2'],
    description: 'xAI Grok OpenAI 兼容接口',
    builtin: true,
  },
  {
    providerId: 'custom',
    name: '自定义',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    models: ['gpt-4o-mini'],
    description: '任意 OpenAI Compatible 服务',
    builtin: true,
  },
];

export function findAiProvider(providerId: string): AiProviderPreset {
  return AI_PROVIDER_PRESETS.find((item) => item.providerId === providerId) ?? AI_PROVIDER_PRESETS[AI_PROVIDER_PRESETS.length - 1];
}

export function suggestedModelsFor(providerId: string): string[] {
  const preset = findAiProvider(providerId);
  const items = [...(preset.models ?? [])];
  if (preset.model && !items.includes(preset.model)) items.unshift(preset.model);
  return items;
}

export function environmentLabel(tag: string): string {
  return AI_ENVIRONMENT_TAGS.find((item) => item.value === tag)?.label ?? tag;
}
