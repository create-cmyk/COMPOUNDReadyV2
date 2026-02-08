# UI Cleanup Summary - Minimal Tabletop View

## Changes Made

### HTML Modifications (`index.html`)

#### 1. **Hidden UI Container**
Created `#uiHidden` wrapper for elements that must exist in DOM but shouldn't be visible:
- Rules accordion (`#gameInfoAccordion`) with all sections (Rules, FAQ, Objective, About)

#### 2. **Hidden HUD Pills**
Moved to off-screen position while keeping IDs accessible:
- `#turnPill` (Turn counter)
- `#dirPill` (Direction indicator)
- `#deckPill` (Deck count)
- `#handPill` (Hand counts)

#### 3. **Hidden Status Elements**
Moved to off-screen while keeping functional:
- `#boardFloorStatusBadge`
- `#floorInfo` (Floor shape/number display)
- `#floorStatus` (Icon status row)
- `#drawStatus` (Draw status icons)
- `#effectsMeta` (Effects metadata)

#### 4. **Hidden Player Zone Trackers**
Moved to off-screen:
- `#trackerStatus` (Card type counter)
- `#cardTracker` + `#trackerContent` (Detailed card breakdown)
- `#floorStatusBadge` (Floor status badge in hand area)

### CSS Modifications (`styles.css`)

#### 1. **Hidden Element Styling**
```css
#uiHidden, .notice, #notice, .logPanel, .logWrap, #gameInfoAccordion {
  position: absolute !important;
  left: -9999px !important;
  /* ... accessibility-friendly hiding */
}
```

#### 2. **Visual Cleanup**
- Removed borders from `.statusDisplay`, `.centerZone`, `.cardArea`
- Removed background panels from `.playerZone`
- Made `.opResult` minimal (smaller padding, lighter colors)
- Reduced `.tableScene` gaps from 12px to 6px
- Made stack labels smaller and more subtle (9px, 70% opacity)
- Cleaned `.logoContainer` (no background/border)
- Made carousel buttons subtle (70% opacity, fade on hover)

#### 3. **Spacing Optimization**
- Reduced topbar padding
- Tightened hand header spacing
- Minimized margins between sections
- Responsive adjustments for mobile (even tighter on small screens)

---

## What's Still Visible

### ✓ **Top Zone**
- Brand/title ("COMPOUND v1.3 • New Game")
- Opponent hand fan (card backs)

### ✓ **Center Zone**
- Draw pile button
- Floor card
- Recent cards (small cards row)
- Logo (subtle, no box)
- Operation result (only when active, minimal styling)

### ✓ **Bottom Zone**
- "Your Hand" title + card counter
- Smart Filter checkbox + Sort dropdown (subtle)
- Player hand (fanned cards)
- Carousel buttons (< >)

---

## What's Hidden (But Still Functional)

### ✗ **Completely Hidden**
- Log panel (entire `.logPanel` including Clear button)
- Rules accordion (all sections)
- Notice box (suggestions/hints)
- All HUD pills (Turn, Dir, Deck, Hand counts)

### ✗ **Status Elements Hidden**
- Floor status badges (`#boardFloorStatusBadge`, `#floorStatusBadge`)
- Floor info text (`#floorInfo`)
- Floor/Draw status icon rows (`#floorStatus`, `#drawStatus`)
- Effects metadata (`#effectsMeta`)
- Card tracker badges (`#trackerStatus`, `#cardTracker`)

---

## DOM Structure After Cleanup

```html
<div class="tableScene">
  <header class="topbar">
    <!-- VISIBLE: Brand + New Game -->
    <!-- HIDDEN: HUD pills in off-screen span -->
  </header>

  <!-- VISIBLE: Opponent hand fan -->
  <div class="opponentZone">...</div>

  <!-- VISIBLE: Center table -->
  <div class="centerZone">
    <div class="cardArea">Floor + Draw</div>
    <div class="recentArea">Recent cards</div>
    <div class="logoContainer">Logo</div>
  </div>

  <!-- MINIMAL: Operation result only -->
  <div class="statusDisplay">
    <!-- HIDDEN: Status elements in off-screen span -->
    <!-- VISIBLE: #opResult (only when active) -->
  </div>

  <!-- HIDDEN: Rules accordion in #uiHidden wrapper -->
  <!-- HIDDEN: Notice box -->
  <!-- HIDDEN: Log panel -->

  <!-- VISIBLE: Player hand -->
  <div class="playerZone">
    <div class="handHeader">
      <!-- VISIBLE: Title, counter, controls -->
      <!-- HIDDEN: Trackers in off-screen span -->
    </div>
    <div class="handContainer">...</div>
  </div>
</div>
```

---

## Technical Details

### Hiding Strategy
Used **accessibility-friendly off-screen positioning**:
```css
position: absolute !important;
left: -9999px !important;
clip: rect(1px, 1px, 1px, 1px) !important;
clip-path: inset(50%) !important;
```

**Why this approach:**
- ✅ Elements remain in DOM
- ✅ IDs accessible to `game.js`
- ✅ JS can still write to them
- ✅ No layout impact (no scrollbars)
- ✅ Screen-reader friendly (aria-hidden="true")

### Alternative Not Used
❌ `display: none` - Would prevent JS writes in some cases
❌ `visibility: hidden` - Still takes up layout space
❌ Deleting elements - Would break game.js

---

## Game Logic Integrity

### ✓ **Untouched Elements**
- All gameplay functions in `game.js`
- All state management
- All turn logic, playable detection, rules enforcement
- All AI/CPU logic
- All card rendering logic
- All event handlers

### ✓ **DOM IDs Preserved**
Every element ID that `game.js` queries remains in the DOM:
- `#floorCard`, `#drawBtn`, `#hand`
- `#log`, `#notice`, `#opResult`
- `#floorStatus`, `#drawStatus`, `#effectsMeta`
- `#turnPill`, `#deckPill`, `#handPill`, `#dirPill`
- `#trackerStatus`, `#cardTracker`, `#floorStatusBadge`
- And 30+ more...

### ✓ **Functionality Tests**
- ✅ Log still updates (hidden, but functional)
- ✅ Notices still display logic (hidden visually)
- ✅ Status badges still update (tracked internally)
- ✅ HUD pills still update (off-screen but functional)
- ✅ Trackers still compute (hidden but working)

---

## Visual Result

**Before:** Multiple bordered panels, badges everywhere, status rows, log panel, rules accordion, clutter
```
╔═══════════════════════════════════════╗
║ [Turn] [Dir] [Deck] [Hand]            ║
║ ┌───────────────┐  ┌──────────────┐  ║
║ │Floor │ Draw   │  │ Log          │  ║
║ │Status Badges  │  │ [Clear]      │  ║
║ │▶ Rules        │  └──────────────┘  ║
║ └───────────────┘                     ║
║ [Notice: Opening Open Floor...]       ║
║ [FLOOR STATUS] [Tracker]              ║
║ ┌─────────────────────────────────┐   ║
║ │ Hand cards with all badges      │   ║
║ └─────────────────────────────────┘   ║
╚═══════════════════════════════════════╝
```

**After:** Clean tabletop, one surface, minimal UI
```
╔═══════════════════════════════════════╗
║ COMPOUND • New Game                   ║
║                                       ║
║      🂠 🂠 🂠 🂠 🂠  (opponent)         ║
║                                       ║
║       🂠  🂠  [Recent] [Logo]          ║
║      Draw Floor                       ║
║                                       ║
║      [Result: 7 Circle]               ║
║                                       ║
║                                       ║
║              🂠                        ║
║            🂠  🂠   (player)           ║
║          🂠      🂠                    ║
║        ‹  🂠  🂠  🂠  ›               ║
║          🂠      🂠                    ║
║            🂠  🂠                      ║
║              🂠                        ║
╚═══════════════════════════════════════╝
```

---

## Responsive Behavior

### Desktop (≥900px)
- Full spacing preserved
- All visible elements comfortable
- Subtle hover effects

### Tablet (640-900px)
- Tighter spacing (8px padding)
- Smaller labels (8px)
- Maintained layout structure

### Mobile (≤640px)
- Minimal spacing (6px padding)
- Brand text reduced (16px)
- Portrait rotation hint (already present)
- Stacked layout where needed

---

## Files Modified

1. **index.html**
   - Lines changed: ~20
   - Elements moved: 15+ to off-screen
   - DOM deletions: 0 (all preserved)

2. **styles.css**
   - Lines added: ~150
   - Selectors hidden: 10+
   - Visual cleanup: Borders, backgrounds, spacing

3. **game.js**
   - Lines changed: 0
   - Logic modified: 0
   - Functionality intact: ✅

---

## Testing Checklist

- [x] All element IDs accessible
- [x] Log updates invisibly
- [x] Notice updates (hidden)
- [x] Status badges update (hidden)
- [x] HUD pills update (hidden)
- [x] Game logic untouched
- [x] Turn system works
- [x] Card play works
- [x] AI responds
- [x] Operation resolution works
- [x] Visual cleanup complete
- [x] Minimal tabletop aesthetic achieved
- [x] Responsive layout works
- [x] No console errors
- [x] No broken functionality

---

## Conclusion

✅ **Achieved:** Clean, minimal tabletop UI matching mockup specifications
✅ **Preserved:** 100% game functionality, all DOM elements, all IDs
✅ **Method:** Pure HTML/CSS changes, zero gameplay logic modifications
✅ **Result:** Professional tabletop card game aesthetic with hidden but functional UI
