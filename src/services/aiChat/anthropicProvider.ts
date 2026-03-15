// Anthropic Provider - Calls Anthropic API via local Vite proxy (CORS workaround)

import type { NormalizedMessage, ChatResponse, ToolCall } from './types';
import type { ToolDefinition } from '../aiTools/types';

/** Convert OpenAI-format tool definitions to Anthropic format */
function convertTools(tools: ToolDefinition[]) {
  return tools.map((t) => ({
    name: t.function.name,
    description: t.function.description,
    input_schema: t.function.parameters,
  }));
}

/** Content block types in Anthropic API response */
interface TextBlock {
  type: 'text';
  text: string;
}

interface ToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: Record<string, unknown>;
}

type ContentBlock = TextBlock | ToolUseBlock;

/**
 * Build Anthropic-format messages from normalized messages.
 *
 * Key differences from OpenAI:
 * - System prompt is a top-level field, not in the messages array
 * - Tool results use role 'user' with tool_result content blocks
 * - Consecutive same-role messages must be merged
 * - Assistant tool_use is sent as content blocks
 */
function buildAnthropicMessages(messages: NormalizedMessage[]): {
  system: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string | Array<Record<string, unknown>> }>;
} {
  let system = '';
  const apiMessages: Array<{ role: 'user' | 'assistant'; content: string | Array<Record<string, unknown>> }> = [];

  for (const msg of messages) {
    if (msg.role === 'system') {
      // Concatenate system messages
      system += (system ? '\n\n' : '') + (msg.content || '');
      continue;
    }

    if (msg.role === 'assistant') {
      const content: Array<Record<string, unknown>> = [];

      if (msg.content) {
        content.push({ type: 'text', text: msg.content });
      }

      if (msg.toolCalls && msg.toolCalls.length > 0) {
        for (const tc of msg.toolCalls) {
          let input: Record<string, unknown> = {};
          try {
            input = JSON.parse(tc.arguments);
          } catch {
            input = {};
          }
          content.push({
            type: 'tool_use',
            id: tc.id,
            name: tc.name,
            input,
          });
        }
      }

      // If only text, use string form
      if (content.length === 1 && content[0].type === 'text') {
        pushMerged(apiMessages, 'assistant', msg.content || '');
      } else if (content.length > 0) {
        pushMerged(apiMessages, 'assistant', content);
      }
      continue;
    }

    if (msg.role === 'tool') {
      // Tool results must be sent as user messages with tool_result content blocks
      const toolResultBlock = {
        type: 'tool_result',
        tool_use_id: msg.toolCallId,
        content: msg.content || '',
      };
      pushMerged(apiMessages, 'user', [toolResultBlock]);
      continue;
    }

    // Regular user message
    pushMerged(apiMessages, 'user', msg.content || '');
  }

  return { system, messages: apiMessages };
}

/**
 * Push a message, merging with the previous one if same role.
 * Anthropic requires strictly alternating user/assistant messages.
 */
function pushMerged(
  messages: Array<{ role: 'user' | 'assistant'; content: string | Array<Record<string, unknown>> }>,
  role: 'user' | 'assistant',
  content: string | Array<Record<string, unknown>>,
) {
  const last = messages[messages.length - 1];

  if (last && last.role === role) {
    // Merge into the previous message
    const prevBlocks = toBlocks(last.content);
    const newBlocks = toBlocks(content);
    last.content = [...prevBlocks, ...newBlocks];
  } else {
    messages.push({ role, content });
  }
}

/** Convert string or block array to block array */
function toBlocks(content: string | Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  if (typeof content === 'string') {
    return [{ type: 'text', text: content }];
  }
  return content;
}

/**
 * Send a chat request to Anthropic API via local proxy
 */
export async function sendAnthropic(
  messages: NormalizedMessage[],
  model: string,
  apiKey: string,
  tools: ToolDefinition[],
  editorMode: boolean,
  oauthToken?: string,
): Promise<ChatResponse> {
  const { system, messages: apiMessages } = buildAnthropicMessages(messages);

  const requestBody: Record<string, unknown> = {
    model,
    max_tokens: 4096,
    messages: apiMessages,
  };

  if (system) {
    requestBody.system = system;
  }

  if (editorMode && tools.length > 0) {
    requestBody.tools = convertTools(tools);
    requestBody.tool_choice = { type: 'auto' };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (oauthToken) {
    // OAuth Bearer token (Claude Max subscription)
    headers['x-anthropic-oauth'] = oauthToken;
  } else {
    // Direct API key
    headers['x-anthropic-key'] = apiKey;
  }

  const response = await fetch('/api/anthropic', {
    method: 'POST',
    headers,
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const errMsg = errorData.error?.message || `API error: ${response.status}`;
    throw new Error(errMsg);
  }

  const data = await response.json();
  const contentBlocks: ContentBlock[] = data.content || [];

  // Extract text and tool_use blocks
  let textContent = '';
  const toolCalls: ToolCall[] = [];

  for (const block of contentBlocks) {
    if (block.type === 'text') {
      textContent += (textContent ? '\n' : '') + block.text;
    } else if (block.type === 'tool_use') {
      toolCalls.push({
        id: block.id,
        name: block.name,
        arguments: JSON.stringify(block.input),
      });
    }
  }

  return {
    content: textContent || null,
    toolCalls,
  };
}
