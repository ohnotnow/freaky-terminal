import type { Server, ServerWebSocket } from "bun";
import { existsSync } from "node:fs";
import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";

type ClientMessage =
  | {
      type: "line";
      data: string;
    }
  | {
      type: "ctrl_c";
      data: string;
    }
  | {
      type: "input";
      data: string;
    }
  | {
      type: "resize";
      cols: number;
      rows: number;
    };

type ServerMessage =
  | {
      type: "print";
      data: string;
    }
  | {
      type: "mode";
      interactive: boolean;
    }
  | {
      type: "effect";
      name: string;
    };

type EffectName = (typeof periodicEffects)[number];

type CommandResult = {
  output?: string;
  effects?: EffectName[];
  clear?: boolean;
  deferPrompt?: boolean;
};

type ClientState = {
  cwd: string;
  running: Bun.Subprocess<"pipe", "pipe", "pipe"> | null;
  cols: number;
  rows: number;
};

const sockets = new Set<ServerWebSocket<unknown>>();
const clientState = new Map<ServerWebSocket<unknown>, ClientState>();

const weirdWhispers = [
  "static climbs the glass...",
  "signal drift detected",
  "memory trail: 03:13:37",
  "the cursor is looking back",
  "phosphor bloom over threshold",
] as const;

const periodicEffects = [
  "glitch",
  "tilt",
  "flip",
  "invert",
  "warp",
  "zoom",
  "bloom",
  "strobe",
  "spin",
  "prism",
  "blast",
] as const;

const bloomWeightedEffects: readonly EffectName[] = [
  "bloom",
  "bloom",
  "bloom",
  "bloom",
  "bloom",
  "zoom",
  "prism",
  "blast",
  "strobe",
  "glitch",
  "warp",
  "invert",
  "spin",
  "tilt",
  "flip",
];

const pickRandom = <T>(items: readonly T[]): T => {
  const index = Math.floor(Math.random() * items.length);
  return items[index] ?? items[0]!;
};

const printText = (ws: ServerWebSocket<unknown>, text: string) => {
  const payload: ServerMessage = {
    type: "print",
    data: text,
  };
  ws.send(JSON.stringify(payload));
};

const printLines = (ws: ServerWebSocket<unknown>, lines: string[]) => {
  printText(ws, lines.join("\r\n"));
};

const emitEffect = (ws: ServerWebSocket<unknown>, name: EffectName) => {
  const payload: ServerMessage = { type: "effect", name };
  ws.send(JSON.stringify(payload));
};

const emitMode = (ws: ServerWebSocket<unknown>, interactive: boolean) => {
  const payload: ServerMessage = { type: "mode", interactive };
  ws.send(JSON.stringify(payload));
};

const formatPrompt = (cwd: string) => `freaky:${cwd}> `;

const prompt = (ws: ServerWebSocket<unknown>, state: ClientState) => {
  printText(ws, `\r\n${formatPrompt(state.cwd)}`);
};

const helpLines = [
  "Available commands:",
  "  help      show commands",
  "  clear     clear terminal",
  "  time      current server time",
  "  vibe      random spooky phrase + effect",
  "  freak     hard glitch burst",
  "  tilt      3D tilt effect",
  "  flip      rotating flip effect",
  "  invert    reverse colors",
  "  warp      diagonal distortion",
  "  zoom      violent zoom pulse",
  "  bloom     neon bloom overdrive",
  "  strobe    white-hot strobe flash",
  "  spin      rotational meltdown",
  "  prism     heavy RGB split",
  "  blast     ghost-image screen explosion",
  "",
  "Everything else is executed by bash on the host machine.",
  "  cd <dir>  changes cwd for this browser session",
] as const;

const tryResolveCdTarget = async (state: ClientState, rawTarget: string): Promise<string> => {
  const trimmed = rawTarget.trim();
  const unquoted =
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
      ? trimmed.slice(1, -1)
      : trimmed;

  const expanded = unquoted === "~" || unquoted.startsWith("~/")
    ? `${homedir()}${unquoted.slice(1)}`
    : unquoted;

  const target = expanded.length === 0 ? homedir() : expanded;
  const absolute = isAbsolute(target) ? target : resolve(state.cwd, target);
  const info = await stat(absolute);
  if (!info.isDirectory()) {
    throw new Error("not a directory");
  }
  return absolute;
};

const closeActiveTerminal = (state: ClientState) => {
  if (state.running) {
    state.running.kill("SIGKILL");
    state.running = null;
  }
};

const pickShell = () => {
  const shell = process.env.SHELL;
  if (shell && isAbsolute(shell)) {
    return shell;
  }
  const candidates = ["/bin/bash", "/bin/zsh", "/bin/sh"];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return "/bin/sh";
};

const runInteractiveShellCommand = (
  ws: ServerWebSocket<unknown>,
  line: string,
  state: ClientState,
) => {
  closeActiveTerminal(state);
  const shell = pickShell();
  const payload = JSON.stringify({
    shell,
    command: line,
    cwd: state.cwd,
    cols: state.cols,
    rows: state.rows,
    env: process.env,
  });

  const proc = Bun.spawn(["node", "./pty-helper.cjs", payload], {
    cwd: process.cwd(),
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  state.running = proc;
  emitMode(ws, true);

  let pending = "";
  let ptyExitCode: number | null = null;

  const decoder = new TextDecoder();
  const stdoutReader = proc.stdout.getReader();
  void (async () => {
    try {
      while (true) {
        const { done, value } = await stdoutReader.read();
        if (done) {
          break;
        }
        pending += decoder.decode(value, { stream: true });
        while (true) {
          const newlineIndex = pending.indexOf("\n");
          if (newlineIndex === -1) {
            break;
          }
          const line = pending.slice(0, newlineIndex);
          pending = pending.slice(newlineIndex + 1);

          if (!line.trim()) {
            continue;
          }

          try {
            const message = JSON.parse(line) as
              | { type: "data"; data: string }
              | { type: "exit"; exitCode: number; signal?: number };

            if (!clientState.has(ws)) {
              continue;
            }
            if (message.type === "data") {
              printText(ws, message.data);
            }
            if (message.type === "exit") {
              ptyExitCode = message.signal !== undefined
                ? 128 + message.signal
                : message.exitCode;
            }
          } catch {
            if (clientState.has(ws)) {
              printText(ws, line);
            }
          }
        }
      }
    } finally {
      stdoutReader.releaseLock();
    }
  })();

  const stderrReader = proc.stderr.getReader();
  void (async () => {
    const stderrDecoder = new TextDecoder();
    try {
      while (true) {
        const { done, value } = await stderrReader.read();
        if (done) {
          break;
        }
        if (!clientState.has(ws)) {
          continue;
        }
        const chunk = stderrDecoder.decode(value, { stream: true });
        if (chunk.length > 0) {
          printText(ws, chunk);
        }
      }
    } finally {
      stderrReader.releaseLock();
    }
  })();

  void proc.exited.then((exitCode) => {
    if (state.running === proc) {
      state.running = null;
    }
    if (!clientState.has(ws)) {
      return;
    }
    emitMode(ws, false);
    const code = ptyExitCode ?? exitCode;
    if (code !== 0) {
      printText(ws, `\r\n[exit ${code}]`);
    }
    prompt(ws, state);
  });
};

const runCommand = async (
  ws: ServerWebSocket<unknown>,
  line: string,
  state: ClientState,
): Promise<CommandResult> => {
  const command = line.trim();
  if (!command) {
    return {};
  }

  const lower = command.toLowerCase();

  if (lower === "help") {
    return { output: helpLines.join("\r\n") };
  }
  if (lower === "clear") {
    return { clear: true };
  }
  if (lower === "time") {
    return { output: `server time: ${new Date().toLocaleString()}` };
  }
  if (lower === "vibe") {
    const count = 3 + Math.floor(Math.random() * 3);
    return {
      output: pickRandom(weirdWhispers),
      effects: [
        "bloom",
        "blast",
        ...Array.from({ length: count }, () => pickRandom(bloomWeightedEffects)),
      ],
    };
  }
  if (lower === "freak") {
    return {
      output: "signal fracture initiated",
      effects: ["glitch", "zoom", "prism", "strobe", "bloom", "blast"],
    };
  }
  if (periodicEffects.includes(lower as EffectName)) {
    return { output: `effect: ${lower}`, effects: [lower as EffectName] };
  }

  if (lower === "cd" || lower.startsWith("cd ")) {
    const rawTarget = command.slice(2).trim();
    const nextCwd = await tryResolveCdTarget(state, rawTarget);
    state.cwd = nextCwd;
    return { output: `cwd: ${state.cwd}` };
  }

  runInteractiveShellCommand(ws, command, state);
  return { deferPrompt: true };
};

const staticFile = (path: string): Response | null => {
  const routes: Record<string, { file: string; contentType: string }> = {
    "/": { file: "./public/index.html", contentType: "text/html; charset=utf-8" },
    "/client.js": { file: "./public/client.js", contentType: "text/javascript; charset=utf-8" },
    "/styles.css": { file: "./public/styles.css", contentType: "text/css; charset=utf-8" },
  };

  const asset = routes[path];
  if (!asset) {
    return null;
  }
  return new Response(Bun.file(asset.file), {
    headers: { "content-type": asset.contentType },
  });
};

const buildServer = (port: number) =>
  Bun.serve({
    port,
    fetch(req, serverInstance) {
      const url = new URL(req.url);
      if (url.pathname === "/ws") {
        const success = serverInstance.upgrade(req);
        if (success) {
          return;
        }
        return new Response("WebSocket upgrade failed", { status: 400 });
      }

      const response = staticFile(url.pathname);
      if (response) {
        return response;
      }
      return new Response("Not Found", { status: 404 });
    },
    websocket: {
      open(ws) {
        sockets.add(ws);
        const state: ClientState = {
          cwd: process.cwd(),
          running: null,
          cols: 80,
          rows: 24,
        };
        clientState.set(ws, state);

        printLines(ws, [
          "FREAKY TERMINAL ONLINE",
          "Built-ins: help, clear, time, vibe, freak, tilt, flip, invert, warp, zoom, bloom, strobe, spin, prism, blast",
          "Everything else executes on the host shell.",
        ]);
        prompt(ws, state);
      },
      async message(ws, data) {
        const state = clientState.get(ws);
        if (!state) {
          printLines(ws, ["missing client state"]);
          return;
        }

        let parsed: ClientMessage | null = null;
        try {
          parsed = JSON.parse(String(data)) as ClientMessage;
        } catch {
          printLines(ws, ["malformed message"]);
          prompt(ws, state);
          return;
        }

        if (
          !parsed ||
          !["line", "ctrl_c", "input", "resize"].includes(parsed.type)
        ) {
          printLines(ws, ["unsupported message"]);
          prompt(ws, state);
          return;
        }

        if (parsed.type === "resize") {
          if (Number.isFinite(parsed.cols) && Number.isFinite(parsed.rows)) {
            state.cols = Math.max(20, Math.floor(parsed.cols));
            state.rows = Math.max(5, Math.floor(parsed.rows));
            if (state.running?.stdin && typeof state.running.stdin !== "number") {
              state.running.stdin.write(
                `${JSON.stringify({ type: "resize", cols: state.cols, rows: state.rows })}\n`,
              );
            }
          }
          return;
        }

        if (parsed.type === "input") {
          if (state.running) {
            if (state.running.stdin && typeof state.running.stdin !== "number") {
              state.running.stdin.write(
                `${JSON.stringify({ type: "input", data: parsed.data })}\n`,
              );
            }
          }
          return;
        }

        if (parsed.type === "ctrl_c") {
          if (state.running) {
            if (state.running.stdin && typeof state.running.stdin !== "number") {
              state.running.stdin.write(`${JSON.stringify({ type: "signal", signal: "SIGINT" })}\n`);
            }
          }
          if (!state.running) {
            printText(ws, "^C");
            prompt(ws, state);
          }
          return;
        }

        try {
          const result = await runCommand(ws, parsed.data, state);
          if (result.clear) {
            printText(ws, "\u001Bc");
          }
          if (result.output !== undefined) {
            printText(ws, result.output);
          }
          if (result.effects) {
            for (const effect of result.effects) {
              emitEffect(ws, effect);
            }
          }
          if (result.deferPrompt) {
            return;
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          printLines(ws, [`error: ${message}`]);
        }

        prompt(ws, state);
      },
      close(ws) {
        const state = clientState.get(ws);
        if (state?.running) {
          state.running.kill("SIGKILL");
        }
        if (state) {
          closeActiveTerminal(state);
        }
        sockets.delete(ws);
        clientState.delete(ws);
      },
    },
  });

const preferredPort = Number(process.env.PORT ?? 3000);
const candidatePorts = [preferredPort, 3001, 3002, 3003, 3004, 0];
let server: Server<unknown> | null = null;

for (const port of candidatePorts) {
  try {
    server = buildServer(port);
    break;
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code !== "EADDRINUSE") {
      throw error;
    }
  }
}

if (!server) {
  throw new Error(`Unable to bind a port. Tried: ${candidatePorts.join(", ")}`);
}

setInterval(() => {
  if (sockets.size === 0 || Math.random() > 0.96) {
    return;
  }

  const burstSize = 3 + Math.floor(Math.random() * 4);
  for (const ws of sockets) {
    for (let i = 0; i < burstSize; i += 1) {
      emitEffect(ws, pickRandom(bloomWeightedEffects));
    }
  }
}, 900);

console.log(`Freaky terminal server listening on http://localhost:${server.port}`);
