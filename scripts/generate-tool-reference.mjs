#!/usr/bin/env node
// Regenerate docs/Features/Editor-Tool-Reference.md from the LIVE bridge.
//
// The tool surface is assembled at runtime from the tool registry and the policy
// table, so a hand-maintained list goes stale the moment a definition changes.
// This reads whatever the connected tab actually exposes.
//
// Usage: npm run editor && node scripts/generate-tool-reference.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseUrl = (process.env.MASTERSELECTS_BRIDGE_URL || 'http://localhost:5173').replace(/\/+$/, '');
const outPath = path.join(projectRoot, 'docs', 'Features', 'Editor-Tool-Reference.md');

// Prefix -> section, in the order they appear in the generated page. The first
// matching pattern wins; every pattern is anchored and specific enough that the
// display order below is also a safe match order.
const SECTIONS = [
  ['Projects', /^(listProjects|openProject)/],
  ['Timeline inspection', /^(getTimeline|getClipsInTimeRange|getClipDetails|verifyTimelineInvariants|getMarkers)/],
  ['Tracks', /^(createTrack|deleteTrack|setTrack)/],
  ['Clips: placement and arrangement', /^(addClipSegment|moveClip$|reorderClips|deleteClip)/],
  ['Clips: trimming and splitting', /^(splitClip|trimClip|cutRangesFromClip)/],
  ['Selection, playhead and markers', /^(setPlayhead|setInOutPoints|selectClips|clearSelection|addMarker|removeMarker)/],
  ['Playback and transport', /^(play$|pause$|simulate|monitorManualPause|setClipSpeed)/],
  ['Transform', /^(setTransform)/],
  ['Batch and history', /^(executeBatch|undo$|redo$)/],
  ['Text and titles', /^(createTextClip|getTextProperties|updateTextProperties|setTextBox|addTextBounds|createEditableTitleStack|manageEditableHook|refineEditableHook)/],
  ['Captions', /^(createCaptionClip|getCaptionProperties|updateCaptionProperties)/],
  ['Motion design', /^(getMotion|createMotion|updateMotion|editMotion|setMotion|configureMotion|saveMotion|listMotion|applyMotion)/],
  ['Effects and transitions', /^(listEffects|addEffect|updateEffect|removeEffect|addTransition|removeTransition)/],
  ['Keyframes', /^(getKeyframes|addKeyframe|removeKeyframe)/],
  ['Masks and rotoscoping', /^(getMasks|addRectangleMask|addEllipseMask|addMask|updateMask|removeMask|addMaskPathKeyframe|addVertex|updateVertex|removeVertex)/],
  ['Media library and import', /^(getMediaItems|createMediaFolder|renameMediaItem|deleteMediaItem|moveMediaItems|selectMediaItems|listLocalFiles|importLocalFiles|createComposition|openComposition|searchVideos|listVideoFormats|downloadAndImportVideo|getYouTubeVideos)/],
  ['Analysis and transcription', /^(startClip|getClipAnalysis|getClipTranscript|getClipFaceAnalysis|getSpeechMarkers|findSilent|findLowQuality|repairClipTranscript|mergeClipFace|moveClipFace|assignClipFace)/],
  ['Storyboard and variants', /^(addStoryboard|updateStoryboard|listStoryboard|createTimelineVariantSet|addTimelineVariantOption|materializeTimelineVariantOption|listTimelineVariantOptions|commitTimelineVariantOption|archiveTimelineVariantSet)/],
  ['Preview capture and QA', /^(captureFrame|getFramesAtTimes|getCutPreviewQuad|runPixelParticle)/],
  ['Diagnostics', /^(getStats|getLogs|getAudioDiagnostics|getPlaybackTrace|getRuntimeDiagnostics|clearRuntimeDiagnostics|purgePlaybackPath|samplePlaybackFramePacing|getCaptureState|setRenderHostMode)/],
  ['Node workspace', /^(getNodeWorkspaceDebugState|sendAINodePrompt)/],
  ['Worker-first evidence and parity', /^(runWorkerFirst|captureWorkerFirst|verifyWorkerFirst)/],
];

function readToken() {
  const custom = process.env.MASTERSELECTS_BRIDGE_TOKEN_FILE;
  const tokenPath = custom ? path.resolve(custom) : path.join(projectRoot, '.ai-bridge-token');
  return fs.readFileSync(tokenPath, 'utf8').trim();
}

/** The gate in tools/devBridge/agentControlEndpoints.ts, mirrored so the table matches reality. */
function isGated(policy) {
  return policy.readOnly === false
    || policy.requiresConfirmation === true
    || policy.localFileAccess === true
    || policy.sensitiveDataAccess === true;
}

function sectionFor(name) {
  const hit = SECTIONS.find(([, pattern]) => pattern.test(name));
  return hit ? hit[0] : 'Other';
}

function firstSentence(text) {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  const stop = clean.search(/\.\s|\.$/);
  const sentence = stop === -1 ? clean : clean.slice(0, stop + 1);
  return (sentence.length > 180 ? `${sentence.slice(0, 177)}...` : sentence).replace(/\|/g, '\\|');
}

async function main() {
  const token = readToken();
  const response = await fetch(`${baseUrl}/api/agent-control/tools?surface=devBridge`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const payload = await response.json();
  if (!payload?.success) {
    throw new Error(payload?.error || 'Bridge did not return a tool list. Run `npm run editor` first.');
  }

  const tools = payload.data.tools
    .map((entry) => ({
      name: entry.definition.function.name,
      description: firstSentence(entry.definition.function.description),
      policy: entry.policy ?? {},
    }))
    .sort((left, right) => left.name.localeCompare(right.name));

  const grouped = new Map(SECTIONS.map(([title]) => [title, []]));
  grouped.set('Other', []);
  for (const tool of tools) grouped.get(sectionFor(tool.name)).push(tool);

  const gatedCount = tools.filter((tool) => isGated(tool.policy)).length;

  const lines = [
    '[Back to Documentation Index](./README.md)',
    '',
    '# Editor Tool Reference',
    '',
    'Every tool the running editor exposes on the `devBridge` surface, as published to MCP clients',
    'through the bridge. See [AI Bridge Control](./AI-Bridge-Control.md) for the wire contract, the',
    'confirmation rules and session targeting.',
    '',
    '> Generated from a live editor by `node scripts/generate-tool-reference.mjs`. Do not hand-edit:',
    '> the surface is assembled at runtime, so regenerate instead.',
    '',
    `**${tools.length} tools** - ${gatedCount} require \`confirm: true\`, ${tools.length - gatedCount} are freely callable.`,
    '',
    'The **Confirm** column reflects the gate exactly: a tool is gated when it mutates state, sets',
    '`requiresConfirmation`, reads local files, or touches sensitive data. That is why some read-only',
    'diagnostics still need confirmation.',
    '',
  ];

  for (const [title, entries] of grouped) {
    if (entries.length === 0) continue;
    lines.push(`## ${title}`, '');
    lines.push('| Tool | Confirm | Risk | Description |');
    lines.push('|---|---|---|---|');
    for (const tool of entries) {
      const gate = isGated(tool.policy) ? 'yes' : 'no';
      const risk = tool.policy.riskLevel ?? 'unknown';
      lines.push(`| \`${tool.name}\` | ${gate} | ${risk} | ${tool.description} |`);
    }
    lines.push('');
  }

  fs.writeFileSync(outPath, `${lines.join('\n').trimEnd()}\n`);
  process.stdout.write(`Wrote ${outPath} (${tools.length} tools, ${gatedCount} gated)\n`);
}

main().catch((error) => {
  process.stderr.write(`[tool-reference] ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
