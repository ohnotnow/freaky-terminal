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

const triggerGlitchBand = () => {
  glitchBand.classList.remove("active");
  void glitchBand.offsetWidth;
  glitchBand.classList.add("active");
};

const triggerEffect = (name) => {
  const effectClass = `effect-${name}`;
  frame.classList.remove(effectClass);
  void frame.offsetWidth;
  frame.classList.add(effectClass);

  if (name === "glitch" || Math.random() > 0.6) {
    triggerGlitchBand();
  }

  setTimeout(() => {
    frame.classList.remove(effectClass);
  }, 1400);
};

socket.addEventListener("open", () => {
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
});
