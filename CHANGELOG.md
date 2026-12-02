# Changelog

All notable changes to **Godot Antigravity MCP** are documented in this file.

## [3.2.1] - 2026-12-02

### High-Speed Runtime Bridge Optimization
- **Immediate WebSocket Flush (`ws_server.gd`):** Calls `ws.poll()` immediately after `ws.send_text()` in `send_response()` and `broadcast_notification()`, eliminating 50–200ms unfocused-Editor low-processor stalls on RPC replies and live push events.
- **Zero-Frame-Delay Runtime Reads & Pause Resilience (`runtime_bridge.gd`):** Set `process_mode = Node.PROCESS_MODE_ALWAYS` + `process_always` timers so paused games stay instant; executes fast synchronous commands (`performance`, `tree`, `inspect`, `set_property`) directly without extra 1-frame `call_deferred` latency; skips huge packed binary buffers in `runtime_inspect`.
- **2x–5x Faster Screenshots (`runtime_bridge.gd` & `project_handler.gd`):** Single-pass PNG buffer encoding reused for both disk save and base64 vision (eliminating double PNG compression), with an optimal `1280px` default width for vision base64 payloads (pass `max_width: -1` for native full resolution).
- **Event-Driven Fast WS Reconnect (`godot-antigravity-mcp.mjs`) & Zero Deep-Copy UI Sync (`status_badge.gd`):** Replaced 30ms reconnect polling with event-driven waiters, reduced max reconnect backoff from 5s to 1.5s, and eliminated `state.duplicate(true)` overhead on every RPC.

### Self-Compacting Memory Brain (Anti-Bloat Engine)
- **Automatic Validation & Fuzzy Deduplication:** `godot_memory_record` rejects empty/`"undefined"` entries, enforces concise optimal field caps (`title<=120`, `context<=220`, `rule_or_solution<=420`, `code_example<=550`, `tags<=6`), fuzzy-merges near-duplicate entries within the same category, and enforces a 60-entry soft ceiling (never pruning `critical`, `high`, or `preference` rules).
- **Token-Compact Recall by Default:** `godot_memory_recall` defaults to `compact: true`, `include_code: false`, `limit: 12` (cutting per-session recall token footprint by ~65%), and supports `compact_storage: true` to compact both `knowledge_base.json` and `project_registry.json` on demand.

### GitHub AI-Discoverability & CI/CD Automation
- Added GitHub Actions CI (`.github/workflows/ci.yml`: Node 18/20/22 MCP tests, Godot 4 headless GDScript validation, BOM/hygiene guard, and AssetLib `git archive` verification) and automated tag releases (`.github/workflows/release.yml` with SHA-256 checksums).
- Added zero-dependency `scripts/test-mcp.mjs`, AI-agent index `llms.txt`, and standard MCP manifest `server.json`.

## [3.2.0] - 2026-12-02

### Rebrand & Architecture Consolidation
- Renamed the project, addon (`addons/godot_antigravity_mcp`), embedded MCP server (`server/godot-antigravity-mcp.mjs`), and runtime autoload (`GodotAntigravityRuntime`) to **Godot Antigravity MCP**.
- Seamless zero-data-loss migration: automatically reads legacy `godot_live_mcp/` EditorSettings, cleans legacy `GodotLiveMCPRuntime` autoloads, recognizes legacy MCP configs to prevent duplicate servers, and falls back to legacy local memory directories when migrating.

### Google Material 3 / Antigravity UI Redesign & Folders Hub
- Redesigned the Godot Editor toolbar pill and popup control center (`status_badge.gd`) with Google Material 3 dark surface elevation, custom vector Antigravity emblem, smooth hover states, 4-tab segmented pill navigation (`Overview`, `Events`, `Folders`, `Settings`), instant `EN/TR` header toggle, 3-column live telemetry cards (WebSocket, Runtime, Android ADB), and an adaptive Hero Antigravity Banner.
- Added the dedicated **Folders** tab with 1-click OS File Manager **Open** and **Copy** buttons for all 8 MCP directories: Addon Folder, MCP Server, Antigravity Plugin, Antigravity Config, Knowledge & Memory, Godot Project Root, Godot Logs, and Android SDK/ADB.
- Added `editor.directories` and `editor.open_dir` bridge RPC endpoints.

### Smart MCP Brain Upgrades (49 Tools · 5 Resources · 4 Prompts)
- **New Tool `godot_project_diagnose`:** Instant whole-project 0–100 health X-ray auditing `project.godot`, autoloads, plugins, broken `res://` references, Godot 3 legacy API leaks, and Android export presets.
- **Automatic Error-to-Memory Recall:** Automatically matches errors from `godot_validate_script`, `godot_read_logs`, `godot_run_project`, `godot_android_logcat`, and `godot_project_diagnose` against your local `KNOWLEDGE_BASE.md` and appends `suggested_known_fixes`.
- **GDScript Symbol & Dependency Outline:** Added `action: "outline"` to `godot_editor_script` to extract `class_name`, `extends`, signals, `@export`/`@onready` vars, methods, and `preload`/`load` dependencies cleanly.
- **New Resource `godot://project/snapshot`:** Unified single-read workspace & critical knowledge digest.

### Packaging
- Updated `scripts/build_release.mjs` to always emit POSIX forward-slash (`/`) ZIP archives on Windows for 100% macOS/Linux/Godot AssetLib compatibility.

## [3.1.0] - 2026-12-02

- Streamlined exclusively for Antigravity (removed non-Antigravity client presets).
- Added cross-platform Antigravity auto-detection, duplicate-MCP prevention, 1-Click official plugin setup, and in-Editor **Launch Antigravity** button.
- Added 5 asynchronous Android ADB debugging & live mobile testing tools (`godot_android_devices`, `godot_android_deploy`, `godot_android_logcat`, `godot_android_inspect`, `godot_android_input`) plus non-blocking `android.editor_info` RPC.
- Added `clean_export` (auto-stripping editor bridge autoloads + stopping lingering Windows Gradle daemons), race-free `wait_for`, `get_tree()` support in runtime eval, automatic project-path fallback, Windows case-insensitive `project_registry.json` deduplication, and `godot_memory_record` title+category deduplication.

## [3.0.0] - 2026-11-26

- Initial community release featuring native C++ `WebSocketPeer` JSON-RPC 2.0 server, real-time push events, live runtime playtest bridge (`EditorDebuggerPlugin` + `EngineDebugger`), atomic batch UndoRedo, GDScript Extension API, and bilingual EN/TR UI with first-click HiDPI PopupPanel clamping.
