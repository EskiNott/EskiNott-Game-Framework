# Real-time desktop recipes

The maintained 3D path uses the actual Three.js WebGPU backend. The frame host, game entry points and packaged inspection contract also work with game-owned presentation. [Rendering decision](adr/0004-three-webgpu-recipes.md)

| Task | API or tool | Verify |
| --- | --- | --- |
| Run the authoritative simulation | Open one game session and implement the fixed-step loop in the game. Start the Electron main process with `session: 'renderer'` and call `startRendererGame` from the renderer. | Drive one real input, then replay the same commands and ticks through headless inspection. Compare the session snapshots. |
| Present a character | Load GLB with the official `GLTFLoader`. Use `AnimationMixer` and separate simulation poses to display motion and action clips. Retain ownership of meshes, materials and textures. | Run the impact inspection and check the visible character, strike alignment and reset. |
| Present a short effect | Use Three.js node materials and TSL for custom materials. Consume sequenced game events and render particles from the presentation clock. | Examine each impact checkpoint and confirm the effect disappears and is cleared on retry. |
| Show UI and play sounds | Read a low-frequency game projection in React DOM. Use one Three.js audio listener and the Web Audio context for hit and background sounds. | Play a run with real input, resize the window, pause and change the volume. Check actual output and cleanup. |
| Save progress | Pass the renderer save adapter to the game's session factory. Store a versioned progress record and validate it before restoring. | Save from the UI, relaunch and load the record. Check the restored state and report invalid data. |
| Capture a frame | Use `captureDesktopInspection` with named checkpoints and a final screenshot path. Commit the UI and call the fence from `createWebGpuFrameFence(device)` after rendering each inspection frame. | Compare headless and desktop state, and open the PNG at each returned frame path. |
| Build an independent consumer | Install the framework tarball and pin the selected Three.js, Electron and build tools in the game. Use electron-vite and electron-builder for the training ground. | Run the packaged game offline with local fonts, assets, required decoders and license notices. Record the backend and platform. |

## Run the reference consumer

Ion Range is the independent training ground. Extract the [reference consumer archive](reference/ion-range-framework-0.4.0.zip) into a directory named `ion-range-framework-0.4.0` to get its Git bundle, matching lockfile and exact framework tarball. The [archived Windows reference](acceptance.md#framework-040-archived-windows-reference) identifies the source revisions and checksums. From the parent directory of the extracted files, run the following commands in a shell.

```sh
git clone --branch main ion-range-framework-0.4.0/ion-range-42bfbc1.bundle Ion-Range
cd Ion-Range
mkdir vendor
cp ../ion-range-framework-0.4.0/package-lock.json .
cp ../ion-range-framework-0.4.0/eskinott-game-framework-0.4.0.tgz vendor/
npm ci
```

When testing a newly packed `0.4.0` archive, refresh the consumer lockfile with `npm install --package-lock-only --ignore-scripts ./vendor/eskinott-game-framework-0.4.0.tgz` before running `npm ci`.

Run `npm run package` to build the app. Set `ESKINOTT_TRAINING_EXECUTABLE` to its executable and `ESKINOTT_TRAINING_OFFLINE=1`, then run `npm run inspect` and `npm run check:play`. Use `npm run check:framework -- --timeout` to verify the package and inspection protocol, and `npm run benchmark` to measure the Windows reference setup.

## Run the art example consumer

Extract the [Ion Range art example archive](reference/ion-range-art-examples.zip) into `ion-range-art-examples`. Its Git bundle contains the game instructions, art direction, and one index of editable UI, model, TSL material, and VFX examples. The bundled framework archive matches the consumer's lockfile.

```sh
git clone --branch main ion-range-art-examples/ion-range.bundle Ion-Range-Art
cd Ion-Range-Art
mkdir vendor
cp ../ion-range-art-examples/vendor/eskinott-game-framework-0.4.0.tgz vendor/
npm ci
npm run package
```

Use the executable and offline settings above with `npm run inspect` to capture the model views, reactor material and impact checkpoints. Use `npm run check:play` to check the UI at the default, 800 × 600, and minimum window sizes. The game README links to the example index. [Art production acceptance](acceptance.md#art-production-acceptance)

### Replay an art acceptance case on Windows

Start from a separate clone for each case. Copy the archive's tarball into its `vendor` directory. In PowerShell from the clone root, set `$verification` to the extracted archive's `verification` directory and choose a case.

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $case = 'ui'
    $files = Join-Path $verification $case
    $build = Get-Content -LiteralPath (Join-Path $files 'build.json') -Raw | ConvertFrom-Json
    git checkout --detach $build.consumerBase
    if ($LASTEXITCODE -ne 0) { throw 'Consumer checkout failed.' }
    git apply (Join-Path $files 'change.patch')
    if ($LASTEXITCODE -ne 0) { throw 'Case patch failed to apply.' }
    if ($build.exampleIndex) {
        Copy-Item -LiteralPath (Join-Path $files $build.exampleIndex) -Destination 'docs/art-examples/index.md'
    }
    npm ci
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
    npm run package
    if ($LASTEXITCODE -ne 0) { throw 'Consumer packaging failed.' }
    $env:ESKINOTT_TRAINING_EXECUTABLE = (Resolve-Path 'release/win-unpacked/EskiNott Training Ground.exe').Path
    $env:ESKINOTT_TRAINING_OFFLINE = '1'
}
```

| Case | Run | Review in the clone's `evidence` directory |
| --- | --- | --- |
| `ui` | `npm run check:play` | Default menu, focused and disabled states at 800 × 600, and `ui-menu-minimum.png`. |
| `model` | `npm run inspect`, then `npm run check:play -- --beacon-800` | The named beacon checkpoints and `beacon-flank-800x600.png`. |
| `material` | `npm run inspect` | The four `reactor-exposed` checkpoints and `impact-end`. Run on an unmodified clone too to compare the baseline and variant at matching ticks. |
| `vfx` | `npm run inspect` | Impact start, peak and end, plus particle counts at pause and retry. |
| `no-match` | `npm run check:play -- --volume-indicators` | The pointer adjustment, keyboard endpoints and 5% steps, minimum window focus, and segment counts in `pause-volume-verification.json`. |

Use `inspection.json` to find the PNG for each named checkpoint.

## Verify a model replacement

From a clean Ion Range checkout, package and inspect the game and save the baseline PNGs and report. Use glTF Transform CLI 4.3.0 to make a Meshopt-compressed replacement for the bundled CC0 operator model.

```sh
npm exec --yes --package=@gltf-transform/cli@4.3.0 -- gltf-transform meshopt assets/RobotExpressive.glb assets/RobotExpressive-meshopt.glb --level medium
```

In `src/presentation.ts`, point the model import at the new GLB, import `MeshoptDecoder` from `three/addons/libs/meshopt_decoder.module.js` and call `setMeshoptDecoder(MeshoptDecoder)` on the `GLTFLoader`. Keep the source GLB and `LICENSES/RobotExpressive.txt`. Record the replacement path and processing command in `assets/manifest.json`. Package the variant, inspect it offline, and compare the operator and its animations with the baseline at the same ticks. The checkpoints should have matching game state.

## Verify an effect change

Keep the baseline `impact-peak` PNG from the same consumer revision. In the [0.4.0 reference consumer](#run-the-reference-consumer), set `impactParticleRadius` in `src/presentation.ts` to `0.105`. In the [art example consumer](#run-the-art-example-consumer), set `impactLook.radius` in `src/impact-look.ts` to `0.105`. Package and inspect the variant offline with the same viewport and scenario. Verify that the particles look larger at the peak, the checkpoint snapshot and active particle count are identical, and the end frame shows no particles.
