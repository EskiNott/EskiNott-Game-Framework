# Upstream projects

The framework's manifest declares optional peers for its integrations. The workspace lockfile records the versions used to build and verify them. Each game installs the integrations and renderer it uses.

| Upstream repository | Packages | Framework use |
| --- | --- | --- |
| [Electron](https://github.com/electron/electron) | Electron | Desktop windows and the sandboxed renderer bridge |
| [electron-vite](https://github.com/alex8088/electron-vite) and [Vite](https://github.com/vitejs/vite) | electron-vite, Vite | Optional build configuration for the Electron processes |
| [Rapier](https://github.com/dimforge/rapier) | @dimforge/rapier3d-compat | Direct access to 3D physics and spatial queries |
| [Koota](https://github.com/pmndrs/koota) | koota | Direct access to ECS worlds, components and queries |
| [HagiCode Steamworks.js](https://github.com/HagiCode-org/steamworks.js) | @hagicode/steamworks.js | Steam lobby invitations, relay access and P2P messages |

The workspace uses npm releases for these projects. The [upstream policy](adr/0001-versioned-framework-reuse.md#上游接入) defines when to use a Git submodule or a maintained fork.

Dependabot proposes updates within the selected Node type and TypeScript major versions. Check major upgrades against the framework build, public types, and Windows CI.
