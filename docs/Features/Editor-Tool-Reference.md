[Back to Documentation Index](./README.md)

# Editor Tool Reference

Every tool the running editor exposes on the `devBridge` surface, as published to MCP clients
through the bridge. See [AI Bridge Control](./AI-Bridge-Control.md) for the wire contract, the
confirmation rules and session targeting.

> Generated from a live editor by `node scripts/generate-tool-reference.mjs`. Do not hand-edit:
> the surface is assembled at runtime, so regenerate instead.

**177 tools** - 134 require `confirm: true`, 43 are freely callable.

The **Confirm** column reflects the gate exactly: a tool is gated when it mutates state, sets
`requiresConfirmation`, reads local files, or touches sensitive data. That is why some read-only
diagnostics still need confirmation.

## Projects

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `listProjects` | yes | high | List the projects in the granted projects folder. |
| `openProject` | yes | high | Open a project by name from the granted projects folder, replacing whatever is currently open. |

## Timeline inspection

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `getClipDetails` | no | low | Get detailed information about a specific clip including analysis data, waveform status, transcript, effects, and transform properties. |
| `getClipsInTimeRange` | no | low | Get all clips that overlap with a specific time range. |
| `getMarkers` | no | low | Get all timeline markers. |
| `getTimelineAnalysis` | no | low | Read the unified Agent Timeline for one bounded selected source range. |
| `getTimelineRangeSelection` | no | low | Read the exact painted timeline time range and track scope. |
| `getTimelineState` | no | low | Get the current state of the timeline including all tracks, clips, playhead position, and duration. |
| `verifyTimelineInvariants` | no | low | Read-only wrapper over the shared validation core from agent-kernel plan section 9.2. |

## Tracks

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `createTrack` | yes | low | Create a new video or audio track. |
| `deleteTrack` | yes | high | Delete a track and all clips on it. |
| `setTrackMuted` | yes | low | Mute or unmute an audio track. |
| `setTrackVisibility` | yes | low | Show or hide a video track. |

## Clips: placement and arrangement

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `addClipSegment` | yes | medium | Add a clip segment from the media pool to the timeline. |
| `deleteClip` | yes | high | Delete a clip from the timeline. |
| `deleteClips` | yes | high | Delete multiple clips from the timeline at once. |
| `moveClip` | yes | medium | Move a clip to a new position and/or track. |
| `reorderClips` | yes | medium | Reorder clips by placing them sequentially in the given order. |

## Clips: trimming and splitting

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `cutRangesFromClip` | yes | high | Remove multiple TIMELINE ranges from one clip in a single call. |
| `splitClip` | yes | medium | Split a clip at a specific time, creating two separate clips. |
| `splitClipAtTimes` | yes | medium | Split a clip at multiple specific times in a single operation. |
| `splitClipEvenly` | yes | medium | Split a clip into N equal parts. |
| `trimClip` | yes | medium | Trim a clip by adjusting its in and out points (relative to the source media). |

## Selection, playhead and markers

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `addMarker` | yes | low | Add a marker at a specific time on the timeline. |
| `clearSelection` | no | low | Clear the current clip selection. |
| `removeMarker` | yes | low | Remove a timeline marker. |
| `selectClips` | no | low | Select one or more clips in the timeline. |
| `setInOutPoints` | no | low | Set the in and out points for playback range or export. |
| `setPlayhead` | no | low | Move the playhead to a specific time position. |

## Playback and transport

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `monitorManualPause` | yes | low | Wait for a manual play-to-pause transition in the browser, then sample visible preview canvas fingerprints and preview telemetry around the pause moment. |
| `pause` | no | low | Pause playback. |
| `play` | no | low | Start playback from the current playhead position. |
| `setClipSpeed` | yes | medium | Set the playback speed of a clip. |
| `simulateFrameKeypresses` | no | low | Dispatch real ArrowLeft/ArrowRight KeyboardEvent keydown events in the browser so timeline frame stepping goes through the same global shortcut handler as physical keyboard input. |
| `simulatePlayback` | no | low | Run real timeline playback in the browser for a fixed duration, then pause and report how the playhead actually progressed. |
| `simulatePlaybackPath` | no | low | Run a scripted mixed playback-and-scrub stress path in the browser. |
| `simulatePlaybackPulses` | no | low | Run repeated play/pause pulses fully inside the browser and report start latency, RAF cadence, playhead movement, and worker GPU video timestamp drift. |
| `simulateScrub` | no | low | Simulate a real drag scrub in the browser by holding playhead-drag mode and moving the playhead continuously with requestAnimationFrame. |

## Transform

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `setTransform` | yes | medium | Set transform properties of a clip: position, scale, rotation, opacity, blend mode. |

## Batch and history

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `executeBatch` | yes | high | Execute multiple timeline/media actions in sequence with one undo point. |
| `redo` | no | low | Redo the last undone action. |
| `undo` | no | low | Undo the last action. |

## Text and titles

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `addTextBoundsKeyframe` | yes | medium | Animate a text field’s position and size with a clip-local keyframe. |
| `createEditableTitleStack` | yes | medium | Atomically create 1-6 editable text rows with matching native Motion rectangle backplates. |
| `createTextClip` | yes | medium | Create a real editable text clip. |
| `getTextProperties` | no | low | Read a text clip’s complete content, typography, fill, outline, shadow, path, canvas dimensions, and resolved text-field position and size. |
| `manageEditableHook` | yes | medium | Create or update one durable editable hook overlay. |
| `refineEditableHook` | yes | medium | Refine only the indexed text rows and native backplates belonging to an existing durable hookId. |
| `setTextBox` | yes | medium | Enable, disable, move, or resize an area-text field. |
| `updateTextProperties` | yes | medium | Update any editable text setting on an existing text clip. |

## Captions

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `createCaptionClip` | yes | medium | Create one transcript-driven editable caption clip. |
| `getCaptionProperties` | no | low | Read one dynamic caption clip, including timing, transcript source, editable typography, layout, background, highlighting, and available transcript-bearing sources. |
| `updateCaptionProperties` | yes | medium | Update an existing dynamic caption clip. |

## Motion design

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `applyMotionAppearancePreset` | yes | medium | Apply a saved motion appearance preset to a motion-shape clip, replacing or appending its appearance stack. |
| `applyMotionTemplate` | yes | medium | Instantiate one saved motion clip template onto an unlocked video track at the requested timeline time as one undoable operation. |
| `configureMotionReplicator` | yes | medium | Configure the revision-bound Grid, Linear, or Radial Motion Replicator, including terminal transform and author instance cap. |
| `createMotionNull` | yes | medium | Create one native non-rendering 2D Motion Null through the shared parent-graph transaction. |
| `createMotionNullAndParent` | yes | medium | Create one native Motion Null and atomically parent the specified clips to it while preserving their world transforms. |
| `createMotionShapeClip` | yes | medium | Create and position a native editable Motion Design rectangle, ellipse, polygon, star, or path on an unlocked video track. |
| `editMotionAdjustment` | yes | medium | Create, configure, move, trim, or remove a native Adjustment 1.0 layer as one atomic timeline edit. |
| `editMotionModifier` | yes | medium | Add, update, remove, reorder Motion Replicator modifiers, or set/clear its falloff. |
| `getMotionCapabilities` | no | low | List the Motion Design features, Transform property descriptors, and renderer limits that are actually available. |
| `getMotionDesign` | no | low | Read a motion-shape clip, stable appearance ids, current Grid/Linear/Radial Replicator state and revision, renderer-effective instance count, and editable Motion plus Transform ... |
| `listMotionAppearancePresets` | no | low | List saved user-library motion appearance presets. |
| `listMotionTemplates` | no | low | List saved user-library motion clip templates and their dependency summaries. |
| `saveMotionAppearancePreset` | yes | medium | Save a motion-shape clip appearance stack as a named user-library preset. |
| `saveMotionTemplate` | yes | medium | Capture one or up to eight rendered motion-shape clips, including appearance stacks, modifiers, keyframes, expressions, internal parent links, and texture media dependencies, as... |
| `setMotionExpression` | yes | medium | Set, replace, or remove one deterministic Motion Replicator expression binding. |
| `setMotionParent` | yes | medium | Atomically set or clear a 2D clip parent at the current playhead while preserving the child world transform. |
| `updateMotionAppearances` | yes | medium | Edit the ordered appearance stack of a motion-shape clip. |
| `updateMotionProperties` | yes | medium | Atomically update one or more clip-valid Motion or Transform property-registry paths on a motion-shape clip, for example shape.size.w or shape.path.trim.start. |

## Effects and transitions

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `addEffect` | yes | medium | Add an effect to a clip. |
| `addTransition` | yes | medium | Add a transition between two adjacent clips. |
| `listEffects` | no | low | List all available effects grouped by category, with their parameters and default values. |
| `removeEffect` | yes | medium | Remove an effect from a clip. |
| `removeTransition` | yes | medium | Remove a transition from a clip edge. |
| `updateEffect` | yes | medium | Update parameters of an existing effect on a clip. |

## Keyframes

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `addKeyframe` | yes | medium | Add one keyframe with the legacy clipId/property/value fields, or atomically author a keyframe sequence of any required size. |
| `getKeyframes` | no | low | Get all keyframes for a clip, optionally filtered by property. |
| `removeKeyframe` | yes | medium | Remove a keyframe by ID. |

## Masks and rotoscoping

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `addEllipseMask` | yes | medium | Add an ellipse mask to a clip. |
| `addMask` | yes | medium | Add a custom mask with vertices (normalized 0-1 coordinates). |
| `addMaskPathKeyframe` | yes | medium | Add or update a keyframe for an entire mask path. |
| `addRectangleMask` | yes | medium | Add a rectangle mask to a clip. |
| `addVertex` | yes | medium | Add a vertex to an existing mask. |
| `getMasks` | no | low | Get all masks for a clip with full vertex details including bezier handles. |
| `removeMask` | yes | medium | Remove a mask from a clip. |
| `removeVertex` | yes | medium | Remove a vertex from a mask by vertex ID. |
| `updateMask` | yes | medium | Update mask properties: feather, featherQuality, inverted, mode, position, visible, closed. |
| `updateVertex` | yes | medium | Update a vertex position and/or bezier handles. |

## Media library and import

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `createComposition` | yes | low | Create a new composition (timeline sequence). |
| `createMediaFolder` | yes | low | Create a new folder in the media panel for organizing files. |
| `deleteMediaItem` | yes | high | Delete a media item (file, folder, or composition). |
| `downloadAndImportVideo` | yes | high | Download a video and import it directly into the timeline. |
| `getMediaItems` | no | low | Get all items in the media panel: files (video, audio, image), compositions, and folders. |
| `getYouTubeVideos` | no | low | Get the list of videos currently known to the Media downloads workflow (from previous searches or pasted URLs). |
| `importLocalFiles` | yes | high | Import local files from disk into the media panel. |
| `listLocalFiles` | yes | high | List supported import files in a local directory. |
| `listVideoFormats` | yes | low | List available download formats and qualities for a video URL. |
| `moveMediaItems` | yes | low | Move media items to a different folder. |
| `openComposition` | yes | low | Open a composition in the timeline and make it the active composition. |
| `renameMediaItem` | yes | low | Rename a media item (file, folder, or composition). |
| `searchVideos` | yes | low | Search for videos by keyword using yt-dlp (no API key needed). |
| `selectMediaItems` | no | low | Select items in the media panel. |

## Analysis and transcription

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `assignClipFaceReviewCandidate` | yes | low | Assign one yellow Needs Review visual track to a confirmed anonymous person. |
| `findLowQualitySections` | no | low | Find sections in a clip where focus, motion, or brightness is below a threshold. |
| `findSilentSections` | no | low | Detect silent sections using voice-activity analysis when available, RMS signal analysis as fallback, and transcript gaps last. |
| `getClipAnalysis` | no | low | Get a compact clip-analysis summary. |
| `getClipFaceAnalysis` | no | low | Get confirmed anonymous people, yellow Needs Review tracks, and the queried clip timelineRange. |
| `getClipTranscript` | no | low | Get a bounded transcript page with word timestamps and joined text. |
| `getSpeechMarkers` | no | low | Get a bounded page of speech markers such as breaths, fillers, repetitions, false starts, and long pauses, mapped to source and timeline time. |
| `mergeClipFacePeople` | yes | low | Merge one confirmed anonymous person group into another. |
| `moveClipFaceAppearance` | yes | low | Move one contiguous appearance from a confirmed person group into another person. |
| `repairClipTranscript` | yes | low | Safely remove duplicated complete transcription runs from a clip source while preserving canonical word IDs, timings, and annotations. |
| `startClipAnalysis` | yes | low | Start video analysis for motion, focus, brightness, and browser-local YuNet + SFace faces. |
| `startClipAudioIntelligence` | yes | low | Start background audio intelligence for voice activity, alignment, speech markers, prosody, and room tone. |
| `startClipFaceAnalysis` | yes | low | Start browser-local YuNet face detection plus SFace anonymous identity grouping for a video clip. |
| `startClipTranscription` | yes | low | Start speech-to-text transcription for a clip. |

## Storyboard and variants

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `addStoryboardScene` | yes | medium | Add a persistent storyboard scene card to an unlocked video track. |
| `addTimelineVariantOption` | yes | medium | Attach one portable planned option to a range variant set. |
| `archiveTimelineVariantSet` | yes | medium | Archive an uncommitted timeline variant comparison without changing the base edit. |
| `commitTimelineVariantOption` | yes | medium | Atomically replace only the frozen base range with a selected option after stale fingerprint validation. |
| `createTimelineVariantSet` | yes | medium | Freeze the painted timeline range as the immutable base for exactly three storyboard alternatives. |
| `listStoryboardScenes` | no | low | List storyboard scene cards in timeline order, optionally filtered by plan ID. |
| `listTimelineVariantOptions` | no | low | List a timeline variant set and its three portable options without changing editor state. |
| `materializeTimelineVariantOption` | yes | medium | Build an isolated temporary composition for one of the three registered options without changing the base edit. |
| `updateStoryboardScene` | yes | medium | Update every timeline card that projects the same stable storyboard scene ID. |

## Preview capture and QA

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `captureFrame` | no | low | Capture the current composition output as a still image (screenshot). |
| `getCutPreviewQuad` | no | low | Get an 8-frame preview image showing frames around a cut point: 4 frames BEFORE and 4 frames AFTER. |
| `getFramesAtTimes` | no | low | Capture frames at specific timeline times and return as a grid image. |
| `runPixelParticleDisintegrateQa` | yes | medium | Dev-bridge QA runner for pixel-particle-disintegrate. |

## Diagnostics

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `clearRuntimeDiagnostics` | yes | low | Clear the browser runtime diagnostics buffer before a deterministic bridge-driven test run. |
| `getAudioDiagnostics` | yes | low | Get focused live audio playback diagnostics for crackle/dropout debugging. |
| `getCaptureState` | yes | low | Get the serializable screen-capture session, encoder/muxer pressure, audio levels, and persisted recovery summary. |
| `getLogs` | yes | low | Get recent buffered browser logs for debugging. |
| `getPlaybackTrace` | yes | low | Get recent playback pipeline events plus derived playback summary, health state, cache/budget stats, and freeze/path counters for debugging WebCodecs/VF/HTML playback issues. |
| `getRuntimeDiagnostics` | yes | low | Get browser runtime diagnostics captured inside the app for bridge-only automation: console entries, window errors, unhandled promise rejections, WebGPU uncaptured errors, and d... |
| `getStats` | yes | low | Get current engine/playback stats snapshot for debugging. |
| `getStatsHistory` | yes | low | Collect multiple stats snapshots over a time window for performance analysis. |
| `purgePlaybackPath` | yes | low | Reset the live playback path at the current playhead without reloading the app. |
| `samplePlaybackFramePacing` | yes | low | Measure high-resolution browser frame pacing during playback/debug runs. |
| `setRenderHostMode` | yes | low | Set the dev/test render host mode for worker-first playback validation. |

## Node workspace

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `getNodeWorkspaceDebugState` | yes | low | Inspect clip node graphs and AI node authoring/debug state. |
| `sendAINodePrompt` | yes | medium | Send a prompt to an AI custom node using the configured AI provider. |

## Worker-first evidence and parity

| Tool | Confirm | Risk | Description |
|---|---|---|---|
| `captureWorkerFirstGoldenFixtureFingerprint` | yes | medium | Capture and record a W0/W5 golden fixture frame fingerprint from the current main render-host canvas. |
| `captureWorkerFirstVisiblePresentationProof` | yes | low | Capture and record a W5 DOM-visible presentation proof from the current render capture canvas. |
| `runWorkerFirstBakeGoldenFixture` | yes | medium | Materialize the W0/W5 bake golden fixture, run the existing clip-bake and composition-bake product paths, and capture every manifest sample through the main-renderer golden fing... |
| `runWorkerFirstBakeShadowParity` | yes | medium | Materialize the W0/W5 bake fixture, capture main-renderer clip/composition bake fingerprints, render a data-only worker-shadow version in an OffscreenCanvas worker, and record p... |
| `runWorkerFirstEffectsMasksTransitionsGoldenFixture` | yes | medium | Materialize the W0/W5 effects-masks-transitions golden fixture with controlled effects, masks, transition, and blend mode, then capture every manifest sample through the main-re... |
| `runWorkerFirstEffectsMasksTransitionsShadowParity` | yes | medium | Materialize the W0/W5 effects-masks-transitions fixture, capture main-renderer fingerprints, render a data-only worker-shadow version in an OffscreenCanvas worker, and record pa... |
| `runWorkerFirstExportGoldenFixture` | yes | medium | Materialize the W0/W5 export golden fixture, run the existing debugExport/FrameExporter preview-parity product path, and capture every manifest sample through the main-renderer ... |
| `runWorkerFirstExportShadowParity` | yes | medium | Materialize the W0/W5 export fixture, capture main-renderer export fingerprints through the controlled export golden runner, render a data-only worker-shadow version in an Offsc... |
| `runWorkerFirstHtmlProviderGoldenFixture` | yes | medium | Materialize the W0/W5 html-provider-fallback golden fixture with an explicit HTML video runtime source and capture every manifest sample through the main-renderer golden fingerp... |
| `runWorkerFirstHtmlProviderShadowParity` | yes | medium | Materialize the W0/W5 html-provider-fallback fixture, capture main-renderer HTML-video provider fingerprints, render a data-only worker-shadow version in an OffscreenCanvas work... |
| `runWorkerFirstJpegProxyGoldenFixture` | yes | medium | Materialize the W0/W5 jpeg-proxy golden fixture with controlled JPEG proxy cache source substitution and capture every manifest sample through the main-renderer golden fingerpri... |
| `runWorkerFirstJpegProxyShadowParity` | yes | medium | Materialize the W0/W5 jpeg-proxy fixture, capture main-renderer fingerprints, render a data-only worker-shadow version in an OffscreenCanvas worker, and record parity samples. |
| `runWorkerFirstMultiTargetOutputSliceGoldenFixture` | yes | medium | Materialize the W0/W5 multi-target-output-slice golden fixture with controlled active composition preview targets and output slice routing, then capture every manifest sample th... |
| `runWorkerFirstMultiTargetOutputSliceShadowParity` | yes | medium | Materialize the W0/W5 multi-target-output-slice fixture, capture main-renderer fingerprints, render a data-only worker-shadow version in an OffscreenCanvas worker, and record pa... |
| `runWorkerFirstMultiVideoGoldenFixture` | yes | medium | Materialize the W0/W5 multi-video golden fixture from bundled project videos and capture every manifest sample through the main-renderer golden fingerprint bridge. |
| `runWorkerFirstMultiVideoShadowParity` | yes | medium | Materialize the W0/W5 multi-video fixture, capture main-renderer video fingerprints, render a data-only worker-shadow version in an OffscreenCanvas worker, and record parity sam... |
| `runWorkerFirstNestedCompsGoldenFixture` | yes | medium | Materialize the W0/W5 nested-comps golden fixture with reusable nested composition clips and capture every manifest sample through the main-renderer golden fingerprint bridge. |
| `runWorkerFirstNestedCompsShadowParity` | yes | medium | Materialize the W0/W5 nested-comps fixture, capture main-renderer fingerprints, render a data-only worker-shadow version in an OffscreenCanvas worker, and record parity samples. |
| `runWorkerFirstPlatformEvidencePackage` | yes | medium | Run the in-browser Worker-First platform proof flow for the current browser/hardware: capability probe, controlled visible stress fixture, visible presentation stress proof, get... |
| `runWorkerFirstRamCacheGoldenFixture` | yes | medium | Materialize the W0/W5 ram-cache golden fixture, generate RAM preview composite cache frames through the existing RAM preview path, and capture every manifest sample through the ... |
| `runWorkerFirstRamCacheShadowParity` | yes | medium | Materialize the W0/W5 ram-cache fixture, capture main-renderer composite-cache fingerprints, render a data-only worker-shadow version in an OffscreenCanvas worker, and record pa... |
| `runWorkerFirstRealVideoRuntimeSmoke` | yes | medium | Materialize the real multi-video Worker-First fixture, force worker-only by default, wait for media readiness, then validate normal playback, 2x/3x forward playback, reverse pla... |
| `runWorkerFirstRenderCapabilityProbe` | yes | low | Run the in-browser worker-first render capability probe and store the latest probe result for W5 proof tools. |
| `runWorkerFirstRuntimeExportPlaybackSmoke` | yes | medium | Materialize a controlled worker-first runtime fixture, force the dev render host to worker-only by default, run real playback simulation, run the browser debug export path, then... |
| `runWorkerFirstSolidTextImageGoldenFixture` | yes | medium | Materialize the W0/W5 solid-text-image golden fixture in the browser timeline and capture every manifest sample through the main-renderer golden fingerprint bridge. |
| `runWorkerFirstSolidTextImageShadowParity` | yes | medium | Materialize the W0/W5 solid-text-image fixture, capture main-renderer fingerprints, render a data-only worker-shadow version in an OffscreenCanvas worker, and record parity samp... |
| `runWorkerFirstUniversal3dGoldenFixture` | yes | medium | Materialize the W0/W5 universal 3D/Gaussian/CAD golden fixture from existing mesh, signal-asset, and renderer-adapter descriptor paths, then capture every manifest sample throug... |
| `runWorkerFirstUniversal3dShadowParity` | yes | medium | Materialize the W0/W5 universal 3D/Gaussian/CAD fixture, capture main-renderer descriptor fingerprints, render a data-only worker-shadow version in an OffscreenCanvas worker, an... |
| `runWorkerFirstVisiblePresentationStressProof` | yes | medium | Run controlled browser playback, derive W5 no-stale visible-frame stress evidence from playback diagnostics, and record the current render capture canvas. |
| `runWorkerFirstW5EvidenceSuite` | yes | medium | Run the accepted W5 evidence suite in one fresh browser proof session: clear volatile proof captures, execute every W0/W5 golden fixture runner, execute the controlled worker-sh... |
| `runWorkerFirstWebCodecsProviderGoldenFixture` | yes | medium | Materialize the W0/W5 webcodecs-provider golden fixture with a full-mode WebCodecs video runtime source and capture every manifest sample through the main-renderer golden finger... |
| `runWorkerFirstWebCodecsProviderShadowParity` | yes | medium | Materialize the W0/W5 webcodecs-provider fixture, capture main-renderer WebCodecs provider fingerprints, render a data-only worker-shadow version in an OffscreenCanvas worker, a... |
| `verifyWorkerFirstPlatformEvidenceMatrix` | yes | low | Verify a set of hashable Worker-First platform evidence packages for the required W5 platform matrix. |
