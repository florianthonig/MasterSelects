// AI Chat Provider Types

export type AIProvider = 'openai' | 'anthropic';

export interface ToolCall {
  id: string;
  name: string;
  arguments: string; // JSON string
}

export interface ChatResponse {
  content: string | null;
  toolCalls: ToolCall[];
}

/** Normalized message format used between AIChatPanel and providers */
export interface NormalizedMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  toolCalls?: ToolCall[];
  toolCallId?: string;
}
