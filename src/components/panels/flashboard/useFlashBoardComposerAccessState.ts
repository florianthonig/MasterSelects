const noop = (): void => undefined;

/**
 * Hosted access no longer exists in the local-only build: there is no account, no credits and no
 * hosted provider. The hook is kept so the composer keeps one place to ask, and every hosted
 * capability answers "unavailable" instead of each call site inventing its own check.
 */
export function useFlashBoardComposerAccessState() {
  return {
    accountSession: null as { authenticated: boolean } | null,
    canUseHostedPromptRefiner: false,
    hasHostedAudioAccess: false,
    hasHostedSession: false,
    hostedAIEnabled: false,
    openAuthDialog: noop,
    openPricingDialog: noop,
  };
}
