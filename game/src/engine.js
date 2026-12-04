// Chainwords: the rules, as pure functions with no DOM in them, so the same code
// runs in the browser and in a Node test.
//
// The game: you start from a short seed word and grow ONE word by dovetailing
// letter-chunk tiles onto either end, domino-style. A tile joins an end only when
// its first (right end) or last (left end) letter matches the word's end letter,
// and the merge must still be a real word. Reach 8 letters to win; longer words
// earn higher titles. You have 12 moves; placing a tile costs one, swapping a
// tile for a fresh one costs one, a hint costs 20 points.

import { DECK, SEEDS, TILES, isWord } from './words.js';
import { pick, shuffle } from './random.js';

export const WIN_LENGTH = 8;
export const MASTER_LENGTH = 10;
export const LEGEND_LENGTH = 12;
export const START_MOVES = 12;
export const HAND_SIZE = 6;
export const HINT_COST = 20;
export const SWAP_COST_MOVES = 1;

/** Join `tile` onto `word` at `side` ('left' | 'right'), or null when the letters do not dovetail. */
export function merge(word, tile, side) {
  if (tile.length < 2) return null;
  if (side === 'right') {
    if (tile[0] !== word[word.length - 1]) return null;
    return word + tile.slice(1);
  }
  if (tile[tile.length - 1] !== word[0]) return null;
  return tile.slice(0, -1) + word;
}

/** Every legal placement of the tiles in `hand` onto `word`, longest result first. */
export function legalMoves(word, hand) {
  const moves = [];
  hand.forEach((tile, index) => {
    for (const side of ['right', 'left']) {
      const result = merge(word, tile, side);
      if (result !== null && result.length > word.length && isWord(result)) {
        moves.push({ index, tile, side, result });
      }
    }
  });
  moves.sort((a, b) => b.result.length - a.result.length || a.index - b.index);
  return moves;
}

/**
 * The longest word reachable from `seed` by any chain of tiles, found by
 * breadth-first search over the dictionary. Used to check a seed can be won
 * from, and by the tests to prove every seed is winnable.
 */
export function reachableLongest(seed) {
  const seen = new Set([seed]);
  const frontier = [seed];
  let longest = seed.length;
  while (frontier.length > 0) {
    const word = frontier.pop();
    for (const tile of TILES) {
      for (const side of ['right', 'left']) {
        const result = merge(word, tile, side);
        if (result !== null && result.length > word.length && isWord(result) && !seen.has(result)) {
          seen.add(result);
          frontier.push(result);
          if (result.length > longest) longest = result.length;
        }
      }
    }
  }
  return longest;
}

/** The title a finished word earns. */
export function titleFor(length) {
  if (length >= LEGEND_LENGTH) return 'Word Legend';
  if (length >= MASTER_LENGTH) return 'Master Builder';
  if (length >= WIN_LENGTH) return 'Wordsmith';
  if (length === WIN_LENGTH - 1) return 'So Close';
  return 'Sprout';
}

/** A fresh game: a winnable seed word, a shuffled deck, an opening hand that usually holds a playable tile. */
export function createGame(rng, options = {}) {
  const forcedSeed = options.seedWord;
  let seed = forcedSeed;
  if (!seed) {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const candidate = pick(rng, SEEDS);
      if (reachableLongest(candidate) >= WIN_LENGTH) {
        seed = candidate;
        break;
      }
    }
    if (!seed) seed = 'BOOK';
  }
  const state = {
    word: seed,
    seedWord: seed,
    hand: [],
    deck: shuffle(rng, [...DECK]),
    discard: [],
    moves: START_MOVES,
    score: 0,
    combo: 0,
    bestCombo: 0,
    placements: 0,
    hintsUsed: 0,
    swapsUsed: 0,
    won: false,
    over: false,
    endBonus: 0,
    title: null,
    message: `Your seed word is ${seed}. Dovetail a tile onto either end to grow it.`,
    log: [`Start: ${seed}`],
  };
  for (let i = 0; i < HAND_SIZE; i += 1) state.hand.push(drawTile(state, rng, true));
  if (legalMoves(state.word, state.hand).length === 0) {
    state.message = `Your seed word is ${seed}. No tile fits yet — swap one (S) or take a hint (H).`;
  }
  return state;
}

/**
 * Draw one tile. When `preferFit` is true, the draw usually (7 times in 10) takes
 * a tile that fits the current word, if the deck holds one: the deck is kind, so
 * a round rarely stalls for want of a playable tile.
 */
export function drawTile(state, rng, preferFit) {
  if (state.deck.length === 0) {
    if (state.discard.length === 0) return null;
    state.deck = shuffle(rng, state.discard);
    state.discard = [];
  }
  if (preferFit && rng() < 0.7) {
    const fitting = [];
    state.deck.forEach((tile, i) => {
      if (legalMoves(state.word, [tile]).length > 0) fitting.push(i);
    });
    if (fitting.length > 0) {
      return state.deck.splice(pick(rng, fitting), 1)[0];
    }
  }
  return state.deck.splice(Math.floor(rng() * state.deck.length), 1)[0];
}

/** Place the tile at `index` onto `side` of the word. Returns what happened. */
export function place(state, rng, index, side) {
  const refuse = (reason) => {
    state.message = reason;
    return { ok: false, reason };
  };
  if (state.over) return refuse('The round is over. Start a new game.');
  if (state.moves <= 0) return refuse('No moves left. Finish the round.');
  const tile = state.hand[index];
  if (tile === undefined) return refuse('There is no tile there.');
  if (side !== 'left' && side !== 'right') return refuse('Pick an end: left or right.');
  const merged = merge(state.word, tile, side);
  if (merged === null) {
    return refuse(`"${tile}" does not dovetail with "${state.word}" on the ${side}. Its ${side === 'right' ? 'first' : 'last'} letter must match the word's ${side} letter.`);
  }
  if (merged.length <= state.word.length) {
    return refuse(`"${tile}" adds no new letters to "${state.word}".`);
  }
  if (!isWord(merged)) {
    return refuse(`"${merged}" is not a word. Try another tile.`);
  }
  const added = merged.length - state.word.length;
  state.combo += 1;
  state.bestCombo = Math.max(state.bestCombo, state.combo);
  const points = merged.length * 10 + added * 5 + (state.combo - 1) * 10;
  state.score += points;
  state.word = merged;
  state.placements += 1;
  state.moves -= 1;
  state.discard.push(state.hand.splice(index, 1)[0]);
  const replacement = drawTile(state, rng, true);
  if (replacement !== null) state.hand.push(replacement);
  if (state.word.length >= WIN_LENGTH && !state.won) {
    state.won = true;
    state.message = `🏆 ${state.word} — ${state.word.length} letters! You win! Keep building for a longer word, or finish.`;
    state.log.push(`Win: ${state.word} (${state.word.length}) +${points}`);
  } else {
    state.message = `✓ ${merged} — a real word! +${points} points${state.combo > 1 ? ` (combo ×${state.combo})` : ''}.`;
    state.log.push(`${merged} +${points}`);
  }
  return { ok: true, word: state.word, points, message: state.message };
}

/** Trade the tile at `index` for a fresh one. Costs one move and breaks the combo. */
export function swapTile(state, rng, index) {
  const refuse = (reason) => {
    state.message = reason;
    return { ok: false, reason };
  };
  if (state.over) return refuse('The round is over. Start a new game.');
  if (state.moves <= 0) return refuse('No moves left. Finish the round.');
  const tile = state.hand[index];
  if (tile === undefined) return refuse('There is no tile there.');
  state.discard.push(state.hand.splice(index, 1)[0]);
  const replacement = drawTile(state, rng, true);
  if (replacement !== null) state.hand.push(replacement);
  state.swapsUsed += 1;
  state.moves -= SWAP_COST_MOVES;
  state.combo = 0;
  state.message = `Swapped "${tile}" for a fresh tile. ${state.moves} moves left.`;
  state.log.push(`Swap: ${tile} out`);
  return { ok: true, message: state.message };
}

/** Point at the best playable tile in hand. Costs 20 points; free when no tile fits. */
export function hint(state) {
  if (state.over) {
    state.message = 'The round is over. Start a new game.';
    return { ok: false, reason: state.message };
  }
  const moves = legalMoves(state.word, state.hand);
  if (moves.length === 0) {
    state.message = 'No tile in your hand fits — swap one (S) to draw a fresh tile.';
    return { ok: true, move: null, free: true, message: state.message };
  }
  const move = moves[0];
  state.hintsUsed += 1;
  state.score = Math.max(0, state.score - HINT_COST);
  state.message = `Hint (−${HINT_COST}): play "${move.tile}" on the ${move.side} to make ${move.result}.`;
  return { ok: true, move, free: false, message: state.message };
}

/** End the round and score it. */
export function finish(state) {
  if (state.over) return state;
  state.over = true;
  state.won = state.word.length >= WIN_LENGTH;
  state.title = titleFor(state.word.length);
  state.endBonus = 0;
  if (state.won) {
    state.endBonus = state.moves * 25
      + (state.word.length >= LEGEND_LENGTH ? 100 : state.word.length >= MASTER_LENGTH ? 50 : 0);
    state.score += state.endBonus;
  }
  state.message = state.won
    ? `🏆 ${state.title}! Your word is ${state.word} — ${state.word.length} letters, ${state.score} points.`
    : `The round ends with ${state.word} — ${state.word.length} letters. ${state.title}: 8 letters wins.`;
  state.log.push(`End: ${state.word} (${state.word.length}) score ${state.score}`);
  return state;
}
