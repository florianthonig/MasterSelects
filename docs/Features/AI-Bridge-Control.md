[Back to Documentation Index](./README.md)

# AI Bridge Control

MasterSelects exposes its live editor tool surface to a local external agent (Claude Code, Codex,
Cursor, or any MCP client) through an authenticated development bridge. The agent reads real
timeline state, executes real edits, and verifies them against real rendered pixels.

On this branch the bridge is the **only** way an agent drives the editor: the hosted in-app chat
model was removed with the Cloudflare backend, so there is no model behind the FlashBoard composer.
FlashBoard is kept as a tool-execution surface and chat history store.

## Quick Start

```bash
npm run editor          # vite + a browser tab + a registered bridge session
```

Cold start is about seven seconds. The script is idempotent: it reuses a running dev server and an
existing tab, and prints the session id, the token path and the live tool counts. `--headed` opens a
visible browser instead of a headless one.

The bridge answers tool calls **only while a browser tab is connected**. Starting the dev server is
not enough - the browser holds the editor state and the dispatcher, so `npm run dev` alone yields
`503 No browser tab connected to the dev bridge`.

## Architecture

```text
Claude Code (or another MCP client)
        |
        | stdio MCP
        v
scripts/masterselects-mcp.mjs
        |
        | authenticated HTTP (Bearer .ai-bridge-token)
        v
Vite /api/agent-control          <- tools/devBridge/vitePlugin.ts
        |
        | targeted Vite HMR request
        v
Selected MasterSelects browser tab
        |
        +-- AI tool dispatcher and policy registry   (devBridge surface)
        +-- FlashBoard chat tool executor            (chat surface)
        +-- browser AI-tool audit and project history
```

The browser is the execution authority. The HTTP server does not reproduce editor state or tool
behaviour, so every call acts on whatever project is open in the targeted tab, and every edit lands
in that tab's real undo history.

## The Agent Skill

`.claude/skills/masterselects-editor/SKILL.md` is the operating manual an agent loads before driving
the editor. It carries the startup sequence, the wire contract, the surface/confirmation rules, a
grouped tool map, and the failure table. Claude Code discovers it automatically for work under
`MasterSelects/`.

Keep it in sync with this document: the skill is what an agent actually reads at runtime, so a
contract change that lands here but not there will be silently ignored in practice.

## MCP Surface

The MCP server publishes **two kinds of tool**:

1. **Control tools** - eight `bridge_*` tools for session and history management.
2. **Published editor tools** - every tool the connected tab currently exposes, with its exact live
   JSON schema, callable directly as `createTextClip`, `splitClip`, `addKeyframe`, and so on.

The published set is generated from the running app, not from a checked-in list, so it always
matches the tab. With no tab connected the server still lists the control tools.

### Control tools

| Tool | Purpose |
|---|---|
| `bridge_list_sessions` | List connected tabs with project, tool-count and liveness metadata |
| `bridge_select_session` | Pin the tab used by subsequent direct calls in this MCP process |
| `bridge_list_tools` | Read the live tool registry for either surface |
| `bridge_get_tool_schema` | Inspect one live schema plus its policy |
| `bridge_call_tool` | Execute a named tool, with an explicit `surface` override |
| `bridge_get_history` | Merge bridge traces with the browser's own audit records |
| `bridge_get_tool_result` | Read the stored details of one call |
| `bridge_replay_tool_call` | Replay a stored call, optionally with replacement arguments |

`bridge_call_tool` is the only tool that can override the surface per call. Published editor tools
always use the process default from `MASTERSELECTS_BRIDGE_SURFACE`.

### Published editor tools

175 tools on `devBridge`, grouped by what they do:

| Group | Representative tools |
|---|---|
| Projects | `listProjects`, `openProject` |
| Inspect / verify | `getTimelineState`, `getClipsInTimeRange`, `getClipDetails`, `verifyTimelineInvariants` |
| Tracks | `createTrack`, `deleteTrack`, `setTrackVisibility`, `setTrackMuted` |
| Place / arrange | `addClipSegment`, `moveClip`, `reorderClips`, `deleteClip`, `deleteClips` |
| Trim / split | `splitClip`, `splitClipAtTimes`, `splitClipEvenly`, `trimClip`, `cutRangesFromClip` |
| Navigate | `setPlayhead`, `setInOutPoints`, `selectClips`, `addMarker`, `getMarkers` |
| Playback | `play`, `pause`, `simulatePlayback`, `simulateScrub`, `simulateFrameKeypresses` |
| Transform / retime | `setTransform`, `setClipSpeed` |
| Batch / history | `executeBatch`, `undo`, `redo` |
| Text | `createTextClip`, `updateTextProperties`, `setTextBox`, `createEditableTitleStack` |
| Captions | `createCaptionClip`, `updateCaptionProperties`, `getClipTranscript` |
| Motion design | `createMotionShapeClip`, `updateMotionProperties`, `configureMotionReplicator`, `setMotionExpression`, `applyMotionTemplate` |
| Effects / keyframes | `listEffects`, `addEffect`, `updateEffect`, `getKeyframes`, `addKeyframe` |
| Masks / rotoscoping | `addRectangleMask`, `addEllipseMask`, `updateMask`, `addVertex`, `addMaskPathKeyframe` |
| Media | `getMediaItems`, `listLocalFiles`, `importLocalFiles`, `createComposition`, `openComposition` |
| Analysis | `startClipAnalysis`, `startClipTranscription`, `findSilentSections`, `findLowQualitySections`, `startClipFaceAnalysis` |
| Preview QA | `captureFrame`, `getFramesAtTimes`, `getCutPreviewQuad` |
| Diagnostics | `getStats`, `getLogs`, `getRuntimeDiagnostics`, `getPlaybackTrace` |
| Worker-first evidence | `runWorkerFirst*GoldenFixture`, `runWorkerFirst*ShadowParity`, `runWorkerFirstW5EvidenceSuite` |

[Editor Tool Reference](./Editor-Tool-Reference.md) lists all 175 with their confirmation
requirement and risk level. It is generated from a live editor, so regenerate it after changing a
tool definition or policy rather than editing it by hand:

```bash
npm run editor && npm run docs:tool-reference
```

To enumerate the live set directly:

```bash
curl -s -H "Authorization: Bearer $(cat .ai-bridge-token)" \
  "http://localhost:5173/api/agent-control/tools?surface=devBridge"
```

## Projects

Creating and opening a project through the editor UI calls `showDirectoryPicker()`, which browsers
only allow inside a real user gesture. A bridge call cannot supply one, so there is no
`createProject` tool and `openProject` cannot summon a picker.

What works instead is a two-part split, because the picker is only needed to *obtain* a folder, not
to use one:

1. **Lay the project out on disk from outside the browser.** A project is a folder of empty
   subdirectories plus a `project.json`, so `scripts/create-project.mjs` can write a valid one
   directly:

   ```bash
   node scripts/create-project.mjs "My Project" --width 1080 --height 1920 --fps 30
   ```

   It writes the same structure and minimal `project.json` that `ProjectCoreService.initializeProject`
   produces. Defaults to `~/Documents/MasterSelects`; override with `--root`.

2. **Open it with `openProject`.** The projects folder handle the user granted once is persisted in
   IndexedDB, so resolving a child folder by name needs no further prompt. `listProjects` enumerates
   the valid ones (a directory counts only if it contains `project.json`).

So exactly one manual step remains, and only ever once per folder: the user must pick a projects
folder in the editor at least one time. After that, create-and-open is fully automatable.

`openProject` also accepts an absolute `path`, which routes to the Native Helper backend. That path
needs no granted handle at all, but does need the helper running.

Two failure modes are worth knowing. Chrome can downgrade a persisted handle to `prompt` after a
restart; `listProjects` and `openProject` then fail with guidance to open a project once through the
UI, because re-requesting permission also needs a gesture. And loading a project is two steps -
`projectFileService.loadProject()` only reads the file and stores the handle, while
`loadProjectToStores()` rehydrates the timeline and media stores. Doing the first without the second
leaves the editor showing the previous project's timeline under the new project's name.

## Surfaces

| Surface | Tools | Executor | Confirmation gate |
|---|---|---|---|
| `devBridge` | 175 | policy-filtered AI tool dispatcher | **yes** |
| `chat` | 128 | FlashBoard chat tool executor | **none** |

These are different executors, not two filters over one list. Result nesting differs with them:
`devBridge` returns the payload at `data.data`, `chat` at `data.data.result` (with the model-facing
text at `data.data.modelContent`).

Surface parsing is fail-soft: it is normalised as `value === 'devBridge' ? 'devBridge' : 'chat'`, so
any typo - `devbridge`, `dev-bridge`, a missing field - silently resolves to `chat`, **which also
silently removes the confirmation gate**. A mutation that "succeeds" unexpectedly on the first try
is the symptom.

The checked-in workspace MCP registration pins `devBridge` for this reason.

## Confirmation And Policy

On `devBridge` a call is gated when its policy satisfies any of:

```
readOnly === false || requiresConfirmation === true
  || localFileAccess === true || sensitiveDataAccess === true
```

Of the 175 tools, **132 are gated** and 43 are freely callable. Note the third and fourth clauses:
read-only diagnostics such as `getStats`, `getLogs` and `getPlaybackTrace` are gated because they
carry `sensitiveDataAccess`, and `listLocalFiles` is gated for reading the disk despite mutating
nothing.

A gated call returns **HTTP 200** with `success: false` and `confirmationRequired: true` - not a 4xx.
Detect that flag, then resend the identical body plus `confirm: true`.

```json
{
  "success": false,
  "confirmationRequired": true,
  "data": {
    "message": "Tool \"createTextClip\" can modify state or access sensitive data. Repeat with \"confirm\": true.",
    "policy": { "readOnly": false, "riskLevel": "medium", "requiresConfirmation": false,
                "sensitiveDataAccess": false, "localFileAccess": false,
                "allowedCallers": ["chat", "devBridge", "console", "internal"] },
    "tool": "createTextClip"
  }
}
```

`confirm` and `dryRun` are compared with `=== true`, so the strings `"true"`/`"yes"` and the number
`1` do not satisfy them.

`dryRun: true` resolves the session, returns the tool schema and whether it would require
confirmation, and returns **before** executing. It does not validate arguments.

`riskLevel` is advisory on the wire - the gate never reads it. It only feeds MCP annotations. The
nine `high` tools are `deleteClip`, `deleteClips`, `cutRangesFromClip`, `deleteTrack`,
`deleteMediaItem`, `importLocalFiles`, `listLocalFiles`, `executeBatch` and `downloadAndImportVideo`.

`allowedCallers` fails closed: an unknown tool is denied rather than passed through.

## Session Targeting

Omitting `sessionId` auto-picks focused+visible, else visible, else first. That default is unsafe
with more than one tab open:

- A headless `agent-browser` tab reports `hasFocus: true`, so it **outranks a human's real window**
  and the edit lands where nobody can see it.
- `hasFocus` is not a liveness signal. A closed tab keeps its record, focus flag included, until its
  heartbeat ages out.

Liveness is `lastSeenAgoMs`. A connected tab announces itself every three seconds, so anything past
roughly ten seconds is a dead record. Call `bridge_list_sessions`, check that field, then pin the tab
with `bridge_select_session` before mutating anything.

An explicit unknown or stale id fails with `404 Unknown or stale bridge session` rather than
silently retargeting.

## HTTP API

Every route is under `/api/agent-control` and needs `Authorization: Bearer <token>`. The token is a
fresh UUID per dev-server start, written to `.ai-bridge-token` (gitignored) - re-read it rather than
caching it. Requests carrying an `Origin` header must present a localhost origin.

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/sessions` | Connected browser sessions |
| `GET` | `/tools?surface=devBridge` | Live tool list |
| `GET` | `/tools/:name?surface=devBridge` | One tool schema and policy |
| `GET` | `/history?sessionId=...&limit=500` | Merged history |
| `GET` | `/calls/:callId?sessionId=...` | One stored result |
| `POST` | `/call` | Execute or dry-run a tool |
| `POST` | `/replay` | Replay a stored call |

```json
{
  "sessionId": "opaque-tab-id",
  "surface": "devBridge",
  "tool": "getTimelineState",
  "args": {},
  "confirm": false,
  "dryRun": false,
  "idempotencyKey": "debug-read-001"
}
```

Field names that are easy to get wrong:

| Correct | Not |
|---|---|
| `tool` | `name`, `toolName` (MCP's `bridge_call_tool` takes `name` and translates it) |
| `args` | `arguments` |
| `argumentsOverride` on `/replay` | `args`, which `/replay` silently ignores |
| `timeoutMs` as a JSON number | `"60000"`, silently ignored in favour of the default |

The request body is capped at 2 MB. An unavailable tool name returns HTTP 200 with `success: false`,
not a 404.

`POST /chat` and `POST /chat/model-class` still exist on the bridge but have no model behind them on
this branch; they fail closed pointing back at this bridge. Their MCP wrappers were removed rather
than left as tools that could only fail.

## History And Safety

Every `/call` and `/replay` writes a `BridgeToolTrace` to memory (2000 entries) and appends it to
`.ai-bridge-tool-history.jsonl` (gitignored). `bridge_get_history` merges two buckets:
`data.bridgeCalls` (durable bridge traces) and `data.browser` (the browser's own audit records and
chat tool calls).

Secret-like fields are redacted and embedded base64 images are dropped from durable traces. MCP
returns a discovered image as an image content block instead of duplicating it in structured output.

`idempotencyKey` is scoped to the resolved session and short-circuits to the existing trace on a
retry. The MCP client injects a random key when you do not supply one, so MCP calls are effectively
never deduplicated unless you pass a stable key yourself.

A timeout aborts only the HTTP wait - the browser keeps executing, and the tab is flagged
unresponsive for 60 seconds afterwards. Pass a stable `idempotencyKey` before retrying, or the edit
runs twice.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `MASTERSELECTS_BRIDGE_URL` | `http://localhost:5173` | Bridge base URL |
| `MASTERSELECTS_BRIDGE_SURFACE` | `chat` | Default surface for published tools; the checked-in registration overrides this to `devBridge` |
| `MASTERSELECTS_BRIDGE_SESSION_ID` | none | Initial target session |
| `MASTERSELECTS_BRIDGE_TOKEN_FILE` | project `.ai-bridge-token` | Alternate token file |
| `MASTERSELECTS_BRIDGE_TIMEOUT_MS` | `60000` | Default request timeout |
| `MASTERSELECTS_BROWSER_SESSION` | `ms` | `agent-browser` session name used by `npm run editor` |

MCP clients read their server list at startup. After adding or changing a registration, restart the
client - the tools do not appear in an already-running session.

`npm run mcp:smoke` exercises the MCP adapter against a fixture bridge and needs neither a dev server
nor a tab.

## Troubleshooting

| Symptom | Cause |
|---|---|
| `503 No browser tab connected` | tab closed - re-run `npm run editor` |
| `401` | stale token; it rotates on every dev-server start |
| `404 Unknown or stale bridge session` | the tab reloaded and got a new id |
| `success:false, confirmationRequired:true` | resend with `confirm: true` |
| `Tool "X" is unavailable on the <surface> surface` | wrong surface, or a devBridge-only tool on chat |
| mutation "succeeded" but nothing changed | mistyped `surface` silently downgraded the call to chat |
| mutation succeeded but the user sees nothing | it went to another tab - check `lastSeenAgoMs`, re-pin the session |
| MCP tools missing after registration | the client has not been restarted |

## Scope And Limits

- This is a local development bridge, not a hosted production API. It binds to localhost and rejects
  non-localhost origins.
- A browser tab must stay connected; the editor state and dispatcher live in the browser.
- `GET /api/ai-tools` is an adjacent legacy surface that answers **without a token**. It returns
  bridge status plus, per connected tab, the `tabId` (the same opaque value used as `sessionId`),
  `visibilityState`, `hasFocus` and `lastSeenAgoMs` - no project content and no credentials.
  Execution still requires the bearer token, so this is disclosure rather than a bypass, and it is
  reachable only from the machine running the dev server. It doubles as a convenient unauthenticated
  liveness probe. Its POST path is token-gated.
- The Native Helper exposes a separate local bridge and is not routed through these endpoints. See
  [Native Helper](./Native-Helper.md).
