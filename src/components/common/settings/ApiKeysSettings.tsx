import { useState, useCallback } from 'react';
import { useSettingsStore } from '../../../stores/settingsStore';
import { Logger } from '../../../services/logger';

const log = Logger.create('ApiKeysSettings');

interface ApiKeyRowProps {
  label: string;
  provider: string;
  value: string;
  placeholder: string;
  linkUrl: string;
  linkText: string;
  show: boolean;
  onToggle: () => void;
  onChange: (value: string) => void;
}

function ApiKeyRow({ label, value, placeholder, linkUrl, linkText, show, onToggle, onChange }: ApiKeyRowProps) {
  return (
    <div className="api-key-row">
      <label>{label}</label>
      <div className="api-key-input">
        <input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
        <button className="toggle-visibility" onClick={onToggle}>
          {show ? '\uD83D\uDC41' : '\u25CB'}
        </button>
      </div>
      <a className="api-key-link" href={linkUrl} target="_blank" rel="noopener noreferrer">
        {linkText}
      </a>
    </div>
  );
}

interface ApiKeysSettingsProps {
  localKeys: { [key: string]: string };
  onKeyChange: (provider: string, value: string) => void;
}

export function ApiKeysSettings({ localKeys, onKeyChange }: ApiKeysSettingsProps) {
  const apiKeys = useSettingsStore((s) => s.apiKeys);
  const anthropicOAuthEmail = useSettingsStore((s) => s.anthropicOAuthEmail);
  const setAnthropicOAuth = useSettingsStore((s) => s.setAnthropicOAuth);
  const clearAnthropicOAuth = useSettingsStore((s) => s.clearAnthropicOAuth);

  const [showKeys, setShowKeys] = useState({
    openai: false,
    anthropic: false,
    assemblyai: false,
    deepgram: false,
    piapi: false,
    youtube: false,
  });

  const [oauthState, setOauthState] = useState<'idle' | 'waiting' | 'exchanging' | 'error'>('idle');
  const [oauthCode, setOauthCode] = useState('');
  const [oauthError, setOauthError] = useState('');
  const [pendingState, setPendingState] = useState('');

  const isOAuthConnected = !!apiKeys.anthropicOAuthToken;

  const startOAuthLogin = useCallback(async () => {
    try {
      setOauthState('waiting');
      setOauthError('');
      const resp = await fetch('/api/anthropic-auth/start', { method: 'POST' });
      if (!resp.ok) throw new Error('Failed to start OAuth flow');
      const { authUrl, state } = await resp.json();
      setPendingState(state);
      window.open(authUrl, '_blank');
    } catch (err) {
      log.error('OAuth start failed:', err);
      setOauthError(err instanceof Error ? err.message : 'Failed to start login');
      setOauthState('error');
    }
  }, []);

  const exchangeOAuthCode = useCallback(async () => {
    if (!oauthCode.trim() || !pendingState) return;
    try {
      setOauthState('exchanging');
      setOauthError('');
      const resp = await fetch('/api/anthropic-auth/exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: oauthCode.trim(), state: pendingState }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to exchange code');
      }
      const data = await resp.json();
      const email = data.account?.email_address || data.email || 'Claude User';
      log.info('OAuth connected:', email);
      setAnthropicOAuth(
        data.access_token,
        data.refresh_token,
        data.expires_in,
        email,
      );
      setOauthState('idle');
      setOauthCode('');
      setPendingState('');
    } catch (err) {
      log.error('OAuth exchange failed:', err);
      setOauthError(err instanceof Error ? err.message : 'Failed to exchange code');
      setOauthState('error');
    }
  }, [oauthCode, pendingState, setAnthropicOAuth]);

  const handleOAuthSignOut = useCallback(() => {
    clearAnthropicOAuth();
    setOauthState('idle');
    setOauthCode('');
    setOauthError('');
  }, [clearAnthropicOAuth]);

  const toggleShowKey = (provider: keyof typeof showKeys) => {
    setShowKeys((prev) => ({ ...prev, [provider]: !prev[provider] }));
  };

  // Use localKeys if provided, otherwise fall back to store
  const getKey = (provider: string) => localKeys[provider] ?? (apiKeys as unknown as Record<string, string>)[provider] ?? '';

  return (
    <div className="settings-category-content">
      <h2>API Keys</h2>
      <p className="settings-hint" style={{ marginTop: 0, marginBottom: 8 }}>
        Keys are stored locally and encrypted in your browser.
      </p>

      <div className="settings-group">
        <div className="settings-group-title">AI Chat</div>

        <ApiKeyRow
          label="OpenAI API Key"
          provider="openai"
          value={getKey('openai')}
          placeholder="sk-..."
          linkUrl="https://platform.openai.com/api-keys"
          linkText="Get API Key"
          show={showKeys.openai}
          onToggle={() => toggleShowKey('openai')}
          onChange={(v) => onKeyChange('openai', v)}
        />

        <ApiKeyRow
          label="Anthropic API Key"
          provider="anthropic"
          value={getKey('anthropic')}
          placeholder="sk-ant-..."
          linkUrl="https://console.anthropic.com/settings/keys"
          linkText="Get API Key"
          show={showKeys.anthropic}
          onToggle={() => toggleShowKey('anthropic')}
          onChange={(v) => onKeyChange('anthropic', v)}
        />
        <p className="settings-hint" style={{ marginTop: -4, marginBottom: 8, fontSize: 11 }}>
          Works with any Anthropic plan including Max subscription.
        </p>

        {/* OAuth Login (Claude Max subscription) */}
        <div className="api-key-row" style={{ marginTop: 4 }}>
          <label>Claude Subscription</label>
          {isOAuthConnected ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)', opacity: 0.8 }}>
                Connected as <strong>{anthropicOAuthEmail}</strong>
              </span>
              <button className="toggle-visibility" onClick={handleOAuthSignOut} title="Sign out">
                Sign out
              </button>
            </div>
          ) : oauthState === 'waiting' || oauthState === 'exchanging' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <p className="settings-hint" style={{ margin: 0, fontSize: 11 }}>
                Authorize in the browser tab, then paste the code below:
              </p>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  value={oauthCode}
                  onChange={(e) => setOauthCode(e.target.value)}
                  placeholder="Paste code#state from callback page..."
                  style={{ flex: 1, fontSize: 12 }}
                  disabled={oauthState === 'exchanging'}
                  onKeyDown={(e) => { if (e.key === 'Enter') exchangeOAuthCode(); }}
                />
                <button
                  className="toggle-visibility"
                  onClick={exchangeOAuthCode}
                  disabled={!oauthCode.trim() || oauthState === 'exchanging'}
                >
                  {oauthState === 'exchanging' ? '...' : 'Connect'}
                </button>
              </div>
              {oauthError && (
                <p style={{ color: 'var(--error)', fontSize: 11, margin: 0 }}>{oauthError}</p>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <button
                className="toggle-visibility"
                onClick={startOAuthLogin}
                style={{ alignSelf: 'flex-start', padding: '4px 12px' }}
              >
                Sign in with Claude
              </button>
              {oauthState === 'error' && oauthError && (
                <p style={{ color: 'var(--error)', fontSize: 11, margin: 0 }}>{oauthError}</p>
              )}
              <p className="settings-hint" style={{ margin: 0, fontSize: 11 }}>
                Use your Claude Max/Pro subscription instead of an API key.
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="settings-group">
        <div className="settings-group-title">Transcription</div>
        <p className="settings-hint" style={{ marginTop: 0, marginBottom: 8, fontSize: 11 }}>
          OpenAI Whisper uses the OpenAI key from AI Chat above.
        </p>

        <ApiKeyRow
          label="AssemblyAI API Key"
          provider="assemblyai"
          value={getKey('assemblyai')}
          placeholder="Enter API key..."
          linkUrl="https://www.assemblyai.com/dashboard/signup"
          linkText="Get API Key"
          show={showKeys.assemblyai}
          onToggle={() => toggleShowKey('assemblyai')}
          onChange={(v) => onKeyChange('assemblyai', v)}
        />

        <ApiKeyRow
          label="Deepgram API Key"
          provider="deepgram"
          value={getKey('deepgram')}
          placeholder="Enter API key..."
          linkUrl="https://console.deepgram.com/signup"
          linkText="Get API Key"
          show={showKeys.deepgram}
          onToggle={() => toggleShowKey('deepgram')}
          onChange={(v) => onKeyChange('deepgram', v)}
        />
      </div>

      <div className="settings-group">
        <div className="settings-group-title">AI Video Generation</div>

        <ApiKeyRow
          label="PiAPI API Key"
          provider="piapi"
          value={getKey('piapi')}
          placeholder="Enter PiAPI key..."
          linkUrl="https://piapi.ai/workspace"
          linkText="Get API Key"
          show={showKeys.piapi}
          onToggle={() => toggleShowKey('piapi')}
          onChange={(v) => onKeyChange('piapi', v)}
        />
      </div>

      <div className="settings-group">
        <div className="settings-group-title">YouTube</div>

        <ApiKeyRow
          label="YouTube Data API v3 Key"
          provider="youtube"
          value={getKey('youtube')}
          placeholder="Enter YouTube API key..."
          linkUrl="https://console.cloud.google.com/apis/credentials"
          linkText="Get API Key"
          show={showKeys.youtube}
          onToggle={() => toggleShowKey('youtube')}
          onChange={(v) => onKeyChange('youtube', v)}
        />
      </div>
    </div>
  );
}
