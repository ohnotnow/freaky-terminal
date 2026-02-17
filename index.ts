import type { Server, ServerWebSocket } from "bun";
import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";

type ClientMessage = {
  type: "line" | "ctrl_c";
  data: string;
};

type ServerMessage =
  | {
      type: "print";
      data: string;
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
};

type ClientState = {
  cwd: string;
  running: Bun.Subprocess<"ignore", "pipe", "pipe"> | null;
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

const runShellCommand = async (line: string, state: ClientState): Promise<string> => {
  const proc = Bun.spawn(["bash", "-lc", line], {
    cwd: state.cwd,
    stdout: "pipe",
    stderr: "pipe",
    stdin: "ignore",
  });
  state.running = proc;

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]).finally(() => {
    if (state.running === proc) {
      state.running = null;
    }
  });

  const outputChunks: string[] = [];
  if (stdout.trim().length > 0) {
    outputChunks.push(stdout.trimEnd());
  }
  if (stderr.trim().length > 0) {
    outputChunks.push(stderr.trimEnd());
  }
  if (exitCode !== 0) {
    outputChunks.push(`[exit ${exitCode}]`);
  }

  return outputChunks.join("\r\n");
};

const runCommand = async (line: string, state: ClientState): Promise<CommandResult> => {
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

  const output = await runShellCommand(command, state);
  if (!output) {
    return { output: "" };
  }
  return { output };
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
        const state: ClientState = { cwd: process.cwd(), running: null };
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

        if (!parsed || (parsed.type !== "line" && parsed.type !== "ctrl_c")) {
          printLines(ws, ["unsupported message"]);
          prompt(ws, state);
          return;
        }

        if (parsed.type === "ctrl_c") {
          if (state.running) {
            state.running.kill("SIGINT");
          }
          printText(ws, "^C");
          prompt(ws, state);
          return;
        }

        try {
          const result = await runCommand(parsed.data, state);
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
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          printLines(ws, [`error: ${message}`]);
        }

        prompt(ws, state);
      },
      close(ws) {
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
