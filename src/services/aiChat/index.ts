// AI Chat Service - Provider dispatcher

import type { AIProvider, NormalizedMessage, ChatResponse } from './types';
import type { ToolDefinition } from '../aiTools/types';
import { sendOpenAI } from './openaiProvider';
import { sendAnthropic } from './anthropicProvider';
import { useSettingsStore } from '../../stores/settingsStore';
import { Logger } from '../logger';

const log = Logger.create('AIChat');

export type { AIProvider, NormalizedMessage, ChatResponse, ToolCall } from './types';

// Available models per provider
export const AI_MODELS: Record<AIProvider, { id: string; name: string }[]> = {
  openai: [
    // GPT-5.2 series (newest - Dec 2025)
    { id: 'gpt-5.2', name: 'GPT-5.2 (Thinking)' },
    { id: 'gpt-5.2-pro', name: 'GPT-5.2 Pro' },
    // GPT-5.1 series
    { id: 'gpt-5.1', name: 'GPT-5.1' },
    { id: 'gpt-5.1-codex', name: 'GPT-5.1 Codex' },
    { id: 'gpt-5.1-codex-mini', name: 'GPT-5.1 Codex Mini' },
    // GPT-5 series
    { id: 'gpt-5', name: 'GPT-5' },
    { id: 'gpt-5-mini', name: 'GPT-5 Mini' },
    { id: 'gpt-5-nano', name: 'GPT-5 Nano' },
    // Reasoning models
    { id: 'o3', name: 'o3 (Reasoning)' },
    { id: 'o4-mini', name: 'o4-mini (Reasoning)' },
    { id: 'o3-pro', name: 'o3-pro (Deep Reasoning)' },
    // GPT-4.1 series
    { id: 'gpt-4.1', name: 'GPT-4.1' },
    { id: 'gpt-4.1-mini', name: 'GPT-4.1 Mini' },
    { id: 'gpt-4.1-nano', name: 'GPT-4.1 Nano' },
    // GPT-4o series (legacy)
    { id: 'gpt-4o', name: 'GPT-4o' },
    { id: 'gpt-4o-mini', name: 'GPT-4o Mini' },
  ],
  anthropic: [
    { id: 'claude-opus-4-6', name: 'Claude Opus 4.6' },
    { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6' },
    { id: 'claude-haiku-4-5-20251001', name: 'Claude Haiku 4.5' },
  ],
};

export const DEFAULT_MODELS: Record<AIProvider, string> = {
  openai: 'gpt-5.1',
  anthropic: 'claude-sonnet-4-6',
};

// Flat list of all models with provider info for unified dropdown
export const ALL_MODELS: { id: string; name: string; provider: AIProvider }[] = [
  ...AI_MODELS.anthropic.map(m => ({ ...m, provider: 'anthropic' as AIProvider })),
  ...AI_MODELS.openai.map(m => ({ ...m, provider: 'openai' as AIProvider })),
];

/** Get the provider for a given model ID */
export function getProviderForModel(modelId: string): AIProvider {
  if (AI_MODELS.anthropic.some(m => m.id === modelId)) return 'anthropic';
  return 'openai';
}

/**
 * Refresh the Anthropic OAuth token if expired.
 * Returns the valid access token, or null if refresh failed.
 */
async function refreshAnthropicOAuthIfNeeded(): Promise<string | null> {
  const state = useSettingsStore.getState();
  const { anthropicOAuthExpiresAt, apiKeys } = state;
  const oauthToken = apiKeys.anthropicOAuthToken;
  const refreshToken = apiKeys.anthropicRefreshToken;

  if (!oauthToken || !refreshToken) {
    log.debug('No OAuth tokens available', { hasToken: !!oauthToken, hasRefresh: !!refreshToken });
    return null;
  }

  // Check if token is still valid (with 5 min buffer)
  const now = Date.now();
  const timeLeft = anthropicOAuthExpiresAt - now;
  if (timeLeft > 5 * 60 * 1000) {
    log.debug('OAuth token valid', { expiresInMin: Math.round(timeLeft / 60000) });
    return oauthToken;
  }

  // Token expired — refresh it
  log.info('OAuth token expired, refreshing...');
  try {
    const response = await fetch('/api/anthropic-auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      log.error('OAuth refresh failed:', err);
      // Clear invalid tokens
      state.clearAnthropicOAuth();
      return null;
    }

    const data = await response.json();
    state.setAnthropicOAuth(
      data.access_token,
      data.refresh_token || refreshToken,
      data.expires_in,
      state.anthropicOAuthEmail,
    );
    log.info('OAuth token refreshed successfully');
    return data.access_token;
  } catch (err) {
    log.error('OAuth refresh error:', err);
    return null;
  }
}

/**
 * Send a chat request to the selected provider
 */
export async function sendChat(
  provider: AIProvider,
  messages: NormalizedMessage[],
  model: string,
  apiKey: string,
  tools: ToolDefinition[],
  editorMode: boolean,
): Promise<ChatResponse> {
  switch (provider) {
    case 'openai':
      return sendOpenAI(messages, model, apiKey, tools, editorMode);
    case 'anthropic': {
      // Check if OAuth token is available (prefer over API key)
      const oauthToken = await refreshAnthropicOAuthIfNeeded();
      if (!apiKey && !oauthToken) {
        throw new Error('Anthropic API key or OAuth login required. Please configure in Settings.');
      }
      return sendAnthropic(messages, model, apiKey, tools, editorMode, oauthToken || undefined);
    }
  }
}
