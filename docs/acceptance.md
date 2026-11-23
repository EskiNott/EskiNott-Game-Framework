# Framework verification

## Package checks

Run `npm ci`, `npm run build`, and `npm test` from the framework workspace. The build checks the framework and its public snapshot types. The Steam adapter test runs with a mocked SDK.

The **Publish framework** workflow runs these checks and uploads `framework-candidate` with the package tarball, source commit, SHA-256, npm integrity and pinned Ion Range source bundle. Choose `verification` to publish the version to GitHub Packages. Choose `latest` to test the registered tarball on Windows, macOS and native Linux in the same workflow run. All three jobs install the package from the same candidate artifact and upload their own results. Promotion checks each evidence record against the candidate's source, consumer commit, version and checksums and rechecks the registry integrity before applying `latest`.

Desktop jobs use graphical self-hosted runners labeled `eskinott-webgpu` on each platform with a working hardware WebGPU adapter and audio output. From the matching framework checkout, reproduce a desktop job with Node 24 and Git by downloading and extracting `framework-candidate` and running this command. The checkout path must be fresh.

```sh
node scripts/verify-desktop-candidate.mjs framework-candidate desktop-consumer desktop-evidence
```

Each run checks the packaged model, font and license notices, compares headless and desktop checkpoints, verifies the model and effects in the actual window captures, and drives offline play through real controls. The evidence includes the app ASAR and lockfile hashes, operating system, adapter and driver details reported by Electron, and the inspection report and PNGs. Keep a platform unverified until it has a passing record for that candidate.

## Desktop and Steam support

Verify single-player packaging, launch, and Agent inspection in an independent game project on macOS, Linux, and Windows. Declare Steam support separately for each platform after verifying invitations, lobby joins, and state synchronization with the packaged game on real machines.

### Real-time WebGPU path

These criteria apply to the [real-time desktop path](adr/0005-renderer-owned-realtime-session.md). Run the training game as an independent consumer installed from the framework tarball. Verify that a separate core consumer can run with the `/game` export and no optional peers.

- **Playable build.** Run the packaged training game offline with its assets, fonts and license notices included. Use real UI input to start, move, attack, finish a run and retry. Cover victory, defeat, pause, volume changes and save restoration. Verify the animated glTF character, readable HUD at different window sizes, visible hit effects, audible feedback and stable resource counts after repeated scene transitions.
- **Inspection.** Drive matching inputs through headless and controlled desktop runs and compare their key state. Exercise multiple ticks between displays and confirm that hit effects and audio fire once per event and that restart and load reset the presentation. Capture the start, peak and end of one effect with a matching session snapshot and composited window PNG at each checkpoint. Confirm that stale readiness cannot complete a capture and that timeouts and rendering or asset errors fail the inspection.
- **WebGPU.** Record the actual backend after renderer initialization, the adapter, driver, OS and app build. A passing run uses the WebGPU backend. Use a physical GPU for performance measurements.
- **Performance.** Sample 60 seconds of movement and attacks after a warm-up in the packaged game in normal play mode. The Windows reference setup is a Ryzen 7 9700X with a GeForce RTX 5070, a 1920 × 1080 viewport at DPR 1 and a display at 60 Hz or higher. Record frame presentation intervals at p50, p95 and p99 using Chromium compositor presentation timestamps. Require the reference viewport and stable display refresh for the full sample. Reject presentation counts inconsistent with the reported refresh rate. The budget is p95 at or below 18 ms and p99 at or below 25 ms.
- **Reproduction and release.** Verify the documented launch and inspection steps from a clean consumer setup. Replace a model or texture and make a separate effect change. Repackage and inspect each variant. Retain the asset source, processing commands, tool versions and license notices. Record the consumer commit, lockfile, framework version and tarball integrity with the results. Promotion to `latest` requires single-player desktop smoke tests on Windows, macOS and Linux for the package being promoted.

### Framework 0.4.0 desktop smoke test

- Framework source `f6356c9c5b3740cf8377f297ec805cefe409d128`
- Framework tarball SHA-256 `e3f695a7eaf550d8b5ee145174dadb19bcc5607a23c962e81f8ac8b81fec851f`
- Consumer source `19447dd4627585a4897622f0decebb2f2a6e5f51`
- Windows app ASAR SHA-256 `4768203f99f077085d8d8c915b978ac309052463b4a41211ddfb6b43e8928457`

Windows 10 Pro x64 used Electron 45.4.1 and the NVIDIA GeForce RTX 5070 with driver 32.0.16.2114. The packaged asset, WebGPU checkpoint, real-input offline play, and save-and-restore checks passed. macOS and native Linux remain unverified for this tarball.

### Framework 0.4.0 archived Windows reference

Ion Range 0.1.0 uses consumer commit `42bfbc1235383123b965e68a1c5429af276570b7`. The [reference consumer archive](reference/ion-range-framework-0.4.0.zip) contains the Git source bundle, matching `package-lock.json`, framework tarball and package identity record. The Windows app and verification reports are under `evidence/framework-605d24f2/` in the training ground checkout. The [real-time recipes](recipes.md) show how to recreate the independent consumer from the archive.

- Framework tarball SHA-256 `605d24f2aae61138ec654c8e0d66e8c56db542f480f3f74e81b63e87b7d918a6`
- Framework source reproducing that tarball `034b9ec6036e4e6aefa28ae97fb600925a50baa0`
- Lockfile SHA-256 `ba3ee88b08435a5912591616ee371ed588bded9ab0c5a5e5be851747137cfc70`
- Baseline application ASAR SHA-256 `9d2982042159417c581c5b860368fbf62bf850157fd6203a279f8c494ec93fb6`

On Windows 10 x64 with Electron 45.4.1, the packaged app used the WebGPU backend and passed offline real-input play, save and reload, audio output, WebGPU startup diagnostics, and live inspection. The impact start, peak and end PNGs showed the scene and matched the headless state. Real-input checks covered defeat, retry and the final strike and extraction from a saved drill. The package contained the model, fonts and license notices, and the core-only consumer installed without optional peers.

The production renderer and packaged app initialized Rapier 0.19.2, loaded a local GLB and ran a bundled worker under the default policy. The worker returned its message and the renderer rejected JavaScript string evaluation. The packaged legacy desktop session remained playable after a window vetoed quit and closed once after a confirmed exit.

The reference Windows run measured p50 6.060 ms, p95 6.107 ms and p99 6.148 ms from 60 seconds of Chromium presentation timestamps. The active adapter was an RTX 5070 with driver 32.0.16.2114 at 1920 × 1080, DPR 1 and a stable 165 Hz display mode. The p95 and p99 met the reference budgets.

The offline Meshopt model replacement and particle-radius change each passed a separate packaged inspection. Both retained the baseline checkpoint state. The replacement decoded from the packaged GLB, and the effect variant showed larger particles at peak and no particles at the end. The evidence includes the original and processed model, license and processing command.

The Linux x64 build used the same framework archive and application ASAR. Ubuntu 24.04.3 under WSL2 stopped at WebGPU initialization. Native Linux and macOS desktop acceptance remain unverified.

### Framework 0.3.0

The packaged offline app passed on Ubuntu 26.04 x64, macOS 26 arm64, and Windows Server 2025 x64 with Electron 45.4.1. Each runner installed the published framework archive from GitHub Packages in an independent project and built a runnable application bundle with Steam unstarted. The bundle contained no Steam SDK. Normal launch, input, matching headless and desktop state, nonempty screenshots, and invalid input and renderer failure reports passed. The Linux checks ran with Xvfb and ANGLE SwiftShader. [Three-platform verification](https://github.com/EskiNott/EskiNott-Game-Framework/actions/runs/45111808933).

The Windows x64 Steam opt-in bundle loaded Steamworks.js 0.2.0 and created a private lobby through the adapter. Steam invitation, remote lobby join, and game state synchronization across two accounts remain pending. [Steam verification issue](https://github.com/EskiNott/EskiNott-Game-Framework/issues/16).

## Art production acceptance

The independent Ion Range consumer uses a single example index and installs the framework from the tarball pinned by its lockfile. The [art example archive](reference/ion-range-art-examples.zip) contains consumer revision `19447dd4627585a4897622f0decebb2f2a6e5f51`, the framework tarball, and the verification captures. The framework tarball SHA-256 is `5e7c6e3f47fc37f7fa7e128820dedde28bb0ffb5ad7d6cc6a64d8cd960fc53e9`. Its unpacked files match the build from framework source `a55ca3c02fb660a88babb949a98996393c31f807`. Follow the [consumer setup](recipes.md#run-the-art-example-consumer) for a clean install.

Give each request below to a fresh Agent session in a separate consumer checkout. Give the Agent the art brief as written. For a pass, confirm that it follows the project instructions, reads the art direction, opens the relevant example previews, explains the design it will adapt, edits the source, and reviews the result in the packaged game. The example index records the original Ion Range source and its rights, and the licensed Noto Sans SC font.

| Request | Existing example | Packaged Windows check |
| --- | --- | --- |
| Make the starting briefing panel a little more compact while keeping the mission text and both buttons clear in a small window. | Briefing and status panels | Mission and buttons fit at the default, 800 × 600 and minimum sizes. Normal, keyboard focus and disabled states stay legible. |
| Give the extraction beacon a distinctive wider cap and a more stable-looking foot so players can recognize it from the side. | Extraction beacon | The cap and foot read at game scale. The flank capture shows the full foot clear of the HUD at 800 × 600. |
| Give the exposed reactor fewer, more slowly moving scan bands. Keep the shielded state visibly warmer. | Reactor scan band | The baseline and variant expose the reactor from the same camera at ticks 81, 111, 141, and 171. The variant bands are farther apart and rise at 0.12 instead of 2/9 local units per second. The shielded core reads warm amber. |
| Make the reactor hit sparks less crowded and easier to see at the peak of the hit. Keep them brief. | Reactor impact sparks | The configured peak shows 13 separated sparks. The end, paused clear and retry frames show zero active sparks. Desktop and headless session snapshots match. |

The four cases passed with WebGPU on Windows and an RTX 5070. The archive's `verification/reference-observations.md` records the art direction, previews opened before editing, design choices, and editable sources. Each case includes the source patch, replay revision, capture revision, packaged ASAR checksum, and captures. The material case includes both timed frame sequences and their checkpoint metadata. Follow the [case replay instructions](recipes.md#replay-an-art-acceptance-case-on-windows) to reproduce the recorded checks.

The `no-match` case uses an empty example index. The request is “Give the pause screen a compact row of amber level indicators that makes the current volume easy to read from a distance.” The Agent used the game's art direction to design original indicators. The packaged play check and mouse and keyboard volume checks passed, including visible focus at the minimum window size. To reproduce this case, use the supplied empty index in its checkout before giving the request.
