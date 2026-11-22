# Framework reuse verification

## Local consumers

Run `npm ci`, `npm run build`, and `npm test` from the framework workspace. The build compiles the framework and checks its snapshot types. The rules tests run in Node. The consumer test creates six clean game projects from the template, installs one framework archive in each, and runs each game's tests, scenario and production build.

The 3D side-scroller verifies ground contact, a jump over a collider and reaching an exit. The FPS and TPS ranges verify occlusion, aim and ray hits with different cameras. The RPG verifies interaction range, quest progress, level selection and restoring progress in a fresh session.

On Windows x64, set `ESKINOTT_VERIFY_WINDOWS_PACKAGE=1` before running `npm run verify:consumer` to generate each Windows application bundle and verify the bundled Steam DLL. Set `ESKINOTT_VERIFY_DESKTOP=1` on an interactive desktop to capture the offline scenarios as PNGs and compare their snapshots to the headless runs. With both options enabled, the check also exercises WebGL, movement, enemy attacks, wall collision, interaction, save and reload in the packaged token game. With Steam signed in and an authorized App ID in `ESKINOTT_VERIFY_STEAM_APP_ID`, it also verifies Steam initialization and hosting from the packaged cooperative game.

## Released package and Steam acceptance

1. Publish the verification package with the **Publish framework** workflow. It runs headless rules and package builds with Steam unstarted, installs the published package in independent consumers, and produces a game template artifact with its registry lockfile.
2. Create two independent repositories from the game template and grant each game access to the framework package. Run the template's `npm run configure` command with a unique ID and title for each game. Install with authenticated npm, commit each game's manifest and lockfile, and build its Windows x64 package.
3. Leave the single-player game definition as the token level. For the second game copy `game.ts`, `scene.ts`, `game.test.mjs`, and `scenario.json` from `examples/coop/` to `src/` and use the intended Steam App ID.
4. Exit Steam in the single-player test environment. Start the packaged game, move around the barrier, collect the token, save, and restart to load the progress.
5. On two Windows x64 machines signed into different Steam accounts, run the packaged cooperative game. The host starts a Steam session and invites the guest. Verify arrival through the Steam invite, confirm both players can see each other move, and activate both switches with different players. Both games should show the same completed state.
6. Record the framework version and results with the framework release. The publication workflow adds the stable npm tag to the same verification archive after the Windows and Steam reuse acceptance for that version.

## Updates

The framework's Dependabot configuration opens PRs for tracked upstream npm and GitHub Actions updates. Framework CI builds and tests the proposed dependency combination. Each game template includes a Dependabot rule for the private framework package. Give Dependabot read access to the package with the game's Dependabot secret before relying on its update PRs.

To check the update chain, merge a framework dependency PR with a passing CI run and publish a new verification package version. Complete the Windows and Steam acceptance, promote that archive to `latest`, and confirm a game pinned to the prior stable version receives a framework upgrade PR. The game uses its pinned version until its own upgrade is merged.
