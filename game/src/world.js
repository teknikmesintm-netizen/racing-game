// The race: countdown, laps, positions, the finish, smoke and skid marks.
// No drawing and no browser in here — step() advances one fixed step and the caller
// reads state. The renderer and the screenshots both drive the same world.

import { CAR, COUNTDOWN, DRIVERS, GRID, LAPS, STEP, TRACK } from './config.js';
import { aiControl, autopilotControl, collideCars, createCar, stepCar } from './cars.js';
import { createTrack } from './track.js';

export const PHASE_TITLE = 'title';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACE = 'race';
export const PHASE_FINISH = 'finish';

export function createWorld(random) {
  const track = createTrack();
  const cars = [];
  const smoke = [];
  const skids = [];
  const state = {
    track,
    cars,
    smoke,
    skids,
    phase: PHASE_TITLE,
    countdown: 0,
    countdownShown: 4,
    raceTime: 0,
    results: [],
    finishedCount: 0,
    player: null,
    bestLap: 0,
    goTimer: 0,
    seed: 0,
    /** The staged screenshots drive the player a touch slower (0.975) so it runs 3rd. */
    playerPace: 1,
  };

  function reset(seed) {
    state.seed = seed || 0;
    cars.length = 0;
    smoke.length = 0;
    skids.length = 0;
    state.results = [];
    state.finishedCount = 0;
    state.raceTime = 0;
    state.countdown = 0;
    state.countdownShown = 4;
    state.goTimer = 0;
    state.playerPace = 1;
    state.phase = PHASE_TITLE;
    for (let i = 0; i < DRIVERS.length; i += 1) {
      const slot = GRID[i];
      const car = createCar(DRIVERS[i], track, track.wrapS(-slot.back), slot.side);
      car.lap = 1;
      car.lapStart = 0;
      cars.push(car);
    }
    state.player = cars[0];
  }

  function startCountdown() {
    state.phase = PHASE_COUNTDOWN;
    state.countdown = 0;
    state.countdownShown = 4;
    state.raceTime = 0;
    for (const car of cars) {
      car.vx = 0;
      car.vy = 0;
      car.speed = 0;
      car.lap = 1;
      car.lapCounted = 0;
      car.progress = car.s;
      car.finished = false;
      car.finishTime = 0;
      car.lapTimes = [];
      car.bestLap = 0;
      car.lapStart = 0;
    }
    state.results = [];
    state.finishedCount = 0;
  }

  function positions() {
    const order = [...cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    for (let i = 0; i < order.length; i += 1) order[i].position = i + 1;
    return order;
  }

  /**
   * Re-seat the cars on the grid: `order` lists driver indices in slot order
   * (slot 0 is front-left). Used by the staged screenshots so the player starts
   * at the back and races through the field.
   */
  function placeOnGrid(order) {
    for (let slot = 0; slot < order.length; slot += 1) {
      const car = cars[order[slot]];
      const slotDef = GRID[slot];
      const s = track.wrapS(-slotDef.back);
      const p = track.pointAt(s);
      const t = track.tangentAt(s);
      car.x = p[0] - t[1] * slotDef.side;
      car.y = p[1] + t[0] * slotDef.side;
      car.angle = Math.atan2(t[1], t[0]);
      car.vx = 0;
      car.vy = 0;
      car.speed = 0;
      car.s = s;
      car.lapCounted = 0;
      car.progress = s;
    }
    positions();
  }

  function finishCar(car) {
    car.finished = true;
    car.finishTime = state.raceTime;
    state.results.push({
      driver: car.driver,
      time: car.finishTime,
      bestLap: car.bestLap,
      position: state.results.length + 1,
    });
    state.finishedCount += 1;
    if (car.bestLap > 0 && (state.bestLap === 0 || car.bestLap < state.bestLap)) state.bestLap = car.bestLap;
    if (state.finishedCount === cars.length) state.phase = PHASE_FINISH;
  }

  /** One fixed step. `input` drives the player ({throttle, brake, steer}); AI drives the rest. */
  function step(dt, input, autopilotPlayer) {
    if (state.phase === PHASE_COUNTDOWN) {
      state.countdown += dt;
      const shown = 3 - Math.floor(state.countdown / COUNTDOWN.step);
      if (shown !== state.countdownShown) {
        state.countdownShown = shown;
      }
      if (state.countdown >= COUNTDOWN.step * 3) {
        state.phase = PHASE_RACE;
        state.goTimer = COUNTDOWN.goHold;
        state.raceTime = 0;
      }
      return { countdown: state.countdownShown };
    }
    if (state.phase !== PHASE_RACE) return {};

    state.raceTime += dt;
    if (state.goTimer > 0) state.goTimer -= dt;

    const events = { drift: false, wall: false, offTrack: false };
    const playerProgress = state.player.progress;
    for (let i = 0; i < cars.length; i += 1) {
      const car = cars[i];
      if (car.finished) continue;
      let ctl;
      if (car.driver.isPlayer) {
        ctl = autopilotPlayer ? autopilotControl(car, track, state.playerPace) : input;
      } else {
        ctl = aiControl(car, i, track, playerProgress, dt);
      }
      const before = car.lapCounted;
      const fx = stepCar(car, ctl, dt, track);
      if (i === 0) {
        if (fx.drift) events.drift = true;
        if (fx.wall) events.wall = true;
        if (fx.offTrack) events.offTrack = true;
        if (fx.drift && random() < 0.6) {
          smoke.push({ x: car.x, y: car.y, life: 0.7, max: 0.7, size: 10 + random() * 10 });
          if (skids.length < 400) {
            skids.push({ x: car.x, y: car.y, angle: car.angle, life: 6 });
          }
        }
      }
      // Lap bookkeeping: cars start behind the line, so the first crossing is the
      // race start (a ~0 s "lap", ignored); later crossings close real laps.
      if (car.lapCounted > before) {
        const lapTime = state.raceTime - car.lapStart;
        car.lapStart = state.raceTime;
        if (lapTime > 5) {
          car.lapTimes.push(lapTime);
          if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
          car.lap = Math.min(LAPS, car.lap + 1);
          if (car.lapTimes.length >= LAPS) finishCar(car);
        }
      }
    }

    // Car-to-car contact.
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        collideCars(cars[i], cars[j]);
      }
    }

    // Effects age.
    for (let i = smoke.length - 1; i >= 0; i -= 1) {
      smoke[i].life -= dt;
      if (smoke[i].life <= 0) smoke.splice(i, 1);
    }
    for (let i = skids.length - 1; i >= 0; i -= 1) {
      skids[i].life -= dt;
      if (skids[i].life <= 0) skids.splice(i, 1);
    }

    positions();
    return events;
  }

  reset(1);
  return { state, reset, startCountdown, step, positions, placeOnGrid };
}
