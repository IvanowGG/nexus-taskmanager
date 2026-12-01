# Contributing

Thanks for helping improve Nexus Task Manager!

## Setup

Requirements: Windows 10/11, Node.js 24+, Rust (stable, 1.95+), WebView2 (preinstalled on Windows 11).

```bash
npm install
npm run tauri dev      # desktop app with hot reload
npm run dev            # UI only, in the browser, with mock data
```

## Before opening a pull request

Run the same checks as CI:

```bash
npm run lint && npm run typecheck && npm test
cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
```

## Guidelines

- Keep platform code in `src-tauri/src/win/` and pure logic in testable modules.
- Anything that touches the registry goes through the `Registry` trait so tests can use `MemRegistry`.
- UI strings live in `src/lib/i18n.ts`; add both English and Bulgarian (the compiler enforces it).
- Use Conventional Commits (`feat:`, `fix:`, `docs:` ...).
