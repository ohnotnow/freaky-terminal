const pty = require("node-pty");
const fs = require("node:fs");
const path = require("node:path");

const raw = process.argv[2];
if (!raw) {
  process.stderr.write("missing payload\n");
  process.exit(2);
}

let payload;
try {
  payload = JSON.parse(raw);
} catch (error) {
  process.stderr.write(`invalid payload: ${String(error)}\n`);
  process.exit(2);
}

const shell = payload.shell || "/bin/sh";
const command = String(payload.command || "");
const cwd = payload.cwd || process.cwd();
const cols = Math.max(20, Number(payload.cols || 80));
const rows = Math.max(5, Number(payload.rows || 24));
const env = payload.env || process.env;

const ensureHelperExecutable = () => {
  if (process.platform !== "darwin") {
    return;
  }
  const candidates = [
    path.join(__dirname, "node_modules", "node-pty", "prebuilds", "darwin-arm64", "spawn-helper"),
    path.join(__dirname, "node_modules", "node-pty", "prebuilds", "darwin-x64", "spawn-helper"),
  ];
  for (const helper of candidates) {
    try {
      fs.chmodSync(helper, 0o755);
    } catch {
      // ignore missing files or permission issues and let spawn report any error
    }
  }
};

ensureHelperExecutable();

const p = pty.spawn(shell, ["-lc", command], {
  name: env.TERM || "xterm-256color",
  cols,
  rows,
  cwd,
  env,
});

const send = (message) => {
  process.stdout.write(`${JSON.stringify(message)}\n`);
};

p.onData((data) => {
  send({ type: "data", data });
});

p.onExit(({ exitCode, signal }) => {
  send({ type: "exit", exitCode, signal });
  process.exit(0);
});

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  while (true) {
    const newlineIndex = buffer.indexOf("\n");
    if (newlineIndex === -1) {
      break;
    }
    const line = buffer.slice(0, newlineIndex);
    buffer = buffer.slice(newlineIndex + 1);
    if (!line.trim()) {
      continue;
    }

    try {
      const message = JSON.parse(line);
      if (message.type === "input") {
        p.write(String(message.data || ""));
      } else if (message.type === "resize") {
        const nextCols = Math.max(20, Number(message.cols || cols));
        const nextRows = Math.max(5, Number(message.rows || rows));
        p.resize(nextCols, nextRows);
      } else if (message.type === "signal") {
        p.kill(String(message.signal || "SIGINT"));
      }
    } catch {
      // ignore malformed control messages
    }
  }
});
