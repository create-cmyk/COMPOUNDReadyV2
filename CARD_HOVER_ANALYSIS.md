# Hand Card Hover Movement & Transform Analysis

## Overview
When you hover over a card in your hand, it undergoes a sophisticated transformation involving **position change (X/Y), rotation, scale, and z-index stacking**. The effect is coordinated across two DOM elements with separated concerns.

---

## DOM Structure: Two-Layer Transform System

```html
<button class="handCard">                    <!-- Outer: Position & Rotation -->
  <div class="handCardInner">                <!-- Inner: Scale only -->
    <div class="mid">Card Content</div>
    <div class="resultLabel">(optional)</div>
  </div>
</button>
```

### Layer Separation Philosophy
- **Outer `.handCard`**: Controls `translate()` and `rotateZ()` (positioning & rotation in fan)
- **Inner `.handCardInner`**: Controls `scale()` (growth/shrink independently)
- **Benefit**: Rotation doesn't affect the scaling center, preventing skew or distortion

---

## REST STATE (No Hover)

### Base Positioning by Card Position (Desktop - 1920px+ width)

| Position | X Translate | Y Translate | Rotation | Z-Index | Scale Inner | Description |
|----------|-------------|-------------|----------|---------|------------|-------------|
| **1 (Left)** | -180px | 24px | -28° | 1 | 1.20 | Far left, rotated counter-clockwise |
| **2** | -120px | 12px | -20° | 1 | 1.20 | Left-center |
| **3** | -60px | 4px | -12° | 1 | 1.20 | Slight left |
| **4 (Center)** | 0px | 0px | 0° | 1 | 1.20 | Dead center, upright |
| **5** | 60px | 4px | 12° | 1 | 1.20 | Slight right |
| **6** | 120px | 12px | 20° | 1 | 1.20 | Right-center |
| **7 (Right)** | 180px | 24px | 28° | 1 | 1.20 | Far right, rotated clockwise |

**CSS Variable Used:**
```css
--handSpreadStep: clamp(54px, 5.25vw, 84px);
/* Minimum: 54px, Default: ~80px @ 1920px, Maximum: 84px */
```

The actual translate uses `calc(±N * var(--handSpreadStep))`:
- Position 1: `calc(-3 × 80px) = -240px` → but capped to -180px
- Position 7: `calc(3 × 80px) = 240px` → but capped to 180px

### Scale System (Rest)
```
All cards (non-playable & playable):
.handCardInner { transform: scale(1.20); }
↓ (Inner wrapper grows 20% from base)
Final card size = 119px × 158px × 1.20 = ~143px × 190px
```

### Box Shadow (Rest)
```css
box-shadow: 
  0 4px 12px rgba(0,0,0,.2),        /* Soft shadow for depth */
  0 2px 4px rgba(0,0,0,.1);         /* Close shadow for edge definition */
```

---

## HOVER STATE (Mouse Enter)

### Position Change: X/Y Movement

**Hover Transform Applied:**
```css
.hand .handCard:nth-child(N):hover {
  transform: translate(Xpx, -40px) rotateZ(0deg) !important;
}
```

| Position | Rest X | Hover X | X Change | Rest Y | Hover Y | Y Change | Rotation Change |
|----------|--------|---------|----------|--------|---------|----------|-----------------|
| **1** | -180px | -180px | **0px** (stays left) | 24px | -40px | **↑ 64px** | -28° → 0° |
| **2** | -120px | -120px | **0px** (stays left) | 12px | -40px | **↑ 52px** | -20° → 0° |
| **3** | -60px | -60px | **0px** (stays left) | 4px | -40px | **↑ 44px** | -12° → 0° |
| **4** | 0px | 0px | **0px** (stays center) | 0px | -40px | **↑ 40px** | 0° → 0° |
| **5** | 60px | 60px | **0px** (stays right) | 4px | -40px | **↑ 44px** | 12° → 0° |
| **6** | 120px | 120px | **0px** (stays right) | 12px | -40px | **↑ 52px** | 20° → 0° |
| **7** | 180px | 180px | **0px** (stays right) | 24px | -40px | **↑ 64px** | 28° → 0° |

### Key Observations

1. **X-Axis (Horizontal): NO CHANGE**
   - Each card maintains its horizontal fan position
   - Left cards stay left, center stays center, right cards stay right
   - Creates a "straight-line lift" effect

2. **Y-Axis (Vertical): LIFT UP**
   - All cards move to `Y = -40px` (40 pixels ABOVE the rest position)
   - Cards at the extreme positions (1 & 7) lift the most (64px total: from 24px → -40px)
   - Card at center (4) lifts 40px (from 0px → -40px)
   - Card's original Y offset is preserved in the calculation

3. **Rotation: STRAIGHTEN**
   - All rotations become `0°` (completely upright)
   - Extreme rotations (-28°, +28°) fully straighten
   - Gentle rotations (-12°, +12°) also straighten
   - Creates visual "pop" effect from fanned spread

### Z-Index Stacking

```css
.handCard:hover {
  z-index: 100;
}
```

- **Rest:** `z-index: 1` (all cards in sequence)
- **Hover:** `z-index: 100` (instantly above all siblings)
- **Result:** Hovered card appears on top of its neighbors

### Scale: NO CHANGE on Hover
```css
/* Scale ONLY changes if card is playable or doublePlay */
.handCardInner { transform: scale(1.20); }  /* unchanged during hover */
```

Scale expansion happens based on **card type**, not hover:
- Non-playable: `scale(1.20)` (base)
- Playable: `scale(1.34)` (14% larger than base)
- DoublePlay: `scale(1.34)` (14% larger than base)

---

## DETAILED SCALE HIERARCHY

### Non-Playable Cards

| State | Scale | Visual Size | Formula |
|-------|-------|------------|---------|
| **Rest** | 1.20 | 143px × 190px | Base only |
| **Hover** | 1.20 | 143px × 190px | Same, no change |
| **Active (Press)** | 1.176 | 141px × 186px | 1.20 × 0.98 (tactile feedback) |

### Playable Cards (Green Border)

| State | Scale | Visual Size | Formula |
|-------|-------|------------|---------|
| **Rest** | 1.34 | 160px × 211px | 14% larger than base |
| **Hover** | 1.34 | 160px × 211px | Same, no change |
| **Active (Press)** | 1.313 | 157px × 207px | 1.34 × 0.98 (tactile feedback) |

### DoublePlay Cards (Yellow Border)

Same as Playable cards:
- **Rest:** `scale(1.34)`
- **Hover:** `scale(1.34)`
- **Active:** `scale(1.313)`

### Non-Playable Cards (Grayscale)

```css
.handCard:not(.playable) {
  filter: grayscale(100%);
}
```

- All non-playable cards appear in black & white
- Hover does NOT change grayscale filter
- Maintains desaturated appearance while other properties animate

---

## ANIMATION TIMING

### Transition Duration

```css
.handCard {
  transition: 
    transform 0.15s cubic-bezier(0.34, 1.56, 0.64, 1),  /* Position & Rotation */
    border-color 0.12s ease,                             /* Border color shift */
    box-shadow 0.15s ease;                               /* Shadow enhancement */
}

.handCardInner {
  transition: transform 0.15s cubic-bezier(0.34, 1.56, 0.64, 1);  /* Scale */
}
```

### Timing Breakdown
- **Position/Rotation:** 150ms with bounce easing
- **Border Color:** 120ms linear
- **Box Shadow:** 150ms ease (optional, depends on card state)
- **Scale:** 150ms bounce (if playable/selected)

### Cubic-Bezier Easing: `(0.34, 1.56, 0.64, 1)`
- **0.34** = slow start
- **1.56** = bounce overshoot (makes movement snappy)
- **0.64** = controlled landing
- **1** = ends at exact target
- **Effect:** Movement has subtle bounce-in feel, not rigid

---

## BOX SHADOW CHANGES

### Rest Shadow (All Cards)
```css
box-shadow: 
  0 4px 12px rgba(0,0,0,.2),
  0 2px 4px rgba(0,0,0,.1);
```

### Hover Shadow (All Cards)
```css
.handCard:hover {
  box-shadow: 
    0 12px 28px rgba(0,0,0,.4),
    0 6px 12px rgba(0,0,0,.2);
}
```

| Aspect | Rest | Hover | Change |
|--------|------|-------|--------|
| **Primary Blur** | 12px | 28px | +16px (wider, softer) |
| **Primary Spread** | 4px | 12px | +8px (extends further) |
| **Primary Opacity** | 0.2 | 0.4 | 2× darker |
| **Secondary Blur** | 4px | 12px | +8px (wider) |
| **Secondary Spread** | 2px | 6px | +4px (extends further) |
| **Secondary Opacity** | 0.1 | 0.2 | 2× darker |

**Visual Effect:** Shadow expands dramatically to create "lifting off the table" sensation

---

## RESPONSIVE BREAKPOINTS

### Tablet (860px - 1439px width)

```css
@media (min-width: 860px) and (max-width: 1439px)
```

**Rest Positions:**
| Pos | X | Y | Rotation |
|-----|---|---|----------|
| 1 | -150px | 18px | -24° |
| 2 | -100px | 10px | -16° |
| 3 | -50px | 3px | -8° |
| 4 | 0px | 0px | 0° |
| 5 | 50px | 3px | 8° |
| 6 | 100px | 10px | 16° |
| 7 | 150px | 18px | 24° |

**Hover Positions:**
```css
.hand .handCard:nth-child(N):hover { transform: translate(Xpx, -35px) rotateZ(0deg); }
```
- All cards lift to `Y = -35px` (5px less lift than desktop)
- X positions preserved
- Rotation straightens as on desktop

### Mobile (max-width: 859px)

```css
@media (max-width: 640px)
```

**Rest Positions:**
| Pos | X | Y | Rotation |
|-----|---|---|----------|
| 1 | -120px | 14px | -20° |
| 2 | -80px | 8px | -13° |
| 3 | -40px | 3px | -7° |
| 4 | 0px | 0px | 0° |
| 5 | 40px | 3px | 7° |
| 6 | 80px | 8px | 13° |
| 7 | 120px | 14px | 20° |

**Hover Positions:**
```css
.hand .handCard:nth-child(N):hover { transform: translate(Xpx, -30px) rotateZ(0deg); }
```
- Cards lift to `Y = -30px` (10px less than desktop)
- More compact fan (smaller X translations)
- Smaller lift to fit smaller screens

---

## PERSPECTIVE & 3D ILLUSION

### Transform Origin
```css
.handCard {
  transform-origin: center bottom;  /* Pivot point at bottom-center */
}

.handCardInner {
  transform-origin: center;  /* Scale from center */
}
```

**Effect:**
- When cards rotate (rest state), they pivot from their bottom edge
- This makes fanned cards appear to fan outward naturally
- On hover, straightening from center-bottom pivot
- Creates illusion of cards lifting while staying connected to fan origin

### Z-Axis (No Explicit 3D Transform)
```
/* No translate3d or perspective used */
/* All movement is 2D: X/Y translate + Rotation + Scale */
/* Z-index handles stacking order visually */
```

The 3D illusion comes from:
1. **Shadow expansion** - suggests card moving away from table
2. **Z-index change** - card moves to front
3. **Y-axis movement** - moves upward on screen
4. **Scale increase** - appears closer/larger

---

## COMPLETE HOVER SEQUENCE (Visual Timeline)

### T=0ms (Mouse Enter)
- Cursor touches card
- All transitions activate (150ms, 120ms, 150ms)
- Z-index jumps to 100 immediately (not transitioned)

### T=0-75ms (Early Bounce)
- Position moves ~50% to target (due to cubic-bezier overshoot)
- Rotation starts straightening
- Shadow begins expanding
- Card appears to lift quickly with slight overshoot

### T=75-150ms (Landing)
- Position reaches exact target (-Xpx, -40px)
- Rotation reaches 0°
- Shadow settles
- Bounce easing completes with snappy feel

### T=150ms+ (Held State)
- Card stays at hover position
- User sees fully lifted, straightened card
- Enhanced shadow creates depth
- Card is highest z-index until mouse leaves

### Mouse Leave
- Reverse animation: 150ms back to rest
- All properties return smoothly
- Z-index returns to 1
- Cubic-bezier gives "settling" feel

---

## SPECIAL CARD TYPES

### Selected Card (`.selected` or `.cardSelected` class)

```css
.handCard.selected .handCardInner,
.handCard.cardSelected .handCardInner {
  transform: scale(1.34);
}
```

- Grows to `scale(1.34)` even if not playable
- Overrides base `scale(1.20)`
- Visual indication of selection
- Hover animation still applies (position/rotation/shadow)

### Result Card (`.resultCard` class)

```css
.handCard.resultCard {
  border-color: rgba(96,165,250,.6);  /* Blue border */
  box-shadow: 
    0 0 0 3px rgba(96,165,250,.2),
    0 6px 16px rgba(0,0,0,.25),
    0 2px 4px rgba(0,0,0,.15);
  background: linear-gradient(145deg, rgba(96,165,250,.08), rgba(255,255,255,.95));
}
```

- Special blue border and gradient background
- Indicates card matches operation result
- Still responds to hover (position/rotation/shadow)
- Scale depends on playable status

---

## MULTI-CARD INTERACTION: BADGE HOVER EFFECT

When hovering over a card **type badge** (appears at bottom), all cards of that type highlight:

```javascript
highlightCardsByType(cardType, cardIds, highlight)
// Sets on all matching cards:
// - .style.transform = 'scale(1.10)' 
// - .style.zIndex = '10'
// - .style.boxShadow = ...intense glow...
```

**Effect:**
- All cards of hovered type scale to 1.10
- Overrides normal scale hierarchy temporarily
- Creates cross-hand visual link

---

## COMPLETE TRANSFORM MATRIX (Desktop)

### Card Position 4 (Center) - Playable

**Rest:**
```
Outer: translate(0px, 0px) rotateZ(0deg)
Inner: scale(1.34)
Z: 1
Shadow: 0 4px 12px rgba(0,0,0,.2), 0 2px 4px rgba(0,0,0,.1)
Size: 160px × 211px
```

**Hover:**
```
Outer: translate(0px, -40px) rotateZ(0deg)
Inner: scale(1.34)  [UNCHANGED]
Z: 100
Shadow: 0 12px 28px rgba(0,0,0,.4), 0 6px 12px rgba(0,0,0,.2)
Size: 160px × 211px  [UNCHANGED]
Position: Center-top of hand
```

**Active (Pressed):**
```
Outer: translate(0px, -40px) rotateZ(0deg)  [UNCHANGED]
Inner: scale(1.313)  [CHANGED: 1.34 × 0.98]
Z: 100
Shadow: [same as hover]
Size: 157px × 207px  [Slightly smaller]
```

### Card Position 1 (Left) - Non-Playable

**Rest:**
```
Outer: translate(-180px, 24px) rotateZ(-28deg)
Inner: scale(1.20)
Z: 1
Filter: grayscale(100%)
Shadow: 0 4px 12px rgba(0,0,0,.2), 0 2px 4px rgba(0,0,0,.1)
Size: 143px × 190px
```

**Hover:**
```
Outer: translate(-180px, -40px) rotateZ(0deg)
Inner: scale(1.20)  [UNCHANGED]
Z: 100
Filter: grayscale(100%)  [UNCHANGED]
Shadow: 0 12px 28px rgba(0,0,0,.4), 0 6px 12px rgba(0,0,0,.2)
Position: Left-top of hand, fully upright
Size: 143px × 190px  [UNCHANGED]
```

---

## SUMMARY TABLE

| Property | Rest | Hover | Change | Timing |
|----------|------|-------|--------|--------|
| **Position X** | Spread -180px to +180px | Preserved | No change | 150ms |
| **Position Y** | Spread 0-24px | -40px (desktop) | Lift 40-64px | 150ms |
| **Rotation** | -28° to +28° | 0° | Straighten fully | 150ms |
| **Z-Index** | 1 | 100 | Instant jump | Immediate |
| **Scale (Inner)** | 1.20 or 1.34 | Same | No change | 150ms |
| **Shadow Blur** | 12px & 4px | 28px & 12px | +16px & +8px | 150ms |
| **Shadow Spread** | 4px & 2px | 12px & 6px | +8px & +4px | 150ms |
| **Grayscale** | 100% or 0% | Same | No change | N/A |

---

## CODE LOCATIONS

- **Hand Container:** [styles.css](styles.css#L2875-L2894)
- **Card Base Styles:** [styles.css](styles.css#L2124-L2230)
- **Desktop Hover:** [styles.css](styles.css#L2917-L2928)
- **Tablet Hover:** [styles.css](styles.css#L2997-L3010)
- **Mobile Hover:** [styles.css](styles.css#L3036-L3052)
- **Hand Spread Positions:** [styles.css](styles.css#L626-L642)
- **Scale Hierarchy:** [styles.css](styles.css#L2140-L2220)
- **JavaScript Render:** [game.js](game.js#L3475-L3624)

