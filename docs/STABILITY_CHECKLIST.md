# COMPOUND Stability Checklist

> **Purpose**: Prioritized checklist for ensuring uninterrupted gameplay.  
> **Version**: v1.3  
> **Debug Tools**: `?debug=1` (trace logging), `?debugHud=1` (live state overlay)

---

## Priority A: Hard Blockers (Game Cannot Continue)

These issues stop the game entirely. Players cannot take any action.

### A1. Stuck Turn — No Player Can Act
| Field | Value |
|-------|-------|
| **Symptom** | Game freezes. No cards can be played, draw button unresponsive. |
| **Subsystem** | Turn Engine |
| **Trace Fields** | `currentPlayer`, `turnPhase`, `pendingOp`, `pendingTakeCount` |
| **validateState Check** | Stuck-turn detection (30s+ since last action) |
| **Likely Cause** | `currentPlayer` set to invalid index, or state stuck in limbo phase |

### A2. Infinite Draw Loop
| Field | Value |
|-------|-------|
| **Symptom** | Game keeps drawing cards without advancing turn. |
| **Subsystem** | Draw / Turn Engine |
| **Trace Fields** | Sequential `draw` entries without `endTurn` |
| **validateState Check** | `consecutiveDrawCount >= 6` triggers floor refresh |
| **Likely Cause** | No legal moves detected but draw doesn't end turn |

### A3. Empty Deck + Empty Discard (Cannot Draw)
| Field | Value |
|-------|-------|
| **Symptom** | Player must draw but no cards available. |
| **Subsystem** | Draw |
| **Trace Fields** | `deckSize: 0`, check if reshuffle triggered |
| **validateState Check** | `drawPile.length < 0` (impossible state) |
| **Likely Cause** | Reshuffle logic failed or discard pile improperly cleared |

### A4. Pending Operation Never Resolves
| Field | Value |
|-------|-------|
| **Symptom** | "Play a Number to resolve" message persists forever. |
| **Subsystem** | Operation Resolve |
| **Trace Fields** | `pendingOp` not null for multiple turns |
| **validateState Check** | N/A (needs timeout logic) |
| **Likely Cause** | Player has no numbers, or number validation rejects all cards |

### A5. AI Turn Never Completes
| Field | Value |
|-------|-------|
| **Symptom** | CPU's turn starts but never ends. Human player cannot act. |
| **Subsystem** | AI / Turn Engine |
| **Trace Fields** | `currentPlayer: 1` persists, no `endTurn` logged |
| **validateState Check** | Stuck-turn detection |
| **Likely Cause** | `maybeCPUTurn()` threw exception or infinite loop in AI logic |

---

## Priority B: Incorrect Outcomes (Game Continues, But Wrong)

These issues allow play to continue but produce incorrect game results.

### B1. Take Stack Not Accumulating
| Field | Value |
|-------|-------|
| **Symptom** | Take1/Take2 played but stack count doesn't increase. |
| **Subsystem** | Take Stack |
| **Trace Fields** | `takeStackIncrement` → `total` field |
| **validateState Check** | `pendingTakeCount >= 0` |
| **Likely Cause** | Wrong move kind applied, or `pendingTakeCount` reset prematurely |

### B2. Take Stack Resolved to Wrong Player
| Field | Value |
|-------|-------|
| **Symptom** | Player A plays Take, but Player B doesn't receive cards. |
| **Subsystem** | Take Stack / Turn Engine |
| **Trace Fields** | `takeStackResolve` → `playerId`, `drawn` |
| **validateState Check** | N/A |
| **Likely Cause** | Turn advanced before stack resolution, or wrong player index |

### B3. Freeze Not Applied / Cleared Incorrectly
| Field | Value |
|-------|-------|
| **Symptom** | Freeze card played but target can still play normally. |
| **Subsystem** | Freeze Logic |
| **Trace Fields** | `frozen` array in state snapshot |
| **validateState Check** | N/A |
| **Likely Cause** | `frozen[targetId]` not set, or cleared on wrong turn |

### B4. Operation Result Wrong
| Field | Value |
|-------|-------|
| **Symptom** | 5 + 3 shows result other than 8. |
| **Subsystem** | Operation Resolve |
| **Trace Fields** | `operationResolve` → `opType`, `baseNumber`, `operand`, `result` |
| **validateState Check** | N/A |
| **Likely Cause** | `resolveOperation()` math error or wrong operands passed |

### B5. Result-Match Play Rejected Incorrectly
| Field | Value |
|-------|-------|
| **Symptom** | Operation yields 8, player has 8, but cannot play it. |
| **Subsystem** | Operation Resolve / Legal Moves |
| **Trace Fields** | `lastOperationResult`, `lastOperationExpiresAt` |
| **validateState Check** | N/A |
| **Likely Cause** | Result expired too soon, or `isOperationResultMatchAllowed()` bug |

### B6. Swap Direction Not Reversed
| Field | Value |
|-------|-------|
| **Symptom** | Swap "Reverse" chosen but direction unchanged. |
| **Subsystem** | Swap |
| **Trace Fields** | `direction` before/after in trace |
| **validateState Check** | N/A |
| **Likely Cause** | `state.direction *= -1` not executed |

### B7. Wrong Winner Declared
| Field | Value |
|-------|-------|
| **Symptom** | Player with cards remaining wins, or winner declared prematurely. |
| **Subsystem** | Win Condition |
| **Trace Fields** | `handSizes` at win moment |
| **validateState Check** | N/A |
| **Likely Cause** | `hands[playerId].length === 0` check failed or wrong player ID |

### B8. Floor Shape Not Updated After Play
| Field | Value |
|-------|-------|
| **Symptom** | Card played but floor shape doesn't match it. |
| **Subsystem** | Floor Management |
| **Trace Fields** | `floorShape`, `floorCard` in trace payload |
| **validateState Check** | N/A |
| **Likely Cause** | `state.floorShape = c.shape` not called |

---

## Priority C: UI Mismatches (Cosmetic / Confusing)

These don't affect outcomes but confuse players or look broken.

### C1. Hand Count Mismatch
| Field | Value |
|-------|-------|
| **Symptom** | HUD shows 7 cards but hand displays 6. |
| **Subsystem** | Render |
| **Trace Fields** | `handSizes` in debug HUD vs actual DOM elements |
| **validateState Check** | N/A |
| **Likely Cause** | `renderHand()` not called after state change |

### C2. Floor Card Visual Doesn't Match State
| Field | Value |
|-------|-------|
| **Symptom** | Floor shows Circle 5 but state says Triangle 3. |
| **Subsystem** | Render / Floor |
| **Trace Fields** | `floorCard` in trace vs DOM `.floorCard` element |
| **validateState Check** | N/A |
| **Likely Cause** | `renderFloorCard()` using stale reference |

### C3. Notice Message Stale / Wrong
| Field | Value |
|-------|-------|
| **Symptom** | "Play a Number to resolve" shown when no operation pending. |
| **Subsystem** | UI / Notice |
| **Trace Fields** | `pendingOp` in state |
| **validateState Check** | N/A |
| **Likely Cause** | `setNotice()` not called after state change |

### C4. Opponent Hand Count Wrong
| Field | Value |
|-------|-------|
| **Symptom** | Opponent shows 3 back cards but actually has 5. |
| **Subsystem** | Render / Opponent Zone |
| **Trace Fields** | `handSizes[1]` in trace |
| **validateState Check** | N/A |
| **Likely Cause** | Opponent hand render capped or not updated |

### C5. Draw Button Enabled When Not Player's Turn
| Field | Value |
|-------|-------|
| **Symptom** | Human can click Draw during CPU turn. |
| **Subsystem** | UI / Turn Guard |
| **Trace Fields** | `currentPlayer` |
| **validateState Check** | N/A |
| **Likely Cause** | `ui.drawBtn.disabled` not set correctly in `render()` |

### C6. Take Stack Badge Not Visible
| Field | Value |
|-------|-------|
| **Symptom** | Take stack is 3 but no indicator shown. |
| **Subsystem** | UI / Badge |
| **Trace Fields** | `pendingTakeCount` |
| **validateState Check** | N/A |
| **Likely Cause** | `updateSuperscriptBadge()` not reflecting take state |

---

## Quick Diagnostic Commands

```javascript
// View current state snapshot
console.log(state);

// View last 30 trace entries
console.log(__traceBuffer.slice(-30));

// Force validate
validateState();

// Check if stuck
console.log('Last action:', Date.now() - __lastActionTimestamp, 'ms ago');
```

---

## Debug Flags Reference

| Flag | Activation | Purpose |
|------|------------|---------|
| `?debug=1` | URL or `localStorage.debug='1'` | Enables trace logging + validation |
| `?debugHud=1` | URL or `localStorage.debugHud='1'` | Shows live state overlay |
| `?tutorialDebug` | URL | Tutorial animation diagnostics |
| `?uiDebug=1` | URL | UI scale manager logging |

---

## Subsystem Quick Reference

| Subsystem | Key Functions | Key State Fields |
|-----------|---------------|------------------|
| Turn Engine | `endTurn()`, `nextIndex()`, `maybeCPUTurn()` | `currentPlayer`, `direction`, `turnCounter` |
| Take Stack | `applyMove()` STACK_TAKE / DRAW_STACK | `pendingTakeCount`, `pendingTakeShape`, `takeActive` |
| Operation Resolve | `resolveOperation()`, `applyMove()` | `pendingOp`, `lastOperationResult`, `lastOperationExpiresAt` |
| AI | `cpuTurn()`, `getLegalMoves()` | `players[1].isCPU` |
| Draw | `drawCards()` | `drawPile`, `discardPile` |
| Swap | `applyMove()` SWAP_* kinds | `swapActionType`, `swapReverseActive` |
| Freeze | Freeze card handling in `applyMove()` | `frozen[]`, `freezeActive` |
| Floor | `setFloorCard()`, `flipNewFloor()` | `floorCard`, `floorShape`, `floorNumber` |
