# EskiNott Game Framework

## Project goal

Build a TypeScript-driven, AI-First, modular 3D game framework for single-player and multiplayer games, with native Steam multiplayer support.

## Reuse model

Each game starts from a GitHub template, lives in its own repository, and pins a private framework package published to GitHub Packages. The framework integrates upstream projects and provides the shared development infrastructure. Each game owns its rules, levels, and content.

- [Create a game from the GitHub template](https://github.com/EskiNott/EskiNott-Game-Template/generate)
- [Framework reuse and acceptance](docs/adr/0001-versioned-framework-reuse.md)
- [Package delivery and updates](docs/adr/0002-private-package-delivery.md)

## Current implementation

The workspace contains the publishable EskiNott framework package, a desktop renderer demo, and a standalone game template. The template uses the framework for the Electron window, Rapier movement, Koota gameplay, local saves, and optional Steam sessions. The offline template game collects a token and demonstrates enemy pursuit and attacks. The cooperative fixture requires two players to activate different switches.

- [Upstream projects](docs/upstreams.md)
- [Build and reuse verification](docs/acceptance.md)
- [Game template](templates/game/README.md)

## Run locally

Use Node.js 24 or newer and npm.

```sh
npm ci
npm run dev
```

Run `npm run build` to type-check and build the renderer demo. Run `npm start` after a build to preview it in Electron. Run `npm test` to exercise the headless game rules and build both independent game consumers from one packed framework version.

## Project layout

- `packages/framework/` provides the shared runtime, Electron integration, and package exports.
- `src/` contains the renderer demo.
- `templates/game/` provides the standalone game's configuration and entry points.
- `examples/coop/` supplies the cooperative game's scene and rules for reuse verification.

GitHub Actions builds and tests the workspace on pushes to `main` and on pull requests. Dependabot checks npm packages and GitHub Actions weekly and opens pull requests for available updates. The framework publication workflow builds the Windows game consumers before publishing a private package to GitHub Packages.
