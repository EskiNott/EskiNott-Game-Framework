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

Dependabot checks npm packages and GitHub Actions weekly. The Node type definitions follow the minimum supported Node.js major. Windows CI checks the installed framework peers, public types, build and tests on Node.js 24 and 26.


## Maintained Three.js WebGPU recipe

Ion Range is the independent consumer of this recipe. Its lockfile pins Three.js 0.187.0, React DOM 19.3.1, Electron 45.4.1, electron-vite 6.0.0, electron-builder 26.18.0 and Playwright 1.65.1. The packaged app embeds the built JavaScript, GLB, font and license notices. [Recipe index](recipes.md)

- Three.js supplies WebGPU, TSL, official glTF loading and animation, and Web Audio integration. The game verifies the initialized backend. [Three.js WebGPU documentation](https://threejs.org/manual/pages/webgpurenderer)
- React DOM and CSS supply the desktop overlay. Playwright tests player input and electron-builder assembles the desktop application. [Playwright Electron support](https://playwright.dev/docs/api/class-electron)
