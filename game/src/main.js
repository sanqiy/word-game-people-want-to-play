// Boot and the one loop: the game is turn-based, so there is no animation loop —
// every click or key changes the engine state and the UI re-renders it.
//
// ?seed=N fixes the dealt seed word and deck. ?shot=start|play|end (with &seed=N)
// stages that scene instead of a fresh game, paints it twice and sets
// window.__shotReady for a screenshot.
import { createRandom } from './random.js';
import { createGame, finish, hint, place, swapTile } from './engine.js';
import { createUI } from './ui.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const rng = createRandom(seed);

let state = createGame(rng);
let ui = null;

/** After a move, the round ends by itself when the moves run out. */
function maybeFinish() {
  if (!state.over && state.moves <= 0) {
    finish(state);
    ui.showEnd(state);
  }
}

const actions = {
  place(index, side) {
    const result = place(state, rng, index, side);
    ui.setHint(null);
    if (result.ok) {
      maybeFinish();
      ui.render(state, state.won && state.message.startsWith('🏆') ? 'win' : 'good');
    } else {
      ui.render(state, 'bad');
    }
  },
  swap(index) {
    const result = swapTile(state, rng, index);
    ui.setHint(null);
    if (result.ok) {
      maybeFinish();
      ui.render(state, 'info');
    } else {
      ui.render(state, 'bad');
    }
  },
  hint() {
    const result = hint(state);
    if (result.ok && result.move !== null) ui.setHint(result.move);
    ui.render(state, result.ok ? 'info' : 'bad');
  },
  finish() {
    finish(state);
    ui.render(state, 'info');
    ui.showEnd(state);
  },
  newGame() {
    state = createGame(rng);
    ui.resetSelection();
    ui.hideEnd();
    ui.render(state, 'info');
  },
  handSize() {
    return state.hand.length;
  },
  rerender(kind) {
    ui.render(state, kind);
  },
};

ui = createUI(actions);

function runShot(name) {
  const staged = stageShot(name, rng);
  state = staged.state;
  if (staged.screen === 'howto') {
    ui.hideEnd();
    ui.showHowto();
    ui.render(state, 'info');
  } else if (staged.screen === 'play') {
    ui.hideHowto();
    ui.hideEnd();
    if (staged.selected !== null && staged.selected >= 0) ui.setSelected(staged.selected);
    ui.render(state, 'good');
  } else {
    ui.hideHowto();
    ui.render(state, 'win');
    ui.showEnd(state);
  }
  let painted = 0;
  function paint() {
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

if (shot !== null) {
  runShot(shot);
} else {
  ui.showHowto();
  ui.render(state, 'info');
}
