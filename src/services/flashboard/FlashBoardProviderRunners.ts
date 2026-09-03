import type { GenerationReferenceMedia } from '../aiGenerationContracts';
import type {
  FlashBoardGenerationOutput,
  FlashBoardGenerationRequest,
  FlashBoardJobRefund,
  FlashBoardMediaType,
} from '../../stores/flashboardStore/types';

export const NO_GENERATION_PROVIDER_MESSAGE =
  'AI media generation needs a hosted provider and is not available in the local-only build.';

type FlashBoardProviderProcessingUpdate = {
  status: 'processing';
  remoteTaskId?: string;
  progress?: number;
  startedAt?: number;
  outputs?: FlashBoardGenerationOutput[];
};

export interface FlashBoardProviderAsset {
  file?: File;
  mediaType: FlashBoardMediaType;
  outputId?: string;
  title?: string;
  url?: string;
}

export type FlashBoardProviderRunnerResult = {
  status: 'completed' | 'failed';
  remoteTaskId?: string;
  progress?: number;
  error?: string;
  assetUrl?: string;
  assetFile?: File;
  mediaType?: FlashBoardMediaType;
  assets?: FlashBoardProviderAsset[];
  outputs?: FlashBoardGenerationOutput[];
  refund?: FlashBoardJobRefund;
} | null;

interface FlashBoardProviderRunnerContext {
  recordId: string;
  request: FlashBoardGenerationRequest;
  abortController: AbortController;
  registerRunningJob: (remoteTaskId: string) => void;
  onProcessing: (update: FlashBoardProviderProcessingUpdate) => void;
  resolveReferenceImage: (mediaFileId: string | undefined) => Promise<string | undefined>;
  resolveHostedReferenceMedia: (mediaFileId: string) => Promise<GenerationReferenceMedia>;
}

interface FlashBoardProviderResumeContext {
  request: FlashBoardGenerationRequest;
  remoteTaskId: string;
  abortController: AbortController;
  onProcessing: (update: FlashBoardProviderProcessingUpdate) => void;
}

/**
 * Every generation provider (Kie.ai video/image, Suno music, ElevenLabs speech) ran through the
 * hosted backend. The local-only build keeps the job contract so the storyboard and job pipeline
 * still compile and surface a clear failure, rather than appearing to queue work that never runs.
 */
export async function runFlashBoardProviderJob(
  _context: FlashBoardProviderRunnerContext,
): Promise<FlashBoardProviderRunnerResult> {
  return {
    status: 'failed',
    error: NO_GENERATION_PROVIDER_MESSAGE,
  };
}

export async function resumeFlashBoardProviderJob({
  remoteTaskId,
}: FlashBoardProviderResumeContext): Promise<FlashBoardProviderRunnerResult> {
  return {
    status: 'failed',
    error: NO_GENERATION_PROVIDER_MESSAGE,
    remoteTaskId,
  };
}
