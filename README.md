# freaky-terminal

A retro, trippy browser-based terminal with CRT scanlines, film grain, neon halos, and 11 built-in visual glitch effects — all powered by [Bun](https://bun.sh) + [xterm.js](https://xtermjs.org/).

Type real shell commands. Watch the screen melt.

![screenshot](screenshot.png)

> **Warning**
>
> This project is a **demo / toy**. It spawns a real shell on the host machine with **no authentication, no sandboxing, and no security of any kind**. Running this on a public network is the digital equivalent of leaving your front door wide open with a neon sign that says "come on in". **Do not deploy this anywhere that matters.** You have been warned.

## What is this?

freaky-terminal is a browser-based terminal emulator that connects to your actual shell over a WebSocket. On top of that, it layers an absurd amount of retro CRT and psychedelic visual effects — scanlines, vignette, film grain, flicker, and glitch bands run continuously, while typed commands can trigger 3D flips, bloom pulses, RGB prism splits, strobes, and more.

It also glitches spontaneously. Because of course it does.

### Features

- Real PTY shell access — run `ls`, `vim`, `htop`, `ssh`, whatever you like
- 11 named visual effects: `glitch`, `tilt`, `flip`, `invert`, `warp`, `zoom`, `bloom`, `strobe`, `spin`, `prism`, `blast`
- `vibe` command — spooky whisper + a cascade of random effects
- `freak` command — fires all the effects at once
- Persistent CRT overlay: scanlines, vignette, animated film grain, subtle flicker
- Randomised neon background gradients that shift with certain effects
- Spontaneous glitching — a random 4% chance every 900ms that the terminal freaks out on its own
- `blast` clones the entire terminal as ghost copies that fly outward in 3D and fade away
- Interactive mode for programs like `vim` and `htop`
- No build step for the frontend — plain JS + CSS served statically

## Installation

You'll need [Bun](https://bun.sh) (v1.0+) and [Node.js](https://nodejs.org) (for the `node-pty` native addon).

```bash
git clone https://github.com/ohnotnow/freaky-terminal.git
cd freaky-terminal
bun install
```

## Usage

### Development (with hot reload)

```bash
bun run dev
```

### Production

```bash
bun run start
```

Then open [http://localhost:3000](http://localhost:3000).

If port 3000 is busy, the server will automatically try 3001–3004, then fall back to a random available port. You can also set one explicitly:

```bash
PORT=3210 bun run dev
```

## Commands

Any text you type that isn't a built-in command is executed as a real shell command on the host machine.

| Command | What it does |
|---------|-------------|
| `help` | Lists all commands |
| `clear` | Clears the terminal |
| `time` | Prints the server timestamp |
| `cd <dir>` | Changes the working directory for your session |
| `vibe` | Spooky whisper + a cascade of random effects |
| `freak` | Fires six effects in rapid succession |
| `glitch` | Skew and jitter |
| `tilt` | 3D perspective tilt |
| `flip` | Full 360° Y-axis flip |
| `invert` | Colour inversion pulse with hue rotation |
| `warp` | Diagonal skew distortion |
| `zoom` | Scale slam with depth |
| `bloom` | Extreme brightness/saturation with neon glow halos |
| `strobe` | Lateral jump + white flash |
| `spin` | 390° rotational meltdown |
| `prism` | RGB chromatic aberration split |
| `blast` | Zoom pulse + ghost clones flying outward in 3D |

## How it works

- **`index.ts`** — Bun HTTP + WebSocket server. Handles built-in commands and spawns real shell processes via the PTY helper.
- **`pty-helper.cjs`** — CommonJS wrapper around [`node-pty`](https://github.com/nicehash/node-pty) for spawning real pseudoterminal processes. Uses Node.js because `node-pty`'s native addon doesn't load cleanly in Bun's module system.
- **`public/client.js`** — Frontend: xterm.js terminal, WebSocket communication, line editing, and the entire visual effects engine.
- **`public/styles.css`** — All the CRT overlays and effect animations in pure CSS.
- **`public/index.html`** — Shell page that loads xterm.js from CDN and wires everything together.

## Licence

MIT. Do whatever you want with it. It's a toy. Have fun.
