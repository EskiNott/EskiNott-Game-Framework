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

`src/game.ts` defines the authority's rules and progress. `src/scene.ts` contains shared level geometry and presentation data. The React renderer reads session snapshots through the preload bridge, builds the scene with React Three Fiber, and sends game commands to the framework.

Use WASD or the arrow keys to move, E to collect the token, and F to attack the enemy within range. Save and Load persist token collection. Enemy position and health are live simulation state.

## Extend gameplay

Use the example in `src/game.ts` to define traits with `@eskinott/game-framework/ecs`, which exports the framework's pinned Koota API. `gameplay.initialize` spawns entities in the simulation's world. `gameplay.commands` maps action names to handlers, and `gameplay.step` runs after player movement, interactions, and custom commands on each fixed tick.

Send `{ type: 'gameplay', action: 'attack' }` via the game client or headless simulation. Action names match keys in `gameplay.commands` and can contain up to 128 characters. Commands can include a JSON `payload` that handlers validate before applying game rules. The simulation supplies the acting player and processes up to 16 custom commands for each player per tick.

Use `snapshot.write` to read the world and produce the data the renderer and Steam guests need, and `snapshot.read` to validate a received snapshot. Snapshot and save writers leave the world unchanged. `readState` validates saved progress before loading it. `initialState` and `interact` provide the default progress, and `save.write` and `save.restore` let a game persist selected ECS data. Both formats use plain JSON data.

## Steam cooperation

Set ESKINOTT_STEAM_APP_ID in the application's environment or configure the Steam App ID in the game definition. The desktop runtime attempts Steam initialization before creating the game window. A player can start hosting with Host on Steam and send an invite through the Steam overlay. If Steam was unavailable at launch, Enable Steam retries the connection. A Steam launch with a lobby invitation is also supported.

Steam cooperation requires two Windows x64 machines, a signed-in Steam account on each, the same game ID and Steam App ID, and compatible command and snapshot formats. The token level's session snapshots include token progress and enemy state. Use the App ID assigned to the game for distribution.

Each Steam game message, including its replicated snapshot, supports up to 32 KiB of serialized data. Keep shared runtime state small and keep level assets in the game package.
