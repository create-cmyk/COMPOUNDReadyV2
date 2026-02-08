# COMPOUND State Mutation Audit Report

> **Purpose**: Identify all locations where critical game state is mutated.  
> **Goal**: Find scattered logic and recommend centralization.  
> **Date**: 2026-02-03

---

## 1. currentPlayer Mutations

| Location | Line | Description | Duplicated? |
|----------|------|-------------|-------------|
| `endTurn()` | 8335 | `state.currentPlayer = nextIndex(state, state.currentPlayer, 1)` | **UNIQUE** - only place that advances turn |
| `initState()` | ~6975 | Initial assignment `currentPlayer: 0` | N/A (initialization) |

### Assessment
✅ **GOOD**: Turn advancement is centralized in `endTurn()`. All 20+ call sites to `endTurn(state)` properly delegate.

---

## 2. direction Mutations

| Location | Line | Description | Duplicated? |
|----------|------|-------------|-------------|
| `applyMove()` - CPU Swap reverse | 8242 | `state.direction *= -1` | **DUPLICATED** |
| `applyMove()` - Human Swap reverse | 8267 | `state.direction *= -1` | **DUPLICATED** |
| `initState()` | ~6988 | Initial assignment `direction: 1` | N/A (initialization) |

### Assessment
⚠️ **SCATTERED**: Direction reversal logic is duplicated in two places (CPU path vs Human path). Should be a single helper like `reverseDirection(state)`.

---

## 3. pendingTakeCount Mutations

| Location | Line | Description | Duplicated? |
|----------|------|-------------|-------------|
| `initState()` | 6979 | Initial `pendingTakeCount: 0` | N/A |
| `applyMove()` - Take stack (STACK_TAKE) | 7640 | `state.pendingTakeCount += amt` | **DUPLICATED** |
| `applyMove()` - Take resolution (DRAW_STACK) | 7664 | `state.pendingTakeCount = 0` | **UNIQUE** |
| `applyMove()` - Action card Take logic | 8100 | `state.pendingTakeCount += amt` | **DUPLICATED** with 7640 |

### Assessment
⚠️ **SCATTERED**: Take stack increment appears in 2 places (lines 7640, 8100). Should be a helper like `incrementTakeStack(state, amount)`.

---

## 4. frozen[] Mutations

| Location | Line | Description | Duplicated? |
|----------|------|-------------|-------------|
| `applyMove()` - Break freeze (ops) | 7566 | `state.frozen[playerId] = false` | Multiple clear points |
| `applyMove()` - Pre-freeze pass | 7583 | `state.frozen[playerId] = false` | Duplicated |
| `applyMove()` - Apply freeze to next | 7585 | `state.frozen[nextPlayer] = true` | **UNIQUE** for this path |
| `applyMove()` - Draw while frozen | 7604, 7613 | `state.frozen[playerId] = false` | Duplicated |
| `applyMove()` - Action freeze apply | 8088 | `state.frozen[target] = true` | **DUPLICATED** with 7585 |

### Assessment
⚠️ **SCATTERED**: Freeze set/clear appears in 6 locations. Should use helpers:
- `applyFreeze(state, targetId)`
- `clearFreeze(state, playerId)`

---

## 5. Deck (drawPile) Mutations

| Location | Line | Description | Duplicated? |
|----------|------|-------------|-------------|
| **Pop (draw)** |  |  |  |
| `flipNewFloor()` | 7429 | `state.drawPile.pop()` | UNIQUE - new floor card |
| `SWAP_BURN` path | 7708 | `state.drawPile.shift()` | UNIQUE - bottom card |
| `drawCards()` | 8305 | `state.drawPile.pop()` | **CENTRAL** - all draws go here |
| **Reassignment (reshuffle)** |  |  |  |
| `flipNewFloor()` | 7425 | `state.drawPile = pool` | **DUPLICATED** reshuffle |
| `SWAP_BURN` path | 7704 | `state.drawPile = pool` | **DUPLICATED** reshuffle |
| `drawCards()` | 8301 | `state.drawPile = pool` | **DUPLICATED** reshuffle |
| `pushToDiscard()` overflow | 7468 | `state.drawPile = state.drawPile.concat(toMove)` | UNIQUE - history overflow |

### Assessment
⚠️ **SCATTERED**: Reshuffle logic is copy-pasted in 3 locations. Should be:
```javascript
function reshuffleDiscardIntoDeck(state) {
  const keep = state.floorCard;
  const pool = state.discardPile.splice(0);
  shuffle(pool);
  state.drawPile = pool;
  state.floorCard = keep;
}
```

---

## 6. Hand Mutations (hands[].push/splice)

| Location | Line | Description | Duplicated? |
|----------|------|-------------|-------------|
| **Adding cards** |  |  |  |
| `initState()` | 6959-6960 | Deal initial hands | N/A |
| `drawCards()` | 8305 | `state.hands[playerId].push(c)` | **CENTRAL** |
| Freeze return | 7579 | `state.hands[playerId].push(freezeCard)` | Edge case |
| Unplayable return | 7635, 7863, 7877, 7883, 7944, 7956, 8011, 8017, 8072, 8131, 8199 | Push card back if invalid | **MANY DUPLICATES** |
| GRAB_OPENING | 7684 | `state.hands[playerId].push(fc)` | UNIQUE |
| SWAP_BURN | 7710 | `state.hands[playerId].push(bottom)` | UNIQUE |
| Swap hand exchange | 7754-7798 | Multiple push patterns | Complex, varies by swap type |
| **Removing cards** |  |  |  |
| `removeFromHandById()` | 7411 | `hand.splice(idx, 1)[0]` | **CENTRAL** |

### Assessment
⚠️ **VERY SCATTERED**: "Return card to hand if invalid" appears 11+ times. Pattern:
```javascript
state.hands[playerId].push(c);
setNotice("Not playable: ...", "warn");
render();
return;
```
Should be a helper: `returnCardToHand(state, playerId, card, reason)`.

---

## 7. Floor Card Mutations

| Location | Line | Description | Duplicated? |
|----------|------|-------------|-------------|
| **Via setFloorCard()** |  |  |  |
| `flipNewFloor()` | 7430 | `setFloorCard(state, newFloor)` | Centralized |
| `applyMove()` - freeze pass | 7587 | `setFloorCard(state, freezeCard)` | Uses helper |
| `applyMove()` - STACK_TAKE | 7643 | `setFloorCard(state, c)` | Uses helper |
| `applyMove()` - various plays | 7807, 7823, 7898, 7933, 7964, 7989, 8026, 8079, 8142, 8161 | `setFloorCard(state, c)` | Uses helper ✅ |
| **Direct assignment** |  |  |  |
| `flipNewFloor()` reshuffle | 7426 | `state.floorCard = keep` | Direct |
| `GRAB_OPENING` | 7690 | `state.floorCard = null` | Direct |
| SWAP_BURN reshuffle | 7705 | `state.floorCard = keep` | Direct |
| `drawCards()` reshuffle | 8302 | `state.floorCard = keep` | Direct |

### Assessment
✅ **MOSTLY GOOD**: `setFloorCard()` is used consistently for normal plays (14 call sites).  
⚠️ **ISSUE**: Direct `state.floorCard =` still used in 4 places (reshuffle and clear). Should route through helper.

---

## Summary: Duplication Hotspots

| Issue | Count | Severity | Recommendation |
|-------|-------|----------|----------------|
| Reshuffle logic | 3 places | HIGH | Create `reshuffleDiscardIntoDeck(state)` |
| Direction reversal | 2 places | MEDIUM | Create `reverseDirection(state)` |
| Take stack increment | 2 places | MEDIUM | Create `incrementTakeStack(state, amt)` |
| Freeze set/clear | 6 places | HIGH | Create `applyFreeze()` / `clearFreeze()` |
| Return card to hand | 11+ places | HIGH | Create `returnCardToHand(state, playerId, card, reason)` |

---

## Recommendation: Central Turn Engine

Currently, turn advancement is **well centralized** in `endTurn()`. However, the following should be folded into a unified state mutation layer:

### Proposed: `stateMutations.js` or inline helpers

```javascript
// === TURN ENGINE ===
function advanceTurn(state) { /* current endTurn() logic */ }

// === DECK MANAGEMENT ===
function reshuffleDiscardIntoDeck(state) { /* 3 duplicate sites → 1 */ }
function drawCard(state, playerId) { /* wrapper around drawCards for single */ }

// === TAKE STACK ===
function incrementTakeStack(state, amount, shape) { /* 2 sites → 1 */ }
function resolveTakeStack(state, playerId) { /* draw + clear */ }

// === FREEZE ===
function applyFreeze(state, targetId) { /* set frozen, log */ }
function clearFreeze(state, playerId) { /* 6 sites → 1 */ }

// === HAND ===
function returnCardToHand(state, playerId, card, reason) { /* 11+ sites → 1 */ }

// === DIRECTION ===
function reverseDirection(state) { /* 2 sites → 1 */ }
```

### Why This Matters
1. **Single source of truth** for each mutation type
2. **Easier debugging** — one breakpoint per mutation category
3. **Consistent logging** — traceAction calls in one place
4. **Safer refactoring** — change logic once, not 11 times

---

## Call Site Index

### endTurn() — 21 call sites
Lines: 7570, 7598, 7607, 7617, 7652, 7670, 7692, 7715, 7742, 7814, 7830, 7923, 7939, 7983, 8003, 8114, 8148, 8166, 8234, 8245, 8276

### drawCards() — 8 call sites
Lines: 7568, 7596, 7615, 7658, 7720, 8093, 8232, 8273

### setFloorCard() — 14 call sites
Lines: 7430, 7587, 7643, 7807, 7823, 7898, 7933, 7964, 7989, 8026, 8079, 8142, 8161

### removeFromHandById() — 1 call site
Line: 7411 (defined), called internally by applyMove

---

## Conclusion

| Category | Status |
|----------|--------|
| Turn advancement (`currentPlayer`) | ✅ Centralized in `endTurn()` |
| Direction reversal | ⚠️ Duplicated (2 places) |
| Take stack | ⚠️ Duplicated (2 increment sites) |
| Freeze management | ⚠️ Scattered (6 places) |
| Deck reshuffle | ⚠️ Duplicated (3 places) |
| Hand return on invalid | ⚠️ Very scattered (11+ places) |
| Floor card assignment | ✅ Mostly via `setFloorCard()` |

**Priority for refactor**: Reshuffle → Freeze → Hand return → Take stack → Direction
