// Cars: the velocity-vector physics model and the AI drivers. Pure math, no DOM —
// Node imports this for the smoke test. A car has a heading and a velocity vector;
// each step splits the velocity into forward and lateral parts, steers the heading,
// bleeds the lateral part off with grip (less while drifting), and applies the engine,
// drag, brakes, off-track drag and wall push-back.

import { AI, CAR, TRACK } from './config.js';

export function createCar(driver, track, s, lateral) {
  const p = track.pointAt(s);
  const t = track.tangentAt(s);
  const angle = Math.atan2(t[1], t[0]);
  // Place the car `lateral` units to the left of the centreline.
  const x = p[0] - t[1] * lateral;
  const y = p[1] + t[0] * lateral;
  return {
    driver,
    x,
    y,
    angle,
    vx: 0,
    vy: 0,
    s,
    lap: 1,
    progress: s,
    finished: false,
    finishTime: 0,
    lapStart: 0,
    lapTimes: [],
    bestLap: 0,
    offTrack: false,
    drifting: false,
    speed: 0,
    lapCounted: 0,
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * One physics step. `ctl` is { throttle 0|1, brake 0|1, steer -1..1 }.
 * Returns flags: { drift, offTrack, wall } for effects and sound.
 */
export function stepCar(car, ctl, dt, track) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const px = -fy;
  const py = fx;
  let fwd = car.vx * fx + car.vy * fy;
  let lat = car.vx * px + car.vy * py;

  // Steering: full lock turns less as speed rises, so the car stays drivable at 320.
  const speedAbs = Math.abs(fwd);
  const steerAuthority = 1 / (1 + (speedAbs / 170) * (speedAbs / 170) * 0.4);
  const steer = clamp(ctl.steer, -1, 1);
  car.angle += steer * CAR.steerRate * steerAuthority * clamp(fwd / 60, -1, 1) * dt * (fwd >= 0 ? 1 : -1);

  // Re-split after the heading changed.
  const fx2 = Math.cos(car.angle);
  const fy2 = Math.sin(car.angle);
  const px2 = -fy2;
  const py2 = fx2;
  fwd = car.vx * fx2 + car.vy * fy2;
  lat = car.vx * px2 + car.vy * py2;

  // Engine, brakes, drag.
  if (ctl.throttle) fwd += CAR.accel * dt;
  if (ctl.brake) {
    if (fwd > 5) fwd -= CAR.brake * dt;
    else fwd -= CAR.reverseAccel * dt;
  }
  fwd -= CAR.drag * fwd * Math.abs(fwd) * dt;
  if (!ctl.throttle && !ctl.brake) fwd -= fwd * 0.25 * dt;

  // Drift: hard steering at speed breaks traction — the tail steps out.
  const drifting = Math.abs(steer) > 0.7 && speedAbs > CAR.driftSpeed && fwd > 0;
  const grip = drifting ? CAR.driftGrip : CAR.grip;
  lat *= Math.exp(-grip * dt);

  // Recompose the velocity vector.
  car.vx = fx2 * fwd + px2 * lat;
  car.vy = fy2 * fwd + py2 * lat;

  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);

  // Where am I relative to the track?
  const near = track.nearest(car.x, car.y);
  const absLat = Math.abs(near.lateral);
  const offTrack = absLat > TRACK.halfWidth;
  car.offTrack = offTrack;
  car.drifting = drifting;

  if (offTrack) {
    // Grass drag and a lower top speed off the racing surface.
    const over = fwd > CAR.offTopSpeed ? fwd - CAR.offTopSpeed : 0;
    fwd -= over * 3 * dt;
    car.vx -= car.vx * CAR.offDrag * car.speed * dt * 8;
    car.vy -= car.vy * CAR.offDrag * car.speed * dt * 8;
    car.speed = Math.hypot(car.vx, car.vy);
  }

  // Wall: the runoff's far edge pushes the car back and cuts its speed.
  const wallAt = TRACK.halfWidth + TRACK.runoff;
  let wall = false;
  if (absLat > wallAt) {
    wall = true;
    const t = track.tangentAt(near.s);
    const sign = near.lateral >= 0 ? 1 : -1;
    const nx = -t[1] * sign;
    const ny = t[0] * sign;
    car.x = track.pointAt(near.s)[0] + nx * wallAt;
    car.y = track.pointAt(near.s)[1] + ny * wallAt;
    const outward = car.vx * nx + car.vy * ny;
    if (outward > 0) {
      car.vx -= nx * outward;
      car.vy -= ny * outward;
    }
    car.vx *= CAR.wallKeep;
    car.vy *= CAR.wallKeep;
    car.speed = Math.hypot(car.vx, car.vy);
  }

  // Progress along the track, from the nearest sample (monotonic while racing forward).
  const prevS = car.s;
  car.s = near.s;
  if (prevS > track.length * 0.75 && car.s < track.length * 0.25) {
    // Crossed the start/finish line forward.
    car.lapCounted += 1;
  } else if (prevS < track.length * 0.25 && car.s > track.length * 0.75) {
    car.lapCounted -= 1;
  }
  car.progress = car.lapCounted * track.length + car.s;

  return { drift: drifting, offTrack, wall };
}

/** Keep two cars from occupying the same space: push them apart along the line between them. */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = CAR.length * 0.62;
  if (d >= min || d === 0) return;
  const nx = dx / d;
  const ny = dy / d;
  const push = (min - d) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  // Scrub a little speed off both, along the impact line.
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const j = -rel * 0.35;
    a.vx -= nx * j;
    a.vy -= ny * j;
    b.vx += nx * j;
    b.vy += ny * j;
  }
}

/**
 * The AI driver: follow the racing line with lookahead, brake for corners by curvature,
 * and rubber-band gently toward the player's progress so the field stays a race.
 * Returns { throttle, brake, steer }.
 */
export function aiControl(car, driverIndex, track, playerProgress, dt) {
  const speed = Math.max(0, car.speed);
  const look = Math.max(60, speed * AI.lookahead);
  const target = track.linePoint(car.s, look);
  const dx = target[0] - car.x;
  const dy = target[1] - car.y;
  const wantAngle = Math.atan2(dy, dx);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = clamp(diff * 2.2, -1, 1);

  // Corner speed from the curvature a little ahead: v = K * sqrt(radius).
  let minTarget = CAR.topSpeed;
  for (let ahead = 0; ahead <= 120; ahead += 30) {
    const k = track.smoothedCurvatureAt(car.s + ahead);
    if (k > 0.0004) {
      const v = AI.cornerK / Math.sqrt(k);
      if (v < minTarget) minTarget = v;
    }
  }
  // Rubber-band: behind the player the AI finds a little pace, ahead it gives a little back.
  const gap = playerProgress - car.progress;
  const band = clamp(gap / AI.bandRange, -1, 1);
  const factor = 1 + (band > 0 ? band * AI.bandUp : band * AI.bandDown);
  const pace = AI.pace[driverIndex] ?? 1;
  const targetSpeed = Math.min(CAR.topSpeed, minTarget) * factor * pace;

  const throttle = speed < targetSpeed ? 1 : 0;
  const brake = speed > targetSpeed + 6 ? 1 : 0;
  return { throttle, brake, steer };
}

/** The same driver for the player's car in staged screenshots: full pace, no rubber-band. */
export function autopilotControl(car, track, pace = 1) {
  const speed = Math.max(0, car.speed);
  const look = Math.max(60, speed * AI.lookahead);
  const target = track.linePoint(car.s, look);
  const dx = target[0] - car.x;
  const dy = target[1] - car.y;
  const wantAngle = Math.atan2(dy, dx);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = clamp(diff * 2.2, -1, 1);
  let minTarget = CAR.topSpeed;
  for (let ahead = 0; ahead <= 120; ahead += 30) {
    const k = track.smoothedCurvatureAt(car.s + ahead);
    if (k > 0.0004) {
      const v = AI.cornerK / Math.sqrt(k);
      if (v < minTarget) minTarget = v;
    }
  }
  const targetSpeed = Math.min(CAR.topSpeed, minTarget) * pace;
  return {
    throttle: speed < targetSpeed ? 1 : 0,
    brake: speed > targetSpeed + 12 ? 1 : 0,
    steer,
  };
}
