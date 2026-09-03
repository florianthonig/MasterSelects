#!/usr/bin/env node
// Create a MasterSelects project on disk, outside the browser.
//
// The editor normally creates a project through the File System Access API,
// which needs a picker and therefore a real user gesture. A project is just a
// folder of empty subdirectories plus a project.json, so an agent can lay one
// out directly and then have the editor open it - see the `openProject` editor
// tool, which resolves a project by name inside the already-granted projects
// folder without opening a picker.
//
// Usage:
//   node scripts/create-project.mjs "My Project"
//   node scripts/create-project.mjs "My Project" --root ~/Documents/MasterSelects
//   node scripts/create-project.mjs "Vertical" --width 1080 --height 1920 --fps 30

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Mirrors PROJECT_FOLDER_PATHS in src/services/project/core/constants.ts.
const PROJECT_FOLDER_PATHS = [
  'Raw',
  'Raw/Baked Audio',
  'Proxy',
  'Audio Proxies',
  'Analysis',
  'Transcripts',
  'Cache',
  'Cache/thumbnails',
  'Cache/face-thumbnails',
  'Cache/splats',
  'Cache/waveforms',
  'Cache/artifacts',
  'Renders',
  'Backups',
  'Downloads',
  'Prompts',
  'AI/Chat',
];

const DEFAULT_ROOT = path.join(os.homedir(), 'Documents', 'MasterSelects');

function parseArgs(argv) {
  const positional = [];
  const flags = new Map();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      flags.set(arg.slice(2), argv[i + 1]);
      i += 1;
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function numberFlag(flags, key, fallback) {
  const raw = flags.get(key);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`--${key} must be a positive number, got "${raw}"`);
  }
  return value;
}

/**
 * The shape written by ProjectCoreService.initializeProject. Everything the app
 * adds later (uiState, textItems, solidItems, ...) is optional on load, so a
 * fresh project only needs these fields.
 */
function buildProjectFile({ name, width, height, frameRate }) {
  const now = new Date().toISOString();
  const mainCompId = `comp-${Date.now()}`;
  return {
    version: 1,
    name,
    createdAt: now,
    updatedAt: now,
    settings: { width, height, frameRate, sampleRate: 48000 },
    media: [],
    compositions: [{
      id: mainCompId,
      name: 'Main Comp',
      width,
      height,
      frameRate,
      duration: 60,
      backgroundColor: '#000000',
      folderId: null,
      tracks: [
        { id: 'track-v1', name: 'Video 1', type: 'video', height: 60, locked: false, visible: true, muted: false, solo: false },
        { id: 'track-a1', name: 'Audio 1', type: 'audio', height: 40, locked: false, visible: true, muted: false, solo: false },
      ],
      clips: [],
      markers: [],
      tempoMap: {
        events: [{ id: 'tempo-project', time: 0, bpm: 60, numerator: 4, denominator: 4, curve: 'jump' }],
      },
      rulerLanes: [{ id: 'ruler-lane-time', format: 'time' }],
      activeRulerLaneId: 'ruler-lane-time',
    }],
    folders: [],
    activeCompositionId: mainCompId,
    openCompositionIds: [mainCompId],
    expandedFolderIds: [],
  };
}

function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const name = positional[0];
  if (!name) {
    throw new Error('Usage: node scripts/create-project.mjs "<project name>" [--root <dir>] [--width N] [--height N] [--fps N]');
  }
  if (name.includes('/') || name.includes('\\') || name === '.' || name === '..') {
    throw new Error(`Project name must be a single folder name, got "${name}"`);
  }

  const rawRoot = flags.get('root') || DEFAULT_ROOT;
  const root = rawRoot.startsWith('~')
    ? path.join(os.homedir(), rawRoot.slice(1))
    : path.resolve(rawRoot);
  const projectDir = path.join(root, name);

  if (fs.existsSync(path.join(projectDir, 'project.json'))) {
    throw new Error(`A project already exists at ${projectDir}`);
  }

  const projectFile = buildProjectFile({
    name,
    width: numberFlag(flags, 'width', 1920),
    height: numberFlag(flags, 'height', 1080),
    frameRate: numberFlag(flags, 'fps', 30),
  });

  for (const folder of PROJECT_FOLDER_PATHS) {
    fs.mkdirSync(path.join(projectDir, folder), { recursive: true });
  }
  fs.writeFileSync(
    path.join(projectDir, 'project.json'),
    `${JSON.stringify(projectFile, null, 2)}\n`,
  );

  process.stdout.write(`${JSON.stringify({
    name,
    path: projectDir,
    root,
    settings: projectFile.settings,
    compositionId: projectFile.activeCompositionId,
    hint: 'Open it with the openProject editor tool, or the editor\'s "Open Existing" picker.',
  }, null, 2)}\n`);
}

try {
  main();
} catch (error) {
  process.stderr.write(`[create-project] ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
