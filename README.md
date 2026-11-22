# EskiNott Game Framework

## Project goal

Build a TypeScript-driven, AI-First, modular framework for single-player and multiplayer 3D games, with native Steam multiplayer support. Target genres include RPGs, first- and third-person shooters, and side-scrollers set in 3D scenes.

Game projects should be able to replace default gameplay through public interfaces. The framework and game template should provide stable entry points for agents to run a specific level, simulate inputs, inspect game state and errors, and capture screenshots.

Verify genre support with small playable games that build and run independently. Each game exercises representative mechanics and the agent development and debugging workflow.

## Reuse model

Each game starts from a GitHub template, lives in its own repository, and pins a private framework package published to GitHub Packages. The framework integrates upstream projects and provides the shared development infrastructure. Each game owns its rules, levels, and content.

- [Create a game from the GitHub template](https://github.com/EskiNott/EskiNott-Game-Template/generate)
- [Framework reuse and acceptance](docs/adr/0001-versioned-framework-reuse.md)
- [Package delivery and updates](docs/adr/0002-private-package-delivery.md)

## Current implementation

The workspace contains the publishable EskiNott framework package and a standalone game template. The template uses the framework for the Electron window, Rapier movement, Koota gameplay, local saves, and optional Steam sessions. The offline template game collects a token and demonstrates enemy pursuit and attacks. The cooperative fixture requires two players to activate different switches.

- [Upstream projects](docs/upstreams.md)
- [Build and reuse verification](docs/acceptance.md)
- [Game template](templates/game/README.md)

## Run locally

Use Node.js 24 or newer and npm.

```sh
npm ci
npm run build
npm test
```

`npm run build` compiles the framework and checks the snapshot types. `npm test` exercises the headless rules and builds six independent game consumers from one framework package.

## Playable examples

After `npm ci`, generate an independent game with the current local framework archive. Use `offline`, `coop`, `side-scroller`, `fps`, `tps`, or `rpg` as the example name.

```sh
npm run create:example -- side-scroller ../ledge-run
cd ../ledge-run
npm install
npm run dev
```

Each example has a [scenario for agent inspection](templates/game/README.md#inspect-a-level). The side-scroller uses its own controller, FPS and TPS share aiming and hit rules with separate camera views, and the RPG demonstrates quest progress across sessions.

## Project layout

- `packages/framework/` provides the shared runtime, Electron integration, and package exports.
- `templates/game/` provides the standalone game's configuration and entry points.
- `examples/coop/` supplies the cooperative game's scene and rules for reuse verification.
- `examples/side-scroller/`, `examples/shooter/`, and `examples/rpg/` supply the genre examples.

GitHub Actions builds and tests the workspace on pushes to `main` and on pull requests. Dependabot checks npm packages and GitHub Actions weekly and opens pull requests for available updates. The framework publication workflow builds the Windows game consumers before publishing a private package to GitHub Packages.
