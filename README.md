# Godot Antigravity MCP

<p align="center">
  <img src="assets/icon.png" alt="Godot Antigravity MCP" width="128" height="128" />
</p>

<p align="center">
  <strong>Real-time WebSocket JSON-RPC 2.0 Bridge, Smart Project Brain, Live Runtime Playtester & Direct Android ADB Debugger for Godot 4 — built exclusively for Antigravity.</strong>
</p>

<p align="center">
  <a href="https://godotengine.org/">Godot 4.3 – 4.7+</a> ·
  <strong>Zero Dependencies</strong> ·
  <strong>49 MCP Tools</strong> ·
  <strong>5 Resources</strong> ·
  <strong>4 Prompts</strong> ·
  <a href="LICENSE">MIT License</a>
</p>

---

## Why Godot Antigravity MCP?

Traditional Godot MCP bridges rely on slow HTTP polling, external Python/npm builds, or blind file editing. **Godot Antigravity MCP** embeds a native C++ `WebSocketPeer` server directly inside Godot 4 and pairs it with a zero-dependency Node.js 18+ MCP server built specifically for **Google Antigravity**:

- **Sub-Millisecond Bidirectional WebSocket (`ws://127.0.0.1:6572`):** Real-time push events stream scene switches, node selections, saves, debugger breakpoints, and quick notes directly from Godot's toolbar to Antigravity — zero polling.
- **Google Material 3 Control Center in Godot:** Animated toolbar pill with a modern 4-tab control panel (`Overview`, `Events`, `Folders`, `Settings`), live WebSocket/Runtime/Android ADB telemetry cards, bilingual **EN / TR** instant toggle, and pixel-accurate HiDPI first-click clamping.
- **Auto-Detect & Launch Antigravity:** Automatically detects Antigravity on Windows, macOS, and Linux, prevents duplicate MCP registrations, offers **1-Click Plugin Setup** (installing MCP config + Godot-scoped `rules/AGENTS.md` + `skills/godot-workflow/SKILL.md`), and provides a **Launch Antigravity** button right inside Godot when Antigravity isn't open yet.
- **One-Click Directory Hub (`Folders` Tab):** Instantly open or copy the path to all 8 MCP directories right from Godot — Addon Folder, Embedded MCP Server, Antigravity Plugin, Antigravity Config, Knowledge & Memory, Project Root, Godot Logs, and Android SDK/ADB.
- **Smart Project Brain (v3.2):**
  - `godot_project_diagnose`: Whole-project 0–100 health X-ray auditing `project.godot`, autoloads, broken `res://` references, Godot 3 API leaks, and Android export presets in one call.
  - **Automatic Error-to-Memory Recall:** When script validation, logs, Android logcat, or project diagnostics find errors, the MCP server automatically searches your local `KNOWLEDGE_BASE.md` and returns `suggested_known_fixes`.
  - **GDScript Symbol Outline (`godot_editor_script` → `action: "outline"`):** Extracts `class_name`, `extends`, signals, `@export`/`@onready` vars, methods, and `preload`/`load` dependencies cleanly.
  - **`godot://project/snapshot` Resource:** Single-read digest of live Editor state, Android readiness, recent events, and critical local memory rules.
- **Direct Android ADB Device & Emulator Debugging (5 Tools):** Deploy clean APKs (`clean_export` automatically strips editor bridge autoloads and cleans lingering Windows Gradle daemons), inspect live phone/AVD screens via MCP vision, read live `meminfo` PSS & `gfxinfo` FPS/jank telemetry, parse Godot/Java/Native crashes & ANRs via PID-scoped `logcat`, and inject touch/swipe/key/sensor input directly on physical USB/Wi-Fi phones or Android Studio emulators.
- **Live Desktop Runtime Playtesting (`EditorDebuggerPlugin` + `EngineDebugger`):** Inspect and mutate the running game scene tree, read real-time FPS/draw calls/memory, inject keyboard/mouse/action inputs, and capture live game frames without opening extra ports.
- **Atomic `Ctrl+Z` Batch UndoRedo & GDScript Extension API:** Execute multi-node/signal edits in one WebSocket frame and one Undo step, or register custom project-specific MCP tools straight from GDScript.

---

## Installation (Zero Dependencies)

Requires **Godot 4.3+** and **Node.js 18+** (no `npm install`, no Python, no compilation).

### Option A — Godot Asset Library (Recommended)
1. Open your project in Godot 4 → **AssetLib** tab.
2. Search for **Godot Antigravity MCP** and click **Download → Install**.
3. Enable **Godot Antigravity MCP** in **Project → Project Settings → Plugins**.

### Option B — Manual / itch.io Custom Import ZIP
1. Download `godot-antigravity-mcp-v3.2.1.zip` (or clone this repo).
2. In Godot: **AssetLib → Import...** and select the ZIP (or extract `addons/godot_antigravity_mcp/` into your project's `addons/` folder).
3. Enable **Godot Antigravity MCP** in **Project → Project Settings → Plugins**.

### Connect to Antigravity (1-Click)
1. Click the animated **Antigravity** pill in Godot's top-right toolbar.
2. Click **1-Click Setup Plugin** (writes `~/.gemini/config/plugins/godot-antigravity-mcp/` with `plugin.json`, `mcp_config.json`, Godot-scoped `rules/AGENTS.md`, and `skills/godot-workflow/SKILL.md` — safely skipping duplicates if you already have a Godot MCP plugin configured).
3. Click **Launch Antigravity** (or restart/reload Antigravity if already open).

> Prefer CLI or CI automation? Run `node scripts/setup-mcp.mjs` to install, `node scripts/test-mcp.mjs` to verify, or inspect [`server.json`](server.json) and [`llms.txt`](llms.txt) for machine-readable MCP & AI-agent discovery.

---

## All 49 MCP Tools

| Category | Tools |
| :--- | :--- |
| **Core, Brain & CLI (10)** | `godot_status`, `godot_project_diagnose`, `godot_create_project`, `godot_install_editor_addon`, `godot_list_project_files`, `godot_launch_editor`, `godot_run_project`, `godot_validate_script`, `godot_read_logs`, `godot_export_project` |
| **Live Editor & Push Events (24)** | `godot_editor_events`, `godot_editor_get_scene_tree`, `godot_editor_inspect_node`, `godot_editor_find_nodes`, `godot_editor_inspect_class`, `godot_editor_selection`, `godot_editor_scene_action`, `godot_editor_add_node`, `godot_editor_instantiate_scene`, `godot_editor_update_node`, `godot_editor_delete_node`, `godot_editor_duplicate_node`, `godot_editor_reorder_node`, `godot_editor_batch`, `godot_editor_signals`, `godot_editor_script` (incl. `outline`), `godot_editor_resource`, `godot_editor_tilemap`, `godot_editor_animation`, `godot_editor_project_config`, `godot_editor_play_control`, `godot_editor_screenshot`, `godot_editor_eval`, `godot_editor_custom_tool` |
| **Live Desktop Playtest (5)** | `godot_runtime_tree`, `godot_runtime_inspect`, `godot_runtime_mutate`, `godot_runtime_input`, `godot_runtime_performance` |
| **Android ADB Debugger (5)** | `godot_android_devices`, `godot_android_deploy`, `godot_android_logcat`, `godot_android_inspect`, `godot_android_input` |
| **Cross-Project Memory (5)** | `godot_memory_recall`, `godot_memory_record`, `godot_memory_delete`, `godot_project_profile`, `godot_template_manage` |

### MCP Resources (5) & Prompts (4)
- **Resources:** `godot://editor/state`, `godot://editor/events`, `godot://editor/scene_tree`, `godot://runtime/performance`, `godot://project/snapshot`
- **Prompts:** `inspect-current-scene`, `playtest-and-verify`, `debug-live-errors`, `android-test-and-debug`

---

## Security Controls

- Bound strictly to `127.0.0.1` loopback with strict `Origin` header validation (blocks cross-site browser attacks).
- Built-in **Read-Only Safe Mode**, toggleable **Live GDScript Eval** lock, optional **HTTP fallback** toggle, and one-click **24-byte Auth Token** generation right inside the Settings tab.

---

## License

MIT License — see [LICENSE](LICENSE). Free and open-source for indie and commercial Godot 4 games.
