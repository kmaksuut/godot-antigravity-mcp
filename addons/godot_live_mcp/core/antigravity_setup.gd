@tool
extends RefCounted

## Antigravity-only detector, launcher, and 1-Click Plugin/MCP configurator.
## Cross-platform (Windows, macOS, Linux) with zero hardcoded user paths.
## - Detects if Antigravity is installed on this machine
## - Launches Antigravity directly on the current Godot project
## - Checks existing Antigravity MCP/Plugin config to prevent duplicate servers
## - 1-Click installs the full Antigravity plugin (plugin.json, mcp_config.json,
##   scoped rules/AGENTS.md, skills/godot-workflow/SKILL.md) or global mcp_config.json

const PLUGIN_FOLDER_NAME := "godot-live-mcp"
const SERVER_KEY := "godot-live-mcp"


static func _get_home_dir() -> String:
	var h := OS.get_environment("USERPROFILE").strip_edges()
	if h.is_empty():
		h = OS.get_environment("HOME").strip_edges()
	return h.replace("\\", "/")


static func resolve_server_script_path(addon_dir_res: String) -> String:
	var candidates: Array[String] = [
		addon_dir_res.path_join("server/godot-live-mcp.mjs"),
		"res://addons/godot_live_mcp/server/godot-live-mcp.mjs",
	]
	for res_p in candidates:
		var abs_p := ProjectSettings.globalize_path(res_p)
		if FileAccess.file_exists(abs_p):
			return abs_p
	return ProjectSettings.globalize_path(addon_dir_res.path_join("server/godot-live-mcp.mjs"))


static func get_global_mcp_config_path() -> String:
	return _get_home_dir().path_join(".gemini/config/mcp_config.json")


static func get_plugin_dir_path() -> String:
	return _get_home_dir().path_join(".gemini/config/plugins/" + PLUGIN_FOLDER_NAME)


static func detect_antigravity_install() -> Dictionary:
	var home := _get_home_dir()
	var os_name := OS.get_name()
	var exe_path := ""
	var launch_mode := "direct" # "direct" | "mac_open" | "cli"

	if os_name == "Windows":
		var local_app := OS.get_environment("LOCALAPPDATA").strip_edges().replace("\\", "/")
		if local_app.is_empty():
			local_app = home.path_join("AppData/Local")
		var prog_files := OS.get_environment("ProgramFiles").strip_edges().replace("\\", "/")
		if prog_files.is_empty():
			prog_files = "C:/Program Files"
		var candidates: Array[String] = [
			local_app.path_join("Programs/antigravity/Antigravity.exe"),
			local_app.path_join("Programs/Antigravity/Antigravity.exe"),
			local_app.path_join("Antigravity/Antigravity.exe"),
			prog_files.path_join("Antigravity/Antigravity.exe"),
			prog_files.path_join("antigravity/Antigravity.exe"),
		]
		for c in candidates:
			if FileAccess.file_exists(c):
				exe_path = c
				break
	elif os_name == "macOS":
		var mac_apps: Array[String] = [
			"/Applications/Antigravity.app",
			home.path_join("Applications/Antigravity.app"),
		]
		for app_dir in mac_apps:
			if DirAccess.dir_exists_absolute(app_dir):
				exe_path = app_dir
				launch_mode = "mac_open"
				break
		if exe_path.is_empty():
			for bin_p in ["/usr/local/bin/antigravity", "/opt/homebrew/bin/antigravity", "/usr/local/bin/agy"]:
				if FileAccess.file_exists(bin_p):
					exe_path = bin_p
					launch_mode = "cli"
					break
	else:
		var linux_bins: Array[String] = [
			"/usr/bin/antigravity",
			"/usr/local/bin/antigravity",
			home.path_join(".local/bin/antigravity"),
			"/opt/antigravity/antigravity",
			"/usr/bin/agy",
			home.path_join(".local/bin/agy"),
		]
		for b in linux_bins:
			if FileAccess.file_exists(b):
				exe_path = b
				break

	var config_dir := home.path_join(".gemini/config")
	var has_config_dir := DirAccess.dir_exists_absolute(config_dir)
	var mcp_status := detect_mcp_configured()

	return {
		"installed": not exe_path.is_empty() or has_config_dir,
		"executable": exe_path,
		"can_launch": not exe_path.is_empty(),
		"launch_mode": launch_mode,
		"has_config_dir": has_config_dir,
		"mcp_configured": bool(mcp_status["configured"]),
		"mcp_source": String(mcp_status["source"]),
	}


static func detect_mcp_configured() -> Dictionary:
	var home := _get_home_dir()
	var plugins_root := home.path_join(".gemini/config/plugins")
	var da := DirAccess.open(plugins_root)
	if da != null:
		da.list_dir_begin()
		var entry := da.get_next()
		while not entry.is_empty():
			if da.current_is_dir() and not entry.begins_with("."):
				var cfg_p := plugins_root.path_join(entry).path_join("mcp_config.json")
				if _json_has_godot_mcp(cfg_p):
					da.list_dir_end()
					return {"configured": true, "source": "plugin:" + entry, "path": cfg_p}
			entry = da.get_next()
		da.list_dir_end()

	var global_cfg := get_global_mcp_config_path()
	if _json_has_godot_mcp(global_cfg):
		return {"configured": true, "source": "global", "path": global_cfg}

	return {"configured": false, "source": "none", "path": get_plugin_dir_path().path_join("mcp_config.json")}


static func _json_has_godot_mcp(file_path: String) -> bool:
	if not FileAccess.file_exists(file_path):
		return false
	var raw := FileAccess.get_file_as_string(file_path)
	if raw.strip_edges().is_empty():
		return false
	var parsed: Variant = JSON.parse_string(raw)
	if not (parsed is Dictionary):
		return false
	var servers: Variant = (parsed as Dictionary).get("mcpServers", {})
	if servers is Dictionary:
		var d := servers as Dictionary
		return d.has("godot-live-mcp") or d.has("godot-bridge")
	return false


static func launch_antigravity(project_dir_res: String = "res://") -> Dictionary:
	var info := detect_antigravity_install()
	var exe_path := String(info.get("executable", ""))
	if exe_path.is_empty():
		return {
			"ok": false,
			"error": "Antigravity executable not found on this computer.",
		}
	var proj_abs := ProjectSettings.globalize_path(project_dir_res)
	var pid := -1
	if String(info.get("launch_mode", "direct")) == "mac_open":
		pid = OS.create_process("open", PackedStringArray(["-a", exe_path, proj_abs]))
	else:
		pid = OS.create_process(exe_path, PackedStringArray([proj_abs]))
	if pid <= 0:
		return {"ok": false, "error": "Failed to launch Antigravity: %s" % exe_path}
	return {"ok": true, "pid": pid, "executable": exe_path, "project_path": proj_abs}


static func build_env_block(cfg: Dictionary) -> Dictionary:
	var env_block: Dictionary = {
		"GODOT_BRIDGE_HOST": "127.0.0.1",
		"GODOT_BRIDGE_WS_PORT": str(int(cfg.get("ws_port", 6572))),
		"GODOT_BRIDGE_PORT": str(int(cfg.get("http_port", 6571))),
	}
	var token := String(cfg.get("auth_token", "")).strip_edges()
	if not token.is_empty():
		env_block["GODOT_BRIDGE_TOKEN"] = token
	return env_block


static func build_antigravity_snippet(addon_dir_res: String, cfg: Dictionary) -> String:
	var server_path := resolve_server_script_path(addon_dir_res)
	return JSON.stringify({
		"mcpServers": {
			SERVER_KEY: {
				"command": "node",
				"args": [server_path],
				"env": build_env_block(cfg),
			},
		},
	}, "  ")


static func install_antigravity_plugin(addon_dir_res: String, cfg: Dictionary) -> Dictionary:
	var server_path := resolve_server_script_path(addon_dir_res)
	if not FileAccess.file_exists(server_path):
		return {"ok": false, "error": "Bundled MCP server not found at: %s" % server_path}

	# Avoid creating a duplicate MCP server if another Antigravity Godot plugin is already active
	var existing := detect_mcp_configured()
	if bool(existing["configured"]) and String(existing["source"]) != "plugin:" + PLUGIN_FOLDER_NAME:
		return {
			"ok": true,
			"already_configured": true,
			"source": String(existing["source"]),
			"config_path": String(existing["path"]),
		}

	var plugin_dir := get_plugin_dir_path()
	var rules_dir := plugin_dir.path_join("rules")
	var skills_dir := plugin_dir.path_join("skills/godot-workflow")
	for d in [plugin_dir, rules_dir, skills_dir]:
		var mk_err := DirAccess.make_dir_recursive_absolute(d)
		if mk_err != OK:
			return {"ok": false, "error": "Failed to create Antigravity plugin directory: %s" % d}

	# 1. plugin.json
	var plugin_json := JSON.stringify({
		"name": PLUGIN_FOLDER_NAME,
		"displayName": "Godot Live MCP",
		"version": "3.1.0",
		"description": "Real-time WebSocket Godot 4 Editor, Runtime Playtest & Android ADB Debugger bridge for Antigravity.",
		"author": "kmaksuut",
	}, "  ") + "\n"
	if not _write_text(plugin_dir.path_join("plugin.json"), plugin_json):
		return {"ok": false, "error": "Failed to write plugin.json"}

	# 2. mcp_config.json
	var mcp_cfg_path := plugin_dir.path_join("mcp_config.json")
	if not _write_text(mcp_cfg_path, build_antigravity_snippet(addon_dir_res, cfg) + "\n"):
		return {"ok": false, "error": "Failed to write mcp_config.json"}

	# 3. Copy bundled scoped rules/AGENTS.md and skills/godot-workflow/SKILL.md if present
	var assets_dir := ProjectSettings.globalize_path(addon_dir_res.path_join("server/antigravity_plugin"))
	var src_rules := assets_dir.path_join("AGENTS.md")
	if FileAccess.file_exists(src_rules):
		_write_text(rules_dir.path_join("AGENTS.md"), FileAccess.get_file_as_string(src_rules))
	var src_skill := assets_dir.path_join("SKILL.md")
	if FileAccess.file_exists(src_skill):
		_write_text(skills_dir.path_join("SKILL.md"), FileAccess.get_file_as_string(src_skill))

	return {
		"ok": true,
		"already_configured": false,
		"plugin_dir": plugin_dir,
		"config_path": mcp_cfg_path,
		"server_path": server_path,
	}


static func _write_text(abs_path: String, content: String) -> bool:
	var f := FileAccess.open(abs_path, FileAccess.WRITE)
	if f == null:
		return false
	f.store_string(content)
	f.close()
	return true
