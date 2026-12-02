#!/usr/bin/env node
/**
 * Zero-dependency automated test suite for Godot Antigravity MCP.
 * Used both locally (`node scripts/test-mcp.mjs`) and by GitHub Actions CI.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_DIR = path.resolve(__dirname, "..");
const ADDON_DIR = path.join(REPO_DIR, "addons", "godot_antigravity_mcp");
const SERVER_PATH = path.join(ADDON_DIR, "server", "godot-antigravity-mcp.mjs");
const PKG = JSON.parse(fs.readFileSync(path.join(ADDON_DIR, "server", "package.json"), "utf8"));

function checkRepoHygiene() {
  const bomFiles = [];
  const junkFiles = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === ".git" || e.name === "node_modules") continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        walk(full);
      } else {
        if (e.name.endsWith(".uid") || e.name.endsWith(".import") || e.name === ".DS_Store") {
          junkFiles.push(path.relative(REPO_DIR, full));
        }
        const buf = fs.readFileSync(full);
        if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
          bomFiles.push(path.relative(REPO_DIR, full));
        }
      }
    }
  };
  walk(REPO_DIR);
  assert.equal(bomFiles.length, 0, `UTF-8 BOM found in: ${bomFiles.join(", ")}`);
  assert.equal(junkFiles.length, 0, `Junk files found in repo: ${junkFiles.join(", ")}`);
  console.log("[PASS] Repo hygiene: 0 BOMs, 0 .uid/.import junk");
}

function createFixtureProject(tmpRoot) {
  const projDir = path.join(tmpRoot, "fixture_game");
  fs.mkdirSync(path.join(projDir, "scripts"), { recursive: true });
  fs.writeFileSync(
    path.join(projDir, "project.godot"),
    [
      "; Engine configuration file.",
      "config_version=5",
      "",
      "[application]",
      'config/name="FixtureGame"',
      'run/main_scene="res://main.tscn"',
      'config/features=PackedStringArray("4.4", "Forward Plus")',
      "",
      "[editor_plugins]",
      'enabled=PackedStringArray("res://addons/godot_antigravity_mcp/plugin.cfg")',
      "",
    ].join("\n"),
    "utf8"
  );
  fs.writeFileSync(path.join(projDir, "main.tscn"), '[gd_scene format=3]\n\n[node name="Main" type="Node2D"]\n', "utf8");
  fs.writeFileSync(
    path.join(projDir, "scripts", "hero.gd"),
    [
      "class_name HeroController",
      "extends CharacterBody2D",
      "",
      "signal health_changed(new_hp: int)",
      "@export var speed: float = 240.0",
      "@onready var sprite: Sprite2D = $Sprite2D",
      "",
      "func _physics_process(delta: float) -> void:",
      "\tvelocity.x = speed * delta",
      "\tmove_and_slide()",
      "",
    ].join("\n"),
    "utf8"
  );
  // Mirror addon plugin.cfg so diagnose sees it present
  fs.mkdirSync(path.join(projDir, "addons", "godot_antigravity_mcp"), { recursive: true });
  fs.copyFileSync(path.join(ADDON_DIR, "plugin.cfg"), path.join(projDir, "addons", "godot_antigravity_mcp", "plugin.cfg"));
  return projDir;
}

async function runMcpStdioTests(tmpRoot, fixtureProj) {
  const memDir = path.join(tmpRoot, "memory");
  const proc = spawn(process.execPath, [SERVER_PATH], {
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, GODOT_MEMORY_DIR: memDir, GODOT_BRIDGE_WS_PORT: "6599", GODOT_BRIDGE_PORT: "6598" },
  });

  const pending = new Map();
  let nextId = 1;
  const rl = readline.createInterface({ input: proc.stdout });
  rl.on("line", (line) => {
    try {
      const msg = JSON.parse(line.trim());
      if (msg.id !== undefined && pending.has(msg.id)) {
        const { resolve } = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    } catch {}
  });

  function send(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timeout waiting for ${method}`));
      }, 15000);
      pending.set(id, { resolve: (m) => { clearTimeout(timer); resolve(m); } });
      proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  }

  try {
    // 1. Initialize
    const init = await send("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "ci-test", version: "1.0.0" },
    });
    assert.equal(init.result.serverInfo.name, "godot-antigravity-mcp");
    assert.equal(init.result.serverInfo.version, PKG.version);
    console.log(`[PASS] initialize -> ${init.result.serverInfo.name} v${init.result.serverInfo.version}`);

    // 2. Tools, Resources, Prompts counts
    const tools = (await send("tools/list")).result.tools;
    const resources = (await send("resources/list")).result.resources;
    const prompts = (await send("prompts/list")).result.prompts;
    assert.equal(tools.length, 49, `Expected 49 tools, got ${tools.length}`);
    assert.equal(resources.length, 5, `Expected 5 resources, got ${resources.length}`);
    assert.equal(prompts.length, 4, `Expected 4 prompts, got ${prompts.length}`);
    console.log(`[PASS] capabilities -> ${tools.length} tools, ${resources.length} resources, ${prompts.length} prompts`);

    // 3. Project Diagnose X-Ray
    const diagCall = await send("tools/call", { name: "godot_project_diagnose", arguments: { project_path: fixtureProj } });
    const diag = JSON.parse(diagCall.result.content[0].text);
    assert.equal(diag.ok, true);
    assert.equal(diag.health_score, 100);
    assert.equal(diag.summary.scripts_scanned, 1);
    console.log(`[PASS] godot_project_diagnose -> health_score=${diag.health_score}`);

    // 4. GDScript Static Outline
    const outlineCall = await send("tools/call", {
      name: "godot_editor_script",
      arguments: { action: "outline", path: "res://scripts/hero.gd", project_path: fixtureProj },
    });
    const outline = JSON.parse(outlineCall.result.content[0].text);
    assert.equal(outline.ok, true);
    assert.equal(outline.class_name, "HeroController");
    assert.equal(outline.extends, "CharacterBody2D");
    assert.equal(outline.signals.length, 1);
    assert.equal(outline.exports.length, 1);
    assert.equal(outline.functions.length, 1);
    console.log(`[PASS] godot_editor_script(outline) -> ${outline.class_name} extends ${outline.extends}`);

    // 5. Self-Compacting Memory Brain (reject corrupt + fuzzy-merge duplicates + compact recall)
    const badRec = await send("tools/call", {
      name: "godot_memory_record",
      arguments: { category: "mistake", title: "undefined", rule_or_solution: "test" },
    });
    assert.equal(badRec.result.isError, true, "Expected corrupt 'undefined' memory entry to be rejected");

    await send("tools/call", {
      name: "godot_memory_record",
      arguments: {
        category: "godot_quirk",
        title: "PopupPanel wrap_controls overflows off-screen on first click from toolbar",
        rule_or_solution: "Set wrap_controls=false and clamp to screen_get_usable_rect.",
        tags: ["popuppanel", "toolbar", "ui"],
        severity: "high",
      },
    });
    const dupRec = await send("tools/call", {
      name: "godot_memory_record",
      arguments: {
        category: "godot_quirk",
        title: "Godot 4 PopupPanel first-click overflow in toolbar requires wrap_controls=false",
        rule_or_solution: "Always disable wrap_controls and clamp rect on first click.",
        tags: ["popuppanel", "toolbar", "hidpi"],
        severity: "high",
      },
    });
    const dupJson = JSON.parse(dupRec.result.content[0].text);
    assert.equal(dupJson.total_stored, 1, `Expected fuzzy duplicate to merge into 1 entry, got ${dupJson.total_stored}`);

    const recallCall = await send("tools/call", {
      name: "godot_memory_recall",
      arguments: { query: "popuppanel", compact: true },
    });
    const recallJson = JSON.parse(recallCall.result.content[0].text);
    assert.equal(recallJson.ok, true);
    assert.equal(recallJson.compact_mode, true);
    assert.equal(recallJson.returned, 1);
    assert.equal("created_at" in recallJson.entries[0], false, "Compact recall should omit verbose timestamp fields");
    console.log("[PASS] Self-compacting memory brain (corrupt rejection, fuzzy dedup, compact recall)");

    // 6. Snapshot resource
    const snapRes = await send("resources/read", { uri: "godot://project/snapshot" });
    const snap = JSON.parse(snapRes.result.contents[0].text);
    assert.equal(snap.server_version, PKG.version);
    assert.equal(snap.critical_knowledge_rules.length, 1);
    console.log("[PASS] godot://project/snapshot resource");
  } finally {
    proc.kill();
  }
}

checkRepoHygiene();
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "godot-antigravity-mcp-test-"));
try {
  const fixture = createFixtureProject(tmpRoot);
  await runMcpStdioTests(tmpRoot, fixture);
  console.log("\nALL TESTS PASSED!");
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}
