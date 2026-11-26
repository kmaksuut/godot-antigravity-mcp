@tool
extends RefCounted

## Cross-platform 1-Click MCP Auto-Configurator for Godot Live MCP.
## Safely merges `godot-live-mcp` into Antigravity, Claude Desktop, Cursor,
## Windsurf, VS Code (.vscode/mcp.json), or Zed without touching other MCP servers,
## always saving a `.bak` backup of existing config files first.


static func resolve_server_script_path(addon_dir_res: String) -> String:
	var candidates: Array[String] = [
		addon_dir_res.path_join("server/godot-live-mcp.mjs"),
		"res://addons/godot_live_mcp/server/godot-live-mcp.mjs",
		"res://mcp-server/godot-live-mcp.mjs",
	]
	for res_p in candidates:
		var abs_p := ProjectSettings.globalize_path(res_p)
		if FileAccess.file_exists(abs_p):
			return abs_p
	# Fallback to expected embedded server path inside the addon folder
	return ProjectSettings.globalize_path(addon_dir_res.path_join("server/godot-live-mcp.mjs"))


static func _get_home_dir() -> String:
	var h := OS.get_environment("USERPROFILE").strip_edges()
	if h.is_empty():
		h = OS.get_environment("HOME").strip_edges()
	return h.replace("\\", "/")


static func get_client_config_path(client_id: String) -> String:
	var home := _get_home_dir()
	var os_name := OS.get_name()

	match client_id:
		"antigravity":
			return home.path_join(".gemini/config/mcp_config.json")
		"claude_desktop":
			if os_name == "Windows":
				var appdata := OS.get_environment("APPDATA").strip_edges().replace("\\", "/")
				if appdata.is_empty():
					appdata = home.path_join("AppData/Roaming")
				return appdata.path_join("Claude/claude_desktop_config.json")
			elif os_name == "macOS":
				return home.path_join("Library/Application Support/Claude/claude_desktop_config.json")
			else:
				var xdg := OS.get_environment("XDG_CONFIG_HOME").strip_edges()
				if xdg.is_empty():
					xdg = home.path_join(".config")
				return xdg.path_join("Claude/claude_desktop_config.json")
		"cursor":
			return home.path_join(".cursor/mcp.json")
		"windsurf":
			return home.path_join(".codeium/windsurf/mcp_config.json")
		"vscode":
			return ProjectSettings.globalize_path("res://").path_join(".vscode/mcp.json")
		"zed":
			if os_name == "Windows":
				var appdata := OS.get_environment("APPDATA").strip_edges().replace("\\", "/")
				if appdata.is_empty():
					appdata = home.path_join("AppData/Roaming")
				return appdata.path_join("Zed/settings.json")
			else:
				var xdg := OS.get_environment("XDG_CONFIG_HOME").strip_edges()
				if xdg.is_empty():
					xdg = home.path_join(".config")
				return xdg.path_join("zed/settings.json")
	return ""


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


static func build_snippet(client_id: String, addon_dir_res: String, cfg: Dictionary) -> String:
	var server_path := resolve_server_script_path(addon_dir_res)
	var env_block := build_env_block(cfg)

	match client_id:
		"vscode":
			return JSON.stringify({
				"servers": {
					"godot-live-mcp": {
						"type": "stdio",
						"command": "node",
						"args": [server_path],
						"env": env_block,
					},
				},
			}, "  ")
		"claude_code":
			var ws_port := int(cfg.get("ws_port", 6572))
			var http_port := int(cfg.get("http_port", 6571))
			var token := String(cfg.get("auth_token", "")).strip_edges()
			var env_flags := "-e GODOT_BRIDGE_WS_PORT=%d -e GODOT_BRIDGE_PORT=%d" % [ws_port, http_port]
			if not token.is_empty():
				env_flags += " -e GODOT_BRIDGE_TOKEN=%s" % token
			return 'claude mcp add godot-live-mcp %s -- node "%s"' % [env_flags, server_path]
		"zed":
			return JSON.stringify({
				"context_servers": {
					"godot-live-mcp": {
						"command": {
							"path": "node",
							"args": [server_path],
							"env": env_block,
						},
					},
				},
			}, "  ")
		_:
			return JSON.stringify({
				"mcpServers": {
					"godot-live-mcp": {
						"command": "node",
						"args": [server_path],
						"env": env_block,
					},
				},
			}, "  ")


static func auto_configure_client(client_id: String, addon_dir_res: String, cfg: Dictionary) -> Dictionary:
	if client_id == "claude_code":
		var cmd := build_snippet("claude_code", addon_dir_res, cfg)
		DisplayServer.clipboard_set(cmd)
		return {
			"ok": true,
			"clipboard_only": true,
			"message": "Claude Code CLI command copied to clipboard — run it in your terminal.",
		}

	var server_path := resolve_server_script_path(addon_dir_res)
	if not FileAccess.file_exists(server_path):
		return {
			"ok": false,
			"error": "MCP server script not found at: %s" % server_path,
		}

	var config_path := get_client_config_path(client_id)
	if config_path.is_empty():
		return {"ok": false, "error": "Unsupported client: %s" % client_id}

	var root_dict: Dictionary = {}
	if FileAccess.file_exists(config_path):
		var raw_text := FileAccess.get_file_as_string(config_path)
		if not raw_text.strip_edges().is_empty():
			var parsed: Variant = JSON.parse_string(raw_text)
			if not (parsed is Dictionary):
				return {
					"ok": false,
					"error": "Existing config is not valid JSON (not modified): %s" % config_path,
				}
			root_dict = parsed as Dictionary
		# Create safe .bak backup before writing
		var bak := FileAccess.open(config_path + ".bak", FileAccess.WRITE)
		if bak != null:
			bak.store_string(raw_text)
			bak.close()

	var env_block := build_env_block(cfg)
	match client_id:
		"vscode":
			if not (root_dict.get("servers") is Dictionary):
				root_dict["servers"] = {}
			(root_dict["servers"] as Dictionary)["godot-live-mcp"] = {
				"type": "stdio",
				"command": "node",
				"args": [server_path],
				"env": env_block,
			}
		"zed":
			if not (root_dict.get("context_servers") is Dictionary):
				root_dict["context_servers"] = {}
			(root_dict["context_servers"] as Dictionary)["godot-live-mcp"] = {
				"command": {
					"path": "node",
					"args": [server_path],
					"env": env_block,
				},
			}
		_:
			if not (root_dict.get("mcpServers") is Dictionary):
				root_dict["mcpServers"] = {}
			(root_dict["mcpServers"] as Dictionary)["godot-live-mcp"] = {
				"command": "node",
				"args": [server_path],
				"env": env_block,
			}

	var parent_dir := config_path.get_base_dir()
	if not parent_dir.is_empty():
		var mk_err := DirAccess.make_dir_recursive_absolute(parent_dir)
		if mk_err != OK:
			return {"ok": false, "error": "Failed to create directory: %s (err %d)" % [parent_dir, mk_err]}

	var f := FileAccess.open(config_path, FileAccess.WRITE)
	if f == null:
		return {"ok": false, "error": "Failed to write config file: %s" % config_path}
	f.store_string(JSON.stringify(root_dict, "  ") + "\n")
	f.close()

	return {
		"ok": true,
		"config_path": config_path,
		"server_path": server_path,
	}
