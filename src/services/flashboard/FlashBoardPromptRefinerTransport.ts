import type {
  RefineFlashBoardPromptInput,
  RefineFlashBoardPromptStreamOptions,
} from './FlashBoardPromptRefinerTypes';

export const NO_PROMPT_REFINER_MESSAGE =
  'Prompt refinement needs a hosted model and is not available in the local-only build.';

/**
 * Prompt refinement was a hosted model call. The local-only build keeps the refiner entry point so
 * callers still compile and fail with a clear message instead of silently doing nothing.
 */
export async function refineFlashBoardPromptHostedTransport(
  _input: RefineFlashBoardPromptInput,
  _options: Pick<RefineFlashBoardPromptStreamOptions, 'signal'> = {},
): Promise<string> {
  throw new Error(NO_PROMPT_REFINER_MESSAGE);
}
