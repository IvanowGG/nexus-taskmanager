# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [1.1.1] - 2026-12-01

### Fixed
- Startup apps: the list can be scrolled again. Entries below the bottom of the window were unreachable, because the list card shrank to the window height and clipped its rows instead of scrolling; the rows now scroll inside the card under fixed column headers, like Services.
- Startup apps: at the smallest window size the Status column (with the on/off toggles) was cut off on the right; the columns now fit.
- About: at small window heights the header card (logo, version, buttons) was squashed and clipped instead of the page scrolling.
- Root cause for both: page sections are flex items, and a card that clips its corners (`overflow: hidden`) may shrink to nothing in a flex column. Page sections now keep their natural height; only the regions built to scroll on their own fill the window.

### Added
- Playwright layout tests (`npm run test:e2e`, run in CI) that scroll every list page with the mouse wheel at three window sizes and check the last entry is fully visible.
- Demo data: `?startup=N` pads the Startup list for testing long lists.

## [1.1.0] - 2026-12-01

### Added
- About page (sidebar, or `Ctrl+Tab` to it): logo, version, author (Ivailo Ivanov, @IvanowGG), MIT license, and links to the source, releases, changelog and issue tracker.
- Ctrl+Shift+Esc status card in Settings: **Active**, **Another tool active** (with the tool's friendly name, e.g. "Process Explorer", and its command), **Another copy of Nexus** (e.g. a dev build, with "Use this copy"), or **Windows default**.
- A one-time first-run tip that explains Ctrl+Shift+Esc and links straight to the setting.
- Keyboard shortcuts: `Ctrl+Tab` / `Ctrl+Shift+Tab` cycle pages, `Ctrl+N` Run new task, `Ctrl+P` pause/resume, `Shift+F10` context menu, `F1` / `Ctrl+/` shortcuts dialog. `Delete` (end task, asks first) and `Ctrl+F` (search, now also from pages without a list) are listed there too.
- Run new task dialog (from the roadmap): starts a program, folder, document or URL like Win+R, optionally with administrative privileges.
- Title-bar buttons for Run new task and the shortcuts dialog.
- Author, homepage and repository metadata in `package.json`, `Cargo.toml` and the installer config.

### Changed
- Page transitions slide in the direction you move through the sidebar and cross-fade instead of waiting for the old page to leave.
- The Settings side navigation highlights the section you are looking at.
- The Settings "About" section became a "Reset" section with a link to the new About page.
- Disabled primary buttons look unavailable instead of dimmed-but-active.
- The demo data source reports the real app version.

### Fixed
- Dialogs no longer move keyboard focus on every live update (typing in a dialog was interrupted once per refresh).
- The administrator note under the Replace Task Manager buttons no longer sits flush against them.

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

[1.1.1]: https://github.com/IvanowGG/nexus-taskmanager/releases/tag/v1.1.1
[1.1.0]: https://github.com/IvanowGG/nexus-taskmanager/releases/tag/v1.1.0
[1.0.0]: https://github.com/IvanowGG/nexus-taskmanager/releases/tag/v1.0.0
