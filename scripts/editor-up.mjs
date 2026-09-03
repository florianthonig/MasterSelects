#!/usr/bin/env node
// Bring up everything an external agent needs to drive the editor:
// the Vite dev server (which hosts the agent-control bridge), a browser tab
// (the bridge's execution authority), and a registered bridge session.
//
// The bridge only answers tool calls while a real editor tab is connected, so
// starting the server alone is not enough - this waits for the session to appear.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tokenPath = path.join(projectRoot, '.ai-bridge-token');
const baseUrl = (process.env.MASTERSELECTS_BRIDGE_URL || 'http://localhost:5173').replace(/\/+$/, '');
const browserSession = process.env.MASTERSELECTS_BROWSER_SESSION || 'ms';
const headed = process.argv.includes('--headed');
const keepOpen = process.argv.includes('--keep-open');

function log(message) {
  process.stdout.write(`[editor-up] ${message}\n`);
}

async function sleep(ms) {
  await new Promise((resolve) => { setTimeout(resolve, ms); });
}

async function serverIsUp() {
  try {
    const response = await fetch(`${baseUrl}/`, { method: 'GET' });
    return response.ok;
  } catch {
    return false;
  }
}

function readToken() {
  try {
    const token = fs.readFileSync(tokenPath, 'utf8').trim();
    return token || null;
  } catch {
    return null;
  }
}

async function listSessions(token) {
  try {
    const response = await fetch(`${baseUrl}/api/agent-control/sessions`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return [];
    const payload = await response.json();
    return payload?.data?.sessions ?? [];
  } catch {
    return [];
  }
}

async function waitFor(label, predicate, { attempts = 60, intervalMs = 1000 } = {}) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const result = await predicate();
    if (result) return result;
    await sleep(intervalMs);
  }
  throw new Error(`Timed out waiting for ${label}.`);
}

async function openTab() {
  // agent-browser keeps the tab alive in a background daemon, which is what the
  // bridge needs; `open` is the fallback when it is not installed.
  const { spawnSync: run } = await import('node:child_process');
  const probe = run('agent-browser', ['--version'], { stdio: 'ignore' });
  if (probe.status === 0) {
    const args = ['--session', browserSession];
    if (headed) args.push('--headed');
    args.push('open', `${baseUrl}/`);
    const opened = run('agent-browser', args, { stdio: 'ignore' });
    if (opened.status === 0) return 'agent-browser';
  }
  if (process.platform === 'darwin') {
    run('open', [`${baseUrl}/`], { stdio: 'ignore' });
    return 'system browser';
  }
  return null;
}

async function main() {
  let devServer = null;

  if (await serverIsUp()) {
    log(`dev server already running at ${baseUrl}`);
  } else {
    log('starting vite dev server...');
    devServer = spawn('npm', ['run', 'dev'], {
      cwd: projectRoot,
      detached: !keepOpen,
      stdio: keepOpen ? 'inherit' : 'ignore',
    });
    if (!keepOpen) devServer.unref();
    await waitFor('the dev server', serverIsUp, { attempts: 60 });
    log(`dev server up at ${baseUrl}`);
  }

  const token = await waitFor('the bridge token', async () => readToken(), { attempts: 30 });
  log(`bridge token: ${tokenPath}`);

  let sessions = await listSessions(token);
  if (sessions.length === 0) {
    const via = await openTab();
    if (!via) {
      log('could not open a browser automatically - open ' + baseUrl + ' yourself');
    } else {
      log(`opened an editor tab via ${via}`);
    }
    sessions = await waitFor('a browser tab to register with the bridge', async () => {
      const found = await listSessions(token);
      return found.length > 0 ? found : null;
    }, { attempts: 45 });
  }

  const session = sessions[0];
  log('bridge ready');
  process.stdout.write(`${JSON.stringify({
    baseUrl,
    sessionId: session.sessionId,
    tokenPath,
    devToolCount: session.devToolCount,
    chatToolCount: session.chatToolCount,
    projectName: session.projectName,
    projectFileOpen: session.projectFileOpen,
  }, null, 2)}\n`);
}

main().catch((error) => {
  process.stderr.write(`[editor-up] ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
