// EMBER RIDGE RUSH — every tuning number and colour in one place.
// The race lives in a 2600x1800 world; the camera zooms to fit the window,
// so no rule below depends on the screen size.

export const WORLD = { width: 2600, height: 1800 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps that win the race. */
export const LAPS = 3;

/** The track: a closed Catmull-Rom spline through these control points, in race order. */
export const CONTROL_POINTS = [
  [900, 1420], // start/finish straight
  [1400, 1430],
  [2000, 1420], // fast right-hander (bottom-right)
  [2250, 1200], // right side (sweeper)
  [2300, 800],
  [2100, 500], // top-right corner
  [1700, 430], // top straight
  [1400, 430], // hairpin approach (turns north)
  [1380, 270], // hairpin bulb, west side
  [1300, 130], // hairpin apex (tight)
  [1220, 270], // hairpin bulb, east side
  [1200, 430], // back onto the top straight
  [800, 420], // top straight, west end
  [650, 600], // top-left corner
  [700, 780], // chicane (left side S)
  [620, 960], // chicane
];

export const TRACK = {
  halfWidth: 75,
  runoff: 260,
  /** Sampled points along the spline; spacing ends up near 5 units. */
  samples: 1100,
};

/** Car physics. Speeds are world units per second; the HUD shows them as km/h 1:1. */
export const CAR = {
  length: 46,
  width: 22,
  /** Engine acceleration at standstill, units/s^2. */
  accel: 400,
  /** Quadratic drag that sets the top speed: accel = drag * top^2. */
  drag: 400 / (400 * 400),
  brake: 620,
  reverseAccel: 140,
  maxReverse: 90,
  topSpeed: 400,
  /** Steering: radians of heading change per second at full lock and full speed. */
  steerRate: 5.0,
  /** Lateral grip: how fast sideways velocity bleeds off (per second). */
  grip: 15,
  /** Grip while drifting (hard steering at speed). */
  driftGrip: 5.0,
  /** Above this speed, hard steering breaks traction and starts a drift. */
  driftSpeed: 170,
  /** Off-track: extra drag and the lower top speed the grass enforces. */
  offDrag: 0.0016,
  offTopSpeed: 205,
  /** Wall: speed kept after the push-back. */
  wallKeep: 0.55,
};

export const AI = {
  /** Lookahead along the racing line, seconds of travel. */
  lookahead: 0.55,
  /** Corner-speed law: v = K * sqrt(radius). K = 24; measured min corner speed ~178. */
  cornerK: 24,
  /** Rubber-band: how much the AI's top speed bends toward the player's progress. */
  bandUp: 0.12,
  bandDown: 0.1,
  bandRange: 900,
  /** Per-driver pace spread, so the field does not run in lockstep. */
  pace: [1.0, 0.985, 1.0, 0.97],
};

export const DRIVERS = [
  { name: 'EMBER', number: 7, color: '#ff7a1a', dark: '#c85a08', isPlayer: true },
  { name: 'AZURE', number: 12, color: '#2f7bff', dark: '#1c4fb0', isPlayer: false },
  { name: 'JADE', number: 23, color: '#22b573', dark: '#0f7a48', isPlayer: false },
  { name: 'VIOLET', number: 44, color: '#9b59d0', dark: '#6d34a0', isPlayer: false },
];

/** Grid slots behind the start line, in metres behind it and sideways. */
export const GRID = [
  { back: 30, side: -38 },
  { back: 30, side: 38 },
  { back: 78, side: -38 },
  { back: 78, side: 38 },
];

export const COUNTDOWN = { step: 0.8, goHold: 3.5 };

export const PALETTE = {
  grass: '#3d7a37',
  grassDark: '#356b30',
  runoff: '#c9b18a',
  asphalt: '#3a3f46',
  asphaltEdge: '#e8e8e8',
  curb: '#d8443c',
  curbWhite: '#f2f2f2',
  startLine: '#f2f2f2',
  grandstand: '#8a6f4d',
  grandstandRoof: '#b8452f',
  trees: '#2a5c26',
  hudPanel: 'rgba(12, 16, 22, 0.72)',
  text: '#f4f6f8',
  muted: '#b9c0c9',
  gold: '#f2c94c',
  panel: '#171d26',
  panelEdge: '#2c3542',
  smoke: 'rgba(220, 220, 220, 0.55)',
  skid: 'rgba(20, 20, 20, 0.5)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best lap is kept between visits (this browser only). */
export const BEST_KEY = 'ember-ridge-rush.best-lap';
