# Contributing to Hatch

A useful bug report starts with a small, reproducible project. Include your Windows version, Hatch version, the manifest field you expected Hatch to read, and the result. Replace personal paths, account names, tokens and environment values with fictional examples. Use the [security policy](SECURITY.md) for sensitive reports.

## Local setup

On Windows x64, install Git, Node.js 24 with npm, stable Rust for MSVC and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). Fork the repository, branch from main and run `npm ci` followed by `npm start`. Use `npm run dev` to preview the sample project without native commands.

## Where to work

- [Scanner](src/lib.rs) and [CLI](src/main.rs) share a read-only report.
- [Native commands](desktop/src) handle folder selection, cloning, installations and launching.
- [React app](main.jsx), [library](Library.jsx) and [onboarding](Onboarding.jsx) render the interface.
- [Website](docs/index.html) is static HTML served by GitHub Pages.

## Before opening a pull request

```powershell
npm test
npm run build
cargo fmt --all --check
cargo test --workspace --locked
cargo clippy --workspace --all-targets --locked -- -D warnings
```

The optional `cargo test -p hatchdesk-desktop public_clone -- --ignored` test downloads a public repository into a temporary directory and scans it. It never launches that project.

Keep user confirmation separate from scanning. Test both successful and rejected inputs. For visual changes, try light and dark mode at 780 × 600 and include screenshots with sample data. Describe what you tested and any remaining uncertainty in your pull request.
