# Godot Live MCP v3.1 — for Antigravity

**Real-time bidirectional WebSocket Model Context Protocol (MCP) bridge built exclusively for [Antigravity](https://antigravity.google) & Godot 4.3 – 4.7+.**
Zero `npm install`. Zero polling. Full live Editor control + desktop Runtime Playtesting + **Direct Android ADB Device & Emulator Debugging**.

Works natively on **Windows, macOS, and Linux** — completely self-contained inside `addons/godot_live_mcp/`.

---

## Highlights (v3.1.0)

| Capability | Details |
|---|---|
| **Built Exclusively for Antigravity** | Auto-detects Antigravity on your machine, shows connection/setup state in the Godot toolbar, includes **1-Click Antigravity Plugin Setup** (MCP + scoped `AGENTS.md` + `godot-workflow` skill) and a **Launch Antigravity** button directly on your open Godot project |
| **Native C++ `WebSocketPeer` (`<2ms` RTT)** | Persistent full-duplex JSON-RPC 2.0 on `ws://127.0.0.1:6572` with 16MB frame buffers, multi-session support, and optional hardened HTTP fallback |
| **Instant Push Events (Zero Polling)** | Real-time notifications on scene switches, node selections, saves, reimports, script switches, debugger breaks, and manual **Push Context to Antigravity** notes |
| **Direct Android ADB Debugger & Mobile Testing** | Test directly on **USB/Wi-Fi Android phones** (USB Debugging) and **Android Studio AVD emulators**: clean APK export (auto-strips editor bridge & stops Windows Gradle daemon), install, launch, structured Godot/Java/Native crash logcat parser, live phone screenshots into Antigravity vision, `meminfo` PSS + `gfxinfo` FPS/jank telemetry, touch/swipe/keyevent & emulator accelerometer sensor input |
| **Live Desktop Playtest Bridge** | Zero-extra-port `EditorDebuggerPlugin` + `EngineDebugger` bridge (auto-frees in release builds) for live SceneTree inspection, synthetic input, FPS/memory, and running game screenshots |
| **Atomic Batch Undo/Redo** | Execute multi-node/signal scene builds in ONE WebSocket frame and ONE `Ctrl+Z` |
| **Security First** | Strictly `127.0.0.1` loopback, browser `Origin`/`Host` blocking, optional Auth Token, one-click Read-Only Safe Mode, and Live Eval kill-switch |
| **Zero Dependencies** | Pure GDScript 2.0 + single-file Node.js 18+ MCP server bundled inside `addons/godot_live_mcp/server/` (`.gdignore` keeps Godot FileSystem clean) |

---

## 10-Second Setup

> **Prerequisite:** Node.js 18+ and Antigravity installed (no `npm install` required!).

1. **Install the Addon:**
   - **Godot Asset Library:** Search **Godot Live MCP** in Godot's **AssetLib** tab and install.
   - **itch.io / Release ZIP:** Open **AssetLib → Import...** in Godot and select `godot-live-mcp-v3.1.0.zip`.
   - **GitHub:** Clone or download and copy `addons/godot_live_mcp/` into your Godot 4 project's `addons/` folder.
2. **Enable Plugin:** **Project → Project Settings → Plugins → Godot Live MCP**.
3. **1-Click Antigravity Setup:** Click the status pill in the top-right Godot toolbar → **Antigravity & Security** → click **1-Click Setup Antigravity Plugin** (installs `~/.gemini/config/plugins/godot-live-mcp/` with zero duplicate servers).
4. **Launch:** If Antigravity isn't open yet, click **Launch Antigravity** right inside the Overview tab — it opens straight onto your Godot project and connects over WebSocket automatically!

---

## Complete Toolset (48 MCP Tools + 4 Resources + 4 Prompts)

- **Real-Time Events & Live Cache:** `godot_editor_events` (`list`, `live_state`, race-free `wait_for`), plus MCP Resources (`godot://editor/state`, `godot://editor/events`, `godot://editor/scene_tree`, `godot://runtime/performance`) and MCP Prompts.
- **Direct Android ADB Debugger (5 Tools):**
  - `godot_android_devices` — Connected USB/Wi-Fi phones & Android Studio AVDs, model/API/ABI/screen/battery/temp, ADB/SDK status, and Android export presets.
  - `godot_android_deploy` — Clean APK export (`clean_export: true`), `adb install -r -t`, `adb reverse` debug ports, launch/stop/restart/uninstall, or boot an Android Studio AVD.
  - `godot_android_logcat` — PID-scoped logcat with structured Godot `ERROR`/`SCRIPT ERROR`, Java `FATAL EXCEPTION` stacks, native SIGSEGV tombstones, and ANRs.
  - `godot_android_inspect` — Live Android phone screenshot (`return_image: true` inline vision!), `dumpsys meminfo` PSS & `dumpsys gfxinfo` frame/jank metrics, focused activity, and debuggable `run-as` app file inspection.
  - `godot_android_input` — Touch `tap`, `long_press`, `swipe`, `keyevent`, `text`, screen `rotate`, and emulator accelerometer/gyro `sensor` injection.
- **Scene, Node & Batch Control (Full UndoRedo):** `godot_editor_get_scene_tree`, `godot_editor_inspect_node`, `godot_editor_find_nodes`, `godot_editor_selection`, `godot_editor_scene_action`, `godot_editor_add_node`, `godot_editor_instantiate_scene`, `godot_editor_update_node`, `godot_editor_delete_node`, `godot_editor_duplicate_node`, `godot_editor_reorder_node`, `godot_editor_batch`, `godot_editor_signals`.
- **2D/3D/Shader/Script/Config:** `godot_editor_tilemap` (`TileMapLayer` & `GridMap`), `godot_editor_animation` (`AnimationPlayer`), `godot_editor_script` (open/save/reload/breakpoints), `godot_editor_inspect_class` (live `ClassDB`), `godot_editor_resource` (`.tres`/`.res`/`ResourceUID`/`ShaderMaterial` uniforms), `godot_editor_project_config` (`settings`, `autoload`, `input_map`, `audio_buses`, `layers`, `plugins`), `godot_editor_custom_tool`, `godot_editor_eval`.
- **Desktop Runtime Playtesting & CLI:** `godot_editor_play_control`, `godot_editor_screenshot` (`editor`/`2d`/`3d`/`runtime`), `godot_runtime_tree`, `godot_runtime_inspect`, `godot_runtime_mutate`, `godot_runtime_input`, `godot_runtime_performance`, `godot_status`, `godot_create_project`, `godot_install_editor_addon`, `godot_list_project_files`, `godot_launch_editor`, `godot_run_project`, `godot_validate_script`, `godot_read_logs`, `godot_export_project` (with `clean_export`), and local cross-project memory/templates (`godot_memory_*`, `godot_project_profile`, `godot_template_manage`).

---

## License

Released under the **MIT License** — 100% free and open source forever. See [`LICENSE`](LICENSE).
