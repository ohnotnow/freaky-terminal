# freaky-terminal

Retro browser terminal powered by Bun + xterm.js with built-in glitch/CRT/3D distortion effects.

## Install

```bash
bun install
```

## Run (dev)

```bash
bun run dev
```

Open http://localhost:3000
If that port is busy, set one explicitly:

```bash
PORT=3210 bun run dev
```

## Run (non-hot)

```bash
bun run start
```

## Commands

- `help`
- `clear`
- `time`
- `vibe`
- `freak`
- `tilt`
- `flip`
- `invert`
- `warp`
- `zoom`
- `bloom`
- `strobe`
- `spin`
- `prism`
- `blast`
- `cd <dir>` (changes working directory for your browser session)

Any other command is executed via `bash -lc` on the host machine in the current session directory.
