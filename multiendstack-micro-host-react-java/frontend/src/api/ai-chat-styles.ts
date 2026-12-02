/** Chat skins inspired by vue-pure-admin / deep-chat demos. */

export type AiChatStyleId =
  | 'classic'
  | 'chatgpt'
  | 'gemini'
  | 'bing'
  | 'imessage'
  | 'blue'
  | 'lofi'
  | 'red'
  | 'dark'
  | 'fullinput';

export interface AiChatStyle {
  id: AiChatStyleId;
  label: string;
  description: string;
  /** Preview swatches: user bubble, assistant bubble, canvas */
  preview: {
    user: string;
    assistant: string;
    canvas: string;
  };
}

export const AI_CHAT_STYLES: AiChatStyle[] = [
  {
    id: 'classic',
    label: 'MultiEndStack 默认',
    description: '跟随系统主题色，清晰克制',
    preview: { user: '#d1fae5', assistant: '#ffffff', canvas: '#f3f4f6' },
  },
  {
    id: 'chatgpt',
    label: 'OpenAI 风格',
    description: '全宽条带对话，助手浅灰底，绿色发送',
    preview: { user: '#ffffff', assistant: '#f7f7f8', canvas: '#ffffff' },
  },
  {
    id: 'gemini',
    label: 'Gemini 风格',
    description: '浅灰蓝画布 + 白色圆角助手卡片',
    preview: { user: '#f0f4f9', assistant: '#ffffff', canvas: '#f0f4f9' },
  },
  {
    id: 'bing',
    label: 'BingChat 风格',
    description: '蓝紫渐变用户气泡 + 毛玻璃助手',
    preview: { user: '#2870EA', assistant: 'rgba(255,255,255,0.85)', canvas: '#e8eef9' },
  },
  {
    id: 'imessage',
    label: 'iMessage 风格',
    description: '圆润绿色用户气泡',
    preview: { user: '#00c82a', assistant: '#e9e9eb', canvas: '#ffffff' },
  },
  {
    id: 'blue',
    label: '蓝色主题',
    description: '深蓝对话氛围',
    preview: { user: '#2670ff', assistant: '#004f97', canvas: '#0a3a6e' },
  },
  {
    id: 'lofi',
    label: '渐变主题',
    description: '粉紫与天蓝渐变气泡',
    preview: { user: '#e125ff', assistant: '#00a2ff', canvas: '#1a1040' },
  },
  {
    id: 'red',
    label: '红色风格',
    description: '醒目红色用户气泡',
    preview: { user: '#ff2020', assistant: '#ffffff', canvas: '#fff8f8' },
  },
  {
    id: 'dark',
    label: '深色模式',
    description: '深灰背景，夜间更护眼',
    preview: { user: '#3b82f6', assistant: '#545454', canvas: '#292929' },
  },
  {
    id: 'fullinput',
    label: '全宽输入框',
    description: '输入区贴边全宽，接近原生输入栏',
    preview: { user: '#dbeafe', assistant: '#ffffff', canvas: '#f8fafc' },
  },
];

export const DEFAULT_AI_CHAT_STYLE: AiChatStyleId = 'classic';

export function isAiChatStyleId(value: unknown): value is AiChatStyleId {
  return typeof value === 'string' && AI_CHAT_STYLES.some((item) => item.id === value);
}

export function findAiChatStyle(id: string | null | undefined): AiChatStyle {
  return AI_CHAT_STYLES.find((item) => item.id === id) ?? AI_CHAT_STYLES[0]!;
}
