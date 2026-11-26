# Changelog

## [3.0.0] - 2026-11-27

### Added
- **Native WebSocket JSON-RPC 2.0 Server (`WebSocketPeer.accept_stream`):** Persistent sub-millisecond full-duplex connection on `ws://127.0.0.1:6572` with 16MB frame buffers, native heartbeat, and multi-client support.
- **Real-Time Push Event Bus:** Instant Godot → MCP notifications for scene changes, selection, saves, filesystem/reimports, active script, play state, debugger breaks, and manual "Push Context to AI" notes from the toolbar popup.
- **Live Runtime Playtest & Debugger Bridge:** Zero-extra-port `EditorDebuggerPlugin` + debug-only `EngineDebugger` runtime companion for live SceneTree inspection, property mutation, synthetic keyboard/mouse/action inputs, live game viewport screenshots, and FPS/memory/draw-call telemetry.
- **Atomic Batch Undo/Redo (`batch.execute`):** Execute multi-node and signal workflows in a single WebSocket round-trip and single `Ctrl+Z` step.
- **2D/3D Authoring Tools:** `TileMapLayer` & `GridMap` painting with UndoRedo, `AnimationPlayer` track/keyframe authoring & preview, `ShaderMaterial` live uniform editing, `ScriptEditor` + breakpoints, `ResourceUID` / `.tres` management, `AudioServer` buses, physics/render layer names, and plugin toggling.
- **GDScript Extension API:** `register_custom_tool()` & `push_custom_event()` for project-specific AI tools.
- **3-Tab Bilingual Toolbar UI (EN / TR):** Live RTT latency pill, filterable event stream, security controls (Auth Token, Read-Only Safe Mode, Eval toggle), and One-Click MCP Config Copy for Claude Desktop, Claude Code, Cursor, Windsurf, Antigravity, VS Code, and Zed.
- **MCP Resources, Prompts & Inline Vision Images:** Supports `resources/list`, `resources/subscribe`, `prompts/list`, and native MCP `image` blocks for viewport screenshots.

### Fixed
- Preserved owned descendants' `owner` on `node_delete` Undo/Redo (`Ctrl+Z`).
- Scoped `EditorUndoRedoManager.create_action()` to the edited scene root history.
- Added Undo/Redo support to `signal.connect` and `signal.disconnect`.
- Fixed simultaneous `script_path` + `@export` property coercion in `node_update`.
- Added `RenderingServer.frame_post_draw` await before viewport screenshot capture.
- Hardened HTTP fallback against cross-origin browser requests (`Origin`/`Host` validation + payload size limits + UTF-8 safe byte header scanning).
- Replaced blocking `spawnSync` calls in MCP server with async `spawn` and cross-platform Windows/macOS/Linux binary & user-data auto-detection.
