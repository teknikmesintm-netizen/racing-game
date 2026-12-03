// The circuit: a closed Catmull-Rom spline through the control points, sampled at even
// arc-length steps so distance along the track (s) is a fair measure of progress.
// Everything here is pure math — no DOM, no canvas — so Node can import it for smoke tests.

import { CONTROL_POINTS, TRACK } from './config.js';

// Centripetal Catmull-Rom: the parameter steps grow with sqrt(chord length), so uneven
// control-point spacing cannot make the spline overshoot and kink.
function centripetalParams(p0, p1, p2, p3) {
  const d01 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const d12 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  const d23 = Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
  const t0 = 0;
  const t1 = t0 + Math.pow(d01, 0.5);
  const t2 = t1 + Math.pow(d12, 0.5);
  const t3 = t2 + Math.pow(d23, 0.5);
  return [t0, t1, t2, t3];
}

function catmullRom(p0, p1, p2, p3, t) {
  const [t0, t1, t2, t3] = centripetalParams(p0, p1, p2, p3);
  const tt = t1 + (t2 - t1) * t;
  const lerp = (a, b, ta, tb, x) => {
    const f = (x - ta) / (tb - ta || 1);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  };
  const a1 = lerp(p0, p1, t0, t1, tt);
  const a2 = lerp(p1, p2, t1, t2, tt);
  const a3 = lerp(p2, p3, t2, t3, tt);
  const b1 = lerp(a1, a2, t0, t2, tt);
  const b2 = lerp(a2, a3, t1, t3, tt);
  return lerp(b1, b2, t1, t2, tt);
}

function catmullRomTangent(p0, p1, p2, p3, t) {
  // Finite difference on the spline itself: exact enough for a tangent.
  const e = 0.001;
  const a = catmullRom(p0, p1, p2, p3, Math.max(0, t - e));
  const b = catmullRom(p0, p1, p2, p3, Math.min(1, t + e));
  return [b[0] - a[0], b[1] - a[1]];
}

function splinePoint(u) {
  const n = CONTROL_POINTS.length;
  const scaled = ((u % 1) + 1) % 1 * n;
  const i = Math.floor(scaled) % n;
  const t = scaled - Math.floor(scaled);
  const p0 = CONTROL_POINTS[(i - 1 + n) % n];
  const p1 = CONTROL_POINTS[i];
  const p2 = CONTROL_POINTS[(i + 1) % n];
  const p3 = CONTROL_POINTS[(i + 2) % n];
  return catmullRom(p0, p1, p2, p3, t);
}

function splineTangent(u) {
  const n = CONTROL_POINTS.length;
  const scaled = ((u % 1) + 1) % 1 * n;
  const i = Math.floor(scaled) % n;
  const t = scaled - Math.floor(scaled);
  const p0 = CONTROL_POINTS[(i - 1 + n) % n];
  const p1 = CONTROL_POINTS[i];
  const p2 = CONTROL_POINTS[(i + 1) % n];
  const p3 = CONTROL_POINTS[(i + 2) % n];
  return catmullRomTangent(p0, p1, p2, p3, t);
}

export function createTrack() {
  // Dense raw samples first, then re-sample at even arc length.
  const RAW = 4000;
  const raw = [];
  let total = 0;
  for (let i = 0; i <= RAW; i += 1) {
    const p = splinePoint(i / RAW);
    if (i > 0) total += Math.hypot(p[0] - raw[i - 1][0], p[1] - raw[i - 1][1]);
    raw.push(p);
  }
  const length = total;
  const count = TRACK.samples;
  const step = length / count;
  const points = [];
  const tangents = [];
  let rawIndex = 0;
  let acc = 0;
  for (let k = 0; k < count; k += 1) {
    const target = k * step;
    while (rawIndex < RAW - 1 && acc + Math.hypot(raw[rawIndex + 1][0] - raw[rawIndex][0], raw[rawIndex + 1][1] - raw[rawIndex][1]) < target) {
      acc += Math.hypot(raw[rawIndex + 1][0] - raw[rawIndex][0], raw[rawIndex + 1][1] - raw[rawIndex][1]);
      rawIndex += 1;
    }
    const seg = Math.hypot(raw[rawIndex + 1][0] - raw[rawIndex][0], raw[rawIndex + 1][1] - raw[rawIndex][1]) || 1;
    const f = Math.min(1, Math.max(0, (target - acc) / seg));
    const x = raw[rawIndex][0] + (raw[rawIndex + 1][0] - raw[rawIndex][0]) * f;
    const y = raw[rawIndex][1] + (raw[rawIndex + 1][1] - raw[rawIndex][1]) * f;
    points.push([x, y]);
    const tx = raw[rawIndex + 1][0] - raw[rawIndex][0];
    const ty = raw[rawIndex + 1][1] - raw[rawIndex][1];
    const tl = Math.hypot(tx, ty) || 1;
    tangents.push([tx / tl, ty / tl]);
  }
  // Curvature at each sample, from the turn of the tangent over a window ahead and behind.
  const curvature = new Float64Array(count);
  const WIN = 6;
  for (let i = 0; i < count; i += 1) {
    const a = tangents[(i - WIN + count) % count];
    const b = tangents[(i + WIN) % count];
    const cross = a[0] * b[1] - a[1] * b[0];
    const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]));
    const turn = Math.atan2(cross, dot);
    curvature[i] = turn / (2 * WIN * step);
  }

  // Smoothed curvature: a box blur of |curvature| over +/-16 samples (~+/-75 units).
  // A driver brakes for the corner's average radius, not for the spline's local kink
  // at a control point, and the car cuts those kinks slightly on the racing line.
  const smoothedCurvature = new Float64Array(count);
  {
    const W = 16;
    for (let i = 0; i < count; i += 1) {
      let sum = 0;
      for (let k = -W; k <= W; k += 1) sum += Math.abs(curvature[(i + k + count) % count]);
      smoothedCurvature[i] = sum / (2 * W + 1);
    }
  }

  const ds = length / count;

  function wrapS(s) {
    let v = s % length;
    if (v < 0) v += length;
    return v;
  }

  function indexAt(s) {
    return Math.floor(wrapS(s) / ds) % count;
  }

  function pointAt(s) {
    const i = indexAt(s);
    const f = (wrapS(s) - i * ds) / ds;
    const a = points[i];
    const b = points[(i + 1) % count];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }

  function tangentAt(s) {
    const i = indexAt(s);
    const f = (wrapS(s) - i * ds) / ds;
    const a = tangents[i];
    const b = tangents[(i + 1) % count];
    const x = a[0] + (b[0] - a[0]) * f;
    const y = a[1] + (b[1] - a[1]) * f;
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  }

  function curvatureAt(s) {
    return curvature[indexAt(s)];
  }

  function smoothedCurvatureAt(s) {
    return smoothedCurvature[indexAt(s)];
  }

  /** Distance along the track of the nearest sampled point to (x, y), plus lateral offset. */
  function nearest(x, y) {
    // Coarse pass over every 8th sample, then refine around the best.
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < count; i += 8) {
      const dx = points[i][0] - x;
      const dy = points[i][1] - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    for (let k = -10; k <= 10; k += 1) {
      const i = (best + k + count) % count;
      const dx = points[i][0] - x;
      const dy = points[i][1] - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    const p = points[best];
    const t = tangents[best];
    // Signed lateral offset: positive to the left of travel.
    const lateral = (x - p[0]) * -t[1] + (y - p[1]) * t[0];
    return { s: best * ds, lateral, dist: Math.sqrt(bestD) };
  }

  /** The racing line: the centreline eased toward the inside of corners. */
  function linePoint(s, ahead) {
    const k = curvatureAt(s + ahead);
    const shift = Math.max(-30, Math.min(30, -k * 9000));
    const p = pointAt(s + ahead);
    const t = tangentAt(s + ahead);
    return [p[0] - t[1] * shift, p[1] + t[0] * shift];
  }

  return {
    length,
    count,
    points,
    tangents,
    curvature,
    ds,
    wrapS,
    pointAt,
    tangentAt,
    curvatureAt,
    smoothedCurvatureAt,
    nearest,
    linePoint,
  };
}
