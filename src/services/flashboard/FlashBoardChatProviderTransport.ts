import type { FlashBoardChatRequest } from './FlashBoardChatTypes';

export const NO_CHAT_PROVIDER_MESSAGE =
  'No chat model provider is configured. Drive the editor from an external agent through the '
  + 'local AI bridge (npm run mcp) instead.';

/**
 * Chat model calls are not available in the local-only build. The FlashBoard chat surface is kept
 * for tool execution and history so the dev bridge can drive it; there is no model behind it.
 */
export async function sendKieChat(
  _request: FlashBoardChatRequest,
  _systemPrompt: string,
): Promise<string> {
  throw new Error(NO_CHAT_PROVIDER_MESSAGE);
}
