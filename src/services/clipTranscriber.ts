// Clip Transcriber Service
// Handles transcription of individual clips using local Whisper

import { Logger } from './logger';
import { triggerTimelineSave, useMediaStore } from '../stores/mediaStore';
import type { TranscriptWord } from '../types/clipMetadata';
import { projectFileService } from './project/ProjectFileService';
import {
  extractAudioBuffer,
  isAudioBearingFile,
  resampleAudio,
} from './transcription/audioPrep';
import {
  propagateTranscriptToMediaFile,
  updateClipTranscript,
} from './transcription/artifactPersistence';
import { resolveClipTranscriptWords } from './transcription/clipTranscriptResolver';
import { findGaps, mergeTranscriptWords } from './transcription/resultMapping';
import { runWorkerTranscription } from './transcription/workerClient';
import {
  beginTranscriptionRun,
  cancelTranscriptionRun,
  finishTranscriptionRun,
  hasActiveTranscriptionRun,
  isActiveTranscriptionRun,
  isTranscriptionAbort,
  publishTranscriptionRunUpdate,
  restoreActiveTranscriptionRun,
} from './transcription/transcriptionRunController';
import {
  findTimelineAnalysisClip,
  findTimelineAnalysisMediaFile,
  readTimelineAnalysisClips,
} from './timeline/timelineRuntimeCoordinator';

const log = Logger.create('ClipTranscriber');
/**
 * Extract audio from a clip's file and transcribe it.
 * Signed-in accounts use the selected hosted transcription provider. Signed-out
 * accounts may only use explicitly selected local transcription; browser-supplied
 * provider credentials are never a fallback.
 * When continueMode is true, only transcribes uncovered time ranges.
 */
export async function transcribeClip(
  clipId: string,
  language: string = 'auto',
  options?: { continueMode?: boolean },
): Promise<void> {
  if (hasActiveTranscriptionRun()) {
    log.warn('Already transcribing');
    return;
  }

  const clips = readTimelineAnalysisClips();
  const clip = clips.find(c => c.id === clipId);

  if (!clip || !clip.file) {
    log.warn('Clip not found or has no file', { clipId });
    return;
  }

  if (!isAudioBearingFile(clip.file)) {
    log.warn('File does not contain audio', { type: clip.file.type || '', name: clip.file.name || '' });
    return;
  }

  const continueMode = options?.continueMode ?? false;
  const linkedClip = clip.linkedClipId
    ? clips.find(c => c.id === clip.linkedClipId)
    : clips.find(c => c.linkedClipId === clip.id);
  const existingTranscript = resolveClipTranscriptWords(clip)
    ?? (linkedClip ? resolveClipTranscriptWords(linkedClip) : undefined);
  const mediaFileId = clip.source?.mediaFileId || clip.mediaFileId;
  const mediaFile = mediaFileId
    ? findTimelineAnalysisMediaFile(mediaFileId)
    : undefined;
  const inPoint = clip.inPoint || 0;
  const outPoint = clip.outPoint || clip.duration;
  let transcriptionGaps: [number, number][] | null = null;

  if (continueMode && mediaFileId && projectFileService.isProjectOpen()) {
    try {
      const transcribedRanges = await projectFileService.getTranscribedRanges(mediaFileId);
      transcriptionGaps = findGaps(transcribedRanges, inPoint, outPoint);
      if (transcriptionGaps.length === 0) {
        log.info('No gaps to transcribe, clip is fully covered');
        return;
      }
      log.info(`Continue mode: ${transcriptionGaps.length} gaps to transcribe`, { gaps: transcriptionGaps });
    } catch (err) {
      log.warn('Failed to get transcribed ranges for continue mode', err);
      transcriptionGaps = null;
    }
  }

  const run = beginTranscriptionRun({
    clipId,
    clipSnapshot: {
      message: clip.transcriptMessage,
      progress: clip.transcriptProgress ?? 0,
      status: clip.transcriptStatus ?? (existingTranscript?.length ? 'ready' : 'none'),
      words: existingTranscript,
    },
    mediaFileId,
    mediaSnapshot: mediaFile
      ? {
          artifact: mediaFile.transcriptArtifact,
          progress: mediaFile.transcriptFusionProgress,
          status: mediaFile.transcriptStatus,
          words: mediaFile.transcript,
        }
      : undefined,
  });
  const { signal } = run.controller;
  const publishClipUpdate = (data: Parameters<typeof updateClipTranscript>[1]): void =>
    publishTranscriptionRunUpdate(run, data);
  const publishProviderUpdate: typeof updateClipTranscript = (_targetClipId, data) =>
    publishClipUpdate(data);

  const providerName = 'Local Whisper';
  log.info(`Starting transcription for ${clip.name} using ${providerName}${continueMode ? ' (continue mode)' : ''}`);

  publishClipUpdate({
    status: 'transcribing',
    progress: 0,
    message: 'Extracting audio...',
  });
  try {
    const ranges = transcriptionGaps || [[inPoint, outPoint] as [number, number]];
    const allNewWords: TranscriptWord[] = [];
    const totalDuration = ranges.reduce((sum, [s, e]) => sum + (e - s), 0);
    let processedDuration = 0;

    for (let ri = 0; ri < ranges.length; ri++) {
      signal.throwIfAborted();
      const [rangeStart, rangeEnd] = ranges[ri];
      const rangeDuration = rangeEnd - rangeStart;

      log.debug(`Extracting audio from ${rangeStart.toFixed(1)}s to ${rangeEnd.toFixed(1)}s (${rangeDuration.toFixed(1)}s)`);

      const audioBuffer = await extractAudioBuffer(clip.file, rangeStart, rangeEnd);
      signal.throwIfAborted();
      const audioDuration = audioBuffer.duration;

      log.debug(`Audio extracted: ${audioDuration.toFixed(1)}s`);

      const progressBase = Math.round((processedDuration / totalDuration) * 100);
      const progressScale = rangeDuration / totalDuration;
      const audioData = await resampleAudio(audioBuffer, 16000);
      publishClipUpdate({
        progress: progressBase + Math.round(5 * progressScale),
        message: ranges.length > 1 ? `Transcribing range ${ri + 1}/${ranges.length}...` : 'Starting local transcription...',
      });
      const words = await runWorkerTranscription(
        clipId,
        audioData,
        language,
        audioDuration,
        rangeStart,
        publishProviderUpdate,
      );

      allNewWords.push(...words);
      processedDuration += rangeDuration;
    }

    const finalWords = continueMode && existingTranscript?.length
      ? mergeTranscriptWords(existingTranscript, allNewWords)
      : allNewWords;
    const fusionArtifact = undefined;

    signal.throwIfAborted();
    publishClipUpdate({
      status: 'ready',
      progress: 100,
      words: finalWords,
      message: undefined,
    });
    triggerTimelineSave();

    if (isActiveTranscriptionRun(run) && mediaFileId) {
      const newRanges: [number, number][] = ranges.map(([s, e]) => [s, e]);
      const saved = await propagateTranscriptToMediaFile(
        mediaFileId,
        allNewWords,
        newRanges,
        fusionArtifact,
      );
      if (!saved && projectFileService.isProjectOpen()) {
        throw new Error('Transcript completed but could not be saved to the project.');
      }
    }

    log.info(`Complete: ${finalWords.length} words for ${clip.name}`);
  } catch (error) {
    if (isTranscriptionAbort(error, signal) || !isActiveTranscriptionRun(run)) {
      restoreActiveTranscriptionRun(run);
      log.info('Transcription cancelled', { clipId });
      return;
    }
    log.error('Transcription failed', error);
    publishClipUpdate({
      status: 'error',
      progress: 0,
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  } finally {
    finishTranscriptionRun(run);
  }
}

/**
 * Clear transcript from a clip.
 */
export function clearClipTranscript(clipId: string): void {
  const clip = findTimelineAnalysisClip(clipId);
  const mediaFileId = clip?.source?.mediaFileId || clip?.mediaFileId;
  updateClipTranscript(clipId, {
    status: 'none',
    progress: 0,
    words: undefined,
    message: undefined,
  });
  if (mediaFileId) {
    useMediaStore.setState(state => ({
      files: state.files.map(file => file.id === mediaFileId
        ? {
            ...file,
            transcriptStatus: 'none',
            transcript: undefined,
            transcriptArtifact: undefined,
            transcriptFusionProgress: undefined,
            transcriptCoverage: 0,
            transcribedRanges: undefined,
          }
        : file),
    }));
    projectFileService.deleteTranscript(mediaFileId).catch(error => {
      log.warn('Failed to delete transcript artifact', error);
    });
  }
  triggerTimelineSave();
}

/**
 * Cancel ongoing transcription.
 */
export function cancelTranscription(clipId?: string): void {
  cancelTranscriptionRun(clipId);
}
