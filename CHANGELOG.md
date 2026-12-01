# Changelog

All notable changes to **Godot Antigravity MCP** are documented in this file.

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
