import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { APP_VERSION } from './src/version'
import crypto from 'crypto'
import https from 'https'
import fs from 'fs'
import path from 'path'

// Local File Server - serves local files for AI-driven import
function localFileServer(): Plugin {
  return {
    name: 'local-file-server',
    configureServer(server) {
      // Serve a local file by absolute path
      server.middlewares.use('/api/local-file', (req, res) => {
        if (req.method !== 'GET') {
          res.statusCode = 405;
          res.end('Method not allowed');
          return;
        }
        const url = new URL(req.url!, `http://${req.headers.host}`);
        const filePath = url.searchParams.get('path');
        if (!filePath) {
          res.statusCode = 400;
          res.end('Missing path parameter');
          return;
        }

        const resolved = path.resolve(filePath);
        if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
          res.statusCode = 404;
          res.end('File not found');
          return;
        }

        const stat = fs.statSync(resolved);
        const ext = path.extname(resolved).toLowerCase();
        const mimeTypes: Record<string, string> = {
          '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
          '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo',
          '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.aac': 'audio/aac', '.ogg': 'audio/ogg',
          '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
          '.gif': 'image/gif', '.webp': 'image/webp',
        };
        res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
        res.setHeader('Access-Control-Allow-Origin', '*');

        // Support range requests for video seeking
        const range = req.headers.range;
        if (range) {
          const parts = range.replace(/bytes=/, '').split('-');
          const start = parseInt(parts[0], 10);
          const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
          res.statusCode = 206;
          res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
          res.setHeader('Content-Length', end - start + 1);
          res.setHeader('Accept-Ranges', 'bytes');
          fs.createReadStream(resolved, { start, end }).pipe(res);
        } else {
          res.setHeader('Content-Length', stat.size);
          res.setHeader('Accept-Ranges', 'bytes');
          fs.createReadStream(resolved).pipe(res);
        }
      });

      // List media files in a directory
      server.middlewares.use('/api/local-files', (req, res) => {
        if (req.method !== 'GET') {
          res.statusCode = 405;
          res.end('Method not allowed');
          return;
        }
        const url = new URL(req.url!, `http://${req.headers.host}`);
        const dirPath = url.searchParams.get('dir');
        const extFilter = url.searchParams.get('ext')?.split(',') ||
          ['.mp4', '.webm', '.mov', '.mkv', '.avi', '.mp3', '.wav', '.png', '.jpg', '.jpeg'];

        if (!dirPath) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Missing dir parameter' }));
          return;
        }

        const resolved = path.resolve(dirPath);
        if (!fs.existsSync(resolved)) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Directory not found' }));
          return;
        }

        try {
          const entries = fs.readdirSync(resolved);
          const files = entries
            .filter(f => extFilter.some(ext => f.toLowerCase().endsWith(ext)))
            .map(f => {
              const fullPath = path.join(resolved, f);
              const stat = fs.statSync(fullPath);
              return {
                name: f,
                path: fullPath.replace(/\\/g, '/'),
                size: stat.size,
                modified: stat.mtime.toISOString(),
              };
            });
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ files }));
        } catch {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Failed to list directory' }));
        }
      });
    },
  };
}

// Browser Log Bridge - allows AI agents to read browser console logs
function browserLogBridge(): Plugin {
  const logFile = path.resolve(__dirname, '.browser-logs.json');

  return {
    name: 'browser-log-bridge',
    configureServer(server) {
      // Handle log sync from browser
      server.middlewares.use('/api/logs', (req, res) => {
        if (req.method === 'POST') {
          let body = '';
          req.on('data', (chunk: Buffer) => body += chunk.toString());
          req.on('end', () => {
            try {
              fs.writeFileSync(logFile, body);
              res.statusCode = 200;
              res.end('ok');
            } catch {
              res.statusCode = 500;
              res.end('write error');
            }
          });
        } else if (req.method === 'GET') {
          // AI agent reads logs via this endpoint
          try {
            const logs = fs.existsSync(logFile)
              ? fs.readFileSync(logFile, 'utf-8')
              : '{"totalLogs":0,"errorCount":0,"warnCount":0,"recentErrors":[],"activeModules":[]}';
            res.setHeader('Content-Type', 'application/json');
            res.end(logs);
          } catch {
            res.statusCode = 500;
            res.end('{}');
          }
        } else {
          res.statusCode = 405;
          res.end('Method not allowed');
        }
      });
    }
  };
}

// AI Tools Bridge - lets external agents (Claude CLI) execute aiTools via HTTP
// Flow: POST /api/ai-tools → Vite server → HMR → browser → aiTools.execute() → HMR → HTTP response
function aiToolsBridge(): Plugin {
  const pendingRequests = new Map<string, { resolve: (value: unknown) => void; timer: ReturnType<typeof setTimeout> }>();
  let requestCounter = 0;

  return {
    name: 'ai-tools-bridge',
    configureServer(server) {
      // Listen for results coming back from the browser via HMR
      server.hot.on('ai-tools:result', (data: { requestId: string; result: unknown }) => {
        const pending = pendingRequests.get(data.requestId);
        if (pending) {
          clearTimeout(pending.timer);
          pendingRequests.delete(data.requestId);
          pending.resolve(data.result);
        }
      });

      server.middlewares.use('/api/ai-tools', (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }

        if (req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ status: 'ready', pending: pendingRequests.size }));
          return;
        }

        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('Method not allowed');
          return;
        }

        let body = '';
        req.on('data', (chunk: Buffer) => body += chunk.toString());
        req.on('end', () => {
          try {
            const { tool, args = {} } = JSON.parse(body);
            if (!tool) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: false, error: 'Missing "tool" field' }));
              return;
            }

            const requestId = `r${++requestCounter}-${crypto.randomUUID().slice(0, 8)}`;

            const resultPromise = new Promise((resolve) => {
              const timer = setTimeout(() => {
                pendingRequests.delete(requestId);
                resolve({ success: false, error: 'Timeout: no browser tab responded within 30s' });
              }, 30000);

              pendingRequests.set(requestId, { resolve, timer });
              server.hot.send('ai-tools:execute', { requestId, tool, args });
            });

            resultPromise.then((result) => {
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(result));
            });
          } catch {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ success: false, error: 'Invalid JSON body' }));
          }
        });
      });
    },
  };
}

// Anthropic API Proxy + OAuth endpoints
// Supports both API key (x-anthropic-key header) and OAuth Bearer token auth
const ANTHROPIC_OAUTH_CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e';
const ANTHROPIC_OAUTH_REDIRECT_URI = 'https://console.anthropic.com/oauth/code/callback';
const ANTHROPIC_OAUTH_SCOPES = 'org:create_api_key user:profile user:inference';

function anthropicProxy(): Plugin {
  // PKCE state storage (in-memory, keyed by state param)
  const pkceStore = new Map<string, { codeVerifier: string; createdAt: number }>();

  // Clean up old PKCE entries (older than 10 minutes)
  function cleanPkceStore() {
    const now = Date.now();
    for (const [key, val] of pkceStore) {
      if (now - val.createdAt > 600000) pkceStore.delete(key);
    }
  }

  // Helper: POST JSON to a URL using native fetch (matches Anthropic's expected format)
  async function postJson(url: string, body: Record<string, string>): Promise<{ status: number; data: unknown }> {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    let data: unknown;
    try { data = await response.json(); }
    catch { data = await response.text(); }
    return { status: response.status, data };
  }

  // Helper: read request body as JSON
  function readBody(req: { on: (event: string, cb: (data?: Buffer) => void) => void }): Promise<Record<string, string>> {
    return new Promise((resolve) => {
      let body = '';
      req.on('data', (chunk?: Buffer) => { if (chunk) body += chunk.toString(); });
      req.on('end', () => {
        try { resolve(JSON.parse(body)); }
        catch { resolve({}); }
      });
    });
  }

  function setCors(res: { setHeader: (k: string, v: string) => void }) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-anthropic-key, x-anthropic-oauth, anthropic-beta');
  }

  return {
    name: 'anthropic-proxy',
    configureServer(server) {

      // --- OAuth: Start login flow ---
      server.middlewares.use('/api/anthropic-auth/start', (_req, res) => {
        setCors(res);
        if (_req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }

        cleanPkceStore();

        // Generate PKCE code_verifier and code_challenge
        const codeVerifier = crypto.randomBytes(32).toString('base64url');
        const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
        const state = crypto.randomBytes(32).toString('base64url');

        pkceStore.set(state, { codeVerifier, createdAt: Date.now() });

        const params = new URLSearchParams({
          code: 'true',
          client_id: ANTHROPIC_OAUTH_CLIENT_ID,
          redirect_uri: ANTHROPIC_OAUTH_REDIRECT_URI,
          response_type: 'code',
          scope: ANTHROPIC_OAUTH_SCOPES,
          code_challenge: codeChallenge,
          code_challenge_method: 'S256',
          state,
        });

        const authUrl = `https://claude.ai/oauth/authorize?${params.toString()}`;

        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ authUrl, state }));
      });

      // --- OAuth: Exchange code for tokens ---
      server.middlewares.use('/api/anthropic-auth/exchange', async (_req, res) => {
        setCors(res);
        if (_req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }

        try {
          const { code, state } = await readBody(_req);
          const pkce = pkceStore.get(state);
          if (!pkce) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Invalid or expired state parameter' }));
            return;
          }

          pkceStore.delete(state);

          // The callback page shows "code#state" — split if user pasted the full string
          const rawCode = (code || '').trim().replace(/\s+/g, '');
          let actualCode = rawCode;
          let returnedState = state;
          if (rawCode.includes('#')) {
            const parts = rawCode.split('#');
            actualCode = parts[0];
            returnedState = parts[1] || state;
          }
          const result = await postJson('https://console.anthropic.com/v1/oauth/token', {
            grant_type: 'authorization_code',
            code: actualCode,
            state: returnedState,
            client_id: ANTHROPIC_OAUTH_CLIENT_ID,
            redirect_uri: ANTHROPIC_OAUTH_REDIRECT_URI,
            code_verifier: pkce.codeVerifier,
          });

          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result.data));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: (err as Error).message }));
        }
      });

      // --- OAuth: Refresh token ---
      server.middlewares.use('/api/anthropic-auth/refresh', async (_req, res) => {
        setCors(res);
        if (_req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }

        try {
          const { refresh_token } = await readBody(_req);
          if (!refresh_token) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Missing refresh_token' }));
            return;
          }

          const result = await postJson('https://console.anthropic.com/v1/oauth/token', {
            grant_type: 'refresh_token',
            client_id: ANTHROPIC_OAUTH_CLIENT_ID,
            refresh_token,
          });

          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result.data));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: (err as Error).message }));
        }
      });

      // --- API Proxy: forward to Anthropic Messages API ---
      server.middlewares.use('/api/anthropic', (req, res) => {
        setCors(res);

        if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }
        if (req.method !== 'POST') { res.statusCode = 405; res.end('Method not allowed'); return; }

        const apiKey = req.headers['x-anthropic-key'] as string | undefined;
        const oauthToken = req.headers['x-anthropic-oauth'] as string | undefined;
        const betaHeader = req.headers['anthropic-beta'] as string | undefined;

        if (!apiKey && !oauthToken) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: { message: 'Missing x-anthropic-key or x-anthropic-oauth header' } }));
          return;
        }

        let body = '';
        req.on('data', (chunk: Buffer) => body += chunk.toString());
        req.on('end', () => {
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            'anthropic-version': '2023-06-01',
          };

          if (oauthToken) {
            headers['Authorization'] = `Bearer ${oauthToken}`;
            // OAuth requires these beta headers (matching anthropic-max-router)
            headers['anthropic-beta'] = 'oauth-2025-04-20,interleaved-thinking-2025-05-14,fine-grained-tool-streaming-2025-05-14';
          } else {
            headers['x-api-key'] = apiKey!;
            if (betaHeader) headers['anthropic-beta'] = betaHeader;
          }

          // For OAuth: sanitize request body to only include valid fields
          // and ensure required system prompt is present
          let requestBody = body;
          if (oauthToken) {
            const parsed = JSON.parse(body);
            const validFields = ['model', 'max_tokens', 'system', 'messages', 'tools', 'tool_choice', 'stream', 'temperature', 'top_p', 'top_k', 'stop_sequences', 'metadata', 'thinking'];
            const sanitized: Record<string, unknown> = {};
            for (const key of Object.keys(parsed)) {
              if (validFields.includes(key)) sanitized[key] = parsed[key];
            }
            // Ensure system prompt includes required prefix for OAuth
            const requiredPrompt = { type: 'text', text: "You are Claude Code, Anthropic's official CLI for Claude." };
            if (typeof sanitized.system === 'string') {
              sanitized.system = [requiredPrompt, { type: 'text', text: sanitized.system }];
            } else if (Array.isArray(sanitized.system)) {
              const first = sanitized.system[0] as Record<string, unknown> | undefined;
              if (!first || first.text !== requiredPrompt.text) {
                sanitized.system = [requiredPrompt, ...sanitized.system as unknown[]];
              }
            } else {
              sanitized.system = [requiredPrompt];
            }
            requestBody = JSON.stringify(sanitized);
            console.log('[anthropic-proxy] OAuth request: model:', sanitized.model, 'tools:', (sanitized.tools as unknown[])?.length || 0);
          } else {
            const parsed = JSON.parse(body);
            console.log('[anthropic-proxy] API key request: model:', parsed.model, 'tools:', parsed.tools?.length || 0);
          }

          const proxyReq = https.request(
            'https://api.anthropic.com/v1/messages',
            { method: 'POST', headers },
            (proxyRes) => {
              // If error, capture and log response body
              if (proxyRes.statusCode && proxyRes.statusCode >= 400) {
                let errBody = '';
                proxyRes.on('data', (chunk: Buffer) => errBody += chunk.toString());
                proxyRes.on('end', () => {
                  console.log('[anthropic-proxy] error response:', proxyRes.statusCode, errBody);
                  res.statusCode = proxyRes.statusCode || 500;
                  const ct = proxyRes.headers['content-type'];
                  if (ct) res.setHeader('Content-Type', ct);
                  res.end(errBody);
                });
                return;
              }
              res.statusCode = proxyRes.statusCode || 500;
              const ct = proxyRes.headers['content-type'];
              if (ct) res.setHeader('Content-Type', ct);
              proxyRes.pipe(res);
            }
          );

          proxyReq.on('error', (err) => {
            res.statusCode = 502;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: { message: `Proxy error: ${err.message}` } }));
          });

          proxyReq.write(requestBody);
          proxyReq.end();
        });
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => ({
  plugins: [
    react(),
    localFileServer(),
    browserLogBridge(),
    aiToolsBridge(),
    anthropicProxy(),
    // Replace __APP_VERSION__ in index.html during build
    {
      name: 'html-version-replace',
      transformIndexHtml(html) {
        return html.replace(/__APP_VERSION__/g, APP_VERSION);
      },
    },
  ],
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    // Show changelog: always in production builds, only with --mode changelog in dev
    __SHOW_CHANGELOG__: command === 'build' || mode === 'changelog',
  },
  server: {
    headers: {
      // Required for SharedArrayBuffer (FFmpeg multi-threaded, cross-tab sync)
      // Using 'credentialless' instead of 'require-corp' to allow CDN resources
      // (FFmpeg WASM from unpkg, transformers.js from HuggingFace)
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
  preview: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
  build: {
    target: 'esnext',
    rollupOptions: {
      output: {
        manualChunks: {
          // Force heavy libs into separate chunks (loaded on demand)
          'mp4box': ['mp4box'],
          'mp4-muxer': ['mp4-muxer'],
          'webm-muxer': ['webm-muxer'],
          'onnxruntime': ['onnxruntime-web'],
        },
      },
    },
  },
  optimizeDeps: {
    esbuildOptions: {
      target: 'esnext',
    },
    // Exclude transformers.js and onnxruntime from pre-bundling
    exclude: ['@huggingface/transformers', 'onnxruntime-web'],
  },
}))
