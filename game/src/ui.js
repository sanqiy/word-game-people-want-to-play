// Chainwords: the DOM. It renders the engine state, reads clicks and keys, and
// owns the how-to and end overlays. It holds no rules: every placement, swap and
// hint goes through the engine, and the previews below come from the engine's
// own merge function, so what the buttons promise is what the rules do.
import { isWord } from './words.js';
import { legalMoves, merge, titleFor, WIN_LENGTH } from './engine.js';

const BEST_KEY = 'chainwords-best';

function el(id) {
  return document.getElementById(id);
}

export function createUI(actions) {
  const nodes = {
    score: el('score'),
    moves: el('moves'),
    combo: el('combo'),
    best: el('best'),
    progressFill: el('progressFill'),
    lengthNow: el('lengthNow'),
    lengthNote: el('lengthNote'),
    wordRow: el('wordRow'),
    endButtons: el('endButtons'),
    message: el('message'),
    rack: el('rack'),
    history: el('history'),
    hintBtn: el('hintBtn'),
    swapBtn: el('swapBtn'),
    finishBtn: el('finishBtn'),
    newBtn: el('newBtn'),
    howBtn: el('howBtn'),
    howto: el('howto'),
    startBtn: el('startBtn'),
    endScreen: el('endScreen'),
    endTitle: el('endTitle'),
    endLine: el('endLine'),
    finalWord: el('finalWord'),
    breakdown: el('breakdown'),
    endStats: el('endStats'),
    againBtn: el('againBtn'),
    status: el('status'),
  };

  let selected = null; // index into the hand, or null
  let hinted = null; // { index, side, result } from the last hint, or null
  let lastWord = '';
  let messageKind = 'info';
  let best = 0;
  try {
    best = Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    best = 0;
  }

  function readBest() {
    return best;
  }

  function saveBest(value) {
    best = value;
    try {
      window.localStorage.setItem(BEST_KEY, String(value));
    } catch {
      // Storage can be off: the best score then lasts this visit only.
    }
  }

  /** Which letters of the new word were just added (a prefix or a suffix). */
  function newLetterIndexes(word) {
    if (!lastWord) return new Set();
    if (word.startsWith(lastWord)) {
      return new Set(Array.from({ length: word.length - lastWord.length }, (_, i) => lastWord.length + i));
    }
    if (word.endsWith(lastWord)) {
      return new Set(Array.from({ length: word.length - lastWord.length }, (_, i) => i));
    }
    return new Set();
  }

  function renderWord(state) {
    const added = newLetterIndexes(state.word);
    const frag = document.createDocumentFragment();
    [...state.word].forEach((letter, i) => {
      const span = document.createElement('span');
      span.className = 'letter';
      span.textContent = letter;
      if (selected !== null && (i === 0 || i === state.word.length - 1)) span.classList.add('join');
      if (added.has(i)) span.classList.add('new');
      frag.appendChild(span);
    });
    nodes.wordRow.replaceChildren(frag);
    lastWord = state.word;
  }

  function previewFor(state, side) {
    if (selected === null) return null;
    const tile = state.hand[selected];
    if (tile === undefined) return null;
    const merged = merge(state.word, tile, side);
    if (merged === null) return { kind: 'mismatch', text: 'letters don’t match' };
    if (!isWord(merged)) return { kind: 'notword', text: `${merged} is not a word` };
    return { kind: 'ok', text: merged, merged };
  }

  function renderEndButtons(state) {
    nodes.endButtons.replaceChildren();
    if (state.over) return;
    if (selected === null) {
      const hint = document.createElement('div');
      hint.className = 'end-preview';
      hint.textContent = 'Select a tile below, then pick an end to dovetail it onto.';
      hint.style.cssText = 'color: var(--muted); font-size: 15px; align-self: center;';
      nodes.endButtons.appendChild(hint);
      return;
    }
    for (const side of ['left', 'right']) {
      const preview = previewFor(state, side);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'end-btn';
      if (preview !== null && preview.kind !== 'ok') button.classList.add('bad');
      if (preview !== null && preview.kind === 'mismatch') button.disabled = true;
      const arrow = side === 'left' ? '◀' : '▶';
      const label = document.createElement('span');
      label.textContent = side === 'left' ? `${arrow} Left end` : `Right end ${arrow}`;
      const sub = document.createElement('span');
      sub.className = 'end-preview';
      sub.textContent = preview === null ? '' : preview.kind === 'ok' ? `→ ${preview.merged}` : `✗ ${preview.text}`;
      button.append(label, sub);
      button.addEventListener('click', () => actions.place(selected, side));
      nodes.endButtons.appendChild(button);
    }
  }

  function renderRack(state) {
    const frag = document.createDocumentFragment();
    state.hand.forEach((tile, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tile';
      if (i === selected) button.classList.add('selected');
      if (hinted !== null && hinted.index === i) button.classList.add('hinted');
      button.disabled = state.over;
      const name = document.createElement('span');
      name.textContent = tile;
      const key = document.createElement('small');
      key.textContent = `key ${i + 1}`;
      button.append(name, key);
      button.addEventListener('click', () => {
        selected = selected === i ? null : i;
        hinted = null;
        render(state, 'info');
      });
      frag.appendChild(button);
    });
    nodes.rack.replaceChildren(frag);
  }

  function renderHistory(state) {
    // The engine log reads "Start: BOOK", "BOOKING +85", "Win: BOOKINGS (8) +95".
    // Pull the word out of each placement line, in order, seed first.
    const words = [];
    for (const entry of state.log) {
      let match = /^Start: ([A-Z]+)$/.exec(entry)
        || /^([A-Z]+) \+\d+$/.exec(entry)
        || /^Win: ([A-Z]+) \(\d+\) \+\d+$/.exec(entry);
      if (match && !words.includes(match[1])) words.push(match[1]);
    }
    const frag = document.createDocumentFragment();
    for (const word of words) {
      const li = document.createElement('li');
      li.textContent = word;
      frag.appendChild(li);
    }
    nodes.history.replaceChildren(frag);
  }

  function render(state, kind = 'info') {
    messageKind = kind;
    nodes.score.textContent = String(state.score);
    nodes.moves.textContent = String(state.moves);
    nodes.combo.textContent = `×${Math.max(1, state.combo)}`;
    nodes.best.textContent = String(best);
    nodes.score.classList.toggle('win', state.won);
    const pct = Math.min(100, (state.word.length / 12) * 100);
    nodes.progressFill.style.width = `${pct}%`;
    nodes.progressFill.classList.toggle('won', state.won);
    nodes.lengthNow.textContent = String(state.word.length);
    nodes.lengthNote.textContent = state.won
      ? `${titleFor(state.word.length)} — keep building or finish!`
      : state.word.length >= WIN_LENGTH - 1
        ? 'one more letter wins!'
        : `grow your word to ${WIN_LENGTH}`;
    nodes.message.textContent = state.message;
    nodes.message.className = `message ${messageKind}`;
    nodes.status.textContent = state.message;
    nodes.hintBtn.disabled = state.over;
    nodes.swapBtn.disabled = state.over || selected === null;
    nodes.finishBtn.disabled = state.over;
    nodes.finishBtn.textContent = state.won ? '🏆 Finish' : 'Give up';
    nodes.newBtn.disabled = false;
    renderWord(state);
    renderEndButtons(state);
    renderRack(state);
    renderHistory(state);
  }

  function showHowto() {
    nodes.howto.classList.remove('hidden');
  }

  function hideHowto() {
    nodes.howto.classList.add('hidden');
  }

  function howtoOpen() {
    return !nodes.howto.classList.contains('hidden');
  }

  function showEnd(state) {
    if (state.score > best) saveBest(state.score);
    nodes.best.textContent = String(best);
    nodes.endTitle.textContent = state.won ? `🏆 ${state.title}!` : 'Round over';
    nodes.endLine.textContent = state.won
      ? `Your word is ${state.word} — ${state.word.length} letters.`
      : `Your word stopped at ${state.word} — ${state.word.length} letters. 8 letters wins.`;
    const frag = document.createDocumentFragment();
    [...state.word].forEach((letter) => {
      const span = document.createElement('span');
      span.className = 'letter';
      span.textContent = letter;
      frag.appendChild(span);
    });
    nodes.finalWord.replaceChildren(frag);
    const placed = state.score - state.endBonus;
    const rows = [
      ['Word points', placed],
      ['Finish bonus', state.endBonus],
    ];
    const dl = document.createDocumentFragment();
    for (const [label, value] of rows) {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = String(value);
      row.append(dt, dd);
      dl.appendChild(row);
    }
    const total = document.createElement('div');
    total.className = 'total';
    const totalDt = document.createElement('dt');
    totalDt.textContent = 'Total score';
    const totalDd = document.createElement('dd');
    totalDd.textContent = String(state.score);
    total.append(totalDt, totalDd);
    dl.appendChild(total);
    nodes.breakdown.replaceChildren(dl);
    nodes.endStats.textContent = `${state.placements} tiles placed · best combo ×${Math.max(1, state.bestCombo)} · ${state.hintsUsed} hints · ${state.swapsUsed} swaps · ${state.moves} moves left · best ${best}`;
    nodes.endScreen.classList.remove('hidden');
  }

  function hideEnd() {
    nodes.endScreen.classList.add('hidden');
  }

  function endOpen() {
    return !nodes.endScreen.classList.contains('hidden');
  }

  function resetSelection() {
    selected = null;
    hinted = null;
    lastWord = '';
  }

  nodes.hintBtn.addEventListener('click', () => actions.hint());
  nodes.swapBtn.addEventListener('click', () => {
    if (selected !== null) actions.swap(selected);
  });
  nodes.finishBtn.addEventListener('click', () => actions.finish());
  nodes.newBtn.addEventListener('click', () => actions.newGame());
  nodes.howBtn.addEventListener('click', showHowto);
  nodes.startBtn.addEventListener('click', hideHowto);
  nodes.againBtn.addEventListener('click', () => actions.newGame());

  document.addEventListener('keydown', (event) => {
    if (howtoOpen()) {
      if (event.key === 'Enter' || event.key === 'Escape' || event.key === ' ') {
        event.preventDefault();
        hideHowto();
      }
      return;
    }
    if (endOpen()) {
      if (event.key === 'Enter' || event.key === 'n' || event.key === 'N') {
        event.preventDefault();
        actions.newGame();
      }
      return;
    }
    const digit = Number.parseInt(event.key, 10);
    if (digit >= 1 && digit <= 6) {
      const index = digit - 1;
      if (actions.handSize() > index) {
        selected = selected === index ? null : index;
        hinted = null;
        actions.rerender('info');
      }
      return;
    }
    if (event.key === 'ArrowLeft' || event.key === 'l' || event.key === 'L') {
      if (selected !== null) actions.place(selected, 'left');
    } else if (event.key === 'ArrowRight' || event.key === 'r' || event.key === 'R') {
      if (selected !== null) actions.place(selected, 'right');
    } else if (event.key === 'h' || event.key === 'H') {
      actions.hint();
    } else if (event.key === 's' || event.key === 'S') {
      if (selected !== null) actions.swap(selected);
    } else if (event.key === 'f' || event.key === 'F') {
      actions.finish();
    } else if (event.key === 'n' || event.key === 'N') {
      actions.newGame();
    } else if (event.key === '?' || event.key === 'Escape') {
      showHowto();
    }
  });

  return {
    render,
    showHowto,
    hideHowto,
    howtoOpen,
    showEnd,
    hideEnd,
    endOpen,
    resetSelection,
    readBest,
    get selected() {
      return selected;
    },
    setHint(move) {
      hinted = move;
    },
    setSelected(index) {
      selected = index;
    },
  };
}
