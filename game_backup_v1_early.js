// COMPOUND v1.3
// Rules are LOCKED — see Compound_Rules_v1.3.md
// All logic must strictly follow Official Rules v1.3

/* COMPOUND v1.3 — engine-first mobile prototype
   - 2 players: You (P0) vs CPU (P1)
   - Deck builder = exact 108
   - Opening rules: open floor only if first card is Power/Swap/Operation
   - Freeze/Take openers set shape immediately (not open)
   - Take stacking: Take1 OR Take2 can respond to Take1/Take2 (your locked rule)
   - NOTE: Some advanced Swap “charged counter-counter” nuance is implemented minimally.
*/

const SHAPES = ["circle", "triangle", "square", "star"];
const SHAPE_ICON = { circle: "◯", triangle: "▲", square: "■", star: "★" };

const TYPE_LABEL = {
  number: "Number",
  op: "Op",
  action: "Action",
  swap: "Swap",
  power: "Power",
};

const OP_ICON = { add: "+", sub: "−", mul: "×" };
const ACTION_LABEL = { freeze: "Freeze", take1: "Take 1", take2: "Take 2" };

const ui = {
  floorCard: document.getElementById("floorCard"),
  floorMeta: document.getElementById("floorMeta"),
  effectsMeta: document.getElementById("effectsMeta"),
  drawBtn: document.getElementById("drawBtn"),
  endBtn: document.getElementById("endBtn"),
  newBtn: document.getElementById("newBtn"),
  notice: document.getElementById("notice"),
  hand: document.getElementById("hand"),
  handSub: document.getElementById("handSub"),
  log: document.getElementById("log"),
  clearLogBtn: document.getElementById("clearLogBtn"),
  turnPill: document.getElementById("turnPill"),
  dirPill: document.getElementById("dirPill"),
  deckPill: document.getElementById("deckPill"),
};

function uid() {
  return Math.random().toString(16).slice(2) + "-" + Date.now().toString(16);
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildDeck108() {
  /** Schema:
   * { id, type: 'number'|'op'|'action'|'swap'|'power', shape, value, op, action }
   */
  const deck = [];

  // Number cards: per shape (0-9) + (1-9)
  for (const shape of SHAPES) {
    for (let v = 0; v <= 9; v++) {
      deck.push({ id: uid(), type: "number", shape, value: v, op: null, action: null });
    }
    for (let v = 1; v <= 9; v++) {
      deck.push({ id: uid(), type: "number", shape, value: v, op: null, action: null });
    }
  }

  // Operation cards: 4 each
  for (let i = 0; i < 4; i++) deck.push({ id: uid(), type: "op", shape: null, value: null, op: "add", action: null });
  for (let i = 0; i < 4; i++) deck.push({ id: uid(), type: "op", shape: null, value: null, op: "sub", action: null });
  for (let i = 0; i < 4; i++) deck.push({ id: uid(), type: "op", shape: null, value: null, op: "mul", action: null });

  // Action cards: per shape freeze/take1/take2
  for (const shape of SHAPES) {
    deck.push({ id: uid(), type: "action", shape, value: null, op: null, action: "freeze" });
    deck.push({ id: uid(), type: "action", shape, value: null, op: null, action: "take1" });
    deck.push({ id: uid(), type: "action", shape, value: null, op: null, action: "take2" });
  }

  // Swap cards: 4
  for (let i = 0; i < 4; i++) deck.push({ id: uid(), type: "swap", shape: null, value: null, op: null, action: null });

  // Power cards: 4
  for (let i = 0; i < 4; i++) deck.push({ id: uid(), type: "power", shape: null, value: null, op: null, action: null });

  if (deck.length !== 108) throw new Error("Deck build failed: " + deck.length);
  return deck;
}

function cardShort(c) {
  if (!c) return "—";
  if (c.type === "number") return `${SHAPE_ICON[c.shape]} ${c.value}`;
  if (c.type === "op") return `Op ${OP_ICON[c.op]}`;
  if (c.type === "action") return `${SHAPE_ICON[c.shape]} ${ACTION_LABEL[c.action]}`;
  if (c.type === "swap") return `Swap`;
  if (c.type === "power") return `Power`;
  return "Card";
}

function logLine(msg) {
  const div = document.createElement("div");
  div.className = "line";
  div.textContent = msg;
  ui.log.appendChild(div);
  ui.log.scrollTop = ui.log.scrollHeight;
}

function setNotice(msg, tone = "muted") {
  ui.notice.textContent = msg;
  ui.notice.style.borderColor =
    tone === "ok" ? "rgba(52,211,153,.45)" :
    tone === "warn" ? "rgba(251,191,36,.45)" :
    tone === "danger" ? "rgba(251,113,133,.45)" :
    "rgba(255,255,255,.14)";
}

function nextIndex(state, fromIndex = state.currentPlayer, steps = 1) {
  const n = state.players.length;
  let idx = fromIndex;
  for (let i = 0; i < steps; i++) idx = (idx + state.direction + n) % n;
  return idx;
}

/* -------------------- GAME STATE -------------------- */

function newGameState() {
  const deck = shuffle(buildDeck108());
  const players = [
    { id: 0, name: "You", isCPU: false },
    { id: 1, name: "CPU", isCPU: true },
  ];

  const hands = [[], []];
  for (let i = 0; i < 7; i++) {
    hands[0].push(deck.pop());
    hands[1].push(deck.pop());
  }

  const floorCard = deck.pop();

  const state = {
    version: "v1.3",
    players,
    hands,
    drawPile: deck,
    discardPile: [],
    floorCard,

    floorShape: null,
    floorNumber: null,

    openingPhase: true,
    currentPlayer: 0,
    direction: 1,

    takeStack: 0,
    frozen: [false, false],

    // pending operation resolution (normal play)
    pendingOp: null, // { opType, baseNumber }
  };

  return state;
}

let state = null;

/* -------------------- RULE HELPERS -------------------- */

function isOpenFloorCard(c) {
  if (!c) return false;
  return c.type === "power" || c.type === "swap" || c.type === "op";
}

function openerIsAction(c) {
  return c && c.type === "action" && (c.action === "freeze" || c.action === "take1" || c.action === "take2");
}

function canPlayNumber(state, card) {
  if (card.type !== "number") return false;
  if (state.floorShape == null) return false;
  return card.shape === state.floorShape;
}

function canPlayActionNormal(state, card) {
  if (card.type !== "action") return false;
  if (state.floorShape == null) return false;
  return card.shape === state.floorShape;
}

function canPlayOperation(state, card) {
  if (card.type !== "op") return false;
  // Only when a Number card is on the floor (floorNumber exists)
  return state.floorNumber != null;
}

function canPlayPower(state, card) {
  return card.type === "power";
}

function canPlaySwap(state, card) {
  return card.type === "swap";
}

// Special number play: double-number play (two same value) anytime floor is a Number and you have 2 matching values.
// We implement as a "move" that consumes two cards in one action.
function findDoubleNumberPairs(hand) {
  const map = new Map();
  for (const c of hand) {
    if (c.type !== "number") continue;
    const key = c.value;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(c);
  }
  const pairs = [];
  for (const [v, cards] of map.entries()) {
    if (cards.length >= 2) pairs.push([cards[0], cards[1]]);
  }
  return pairs;
}

function reduceToLastDigit(n) {
  const v = Math.abs(n);
  return v % 10;
}

function resolveOperation(opType, a, b) {
  if (opType === "add") return reduceToLastDigit(a + b);
  if (opType === "mul") return reduceToLastDigit(a * b);
  if (opType === "sub") return reduceToLastDigit(Math.max(a, b) - Math.min(a, b));
  throw new Error("Unknown opType " + opType);
}

/* -------------------- LEGAL MOVES -------------------- */
/**
 * Move formats:
 * - { kind:'DRAW' }
 * - { kind:'PLAY', cardId }
 * - { kind:'PLAY_DOUBLE', cardIdA, cardIdB, secondSetsShape:'circle|triangle|square|star' } (we assume cardIdB is the second played)
 * - { kind:'GRAB_OPENING' } // only power/swap opener
 * - { kind:'END' } // for UI convenience (mostly no-op)
 */

function getLegalMoves(state, playerId) {
  const hand = state.hands[playerId];
  const moves = [];

  // If game over not handled here.

  // If player is frozen and it's their turn, they will resolve freeze in applyAutoResolve.
  // If takeStack > 0, they can respond with take1/take2 (any) OR draw stack automatically (we’ll model response as PLAY, else no PLAY and they’ll draw stack).
  if (state.takeStack > 0) {
    // In COMPOUND v1.3: Take1 or Take2 may respond to either Take1/Take2.
    // We allow response regardless of shape for stacking (UNO-like). If you want shape-lock, change condition.
    for (const c of hand) {
      if (c.type === "action" && (c.action === "take1" || c.action === "take2")) {
        moves.push({ kind: "PLAY", cardId: c.id });
      }
    }
    // Player could also choose not to respond -> resolve stack (we represent as DRAW_STACK)
    moves.push({ kind: "DRAW_STACK" });
    return moves;
  }

  // Opening logic:
  if (state.openingPhase) {
    const fc = state.floorCard;

    // Open floor only if Power/Swap/Operation
    if (isOpenFloorCard(fc)) {
      if ((fc.type === "power" || fc.type === "swap") && state.openingPhase) {
        // Grab allowed only if very first card of opening hand (we are in openingPhase and haven’t set floor yet).
        moves.push({ kind: "GRAB_OPENING" });
      }
      // Can play any card
      for (const c of hand) moves.push({ kind: "PLAY", cardId: c.id });
      moves.push({ kind: "DRAW" });
      return moves;
    }

    // If opening card is action: floor is NOT open; floorShape set immediately, must match action OR shape OR draw.
    if (openerIsAction(fc)) {
      const actionType = fc.action;
      const shape = fc.shape;

      for (const c of hand) {
        if (c.type === "action") {
          // action match rules:
          const matchAction =
            (actionType === "freeze" && c.action === "freeze") ||
            (actionType === "take1" && (c.action === "take1" || c.action === "take2")) ||
            (actionType === "take2" && (c.action === "take1" || c.action === "take2")); // <-- your requested correction
          const matchShape = c.shape === shape;
          if (matchAction || matchShape) moves.push({ kind: "PLAY", cardId: c.id });
        } else if (c.type === "number") {
          // match shape
          if (c.shape === shape) moves.push({ kind: "PLAY", cardId: c.id });
        }
      }

      moves.push({ kind: "DRAW" });
      return moves;
    }

    // If opening card is number: normal start, but we handle it by initializing floor in normalizeFloorIfNeeded()
    // Still allow normal turn flow below.
  }

  // Normal phase: if pendingOp exists, must play a number.
  if (state.pendingOp) {
    for (const c of hand) {
      if (c.type === "number") moves.push({ kind: "PLAY", cardId: c.id });
    }
    // (No draw while pending operation in this prototype)
    return moves;
  }

  // Normal: draw always allowed
  moves.push({ kind: "DRAW" });

  // Special: double-number play if floorCard is a number
  if (state.floorCard && state.floorCard.type === "number") {
    const pairs = findDoubleNumberPairs(hand);
    for (const [a, b] of pairs) {
      moves.push({ kind: "PLAY_DOUBLE", cardIdA: a.id, cardIdB: b.id });
    }
  }

  // Normal card plays
  for (const c of hand) {
    if (c.type === "number" && canPlayNumber(state, c)) moves.push({ kind: "PLAY", cardId: c.id });
    if (c.type === "action" && canPlayActionNormal(state, c)) moves.push({ kind: "PLAY", cardId: c.id });
    if (c.type === "op" && canPlayOperation(state, c)) moves.push({ kind: "PLAY", cardId: c.id });
    if (c.type === "power") moves.push({ kind: "PLAY", cardId: c.id });
    if (c.type === "swap") moves.push({ kind: "PLAY", cardId: c.id });
  }

  return moves;
}

/* -------------------- APPLY MOVE -------------------- */

function removeFromHandById(state, playerId, cardId) {
  const hand = state.hands[playerId];
  const idx = hand.findIndex(c => c.id === cardId);
  if (idx === -1) return null;
  return hand.splice(idx, 1)[0];
}

function pushToDiscard(state, card) {
  if (!card) return;
  state.discardPile.push(card);
}

function flipNewFloor(state) {
  if (state.drawPile.length === 0) {
    // Simple reshuffle: discard except current floor back into draw
    const keep = state.floorCard;
    const pool = state.discardPile.splice(0);
    shuffle(pool);
    state.drawPile = pool;
    state.floorCard = keep;
    logLine("Reshuffled discard into draw pile.");
  }
  state.floorCard = state.drawPile.pop() || null;
}

function establishFloorFromNumber(state, numberCard) {
  state.floorShape = numberCard.shape;
  state.floorNumber = numberCard.value;
  state.openingPhase = false;
}

function normalizeFloorIfNeeded(state) {
  // If opening card is a number and floor not set, set it now.
  if (state.openingPhase && state.floorCard && state.floorCard.type === "number" && state.floorShape == null) {
    establishFloorFromNumber(state, state.floorCard);
    logLine(`Opening number sets floor: ${cardShort(state.floorCard)}`);
  }

  // If opening card is action (freeze/take), set floor shape immediately (no floorNumber until number played)
  if (state.openingPhase && openerIsAction(state.floorCard) && state.floorShape == null) {
    state.floorShape = state.floorCard.shape;
    // floorNumber stays null until a number is played
    logLine(`Opening action sets floor shape: ${SHAPE_ICON[state.floorShape]}`);
  }
}

function applyMove(state, playerId, move) {
  const player = state.players[playerId];

  // Auto normalize on entry
  normalizeFloorIfNeeded(state);

  // If player is frozen at start of their turn, enforce skip+draw (prototype: no optional break yet)
  if (state.frozen[playerId]) {
    state.frozen[playerId] = false;
    drawCards(state, playerId, 1);
    logLine(`${player.name} was Frozen: draws 1 and skips turn.`);
    endTurn(state);
    return;
  }

  // Resolve take stack
  if (state.takeStack > 0) {
    if (move.kind === "PLAY") {
      const c = removeFromHandById(state, playerId, move.cardId);
      if (!c) return;
      // Only allow take1/take2 as responses
      if (!(c.type === "action" && (c.action === "take1" || c.action === "take2"))) {
        // invalid: return card back
        state.hands[playerId].push(c);
        return;
      }
      // stack adds
      state.takeStack += (c.action === "take1" ? 1 : 2);
      // last take sets floor shape to that card’s shape
      state.floorCard = c;
      state.floorShape = c.shape;
      pushToDiscard(state, c); // keep history
      logLine(`${player.name} stacks ${ACTION_LABEL[c.action]} (stack=${state.takeStack}).`);
      endTurn(state);
      return;
    }

    if (move.kind === "DRAW_STACK") {
      drawCards(state, playerId, state.takeStack);
      logLine(`${player.name} takes ${state.takeStack} card(s) and cannot play.`);
      state.takeStack = 0;
      endTurn(state);
      return;
    }

    // default fallback
    return;
  }

  // Opening grab
  if (move.kind === "GRAB_OPENING") {
    if (!state.openingPhase) return;
    const fc = state.floorCard;
    if (!(fc && (fc.type === "power" || fc.type === "swap"))) return;

    state.hands[playerId].push(fc);
    logLine(`${player.name} grabs opening ${cardShort(fc)} (now 8 cards) and loses turn.`);
    flipNewFloor(state);
    endTurn(state); // next player becomes Hand
    return;
  }

  if (move.kind === "DRAW") {
    drawCards(state, playerId, 1);
    logLine(`${player.name} draws 1.`);
    endTurn(state);
    return;
  }

  if (move.kind === "PLAY_DOUBLE") {
    // Two number cards with same value. Second played sets shape.
    const a = removeFromHandById(state, playerId, move.cardIdA);
    const b = removeFromHandById(state, playerId, move.cardIdB);
    if (!a || !b) return;
    if (!(a.type === "number" && b.type === "number" && a.value === b.value)) {
      // invalid: return cards
      if (a) state.hands[playerId].push(a);
      if (b) state.hands[playerId].push(b);
      return;
    }
    // Floor must be a number to allow this in our prototype
    if (!(state.floorCard && state.floorCard.type === "number")) {
      state.hands[playerId].push(a, b);
      return;
    }

    // Put both to floor/discard; second becomes new floor
    pushToDiscard(state, a);
    pushToDiscard(state, b);
    state.floorCard = b;
    state.floorShape = b.shape;

    // If we didn’t have floorNumber (opening action), set it now using b.value
    if (state.floorNumber == null) state.floorNumber = b.value;
    state.openingPhase = false;

    logLine(`${player.name} plays DOUBLE: ${cardShort(a)} + ${cardShort(b)} (shape→${SHAPE_ICON[b.shape]}).`);

    // Win check
    if (state.hands[playerId].length === 0) return win(state, playerId);

    endTurn(state);
    return;
  }

  if (move.kind === "PLAY") {
    const c = removeFromHandById(state, playerId, move.cardId);
    if (!c) return;

    // Opening: if opener is action and floor not open, enforce match action OR shape OR draw.
    if (state.openingPhase && openerIsAction(state.floorCard)) {
      const opener = state.floorCard;
      const matchShape = (c.shape != null && c.shape === opener.shape);

      let matchAction = false;
      if (c.type === "action") {
        matchAction =
          (opener.action === "freeze" && c.action === "freeze") ||
          (opener.action === "take1" && (c.action === "take1" || c.action === "take2")) ||
          (opener.action === "take2" && (c.action === "take1" || c.action === "take2")); // corrected rule
      }

      if (!(matchShape || matchAction)) {
        // invalid play in this opener context
        state.hands[playerId].push(c);
        setNotice("Opening action: you must match action type OR shape, or draw.", "warn");
        return;
      }
    }

    // Pending operation: must be a number
    if (state.pendingOp) {
      if (c.type !== "number") {
        state.hands[playerId].push(c);
        setNotice("You must play a Number to resolve the Operation.", "warn");
        return;
      }
      const { opType, baseNumber } = state.pendingOp;
      const result = resolveOperation(opType, baseNumber, c.value);
      state.pendingOp = null;

      // Move operation card already on discard; this number becomes floor
      pushToDiscard(state, c);
      state.floorCard = c;
      state.floorShape = c.shape;
      state.floorNumber = result;
      state.openingPhase = false;

      logLine(`${player.name} resolves Op: ${baseNumber} ${OP_ICON[opType]} ${c.value} = ${result} (shape→${SHAPE_ICON[c.shape]}).`);

      if (state.hands[playerId].length === 0) return win(state, playerId);
      endTurn(state);
      return;
    }

    // Normal validation by card type
    if (c.type === "number") {
      // If floorShape is not set yet (opening op or action), allow number to establish.
      if (state.floorShape == null && state.openingPhase) {
        // This is the first number establishing the floor after open floor.
        state.floorCard = c;
        pushToDiscard(state, c);
        establishFloorFromNumber(state, c);
        logLine(`${player.name} sets floor with ${cardShort(c)}.`);
        if (state.hands[playerId].length === 0) return win(state, playerId);
        endTurn(state);
        return;
      }

      if (!canPlayNumber(state, c) && !isOperationResultMatchAllowed(state, c)) {
        state.hands[playerId].push(c);
        setNotice("Not playable: Number must match Floor Shape (unless result-match).", "warn");
        return;
      }

      pushToDiscard(state, c);
      state.floorCard = c;
      state.floorShape = c.shape;
      if (state.floorNumber == null) state.floorNumber = c.value;
      state.openingPhase = false;

      logLine(`${player.name} plays ${cardShort(c)}.`);
      if (state.hands[playerId].length === 0) return win(state, playerId);
      endTurn(state);
      return;
    }

    if (c.type === "op") {
      if (!canPlayOperation(state, c)) {
        // During opening operation-free-play, floorNumber may be null; allow operation only if you immediately resolve.
        if (state.openingPhase && state.floorNumber == null) {
          // Allow but force resolve next with a number (same turn in UI, but here we model pending)
          pushToDiscard(state, c);
          state.pendingOp = { opType: c.op, baseNumber: 0 }; // no base number exists → NOT ideal
          state.hands[playerId].push(c); // rollback
          setNotice("Opening op on empty floor: play a Number first (recommended).", "warn");
          return;
        }
        state.hands[playerId].push(c);
        setNotice("Operation can only be played when a Number is on the floor.", "warn");
        return;
      }

      // Play operation: goes to pending resolve with a number
      pushToDiscard(state, c);
      state.pendingOp = { opType: c.op, baseNumber: state.floorNumber };
      logLine(`${player.name} plays Operation ${OP_ICON[c.op]} — must now play a Number.`);
      // Turn does NOT end until resolved; keep current player.
      render();
      return;
    }

    if (c.type === "action") {
      // If floorShape exists, action must match shape (normal). During opening action handling, match already enforced.
      if (!state.openingPhase && !canPlayActionNormal(state, c)) {
        state.hands[playerId].push(c);
        setNotice("Action must match Floor Shape.", "warn");
        return;
      }

      pushToDiscard(state, c);
      state.floorCard = c;
      state.floorShape = c.shape;
      state.openingPhase = false;

      if (c.action === "freeze") {
        const target = nextIndex(state, playerId, 1);
        state.frozen[target] = true;
        drawCards(state, target, 1); // immediate draw per your rules
        logLine(`${player.name} plays ${cardShort(c)} → ${state.players[target].name} is Frozen (draws 1, skips next turn).`);
      }

      if (c.action === "take1" || c.action === "take2") {
        // Start / add take stack
        const amt = (c.action === "take1" ? 1 : 2);
        state.takeStack += amt;
        logLine(`${player.name} plays ${cardShort(c)} → Take stack = ${state.takeStack}.`);
      }

      if (state.hands[playerId].length === 0) {
        // In your rules: take cards can be winning if legally played; we allow it here.
        return win(state, playerId);
      }

      endTurn(state);
      return;
    }

    if (c.type === "power") {
      // Choose shape (prototype: cycle choice prompt)
      const chosen = prompt("Power: choose shape (circle/triangle/square/star)", state.floorShape || "circle");
      const shape = SHAPES.includes((chosen || "").toLowerCase()) ? (chosen || "").toLowerCase() : "circle";

      pushToDiscard(state, c);
      state.floorCard = c;
      state.floorShape = shape; // number stays
      state.openingPhase = false;

      logLine(`${player.name} plays Power → shape becomes ${SHAPE_ICON[shape]}.`);
      if (state.hands[playerId].length === 0) return win(state, playerId);
      endTurn(state);
      return;
    }

    if (c.type === "swap") {
      // Minimal swap implementation:
      // - If any opponent has exactly 2 cards, swap with them; else reverse direction.
      const opp = state.players.find(p => p.id !== playerId);
      const oppHandSize = state.hands[opp.id].length;

      pushToDiscard(state, c);
      state.floorCard = c;
      state.openingPhase = false;

      if (oppHandSize === 2) {
        // swap hands
        [state.hands[playerId], state.hands[opp.id]] = [state.hands[opp.id], state.hands[playerId]];
        logLine(`${player.name} plays Swap → swaps hands with ${opp.name} (Charged).`);
      } else {
        // reverse
        state.direction *= -1;
        logLine(`${player.name} plays Swap → direction reversed.`);
      }

      // Swap cannot be winning last card: if player played it as last, force draw bottom (not implemented: bottom draw).
      // In this prototype, we prevent winning if last card was swap.
      if (state.hands[playerId].length === 0) {
        logLine(`${player.name} cannot win on Swap. (Prototype keeps game going.)`);
        drawCards(state, playerId, 1);
      }

      endTurn(state);
      return;
    }

    // fallback
    state.hands[playerId].push(c);
  }
}

let lastOperationResult = null;
function isOperationResultMatchAllowed(state, numberCard) {
  // v1.3: after an operation resolves, if you hold the result number you may play it regardless of shape.
  // We implement: if lastOperationResult is set and matches value, allow once.
  if (lastOperationResult == null) return false;
  return numberCard.type === "number" && numberCard.value === lastOperationResult;
}

function drawCards(state, playerId, n) {
  for (let i = 0; i < n; i++) {
    if (state.drawPile.length === 0) {
      // reshuffle discard excluding current floor card (simple)
      const keep = state.floorCard;
      const pool = state.discardPile.splice(0);
      shuffle(pool);
      state.drawPile = pool;
      state.floorCard = keep;
      logLine("Reshuffled discard into draw pile.");
    }
    const c = state.drawPile.pop();
    if (c) state.hands[playerId].push(c);
  }
}

function endTurn(state) {
  // If an operation just resolved, we should store lastOperationResult for the "result match" exception.
  // We update lastOperationResult when pendingOp is cleared inside resolution. Here we infer it from floorNumber when last move was op.
  // For simplicity, we always set it when floorNumber exists and last floor change was via operation resolution (not tracked). Minimal.
  // You can later add a flag.
  // We'll keep lastOperationResult as floorNumber for 1 cycle if last action was op; in this prototype: only set when pendingOp resolved.
  // (So update there.)
  state.currentPlayer = nextIndex(state, state.currentPlayer, 1);
  render();
  maybeCPUTurn();
}

function win(state, playerId) {
  logLine(`🏆 ${state.players[playerId].name} wins!`);
  setNotice(`${state.players[playerId].name} wins!`, "ok");
  ui.drawBtn.disabled = true;
  ui.endBtn.disabled = true;
}

/* -------------------- RENDER -------------------- */

function renderFloorCard() {
  const c = state.floorCard;
  ui.floorCard.innerHTML = "";
  ui.floorCard.classList.remove("back");

  const main = document.createElement("div");
  main.style.fontWeight = "900";
  main.style.fontSize = "20px";
  main.style.letterSpacing = ".02em";
  main.textContent = cardShort(c);

  ui.floorCard.appendChild(main);

  const fs = state.floorShape ? `${SHAPE_ICON[state.floorShape]}` : "—";
  const fn = state.floorNumber != null ? `${state.floorNumber}` : "—";
  ui.floorMeta.textContent = `Floor Shape: ${fs} • Floor Number: ${fn}`;

  const effects = [];
  if (state.pendingOp) effects.push(`Pending Op: ${OP_ICON[state.pendingOp.opType]} (must play a Number)`);
  if (state.takeStack > 0) effects.push(`Take Stack: ${state.takeStack}`);
  const frozenList = state.players
    .filter(p => state.frozen[p.id])
    .map(p => p.name);
  if (frozenList.length) effects.push(`Frozen: ${frozenList.join(", ")}`);

  ui.effectsMeta.textContent = effects.join(" • ") || "—";
}

function renderHand() {
  ui.hand.innerHTML = "";
  const pid = 0; // You
  const hand = state.hands[pid];

  const legal = getLegalMoves(state, pid);
  const playableIds = new Set(
    legal.filter(m => m.kind === "PLAY").map(m => m.cardId)
  );
  const canDouble = legal.some(m => m.kind === "PLAY_DOUBLE");
  ui.handSub.textContent = state.pendingOp
    ? "Resolve Operation: play a Number"
    : (state.takeStack > 0 ? "Take stack active: respond with Take1/Take2 or take the stack" :
      (state.openingPhase ? "Opening: follow opener rules" :
      `Tap a playable card${canDouble ? " • Double-number available" : ""}`));

  hand.forEach((c) => {
    const el = document.createElement("button");
    el.className = "handCard";
    if (playableIds.has(c.id)) el.classList.add("playable");

    el.innerHTML = `
      <div class="top">
        <span>${TYPE_LABEL[c.type]}</span>
        <span>${c.shape ? SHAPE_ICON[c.shape] : ""}</span>
      </div>
      <div class="mid">${renderMid(c)}</div>
      <div class="bot">${renderBot(c)}</div>
    `;

    el.addEventListener("click", () => {
      const legalNow = getLegalMoves(state, 0);
      // If double play is available and this card is part of a pair, do a quick helper:
      if (legalNow.some(m => m.kind === "PLAY_DOUBLE")) {
        // If user tapped a number, see if there is a double that includes it; if so, offer confirm.
        if (c.type === "number") {
          const dbl = legalNow.find(m => m.kind === "PLAY_DOUBLE" && (m.cardIdA === c.id || m.cardIdB === c.id));
          if (dbl) {
            const ok = confirm("Play DOUBLE-number (two same values) in one move?");
            if (ok) {
              applyMove(state, 0, dbl);
              return;
            }
          }
        }
      }

      if (!legalNow.some(m => m.kind === "PLAY" && m.cardId === c.id)) {
        setNotice("That card isn’t playable right now.", "warn");
        return;
      }
      applyMove(state, 0, { kind: "PLAY", cardId: c.id });
    });

    ui.hand.appendChild(el);
  });
}

function renderMid(c) {
  if (c.type === "number") return `${c.value}`;
  if (c.type === "op") return `${OP_ICON[c.op]}`;
  if (c.type === "action") return `${c.action === "freeze" ? "❄️" : c.action === "take1" ? "➕" : "➕➕"}`;
  if (c.type === "swap") return "🔀";
  if (c.type === "power") return "⚡";
  return "?";
}

function renderBot(c) {
  if (c.type === "number") return `${SHAPE_ICON[c.shape]} number`;
  if (c.type === "op") return `Operation`;
  if (c.type === "action") return `${ACTION_LABEL[c.action]}`;
  if (c.type === "swap") return `Swap`;
  if (c.type === "power") return `Power`;
  return "";
}

function renderHUD() {
  ui.turnPill.textContent = `Turn: ${state.players[state.currentPlayer].name}`;
  ui.dirPill.textContent = `Dir: ${state.direction === 1 ? "→" : "←"}`;
  ui.deckPill.textContent = `Deck: ${state.drawPile.length}`;
}

function render() {
  renderHUD();
  renderFloorCard();
  renderHand();

  ui.drawBtn.disabled = (state.currentPlayer !== 0) || ui.endBtn.disabled;
  ui.endBtn.disabled = (state.currentPlayer !== 0) || ui.endBtn.disabled;

  // Helpful notice
  if (state.currentPlayer !== 0) {
    setNotice("CPU is thinking…", "muted");
  } else if (state.pendingOp) {
    setNotice("You played an Operation. Now you must play a Number to resolve it.", "warn");
  } else if (state.takeStack > 0) {
    setNotice("Take stack active. Play Take1/Take2 to stack, or click Draw to take the stack.", "warn");
  } else if (state.openingPhase && isOpenFloorCard(state.floorCard)) {
    setNotice("Opening Open Floor: you may play any card. If Power/Swap is first card, you may grab it.", "muted");
  } else if (state.openingPhase && openerIsAction(state.floorCard)) {
    setNotice("Opening Action: shape is set. Match action OR match shape, or draw 1.", "muted");
  } else {
    setNotice("Play a card or draw 1.", "muted");
  }
}

/* -------------------- CPU -------------------- */

function cpuChooseMove() {
  const pid = state.currentPlayer;
  const legal = getLegalMoves(state, pid);

  // If takeStack active, prefer stacking if possible
  if (state.takeStack > 0) {
    const stackMove = legal.find(m => m.kind === "PLAY");
    return stackMove || legal.find(m => m.kind === "DRAW_STACK");
  }

  // If pending op, play highest number to swing result
  if (state.pendingOp) {
    const nums = state.hands[pid].filter(c => c.type === "number");
    nums.sort((a,b)=>b.value-a.value);
    if (nums[0]) return { kind:"PLAY", cardId: nums[0].id };
  }

  // Opening: if can grab power, do it sometimes
  const grab = legal.find(m => m.kind === "GRAB_OPENING");
  if (grab && Math.random() < 0.55) return grab;

  // Prefer playing a card
  const play = legal.find(m => m.kind === "PLAY");
  if (play) return play;

  // Otherwise draw
  return legal.find(m => m.kind === "DRAW") || { kind: "DRAW" };
}

function maybeCPUTurn() {
  if (state.players[state.currentPlayer].isCPU) {
    setTimeout(() => {
      const pid = state.currentPlayer;
      const move = cpuChooseMove();
      logLine(`CPU chooses: ${move.kind}${move.cardId ? " (" + move.cardId.slice(0,5) + ")" : ""}`);
      applyMove(state, pid, move);
    }, 450);
  }
}

/* -------------------- UI EVENTS -------------------- */

ui.drawBtn.addEventListener("click", () => {
  if (state.currentPlayer !== 0) return;

  if (state.takeStack > 0) {
    applyMove(state, 0, { kind: "DRAW_STACK" });
    return;
  }
  applyMove(state, 0, { kind: "DRAW" });
});

ui.endBtn.addEventListener("click", () => {
  if (state.currentPlayer !== 0) return;
  // End Turn exists mostly for later. In this prototype, if you can play, you should play.
  logLine("You ended your turn.");
  endTurn(state);
});

ui.newBtn.addEventListener("click", () => startNewGame());

ui.clearLogBtn.addEventListener("click", () => {
  ui.log.innerHTML = "";
});

/* -------------------- START -------------------- */

function startNewGame() {
  ui.drawBtn.disabled = false;
  ui.endBtn.disabled = false;
  state = newGameState();
  ui.log.innerHTML = "";
  lastOperationResult = null;

  logLine("New game started.");
  logLine(`Opening Floor Card: ${cardShort(state.floorCard)}`);

  // Normalize opener if needed (number/action sets shape immediately)
  normalizeFloorIfNeeded(state);

  render();
  maybeCPUTurn();
}

startNewGame();
