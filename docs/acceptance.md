# Framework verification

## Package checks

Run `npm ci`, `npm run build`, and `npm test` from the framework workspace. The build checks the framework and its public snapshot types. The Steam adapter test runs with a mocked SDK.

The **Publish framework** workflow runs these checks before publishing the package to GitHub Packages with the `verification` tag. After the same version passes single-player desktop acceptance on all three platforms, select `latest` and confirm desktop acceptance. The workflow checks that the published tarball integrity matches the locally packed archive before applying the tag.

## Desktop and Steam support

Verify single-player packaging, launch, and Agent inspection in an independent game project on macOS, Linux, and Windows. Declare Steam support separately for each platform after verifying invitations, lobby joins, and state synchronization with the packaged game on real machines.

### Real-time WebGPU path

These criteria apply to the [real-time desktop path](adr/0005-renderer-owned-realtime-session.md). Run the training game as an independent consumer installed from the framework tarball. Verify that a separate core consumer can run with the `/game` export and no optional peers.

- **Playable build.** Run the packaged training game offline with its assets, fonts and license notices included. Use real UI input to start, move, attack, finish a run and retry. Cover victory, defeat, pause, volume changes and save restoration. Verify the animated glTF character, readable HUD at different window sizes, visible hit effects, audible feedback and stable resource counts after repeated scene transitions.
- **Inspection.** Drive matching inputs through headless and controlled desktop runs and compare their key state. Exercise multiple ticks between displays and confirm that hit effects and audio fire once per event and that restart and load reset the presentation. Capture the start, peak and end of one effect with a matching session snapshot and composited window PNG at each checkpoint. Confirm that stale readiness cannot complete a capture and that timeouts and rendering or asset errors fail the inspection.
- **WebGPU.** Record the actual backend after renderer initialization, the adapter, driver, OS and app build. A passing run uses the WebGPU backend. Use a physical GPU for performance measurements.
- **Performance.** Sample 60 seconds of movement and attacks after a warm-up in the packaged game in normal play mode. The Windows reference setup is a Ryzen 7 9700X with a GeForce RTX 5070, a 1920 × 1080 viewport at DPR 1 and a display at 60 Hz or higher. Record frame presentation intervals at p50, p95 and p99 using Chromium compositor presentation timestamps. Require the reference viewport and stable display refresh for the full sample. Reject presentation counts inconsistent with the reported refresh rate. The budget is p95 at or below 18 ms and p99 at or below 25 ms.
- **Reproduction and release.** Verify the documented launch and inspection steps from a clean consumer setup, including one asset or effect change. Record Windows reference results and mark unavailable configurations as unverified. Promotion to `latest` requires single-player desktop smoke tests on Windows, macOS and Linux for the package being promoted.

### Framework 0.4.0 release candidate

Ion Range 0.1.0 installed the framework archive with SHA-256 `7b4668f58813934ab0d978c89bd3f3dc51f6463b300056c736d1a8d01466ed1d`. On Windows 10 x64 with Electron 45.4.1, the packaged application passed offline real-input play, save and reload, audio output, WebGPU startup diagnostics, and live inspection. The impact start, peak and end PNGs passed the scene-content checks and matched the headless state. Real-input verification includes defeat, retry and the final strike and extraction from a saved drill. The asset, font and license files were present in the package.

The reference Windows run measured p50 6.998 ms, p95 7.222 ms and p99 7.611 ms from 60 seconds of Chromium presentation timestamps. The active adapter was an RTX 5070 with driver 32.0.16.2114 at 1920 × 1080, DPR 1 and a stable 144 Hz display mode. The p95 and p99 met the reference budgets.

The Linux x64 package built successfully. The Ubuntu WSL2 smoke run stopped at WebGPU initialization. Native Linux and macOS desktop acceptance remain unverified.

### Framework 0.3.0

The packaged offline app passed on Ubuntu 26.04 x64, macOS 26 arm64, and Windows Server 2025 x64 with Electron 45.4.1. Each runner installed the published framework archive from GitHub Packages in an independent project and built a runnable application bundle with Steam unstarted. The bundle contained no Steam SDK. Normal launch, input, matching headless and desktop state, nonempty screenshots, and invalid input and renderer failure reports passed. The Linux checks ran with Xvfb and ANGLE SwiftShader. [Three-platform verification](https://github.com/EskiNott/EskiNott-Game-Framework/actions/runs/45111808933).

The Windows x64 Steam opt-in bundle loaded Steamworks.js 0.2.0 and created a private lobby through the adapter. Steam invitation, remote lobby join, and game state synchronization across two accounts remain pending. [Steam verification issue](https://github.com/EskiNott/EskiNott-Game-Framework/issues/16).
