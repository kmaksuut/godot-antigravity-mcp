# Changelog

## [3.1.0] - 2026-12-02

### Added
- **Antigravity-Exclusive Streamlining:** Focused 100% on Antigravity — removed unrelated AI client presets and dead code.
- **Auto-Detect & Launch Antigravity:** Automatically detects Antigravity installation on Windows, macOS, and Linux, checks existing Antigravity MCP/plugin config without creating duplicates, and surfaces a **Launch Antigravity** button in the Godot toolbar popup whenever Antigravity is installed and offline.
- **1-Click Official Antigravity Plugin Setup:** Installs `~/.gemini/config/plugins/godot-live-mcp/` (`plugin.json`, `mcp_config.json`, Godot-scoped `rules/AGENTS.md`, and `skills/godot-workflow/SKILL.md`) right from Godot.
- **Direct Android ADB Debugger & Live Mobile Testing (5 New Tools):** `godot_android_devices`, `godot_android_deploy` (clean APK export + install + launch + `adb reverse` + AVD launch), `godot_android_logcat` (structured Godot/Java/Native crash parser), `godot_android_inspect` (live device screenshot with inline vision + `meminfo`/`gfxinfo` FPS & jank + debuggable app files), and `godot_android_input` (tap, long press, swipe, keyevent, text, rotation, emulator sensors), plus `android.editor_info` RPC from Godot EditorSettings.
- **Clean Export & Windows Gradle Daemon Hygiene:** `godot_export_project` and `godot_android_deploy` support `clean_export` to safely strip `GodotLiveMCPRuntime` and editor bridge plugin entries from `project.godot` during export (always restoring in `finally`) and stop lingering Windows `gradlew.bat` daemons.

### Fixed
- Eliminated `godot_editor_events("wait_for", "runtime.ready")` race-condition timeouts by matching already-active runtime sessions and recent event buffer entries.
- Added `get_tree()` helper inside `runtime_bridge.gd` `eval` wrapper alongside `tree` and `current_scene`.
- Normalized Windows case-insensitive project path keys in `godot_project_profile` (preventing duplicate entries like `C:\...` vs `c:\...`) and added `"set"` alias for `"upsert"`.
- Added automatic open-project fallback (`project_path` / `project_name`) from the live WebSocket bridge in `godot_read_logs`, `godot_validate_script`, `godot_list_project_files`, and `godot_export_project`.
- Auto-deduplicated `godot_memory_record` entries matching identical `category` + `title`.
- Explicitly scoped bundled `rules/AGENTS.md` to Godot 4.x tasks only so it never interferes with non-Godot workspaces.

## [3.0.0] - 2026-11-27
- Initial v3.0 release with native C++ `WebSocketPeer` JSON-RPC 2.0 server, real-time push event bus, atomic batch UndoRedo, desktop `EditorDebuggerPlugin` runtime playtest bridge, and HiDPI-clamped toolbar UI.
