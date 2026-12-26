# EskiNott Game Framework

## Project goal

Build an AI-First TypeScript framework for 3D desktop games on macOS, Linux, and Windows. The framework serves games with different rules and player models, including games without a player character.

The public game entry point must support command-driven games with plain TypeScript state. Games choose how to advance their state and may use ECS or physics. Each game implements its own gameplay and progression.

Games can use the Electron integration and choose their renderer. Single-player projects must be able to install and package without the Steam SDK. Games can opt in to native Steam multiplayer on platforms where it has been verified.

Provide stable entry points for agents to launch a game with game-defined startup settings, send inputs, inspect game-provided state and errors, and capture screenshots.

## Reuse model

Each game lives in its own repository and pins the framework package published to GitHub Packages. The framework integrates upstream projects and provides the shared development infrastructure. Each game owns its rules, levels, and content.

- [Framework reuse](docs/adr/0001-versioned-framework-reuse.md)
- [Package delivery and updates](docs/adr/0002-private-package-delivery.md)

### Agent development workflow

- [Agent art production workflow decision](docs/adr/0006-agent-art-production-workflow.md)
- [Dual-track data contract and controlled write-back](docs/adr/0007-dual-track-data-and-dev-writeback.md)
- [Electron dual-mode dev workbench and companions](docs/adr/0008-electron-dev-workbench-and-companions.md)
- [Packaged art-production entry](packages/framework/agent/skills/art-production/SKILL.md)
- [Packaged dev-workbench entry](packages/framework/agent/skills/dev-workbench/SKILL.md)
- [Run the art example consumer](docs/recipes.md#run-the-art-example-consumer)

Use `@eskinott/game-framework/devtools` for dual-track data validation, companion registration, in-memory overlays, and replay export, and `@eskinott/game-framework/devtools-preload` (dev builds only) for the optional main-process bridge enabled via `startDesktop({ devtools })`.

For visual asset work, point the game's agent instructions to the `art-production` entry in the installed framework package. The game keeps its art direction and editable examples in its own repository.

The [standalone game template](https://github.com/EskiNott/EskiNott-Game-Template) is the starting point for new game repositories.

### Real-time desktop 3D

- [Three.js WebGPU for the maintained 3D recipe](docs/adr/0004-three-webgpu-recipes.md)
- [Renderer-owned sessions and live inspection for real-time desktop games](docs/adr/0005-renderer-owned-realtime-session.md)
- [Real-time desktop recipes](docs/recipes.md)

## Use the framework

Install a pinned version of `@eskinott/game-framework` in the game project. A game exports an `OpenGame` factory from its own code. The factory takes game-defined startup input and returns a session with `dispatch`, `snapshot`, and `close`. The game validates the startup input and commands. The snapshot is plain JSON data for the renderer and Agent. Sessions may also provide `step`, `save`, or `load` for inspection.

- **Headless.** Call `runInspection(open, scenario)` from `@eskinott/game-framework/inspection`. A scenario has optional `start` data and a `steps` array. Each step supplies one operation. Use `dispatch` for game-defined input, `checkpoint` for a named snapshot, and `ticks`, `save`, or `load` with the corresponding session methods. The result contains the final snapshot and checkpoints, or an error naming the failed step. The session closes on both paths.
- **Desktop.** Install Electron and call `startDesktop({ title, open, start })` from `@eskinott/game-framework/desktop`. It uses the same game factory. By default it loads `out/renderer/index.html` and a bundled CommonJS preload at `out/preload/index.cjs`. The game can set `rendererFile` and `preload` to its own absolute paths. Bundle `@eskinott/game-framework/preload` for the sandboxed preload. The renderer can read and subscribe to snapshots and dispatch input through `window.eskinott`. The main-process session stays available when a window cancels application quit.
- **Timing.** With `stepMilliseconds`, the desktop host schedules the game's `step` method. The renderer subscription receives updates after a dispatched input or a host-scheduled step. To render changes from a game-owned loop, the renderer can read the current snapshot at its own cadence. Desktop inspection uses the scenario for explicit steps and input.
- **Screenshots.** The renderer signals `window.eskinott.renderReady()` once it has drawn the scenario's final snapshot. Call `captureDesktopInspection({ executable, args, scenario, screenshot })` to run the same scenario in Electron and capture the window. The launcher isolates the app profile and returns the same snapshot, renderer errors and screenshot path after the screenshot is written. If inspection ends early, it returns a failure report. A packaged app can enable this workflow with `allowPackagedInspection`.
- **Integrations.** Add optional peers in the consuming game. Install `electron-vite` to use the framework's renderer-neutral build configuration. Its production content security policy allows same-origin scripts and assets, local workers and WebAssembly compilation. Games can import Koota and Rapier directly or through the framework's `ecs` and `physics` exports. The game selects its renderer and packager.

### Renderer-owned desktop sessions

Set `session: 'renderer'` on `startDesktop` to let the renderer open the game session. In the game window, use `startRendererGame({ open, mount })` from `@eskinott/game-framework/renderer` with the same sandboxed preload. The renderer receives the game-defined startup input and a scoped progress adapter for a single local JSON record. The game owns its realtime loop, rendering, assets and UI. When mounting for inspection, let the scenario own time and supply the view's draw method and optional presentation-tick callback. Resolve the view draw after preparing the visible objects and completing the renderer work for that frame. The host waits for the view and captures the composited game and UI.

The Three.js recipe checks for the WebGPU backend after initialization. Pass its WebGPU device to `createWebGpuFrameFence` from the same renderer export. Call the returned function after rendering each inspection frame to wait for the device's submitted GPU work.

The browser-safe `@eskinott/game-framework/inspection-browser` provides the same scenario executor without Node startup dependencies. Each checkpoint and final result takes an independent copy of the plain JSON snapshot. Invalid values such as non-finite numbers, undefined properties and circular references fail with the affected field path. On the renderer-owned path, named checkpoints also produce PNGs. Timeouts and renderer errors fail the run. The report associates the snapshot, scenario tick count, presentation revision, optional game metrics, and PNG for each frame. The standalone launcher still returns the final screenshot. See the [real-time recipes](docs/recipes.md) for a runnable consumer.

### Steam

Install `@hagicode/steamworks.js` at the version declared by the framework and unpack its native files in the production application. Import `openSteam`, `prepareSteamOverlay` and `lobbyFromArguments` from `@eskinott/game-framework/steam`. The game decides when to initialize Steam, handles invites and launch arguments, supplies lobby capacity, and polls and sends its own JSON messages. Calling `leave()` during `host()` or `join()` releases any lobby returned by that request and rejects its promise on a late success. A new request can start after the pending SDK call settles. Close the adapter when the game run ends. The framework's desktop host and single-player package path do not install or initialize Steam.

- [Upstream projects](docs/upstreams.md)
- [Framework and desktop verification](docs/acceptance.md)

## Run locally

Use Node.js 24 or newer and npm.

```sh
npm ci
npm run build
npm test
```

`npm run build` compiles the framework and checks the snapshot types. `npm test` covers the production renderer policy, desktop shutdown, Steam lobby lifecycle and inspection.

## Project layout

- `packages/framework/` provides the shared runtime, Electron integration, and package exports.
- `test/` contains framework-level checks.

GitHub Actions builds and tests the workspace on pushes to `main` and on pull requests. Dependabot checks npm packages and GitHub Actions weekly and opens pull requests for available updates. The publication workflow runs the framework checks before publishing a private package to GitHub Packages.
