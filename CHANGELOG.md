# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-01

### Added
- Processes view: live table with icons, CPU, memory, disk, network connections, GPU, status and user; grouped-by-app, parent/child tree and flat views; search; sorting; virtualized rendering.
- Process actions: end task, end process tree (with confirmation and "retry as administrator"), set priority, open file location, Properties dialog, copy details, go to details.
- Performance view: animated live charts for CPU (overall and per logical processor), memory, every physical disk, network adapters and GPUs; selectable history window; system information panel.
- Startup apps (Run keys, WOW6432Node and Startup folders) with enable/disable through `StartupApproved`, elevating for machine-wide entries.
- Services list with start / stop / restart (UAC prompt when needed), Users/sessions view and a Details tab with a column chooser.
- Settings: 12 theme presets plus a custom theme builder, accent colors, 5 fonts, text size, density, corner radius, animation level (respects reduced motion), backgrounds (gradient, animated aurora, mesh, particles, custom image with blur/dim), glass panels, always on top, start minimized, close to tray, launch at sign-in, update speed, columns, English and Bulgarian.
- Tray icon with live CPU/RAM bars, a mini monitor pop-up, a configurable global hotkey and single-instance behaviour.
- "Replace Task Manager (Ctrl+Shift+Esc)" via Image File Execution Options with a one-click, fully reversible restore.
- NSIS and MSI installers built by GitHub Actions.

[1.0.0]: https://github.com/IvanowGG/nexus-taskmanager/releases/tag/v1.0.0
