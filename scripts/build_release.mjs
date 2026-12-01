#!/usr/bin/env node
/**
 * Self-contained release packager for Godot Antigravity MCP.
 * Produces a POSIX-clean Godot AssetLib & itch.io custom-import ZIP:
 *   godot-antigravity-mcp-v3.2.0.zip -> unpacks cleanly to addons/godot_antigravity_mcp/
 *   (includes the embedded zero-dependency Node.js MCP server inside server/godot-antigravity-mcp.mjs!)
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_DIR = path.resolve(__dirname, "..");
const SIBLING_PUBLISH_RELEASES = path.resolve(REPO_DIR, "..", "publish", "releases");
const RELEASES_DIR = fs.existsSync(path.resolve(REPO_DIR, "..", "publish"))
  ? SIBLING_PUBLISH_RELEASES
  : path.join(REPO_DIR, "releases");
const ADDON_DIR = path.join(REPO_DIR, "addons", "godot_antigravity_mcp");
const PKG_PATH = path.join(ADDON_DIR, "server", "package.json");
const PKG = JSON.parse(fs.readFileSync(PKG_PATH, "utf8"));
const VERSION = PKG.version || "3.2.0";

if (!fs.existsSync(path.join(ADDON_DIR, "plugin.cfg"))) {
  throw new Error(`Addon not found at ${ADDON_DIR}`);
}
if (!fs.existsSync(path.join(ADDON_DIR, "server", "godot-antigravity-mcp.mjs"))) {
  throw new Error(`Embedded MCP server not found inside ${ADDON_DIR}/server/`);
}

function scrubJunk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === ".godot" || entry.name === "__MACOSX") {
        fs.rmSync(full, { recursive: true, force: true });
      } else if (entry.name !== ".git") {
        scrubJunk(full);
      }
    } else if (
      entry.name.endsWith(".uid") ||
      entry.name.endsWith(".import") ||
      entry.name === "Thumbs.db" ||
      entry.name === ".DS_Store"
    ) {
      fs.unlinkSync(full);
    }
  }
}

scrubJunk(ADDON_DIR);
fs.mkdirSync(RELEASES_DIR, { recursive: true });

const unifiedZip = path.join(RELEASES_DIR, `godot-antigravity-mcp-v${VERSION}.zip`);
if (fs.existsSync(unifiedZip)) fs.unlinkSync(unifiedZip);

if (process.platform === "win32") {
  // Use System.IO.Compression with explicit POSIX forward slashes so macOS/Linux Godot imports cleanly.
  const psScript = [
    "$ErrorActionPreference = 'Stop'",
    "Add-Type -AssemblyName System.IO.Compression",
    "Add-Type -AssemblyName System.IO.Compression.FileSystem",
    `$root = (Resolve-Path '${REPO_DIR.replace(/'/g, "''")}').Path`,
    `$zipPath = '${unifiedZip.replace(/'/g, "''")}'`,
    "if (Test-Path $zipPath) { Remove-Item $zipPath -Force }",
    "$archive = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)",
    "try {",
    "  Get-ChildItem -Path (Join-Path $root 'addons') -Recurse -File -Force | ForEach-Object {",
    "    $rel = $_.FullName.Substring($root.Length + 1).Replace('\\', '/')",
    "    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $_.FullName, $rel, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null",
    "  }",
    "} finally {",
    "  $archive.Dispose()",
    "}",
  ].join("\n");
  const res = spawnSync("powershell", ["-NoProfile", "-Command", psScript], { cwd: REPO_DIR, encoding: "utf8" });
  if (res.status !== 0) throw new Error(`ZIP failed: ${res.stderr}`);
} else {
  const res = spawnSync("zip", ["-r", unifiedZip, "addons"], { cwd: REPO_DIR, encoding: "utf8" });
  if (res.status !== 0) throw new Error(`ZIP failed: ${res.stderr}`);
}

const stat = fs.statSync(unifiedZip);
console.log(`Built Godot AssetLib / itch.io Import ZIP: ${unifiedZip} (${(stat.size / 1024).toFixed(1)} KB)`);
