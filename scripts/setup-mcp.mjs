#!/usr/bin/env node
/**
 * 1-Command Antigravity Plugin Installer for Godot Live MCP v3.1.0.
 * Installs the official Antigravity plugin bundle under ~/.gemini/config/plugins/godot-live-mcp/
 * (plugin.json, mcp_config.json, scoped rules/AGENTS.md, skills/godot-workflow/SKILL.md).
 *
 * Usage:
 *   node scripts/setup-mcp.mjs
 *   node scripts/setup-mcp.mjs --ws-port 6572 --http-port 6571 --token <optional>
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const SERVER_DIR = path.join(REPO_ROOT, "addons", "godot_live_mcp", "server");
const SERVER_PATH = path.join(SERVER_DIR, "godot-live-mcp.mjs");
const PLUGIN_ASSETS = path.join(SERVER_DIR, "antigravity_plugin");

if (!fs.existsSync(SERVER_PATH)) {
  console.error(`Error: Bundled MCP server not found at ${SERVER_PATH}`);
  process.exit(1);
}

const args = process.argv.slice(2);
let wsPort = "6572";
let httpPort = "6571";
let token = "";

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--ws-port" && args[i + 1]) wsPort = args[++i];
  else if (args[i] === "--http-port" && args[i + 1]) httpPort = args[++i];
  else if (args[i] === "--token" && args[i + 1]) token = args[++i];
}

const pluginDir = path.join(os.homedir(), ".gemini", "config", "plugins", "godot-live-mcp");
const rulesDir = path.join(pluginDir, "rules");
const skillsDir = path.join(pluginDir, "skills", "godot-workflow");
fs.mkdirSync(rulesDir, { recursive: true });
fs.mkdirSync(skillsDir, { recursive: true });

const env = {
  GODOT_BRIDGE_HOST: "127.0.0.1",
  GODOT_BRIDGE_WS_PORT: wsPort,
  GODOT_BRIDGE_PORT: httpPort,
};
if (token) env.GODOT_BRIDGE_TOKEN = token;

fs.writeFileSync(
  path.join(pluginDir, "plugin.json"),
  JSON.stringify({
    name: "godot-live-mcp",
    displayName: "Godot Live MCP",
    version: "3.1.0",
    description: "Real-time WebSocket Godot 4 Editor, Runtime Playtest & Android ADB Debugger bridge for Antigravity.",
    author: "kmaksuut",
  }, null, 2) + "\n",
  "utf8"
);

fs.writeFileSync(
  path.join(pluginDir, "mcp_config.json"),
  JSON.stringify({
    mcpServers: {
      "godot-live-mcp": {
        command: "node",
        args: [SERVER_PATH],
        env,
      },
    },
  }, null, 2) + "\n",
  "utf8"
);

const srcRules = path.join(PLUGIN_ASSETS, "AGENTS.md");
if (fs.existsSync(srcRules)) fs.copyFileSync(srcRules, path.join(rulesDir, "AGENTS.md"));
const srcSkill = path.join(PLUGIN_ASSETS, "SKILL.md");
if (fs.existsSync(srcSkill)) fs.copyFileSync(srcSkill, path.join(skillsDir, "SKILL.md"));

console.log(`[OK] Installed Antigravity plugin -> ${pluginDir}`);
console.log(`Restart or launch Antigravity to connect over ws://127.0.0.1:${wsPort}`);
