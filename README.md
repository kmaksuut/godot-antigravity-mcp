# Godot Live MCP v3.0

**Real-time bidirectional WebSocket Model Context Protocol (MCP) bridge for Godot 4.3 – 4.7+.**
Zero `npm install`. Zero polling. Full live Editor control + live running game playtesting + instant push events + **1-Click Auto-Configure inside Godot**.

Works out of the box with **Antigravity, Claude Desktop, Claude Code, Cursor, Windsurf, VS Code Copilot, Zed**, and any MCP-compatible AI client on **Windows, macOS, and Linux**.

---

## Why Godot Live MCP?

| Feature | Typical HTTP Godot MCPs | **Godot Live MCP v3.0** |
|---|---|---|
| Install & Setup | Clone 2 repos + `npm install` + edit paths manually | **Single self-contained `addons/godot_live_mcp/` folder** + **1-Click Auto-Configure** inside Godot |
| Transport | HTTP per-call + polling | **Native C++ `WebSocketPeer`** (`<2ms` RTT, 16MB frames) + optional HTTP fallback |
| Instant Push Events | None (must poll) | **Real-time push** on scene change, selection, save, reimport, script switch, debugger break, and manual AI notes |
| Undo/Redo Batching | Single node per call | **Atomic `batch.execute`** — build 20 nodes & signals in ONE frame and ONE `Ctrl+Z` |
| Live Game Playtesting | Editor only | **Native `EditorDebuggerPlugin` + `EngineDebugger` bridge** — inspect live SceneTree, inject synthetic keyboard/mouse/action inputs, read FPS/memory, capture live game screenshots |
| Visual Feedback | Saves PNG to disk only | **Post-draw viewport screenshots (`editor`, `2d`, `3d`, `runtime`)** with optional inline MCP `image` vision blocks |
| Dependencies | Heavy `npm install` | **Zero npm dependencies** (pure Node.js 18+ single-file MCP server bundled right inside the addon) |
| Security | Open localhost eval | **Strict `127.0.0.1` loopback, browser `Origin`/`Host` rejection, optional Auth Token, Eval kill-switch & Read-Only Safe Mode** |
| Extensibility | Fixed tools | **GDScript Extension API** — register your own project-specific MCP tools in GDScript |

---

## 10-Second Zero-Dependency Setup

> **Prerequisite:** Node.js 18+ installed on your machine (no `npm install` required!).

### Step 1 — Install the Addon (Pick Any Method)
- **Godot Asset Library:** Open **AssetLib** inside Godot → search **Godot Live MCP** → **Install**.
- **itch.io / Release ZIP:** Open **AssetLib → Import...** inside Godot and select `godot-live-mcp-v3.0.0.zip`.
- **GitHub:** Download or clone this repo and copy `addons/godot_live_mcp/` into your Godot project's `addons/` folder.

### Step 2 — Enable & 1-Click Auto-Configure
1. Enable **Project → Project Settings → Plugins → Godot Live MCP**.
2. Click the animated status pill in the top-right Editor toolbar (`ws://127.0.0.1:6572`).
3. Open **Setup & Security**, select your AI client (**Antigravity**, **Claude Desktop**, **Cursor**, **Windsurf**, **VS Code**, **Claude Code**, or **Zed**), and click **Auto-Configure** (safely backs up existing config to `.bak` and merges `godot-live-mcp` using the exact bundled server path — or click **Copy JSON** if you prefer manual pasting).
4. Restart your AI client — the pill turns glowing green with live WebSocket latency (`1 MCP • 1.2ms`).

---

## Complete Toolset (43 MCP Tools + 4 Resources + 3 Prompts)

- **Real-Time Events & Live Cache:** `godot_editor_events` (`list`, `live_state`, `wait_for`), plus MCP Resources (`godot://editor/state`, `godot://editor/events`, `godot://editor/scene_tree`, `godot://runtime/performance`) and MCP Prompts.
- **Scene & Node Control (Full UndoRedo):** `godot_editor_get_scene_tree` (with depth/node limits), `godot_editor_inspect_node`, `godot_editor_find_nodes`, `godot_editor_selection`, `godot_editor_scene_action` (`open`/`create`/`save`/`save_as`/`close`/`reload`), `godot_editor_add_node`, `godot_editor_instantiate_scene`, `godot_editor_update_node`, `godot_editor_delete_node` (preserves owned descendants on `Ctrl+Z`), `godot_editor_duplicate_node`, `godot_editor_reorder_node`, `godot_editor_batch`, `godot_editor_signals`.
- **2D & 3D Level Authoring:** `godot_editor_tilemap` (`TileMapLayer` painting, rect fill, terrain connect & `GridMap` 3D placement with UndoRedo), `godot_editor_animation` (`AnimationPlayer` clips, tracks, keyframes & Editor preview/seek).
- **Script, Shader & Resource Control:** `godot_editor_script` (open at line/col, list open/unsaved, save all, reload, debugger breakpoints), `godot_editor_inspect_class` (live `ClassDB`), `godot_editor_resource` (inspect/create/update `.tres`/`.res`, `ResourceUID`, `reimport`, live `ShaderMaterial` uniforms).
- **Project Configuration:** `godot_editor_project_config` (`settings`, `autoload`, `input_map` with keyboard modifiers + mouse + wheel + gamepad, `audio_buses`, 2D/3D physics/render `layers`, `plugins`).
- **Visual & Live Runtime Playtesting:** `godot_editor_play_control`, `godot_editor_screenshot` (`editor` / `2d` / `3d` / `runtime` + inline MCP vision `image` block), `godot_runtime_tree`, `godot_runtime_inspect`, `godot_runtime_mutate`, `godot_runtime_input` (synthetic key/action/mouse clicks), `godot_runtime_performance` (FPS, memory, draw calls, orphans, live logs).
- **CLI & Local Knowledge Base:** `godot_status`, `godot_create_project`, `godot_install_editor_addon`, `godot_list_project_files`, `godot_launch_editor`, `godot_run_project`, `godot_validate_script`, `godot_read_logs`, `godot_export_project`, plus optional local cross-project memory & reusable templates (`godot_memory_*`, `godot_project_profile`, `godot_template_manage`).

---

## Register Custom Project MCP Tools from GDScript

```gdscript
@tool
extends EditorPlugin

const GodotLiveMCP = preload("res://addons/godot_live_mcp/plugin.gd")

func _enter_tree() -> void:
	var bridge := GodotLiveMCP.get_bridge()
	if bridge != null:
		bridge.register_custom_tool(
			"spawn_test_wave",
			"Spawns an enemy wave in the open scene",
			{"type": "object", "properties": {"count": {"type": "number"}}},
			_on_spawn_wave
		)

func _on_spawn_wave(args: Dictionary) -> Dictionary:
	return {"spawned": int(args.get("count", 3))}
```

---

## Security Model

- Strictly binds to `127.0.0.1` loopback only.
- Rejects cross-origin browser requests (`Origin` header check + `Host` allowlist on HTTP fallback).
- Optional **Auth Token** (one-click generate in **Setup & Security**, automatically inserted when clicking **Auto-Configure** or **Copy JSON**).
- One-click **Read-Only Safe Mode** (blocks all write/delete/eval calls) and **Live Eval Toggle**.
- Debug-only **Runtime Bridge** automatically frees itself in release exports (`not OS.is_debug_build()`).

---

## License

Released under the **MIT License** — 100% free and open source forever. See [`LICENSE`](LICENSE).
