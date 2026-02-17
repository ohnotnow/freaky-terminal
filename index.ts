type ClientMessage = {
  type: "line";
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

type CommandResult = {
  output: string[];
  effect?: EffectName;
};

const sockets = new Set<ServerWebSocket<unknown>>();

const weirdWhispers = [
  "static climbs the glass...",
  "signal drift detected",
  "memory trail: 03:13:37",
  "the cursor is looking back",
  "phosphor bloom over threshold",
];

const periodicEffects = ["glitch", "tilt", "flip", "invert", "warp"] as const;
type EffectName = (typeof periodicEffects)[number];

const pickRandom = <T>(items: readonly T[]): T => {
  const index = Math.floor(Math.random() * items.length);
  return items[index] ?? items[0]!;
};

const print = (ws: ServerWebSocket<unknown>, lines: string[]) => {
  const payload: ServerMessage = {
    type: "print",
    data: lines.join("\r\n"),
  };
  ws.send(JSON.stringify(payload));
};

const emitEffect = (ws: ServerWebSocket<unknown>, name: EffectName) => {
  const payload: ServerMessage = { type: "effect", name };
  ws.send(JSON.stringify(payload));
};

const prompt = (ws: ServerWebSocket<unknown>) => {
  print(ws, ["", "freaky> "]);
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
];

const runCommand = (line: string): CommandResult => {
  const command = line.trim().toLowerCase();
  if (!command) {
    return { output: [] };
  }

  if (command === "help") {
    return { output: helpLines };
  }
  if (command === "clear") {
    return { output: ["\u001Bc"] };
  }
  if (command === "time") {
    return { output: [`server time: ${new Date().toLocaleString()}`] };
  }
  if (command === "vibe") {
    const whisper = pickRandom(weirdWhispers);
    const effect = pickRandom(periodicEffects);
    return { output: [whisper], effect };
  }
  if (command === "freak") {
    return { output: ["signal fracture initiated"], effect: "glitch" };
  }
  if (periodicEffects.includes(command as EffectName)) {
    return { output: [`effect: ${command}`], effect: command as EffectName };
  }

  return {
    output: [`unknown command: ${command}`, "type `help` to see available commands"],
  };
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
        print(ws, [
          "FREAKY TERMINAL ONLINE",
          "Type `help` for commands. Type `vibe` to trigger a random visual mutation.",
        ]);
        prompt(ws);
      },
      message(ws, data) {
        let parsed: ClientMessage | null = null;
        try {
          parsed = JSON.parse(String(data)) as ClientMessage;
        } catch {
          print(ws, ["malformed message"]);
          prompt(ws);
          return;
        }

        if (!parsed || parsed.type !== "line") {
          print(ws, ["unsupported message"]);
          prompt(ws);
          return;
        }

        const result = runCommand(parsed.data);
        if (result.output[0] === "\u001Bc") {
          print(ws, ["\u001Bc"]);
        } else if (result.output.length > 0) {
          print(ws, result.output);
        }
        if (result.effect) {
          emitEffect(ws, result.effect);
        }
        prompt(ws);
      },
      close(ws) {
        sockets.delete(ws);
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
  if (sockets.size === 0 || Math.random() > 0.25) {
    return;
  }

  const whisper = pickRandom(weirdWhispers);
  const effect = pickRandom(periodicEffects);
  for (const ws of sockets) {
    print(ws, ["", `[ambient] ${whisper}`]);
    emitEffect(ws, effect);
    prompt(ws);
  }
}, 8_000);

console.log(`Freaky terminal server listening on http://localhost:${server.port}`);
import type { Server, ServerWebSocket } from "bun";
