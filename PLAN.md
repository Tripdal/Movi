# Movi: plan

Movi is a browser platform of motion games for kids aged about 4 to 13. A webcam sits on the TV, the child
stands in front of it, and the game reacts to what their body really does. The promise is **"it actually sees
you"**. When a feature and that feeling compete, the feeling wins.

This file holds the architecture, the assumptions and the risks. `CLAUDE.md` holds the rules and commands.
`BACKLOG.md` holds ideas we deliberately do not build yet.

## Architecture

```
 PoseSource (one of)            tracking pipeline (main thread, pure code)            consumers
┌─────────────────────┐   ┌───────────────────────────────────────────────────┐   ┌───────────────┐
│ camera → pose worker │   │ player lock → smoothing → body metrics → gestures │   │ games         │
│ recording (JSON)     │──▶│        ▲                        ▲                 │──▶│ hand cursor   │
│ simulated (keyboard) │   │   calibration profile ─ slow drift                │   │ debug overlay │
└─────────────────────┘   └───────────────────────────────────────────────────┘   └───────────────┘
     raw landmarks                                                                   PlayerInput API
```

- **One pipeline, three sources.** Camera, recording and keyboard all produce the same raw landmark frames.
  Everything after the source is identical, so tests, replays and keyboard play exercise the real gesture code.
- **`PlayerInput` is the only thing games see**: continuous values, discrete events and joints in player-relative
  units. Raw MediaPipe output never leaves `src/tracking`.
- **The unit of length is the player's own torso** (shoulders to hips, written `T`). No threshold is in pixels, so
  one set of numbers covers a 4-year-old and an adult.
- **Rendering never waits for tracking.** Pose detection runs in a module worker. The main thread sends a frame only
  when the worker is idle, always the newest one, and there is no queue.
- **Games register themselves.** The shell finds `src/games/*/manifest.ts` at build time. A new game is a new folder.
- **Static site.** Vite build with relative paths, deployed to GitHub Pages. No backend.

| Folder | Holds |
|---|---|
| `src/tracking` | camera, worker, filters, player lock, calibration, gestures, `PlayerInput` |
| `src/engine` | game loop, quality levels, audio, storage, translations, hand cursor, shared UI |
| `src/games/*` | one folder per game; may import `tracking` and `engine`, never another game (lint rule) |
| `src/shell` | home, safety and camera setup, settings, running a game, pause and error screens |
| `src/dev` | debug overlay, recorder, replay, guided test, simulated body |

## Decisions worth knowing

- **MediaPipe is pinned to 0.10.35 on purpose.** From 1.0.0 the web package contains a logger that posts usage
  metrics to Google, with no documented way to switch it off. That breaks our "no analytics, no third-party requests"
  rule. 0.10.35 is the newest version without it. A content security policy, a guard in the worker and an
  automated test also check that nothing leaves our own site.
- **Two ways of looking.** Finding up to 3 people, so the lock can tell the player from a sibling, takes MediaPipe 2 to 3
  times as long as following one (measured here without a graphics chip: 224 against 86 ms). So everybody is searched for
  only during calibration, when the player is missing, and while others are in the picture. A player alone is just followed.
- **Pose model:** start with "full", drop to "lite" automatically when detection is too slow.
- **TypeScript 6.0**, because the linter does not support 7 yet.

## Assumptions (cheap to change)

1. Current Chrome or Edge on a laptop is the main target. Firefox and Safari should work but come second.
2. The camera stops when a game is left, as the rules ask. So the home screen is used with mouse or keyboard, and holding
   a hand over a button works from camera setup onwards, including pause and finish screens.
3. Spoken cues use only voices installed on the device, because some browser voices send the text to a server. If there is no
   local Czech or English voice, sounds and pictures carry the message.
4. The first milestones have one player at a time.
5. "Dodge" counts for both a quick lean and a quick side step.
6. When the knees are hidden, any steady bounce of the body counts as running. That is generous on purpose.
7. Titles in use: **Emberwick**, **Dash & Bonk** and **Tumbletails**. Hero: Pim. All cheap to rename, because they are only text.
8. The working name of the platform is "Movi", from the repository.

## Three biggest technical risks

1. **Starting and stopping a drawn stroke (M2).** A webcam cannot feel a button press, and fast hands blur. Plan: three
   interchangeable strategies, a test screen, and a choice based on your kids and not on theory.
2. **Tracking and 3D sharing one weak graphics chip.** Both need the same integrated GPU. Plan: worker, dropped
   frames, a lighter model, graphics quality that drops first, and measuring on your laptop from M1 on.
3. **Small, fast, half-visible bodies.** A 4-year-old close to the TV has no visible feet, moves unpredictably and
   shares the picture with siblings. Plan: use hips and shoulders, body-relative thresholds, a player lock, and tune on
   your recordings. My numbers before that come from synthetic bodies and prove logic, not feel.

## Working titles

- **Mage game:** Emberwick · Sparks of Alderglen · The Lantern Mages · Wandlight Hollow · Runa and the Quiet Bells
- **Run-along game:** Dash & Bonk · Hoppity Trail · Zoomberry Run · Puddle Dash · Tumbletrack

None has had a trademark check yet.

## Milestones

M0 foundation and M1 body tracking are built. On 27 December 2026 we agreed to build everything else in one go and to test
afterwards, instead of stopping after each milestone. Choices that were meant to come from tests with the kids are therefore
first guesses. Each one is a single value or setting, listed under "To be decided by real tests".

| | Contents |
|---|---|
| M2 | Shape recogniser, three ways to start and stop a stroke, light wand, coloured sword, test screen |
| M3 | Emberwick with classic magic: tutorial, five spells, one quest (4 encounters, 3 enemy types, friendly mini-boss), village with one house rebuilt by telekinesis. Finished look on three quality levels |
| M4 | Dash & Bonk: one world, 5 obstacle types, coins, stars, seeded chunks with guaranteed recovery time, 2 to 4 minutes |
| M5 | Battle mage: sword tracking, swings, blocks, close-up enemies |
| M6 | Shadow: sneaking, sidesteps, daggers. Spellbook with more spells, up to 5 equipped |
| M7 | Performance, sound, balancing, loading, error states, final art pass, licence check, rule check |
| Ten places | Asked for on 29 December 2026: ten more levels for Dash & Bonk, each with its own trick, a menu for the place and one for the speed (slow, medium, fast) |
| Tumbletails | Asked for on 28 December 2026: six pets, an in-game hand that follows the child's hand, eight things to do together, hats to unlock |

### What differs from the first brief

- Shapes are compared as 40 ordered points instead of the $P or $Q method. In our measurements with imitated drawings it told the shapes
  apart well, and it knows the direction of a line.
- The battle mage charges a light wave with good hits instead of drawing spells: one hand cannot hold a sword and draw.
- All models are our own. Only surfaces and skies come from outside (Poly Haven, CC0).
- Low quality is slightly above its budget of 200k triangles when shadows are counted: 215k to 318k, 101 to 175 draw calls.

### To be decided by real tests

Each of these is a first guess, made without a child in front of the camera.

| Question | Now | Where |
|---|---|---|
| How does a drawn stroke start and stop? | `auto`: raised hand that moves, short stop ends it. Also built: closed fist, light wand | `strategy` in `airDrawing.ts` |
| How exact must a drawing be? | generous | `RECOGNISER` in `recogniser.ts` |
| How long is the warning before an attack or a hurdle? | per level | `RULES` in `battle.ts` and `run.ts` |
| How fast is the run, how far apart are the hurdles? | per level | `COURSE` in `course.ts` |
| How fast are slow, medium and fast? | 0.72, 1 and 1.38 of the difficulty's speed | `SPEEDS` in `course.ts` |
| How far out must arms be to fly, how high a hand to give light? | arms nearly level, hand well above the shoulder | `RULES.wings`, `RULES.hand` in `run.ts` |
| How long does the boulder take to catch somebody who stands still? | 5.5 s | `RULES.chase` in `run.ts` |
| How far must a hand move before it can press in a new menu? | 7 % of the screen | `MOVED` in `holdTimer.ts` |
| How far must a child step to change the lane? | half a torso | `STEERING` in `moves.ts` |
| Which movement counts as a sword cut? | speed and length | `SWORD` in `airSword.ts` |
| How deep must a small child crouch? | per level | `crouch` in both `RULES` |

Done means: build, types, linter and tests pass; both games can be played from start to finish with simulated input and without
console errors; the deployed page works; the user has one test checklist of at most 6 points.

Targets on real recordings: 9 of 10 clear jumps and ducks, at most 1 false event per minute of ordinary movement, 8 of 10
deliberately drawn spells.
