# Upstream projects

The framework's published manifest declares supported renderer combinations and runtime dependencies. The workspace lockfile records the resolved versions used to build and verify the package. The game template explicitly declares the shared render dependencies and locks them when the game is installed.

| Upstream repository | Packages | Framework use |
| --- | --- | --- |
| [Electron](https://github.com/electron/electron) | Electron | Desktop windows and the sandboxed renderer bridge |
| [electron-vite](https://github.com/alex8088/electron-vite) and [Vite](https://github.com/vitejs/vite) | electron-vite, Vite, Vite React plugin | Development and production builds for the Electron processes |
| [React](https://github.com/facebook/react) | React and React DOM | Game UI and rendering integration |
| [React Three Fiber](https://github.com/pmndrs/react-three-fiber) and [Three.js](https://github.com/mrdoob/three.js) | R3F and Three.js | Directly usable 3D scene and presentation APIs |
| [Rapier](https://github.com/dimforge/rapier) | @dimforge/rapier3d-compat | 3D collisions, spatial queries, and game-defined player controllers in the simulation |
| [Koota](https://github.com/pmndrs/koota) | koota | Per-simulation ECS worlds and native gameplay component and query APIs |
| [HagiCode Steamworks.js](https://github.com/HagiCode-org/steamworks.js) | @hagicode/steamworks.js | Steam lobby invitations, relay access and P2P messages |
| [electron-builder](https://github.com/electron-userland/electron-builder) | electron-builder | Windows x64 game packaging |

The workspace uses npm releases for these projects. The [upstream policy](adr/0001-versioned-framework-reuse.md#上游接入) defines when to use a Git submodule or a maintained fork.

The pinned Koota release supports up to 16 live worlds per process. Each authoritative simulation uses one slot, including games that only use the built-in rules. Close finished headless simulations so later simulations can reuse their slots.

Dependabot proposes updates within the selected Node type and TypeScript major versions. Major upgrades require a coordinated change to the framework workspace, game template, and Windows build checks.
