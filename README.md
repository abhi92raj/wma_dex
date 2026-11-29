<p align="center">
  <img src="build/icon.png" alt="Munder Difflin icon" width="170">
</p>

<h1 align="center">Munder Difflin — Web Platform Edition</h1>

<p align="center"><em>Run an office of AI agents on the subscriptions you already pay for — now as a locally hosted web platform, with the desktop app kept as a fallback.</em></p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-F4D35E.svg?style=flat-square&labelColor=6E1423" alt="License: MIT">
  <img src="https://img.shields.io/badge/version-0.6.0-F4D35E.svg?style=flat-square&labelColor=6E1423" alt="Version 0.6.0">
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux%20%7C%20Web-F4F1EA.svg?style=flat-square&labelColor=6E1423" alt="Platform">
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Electron-desktop-47848F?logo=electron&logoColor=white" alt="Electron">
</p>

## Overview

This repository is the **web platform edition** of Munder Difflin: a local-first multi-agent harness that turns the CLI coding agents you already run into an office of AI agents you can watch, hire, brief and manage. You give each agent a role, a face and a model, hand them work in plain words — research, writing, analysis, planning, support, operations and code — and they plan it, do it and report back through **Michael**, the orchestrator, who takes your request and hands each piece to the right agent.

On top of the upstream desktop app, this edition adds a standalone **Node + TypeScript backend** (`src/server/`, REST + WebSocket) and a **browser frontend** (`vite.web.config.ts`), so the office runs as a locally hosted web platform — real terminal (PTY) sessions and provider adapters included — while the Electron desktop app remains available unchanged as a fallback.

- **Your subscriptions.** Each agent runs the real CLI you already use, signed in with your own plan. No model access is sold or brokered.
- **Your computer.** Agents, memory and tasks are plain files in a folder you choose — open them, back them up or delete them.
- **One person to talk to.** Michael coordinates the hive: mailbox, blackboard, task ledger and per-agent memory.

## Features

- **Agent office** — hire agents with roles, personas and models; watch them work on a visual office floor
- **Orchestration by Michael** — plain-language requests decomposed and routed to the right agents
- **The hive** — shared mailbox, blackboard, task ledger and per-agent memory (see `HIVE.md`)
- **Twelve engines side by side** — Claude Code, Codex, Gemini CLI, Antigravity, Grok, Kimi Code, Qwen, OpenCode and more, plus any command of your own; one office can mix them
- **Web platform mode** — Node/TypeScript server (REST + WebSocket), browser UI, real PTY sessions, provider adapters, shared knowledge base and observability
- **Desktop mode** — the original Electron app, kept as a fallback with no feature loss intended
- **Local-first & private** — localhost binding, token auth and write-only secrets handling in web mode

## Tech stack

- **Language:** TypeScript (renderer, main process and server tsconfigs)
- **Desktop:** Electron + electron-vite, electron-builder (macOS / Windows / Linux)
- **Web edition:** Node server (`src/server/`), Vite web build (`vite.web.config.ts`), WebSocket transport
- **UI:** React with a Pixi.js office floor
- **Storage:** plain files + SQLite

## Project layout

```
src/               Renderer, main process and server/ (web platform backend)
build/             App icons and signing/notarisation assets
docs/              Product and engineering documentation
hive/              Hive (mailbox / blackboard / ledger) assets
tools/             Build, validation and release tooling
test/              Test suites
BUILD.md           Build-from-source guide
SPEC.md · DESIGN.md · HIVE.md   Product, design and hive specifications
```

## Getting started

```bash
npm install

# Desktop app
npm run dev

# Web platform (server + browser frontend together)
npm run dev:web
```

Releases of the upstream project ship as source code — see [BUILD.md](BUILD.md) for the full build-from-source walkthrough, and [CHANGELOG.md](CHANGELOG.md) for version history.

## Status

Based on Munder Difflin **v0.6.0**. The web platform migration is in active development in this repo: backend, web frontend, PTY sessions and validation tooling are in place, with feature parity against the desktop app tracked in the project docs.

## Attribution & licence

Munder Difflin was created by **Chaitanya Giri** and is released under the [MIT License](LICENSE) — see the upstream project at [github.com/chaitanyagiri/munder-difflin](https://github.com/chaitanyagiri/munder-difflin). This web platform edition is maintained by **Abhishek Kumar** as a derivative work under the same licence; all upstream attribution remains intact.
