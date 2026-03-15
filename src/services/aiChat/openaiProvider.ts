// OpenAI Provider - Calls OpenAI API directly (supports browser CORS)

import type { NormalizedMessage, ChatResponse, ToolCall } from './types';
import type { ToolDefinition } from '../aiTools/types';

/**
 * Send a chat request to OpenAI API
 */
export async function sendOpenAI(
  messages: NormalizedMessage[],
  model: string,
  apiKey: string,
  tools: ToolDefinition[],
  editorMode: boolean,
): Promise<ChatResponse> {
  // Build OpenAI-format messages
  const apiMessages = messages.map((msg) => {
    if (msg.role === 'assistant' && msg.toolCalls && msg.toolCalls.length > 0) {
      return {
        role: 'assistant' as const,
        content: msg.content || null,
        tool_calls: msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function' as const,
          function: { name: tc.name, arguments: tc.arguments },
        })),
      };
    }
    if (msg.role === 'tool' && msg.toolCallId) {
      return {
        role: 'tool' as const,
        content: msg.content || '',
        tool_call_id: msg.toolCallId,
      };
    }
    return {
      role: msg.role as 'system' | 'user' | 'assistant',
      content: msg.content || '',
    };
  });

  // Newer models use max_completion_tokens instead of max_tokens
  const isNewerModel = model.startsWith('gpt-5') || model.startsWith('o3') || model.startsWith('o4');

  const requestBody: Record<string, unknown> = {
    model,
    messages: apiMessages,
    ...(isNewerModel
      ? { max_completion_tokens: 4096 }
      : { max_tokens: 4096 }),
  };

  if (editorMode) {
    requestBody.tools = tools;
    requestBody.tool_choice = 'auto';
  }

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error?.message || `API error: ${response.status}`);
  }

  const data = await response.json();
  const choice = data.choices?.[0];

  const toolCalls: ToolCall[] = (choice?.message?.tool_calls || []).map(
    (tc: { id: string; function: { name: string; arguments: string } }) => ({
      id: tc.id,
      name: tc.function.name,
      arguments: tc.function.arguments,
    }),
  );

  return {
    content: choice?.message?.content || null,
    toolCalls,
  };
}
