// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules
// forward from a fresh game, with the tiles the scene needs put in the hand, so
// the frame is what a short real game looks like and the same seed always gives
// the same frame. The placements are legal moves under the real engine; only the
// hand is staged, the way a dealer would set out a demo hand.
import { createGame, finish, place } from './engine.js';

/** The hand the staged scenes play from: KING grows BOOK to BOOKING, GS to BOOKINGS. */
const DEMO_HAND = ['KING', 'GS', 'TER', 'ED', 'LY', 'NESS'];

/**
 * Stage the named scene (start, play or end; any other name is start) and return
 * the game state, the screen to show over it, and the tile to show selected.
 */
export function stageShot(name, rng) {
  if (name === 'play' || name === 'end') {
    const state = createGame(rng, { seedWord: 'BOOK' });
    state.hand = [...DEMO_HAND];
    place(state, rng, 0, 'right'); // BOOK + KING -> BOOKING
    const selected = state.hand.indexOf('GS');
    if (name === 'play') {
      return { state, screen: 'play', selected };
    }
    place(state, rng, selected, 'right'); // BOOKING + GS -> BOOKINGS, 8 letters: win
    finish(state);
    return { state, screen: 'end', selected: null };
  }
  const state = createGame(rng);
  return { state, screen: 'howto', selected: null };
}
