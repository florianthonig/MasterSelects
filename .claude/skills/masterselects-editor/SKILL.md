---
name: masterselects-editor
description: Drive the running MasterSelects editor from Claude Code - inspect and mutate the live timeline, clips, text, motion design, masks, captions, media library and playback through the local dev bridge. Use whenever the task is to actually edit video in MasterSelects (cut, trim, add text, animate, analyse footage, run playback) rather than to change the app's source code.
---

# Driving the MasterSelects editor

The editor exposes its **live** agent-tool surface over a local dev bridge. The browser tab is the
execution authority: the bridge does not reimplement editor state, so every call acts on whatever
project is open in the connected tab, and results are real edits with real undo history.

There is no hosted AI in this build. This bridge is the only way an agent drives the editor.

## 1. Bring it up

```bash
npm run editor          # starts vite, opens a tab, waits for a bridge session
```

Prints `sessionId`, the token path and the tool counts. Idempotent - safe to re-run; it reuses a
running server and an existing tab. `--headed` opens a visible browser.

The bridge answers tool calls **only while a tab is connected**. Server-up is not enough:
`503 No browser tab connected to the dev bridge` means the tab died, so re-run `npm run editor`.

## 2. Two ways to call tools

**MCP (preferred).** The server at `scripts/masterselects-mcp.mjs` publishes the 10 `bridge_*`
control tools **plus every live editor tool** as first-class MCP tools, so `createTextClip` and
`splitClip` are callable directly. Registered in the workspace `.mcp.json`, pinned to the
`devBridge` surface so mutations stay behind the confirmation gate.

Published tools take tool parameters at the top level; `confirm`, `dryRun`, `idempotencyKey` and
`timeoutMs` are lifted out as request fields. There is no per-call surface on those wrappers - only
`bridge_call_tool` can override it.

> MCP servers bind at session start. If you added or changed the registration during this session,
> the tools are not connected until Claude Code restarts. Until then use the HTTP path.

**HTTP (always works).** Auth is `Authorization: Bearer $(cat .ai-bridge-token)`. The token is
regenerated on every dev-server start, so always re-read the file - never cache it.

```bash
TOKEN=$(cat .ai-bridge-token)
SID=$(curl -s -H "Authorization: Bearer $TOKEN" localhost:5173/api/agent-control/sessions \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['sessions'][0]['sessionId'])")

curl -s -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d "{\"sessionId\":\"$SID\",\"surface\":\"devBridge\",\"tool\":\"getTimelineState\",\"args\":{}}" \
  localhost:5173/api/agent-control/call
```

## 3. The contract (where agents trip)

| Thing | Correct | Not |
|---|---|---|
| tool name field | `tool` | `name`, `toolName` |
| argument field | `args` | `arguments` |
| replay override | `argumentsOverride` | `args` (silently ignored) |
| confirm flag | `confirm: true` (strict boolean) | `"true"`, `1` |
| timeout | `timeoutMs` as a **number** | `"60000"` (silently ignored) |

- **Surface is fail-soft and dangerous.** It is normalized as `value === 'devBridge' ? 'devBridge' : 'chat'`.
  A typo like `"devbridge"` silently downgrades to chat - which also silently drops the confirmation gate.
- **Result nesting differs by surface**: devBridge -> `response.data.data`; chat -> `response.data.data.result`.
- **Unknown tool** returns HTTP 200 with `success:false`, not a 404.
- **Timeouts abort only the HTTP wait** - the browser keeps executing. Pass a stable `idempotencyKey`
  before retrying, or you will run the edit twice.
- **Pin the session before mutating.** Omitting `sessionId` auto-picks focused+visible, and a
  headless `agent-browser` tab reports `hasFocus: true` — so it outranks the human's real window and
  the edit lands somewhere nobody can see. Call `bridge_list_sessions`, choose deliberately, then
  `bridge_select_session`.
- **`hasFocus` is not a liveness signal.** A closed tab keeps its record (still `hasFocus: true`)
  until its heartbeat ages out. Liveness is `lastSeenAgoMs` — a live tab beats every ~3s, so
  anything over ~10s is a corpse. Check it before trusting a session.

## 4. Surfaces and safety

| | tools | confirmation gate |
|---|---|---|
| `devBridge` | 175 | **yes** - mutating tools need `confirm: true` |
| `chat` | 128 | **none** - mutations execute on first call |

A gated call returns HTTP **200** with `confirmationRequired: true` and `success: false`. Detect that
flag, then resend the identical body plus `confirm: true`.

Prefer `devBridge` for anything that mutates: the gate is the only thing standing between a
malformed argument and a destructive edit. Use `dryRun: true` to get a tool's schema and see whether
it would require confirmation, without executing.

`riskLevel` is advisory on the wire - only `readOnly`/`requiresConfirmation` actually gate execution.

## 5. What is available

Discover live rather than guessing - the catalog is generated from the running app:

```bash
curl -s -H "Authorization: Bearer $TOKEN" "localhost:5173/api/agent-control/tools?surface=devBridge"
```

Groups (tool names are exact):

- **Inspect / verify** - `getTimelineState`, `getClipsInTimeRange`, `getClipDetails`,
  `getTimelineRangeSelection`, `verifyTimelineInvariants`
- **Tracks** - `createTrack`, `deleteTrack`, `setTrackVisibility`, `setTrackMuted`
- **Place / arrange** - `addClipSegment`, `moveClip`, `reorderClips`, `deleteClip`, `deleteClips`
- **Trim / split** - `splitClip`, `splitClipAtTimes`, `splitClipEvenly`, `trimClip`, `cutRangesFromClip`
- **Navigate** - `setPlayhead`, `setInOutPoints`, `selectClips`, `clearSelection`, `addMarker`, `getMarkers`
- **Playback** - `play`, `pause`, `simulatePlayback`, `simulateScrub`, `simulateFrameKeypresses`
- **Transform / retime** - `setTransform`, `setClipSpeed`
- **Batch / history** - `executeBatch`, `undo`, `redo`
- **Text** - `createTextClip`, `updateTextProperties`, `setTextBox`, `createEditableTitleStack`
- **Captions** - `createCaptionClip`, `updateCaptionProperties`, `getClipTranscript`
- **Motion design** - `createMotionShapeClip`, `updateMotionProperties`, `updateMotionAppearances`,
  `configureMotionReplicator`, `setMotionExpression`, `createMotionNull`, `applyMotionTemplate`
- **Effects / keyframes** - `listEffects`, `addEffect`, `updateEffect`, `getKeyframes`, `addKeyframe`
- **Masks / roto** - `addRectangleMask`, `addEllipseMask`, `updateMask`, `addVertex`, `addMaskPathKeyframe`
- **Media** - `getMediaItems`, `listLocalFiles`, `importLocalFiles`, `createComposition`, `openComposition`
- **Analysis** - `startClipAnalysis`, `startClipTranscription`, `findSilentSections`,
  `findLowQualitySections`, `startClipFaceAnalysis`, `getSpeechMarkers`
- **Preview QA** - `captureFrame`, `getFramesAtTimes`, `getCutPreviewQuad`
- **Diagnostics** - `getStats`, `getLogs`, `getRuntimeDiagnostics`, `getPlaybackTrace`

## 6. How to work

Read state first, mutate, then verify - never assume a call landed:

```
getTimelineState            -> learn track ids, clip ids, duration
<mutate>                    -> with confirm: true on devBridge
getTimelineState            -> confirm the change is real
verifyTimelineInvariants    -> after structural edits (noOverlaps, avLinkAlignment)
```

- Use `executeBatch` for multi-step edits so the user gets **one** undo point. It is not
  transactional: inspect every per-action result and repair only what failed.
- `cutRangesFromClip` already handles its own splits and linked audio - do not pre-split.
- Pass `withLinked: true` on clip edits to keep A/V in sync.
- `captureFrame` / `getCutPreviewQuad` return real rendered pixels - use them to check visual results
  rather than trusting the state payload.
- `undo` is available. Prefer it over hand-reversing a bad edit.

## 7. When something looks wrong

| Symptom | Cause |
|---|---|
| `503 No browser tab connected` | tab closed - re-run `npm run editor` |
| `401` | stale token - re-read `.ai-bridge-token` (rotates per server start) |
| `404 Unknown or stale bridge session` | tab reloaded and got a new id - re-read `/sessions` |
| `success:false, confirmationRequired:true` | resend with `confirm: true` |
| `Tool "X" is unavailable on the <surface> surface` | wrong surface, or a devBridge-only tool on chat |
| mutation "succeeded" but nothing changed | you were on `chat` with a mistyped surface value |
| mutation succeeded but the user sees nothing | it went to a different tab - check `lastSeenAgoMs` and re-pin the session |

Every call is traced to `.ai-bridge-tool-history.jsonl`; `bridge_get_history` and
`bridge_get_tool_result` read it back.
