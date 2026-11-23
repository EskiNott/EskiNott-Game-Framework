# Real-time desktop recipes

The maintained 3D path uses the actual Three.js WebGPU backend. The frame host, game entry points and packaged inspection contract also work with game-owned presentation. [Rendering decision](adr/0004-three-webgpu-recipes.md)

| Task | API or tool | Verify |
| --- | --- | --- |
| Run the authoritative simulation | Open one game session and implement the fixed-step loop in the game. Start the Electron main process with `session: 'renderer'` and call `startRendererGame` from the renderer. | Drive one real input, then replay the same commands and ticks through headless inspection. Compare the session snapshots. |
| Present a character | Load GLB with the official `GLTFLoader`. Use `AnimationMixer` and separate simulation poses to display motion and action clips. Retain ownership of meshes, materials and textures. | Run the impact inspection and check the visible character, strike alignment and reset. |
| Present a short effect | Use Three.js node materials and TSL for custom materials. Consume sequenced game events and render particles from the presentation clock. | Examine each impact checkpoint and confirm the effect disappears and is cleared on retry. |
| Show UI and play sounds | Read a low-frequency game projection in React DOM. Use one Three.js audio listener and the Web Audio context for hit and background sounds. | Play a run with real input, resize the window, pause and change the volume. Check actual output and cleanup. |
| Save progress | Pass the renderer save adapter to the game's session factory. Store a versioned progress record and validate it before restoring. | Save from the UI, relaunch and load the record. Check the restored state and report invalid data. |
| Capture a frame | Use `captureDesktopInspection` with named checkpoints and a final screenshot path. Await the scene and UI draw before the host captures. | Compare headless and desktop state, and open the PNG at each returned frame path. |
| Build an independent consumer | Install the framework tarball and pin the selected Three.js, Electron and build tools in the game. Use electron-vite and electron-builder for the training ground. | Run the packaged game offline with local fonts, assets and license notices. Record the backend and platform. |

## Verify an effect change

Open the Ion Range training ground checkout. Build and inspect it once, then keep a copy of the `impact-peak` PNG listed in the inspection report. In the game's `src/presentation.ts`, change `impactParticleRadius` from `0.072` to `0.105`. Run `npm run build` and `npm run inspect` again with the same viewport and scenario. Verify that the particles look larger at the peak, the checkpoint snapshot and active particle count are identical, and the end frame shows no particles. Restore the original setting if the edit was solely for verification.

The independently delivered Ion Range training ground supplies the runnable examples. From its checkout, use `npm run use:framework -- <framework checkout>` to pack and install the framework, `npm run build` and `npm run inspect` to validate the inspection path, and `npm run package` to build the application. Its README lists the play, failure and performance checks. [Verification criteria](acceptance.md)
