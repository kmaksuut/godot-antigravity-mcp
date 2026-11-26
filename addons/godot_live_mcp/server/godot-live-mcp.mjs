#!/usr/bin/env node
/**
 * Godot Live MCP Server v3.0.0 (Zero external dependencies, Node.js 18+)
 * - Persistent bidirectional WebSocket JSON-RPC 2.0 client (with automatic HTTP legacy fallback)
 * - Real-time Editor & Runtime push event cache + wait_for event subscriptions
 * - Full MCP Tools (39 tools), Resources, Prompts, and native Image content blocks
 * - Cross-platform Windows / macOS / Linux Godot binary & log auto-detection
 * - Local cross-project personal knowledge base, project profiles & reusable templates
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import net from "node:net";
import crypto from "node:crypto";
import readline from "node:readline";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const SERVER_VERSION = "3.0.0";
const SERVER_NAME = process.env.GODOT_MCP_SERVER_NAME || "godot-live-mcp";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, "..");

function resolveBundledAddonDir() {
  const candidates = [
    path.resolve(__dirname, ".."),
    path.join(PLUGIN_ROOT, "addons", "godot_live_mcp"),
  ];
  return candidates.find((p) => fs.existsSync(path.join(p, "plugin.cfg"))) || candidates[0];
}

const BUNDLED_ADDON_DIR = resolveBundledAddonDir();
const DEFAULT_ADDON_FOLDER_NAME = "godot_live_mcp";

const BRIDGE_HOST = process.env.GODOT_BRIDGE_HOST || "127.0.0.1";
const BRIDGE_WS_PORT = Number.parseInt(process.env.GODOT_BRIDGE_WS_PORT || "6572", 10) || 6572;
const BRIDGE_HTTP_PORT = Number.parseInt(process.env.GODOT_BRIDGE_PORT || "6571", 10) || 6571;
const BRIDGE_TOKEN = (process.env.GODOT_BRIDGE_TOKEN || "").trim();
const BRIDGE_TIMEOUT_MS = Number.parseInt(process.env.GODOT_BRIDGE_TIMEOUT_MS || "12000", 10) || 12000;

function getDefaultMemoryDir() {
  if (process.env.GODOT_MEMORY_DIR) return process.env.GODOT_MEMORY_DIR;
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    return path.join(localAppData, "godot-live-mcp");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "godot-live-mcp");
  }
  const xdg = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
  return path.join(xdg, "godot-live-mcp");
}

const DEFAULT_MEMORY_DIR = getDefaultMemoryDir();

// ============================================================================
// Pure-Node Zero-Dependency Minimal RFC 6455 WebSocket Client (Node 18/20 fallback)
// Uses globalThis.WebSocket automatically on Node 22+
// ============================================================================

class MinimalWebSocketClient {
  constructor(url) {
    this.url = new URL(url);
    this.readyState = 0; // 0=CONNECTING, 1=OPEN, 2=CLOSING, 3=CLOSED
    this.onopen = null;
    this.onmessage = null;
    this.onclose = null;
    this.onerror = null;
    this._buffer = Buffer.alloc(0);
    this._handshakeDone = false;
    this._fragBuffers = [];
    this._socket = net.createConnection({
      host: this.url.hostname,
      port: Number(this.url.port) || 80,
    });
    this._socket.setNoDelay(true);
    this._key = crypto.randomBytes(16).toString("base64");

    this._socket.on("connect", () => {
      const reqPath = `${this.url.pathname || "/"}${this.url.search || ""}`;
      const req = [
        `GET ${reqPath} HTTP/1.1`,
        `Host: ${this.url.host}`,
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Key: ${this._key}`,
        "Sec-WebSocket-Version: 13",
        "",
        "",
      ].join("\r\n");
      this._socket.write(req);
    });

    this._socket.on("data", (chunk) => this._onData(chunk));
    this._socket.on("error", (err) => {
      if (this.onerror) this.onerror(err);
    });
    this._socket.on("close", () => {
      if (this.readyState !== 3) {
        this.readyState = 3;
        if (this.onclose) this.onclose({ code: 1006, reason: "" });
      }
    });
  }

  _onData(chunk) {
    this._buffer = Buffer.concat([this._buffer, chunk]);
    if (!this._handshakeDone) {
      const sep = this._buffer.indexOf("\r\n\r\n");
      if (sep === -1) return;
      const head = this._buffer.subarray(0, sep).toString("utf8");
      this._buffer = this._buffer.subarray(sep + 4);
      if (!head.startsWith("HTTP/1.1 101")) {
        this.close();
        return;
      }
      this._handshakeDone = true;
      this.readyState = 1;
      if (this.onopen) this.onopen({});
    }
    this._drainFrames();
  }

  _drainFrames() {
    while (this._buffer.length >= 2) {
      const b0 = this._buffer[0];
      const b1 = this._buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;

      if (len === 126) {
        if (this._buffer.length < 4) return;
        len = this._buffer.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this._buffer.length < 10) return;
        len = Number(this._buffer.readBigUInt64BE(2));
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      if (this._buffer.length < offset + maskLen + len) return;

      let payload = this._buffer.subarray(offset + maskLen, offset + maskLen + len);
      if (masked) {
        const mask = this._buffer.subarray(offset, offset + 4);
        payload = Buffer.from(payload);
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      }
      this._buffer = this._buffer.subarray(offset + maskLen + len);

      if (opcode === 0x8) {
        this.close();
        return;
      } else if (opcode === 0x9) {
        this._writeFrame(0xA, payload); // Pong
      } else if (opcode === 0x1 || opcode === 0x2 || opcode === 0x0) {
        this._fragBuffers.push(payload);
        if (fin) {
          const full = Buffer.concat(this._fragBuffers);
          this._fragBuffers = [];
          if (this.onmessage) this.onmessage({ data: full.toString("utf8") });
        }
      }
    }
  }

  _writeFrame(opcode, payloadBuf) {
    if (this.readyState !== 1) return;
    const len = payloadBuf.length;
    const mask = crypto.randomBytes(4);
    let header;
    if (len < 126) {
      header = Buffer.alloc(6);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | len;
      mask.copy(header, 2);
    } else if (len < 65536) {
      header = Buffer.alloc(8);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 126;
      header.writeUInt16BE(len, 2);
      mask.copy(header, 4);
    } else {
      header = Buffer.alloc(14);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 127;
      header.writeBigUInt64BE(BigInt(len), 2);
      mask.copy(header, 10);
    }
    const masked = Buffer.allocUnsafe(len);
    for (let i = 0; i < len; i++) masked[i] = payloadBuf[i] ^ mask[i & 3];
    this._socket.write(Buffer.concat([header, masked]));
  }

  send(text) {
    this._writeFrame(0x1, Buffer.from(String(text), "utf8"));
  }

  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    try {
      this._socket.destroy();
    } catch {}
    if (this.onclose) this.onclose({ code: 1000, reason: "" });
  }
}

function createWebSocket(url) {
  if (typeof globalThis.WebSocket === "function") {
    return new globalThis.WebSocket(url);
  }
  return new MinimalWebSocketClient(url);
}

// ============================================================================
// Persistent Bidirectional WebSocket Bridge Client + Live State Cache
// ============================================================================

class GodotBridgeClient {
  constructor() {
    this.ws = null;
    this.connected = false;
    this.connecting = false;
    this.stopped = false;
    this.reconnectDelayMs = 600;
    this.reconnectTimer = null;
    this.pingTimer = null;
    this.nextRpcId = 1;
    this.pending = new Map(); // id -> { resolve, timer }
    this.lastRttMs = 0;
    this.bridgeVersion = null;
    this.liveState = {
      connected_ws: false,
      last_event_seq: 0,
      health: null,
      selected_nodes: [],
      current_scene: "",
      open_scenes: [],
      is_playing: false,
      runtime_active: false,
      custom_tools: [],
      last_user_note: null,
      updated_at: null,
    };
    this.eventBuffer = [];
    this.maxEvents = 250;
    this.eventWaiters = []; // { pattern, resolve, timer }
    this.onNotification = null;
  }

  start() {
    this.stopped = false;
    this._connect();
  }

  stop() {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.connected = false;
  }

  _scheduleReconnect() {
    if (this.stopped || this.reconnectTimer) return;
    const delay = this.reconnectDelayMs;
    this.reconnectDelayMs = Math.min(5000, Math.round(this.reconnectDelayMs * 1.5));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this._connect();
    }, delay);
    if (typeof this.reconnectTimer.unref === "function") {
      this.reconnectTimer.unref();
    }
  }

  _connect() {
    if (this.stopped || this.connected || this.connecting) return;
    this.connecting = true;
    const tokQuery = BRIDGE_TOKEN ? `?token=${encodeURIComponent(BRIDGE_TOKEN)}` : "";
    const url = `ws://${BRIDGE_HOST}:${BRIDGE_WS_PORT}/${tokQuery}`;

    let ws;
    try {
      ws = createWebSocket(url);
    } catch {
      this.connecting = false;
      this._scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      this.connecting = false;
      this.connected = true;
      this.reconnectDelayMs = 600;
      this.liveState.connected_ws = true;
      this.liveState.updated_at = new Date().toISOString();

      this.rpc("bridge.hello", {
        client: SERVER_NAME,
        pid: process.pid,
        version: SERVER_VERSION,
        token: BRIDGE_TOKEN,
      }, 4000).then((res) => {
        if (res && res.reachable && res.data && res.data.ok) {
          this._applyHealthSnapshot(res.data);
        }
      }).catch(() => {});

      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => this._sendPing(), 5000);
      if (typeof this.pingTimer.unref === "function") this.pingTimer.unref();
    };

    ws.onmessage = (ev) => {
      const text = typeof ev.data === "string" ? ev.data : String(ev.data || "");
      this._handleIncoming(text);
    };

    ws.onerror = () => {
      // Handled by onclose
    };

    ws.onclose = () => {
      this.connecting = false;
      this.connected = false;
      this.liveState.connected_ws = false;
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      for (const [, p] of this.pending) {
        clearTimeout(p.timer);
        p.resolve({ reachable: false, error: "WebSocket disconnected" });
      }
      this.pending.clear();
      this._scheduleReconnect();
    };
  }

  _sendPing() {
    if (!this.connected) return;
    const t0 = performance.now();
    this.rpc("bridge.ping", { client_ts_ms: t0, last_rtt_ms: this.lastRttMs }, 3000)
      .then((res) => {
        if (res && res.reachable && res.data && res.data.pong) {
          this.lastRttMs = Math.round((performance.now() - t0) * 100) / 100;
        }
      })
      .catch(() => {});
  }

  _applyHealthSnapshot(h) {
    if (!h || typeof h !== "object") return;
    this.bridgeVersion = h.bridge_version || this.bridgeVersion;
    this.liveState.health = h;
    if (typeof h.current_scene === "string") this.liveState.current_scene = h.current_scene;
    if (Array.isArray(h.open_scenes)) this.liveState.open_scenes = h.open_scenes;
    if (Array.isArray(h.selected_nodes)) this.liveState.selected_nodes = h.selected_nodes;
    if (typeof h.is_playing === "boolean") this.liveState.is_playing = h.is_playing;
    if (typeof h.runtime_active === "boolean") this.liveState.runtime_active = h.runtime_active;
    if (Array.isArray(h.custom_tools)) this.liveState.custom_tools = h.custom_tools;
    this.liveState.updated_at = new Date().toISOString();
  }

  _handleIncoming(text) {
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }

    // Response to an RPC request
    if (msg.id !== undefined && msg.id !== null && this.pending.has(msg.id)) {
      const p = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) {
        p.resolve({
          reachable: true,
          transport: "ws",
          statusCode: 400,
          data: msg.error.data || { ok: false, error: msg.error.message || "RPC error" },
        });
      } else {
        p.resolve({
          reachable: true,
          transport: "ws",
          statusCode: 200,
          data: msg.result,
        });
      }
      return;
    }

    // Unsolicited Push Notification from Godot!
    if (typeof msg.method === "string" && msg.method.startsWith("event.")) {
      const evName = msg.method.slice(6);
      const record = msg.params || {};
      this._recordPushEvent(evName, record);
    }
  }

  _recordPushEvent(evName, record) {
    const seq = typeof record.seq === "number" ? record.seq : this.liveState.last_event_seq + 1;
    this.liveState.last_event_seq = Math.max(this.liveState.last_event_seq, seq);
    this.liveState.updated_at = new Date().toISOString();

    const data = record.data || record;
    if (evName === "bridge.welcome" && data.health) {
      this._applyHealthSnapshot(data.health);
    } else if (evName === "editor.scene_changed") {
      this.liveState.current_scene = data.scene_path || "";
      if (Array.isArray(data.open_scenes)) this.liveState.open_scenes = data.open_scenes;
      if (Array.isArray(data.selected_nodes)) this.liveState.selected_nodes = data.selected_nodes;
    } else if (evName === "editor.selection_changed") {
      if (Array.isArray(data.selected_nodes)) this.liveState.selected_nodes = data.selected_nodes;
    } else if (evName === "editor.play_state_changed") {
      this.liveState.is_playing = Boolean(data.is_playing);
    } else if (evName === "debugger.session_started" || evName === "runtime.ready") {
      this.liveState.runtime_active = true;
    } else if (evName === "debugger.session_stopped") {
      this.liveState.runtime_active = false;
    } else if (evName === "bridge.custom_tools_changed" && Array.isArray(data.tools)) {
      this.liveState.custom_tools = data.tools;
    } else if (evName === "user.context_push") {
      this.liveState.last_user_note = {
        note: data.note || "",
        received_at: new Date().toISOString(),
        selected_nodes: data.selected_nodes || [],
      };
      if (data.health) this._applyHealthSnapshot(data.health);
    }

    const entry = {
      seq,
      event: evName,
      received_at: new Date().toISOString(),
      data,
    };
    this.eventBuffer.push(entry);
    while (this.eventBuffer.length > this.maxEvents) this.eventBuffer.shift();

    // Wake any awaiters waiting for this event
    for (let i = this.eventWaiters.length - 1; i >= 0; i--) {
      const w = this.eventWaiters[i];
      if (!w.pattern || evName === w.pattern || evName.includes(w.pattern)) {
        clearTimeout(w.timer);
        this.eventWaiters.splice(i, 1);
        w.resolve({ matched: true, event: entry });
      }
    }

    // Forward MCP resource update notifications
    if (this.onNotification) {
      this.onNotification(evName, entry);
    }
  }

  waitForEvent(pattern = "", timeoutMs = 15000) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const idx = this.eventWaiters.findIndex((w) => w.timer === timer);
        if (idx !== -1) this.eventWaiters.splice(idx, 1);
        resolve({ matched: false, timed_out: true, pattern });
      }, Math.max(200, Math.min(60000, timeoutMs)));
      this.eventWaiters.push({ pattern, resolve, timer });
    });
  }

  getEvents(sinceSeq = 0, filter = "", limit = 50) {
    let list = this.eventBuffer.filter((e) => e.seq > sinceSeq);
    if (filter) list = list.filter((e) => e.event.includes(filter));
    return list.slice(-Math.max(1, Math.min(200, limit)));
  }

  async ensureConnected(waitMs = 450) {
    if (this.connected) return true;
    this._connect();
    const deadline = Date.now() + waitMs;
    while (!this.connected && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 30));
    }
    return this.connected;
  }

  rpc(method, params = {}, timeoutMs = BRIDGE_TIMEOUT_MS) {
    return new Promise((resolve) => {
      if (!this.connected || !this.ws || this.ws.readyState !== 1) {
        resolve({ reachable: false, error: "WebSocket not connected" });
        return;
      }
      const id = this.nextRpcId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ reachable: false, error: `WebSocket RPC timeout after ${timeoutMs}ms for ${method}` });
      }, timeoutMs);

      this.pending.set(id, { resolve, timer });
      try {
        this.ws.send(JSON.stringify({ jsonrpc: "2.0", id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        resolve({ reachable: false, error: err.message });
      }
    });
  }
}

const bridgeClient = new GodotBridgeClient();

function httpFallbackRequest(httpMethod, route, body = null, timeoutMs = BRIDGE_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const payload = body === null ? null : Buffer.from(JSON.stringify(body), "utf8");
    const headers = {
      "X-MCP-Client": SERVER_NAME,
      "X-MCP-Pid": String(process.pid),
    };
    if (BRIDGE_TOKEN) headers["X-Bridge-Token"] = BRIDGE_TOKEN;
    if (payload) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = payload.length;
    }
    const req = http.request(
      {
        hostname: BRIDGE_HOST,
        port: BRIDGE_HTTP_PORT,
        path: route,
        method: httpMethod,
        timeout: timeoutMs,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let parsed;
          try {
            parsed = JSON.parse(text);
          } catch {
            parsed = { raw: text };
          }
          resolve({
            reachable: true,
            transport: "http-fallback",
            statusCode: res.statusCode || 200,
            data: parsed,
          });
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error(`HTTP timeout after ${timeoutMs}ms`)));
    req.on("error", (err) => {
      resolve({
        reachable: false,
        error: err.message,
        hint: `Godot Editor bridge is not reachable on ws://${BRIDGE_HOST}:${BRIDGE_WS_PORT} (or http://${BRIDGE_HOST}:${BRIDGE_HTTP_PORT}). Open your Godot 4 project, enable Godot Live MCP in Project Settings -> Plugins, and check the toolbar status pill.`,
      });
    });
    if (payload) req.write(payload);
    req.end();
  });
}

async function bridgeCall(rpcMethod, params = {}, legacyHttp = null, timeoutMs = BRIDGE_TIMEOUT_MS) {
  const wsReady = await bridgeClient.ensureConnected(400);
  if (wsReady) {
    const res = await bridgeClient.rpc(rpcMethod, params, timeoutMs);
    if (res.reachable) return res;
  }
  if (legacyHttp) {
    const [httpMethod, route] = legacyHttp;
    return await httpFallbackRequest(httpMethod, route, httpMethod === "GET" ? null : params, timeoutMs);
  }
  return {
    reachable: false,
    error: `WebSocket bridge not connected at ws://${BRIDGE_HOST}:${BRIDGE_WS_PORT}`,
    hint: "Open Godot 4 Editor with Godot Live MCP v3.0 enabled.",
  };
}

// ============================================================================
// Cross-Platform Godot Binary, UserData & Personal Memory Helpers
// ============================================================================

function getGodotUserDataRoot() {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(appData, "Godot");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "Godot");
  }
  const xdg = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
  return path.join(xdg, "godot");
}

function execAsync(command, args, timeoutMs = 15000) {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;

    let child;
    try {
      child = spawn(command, args, { windowsHide: true });
    } catch (err) {
      resolve({ status: -1, signal: null, timedOut: false, stdout: "", stderr: err.message });
      return;
    }

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill("SIGKILL");
      } catch {}
    }, timeoutMs);

    child.stdout?.on("data", (d) => { stdout += d.toString("utf8"); });
    child.stderr?.on("data", (d) => { stderr += d.toString("utf8"); });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ status: -1, signal: null, timedOut, stdout, stderr: stderr || err.message });
    });
    child.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ status: code, signal, timedOut, stdout, stderr });
    });
  });
}

function scanDirectoryForGodot(dirPath) {
  if (!dirPath || !fs.existsSync(dirPath)) return [];
  const found = [];
  try {
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const full = path.join(dirPath, entry.name);
      if (entry.isFile() && /^godot.*\.(exe|appimage|bin)$/i.test(entry.name)) {
        found.push(full);
      } else if (entry.isDirectory() && /godot/i.test(entry.name)) {
        for (const sub of fs.readdirSync(full, { withFileTypes: true })) {
          if (sub.isFile() && /^godot.*\.exe$/i.test(sub.name)) {
            found.push(path.join(full, sub.name));
          }
        }
      }
    }
  } catch {}
  return found;
}

async function resolveGodotExecutables() {
  let consoleBin = process.env.GODOT_PATH && fs.existsSync(process.env.GODOT_PATH) ? process.env.GODOT_PATH : null;
  let guiBin = process.env.GODOT_GUI_PATH && fs.existsSync(process.env.GODOT_GUI_PATH) ? process.env.GODOT_GUI_PATH : null;

  if (!consoleBin || !guiBin) {
    for (const cmd of ["godot4", "godot", "godot-mono"]) {
      const res = await execAsync(cmd, ["--version"], 3000);
      if (res.status === 0) {
        if (!consoleBin) consoleBin = cmd;
        if (!guiBin) guiBin = cmd;
        break;
      }
    }
  }

  if (!consoleBin || !guiBin) {
    const candidates = [];
    if (process.platform === "win32") {
      candidates.push(
        ...scanDirectoryForGodot(path.join(os.homedir(), "Desktop")),
        ...scanDirectoryForGodot("C:\\Godot"),
        ...scanDirectoryForGodot("C:\\Program Files\\Godot"),
        ...scanDirectoryForGodot(path.join(os.homedir(), "scoop", "shims"))
      );
    } else if (process.platform === "darwin") {
      for (const p of [
        "/Applications/Godot.app/Contents/MacOS/Godot",
        "/Applications/Godot_mono.app/Contents/MacOS/Godot",
        path.join(os.homedir(), "Applications", "Godot.app", "Contents", "MacOS", "Godot"),
        "/opt/homebrew/bin/godot",
      ]) {
        if (fs.existsSync(p)) candidates.push(p);
      }
    } else {
      for (const p of ["/usr/bin/godot4", "/usr/bin/godot", "/usr/local/bin/godot", path.join(os.homedir(), ".local", "bin", "godot")]) {
        if (fs.existsSync(p)) candidates.push(p);
      }
    }

    if (!consoleBin) {
      consoleBin = candidates.find((p) => /_console\.exe$/i.test(p)) || candidates[0] || null;
    }
    if (!guiBin) {
      guiBin = candidates.find((p) => !/_console\.exe$/i.test(p)) || consoleBin;
    }
  }

  if (!guiBin && consoleBin) {
    const derived = consoleBin.replace(/_console\.exe$/i, ".exe");
    guiBin = fs.existsSync(derived) ? derived : consoleBin;
  }

  return { consoleBin, guiBin };
}

function getKnownGodotProjects() {
  const cfgPath = path.join(getGodotUserDataRoot(), "projects.cfg");
  if (!fs.existsSync(cfgPath)) return [];
  const text = fs.readFileSync(cfgPath, "utf8");
  const projects = [];
  for (const line of text.split(/\r?\n/)) {
    const match = line.trim().match(/^\[(.+)\]$/);
    if (match) {
      const projPath = match[1];
      projects.push({
        path: projPath,
        exists: fs.existsSync(projPath),
        has_project_godot: fs.existsSync(path.join(projPath, "project.godot")),
        has_bridge_addon: fs.existsSync(path.join(projPath, "addons", "godot_live_mcp", "plugin.cfg")),
      });
    }
  }
  return projects;
}

function parseGodotDiagnostics(stdout, stderr) {
  const combined = `${stdout || ""}\n${stderr || ""}`;
  const errors = [];
  const warnings = [];
  for (const rawLine of combined.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^(ERROR:|SCRIPT ERROR:|Parse Error:|Failed to )/i.test(line) || /\bERROR:\b/.test(line)) {
      errors.push(line);
    } else if (/^WARNING:/i.test(line) || /\bWARNING:\b/.test(line)) {
      warnings.push(line);
    }
  }
  return { errors, warnings };
}

function parseProjectNameFromGodotFile(projectPath) {
  const pFile = path.join(projectPath, "project.godot");
  if (!fs.existsSync(pFile)) return null;
  const text = fs.readFileSync(pFile, "utf8");
  const m = text.match(/config\/name="([^"]+)"/);
  return m ? m[1] : null;
}

function getMemoryPaths() {
  const root = path.resolve(DEFAULT_MEMORY_DIR);
  return {
    root,
    templatesDir: path.join(root, "templates"),
    screenshotsDir: path.join(root, "screenshots"),
    kbJsonPath: path.join(root, "knowledge_base.json"),
    kbMdPath: path.join(root, "KNOWLEDGE_BASE.md"),
    registryPath: path.join(root, "project_registry.json"),
  };
}

function ensureMemoryDirs() {
  const p = getMemoryPaths();
  fs.mkdirSync(p.root, { recursive: true });
  fs.mkdirSync(p.templatesDir, { recursive: true });
  fs.mkdirSync(p.screenshotsDir, { recursive: true });
  return p;
}

function readJsonFile(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJsonFile(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

function renderKnowledgeBaseMarkdown(entries) {
  const labels = {
    mistake: "Mistakes to Avoid",
    godot_quirk: "Godot 4.x Quirks & Engine Notes",
    pattern: "Reusable Patterns & Solutions",
    preference: "User Preferences",
    project_insight: "Cross-Project Insights",
  };
  const lines = [
    "# Godot Live MCP Personal Knowledge Base",
    "",
    `> Automatically maintained locally. Total entries: **${entries.length}**`,
    "",
  ];
  const grouped = new Map();
  for (const e of entries) {
    const cat = e.category || "pattern";
    if (!grouped.has(cat)) grouped.set(cat, []);
    grouped.get(cat).push(e);
  }
  for (const [cat, label] of Object.entries(labels)) {
    const list = grouped.get(cat) || [];
    if (!list.length) continue;
    lines.push(`## ${label}`, "");
    for (const e of list) {
      const tags = Array.isArray(e.tags) && e.tags.length ? ` \`[${e.tags.join(", ")}]\`` : "";
      const proj = e.project ? ` *(Project: ${e.project})*` : "";
      const sev = e.severity ? ` **[${String(e.severity).toUpperCase()}]**` : "";
      lines.push(`### ${e.title}${sev}${tags}${proj}`);
      lines.push(`- **ID:** \`${e.id}\` | **Recalls:** ${e.recall_count || 0} | **Updated:** ${e.updated_at}`);
      if (e.context) lines.push(`- **Context:** ${e.context}`);
      if (e.rule_or_solution) lines.push(`- **Rule / Solution:** ${e.rule_or_solution}`);
      if (e.code_example) lines.push("", "```gdscript", e.code_example.trim(), "```");
      lines.push("");
    }
  }
  return lines.join("\n");
}

function loadKnowledgeBase() {
  const { kbJsonPath } = ensureMemoryDirs();
  const data = readJsonFile(kbJsonPath, { version: 1, entries: [] });
  if (!Array.isArray(data.entries)) data.entries = [];
  return data;
}

function saveKnowledgeBase(data) {
  const { kbJsonPath, kbMdPath } = ensureMemoryDirs();
  writeJsonFile(kbJsonPath, data);
  fs.writeFileSync(kbMdPath, renderKnowledgeBaseMarkdown(data.entries), "utf8");
}

function loadProjectRegistry() {
  const { registryPath } = ensureMemoryDirs();
  const data = readJsonFile(registryPath, { version: 1, projects: {} });
  if (!data.projects || typeof data.projects !== "object") data.projects = {};
  return data;
}

function saveProjectRegistry(data) {
  const { registryPath } = ensureMemoryDirs();
  writeJsonFile(registryPath, data);
}

function enableAddonInProjectGodot(projectPath, folderName = DEFAULT_ADDON_FOLDER_NAME) {
  const projectFile = path.join(projectPath, "project.godot");
  if (!fs.existsSync(projectFile)) throw new Error(`project.godot not found in ${projectPath}`);
  const cfgResPath = `res://addons/${folderName}/plugin.cfg`;
  const pluginEntry = `"${cfgResPath}"`;
  const raw = fs.readFileSync(projectFile, "utf8");
  const lines = raw.split(/\r?\n/);

  let sectionIdx = lines.findIndex((l) => l.trim() === "[editor_plugins]");
  if (sectionIdx === -1) {
    fs.writeFileSync(projectFile, `${raw.trimEnd()}\n\n[editor_plugins]\n\nenabled=PackedStringArray(${pluginEntry})\n`, "utf8");
    return;
  }

  let nextSectionIdx = lines.length;
  for (let i = sectionIdx + 1; i < lines.length; i++) {
    if (/^\[.+\]$/.test(lines[i].trim())) { nextSectionIdx = i; break; }
  }
  let enabledLineIdx = -1;
  for (let i = sectionIdx + 1; i < nextSectionIdx; i++) {
    if (lines[i].trim().startsWith("enabled=")) { enabledLineIdx = i; break; }
  }

  if (enabledLineIdx === -1) {
    lines.splice(sectionIdx + 1, 0, `enabled=PackedStringArray(${pluginEntry})`);
  } else if (!lines[enabledLineIdx].includes(cfgResPath)) {
    const m = lines[enabledLineIdx].match(/^enabled=PackedStringArray\((.*)\)$/);
    if (m) {
      const inner = m[1].trim();
      lines[enabledLineIdx] = inner
        ? `enabled=PackedStringArray(${inner}, ${pluginEntry})`
        : `enabled=PackedStringArray(${pluginEntry})`;
    } else {
      lines[enabledLineIdx] = `enabled=PackedStringArray(${pluginEntry})`;
    }
  }
  fs.writeFileSync(projectFile, lines.join("\n"), "utf8");
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name.endsWith(".uid")) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDirRecursive(srcPath, destPath);
    else fs.copyFileSync(srcPath, destPath);
  }
}

function listProjectFilesRecursive(rootDir, currentDir = rootDir, results = [], allowedSet = null) {
  const defaultExts = new Set([
    ".tscn", ".scn", ".gd", ".tres", ".res", ".gdshader", ".cfg", ".json",
    ".godot", ".png", ".svg", ".webp", ".wav", ".ogg", ".mp3", ".glb", ".gltf", ".ttf", ".otf",
  ]);
  const exts = allowedSet || defaultExts;
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    if (entry.name === ".godot" || entry.name === ".git" || entry.name === "node_modules") continue;
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      listProjectFilesRecursive(rootDir, fullPath, results, exts);
    } else {
      const ext = path.extname(entry.name).toLowerCase();
      if (exts.has(ext) || (!allowedSet && entry.name === "project.godot")) {
        const rel = path.relative(rootDir, fullPath).replace(/\\/g, "/");
        results.push(`res://${rel}`);
      }
    }
  }
  return results;
}

// ============================================================================
// MCP Tool Definitions (39 Tools)
// ============================================================================

const TOOLS = [
  // --- Core & CLI ---
  {
    name: "godot_status",
    description: "Check Godot 4 binaries, live WebSocket bridge status & latency, cached live Editor state, known projects, and personal memory stats.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "godot_create_project",
    description: "Create a new Godot 4 project with project.godot, optional main.tscn, and optional v3.0 WebSocket Bridge addon.",
    inputSchema: {
      type: "object",
      properties: {
        project_path: { type: "string" },
        project_name: { type: "string" },
        create_main_scene: { type: "boolean" },
        root_type: { type: "string" },
        install_addon: { type: "boolean" },
      },
      required: ["project_path", "project_name"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_install_editor_addon",
    description: "Install or upgrade the bundled v3.0 WebSocket Bridge EditorPlugin into a Godot 4 project and enable it in project.godot.",
    inputSchema: {
      type: "object",
      properties: { project_path: { type: "string" } },
      required: ["project_path"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_list_project_files",
    description: "Recursively list project files as res:// paths with optional subdir or extension filters.",
    inputSchema: {
      type: "object",
      properties: {
        project_path: { type: "string" },
        subdir: { type: "string" },
        extensions: { type: "array", items: { type: "string" } },
      },
      required: ["project_path"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_launch_editor",
    description: "Launch the Godot 4 GUI Editor detached for a project.",
    inputSchema: {
      type: "object",
      properties: { project_path: { type: "string" } },
      required: ["project_path"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_run_project",
    description: "Run a Godot 4 project or scene asynchronously via CLI and return stdout, stderr, exit code, and parsed errors/warnings.",
    inputSchema: {
      type: "object",
      properties: {
        project_path: { type: "string" },
        scene: { type: "string" },
        headless: { type: "boolean" },
        timeout_seconds: { type: "number" },
      },
      required: ["project_path"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_validate_script",
    description: "Validate a GDScript file asynchronously via Godot --headless --check-only --script and return parsed errors/warnings.",
    inputSchema: {
      type: "object",
      properties: {
        project_path: { type: "string" },
        script_path: { type: "string" },
      },
      required: ["project_path", "script_path"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_read_logs",
    description: "Read the latest godot.log from Godot's OS-appropriate user data directory with parsed errors and warnings.",
    inputSchema: {
      type: "object",
      properties: {
        project_path: { type: "string" },
        project_name: { type: "string" },
        tail_lines: { type: "number" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "godot_export_project",
    description: "List export presets or run Godot --headless --export-debug / --export-release asynchronously.",
    inputSchema: {
      type: "object",
      properties: {
        project_path: { type: "string" },
        action: { type: "string", enum: ["list_presets", "export_debug", "export_release"] },
        preset: { type: "string" },
        output_path: { type: "string" },
      },
      required: ["project_path", "action"],
      additionalProperties: false,
    },
  },

  // --- Real-Time Push Events & Live Editor Bridge ---
  {
    name: "godot_editor_events",
    description: "Access instant real-time WebSocket push events & cached Editor state (scene/selection/save/script/debugger/user-note events) or await a future event with wait_for.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "live_state", "wait_for"] },
        since_seq: { type: "number", description: "Return events with seq > since_seq." },
        filter: { type: "string", description: "Substring filter like 'selection', 'scene_saved', 'debugger', 'user.context_push'." },
        limit: { type: "number" },
        timeout_ms: { type: "number", description: "Timeout in ms when action is 'wait_for' (default 15000)." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_get_scene_tree",
    description: "Get the live scene tree from Godot Editor with optional root_path, max_depth, and max_nodes limits.",
    inputSchema: {
      type: "object",
      properties: {
        root_path: { type: "string" },
        max_depth: { type: "number" },
        max_nodes: { type: "number" },
        include_connections: { type: "boolean" },
        include_properties: { type: "boolean" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_inspect_node",
    description: "Inspect all editor/storage properties, groups, outgoing signals, available signals, and script on a node.",
    inputSchema: {
      type: "object",
      properties: { node_path: { type: "string" } },
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_find_nodes",
    description: "Search the open scene for nodes matching name substring, class type, group, or script path.",
    inputSchema: {
      type: "object",
      properties: {
        name_contains: { type: "string" },
        type: { type: "string" },
        group: { type: "string" },
        script_contains: { type: "string" },
        limit: { type: "number" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_inspect_class",
    description: "Inspect any Godot class via live ClassDB (parent class, properties, methods, signals, constants).",
    inputSchema: {
      type: "object",
      properties: {
        class_name: { type: "string" },
        include_inherited: { type: "boolean" },
      },
      required: ["class_name"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_selection",
    description: "Get or set the currently selected nodes in the running Godot Editor.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["get", "set"] },
        paths: { type: "array", items: { type: "string" } },
      },
      required: ["action"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_scene_action",
    description: "Open, create, save (single/all/save_as), close, or reload scenes in the running Godot Editor.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["open", "create", "save", "close", "reload"] },
        path: { type: "string" },
        save_as: { type: "string" },
        root_type: { type: "string" },
        root_name: { type: "string" },
        all: { type: "boolean" },
      },
      required: ["action"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_add_node",
    description: "Add a node with Undo/Redo. Supports full Variant types & inline SubResources like {\"_resource_type\": \"BoxShape3D\", \"size\": [1,2,1]}.",
    inputSchema: {
      type: "object",
      properties: {
        parent_path: { type: "string" },
        type: { type: "string" },
        name: { type: "string" },
        script_path: { type: "string" },
        groups: { type: "array", items: { type: "string" } },
        properties: { type: "object" },
      },
      required: ["type"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_instantiate_scene",
    description: "Instantiate a PackedScene (.tscn) as a child node in the open scene (with Undo/Redo).",
    inputSchema: {
      type: "object",
      properties: {
        scene_path: { type: "string" },
        parent_path: { type: "string" },
        name: { type: "string" },
        groups: { type: "array", items: { type: "string" } },
        properties: { type: "object" },
      },
      required: ["scene_path"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_update_node",
    description: "Update properties (including SubResources & new script @exports), name, script, groups, or parent (reparent) with Undo/Redo.",
    inputSchema: {
      type: "object",
      properties: {
        node_path: { type: "string" },
        new_name: { type: "string" },
        new_parent_path: { type: "string" },
        script_path: { type: "string" },
        groups_add: { type: "array", items: { type: "string" } },
        groups_remove: { type: "array", items: { type: "string" } },
        properties: { type: "object" },
      },
      required: ["node_path"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_delete_node",
    description: "Delete a node from the open scene with full descendant-preserving Undo/Redo.",
    inputSchema: {
      type: "object",
      properties: { node_path: { type: "string" } },
      required: ["node_path"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_duplicate_node",
    description: "Duplicate an existing node (and its children) in the open scene with Undo/Redo.",
    inputSchema: {
      type: "object",
      properties: {
        node_path: { type: "string" },
        parent_path: { type: "string" },
        new_name: { type: "string" },
      },
      required: ["node_path"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_reorder_node",
    description: "Change a child node's sibling index with Undo/Redo.",
    inputSchema: {
      type: "object",
      properties: {
        node_path: { type: "string" },
        index: { type: "number" },
      },
      required: ["node_path", "index"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_batch",
    description: "Execute multiple node/signal operations atomically in a SINGLE WebSocket frame and a SINGLE Undo/Redo transaction.",
    inputSchema: {
      type: "object",
      properties: {
        label: { type: "string" },
        operations: {
          type: "array",
          items: { type: "object" },
          description: "Array of {op: 'node.add'|'node.instantiate'|'node.update'|'node.delete'|'node.duplicate'|'node.reorder'|'signal.connect'|'signal.disconnect', params: {...}}.",
        },
      },
      required: ["operations"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_signals",
    description: "Connect or disconnect persistent signals between nodes in the open scene (with Undo/Redo).",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["connect", "disconnect"] },
        source_path: { type: "string" },
        signal_name: { type: "string" },
        target_path: { type: "string" },
        method_name: { type: "string" },
      },
      required: ["action", "source_path", "signal_name", "target_path", "method_name"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_script",
    description: "Control Godot's ScriptEditor: open script at line/column, list open/unsaved scripts, save all, reload open files, or manage breakpoints.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["open", "list_open", "save_all", "reload_open", "breakpoints"] },
        path: { type: "string" },
        line: { type: "number" },
        column: { type: "number" },
        breakpoint_action: { type: "string", enum: ["list", "add", "remove"] },
      },
      required: ["action"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_resource",
    description: "Inspect/create/update .tres/.res resources, resolve ResourceUIDs, trigger reimport, or read/write live ShaderMaterial uniforms.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["inspect", "create", "update", "reimport", "uid", "shader_get", "shader_set"] },
        path: { type: "string" },
        uid: { type: "string" },
        type: { type: "string" },
        properties: { type: "object" },
        files: { type: "array", items: { type: "string" } },
        node_path: { type: "string" },
        material_path: { type: "string" },
        surface_index: { type: "number" },
        uniforms: { type: "object" },
      },
      required: ["action"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_tilemap",
    description: "Inspect or paint 2D TileMapLayer or 3D GridMap cells (with full Undo/Redo).",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["tilemap", "gridmap"] },
        node_path: { type: "string" },
        action: { type: "string", enum: ["info", "get_cells", "set_cells", "fill_rect", "erase_cells", "clear", "terrain_connect"] },
        cells: { type: "array", items: { type: "object" } },
        x: { type: "number" },
        y: { type: "number" },
        width: { type: "number" },
        height: { type: "number" },
        source_id: { type: "number" },
        atlas_x: { type: "number" },
        atlas_y: { type: "number" },
        alt: { type: "number" },
        terrain_set: { type: "number" },
        terrain: { type: "number" },
        limit: { type: "number" },
      },
      required: ["node_path", "action"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_animation",
    description: "Inspect, create, author tracks/keyframes, and preview/seek clips on an AnimationPlayer.",
    inputSchema: {
      type: "object",
      properties: {
        node_path: { type: "string" },
        action: { type: "string", enum: ["list", "inspect", "create", "add_track", "insert_key", "preview"] },
        animation_name: { type: "string" },
        library: { type: "string" },
        length: { type: "number" },
        step: { type: "number" },
        loop_mode: { type: "string" },
        track_type: { type: "string" },
        track_path: { type: "string" },
        track_index: { type: "number" },
        keys: { type: "array", items: { type: "object" } },
        time: { type: "number" },
        value: {},
        value_type: { type: "string" },
        transition: { type: "number" },
        mode: { type: "string", enum: ["play", "pause", "stop", "seek"] },
      },
      required: ["node_path", "action"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_project_config",
    description: "Manage ProjectSettings, Autoloads, InputMap (keyboard+modifiers+mouse+gamepad), AudioServer buses, Layer names, and EditorPlugins.",
    inputSchema: {
      type: "object",
      properties: {
        section: { type: "string", enum: ["settings", "autoload", "input_map", "audio_buses", "layers", "plugins"] },
        action: { type: "string" },
        key: { type: "string" },
        value: {},
        name: { type: "string" },
        path: { type: "string" },
        action_name: { type: "string" },
        keys: { type: "array", items: { type: "string" } },
        deadzone: { type: "number" },
        include_ui: { type: "boolean" },
        index: { type: "number" },
        volume_db: { type: "number" },
        mute: { type: "boolean" },
        solo: { type: "boolean" },
        send: { type: "string" },
        category: { type: "string" },
        layer: { type: "number" },
        plugin: { type: "string" },
        enabled: { type: "boolean" },
      },
      required: ["section", "action"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_play_control",
    description: "Play/stop scenes in the Editor, switch main screen ('2D'|'3D'|'Script'|'AssetLib'), focus a node in inspector, or rescan filesystem.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["main", "current", "custom", "stop", "rescan", "screen"] },
        scene_path: { type: "string" },
        screen: { type: "string" },
        inspect_node: { type: "string" },
      },
      required: ["action"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_screenshot",
    description: "Capture a clean post-draw PNG screenshot of the Editor, 2D/3D viewport, OR the running game ('runtime'). Optionally returns an inline MCP image block.",
    inputSchema: {
      type: "object",
      properties: {
        target: { type: "string", enum: ["editor", "2d", "3d", "runtime"] },
        viewport_index: { type: "number" },
        output_path: { type: "string" },
        max_width: { type: "number" },
        return_image: { type: "boolean", description: "Return inline MCP image content block so vision models see it directly." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_eval",
    description: "Compile and execute GDScript inside the running Godot Editor (requires 'Allow Live GDScript Eval' enabled in Bridge settings).",
    inputSchema: {
      type: "object",
      properties: {
        code: { type: "string" },
        mark_unsaved: { type: "boolean" },
      },
      required: ["code"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_editor_custom_tool",
    description: "List or invoke project-specific custom MCP tools registered from GDScript via Godot Live MCP's Extension API.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "call"] },
        name: { type: "string" },
        arguments: { type: "object" },
      },
      required: ["action"],
      additionalProperties: false,
    },
  },

  // --- Live Runtime Playtest & Debugger Bridge ---
  {
    name: "godot_runtime_tree",
    description: "Inspect the LIVE SceneTree of the currently playing game via EngineDebugger (spawned nodes, positions, velocities).",
    inputSchema: {
      type: "object",
      properties: {
        root_path: { type: "string" },
        max_depth: { type: "number" },
        max_nodes: { type: "number" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "godot_runtime_inspect",
    description: "Inspect live script variables and properties on a node inside the running game.",
    inputSchema: {
      type: "object",
      properties: { node_path: { type: "string" } },
      additionalProperties: false,
    },
  },
  {
    name: "godot_runtime_mutate",
    description: "Set a property, call a method, or evaluate GDScript live inside the running game.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["set_property", "call_method", "eval"] },
        node_path: { type: "string" },
        property: { type: "string" },
        value: {},
        method: { type: "string" },
        args: { type: "array" },
        code: { type: "string" },
      },
      required: ["action"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_runtime_input",
    description: "Inject synthetic input (InputMap action, keyboard key, or mouse click) into the running game for autonomous AI playtesting.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["action", "key", "mouse_click"] },
        action_name: { type: "string" },
        strength: { type: "number" },
        key: { type: "string" },
        x: { type: "number" },
        y: { type: "number" },
        button: { type: "number" },
        duration_ms: { type: "number" },
      },
      required: ["kind"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_runtime_performance",
    description: "Read real-time FPS, frame time, memory, draw calls, active nodes, orphan count, physics bodies, and captured runtime logs.",
    inputSchema: {
      type: "object",
      properties: { include_logs: { type: "boolean" }, log_limit: { type: "number" } },
      additionalProperties: false,
    },
  },

  // --- Personal Cross-Project Memory & Templates ---
  {
    name: "godot_memory_recall",
    description: "Recall local personal lessons learned, mistake-prevention rules, Godot 4.x quirks, and user preferences across projects.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        category: { type: "string", enum: ["mistake", "pattern", "godot_quirk", "preference", "project_insight"] },
        tags: { type: "array", items: { type: "string" } },
        project: { type: "string" },
        include_critical: { type: "boolean" },
        limit: { type: "number" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "godot_memory_record",
    description: "Record or update a local cross-project memory entry and regenerate KNOWLEDGE_BASE.md.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        category: { type: "string", enum: ["mistake", "pattern", "godot_quirk", "preference", "project_insight"] },
        title: { type: "string" },
        context: { type: "string" },
        rule_or_solution: { type: "string" },
        code_example: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
        project: { type: "string" },
        severity: { type: "string", enum: ["info", "medium", "high", "critical"] },
      },
      required: ["category", "title", "rule_or_solution"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_memory_delete",
    description: "Delete an entry from the local personal knowledge base by ID.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_project_profile",
    description: "Store and query cross-project architectural profiles (genre, systems, key files, lessons).",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "get", "upsert"] },
        project_path: { type: "string" },
        name: { type: "string" },
        genre: { type: "string" },
        godot_version: { type: "string" },
        architecture_notes: { type: "string" },
        systems: { type: "array", items: { type: "string" } },
        key_files: { type: "array", items: { type: "string" } },
        lessons: { type: "array", items: { type: "string" } },
      },
      required: ["action"],
      additionalProperties: false,
    },
  },
  {
    name: "godot_template_manage",
    description: "Save, list, inspect, apply, or delete reusable local GDScript/Shader/Scene templates.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "get", "save", "apply", "delete"] },
        name: { type: "string" },
        category: { type: "string" },
        description: { type: "string" },
        content: { type: "string" },
        target_file_path: { type: "string" },
        overwrite: { type: "boolean" },
      },
      required: ["action"],
      additionalProperties: false,
    },
  },
];

// ============================================================================
// MCP Resources & Prompts
// ============================================================================

const RESOURCES = [
  {
    uri: "godot://editor/state",
    name: "Live Godot Editor State",
    description: "Real-time WebSocket cached Editor state (active scene, selection, play status, RTT, custom tools).",
    mimeType: "application/json",
  },
  {
    uri: "godot://editor/events",
    name: "Real-Time Editor & Runtime Event Stream",
    description: "Latest pushed events from Godot Editor & Debugger (no polling required).",
    mimeType: "application/json",
  },
  {
    uri: "godot://editor/scene_tree",
    name: "Current Scene Tree",
    description: "Live scene tree of the currently open Godot scene.",
    mimeType: "application/json",
  },
  {
    uri: "godot://runtime/performance",
    name: "Running Game Performance Telemetry",
    description: "Live FPS, memory, draw calls, and node counts from the active playtest session.",
    mimeType: "application/json",
  },
];

const PROMPTS = [
  {
    name: "inspect-current-scene",
    description: "Inspect the currently open Godot scene, selection, and recent pushed events.",
    arguments: [],
  },
  {
    name: "playtest-and-verify",
    description: "Start the game, capture a live runtime screenshot, test controls with synthetic input, and report FPS/errors.",
    arguments: [{ name: "goal", description: "What gameplay behavior to test", required: false }],
  },
  {
    name: "debug-live-errors",
    description: "Check recent Godot logs, runtime errors, and debugger events, then pinpoint root causes.",
    arguments: [],
  },
];

async function readResource(uri) {
  if (uri === "godot://editor/state") {
    return {
      ws_connected: bridgeClient.connected,
      ws_rtt_ms: bridgeClient.lastRttMs,
      live_state: bridgeClient.liveState,
    };
  }
  if (uri === "godot://editor/events") {
    return {
      latest_seq: bridgeClient.liveState.last_event_seq,
      events: bridgeClient.getEvents(0, "", 60),
    };
  }
  if (uri === "godot://editor/scene_tree") {
    return await bridgeCall("scene.tree", { max_depth: 8, max_nodes: 400 }, ["GET", "/scene/tree"]);
  }
  if (uri === "godot://runtime/performance") {
    return await bridgeCall("runtime.performance", {});
  }
  throw new Error(`Unknown resource URI: ${uri}`);
}

// ============================================================================
// Tool Execution
// ============================================================================

async function executeTool(name, args = {}) {
  switch (name) {
    case "godot_status": {
      const { consoleBin, guiBin } = await resolveGodotExecutables();
      let version = null;
      if (consoleBin) {
        const verRes = await execAsync(consoleBin, ["--version"], 4000);
        if (verRes.status === 0) version = verRes.stdout.trim();
      }
      const bridge = await bridgeCall("bridge.health", {}, ["GET", "/health"]);
      const memPaths = ensureMemoryDirs();
      const kb = loadKnowledgeBase();
      const reg = loadProjectRegistry();
      const templateFiles = fs.existsSync(memPaths.templatesDir)
        ? listProjectFilesRecursive(memPaths.templatesDir, memPaths.templatesDir, [], new Set([".gd", ".gdshader", ".tscn", ".tres", ".txt", ".md"]))
        : [];
      return {
        server_version: SERVER_VERSION,
        console_binary: consoleBin,
        gui_binary: guiBin,
        godot_version: version,
        ws_url: `ws://${BRIDGE_HOST}:${BRIDGE_WS_PORT}`,
        http_fallback_url: `http://${BRIDGE_HOST}:${BRIDGE_HTTP_PORT}`,
        ws_connected: bridgeClient.connected,
        ws_rtt_ms: bridgeClient.lastRttMs,
        editor_bridge: bridge,
        live_cache: bridgeClient.liveState,
        known_projects: getKnownGodotProjects(),
        personal_memory: {
          memory_dir: memPaths.root,
          knowledge_base_md: memPaths.kbMdPath,
          knowledge_entries: kb.entries.length,
          project_profiles: Object.keys(reg.projects).length,
          templates: templateFiles.length,
        },
      };
    }

    case "godot_create_project": {
      const projectPath = path.resolve(String(args.project_path || ""));
      const projectName = String(args.project_name || "NewGodotProject");
      const createMain = args.create_main_scene !== false;
      const rootType = String(args.root_type || "Node2D");
      const installAddon = args.install_addon !== false;

      fs.mkdirSync(projectPath, { recursive: true });
      const projectGodotPath = path.join(projectPath, "project.godot");
      const mainLine = createMain ? 'run/main_scene="res://main.tscn"\n' : "";
      const projectGodot = `; Engine configuration file.\nconfig_version=5\n\n[application]\n\nconfig/name="${projectName.replace(/"/g, '\\"')}"\n${mainLine}config/features=PackedStringArray("4.4", "Forward Plus")\n`;
      fs.writeFileSync(projectGodotPath, projectGodot, "utf8");

      if (createMain) {
        const mainTscnPath = path.join(projectPath, "main.tscn");
        if (!fs.existsSync(mainTscnPath)) {
          fs.writeFileSync(mainTscnPath, `[gd_scene format=3]\n\n[node name="Main" type="${rootType}"]\n`, "utf8");
        }
      }

      if (installAddon) {
        const targetAddonDir = path.join(projectPath, "addons", DEFAULT_ADDON_FOLDER_NAME);
        copyDirRecursive(BUNDLED_ADDON_DIR, targetAddonDir);
        enableAddonInProjectGodot(projectPath, DEFAULT_ADDON_FOLDER_NAME);
      }

      return { ok: true, project_path: projectPath, project_godot: projectGodotPath, main_scene_created: createMain, addon_installed: installAddon };
    }

    case "godot_install_editor_addon": {
      const projectPath = path.resolve(String(args.project_path || ""));
      if (!fs.existsSync(path.join(projectPath, "project.godot"))) {
        throw new Error(`project.godot not found in ${projectPath}`);
      }
      const targetAddonDir = path.join(projectPath, "addons", DEFAULT_ADDON_FOLDER_NAME);
      copyDirRecursive(BUNDLED_ADDON_DIR, targetAddonDir);
      enableAddonInProjectGodot(projectPath, DEFAULT_ADDON_FOLDER_NAME);
      return {
        ok: true,
        bridge_version: SERVER_VERSION,
        project_path: projectPath,
        installed_to: targetAddonDir,
        enabled_in_project_godot: true,
      };
    }

    case "godot_list_project_files": {
      const projectPath = path.resolve(String(args.project_path || ""));
      const startDir = args.subdir ? path.resolve(projectPath, String(args.subdir)) : projectPath;
      if (!fs.existsSync(startDir)) throw new Error(`Directory does not exist: ${startDir}`);
      const extSet = Array.isArray(args.extensions) && args.extensions.length > 0
        ? new Set(args.extensions.map((e) => (String(e).startsWith(".") ? String(e).toLowerCase() : `.${String(e).toLowerCase()}`)))
        : null;
      const files = listProjectFilesRecursive(projectPath, startDir, [], extSet);
      return { ok: true, project_path: projectPath, count: files.length, files };
    }

    case "godot_launch_editor": {
      const { guiBin } = await resolveGodotExecutables();
      if (!guiBin) throw new Error("Godot GUI executable not found. Set GODOT_GUI_PATH or add godot to PATH.");
      const projectPath = path.resolve(String(args.project_path || ""));
      if (!fs.existsSync(path.join(projectPath, "project.godot"))) {
        throw new Error(`project.godot not found in ${projectPath}`);
      }
      const child = spawn(guiBin, ["--editor", "--path", projectPath], { detached: true, stdio: "ignore", windowsHide: false });
      child.unref();
      return { ok: true, pid: child.pid, executable: guiBin, project_path: projectPath };
    }

    case "godot_run_project": {
      const { consoleBin } = await resolveGodotExecutables();
      if (!consoleBin) throw new Error("Godot console executable not found. Set GODOT_PATH or add godot to PATH.");
      const projectPath = path.resolve(String(args.project_path || ""));
      if (!fs.existsSync(path.join(projectPath, "project.godot"))) {
        throw new Error(`project.godot not found in ${projectPath}`);
      }
      const cliArgs = [];
      if (args.headless) cliArgs.push("--headless");
      cliArgs.push("--path", projectPath);
      if (args.scene) cliArgs.push(String(args.scene));

      const timeoutMs = Math.max(1000, Number(args.timeout_seconds ?? 15) * 1000);
      const res = await execAsync(consoleBin, cliArgs, timeoutMs);
      const diagnostics = parseGodotDiagnostics(res.stdout, res.stderr);
      return {
        ok: res.status === 0,
        exit_code: res.status,
        signal: res.signal,
        timed_out: res.timedOut,
        errors: diagnostics.errors,
        warnings: diagnostics.warnings,
        stdout: res.stdout,
        stderr: res.stderr,
      };
    }

    case "godot_validate_script": {
      const { consoleBin } = await resolveGodotExecutables();
      if (!consoleBin) throw new Error("Godot console executable not found. Set GODOT_PATH or add godot to PATH.");
      const projectPath = path.resolve(String(args.project_path || ""));
      const scriptPath = String(args.script_path || "");
      const res = await execAsync(consoleBin, ["--headless", "--path", projectPath, "--check-only", "--script", scriptPath], 20000);
      const diagnostics = parseGodotDiagnostics(res.stdout, res.stderr);
      return {
        valid: res.status === 0,
        exit_code: res.status,
        errors: diagnostics.errors,
        warnings: diagnostics.warnings,
        stdout: res.stdout,
        stderr: res.stderr,
      };
    }

    case "godot_read_logs": {
      const userDataRoot = path.join(getGodotUserDataRoot(), "app_userdata");
      let projName = args.project_name ? String(args.project_name) : null;
      if (!projName && args.project_path) projName = parseProjectNameFromGodotFile(path.resolve(String(args.project_path)));
      if (!projName) throw new Error("Provide either project_path (with project.godot) or project_name.");
      const logsDir = path.join(userDataRoot, projName, "logs");
      if (!fs.existsSync(logsDir)) return { ok: false, error: `Log directory does not exist yet: ${logsDir}` };
      const logFiles = fs
        .readdirSync(logsDir)
        .filter((f) => f.endsWith(".log"))
        .map((f) => ({ name: f, full: path.join(logsDir, f), mtime: fs.statSync(path.join(logsDir, f)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);
      if (!logFiles.length) return { ok: false, error: `No .log files found in ${logsDir}` };
      const latest = logFiles[0];
      const allLines = fs.readFileSync(latest.full, "utf8").split(/\r?\n/);
      const tailN = Math.max(10, Number(args.tail_lines ?? 120));
      const tailText = allLines.slice(-tailN).join("\n");
      const diagnostics = parseGodotDiagnostics(tailText, "");
      return { ok: true, log_file: latest.full, total_lines: allLines.length, errors: diagnostics.errors, warnings: diagnostics.warnings, content: tailText };
    }

    case "godot_export_project": {
      const projectPath = path.resolve(String(args.project_path || ""));
      const presetsPath = path.join(projectPath, "export_presets.cfg");
      const action = String(args.action || "list_presets");
      if (action === "list_presets") {
        if (!fs.existsSync(presetsPath)) return { ok: true, presets: [], note: "export_presets.cfg does not exist yet." };
        const text = fs.readFileSync(presetsPath, "utf8");
        const presets = [];
        let current = null;
        for (const line of text.split(/\r?\n/)) {
          const sec = line.trim().match(/^\[preset\.(\d+)\]$/);
          if (sec) { current = { index: Number(sec[1]) }; presets.push(current); continue; }
          if (current && /^\[/.test(line.trim())) { current = null; continue; }
          if (current) {
            const kv = line.match(/^([a-zA-Z0-9_]+)=(.+)$/);
            if (kv && (kv[1] === "name" || kv[1] === "platform" || kv[1] === "export_path")) {
              current[kv[1]] = kv[2].replace(/^"|"$/g, "");
            }
          }
        }
        return { ok: true, presets };
      }

      const { consoleBin } = await resolveGodotExecutables();
      if (!consoleBin) throw new Error("Godot console executable not found.");
      const preset = String(args.preset || "");
      const outputPath = String(args.output_path || "");
      if (!preset || !outputPath) throw new Error("Both 'preset' and 'output_path' are required for export.");
      const absOut = path.isAbsolute(outputPath) ? outputPath : path.resolve(projectPath, outputPath);
      fs.mkdirSync(path.dirname(absOut), { recursive: true });
      const flag = action === "export_debug" ? "--export-debug" : "--export-release";
      const res = await execAsync(consoleBin, ["--headless", "--path", projectPath, flag, preset, absOut], 180000);
      const diagnostics = parseGodotDiagnostics(res.stdout, res.stderr);
      return { ok: res.status === 0, exit_code: res.status, output_path: absOut, errors: diagnostics.errors, warnings: diagnostics.warnings, stdout: res.stdout, stderr: res.stderr };
    }

    // --- Real-Time Events & Live Editor Bridge ---
    case "godot_editor_events": {
      const action = String(args.action || "list");
      if (action === "live_state") {
        return {
          ok: true,
          ws_connected: bridgeClient.connected,
          ws_rtt_ms: bridgeClient.lastRttMs,
          live_state: bridgeClient.liveState,
        };
      }
      if (action === "wait_for") {
        await bridgeClient.ensureConnected(1000);
        const res = await bridgeClient.waitForEvent(String(args.filter || ""), Number(args.timeout_ms ?? 15000));
        return { ok: Boolean(res.matched), ...res };
      }
      const localEvents = bridgeClient.getEvents(Number(args.since_seq ?? 0), String(args.filter || ""), Number(args.limit ?? 50));
      if (bridgeClient.connected && localEvents.length > 0) {
        return { ok: true, source: "ws_push_cache", latest_seq: bridgeClient.liveState.last_event_seq, events: localEvents };
      }
      const remote = await bridgeCall("events.list", {
        since_seq: Number(args.since_seq ?? 0),
        filter: String(args.filter || ""),
        limit: Number(args.limit ?? 50),
      }, ["POST", "/events"]);
      return { ...remote, local_cached_events: localEvents };
    }

    case "godot_editor_get_scene_tree":
      return await bridgeCall("scene.tree", args, ["POST", "/scene/tree"]);

    case "godot_editor_inspect_node":
      return await bridgeCall("node.inspect", { node_path: args.node_path || "." }, ["POST", "/node/inspect"]);

    case "godot_editor_find_nodes":
      return await bridgeCall("node.find", args, ["POST", "/node/find"]);

    case "godot_editor_inspect_class":
      return await bridgeCall("classdb.inspect", {
        class_name: args.class_name,
        include_inherited: Boolean(args.include_inherited),
      }, ["POST", "/classdb/inspect"]);

    case "godot_editor_selection":
      if (args.action === "set") {
        return await bridgeCall("scene.selection.set", { paths: args.paths || [] }, ["POST", "/editor/selection"]);
      }
      return await bridgeCall("scene.selection.get", {}, ["GET", "/editor/selection"]);

    case "godot_editor_scene_action": {
      const action = String(args.action || "");
      if (action === "open") return await bridgeCall("scene.open", { path: args.path }, ["POST", "/scene/open"]);
      if (action === "create") {
        return await bridgeCall("scene.create", {
          path: args.path,
          root_type: args.root_type || "Node2D",
          root_name: args.root_name || "Main",
        }, ["POST", "/scene/create"]);
      }
      if (action === "save") return await bridgeCall("scene.save", { all: Boolean(args.all), save_as: args.save_as || "" }, ["POST", "/scene/save"]);
      if (action === "close") return await bridgeCall("scene.close", {}, ["POST", "/scene/close"]);
      if (action === "reload") return await bridgeCall("scene.reload", { path: args.path || "" }, ["POST", "/scene/reload"]);
      throw new Error(`Unsupported scene action: ${action}`);
    }

    case "godot_editor_add_node":
      return await bridgeCall("node.add", args, ["POST", "/node/add"]);

    case "godot_editor_instantiate_scene":
      return await bridgeCall("node.instantiate", args, ["POST", "/node/instantiate"]);

    case "godot_editor_update_node":
      return await bridgeCall("node.update", args, ["POST", "/node/update"]);

    case "godot_editor_delete_node":
      return await bridgeCall("node.delete", args, ["POST", "/node/delete"]);

    case "godot_editor_duplicate_node":
      return await bridgeCall("node.duplicate", args, ["POST", "/node/duplicate"]);

    case "godot_editor_reorder_node":
      return await bridgeCall("node.reorder", args, ["POST", "/node/reorder"]);

    case "godot_editor_batch":
      return await bridgeCall("batch.execute", args, ["POST", "/batch"]);

    case "godot_editor_signals": {
      const disconnect = args.action === "disconnect";
      return await bridgeCall(
        disconnect ? "signal.disconnect" : "signal.connect",
        {
          source_path: args.source_path,
          signal_name: args.signal_name,
          target_path: args.target_path,
          method_name: args.method_name,
        },
        ["POST", `/signal/${disconnect ? "disconnect" : "connect"}`]
      );
    }

    case "godot_editor_script": {
      const act = String(args.action || "list_open");
      if (act === "open") return await bridgeCall("script.open", { path: args.path, line: args.line ?? -1, column: args.column ?? 0 }, ["POST", "/script/open"]);
      if (act === "list_open") return await bridgeCall("script.list_open", {}, ["GET", "/script/list"]);
      if (act === "save_all") return await bridgeCall("script.save_all", {}, ["POST", "/script/save_all"]);
      if (act === "reload_open") return await bridgeCall("script.reload_open", {}, ["POST", "/script/reload"]);
      if (act === "breakpoints") {
        return await bridgeCall("script.breakpoints", {
          action: args.breakpoint_action || "list",
          path: args.path || "",
          line: args.line ?? 0,
        }, ["POST", "/script/breakpoints"]);
      }
      throw new Error(`Unsupported script action: ${act}`);
    }

    case "godot_editor_resource": {
      const act = String(args.action || "inspect");
      if (act === "shader_get") return await bridgeCall("shader.uniforms", { ...args, action: "get" }, ["POST", "/shader/uniforms"]);
      if (act === "shader_set") return await bridgeCall("shader.uniforms", { ...args, action: "set" }, ["POST", "/shader/uniforms"]);
      return await bridgeCall(`resource.${act}`, args, ["POST", `/resource/${act}`]);
    }

    case "godot_editor_tilemap": {
      const isGrid = args.kind === "gridmap";
      return await bridgeCall(isGrid ? "gridmap.action" : "tilemap.action", args, ["POST", isGrid ? "/gridmap" : "/tilemap"]);
    }

    case "godot_editor_animation":
      return await bridgeCall("animation.action", args, ["POST", "/animation"]);

    case "godot_editor_project_config": {
      const section = String(args.section || "");
      return await bridgeCall(`project.${section}`, args, ["POST", `/project/${section}`]);
    }

    case "godot_editor_play_control": {
      const action = String(args.action || "");
      if (action === "rescan") return await bridgeCall("editor.rescan", {}, ["POST", "/filesystem/rescan"]);
      if (action === "screen") return await bridgeCall("editor.screen", { screen: args.screen || "", inspect_node: args.inspect_node || "" }, ["POST", "/editor/screen"]);
      return await bridgeCall("editor.play", { mode: action, scene_path: args.scene_path || "" }, ["POST", "/editor/play"]);
    }

    case "godot_editor_screenshot": {
      const { screenshotsDir } = ensureMemoryDirs();
      const target = args.target || "editor";
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const outputPath = args.output_path
        ? path.resolve(String(args.output_path))
        : path.join(screenshotsDir, `viewport_${target}_${stamp}.png`);
      return await bridgeCall(
        "editor.screenshot",
        {
          target,
          viewport_index: args.viewport_index ?? 0,
          output_path: outputPath,
          max_width: args.max_width ?? 0,
          return_base64: Boolean(args.return_image),
          wait_frame: true,
        },
        ["POST", "/editor/screenshot"],
        15000
      );
    }

    case "godot_editor_eval":
      return await bridgeCall("editor.eval", { code: args.code, mark_unsaved: Boolean(args.mark_unsaved) }, ["POST", "/editor/eval"]);

    case "godot_editor_custom_tool":
      if (args.action === "list") return await bridgeCall("custom.list", {});
      return await bridgeCall("custom.call", { name: args.name, arguments: args.arguments || {} }, ["POST", "/custom/call"]);

    // --- Live Runtime Playtest ---
    case "godot_runtime_tree":
      return await bridgeCall("runtime.tree", args, ["POST", "/runtime"]);

    case "godot_runtime_inspect":
      return await bridgeCall("runtime.inspect", { node_path: args.node_path || "." }, ["POST", "/runtime"]);

    case "godot_runtime_mutate": {
      const act = String(args.action || "set_property");
      return await bridgeCall(`runtime.${act}`, args, ["POST", "/runtime"]);
    }

    case "godot_runtime_input":
      return await bridgeCall("runtime.input", args, ["POST", "/runtime"], 15000);

    case "godot_runtime_performance": {
      const perf = await bridgeCall("runtime.performance", {});
      if (args.include_logs) {
        const logs = await bridgeCall("runtime.logs", { limit: args.log_limit ?? 80 });
        return { ...perf, logs: logs?.data?.logs || [] };
      }
      return perf;
    }

    // --- Personal Cross-Project Memory & Templates ---
    case "godot_memory_recall": {
      const kb = loadKnowledgeBase();
      const q = String(args.query || "").trim().toLowerCase();
      const cat = args.category || null;
      const proj = args.project ? String(args.project).toLowerCase() : null;
      const tagFilter = Array.isArray(args.tags) ? args.tags.map((t) => String(t).toLowerCase()) : [];
      const includeCritical = args.include_critical !== false;
      const limit = Math.max(1, Number(args.limit ?? 20));

      const matched = [];
      const criticalExtras = [];
      for (const entry of kb.entries) {
        let matches = true;
        if (cat && entry.category !== cat) matches = false;
        if (proj && String(entry.project || "").toLowerCase() !== proj) matches = false;
        if (tagFilter.length > 0) {
          const etags = (entry.tags || []).map((t) => String(t).toLowerCase());
          if (!tagFilter.some((t) => etags.includes(t))) matches = false;
        }
        if (q) {
          const hay = [entry.title, entry.context, entry.rule_or_solution, entry.code_example, ...(entry.tags || [])]
            .filter(Boolean).join(" ").toLowerCase();
          const tokens = q.split(/\s+/).filter(Boolean);
          if (!tokens.some((tok) => hay.includes(tok))) matches = false;
        }
        if (matches) matched.push(entry);
        else if (includeCritical && !cat && (entry.severity === "high" || entry.severity === "critical" || entry.category === "preference")) {
          criticalExtras.push(entry);
        }
      }

      const combined = [...matched.slice(0, limit)];
      for (const ex of criticalExtras) {
        if (combined.length >= limit + 10) break;
        if (!combined.some((m) => m.id === ex.id)) combined.push(ex);
      }
      if (combined.length > 0) {
        const ids = new Set(combined.map((e) => e.id));
        for (const e of kb.entries) if (ids.has(e.id)) e.recall_count = (e.recall_count || 0) + 1;
        saveKnowledgeBase(kb);
      }
      return { ok: true, total_stored: kb.entries.length, returned: combined.length, knowledge_base_md: getMemoryPaths().kbMdPath, entries: combined };
    }

    case "godot_memory_record": {
      const kb = loadKnowledgeBase();
      const now = new Date().toISOString();
      const id = args.id || `${args.category}-${String(args.title || "note").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32)}-${crypto.randomBytes(2).toString("hex")}`;
      const existingIdx = kb.entries.findIndex((e) => e.id === id);
      const entry = {
        id,
        category: args.category,
        title: String(args.title),
        context: args.context ? String(args.context) : "",
        rule_or_solution: String(args.rule_or_solution),
        code_example: args.code_example ? String(args.code_example) : "",
        tags: Array.isArray(args.tags) ? args.tags.map(String) : [],
        project: args.project ? String(args.project) : "",
        severity: args.severity || (args.category === "mistake" ? "high" : "info"),
        recall_count: existingIdx >= 0 ? kb.entries[existingIdx].recall_count || 0 : 0,
        created_at: existingIdx >= 0 ? kb.entries[existingIdx].created_at : now,
        updated_at: now,
      };
      if (existingIdx >= 0) kb.entries[existingIdx] = entry;
      else kb.entries.push(entry);
      saveKnowledgeBase(kb);
      return { ok: true, updated: existingIdx >= 0, entry, knowledge_base_md: getMemoryPaths().kbMdPath };
    }

    case "godot_memory_delete": {
      const kb = loadKnowledgeBase();
      const before = kb.entries.length;
      kb.entries = kb.entries.filter((e) => e.id !== args.id);
      const removed = kb.entries.length < before;
      if (removed) saveKnowledgeBase(kb);
      return { ok: removed, deleted_id: args.id, total_stored: kb.entries.length };
    }

    case "godot_project_profile": {
      const reg = loadProjectRegistry();
      const action = String(args.action || "list");
      if (action === "list") return { ok: true, count: Object.keys(reg.projects).length, projects: Object.values(reg.projects) };
      const key = path.resolve(String(args.project_path || ""));
      if (action === "get") return { ok: Boolean(reg.projects[key]), profile: reg.projects[key] || null };
      if (action === "upsert") {
        if (!args.project_path) throw new Error("project_path is required for upsert");
        const prev = reg.projects[key] || {};
        const now = new Date().toISOString();
        const profile = {
          project_path: key,
          name: args.name || prev.name || path.basename(key),
          genre: args.genre ?? prev.genre ?? "",
          godot_version: args.godot_version ?? prev.godot_version ?? "4.x",
          architecture_notes: args.architecture_notes ?? prev.architecture_notes ?? "",
          systems: Array.isArray(args.systems) ? args.systems : prev.systems || [],
          key_files: Array.isArray(args.key_files) ? args.key_files : prev.key_files || [],
          lessons: Array.isArray(args.lessons) ? args.lessons : prev.lessons || [],
          created_at: prev.created_at || now,
          updated_at: now,
        };
        reg.projects[key] = profile;
        saveProjectRegistry(reg);
        return { ok: true, profile };
      }
      throw new Error(`Unknown project_profile action: ${action}`);
    }

    case "godot_template_manage": {
      const { templatesDir } = ensureMemoryDirs();
      const action = String(args.action || "list");
      const safeRel = (cat, nm) => {
        const cleanCat = cat ? String(cat).replace(/[^a-zA-Z0-9_-]/g, "") : "";
        const cleanName = path.basename(String(nm || ""));
        if (!cleanName) throw new Error("Template 'name' is required.");
        return cleanCat ? path.join(templatesDir, cleanCat, cleanName) : path.join(templatesDir, cleanName);
      };
      if (action === "list") {
        const meta = readJsonFile(path.join(templatesDir, "index.json"), {});
        const files = [];
        const walk = (dir) => {
          for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const fp = path.join(dir, e.name);
            if (e.isDirectory()) walk(fp);
            else if (e.name !== "index.json") {
              const rel = path.relative(templatesDir, fp).replace(/\\/g, "/");
              files.push({ template: rel, description: meta[rel]?.description || "", updated_at: meta[rel]?.updated_at || null });
            }
          }
        };
        walk(templatesDir);
        return { ok: true, templates_dir: templatesDir, templates: files };
      }
      const tplPath = safeRel(args.category, args.name);
      const relKey = path.relative(templatesDir, tplPath).replace(/\\/g, "/");
      const metaPath = path.join(templatesDir, "index.json");
      if (action === "get") {
        if (!fs.existsSync(tplPath)) throw new Error(`Template not found: ${relKey}`);
        const meta = readJsonFile(metaPath, {});
        return { ok: true, template: relKey, description: meta[relKey]?.description || "", content: fs.readFileSync(tplPath, "utf8") };
      }
      if (action === "save") {
        if (typeof args.content !== "string") throw new Error("'content' is required for save.");
        fs.mkdirSync(path.dirname(tplPath), { recursive: true });
        fs.writeFileSync(tplPath, args.content, "utf8");
        const meta = readJsonFile(metaPath, {});
        meta[relKey] = { description: args.description || meta[relKey]?.description || "", updated_at: new Date().toISOString() };
        writeJsonFile(metaPath, meta);
        return { ok: true, saved: tplPath, template: relKey };
      }
      if (action === "apply") {
        if (!fs.existsSync(tplPath)) throw new Error(`Template not found: ${relKey}`);
        if (!args.target_file_path) throw new Error("'target_file_path' is required for apply.");
        const target = path.resolve(String(args.target_file_path));
        if (fs.existsSync(target) && !args.overwrite) throw new Error(`Target exists (pass overwrite: true): ${target}`);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(tplPath, target);
        return { ok: true, applied: relKey, target_file_path: target };
      }
      if (action === "delete") {
        if (!fs.existsSync(tplPath)) return { ok: false, error: `Template not found: ${relKey}` };
        fs.unlinkSync(tplPath);
        const meta = readJsonFile(metaPath, {});
        delete meta[relKey];
        writeJsonFile(metaPath, meta);
        return { ok: true, deleted: relKey };
      }
      throw new Error(`Unknown template action: ${action}`);
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

// ============================================================================
// MCP JSON-RPC stdio Transport
// ============================================================================

const subscribedResources = new Set();

function sendMessage(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}
function sendResult(id, result) {
  sendMessage({ jsonrpc: "2.0", id, result });
}
function sendError(id, code, message) {
  sendMessage({ jsonrpc: "2.0", id, error: { code, message } });
}

bridgeClient.onNotification = (evName) => {
  if (subscribedResources.has("godot://editor/events")) {
    sendMessage({ jsonrpc: "2.0", method: "notifications/resources/updated", params: { uri: "godot://editor/events" } });
  }
  if (subscribedResources.has("godot://editor/state") && (evName.startsWith("editor.") || evName === "user.context_push" || evName.startsWith("debugger."))) {
    sendMessage({ jsonrpc: "2.0", method: "notifications/resources/updated", params: { uri: "godot://editor/state" } });
  }
};

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let lineQueue = Promise.resolve();

rl.on("close", () => {
  bridgeClient.stop();
});

rl.on("line", (line) => {
  lineQueue = lineQueue.then(() => handleLine(line)).catch((err) => {
    process.stderr.write(`Unhandled line error: ${err.message}\n`);
  });
});

async function handleLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch (err) {
    process.stderr.write(`Invalid JSON-RPC input: ${err.message}\n`);
    return;
  }

  const { id, method, params } = req;
  if (id === undefined || id === null) return;

  try {
    if (method === "initialize") {
      const requestedVersion = params?.protocolVersion || "2024-11-05";
      bridgeClient.start();
      sendResult(id, {
        protocolVersion: requestedVersion,
        capabilities: {
          tools: {},
          resources: { subscribe: true, listChanged: false },
          prompts: { listChanged: false },
        },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      });
      return;
    }

    if (method === "ping") {
      sendResult(id, {});
      return;
    }

    if (method === "tools/list") {
      sendResult(id, { tools: TOOLS });
      return;
    }

    if (method === "resources/list") {
      sendResult(id, { resources: RESOURCES });
      return;
    }

    if (method === "resources/subscribe") {
      if (params?.uri) subscribedResources.add(String(params.uri));
      sendResult(id, {});
      return;
    }

    if (method === "resources/unsubscribe") {
      if (params?.uri) subscribedResources.delete(String(params.uri));
      sendResult(id, {});
      return;
    }

    if (method === "resources/read") {
      const uri = String(params?.uri || "");
      const payload = await readResource(uri);
      sendResult(id, {
        contents: [{ uri, mimeType: "application/json", text: JSON.stringify(payload, null, 2) }],
      });
      return;
    }

    if (method === "prompts/list") {
      sendResult(id, { prompts: PROMPTS });
      return;
    }

    if (method === "prompts/get") {
      const pname = String(params?.name || "");
      if (pname === "inspect-current-scene") {
        sendResult(id, {
          description: "Inspect the active Godot scene & live WebSocket events",
          messages: [{ role: "user", content: { type: "text", text: "Check godot_editor_events (live_state) and godot_editor_get_scene_tree, then summarize the current scene architecture and selected nodes." } }],
        });
        return;
      }
      if (pname === "playtest-and-verify") {
        const goal = params?.arguments?.goal ? ` Focus on: ${params.arguments.goal}.` : "";
        sendResult(id, {
          description: "Autonomous playtest & verification",
          messages: [{ role: "user", content: { type: "text", text: `Start the project via godot_editor_play_control (main), wait for runtime.ready via godot_editor_events (wait_for), test inputs with godot_runtime_input, capture a runtime screenshot with godot_editor_screenshot (target: 'runtime'), and report FPS & errors from godot_runtime_performance.${goal}` } }],
        });
        return;
      }
      if (pname === "debug-live-errors") {
        sendResult(id, {
          description: "Diagnose live Godot errors",
          messages: [{ role: "user", content: { type: "text", text: "Inspect godot_editor_events, godot_runtime_performance (include_logs: true), and godot_read_logs to diagnose all current errors and propose exact fixes." } }],
        });
        return;
      }
      sendError(id, -32602, `Unknown prompt: ${pname}`);
      return;
    }

    if (method === "tools/call") {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};
      try {
        const data = await executeTool(toolName, toolArgs);
        const bridgeError = data && data.reachable === false;
        const content = [];

        // If screenshot returned inline base64 PNG, emit a native MCP image content block!
        const b64 = data?.data?.base64;
        if (toolName === "godot_editor_screenshot" && typeof b64 === "string" && b64.length > 0) {
          const metaCopy = { ...data, data: { ...data.data } };
          delete metaCopy.data.base64;
          content.push({ type: "text", text: JSON.stringify(metaCopy, null, 2) });
          content.push({ type: "image", data: b64, mimeType: data.data.mime_type || "image/png" });
        } else {
          content.push({ type: "text", text: JSON.stringify(data, null, 2) });
        }

        sendResult(id, {
          content,
          isError: Boolean(bridgeError || (data && data.ok === false && data.valid !== true)),
        });
      } catch (err) {
        sendResult(id, {
          content: [{ type: "text", text: JSON.stringify({ ok: false, error: err.message }, null, 2) }],
          isError: true,
        });
      }
      return;
    }

    sendError(id, -32601, `Method not found: ${method}`);
  } catch (err) {
    sendError(id, -32603, err.message || "Internal error");
  }
}
