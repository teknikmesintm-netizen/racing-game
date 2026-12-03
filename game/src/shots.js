// The screenshot scenes behind ?shot=cover|start|battle|finish. Each one plays the real
// race forward from a fresh world for a fixed number of steps, the player's car driven by
// the same autopilot the AI uses (at 0.975 pace, so it runs 3rd behind JADE and AZURE),
// at a fixed 1/60 s step — so the frame is what a real race looks like and the same
// seed always gives the same frame.

import { STEP } from './config.js';
import { PHASE_FINISH, PHASE_RACE } from './world.js';
import { SCREEN_COUNTDOWN, SCREEN_FINISH, SCREEN_PLAY } from './render.js';

/** Step the world `seconds` forward with the autopilot driving the player too. */
function playFor(world, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    world.step(STEP, { throttle: 1, brake: 0, steer: 0 }, true);
    if (world.state.phase === PHASE_FINISH) break;
  }
}

/**
 * Step forward in 0.25 s slices until `accept` is true or `maxSeconds` have passed.
 * Returns true when the wanted frame was found.
 */
function playUntil(world, maxSeconds, accept) {
  const slices = Math.round(maxSeconds / 0.25);
  for (let i = 0; i < slices; i += 1) {
    playFor(world, 0.25);
    if (world.state.phase === PHASE_FINISH) return false;
    if (accept(world.state)) return true;
  }
  return false;
}

function report(name, state) {
  const p = state.player;
  // The headless shell prints console messages, so the staging values are visible
  // in the screenshot run's output.
  // eslint-disable-next-line no-console
  console.log(
    `[shot ${name}] time=${state.raceTime.toFixed(2)} lap=${p.lap} pos=${p.position} speed=${Math.round(p.speed)} s=${p.s.toFixed(0)}`,
  );
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * - cover: lap 2, player 3rd, cars bunched in the chicane (~30 s).
 * - start: the grid launching, GO! still flashing, chequered line in view (~2.5 s).
 * - battle: lap 3, player 3rd, cars spread through the sweeper (~38 s).
 * - finish: the race run to the end, results panel up.
 */
export function stageShot(name, world) {
  world.reset(1);
  world.state.playerPace = 0.975;
  // Player starts at the back of the grid (slot 3) and races through the field.
  world.placeOnGrid([2, 1, 3, 0]);
  world.startCountdown();
  // Countdown is 3 x 0.8 s = 2.4 s of stepping before the green light.
  playFor(world, 2.4);

  if (name === 'start') {
    playFor(world, 2.5);
    report(name, world.state);
    return { screen: SCREEN_COUNTDOWN };
  }
  if (name === 'cover') {
    // Lap 2, into the chicane (s ~4200-4600): wait for the cars bunched there.
    playFor(world, 26);
    playUntil(world, 10, (state) => {
      const p = state.player;
      return p.lap === 2 && p.s > 4350 && p.s < 4600;
    });
    report(name, world.state);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'battle') {
    // Lap 3, through the sweeper (s ~1400-2300): wait for the cars bunched there.
    playFor(world, 34);
    playUntil(world, 12, (state) => {
      const p = state.player;
      return p.lap === 3 && p.s > 1300 && p.s < 2400;
    });
    report(name, world.state);
    return { screen: SCREEN_PLAY };
  }
  // finish: run to the end of the race.
  let guard = 0;
  while (world.state.phase !== PHASE_FINISH && guard < 240) {
    playFor(world, 1);
    guard += 1;
  }
  report(name, world.state);
  return { screen: SCREEN_FINISH };
}
