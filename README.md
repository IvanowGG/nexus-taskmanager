<div align="center">

<img src="docs/logo.svg" width="96" height="96" alt="Nexus Task Manager logo" />

# Nexus Task Manager

**A beautiful, themeable replacement for the Windows Task Manager — that opens with Ctrl+Shift+Esc.**

[![CI](https://github.com/IvanowGG/nexus-taskmanager/actions/workflows/ci.yml/badge.svg)](https://github.com/IvanowGG/nexus-taskmanager/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/IvanowGG/nexus-taskmanager?color=7c8cff)](https://github.com/IvanowGG/nexus-taskmanager/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-22d3ee)](LICENSE)
![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078d4)
![Tauri 2](https://img.shields.io/badge/Tauri-2-ffc131)
![Rust](https://img.shields.io/badge/Rust-sysinfo%20%2B%20windows-dea584)
![React](https://img.shields.io/badge/React-19%20%2B%20TypeScript-61dafb)

<img src="docs/screenshots/processes.png" alt="Nexus Task Manager — Processes" width="100%" />

</div>

Nexus is an original, open-source process and performance monitor for Windows built with **Tauri 2 (Rust)** and **React**. It shows everything the built-in Task Manager does — live processes, performance graphs, startup apps, services, users and details — in a fast, animated interface you can theme to your taste. One toggle makes **Ctrl+Shift+Esc** open Nexus instead of Task Manager, and one click puts Windows back exactly as it was.

## Features

**Processes**
- Live table (≈1 s updates, virtualized so 300+ rows never stutter) with app icons, friendly names from version info, PID, CPU %, memory, disk read+write, network (open TCP/UDP connections), GPU %, status (detects *Not responding* windows), user and publisher.
- Three views: **Grouped** (Apps / Background / Windows processes, instances of the same app grouped like Task Manager), **Tree** (parent → child, PID-reuse safe) and **Flat**.
- Search (name, PID, window title, user, publisher — `Ctrl+F`), sort on any column, heat-map cells, column chooser.
- Right-click: **End task**, **End process tree** (with confirmation and a *Retry as administrator* path for elevated processes), **Set priority**, **Open file location**, **Properties** (the shell dialog), **Copy details**, **Go to details**. `Delete` ends the selected task.

**Performance**
- Smooth, continuously scrolling charts for **CPU** (overall or every logical processor), **Memory**, each **physical disk** (active time, read/write), each **network adapter** (send/receive) and **GPUs** (utilization and GPU memory).
- History window of 30 s – 10 min, plus a system panel: CPU model, cores/threads, base & current speed, processes/threads/handles, uptime, installed RAM, OS, graphics, volumes.

**Startup apps · Services · Users · Details**
- Startup apps from the `Run` keys (user, machine, 32-bit) and both Startup folders; enable/disable writes the same `StartupApproved` flags Windows uses (UAC prompt for machine-wide entries).
- Services with status, startup type and PID; **Start / Stop / Restart** (UAC prompt when needed).
- Users: every signed-in session with its processes, CPU and memory.
- Details: every process with a full column set (parent PID, session, commit size, disk read/write, GPU memory, start time, run time, path, command line).

**Make it yours**
- **12 theme presets** (Midnight, Daylight, Aurora, Ember, Ocean, Forest, Synthwave, Sakura, Graphite, Paper, Glacier, Obsidian) + a **custom theme builder** for every color.
- Accent colors, 5 fonts, text size, density, corner radius, **glass panels** with adjustable opacity.
- Backgrounds: solid, gradient, **animated aurora**, **animated mesh**, **particles**, or **your own image** with blur and dim.
- Animation level *None / Subtle / Full* — the OS “reduce motion” setting caps it automatically.
- Always on top, start minimized to tray, close to tray, launch at sign-in, update speed, **English and Bulgarian**. All settings persist.

**Always there**
- **Tray icon that is itself a live CPU/RAM meter**, with a tooltip and a **mini monitor** pop-up (left-click the tray icon, or run `nexus-taskmanager.exe --mini`).
- Configurable **global hotkey** (default `Ctrl+Alt+Shift+N`) and single-instance behaviour.
- **Ctrl+Shift+Esc status card** that says exactly what the shortcut opens right now — *Active* (Nexus), *Another tool active* (with that tool's name, e.g. Process Explorer), or *Windows default* — plus a one-time tip on first run.

**Keyboard first** *(new in 1.1)*
- `Delete` ends the selected task (asks first), `Ctrl+F` searches, `Ctrl+Tab` / `Ctrl+Shift+Tab` cycle through pages, `Ctrl+N` opens **Run new task** (optionally as administrator), `Ctrl+P` pauses updates.
- `F1` (or `Ctrl+/`) shows every shortcut in a cheat-sheet dialog.

**About**
- An About page with the version, author, license and one-click links to the source, the releases page, the changelog and the issue tracker.

## Screenshots

Captured from the installed desktop app running on Windows 11 with **real data**, except where marked *demo* (the same UI in Edge with the built-in demo data source and fictional app names, used for a few extra themes and the Users page).

| | |
|---|---|
| ![Processes](docs/screenshots/processes.png) **Processes** — grouped view, live icons and heat-map | ![Performance](docs/screenshots/performance.png) **Performance** — CPU, every disk and adapter |
| ![Logical processors](docs/screenshots/performance-cores.png) **Logical processors** — one chart per core | ![Startup apps](docs/screenshots/startup.png) **Startup apps** |
| ![Services](docs/screenshots/services.png) **Services** | ![Details](docs/screenshots/details.png) **Details** |
| ![Settings](docs/screenshots/settings.png) **Settings** — themes, fonts, density | ![Replace Task Manager](docs/screenshots/settings-replace.png) **Replace Task Manager** — detects a tool already registered |
| ![Users](docs/screenshots/users.png) **Users** *(demo)* | ![Bulgarian](docs/screenshots/settings-bulgarian.png) **Български** UI, Glacier theme *(demo)* |
| ![About](docs/screenshots/about.png) **About** — version, author, license, releases *(demo, 1.1)* | ![Ctrl+Shift+Esc card](docs/screenshots/settings-ctrl-shift-esc.png) **Ctrl+Shift+Esc card** — names the tool currently registered *(demo, 1.1)* |
| ![Keyboard shortcuts](docs/screenshots/shortcuts.png) **Keyboard shortcuts** — `F1` *(demo, 1.1)* | ![Run new task](docs/screenshots/run-task.png) **Run new task** — `Ctrl+N` *(demo, 1.1)* |
| ![First-run tip](docs/screenshots/first-run-tip.png) **First-run tip** for Ctrl+Shift+Esc *(demo, 1.1)* | |

**Themes and backgrounds**

| | |
|---|---|
| ![Daylight](docs/screenshots/theme-daylight.png) Daylight · gradient | ![Synthwave](docs/screenshots/theme-synthwave.png) Synthwave · particles · tree view |
| ![Ember](docs/screenshots/theme-ember.png) Ember · animated mesh · Space Grotesk | ![Sakura](docs/screenshots/theme-sakura.png) Sakura · aurora · Manrope *(demo)* |
| ![Obsidian](docs/screenshots/theme-obsidian.png) Obsidian · solid · compact · JetBrains Mono *(demo)* | ![Custom image](docs/screenshots/theme-image.png) Custom image background with blur/dim + orange accent *(demo)* |
| ![Forest](docs/screenshots/theme-forest.png) Forest · aurora · 20 px corners *(demo)* | <p align="center"><img src="docs/screenshots/mini.png" alt="Tray mini monitor" width="320" /><br/>**Tray mini monitor**</p> |

## Install

1. Download the latest installer from **[Releases](https://github.com/IvanowGG/nexus-taskmanager/releases/latest)**:
   - `Nexus.Task.Manager_x.y.z_x64-setup.exe` — per-user NSIS installer (no admin needed), or
   - `Nexus.Task.Manager_x.y.z_x64_en-US.msi` — MSI package.
2. Run it and start **Nexus Task Manager** from the Start menu.

Requires Windows 10 or 11 (x64) with the WebView2 runtime (built into Windows 11; the installer fetches it if missing).

### Upgrading (e.g. 1.0.0 → 1.1.0)

1. Right-click the Nexus tray icon → **Quit** (closing the window only hides it to the tray).
2. Run the new `Nexus.Task.Manager_x.y.z_x64-setup.exe`. It installs over the old version in the same folder (`%LOCALAPPDATA%\Nexus Task Manager`).
3. Start Nexus again. Settings are kept, and so is Ctrl+Shift+Esc: the registered path does not change, so there is no UAC prompt and nothing to redo.

## Make Ctrl+Shift+Esc open Nexus

On first run Nexus shows a small tip that links straight to this setting. The card in **Settings → Replace Task Manager** always shows what the shortcut opens right now:

| Status | Meaning |
|---|---|
| **Active** | Ctrl+Shift+Esc opens this copy of Nexus. |
| **Another tool active** — *name* | Another program (for example Process Explorer) is registered; the card shows its name and command. Nexus can take over and will put that tool back when you restore. |
| **Another copy of Nexus** | A different Nexus executable is registered (e.g. a dev build); one click points it at this copy. |
| **Windows default** | Ctrl+Shift+Esc opens the built-in Task Manager. |

To switch, open **Settings → Replace Task Manager** and click **Replace Task Manager (Ctrl+Shift+Esc)**. Windows shows a UAC prompt, because the setting lives in `HKEY_LOCAL_MACHINE`. From then on **Ctrl+Shift+Esc**, *Task Manager* in the taskbar menu and the Ctrl+Alt+Del screen open Nexus. If Nexus is already running in the tray, the existing window is brought to the front.

**How it works.** Nexus uses the standard, documented *Image File Execution Options* mechanism (the same one Sysinternals Process Explorer uses):

```
HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\taskmgr.exe
    Debugger = "C:\Users\<you>\AppData\Local\Nexus Task Manager\nexus-taskmanager.exe"
```

When anything starts `taskmgr.exe`, Windows starts the `Debugger` instead and passes the original command line (`C:\Windows\System32\taskmgr.exe /…`) as arguments; Nexus recognises and ignores those arguments. If another tool was registered before, Nexus saves its value (`NexusPreviousDebugger`) and puts it back when you restore.

**Undo it.** Click **Restore Windows Task Manager** in the same place (another UAC prompt). Nexus deletes its `Debugger` value, restores any previous tool, and removes the key if it created it.

**Manual revert** (for example after uninstalling Nexus without restoring first) — run in an *elevated* Command Prompt:

```bat
reg delete "HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\taskmgr.exe" /v Debugger /f
```

or in an elevated PowerShell:

```powershell
Remove-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\taskmgr.exe' -Name Debugger
```

You can always start the original with `C:\Windows\System32\taskmgr.exe` only after the value is removed (while it is set, Windows redirects that path too).

## Usage

| Action | How |
|---|---|
| Search processes | `Ctrl+F`, type; `Esc` clears |
| Switch pages | `Ctrl+Tab` / `Ctrl+Shift+Tab`, `Ctrl+1` … `Ctrl+6`, `Ctrl+,` for Settings |
| End the selected task | `Delete` (asks first) or right-click → *End task* |
| Expand / collapse a group | `→` / `←`, `Enter`, or double-click |
| Context menu for the selected row | `Shift+F10` or the Menu key |
| Run a program, folder, document or URL | `Ctrl+N` (tick *administrative privileges* for a UAC-elevated start) |
| Pause / resume live updates | `Ctrl+P` or the pause button in the title bar |
| See every shortcut | `F1` or `Ctrl+/` |
| Show / hide Nexus from anywhere | global hotkey (default `Ctrl+Alt+Shift+N`) |
| Mini monitor | left-click the tray icon, or `nexus-taskmanager.exe --mini` |
| Start hidden in the tray | `nexus-taskmanager.exe --minimized` |

## Configuration

Settings are saved as JSON in `%APPDATA%\dev.ivanowgg.nexus-taskmanager\settings.json`.

| Setting | Default | Notes |
|---|---|---|
| Theme | `midnight` | 12 presets or `custom` (every color editable) |
| Accent | from theme | any color |
| Font / text size | Inter / 100 % | Inter, Manrope, Space Grotesk, Segoe UI, JetBrains Mono |
| Density / corner radius | comfortable / 14 px | |
| Animations | full | capped to *subtle* when Windows asks for reduced motion |
| Background | aurora | none, gradient, aurora, mesh, particles, image (blur, dim) |
| Glass panels | on (62 %) | |
| Update speed | 1 s | 0.5 s, 1 s, 2 s, 5 s |
| Chart history | 60 s | 30 s – 10 min |
| Close to tray / start minimized / launch at sign-in / always on top | on / off / off / off | |
| Global hotkey | `Ctrl+Alt+Shift+N` | empty = none |
| Language | English | English, Български |

## Build from source

Requirements: Windows 10/11, [Node.js](https://nodejs.org) 24+, [Rust](https://rustup.rs) stable (1.95+).

```bash
git clone https://github.com/IvanowGG/nexus-taskmanager
cd nexus-taskmanager
npm install
npm run tauri dev       # run the desktop app with hot reload
npm run tauri build     # installers in src-tauri/target/release/bundle/{nsis,msi}
```

`npm run dev` runs only the UI in a browser with the built-in demo data source. Add `?startup=60` to the URL (e.g. `http://localhost:1430/?startup=60#startup`) to pad the demo Startup list for checking long lists.

## Architecture

```
nexus-taskmanager/
├─ src-tauri/                     Rust backend (Tauri 2)
│  └─ src/
│     ├─ main.rs                  entry; runs one-shot elevated helper ops (--nexus-elevated …)
│     ├─ lib.rs                   app setup: sampler thread, tray, hotkey, single instance, windows
│     ├─ commands.rs              #[tauri::command]s called by the UI
│     ├─ collector/               sysinfo sampling → Snapshot (CPU, memory, disks, network, GPU, processes)
│     ├─ registry.rs              Registry trait + WinRegistry + MemRegistry (tests never touch the real registry)
│     ├─ ifeo.rs                  Replace/restore Task Manager (Image File Execution Options)
│     ├─ startup.rs, autostart.rs Run keys, Startup folders, StartupApproved flags
│     ├─ helper.rs                privileged ops re-run through UAC "runas"
│     ├─ settings.rs, tray.rs     settings.json, live tray icon rendering
│     └─ win/                     Win32 wrappers: PDH disks, icons + version info, services (SCM),
│                                 sessions (WTS), app windows, TCP/UDP owners, priority, elevation,
│                                 shell launching (Run new task, project links)
└─ src/                           React + TypeScript UI (Vite, Framer Motion)
   ├─ lib/                        API (Tauri or demo data), live store, process grouping/tree,
   │                              settings, themes, i18n (EN/BG), shortcuts, Ctrl+Shift+Esc status
   ├─ components/                 virtualized ProcessTable, Chart, Background, dialogs, menus …
   └─ pages/                      Processes, Performance, Startup, Services, Users, Details, Settings, Mini
```

- A **sampler thread** in Rust takes a snapshot every refresh interval and emits it to the UI; when the main window is hidden it skips the per-process work and only updates the tray icon and history.
- The UI keeps a **rolling history** (up to 600 samples) in an external store and re-renders only the views that read it. The process table renders only visible rows.
- Privileged actions (HKLM writes, services, elevated processes) run in a short-lived copy of the app started with the UAC **runas** verb, so the main app never needs to run elevated.

## Development & tests

```bash
npm run lint && npm run typecheck && npm test             # ESLint, tsc, Vitest + Testing Library
npm run test:e2e                                          # Playwright layout tests in the installed Edge
cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
```

- **Rust:** unit tests for the collector math and classification, process trees, PDH parsing, the IFEO toggle, Ctrl+Shift+Esc status (tool names, other Nexus copies) and startup-app logic (against `MemRegistry`, never the real registry), Run-dialog command parsing and the link allow-list, helper-argument round trips, settings, tray rendering, plus live smoke tests of the Windows APIs (services, sessions, sockets, icons).
- **UI:** Vitest + Testing Library tests for keyboard shortcuts, the Ctrl+Shift+Esc status card and first-run tip, the About page, Run new task, formatting, settings normalisation, theme contrast, translations, process grouping/tree/sort, the table (sorting, expanding, keyboard), dialogs, Settings, Startup and an end-to-end App test against the demo data source.
- **Layout (Playwright):** in a real browser (the installed Edge, no browser download) at the minimum, default and a large window size, every list page is scrolled with the mouse wheel until its last entry is fully in view (Startup with 60 entries, Services, Users, Settings, About, and the virtualised Processes/Details tables), and no card is squashed below its content.
- CI runs all of it on `windows-latest`; tags build the NSIS/MSI installers and attach them to a GitHub Release.

## Roadmap

- Per-process network throughput (needs ETW)
- Efficiency mode (EcoQoS) and process suspend/resume
- Restart Windows Explorer shortcut
- More languages

## Credits

- [Tauri](https://tauri.app), [sysinfo](https://github.com/GuillaumeGomez/sysinfo), [windows-rs](https://github.com/microsoft/windows-rs), [winreg](https://github.com/gentoo90/winreg-rs)
- [React](https://react.dev), [Vite](https://vite.dev), [Framer Motion](https://motion.dev)
- Fonts via [Fontsource](https://fontsource.org): Inter, Manrope, Space Grotesk, JetBrains Mono (SIL OFL)
- The Image File Execution Options approach is the one popularised by Sysinternals Process Explorer.

Nexus Task Manager is an independent project and is not affiliated with or endorsed by Microsoft. Its name, logo and icons are original.

## Author

**Ivailo Ivanov** — [@IvanowGG](https://github.com/IvanowGG)

Nexus Task Manager is designed, built and maintained by Ivailo Ivanov. Bug reports and ideas are welcome in [Issues](https://github.com/IvanowGG/nexus-taskmanager/issues); see [CONTRIBUTING.md](CONTRIBUTING.md) for pull requests.

## License

[MIT](LICENSE) © 2026 Ivailo Ivanov
