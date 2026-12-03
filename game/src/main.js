// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between title, countdown, race, paused and finish screens.
//
// ?seed=N fixes the random effects. ?shot=cover|start|battle|finish (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.

import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, PHASE_COUNTDOWN, PHASE_FINISH, PHASE_RACE, PHASE_TITLE } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_FINISH, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';
import { createAudio } from './audio.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '0') || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, readBest());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastBeep = 4;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.unlock();
    world.reset(seed);
    world.startCountdown();
    screen = SCREEN_COUNTDOWN;
    lastBeep = 4;
    announce('Countdown. Three, two, one, go.');
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_COUNTDOWN || screen === SCREEN_FINISH || screen === SCREEN_PAUSED)) {
      startRace();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_FINISH)) {
      startRace();
    } else if (actions & ACTION_PAUSE && (screen === SCREEN_PLAY || screen === SCREEN_COUNTDOWN)) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = world.state.phase === PHASE_COUNTDOWN ? SCREEN_COUNTDOWN : SCREEN_PLAY;
      announce('Racing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) return;
    if (world.state.phase === PHASE_COUNTDOWN) {
      const events = world.step(STEP, { throttle: 0, brake: 0, steer: 0 }, false);
      const shown = world.state.countdownShown;
      if (shown !== lastBeep) {
        lastBeep = shown;
        if (shown >= 1 && shown <= 3) audio.countdownBeep(false);
        else if (shown <= 0) audio.countdownBeep(true);
      }
      return;
    }
    const ctl = { throttle: input.throttle(), brake: input.brake(), steer: input.steer() };
    const events = world.step(STEP, ctl, false);
    const player = world.state.player;
    audio.engine(player.speed, true);
    audio.skid(!!events.drift);
    if (events.wall) audio.wallThud();
    if (world.state.phase === PHASE_FINISH) {
      screen = SCREEN_FINISH;
      if (world.state.bestLap > 0 && (best === 0 || world.state.bestLap < best)) {
        best = world.state.bestLap;
        saveBest(best);
      }
      const place = world.state.results.find((r) => r.driver.isPlayer);
      announce(`Finished. ${place ? `You placed ${place.position} of 4` : 'Race over'}. Best lap ${best.toFixed(3)} seconds.`);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE) {
      renderer.draw(world.state, SCREEN_TITLE, best);
      return;
    }
    if (screen === SCREEN_PAUSED) {
      renderer.draw(world.state, SCREEN_PAUSED, best);
      accumulator = 0;
      return;
    }
    while (accumulator >= STEP) {
      step();
      accumulator -= STEP;
      if (screen === SCREEN_FINISH) break;
    }
    const drawScreen = world.state.phase === PHASE_COUNTDOWN ? SCREEN_COUNTDOWN : screen === SCREEN_FINISH ? SCREEN_FINISH : SCREEN_PLAY;
    renderer.draw(world.state, drawScreen, best);
  }

  // Leaving the tab pauses a running race rather than letting cars drive unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (screen === SCREEN_PLAY || screen === SCREEN_COUNTDOWN)) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Ember Ridge Rush. Press Enter to start the race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
