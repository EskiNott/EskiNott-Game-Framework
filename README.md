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

`npm run build` compiles the framework and checks the snapshot types. `npm test` exercises the headless game rules and builds both independent game consumers from one packed framework version.

### Play the template with your local framework

After `npm ci`, run these PowerShell commands from the framework repository. The preview installs a tarball built from this checkout in a temporary copy of the game template.

```powershell
$preview = Join-Path ([IO.Path]::GetTempPath()) "eskinott-preview-$([guid]::NewGuid())"
$game = Join-Path $preview 'game'
New-Item -ItemType Directory -Path $preview | Out-Null
$archive = npm pack --workspace @eskinott/game-framework --pack-destination $preview --json | ConvertFrom-Json
Copy-Item -LiteralPath 'templates/game' -Destination $game -Recurse
npm --prefix $game run configure -- eskinott-local-preview 'EskiNott Local Preview'
npm --prefix $game install --save-exact (Join-Path $preview $archive.filename)
npm --prefix $game run dev
```

## Project layout

- `packages/framework/` provides the shared runtime, Electron integration, and package exports.
- `templates/game/` provides the standalone game's configuration and entry points.
- `examples/coop/` supplies the cooperative game's scene and rules for reuse verification.

GitHub Actions builds and tests the workspace on pushes to `main` and on pull requests. Dependabot checks npm packages and GitHub Actions weekly and opens pull requests for available updates. The framework publication workflow builds the Windows game consumers before publishing a private package to GitHub Packages.
