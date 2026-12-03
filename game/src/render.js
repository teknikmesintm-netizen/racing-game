// Drawing only: the world's state and the current screen in, pixels out.
// Camera zoom is min(W/1250, H/720) clamped [0.6, 1.05], so a car is ~46 px at 1280x720.

import { CAR, COUNTDOWN, FONT, LAPS, PALETTE, TRACK, WORLD } from './config.js';
import { createRandom } from './random.js';
import { PHASE_COUNTDOWN, PHASE_FINISH, PHASE_RACE, PHASE_TITLE } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_FINISH = 'finish';
export const SCREEN_PAUSED = 'paused';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function fmtTime(t) {
  if (!t || !Number.isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, w: 1280, h: 720 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.w = window.innerWidth;
    view.h = window.innerHeight;
    view.scale = clamp(Math.min(window.innerWidth / 1250, window.innerHeight / 720), 0.6, 1.05);
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? '700 ' : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  // Trees, placed once with a fixed seed, clear of the track.
  let trees = null;
  function buildTrees(track) {
    if (trees) return trees;
    const rnd = createRandom(20261202);
    trees = [];
    for (let i = 0; i < 90; i += 1) {
      const x = 60 + rnd() * (WORLD.width - 120);
      const y = 60 + rnd() * (WORLD.height - 120);
      const near = track.nearest(x, y);
      if (Math.abs(near.lateral) < TRACK.halfWidth + TRACK.runoff + 60) continue;
      // Keep the grandstand lawn clear.
      if (x > 700 && x < 1900 && y > 1520 && y < 1700) continue;
      trees.push({ x, y, r: 16 + rnd() * 14 });
    }
    return trees;
  }

  function drawTrack(state) {
    const track = state.track;
    const pts = track.points;
    // Grass with mowing stripes.
    context.fillStyle = PALETTE.grass;
    context.fillRect(0, 0, WORLD.width, WORLD.height);
    context.fillStyle = PALETTE.grassDark;
    for (let y = 0; y < WORLD.height; y += 240) {
      context.fillRect(0, y, WORLD.width, 120);
    }
    // Trees.
    for (const t of buildTrees(track)) {
      context.fillStyle = PALETTE.trees;
      context.beginPath();
      context.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(0,0,0,0.18)';
      context.beginPath();
      context.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.55, 0, Math.PI * 2);
      context.fill();
    }
    // Runoff: a wide pale band under the asphalt.
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? context.moveTo(x, y) : context.lineTo(x, y)));
    context.closePath();
    context.strokeStyle = PALETTE.runoff;
    context.lineWidth = (TRACK.halfWidth + TRACK.runoff) * 2;
    context.stroke();
    // Asphalt.
    context.strokeStyle = PALETTE.asphalt;
    context.lineWidth = TRACK.halfWidth * 2;
    context.stroke();
    // Edge lines.
    context.strokeStyle = PALETTE.asphaltEdge;
    context.lineWidth = 4;
    for (const side of [-1, 1]) {
      context.beginPath();
      for (let i = 0; i <= pts.length; i += 1) {
        const p = pts[i % pts.length];
        const t = track.tangents[i % pts.length];
        const x = p[0] - t[1] * side * (TRACK.halfWidth - 4);
        const y = p[1] + t[0] * side * (TRACK.halfWidth - 4);
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
    }
    // Red/white curbs where the track bends hard.
    for (let i = 0; i < pts.length; i += 6) {
      if (Math.abs(track.curvature[i]) < 0.0016) continue;
      const p = pts[i];
      const t = track.tangents[i];
      const side = track.curvature[i] > 0 ? -1 : 1;
      const x = p[0] - t[1] * side * (TRACK.halfWidth + 3);
      const y = p[1] + t[0] * side * (TRACK.halfWidth + 3);
      context.fillStyle = Math.floor(i / 6) % 2 === 0 ? PALETTE.curb : PALETTE.curbWhite;
      context.save();
      context.translate(x, y);
      context.rotate(Math.atan2(t[1], t[0]));
      context.fillRect(-8, -7, 16, 14);
      context.restore();
    }
    // Centre dashed line.
    context.strokeStyle = 'rgba(255,255,255,0.35)';
    context.lineWidth = 3;
    context.setLineDash([26, 34]);
    context.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? context.moveTo(x, y) : context.lineTo(x, y)));
    context.closePath();
    context.stroke();
    context.setLineDash([]);
    // Start/finish chequered line.
    const sp = track.pointAt(0);
    const st = track.tangentAt(0);
    context.save();
    context.translate(sp[0], sp[1]);
    context.rotate(Math.atan2(st[1], st[0]));
    for (let r = 0; r < 2; r += 1) {
      for (let c = 0; c < 10; c += 1) {
        context.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
        context.fillRect(-6, -TRACK.halfWidth + c * 15, 12, 15);
      }
    }
    context.restore();
    // Grandstand along the start straight (south side).
    context.save();
    context.translate(1250, 1620);
    context.fillStyle = PALETTE.grandstand;
    context.fillRect(-260, 0, 520, 46);
    context.fillStyle = PALETTE.grandstandRoof;
    context.fillRect(-275, -14, 550, 16);
    context.fillStyle = '#e8dcc0';
    for (let row = 0; row < 2; row += 1) {
      for (let c = 0; c < 26; c += 1) {
        const cols = ['#e74c3c', '#f2c94c', '#4fc3f7', '#f4f6f8', '#9b59d0'];
        context.fillStyle = cols[(c + row * 3) % cols.length];
        context.beginPath();
        context.arc(-248 + c * 20, 12 + row * 18, 6, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.restore();
  }

  function drawSkids(state) {
    context.fillStyle = PALETTE.skid;
    for (const s of state.skids) {
      context.save();
      context.translate(s.x, s.y);
      context.rotate(s.angle);
      context.fillRect(-CAR.length / 2, -CAR.width / 2 + 3, CAR.length, 4);
      context.fillRect(-CAR.length / 2, CAR.width / 2 - 7, CAR.length, 4);
      context.restore();
    }
  }

  function drawSmoke(state) {
    for (const s of state.smoke) {
      const a = Math.max(0, s.life / s.max);
      context.fillStyle = `rgba(225, 225, 225, ${0.5 * a})`;
      context.beginPath();
      context.arc(s.x, s.y, s.size * (1.6 - a * 0.6), 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawCar(car) {
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.angle);
    // Shadow.
    context.fillStyle = 'rgba(0,0,0,0.30)';
    context.beginPath();
    context.ellipse(2, 4, CAR.length / 2 + 2, CAR.width / 2 + 2, 0, 0, Math.PI * 2);
    context.fill();
    // Body.
    const grad = context.createLinearGradient(-CAR.length / 2, 0, CAR.length / 2, 0);
    grad.addColorStop(0, car.driver.dark);
    grad.addColorStop(0.5, car.driver.color);
    grad.addColorStop(1, car.driver.dark);
    context.fillStyle = grad;
    context.beginPath();
    context.roundRect(-CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 7);
    context.fill();
    // Nose + spoiler.
    context.fillStyle = car.driver.dark;
    context.fillRect(CAR.length / 2 - 7, -CAR.width / 2 + 2, 5, CAR.width - 4);
    context.fillRect(-CAR.length / 2 - 3, -CAR.width / 2 - 2, 5, CAR.width + 4);
    // Cockpit.
    context.fillStyle = '#10151c';
    context.beginPath();
    context.roundRect(-6, -8, 14, 16, 5);
    context.fill();
    // Wheels.
    context.fillStyle = '#0c0e11';
    for (const [wx, wy] of [[-14, -11], [12, -11], [-14, 11], [12, 11]]) {
      context.fillRect(wx - 5, wy - 3, 10, 6);
    }
    // Number.
    context.fillStyle = '#fff';
    context.font = `700 13px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(car.driver.number), -CAR.length / 2 + 12, 0.5);
    context.restore();
    // Off-track dust puff handled by smoke; drifters get a marker ring when player.
    if (car.driver.isPlayer && car.drifting) {
      context.strokeStyle = 'rgba(255,255,255,0.5)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(car.x, car.y, 34, 0, Math.PI * 2);
      context.stroke();
    }
  }

  function drawMinimap(state, x, y, w, h) {
    context.save();
    context.fillStyle = 'rgba(12,16,22,0.72)';
    context.beginPath();
    context.roundRect(x, y, w, h, 10);
    context.fill();
    const sx = w / WORLD.width;
    const sy = h / WORLD.height;
    const ox = x + 8;
    const oy = y + 8;
    const iw = w - 16;
    const ih = h - 16;
    const kx = iw / WORLD.width;
    const ky = ih / WORLD.height;
    const pts = state.track.points;
    context.strokeStyle = '#e8e8e8';
    context.lineWidth = 3;
    context.beginPath();
    pts.forEach(([px, py], i) => {
      const mx = ox + px * kx;
      const my = oy + py * ky;
      if (i === 0) context.moveTo(mx, my);
      else context.lineTo(mx, my);
    });
    context.closePath();
    context.stroke();
    for (const car of state.cars) {
      context.fillStyle = car.driver.color;
      context.beginPath();
      context.arc(ox + car.x * kx, oy + car.y * ky, car.driver.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = '#fff';
      context.lineWidth = 1.5;
      context.stroke();
    }
    context.restore();
  }

  function drawHud(state, screen) {
    const player = state.player;
    const vw = view.w;
    const vh = view.h;
    const z = view.scale;
    // Panels are drawn in screen space (after resetTransform).
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    // Top-left: lap + position.
    context.fillStyle = PALETTE.hudPanel;
    context.beginPath();
    context.roundRect(14, 14, 190, 86, 10);
    context.fill();
    text(`LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 30, 50, 30, PALETTE.text, 'left', true);
    text(`POS ${player.position || 1}/4`, 30, 84, 24, player.position === 1 ? PALETTE.gold : PALETTE.text, 'left', true);
    // Top-center: race time + best lap.
    context.fillStyle = PALETTE.hudPanel;
    context.beginPath();
    context.roundRect(vw / 2 - 130, 14, 260, 62, 10);
    context.fill();
    text(fmtTime(state.raceTime), vw / 2, 44, 26, PALETTE.text, 'center', true);
    text(`BEST ${fmtTime(state.bestLap || player.bestLap)}`, vw / 2, 68, 15, PALETTE.muted, 'center');
    // Top-right: speed.
    context.fillStyle = PALETTE.hudPanel;
    context.beginPath();
    context.roundRect(vw - 204, 14, 190, 100, 10);
    context.fill();
    const kmh = Math.round(Math.max(0, player.speed));
    text(`${kmh}`, vw - 28, 58, 40, PALETTE.text, 'right', true);
    text('km/h', vw - 28, 84, 16, PALETTE.muted, 'right');
    const frac = clamp(player.speed / 320, 0, 1);
    context.fillStyle = '#2c3542';
    context.beginPath();
    context.roundRect(vw - 190, 94, 162, 10, 5);
    context.fill();
    context.fillStyle = frac > 0.85 ? '#e5534b' : PALETTE.gold;
    context.beginPath();
    context.roundRect(vw - 190, 94, 162 * frac, 10, 5);
    context.fill();
    // Minimap bottom-right.
    drawMinimap(state, vw - 214, vh - 164, 200, 150);
    // Controls hint bottom-left.
    text('Arrows/WASD drive · P pause · R restart · M mute', 16, vh - 14, 14, 'rgba(244,246,248,0.75)', 'left');
    context.restore();
  }

  function drawCountdown(state) {
    const n = state.countdownShown;
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    const cx = view.w / 2;
    const cy = view.h / 2 - 40;
    if (state.phase === PHASE_COUNTDOWN && n >= 1 && n <= 3) {
      context.fillStyle = 'rgba(12,16,22,0.55)';
      context.beginPath();
      context.arc(cx, cy, 74, 0, Math.PI * 2);
      context.fill();
      text(String(n), cx, cy + 34, 96, '#ff5a3c', 'center', true);
    } else if (state.goTimer > 0) {
      // Full brightness for the first 1.5 s of GO, then fade out.
      const a = state.goTimer > 2 ? 1 : clamp(state.goTimer / 1.5, 0.3, 1);
      context.globalAlpha = a;
      text('GO!', cx, cy + 34, 96, '#37d67a', 'center', true);
      context.globalAlpha = 1;
    }
    context.restore();
  }

  function drawPanel(title, lines, prompt, heightOverride) {
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    const w = 620;
    const h = heightOverride || 92 + lines.length * 44;
    const x = (view.w - w) / 2;
    const y = (view.h - h) / 2;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x, y, w, h, 14);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.stroke();
    text(title, view.w / 2, y + 56, 40, PALETTE.text, 'center', true);
    lines.forEach((line, i) => {
      // Shrink a long line until it fits inside the panel instead of spilling over it.
      let size = 22;
      context.font = `${size}px ${FONT}`;
      while (size > 15 && context.measureText(line).width > w - 48) {
        size -= 1;
        context.font = `${size}px ${FONT}`;
      }
      text(line, view.w / 2, y + 92 + i * 44, size, PALETTE.muted, 'center');
    });
    text(prompt, view.w / 2, y + h - 26, 20, PALETTE.gold, 'center');
    context.restore();
  }

  function drawResults(state) {
    const lines = state.results.map((r, i) => {
      const medal = i === 0 ? '🥇 ' : i === 1 ? '🥈 ' : i === 2 ? '🥉 ' : '    ';
      return `${medal}${r.driver.name} #${r.driver.number}   ${fmtTime(r.time)}   best ${fmtTime(r.bestLap)}`;
    });
    const height = 92 + lines.length * 44;
    drawPanel('FINISH', lines, 'Press ENTER to race again', height);
  }

  function drawTitle(state, best) {
    const lines = [
      'Top-down circuit racing — 3 laps, 4 cars, one ridge to rule.',
      'Drive with ← ↑ ↓ → or W A S D.  P pauses, R restarts, M mutes.',
      best > 0 ? `Best lap: ${fmtTime(best)}` : 'No best lap yet — set one.',
    ];
    drawPanel('EMBER RIDGE RUSH', lines, 'Press ENTER to start');
  }

  /** Paint one frame. `screen` is one of the SCREEN_* constants; `best` is the stored best lap. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#0b0e13';
    context.fillRect(0, 0, canvas.width, canvas.height);
    // Camera follows the player, clamped inside the world so no backdrop shows past its edge.
    const player = state.player || state.cars[0];
    const vw = view.w / view.scale;
    const vh = view.h / view.scale;
    const cx = vw >= WORLD.width ? WORLD.width / 2 : clamp(player.x, vw / 2, WORLD.width - vw / 2);
    const cy = vh >= WORLD.height ? WORLD.height / 2 : clamp(player.y, vh / 2, WORLD.height - vh / 2);
    context.setTransform(view.scale, 0, 0, view.scale, view.w / 2 - cx * view.scale, view.h / 2 - cy * view.scale);
    drawTrack(state);
    drawSkids(state);
    drawSmoke(state);
    for (const car of state.cars) drawCar(car);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, best);
      return;
    }
    drawHud(state, screen);
    if (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY) drawCountdown(state);
    if (screen === SCREEN_FINISH) drawResults(state);
    if (screen === SCREEN_PAUSED) drawPanel('Paused', ['The race will wait for you.'], 'Press P to resume');
  }

  resize();
  if (typeof window !== 'undefined') window.addEventListener('resize', resize);
  return { draw, resize, view };
}
