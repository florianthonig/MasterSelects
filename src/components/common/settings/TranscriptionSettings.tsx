import { useSettingsStore, type TranscriptionProvider } from '../../../stores/settingsStore';

const providers: { id: TranscriptionProvider; label: string; description: string }[] = [
  { id: 'local', label: 'Local Whisper Base', description: 'Private browser transcription, no API key needed.' },
];

export function TranscriptionSettings() {
  const { setTranscriptionProvider } = useSettingsStore();
  const activeProvider: TranscriptionProvider = 'local';

  return (
    <div className="settings-category-content">
      <h2>Transcription</h2>

      <div className="settings-group">
        <div className="settings-group-title">Provider</div>

        <div className="provider-list">
          {providers.map((provider) => (
            <label
              key={provider.id}
              className={[
                'provider-option',
                activeProvider === provider.id ? 'active' : '',
              ].filter(Boolean).join(' ')}
            >
              <input
                type="radio"
                name="transcriptionProvider"
                value={provider.id}
                checked={activeProvider === provider.id}
                onChange={() => setTranscriptionProvider(provider.id)}
              />
              <div className="provider-info">
                <span className="provider-label">{provider.label}</span>
                <span className="provider-description">{provider.description}</span>
              </div>
            </label>
          ))}
        </div>
        <p className="settings-hint">
          Transcription runs entirely on this device with Local Whisper. Timeline clip menus show
          the active provider before transcription starts.
        </p>
      </div>
    </div>
  );
}
