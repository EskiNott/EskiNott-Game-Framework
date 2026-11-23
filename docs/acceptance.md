# Framework verification

## Package checks

Run `npm ci`, `npm run build`, and `npm test` from the framework workspace. The build checks the framework and its public snapshot types. The Steam adapter test runs with a mocked SDK.

The **Publish framework** workflow runs these checks before publishing the package to GitHub Packages with the `verification` tag. After the same version passes single-player desktop acceptance on all three platforms, select `latest` and confirm desktop acceptance. The workflow checks that the published tarball integrity matches the locally packed archive before applying the tag.

## Desktop and Steam support

Verify single-player packaging, launch, and Agent inspection in an independent game project on macOS, Linux, and Windows. Declare Steam support separately for each platform after verifying invitations, lobby joins, and state synchronization with the packaged game on real machines.

### Framework 0.3.0

The packaged offline app passed on Ubuntu 26.04 x64, macOS 26 arm64, and Windows Server 2025 x64 with Electron 45.4.1. Each runner installed the published framework archive from GitHub Packages in an independent project and built a runnable application bundle with Steam unstarted. The bundle contained no Steam SDK. Normal launch, input, matching headless and desktop state, nonempty screenshots, and invalid input and renderer failure reports passed. The Linux checks ran with Xvfb and ANGLE SwiftShader. [Three-platform verification](https://github.com/EskiNott/EskiNott-Game-Framework/actions/runs/45111808933).

The Windows x64 Steam opt-in bundle loaded Steamworks.js 0.2.0 and created a private lobby through the adapter. Steam invitation, remote lobby join, and game state synchronization across two accounts remain pending. [Steam verification issue](https://github.com/EskiNott/EskiNott-Game-Framework/issues/16).
