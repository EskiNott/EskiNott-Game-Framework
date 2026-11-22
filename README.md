# EskiNott Game Framework

Desktop 3D starter using Electron, React, React Three Fiber, Three.js, and TypeScript. The starter scene renders a rotating torus knot and includes a control to pause or resume it.

## Run locally

Use Node.js 24 or newer and npm.

```sh
npm ci
npm run dev
```

Run `npm run build` to type-check and build the application. Run `npm start` after a build to preview it in Electron.

## Project layout

- `src/main/` creates and manages the Electron window.
- `src/renderer/` contains the React UI and the React Three Fiber scene.

GitHub Actions builds the app on pushes to `main` and on pull requests. Dependabot checks npm packages and GitHub Actions weekly and opens pull requests for available updates.
