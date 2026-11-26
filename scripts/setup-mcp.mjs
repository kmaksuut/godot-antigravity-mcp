#!/usr/bin/env node
/**
 * Optional CLI Auto-Configurator for Godot Live MCP.
 * Usage:
 *   node scripts/setup-mcp.mjs --client antigravity
 *   node scripts/setup-mcp.mjs --client claude_desktop|cursor|windsurf|vscode|zed|all
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const SERVER_PATH = path.join(REPO_ROOT, "addons", "godot_live_mcp", "server", "godot-live-mcp.mjs");

if (!fs.existsSync(SERVER_PATH)) {
  console.error(`Error: Bundled MCP server not found at ${SERVER_PATH}`);
  process.exit(1);
}

const args = process.argv.slice(2);
let clientArg = "antigravity";
let wsPort = "6572";
let httpPort = "6571";
let token = "";

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--client" && args[i + 1]) clientArg = args[++i];
  else if (args[i] === "--ws-port" && args[i + 1]) wsPort = args[++i];
  else if (args[i] === "--http-port" && args[i + 1]) httpPort = args[++i];
  else if (args[i] === "--token" && args[i + 1]) token = args[++i];
}

function getConfigPath(clientId) {
  const home = os.homedir();
  const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
  const xdgCfg = process.env.XDG_CONFIG_HOME || path.join(home, ".config");
  switch (clientId) {
    case "antigravity": return path.join(home, ".gemini", "config", "mcp_config.json");
    case "claude_desktop":
      if (process.platform === "win32") return path.join(appData, "Claude", "claude_desktop_config.json");
      if (process.platform === "darwin") return path.join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json");
      return path.join(xdgCfg, "Claude", "claude_desktop_config.json");
    case "cursor": return path.join(home, ".cursor", "mcp.json");
    case "windsurf": return path.join(home, ".codeium", "windsurf", "mcp_config.json");
    case "vscode": return path.join(process.cwd(), ".vscode", "mcp.json");
    case "zed":
      return process.platform === "win32"
        ? path.join(appData, "Zed", "settings.json")
        : path.join(xdgCfg, "zed", "settings.json");
    default: return null;
  }
}

function configureClient(clientId) {
  const cfgPath = getConfigPath(clientId);
  if (!cfgPath) {
    console.error(`Unsupported client: ${clientId}`);
    return;
  }
  const env = {
    GODOT_BRIDGE_HOST: "127.0.0.1",
    GODOT_BRIDGE_WS_PORT: wsPort,
    GODOT_BRIDGE_PORT: httpPort,
  };
  if (token) env.GODOT_BRIDGE_TOKEN = token;

  let root = {};
  if (fs.existsSync(cfgPath)) {
    const raw = fs.readFileSync(cfgPath, "utf8");
    if (raw.trim()) {
      root = JSON.parse(raw);
      fs.writeFileSync(`${cfgPath}.bak`, raw, "utf8");
    }
  }

  if (clientId === "vscode") {
    root.servers = root.servers && typeof root.servers === "object" ? root.servers : {};
    root.servers["godot-live-mcp"] = { type: "stdio", command: "node", args: [SERVER_PATH], env };
  } else if (clientId === "zed") {
    root.context_servers = root.context_servers && typeof root.context_servers === "object" ? root.context_servers : {};
    root.context_servers["godot-live-mcp"] = { command: { path: "node", args: [SERVER_PATH], env } };
  } else {
    root.mcpServers = root.mcpServers && typeof root.mcpServers === "object" ? root.mcpServers : {};
    root.mcpServers["godot-live-mcp"] = { command: "node", args: [SERVER_PATH], env };
  }

  fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
  fs.writeFileSync(cfgPath, `${JSON.stringify(root, null, 2)}\n`, "utf8");
  console.log(`[OK] Configured ${clientId} -> ${cfgPath}`);
}

const targets = clientArg === "all"
  ? ["antigravity", "claude_desktop", "cursor", "windsurf", "vscode", "zed"]
  : [clientArg];

for (const t of targets) configureClient(t);
console.log("Restart your AI client to connect over ws://127.0.0.1:" + wsPort);
