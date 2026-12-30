# Movi

Browser platform of motion games for kids aged about 4 to 13. A webcam on the TV sees the child, the game reacts to
what their body really does. The promise is **"it actually sees you"**. When a feature and that feeling compete, the
feeling wins. The second promise is that it looks stunning.

`PLAN.md` has the architecture, assumptions and risks. `BACKLOG.md` has ideas that must **not** be built yet.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Local server. The camera works on `localhost` without https |
| `npm run check` | Type check, linter, unit tests and build. Run before every commit |
| `npm run test:e2e` | Browser tests against the build (run `npm run build` first) |
| `MOVI_URL=https://… npm run test:e2e` | The same tests against the deployed page |
| `npm run art` | Rebuilds all models and surfaces with Blender (about 4 minutes). `npm run art -- dash` only one part |
| `npm run eval -- recordings/*.json` | Detection numbers for real recordings with the current gesture code |

`?gallery=…` shows single models (developer tool), `?gallery=pets&pose=sleep&face=sleep&only=owl` the pets. Address options: `?sim` keyboard play, `?sim&setup` with calibration, `?debug` debug overlay, `?model=lite` or `full`,
`?people=1` to `3`. The key **D** opens the debug overlay at any time. It lists the keys of the simulated body, records,
runs the guided test and replays files.

## Architecture rules (the linter checks the imports)

- `src/tracking` stands alone. `src/engine` may import tracking. Games may import `engine` and only `tracking/api`, never
  each other, the shell or dev tools. `poseDetector.ts` is the only file that touches MediaPipe.
- A game is a folder in `src/games` with a `manifest.ts`. The shell finds it by itself and never changes for a new game.
- All sources (camera, recording, simulated body) feed the same `PlayerTracker`. Never add a shortcut that bypasses it.
- Every tracking threshold is relative to the player's torso length `T` or in seconds. Never pixels, never frame counts.
- Rendering never waits for tracking. One frame at a time goes to the worker, the newest one, never a queue.
- The detector sees phantoms: furniture was taken for two more people in a real recording of one person. So a second body is never proof of
  a second person, and must neither slow the tracking down nor take over the player.
- Graphics quality goes down before tracking does. Both use the same graphics card: `STEPS` in `quality.ts` gives up beauty, then
  sharpness, and at last draws only one picture per pose. Never compare tracking speed with a fixed number alone: a detector that is
  not `busy` has a slow camera, not a slow computer.

## Product rules

- Never upload, store or log camera images. No analytics, no accounts, no third-party requests, no CDN.
- **Do not update MediaPipe past 0.10.35 without checking.** From 1.0.0 the web bundle posts usage metrics to Google
  (`odml.pa.googleapis.com`). Check with `grep googleapis node_modules/@mediapipe/tasks-vision/vision_bundle.mjs`.
- Spoken hints use only voices with `localService`, because others send the text to a server.
- The camera sign is always visible while the camera runs. Leaving a game stops the camera.
- No full-screen flashing, never more than 3 flashes per second, and respect the "calmer effects" setting.
- Mistakes are funny or cost a little. Never game over, never shame the player.
- Pictures and sounds before text. Everything must be readable from 3 metres. Sizes use the CSS unit `--u`.
- All product text is in `src/i18n` or the game's own `i18n` folder, in English and Czech. The debug overlay is a tool for the
  developer and stays English.
- Original names, characters, sounds and visuals only. Nothing that resembles an existing franchise.
- Every asset is listed in `ASSETS.md` with a licence that allows commercial use.
- Primitive shapes are placeholders. No finished scene may contain them.

## Working rules

- The user asked (27 December 2026) to build M2 to M7 without stopping and to test at the end, with three kids aged 4, 7
  and 10. Hand over with one checklist of at most 6 points. Say which choices are still guesses.
- `ART.md` is the art direction. Look at every picture yourself, list the five weakest things, fix them, repeat.
- Never say tracking "works" or "feels good" because tests pass. Say what was tested on synthetic or recorded data and what
  still needs a real person. Report real numbers, also bad ones.
- Test first for logic. A bug gets a failing test before the fix.
- Look at screenshots yourself before calling anything finished.
- `recordings/` holds body points of real children. It is ignored by git because this repository is public. Keep it so.
- Commit after each working step. The user asked (29 December 2026) not to build on GitHub after every change: put `[skip ci]` in the
  message of every commit that is not the last one, and push once without it when the whole request is done.

## Where the numbers live

Gesture thresholds: `JUMP`, `HOP` (a jump out of a run), `DUCK`, `DODGE` in `bodyGestures.ts`, `SWING`, `PUSH`, `HANDS_UP` in `armGestures.ts`,
run detection in `runDetector.ts`, smoothing in `poseSmoother.ts` and, for lights and hands on the screen, `FOLLOW` in `smoothPoint.ts`, drift in `neutralPose.ts`.
Drawing: `DRAWING` and `PROOF` (is a bright spot a light in the hand or a lamp on the wall) in `airDrawing.ts`, `RECOGNISER` in `recogniser.ts`. Props: `LIGHT` in `light.ts`, `BLADE` in `blade.ts`.
Sword: `SWORD` in `airSword.ts`. Emberwick: `RULES` in `battle.ts`, `REACH` in `lifter.ts`, the magic light in `view/wisp.ts`. Dash & Bonk: `COURSE`, `SPEEDS`, `PARTS`, `FLIGHT` in `course.ts`,
`RULES` in `run.ts`, `STEERING` in `moves.ts`, places `LANDS` in `view/lands.ts`, shape of the ground `HEIGHTS` in `view/terrain.ts`, flying heights `FLY` in `view/props.ts`. Tumbletails: `CARE` in `care.ts`, visit lengths in `visit.ts`,
views and fur layers in `game.ts`. Graphics levels: `QUALITY` in `quality.ts`. Patience with a missing player: `playerLock.ts`.
When to search for everybody: `SearchPolicy` in `timing.ts`. How much of the picture the detector sees: `ROOM` in `playerTracker.ts`.

Browser tests use `drawLess` (every 15th picture), because test machines have no graphics card. They say nothing about speed.

Real webcams often deliver about 15 pictures per second in dim rooms, whatever they promise. The setup then asks for more light, and
recordings note the speed once a second (`speed`).

Known limits: clear jumps need about 10 tracked frames per second, small ones about 15, small ones out of a run about 20 to 30. Spells need
about 15: at 10 only 7 of 10 are understood (synthetic data). `push` relies on depth from a
single camera, which is the least certain value of all.
