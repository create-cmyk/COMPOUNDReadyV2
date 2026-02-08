# RULE INTERACTIONS — COMPOUND (Prototype)

## Purpose
This document defines how rules combine and in what order they resolve.
It is used to:
- prevent contradictory behavior
- guide AI legality checks
- guide turn engine design
- speed up bug fixing (no guessing)

---

## Core Concepts (Vocabulary)
- **Floor Card**: the current face-up card to match/resolve against
- **Pending Take**: total Take count accumulated (stacked)
- **Direction**: clockwise / counter-clockwise (for 3–4 players)
- **Action Cards**: Take1/Take2, Freeze, Swap, Swap Reverse, Power (and Operations are their own category)
- **Number Cards**: shape + value (0–9)

---

## Priority Order (Resolution)
When multiple effects could apply, resolve in this order:

1) **Pending Take must resolve OR be continued**  
   - If a player cannot add to Take stack (play Take1/Take2 legally), they must draw the pending amount and pending resets.

2) **Operation resolution chain**  
   - If an Operation is played, the same player must immediately play one Number card to resolve it.

3) **Multi-number special (Value Match) chain**  
   - If player starts value-match multi-play, they must play 2+ of that value in the same turn.

4) **Freeze / Skip effect**
5) **Reverse / Swap Reverse effect**
6) **Swap actions (swap with pile / swap hands)**
7) **Power actions**

*(If your actual written rules differ, we align this list to them — but you must pick one order.)*

---

## Rule Interaction Matrix (Quick Reference)

Legend:
- ✅ Allowed / works normally
- 🚫 Not allowed
- ⚠️ Allowed but with priority/constraints
- ➜ “Resolves before” / “Overrides”

| Rule A \ Rule B | Take Stack | Freeze | Swap Reverse | Swap (pile) | Swap Hands | Power | Operations | Shape Match | Value-Match Multi |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Take Stack** | — | ⚠️ Take resolves first | ⚠️ Take resolves first | ⚠️ Take resolves first | ⚠️ Take resolves first | 🚫 Power cannot override Take | ⚠️ Take resolves first | ✅ if legal to play | ⚠️ if multi-play legal, but Take priority |
| **Freeze** | ⚠️ after Take | — | ✅ | ✅ | ✅ | ⚠️ depends on rule | ⚠️ depends on rule | ✅ | ✅ |
| **Swap Reverse** | ⚠️ after Take | ✅ | — | ⚠️ | ⚠️ | ⚠️ | ⚠️ | ✅ | ✅ |
| **Swap (pile)** | ⚠️ after Take | ✅ | ⚠️ | — | ⚠️ | ⚠️ | ⚠️ | ✅ | ✅ |
| **Swap Hands** | ⚠️ after Take | ✅ | ⚠️ | ⚠️ | — | ⚠️ | ⚠️ | ✅ | ✅ |
| **Power** | 🚫 | ⚠️ | ⚠️ | ⚠️ | ⚠️ | — | ⚠️ | ✅ | ✅ |
| **Operations** | ⚠️ after Take | ⚠️ | ⚠️ | ⚠️ | ⚠️ | ⚠️ | — | ✅ | ✅ |
| **Shape Match** | ✅ if legal | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | — | ✅ |
| **Value-Match Multi** | ⚠️ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | — |

---

## Turn Engine Diagram (Plain Text)

### Normal Turn
1) Determine legal actions based on Floor + current constraints (Pending Take, Freeze, etc.)
2) Player chooses:
   - play one legal card OR
   - draw one card (if allowed)
3) Resolve card effects
4) Advance turn based on direction

### Forced Take Resolution
- If Pending Take > 0:
  - Player may only respond with a legal Take1/Take2 (if rules allow)
  - Else player draws Pending Take, Pending Take resets, turn ends

### Operation Chain
- Play Operation
- Immediately play one Number
- Resolve: FloorValue (op) PlayedValue => result (0–9)
- New Floor: result with played-number shape
- Turn ends

### Value-Match Multi Chain
- Floor must be Number
- Player plays 2+ Number cards with same value as Floor value
- Shapes don’t matter for legality
- Last played card sets new Floor shape (value stays same)
- Turn ends

---

## Top 10 “Bug Edge” Cases to Test
1) Pending Take + Reverse in 3–4 players
2) Pending Take + Operation attempt (should be blocked or handled by priority)
3) Operation when Floor is not a Number (should be illegal)
4) Value-Match Multi when player has only 1 matching value (illegal)
5) Swap Reverse stacking / cancellation rules
6) Swap Hands in 3–4 players with counter rules
7) Freeze applied to next player with direction changes
8) Deck empty / reshuffle rules
9) AI selecting illegal action when constraints active
10) UI “playable glow” disagrees with legality check
