# EskiNott Game

Use Node.js 24 or newer. This game consumes a fixed version of the private EskiNott framework package.

## Start developing

Authorize your npm client for the EskiNott scope on GitHub Packages with a classic PAT that has read access to the package and the read:packages scope. Give this game repository Actions access to the framework package. Add the same read-only scope as the game's ESKINOTT_PACKAGES_TOKEN Dependabot secret to enable framework upgrade PRs.

Choose a unique lowercase game ID and title once, then commit the updated manifest and lockfile.

```sh
npm run configure -- my-studio-star-garden "Star Garden"
npm ci
npm run dev
```

Use `npm install` when working from the framework's template source without a lockfile. Run `npm test` to exercise the level without Steam or a window, `npm run typecheck` to check types, and `npm run package:win` to build a Windows x64 installer. Keep the ID stable across releases. It determines the installer identity, the local save namespace, and the game's identity in Steam lobbies.

`src/game.ts` defines the authority's rules and progress. `src/scene.ts` contains shared level geometry and presentation data. `src/renderer/src/world.tsx` renders the scene with React Three Fiber. The renderer reads session snapshots through the preload bridge and sends game commands to the framework.

Use WASD or the arrow keys to move, E to collect the token, and F to attack the enemy within range. Save and Load persist token collection. Enemy position and health are live simulation state.

## Extend gameplay

Use the example in `src/game.ts` to define traits with `@eskinott/game-framework/ecs`, which exports the framework's pinned Koota API. `gameplay.initialize` spawns entities in the simulation's world. `gameplay.commands` maps action names to handlers, and `gameplay.step` runs after player movement, interactions, and custom commands on each fixed tick.

Send `{ type: 'gameplay', action: 'attack' }` via the game client or headless simulation. Action names match keys in `gameplay.commands` and can contain up to 128 characters. Commands can include a JSON `payload` that handlers validate before applying game rules. The simulation supplies the acting player and processes up to 16 custom commands for each player per tick.

Use `snapshot.write` to read the world and produce the data the renderer and Steam guests need, and `snapshot.read` to validate a received snapshot. Snapshot and save writers leave the world unchanged. `readState` validates saved progress before loading it. `initialState` and `interact` provide the default progress, and `save.write` and `save.restore` let a game persist selected ECS data. Both formats use plain JSON data.

Define `physics.initialize` to add level colliders. `physics.createPlayer` can replace the default planar controller. Import the pinned `Rapier` API and `createPlanarPlayer` from `@eskinott/game-framework/physics`. A controller returns its Rapier body and a `step` method that runs before each physics tick. Its optional `close` method releases controller resources. The simulation owns body removal, world stepping, and world disposal. Custom controllers and spawns with a height produce player snapshot positions with `y`. Gameplay command handlers and `gameplay.step` can query the stepped Rapier world through `frame.physics`.

Give an interaction target a `y` coordinate when it belongs to a particular floor. Target selection and interaction validation then use 3D distance. Targets that omit `y` use horizontal distance and the default renderer places their markers at the default player height.

## Inspect a level

Run the bundled scenario from an installed game project. The headless command returns JSON with the final snapshot and named checkpoints. Use `--screenshot` with a built game to capture the same final state from its Electron renderer. The desktop result includes the PNG path on successful capture and any collected renderer errors, including errors before the first frame. Both commands use temporary saves and a fresh offline session.

```sh
npm run --silent inspect -- src/scenario.json
npm run build
npm run --silent inspect -- src/scenario.json --screenshot inspection.png
```

A scenario has a `level` matching a game definition ID and an ordered `steps` array. Each step has one operation.

```json
{
  "level": "eskinott-game",
  "steps": [
    { "dispatch": { "type": "move", "direction": { "x": 1, "z": 0 } } },
    { "ticks": 12 },
    { "checkpoint": "after-moving" },
    { "save": true },
    { "load": true }
  ]
}
```

`dispatch` sends the same commands as the game client. `ticks` advances the authority. `checkpoint` records a snapshot, and `save` and `load` exercise the project's progress format. Failures report the error in JSON and exit nonzero. Register additional levels in `src/level-variants.ts`. The scene renderer can read `view.level` to choose which geometry to display.

## Steam cooperation

Set ESKINOTT_STEAM_APP_ID in the application's environment or configure the Steam App ID in the game definition. The desktop runtime attempts Steam initialization before creating the game window. A player can start hosting with Host on Steam and send an invite through the Steam overlay. If Steam was unavailable at launch, Enable Steam retries the connection. A Steam launch with a lobby invitation is also supported.

Steam cooperation requires two Windows x64 machines, a signed-in Steam account on each, the same game ID and Steam App ID, and compatible command and snapshot formats. The token level's session snapshots include token progress and enemy state. Use the App ID assigned to the game for distribution.

Each Steam game message, including its replicated snapshot, supports up to 32 KiB of serialized data. Keep shared runtime state small and keep level assets in the game package.
