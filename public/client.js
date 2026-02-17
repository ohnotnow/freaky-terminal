import { Terminal } from "https://esm.sh/@xterm/xterm@5.5.0";
import { FitAddon } from "https://esm.sh/@xterm/addon-fit@0.10.0";

const frame = document.getElementById("terminal-frame");
const terminalElement = document.getElementById("terminal");
const glitchBand = document.getElementById("glitch-band");

if (!frame || !terminalElement || !glitchBand) {
  throw new Error("terminal UI elements not found");
}

const term = new Terminal({
  cursorBlink: true,
  convertEol: true,
  fontFamily: '"Courier New", "Lucida Console", monospace',
  fontSize: 16,
  lineHeight: 1.1,
  theme: {
    background: "#080c0c",
    foreground: "#bdd1be",
    cursor: "#4cffc5",
    black: "#101616",
    green: "#79ffc3",
    brightGreen: "#a6ffd8",
    cyan: "#39d7ff",
    brightCyan: "#7ae7ff",
  },
});

const fitAddon = new FitAddon();
term.loadAddon(fitAddon);
term.open(terminalElement);
fitAddon.fit();

const wsProtocol = window.location.protocol === "https:" ? "wss" : "ws";
const socket = new WebSocket(`${wsProtocol}://${window.location.host}/ws`);

let currentInput = "";
let interactiveMode = false;

const resetInput = () => {
  currentInput = "";
};

const sendLine = (line) => {
  socket.send(
    JSON.stringify({
      type: "line",
      data: line,
    }),
  );
};

const sendCtrlC = () => {
  socket.send(
    JSON.stringify({
      type: "ctrl_c",
      data: "",
    }),
  );
};

const sendInput = (data) => {
  socket.send(
    JSON.stringify({
      type: "input",
      data,
    }),
  );
};

const sendResize = (cols, rows) => {
  socket.send(
    JSON.stringify({
      type: "resize",
      cols,
      rows,
    }),
  );
};

const triggerGlitchBand = () => {
  glitchBand.classList.remove("active");
  void glitchBand.offsetWidth;
  glitchBand.classList.add("active");
};

const randomRange = (min, max) => Math.random() * (max - min) + min;

const neonColor = (alpha = 0.55) => {
  const hue = Math.floor(randomRange(0, 360));
  const sat = Math.floor(randomRange(82, 100));
  const light = Math.floor(randomRange(56, 72));
  return `hsla(${hue}, ${sat}%, ${light}%, ${alpha})`;
};

const randomizeAura = () => {
  frame.style.setProperty("--halo-a-x", `${randomRange(20, 80)}%`);
  frame.style.setProperty("--halo-a-y", `${randomRange(18, 82)}%`);
  frame.style.setProperty("--halo-b-x", `${randomRange(18, 82)}%`);
  frame.style.setProperty("--halo-b-y", `${randomRange(18, 82)}%`);
  frame.style.setProperty("--halo-c-x", `${randomRange(18, 82)}%`);
  frame.style.setProperty("--halo-c-y", `${randomRange(18, 82)}%`);
  frame.style.setProperty("--halo-a-color", neonColor(0.58));
  frame.style.setProperty("--halo-b-color", neonColor(0.56));
  frame.style.setProperty("--halo-c-color", neonColor(0.4));

  document.documentElement.style.setProperty("--bg-spot-a-x", `${randomRange(5, 95)}%`);
  document.documentElement.style.setProperty("--bg-spot-a-y", `${randomRange(5, 95)}%`);
  document.documentElement.style.setProperty("--bg-spot-b-x", `${randomRange(5, 95)}%`);
  document.documentElement.style.setProperty("--bg-spot-b-y", `${randomRange(5, 95)}%`);
  document.documentElement.style.setProperty("--bg-spot-a-color", neonColor(0.22));
  document.documentElement.style.setProperty("--bg-spot-b-color", neonColor(0.24));
};

const EFFECT_DURATION_MS = {
  glitch: 900,
  tilt: 1100,
  flip: 1200,
  invert: 950,
  warp: 1100,
  zoom: 700,
  bloom: 1800,
  strobe: 420,
  spin: 1300,
  prism: 1000,
  blast: 1400,
};

const createGhostBlast = () => {
  const rect = frame.getBoundingClientRect();
  const layers = 3;
  for (let i = 0; i < layers; i += 1) {
    const ghost = frame.cloneNode(true);
    ghost.classList.add("ghost-blast");
    ghost.removeAttribute("id");
    ghost.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
    ghost.style.left = `${rect.left}px`;
    ghost.style.top = `${rect.top}px`;
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;

    const drift = i === 0 ? 0 : randomRange(40, 220);
    const theta = randomRange(0, Math.PI * 2);
    ghost.style.setProperty("--blast-x", `${Math.cos(theta) * drift}px`);
    ghost.style.setProperty("--blast-y", `${Math.sin(theta) * drift}px`);
    ghost.style.setProperty("--blast-rotate", `${randomRange(-22, 22)}deg`);
    ghost.style.setProperty("--blast-scale", `${randomRange(2.1, 3.6)}`);
    ghost.style.setProperty("--blast-hue", `${randomRange(-45, 45)}deg`);
    ghost.style.setProperty("--blast-duration", `${Math.floor(randomRange(850, 1320))}ms`);
    ghost.style.setProperty("--blast-delay", `${i * 45}ms`);

    const sourceCanvases = frame.querySelectorAll("canvas");
    const ghostCanvases = ghost.querySelectorAll("canvas");
    sourceCanvases.forEach((canvas, index) => {
      const cloneCanvas = ghostCanvases[index];
      if (!(cloneCanvas instanceof HTMLCanvasElement) || !(canvas instanceof HTMLCanvasElement)) {
        return;
      }
      cloneCanvas.width = canvas.width;
      cloneCanvas.height = canvas.height;
      const ctx = cloneCanvas.getContext("2d");
      if (!ctx) {
        return;
      }
      ctx.drawImage(canvas, 0, 0);
    });

    document.body.appendChild(ghost);
    ghost.addEventListener(
      "animationend",
      () => {
        ghost.remove();
      },
      { once: true },
    );
  }
};

const triggerEffect = (name) => {
  const effectClass = `effect-${name}`;
  frame.classList.remove(effectClass);
  void frame.offsetWidth;
  frame.classList.add(effectClass);

  if (name === "glitch" || name === "strobe" || name === "prism" || Math.random() > 0.35) {
    triggerGlitchBand();
  }

  if (name === "strobe") {
    document.body.classList.remove("global-strobe");
    void document.body.offsetWidth;
    document.body.classList.add("global-strobe");
    setTimeout(() => {
      document.body.classList.remove("global-strobe");
    }, 320);
  }

  if (name === "blast") {
    randomizeAura();
    createGhostBlast();
  }

  if (name === "bloom" || name === "prism" || name === "zoom") {
    randomizeAura();
  }

  const duration = EFFECT_DURATION_MS[name] ?? 1200;
  setTimeout(() => {
    frame.classList.remove(effectClass);
  }, duration);
};

socket.addEventListener("open", () => {
  sendResize(term.cols, term.rows);
  term.focus();
});

socket.addEventListener("message", (event) => {
  let payload = null;
  try {
    payload = JSON.parse(event.data);
  } catch {
    term.writeln("protocol parse error");
    return;
  }

  if (payload.type === "print") {
    if (payload.data === "\u001Bc") {
      term.clear();
      return;
    }
    term.write(payload.data.replaceAll("\n", "\r\n"));
    return;
  }

  if (payload.type === "mode") {
    interactiveMode = Boolean(payload.interactive);
    return;
  }

  if (payload.type === "effect") {
    triggerEffect(payload.name);
  }
});

socket.addEventListener("close", () => {
  term.writeln("\r\n[connection closed]");
});

term.onData((data) => {
  if (socket.readyState !== WebSocket.OPEN) {
    return;
  }

  if (interactiveMode) {
    sendInput(data);
    return;
  }

  if (data === "\r") {
    term.write("\r\n");
    sendLine(currentInput);
    resetInput();
    return;
  }

  if (data === "\u0003") {
    resetInput();
    sendCtrlC();
    return;
  }

  if (data === "\u007F") {
    if (currentInput.length > 0) {
      currentInput = currentInput.slice(0, -1);
      term.write("\b \b");
    }
    return;
  }

  const isPrintable =
    data >= String.fromCharCode(0x20) &&
    data <= String.fromCharCode(0x7e);

  if (isPrintable) {
    currentInput += data;
    term.write(data);
  }
});

window.addEventListener("resize", () => {
  fitAddon.fit();
  if (socket.readyState === WebSocket.OPEN) {
    sendResize(term.cols, term.rows);
  }
});

randomizeAura();
