import {
  extractAINodeGeneratedCode,
} from '../../../../services/nodeGraph';
import type {
  ClipCustomNodeConversationKind,
  ClipCustomNodeConversationMessage,
  ClipCustomNodeDefinition,
} from '../../../../services/nodeGraph';
import type { MasterAudioState, TimelineClip, TimelineTrack } from '../../../../stores/timeline/types';

const AI_NODE_MAX_STORED_CONVERSATION_MESSAGES = 48;
const AI_NODE_SUMMARY_MAX_CHARS = 2_400;

export interface AINodeProjectContext {
  clips: TimelineClip[];
  tracks: TimelineTrack[];
  masterAudioState?: MasterAudioState;
}

export type NodeAIGenerationAccess =
  | {
      kind: 'hosted';
      label: 'Cloud';
    }
  | {
      kind: 'none';
      label: 'No AI';
    };

export function extractGeneratedNodeCode(value: string): string | null {
  return extractAINodeGeneratedCode(value);
}

export function createAssistantChatContent(response: string, generatedCode: string | null): string {
  if (!generatedCode) {
    return response;
  }

  const responseWithoutCode = response
    .replace(/<activate[_-](?:node[_-])?code>\s*[\s\S]*?\s*<\/activate[_-](?:node[_-])?code>/gi, '')
    .replace(/```(?:ts|tsx|typescript|js|javascript)?\s*[\s\S]*?defineNode\s*\([\s\S]*?```/gi, '')
    .trim();
  if (!responseWithoutCode || response.trim().startsWith('defineNode')) {
    return 'Activated code.';
  }
  return responseWithoutCode;
}


function truncateForAI(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength)}\n[truncated ${value.length - maxLength} chars]`;
}

function createConversationMessage(
  role: ClipCustomNodeConversationMessage['role'],
  kind: ClipCustomNodeConversationKind,
  content: string,
): ClipCustomNodeConversationMessage {
  return {
    id: `node-ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    role,
    kind,
    content,
    createdAt: Date.now(),
  };
}

export function appendConversationTurn(
  definition: ClipCustomNodeDefinition,
  userPrompt: string,
  assistantResponse: string,
  kind: ClipCustomNodeConversationKind,
): {
  conversation: ClipCustomNodeConversationMessage[];
  conversationSummary: string;
} {
  const nextConversation = [
    ...(definition.ai.conversation ?? []),
    createConversationMessage('user', 'message', userPrompt),
    createConversationMessage('assistant', kind, assistantResponse),
  ].slice(-AI_NODE_MAX_STORED_CONVERSATION_MESSAGES);
  const summaryLine = [
    `${kind}:`,
    `user=${truncateForAI(userPrompt.replace(/\s+/g, ' '), 180)}`,
    `assistant=${truncateForAI(assistantResponse.replace(/\s+/g, ' '), 260)}`,
  ].join(' ');

  return {
    conversation: nextConversation,
    conversationSummary: truncateForAI(
      [definition.ai.conversationSummary, summaryLine].filter(Boolean).join('\n'),
      AI_NODE_SUMMARY_MAX_CHARS,
    ),
  };
}


export async function generateAINodeResponse(
  _clip: TimelineClip,
  _definition: ClipCustomNodeDefinition,
  _access: NodeAIGenerationAccess,
  _projectContext: AINodeProjectContext,
): Promise<string> {
  throw new Error('No AI provider is configured.');
}

