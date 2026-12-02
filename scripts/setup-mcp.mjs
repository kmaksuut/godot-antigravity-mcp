#!/usr/bin/env node
/**
 * Official CLI Antigravity Plugin & MCP Configurator for Godot Antigravity MCP v3.2.0.
 * Zero external dependencies — installs the official plugin bundle into:
 *   ~/.gemini/config/plugins/godot-antigravity-mcp/
 * including plugin.json, mcp_config.json, scoped rules/AGENTS.md, and skills/godot-workflow/SKILL.md.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_DIR = path.resolve(__dirname, "..");
const ADDON_DIR = path.join(REPO_DIR, "addons", "godot_antigravity_mcp");
const SERVER_PATH = path.join(ADDON_DIR, "server", "godot-antigravity-mcp.mjs");
const ASSETS_DIR = path.join(ADDON_DIR, "server", "antigravity_plugin");

const args = process.argv.slice(2);
const wsPort = Number(args.find((a) => a.startsWith("--ws-port="))?.split("=")[1] || 6572);
const httpPort = Number(args.find((a) => a.startsWith("--http-port="))?.split("=")[1] || 6571);
const token = args.find((a) => a.startsWith("--token="))?.split("=")[1] || "";
const force = args.includes("--force");
const globalOnly = args.includes("--global");

if (!fs.existsSync(SERVER_PATH)) {
  console.error(`Error: Bundled MCP server not found at ${SERVER_PATH}`);
  process.exit(1);
}

const home = os.homedir();
const configRoot = path.join(home, ".gemini", "config");
const pluginsRoot = path.join(configRoot, "plugins");
const pluginDir = path.join(pluginsRoot, "godot-antigravity-mcp");

function hasExistingGodotMcp() {
  if (fs.existsSync(pluginsRoot)) {
    for (const entry of fs.readdirSync(pluginsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const cfgPath = path.join(pluginsRoot, entry.name, "mcp_config.json");
      if (!fs.existsSync(cfgPath)) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
        const servers = parsed?.mcpServers || {};
        if (servers["godot-antigravity-mcp"] || servers["godot-live-mcp"] || servers["godot-bridge"]) {
          return { source: `plugin:${entry.name}`, path: cfgPath };
        }
      } catch {}
    }
  }
  const globalCfg = path.join(configRoot, "mcp_config.json");
  if (fs.existsSync(globalCfg)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(globalCfg, "utf8"));
      const servers = parsed?.mcpServers || {};
      if (servers["godot-antigravity-mcp"] || servers["godot-live-mcp"] || servers["godot-bridge"]) {
        return { source: "global", path: globalCfg };
      }
    } catch {}
  }
  return null;
}

const existing = hasExistingGodotMcp();
if (existing && !force && existing.source !== "plugin:godot-antigravity-mcp") {
  console.log(`Godot Antigravity MCP is already configured via ${existing.source} (${existing.path}).`);
  console.log("Pass --force to also install/overwrite ~/.gemini/config/plugins/godot-antigravity-mcp/.");
  process.exit(0);
}

const envBlock = {
  GODOT_BRIDGE_HOST: "127.0.0.1",
  GODOT_BRIDGE_WS_PORT: String(wsPort),
  GODOT_BRIDGE_PORT: String(httpPort),
};
if (token) envBlock.GODOT_BRIDGE_TOKEN = token;

const serverEntry = {
  command: "node",
  args: [SERVER_PATH],
  env: envBlock,
};

if (globalOnly) {
  fs.mkdirSync(configRoot, { recursive: true });
  const globalCfgPath = path.join(configRoot, "mcp_config.json");
  let data = { mcpServers: {} };
  if (fs.existsSync(globalCfgPath)) {
    try { data = JSON.parse(fs.readFileSync(globalCfgPath, "utf8")); } catch {}
  }
  if (!data.mcpServers || typeof data.mcpServers !== "object") data.mcpServers = {};
  data.mcpServers["godot-antigravity-mcp"] = serverEntry;
  fs.writeFileSync(globalCfgPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  console.log(`Configured global Antigravity MCP: ${globalCfgPath}`);
  process.exit(0);
}

const rulesDir = path.join(pluginDir, "rules");
const skillsDir = path.join(pluginDir, "skills", "godot-workflow");
fs.mkdirSync(rulesDir, { recursive: true });
fs.mkdirSync(skillsDir, { recursive: true });

fs.writeFileSync(
  path.join(pluginDir, "plugin.json"),
  `${JSON.stringify({
    name: "godot-antigravity-mcp",
    displayName: "Godot Antigravity MCP",
    version: "3.2.1",
    description: "Real-time WebSocket Godot 4 Editor, Runtime Playtest, Project Brain & Android ADB Debugger bridge for Antigravity.",
    author: "kmaksuut",
  }, null, 2)}\n`,
  "utf8"
);

fs.writeFileSync(
  path.join(pluginDir, "mcp_config.json"),
  `${JSON.stringify({ mcpServers: { "godot-antigravity-mcp": serverEntry } }, null, 2)}\n`,
  "utf8"
);

const srcRules = path.join(ASSETS_DIR, "AGENTS.md");
if (fs.existsSync(srcRules)) fs.copyFileSync(srcRules, path.join(rulesDir, "AGENTS.md"));
const srcSkill = path.join(ASSETS_DIR, "SKILL.md");
if (fs.existsSync(srcSkill)) fs.copyFileSync(srcSkill, path.join(skillsDir, "SKILL.md"));

console.log(`Installed Godot Antigravity MCP v3.2.0 plugin to: ${pluginDir}`);
console.log("Restart or reload Antigravity to activate all 49 Godot tools.");
