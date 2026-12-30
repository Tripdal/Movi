# Backlog

Ideas for later, in this order. **Do not build any of it or prepare for it** until it is asked for.

## Games

1. **Maths gate runner.** Run to the gate with the right answer. A wrong gate costs a little and play continues.
   Movements: run on the spot, step or lean into a lane, jump, duck.
   Reuses: the run-along game with its lanes, gates and level generator, and the difficulty levels for the sums.

2. **Pot lid racer.** Steer with a pot lid, using the angle between both hands. Automatic gas, hands up for nitro.
   Movements: turning an imaginary or real lid, hands up, leaning for drifts.
   Reuses: both hand positions, `handsUp`, `leanX`, and the track and coin logic of the run-along game.

3. **Café cooking game.** Every job is a real movement: chopping, stirring, flipping and serving.
   Movements: quick downward swings, circles, a flick upwards, both arms forward.
   Reuses: `swing`, `push`, the shape recogniser for stirring circles, and grabbing and dropping from the mage game.

4. **Parkour runner.** Third person, over roofs and walls.
   Movements: run on the spot, jump, lean for wall runs, duck to slide.
   Reuses: nearly all of the run-along game: level chunks, reaction time rules, hero copying the player.

5. **2.5D platformer.** 3D world with sideways movement. The camera looks slightly down, so the tops of platforms are visible.
   Movements: step or lean to walk, jump, duck, reach up.
   Reuses: `laneX`, `leanX`, `jump`, `lift` and the hero with blended animation.

6. **Light-gun rail shooter.** For older kids and adults, with aim calibration hidden in the first level.
   Movements: pointing, ducking behind cover, leaning around corners.
   Reuses: the rail camera and encounters of the mage game, prop tracking, and `crouch` for cover.

7. **Fitness and yoga.** For parents, with gentle pose feedback such as "try lifting your arm a little".
   Movements: held poses, squats, side bends, slow flows.
   Reuses: joints from `PlayerInput`, calibration, the recorder for reference poses, and spoken hints.

8. **Dragon flight.** The child turns into a dragon and flies. The spread arms are the wings, and the dragon tilts as the child tilts.
   Movements: arms spread wide, tilting to both sides to steer, bowing or ducking to change height.
   Reuses: the angle between both hands, `leanX`, `crouch`, and the hero copying the player.
   Length: one flight takes 1 to 2 minutes at most, so arms do not get too tired. A short glide now and then helps the youngest.
   To decide: how to climb again (for example standing up straight or flapping).

## Platform

- Subscription at about 5 USD per month, with some games free
- Accounts and payments
- A version for schools
- Using a phone as the camera

## Tracking

- **A fair comparison of pose models.** Only if real tries stay poor after the fixes of 30 December 2026. MediaPipe against MoveNet and
  RTMPose, side by side on a page that runs on the family's own computer with the live camera, because recordings hold no pictures.
  To measure: speed, phantoms, lost hands. Before that: check the licences of the code and of the weights, and that nothing is sent anywhere.
