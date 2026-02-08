// COMPOUND v2
// All logic must strictly follow Official Rules v2
/*
   - 2 players: You (P0) vs CPU (P1)
   - Deck builder = exact 108
   - Opening rules: open floor only if first card is Power/Swap/Operation
   - Freeze/Take openers set shape immediately (not open)
   - Take stacking: Take1 OR Take2 can respond to Take1/Take2 (your locked rule)
*/

const SHAPES = ["circle", "triangle", "square", "star"];

// Shape symbols (Unicode) - restore original symbols
const SHAPE_SYMBOL = {
  circle: "●",
  triangle: "▲",
  square: "■",
  star: "★"
};

const OP_ICON = {
  add: "+",
  sub: "-",
  mul: "x"
};

// Centralized shape display: returns icon if available, else symbol
function shapeDisplay(shape) {
  if (!shape) return "";
  // Try to use small PNG icon inline if available
  const iconPaths = {
    'circle': 'Assets/UI/Icons/Circle Card Icon.webp',
    'triangle': 'Assets/UI/Icons/Triangle Icon.webp',
    'square': 'Assets/UI/Icons/Square Card Icon.webp',
    'star': 'Assets/UI/Icons/Star Card Icon.webp'
  };
  // For text display, use symbols; for images we'll handle separately
  return SHAPE_SYMBOL[shape] || shape;
}

const TYPE_LABEL = {
  number: "Number",
  op: "Op",
  action: "Action",
  swap: "Swap",
  power: "Power",
};

const ACTION_LABEL = { freeze: "Freeze", take1: "Take 1", take2: "Take 2" };

// Music state (industry-standard pattern)
let musicAudio = null;
let musicUnlocked = false;
let currentTrackIndex = -1;
let lastTrackIndex = -1;

// SFX settings (global for intro audio)
let sfxEnabled = true;
let sfxVolume = 70;

// Game Speed Settings
// Timing values in milliseconds for each speed setting
const GAME_SPEED_TIMINGS = {
  fast: {
    cpuThinkDelay: 780,      // Time before CPU makes decision
    ghostAnimation: 350,     // Ghost card travel time
    postPlayPause: 200,      // Pause after play before next turn
    turnMessageDuration: 0   // No turn messages at fast speed
  },
  normal: {
    cpuThinkDelay: 1000,     // Slightly longer think time
    ghostAnimation: 500,     // Slower card travel
    postPlayPause: 600,      // Pause to see what happened
    turnMessageDuration: 800 // Show turn action messages
  },
  slow: {
    cpuThinkDelay: 1400,     // More time to anticipate
    ghostAnimation: 700,     // Leisurely card travel
    postPlayPause: 1000,     // Plenty of time to see plays
    turnMessageDuration: 1200 // Longer turn messages
  }
};

// Get current game speed from localStorage
// Defaults to 'slow' for 3P+ games, 'normal' for 2P
function getGameSpeed() {
  const saved = localStorage.getItem('compound_game_speed');
  if (saved) return saved;
  // Default based on player count
  const playerCount = state?.players?.length || 2;
  return playerCount >= 3 ? 'slow' : 'normal';
}

// Get timing values for current speed
function getSpeedTimings() {
  const speed = getGameSpeed();
  return GAME_SPEED_TIMINGS[speed] || GAME_SPEED_TIMINGS.normal;
}

// Intro SFX state
let introTypewritingAudio = null;
let introStartupAudio = null;
let introExplosionAudio = null;

// Draw loop detection (to prevent infinite draw cycles)
let consecutiveDrawCount = 0;

// Sound effects mapping
const SFX = {
  gameStart: 'Assets/UI/Sfx/game-start.mp3',
  draw: 'Assets/UI/Sfx/flipcard.mp3',
  playCard: 'Assets/UI/Sfx/flipcard.mp3',
  freeze: 'Assets/UI/Sfx/freeze.mp3',
  swap: 'Assets/UI/Sfx/swap.mp3',
  power: 'Assets/UI/Sfx/power.mp3',
  shapeChange: 'Assets/UI/Sfx/shape change.mp3',
  win: 'Assets/UI/Sfx/win.mp3',
  lose: 'Assets/UI/Sfx/lose.mp3',
  // Intro SFX
  typewriting: 'Assets/UI/Sfx/typing on keyboard.mp3',
  startup: 'Assets/UI/Sfx/startup.mp3',
  explosion: 'Assets/UI/Sfx/explosion-8-bit-9-314693.mp3'
};

// Play sound effect (does not loop)
function playSFX(sfxKey) {
  const enabled = localStorage.getItem('sfx_enabled') !== 'false'; // default true
  if (!enabled) return;
  
  const path = SFX[sfxKey];
  if (!path) return;
  
  const audio = new Audio(path);
  const volume = parseInt(localStorage.getItem('sfx_volume') || '70');
  audio.volume = volume / 100;
  audio.play().catch(err => console.log('SFX play failed:', err));
}

let logoTimeout = null;

// ═══════════════════════════════════════════════════════════════════════════
// DIAGNOSTIC REPORT: TUTORIAL ANIMATION GHOST SEQUENCES
// ═══════════════════════════════════════════════════════════════════════════
// Date: 2026-02-02 | Status: DIAGNOSTIC ONLY - NO BEHAVIOR CHANGES YET
// ═══════════════════════════════════════════════════════════════════════════
//
// ISSUE DESCRIPTION:
// ──────────────────
// When viewing the Operations tutorial slide, unwanted "ghost" animations occur:
// - Card appears drawn from deck when none should be
// - Extra card animates to floor (operation sequence plays unexpectedly)
// - Hand sometimes resets/reboots
// These animations are NOT part of the Operations slide timeline.
//
// ROOT CAUSE ANALYSIS:
// ────────────────────
// THREE LOOPS IDENTIFIED - TWO WITH CLEANUP FAILURES:
//
// LOOP #1: SLIDE 3 "Your Turn v3" (turnFlow3_v3)
// ├─ Location: renderVisualPanel(), lines 1099-1130
// ├─ Loop Type: setInterval (stored in slide3IntervalId variable)
// ├─ Loop Timing: Every 9000ms (9 seconds)
// ├─ Loop Actions: randomizeAll() → runPhaseA() → runPhaseB()
// ├─ Cleanup Listener: container.addEventListener('tutorialSlideExit', ...) at line 1401
// └─ STATUS: ✗ CLEANUP NEVER TRIGGERED
//    Reason: 'tutorialSlideExit' custom event is never dispatched by updateTutorialSlide()
//    Variable Scope: BLOCKED - slide3IntervalId is local to renderVisualPanel()
//    Impact: When user leaves Slide 3, setInterval continues running every 9 seconds
//            Fires animation even when Slide 3 is not displayed
//
// LOOP #2: OPERATIONS SLIDE (slide.id.includes('op'))
// ├─ Location: renderVisualPanel(), lines 476-684 (approx)
// ├─ Loop Type: Recursive setTimeout chain via startAnimationLoop()
// ├─ Loop Timing: Restarts every 7600ms (7.6 seconds)
// ├─ Loop Actions: generateOpsLoopState() → animate phases 1-4 → restart
// ├─ Cleanup Listener: container.addEventListener('tutorialSlideExit', ...) at line 689
// ├─ Cleanup Array: animationTimeouts (stores all timeout IDs)
// └─ STATUS: ✗ CLEANUP LISTENER NEVER TRIGGERED
//    Reason: 'tutorialSlideExit' event never dispatched
//    Impact: Last setTimeout(startAnimationLoop, 7600) at line 1110 still pending
//            When slide changes, timeout fires on new slide
//            Triggers full Operations animation sequence on wrong slide
//
// LOOP #3: SLIDE 4 "Value Match Loop" (valueMatchLoop)
// ├─ Location: renderVisualPanel(), lines 1420-1470 (approx)
// ├─ Loop Type: Recursive setTimeout via scheduleNextLoop()
// ├─ Loop Timing: Dynamic (typically 7600ms based on state)
// ├─ Loop Actions: runValueMatchLoop() → scheduleNextLoop()
// ├─ Cleanup Handler: clearAllTimeouts() function exists
// ├─ Cleanup Listener: container.addEventListener('tutorialSlideExit', ...) at line 1467
// └─ STATUS: ⚠ SAME ISSUE - listener never triggered, but has better cleanup structure
//
// CLEANUP DISPATCH MECHANISM:
// ──────────────────────────
// Current Flow (BROKEN):
//   User clicks Next/Back
//   → nextTutorialSlide() / prevTutorialSlide() (lines 1629, 1623)
//   → updateTutorialSlide() (line 1494)
//   → renderVisualPanel(slide) (line 1574)
//   → panel.innerHTML = '' (clears DOM)
//   → renders new slide
//   X OLD SLIDE CLEANUP LISTENERS NEVER FIRED
//
// Expected Flow (SHOULD BE):
//   Before renderVisualPanel(newSlide):
//   1. Get old panel element reference
//   2. Dispatch 'tutorialSlideExit' custom event on old panel
//   3. All attached listeners fire (clear intervals, timeouts, etc.)
//   4. Then clear panel.innerHTML
//   5. Render new slide
//
// WHO STORES TIMER IDs?
// ────────────────────
// Slide 3 (turnFlow3_v3):
//   ✓ slide3IntervalId = setInterval(...) [stored but not accessible outside]
//   Problem: No global reference → cannot clear from updateTutorialSlide()
//
// Operations Slide:
//   ✓ animationTimeouts = [] [array, stored in renderVisualPanel closure]
//   ✓ Each setTimeout pushed to array at lines 606, 613, 626, 644
//   Problem: Array is local → not accessible from updateTutorialSlide()
//            Cleanup listener set but event never dispatched
//
// Slide 4 (valueMatchLoop):
//   ✓ loopInterval = { timeout: timeoutId } [stored but not globally accessible]
//   ✓ clearAllTimeouts() function exists [but when is it called?]
//   Problem: Same as others — cleanup depends on undispatched event
//
// WHO SHOULD TRIGGER CLEANUP?
// ──────────────────────────
// updateTutorialSlide() function (line 1494)
// Currently:
//   - Calls renderVisualPanel(slide) [new slide]
//   - Does NOT dispatch cleanup event to old slide
//   - Does NOT reference old timer IDs
//
// Required Fix (not yet applied):
//   - Before renderVisualPanel(newSlide):
//     1. Save reference to old panel
//     2. Dispatch 'tutorialSlideExit' event
//     3. Wait/flush event listeners
//     4. Clear old panel DOM
//
// GUARD CHECKS THAT COULD HELP (NOT YET APPLIED):
// ────────────────────────────────────────────────
// Option A: In each loop, add isActive check
//   Example in Operations startAnimationLoop():
//     const currentSlideId = tutorialData.content[tutorialData.currentSlide].id;
//     if (currentSlideId.includes('op')) { /* continue animation */ }
//
// Option B: Dispatch cleanup event properly
//   In updateTutorialSlide():
//     const oldPanel = document.getElementById('tutorialVisualPanel');
//     oldPanel.dispatchEvent(new CustomEvent('tutorialSlideExit'));
//     // Wait for listeners to fire, then:
//     oldPanel.innerHTML = '';
//
// Option C: Store all timer IDs globally
//   window.tutorialTimers = { slide3Interval: null, opsTimeouts: [], ... };
//   Clear all in updateTutorialSlide()
//
// SYMPTOM TIMELINE:
// ─────────────────
// 1. User views Slide 3 "Your Turn" - animation runs perfectly
// 2. User clicks Next → navigates to Slide 4 "Value Match" - all good
// 3. User clicks Next → navigates to Operations slide
// 4. User sees Operations animation START
// 5. User continues to next slide
// 6. Ghost animation appears: Slide 3's interval fires (9s loop)
// 7. OR: Ghost animation appears: Operations' setTimeout chain still firing
// 8. Hand resets mysteriously
//
// CONCLUSION:
// ───────────
// PRIMARY ROOT CAUSE: updateTutorialSlide() does not dispatch 'tutorialSlideExit'
// SECONDARY ROOT CAUSE: Timer IDs stored in function closures, not globally accessible
// TERTIARY ROOT CAUSE: No guard checks inside loop logic to verify slide is still active
//
// AFFECTED USER EXPERIENCE:
// - Viewing any tutorial slide after Slide 3 may show ghost animations
// - Operations slide demo is polluted with unexpected card movements
// - Confuses tutorial viewers about game rules
//
// FIX COMPLEXITY: MEDIUM
// - Requires coordinating cleanup across three different slide types
// - Needs timer ID storage strategy (global or dispatch-based)
// - Suggests best practice: Always use event dispatch for UI cleanup
//
// ═══════════════════════════════════════════════════════════════════════════

// === TUTORIAL SYSTEM — PHASE A IMPLEMENTATION ===
/*
  INSPECTION FINDINGS:
  A) Typewriter welcome: showTypewriterIntro() → calls showWelcome() when done
  B) Menu screen: .welcomeOverlay > .welcomeMenu (created in showWelcome, line 5331)
  C) Transition event: showWelcome() function (line 5331) marks menu visible
  D) Menu logo: #welcomeLogoAnchor (line 5357)
  E) "Start" handler: submitName() in showWelcome, called by #modalStart button
  
  TRIGGER LOGIC:
  - Hook at END of showWelcome() (line 5743)
  - Check if menu overlay is visible (offsetParent !== null) with 200ms delay
  - Only open if NOT in localStorage (compound_tutorial_seen) OR ?tutorial param
  - Console logs when ?tutorial param used
  
  CONTROLS:
  - closeBtn (×): closeTutorial() → sets localStorage, hides overlay
  - skipBtn: closeTutorial() + startNewGame()
  - playBtn: nextTutorialSlide() → when on last slide, closes + starts game
  - window.openTutorial, window.closeTutorial exposed for debugging
  
  === DIAGNOSTIC: ANIMATION CLEANUP ISSUE ===
  ROOT CAUSE: When navigating between tutorial slides, previous slide animations continue running
  SYMPTOMS:
  - "Ghost" card draws from deck appear on Operations slide
  - Unwanted animation plays (operations sequence) when shouldn't
  - Hand resets unexpectedly
  
  BROKEN CLEANUP CHAIN:
  1. Slide 3 (turnFlow3_v3): setInterval loop at line 1060, ID stored but never cleared
  2. Operations slide: setTimeout chain in animationTimeouts, restarts at line 1064
  3. updateTutorialSlide() (line 1417): Does NOT dispatch 'tutorialSlideExit' event
  4. Cleanup listeners attached but never triggered
  5. Old slide animations continue running in background
  
  TO DEBUG: Open browser console, run:
    > openTutorial(); nextTutorialSlide(); nextTutorialSlide();
  Then navigate slides while watching console for animation logs.
  OBSERVE: Old slide logs continue even after panel cleared.
  
  DETAILED DIAGNOSTIC COMMENTS ADDED:
  - Line 426-475: renderVisualPanel() - Full analysis of cleanup system
  - Line 1055-1085: Slide 3 interval - Explanation of orphaned setInterval
  - Line 648-664: Operations cleanup listener - Why it never fires
*/

// === TUTORIAL STATE & FUNCTIONS ===

// ═══════════════════════════════════════════════════════════════════════════
// SHARED TUTORIAL DEMO CONTROLLER - FIXES GHOST ANIMATION BUG
// ═══════════════════════════════════════════════════════════════════════════
// PROBLEM SOLVED:
// When navigating between tutorial slides, animations from the previous slide
// continued running, causing "ghost" animations (unwanted card plays, deck
// draws, hand resets) on the new slide.
//
// ROOT CAUSE:
// Slide 3 (turnFlow3_v3) had a setInterval that was never cleared.
// Operations slide had recursive setTimeout timers that kept firing.
// Slide 4 had setTimeout chains that weren't properly cleaned up.
// updateTutorialSlide() never notified old slides to stop.
//
// SOLUTION IMPLEMENTED:
// 1. Created ONE shared controller tracking ALL timers/intervals/RAFs
// 2. When updateTutorialSlide() changes slides:
//    - Calls __tutorialDemoController.stopAll() to clear EVERYTHING
//    - Sets activeSlideId to current slide
//    - Only then renders new slide's demo
// 3. Each slide demo starter registers its timers with controller:
//    - Slide 3 setInterval: registerInterval()
//    - Operations setTimeout chain: registerTimer()
//    - Slide 4 setTimeout chain: registerTimer()
// 4. stopAll() clears all tracked timers/intervals/RAFs
//
// RESULT:
// ✓ Only the active slide's demo runs at any time
// ✓ No Slide 3/4 timers fire when viewing Operations
// ✓ No ghost draws, extra plays, or hand resets
// ✓ Switching slides immediately stops visual activity
//
// ═══════════════════════════════════════════════════════════════════════════

window.__tutorialDemoController = {
  activeSlideId: null,
  timers: [],          // Array of { id: timeoutId, type: 'timeout' }
  intervals: [],       // Array of { id: intervalId, type: 'interval' }
  rafs: [],            // Array of { id: rafId, type: 'raf' }
  listeners: [],       // Array of { element, event, handler }
  cleanupFns: [],      // Array of cleanup functions to run on slide change
  
  registerTimer: function(timeoutId) {
    this.timers.push({ id: timeoutId, type: 'timeout' });
    return timeoutId;
  },
  
  registerInterval: function(intervalId) {
    this.intervals.push({ id: intervalId, type: 'interval' });
    return intervalId;
  },
  
  registerRAF: function(rafId) {
    this.rafs.push({ id: rafId, type: 'raf' });
    return rafId;
  },
  
  registerListener: function(element, event, handler) {
    this.listeners.push({ element, event, handler });
    return handler;
  },
  
  registerCleanup: function(fn) {
    if (typeof fn === 'function') {
      this.cleanupFns.push(fn);
    }
    return fn;
  },
  
  stopAll: function() {
    // Clear all timeouts
    this.timers.forEach(t => {
      clearTimeout(t.id);
    });
    this.timers = [];
    
    // Clear all intervals
    this.intervals.forEach(i => {
      clearInterval(i.id);
    });
    this.intervals = [];
    
    // Cancel all animation frames
    this.rafs.forEach(r => {
      cancelAnimationFrame(r.id);
    });
    this.rafs = [];
    
    // Remove all event listeners
    this.listeners.forEach(l => {
      if (l.element && l.element.removeEventListener) {
        l.element.removeEventListener(l.event, l.handler);
      }
    });
    this.listeners = [];
    
    // Run all cleanup functions
    this.cleanupFns.forEach(fn => {
      try { fn(); } catch (e) { /* ignore cleanup errors */ }
    });
    this.cleanupFns = [];
    
    if (new URLSearchParams(window.location.search).has('tutorialDebug')) {
      console.log('[Tutorial Controller] stopAll() - Cleared all timers, intervals, RAFs, listeners, and cleanup functions');
    }
  },
  
  setActive: function(slideId) {
    if (this.activeSlideId !== slideId) {
      this.stopAll();
      this.activeSlideId = slideId;
      if (new URLSearchParams(window.location.search).has('tutorialDebug')) {
        console.log(`[Tutorial Controller] Now active: ${slideId}`);
      }
    }
  }
};

// Alias for backwards compatibility and user request
window.__tutorialRuntime = window.__tutorialDemoController;

// =============================================================================
// TUTORIAL RUNTIME HELPER FUNCTIONS
// Use these inside tutorial visual code paths to auto-register for cleanup
// =============================================================================

/**
 * setTimeout wrapper that auto-registers with tutorial runtime for cleanup.
 * @param {Function} fn - Callback function
 * @param {number} ms - Delay in milliseconds
 * @returns {number} Timer ID
 */
function tutSetTimeout(fn, ms) {
  const id = setTimeout(fn, ms);
  window.__tutorialRuntime.registerTimer(id);
  return id;
}

/**
 * setInterval wrapper that auto-registers with tutorial runtime for cleanup.
 * @param {Function} fn - Callback function
 * @param {number} ms - Interval in milliseconds
 * @returns {number} Interval ID
 */
function tutSetInterval(fn, ms) {
  const id = setInterval(fn, ms);
  window.__tutorialRuntime.registerInterval(id);
  return id;
}

/**
 * requestAnimationFrame wrapper that auto-registers with tutorial runtime for cleanup.
 * @param {Function} fn - Callback function
 * @returns {number} RAF ID
 */
function tutRaf(fn) {
  const id = requestAnimationFrame(fn);
  window.__tutorialRuntime.registerRAF(id);
  return id;
}

/**
 * Register a cleanup function to run when slide changes or tutorial closes.
 * @param {Function} fn - Cleanup function
 */
function tutOnCleanup(fn) {
  window.__tutorialRuntime.registerCleanup(fn);
}

/**
 * Stop all tutorial timers, intervals, RAFs, and run cleanup functions.
 * Call this before changing slides or closing tutorial.
 */
function stopTutorialAll() {
  window.__tutorialRuntime.stopAll();
}

// Tutorial card pool for variety in Slide 1 animation (UI only)
const TUTORIAL_CARD_POOLS = {
  objectiveVariety: [
    // Circle numbers
    'Assets/Cards/Numbers/Circle/Circle_1(2).webp',
    'Assets/Cards/Numbers/Circle/Circle_3(2).webp',
    'Assets/Cards/Numbers/Circle/Circle_5(2).webp',
    'Assets/Cards/Numbers/Circle/Circle_7(2).webp',
    'Assets/Cards/Numbers/Circle/Circle_9(2).webp',
    // Square numbers
    'Assets/Cards/Numbers/Square/Square_2(2).webp',
    'Assets/Cards/Numbers/Square/Square_4(2).webp',
    'Assets/Cards/Numbers/Square/Square_6(2).webp',
    'Assets/Cards/Numbers/Square/Square_8(2).webp',
    // Triangle numbers
    'Assets/Cards/Numbers/Triangle/Triangle_1(2).webp',
    'Assets/Cards/Numbers/Triangle/Triangle_3(2).webp',
    'Assets/Cards/Numbers/Triangle/Triangle_5(2).webp',
    // Star numbers
    'Assets/Cards/Numbers/Star/Star_2(2).webp',
    'Assets/Cards/Numbers/Star/Star_4(2).webp',
    'Assets/Cards/Numbers/Star/Star_6(2).webp',
    // Operations
    'Assets/Cards/Ops/Add/OperationCard_Add (4 Count).webp',
    'Assets/Cards/Ops/Subtract/OperationCard_Sutract (4 Count).webp',
    'Assets/Cards/Ops/Multiply/OperationCard_Multiply (4 Count).webp',
    // Specials
    'Assets/Cards/Numbers/Circle/Circle_Freeze(1).webp',
    'Assets/Cards/Numbers/Square/Square_T1(1).webp',
    'Assets/Cards/Numbers/Triangle/Triangle_T2(1).webp',
    'Assets/Cards/Globals/Power/ActionCard_Power(4 Count).webp',
    'Assets/Cards/Globals/Swap/ActionCard_Swap(4 Count).webp'
  ],
  noOpsVariety: [
    // Circle numbers
    'Assets/Cards/Numbers/Circle/Circle_1(2).webp',
    'Assets/Cards/Numbers/Circle/Circle_3(2).webp',
    'Assets/Cards/Numbers/Circle/Circle_5(2).webp',
    'Assets/Cards/Numbers/Circle/Circle_7(2).webp',
    'Assets/Cards/Numbers/Circle/Circle_9(2).webp',
    // Square numbers
    'Assets/Cards/Numbers/Square/Square_2(2).webp',
    'Assets/Cards/Numbers/Square/Square_4(2).webp',
    'Assets/Cards/Numbers/Square/Square_6(2).webp',
    'Assets/Cards/Numbers/Square/Square_8(2).webp',
    // Triangle numbers
    'Assets/Cards/Numbers/Triangle/Triangle_1(2).webp',
    'Assets/Cards/Numbers/Triangle/Triangle_3(2).webp',
    'Assets/Cards/Numbers/Triangle/Triangle_5(2).webp',
    // Star numbers
    'Assets/Cards/Numbers/Star/Star_2(2).webp',
    'Assets/Cards/Numbers/Star/Star_4(2).webp',
    'Assets/Cards/Numbers/Star/Star_6(2).webp',
    // Specials
    'Assets/Cards/Numbers/Circle/Circle_Freeze(1).webp',
    'Assets/Cards/Numbers/Square/Square_T1(1).webp',
    'Assets/Cards/Numbers/Triangle/Triangle_T2(1).webp',
    'Assets/Cards/Globals/Power/ActionCard_Power(4 Count).webp',
    'Assets/Cards/Globals/Swap/ActionCard_Swap(4 Count).webp'
  ],
  circleNumbers: [
    'Assets/Cards/Numbers/Circle/Circle_1(2).webp',
    'Assets/Cards/Numbers/Circle/Circle_3(2).webp',
    'Assets/Cards/Numbers/Circle/Circle_5(2).webp',
    'Assets/Cards/Numbers/Circle/Circle_7(2).webp',
    'Assets/Cards/Numbers/Circle/Circle_9(2).webp'
  ],
  squareNumbers: [
    'Assets/Cards/Numbers/Square/Square_2(2).webp',
    'Assets/Cards/Numbers/Square/Square_4(2).webp',
    'Assets/Cards/Numbers/Square/Square_6(2).webp',
    'Assets/Cards/Numbers/Square/Square_8(2).webp'
  ],
  triangleNumbers: [
    'Assets/Cards/Numbers/Triangle/Triangle_1(2).webp',
    'Assets/Cards/Numbers/Triangle/Triangle_3(2).webp',
    'Assets/Cards/Numbers/Triangle/Triangle_5(2).webp'
  ],
  starNumbers: [
    'Assets/Cards/Numbers/Star/Star_2(2).webp',
    'Assets/Cards/Numbers/Star/Star_4(2).webp',
    'Assets/Cards/Numbers/Star/Star_6(2).webp'
  ]
};

// Helper: pick N random unique items from array (UI only)
function pickRandomUnique(arr, n) {
  if (!arr || arr.length === 0) return [];
  const shuffled = arr.slice().sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(n, shuffled.length));
}

// Helper: Check if a specific tutorial slide is currently active
// Used by demo loops to guard against running after slide exit
function isSlideActive(targetId) {
  return tutorialData.isOpen && tutorialData.content[tutorialData.currentSlide]?.id === targetId;
}

// Helper: Clear all Operations slide timers (tutorial-only)
function clearOpsTimers() {
  if (tutorialData._timers && tutorialData._timers.ops) {
    tutorialData._timers.ops.forEach(id => clearTimeout(id));
    tutorialData._timers.ops = [];
  }
}

// Helper: Clear all Take Stack slide timers (tutorial-only)
function clearTakeTimers() {
  if (tutorialData._timers && tutorialData._timers.take) {
    tutorialData._timers.take.forEach(id => clearTimeout(id));
    tutorialData._timers.take = [];
  }
}

const tutorialData = {
  isOpen: false,
  currentSlide: 0,
  _timers: { ops: [], take: [] }, // Tutorial-only timer registry for animation slides
  content: [
    {
      id: 'objective',
      title: 'Objective',
      lines: [
        'Be the first to empty your hand.',
        'Match shapes, use operations, and outplay your opponent.',
        'Special number plays let you play more than one card.',
        'Reach 0 cards = WIN.'
      ],
      iconSrc: 'Assets/UI/Logo/Logo.webp',
      example: [],
      exampleVisuals: [
        {
          type: 'handWinAnim7',
          poolKey: 'objectiveVariety',
          winLogo: 'Assets/UI/Logo/Logo.webp'
        }
      ]
    },
    {
      id: 'setup',
      title: 'Setup',
      lines: ['Each player draws 7 cards.', 'The deck places the first card on the Floor.'],
      iconSrc: '',
      example: [],
      exampleVisuals: [
        {
          type: 'setupDealHands2',
          poolKey: 'objectiveVariety',
          backSrc: 'Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp'
        }
      ]
    },
    {
      id: 'your_turn',
      title: 'Shape Match Rule',
      lines: ['The Floor sets the active Shape + Number.', 'Match the Floor shape to play 1 card — numbers don\'t need to match.', 'No match? Draw 1 card.'],
      iconSrc: '',
      example: [],
      exampleVisuals: [
        {
          type: 'turnFlow3_v3',
          backSrc: 'Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp',
          loopRandomize: true
        }
      ]
    },
    {
      id: 'two_number_special',
      title: 'Two-Number Special',
      lines: ['If Floor is a Number: play 2 or more cards matching that number value.', 'Shapes don\'t matter — the second card\'s shape sets the new Floor.', 'Floor Number stays the same.'],
      iconSrc: '',
      example: [],
      exampleVisuals: [
        {
          type: 'valueMatchLoop',
          backSrc: 'Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp',
          poolKey: 'objectiveVariety'
        }
      ]
    },
    {
      id: 'operations',
      title: 'Operation Play (+ − ×)',
      lines: ['Play an Operation card at any time a number shape card is on the floor', 'Then immediately play 1 Number card (any shape).', 'Math: Floor Number (A) ( + / − / × ) Your Number (B).', 'New Floor = result (0–9) with YOUR Number\'s shape.', 'If result is 10+, keep only the ones digit.'],
      iconSrc: 'Assets/UI/Ops/Add.webp',
      example: [],
      exampleVisuals: [
        { type: 'text', value: '+' },
        { type: 'num', value: 4 },
        { type: 'arrow' },
        { type: 'num', value: 9 }
      ]
    },

    {
      id: 'take_stack',
      title: 'Take Stack (Take1 / Take2)',
      lines: ['Take1 and Take2 ADD together (1+2+…).', 'On your turn: STACK another Take that matches the Floor shape — or DRAW the full pending count.', 'Power / Swap cannot cancel Take stacks.', 'The LAST Take played becomes the Floor (same number, new Floor is the Take card).'],
      iconSrc: '',
      example: [],
      exampleVisuals: [
        {
          type: 'takeStackLoop',
          backSrc: 'Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp'
        }
      ]
    },
    {
      id: 'freeze',
      title: 'Freeze',
      lines: ['Freeze any shape. Opponent must counter or draw 1 and lose turn.', 'Counter with: another Freeze, 3 different Ops, or 2 matching Ops.'],
      iconSrc: '',
      example: [],
      exampleVisuals: [
        {
          type: 'freezeLoop',
          backSrc: 'Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp'
        }
      ]
    },
    {
      id: 'power',
      title: 'Power Card',
      lines: ['Only when Power is the opening Floor card: you may grab it — but you lose your turn.', 'Power lets you change the active Floor shape.', 'Power cannot be used on action cards (Freeze / Take1 / Take2).'],
      iconSrc: 'Assets/UI/Globals/Power.webp',
      example: [],
      exampleVisuals: [
        {
          type: 'powerLoop',
          backSrc: 'Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp'
        }
      ]
    },
    {
      id: 'swap_reverse',
      title: 'Swap Card',
      lines: ['Swap can be grabbed if it\'s the opening Floor card (you lose your turn).', 'You may trade Swap for the bottom card of the Draw pile — and keep your turn.', 'Swap Reverse flips direction. Only another Swap Reverse can counter it.', 'Swap Hand can be played when an opponent has 2 cards left — they may counter with Swap.', 'Swap cannot be played on action cards (Freeze / Take1 / Take2).'],
      iconSrc: 'Assets/UI/Globals/Swap.webp',
      exampleVisuals: [
        { type: 'swapLoop', backSrc: 'Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp' }
      ]
    }
  ]
};

// Shared board builder for Slide 3 and Operations slide
// Returns { container, deck, floorWrap, floorFace, celebIcon, handFan, playGhost, drawFly }
// handCardCount: 3 for Slide 3, 7 for Operations
// includeDrawFly: true for Slide 3 (has draw animation), false for Operations (no draw needed)
function createTutorialBoard3Layout(backSrc, handCardCount = 3, includeDrawFly = true) {
  const container = document.createElement('div');
  container.className = 'tutTurnFlow3';
  container.setAttribute('aria-hidden', 'true');
  
  // Deck pile
  const deck = document.createElement('img');
  deck.className = 'tutDeck3';
  deck.src = backSrc;
  deck.alt = '';
  container.appendChild(deck);
  
  // Floor card
  const floorWrap = document.createElement('div');
  floorWrap.className = 'tutFloorWrap3';
  const floorFace = document.createElement('img');
  floorFace.className = 'tutFloorFace3';
  floorFace.src = '';
  floorFace.alt = '';
  floorWrap.appendChild(floorFace);
  container.appendChild(floorWrap);
  
  // Celebration shape icon (real image)
  const celebIcon = document.createElement('img');
  celebIcon.className = 'tutShapeIcon3';
  celebIcon.src = '';
  celebIcon.alt = '';
  container.appendChild(celebIcon);
  
  // Player hand fan (3 or 7 cards based on handCardCount)
  const handFan = document.createElement('div');
  handFan.className = handCardCount === 7 ? 'tutHandFan7Ops' : 'tutHandFan3';
  for (let i = 1; i <= handCardCount; i++) {
    const card = document.createElement('img');
    const className = handCardCount === 7 ? `tutHand7Ops c${i}` : `tutHand3 c${i}`;
    card.className = className;
    card.src = '';
    card.alt = '';
    handFan.appendChild(card);
  }
  container.appendChild(handFan);
  
  // Draw fly card (only for Slide 3)
  let drawFly = null;
  if (includeDrawFly) {
    drawFly = document.createElement('img');
    drawFly.className = 'tutDrawFly3';
    drawFly.src = backSrc;
    drawFly.alt = '';
    container.appendChild(drawFly);
  }
  
  // Play ghost card
  const playGhost = document.createElement('img');
  playGhost.className = 'tutPlayGhost3';
  playGhost.src = '';
  playGhost.alt = '';
  container.appendChild(playGhost);
  
  return { container, deck, floorWrap, floorFace, celebIcon, handFan, playGhost, drawFly };
}

function renderVisualPanel(slide) {
  const panel = document.getElementById('tutorialVisualPanel');
  if (!panel) return;
  
  // ===== GLOBAL DIAGNOSTIC: TUTORIAL ANIMATION CLEANUP SYSTEM =====
  // PROBLEM: When user navigates between tutorial slides, animations from previous slide continue running
  // This causes "ghost" animations (unwanted card plays, deck draws, hand resets) on new slide
  //
  // ARCHITECTURE:
  // 1. Each slide type has own animation loop (setTimeout/setInterval chains)
  // 2. Cleanup listeners set on container elements: container.addEventListener('tutorialSlideExit', ...)
  // 3. BUT: updateTutorialSlide() (line 1417) DOES NOT dispatch 'tutorialSlideExit' event
  // 4. Result: Old slide's animations keep running after panel is cleared
  //
  // AFFECTED SLIDES & ROOT CAUSES:
  // ─────────────────────────────────
  // ✗ SLIDE 3 (turnFlow3_v3) - Line 1060
  //   Problem: setInterval created, ID stored as slide3IntervalId (GOOD), but NO cleanup dispatch
  //   Loop: Runs every 9000ms (9 seconds) indefinitely
  //   Ghost Effect: randomizeAll() + runPhaseA() + runPhaseB() plays even when hidden
  //   Fix Needed: In updateTutorialSlide(), must clear this interval before new slide loads
  //
  // ✗ OPERATIONS SLIDE (slide.id includes 'op') - Line 634
  //   Problem: startAnimationLoop() called via setTimeout chain in animationTimeouts array
  //   Loop: Restarts via setTimeout(startAnimationLoop, 7600) at line 1064
  //   Ghost Effect: Generates new cards, plays animation, even when Operations slide is not active
  //   Fix Needed: Cleanup listener IS set (line 649) but never triggered
  //              In updateTutorialSlide(), must dispatch 'tutorialSlideExit' to old panel
  //
  // ✓ SLIDE 4 (valueMatchLoop) - Line 1384
  //   Status: Has loopInterval variable + scheduleNextLoop() recursion
  //   Cleanup: container.addEventListener('tutorialSlideExit', clearAllTimeouts) exists
  //   Problem: Still relies on undispatched event, so cleanup may not fire
  //
  // WHAT HAPPENS ON SLIDE CHANGE (CURRENT BROKEN FLOW):
  // 1. User clicks Next/Back button
  // 2. nextTutorialSlide() or prevTutorialSlide() called (lines 1552, 1546)
  // 3. updateTutorialSlide() runs (line 1417)
  // 4. renderVisualPanel(slide) called with NEW slide (line 1498)
  // 5. panel.innerHTML = '' (below) - clears old visual DOM
  // 6. NEW slide animations start
  // 7. OLD slide's timeouts/intervals are NOT cleared (no cleanup dispatch)
  // 8. OLD animation loops fire in background, conflicts with new slide
  //
  // CURRENT CLEANUP MECHANISM (BROKEN):
  // - Each slide sets: container.addEventListener('tutorialSlideExit', handler)
  // - Event listener expects tutorialSlideExit custom event to be dispatched
  // - Event dispatch code DOES NOT EXIST in updateTutorialSlide()
  // - Listeners are never triggered, cleanups never run
  //
  // GUARD CHECKS NEEDED (not yet applied):
  // 1. In startAnimationLoop() (Operations): Add isCurrentSlide check
  // 2. In Slide 3 setInterval: Store ID + add guard or rely on dispatch
  // 3. In updateTutorialSlide(): MUST dispatch 'tutorialSlideExit' to all old containers
  //    BEFORE clearing panel.innerHTML and rendering new slide
  
  panel.innerHTML = '';
  
  // DEBUG MODE: Check if this is the Operations slide
  if (slide.id && slide.id.includes('op') || (slide.title && slide.title.includes('Operation'))) {
    // Use same board layout as Slide 3, but with 7-card hand (no draw animation needed)
    const backSrc = 'Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp';
    const { container, deck, floorFace, celebIcon, handFan, playGhost } = createTutorialBoard3Layout(backSrc, 7, false);
    
    // Generator function for randomized loop state
    const generateOpsLoopState = () => {
      const shapes = ['Circle', 'Square', 'Triangle', 'Star'];
      const shapeA = shapes[Math.floor(Math.random() * shapes.length)];
      const shapeB = shapes[Math.floor(Math.random() * shapes.length)];
      
      let valueA = Math.floor(Math.random() * 10);
      let valueB = Math.floor(Math.random() * 10);
      
      const ops = ['add', 'subtract', 'multiply'];
      const op = ops[Math.floor(Math.random() * ops.length)];
      
      if (op === 'subtract' && valueA < valueB) {
        [valueA, valueB] = [valueB, valueA];
      }
      
      let trueResult;
      if (op === 'add') {
        trueResult = valueA + valueB;
      } else if (op === 'subtract') {
        trueResult = valueA - valueB;
      } else {
        trueResult = valueA * valueB;
      }
      
      const playableDigit = trueResult % 10;
      
      const buildCardPath = (shape, value) => {
        const shapePrefix = shape.charAt(0).toUpperCase() + shape.slice(1);
        const suffix = value === 0 ? '(1)' : '(2)';
        return `Assets/Cards/Numbers/${shape.toLowerCase()}/${shapePrefix}_${value}${suffix}.webp`;
      };
      
      const assetA = buildCardPath(shapeA, valueA);
      const assetB = buildCardPath(shapeB, valueB);
      
      const opPaths = {
        add: 'Assets/Cards/Ops/Add/OperationCard_Add (4 Count).webp',
        subtract: 'Assets/Cards/Ops/Subtract/OperationCard_Sutract (4 Count).webp',
        multiply: 'Assets/Cards/Ops/Multiply/OperationCard_Multiply (4 Count).webp'
      };
      const assetOp = opPaths[op];
      
      const shapeIcons = {
        Circle: 'Assets/UI/Icons/Circle Card Icon.webp',
        Square: 'Assets/UI/Icons/Square Card Icon.webp',
        Triangle: 'Assets/UI/Icons/Triangle Icon.webp',
        Star: 'Assets/UI/Icons/Star Card Icon.webp'
      };
      
      return {
        shapeA, valueA, assetA,
        shapeB, valueB, assetB,
        op, assetOp,
        shapeBIcon: shapeIcons[shapeB],
        trueResult, playableDigit
      };
    };
    
    // Build 7-card hand with 2 special cards (op and B)
    const handPool = TUTORIAL_CARD_POOLS.objectiveVariety;
    console.log('[Tutorial Ops] Hand pool available:', handPool);
    
    // Equation div positioned inside container
    const equationDiv = document.createElement('div');
    equationDiv.id = 'tutorialOpEq';
    equationDiv.className = 'tutorialOpEq';
    container.appendChild(equationDiv);
    
    panel.appendChild(container);
    
    // Render equation with proper formatting at each phase
    const renderEquation = (phase, state) => {
      const opSymbol = state.op === 'add' ? '+' : (state.op === 'subtract' ? '−' : '×');
      
      if (phase === 1) {
        // Phase 1: Show floor card number with label
        equationDiv.innerHTML = `<span class="tutOpsA">${state.valueA}</span>`;
      } else if (phase === 2) {
        // Phase 2: Show floor number + operation sign
        equationDiv.innerHTML = `<span class="tutOpsA">${state.valueA}</span> <span class="tutOpsOperator">${opSymbol}</span>`;
      } else if (phase === 3) {
        // Phase 3: Show full operation with result (no label)
        if (state.trueResult < 10) {
          // Single digit: highlight green
          equationDiv.innerHTML = `<span class="tutOpsA">${state.valueA}</span> <span class="tutOpsOperator">${opSymbol}</span> <span class="tutOpsB">${state.valueB}</span> <span class="tutOpsEquals">=</span> <span class="tutOpsResult tutOpsHighlightOnes">${state.playableDigit}</span>`;
        } else {
          // Double digit: first digit struck in red, ones highlighted
          const tensDigit = Math.floor(state.trueResult / 10);
          const onesDigit = state.playableDigit;
          equationDiv.innerHTML = `<span class="tutOpsA">${state.valueA}</span> <span class="tutOpsOperator">${opSymbol}</span> <span class="tutOpsB">${state.valueB}</span> <span class="tutOpsEquals">=</span> <span class="tutOpsResult tutOpsStrikeTens">${tensDigit}</span><span class="tutOpsResult tutOpsHighlightOnes">${onesDigit}</span>`;
        }
      }
    };
    
    // Create options row at top of panel for Phase 5
    const optionsRow = document.createElement('div');
    optionsRow.className = 'tutorialOpsOptionsRow';
    optionsRow.style.cssText = 'position:absolute;top:10px;left:50%;transform:translateX(-50%);display:flex;gap:20px;opacity:0;transition:opacity 0.3s;z-index:100;';
    
    const optionA = document.createElement('div');
    optionA.className = 'tutorialOpsOptionA';
    optionA.style.cssText = 'display:flex;flex-direction:column;align-items:center;';
    
    const optionALabel = document.createElement('div');
    optionALabel.textContent = 'Play Floor Shape';
    optionALabel.style.cssText = 'font-size:14.4px;font-weight:bold;margin-bottom:5px;color:#fff;text-align:center;';
    
    const optionAIcon = document.createElement('img');
    optionAIcon.className = 'tutorialOpsShapeIcon';
    optionAIcon.style.cssText = 'width:168px;height:168px;border-radius:8px;box-shadow:0 2px 4px rgba(0,0,0,0.3);margin:0 auto;display:block;object-fit:contain;';
    
    optionA.appendChild(optionALabel);
    optionA.appendChild(optionAIcon);
    
    const optionB = document.createElement('div');
    optionB.className = 'tutorialOpsOptionB';
    optionB.style.cssText = 'display:flex;flex-direction:column;align-items:center;';
    
    const optionBLabel = document.createElement('div');
    optionBLabel.textContent = 'Any Equal Result Number';
    optionBLabel.style.cssText = 'font-size:14.4px;font-weight:bold;margin-bottom:5px;color:#fff;text-align:center;';
    
    const optionBGroup = document.createElement('div');
    optionBGroup.className = 'tutorialOpsOptionBGroup';
    optionBGroup.style.cssText = 'display:grid;grid-template-columns:repeat(2, 1fr);gap:6px;';
    
    const optionBCards = ['Circle', 'Square', 'Triangle', 'Star'].map(() => {
      const img = document.createElement('img');
      img.className = 'tutorialOpsCard';
      img.style.cssText = 'width:60px;height:auto;border-radius:4px;box-shadow:0 2px 4px rgba(0,0,0,0.3);';
      return img;
    });
    optionBCards.forEach(card => optionBGroup.appendChild(card));
    
    optionB.appendChild(optionBLabel);
    optionB.appendChild(optionBGroup);
    
    optionsRow.appendChild(optionA);
    optionsRow.appendChild(optionB);
    panel.appendChild(container);
    panel.appendChild(optionsRow);  // Append to panel, not container, so it doesn't move with board
    
    // Explanatory message div (separate, not inside container)
    const explanatoryMsg = document.createElement('div');
    explanatoryMsg.className = 'tutorialOpsExplanatoryMsg';
    explanatoryMsg.style.cssText = 'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);font-size:18px;font-weight:normal;color:#fff;text-align:center;opacity:0;transition:opacity 0.3s;z-index:101;width:85%;white-space:normal;line-height:1.5;';
    panel.appendChild(explanatoryMsg);
    
    // Next player message div
    const nextPlayerMsg = document.createElement('div');
    nextPlayerMsg.className = 'tutorialOpsNextPlayer';
    nextPlayerMsg.style.cssText = 'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);font-size:18px;font-weight:bold;color:#FFD700;text-align:center;opacity:0;transition:opacity 0.3s;z-index:99;';
    container.appendChild(nextPlayerMsg);
    
    const opIconPaths = {
      add: 'Assets/UI/Ops/Operation Symbol Add.webp',
      subtract: 'Assets/UI/Ops/Operation Symbol Subtract.webp',
      multiply: 'Assets/UI/Ops/Operation Symbol Multiply.webp'
    };
    
    const startAnimationLoop = () => {
      // GUARD: Stop if this slide is no longer active
      if (!isSlideActive('operations')) return;
      
      // Clear any existing timers from previous loop
      clearOpsTimers();
      
      const state = generateOpsLoopState();
      console.log('[Tutorial Ops] Generated state:', state);
      
      // Generate new random hand cards for each loop iteration
      const selectedHand = pickRandomUnique(handPool, 5);  // 5 filler cards
      console.log('[Tutorial Ops] New hand filler cards:', selectedHand);
      
      const handImgs = handFan.querySelectorAll('img');
      
      // Reset visibility
      optionsRow.style.opacity = '0';
      explanatoryMsg.style.opacity = '0';
      nextPlayerMsg.style.opacity = '0';
      playGhost.style.display = 'block';
      playGhost.style.opacity = '1';
      playGhost.src = '';
      celebIcon.classList.remove('tutShowCeleb3');
      
      // Reset container position
      container.style.transform = '';
      container.style.transition = 'transform 0.5s ease';
      
      // Populate hand: filler cards + op card at index 5 + B card at index 6
      selectedHand.forEach((src, i) => {
        handImgs[i].src = src;
        handImgs[i].classList.remove('tutPlayableGlow3', 'tutDim3', 'tutHidden3');
        handImgs[i].style.opacity = '1';
        handImgs[i].style.visibility = 'visible';
      });
      
      const opCardIdx = 5;
      const bCardIdx = 6;
      handImgs[opCardIdx].src = state.assetOp;
      handImgs[opCardIdx].style.opacity = '1';
      handImgs[opCardIdx].style.visibility = 'visible';
      handImgs[bCardIdx].src = state.assetB;
      handImgs[bCardIdx].style.opacity = '1';
      handImgs[bCardIdx].style.visibility = 'visible';
      
      handImgs.forEach((img, i) => {
        if (i !== opCardIdx && i !== bCardIdx) {
          img.classList.add('tutDim3');
        }
      });
      
      floorFace.src = state.assetA;
      celebIcon.src = '';
      celebIcon.classList.remove('tutShowCeleb3');
      celebIcon.style.opacity = ''; // Clear inline style to let CSS classes control opacity
      playGhost.classList.remove('tutPlayAnimate3');
      playGhost.src = '';
      playGhost.style.opacity = '1';
      playGhost.style.display = 'block';
      
      // Phase 1: Settle (1.68s = 1.4s * 1.2) - show floor number only, highlight op and B cards
      tutorialData._timers.ops.push(setTimeout(() => {
        if (!isSlideActive('operations')) return;
        handImgs[opCardIdx].classList.add('tutPlayableGlow3');
        handImgs[bCardIdx].classList.add('tutPlayableGlow3');
        renderEquation(1, state);
      }, 0));
      
      // Phase 2: Play Operation (1.44s = 1.2s * 1.2) - op card animates to center, show floor + operation sign
      tutorialData._timers.ops.push(setTimeout(() => {
        if (!isSlideActive('operations')) return;
        const opImg = handImgs[opCardIdx];
        const computedStyle = window.getComputedStyle(opImg);
        playGhost.style.setProperty('--ghost-tx', computedStyle.getPropertyValue('--tx') || '0px');
        playGhost.style.setProperty('--ghost-ty', computedStyle.getPropertyValue('--ty') || '0px');
        playGhost.style.setProperty('--ghost-rot', computedStyle.getPropertyValue('--rot') || '0deg');
        playGhost.src = state.assetOp;
        playGhost.classList.add('tutPlayAnimate3');
        
        // Hide the operation card from hand immediately
        opImg.classList.add('tutHidden3');
        opImg.style.opacity = '0';
        opImg.style.visibility = 'hidden';
        
        floorFace.src = state.assetOp;
        celebIcon.src = opIconPaths[state.op];
        celebIcon.classList.add('tutShowCeleb3');
        
        renderEquation(2, state);
      }, 1680));
      
      // Phase 3: Play B Card (1.44s = 1.2s * 1.2) - B card animates to center, show full result
      tutorialData._timers.ops.push(setTimeout(() => {
        if (!isSlideActive('operations')) return;
        playGhost.classList.remove('tutPlayAnimate3');
        playGhost.src = state.assetB;
        
        const bImg = handImgs[bCardIdx];
        const computedStyle = window.getComputedStyle(bImg);
        playGhost.style.setProperty('--ghost-tx', computedStyle.getPropertyValue('--tx') || '0px');
        playGhost.style.setProperty('--ghost-ty', computedStyle.getPropertyValue('--ty') || '0px');
        playGhost.style.setProperty('--ghost-rot', computedStyle.getPropertyValue('--rot') || '0deg');
        playGhost.classList.add('tutPlayAnimate3');
        
        // Hide the B card from hand immediately
        bImg.classList.add('tutHidden3');
        bImg.style.opacity = '0';
        bImg.style.visibility = 'hidden';
        
        floorFace.src = state.assetB;
        // Change icon to shape icon of the B card
        celebIcon.src = state.shapeBIcon;
        
        renderEquation(3, state);
      }, 3120));
      
      // Phase 4: Hold Result (4.0s) - PAUSE to view the play result with icon still visible
      tutorialData._timers.ops.push(setTimeout(() => {
        if (!isSlideActive('operations')) return;
        // Hide the ghost card completely - no animation, no visibility
        playGhost.classList.remove('tutPlayAnimate3');
        playGhost.style.opacity = '0';
        playGhost.style.display = 'none';
        playGhost.src = '';
      }, 4560));
      
      // Phase 5: Show "next player can" message (2.0s) - hide icon and equation result
      tutorialData._timers.ops.push(setTimeout(() => {
        if (!isSlideActive('operations')) return;
        
        // Hide the shape icon
        celebIcon.classList.remove('tutShowCeleb3');
        
        // Show intermediate message (two lines, matching tutPhaseText3.playMatch style)
        equationDiv.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:4px;"><span style="font-size:clamp(14px,2vw,20px);font-weight:800;font-family:'Arial Black',sans-serif;letter-spacing:2px;color:rgba(255,255,255,0.95);text-shadow:0 0 20px rgba(57,255,20,0.8),0 2px 8px rgba(0,0,0,0.9);white-space:nowrap;">After Operation play:</span><span style="font-size:clamp(12px,1.8vw,18px);font-weight:800;font-family:'Arial Black',sans-serif;letter-spacing:2px;color:rgba(255,255,255,0.95);text-shadow:0 0 20px rgba(57,255,20,0.8),0 2px 8px rgba(0,0,0,0.9);white-space:nowrap;">next player can either</span></div>`;
      }, 5560));
      
      // Phase 6: Show options with board minimized (6.0s hold)
      tutorialData._timers.ops.push(setTimeout(() => {
        if (!isSlideActive('operations')) return;
        
        // Move entire board down and scale larger to make room for options at top
        container.style.transform = 'translateY(35%) scale(0.75)';
        
        // Clear equation text when options appear
        equationDiv.innerHTML = '';
        
        // Build path for result number card (different shape than floor)
        const buildCardPath = (shape, value) => {
          const shapePrefix = shape.charAt(0).toUpperCase() + shape.slice(1);
          const suffix = value === 0 ? '(1)' : '(2)';
          return `Assets/Cards/Numbers/${shape}/${shapePrefix}_${value}${suffix}.webp`;
        };
        
        // Option A: Show the icon of the last floor card shape
        const shapeIcons = {
          Circle: 'Assets/UI/Icons/Circle Card Icon.webp',
          Square: 'Assets/UI/Icons/Square Card Icon.webp',
          Triangle: 'Assets/UI/Icons/Triangle Icon.webp',
          Star: 'Assets/UI/Icons/Star Card Icon.webp'
        };
        optionAIcon.src = shapeIcons[state.shapeB];
        
        // Option B: Show the four available cards matching the result number
        const numberShapes = ['Circle', 'Square', 'Triangle', 'Star'];
        optionBCards.forEach((card, idx) => {
          const shape = numberShapes[idx];
          card.src = buildCardPath(shape, state.playableDigit);
        });
        optionsRow.style.opacity = '1';
      }, 7560));
      
      // Phase 7: Explanatory message (3.0s)
      tutorialData._timers.ops.push(setTimeout(() => {
        if (!isSlideActive('operations')) return;
        
        // Hide options
        optionsRow.style.opacity = '0';
        
        // Expand board to fill space below the text
        container.style.transform = 'translateY(18%) scale(0.95)';
        
        // Show explanatory message in separate div - positioned higher
        explanatoryMsg.innerHTML = `This only applies after an operation results. A new operation play gives a new result you can choose to play.`;
        explanatoryMsg.style.opacity = '1';
        explanatoryMsg.style.transform = 'translate(-50%, -176%)';
      }, 13560));
      
      // Restart loop (19.56s total)
      tutorialData._timers.ops.push(setTimeout(() => {
        if (!isSlideActive('operations')) return;
        startAnimationLoop();
      }, 19560));
    };
    
    // Cleanup listener
    panel.addEventListener('tutorialSlideExit', clearOpsTimers, { once: true });
    
    startAnimationLoop();
    
    return;
  }
  
  // ===== TAKE STACK SLIDE ANIMATION =====
  if (slide.id === 'take_stack') {
    const backSrc = 'Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp';
    
    // Create custom layout (no hand - more room for deck/floor/stack)
    const container = document.createElement('div');
    container.className = 'tutTurnFlow3';
    container.setAttribute('aria-hidden', 'true');
    
    // Pending counter display (above the piles, centered between deck and floor)
    const counterDiv = document.createElement('div');
    counterDiv.className = 'tutTakeCounter';
    counterDiv.style.cssText = 'position:absolute;top:12%;left:26%;transform:translateX(-50%);font-size:20px;font-weight:bold;color:#FFD700;text-align:center;z-index:50;text-shadow:0 2px 4px rgba(0,0,0,0.7);transition:opacity 0.3s;';
    counterDiv.innerHTML = 'PENDING: 0';
    container.appendChild(counterDiv);
    
    // Status message for intro (matching Power slide style)
    const statusMsg = document.createElement('div');
    statusMsg.style.cssText = 'position:absolute;top:-1%;left:50%;transform:translateX(-50%);color:rgba(255,255,255,0.95);font-size:clamp(11px,1.6vw,14px);font-weight:800;font-family:Arial Black,sans-serif;letter-spacing:1px;text-shadow:0 0 20px rgba(57,255,20,0.8),0 2px 8px rgba(0,0,0,0.9);z-index:50;text-align:center;opacity:0;transition:opacity 0.3s;white-space:nowrap;';
    container.appendChild(statusMsg);
    
    // Deck pile (left side, closer to floor)
    const deck = document.createElement('img');
    deck.className = 'tutDeck3';
    deck.src = backSrc;
    deck.alt = '';
    deck.style.cssText = 'position:absolute;left:15%;top:50%;transform:translate(-50%,-50%);height:clamp(100px,20vh,160px);width:auto;z-index:2;filter:drop-shadow(0 14px 18px rgba(0,0,0,0.55));';
    container.appendChild(deck);
    
    // Floor card (moved left, close to deck)
    const floorWrap = document.createElement('div');
    floorWrap.style.cssText = 'position:absolute;left:38%;top:50%;transform:translate(-50%,-50%);z-index:3;';
    const floorFace = document.createElement('img');
    floorFace.style.cssText = 'height:clamp(100px,20vh,160px);width:auto;filter:drop-shadow(0 16px 20px rgba(0,0,0,0.6));border-radius:8px;';
    floorFace.src = '';
    floorFace.alt = '';
    floorWrap.appendChild(floorFace);
    container.appendChild(floorWrap);
    
    // Shape tracker icon (next to floor card, right side, vertically centered)
    const shapeTracker = document.createElement('img');
    shapeTracker.style.cssText = 'position:absolute;left:59%;top:50%;transform:translate(-50%,-50%);height:45px;width:auto;opacity:0;transition:opacity 0.3s;z-index:10;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.5));';
    shapeTracker.alt = '';
    container.appendChild(shapeTracker);
    
    // Shape icon paths
    const shapeIcons = {
      Circle: 'Assets/UI/Icons/Circle Card Icon.webp',
      Square: 'Assets/UI/Icons/Square Card Icon.webp',
      Triangle: 'Assets/UI/Icons/Triangle Icon.webp',
      Star: 'Assets/UI/Icons/Star Card Icon.webp'
    };
    
    // Take card asset builder
    const getTakeAsset = (shapeName, amount) => {
      const shapeCapitalized = shapeName.charAt(0).toUpperCase() + shapeName.slice(1).toLowerCase();
      return `Assets/Cards/Numbers/${shapeCapitalized}/${shapeCapitalized}_T${amount}(1).webp`;
    };
    
    // Number card asset builder
    const getNumberAsset = (shapeName, value) => {
      const shapeCapitalized = shapeName.charAt(0).toUpperCase() + shapeName.slice(1).toLowerCase();
      const suffix = value === 0 ? '(1)' : '(2)';
      return `Assets/Cards/Numbers/${shapeCapitalized}/${shapeCapitalized}_${value}${suffix}.webp`;
    };
    
    // Stack strip container (right side, larger cards)
    const stackStrip = document.createElement('div');
    stackStrip.className = 'tutTakeStackStrip';
    stackStrip.style.cssText = 'position:absolute;top:50%;left:72%;transform:translateY(-50%);display:flex;flex-direction:column;align-items:flex-start;gap:8px;z-index:10;';
    container.appendChild(stackStrip);
    
    // Animated card (for flying in from player/opponent) - slower transition
    const flyCard = document.createElement('img');
    flyCard.style.cssText = 'position:absolute;height:clamp(100px,20vh,160px);width:auto;opacity:0;z-index:20;filter:drop-shadow(0 12px 16px rgba(0,0,0,0.5));transition:all 0.7s cubic-bezier(0.25,0.8,0.25,1);border-radius:6px;';
    flyCard.alt = '';
    container.appendChild(flyCard);
    
    // Draw burst container (bottom area - player draws)
    const drawBurst = document.createElement('div');
    drawBurst.className = 'tutTakeDrawBurst';
    drawBurst.style.cssText = 'position:absolute;bottom:10%;left:38%;transform:translateX(-50%);display:flex;align-items:center;gap:-10px;opacity:0;transition:opacity 0.3s;z-index:20;';
    container.appendChild(drawBurst);
    
    panel.appendChild(container);
    
    // State generator function
    const generateTakeStackDemoState = () => {
      const shapes = ['Circle', 'Square', 'Triangle', 'Star'];
      const floorShape = shapes[Math.floor(Math.random() * shapes.length)];
      const floorValue = Math.floor(Math.random() * 10); // 0-9
      
      const stackLen = 2 + Math.floor(Math.random() * 3); // 2, 3, or 4
      
      // Randomly decide who plays first (player or opponent)
      const playerFirst = Math.random() < 0.5;
      
      // Generate take cards for the stack (varying shapes!)
      const takeStackCards = [];
      let currentShape = floorShape; // First card must match floor shape
      for (let i = 0; i < stackLen; i++) {
        const amount = Math.random() < 0.5 ? 1 : 2;
        // Alternate starting from random first player
        const isFromPlayer = playerFirst ? (i % 2 === 0) : (i % 2 === 1);
        takeStackCards.push({
          amount,
          shape: currentShape,
          assetSrc: getTakeAsset(currentShape, amount),
          fromPlayer: isFromPlayer
        });
        // Next card's shape is the current Take card's shape (floor becomes this Take)
        // Then pick a new random shape for the next player's Take card
        currentShape = shapes[Math.floor(Math.random() * shapes.length)];
      }
      
      return {
        floorShape,
        floorValue,
        floorAsset: getNumberAsset(floorShape, floorValue),
        stackLen,
        takeStackCards,
        pendingTotal: takeStackCards.reduce((sum, t) => sum + t.amount, 0)
      };
    };
    
    // Intro showcase container (shows Take1 and Take2 explanation before stacking animation)
    const introShowcase = document.createElement('div');
    introShowcase.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:12px;opacity:0;transition:opacity 0.4s;z-index:30;';
    container.appendChild(introShowcase);
    
    const startTakeAnimationLoop = () => {
      if (!isSlideActive('take_stack')) return;
      
      clearTakeTimers();
      
      const state = generateTakeStackDemoState();
      console.log('[Tutorial Take] Generated state:', state);
      
      // Reset visuals
      counterDiv.innerHTML = 'PENDING: 0';
      counterDiv.style.opacity = '0'; // Hide counter during intro
      stackStrip.innerHTML = '';
      drawBurst.style.opacity = '0';
      drawBurst.innerHTML = '';
      flyCard.style.opacity = '0';
      shapeTracker.style.opacity = '0';
      introShowcase.innerHTML = '';
      introShowcase.style.opacity = '0';
      statusMsg.style.opacity = '0';
      statusMsg.textContent = '';
      statusMsg.style.top = '-1%'; // Reset to intro position
      
      // Hide deck/floor during intro
      deck.style.opacity = '0';
      floorWrap.style.opacity = '0';
      
      // Pick random shapes for intro cards
      const shapes = ['Circle', 'Square', 'Triangle', 'Star'];
      const introShape1 = shapes[Math.floor(Math.random() * shapes.length)];
      const introShape2 = shapes[Math.floor(Math.random() * shapes.length)];
      
      // Always show Take 1 first, then Take 2
      const firstTakeAmount = 1;
      const secondTakeAmount = 2;
      
      // ===== INTRO PHASE: Take1 and Take2 explanation (matching Power slide style) =====
      
      // Centered card (no label beside it - text is above)
      const introCard = document.createElement('img');
      introCard.src = getTakeAsset(introShape1, firstTakeAmount);
      introCard.style.cssText = 'height:clamp(210px,46vh,358px);width:auto;border-radius:6px;filter:drop-shadow(0 8px 12px rgba(0,0,0,0.5));animation:tutTakeWobble 2s ease-in-out infinite;';
      introShowcase.appendChild(introCard);
      
      // Show intro container and status message
      introShowcase.style.opacity = '1';
      statusMsg.textContent = 'TAKE 1 — OPPONENT MUST DRAW 1';
      statusMsg.style.opacity = '1';
      
      // After 2.5s, swap to second Take card
      tutorialData._timers.take.push(setTimeout(() => {
        if (!isSlideActive('take_stack')) return;
        // Fade out for swap
        introShowcase.style.opacity = '0';
        statusMsg.style.opacity = '0';
        
        // After fade, swap content to Take 2
        setTimeout(() => {
          if (!isSlideActive('take_stack')) return;
          introCard.src = getTakeAsset(introShape2, secondTakeAmount);
          statusMsg.textContent = 'TAKE 2 — OPPONENT MUST DRAW 2';
          // Fade back in
          introShowcase.style.opacity = '1';
          statusMsg.style.opacity = '1';
        }, 400);
      }, 2500));
      
      // After Take 2 shows for 1.5s (2.5s + 0.4s transition + 1.5s = 4.4s), fade out and start stacking
      tutorialData._timers.take.push(setTimeout(() => {
        if (!isSlideActive('take_stack')) return;
        introShowcase.style.opacity = '0';
        statusMsg.style.opacity = '0'; // Hide intro text
        
        // Show deck/floor for stacking phase
        deck.style.opacity = '1';
        floorWrap.style.opacity = '1';
        counterDiv.style.opacity = '1';
        shapeTracker.style.opacity = '1';
        
        // Show status for stacking phase
        statusMsg.style.top = '6%'; // Move down for stacking messages
        statusMsg.textContent = 'TAKE CARDS STACK UP';
        statusMsg.style.opacity = '1';
      }, 4400));
      
      // Set floor card (for stacking phase)
      floorFace.src = state.floorAsset;
      shapeTracker.src = shapeIcons[state.floorShape];
      
      // ===== STACKING PHASE (starts after intro) =====
      // Phase 0: Settle after intro fade (add 5s offset for intro)
      const introOffset = 5000;
      let currentTime = introOffset + 500; // 0.5s settle after intro
      let runningTotal = 0;
      let currentFloorShape = state.floorShape;
      
      // Phase 1: Stack each take card
      state.takeStackCards.forEach((takeCard, stackIdx) => {
        
        // Start fly animation
        tutorialData._timers.take.push(setTimeout(() => {
          if (!isSlideActive('take_stack')) return;
          
          // Show who is playing
          const player = takeCard.fromPlayer ? 'P1' : 'P2';
          statusMsg.textContent = `${player} PLAYS TAKE ${takeCard.amount}`;
          
          flyCard.src = takeCard.assetSrc;
          
          // Position based on player or opponent (start at floor X position)
          if (takeCard.fromPlayer) {
            // From bottom (player)
            flyCard.style.left = '38%';
            flyCard.style.top = '92%';
            flyCard.style.transform = 'translate(-50%, -50%) scale(0.7)';
          } else {
            // From top (opponent)
            flyCard.style.left = '38%';
            flyCard.style.top = '8%';
            flyCard.style.transform = 'translate(-50%, -50%) scale(0.7)';
          }
          flyCard.style.opacity = '1';
          
          // Animate to floor center (slower, more visible path)
          setTimeout(() => {
            flyCard.style.left = '38%';
            flyCard.style.top = '50%';
            flyCard.style.transform = 'translate(-50%, -50%) scale(1)';
          }, 100);
          
        }, currentTime));
        
        // After card lands (0.8s into animation - slower)
        tutorialData._timers.take.push(setTimeout(() => {
          if (!isSlideActive('take_stack')) return;
          
          // Update floor to this take card
          floorFace.src = takeCard.assetSrc;
          
          // Update shape tracker to this card's shape
          currentFloorShape = takeCard.shape;
          shapeTracker.src = shapeIcons[currentFloorShape];
          
          // Hide fly card
          flyCard.style.opacity = '0';
          
          // Update running total
          runningTotal += takeCard.amount;
          counterDiv.innerHTML = `PENDING: ${runningTotal}`;
          
          // Add to stack strip with player indicator above card
          const stackRow = document.createElement('div');
          stackRow.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:2px;';
          
          // Player indicator (above card)
          const playerLabel = document.createElement('span');
          playerLabel.textContent = takeCard.fromPlayer ? 'P1' : 'P2';
          playerLabel.style.cssText = `font-size:10px;font-weight:bold;color:${takeCard.fromPlayer ? '#5eeadc' : '#FF6B6B'};text-transform:uppercase;`;
          stackRow.appendChild(playerLabel);
          
          // Card + amount row
          const cardRow = document.createElement('div');
          cardRow.style.cssText = 'display:flex;align-items:center;gap:4px;';
          
          // Take card thumbnail (larger)
          const cardThumb = document.createElement('img');
          cardThumb.src = takeCard.assetSrc;
          cardThumb.style.cssText = 'height:55px;width:auto;border-radius:4px;box-shadow:0 3px 6px rgba(0,0,0,0.4);';
          cardRow.appendChild(cardThumb);
          
          // Amount badge (larger)
          const amountBadge = document.createElement('span');
          amountBadge.textContent = `+${takeCard.amount}`;
          amountBadge.style.cssText = 'font-size:16px;font-weight:bold;color:#FFD700;text-shadow:0 1px 2px rgba(0,0,0,0.4);';
          cardRow.appendChild(amountBadge);
          
          stackRow.appendChild(cardRow);
          stackStrip.appendChild(stackRow);
          
        }, currentTime + 800));
        
        currentTime += 2000; // 2.0s per card (slower)
      });
      
      // Phase 2: Draw resolution (after stacking completes)
      const drawPhaseStart = currentTime + 500;
      tutorialData._timers.take.push(setTimeout(() => {
        if (!isSlideActive('take_stack')) return;
        
        // Determine who draws (opponent of the last player who played)
        const lastCard = state.takeStackCards[state.takeStackCards.length - 1];
        const opponentDraws = lastCard.fromPlayer; // If player played last, opponent draws
        
        // Update status message
        const drawer = opponentDraws ? 'P2' : 'P1';
        statusMsg.textContent = `${drawer} MUST DRAW ${state.pendingTotal} AND LOSE TURN`;
        
        // Hide pending counter when showing draw result
        counterDiv.style.opacity = '0';
        
        // Create draw burst cards (show 3-5 cards visually, indicate total)
        const visualCardCount = Math.min(5, state.pendingTotal);
        drawBurst.innerHTML = '';
        
        // Position drawBurst based on who draws - symmetrical positions
        if (opponentDraws) {
          // Opponent draws - top, same horizontal alignment as "You" position but mirrored vertically
          drawBurst.style.cssText = 'position:absolute;top:10%;left:38%;transform:translateX(-50%);display:flex;align-items:center;gap:-10px;opacity:0;transition:opacity 0.3s;z-index:20;';
        } else {
          // Player draws - bottom center
          drawBurst.style.cssText = 'position:absolute;bottom:10%;left:38%;transform:translateX(-50%);display:flex;align-items:center;gap:-10px;opacity:0;transition:opacity 0.3s;z-index:20;';
        }
        
        for (let i = 0; i < visualCardCount; i++) {
          const drawCard = document.createElement('img');
          drawCard.src = backSrc;
          const yDirection = opponentDraws ? 'translateY(30px)' : 'translateY(-30px)';
          drawCard.style.cssText = `height:55px;width:auto;margin-left:${i > 0 ? '-15px' : '0'};border-radius:4px;box-shadow:0 3px 6px rgba(0,0,0,0.4);opacity:0;transform:${yDirection};transition:all 0.3s ease;transition-delay:${i * 0.1}s;`;
          drawBurst.appendChild(drawCard);
        }
        
        // Add draw count label with lose turn
        const drawLabelWrap = document.createElement('div');
        drawLabelWrap.style.cssText = 'margin-left:12px;display:flex;flex-direction:column;gap:2px;';
        
        const drawLabel = document.createElement('div');
        drawLabel.textContent = opponentDraws ? `P2 draws ${state.pendingTotal}!` : `P1 draws ${state.pendingTotal}!`;
        drawLabel.style.cssText = `color:#FF6B6B;font-size:18px;font-weight:bold;text-shadow:0 1px 2px rgba(0,0,0,0.5);`;
        drawLabelWrap.appendChild(drawLabel);
        
        const loseTurnLabel = document.createElement('div');
        loseTurnLabel.textContent = 'lose turn';
        loseTurnLabel.style.cssText = 'color:#ffffff;font-size:12px;font-weight:normal;text-shadow:0 1px 2px rgba(0,0,0,0.5);opacity:0.85;';
        drawLabelWrap.appendChild(loseTurnLabel);
        
        drawBurst.appendChild(drawLabelWrap);
        
        drawBurst.style.opacity = '1';
        
        // Animate cards in from deck
        setTimeout(() => {
          drawBurst.querySelectorAll('img').forEach(card => {
            card.style.opacity = '1';
            card.style.transform = 'translateY(0)';
          });
        }, 50);
        
      }, drawPhaseStart));
      
      // Phase 3: Hold and loop (remaining time - intro is 5s + stacking animation)
      const loopTime = 19000; // 5s intro + 14s stacking
      tutorialData._timers.take.push(setTimeout(() => {
        if (!isSlideActive('take_stack')) return;
        startTakeAnimationLoop();
      }, loopTime));
    };
    
    // Cleanup listener
    panel.addEventListener('tutorialSlideExit', clearTakeTimers, { once: true });
    
    startTakeAnimationLoop();
    
    return;
  }
  
  // ===== FREEZE SLIDE ANIMATION =====
  if (slide.id === 'freeze') {
    const backSrc = 'Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp';
    
    // Timer registry for cleanup
    if (!tutorialData._timers.freeze) tutorialData._timers.freeze = [];
    const clearFreezeTimers = () => {
      tutorialData._timers.freeze.forEach(t => clearTimeout(t));
      tutorialData._timers.freeze = [];
    };
    
    // Create container
    const container = document.createElement('div');
    container.className = 'tutTurnFlow3';
    container.setAttribute('aria-hidden', 'true');
    
    // Shape data
    const shapes = ['Circle', 'Square', 'Triangle', 'Star'];
    const shapeIcons = {
      Circle: 'Assets/UI/Icons/Circle Card Icon.webp',
      Square: 'Assets/UI/Icons/Square Card Icon.webp',
      Triangle: 'Assets/UI/Icons/Triangle Icon.webp',
      Star: 'Assets/UI/Icons/Star Card Icon.webp'
    };
    
    // Asset builders
    const getFreezeAsset = (shapeName) => {
      const s = shapeName.charAt(0).toUpperCase() + shapeName.slice(1).toLowerCase();
      return `Assets/Cards/Numbers/${s}/${s}_Freeze(1).webp`;
    };
    const getNumberAsset = (shapeName, value) => {
      const s = shapeName.charAt(0).toUpperCase() + shapeName.slice(1).toLowerCase();
      const suffix = value === 0 ? '(1)' : '(2)';
      return `Assets/Cards/Numbers/${s}/${s}_${value}${suffix}.webp`;
    };
    const opAssets = {
      Add: 'Assets/Cards/Ops/Add/OperationCard_Add (4 Count).webp',
      Subtract: 'Assets/Cards/Ops/Subtract/OperationCard_Sutract (4 Count).webp',
      Multiply: 'Assets/Cards/Ops/Multiply/OperationCard_Multiply (4 Count).webp'
    };
    
    // Status message display (matching Power slide style)
    const statusMsg = document.createElement('div');
    statusMsg.style.cssText = 'position:absolute;top:-1%;left:50%;transform:translateX(-50%);color:rgba(255,255,255,0.95);font-size:clamp(11px,1.6vw,14px);font-weight:800;font-family:Arial Black,sans-serif;letter-spacing:1px;text-shadow:0 0 20px rgba(57,255,20,0.8),0 2px 8px rgba(0,0,0,0.9);z-index:50;text-align:center;opacity:0;transition:opacity 0.3s;white-space:nowrap;';
    container.appendChild(statusMsg);
    
    // Scenario label (bottom left corner)
    const scenarioLabel = document.createElement('div');
    scenarioLabel.style.cssText = 'position:absolute;bottom:0%;left:1%;color:rgba(255,255,255,0.7);font-size:11px;font-weight:bold;font-family:Arial,sans-serif;letter-spacing:1px;text-shadow:0 1px 3px rgba(0,0,0,0.8);z-index:50;opacity:0;transition:opacity 0.3s;white-space:nowrap;';
    container.appendChild(scenarioLabel);
    
    // Deck pile (left side)
    const deck = document.createElement('img');
    deck.src = backSrc;
    deck.alt = '';
    deck.style.cssText = 'position:absolute;left:15%;top:50%;transform:translate(-50%,-50%);height:clamp(100px,20vh,160px);width:auto;z-index:2;filter:drop-shadow(0 14px 18px rgba(0,0,0,0.55));opacity:0;transition:opacity 0.3s;';
    container.appendChild(deck);
    
    // Floor card
    const floorWrap = document.createElement('div');
    floorWrap.style.cssText = 'position:absolute;left:38%;top:50%;transform:translate(-50%,-50%);z-index:3;opacity:0;transition:opacity 0.3s;';
    const floorFace = document.createElement('img');
    floorFace.style.cssText = 'height:clamp(100px,20vh,160px);width:auto;filter:drop-shadow(0 16px 20px rgba(0,0,0,0.6));border-radius:8px;';
    floorFace.alt = '';
    floorWrap.appendChild(floorFace);
    container.appendChild(floorWrap);
    
    // Shape tracker icon
    const shapeTracker = document.createElement('img');
    shapeTracker.style.cssText = 'position:absolute;left:56%;top:50%;transform:translate(-50%,-50%);height:40px;width:auto;opacity:0;transition:opacity 0.3s;z-index:10;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.5));';
    shapeTracker.alt = '';
    container.appendChild(shapeTracker);
    
    // Freeze stack strip (right side, shows freeze counters)
    const freezeStrip = document.createElement('div');
    freezeStrip.style.cssText = 'position:absolute;top:50%;left:72%;transform:translateY(-50%);display:flex;flex-direction:column;align-items:flex-start;gap:8px;z-index:10;opacity:0;transition:opacity 0.3s;';
    container.appendChild(freezeStrip);
    
    // Ops display (for unfreeze scenario - shows on left near deck)
    const opsDisplay = document.createElement('div');
    opsDisplay.style.cssText = 'position:absolute;left:15%;top:75%;transform:translateX(-50%);display:flex;gap:4px;opacity:0;transition:opacity 0.3s;z-index:20;';
    container.appendChild(opsDisplay);
    
    // Flying card
    const flyCard = document.createElement('img');
    flyCard.style.cssText = 'position:absolute;height:clamp(100px,20vh,160px);width:auto;opacity:0;z-index:20;filter:drop-shadow(0 12px 16px rgba(0,0,0,0.5));transition:all 0.7s cubic-bezier(0.25,0.8,0.25,1);border-radius:6px;';
    flyCard.alt = '';
    container.appendChild(flyCard);
    
    // Draw burst (for draw+lose turn)
    const drawBurst = document.createElement('div');
    drawBurst.style.cssText = 'position:absolute;bottom:10%;left:38%;transform:translateX(-50%);display:flex;align-items:center;gap:0;opacity:0;transition:opacity 0.3s;z-index:20;';
    container.appendChild(drawBurst);
    
    // Intro showcase (for initial freeze card display)
    const introShowcase = document.createElement('div');
    introShowcase.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:12px;opacity:0;transition:opacity 0.4s;z-index:30;';
    container.appendChild(introShowcase);
    
    panel.appendChild(container);
    
    // Scenario counter (cycles through scenarios)
    let scenarioIndex = 0;
    // Loop counter for intro display (show intro 1 in every 5 loops)
    let loopCount = 0;
    
    const startFreezeAnimationLoop = () => {
      if (!isSlideActive('freeze')) return;
      clearFreezeTimers();
      
      loopCount++;
      const showIntro = loopCount % 5 === 1; // Show intro on loops 1, 6, 11, etc.
      
      // Reset all visuals
      statusMsg.style.opacity = '0';
      statusMsg.textContent = '';
      statusMsg.style.top = '-1%'; // Reset position to intro position (matching Power slide)
      statusMsg.style.textShadow = '0 0 20px rgba(57,255,20,0.8),0 2px 8px rgba(0,0,0,0.9)'; // Reset to default green glow
      scenarioLabel.style.opacity = '0';
      scenarioLabel.textContent = '';
      deck.style.opacity = '0';
      floorWrap.style.opacity = '0';
      shapeTracker.style.opacity = '0';
      freezeStrip.style.opacity = '0';
      freezeStrip.innerHTML = '';
      opsDisplay.style.opacity = '0';
      opsDisplay.innerHTML = '';
      opsDisplay.style.cssText = 'position:absolute;left:29%;top:75%;transform:translateX(-50%);display:flex;gap:4px;opacity:0;transition:opacity 0.3s;z-index:20;'; // Reset position
      flyCard.style.opacity = '0';
      drawBurst.style.opacity = '0';
      drawBurst.innerHTML = '';
      introShowcase.innerHTML = '';
      introShowcase.style.opacity = '0';
      
      // Remove any leftover celebration text elements
      container.querySelectorAll('.freezeCelebText').forEach(el => el.remove());
      
      // Pick random shapes/values
      const floorShape = shapes[Math.floor(Math.random() * shapes.length)];
      const floorValue = Math.floor(Math.random() * 10);
      const playerFirst = Math.random() < 0.5;
      
      // Calculate timing offset based on whether we show intro
      let scenarioStart = 500; // Default: start quickly without intro
      
      // ===== INTRO: Show random Freeze card (only 1 in every 5 loops) =====
      if (showIntro) {
        const introShape = shapes[Math.floor(Math.random() * shapes.length)];
        
        // Centered card only (matching Power slide style - text is above)
        const introCard = document.createElement('img');
        introCard.src = getFreezeAsset(introShape);
        introCard.style.cssText = 'height:clamp(210px,46vh,358px);width:auto;border-radius:6px;filter:drop-shadow(0 8px 12px rgba(0,0,0,0.5));animation:tutTakeWobble 2s ease-in-out infinite;';
        introShowcase.appendChild(introCard);
        
        introShowcase.style.opacity = '1';
        statusMsg.textContent = 'DRAW 1, SKIP TURN OR UNFREEZE';
        statusMsg.style.opacity = '1';
        
        // After 2.5s, fade out intro and start scenario
        tutorialData._timers.freeze.push(setTimeout(() => {
          if (!isSlideActive('freeze')) return;
          introShowcase.style.opacity = '0';
          statusMsg.style.opacity = '0'; // Hide intro text
          
          // After fade completes, show board elements
          setTimeout(() => {
            if (!isSlideActive('freeze')) return;
            statusMsg.style.top = '6%'; // Move down for scenario messages
            
            // Show board elements
            deck.style.opacity = '1';
            floorWrap.style.opacity = '1';
            floorFace.src = getNumberAsset(floorShape, floorValue);
            shapeTracker.src = shapeIcons[floorShape];
            shapeTracker.style.opacity = '1';
          }, 400); // Wait for fade to complete
        }, 2500));
        
        scenarioStart = 3000; // Start after intro
      } else {
        // No intro - show board immediately
        deck.style.opacity = '1';
        floorWrap.style.opacity = '1';
        floorFace.src = getNumberAsset(floorShape, floorValue);
        shapeTracker.src = shapeIcons[floorShape];
        shapeTracker.style.opacity = '1';
      }
      
      // Current scenario (cycles: 0=no counter, 1=freeze counter, 2=ops unfreeze)
      const currentScenario = scenarioIndex % 3;
      scenarioIndex++;
      
      if (currentScenario === 0) {
        // ===== SCENARIO A: No Counter - Draw and Lose Turn =====
        const attacker = playerFirst ? 'P1' : 'P2';
        const defender = playerFirst ? 'P2' : 'P1';
        
        // Show scenario label (delayed if intro is showing)
        const showScenarioLabel = () => {
          scenarioLabel.textContent = `SCENARIO A: NO COUNTER | Shape: ${floorShape}`;
          scenarioLabel.style.opacity = '1';
        };
        if (showIntro) {
          tutorialData._timers.freeze.push(setTimeout(showScenarioLabel, scenarioStart));
        } else {
          showScenarioLabel();
        }
        
        // Attacker plays freeze
        tutorialData._timers.freeze.push(setTimeout(() => {
          if (!isSlideActive('freeze')) return;
          
          flyCard.src = getFreezeAsset(floorShape);
          flyCard.style.left = playerFirst ? '38%' : '38%';
          flyCard.style.top = playerFirst ? '92%' : '8%';
          flyCard.style.transform = 'translate(-50%, -50%) scale(0.7)';
          flyCard.style.opacity = '1';
          
          statusMsg.textContent = `${attacker} plays FREEZE`;
          statusMsg.style.opacity = '1';
          
          setTimeout(() => {
            flyCard.style.left = '38%';
            flyCard.style.top = '50%';
            flyCard.style.transform = 'translate(-50%, -50%) scale(1)';
          }, 110);
        }, scenarioStart));
        
        // Update floor to freeze
        tutorialData._timers.freeze.push(setTimeout(() => {
          if (!isSlideActive('freeze')) return;
          floorFace.src = getFreezeAsset(floorShape);
          flyCard.style.opacity = '0';
        }, scenarioStart + 880));
        
        // Defender has no freeze - draws and loses turn
        tutorialData._timers.freeze.push(setTimeout(() => {
          if (!isSlideActive('freeze')) return;
          
          // Move statusMsg higher when P2 is defender so it doesn't overlap with top:10% draw burst
          const isP1Defender = defender === 'P1';
          statusMsg.style.top = isP1Defender ? '12%' : '3%';
          statusMsg.textContent = `${defender} has no Freeze!`;
          
          // Show draw burst - P1 at bottom, P2 at top
          const drawPosition = isP1Defender ? 'bottom:10%;' : 'top:10%;';
          drawBurst.style.cssText = `position:absolute;${drawPosition}left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:0;opacity:0;transition:opacity 0.3s;z-index:20;`;
          
          const drawCard = document.createElement('img');
          drawCard.src = backSrc;
          drawCard.style.cssText = 'height:55px;width:auto;border-radius:4px;box-shadow:0 3px 6px rgba(0,0,0,0.4);';
          drawBurst.appendChild(drawCard);
          
          const drawLabelWrap = document.createElement('div');
          drawLabelWrap.style.cssText = 'margin-left:12px;display:flex;flex-direction:column;gap:2px;';
          
          const drawLabel = document.createElement('div');
          drawLabel.textContent = `${defender} draws 1!`;
          drawLabel.style.cssText = 'color:#FF6B6B;font-size:18px;font-weight:bold;text-shadow:0 1px 2px rgba(0,0,0,0.5);';
          drawLabelWrap.appendChild(drawLabel);
          
          const loseTurnLabel = document.createElement('div');
          loseTurnLabel.textContent = 'lose turn';
          loseTurnLabel.style.cssText = 'color:#ffffff;font-size:12px;font-weight:normal;text-shadow:0 1px 2px rgba(0,0,0,0.5);opacity:0.85;';
          drawLabelWrap.appendChild(loseTurnLabel);
          
          drawBurst.appendChild(drawLabelWrap);
          drawBurst.style.opacity = '1';
        }, scenarioStart + 2200));
        
        // Loop
        tutorialData._timers.freeze.push(setTimeout(() => {
          if (!isSlideActive('freeze')) return;
          startFreezeAnimationLoop();
        }, scenarioStart + 6050));
        
      } else if (currentScenario === 1) {
        // ===== SCENARIO B: Freeze Counter - Stack and Lose Turn =====
        const attacker = playerFirst ? 'P1' : 'P2';
        const defender = playerFirst ? 'P2' : 'P1';
        
        // Show scenario label (delayed if intro is showing)
        const showScenarioLabel = () => {
          scenarioLabel.textContent = `SCENARIO B: FREEZE COUNTER | Shape: ${floorShape}`;
          scenarioLabel.style.opacity = '1';
        };
        if (showIntro) {
          tutorialData._timers.freeze.push(setTimeout(showScenarioLabel, scenarioStart));
        } else {
          showScenarioLabel();
        }
        
        // Attacker plays freeze
        tutorialData._timers.freeze.push(setTimeout(() => {
          if (!isSlideActive('freeze')) return;
          
          flyCard.src = getFreezeAsset(floorShape);
          flyCard.style.left = '38%';
          flyCard.style.top = playerFirst ? '92%' : '8%';
          flyCard.style.transform = 'translate(-50%, -50%) scale(0.7)';
          flyCard.style.opacity = '1';
          
          statusMsg.textContent = `${attacker} plays FREEZE`;
          statusMsg.style.opacity = '1';
          
          setTimeout(() => {
            flyCard.style.left = '38%';
            flyCard.style.top = '50%';
            flyCard.style.transform = 'translate(-50%, -50%) scale(1)';
          }, 110);
        }, scenarioStart));
        
        // Update floor and add to stack
        tutorialData._timers.freeze.push(setTimeout(() => {
          if (!isSlideActive('freeze')) return;
          floorFace.src = getFreezeAsset(floorShape);
          flyCard.style.opacity = '0';
          
          // Show freeze strip
          freezeStrip.style.opacity = '1';
          const stackItem1 = document.createElement('div');
          stackItem1.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:2px;';
          const label1 = document.createElement('span');
          label1.textContent = attacker;
          label1.style.cssText = `font-size:10px;font-weight:bold;color:${playerFirst ? '#5eeadc' : '#FF6B6B'};text-transform:uppercase;`;
          stackItem1.appendChild(label1);
          const thumb1 = document.createElement('img');
          thumb1.src = getFreezeAsset(floorShape);
          thumb1.style.cssText = 'height:50px;width:auto;border-radius:4px;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.4));';
          stackItem1.appendChild(thumb1);
          freezeStrip.appendChild(stackItem1);
        }, scenarioStart + 880));
        
        // Defender counters with freeze
        const defenderShape = shapes[Math.floor(Math.random() * shapes.length)];
        tutorialData._timers.freeze.push(setTimeout(() => {
          if (!isSlideActive('freeze')) return;
          
          statusMsg.textContent = `${defender} counters with FREEZE!`;
          
          flyCard.src = getFreezeAsset(defenderShape);
          flyCard.style.left = '38%';
          flyCard.style.top = playerFirst ? '8%' : '92%';
          flyCard.style.transform = 'translate(-50%, -50%) scale(0.7)';
          flyCard.style.opacity = '1';
          
          setTimeout(() => {
            flyCard.style.left = '38%';
            flyCard.style.top = '50%';
            flyCard.style.transform = 'translate(-50%, -50%) scale(1)';
          }, 110);
        }, scenarioStart + 2200));
        
        // Update floor and add to stack
        tutorialData._timers.freeze.push(setTimeout(() => {
          if (!isSlideActive('freeze')) return;
          floorFace.src = getFreezeAsset(defenderShape);
          shapeTracker.src = shapeIcons[defenderShape];
          flyCard.style.opacity = '0';
          
          // Add counter freeze to stack
          const stackItem2 = document.createElement('div');
          stackItem2.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:2px;';
          const label2 = document.createElement('span');
          label2.textContent = defender;
          label2.style.cssText = `font-size:10px;font-weight:bold;color:${playerFirst ? '#FF6B6B' : '#5eeadc'};text-transform:uppercase;`;
          stackItem2.appendChild(label2);
          const thumb2 = document.createElement('img');
          thumb2.src = getFreezeAsset(defenderShape);
          thumb2.style.cssText = 'height:50px;width:auto;border-radius:4px;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.4));';
          stackItem2.appendChild(thumb2);
          freezeStrip.appendChild(stackItem2);
        }, scenarioStart + 3080));
        
        // Original attacker loses turn
        tutorialData._timers.freeze.push(setTimeout(() => {
          if (!isSlideActive('freeze')) return;
          
          statusMsg.textContent = `${attacker} loses turn!`;
          statusMsg.style.textShadow = '0 0 20px rgba(255,100,100,0.8),0 2px 8px rgba(0,0,0,0.9)';
        }, scenarioStart + 3850));
        
        // Loop
        tutorialData._timers.freeze.push(setTimeout(() => {
          if (!isSlideActive('freeze')) return;
          startFreezeAnimationLoop();
        }, scenarioStart + 7150));
        
      } else {
        // ===== SCENARIO C: Unfreeze with Ops =====
        const attacker = playerFirst ? 'P1' : 'P2';
        const defender = playerFirst ? 'P2' : 'P1';
        const useTwoMatching = Math.random() < 0.5;
        
        // Show scenario label (delayed if intro is showing)
        const showScenarioLabel = () => {
          scenarioLabel.textContent = `SCENARIO C: OPS UNFREEZE | Shape: ${floorShape}`;
          scenarioLabel.style.opacity = '1';
        };
        if (showIntro) {
          tutorialData._timers.freeze.push(setTimeout(showScenarioLabel, scenarioStart));
        } else {
          showScenarioLabel();
        }
        
        // Attacker plays freeze
        tutorialData._timers.freeze.push(setTimeout(() => {
          if (!isSlideActive('freeze')) return;
          
          flyCard.src = getFreezeAsset(floorShape);
          flyCard.style.left = '38%';
          flyCard.style.top = playerFirst ? '92%' : '8%';
          flyCard.style.transform = 'translate(-50%, -50%) scale(0.7)';
          flyCard.style.opacity = '1';
          
          statusMsg.textContent = `${attacker} plays FREEZE`;
          statusMsg.style.opacity = '1';
          
          setTimeout(() => {
            flyCard.style.left = '38%';
            flyCard.style.top = '50%';
            flyCard.style.transform = 'translate(-50%, -50%) scale(1)';
          }, 110);
        }, scenarioStart));
        
        // Update floor
        tutorialData._timers.freeze.push(setTimeout(() => {
          if (!isSlideActive('freeze')) return;
          floorFace.src = getFreezeAsset(floorShape);
          flyCard.style.opacity = '0';
        }, scenarioStart + 880));
        
        // Defender plays ops to unfreeze
        tutorialData._timers.freeze.push(setTimeout(() => {
          if (!isSlideActive('freeze')) return;
          
          if (useTwoMatching) {
            statusMsg.textContent = `${defender} plays 2 matching Ops!`;
            
            // Position ops display based on defender (P1 bottom, P2 top)
            const isP1Defender = defender === 'P1';
            opsDisplay.style.cssText = `position:absolute;left:29%;${isP1Defender ? 'bottom:12%' : 'top:12%'};transform:translateX(-50%);display:flex;gap:4px;opacity:0;transition:opacity 0.3s;z-index:20;`;
            
            // Show 2 matching ops
            const matchOp = ['Add', 'Subtract', 'Multiply'][Math.floor(Math.random() * 3)];
            for (let i = 0; i < 2; i++) {
              const opCard = document.createElement('img');
              opCard.src = opAssets[matchOp];
              opCard.style.cssText = `height:80px;width:auto;border-radius:4px;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.4));margin-left:${i > 0 ? '-15px' : '0'};opacity:0;transform:translateY(20px);transition:all 0.3s ease;transition-delay:${i * 0.15}s;`;
              opsDisplay.appendChild(opCard);
            }
          } else {
            statusMsg.textContent = `${defender} plays 3 different Ops!`;
            
            // Position ops display based on defender (P1 bottom, P2 top)
            const isP1Defender = defender === 'P1';
            opsDisplay.style.cssText = `position:absolute;left:29%;${isP1Defender ? 'bottom:12%' : 'top:12%'};transform:translateX(-50%);display:flex;gap:4px;opacity:0;transition:opacity 0.3s;z-index:20;`;
            
            // Show 3 different ops
            const allOps = ['Add', 'Subtract', 'Multiply'];
            allOps.forEach((op, i) => {
              const opCard = document.createElement('img');
              opCard.src = opAssets[op];
              opCard.style.cssText = `height:80px;width:auto;border-radius:4px;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.4));margin-left:${i > 0 ? '-15px' : '0'};opacity:0;transform:translateY(20px);transition:all 0.3s ease;transition-delay:${i * 0.15}s;`;
              opsDisplay.appendChild(opCard);
            });
          }
          
          opsDisplay.style.opacity = '1';
          
          // Animate ops in
          setTimeout(() => {
            opsDisplay.querySelectorAll('img').forEach(card => {
              card.style.opacity = '1';
              card.style.transform = 'translateY(0)';
            });
          }, 55);
        }, scenarioStart + 2200));
        
        // Unfreeze message
        tutorialData._timers.freeze.push(setTimeout(() => {
          if (!isSlideActive('freeze')) return;
          
          statusMsg.textContent = `${defender} UNFROZE! No lost turn`;
          statusMsg.style.textShadow = '0 0 20px rgba(57,255,20,0.8),0 2px 8px rgba(0,0,0,0.9)';
          
          // Clear floor back to number
          floorFace.src = getNumberAsset(floorShape, floorValue);
          
          // Add celebration text near the ops cards
          const isP1Defender = defender === 'P1';
          const celebText = document.createElement('div');
          celebText.className = 'freezeCelebText';
          celebText.textContent = useTwoMatching ? '2 MATCHING!' : '3 DIFFERENT!';
          celebText.style.cssText = `position:absolute;left:29%;${isP1Defender ? 'bottom:5%' : 'top:5%'};transform:translateX(-50%);color:#FFD700;font-size:14px;font-weight:bold;text-shadow:0 0 15px rgba(255,215,0,0.9),0 2px 6px rgba(0,0,0,0.8);letter-spacing:1px;z-index:25;opacity:0;transition:opacity 0.3s;`;
          container.appendChild(celebText);
          setTimeout(() => { celebText.style.opacity = '1'; }, 55);
        }, scenarioStart + 3850));
        
        // Loop
        tutorialData._timers.freeze.push(setTimeout(() => {
          if (!isSlideActive('freeze')) return;
          startFreezeAnimationLoop();
        }, scenarioStart + 7150));
      }
    };
    
    // Cleanup listener
    panel.addEventListener('tutorialSlideExit', clearFreezeTimers, { once: true });
    
    startFreezeAnimationLoop();
    
    return;
  }

  // ===== POWER SLIDE ANIMATION =====
  if (slide.id === 'power') {
    const backSrc = 'Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp';
    const powerAsset = 'Assets/Cards/Globals/Power/ActionCard_Power(4 Count).webp';
    
    // Timer registry for cleanup
    if (!tutorialData._timers.power) tutorialData._timers.power = [];
    const clearPowerTimers = () => {
      tutorialData._timers.power.forEach(t => clearTimeout(t));
      tutorialData._timers.power = [];
    };
    
    // Create container
    const container = document.createElement('div');
    container.className = 'tutTurnFlow3';
    container.setAttribute('aria-hidden', 'true');
    
    // Shape data
    const shapes = ['Circle', 'Square', 'Triangle', 'Star'];
    const shapeIcons = {
      Circle: 'Assets/UI/Icons/Circle Card Icon.webp',
      Square: 'Assets/UI/Icons/Square Card Icon.webp',
      Triangle: 'Assets/UI/Icons/Triangle Icon.webp',
      Star: 'Assets/UI/Icons/Star Card Icon.webp'
    };
    
    // Asset builders
    const getNumberAsset = (shapeName, value) => {
      const s = shapeName.charAt(0).toUpperCase() + shapeName.slice(1).toLowerCase();
      const suffix = value === 0 ? '(1)' : '(2)';
      return `Assets/Cards/Numbers/${s}/${s}_${value}${suffix}.webp`;
    };
    const getActionAsset = (shapeName, type) => {
      const s = shapeName.charAt(0).toUpperCase() + shapeName.slice(1).toLowerCase();
      if (type === 'Freeze') return `Assets/Cards/Numbers/${s}/${s}_Freeze(1).webp`;
      if (type === 'T1') return `Assets/Cards/Numbers/${s}/${s}_T1(1).webp`;
      if (type === 'T2') return `Assets/Cards/Numbers/${s}/${s}_T2(1).webp`;
      return '';
    };
    
    // Status message display (top area like Slide 3) - smaller for player actions
    const statusMsg = document.createElement('div');
    statusMsg.style.cssText = 'position:absolute;top:-1%;left:50%;transform:translateX(-50%);color:rgba(255,255,255,0.95);font-size:clamp(11px,1.6vw,14px);font-weight:800;font-family:Arial Black,sans-serif;letter-spacing:1px;text-shadow:0 0 20px rgba(57,255,20,0.8),0 2px 8px rgba(0,0,0,0.9);z-index:50;text-align:center;opacity:0;transition:opacity 0.3s;white-space:nowrap;';
    container.appendChild(statusMsg);
    
    // Scenario label (top left corner - will move to top for Scenario A)
    const scenarioLabel = document.createElement('div');
    scenarioLabel.style.cssText = 'position:absolute;top:1%;left:1%;color:rgba(255,255,255,0.7);font-size:11px;font-weight:bold;font-family:Arial,sans-serif;letter-spacing:1px;text-shadow:0 1px 3px rgba(0,0,0,0.8);z-index:50;opacity:0;transition:opacity 0.3s;white-space:nowrap;';
    container.appendChild(scenarioLabel);
    
    // Intro showcase (for Scene 1 - big centered Power card)
    const introShowcase = document.createElement('div');
    introShowcase.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:12px;opacity:0;transition:opacity 0.4s;z-index:30;';
    container.appendChild(introShowcase);
    
    // Board elements
    // Deck pile (left side)
    const deck = document.createElement('img');
    deck.src = backSrc;
    deck.alt = '';
    deck.style.cssText = 'position:absolute;left:15%;top:50%;transform:translate(-50%,-50%);height:clamp(100px,20vh,160px);width:auto;z-index:2;filter:drop-shadow(0 14px 18px rgba(0,0,0,0.55));opacity:0;transition:opacity 0.3s;';
    container.appendChild(deck);
    
    // Floor card wrapper
    const floorWrap = document.createElement('div');
    floorWrap.style.cssText = 'position:absolute;left:38%;top:50%;transform:translate(-50%,-50%);z-index:3;opacity:0;transition:opacity 0.3s;';
    const floorFace = document.createElement('img');
    floorFace.style.cssText = 'height:clamp(100px,20vh,160px);width:auto;filter:drop-shadow(0 16px 20px rgba(0,0,0,0.6));border-radius:8px;transition:opacity 0.3s;';
    floorFace.alt = '';
    floorWrap.appendChild(floorFace);
    container.appendChild(floorWrap);
    
    // Shape tracker icon (also used for Power icon)
    const shapeTracker = document.createElement('img');
    shapeTracker.style.cssText = 'position:absolute;left:56%;top:50%;transform:translate(-50%,-50%);height:40px;width:auto;opacity:0;transition:opacity 0.3s;z-index:10;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.5));';
    shapeTracker.alt = '';
    container.appendChild(shapeTracker);
    
    // Power icon (shown when Power is on floor)
    const powerIcon = document.createElement('img');
    powerIcon.src = 'Assets/UI/Globals/Power.webp';
    powerIcon.style.cssText = 'position:absolute;left:56%;top:50%;transform:translate(-50%,-50%);height:40px;width:auto;opacity:0;transition:opacity 0.3s;z-index:10;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.5));';
    powerIcon.alt = '';
    container.appendChild(powerIcon);
    
    // Shape selection row (for Scene 3 - centered)
    const shapeSelectRow = document.createElement('div');
    shapeSelectRow.style.cssText = 'position:absolute;left:50%;top:30%;transform:translate(-50%,-50%);display:flex;gap:16px;opacity:0;transition:opacity 0.3s;z-index:20;';
    container.appendChild(shapeSelectRow);
    
    // Flying card
    const flyCard = document.createElement('img');
    flyCard.style.cssText = 'position:absolute;height:clamp(100px,20vh,160px);width:auto;opacity:0;z-index:25;filter:drop-shadow(0 12px 16px rgba(0,0,0,0.5));transition:all 0.7s cubic-bezier(0.25,0.8,0.25,1);border-radius:6px;';
    flyCard.alt = '';
    container.appendChild(flyCard);
    
    // 8-card hand fan (start with 7, expand to 8)
    const handFan = document.createElement('div');
    handFan.className = 'tutHandFan7Ops';
    handFan.style.opacity = '0';
    handFan.style.transition = 'opacity 0.5s';
    for (let i = 1; i <= 8; i++) {
      const card = document.createElement('img');
      card.className = `tutHand7Ops c${Math.min(i, 7)}`; // Use positions 1-7, 8th will be inserted
      card.src = '';
      card.alt = '';
      card.style.transition = 'transform 0.5s cubic-bezier(0.25,0.8,0.25,1), opacity 0.3s';
      if (i === 8) {
        card.style.opacity = '0'; // 8th card hidden initially
      }
      handFan.appendChild(card);
    }
    container.appendChild(handFan);
    
    // X badge overlay (for Scene 4 - on hand)
    const xBadge = document.createElement('div');
    xBadge.style.cssText = 'position:absolute;left:50%;top:85%;transform:translate(-50%,-50%);font-size:48px;font-weight:bold;color:#FF4444;text-shadow:0 0 10px rgba(255,0,0,0.8),0 2px 6px rgba(0,0,0,0.8);opacity:0;transition:opacity 0.3s;z-index:30;';
    xBadge.textContent = '✕';
    container.appendChild(xBadge);
    
    // X badge on deck (for Scene 4)
    const xBadgeDeck = document.createElement('div');
    xBadgeDeck.style.cssText = 'position:absolute;left:15%;top:50%;transform:translate(-50%,-50%);font-size:48px;font-weight:bold;color:#FF4444;text-shadow:0 0 10px rgba(255,0,0,0.8),0 2px 6px rgba(0,0,0,0.8);opacity:0;transition:opacity 0.3s;z-index:30;';
    xBadgeDeck.textContent = '✕';
    container.appendChild(xBadgeDeck);
    
    // Tilted Power card near deck (for Scene 4) - with X badge on it
    const tiltedPowerWrap = document.createElement('div');
    tiltedPowerWrap.style.cssText = 'position:absolute;left:22%;top:55%;transform:translate(-50%,-50%) rotate(15deg);opacity:0;transition:opacity 0.3s;z-index:15;';
    
    const tiltedPower = document.createElement('img');
    tiltedPower.src = powerAsset;
    tiltedPower.style.cssText = 'height:clamp(110px,22vh,180px);width:auto;border-radius:6px;filter:drop-shadow(0 10px 16px rgba(0,0,0,0.6));';
    tiltedPower.alt = '';
    tiltedPowerWrap.appendChild(tiltedPower);
    
    // X badge on the tilted Power card
    const xBadgePower = document.createElement('div');
    xBadgePower.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:72px;font-weight:bold;color:#FF2222;text-shadow:0 0 20px rgba(255,0,0,1),0 0 40px rgba(255,0,0,0.8),0 4px 8px rgba(0,0,0,0.9);z-index:5;';
    xBadgePower.textContent = '✕';
    tiltedPowerWrap.appendChild(xBadgePower);
    
    container.appendChild(tiltedPowerWrap);
    
    panel.appendChild(container);
    
    // Hand card pool for variety
    const handPool = [
      ...TUTORIAL_CARD_POOLS.circleNumbers.slice(0, 2),
      ...TUTORIAL_CARD_POOLS.squareNumbers.slice(0, 2),
      ...TUTORIAL_CARD_POOLS.triangleNumbers.slice(0, 2),
      ...TUTORIAL_CARD_POOLS.starNumbers.slice(0, 1),
      'Assets/Cards/Ops/Add/OperationCard_Add (4 Count).webp',
      'Assets/Cards/Ops/Multiply/OperationCard_Multiply (4 Count).webp'
    ];
    
    const startPowerAnimationLoop = () => {
      if (!isSlideActive('power')) return;
      clearPowerTimers();
      
      // Reset all visuals
      statusMsg.style.opacity = '0';
      statusMsg.textContent = '';
      statusMsg.style.top = '-1%'; // Reset to intro position
      scenarioLabel.style.opacity = '0';
      scenarioLabel.textContent = '';
      introShowcase.innerHTML = '';
      introShowcase.style.opacity = '0';
      deck.style.opacity = '0';
      deck.style.filter = 'drop-shadow(0 14px 18px rgba(0,0,0,0.55))'; // Reset filter
      floorWrap.style.opacity = '0';
      floorFace.style.opacity = '1';
      shapeTracker.style.opacity = '0';
      powerIcon.style.opacity = '0';
      shapeSelectRow.innerHTML = '';
      shapeSelectRow.style.opacity = '0';
      flyCard.style.opacity = '0';
      handFan.style.opacity = '0';
      xBadge.style.opacity = '0';
      xBadgeDeck.style.opacity = '0';
      tiltedPowerWrap.style.opacity = '0';
      
      // Reset hand cards
      const handImgs = handFan.querySelectorAll('img');
      handImgs.forEach((img, idx) => {
        img.style.filter = '';
        img.style.opacity = idx < 7 ? '1' : '0'; // 8th card hidden
        img.style.transform = '';
      });
      
      // Generate random state for this loop
      const floorShape = shapes[Math.floor(Math.random() * shapes.length)];
      const floorValue = Math.floor(Math.random() * 10);
      const newShape = shapes.filter(s => s !== floorShape)[Math.floor(Math.random() * 3)];
      const actionTypes = ['Freeze', 'T1', 'T2'];
      const actionType = actionTypes[Math.floor(Math.random() * 3)];
      const actionShape = shapes[Math.floor(Math.random() * shapes.length)];
      
      // Populate hand with random cards (7 cards initially, Power will be added as 8th)
      const shuffledHand = pickRandomUnique(handPool, 7);
      handImgs.forEach((img, idx) => {
        if (idx < 7) {
          img.src = shuffledHand[idx] || backSrc;
        } else {
          img.src = powerAsset; // 8th card is Power
        }
      });
      
      // ===== SCENE 1: Intro card (0.0s to 2.0s) =====
      const introCard = document.createElement('img');
      introCard.src = powerAsset;
      introCard.style.cssText = 'height:clamp(210px,46vh,358px);width:auto;border-radius:6px;filter:drop-shadow(0 8px 12px rgba(0,0,0,0.5));animation:tutTakeWobble 2s ease-in-out infinite;';
      introShowcase.appendChild(introCard);
      
      introShowcase.style.opacity = '1';
      statusMsg.textContent = 'THE POWER TO CHANGE THE GAME';
      statusMsg.style.opacity = '1';
      
      // ===== SCENE 2: Power flies in as opening floor card (2.0s) =====
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        // Fade out intro
        introShowcase.style.opacity = '0';
        
        // Show scenario label at TOP
        scenarioLabel.textContent = 'SCENARIO A: OPENING FLOOR GRAB';
        scenarioLabel.style.opacity = '1';
        
        // Show board - floor hidden initially
        deck.style.opacity = '1';
        floorWrap.style.opacity = '1';
        floorFace.style.opacity = '0'; // Floor hidden
        shapeTracker.style.opacity = '0';
        
        // Show hand
        handFan.style.opacity = '1';
        
        statusMsg.textContent = 'POWER IS THE OPENING FLOOR';
        statusMsg.style.top = '6%'; // Move down 7% from intro position
        
        // Animate Power flying from deck to floor with force
        flyCard.src = powerAsset;
        flyCard.style.left = '15%';
        flyCard.style.top = '50%';
        flyCard.style.transform = 'translate(-50%, -50%) scale(0.8) rotate(-5deg)';
        flyCard.style.opacity = '1';
        
        setTimeout(() => {
          if (!isSlideActive('power')) return;
          flyCard.style.left = '38%';
          flyCard.style.top = '50%';
          flyCard.style.transform = 'translate(-50%, -50%) scale(1.05) rotate(0deg)';
        }, 100);
      }, 2000));
      
      // At 3.0s: Power lands, reveal floor card
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        flyCard.style.transform = 'translate(-50%, -50%) scale(1) rotate(0deg)';
        
        setTimeout(() => {
          if (!isSlideActive('power')) return;
          flyCard.style.opacity = '0';
          floorFace.src = powerAsset;
          floorFace.style.opacity = '1';
          powerIcon.style.opacity = '1'; // Show Power icon
        }, 300);
      }, 3000));
      
      // At 6.5s: Player 1 grabs it (+1s from before)
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        statusMsg.textContent = 'P1 GRABS IT (LOSES TURN)';
        powerIcon.style.opacity = '0';
        
        // Animate Power flying from floor to hand fan
        flyCard.src = powerAsset;
        flyCard.style.left = '38%';
        flyCard.style.top = '50%';
        flyCard.style.transform = 'translate(-50%, -50%) scale(1)';
        flyCard.style.opacity = '1';
        floorFace.style.opacity = '0.3';
        
        setTimeout(() => {
          if (!isSlideActive('power')) return;
          // Fly to hand fan center position (c4 position in fan)
          flyCard.style.left = '50%';
          flyCard.style.top = '82%';
          flyCard.style.transform = 'translate(-50%, -50%) scale(0.55) rotate(0deg)';
        }, 150);
      }, 6500));
      
      // At 7.5s: Hand expands to 8 cards with Power in middle (+1s)
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        flyCard.style.opacity = '0';
        floorFace.style.opacity = '0';
        
        // Expand hand: shift existing cards outward, insert Power in center
        // Left cards shift more left, right cards shift more right
        handImgs[0].style.transform = 'translate(calc(-50% + -140px), calc(-50% + 10px)) rotate(-21deg)'; // c1 -> further left
        handImgs[1].style.transform = 'translate(calc(-50% + -95px), calc(-50% + 5px)) rotate(-14deg)';  // c2 -> shift left
        handImgs[2].style.transform = 'translate(calc(-50% + -50px), calc(-50% + 2px)) rotate(-7deg)';   // c3 -> shift left
        handImgs[3].style.transform = 'translate(calc(-50% + -15px), calc(-50% + 0px)) rotate(-3deg)';   // c4 -> slight left
        // Power card (8th) takes center position
        handImgs[7].style.opacity = '1';
        handImgs[7].style.transform = 'translate(calc(-50% + 0px), calc(-50% + 0px)) rotate(0deg)';
        handImgs[7].style.zIndex = '5';
        // Right side shifts right
        handImgs[4].style.transform = 'translate(calc(-50% + 15px), calc(-50% + 0px)) rotate(3deg)';    // c5 -> slight right
        handImgs[5].style.transform = 'translate(calc(-50% + 50px), calc(-50% + 2px)) rotate(7deg)';    // c6 -> shift right
        handImgs[6].style.transform = 'translate(calc(-50% + 95px), calc(-50% + 5px)) rotate(14deg)';   // c7 -> shift right
        
        statusMsg.textContent = 'NEW FLOOR IS DRAWN';
      }, 7500));
      
      // At 10.16s: P2 plays after
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        floorFace.src = getNumberAsset(floorShape, floorValue);
        floorFace.style.opacity = '1';
        shapeTracker.src = shapeIcons[floorShape];
        shapeTracker.style.opacity = '1';
        
        statusMsg.textContent = 'P2 PLAYS AFTER';
      }, 10160));
      
      // At 11.5s: Transition screen for Scenario B
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        // Hide game elements, show big scenario text
        deck.style.opacity = '0';
        floorWrap.style.opacity = '0';
        shapeTracker.style.opacity = '0';
        handFan.style.opacity = '0';
        scenarioLabel.style.opacity = '0';
        
        statusMsg.textContent = 'SCENARIO B';
        statusMsg.style.fontSize = 'clamp(20px,4vw,32px)';
      }, 11500));
      
      // At 12.5s: Resume Scenario B
      // ===== SCENE 3: Player 2 plays Power → chooses shape =====
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        // Reset font size
        statusMsg.style.fontSize = '';
        
        // Show game elements again
        deck.style.opacity = '1';
        floorWrap.style.opacity = '1';
        floorFace.style.opacity = '1';
        shapeTracker.style.opacity = '1';
        handFan.style.opacity = '1';
        
        // Update scenario label
        scenarioLabel.textContent = 'SCENARIO B: PLAY POWER TO CHANGE SHAPE';
        
        // Hide 8th card and reset all card transforms back to original fan
        handImgs[7].style.opacity = '0';
        handImgs.forEach((img, idx) => {
          if (idx < 7) img.style.transform = '';
        });
        
        statusMsg.textContent = 'P2 PLAYS POWER';
        
        // Animate Power from top (opponent) to floor
        flyCard.src = powerAsset;
        flyCard.style.left = '38%';
        flyCard.style.top = '5%';
        flyCard.style.transform = 'translate(-50%, -50%) scale(0.7)';
        flyCard.style.opacity = '1';
        
        setTimeout(() => {
          if (!isSlideActive('power')) return;
          flyCard.style.left = '38%';
          flyCard.style.top = '50%';
          flyCard.style.transform = 'translate(-50%, -50%) scale(1)';
        }, 150);
      }, 12500));
      
      // At 14.5s: Power becomes floor
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        flyCard.style.opacity = '0';
        floorFace.src = powerAsset;
        shapeTracker.style.opacity = '0';
        powerIcon.style.opacity = '1'; // Show Power icon
        
        statusMsg.textContent = 'POWER IS NOW FLOOR';
      }, 15000));
      
      // At 16.5s: Show shape selection - all start opaque, will pulse
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        statusMsg.textContent = 'CHOOSE A NEW SHAPE';
        
        // Show 4 shape icons - all start opaque
        shapeSelectRow.innerHTML = '';
        shapes.forEach((shape, idx) => {
          const icon = document.createElement('img');
          icon.src = shapeIcons[shape];
          icon.style.cssText = 'height:50px;width:auto;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.5));opacity:1;transition:all 0.4s;border-radius:4px;';
          icon.dataset.shape = shape;
          shapeSelectRow.appendChild(icon);
        });
        shapeSelectRow.style.opacity = '1';
      }, 16500));
      
      // At 17s: Start pulsing animation - shapes go translucent as if deciding
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        const icons = shapeSelectRow.querySelectorAll('img');
        icons.forEach(icon => {
          icon.style.opacity = '0.4';
        });
      }, 17000));
      
      // At 17.5s: Pulse back to opaque
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        const icons = shapeSelectRow.querySelectorAll('img');
        icons.forEach(icon => {
          icon.style.opacity = '1';
        });
      }, 17500));
      
      // At 18s: Pulse to translucent again
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        const icons = shapeSelectRow.querySelectorAll('img');
        icons.forEach(icon => {
          icon.style.opacity = '0.4';
        });
      }, 18000));
      
      // At 18.5s: Final selection - highlight chosen shape
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        const icons = shapeSelectRow.querySelectorAll('img');
        icons.forEach(icon => {
          if (icon.dataset.shape === newShape) {
            icon.style.opacity = '1';
            icon.style.transform = 'scale(1.4)';
            icon.style.filter = 'drop-shadow(0 0 15px rgba(57,255,20,0.9)) drop-shadow(0 2px 4px rgba(0,0,0,0.5))';
          } else {
            icon.style.opacity = '0.3';
          }
        });
      }, 18500));
      
      // At 19.5s: Floor updates to new shape (+1s longer)
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        shapeSelectRow.style.opacity = '0';
        powerIcon.style.opacity = '0';
        floorFace.src = getNumberAsset(newShape, floorValue);
        shapeTracker.src = shapeIcons[newShape];
        shapeTracker.style.opacity = '1';
        
        statusMsg.textContent = `SHAPE CHANGED TO ${newShape.toUpperCase()}`;
      }, 19500));
      
      // At 21s: Transition screen for Scenario C (+1s shifted)
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        // Hide game elements, show big scenario text
        deck.style.opacity = '0';
        floorWrap.style.opacity = '0';
        shapeTracker.style.opacity = '0';
        powerIcon.style.opacity = '0';
        handFan.style.opacity = '0';
        scenarioLabel.style.opacity = '0';
        shapeSelectRow.style.opacity = '0';
        
        statusMsg.textContent = 'SCENARIO C';
        statusMsg.style.fontSize = 'clamp(20px,4vw,32px)';
      }, 21000));
      
      // At 22s: Resume Scenario C (+1s shifted)
      // ===== SCENE 4: Power cannot be used on action cards =====
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        // Reset font size
        statusMsg.style.fontSize = '';
        
        // Show game elements again
        deck.style.opacity = '1';
        floorWrap.style.opacity = '1';
        floorFace.style.opacity = '1';
        handFan.style.opacity = '1';
        
        // Update scenario label
        scenarioLabel.textContent = 'SCENARIO C: CANNOT USE ON ACTION CARDS';
        
        // Show action card as floor
        floorFace.src = getActionAsset(actionShape, actionType);
        shapeTracker.src = shapeIcons[actionShape];
        shapeTracker.style.opacity = '1';
        
        statusMsg.textContent = "POWER CAN'T BE USED ON ACTION CARDS";
        statusMsg.style.fontSize = 'clamp(9px,1.4vw,12px)'; // Smaller to fit
        
        // Show tilted Power card near deck with X
        tiltedPowerWrap.style.opacity = '1';
        
        // Dim deck
        deck.style.filter = 'grayscale(50%) brightness(0.7) drop-shadow(0 14px 18px rgba(0,0,0,0.55))';
        
        // Show X on deck area
        xBadgeDeck.style.opacity = '1';
        
        // Find the Power card in hand and dim it
        handImgs.forEach(img => {
          if (img.src.includes('Power')) {
            img.style.filter = 'grayscale(80%) brightness(0.5)';
          }
        });
        
        // Show X badge on hand
        xBadge.style.opacity = '1';
      }, 22000));
      
      // At 23.5s: Change floor to second action card type
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        // Cycle to next action type: Freeze -> T1 -> T2 -> Freeze
        const actionTypes = ['Freeze', 'T1', 'T2'];
        const nextType1 = actionTypes[(actionTypes.indexOf(actionType) + 1) % 3];
        floorFace.src = getActionAsset(actionShape, nextType1);
      }, 23500));
      
      // At 25s: Change floor to third action card type
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        // Cycle to next action type again
        const actionTypes = ['Freeze', 'T1', 'T2'];
        const nextType2 = actionTypes[(actionTypes.indexOf(actionType) + 2) % 3];
        floorFace.src = getActionAsset(actionShape, nextType2);
      }, 25000));
      
      // At 26.5s: Cycle back to original or another
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        // Back to original
        floorFace.src = getActionAsset(actionShape, actionType);
      }, 26500));
      
      // At 32s: Transition screen for Scenario A (loop restart, +4s extended)
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        // Hide game elements, show big scenario text
        deck.style.opacity = '0';
        floorWrap.style.opacity = '0';
        shapeTracker.style.opacity = '0';
        powerIcon.style.opacity = '0';
        handFan.style.opacity = '0';
        xBadge.style.opacity = '0';
        xBadgeDeck.style.opacity = '0';
        tiltedPowerWrap.style.opacity = '0';
        scenarioLabel.style.opacity = '0';
        
        statusMsg.textContent = 'SCENARIO A';
        statusMsg.style.fontSize = 'clamp(20px,4vw,32px)';
      }, 32000));
      
      // ===== RESET: Fade out and restart (33.0s) =====
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        
        // Fade status message
        statusMsg.style.opacity = '0';
        statusMsg.style.fontSize = '';
      }, 33000));
      
      // Restart loop at 33.5s
      tutorialData._timers.power.push(setTimeout(() => {
        if (!isSlideActive('power')) return;
        startPowerAnimationLoop();
      }, 33500));
    };
    
    // Cleanup listener
    panel.addEventListener('tutorialSlideExit', clearPowerTimers, { once: true });
    
    startPowerAnimationLoop();
    
    return;
  }

  // ===== SWAP SLIDE ANIMATION =====
  if (slide.exampleVisuals?.[0]?.type === 'swapLoop') {
    const backSrc = slide.exampleVisuals[0].backSrc;
    const swapAsset = 'Assets/Cards/Globals/Swap/ActionCard_Swap(4 Count).webp';
    
    // Timer registry for cleanup
    if (!tutorialData._timers.swap) tutorialData._timers.swap = [];
    const clearSwapTimers = () => {
      tutorialData._timers.swap.forEach(t => clearTimeout(t));
      tutorialData._timers.swap = [];
    };
    
    // Create container
    const container = document.createElement('div');
    container.className = 'tutTurnFlow3';
    container.setAttribute('aria-hidden', 'true');
    
    // Shape data
    const shapes = ['Circle', 'Square', 'Triangle', 'Star'];
    const shapeIcons = {
      Circle: 'Assets/UI/Icons/Circle Card Icon.webp',
      Square: 'Assets/UI/Icons/Square Card Icon.webp',
      Triangle: 'Assets/UI/Icons/Triangle Icon.webp',
      Star: 'Assets/UI/Icons/Star Card Icon.webp'
    };
    
    // Asset builders
    const getNumberAsset = (shapeName, value) => {
      const s = shapeName.charAt(0).toUpperCase() + shapeName.slice(1).toLowerCase();
      const suffix = value === 0 ? '(1)' : '(2)';
      return `Assets/Cards/Numbers/${s}/${s}_${value}${suffix}.webp`;
    };
    const getActionAsset = (shapeName, type) => {
      const s = shapeName.charAt(0).toUpperCase() + shapeName.slice(1).toLowerCase();
      if (type === 'Freeze') return `Assets/Cards/Numbers/${s}/${s}_Freeze(1).webp`;
      if (type === 'T1') return `Assets/Cards/Numbers/${s}/${s}_T1(1).webp`;
      if (type === 'T2') return `Assets/Cards/Numbers/${s}/${s}_T2(1).webp`;
      return '';
    };
    
    // Card pools for hand variety
    const handPool = [
      ...TUTORIAL_CARD_POOLS.circleNumbers.slice(0, 2),
      ...TUTORIAL_CARD_POOLS.squareNumbers.slice(0, 2),
      ...TUTORIAL_CARD_POOLS.triangleNumbers.slice(0, 2),
      ...TUTORIAL_CARD_POOLS.starNumbers.slice(0, 1),
      'Assets/Cards/Ops/Add/OperationCard_Add (4 Count).webp',
      'Assets/Cards/Ops/Multiply/OperationCard_Multiply (4 Count).webp'
    ];
    
    // Status message display (top area)
    const statusMsg = document.createElement('div');
    statusMsg.style.cssText = 'position:absolute;top:-1%;left:50%;transform:translateX(-50%);color:rgba(255,255,255,0.95);font-size:clamp(11px,1.6vw,14px);font-weight:800;font-family:Arial Black,sans-serif;letter-spacing:1px;text-shadow:0 0 20px rgba(57,255,20,0.8),0 2px 8px rgba(0,0,0,0.9);z-index:50;text-align:center;opacity:0;transition:opacity 0.3s;white-space:nowrap;';
    container.appendChild(statusMsg);
    
    // Scenario label (top left corner)
    const scenarioLabel = document.createElement('div');
    scenarioLabel.style.cssText = 'position:absolute;top:1%;left:1%;color:rgba(255,255,255,0.7);font-size:11px;font-weight:bold;font-family:Arial,sans-serif;letter-spacing:1px;text-shadow:0 1px 3px rgba(0,0,0,0.8);z-index:50;opacity:0;transition:opacity 0.3s;white-space:nowrap;';
    container.appendChild(scenarioLabel);
    
    // Interstitial showcase (for break screens between scenarios)
    const introShowcase = document.createElement('div');
    introShowcase.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:12px;opacity:0;transition:opacity 0.4s;z-index:30;';
    container.appendChild(introShowcase);
    
    // Board elements - Deck pile (left side)
    const deck = document.createElement('img');
    deck.src = backSrc;
    deck.alt = '';
    deck.style.cssText = 'position:absolute;left:15%;top:50%;transform:translate(-50%,-50%);height:clamp(100px,20vh,160px);width:auto;z-index:2;filter:drop-shadow(0 14px 18px rgba(0,0,0,0.55));opacity:0;transition:opacity 0.3s;';
    container.appendChild(deck);
    
    // Floor card wrapper
    const floorWrap = document.createElement('div');
    floorWrap.style.cssText = 'position:absolute;left:38%;top:50%;transform:translate(-50%,-50%);z-index:3;opacity:0;transition:opacity 0.3s;';
    const floorFace = document.createElement('img');
    floorFace.style.cssText = 'height:clamp(100px,20vh,160px);width:auto;filter:drop-shadow(0 16px 20px rgba(0,0,0,0.6));border-radius:8px;transition:opacity 0.3s;';
    floorFace.alt = '';
    floorWrap.appendChild(floorFace);
    container.appendChild(floorWrap);
    
    // Shape tracker icon
    const shapeTracker = document.createElement('img');
    shapeTracker.style.cssText = 'position:absolute;left:56%;top:50%;transform:translate(-50%,-50%);height:40px;width:auto;opacity:0;transition:opacity 0.3s;z-index:10;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.5));';
    shapeTracker.alt = '';
    container.appendChild(shapeTracker);
    
    // Swap icon (like Power icon, shows when swap is on floor)
    const swapIcon = document.createElement('img');
    swapIcon.src = 'Assets/UI/Globals/Swap Icon.webp';
    swapIcon.style.cssText = 'position:absolute;left:56%;top:50%;transform:translate(-50%,-50%);height:40px;width:auto;opacity:0;transition:opacity 0.3s;z-index:10;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.5));';
    swapIcon.alt = '';
    container.appendChild(swapIcon);
    
    // Direction indicator (for Swap Reverse) - curved arrow image
    const directionIndicator = document.createElement('img');
    directionIndicator.src = 'Assets/UI/Playicons/Swapreverse.webp';
    directionIndicator.style.cssText = 'position:absolute;left:79%;top:50%;transform:translate(-50%,-50%);height:80px;width:auto;opacity:0;transition:all 0.4s;z-index:15;filter:drop-shadow(0 4px 8px rgba(0,0,0,0.6));';
    container.appendChild(directionIndicator);
    
    // Flying card
    const flyCard = document.createElement('img');
    flyCard.style.cssText = 'position:absolute;height:clamp(100px,20vh,160px);width:auto;opacity:0;z-index:25;filter:drop-shadow(0 12px 16px rgba(0,0,0,0.5));transition:all 0.6s cubic-bezier(0.25,0.8,0.25,1);border-radius:6px;';
    flyCard.alt = '';
    container.appendChild(flyCard);
    
    // 8-card hand fan (player - bottom) - 7 visible initially, 8th added when Swap grabbed
    const handFan = document.createElement('div');
    handFan.className = 'tutHandFan7Ops';
    handFan.style.opacity = '0';
    handFan.style.transition = 'opacity 0.5s';
    for (let i = 1; i <= 8; i++) {
      const card = document.createElement('img');
      card.className = `tutHand7Ops c${i <= 7 ? i : 4}`; // 8th card uses c4 position (center)
      card.src = '';
      card.alt = '';
      card.style.transition = 'transform 0.5s, opacity 0.3s, filter 0.3s';
      if (i === 8) card.style.opacity = '0'; // 8th card hidden initially
      handFan.appendChild(card);
    }
    container.appendChild(handFan);
    
    // Opponent hand area (top - for Swap Hand scene)
    const opponentArea = document.createElement('div');
    opponentArea.style.cssText = 'position:absolute;left:65%;top:6%;transform:translateX(-50%);display:flex;align-items:center;opacity:0;transition:opacity 0.4s;z-index:2;';
    container.appendChild(opponentArea);
    
    // P2 label (near opponent hands at top)
    const p2Label = document.createElement('div');
    p2Label.style.cssText = 'position:absolute;left:85%;top:8%;transform:translateX(-50%);font-size:clamp(9px,1.5vw,14px);font-weight:bold;color:rgba(255,255,255,0.8);text-shadow:0 2px 4px rgba(0,0,0,0.6);opacity:0;transition:opacity 0.4s;z-index:15;';
    p2Label.textContent = 'P2';
    container.appendChild(p2Label);
    
    // X badge overlay (for blocked scenario)
    const xBadge = document.createElement('div');
    xBadge.style.cssText = 'position:absolute;left:50%;top:85%;transform:translate(-50%,-50%);font-size:48px;font-weight:bold;color:#FF4444;text-shadow:0 0 10px rgba(255,0,0,0.8),0 2px 6px rgba(0,0,0,0.8);opacity:0;transition:opacity 0.3s;z-index:30;';
    xBadge.textContent = '✕';
    container.appendChild(xBadge);
    
    // Tilted Swap card near deck (for Scene 5 blocked) - with X badge on it
    const tiltedSwapWrap = document.createElement('div');
    tiltedSwapWrap.style.cssText = 'position:absolute;left:22%;top:55%;transform:translate(-50%,-50%) rotate(15deg);opacity:0;transition:opacity 0.3s;z-index:15;';
    
    const tiltedSwap = document.createElement('img');
    tiltedSwap.src = swapAsset;
    tiltedSwap.style.cssText = 'height:clamp(110px,22vh,180px);width:auto;border-radius:6px;filter:drop-shadow(0 10px 16px rgba(0,0,0,0.6));';
    tiltedSwap.alt = '';
    tiltedSwapWrap.appendChild(tiltedSwap);
    
    // X badge on the tilted Swap card
    const xBadgeSwap = document.createElement('div');
    xBadgeSwap.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:72px;font-weight:bold;color:#FF2222;text-shadow:0 0 20px rgba(255,0,0,1),0 0 40px rgba(255,0,0,0.8),0 4px 8px rgba(0,0,0,0.9);z-index:5;';
    xBadgeSwap.textContent = '✕';
    tiltedSwapWrap.appendChild(xBadgeSwap);
    
    container.appendChild(tiltedSwapWrap);
    
    // X badge on deck area (for Scene 5)
    const xBadgeDeck = document.createElement('div');
    xBadgeDeck.style.cssText = 'position:absolute;left:15%;top:50%;transform:translate(-50%,-50%);font-size:48px;font-weight:bold;color:#FF4444;text-shadow:0 0 10px rgba(255,0,0,0.8),0 2px 6px rgba(0,0,0,0.8);opacity:0;transition:opacity 0.3s;z-index:30;';
    xBadgeDeck.textContent = '✕';
    container.appendChild(xBadgeDeck);
    
    panel.appendChild(container);
    
    // Helper to pick random unique cards
    const pickRandomUnique = (arr, count) => {
      const shuffled = [...arr].sort(() => Math.random() - 0.5);
      return shuffled.slice(0, count);
    };
    
    // Main animation loop
    const startSwapAnimationLoop = () => {
      if (!isSlideActive('swap_reverse')) return;
      clearSwapTimers();
      
      // Reset all visuals
      statusMsg.style.opacity = '0';
      statusMsg.textContent = '';
      statusMsg.style.top = '-1%';
      scenarioLabel.style.opacity = '0';
      scenarioLabel.textContent = '';
      introShowcase.innerHTML = '';
      introShowcase.style.opacity = '0';
      deck.style.opacity = '0';
      floorWrap.style.opacity = '0';
      floorFace.style.opacity = '1';
      shapeTracker.style.opacity = '0';
      swapIcon.style.opacity = '0';
      directionIndicator.style.opacity = '0';
      directionIndicator.style.transform = 'translate(-50%,-50%)';
      flyCard.style.opacity = '0';
      handFan.style.opacity = '0';
      opponentArea.style.opacity = '0';
      opponentArea.innerHTML = '';
      xBadge.style.opacity = '0';
      p2Label.style.opacity = '0';
      tiltedSwapWrap.style.opacity = '0';
      xBadgeDeck.style.opacity = '0';
      deck.style.filter = '';
      
      // Reset hand cards
      const handImgs = handFan.querySelectorAll('img');
      handImgs.forEach(img => {
        img.style.filter = '';
        img.style.opacity = '1';
        img.style.transform = '';
      });
      
      // Generate random states for scenarios
      const floorShape1 = shapes[Math.floor(Math.random() * shapes.length)];
      const floorValue1 = Math.floor(Math.random() * 10);
      const floorShape2 = shapes[Math.floor(Math.random() * shapes.length)];
      const floorValue2 = Math.floor(Math.random() * 10);
      const floorShape3 = shapes[Math.floor(Math.random() * shapes.length)];
      const floorValue3 = Math.floor(Math.random() * 10);
      const floorShape4 = shapes[Math.floor(Math.random() * shapes.length)];
      const floorValue4 = Math.floor(Math.random() * 10);
      const actionTypes = ['Freeze', 'T1', 'T2'];
      const actionType5 = actionTypes[Math.floor(Math.random() * 3)];
      const actionShape5 = shapes[Math.floor(Math.random() * shapes.length)];
      
      let currentTime = 0;
      
      // ==================== SCENE 1: OPENING SWAP ====================
      // Interstitial (0.0s - 0.9s)
      const intro1Card = document.createElement('img');
      intro1Card.src = swapAsset;
      intro1Card.style.cssText = 'height:clamp(210px,46vh,358px);width:auto;border-radius:6px;filter:drop-shadow(0 8px 12px rgba(0,0,0,0.5));animation:tutTakeWobble 2s ease-in-out infinite;';
      introShowcase.appendChild(intro1Card);
      introShowcase.style.opacity = '1';
      statusMsg.textContent = 'OPENING SWAP';
      statusMsg.style.opacity = '1';
      
      currentTime = 3335;
      
      // Scene 1 action (0.9s - 4.9s)
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        introShowcase.style.opacity = '0';
        statusMsg.style.top = '6%';
        
        // Show board
        deck.style.opacity = '1';
        floorWrap.style.opacity = '1';
        floorFace.src = swapAsset;
        handFan.style.opacity = '1';
        
        // Populate hand (7 cards visible, 8th is Swap hidden)
        const shuffledHand = pickRandomUnique(handPool, 7);
        handImgs.forEach((img, idx) => {
          if (idx < 7) {
            img.src = shuffledHand[idx] || backSrc;
            img.style.opacity = '1';
            img.style.transform = '';
          } else {
            img.src = swapAsset; // 8th card is Swap
            img.style.opacity = '0';
          }
        });
        
        scenarioLabel.textContent = 'SCENE 1: OPENING FLOOR GRAB';
        scenarioLabel.style.opacity = '1';
        statusMsg.textContent = 'OPENING FLOOR = SWAP';
      }, currentTime));
      
      currentTime += 1863;
      
      // Grab action
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        statusMsg.textContent = 'GRAB IT (LOSE TURN)';
        
        // Animate Swap flying from floor to hand
        flyCard.src = swapAsset;
        flyCard.style.left = '38%';
        flyCard.style.top = '50%';
        flyCard.style.transform = 'translate(-50%, -50%) scale(1)';
        flyCard.style.opacity = '1';
        floorFace.style.opacity = '0.3';
        
        setTimeout(() => {
          if (!isSlideActive('swap_reverse')) return;
          flyCard.style.left = '50%';
          flyCard.style.top = '82%';
          flyCard.style.transform = 'translate(-50%, -50%) scale(0.55) rotate(0deg)';
        }, 150);
      }, currentTime));
      
      currentTime += 1553;
      
      // Swap lands in hand - expand to 8 cards
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        flyCard.style.opacity = '0';
        floorFace.style.opacity = '0';
        
        // Expand hand: shift existing cards outward, insert Swap in center (like Power slide)
        handImgs[0].style.transform = 'translate(calc(-50% + -140px), calc(-50% + 10px)) rotate(-21deg)';
        handImgs[1].style.transform = 'translate(calc(-50% + -95px), calc(-50% + 5px)) rotate(-14deg)';
        handImgs[2].style.transform = 'translate(calc(-50% + -50px), calc(-50% + 2px)) rotate(-7deg)';
        handImgs[3].style.transform = 'translate(calc(-50% + -15px), calc(-50% + 0px)) rotate(-3deg)';
        // Swap card (8th) takes center position
        handImgs[7].style.opacity = '1';
        handImgs[7].style.transform = 'translate(calc(-50% + 0px), calc(-50% + 0px)) rotate(0deg)';
        handImgs[7].style.zIndex = '5';
        // Right side shifts right
        handImgs[4].style.transform = 'translate(calc(-50% + 15px), calc(-50% + 0px)) rotate(3deg)';
        handImgs[5].style.transform = 'translate(calc(-50% + 50px), calc(-50% + 2px)) rotate(7deg)';
        handImgs[6].style.transform = 'translate(calc(-50% + 95px), calc(-50% + 5px)) rotate(14deg)';
        
        statusMsg.textContent = 'NEW FLOOR IS DRAWN';
      }, currentTime));
      
      currentTime += 1000;
      
      // New floor drawn
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        floorFace.src = getNumberAsset(floorShape1, floorValue1);
        floorFace.style.opacity = '1';
        shapeTracker.src = shapeIcons[floorShape1];
        shapeTracker.style.opacity = '1';
        statusMsg.textContent = 'NEXT PLAYER GOES';
      }, currentTime));
      
      currentTime += 1795;
      
      // ==================== SCENE 2: TRADE SWAP ====================
      // Interstitial
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        
        // Hide board
        deck.style.opacity = '0';
        floorWrap.style.opacity = '0';
        shapeTracker.style.opacity = '0';
        handFan.style.opacity = '0';
        scenarioLabel.style.opacity = '0';
        statusMsg.style.top = '-1%';
        
        introShowcase.innerHTML = '';
        const intro2Card = document.createElement('img');
        intro2Card.src = swapAsset;
        intro2Card.style.cssText = 'height:clamp(210px,46vh,358px);width:auto;border-radius:6px;filter:drop-shadow(0 8px 12px rgba(0,0,0,0.5));animation:tutTakeWobble 2s ease-in-out infinite;transform:translateX(-100px);opacity:0;transition:all 0.5s ease-out;';
        introShowcase.appendChild(intro2Card);
        introShowcase.style.opacity = '1';
        statusMsg.textContent = 'TRADE SWAP';
        
        setTimeout(() => {
          if (!isSlideActive('swap_reverse')) return;
          intro2Card.style.transform = 'translateX(0)';
          intro2Card.style.opacity = '1';
        }, 100);
      }, currentTime));
      
      currentTime += 1215;
      
      // Scene 2 action
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        introShowcase.style.opacity = '0';
        statusMsg.style.top = '6%';
        
        // Show board
        deck.style.opacity = '1';
        floorWrap.style.opacity = '1';
        floorFace.src = getNumberAsset(floorShape2, floorValue2);
        floorFace.style.opacity = '1';
        shapeTracker.src = shapeIcons[floorShape2];
        shapeTracker.style.opacity = '1';
        handFan.style.opacity = '1';
        
        // Populate hand with Swap in position 4, hide 8th card
        const shuffledHand2 = pickRandomUnique(handPool, 6);
        handImgs.forEach((img, idx) => {
          if (idx === 7) {
            // Hide 8th card from Scene 1
            img.style.opacity = '0';
            img.style.transform = '';
          } else if (idx === 3) {
            img.src = swapAsset;
            img.style.opacity = '1';
            img.style.transform = '';
          } else {
            img.src = shuffledHand2[idx < 3 ? idx : idx - 1] || backSrc;
            img.style.opacity = '1';
            img.style.transform = '';
          }
        });
        
        scenarioLabel.textContent = 'SCENE 2: TRADE FOR BOTTOM CARD';
        scenarioLabel.style.opacity = '1';
        statusMsg.textContent = 'TRADE SWAP FOR BOTTOM CARD';
      }, currentTime));
      
      currentTime += 1863;
      
      // Swap goes to bottom of deck
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        
        // Animate Swap from hand to deck bottom
        flyCard.src = swapAsset;
        flyCard.style.left = '50%';
        flyCard.style.top = '85%';
        flyCard.style.transform = 'translate(-50%, -50%) scale(0.55)';
        flyCard.style.opacity = '1';
        
        // Swap card disappears from hand immediately
        handImgs[3].style.opacity = '0';
        
        setTimeout(() => {
          if (!isSlideActive('swap_reverse')) return;
          flyCard.style.left = '15%';
          flyCard.style.top = '60%'; // Bottom of deck
          flyCard.style.transform = 'translate(-50%, -50%) scale(0.8)';
        }, 150);
      }, currentTime));
      
      currentTime += 1242;
      
      // Swap reaches deck, disappears - new card comes from bottom
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        flyCard.style.opacity = '0';
        
        // Short pause before new card appears
      }, currentTime));
      
      currentTime += 400;
      
      // New card flies from deck to hand
      const tradeNewCard = pickRandomUnique(handPool, 1)[0]; // Pre-pick the card so ghost and hand match
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        
        // New card flies to hand (ghost card matches what lands in hand)
        flyCard.src = tradeNewCard;
        flyCard.style.left = '15%';
        flyCard.style.top = '60%';
        flyCard.style.transform = 'translate(-50%, -50%) scale(0.8)';
        flyCard.style.opacity = '1';
        
        setTimeout(() => {
          if (!isSlideActive('swap_reverse')) return;
          flyCard.style.left = '50%';
          flyCard.style.top = '85%';
          flyCard.style.transform = 'translate(-50%, -50%) scale(0.55)';
        }, 150);
      }, currentTime));
      
      currentTime += 1000;
      
      // New card lands in hand
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        flyCard.style.opacity = '0';
        handImgs[3].src = tradeNewCard; // Same card as the ghost
        handImgs[3].style.opacity = '1';
        statusMsg.textContent = 'KEEP YOUR TURN!';
      }, currentTime));
      
      currentTime += 1863;
      
      // ==================== SCENE 3: SWAP REVERSE ====================
      // Interstitial
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        
        deck.style.opacity = '0';
        floorWrap.style.opacity = '0';
        shapeTracker.style.opacity = '0';
        handFan.style.opacity = '0';
        scenarioLabel.style.opacity = '0';
        directionIndicator.style.opacity = '0';
        statusMsg.style.top = '-1%';
        
        introShowcase.innerHTML = '';
        const intro3Card = document.createElement('img');
        intro3Card.src = swapAsset;
        intro3Card.style.cssText = 'height:clamp(210px,46vh,358px);width:auto;border-radius:6px;filter:drop-shadow(0 8px 12px rgba(0,0,0,0.5));animation:tutTakeWobble 2s ease-in-out infinite;transform:translateX(-100px);opacity:0;transition:all 0.5s ease-out;';
        introShowcase.appendChild(intro3Card);
        introShowcase.style.opacity = '1';
        statusMsg.textContent = 'SWAP GAME DIRECTION';
        
        setTimeout(() => {
          if (!isSlideActive('swap_reverse')) return;
          intro3Card.style.transform = 'translateX(0)';
          intro3Card.style.opacity = '1';
        }, 100);
      }, currentTime));
      
      currentTime += 1215;
      
      // Scene 3 action
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        introShowcase.style.opacity = '0';
        statusMsg.style.top = '6%';
        
        deck.style.opacity = '1';
        floorWrap.style.opacity = '1';
        floorFace.src = getNumberAsset(floorShape3, floorValue3);
        floorFace.style.opacity = '1';
        shapeTracker.src = shapeIcons[floorShape3];
        shapeTracker.style.opacity = '1';
        handFan.style.opacity = '1';
        directionIndicator.style.opacity = '1';
        directionIndicator.style.transform = 'translate(-50%,-50%) scaleX(1)';
        
        const shuffledHand3 = pickRandomUnique(handPool, 7);
        handImgs.forEach((img, idx) => {
          if (idx === 7) {
            img.style.opacity = '0';
            img.style.transform = '';
          } else {
            img.src = shuffledHand3[idx] || backSrc;
            img.style.opacity = '1';
            img.style.transform = '';
          }
        });
        
        scenarioLabel.textContent = 'SCENE 3: DIRECTION FLIP';
        scenarioLabel.style.opacity = '1';
        statusMsg.textContent = 'SWAP REVERSE PLAYED';
      }, currentTime));
      
      currentTime += 1553;
      
      // Swap Reverse flies to floor
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        
        flyCard.src = swapAsset;
        flyCard.style.left = '38%';
        flyCard.style.top = '8%';
        flyCard.style.transform = 'translate(-50%, -50%) scale(0.7)';
        flyCard.style.opacity = '1';
        
        setTimeout(() => {
          if (!isSlideActive('swap_reverse')) return;
          flyCard.style.left = '38%';
          flyCard.style.top = '50%';
          flyCard.style.transform = 'translate(-50%, -50%) scale(1)';
        }, 150);
      }, currentTime));
      
      currentTime += 1087;
      
      // Direction flips
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        flyCard.style.opacity = '0';
        // Floor stays the same - Swap Reverse doesn't change floor, keep shape tracker
        directionIndicator.style.transform = 'translate(-50%,-50%) scaleX(-1) scale(1.3)';
        statusMsg.textContent = 'DIRECTION FLIPS!';
        
        setTimeout(() => {
          directionIndicator.style.transform = 'translate(-50%,-50%) scaleX(-1)';
        }, 300);
      }, currentTime));
      
      currentTime += 1553;
      
      // Counter with another Swap Reverse
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        statusMsg.textContent = 'ONLY SWAP REVERSE CAN COUNTER';
        
        // Another Swap flies from player
        flyCard.src = swapAsset;
        flyCard.style.left = '50%';
        flyCard.style.top = '85%';
        flyCard.style.transform = 'translate(-50%, -50%) scale(0.55)';
        flyCard.style.opacity = '1';
        
        setTimeout(() => {
          if (!isSlideActive('swap_reverse')) return;
          flyCard.style.left = '38%';
          flyCard.style.top = '50%';
          flyCard.style.transform = 'translate(-50%, -50%) scale(1)';
        }, 150);
      }, currentTime));
      
      currentTime += 1087;
      
      // Direction flips back
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        flyCard.style.opacity = '0';
        directionIndicator.style.transform = 'translate(-50%,-50%) scaleX(1) scale(1.3)';
        
        setTimeout(() => {
          directionIndicator.style.transform = 'translate(-50%,-50%) scaleX(1)';
        }, 300);
      }, currentTime));
      
      currentTime += 1708;
      
      // ==================== SCENE 4: SWAP HAND (TWO SUB-SCENARIOS) ====================
      // Interstitial
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        
        deck.style.opacity = '0';
        floorWrap.style.opacity = '0';
        shapeTracker.style.opacity = '0';
        swapIcon.style.opacity = '0';
        handFan.style.opacity = '0';
        scenarioLabel.style.opacity = '0';
        directionIndicator.style.opacity = '0';
        opponentArea.style.opacity = '0';
        statusMsg.style.top = '-1%';
        
        introShowcase.innerHTML = '';
        const intro4Card = document.createElement('img');
        intro4Card.src = swapAsset;
        intro4Card.style.cssText = 'height:clamp(210px,46vh,358px);width:auto;border-radius:6px;filter:drop-shadow(0 8px 12px rgba(0,0,0,0.5));animation:tutTakeWobble 2s ease-in-out infinite;transform:translateX(-100px);opacity:0;transition:all 0.5s ease-out;';
        introShowcase.appendChild(intro4Card);
        introShowcase.style.opacity = '1';
        statusMsg.textContent = 'SWAP FULL HANDS';
        
        setTimeout(() => {
          if (!isSlideActive('swap_reverse')) return;
          intro4Card.style.transform = 'translateX(0)';
          intro4Card.style.opacity = '1';
        }, 100);
      }, currentTime));
      
      currentTime += 1215;
      
      // ===== SCENE 4A: Opponent has NO Swap to counter =====
      // Store opponent's cards for visual swap
      let oppCards4a = [];
      let playerCards4a = [];
      
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        introShowcase.style.opacity = '0';
        statusMsg.style.top = '6%';
        
        deck.style.opacity = '1';
        floorWrap.style.opacity = '1';
        floorFace.src = getNumberAsset(floorShape4, floorValue4);
        floorFace.style.opacity = '1';
        shapeTracker.src = shapeIcons[floorShape4];
        shapeTracker.style.opacity = '1';
        handFan.style.opacity = '1';
        
        // Populate player hand with Swap in position 4
        const shuffledHand4a = pickRandomUnique(handPool, 6);
        playerCards4a = [];
        handImgs.forEach((img, idx) => {
          if (idx === 7) {
            // Hide 8th card
            img.style.opacity = '0';
            img.style.transform = '';
          } else if (idx === 3) {
            img.src = swapAsset;
            playerCards4a.push(swapAsset);
            img.style.opacity = '1';
            img.style.filter = '';
          } else {
            const cardSrc = shuffledHand4a[idx < 3 ? idx : idx - 1] || backSrc;
            img.src = cardSrc;
            playerCards4a.push(cardSrc);
            img.style.opacity = '1';
            img.style.filter = '';
          }
        });
        
        // Show opponent with 2 cards - NO Swap (both number cards) - overlapping like held cards
        opponentArea.innerHTML = '';
        oppCards4a = [pickRandomUnique(handPool, 1)[0], pickRandomUnique(handPool, 1)[0]];
        const oppCard4a1 = document.createElement('img');
        oppCard4a1.src = oppCards4a[0];
        oppCard4a1.style.cssText = 'height:100px;width:auto;border-radius:6px;filter:drop-shadow(0 6px 12px rgba(0,0,0,0.5));transform:rotate(-8deg);transition:all 0.5s;';
        const oppCard4a2 = document.createElement('img');
        oppCard4a2.src = oppCards4a[1];
        oppCard4a2.style.cssText = 'height:100px;width:auto;border-radius:6px;filter:drop-shadow(0 6px 12px rgba(0,0,0,0.5));transform:rotate(8deg);margin-left:-30px;transition:all 0.5s;';
        opponentArea.appendChild(oppCard4a1);
        opponentArea.appendChild(oppCard4a2);
        opponentArea.style.opacity = '1';
        p2Label.style.opacity = '1';
        
        scenarioLabel.textContent = 'SCENE 4A: NO COUNTER';
        scenarioLabel.style.opacity = '1';
        statusMsg.textContent = 'OPPONENT HAS 2 CARDS (NO SWAP)';
      }, currentTime));
      
      currentTime += 2795; // 1863 * 1.5
      
      // Play Swap Hand - 4A
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        statusMsg.textContent = 'SWAP FULL HANDS!';
        
        // Animate Swap from hand to floor area (but floor doesn't change)
        flyCard.src = swapAsset;
        flyCard.style.left = '50%';
        flyCard.style.top = '85%';
        flyCard.style.transform = 'translate(-50%, -50%) scale(0.55)';
        flyCard.style.opacity = '1';
        handImgs[3].style.opacity = '0.3';
        
        setTimeout(() => {
          if (!isSlideActive('swap_reverse')) return;
          flyCard.style.left = '38%';
          flyCard.style.top = '50%';
          flyCard.style.transform = 'translate(-50%, -50%) scale(1)';
        }, 150);
      }, currentTime));
      
      currentTime += 1863; // 1242 * 1.5
      
      // Hands exchange - 4A (full swap, no counter)
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        flyCard.style.opacity = '0';
        
        // Flash effect on both hands
        handFan.style.filter = 'brightness(1.5)';
        opponentArea.style.filter = 'brightness(1.5)';
        
        setTimeout(() => {
          handFan.style.filter = '';
          opponentArea.style.filter = '';
        }, 200);
        
        statusMsg.textContent = 'HANDS SWAPPED!';
      }, currentTime));
      
      currentTime += 1200; // 800 * 1.5
      
      // Show visual swap - Player now has 2 cards, Opponent has 7 - 4A
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        
        // Player hand shows only 2 cards now (hide others)
        handImgs.forEach((img, idx) => {
          if (idx < 2) {
            img.src = oppCards4a[idx] || backSrc;
            img.style.opacity = '1';
          } else {
            img.style.opacity = '0';
          }
        });
        
        // Opponent area shows 7 cards (simplified as stack with more cards)
        opponentArea.innerHTML = '';
        for (let i = 0; i < 7; i++) {
          const oppCard = document.createElement('img');
          oppCard.src = playerCards4a[i] || backSrc;
          oppCard.style.cssText = `height:80px;width:auto;border-radius:5px;filter:drop-shadow(0 4px 8px rgba(0,0,0,0.5));transform:rotate(${-15 + i * 5}deg);margin-left:${i > 0 ? '-35px' : '0'};transition:all 0.3s;`;
          opponentArea.appendChild(oppCard);
        }
        
        statusMsg.textContent = 'YOU GET THEIR 2 CARDS';
      }, currentTime));
      
      currentTime += 2700; // 1800 * 1.5
      
      // ===== SCENE 4B: Opponent HAS Swap to counter =====
      // Mini interstitial for 4B
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        
        deck.style.opacity = '0';
        floorWrap.style.opacity = '0';
        shapeTracker.style.opacity = '0';
        handFan.style.opacity = '0';
        opponentArea.style.opacity = '0';
        p2Label.style.opacity = '0';
        scenarioLabel.style.opacity = '0';
        statusMsg.style.top = '-1%';
        statusMsg.textContent = 'SWAP BLOCKED';
        
        // Show solo swap card for interstitial
        introShowcase.innerHTML = '';
        const intro4bCard = document.createElement('img');
        intro4bCard.src = swapAsset;
        intro4bCard.style.cssText = 'height:clamp(210px,46vh,358px);width:auto;border-radius:6px;filter:drop-shadow(0 8px 12px rgba(0,0,0,0.5));animation:tutTakeWobble 2s ease-in-out infinite;transform:translateX(-100px);opacity:0;transition:all 0.5s ease-out;';
        introShowcase.appendChild(intro4bCard);
        introShowcase.style.opacity = '1';
        
        setTimeout(() => {
          if (!isSlideActive('swap_reverse')) return;
          intro4bCard.style.transform = 'translateX(0)';
          intro4bCard.style.opacity = '1';
        }, 100);
      }, currentTime));
      
      currentTime += 1823; // 1215 * 1.5
      
      // Store cards for 4B
      let oppCards4b = [];
      let playerCards4b = [];
      
      // Scene 4B action - Show opponent with 2 cards including Swap
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        introShowcase.style.opacity = '0';
        statusMsg.style.top = '6%';
        
        deck.style.opacity = '1';
        floorWrap.style.opacity = '1';
        floorFace.src = getNumberAsset(floorShape4, floorValue4);
        floorFace.style.opacity = '1';
        shapeTracker.src = shapeIcons[floorShape4];
        shapeTracker.style.opacity = '1';
        handFan.style.opacity = '1';
        
        // Populate player hand with Swap in position 4 - reset all 7 cards visible
        const shuffledHand4b = pickRandomUnique(handPool, 6);
        playerCards4b = [];
        handImgs.forEach((img, idx) => {
          if (idx === 7) {
            // Hide 8th card
            img.style.opacity = '0';
            img.style.transform = '';
          } else if (idx === 3) {
            img.src = swapAsset;
            playerCards4b.push(swapAsset);
            img.style.opacity = '1';
            img.style.filter = '';
          } else {
            const cardSrc = shuffledHand4b[idx < 3 ? idx : idx - 1] || backSrc;
            img.src = cardSrc;
            playerCards4b.push(cardSrc);
            img.style.opacity = '1';
            img.style.filter = '';
          }
        });
        
        // Show opponent with 2 cards - one is Swap - overlapping like held cards
        opponentArea.innerHTML = '';
        oppCards4b = [swapAsset, pickRandomUnique(handPool, 1)[0]];
        const oppCard4b1 = document.createElement('img');
        oppCard4b1.src = oppCards4b[0];
        oppCard4b1.style.cssText = 'height:100px;width:auto;border-radius:6px;filter:drop-shadow(0 6px 12px rgba(0,0,0,0.5));transform:rotate(-8deg);transition:all 0.3s;';
        const oppCard4b2 = document.createElement('img');
        oppCard4b2.src = oppCards4b[1];
        oppCard4b2.style.cssText = 'height:100px;width:auto;border-radius:6px;filter:drop-shadow(0 6px 12px rgba(0,0,0,0.5));transform:rotate(8deg);margin-left:-30px;transition:all 0.3s;';
        opponentArea.appendChild(oppCard4b1);
        opponentArea.appendChild(oppCard4b2);
        opponentArea.style.opacity = '1';
        
        scenarioLabel.textContent = 'SCENE 4B: COUNTER WITH SWAP';
        scenarioLabel.style.opacity = '1';
        statusMsg.textContent = 'OPPONENT HAS 2 CARDS (WITH SWAP)';
      }, currentTime));
      
      currentTime += 2795; // 1863 * 1.5
      
      // Play Swap Hand - 4B
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        statusMsg.textContent = 'SWAP FULL HANDS!';
        
        flyCard.src = swapAsset;
        flyCard.style.left = '50%';
        flyCard.style.top = '85%';
        flyCard.style.transform = 'translate(-50%, -50%) scale(0.55)';
        flyCard.style.opacity = '1';
        handImgs[3].style.opacity = '0'; // Hide swap card from hand when played
        
        setTimeout(() => {
          if (!isSlideActive('swap_reverse')) return;
          flyCard.style.left = '38%';
          flyCard.style.top = '50%';
          flyCard.style.transform = 'translate(-50%, -50%) scale(1)';
        }, 150);
      }, currentTime));
      
      currentTime += 1863; // 1242 * 1.5
      
      // Flash effect - 4B
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        flyCard.style.opacity = '0';
        
        handFan.style.filter = 'brightness(1.5)';
        opponentArea.style.filter = 'brightness(1.5)';
        
        setTimeout(() => {
          handFan.style.filter = '';
          opponentArea.style.filter = '';
        }, 200);
      }, currentTime));
      
      currentTime += 1200; // 800 * 1.5
      
      // Counter with Swap - 4B
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        statusMsg.textContent = 'OPPONENT COUNTERS WITH SWAP!';
        
        // Highlight opponent's Swap card
        const oppCards = opponentArea.querySelectorAll('img');
        if (oppCards[0]) {
          oppCards[0].style.filter = 'drop-shadow(0 0 15px rgba(57,255,20,0.9)) drop-shadow(0 4px 8px rgba(0,0,0,0.5))';
          oppCards[0].style.transform = 'rotate(-5deg) scale(1.2)';
        }
      }, currentTime));
      
      currentTime += 2100; // 1400 * 1.5
      
      // Swap blocks - hands swap back, opponent loses Swap but keeps last card
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        statusMsg.textContent = 'HANDS SWAP BACK!';
        
        // Flash effect again for swap back
        handFan.style.filter = 'brightness(1.5)';
        opponentArea.style.filter = 'brightness(1.5)';
        
        setTimeout(() => {
          handFan.style.filter = '';
          opponentArea.style.filter = '';
        }, 200);
      }, currentTime));
      
      currentTime += 1500;
      
      // Show result - opponent keeps 1 card (used Swap to block)
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        statusMsg.textContent = 'SWAP USED — KEEPS LAST CARD';
        
        // Player gets back their hand (6 visible - swap at idx 3 was used, hide 8th)
        handImgs.forEach((img, idx) => {
          if (idx === 7 || idx === 3) {
            // Hide 8th card and position 3 (swap was played)
            img.style.opacity = '0';
          } else {
            img.src = playerCards4b[idx] || backSrc;
            img.style.opacity = '1';
            img.style.filter = '';
          }
        });
        
        // Opponent now has only 1 card (Swap was used)
        opponentArea.innerHTML = '';
        const oppCard = document.createElement('img');
        oppCard.src = oppCards4b[1]; // The non-Swap card
        oppCard.style.cssText = 'height:100px;width:auto;border-radius:6px;filter:drop-shadow(0 6px 12px rgba(0,0,0,0.5));transition:all 0.3s;';
        opponentArea.appendChild(oppCard);
      }, currentTime));
      
      currentTime += 3000; // 2000 * 1.5
      
      // ==================== SCENE 5: SWAP BLOCKED ====================
      // Interstitial
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        
        deck.style.opacity = '0';
        floorWrap.style.opacity = '0';
        shapeTracker.style.opacity = '0';
        handFan.style.opacity = '0';
        scenarioLabel.style.opacity = '0';
        opponentArea.style.opacity = '0';
        p2Label.style.opacity = '0';
        xBadge.style.opacity = '0';
        statusMsg.style.top = '-1%';
        
        introShowcase.innerHTML = '';
        const intro5Card = document.createElement('img');
        intro5Card.src = swapAsset;
        intro5Card.style.cssText = 'height:clamp(210px,46vh,358px);width:auto;border-radius:6px;filter:drop-shadow(0 8px 12px rgba(0,0,0,0.5)) grayscale(50%);animation:tutTakeWobble 2s ease-in-out infinite;transform:translateX(-100px);opacity:0;transition:all 0.5s ease-out;';
        introShowcase.appendChild(intro5Card);
        introShowcase.style.opacity = '1';
        statusMsg.textContent = 'LIMIT';
        
        setTimeout(() => {
          if (!isSlideActive('swap_reverse')) return;
          intro5Card.style.transform = 'translateX(0)';
          intro5Card.style.opacity = '1';
        }, 100);
      }, currentTime));
      
      currentTime += 1215;
      
      // Scene 5 action - Swap blocked on action cards (matching Power slide style)
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        introShowcase.style.opacity = '0';
        statusMsg.style.top = '6%';
        
        deck.style.opacity = '1';
        floorWrap.style.opacity = '1';
        floorFace.src = getActionAsset(actionShape5, actionType5);
        floorFace.style.opacity = '1';
        shapeTracker.src = shapeIcons[actionShape5];
        shapeTracker.style.opacity = '1';
        handFan.style.opacity = '1';
        
        // Populate hand WITHOUT Swap visible, hide 8th card
        const shuffledHand5 = pickRandomUnique(handPool, 7);
        handImgs.forEach((img, idx) => {
          if (idx === 7 || idx === 3) {
            // Hide 8th card and position 4 (where swap would be)
            img.style.opacity = '0';
            img.style.transform = '';
          } else {
            img.src = shuffledHand5[idx < 3 ? idx : idx - 1] || backSrc;
            img.style.filter = '';
            img.style.opacity = '1';
            img.style.transform = '';
          }
        });
        
        scenarioLabel.textContent = 'SCENE 5: BLOCKED ON ACTION CARDS';
        scenarioLabel.style.opacity = '1';
        statusMsg.textContent = "SWAP CAN'T BE USED ON ACTION CARDS";
        statusMsg.style.fontSize = 'clamp(9px,1.4vw,12px)';
        
        // Show tilted Swap card near deck with X (like Power slide)
        tiltedSwapWrap.style.opacity = '1';
        
        // Dim deck
        deck.style.filter = 'grayscale(50%) brightness(0.7) drop-shadow(0 14px 18px rgba(0,0,0,0.55))';
        
        // Show X on deck area
        xBadgeDeck.style.opacity = '1';
      }, currentTime));
      
      currentTime += 2000;
      
      // Cycle through action card types on floor
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        const actionTypes = ['Freeze', 'T1', 'T2'];
        const nextType1 = actionTypes[(actionTypes.indexOf(actionType5) + 1) % 3];
        floorFace.src = getActionAsset(actionShape5, nextType1);
      }, currentTime));
      
      currentTime += 1500;
      
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        const actionTypes = ['Freeze', 'T1', 'T2'];
        const nextType2 = actionTypes[(actionTypes.indexOf(actionType5) + 2) % 3];
        floorFace.src = getActionAsset(actionShape5, nextType2);
      }, currentTime));
      
      currentTime += 1500;
      
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        floorFace.src = getActionAsset(actionShape5, actionType5);
      }, currentTime));
      
      currentTime += 2000;
      
      // ==================== LOOP RESTART ====================
      // Fade out
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        
        statusMsg.style.opacity = '0';
        statusMsg.style.fontSize = '';
        scenarioLabel.style.opacity = '0';
        deck.style.opacity = '0';
        deck.style.filter = '';
        floorWrap.style.opacity = '0';
        shapeTracker.style.opacity = '0';
        handFan.style.opacity = '0';
        xBadge.style.opacity = '0';
        xBadgeDeck.style.opacity = '0';
        tiltedSwapWrap.style.opacity = '0';
      }, currentTime));
      
      currentTime += 500;
      
      // Restart loop
      tutorialData._timers.swap.push(setTimeout(() => {
        if (!isSlideActive('swap_reverse')) return;
        startSwapAnimationLoop();
      }, currentTime));
    };
    
    // Cleanup listener
    panel.addEventListener('tutorialSlideExit', clearSwapTimers, { once: true });
    
    startSwapAnimationLoop();
    
    return;
  }

  if (!slide.exampleVisuals || slide.exampleVisuals.length === 0) {
    panel.textContent = 'Example';
    return;
  }
  
  const row = document.createElement('div');
  row.className = 'tutorialVisualRow';
  
  slide.exampleVisuals.forEach(visual => {
    if (visual.type === 'img') {
      const img = document.createElement('img');
      img.src = visual.src;
      img.className = visual.kind === 'card' ? 'tutorialVisualCard' : 'tutorialVisualIcon';
      img.alt = '';
      row.appendChild(img);
    } else if (visual.type === 'arrow') {
      const arrow = document.createElement('div');
      arrow.className = 'tutorialVisualArrow';
      arrow.textContent = '→';
      row.appendChild(arrow);
    } else if (visual.type === 'num') {
      const num = document.createElement('div');
      num.className = 'tutorialVisualNumChip';
      num.textContent = visual.value;
      row.appendChild(num);
    } else if (visual.type === 'text') {
      const text = document.createElement('div');
      text.className = 'tutorialVisualTextChip';
      text.textContent = visual.value;
      row.appendChild(text);
    } else if (visual.type === 'handWinAnim7') {
      // Create 7-card fan animation for Slide 1 with random cards
      const container = document.createElement('div');
      container.className = 'tutorialHandAnim7';
      container.setAttribute('aria-hidden', 'true');
      
      const fan = document.createElement('div');
      fan.className = 'tutorialHandFan7';
      
      // Get card pool and pick 7 random cards
      const pool = visual.poolKey ? TUTORIAL_CARD_POOLS[visual.poolKey] : [];
      const selectedCards = pickRandomUnique(pool, 7);
      
      // Fallback if pool is empty
      if (selectedCards.length === 0) {
        selectedCards.push('Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp');
      }
      
      // Ensure we have exactly 7 cards (repeat if needed)
      while (selectedCards.length < 7) {
        selectedCards.push(selectedCards[selectedCards.length % selectedCards.length]);
      }
      
      // Create 7 cards with class positions c1-c7, c5 is marked as last
      for (let idx = 0; idx < 7; idx++) {
        const card = document.createElement('img');
        card.className = `tutorialHandCard7 c${idx + 1}${idx === 4 ? ' last' : ''}`;
        card.src = selectedCards[idx];
        card.alt = '';
        fan.appendChild(card);
      }
      
      container.appendChild(fan);
      
      // WIN popup
      const winPop = document.createElement('div');
      winPop.className = 'tutorialWinPop7';
      
      const winLogo = document.createElement('img');
      winLogo.className = 'tutorialWinLogo7';
      winLogo.src = visual.winLogo;
      winLogo.alt = '';
      winPop.appendChild(winLogo);
      
      const winText = document.createElement('div');
      winText.className = 'tutorialWinText7';
      winText.textContent = 'WIN';
      winPop.appendChild(winText);
      
      container.appendChild(winPop);
      
      // Re-randomize cards on each animation loop
      container.addEventListener('animationiteration', () => {
        const newCards = pickRandomUnique(pool, 7);
        while (newCards.length < 7) {
          newCards.push(newCards[newCards.length % Math.max(1, newCards.length)]);
        }
        const cardImgs = fan.querySelectorAll('.tutorialHandCard7');
        cardImgs.forEach((img, i) => {
          if (newCards[i]) img.src = newCards[i];
        });
      });
      
      panel.appendChild(container);
      return; // Don't append row for this type
    } else if (visual.type === 'setupDealHands2') {
      // Setup: dealer deals 7 backs (opponent) + 7 faces (player) animation
      const container = document.createElement('div');
      container.className = 'tutSetup2';
      container.setAttribute('aria-hidden', 'true');
      
      // Dealer card (back)
      const dealer = document.createElement('img');
      dealer.className = 'tutDealer2';
      dealer.src = visual.backSrc;
      dealer.alt = '';
      container.appendChild(dealer);
      
      // Opponent hand (all backs)
      const oppHand = document.createElement('div');
      oppHand.className = 'tutOppHand2';
      for (let i = 1; i <= 7; i++) {
        const card = document.createElement('img');
        card.className = `tutOppCard2 o${i}`;
        card.src = visual.backSrc;
        card.alt = '';
        oppHand.appendChild(card);
      }
      container.appendChild(oppHand);
      
      // Player hand (random faces)
      const playerHand = document.createElement('div');
      playerHand.className = 'tutPlayerHand2';
      const pool = visual.poolKey ? TUTORIAL_CARD_POOLS[visual.poolKey] : [];
      
      const randomizePlayerCards = () => {
        const playerCards = pickRandomUnique(pool, 7);
        while (playerCards.length < 7) {
          playerCards.push(playerCards[playerCards.length % Math.max(1, playerCards.length)]);
        }
        const pImgs = playerHand.querySelectorAll('.tutPlayCard2');
        pImgs.forEach((img, i) => {
          if (playerCards[i]) img.src = playerCards[i];
        });
      };
      
      for (let i = 1; i <= 7; i++) {
        const card = document.createElement('img');
        card.className = `tutPlayCard2 p${i}`;
        card.src = '';
        card.alt = '';
        playerHand.appendChild(card);
      }
      randomizePlayerCards();
      container.appendChild(playerHand);
      
      // Floor card (random face)
      const floor = document.createElement('div');
      floor.className = 'tutFloor2';
      const floorCard = document.createElement('img');
      floorCard.className = 'tutFloorFace2';
      floorCard.src = '';
      floor.appendChild(floorCard);
      
      const randomizeFloorCard = () => {
        const floorFace = pickRandomUnique(pool, 1)[0];
        if (floorFace) floorCard.src = floorFace;
      };
      randomizeFloorCard();
      container.appendChild(floor);
      
      // Re-randomize on each animation loop
      container.addEventListener('animationiteration', () => {
        randomizePlayerCards();
        randomizeFloorCard();
      });
      
      panel.appendChild(container);
      return; // Don't append row for this type
    } else if (visual.type === 'turnFlow3_v3') {
      // Your Turn v3: 3-card hand with shape matching
      const { container, deck, floorWrap, floorFace, celebIcon, handFan, playGhost, drawFly } = createTutorialBoard3Layout(visual.backSrc);
      
      // Phase A instruction text
      const playMatchText = document.createElement('div');
      playMatchText.className = 'tutPhaseText3 playMatch';
      playMatchText.textContent = 'PLAY A MATCHING SHAPE';
      container.appendChild(playMatchText);
      
      // Phase B text overlays
      const nextTurnText = document.createElement('div');
      nextTurnText.className = 'tutPhaseText3 nextTurn';
      nextTurnText.textContent = 'NEXT TURN';
      container.appendChild(nextTurnText);
      
      const drawText = document.createElement('div');
      drawText.className = 'tutPhaseText3 drawCard';
      drawText.textContent = 'DRAW A NEW CARD';
      container.appendChild(drawText);
      
      // Shape pools with icon paths
      const shapes = [
        { 
          name: 'circle', 
          pool: TUTORIAL_CARD_POOLS.circleNumbers, 
          icon: 'Assets/UI/Icons/Circle Card Icon.webp'
        },
        { 
          name: 'square', 
          pool: TUTORIAL_CARD_POOLS.squareNumbers, 
          icon: 'Assets/UI/Icons/Square Card Icon.webp'
        },
        { 
          name: 'triangle', 
          pool: TUTORIAL_CARD_POOLS.triangleNumbers, 
          icon: 'Assets/UI/Icons/Triangle Icon.webp'
        },
        { 
          name: 'star', 
          pool: TUTORIAL_CARD_POOLS.starNumbers, 
          icon: 'Assets/UI/Icons/Star Card Icon.webp'
        }
      ];
      
      const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];
      
      let matchCard = '';
      let missingShape = null;
      
      const randomizeAll = () => {
        // Phase A: Pick floor card first
        const shuffledShapes = shapes.slice().sort(() => Math.random() - 0.5);
        const floorShape = shuffledShapes[0]; // Random shape for floor
        missingShape = shuffledShapes[3]; // 4th shape (not in hand)
        
        // Pick floor card from the floor shape pool
        const floorCard = pickRandom(floorShape.pool);
        
        // Pick matching hand card: SAME SHAPE, DIFFERENT NUMBER (different card)
        const matchOptions = floorShape.pool.filter(c => c !== floorCard);
        let matchCard;
        if (matchOptions.length > 0) {
          matchCard = pickRandom(matchOptions);
        } else {
          // Fallback if pool only has 1 card (shouldn't happen)
          matchCard = floorCard;
        }
        
        // Pick 2 other shapes for remaining hand cards (NOT floor shape, NOT missing shape)
        const otherHandShapes = shuffledShapes.slice(1, 3); // Get 2nd and 3rd shapes
        const card2 = pickRandom(otherHandShapes[0].pool);
        const card3 = pickRandom(otherHandShapes[1].pool);
        
        // Build 3-card hand
        const handCards = [matchCard, card2, card3];
        
        // Shuffle hand order
        handCards.sort(() => Math.random() - 0.5);
        
        // Find match index after shuffle
        const matchIdx = handCards.indexOf(matchCard);
        
        // Assign to DOM
        const handImgs = handFan.querySelectorAll('.tutHand3');
        handImgs.forEach((img, i) => {
          img.src = handCards[i];
          img.classList.remove('tutHidden3', 'tutPlayableGlow3', 'tutDim3');
        });
        
        // Phase A: Floor = different number, same shape
        floorFace.src = floorCard;
        playGhost.src = matchCard;
        celebIcon.src = floorShape.icon;
        
        // Phase B floor
        const phaseBFloor = pickRandom(missingShape.pool);
        
        // Phase B drawn card: 50% chance to match floor shape, 50% to be any other shape
        let drawnCard = '';
        const shouldMatch = Math.random() > 0.5;
        
        if (shouldMatch) {
          // Match floor shape but different number
          drawnCard = pickRandom(missingShape.pool);
          let attempts = 0;
          while (drawnCard === phaseBFloor && attempts < 10) {
            drawnCard = pickRandom(missingShape.pool);
            attempts++;
          }
          if (drawnCard === phaseBFloor && missingShape.pool.length > 1) {
            const otherCards = missingShape.pool.filter(c => c !== phaseBFloor);
            if (otherCards.length > 0) drawnCard = pickRandom(otherCards);
          }
        } else {
          // Draw any card from any shape (including shapes already in hand)
          const allShapes = shapes.slice();
          const randomShape = pickRandom(allShapes);
          drawnCard = pickRandom(randomShape.pool);
        }
        
        // Store data
        container.dataset.matchIdx = matchIdx;
        container.dataset.matchCard = matchCard;
        container.dataset.floorCard = floorCard;
        container.dataset.phaseBFloor = phaseBFloor;
        container.dataset.drawnCard = drawnCard;
        container.dataset.drawnMatches = shouldMatch ? 'true' : 'false';
        container.dataset.missingShapeIcon = missingShape.icon;
        container.dataset.card1 = handCards[0];
        container.dataset.card2 = handCards[1];
        container.dataset.card3 = handCards[2];
      };
      
      // Hard reset helper - forces all visual state back to clean slate
      const tf3HardResetAndApply = () => {
        const handImgs = handFan.querySelectorAll('.tutHand3');
        
        // Hide all texts
        playMatchText.classList.remove('tutShowText3');
        nextTurnText.classList.remove('tutShowText3');
        drawText.classList.remove('tutShowText3');
        
        // Hide icons/ghosts
        celebIcon.classList.remove('tutShowCeleb3');
        playGhost.style.opacity = '0';
        playGhost.style.transform = '';
        if (drawFly) {
          drawFly.style.opacity = '0';
          drawFly.style.transform = '';
        }
        
        // Remove all card classes
        handImgs.forEach(img => {
          img.classList.remove('tutHidden3', 'tutPlayableGlow3', 'tutDim3');
        });
        
        // Clear deck glow
        deck.classList.remove('tutDeckGlow3');
        
        // FORCE apply dataset -> DOM
        if (container.dataset.floorCard) floorFace.src = container.dataset.floorCard;
        if (container.dataset.card1) handImgs[0].src = container.dataset.card1;
        if (container.dataset.card2) handImgs[1].src = container.dataset.card2;
        if (container.dataset.card3) handImgs[2].src = container.dataset.card3;
      };
      
      // Phase management
      const runPhaseA = () => {
        // Re-read from dataset every time
        const handImgs = handFan.querySelectorAll('.tutHand3');
        const matchIdx = parseInt(container.dataset.matchIdx) || 0;
        const matchCard = container.dataset.matchCard;
        
        // Show Phase A instruction immediately
        setTimeout(() => {
          playMatchText.classList.add('tutShowText3');
        }, 100);
        
        // Highlight match
        setTimeout(() => {
          if (handImgs[matchIdx]) {
            handImgs[matchIdx].classList.add('tutPlayableGlow3');
          }
        }, 200);
        
        // Play animation at 1s
        setTimeout(() => {
          const playedCard = handImgs[matchIdx];
          if (playedCard) {
            const computedStyle = window.getComputedStyle(playedCard);
            playGhost.style.setProperty('--ghost-tx', computedStyle.getPropertyValue('--tx') || '0px');
            playGhost.style.setProperty('--ghost-ty', computedStyle.getPropertyValue('--ty') || '0px');
            playGhost.style.setProperty('--ghost-rot', computedStyle.getPropertyValue('--rot') || '0deg');
          }
        }, 1000);
        
        // Hide played card and show celebration at 1.8s (0.2s faster)
        setTimeout(() => {
          if (handImgs[matchIdx]) {
            handImgs[matchIdx].classList.add('tutHidden3');
          }
          // Update floor card to the played card
          floorFace.src = container.dataset.matchCard;
          celebIcon.classList.add('tutShowCeleb3');
          // Hide Phase A instruction
          playMatchText.classList.remove('tutShowText3');
        }, 1800);
      };
      
      const runPhaseB = () => {
        // Re-read from dataset every time
        const handImgs = handFan.querySelectorAll('.tutHand3');
        const matchIdx = parseInt(container.dataset.matchIdx) || 0;
        const phaseBFloor = container.dataset.phaseBFloor;
        const drawnCard = container.dataset.drawnCard;
        const drawnMatches = container.dataset.drawnMatches === 'true';
        const missingShapeIcon = container.dataset.missingShapeIcon;
        
        // Hide celebration
        celebIcon.classList.remove('tutShowCeleb3');
        
        // Dim remaining cards (unplayable)
        handImgs.forEach((img, i) => {
          if (i !== matchIdx) {
            img.classList.add('tutDim3');
          }
        });
        
        // Show NEXT TURN immediately
        nextTurnText.classList.add('tutShowText3');
        
        // Change floor to missing shape at 3.5s
        setTimeout(() => {
          floorFace.src = phaseBFloor;
          // Show the missing shape icon
          celebIcon.src = missingShapeIcon;
          celebIcon.classList.add('tutShowCeleb3');
        }, 300);
        
        // Start draw at 4.2s
        setTimeout(() => {
          deck.classList.add('tutDeckGlow3');
          nextTurnText.classList.remove('tutShowText3');
          drawText.classList.add('tutShowText3');
        }, 1000);
        
        // Reveal drawn card at 5.5s
        setTimeout(() => {
          deck.classList.remove('tutDeckGlow3');
          // Show drawn card in the hidden slot
          if (handImgs[matchIdx]) {
            handImgs[matchIdx].src = drawnCard;
            handImgs[matchIdx].classList.remove('tutHidden3');
            
            // If drawn card doesn't match floor, also dim it
            if (!drawnMatches) {
              handImgs[matchIdx].classList.add('tutDim3');
            }
          }
          // Hide draw text at end of phase
          drawText.classList.remove('tutShowText3');
        }, 3300);
      };
      
      // Loop tick function with error handling
      const loopTick = () => {
        try {
          if (!isSlideActive('your_turn')) return;
          randomizeAll();
          tf3HardResetAndApply();
          runPhaseA();
          window.__tutorialDemoController.registerTimer(setTimeout(() => runPhaseB(), 3200));
        } catch (e) {
          console.error('[turnFlow3_v3] loopTick error:', e);
        }
      };
      
      // Initial run
      randomizeAll();
      tf3HardResetAndApply();
      runPhaseA();
      window.__tutorialDemoController.registerTimer(setTimeout(() => runPhaseB(), 3200));
      
      // 9s loop
      window.__tutorialDemoController.registerInterval(setInterval(loopTick, 9000));
      
      panel.appendChild(container);
      return;
    } else if (visual.type === 'valueMatchLoop') {
      // Slide 4: Value Match Loop (Two/Three-Number Special)
      const container = document.createElement('div');
      container.className = 'tutValueMatch4';
      container.setAttribute('aria-hidden', 'true');
      
      // Deck pile (left)
      const deck = document.createElement('img');
      deck.className = 'tutDeck4';
      deck.src = visual.backSrc;
      deck.alt = '';
      container.appendChild(deck);
      
      // Floor wrap (center)
      const floorWrap = document.createElement('div');
      floorWrap.className = 'tutFloorWrap4';
      const floorFace = document.createElement('img');
      floorFace.className = 'tutFloorFace4';
      floorFace.src = '';
      floorFace.alt = '';
      floorWrap.appendChild(floorFace);
      container.appendChild(floorWrap);
      
      // Shape icon token (next to floor)
      const shapeIcon = document.createElement('img');
      shapeIcon.className = 'tutShapeIcon4';
      shapeIcon.src = '';
      shapeIcon.alt = '';
      container.appendChild(shapeIcon);
      
      // Counter display (top center)
      const counter = document.createElement('div');
      counter.className = 'tutCounter4';
      counter.innerHTML = '<span class="tutCounterNum">0</span> <span class="tutCounterLabel">cards played</span>';
      container.appendChild(counter);
      
      // Player hand fan (7 cards, bottom)
      const handFan = document.createElement('div');
      handFan.className = 'tutHandFan4';
      for (let i = 1; i <= 7; i++) {
        const card = document.createElement('img');
        card.className = `tutHand4 c${i}`;
        card.src = '';
        card.alt = '';
        handFan.appendChild(card);
      }
      container.appendChild(handFan);
      
      // Play ghost cards (for animation)
      const playGhost1 = document.createElement('img');
      playGhost1.className = 'tutPlayGhost4 g1';
      playGhost1.src = '';
      playGhost1.alt = '';
      container.appendChild(playGhost1);
      
      const playGhost2 = document.createElement('img');
      playGhost2.className = 'tutPlayGhost4 g2';
      playGhost2.src = '';
      playGhost2.alt = '';
      container.appendChild(playGhost2);
      
      const playGhost3 = document.createElement('img');
      playGhost3.className = 'tutPlayGhost4 g3';
      playGhost3.src = '';
      playGhost3.alt = '';
      container.appendChild(playGhost3);
      
      // Shape pools
      const shapes = [
        { name: 'circle', pool: TUTORIAL_CARD_POOLS.circleNumbers, icon: 'Assets/UI/Icons/Circle Card Icon.webp' },
        { name: 'square', pool: TUTORIAL_CARD_POOLS.squareNumbers, icon: 'Assets/UI/Icons/Square Card Icon.webp' },
        { name: 'triangle', pool: TUTORIAL_CARD_POOLS.triangleNumbers, icon: 'Assets/UI/Icons/Triangle Icon.webp' },
        { name: 'star', pool: TUTORIAL_CARD_POOLS.starNumbers, icon: 'Assets/UI/Icons/Star Card Icon.webp' }
      ];
      
      const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];
      
      // Fixed scenarios with randomized numbers
      const generateSlide4ValueMatchState = () => {
        // Define scenario patterns (floor shape and matching shapes)
        const scenarioPatterns = [
          { floorShape: 'Star', matchShapes: ['Square', 'Circle'] }, // 2 matches
          { floorShape: 'Circle', matchShapes: ['Star', 'Square', 'Triangle'] }, // 3 matches
          { floorShape: 'Circle', matchShapes: ['Triangle', 'Square'] }, // 2 matches
          { floorShape: 'Triangle', matchShapes: ['Circle', 'Star', 'Square'] } // 3 matches
        ];
        
        // Pick a random scenario pattern
        const pattern = scenarioPatterns[Math.floor(Math.random() * scenarioPatterns.length)];
        const M = pattern.matchShapes.length;
        
        // Pick a random value (0-9) for this scenario
        const floorValue = Math.floor(Math.random() * 10);
        
        // Build card paths
        const shapeToPath = (shape, value) => {
          const shapePrefix = shape.charAt(0).toUpperCase() + shape.slice(1);
          // Note: The 0 cards use (1) instead of (2)
          const suffix = value === 0 ? '(1)' : '(2)';
          return `Assets/Cards/Numbers/${shape.toLowerCase()}/${shapePrefix}_${value}${suffix}.webp`;
        };
        
        const shapeToIcon = (shape) => {
          const icons = {
            'Circle': 'Assets/UI/Icons/Circle Card Icon.webp',
            'Square': 'Assets/UI/Icons/Square Card Icon.webp',
            'Triangle': 'Assets/UI/Icons/Triangle Icon.webp',
            'Star': 'Assets/UI/Icons/Star Card Icon.webp'
          };
          return icons[shape] || '';
        };
        
        // Build floor card
        const floorCard = shapeToPath(pattern.floorShape.toLowerCase(), floorValue);
        const floorIcon = shapeToIcon(pattern.floorShape);
        
        // Build match cards
        const matchCards = pattern.matchShapes.map(shape => ({
          path: shapeToPath(shape.toLowerCase(), floorValue),
          shape: shape.toLowerCase(),
          icon: shapeToIcon(shape)
        }));
        
        // Define filler card pools
        const fillerPoolA = [
          'Assets/Cards/Globals/Power/ActionCard_Power(4 Count).webp',
          'Assets/Cards/Numbers/Triangle/Triangle_4(2).webp',
          'Assets/Cards/Numbers/Circle/Circle_9(2).webp',
          'Assets/Cards/Numbers/Star/Star_3(2).webp',
          'Assets/Cards/Numbers/Square/Square_6(2).webp'
        ];
        
        const fillerPoolB = [
          'Assets/Cards/Numbers/Triangle/Triangle_Freeze(1).webp',
          'Assets/Cards/Numbers/Star/Star_2(2).webp',
          'Assets/Cards/Numbers/Circle/Circle_5(2).webp',
          'Assets/Cards/Numbers/Square/Square_T2(1).webp',
          'Assets/Cards/Globals/Power/ActionCard_Power(4 Count).webp'
        ];
        
        // Pick random fillers that don't match the floor value
        const fillerCards = [];
        const combinedFiller = [...fillerPoolA, ...fillerPoolB];
        
        for (let i = 0; i < 7 - M; i++) {
          let fillerCard;
          let attempts = 0;
          do {
            fillerCard = combinedFiller[Math.floor(Math.random() * combinedFiller.length)];
            // Skip if it's a number card with matching value
            const valueMatch = fillerCard.match(/_([0-9])\(/);
            const fillerValue = valueMatch ? parseInt(valueMatch[1]) : -1;
            attempts++;
            if (fillerValue !== floorValue || attempts > 10) break;
          } while (attempts < 10);
          fillerCards.push(fillerCard);
        }
        
        // Build full hand and randomize order
        const allHandCards = [
          ...matchCards.map(mc => mc.path),
          ...fillerCards
        ];
        
        // Shuffle hand
        for (let i = allHandCards.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [allHandCards[i], allHandCards[j]] = [allHandCards[j], allHandCards[i]];
        }
        
        // Find match card indices after shuffle
        const matchIndices = matchCards.map(mc => allHandCards.indexOf(mc.path));
        
        // Ensure hand has exactly 7 cards
        const handCards = allHandCards.slice(0, 7);
        while (handCards.length < 7) {
          const randomFiller = combinedFiller[Math.floor(Math.random() * combinedFiller.length)];
          handCards.push(randomFiller);
        }
        
        return {
          M,
          floorCard,
          floorIcon,
          floorValue,
          matchCards,
          matchIndices: matchCards.map(mc => handCards.indexOf(mc.path)),
          handCards
        };
      };
      
      let loopInterval = null;
      let phaseTimeouts = [];
      
      const clearAllTimeouts = () => {
        phaseTimeouts.forEach(t => clearTimeout(t));
        phaseTimeouts = [];
        if (loopInterval && loopInterval.timeout) {
          clearTimeout(loopInterval.timeout);
          loopInterval = null;
        }
      };
      
      const runValueMatchLoop = () => {
        clearAllTimeouts();
        
        const state = generateSlide4ValueMatchState();
        const { M, floorCard, floorIcon, floorValue, matchCards, matchIndices, handCards } = state;
        
        const handImgs = handFan.querySelectorAll('.tutHand4');
        const ghosts = [playGhost1, playGhost2, playGhost3];
        
        // Reset all
        handImgs.forEach((img, i) => {
          img.src = handCards[i];
          img.classList.remove('tutHidden4', 'tutDim4');
        });
        
        ghosts.forEach(g => {
          g.classList.remove('tutAnimate4');
          g.style.display = 'none';
        });
        
        floorFace.src = floorCard;
        shapeIcon.src = floorIcon;
        const counterNum = counter.querySelector('.tutCounterNum');
        if (counterNum) counterNum.textContent = '0';
        
        // Apply styling: match cards full color, others desaturated
        handImgs.forEach((img, i) => {
          if (!matchIndices.includes(i)) {
            img.classList.add('tutDim4');
          }
        });
        
        // Phase 0: Preview (2.0s)
        let elapsed = 2000;
        
        // Phase 1: Play sequence (each card 1.2s)
        for (let i = 0; i < M; i++) {
          window.__tutorialDemoController.registerTimer(setTimeout(() => {
            const matchIdx = matchIndices[i];
            const ghost = ghosts[i];
            const playedCard = matchCards[i];
            
            // Setup ghost
            ghost.src = playedCard.path;
            ghost.style.display = 'block';
            
            // Get hand card position
            const handCard = handImgs[matchIdx];
            if (handCard) {
              const computedStyle = window.getComputedStyle(handCard);
              ghost.style.setProperty('--ghost-tx', computedStyle.getPropertyValue('--tx') || '0px');
              ghost.style.setProperty('--ghost-ty', computedStyle.getPropertyValue('--ty') || '0px');
              ghost.style.setProperty('--ghost-rot', computedStyle.getPropertyValue('--rot') || '0deg');
            }
            
            // Trigger animation
            window.__tutorialDemoController.registerTimer(setTimeout(() => ghost.classList.add('tutAnimate4'), 50));
            
            // Update floor and hide hand card after animation
            window.__tutorialDemoController.registerTimer(setTimeout(() => {
              floorFace.src = playedCard.path;
              shapeIcon.src = playedCard.icon;
              const counterNum = counter.querySelector('.tutCounterNum');
              if (counterNum) counterNum.textContent = String(i + 1);
              if (handCard) handCard.classList.add('tutHidden4');
              ghost.style.display = 'none';
            }, 800));
          }, elapsed));
          
          elapsed += 1200;
        }
        
        // Phase 2: Final hold (2.0s) - already at final state
        // Loop restarts after total time
      };
      
      // Start loop
      runValueMatchLoop();
      
      // Calculate loop time based on current M value
      const getLoopTime = () => {
        const state = generateSlide4ValueMatchState();
        return 2000 + (state.M * 1200) + 2000; // 2s preview + M*1.2s play + 2s hold
      };
      
      // Setup continuous looping with dynamic timing - Register with controller
      const scheduleNextLoop = () => {
        // GUARD: Stop if this slide is no longer active
        if (!isSlideActive('two_number_special')) return;
        
        const currentLoopTime = 2000 + (3 * 1200) + 2000; // Use max time for safety (7.6s)
        const timeoutId = setTimeout(() => {
          runValueMatchLoop();
          scheduleNextLoop();
        }, currentLoopTime);
        window.__tutorialDemoController.registerTimer(timeoutId);
      };
      
      // Start the loop
      scheduleNextLoop();
      
      panel.appendChild(container);
      return;
    }
  });
  
  panel.appendChild(row);
}

function openTutorial() {
  console.log('=== openTutorial() called ===');
  const overlay = document.getElementById('tutorialOverlay');
  console.log('Overlay element found:', !!overlay);
  
  if (!overlay) {
    console.error('Tutorial overlay element not found');
    return;
  }
  
  console.log('Overlay classes before:', overlay.className);
  tutorialData.isOpen = true;
  tutorialData.currentSlide = 0;
  overlay.classList.remove('isHidden');
  overlay.setAttribute('aria-hidden', 'false');
  console.log('Overlay classes after:', overlay.className);
  console.log('Overlay computed display:', window.getComputedStyle(overlay).display);
  console.log('Overlay computed opacity:', window.getComputedStyle(overlay).opacity);
  console.log('Overlay computed visibility:', window.getComputedStyle(overlay).visibility);
  
  // Log diagnostic if debug parameter set
  if (new URLSearchParams(window.location.search).has('tutorialDebug')) {
    console.log('%c[TUTORIAL DEBUG] ANIMATION CLEANUP DIAGNOSTIC', 'background: #ff6b6b; color: white; padding: 4px 8px; border-radius: 3px;');
    console.table({
      'Slide 3 Interval': 'setInterval every 9s (NOT CLEARED ON SLIDE CHANGE)',
      'Operations Timeouts': 'animationTimeouts[] (CLEANUP LISTENER NEVER TRIGGERED)',
      'Slide 4 Timeouts': 'scheduleNextLoop() recursive (SAME CLEANUP ISSUE)',
      'Cleanup Dispatch': 'updateTutorialSlide() DOES NOT dispatch tutorialSlideExit',
      'Result': 'Old slide animations continue running in background'
    });
  }
  
  updateTutorialSlide();
  
  console.log('Tutorial opened - overlay should now be visible');
}

function closeTutorial() {
  const overlay = document.getElementById('tutorialOverlay');
  if (!overlay) return;
  
  // Stop all tutorial animations/timers before hiding
  stopTutorialAll();
  
  tutorialData.isOpen = false;
  overlay.classList.add('isHidden');
  overlay.setAttribute('aria-hidden', 'true');
  localStorage.setItem('compound_tutorial_seen', '1');
}

function updateTutorialSlide() {
  const slide = tutorialData.content[tutorialData.currentSlide];
  if (!slide) return;
  
  // DISPATCH CLEANUP EVENT to stop all prior slide animations
  // This must happen BEFORE clearing the DOM so listeners can still access elements
  const panel = document.getElementById('tutorialVisualPanel');
  if (panel && tutorialData.lastSlideId && tutorialData.lastSlideId !== slide.id) {
    panel.dispatchEvent(new CustomEvent('tutorialSlideExit', { 
      detail: { from: tutorialData.lastSlideId, to: slide.id }
    }));
  }
  
  // Track the slide we're leaving
  tutorialData.lastSlideId = slide.id;
  
  // STOP ALL PREVIOUS SLIDE DEMOS BEFORE STARTING NEW ONE
  window.__tutorialDemoController.stopAll();
  window.__tutorialDemoController.setActive(slide.id);
  
  // Toggle slide-specific class for custom styling
  const overlay = document.getElementById('tutorialOverlay');
  if (overlay) {
    overlay.classList.toggle('tutSlideObjective', slide.id === 'objective');
  }
  
  // STEP A: Get all required elements by ID (authoritative retrieval)
  const titleEl = document.getElementById('tutorialTitle');
  const contentEl = document.getElementById('tutorialContent');
  const backBtn = document.getElementById('tutorialBackBtn');
  const nextBtn = document.getElementById('tutorialNextBtn');
  const playBtn = document.getElementById('tutorialPlayBtn');
  const iconImg = document.getElementById('tutorialIconImg');
  const exampleRow = document.getElementById('tutorialExampleRow');
  
  // Render title safely with slide number prefix
  if (titleEl) {
    titleEl.textContent = `#${tutorialData.currentSlide + 1} ${slide.title}`;
  }
  
  // STEP B: Render title + lines safely in content
  if (contentEl) {
    contentEl.innerHTML = '';
    
    // Add icon if it exists
    if (slide.iconSrc && slide.iconSrc !== '' && iconImg) {
      iconImg.src = slide.iconSrc;
      iconImg.style.display = 'block';
      contentEl.appendChild(iconImg);
    } else if (iconImg) {
      iconImg.style.display = 'none';
    }
    
    // Add text lines from slide.lines array
    if (slide.lines && slide.lines.length > 0) {
      const linesHtml = slide.lines.map(line => `<p>${line}</p>`).join('');
      const linesDiv = document.createElement('div');
      linesDiv.innerHTML = linesHtml;
      contentEl.appendChild(linesDiv);
    }
    
    // Add example row
    if (exampleRow) {
      contentEl.appendChild(exampleRow);
      exampleRow.innerHTML = '';
      if (slide.example && slide.example.length > 0) {
        slide.example.forEach(item => {
          if (item.type === 'icon') {
            const img = document.createElement('img');
            img.src = item.src;
            img.className = 'exampleChipIcon';
            exampleRow.appendChild(img);
          } else if (item.type === 'text') {
            const chip = document.createElement('span');
            chip.className = 'exampleChipText';
            chip.textContent = item.value;
            exampleRow.appendChild(chip);
          } else if (item.type === 'num') {
            const chip = document.createElement('span');
            chip.className = 'exampleChipNum';
            chip.textContent = item.value;
            exampleRow.appendChild(chip);
          } else if (item.type === 'arrow') {
            const chip = document.createElement('span');
            chip.className = 'exampleChipArrow';
            chip.textContent = '→';
            exampleRow.appendChild(chip);
          }
        });
        exampleRow.style.display = 'flex';
      } else {
        exampleRow.style.display = 'none';
      }
    }
  }
  
  // Update visual panel (left side)
  renderVisualPanel(slide);
  
  // Update button states
  if (backBtn) {
    backBtn.disabled = tutorialData.currentSlide === 0;
    backBtn.style.opacity = tutorialData.currentSlide === 0 ? '0.4' : '1';
    backBtn.style.cursor = tutorialData.currentSlide === 0 ? 'not-allowed' : 'pointer';
  }
  
  // Show Next or Play Now based on slide
  const isLastSlide = tutorialData.currentSlide === tutorialData.content.length - 1;
  if (nextBtn && playBtn) {
    if (isLastSlide) {
      nextBtn.style.display = 'none';
      playBtn.style.display = 'block';
    } else {
      nextBtn.style.display = 'block';
      playBtn.style.display = 'none';
    }
  }
}

// Debounce for slide navigation to prevent accidental double-clicks
let slideNavLastClick = 0;
const slideNavDebounceMs = 400; // Minimum time between slide changes

function prevTutorialSlide() {
  const now = Date.now();
  if (now - slideNavLastClick < slideNavDebounceMs) return; // Ignore rapid clicks
  slideNavLastClick = now;
  
  if (tutorialData.currentSlide > 0) {
    tutorialData.currentSlide--;
    updateTutorialSlide();
  }
}

function nextTutorialSlide() {
  const now = Date.now();
  if (now - slideNavLastClick < slideNavDebounceMs) return; // Ignore rapid clicks
  slideNavLastClick = now;
  
  if (tutorialData.currentSlide < tutorialData.content.length - 1) {
    tutorialData.currentSlide++;
    updateTutorialSlide();
  }
}

function initTutorialControls() {
  const overlay = document.getElementById('tutorialOverlay');
  const closeBtn = document.getElementById('tutorialCloseBtn');
  const skipBtn = document.getElementById('tutorialSkipBtn');
  const playBtn = document.getElementById('tutorialPlayBtn');
  const backBtn = document.getElementById('tutorialBackBtn');
  const nextBtn = document.getElementById('tutorialNextBtn');
  
  // Close button: just close the tutorial
  if (closeBtn) {
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeTutorial();
    });
  }
  
  // Skip button: just close the tutorial, return to menu
  if (skipBtn) {
    skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeTutorial();
    });
  }
  
  // Back button: go to previous slide
  if (backBtn) {
    backBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      prevTutorialSlide();
    });
  }
  
  // Next button: go to next slide
  if (nextBtn) {
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      nextTutorialSlide();
    });
  }
  
  // Play Now button: on last slide, close and start game
  if (playBtn) {
    playBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      // Close tutorial
      closeTutorial();
      
      // Remove welcome overlay if it exists
      const welcomeOverlay = document.querySelector('.welcomeOverlay');
      if (welcomeOverlay) {
        welcomeOverlay.remove();
      }
      
      // Start game sequence with player name from localStorage
      const playerName = localStorage.getItem('playerName') || 'Player Uno';
      if (typeof window.startGameSequence === 'function') {
        window.startGameSequence(playerName);
      } else {
        // Fallback if function not in scope
        console.error('startGameSequence not available, calling startNewGame directly');
        startNewGame();
      }
    });
  }
  
  // Backdrop click (outside card): close tutorial
  if (overlay) {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        closeTutorial();
      }
    });
  }
  
  // ESC key: close tutorial
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && tutorialData.isOpen) {
      closeTutorial();
    }
  });
  
  // Expose for debugging
  window.openTutorial = openTutorial;
  window.closeTutorial = closeTutorial;
}

// Map card data to appropriate Playicon filename

function getPlayIcon(card) {
  if (!card) return null;
  
  const { type, action, op, shape } = card;
  
  // Number cards: show the active shape icon
  if (type === 'number' && shape) {
    const shapeCapitalized = shape.charAt(0).toUpperCase() + shape.slice(1);
    return `Assets/UI/Playicons/${shapeCapitalized}ShapeActive.webp`;
  }
  
  // Action cards: Take, Freeze, Unfreeze
  if (type === 'action') {
    if (action === 'take1' && shape) {
      // Take 1 + shape
      const shapeCapitalized = shape.charAt(0).toUpperCase() + shape.slice(1);
      return `Assets/UI/Playicons/Take 1 ${shapeCapitalized}.webp`;
    }
    if (action === 'take2' && shape) {
      // Take 2 + shape
      const shapeCapitalized = shape.charAt(0).toUpperCase() + shape.slice(1);
      return `Assets/UI/Playicons/Take 2 ${shapeCapitalized}.webp`;
    }
    if (action === 'freeze' && shape) {
      // Freeze + shape (all lowercase in filename)
      return `Assets/UI/Playicons/freeze${shape.toLowerCase()}.webp`;
    }
    if (action === 'unfreeze' && shape) {
      // Unfreeze + shape (all lowercase in filename)
      return `Assets/UI/Playicons/unfreeze${shape.toLowerCase()}.webp`;
    }
  }
  
  // Power cards
  if (type === 'power' && shape) {
    const shapeCapitalized = shape.charAt(0).toUpperCase() + shape.slice(1);
    return `Assets/UI/Playicons/Power ${shapeCapitalized}.webp`;
  }
  
  // Swap Reverse and Swap Hand
  if (type === 'swap') {
    // Check for swap action type from state (determine via context at call site)
    // Default to showing generic swap icon if available, otherwise reverse
    // Note: caller should provide context on which swap type is active
    return null; // Will handle swap separately in showCardIcon
  }
  
  // Operation cards
  if (type === 'op') {
    if (op === 'add') return 'Assets/UI/Playicons/addOperation.webp';
    if (op === 'sub') return 'Assets/UI/Playicons/SubtractOperation.webp';
    if (op === 'mul') return 'Assets/UI/Playicons/MultiplyOperation.webp';
  }
  
  return null;
}

// Show appropriate icon for a card, replacing the COMPOUND logo
// Card can be a full card object OR a string for backward compatibility (swap/power/etc)
function showCardIcon(cardOrType, swapType = null) {
  const recentLogo = document.getElementById('recentLogo');
  if (!recentLogo) return;
  
  // Clear any existing timeout to prevent auto-revert while card is active
  if (logoTimeout) {
    clearTimeout(logoTimeout);
    logoTimeout = null;
  }
  
  // Show the logo element
  recentLogo.style.display = 'block';
  
  let iconPath = null;
  
  // Handle string input (backward compatibility for 'power', 'swap' calls)
  if (typeof cardOrType === 'string') {
    if (cardOrType === 'power') {
      iconPath = 'Assets/UI/Globals/Power Icon.webp';
    } else if (cardOrType === 'swap') {
      // Determine swap type from state if available
      if (swapType === 'reverse' || state?.swapReverseActive) {
        iconPath = 'Assets/UI/Playicons/Swapreverse.webp';
      } else {
        iconPath = 'Assets/UI/Playicons/Swaphand.webp';
      }
    } else if (cardOrType === 'freeze') {
      iconPath = 'Assets/UI/Icons/Freeze Icon.webp';
    } else if (cardOrType === 'take1') {
      iconPath = 'Assets/UI/Icons/Take 1 Icon.webp';
    } else if (cardOrType === 'take2') {
      iconPath = 'Assets/UI/Icons/Take 2 Icon.webp';
    }
  } else {
    // Handle full card object
    iconPath = getPlayIcon(cardOrType);
    
    // Special handling for swap: check global state for context
    if (cardOrType.type === 'swap') {
      if (state?.swapReverseActive) {
        iconPath = 'Assets/UI/Playicons/Swapreverse.webp';
      } else {
        iconPath = 'Assets/UI/Playicons/Swaphand.webp';
      }
    }
  }
  
  if (iconPath) {
    recentLogo.src = iconPath;
  }
  
  // DO NOT auto-revert to logo after delay - keep icon visible until next card or game end
  // Icons will only be reverted by explicit revertLogoToDefault() call or win/game over
}

// Show floor card icon in logo slot when floor card is revealed (UI only, before any player plays)
function showFloorCardIcon(card, forceUpdate = false) {
  if (!card) return;
  
  const recentLogo = document.getElementById('recentLogo');
  if (!recentLogo) return;
  
  // Only show floor icon if no player-played icon is currently active
  // (Don't override showCardIcon() calls from player actions)
  // We check if the logo shows the default COMPOUND logo
  // If forceUpdate is true, always update (used after swap reverse to restore floor icon)
  if (forceUpdate || (recentLogo.src && recentLogo.src.includes('Logo.webp'))) {
    let iconPath = getPlayIcon(card);
    if (card.type === 'power') {
      iconPath = iconPath || 'Assets/UI/Globals/Power Icon.webp';
    } else if (card.type === 'swap') {
      iconPath = iconPath || 'Assets/UI/Globals/Swap Icon.webp';
    }
    if (iconPath) {
      recentLogo.src = iconPath;
      recentLogo.style.display = 'block';
      
      // Reveal turn indicators now that floor card icon is shown
      document.body.classList.remove('turnIndicatorsHidden');
      turnIndicatorEnabled = true;
      render(); // Re-render to show indicator for whoever's turn it is
    }
  }
}

// Revert logo to default COMPOUND logo (called on game end)
function revertLogoToDefault() {
  const recentLogo = document.getElementById('recentLogo');
  if (!recentLogo) return;
  
  if (logoTimeout) {
    clearTimeout(logoTimeout);
    logoTimeout = null;
  }
  
  recentLogo.src = 'Assets/UI/Logo/Logo.webp';
}

// Update superscript badge based on game state
function updateSuperscriptBadge(state) {
  // Badge message system disabled
  const badge = document.getElementById('superscriptBadge');
  if (badge) badge.style.display = 'none';
  return;
}

// ========== REVERSE DIRECTION INDICATOR ==========
// Shows "REVERSE PLAYED" with direction arrow when swap reverse is used in multiplayer
let reverseIndicatorActive = false;

function showReverseIndicator(direction) {
  // Only show in multiplayer (3+ players) - in 2P the skip is more relevant
  if (!state || state.players.length < 3) return;
  
  hideReverseIndicator(); // Clear any existing
  
  const logoContainer = document.querySelector('.logoContainer');
  if (!logoContainer) return;
  
  // Direction: 1 = clockwise, -1 = counter-clockwise
  const arrow = direction === 1 ? '↻' : '↺';
  const dirText = direction === 1 ? 'CLOCKWISE' : 'COUNTER';
  
  const overlay = document.createElement('div');
  overlay.className = 'reverseIndicatorOverlay';
  overlay.id = 'reverseIndicatorOverlay';
  overlay.innerHTML = `
    <div class="reverseIndicatorContent">
      <span class="reverseIndicatorArrow">${arrow}</span>
      <span>REVERSE</span>
    </div>
  `;
  
  logoContainer.appendChild(overlay);
  reverseIndicatorActive = true;
}

function hideReverseIndicator() {
  const existing = document.getElementById('reverseIndicatorOverlay');
  if (existing) {
    existing.remove();
  }
  reverseIndicatorActive = false;
}

// Turn Action Message - shows what each player did, stays until next play
let turnMessageTimer = null;

function showTurnActionMessage(message, isIdlePrompt = false, useHTML = false) {
  const timings = getSpeedTimings();
  if (timings.turnMessageDuration === 0) return; // No messages at fast speed
  
  const container = document.querySelector('.centerZone') || document.body;
  
  // Check if message element already exists
  let msgEl = document.getElementById('turnActionMessage');
  
  if (!msgEl) {
    // Create new message element
    msgEl = document.createElement('div');
    msgEl.id = 'turnActionMessage';
    msgEl.className = 'turnActionMessage';
    container.appendChild(msgEl);
    // Trigger animation
    setTimeout(() => msgEl.classList.add('visible'), 10);
  }
  
  // Update message content - use innerHTML for messages with shape icons
  if (useHTML) {
    msgEl.innerHTML = message;
  } else {
    msgEl.textContent = message;
  }
  
  // Check table color slider value for light/dark theme
  const tableSlider = document.getElementById('tableColorSlider');
  const sliderValue = tableSlider ? parseFloat(tableSlider.value) : 0;
  const useDarkText = sliderValue >= 75;
  
  // Reset styles based on theme and message type
  if (useDarkText) {
    // Light background mode (slider >= 75%) - use black text on white bg
    msgEl.style.color = '#000000';
    msgEl.style.background = 'rgba(255, 255, 255, 0.85)';
    msgEl.style.borderColor = 'rgba(0, 0, 0, 0.3)';
    msgEl.style.textShadow = 'none';
  } else if (isIdlePrompt) {
    // Yellow highlight for idle prompts
    msgEl.style.color = '#facc15';
    msgEl.style.background = '';
    msgEl.style.borderColor = 'rgba(250, 204, 21, 0.5)';
    msgEl.style.textShadow = '0 0 8px rgba(250, 204, 21, 0.6)';
  } else {
    // Default cyan color for play messages
    msgEl.style.color = '#a5f3fc';
    msgEl.style.background = '';
    msgEl.style.borderColor = 'rgba(94, 234, 212, 0.4)';
    msgEl.style.textShadow = '0 0 8px rgba(94, 234, 212, 0.5)';
  }
  
  // Message stays until next player plays (no auto-hide timer)
}

// Generate turn action message for any player's move
function showMoveMessage(playerId, move, card, extraInfo = {}) {
  const timings = getSpeedTimings();
  if (timings.turnMessageDuration === 0) return; // No messages at fast speed
  
  const playerName = playerId === 0 ? 'You' : (state.players[playerId]?.name || `Player ${playerId + 1}`);
  const verb = playerId === 0 ? '' : 's'; // "You drew" vs "CPU 2 draws" -> actually keep past tense for all
  let turnMsg = null;
  
  // Helper to get shape icon HTML
  const getShapeIcon = (shape) => {
    const iconPaths = {
      'circle': 'Assets/UI/Icons/Circle Card Icon.webp',
      'triangle': 'Assets/UI/Icons/Triangle Icon.webp',
      'square': 'Assets/UI/Icons/Square Card Icon.webp',
      'star': 'Assets/UI/Icons/Star Card Icon.webp'
    };
    const path = iconPaths[shape];
    if (path) {
      return `<img src="${path}" class="turnMsgIcon" alt="${shape}">`;
    }
    return shapeDisplay(shape);
  };
  
  if (move.kind === "DRAW") {
    // Check if player was frozen
    if (extraInfo.wasFrozen) {
      turnMsg = `${playerName} ${playerId === 0 ? 'are' : 'is'} frozen and drew a card`;
    } else {
      turnMsg = `${playerName} drew a card`;
    }
  } else if (move.kind === "DRAW_STACK") {
    const drawCount = extraInfo.takeCount || state.pendingTakeCount || 1;
    turnMsg = `${playerName} took ${drawCount} card${drawCount > 1 ? 's' : ''}`;
  } else if (move.kind === "SWAP_BURN") {
    turnMsg = `${playerName} traded Swap for a new card`;
  } else if (move.kind === "PLAY" && card) {
    if (card.type === 'swap') {
      // Swap messages handled separately (reverse indicator or swap hand)
      turnMsg = null;
    } else if (card.type === 'op') {
      // Get the floor number and shape for context
      const floorNum = state.floorNumber != null ? state.floorNumber : '?';
      const floorShape = state.floorShape;
      const floorShapeIcon = floorShape ? getShapeIcon(floorShape) : '';
      const cardShapeIcon = card.shape ? getShapeIcon(card.shape) : '';
      const cardValue = card.value != null ? card.value : '?';
      
      if (card.op === 'add') {
        turnMsg = `${playerName} added ${floorNum} ${floorShapeIcon} plus ${cardValue} ${cardShapeIcon}`;
      } else if (card.op === 'sub') {
        turnMsg = `${playerName} subtracted ${floorNum} ${floorShapeIcon} minus ${cardValue} ${cardShapeIcon}`;
      } else if (card.op === 'mul') {
        turnMsg = `${playerName} multiplied ${floorNum} ${floorShapeIcon} times ${cardValue} ${cardShapeIcon}`;
      }
    } else if (card.type === 'number') {
      const shapeIcon = getShapeIcon(card.shape);
      turnMsg = `${playerName} played ${card.value} ${shapeIcon}`;
    } else if (card.type === 'action') {
      if (card.action === 'freeze') {
        const shapeIcon = getShapeIcon(card.shape);
        turnMsg = `${playerName} played Freeze ${shapeIcon}`;
      } else if (card.action === 'take1') {
        turnMsg = `${playerName} played Take 1`;
      } else if (card.action === 'take2') {
        turnMsg = `${playerName} played Take 2`;
      }
    } else if (card.type === 'power') {
      // Power changes floor to the card's shape
      const shapeIcon = getShapeIcon(card.shape);
      turnMsg = `${playerName} played Power ${shapeIcon}`;
    }
  } else if (move.kind === "PLAY_DOUBLE") {
    const cards = extraInfo.cards || [];
    const chosenShape = extraInfo.chosenShape;
    const value = cards.length > 0 ? cards[0].value : '?';
    const count = cards.length;
    const countWord = count === 3 ? 'triple' : 'double';
    
    // Build shape icons string - order cards with chosen shape last
    let shapeIcons = '';
    if (cards.length > 0 && chosenShape) {
      // Sort so chosen shape card is last
      const sortedCards = [...cards].sort((a, b) => {
        if (a.shape === chosenShape && b.shape !== chosenShape) return 1;
        if (b.shape === chosenShape && a.shape !== chosenShape) return -1;
        return 0;
      });
      shapeIcons = sortedCards.map(c => getShapeIcon(c.shape)).join(' ');
    } else if (cards.length > 0) {
      shapeIcons = cards.map(c => getShapeIcon(c.shape)).join(' ');
    }
    
    turnMsg = `${playerName} played ${countWord} ${value} ${shapeIcons}`;
  }
  
  if (turnMsg) {
    showTurnActionMessage(turnMsg, false, true); // true = useHTML
  }
}

function hideTurnActionMessage() {
  if (turnMessageTimer) {
    clearTimeout(turnMessageTimer);
    turnMessageTimer = null;
  }
  // Don't remove the message - it stays until replaced by showTurnActionMessage
  // Only clear the timer reference
}

// Fully remove turn action message (for new game reset)
function clearTurnActionMessage() {
  hideTurnActionMessage();
  const msgEl = document.getElementById('turnActionMessage');
  if (msgEl) {
    msgEl.remove();
  }
}

// Close game over modal if open
function closeGameOverModal() {
  const overlay = document.querySelector('.gameOverOverlay');
  if (overlay && overlay.parentNode) {
    overlay.parentNode.removeChild(overlay);
  }
}

// Player Idle Timer - shows prompt after 5 seconds of inactivity when player can only draw
let playerIdleTimer = null;

function startPlayerIdleTimer() {
  // Only start timer if it's the human player's turn
  if (!state || state.currentPlayer !== 0 || state.players[0]?.isCPU) return;
  
  // Clear any existing timer
  clearPlayerIdleTimer();
  
  // Start 5-second timer
  playerIdleTimer = setTimeout(() => {
    // Check again that it's still human's turn
    if (!state || state.currentPlayer !== 0) return;
    
    // Determine if player can play or needs to draw
    const legalPlays = getLegalPlays(state, 0);
    const canPlay = legalPlays.single.size > 0 || legalPlays.groups.length > 0;
    
    // Only show message if player can only draw (no playable cards)
    if (!canPlay) {
      showTurnActionMessage('You can only draw a card', true); // true = isIdlePrompt
    }
  }, 5000);
}

function clearPlayerIdleTimer() {
  if (playerIdleTimer) {
    clearTimeout(playerIdleTimer);
    playerIdleTimer = null;
  }
}

// Check if reverse indicator should be cleared - only when operation overlay appears
// (checkClearReverseIndicator is now called only from renderOpEquationOverlay)

// Hand Counter Visibility Management
let handCounterTimer = null;

function hideHandCounter() {
  const handInfo = document.querySelector('.handInfoBottom');
  if (handInfo) {
    handInfo.classList.remove('counterVisible');
  }
}

function showHandCounter() {
  const handInfo = document.querySelector('.handInfoBottom');
  if (handInfo) {
    handInfo.classList.add('counterVisible');
  }
}

function scheduleHandCounter(ms) {
  // Clear any pending timer
  if (handCounterTimer) {
    clearTimeout(handCounterTimer);
  }
  // Schedule show
  handCounterTimer = setTimeout(() => {
    showHandCounter();
    handCounterTimer = null;
  }, ms);
}

const MUSIC_PLAYLIST = [
  'Assets/UI/Tracks/i-love-my-8-bit-game-console-301272.mp3',
  'Assets/UI/Tracks/chiptune-arcade-game-music-457939.mp3',
  'Assets/UI/Tracks/game-8-bit-medium-328397.mp3',
  'Assets/UI/Tracks/level-ii-short-236120.mp3',
  'Assets/UI/Tracks/neon-gaming-128925.mp3',
  'Assets/UI/Tracks/old-computer-game-background-music-for-video-9463.mp3',
  'Assets/UI/Tracks/retro-arcade-game-music-408074.mp3',
  'Assets/UI/Tracks/water-chapter-reflections-beneath-368530.mp3'
];

// GAME LOGIC LOCKED � UI ONLY FROM HERE
const ui = {
  floorCard: document.getElementById("floorCard"),
  boardFloorStatusBadge: document.getElementById("boardFloorStatusBadge"),
  floorInfo: document.getElementById("floorInfo"),
  effectsMeta: document.getElementById("effectsMeta"),
  opDetail: document.getElementById("opDetail"),
  opResult: document.getElementById("opResult"),
  drawBtn: document.getElementById("drawBtn"),
  grabBtn: document.getElementById("grabBtn"),
  endBtn: document.getElementById("endBtn"),
  newBtn: document.getElementById("newBtn"),
  notice: document.getElementById("notice"),
  hand: document.getElementById("hand"),
  handCounter: document.getElementById("handCounter"),
  log: document.getElementById("log"),
  clearLogBtn: document.getElementById("clearLogBtn"),
  turnPill: document.getElementById("turnPill"),
  dirPill: document.getElementById("dirPill"),
  deckPill: document.getElementById("deckPill"),
  recentHistory: document.getElementById("recentHistory"),
  handPill: document.getElementById("handPill"),
  // welcome modal will be created dynamically
};

// Hand carousel state
let handStartIndex = 0;
const HAND_VISIBLE_COUNT = 7; // Show 7 cards per view
let handDisplayOrder = null;

// Recent UI timeline (UI-only state)
let recentTimeline = [];
let recentLastRecordedCard = null;
let recentLabelLocked = false;
let recentPendingOpHintIndex = null;

// Swap Reverse UI state (UI-only - delays direction icon until next play)
let pendingSwapReverseUi = {
  active: false,
  playedBy: null,
  floorCardAtTime: null,
  directionBeforeSwap: 1 // Store direction BEFORE swap for delayed icon
};

// Animation control - prevent jitter on re-renders
let hasDealtAnimationPlayed = false;
let openingDealStartAllowed = false;
let openingDealStartQueued = false;
let pendingOpeningDeal = null;

function triggerOpeningDealStart() {
  openingDealStartAllowed = true;

  if (typeof pendingOpeningDeal === 'function') {
    const run = pendingOpeningDeal;
    pendingOpeningDeal = null;
    openingDealStartQueued = false;
    run();
  }
}
let lastHandSize = 0;

// Animation sequencing for turn flow
let inputFrozen = false; // Freezes input during card animations
let animationInProgress = false; // Prevents nested animations

/* -------------------- DETERMINISTIC RNG FOR CARD DEALING -------------------- */

/**
 * Mulberry32: Simple deterministic PRNG
 * @param {number} seed
 * @returns {Function} rng() returns 0..1
 */
function mulberry32(seed) {
  return function() {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Global RNG instance (seeded once per deal animation)
let dealRNG = null;

// Card count for current deal (4-7 per player)
let dealCardCount = 7;

/**
 * Get random card count for this deal (4-7)
 * Called once at deal start
 */
function getRandomDealCardCount() {
  if (!dealRNG) initializeDealRNG();
  dealCardCount = 4 + Math.floor(dealRNG() * 4); // 4, 5, 6, or 7
  return dealCardCount;
}

/**
 * Initialize RNG for card dealing
 * Called at the start of the opening deal animation
 */
function initializeDealRNG() {
  const seed = Math.floor(Math.random() * 2147483647);
  dealRNG = mulberry32(seed);
  dealCardCount = 7; // reset default
}

/**
 * Get random parameters for a card ghost animation
 * 80% chance: apply toss effect with randomized spin, offset, duration
 * 20% chance: straight deal (no effect)
 * @returns {Object} { spinDegrees, spinDirection, arcHeight, offsetX, offsetY, durationVariance, hasEffect }
 */
function getRandomCardParams() {
  if (!dealRNG) initializeDealRNG();
  
  const rng = dealRNG;
  const hasEffect = rng() < 0.8; // 80% toss effect, 20% straight
  
  if (!hasEffect) {
    // Straight deal: no spin, no offset, no arc
    return {
      spinDegrees: 0,
      spinDirection: 1,
      arcHeight: 0,
      offsetX: 0,
      offsetY: 0,
      durationVariance: 0,
      hasEffect: false
    };
  }
  
  // 80% toss effect
  const spinRoll = rng();
  let spinDegrees;
  
  // 30% chance: no rotation (0°)
  // 70% chance: 30-250°
  if (spinRoll < 0.3) {
    spinDegrees = 0;
  } else {
    spinDegrees = 30 + (spinRoll - 0.3) / 0.7 * 220; // 30..250°
  }
  
  return {
    spinDegrees: spinDegrees,
    spinDirection: rng() > 0.5 ? 1 : -1,  // ±direction
    arcHeight: 8 + rng() * 14,             // 8..22px
    offsetX: (rng() - 0.5) * 20,           // ±10px
    offsetY: (rng() - 0.5) * 20,           // ±10px
    durationVariance: -25 + rng() * 70,    // -25..+45ms
    hasEffect: true
  };
}

/* -------------------- CARD ANIMATION -------------------- */

/**
 * Animates a winning card with a spin toss effect to the floor
 * The card spins/circles as if thrown, lands on floor, then floor updates
 * Returns a promise that resolves when animation completes
 */
/**
 * Animates the winning card with a spin toss effect to the floor
 * Works for both player and CPU wins, showing the actual last played card
 */
function animateWinningCardToFloor(isPlayer = true) {
  return new Promise((resolve) => {
    const floorCard = document.getElementById('floorCard');
    
    if (!floorCard || !state || !state.lastPlayedCard) {
      resolve();
      return;
    }
    
    inputFrozen = true;
    
    // Determine starting position based on who won BEFORE hiding cards
    let sourceRect;
    if (isPlayer) {
      // Player won - start from the LAST card in the player's hand (rightmost card)
      const playerHand = document.querySelector('.playerHand');
      const handCards = playerHand ? playerHand.querySelectorAll('.handCard') : [];
      if (handCards.length > 0) {
        // Get the last card element and its position
        const lastCard = handCards[handCards.length - 1];
        sourceRect = lastCard.getBoundingClientRect();
        
        // IMMEDIATELY hide the last card (it disappears before ghost appears)
        lastCard.style.opacity = '0';
        lastCard.style.visibility = 'hidden';
      } else {
        // Fallback to player zone if no cards visible
        const playerZone = document.querySelector('.playerZone') || document.querySelector('.playerHand');
        if (playerZone) {
          sourceRect = playerZone.getBoundingClientRect();
          sourceRect = {
            top: sourceRect.top,
            left: sourceRect.left + sourceRect.width / 2 - 60,
            width: 119,
            height: 158
          };
        }
      }
      
      // Also hide the entire hand after a brief moment (cards disappear as ghost card flies)
      const playerHandEl = document.querySelector('.playerHand');
      if (playerHandEl) {
        setTimeout(() => {
          playerHandEl.style.opacity = '0';
          playerHandEl.style.transition = 'opacity 0.15s ease-out';
        }, 50);
      }
    } else {
      // CPU won - start from opponent zone (top)
      const opponentZone = document.querySelector('.opponentZone');
      if (opponentZone) {
        sourceRect = opponentZone.getBoundingClientRect();
        sourceRect = {
          top: sourceRect.top,
          left: sourceRect.left + sourceRect.width / 2 - 60,
          width: 119,
          height: 158
        };
        
        // Hide opponent card count display immediately
        const cardCountDisplay = opponentZone.querySelector('.cardCount, .opponentCardCount');
        if (cardCountDisplay) {
          cardCountDisplay.style.opacity = '0';
        }
      }
    }
    
    if (!sourceRect) {
      inputFrozen = false;
      resolve();
      return;
    }
    
    const floorRect = floorCard.getBoundingClientRect();
    
    // Store current floor card content to restore during animation
    const originalFloorContent = floorCard.innerHTML;
    const originalFloorClass = floorCard.className;
    
    // Create ghost card element showing the winning card
    const winningCard = document.createElement('div');
    winningCard.style.position = 'fixed';
    winningCard.style.top = sourceRect.top + 'px';
    winningCard.style.left = sourceRect.left + 'px';
    winningCard.style.width = sourceRect.width ? sourceRect.width + 'px' : '119px';
    winningCard.style.height = sourceRect.height ? sourceRect.height + 'px' : '158px';
    winningCard.style.pointerEvents = 'none';
    winningCard.style.zIndex = '9999';
    winningCard.style.transition = 'none';
    winningCard.style.borderRadius = '12px';
    winningCard.style.boxShadow = '0 8px 24px rgba(0,0,0,0.4)';
    winningCard.style.transformOrigin = 'center center';
    
    // Get the actual card image path for the last played card
    const cardImagePath = getAssetPathForCard(state.lastPlayedCard);
    winningCard.style.backgroundImage = `url('${cardImagePath}')`;
    winningCard.style.backgroundSize = 'cover';
    winningCard.style.backgroundPosition = 'center';
    
    document.body.appendChild(winningCard);
    
    const deltaX = floorRect.left + floorRect.width/2 - sourceRect.left - (sourceRect.width ? sourceRect.width/2 : 60);
    const deltaY = floorRect.top + floorRect.height/2 - sourceRect.top - (sourceRect.height ? sourceRect.height/2 : 79);
    
    // Spin direction based on player (player spins clockwise, CPU counter-clockwise)
    const spinDirection = isPlayer ? 720 : -720;
    
    // Spin animation - ghost card flies to floor
    setTimeout(() => {
      winningCard.style.transition = 'all 0.6s cubic-bezier(0.2, 0.8, 0.3, 1)';
      winningCard.style.transform = `translate(${deltaX}px, ${deltaY}px) scale(0.9) rotateZ(${spinDirection}deg)`;
      winningCard.style.opacity = '1';
    }, 10);
    
    // When ghost card reaches the floor (at ~500ms), UPDATE the floor card to show the winning card
    setTimeout(() => {
      // Update floor card to show the winning card face
      floorCard.innerHTML = '';
      floorCard.className = 'floorCard hasImage';
      const img = document.createElement('img');
      img.src = cardImagePath;
      img.className = 'cardImg';
      img.alt = state.lastPlayedCard ? cardShort(state.lastPlayedCard) : 'Winning card';
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:inherit;';
      floorCard.appendChild(img);
    }, 500);
    
    // Fade out ghost card after it "lands"
    setTimeout(() => {
      winningCard.style.transition = 'all 0.2s ease-out';
      winningCard.style.transform = `translate(${deltaX}px, ${deltaY}px) scale(0.7) rotateZ(${spinDirection}deg)`;
      winningCard.style.opacity = '0';
    }, 550);
    
    // Remove ghost card and resolve
    setTimeout(() => {
      if (winningCard.parentNode) {
        winningCard.parentNode.removeChild(winningCard);
      }
      inputFrozen = false;
      resolve();
    }, 750);
  });
}

/**
 * Animates a card flying from source position to floor position
 * Returns a promise that resolves when animation completes
 * Supports strict ordering: freezes input, animates, unfreezes
 */
function animateCardToFloor(cardElement, freezeInputDuring = false) {
  return new Promise((resolve) => {
    if (!cardElement || !ui.floorCard) {
      resolve();
      return;
    }
    
    if (freezeInputDuring) inputFrozen = true;
    
    const sourceRect = cardElement.getBoundingClientRect();
    const floorRect = ui.floorCard.getBoundingClientRect();
    
    // Hide the original card immediately when clicked (card disappears from hand)
    cardElement.style.opacity = '0';
    cardElement.style.transition = 'opacity 0.1s ease-out';
    
    // Clone the card element to animate
    const clone = cardElement.cloneNode(true);
    clone.style.position = 'fixed';
    clone.style.top = sourceRect.top + 'px';
    clone.style.left = sourceRect.left + 'px';
    clone.style.width = sourceRect.width + 'px';
    clone.style.height = sourceRect.height + 'px';
    clone.style.pointerEvents = 'none';
    clone.style.zIndex = '9999';
    clone.style.transition = 'none';
    clone.style.cursor = 'auto';
    clone.style.opacity = '1'; // Ensure clone is visible
    clone.classList.remove('dealAnimate');
    
    document.body.appendChild(clone);
    
    // Trigger animation after appending
    setTimeout(() => {
      const deltaX = floorRect.left - sourceRect.left;
      const deltaY = floorRect.top - sourceRect.top;
      
      clone.style.transition = 'all 0.35s cubic-bezier(0.4, 0, 0.2, 1)';
      clone.style.transform = `translate(${deltaX}px, ${deltaY}px) scale(0.8) rotateZ(12deg)`;
      clone.style.opacity = '0.6';
    }, 10);
    
    // Remove clone and resolve after animation completes
    setTimeout(() => {
      if (clone.parentNode) {
        clone.parentNode.removeChild(clone);
      }
      if (freezeInputDuring) inputFrozen = false;
      resolve();
    }, 350);
  });
}

/**
 * Animates a CPU card from the appropriate seat position to floor
 * Creates a temporary back-side card and animates it
 * @param {number} playerIndex - The player index (1, 2, or 3 for CPUs)
 */
function animateCPUCardToFloor(playerIndex) {
  return new Promise((resolve) => {
    const floorCard = document.getElementById('floorCard');
    const timings = getSpeedTimings();
    const animDuration = timings.ghostAnimation / 1000; // Convert ms to seconds
    
    if (!floorCard) {
      resolve();
      return;
    }
    
    // Determine source element based on player index and seat mapping
    const playerCount = state ? state.players.length : 2;
    const seatMap = getSeatMap(playerCount);
    
    let sourceElement = null;
    
    // Find which seat this player is in
    if (playerIndex === seatMap.seatTopIndex) {
      // Player is at top (opponent zone)
      sourceElement = document.querySelector('.opponentZone');
    } else if (playerIndex === seatMap.seatRightIndex) {
      // Player is at right seat
      sourceElement = document.querySelector('.seatRight');
    } else if (playerIndex === seatMap.seatLeftIndex) {
      // Player is at left seat
      sourceElement = document.querySelector('.seatLeft');
    }
    
    if (!sourceElement) {
      // Fallback to opponent zone if no match found
      sourceElement = document.querySelector('.opponentZone');
    }
    
    if (!sourceElement) {
      resolve();
      return;
    }
    
    const sourceRect = sourceElement.getBoundingClientRect();
    const floorRect = floorCard.getBoundingClientRect();
    
    // Create temporary back-side card element
    const backCard = document.createElement('div');
    backCard.style.position = 'fixed';
    backCard.style.top = (sourceRect.top + sourceRect.height / 2 - 79) + 'px'; // Center vertically
    backCard.style.left = (sourceRect.left + sourceRect.width / 2 - 60) + 'px'; // Center horizontally
    backCard.style.width = '119px';
    backCard.style.height = '158px';
    backCard.style.pointerEvents = 'none';
    backCard.style.zIndex = '9999';
    backCard.style.transition = 'none';
    backCard.style.backgroundImage = "url('Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp')";
    backCard.style.backgroundSize = 'cover';
    backCard.style.backgroundPosition = 'center';
    backCard.style.borderRadius = '12px';
    backCard.style.boxShadow = '0 4px 12px rgba(0,0,0,.25)';
    
    document.body.appendChild(backCard);
    
    // Trigger animation
    setTimeout(() => {
      const startX = sourceRect.left + sourceRect.width / 2 - 60;
      const startY = sourceRect.top + sourceRect.height / 2 - 79;
      const deltaX = floorRect.left - startX;
      const deltaY = floorRect.top - startY;
      
      backCard.style.transition = `all ${animDuration}s cubic-bezier(0.4, 0, 0.2, 1)`;
      backCard.style.transform = `translate(${deltaX}px, ${deltaY}px) scale(0.8) rotateZ(-12deg)`;
      backCard.style.opacity = '0.6';
    }, 10);
    
    // Remove and resolve after animation
    setTimeout(() => {
      if (backCard.parentNode) {
        backCard.parentNode.removeChild(backCard);
      }
      resolve();
    }, timings.ghostAnimation);
  });
}

/**
 * New game deck ceremony: animates ghost deck from draw pile to center and back
 * Runs once per new game, purely visual (no gameplay impact)
 * Returns a Promise that resolves when ceremony completes
 */
function playDeckCeremony() {
  return new Promise((resolve) => {
    const drawBtn = document.getElementById('drawBtn');
    const centerZone = document.querySelector('.centerZone');
    
    if (!drawBtn) {
      triggerOpeningDealStart();
      resolve();
      return;
    }
    
    // Capture real draw pile position
    const drawRect = drawBtn.getBoundingClientRect();
    
    // Create ghost deck element
    const ghost = document.createElement('div');
    ghost.classList.add('deckCeremonyGhost');
    ghost.style.position = 'fixed';
    ghost.style.top = drawRect.top + 'px';
    ghost.style.left = drawRect.left + 'px';
    ghost.style.width = drawRect.width + 'px';
    ghost.style.height = drawRect.height + 'px';
    ghost.style.zIndex = '10000';
    ghost.style.pointerEvents = 'none';
    ghost.style.backgroundImage = "url('Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp')";
    ghost.style.backgroundSize = 'cover';
    ghost.style.backgroundPosition = 'center';
    ghost.style.borderRadius = '12px';
    ghost.style.boxShadow = '0 8px 24px rgba(0,0,0,.4)';
    ghost.style.transition = 'none';
    ghost.style.transform = 'translate3d(0, 0, 0) scale(1)';
    
    document.body.appendChild(ghost);
    
    // Hide real draw pile
    drawBtn.classList.add('deckHiddenDuringCeremony');
    
    // Calculate center position (this is the deck ceremony "hold" point)
    let centerX = window.innerWidth / 2 - drawRect.width / 2;
    let centerY = window.innerHeight / 2 - drawRect.height / 2;
    
    if (centerZone) {
      const centerRect = centerZone.getBoundingClientRect();
      centerX = centerRect.left + centerRect.width / 2 - drawRect.width / 2;
      centerY = centerRect.top + centerRect.height / 2 - drawRect.height / 2;
    }
    
    // Store deck center-hold point as CSS variables for logo positioning
    const absoluteCenterX = window.innerWidth / 2;
    const absoluteCenterY = window.innerHeight / 2;
    if (centerZone) {
      const centerRect = centerZone.getBoundingClientRect();
      const logoCenterX = centerRect.left + centerRect.width / 2;
      const logoCenterY = centerRect.top + centerRect.height / 2;
      document.body.style.setProperty('--logoCX', logoCenterX + 'px');
      document.body.style.setProperty('--logoCY', logoCenterY + 'px');
    } else {
      document.body.style.setProperty('--logoCX', absoluteCenterX + 'px');
      document.body.style.setProperty('--logoCY', absoluteCenterY + 'px');
    }
    
    // Show logo now that vars are set
    document.body.classList.remove('logoPrelock');
    
    const deltaX = centerX - drawRect.left;
    const deltaY = centerY - drawRect.top;
    
    // Function to return ghost to draw pile and cleanup
    const returnGhost = () => {
      // Animate back to draw position
      ghost.style.transition = 'all 0.5s cubic-bezier(0.4, 0, 0.2, 1)';
      ghost.style.transform = 'translate3d(0, 0, 0) scale(1)';
      
      // After returning, overlap real deck before fading ghost
      setTimeout(() => {
        // End ceremony: reveal floor, draw, and logo
        document.body.classList.remove('openingCinematic');
        
        // Unhide real draw pile while ghost is still visible
        drawBtn.classList.remove('deckHiddenDuringCeremony');
        
        // Brief overlap to prevent 1-frame vanish
        setTimeout(() => {
          ghost.style.transition = 'opacity 0.12s ease-out';
          ghost.style.opacity = '0';
          
          const handleFadeEnd = () => {
            ghost.removeEventListener('transitionend', handleFadeEnd);
            if (ghost.parentNode) {
              ghost.parentNode.removeChild(ghost);
            }
            resolve();
          };
          ghost.addEventListener('transitionend', handleFadeEnd);
          
          // Fallback timeout in case transitionend doesn't fire
          setTimeout(() => {
            handleFadeEnd();
          }, 200);
        }, 100);
      }, 500);
    };
    
    // Store returnGhost function for later use
    ghost._returnGhost = returnGhost;
    
    // Double RAF to prevent flash/jump
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        // Animate to center with scale up
        const centerTravelDuration = 550;
        const earlyDealOffset = 100;
        ghost.style.transition = `all ${centerTravelDuration}ms cubic-bezier(0.4, 0, 0.2, 1)`;
        ghost.style.transform = `translate3d(${deltaX}px, ${deltaY}px, 0) scale(1.2)`;

        // When ghost reaches center, sometimes create duplicate rotating card
        setTimeout(() => {
          // Randomize whether the rotation animation happens
          if (Math.random() > 0.5) {
            // Create duplicate ghost at center position
            const duplicate = document.createElement('div');
            duplicate.style.position = 'fixed';
            duplicate.style.top = (drawRect.top + deltaY) + 'px';
            duplicate.style.left = (drawRect.left + deltaX) + 'px';
            duplicate.style.width = drawRect.width + 'px';
            duplicate.style.height = drawRect.height + 'px';
            duplicate.style.zIndex = '10001';
            duplicate.style.pointerEvents = 'none';
            duplicate.style.backgroundImage = "url('Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp')";
            duplicate.style.backgroundSize = 'cover';
            duplicate.style.backgroundPosition = 'center';
            duplicate.style.borderRadius = '12px';
            duplicate.style.boxShadow = '0 8px 24px rgba(0,0,0,.4)';
            duplicate.style.transformOrigin = 'center center';
            duplicate.style.transition = 'none';
            duplicate.style.transform = 'translate3d(0, 0, 0) scale(1)';
            
            document.body.appendChild(duplicate);
            
            // Randomize rotation direction: clockwise or counter-clockwise
            const isClockwise = Math.random() > 0.5;
            const rotationDirection = isClockwise ? 1 : -1;
            const rotationAmount = 360 * rotationDirection;
            
            // Trigger rotation animation after a frame
            requestAnimationFrame(() => {
              duplicate.style.transition = 'transform 0.37s cubic-bezier(0.4, 0, 0.2, 1)';
              duplicate.style.transform = `translate3d(0, 0, 0) scale(1.2) rotate(${rotationAmount}deg)`;
              
              // Remove duplicate after rotation completes
              setTimeout(() => {
                if (duplicate.parentNode) {
                  duplicate.parentNode.removeChild(duplicate);
                }
              }, 370);
            });
          }
        }, centerTravelDuration);

        // Start dealing slightly before arrival at center
        const earlyDealMs = Math.max(0, centerTravelDuration - earlyDealOffset);
        setTimeout(() => {
          triggerOpeningDealStart();
        }, earlyDealMs);
      });
    });
  });
}

/**
 * Animates a single card from deck center to its position in the hand
 * @param {HTMLElement} targetCard - The real card element in the hand
 * @param {number} delay - Delay before starting animation (ms)
 * @returns {Promise} Resolves when animation completes
 */
function animateDealCardToHand(targetCard, delay = 0) {
  return new Promise((resolve) => {
    setTimeout(() => {
      // Find deck center (use ceremony ghost if exists, otherwise viewport center)
      const ghosts = document.querySelectorAll('div[style*="BackCard COMPOUND"]');
      let deckCenterX = window.innerWidth / 2;
      let deckCenterY = window.innerHeight / 2;
      
      if (ghosts.length > 0) {
        const deckGhost = ghosts[0];
        const ghostRect = deckGhost.getBoundingClientRect();
        deckCenterX = ghostRect.left + ghostRect.width / 2;
        deckCenterY = ghostRect.top + ghostRect.height / 2;
      }
      
      // Get target card position
      const targetRect = targetCard.getBoundingClientRect();
      
      // Create ghost back card
      const ghost = document.createElement('div');
      ghost.style.position = 'fixed';
      ghost.style.top = (deckCenterY - targetRect.height / 2) + 'px';
      ghost.style.left = (deckCenterX - targetRect.width / 2) + 'px';
      ghost.style.width = targetRect.width + 'px';
      ghost.style.height = targetRect.height + 'px';
      ghost.style.zIndex = '9999';
      ghost.style.pointerEvents = 'none';
      ghost.style.backgroundImage = "url('Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp')";
      ghost.style.backgroundSize = 'cover';
      ghost.style.backgroundPosition = 'center';
      ghost.style.borderRadius = '12px';
      ghost.style.boxShadow = '0 4px 12px rgba(0,0,0,.25)';
      ghost.style.transition = 'none';
      ghost.style.transform = 'translate3d(0, 0, 0)';
      
      document.body.appendChild(ghost);
      
      // Calculate delta to target
      const deltaX = targetRect.left - (deckCenterX - targetRect.width / 2);
      const deltaY = targetRect.top - (deckCenterY - targetRect.height / 2);
      
      // Double RAF to prevent flash
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          // Animate to target
          ghost.style.transition = 'all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)';
          ghost.style.transform = `translate3d(${deltaX}px, ${deltaY}px, 0)`;
          
          // When animation completes, reveal real card and remove ghost
          setTimeout(() => {
            targetCard.classList.remove('cardHidden');
            if (ghost.parentNode) {
              ghost.parentNode.removeChild(ghost);
            }
            resolve();
          }, 400);
        });
      });
    }, delay);
  });
}

/**
 * Animate a single card from deck center to hand anchor pile (opening sequence)
 * @param {HTMLElement} targetCard - The real card element in the hand
 * @param {Object} anchorPos - { x, y } position of hand anchor pile
 * @param {number} delay - Delay before starting animation (ms)
 * @param {boolean} keepGhost - Whether to keep ghost at anchor for crossfade
 * @returns {Promise} Resolves with ghost element (or null) when animation completes
 */
function animateDealCardToPile(targetCard, anchorPos, delay = 0, keepGhost = false) {
  return new Promise((resolve) => {
    setTimeout(() => {
      // Find deck center (use ceremony ghost if exists)
      const deckCeremonyGhost = document.querySelector('.deckCeremonyGhost');
      const ghosts = document.querySelectorAll('div[style*="BackCard COMPOUND"]');
      let deckCenterX = window.innerWidth / 2;
      let deckCenterY = window.innerHeight / 2;
      
      if (deckCeremonyGhost) {
        const ghostRect = deckCeremonyGhost.getBoundingClientRect();
        deckCenterX = ghostRect.left + ghostRect.width / 2;
        deckCenterY = ghostRect.top + ghostRect.height / 2;
      } else if (ghosts.length > 0) {
        const ghostRect = ghosts[0].getBoundingClientRect();
        deckCenterX = ghostRect.left + ghostRect.width / 2;
        deckCenterY = ghostRect.top + ghostRect.height / 2;
      }
      
      // Get card dimensions
      const cardW = 119; // --cardW
      const cardH = 158; // --cardH
      
      // Get random parameters for this card
      const params = getRandomCardParams();
      
      // Create ghost back card at deck center
      const ghost = document.createElement('div');
      ghost.style.position = 'fixed';
      ghost.style.top = (deckCenterY - cardH / 2) + 'px';
      ghost.style.left = (deckCenterX - cardW / 2) + 'px';
      ghost.style.width = cardW + 'px';
      ghost.style.height = cardH + 'px';
      ghost.style.zIndex = '9999';
      ghost.style.pointerEvents = 'none';
      ghost.style.backgroundImage = "url('Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp')";
      ghost.style.backgroundSize = 'cover';
      ghost.style.backgroundPosition = 'center';
      ghost.style.borderRadius = '12px';
      ghost.style.boxShadow = '0 2px 6px rgba(0,0,0,.2)';
      ghost.style.transition = 'none';
      ghost.style.transform = 'translate3d(0, 0, 0)';
      
      document.body.appendChild(ghost);
      
      // Apply random offsets to landing position
      const targetX = anchorPos.x + params.offsetX;
      const targetY = anchorPos.y + params.offsetY;
      
      // Calculate delta to anchor pile (centered)
      const deltaX = targetX - (deckCenterX - cardW / 2);
      const deltaY = targetY - (deckCenterY - cardH / 2);
      
      // Duration with variance
      const baseDuration = 150;
      const duration = Math.max(100, baseDuration + params.durationVariance);
      
      // Double RAF to prevent flash
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          // Cubic bezier for curved motion
          const easing = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)';
          ghost.style.transition = `transform ${duration}ms ${easing}`;
          
          // Spin direction and amount
          const spin = params.spinDirection * params.spinDegrees;
          ghost.style.transform = `translate3d(${deltaX}px, ${deltaY}px, 0) rotateZ(${spin}deg)`;
          
          // Remove ghost when animation completes
          setTimeout(() => {
            if (!keepGhost) {
              if (ghost.parentNode) {
                ghost.parentNode.removeChild(ghost);
              }
              resolve(null);
              return;
            }
            resolve(ghost);
          }, duration);
        });
      });
    }, delay);
  });
}

/**
 * Animate a single card from deck center to opponent hand fan anchor.
 * Similar to animateDealCardToPile but for opponent hand.
 */
function animateDealCardToOpponent(delay = 0) {
  return new Promise((resolve) => {
    setTimeout(() => {
      // Find deck center (use ceremony ghost if exists)
      const deckCeremonyGhost = document.querySelector('.deckCeremonyGhost');
      const ghosts = document.querySelectorAll('div[style*="BackCard COMPOUND"]');
      let deckCenterX = window.innerWidth / 2;
      let deckCenterY = window.innerHeight / 2;
      
      if (deckCeremonyGhost) {
        const ghostRect = deckCeremonyGhost.getBoundingClientRect();
        deckCenterX = ghostRect.left + ghostRect.width / 2;
        deckCenterY = ghostRect.top + ghostRect.height / 2;
      } else if (ghosts.length > 0) {
        const ghostRect = ghosts[0].getBoundingClientRect();
        deckCenterX = ghostRect.left + ghostRect.width / 2;
        deckCenterY = ghostRect.top + ghostRect.height / 2;
      }
      
      // Get card dimensions
      const cardW = 119; // --cardW
      const cardH = 158; // --cardH
      
      // Get random parameters for this card
      const params = getRandomCardParams();
      
      // Create ghost back card at deck center
      const ghost = document.createElement('div');
      ghost.style.position = 'fixed';
      ghost.style.top = (deckCenterY - cardH / 2) + 'px';
      ghost.style.left = (deckCenterX - cardW / 2) + 'px';
      ghost.style.width = cardW + 'px';
      ghost.style.height = cardH + 'px';
      ghost.style.zIndex = '9999';
      ghost.style.pointerEvents = 'none';
      ghost.style.backgroundImage = "url('Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp')";
      ghost.style.backgroundSize = 'cover';
      ghost.style.backgroundPosition = 'center';
      ghost.style.borderRadius = '12px';
      ghost.style.boxShadow = '0 2px 6px rgba(0,0,0,.2)';
      ghost.style.transition = 'none';
      ghost.style.transform = 'translate3d(0, 0, 0)';
      
      document.body.appendChild(ghost);
      
      // Calculate opponent hand anchor position (center of opponentHand)
      const opponentHand = document.querySelector('.opponentHand');
      if (!opponentHand) {
        resolve(null);
        return;
      }
      
      const oppRect = opponentHand.getBoundingClientRect();
      const anchorX = oppRect.left + oppRect.width / 2 - cardW / 2;
      const anchorY = oppRect.top + oppRect.height / 2 - cardH / 2;
      
      // Apply random offsets to landing position
      const targetX = anchorX + params.offsetX;
      const targetY = anchorY + params.offsetY;
      
      // Calculate delta to anchor position
      const deltaX = targetX - (deckCenterX - cardW / 2);
      const deltaY = targetY - (deckCenterY - cardH / 2);
      
      // Duration with variance
      const baseDuration = 150;
      const duration = Math.max(100, baseDuration + params.durationVariance);
      
      // Double RAF to prevent flash
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          // Cubic bezier for curved arc trajectory
          const easing = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)';
          
          // Animate with spin, arc, and landing
          ghost.style.transition = `transform ${duration}ms ${easing}`;
          
          // Spin direction and amount
          const spin = params.spinDirection * params.spinDegrees;
          
          // Apply transform with arc-like motion and spin
          ghost.style.transform = `translate3d(${deltaX}px, ${deltaY}px, 0) rotateZ(${spin}deg)`;
          
          // Remove ghost when animation completes
          setTimeout(() => {
            if (ghost.parentNode) {
              ghost.parentNode.removeChild(ghost);
            }
            resolve(null);
          }, duration);
        });
      });
    }, delay);
  });
}

/**
 * Animate a card from deck center to Player 3 (left seat)
 */
function animateDealCardToPlayer3(delay = 0) {
  return new Promise((resolve) => {
    setTimeout(() => {
      const deckCeremonyGhost = document.querySelector('.deckCeremonyGhost');
      const ghosts = document.querySelectorAll('div[style*="BackCard COMPOUND"]');
      let deckCenterX = window.innerWidth / 2;
      let deckCenterY = window.innerHeight / 2;
      
      if (deckCeremonyGhost) {
        const ghostRect = deckCeremonyGhost.getBoundingClientRect();
        deckCenterX = ghostRect.left + ghostRect.width / 2;
        deckCenterY = ghostRect.top + ghostRect.height / 2;
      } else if (ghosts.length > 0) {
        const ghostRect = ghosts[0].getBoundingClientRect();
        deckCenterX = ghostRect.left + ghostRect.width / 2;
        deckCenterY = ghostRect.top + ghostRect.height / 2;
      }
      
      const cardW = 119;
      const cardH = 158;
      
      // Get random parameters for this card
      const params = getRandomCardParams();
      
      // Create ghost back card at deck center
      const ghost = document.createElement('div');
      ghost.style.position = 'fixed';
      ghost.style.top = (deckCenterY - cardH / 2) + 'px';
      ghost.style.left = (deckCenterX - cardW / 2) + 'px';
      ghost.style.width = cardW + 'px';
      ghost.style.height = cardH + 'px';
      ghost.style.zIndex = '9999';
      ghost.style.pointerEvents = 'none';
      ghost.style.backgroundImage = "url('Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp')";
      ghost.style.backgroundSize = 'cover';
      ghost.style.backgroundPosition = 'center';
      ghost.style.borderRadius = '12px';
      ghost.style.boxShadow = '0 2px 6px rgba(0,0,0,.2)';
      ghost.style.transition = 'none';
      ghost.style.transform = 'translate3d(0, 0, 0)';
      
      document.body.appendChild(ghost);
      
      // Calculate Player 3 hand anchor position (center of player3HandDisplay)
      const player3Hand = document.getElementById('player3HandDisplay');
      if (!player3Hand) {
        resolve(null);
        return;
      }
      
      const p3Rect = player3Hand.getBoundingClientRect();
      const anchorX = p3Rect.left + p3Rect.width / 2 - cardW / 2;
      const anchorY = p3Rect.top + p3Rect.height / 2 - cardH / 2;
      
      // Apply random offsets to landing position
      const targetX = anchorX + params.offsetX;
      const targetY = anchorY + params.offsetY;
      
      const deltaX = targetX - (deckCenterX - cardW / 2);
      const deltaY = targetY - (deckCenterY - cardH / 2);
      
      // Duration with variance
      const baseDuration = 150;
      const duration = Math.max(100, baseDuration + params.durationVariance);
      
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const easing = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)';
          ghost.style.transition = `transform ${duration}ms ${easing}`;
          
          const spin = params.spinDirection * params.spinDegrees;
          ghost.style.transform = `translate3d(${deltaX}px, ${deltaY}px, 0) rotateZ(${spin}deg)`;
          
          setTimeout(() => {
            if (ghost.parentNode) {
              ghost.parentNode.removeChild(ghost);
            }
            resolve(null);
          }, duration);
        });
      });
    }, delay);
  });
}

/**
 * Animate a card from deck center to Player 4 (right seat)
 */
function animateDealCardToPlayer4(delay = 0) {
  return new Promise((resolve) => {
    setTimeout(() => {
      const deckCeremonyGhost = document.querySelector('.deckCeremonyGhost');
      const ghosts = document.querySelectorAll('div[style*="BackCard COMPOUND"]');
      let deckCenterX = window.innerWidth / 2;
      let deckCenterY = window.innerHeight / 2;
      
      if (deckCeremonyGhost) {
        const ghostRect = deckCeremonyGhost.getBoundingClientRect();
        deckCenterX = ghostRect.left + ghostRect.width / 2;
        deckCenterY = ghostRect.top + ghostRect.height / 2;
      } else if (ghosts.length > 0) {
        const ghostRect = ghosts[0].getBoundingClientRect();
        deckCenterX = ghostRect.left + ghostRect.width / 2;
        deckCenterY = ghostRect.top + ghostRect.height / 2;
      }
      
      const cardW = 119;
      const cardH = 158;
      
      // Get random parameters for this card
      const params = getRandomCardParams();
      
      // Create ghost back card at deck center
      const ghost = document.createElement('div');
      ghost.style.position = 'fixed';
      ghost.style.top = (deckCenterY - cardH / 2) + 'px';
      ghost.style.left = (deckCenterX - cardW / 2) + 'px';
      ghost.style.width = cardW + 'px';
      ghost.style.height = cardH + 'px';
      ghost.style.zIndex = '9999';
      ghost.style.pointerEvents = 'none';
      ghost.style.backgroundImage = "url('Assets/Cards/Backside/BackCard COMPOUND(background to all cards on deck).webp')";
      ghost.style.backgroundSize = 'cover';
      ghost.style.backgroundPosition = 'center';
      ghost.style.borderRadius = '12px';
      ghost.style.boxShadow = '0 2px 6px rgba(0,0,0,.2)';
      ghost.style.transition = 'none';
      ghost.style.transform = 'translate3d(0, 0, 0)';
      
      document.body.appendChild(ghost);
      
      // Calculate Player 4 hand anchor position (center of player4HandDisplay)
      const player4Hand = document.getElementById('player4HandDisplay');
      if (!player4Hand) {
        resolve(null);
        return;
      }
      
      const p4Rect = player4Hand.getBoundingClientRect();
      const anchorX = p4Rect.left + p4Rect.width / 2 - cardW / 2;
      const anchorY = p4Rect.top + p4Rect.height / 2 - cardH / 2;
      
      // Apply random offsets to landing position
      const targetX = anchorX + params.offsetX;
      const targetY = anchorY + params.offsetY;
      
      const deltaX = targetX - (deckCenterX - cardW / 2);
      const deltaY = targetY - (deckCenterY - cardH / 2);
      
      // Duration with variance
      const baseDuration = 150;
      const duration = Math.max(100, baseDuration + params.durationVariance);
      
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const easing = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)';
          ghost.style.transition = `transform ${duration}ms ${easing}`;
          
          const spin = params.spinDirection * params.spinDegrees;
          ghost.style.transform = `translate3d(${deltaX}px, ${deltaY}px, 0) rotateZ(${spin}deg)`;
          
          setTimeout(() => {
            if (ghost.parentNode) {
              ghost.parentNode.removeChild(ghost);
            }
            resolve(null);
          }, duration);
        });
      });
    }, delay);
  });
}

/**
 * Orchestrate opponent hand deal animation.
 * Deals opponent cards from deck center to fan anchor with stagger.
 */
async function dealOpponentHand() {
  const oppHandDisplay = document.getElementById('opponentHandDisplay');
  if (!oppHandDisplay) return;
  
  const oppCardCount = (state && state.hands && state.hands[1]) ? state.hands[1].length : 0;
  const cardsToShow = Math.min(oppCardCount, dealCardCount);
  
  if (cardsToShow === 0) return;
  
  // Create back cards in DOM (initially hidden via .opponentPreDealClosed)
  oppHandDisplay.innerHTML = '';
  for (let i = 0; i < cardsToShow; i++) {
    const backCard = document.createElement('div');
    backCard.className = 'opponentBackCard';
    oppHandDisplay.appendChild(backCard);
  }
  
  // Mark as dealing
  oppHandDisplay.classList.add('opponentPreDealClosed');
  
  // Animate all cards with stagger
  const animationPromises = [];
  for (let i = 0; i < cardsToShow; i++) {
    animationPromises.push(animateDealCardToOpponent(i * 55)); // 55ms stagger for opponent
  }
  
  // Check if Player 3 is visible and animate cards to them (faster: 30ms stagger for quicker hand formation)
  const player3HandDisplay = document.getElementById('player3HandDisplay');
  const seatLeft = document.querySelector('.seatLeft');
  if (player3HandDisplay && seatLeft && !seatLeft.classList.contains('isHidden')) {
    // Reset and recreate P3 hand cards (same as opponent)
    player3HandDisplay.innerHTML = '';
    for (let i = 0; i < cardsToShow; i++) {
      const backCard = document.createElement('div');
      backCard.className = 'seatBackCard';
      player3HandDisplay.appendChild(backCard);
    }
    // Mark P3 hand as dealing (pre-deal-closed state)
    player3HandDisplay.parentElement.classList.add('seatHandPreDealClosed');
    
    for (let i = 0; i < cardsToShow; i++) {
      animationPromises.push(animateDealCardToPlayer3(i * 30)); // 30ms stagger for faster formation
    }
  }
  
  // Check if Player 4 is visible and animate cards to them (faster: 30ms stagger for quicker hand formation)
  const player4HandDisplay = document.getElementById('player4HandDisplay');
  const seatRight = document.querySelector('.seatRight');
  if (player4HandDisplay && seatRight && !seatRight.classList.contains('isHidden')) {
    // Reset and recreate P4 hand cards (same as opponent)
    player4HandDisplay.innerHTML = '';
    for (let i = 0; i < cardsToShow; i++) {
      const backCard = document.createElement('div');
      backCard.className = 'seatBackCard';
      player4HandDisplay.appendChild(backCard);
    }
    // Mark P4 hand as dealing (pre-deal-closed state)
    player4HandDisplay.parentElement.classList.add('seatHandPreDealClosed');
    
    for (let i = 0; i < cardsToShow; i++) {
      animationPromises.push(animateDealCardToPlayer4(i * 30)); // 30ms stagger for faster formation
    }
  }
  
  // After all animations complete, reveal all cards at the same time
  await Promise.all(animationPromises);
  
  // Remove the pre-deal closed state to reveal cards at their final fan positions
  // Reveal each card sequentially with stagger for fanning effect
  
  // Add base delay of 135ms before starting reveals, plus random offsets for natural feel
  const baseDelay = 135;
  const player2RandomOffset = Math.random() * 80; // 0-80ms random offset
  const player3RandomOffset = Math.random() * 80;
  const player4RandomOffset = Math.random() * 80;
  
  // Reveal opponent cards sequentially with random offset
  setTimeout(() => {
    oppHandDisplay.classList.remove('opponentPreDealClosed');
    const oppCards = oppHandDisplay.querySelectorAll('.opponentBackCard');
    oppCards.forEach((card, idx) => {
      setTimeout(() => {
        card.style.visibility = 'visible';
        card.style.opacity = '1';
      }, idx * 40); // 40ms stagger between each card reveal for smooth fan
    });
  }, baseDelay + player2RandomOffset);
  
  // Reveal seat hand cards sequentially with random offsets
  const seatHandParents = document.querySelectorAll('.seatHandPreDealClosed');
  seatHandParents.forEach((parent, parentIdx) => {
    const randomOffset = parentIdx === 0 ? player3RandomOffset : player4RandomOffset;
    
    setTimeout(() => {
      // Stagger the reveal of each seat hand
      parent.classList.remove('seatHandPreDealClosed');
      
      // Stagger individual cards within each hand for fanning effect
      const cardsInHand = parent.querySelectorAll('.seatBackCard');
      cardsInHand.forEach((card, idx) => {
        setTimeout(() => {
          card.style.visibility = 'visible';
          card.style.opacity = '1';
        }, idx * 40); // 40ms stagger between each card reveal for smooth fan
      });
    }, baseDelay + randomOffset);
  });
}

function uid() {
  return Math.random().toString(16).slice(2) + "-" + Date.now().toString(16);
}

// Asset manifest cache (loaded at startup)
let ASSETS = { sfx: {}, cards: {} };
// Derived icon map (populated after manifest load)
let ASSET_ICONS = {};

function loadAssets() {
  return fetch('Assets/manifest.json').then(r => {
    if (!r.ok) return {};
    return r.json();
  }).then(m => {
    ASSETS = m || { sfx: {}, cards: {} };
    // Normalize manifest paths to match actual Assets folder casing
    if (ASSETS && ASSETS.cards) {
      for (const k of Object.keys(ASSETS.cards)) {
        const p = ASSETS.cards[k];
        if (typeof p === 'string' && p.startsWith('assets/')) {
          ASSETS.cards[k] = 'Assets/' + p.slice('assets/'.length);
        }
      }
    }
    if (ASSETS && ASSETS.sfx) {
      for (const k of Object.keys(ASSETS.sfx)) {
        const p = ASSETS.sfx[k];
        if (typeof p === 'string' && p.startsWith('assets/')) {
          ASSETS.sfx[k] = 'Assets/' + p.slice('assets/'.length);
        }
      }
    }
    // Build a case-insensitive card lookup for safety
    ASSETS.cardsLower = {};
    if (ASSETS && ASSETS.cards) {
      for (const k of Object.keys(ASSETS.cards)) {
        ASSETS.cardsLower[k.toLowerCase()] = ASSETS.cards[k];
      }
    }

    // Build a simple icons map from manifest paths by filename hints
    ASSET_ICONS = {};
    try {
      const vals = Object.values(ASSETS.cards || {});
      for (const p of vals) {
        const fn = (p || '').split('/').pop().toLowerCase();
        if (fn.includes('power')) ASSET_ICONS['power'] = p;
        if (fn.includes('swap')) ASSET_ICONS['swap'] = p;
        if (fn.includes('freeze')) ASSET_ICONS['freeze'] = p;
        if (fn.includes('take')) ASSET_ICONS['take'] = p;
        if (fn.includes('circle')) ASSET_ICONS['circle'] = p;
        if (fn.includes('triangle')) ASSET_ICONS['triangle'] = p;
        if (fn.includes('square')) ASSET_ICONS['square'] = p;
        if (fn.includes('star')) ASSET_ICONS['star'] = p;
        if (fn.includes('logo')) ASSET_ICONS['logo'] = p;
        if (fn.includes('back') && !ASSET_ICONS['back']) ASSET_ICONS['back'] = p;
      }
      // Also include UI icon assets (static known paths)
      const uiBase = 'Assets/UI/Icons/';
      const uiIcons = {
        circle: uiBase + 'Circle Card Icon.webp',
        triangle: uiBase + 'Triangle Icon.webp',
        square: uiBase + 'Square Card Icon.webp',
        star: uiBase + 'Star Card Icon.webp',
        freeze: uiBase + 'Freeze Icon.webp',
        take1: uiBase + 'Take 1 Icon.webp',
        take2: uiBase + 'Take 2 Icon.webp'
      };
      for (const k of Object.keys(uiIcons)) {
        if (!ASSET_ICONS[k]) ASSET_ICONS[k] = uiIcons[k];
      }
      // Logo path
      if (!ASSET_ICONS['logo']) ASSET_ICONS['logo'] = 'Assets/UI/Logo/Logo.webp';
    } catch (e) {
      ASSET_ICONS = {};
    }
    return ASSETS;
  }).catch(() => {
    ASSETS = { sfx: {}, cards: {} };
    return ASSETS;
  });
}

function getAssetPathForCard(card) {
  if (!card) return null;
  const key = card.id;
  if (!key) return null;
  if (ASSETS && ASSETS.cards && ASSETS.cards[key]) return ASSETS.cards[key];
  const lowerKey = key.toLowerCase();
  if (ASSETS && ASSETS.cardsLower && ASSETS.cardsLower[lowerKey]) return ASSETS.cardsLower[lowerKey];
  return null;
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
    // first set 0..9
    for (let v = 0; v <= 9; v++) {
      // manifest uses: numbers/<shape>/<shape>_<v>(1) for 0 and (2) for other duplicates
      const suffix = (v === 0) ? '(1)' : '(2)';
      const id = `numbers/${shape}/${shape}_${v}${suffix}`;
      deck.push({ id, type: "number", shape, value: v, op: null, action: null });
    }
    for (let v = 1; v <= 9; v++) {
      const id = `numbers/${shape}/${shape}_${v}(2)`;
      deck.push({ id, type: "number", shape, value: v, op: null, action: null });
    }
  }

  for (let i = 0; i < 4; i++) deck.push({ id: 'ops/add/operationcard_add_(4_count)', type: "op", shape: null, value: null, op: "add", action: null });
  for (let i = 0; i < 4; i++) deck.push({ id: 'ops/subtract/operationcard_subtract_(4_count)', type: "op", shape: null, value: null, op: "sub", action: null });
  for (let i = 0; i < 4; i++) deck.push({ id: 'ops/multiply/operationcard_multiply_(4_count)', type: "op", shape: null, value: null, op: "mul", action: null });

  // Action cards: per shape freeze/take1/take2 (manifest stores as numbers/<shape>/<shape>_freeze(1), etc)
  for (const shape of SHAPES) {
    deck.push({ id: `numbers/${shape}/${shape}_freeze(1)`, type: "action", shape, value: null, op: null, action: "freeze" });
    deck.push({ id: `numbers/${shape}/${shape}_t1(1)`, type: "action", shape, value: null, op: null, action: "take1" });
    deck.push({ id: `numbers/${shape}/${shape}_t2(1)`, type: "action", shape, value: null, op: null, action: "take2" });
  }

  // Swap cards: 4 (global)
  for (let i = 0; i < 4; i++) deck.push({ id: 'globals/swap/actioncard_swap(4_count)', type: "swap", shape: null, value: null, op: null, action: null });

  // Power cards: 4 (global)
  for (let i = 0; i < 4; i++) deck.push({ id: 'globals/power/actioncard_power(4_count)', type: "power", shape: null, value: null, op: null, action: null });

  if (deck.length !== 108) throw new Error("Deck build failed: " + deck.length);
  return deck;
}

function cardShort(c) {
  if (!c) return "�";
  if (c.type === "number") return `${shapeDisplay(c.shape)} ${c.value}`;
  if (c.type === "op") return `Op ${OP_ICON[c.op]}`;
  if (c.type === "action") return `${shapeDisplay(c.shape)} ${ACTION_LABEL[c.action]}`;
  if (c.type === "swap") return `Swap`;
  if (c.type === "power") return `Power`;
  return "Card";
}

let actionSeq = 0;

function logAction(actor, type, payload = {}) {
  actionSeq += 1;
  if (state) {
    state.lastActionSeq = actionSeq;
    state.lastActionType = type;
    state.logCount = (state.logCount || 0) + 1;
  }

  // Simplified HUD logging - show only essential info
  let msg = payload.message;
  if (!msg) {
    switch (type) {
      case 'play':
        // Simple: "Player plays [card]"
        msg = `${actor} → ${payload.card || 'card'}`;
        break;
      case 'draw':
        msg = `${actor} draws ${payload.count || 1}`;
        break;
      case 'takeStack':
        msg = `${actor} takes ${payload.count || 0} cards`;
        break;
      case 'freezeResolve':
        msg = `${actor} breaks freeze!`;
        break;
      case 'operationResolve':
        msg = `${actor} resolves op`;
        break;
      case 'powerPick':
        msg = `${actor} Power → ${payload.shape || '?'}`;
        break;
      case 'swapChoice':
        msg = `${actor} Swap: ${payload.choice || '?'}`;
        break;
      case 'skipTurn':
        // Keep skip turn messages short
        msg = payload.message || `${actor} skipped`;
        break;
      default:
        msg = payload.message || `${actor}: ${type}`;
        break;
    }
  }
  
  // Simplify swap messages for cleaner display
  if (msg.includes('uses SWAP:')) {
    if (msg.includes('direction reversed')) {
      msg = `${actor} Swap → REVERSE ↻`;
    } else if (msg.includes('swapped hands with')) {
      const match = msg.match(/swapped hands with (.+)\./);
      const target = match ? match[1] : 'opponent';
      msg = `${actor} Swap → Trade with ${target}`;
    }
  }
  
  // Simplify freeze messages
  if (msg.includes('is Frozen')) {
    msg = msg.replace('is Frozen (draws 1, skips next turn)', '→ FROZEN');
  }
  
  logLine(msg);
}

function logLine(msg) {
  const div = document.createElement("div");
  div.className = "line";
  
  // Icon mapping
  const ICON_KEY_MAP = {
    'Power': 'power', 'Swap': 'swap', 'Freeze': 'freeze',
    'Take 1': 'take1', 'Take2': 'take2', 'Take 2': 'take2',
    'Circle': 'circle', 'Triangle': 'triangle', 'Square': 'square', 'Star': 'star',
    'Add': 'add', 'Multiply': 'multiply', 'Subtract': 'subtract'
  };
  
  const ICON_PATHS = {
    'power': 'Assets/UI/Globals/Power Icon.webp',
    'swap': 'Assets/UI/Globals/Swap Icon.webp',
    'freeze': 'Assets/UI/Icons/Freeze Icon.webp',
    'take1': 'Assets/UI/Icons/Take 1 Icon.webp', 'take2': 'Assets/UI/Icons/Take 2 Icon.webp',
    'circle': 'Assets/UI/Icons/Circle Card Icon.webp', 'triangle': 'Assets/UI/Icons/Triangle Icon.webp',
    'square': 'Assets/UI/Icons/Square Card Icon.webp', 'star': 'Assets/UI/Icons/Star Card Icon.webp',
    'add': 'Assets/UI/Ops/Operation Symbol Add.webp',
    'multiply': 'Assets/UI/Ops/Operation Symbol Multiply.webp',
    'subtract': 'Assets/UI/Ops/Operation Symbol Subtract.webp'
  };

  const icons = [];
  for (const label in ICON_KEY_MAP) {
    if (msg.includes(label)) {
      const key = ICON_KEY_MAP[label];
      const path = ICON_PATHS[key];
      if (path) icons.push(path);
    }
  }

  try {
    if (icons.length > 0) {
      for (const path of icons) {
        const img = document.createElement('img');
        // Defensive: skip rendering if path is missing
        if (!path) continue;
        img.src = path;
        img.className = 'logIcon';
        // Add error handler so single broken icon doesn't crash the log
        img.onerror = () => {
          img.style.display = 'none';
          console.warn('Failed to load log icon:', path);
        };
        div.appendChild(img);
      }
      const txt = document.createElement('span');
      txt.textContent = msg;
      div.appendChild(txt);
    } else {
      div.textContent = msg;
    }
  } catch(e) {
    // Fallback: if icon rendering fails for any reason, render text-only
    console.warn('Error rendering log icons:', e);
    div.textContent = msg;
  }

  const oldLines = ui.log.querySelectorAll('.line.newest');
  oldLines.forEach(l => { 
    l.classList.remove('newest'); 
    l.classList.add('old');
    l.style.fontWeight = 'normal';
    l.style.color = 'var(--muted)';
    l.style.textShadow = 'none';
  });
  div.classList.add('newest');
  div.style.textTransform = 'uppercase';
  div.style.fontWeight = 'bold';
  div.style.color = 'rgba(52, 211, 153, 0.95)';
  div.style.textShadow = '0 0 8px rgba(52, 211, 153, 0.5)';
  ui.log.insertBefore(div, ui.log.firstChild);
  ui.log.scrollTop = 0;
}
function setNotice(msg, tone = "muted") {
  ui.notice.textContent = msg;
  ui.notice.style.borderColor =
    tone === "ok" ? "rgba(52,211,153,.45)" :
    tone === "warn" ? "rgba(251,191,36,.45)" :
    tone === "danger" ? "rgba(251,113,133,.45)" :
    "rgba(255,255,255,.14)";
}

// =============================================================================
// DEBUG DIAGNOSTICS SYSTEM
// Enable with ?debug=1 in URL or localStorage.setItem('debug', '1')
// =============================================================================

const DEBUG_ENABLED = (function() {
  const urlDebug = new URLSearchParams(window.location.search).get('debug') === '1';
  const storageDebug = localStorage.getItem('debug') === '1';
  return urlDebug || storageDebug;
})();

// Rolling trace buffer (max 200 entries)
const __traceBuffer = [];
const TRACE_BUFFER_MAX = 200;

// Last action timestamp for stuck-turn detection
let __lastActionTimestamp = Date.now();

/**
 * Add an entry to the rolling trace buffer (diagnostic only).
 * @param {string} type - Action type (e.g., 'play', 'draw', 'endTurn')
 * @param {object} payload - Additional data about the action
 */
function traceAction(type, payload = {}) {
  if (!DEBUG_ENABLED && !DEBUG_HUD_ENABLED) return;
  if (!state) return;
  
  __lastActionTimestamp = Date.now();
  
  const entry = {
    time: new Date().toISOString(),
    seq: actionSeq,
    type,
    currentPlayer: state.currentPlayer,
    direction: state.direction,
    floorShape: state.floorShape,
    floorNumber: state.floorNumber,
    floorCard: state.floorCard ? cardShort(state.floorCard) : null,
    pendingTakeCount: state.pendingTakeCount,
    pendingOp: state.pendingOp ? { opType: state.pendingOp.opType, baseNumber: state.pendingOp.baseNumber } : null,
    handSizes: state.hands ? state.hands.map(h => h ? h.length : 0) : [],
    deckSize: state.drawPile ? state.drawPile.length : 0,
    payload
  };
  
  __traceBuffer.push(entry);
  
  // Keep buffer at max size
  while (__traceBuffer.length > TRACE_BUFFER_MAX) {
    __traceBuffer.shift();
  }
}

/**
 * Validate current game state (diagnostic only, never throws).
 * Logs errors to console if invalid.
 * @returns {boolean} True if state is valid
 */
function validateState() {
  if (!DEBUG_ENABLED) return true;
  if (!state) return true; // No state yet is fine
  
  const errors = [];
  
  // Check currentPlayer is valid
  if (typeof state.currentPlayer !== 'number' || state.currentPlayer < 0 || state.currentPlayer >= state.players.length) {
    errors.push(`Invalid currentPlayer: ${state.currentPlayer} (players: ${state.players.length})`);
  }
  
  // Check floor card exists when expected (after opening phase)
  if (!state.openingPhase && !state.floorCard) {
    errors.push('No floor card after opening phase');
  }
  
  // Check deck exists and is array with non-negative count
  if (!state.drawPile || !Array.isArray(state.drawPile)) {
    errors.push('drawPile is not an array');
  } else if (state.drawPile.length < 0) {
    errors.push(`drawPile has negative length: ${state.drawPile.length}`);
  }
  
  // Check hands exist and are arrays with non-negative counts
  if (!state.hands || !Array.isArray(state.hands)) {
    errors.push('hands is not an array');
  } else {
    state.hands.forEach((hand, i) => {
      if (!hand || !Array.isArray(hand)) {
        errors.push(`hands[${i}] is not an array`);
      } else if (hand.length < 0) {
        errors.push(`hands[${i}] has negative length: ${hand.length}`);
      }
    });
  }
  
  // Check pendingTakeCount is non-negative
  if (typeof state.pendingTakeCount !== 'number' || state.pendingTakeCount < 0) {
    errors.push(`Invalid pendingTakeCount: ${state.pendingTakeCount}`);
  }
  
  // INVARIANT: If floorCard is type 'op' but pendingOp is null, we have an orphaned operation
  if (state.floorCard && state.floorCard.type === 'op' && state.pendingOp == null) {
    errors.push(`Orphaned operation: floorCard is op (${cardShort(state.floorCard)}) but pendingOp is null`);
  }
  
  // INVARIANT: pendingOp must have ownerPlayerId
  if (state.pendingOp && typeof state.pendingOp.ownerPlayerId !== 'number') {
    errors.push(`pendingOp missing ownerPlayerId: ${JSON.stringify(state.pendingOp)}`);
  }
  
  // Check for stuck turn (no action in 30+ seconds - diagnostic warning only)
  const timeSinceLastAction = Date.now() - __lastActionTimestamp;
  if (timeSinceLastAction > 30000) {
    errors.push(`Possible stuck turn: ${Math.round(timeSinceLastAction / 1000)}s since last action`);
  }
  
  // Report errors if any
  if (errors.length > 0) {
    console.error('[DEBUG] State validation failed:', errors);
    console.error('[DEBUG] Current state snapshot:', {
      currentPlayer: state.currentPlayer,
      direction: state.direction,
      floorCard: state.floorCard ? cardShort(state.floorCard) : null,
      floorShape: state.floorShape,
      floorNumber: state.floorNumber,
      pendingTakeCount: state.pendingTakeCount,
      pendingOp: state.pendingOp,
      handSizes: state.hands ? state.hands.map(h => h ? h.length : 0) : [],
      deckSize: state.drawPile ? state.drawPile.length : 0,
      openingPhase: state.openingPhase
    });
    
    // Print last 30 trace entries
    const recentTrace = __traceBuffer.slice(-30);
    console.error('[DEBUG] Last 30 trace entries:', recentTrace);
    
    return false;
  }
  
  return true;
}

/**
 * Combined trace + validate call for major action endpoints.
 * @param {string} type - Action type
 * @param {object} payload - Additional data
 */
function traceAndValidate(type, payload = {}, forceUpdate = false) {
  if (!DEBUG_ENABLED && !DEBUG_HUD_ENABLED) return;
  traceAction(type, payload);
  if (DEBUG_ENABLED) validateState();
  // Trigger HUD update if enabled (force bypasses throttle)
  if (typeof updateDebugHud === 'function') {
    if (forceUpdate) {
      __debugHudLastUpdate = 0; // Reset throttle
    }
    updateDebugHud();
  }
}

// =============================================================================
// DEBUG HUD OVERLAY
// Enable with ?debugHud=1 in URL or localStorage.setItem('debugHud', '1')
// =============================================================================

const DEBUG_HUD_ENABLED = (function() {
  const urlDebug = new URLSearchParams(window.location.search).get('debugHud') === '1';
  const storageDebug = localStorage.getItem('debugHud') === '1';
  return urlDebug || storageDebug;
})();

let __debugHudElement = null;
let __debugHudLastUpdate = 0;
const DEBUG_HUD_THROTTLE_MS = 250; // Max 4 updates per second

/**
 * Initialize the debug HUD overlay (only if enabled).
 */
function initDebugHud() {
  if (!DEBUG_HUD_ENABLED) return;
  if (__debugHudElement) return; // Already initialized
  
  // Create HUD container
  const hud = document.createElement('div');
  hud.id = 'debugHud';
  hud.style.cssText = `
    position: fixed;
    top: 8px;
    left: 8px;
    width: 280px;
    max-height: 400px;
    overflow-y: auto;
    background: rgba(0, 0, 0, 0.85);
    border: 1px solid rgba(94, 234, 212, 0.4);
    border-radius: 8px;
    padding: 10px;
    font-family: 'Share Tech Mono', monospace;
    font-size: 11px;
    color: #e7eefc;
    z-index: 1500;
    pointer-events: auto;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5);
  `;
  
  // Header with title and buttons
  const header = document.createElement('div');
  header.style.cssText = `
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 8px;
    padding-bottom: 6px;
    border-bottom: 1px solid rgba(94, 234, 212, 0.3);
  `;
  
  const title = document.createElement('span');
  title.textContent = '🔧 DEBUG HUD';
  title.style.cssText = 'color: #5eeadc; font-weight: bold; font-size: 12px;';
  
  const btnContainer = document.createElement('div');
  btnContainer.style.cssText = 'display: flex; gap: 6px;';
  
  const copyBtn = document.createElement('button');
  copyBtn.textContent = 'Copy';
  copyBtn.style.cssText = `
    background: rgba(94, 234, 212, 0.2);
    border: 1px solid rgba(94, 234, 212, 0.5);
    border-radius: 4px;
    color: #5eeadc;
    font-size: 10px;
    padding: 2px 8px;
    cursor: pointer;
    font-family: inherit;
  `;
  copyBtn.onclick = copyDebugSnapshot;
  
  const closeBtn = document.createElement('button');
  closeBtn.textContent = '✕';
  closeBtn.style.cssText = `
    background: rgba(251, 113, 133, 0.2);
    border: 1px solid rgba(251, 113, 133, 0.5);
    border-radius: 4px;
    color: #fb7185;
    font-size: 10px;
    padding: 2px 6px;
    cursor: pointer;
    font-family: inherit;
  `;
  closeBtn.onclick = closeDebugHud;
  
  btnContainer.appendChild(copyBtn);
  btnContainer.appendChild(closeBtn);
  header.appendChild(title);
  header.appendChild(btnContainer);
  hud.appendChild(header);
  
  // State display area
  const stateDiv = document.createElement('div');
  stateDiv.id = 'debugHudState';
  stateDiv.style.cssText = 'margin-bottom: 8px; line-height: 1.4;';
  hud.appendChild(stateDiv);
  
  // Trace log area
  const traceLabel = document.createElement('div');
  traceLabel.textContent = 'Recent Actions:';
  traceLabel.style.cssText = 'color: #a7b3cc; font-size: 10px; margin-bottom: 4px;';
  hud.appendChild(traceLabel);
  
  const traceDiv = document.createElement('div');
  traceDiv.id = 'debugHudTrace';
  traceDiv.style.cssText = `
    font-size: 9px;
    color: #a7b3cc;
    max-height: 150px;
    overflow-y: auto;
    background: rgba(0, 0, 0, 0.3);
    padding: 6px;
    border-radius: 4px;
  `;
  hud.appendChild(traceDiv);
  
  // Insert into game viewport (not tutorial)
  const gameViewport = document.querySelector('.gameViewport');
  if (gameViewport) {
    gameViewport.appendChild(hud);
  } else {
    document.body.appendChild(hud);
  }
  
  __debugHudElement = hud;
  updateDebugHud();
}

/**
 * Update the debug HUD content (throttled).
 */
function updateDebugHud() {
  if (!DEBUG_HUD_ENABLED || !__debugHudElement) return;
  
  const now = Date.now();
  if (now - __debugHudLastUpdate < DEBUG_HUD_THROTTLE_MS) return;
  __debugHudLastUpdate = now;
  
  const stateDiv = document.getElementById('debugHudState');
  const traceDiv = document.getElementById('debugHudTrace');
  
  if (!stateDiv || !traceDiv) return;
  
  // Build state display
  let stateHtml = '';
  
  if (!state) {
    stateHtml = '<span style="color:#fb7185;">No game state</span>';
  } else {
    const version = state.version || 'v2';
    const turn = state.currentPlayer !== undefined ? `P${state.currentPlayer}` : '?';
    const playerName = state.players && state.players[state.currentPlayer] ? state.players[state.currentPlayer].name : '?';
    // Use delayed direction display when Swap Reverse UI is pending
    const displayDirection = (pendingSwapReverseUi && pendingSwapReverseUi.active) 
      ? pendingSwapReverseUi.directionBeforeSwap 
      : state.direction;
    const dir = displayDirection === 1 ? '→ CW' : '← CCW';
    const pendingTake = state.pendingTakeCount || 0;
    const frozen = state.frozen ? state.frozen.map((f, i) => f ? `P${i}` : null).filter(Boolean).join(',') || 'none' : 'none';
    const deckCount = state.drawPile ? state.drawPile.length : 0;
    const handCounts = state.hands ? state.hands.map((h, i) => `P${i}:${h ? h.length : 0}`).join(' ') : '?';
    
    let floorSummary = 'none';
    if (state.floorCard) {
      const fc = state.floorCard;
      if (fc.type === 'number') {
        floorSummary = `${fc.shape || '?'} ${fc.value}`;
      } else if (fc.type === 'op') {
        floorSummary = `Op ${fc.op}`;
      } else {
        floorSummary = fc.type;
      }
    }
    
    stateHtml = `
      <div><span style="color:#5eeadc;">Version:</span> ${version}</div>
      <div><span style="color:#5eeadc;">Turn:</span> ${turn} (${playerName})</div>
      <div><span style="color:#5eeadc;">Direction:</span> ${dir}</div>
      <div><span style="color:#5eeadc;">PendingTake:</span> ${pendingTake}</div>
      <div><span style="color:#5eeadc;">Frozen:</span> ${frozen}</div>
      <div><span style="color:#5eeadc;">Deck:</span> ${deckCount}</div>
      <div><span style="color:#5eeadc;">Hands:</span> ${handCounts}</div>
      <div><span style="color:#5eeadc;">Floor:</span> ${floorSummary}</div>
    `;
  }
  
  stateDiv.innerHTML = stateHtml;
  
  // Build trace display (last 12 entries, excluding CPU internal ranker traces)
  const recentTrace = __traceBuffer
    .filter(entry => entry.type !== 'cpuPowerShapeEval' && entry.type !== 'cpuMoveRanked')
    .slice(-12);
  if (recentTrace.length === 0) {
    traceDiv.innerHTML = '<span style="color:#666;">No actions yet</span>';
  } else {
    traceDiv.innerHTML = recentTrace.map(entry => {
      const time = entry.time ? entry.time.split('T')[1].split('.')[0] : '?';
      const player = typeof entry.currentPlayer === 'number' ? `P${entry.currentPlayer + 1}` : '??';
      const playerColor = entry.currentPlayer === 0 ? '#60a5fa' : '#f472b6'; // blue for P1, pink for P2
      
      // Build detail string based on action type
      let detail = '';
      const p = entry.payload || {};
      const opSymbols = { add: '+', subtract: '−', multiply: '×', sub: '−', mul: '×' };
      
      if (entry.type === 'gameStart' && p.card) {
        // Show initial floor card at game start
        detail = ` <span style="color:#a78bfa;">Floor:</span> <span style="color:#fbbf24;">${p.card}</span>`;
      } else if (entry.type === 'floorReveal' && p.card) {
        // Show floor card when revealed from deck
        detail = ` <span style="color:#a78bfa;">Floor:</span> <span style="color:#fbbf24;">${p.card}</span>`;
      } else if (entry.type === 'cpuPlay' && p.card) {
        // Show CPU card play with yellow check
        detail = ` <span style="color:#fbbf24;">${p.card}</span> <span style="color:#fbbf24;">✓ CPU plays</span>`;
      } else if (entry.type === 'cpuPlayFailed') {
        // Show CPU play failure with red X
        detail = ` <span style="color:#fbbf24;">${p.card || 'unknown'}</span> <span style="color:#ef4444;">✗ ${p.reason || 'failed'}</span>`;
      } else if (entry.type === 'cardClick' && p.card) {
        // Show card that was clicked with playability status
        const statusColor = p.status?.startsWith('✓') ? '#22c55e' : '#ef4444'; // green if playable, red if not
        const statusText = p.status ? ` <span style="color:${statusColor};">${p.status}</span>` : '';
        detail = ` <span style="color:#fbbf24;">${p.card}</span>${statusText}`;
      } else if (entry.type === 'playFailed' && p.card) {
        // Show failed play with reason in red
        detail = ` <span style="color:#fbbf24;">${p.card}</span> <span style="color:#ef4444;">✗ ${p.reason || 'failed'}</span>`;
      } else if (entry.type === 'clickBlocked') {
        // Show blocked click in orange
        detail = ` <span style="color:#f97316;">⛔ ${p.reason || 'blocked'}</span>`;
      } else if (entry.type === 'endTurnBlocked') {
        // Show blocked end turn in orange
        detail = ` <span style="color:#f97316;">⛔ ${p.reason || 'blocked'} (owner: P${(p.owner || 0) + 1})</span>`;
      } else if (entry.type === 'playOp' && p.opType) {
        // Show operation type and base number when operation is played
        const opSym = opSymbols[p.opType] || p.opType;
        const ownerStr = typeof p.owner === 'number' ? ` [P${p.owner + 1}]` : '';
        detail = ` <span style="color:#fbbf24;">${p.baseNumber} ${opSym} ?</span>${ownerStr}`;
      } else if (entry.type === 'operationResolve' && p.opType) {
        // Show full operation: baseNumber opSymbol operand = result
        const opSym = opSymbols[p.opType] || p.opType;
        detail = ` <span style="color:#fbbf24;">${p.baseNumber} ${opSym} ${p.operand} = ${p.result}</span>`;
      } else if (entry.type === 'swapDiscard') {
        // Show swap discard - turn continues
        const cardStr = p.newCard ? `drew ${p.newCard}` : 'draw failed';
        detail = ` <span style="color:#22d3ee;">${cardStr} (turn continues)</span>`;
      } else if (entry.type === 'takePlay' || entry.type === 'takeStackIncrement') {
        // Show take card play with stack total
        const cardStr = p.card || (p.action === 'take1' ? 'Take1' : 'Take2');
        detail = ` <span style="color:#f97316;">${cardStr} (+${p.amt}) Stack: ${p.total}</span>`;
      } else if (entry.type === 'takeStackResolve') {
        // Show take stack resolution
        detail = ` <span style="color:#f97316;">Drew ${p.drawn} cards</span>`;
      } else if (entry.type === 'powerPlay') {
        // Show power card played
        detail = ` <span style="color:#a855f7;">Power played</span>`;
      } else if (entry.type === 'powerChoice') {
        // Show power shape choice
        detail = ` <span style="color:#a855f7;">→ chose ${p.shapeSym || p.shape}</span>`;
      } else if (entry.type === 'multiPromptOpen') {
        // Show multi-play prompt opened
        detail = ` <span style="color:#06b6d4;">Multi-play prompt (${p.optionCount} options)</span>`;
      } else if (entry.type === 'multiCountChosen') {
        // Show count chosen
        detail = ` <span style="color:#06b6d4;">→ ${p.type} (${p.count} cards)</span>`;
      } else if (entry.type === 'multiShapeChosen') {
        // Show shape chosen
        detail = ` <span style="color:#06b6d4;">→ shape: ${p.shapeSym || p.shape}</span>`;
      } else if (entry.type === 'multiCommit') {
        // Show multi-play commit
        const cardList = Array.isArray(p.cards) ? p.cards.join(' → ') : p.cards;
        detail = ` <span style="color:#06b6d4;">${cardList} → Floor: ${p.chosenShape}</span>`;
      } else if (entry.type === 'multiPlayBlocked') {
        // Show blocked multi-play attempt
        detail = ` <span style="color:#f97316;">⛔ ${p.reason}</span>`;
      } else if (entry.type === 'gameWin') {
        // Show game win with celebration
        const winnerName = p.winner || `P${(p.playerId || 0) + 1}`;
        detail = ` <span style="color:#fbbf24;font-weight:bold;">🏆 ${winnerName} WINS!</span>`;
      } else if (entry.type === 'endTurn' && p.card) {
        // Show floor card for endTurn
        detail = ` <span style="color:#a78bfa;">Floor:</span> <span style="color:#fbbf24;">${p.card}</span>`;
      } else if (p.card) {
        // Show card for other actions (playNumber, etc.)
        detail = ` <span style="color:#fbbf24;">${p.card}</span>`;
      }
      
      return `<div style="margin-bottom:2px;"><span style="color:#666;">${time}</span> <span style="color:${playerColor};font-weight:bold;">${player}</span> <span style="color:#5eeadc;">${entry.type}</span>${detail}</div>`;
    }).join('');
  }
}

/**
 * Copy debug snapshot to clipboard.
 */
function copyDebugSnapshot() {
  const snapshot = {
    timestamp: new Date().toISOString(),
    state: state ? {
      version: state.version,
      currentPlayer: state.currentPlayer,
      direction: state.direction,
      pendingTakeCount: state.pendingTakeCount,
      frozen: state.frozen,
      freezeActive: state.freezeActive,
      floorCard: state.floorCard ? cardShort(state.floorCard) : null,
      floorShape: state.floorShape,
      floorNumber: state.floorNumber,
      handSizes: state.hands ? state.hands.map(h => h ? h.length : 0) : [],
      deckSize: state.drawPile ? state.drawPile.length : 0,
      openingPhase: state.openingPhase,
      pendingOp: state.pendingOp
    } : null,
    traceBuffer: __traceBuffer.slice(-30)
  };
  
  const text = JSON.stringify(snapshot, null, 2);
  
  navigator.clipboard.writeText(text).then(() => {
    const copyBtn = __debugHudElement?.querySelector('button');
    if (copyBtn) {
      const orig = copyBtn.textContent;
      copyBtn.textContent = '✓';
      setTimeout(() => copyBtn.textContent = orig, 1000);
    }
  }).catch(err => {
    console.error('[DEBUG HUD] Failed to copy:', err);
  });
}

/**
 * Close debug HUD and persist preference.
 */
function closeDebugHud() {
  localStorage.setItem('debugHud', '0');
  if (__debugHudElement) {
    __debugHudElement.remove();
    __debugHudElement = null;
  }
}

// Initialize HUD when DOM is ready
if (DEBUG_HUD_ENABLED) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDebugHud);
  } else {
    // Delay slightly to ensure gameViewport exists
    setTimeout(initDebugHud, 100);
  }
}

// Icon path mapping for card types
function getIconPath(card) {
  if (!card) return { shape: null, action: null };
  
  const icons = { shape: null, action: null };
  
  // Shape icons
  if (card.shape) {
    const shapeMap = {
      'circle': 'Assets/UI/Icons/Circle Card Icon.webp',
      'triangle': 'Assets/UI/Icons/Triangle Icon.webp',
      'square': 'Assets/UI/Icons/Square Card Icon.webp',
      'star': 'Assets/UI/Icons/Star Card Icon.webp'
    };
    icons.shape = shapeMap[card.shape] || null;
  }
  
  // Action/Type icons
  if (card.type === 'action') {
    if (card.action === 'freeze') icons.action = 'Assets/UI/Icons/Freeze Icon.webp';
    else if (card.action === 'take1') icons.action = 'Assets/UI/Icons/Take 1 Icon.webp';
    else if (card.action === 'take2') icons.action = 'Assets/UI/Icons/Take 2 Icon.webp';
  } else if (card.type === 'power') {
    icons.action = 'Assets/UI/Globals/Power Icon.webp';
  } else if (card.type === 'swap') {
    icons.action = 'Assets/UI/Globals/Swap Icon.webp';
  } else if (card.type === 'op') {
    const opMap = {
      'add': 'Assets/UI/Ops/Operation Symbol Add.webp',
      'subtract': 'Assets/UI/Ops/Operation Symbol Subtract.webp',
      'multiply': 'Assets/UI/Ops/Operation Symbol Multiply.webp'
    };
    icons.action = opMap[card.opType] || null;
  }
  
  return icons;
}

function getActionLabel(iconType, state) {
  if (iconType === 'swap' && state.swapActionType) {
    switch (state.swapActionType) {
      case 'reverse': return 'REVERSE';
      case 'hand': return 'HAND';
      case 'picknew': return 'CARD TRADED';
    }
  }
  if (iconType === 'action' && state.takeActive && state.pendingTakeCount > 0) {
    return `TAKE ${state.pendingTakeCount}`;
  }
  if (iconType === 'operation' && state.pendingOp) {
    switch (state.pendingOp.opType) {
      case 'add': return 'ADD';
      case 'sub': return 'SUBTRACT';
      case 'mul': return 'MULTIPLY';
    }
  }
  // Check if the floor card is a freeze or power card and this is the action icon
  if (state.floorCard && iconType === 'action') {
    if (state.floorCard.type === 'action' && state.floorCard.action === 'freeze') {
      return 'FREEZE';
    }
  }
  // Power cards use their own type for the power icon
  if (iconType === 'power' && state.floorCard && state.floorCard.type === 'power') {
    return 'POWER';
  }
  return null;
}

function getShapeCounts(hand) {
  const counts = {};
  SHAPES.forEach(s => counts[s] = 0);
  hand.forEach(c => {
    if (c.shape && counts.hasOwnProperty(c.shape)) {
      counts[c.shape]++;
    }
  });
  return counts;
}

// Helper to safely remove overlay from gameStage or body
function removeOverlay(overlay) {
  const gameStage = document.querySelector('.gameStage');
  if (overlay.parentNode === gameStage) {
    gameStage.removeChild(overlay);
  } else if (overlay.parentNode === document.body) {
    document.body.removeChild(overlay);
  }
}

// Simple in-page choice prompt with buttons. Calls `cb(choice)` with the option key or `null` if canceled.
function showChoicePrompt(title, options, cb, allowBackOrIcon = true, iconOverride = null) {
  // Handle both old signature (allowBack as boolean) and new signature (icon path)
  let allowBack = true;
  let customIcon = null;
  if (typeof allowBackOrIcon === 'string') {
    customIcon = allowBackOrIcon;
    allowBack = true;
  } else if (typeof allowBackOrIcon === 'boolean') {
    allowBack = allowBackOrIcon;
    customIcon = iconOverride;
  }
  
  // Create overlay (matches tutorial style)
  const overlay = document.createElement('div');
  overlay.style.cssText = `
    position: absolute;
    inset: 0;
    background: rgba(0, 0, 0, 0.35);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10000;
  `;
  
  // Create box (matches tutorialCard style)
  const box = document.createElement('div');
  box.style.cssText = `
    background: linear-gradient(135deg, rgba(10, 10, 15, 0.98), rgba(15, 10, 20, 0.98));
    border: 2px solid rgba(94, 234, 212, 0.5);
    border-radius: 16px;
    padding: 28px;
    box-shadow: 0 25px 50px rgba(0, 0, 0, 0.9), inset 0 1px 1px rgba(255, 255, 255, 0.1);
    text-align: center;
    max-width: 360px;
    min-width: 300px;
    animation: slideIn 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
  `;
  
  // Logo (smaller, subtle in corner like tutorial)
  const logo = document.createElement('img');
  logo.src = 'Assets/UI/Logo/Logo.webp';
  logo.alt = 'COMPOUND';
  logo.style.cssText = `
    position: absolute;
    right: 10px;
    bottom: 10px;
    width: 80px;
    height: 80px;
    object-fit: contain;
    opacity: 0.18;
    pointer-events: none;
    z-index: 0;
    filter: drop-shadow(0 8px 20px rgba(0, 0, 0, 0.55));
  `;
  box.style.position = 'relative';
  box.appendChild(logo);
  
  // Icon mapping for special prompts (Power and Swap)
  const promptIconMap = {
    'choose new power shape': 'Assets/UI/Globals/Power Icon.webp',
    'power': 'Assets/UI/Globals/Power Icon.webp',
    'swap options': 'Assets/UI/Globals/Swap Icon.webp',
    'swap': 'Assets/UI/Globals/Swap Icon.webp',
    'swap hand': 'Assets/UI/Playicons/Swaphand.webp',
    '(swap hand)': 'Assets/UI/Playicons/Swaphand.webp'
  };
  
  // Check if this prompt should show an icon (custom icon takes priority)
  const titleLower = title.toLowerCase();
  let actualIconPath = customIcon;
  if (!actualIconPath) {
    const iconPath = promptIconMap[titleLower] || Object.keys(promptIconMap).find(k => titleLower.includes(k) && promptIconMap[k]);
    actualIconPath = iconPath ? (typeof iconPath === 'string' ? iconPath : promptIconMap[iconPath]) : null;
  }
  
  // Title container (with icon if applicable)
  const titleEl = document.createElement('div');
  
  if (actualIconPath) {
    // Layout: large icon on top, text below
    titleEl.style.cssText = `
      font-size: 14px;
      font-weight: 700;
      margin-bottom: 20px;
      padding-bottom: 12px;
      border-bottom: 1px solid rgba(94, 234, 212, 0.2);
      color: #5eeadc;
      font-family: 'Orbitron', sans-serif;
      letter-spacing: 1.5px;
      text-transform: uppercase;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
    `;
    
    // Large icon on top
    const icon = document.createElement('img');
    icon.src = actualIconPath;
    icon.alt = '';
    icon.style.cssText = `
      width: 160px;
      height: 160px;
      object-fit: contain;
      filter: drop-shadow(0 4px 12px rgba(94, 234, 212, 0.5));
    `;
    titleEl.appendChild(icon);
    
    // Title text below icon
    const textSpan = document.createElement('span');
    textSpan.textContent = title.toUpperCase();
    titleEl.appendChild(textSpan);
  } else {
    // Default layout: horizontal text
    titleEl.style.cssText = `
      font-size: 16px;
      font-weight: 700;
      margin-bottom: 20px;
      padding-bottom: 12px;
      border-bottom: 1px solid rgba(94, 234, 212, 0.2);
      color: #5eeadc;
      font-family: 'Orbitron', sans-serif;
      letter-spacing: 1.5px;
      text-transform: uppercase;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
    `;
    titleEl.textContent = `OPTIONS (${title.toUpperCase()})`;
  }
  
  box.appendChild(titleEl);
  
  // Options container
  const btnWrap = document.createElement('div');
  btnWrap.style.cssText = `
    display: flex;
    flex-direction: column;
    gap: 10px;
    position: relative;
    z-index: 1;
  `;

  // Shape icon mapping for visual buttons
  const shapeIconMap = {
    'circle': 'Assets/UI/Icons/Circle Card Icon.webp',
    'triangle': 'Assets/UI/Icons/Triangle Icon.webp',
    'square': 'Assets/UI/Icons/Square Card Icon.webp',
    'star': 'Assets/UI/Icons/Star Card Icon.webp'
  };

  // Sort options: shapes sorted by available card count (desc), then alphabetically; non-shapes stay in order
  const sortedOptions = [...options].sort((a, b) => {
    const aIsShape = shapeIconMap[a.key];
    const bIsShape = shapeIconMap[b.key];
    
    // Only sort shapes among themselves
    if (aIsShape && bIsShape) {
      // Extract counts from labels
      const aMatch = a.label.match(/\((\d+) cards? available\)/i);
      const bMatch = b.label.match(/\((\d+) cards? available\)/i);
      const aCount = aMatch ? parseInt(aMatch[1]) : 0;
      const bCount = bMatch ? parseInt(bMatch[1]) : 0;
      
      // Sort by count descending, then alphabetically
      if (bCount !== aCount) return bCount - aCount;
      return a.key.localeCompare(b.key);
    }
    return 0; // Keep non-shapes in original order
  });

  for (const opt of sortedOptions) {
    const btn = document.createElement('button');
    
    // Check if this option is a shape (has icon)
    const isShape = shapeIconMap[opt.key];
    
    if (isShape) {
      // Create button with icon + text
      btn.style.cssText = `
        font-size: 13px;
        padding: 10px 16px;
        width: 100%;
        cursor: pointer;
        border-radius: 10px;
        font-family: 'Orbitron', sans-serif;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        transition: all 0.2s ease;
        background: transparent;
        border: 1px solid rgba(94, 234, 212, 0.5);
        color: #5eeadc;
        display: flex;
        align-items: center;
        justify-content: flex-start;
        gap: 12px;
      `;
      
      // Shape icon
      const icon = document.createElement('img');
      icon.src = shapeIconMap[opt.key];
      icon.alt = opt.key;
      icon.style.cssText = `
        width: 28px;
        height: 28px;
        object-fit: contain;
        filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));
      `;
      btn.appendChild(icon);
      
      // Extract count from label (e.g., "● circle (2 cards available)" -> "2 cards available")
      const countMatch = opt.label.match(/\((\d+) cards? available\)/i);
      const countText = countMatch ? countMatch[0].slice(1, -1) : ''; // Remove parentheses
      const cardCount = countMatch ? parseInt(countMatch[1]) : 0;
      
      // Text container
      const textSpan = document.createElement('span');
      textSpan.style.cssText = `
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        line-height: 1.2;
      `;
      
      // Shape name
      const nameSpan = document.createElement('span');
      nameSpan.textContent = opt.key.toUpperCase();
      nameSpan.style.cssText = `font-size: 13px;`;
      textSpan.appendChild(nameSpan);
      
      // Card count - bold green glow when available, dim when 0
      if (countText) {
        const countSpan = document.createElement('span');
        countSpan.textContent = countText;
        if (cardCount > 0) {
          countSpan.style.cssText = `
            font-size: 10px;
            color: #34d399;
            font-weight: 700;
            text-shadow: 0 0 8px rgba(52, 211, 153, 0.8), 0 0 16px rgba(52, 211, 153, 0.5);
          `;
        } else {
          countSpan.style.cssText = `
            font-size: 10px;
            color: #94a3b8;
            font-weight: 400;
          `;
        }
        textSpan.appendChild(countSpan);
      }
      
      btn.appendChild(textSpan);
    } else {
      // Regular text button
      btn.textContent = opt.label;
      btn.style.cssText = `
        font-size: 13px;
        padding: 12px 20px;
        width: 100%;
        cursor: pointer;
        border-radius: 10px;
        font-family: 'Orbitron', sans-serif;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        transition: all 0.2s ease;
        background: transparent;
        border: 1px solid rgba(94, 234, 212, 0.5);
        color: #5eeadc;
      `;
    }
    
    btn.onmouseenter = () => {
      btn.style.background = 'rgba(94, 234, 212, 0.1)';
      btn.style.borderColor = '#5eeadc';
      btn.style.color = '#34d399';
    };
    btn.onmouseleave = () => {
      btn.style.background = 'transparent';
      btn.style.borderColor = 'rgba(94, 234, 212, 0.5)';
      btn.style.color = '#5eeadc';
    };
    
    btn.addEventListener('click', () => {
      removeOverlay(overlay);
      cb(opt.value || opt.key);
    });
    btnWrap.appendChild(btn);
  }

  if (allowBack) {
    const back = document.createElement('button');
    back.textContent = 'Back to Hand';
    back.style.cssText = `
      font-size: 11px;
      padding: 10px 16px;
      width: 100%;
      cursor: pointer;
      border-radius: 10px;
      font-family: 'Orbitron', sans-serif;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      transition: all 0.2s ease;
      background: transparent;
      border: 1px solid rgba(255, 255, 255, 0.15);
      color: #94a3b8;
      margin-top: 8px;
    `;
    back.onmouseenter = () => {
      back.style.background = 'rgba(255, 255, 255, 0.05)';
      back.style.borderColor = 'rgba(255, 255, 255, 0.3)';
    };
    back.onmouseleave = () => {
      back.style.background = 'transparent';
      back.style.borderColor = 'rgba(255, 255, 255, 0.15)';
    };
    back.addEventListener('click', () => {
      removeOverlay(overlay);
      cb(null);
    });
    btnWrap.appendChild(back);
  }

  box.appendChild(btnWrap);
  overlay.appendChild(box);
  const gameStage = document.querySelector('.gameStage');
  if (gameStage) {
    gameStage.appendChild(overlay);
  } else {
    document.body.appendChild(overlay);
  }
}

/* -------------------- MULTIPLAYER HELPERS -------------------- */

/**
 * Get selected game mode from localStorage or default to "1v1"
 */
function getSelectedMode() {
  return localStorage.getItem('compound_mode') || '1v1';
}

/**
 * Convert mode string to player count
 * @param {string} mode - "1v1", "2", "3", or "4"
 * @returns {number} - 2, 3, or 4 players
 */
function getPlayerCountFromMode(mode) {
  switch (mode) {
    case '3': return 3;
    case '4': return 4;
    case '2':
    case '1v1':
    default:
      return 2;
  }
}

/**
 * Get seat-to-player mapping based on player count.
 * Seat ring order:
 * - 2P: bottom=player0, top=player1
 * - 3P: bottom=player0, right=player1, top=player2 (left hidden)
 * - 4P: bottom=player0, right=player1, top=player2, left=player3
 * 
 * @param {number} count - Number of players (2, 3, or 4)
 * @returns {Object} - { seatTopIndex, seatRightIndex, seatLeftIndex }
 */
function getSeatMap(count) {
  switch (count) {
    case 3:
      return {
        seatTopIndex: 2,    // Player 2 at top
        seatRightIndex: 1,  // Player 1 at right
        seatLeftIndex: null // Left hidden
      };
    case 4:
      return {
        seatTopIndex: 2,    // Player 2 at top
        seatRightIndex: 1,  // Player 1 at right
        seatLeftIndex: 3    // Player 3 at left
      };
    case 2:
    default:
      return {
        seatTopIndex: 1,    // Player 1 at top (opponent)
        seatRightIndex: null,
        seatLeftIndex: null
      };
  }
}

function nextIndex(state, fromIndex = state.currentPlayer, steps = 1) {
  const n = state.players.length;
  let idx = fromIndex;
  for (let i = 0; i < steps; i++) idx = (idx + state.direction + n) % n;
  return idx;
}

/* -------------------- GAME STATE -------------------- */

// Game ID to prevent stale timeouts from affecting new games
let currentGameId = 0;

function newGameState() {
  // Increment game ID to invalidate any pending timeouts from previous game
  currentGameId++;
  
  const deck108a = buildDeck108();
  const deck108b = buildDeck108();
  const deck = shuffle(deck108a.concat(deck108b));

  // Log deck composition summary for debugging on mobile
  const counts = { number: 0, op: 0, action: 0, swap: 0, power: 0 };
  for (const c of deck) {
    if (counts[c.type] !== undefined) counts[c.type]++;
  }
  
  // Determine player count from selected mode
  const mode = getSelectedMode();
  const playerCount = getPlayerCountFromMode(mode);
  
  // Build players array: Player 0 is human, rest are CPU
  // Top seat is always named "COMPOUND". Side seats use numbered CPU names.
  const cpuNames = playerCount === 2 
    ? ['COMPOUND'] 
    : playerCount === 3
      ? ['CPU 2', 'COMPOUND'] // 3P: right=CPU 2, top=COMPOUND
      : ['CPU 2', 'COMPOUND', 'CPU 4']; // 4P: right=CPU 2, top=COMPOUND, left=CPU 4
  const players = [];
  for (let i = 0; i < playerCount; i++) {
    if (i === 0) {
      players.push({ id: 0, name: localStorage.getItem('playerName') || 'Player Uno', isCPU: false });
    } else {
      players.push({ id: i, name: cpuNames[i - 1] || `CPU ${i + 1}`, isCPU: true });
    }
  }

  // Initialize hands array for all players
  const hands = [];
  for (let i = 0; i < playerCount; i++) {
    hands.push([]);
  }
  
  // Deal 7 cards to each player (round-robin style)
  for (let cardNum = 0; cardNum < 7; cardNum++) {
    for (let p = 0; p < playerCount; p++) {
      hands[p].push(deck.pop());
    }
  }

  const floorCard = deck.pop();

  const state = {
    version: "v2",
    players,
    hands,
    drawPile: deck,
    discardPile: [],
    discardHistory: [],
    floorCard,

    floorShape: null,
    floorNumber: null,

    openingPhase: true,
    openingPromptShown: false,
    currentPlayer: 0,
    direction: 1,

    frozen: Array(playerCount).fill(false),
    pendingTakeCount: 0,
    pendingTakeShape: null,
    lastOperation: null,
    lastPlayedCard: null,
    swapSuggestedAtTurn: -1,
    turnCounter: 0,
    lastOperationResult: null,
    lastOperationExpiresAt: null,
    swapReverseActive: false,
    swapActionType: null, // 'reverse', 'hand', 'picknew'
    freezeActive: false,
    powerActive: false,
    takeActive: false,

    // pending operation resolution (normal play)
    pendingOp: null, // { opType, baseNumber }
    pendingOperation: null, // { byPlayer:'human'|'cpu', opCardId, opType, baseNumber, step:'awaitOperand' }

    // Multi-play state machine (prevents duplicate prompts, locks to owner)
    multiPlay: {
      stage: 'idle', // 'idle' | 'chooseCount' | 'chooseShape' | 'committing'
      number: null,
      candidates: [],
      chosenCount: 0,
      chosenShape: null,
      ownerPlayerId: null
    },
    
    // Last played stack for floor preview (display-only)
    lastPlayedStack: [],
    
    // Last multi-play cards (actual card objects for recent timeline)
    lastMultiPlayCards: [],
    
    // Operation equation overlay display state (UI only)
    opEquationDisplay: null, // { baseNumber, opType, operand, result } - set when op resolves, cleared on next play

    // logging / turn guards
    lastActionSeq: 0,
    lastActionType: null,
    logCount: 0,
    turnStartActionSeq: 0,
    turnStartLogCount: 0,
    turnPhase: 'ACTIVE',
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
  
  // Shape match is always legal
  if (state.floorShape != null && card.shape === state.floorShape) return true;
  
  // Action-type match: Take on Take, Freeze on Freeze (regardless of shape)
  const floorCard = state.floorCard;
  if (floorCard && floorCard.type === "action") {
    const floorIsTake = floorCard.action === "take1" || floorCard.action === "take2";
    const cardIsTake = card.action === "take1" || card.action === "take2";
    if (floorIsTake && cardIsTake) return true;
    
    if (floorCard.action === "freeze" && card.action === "freeze") return true;
  }
  
  return false;
}

function canPlayOperation(state, card, playerId = null) {
  if (card.type !== "op") return false;
  
  // FREEZE BREAK: Operations can be played during freeze to break it
  // If player is frozen and has 3 different ops OR 2 of same op, they can play ops
  if (state.freezeActive && playerId != null && state.hands && state.hands[playerId]) {
    const hand = state.hands[playerId];
    const ops = hand.filter(c => c.type === 'op');
    const opCounts = {};
    ops.forEach(c => { opCounts[c.op] = (opCounts[c.op] || 0) + 1; });
    const uniqueOps = Object.keys(opCounts).length;
    const hasTwoSameOp = Object.values(opCounts).some(count => count >= 2);
    const canUnfreeze = uniqueOps >= 3 || hasTwoSameOp;
    if (canUnfreeze) return true;
  }
  
  // Normal operation rules:
  // 1. floorCard is a number (floorNumber exists)
  // 2. pendingOp is null (no operation in progress)
  // 3. pendingTakeCount is 0 (no take stack active)
  // 4. player has at least one number card in hand to resolve it
  if (state.floorNumber == null) return false;
  if (state.pendingOp != null) return false;
  if (state.pendingTakeCount > 0) return false;
  // Check player has a number card to resolve (if playerId provided)
  if (playerId != null && state.hands && state.hands[playerId]) {
    const hasNumber = state.hands[playerId].some(c => c.type === 'number');
    if (!hasNumber) return false;
  }
  return true;
}

function canPlayPower(state, card) {
  return card.type === "power";
}

function canPlaySwap(state, card) {
  return card.type === "swap";
}

// Special number play: double-number play (2+ same value) anytime floor is a Number and you have matching values.
// Returns groups of cards with same value (2 or more cards)
function findDoubleNumberPairs(hand) {
  const map = new Map();
  for (const c of hand) {
    if (c.type !== "number") continue;
    const key = c.value;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(c);
  }
  const groups = [];
  for (const [v, cards] of map.entries()) {
    if (cards.length >= 2) {
      // Return all possible combinations: 2 cards, 3 cards, etc.
      for (let i = 2; i <= cards.length; i++) {
        groups.push(cards.slice(0, i));
      }
    }
  }
  return groups;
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

/* -------------------- SINGLE SOURCE OF TRUTH: LEGAL PLAYS -------------------- */
/**
 * ARCHITECTURE: Unified Legality System
 * 
 * This system centralizes ALL card legality checks into a single function to prevent
 * duplicate/conflicting validation logic scattered across UI and CPU code.
 *
 * FLOW:
 * 1. getLegalPlays(state, hand) - Core function that computes what's legal
 *    - Returns: single (Set of playable cardIds), groups (multi-play options), 
 *               reasons (Map explaining WHY each card is legal)
 * 
 * 2. getLegalMoves(state, playerId) - Wrapper for game loop compatibility
 *    - Uses getLegalPlays internally
 *    - Returns legacy format: Array of moves with kind/cardId
 *
 * 3. UI Handlers - Only check if move is legal via getLegalMoves
 *    - renderHand() - Uses plays.single for highlighting
 *    - Card click handlers - Uses getLegalMoves to validate before applyMove
 *    - updateCardTracker() - Uses plays.single for badge counts
 *
 * 4. CPU AI - Uses getLegalMoves to pick moves
 *    - cpuChooseMove() calls getLegalMoves(state, pid)
 *
 * 5. applyMove() - Executes validated moves (assumes legality already checked)
 *    - Does NOT re-validate (trust the UI/CPU did this)
 *    - Handles state mutations and logging
 *
 * REASON STRINGS:
 * - 'shape': Number/action matches floor shape
 * - 'action': Action matches floor action (freeze-freeze, take-take, etc)
 * - 'actionMatch': During opening, action matches floor action
 * - 'numberGroup': Part of a multi-card play (2+ same value)
 * - 'result': Number matches last operation result
 * - 'operation': Operation card playable (floor number exists)
 * - 'power': Power card (always playable when floor ready)
 * - 'swap': Swap card (always playable when floor ready)
 *
 * KEY GUARANTEE: If a card ID is in plays.single or any group, it IS legal to play.
 */

/**
 * getLegalPlays(state, hand)
 * Returns unified legality info:
 * {
 *   single: Set(cardId) - cards playable alone with reason tracked
 *   groups: Array<{value, cardIds, reason}> - number multi-play options
 *   reasons: Map(cardId, reason) - why each card is legal
 *   hasAnyMove: boolean - if there's at least one legal play
 * }
 */
function getLegalPlays(state, hand) {
  const single = new Set();
  const groups = [];
  const reasons = new Map();

  // Context: opening phase, pending op, pending take, etc.
  const inOpeningPhase = state.openingPhase === true;
  const hasPendingOp = state.pendingOp != null;
  const hasPendingTake = state.pendingTakeCount > 0;
  const floorShape = state.floorShape;
  const floorNumber = state.floorNumber;
  const floorCard = state.floorCard;

  // ===== PENDING TAKE RESPONSE =====
  if (hasPendingTake) {
    for (const c of hand) {
      if (c.type === "action" && (c.action === "take1" || c.action === "take2")) {
        single.add(c.id);
        reasons.set(c.id, "action");
      }
    }
    return { single, groups, reasons, hasAnyMove: single.size > 0 };
  }

  // ===== OPENING PHASE =====
  if (inOpeningPhase) {
    const isOpenFloor = floorCard && (floorCard.type === "power" || floorCard.type === "swap" || floorCard.type === "op");
    
    if (isOpenFloor) {
      // Can play any card except if floor is op and card is op
      for (const c of hand) {
        const blocked = floorCard.type === "op" && c.type === "op";
        if (!blocked) {
          single.add(c.id);
          reasons.set(c.id, c.type === "power" || c.type === "swap" ? c.type : "shape");
        }
      }
      return { single, groups, reasons, hasAnyMove: true };
    }

    // Floor is action: must match action OR shape
    if (floorCard && (floorCard.action === "freeze" || floorCard.action === "take1" || floorCard.action === "take2")) {
      for (const c of hand) {
        let legal = false;
        let reason = null;

        if (c.type === "action") {
          const matchAction =
            (floorCard.action === "freeze" && c.action === "freeze") ||
            (floorCard.action === "take1" && (c.action === "take1" || c.action === "take2")) ||
            (floorCard.action === "take2" && (c.action === "take1" || c.action === "take2"));
          const matchShape = c.shape === floorShape;
          if (matchAction || matchShape) {
            legal = true;
            reason = matchAction ? "actionMatch" : "shape";
          }
        } else if (c.type === "number") {
          if (c.shape === floorShape) {
            legal = true;
            reason = "shape";
          }
          // Also allow operation result during opening (if not expired)
          else if (isOperationResultMatchAllowed(state, c)) {
            const resultActive = state.lastOperationExpiresAt != null && (state.lastOperationExpiresAt >= (state.turnCounter || 0));
            if (resultActive) {
              legal = true;
              reason = "result";
            }
          }
        }

        if (legal) {
          single.add(c.id);
          reasons.set(c.id, reason);
        }
      }
      return { single, groups, reasons, hasAnyMove: true };
    }

    // Floor is number: normal start
  }

  // ===== PENDING OPERATION =====
  if (hasPendingOp) {
    // Only the owner of the pending operation can play to resolve it
    // Get playerId from caller context (passed via state._checkPlayerId if set)
    const checkPlayerId = state._checkPlayerId;
    const ownerId = state.pendingOp.ownerPlayerId;
    
    // If we're checking for a specific player and they're not the owner, no moves allowed
    if (checkPlayerId != null && checkPlayerId !== ownerId) {
      return { single, groups, reasons, hasAnyMove: false };
    }
    
    // Owner can only play number cards
    for (const c of hand) {
      if (c.type === "number") {
        single.add(c.id);
        reasons.set(c.id, "operation");
      }
    }
    return { single, groups, reasons, hasAnyMove: single.size > 0 };
  }

  // ===== NORMAL PHASE =====
  // Double-number play groups: ONLY for floor number or active operation result
  // Determine which number value allows multi-play
  let validGroupValueForMultiPlay = null;
  if (floorCard && floorCard.type === "number" && floorNumber != null) {
    validGroupValueForMultiPlay = floorNumber;
  } else if (state.lastOperationResult != null && (state.lastOperation || lastOperationResult)) {
    // Operation result is active and playable
    validGroupValueForMultiPlay = state.lastOperationResult;
  }

  // Build multi-play groups ONLY if we have a valid group value
  if (validGroupValueForMultiPlay != null) {
    const numberMap = new Map();
    for (const c of hand) {
      if (c.type !== "number") continue;
      const key = c.value;
      if (!numberMap.has(key)) numberMap.set(key, []);
      numberMap.get(key).push(c);
    }

    // TWO-NUMBER SPECIAL (VALUE MATCH): if floor is a number, allow playing exactly 2 cards with matching value
    // Shapes do not matter, second card determines new floor shape
    if (floorCard && floorCard.type === "number" && floorNumber != null) {
      if (numberMap.has(floorNumber)) {
        const matchingCards = numberMap.get(floorNumber);
        if (matchingCards.length >= 2) {
          // Allow pairs (exactly 2 cards with floor value, shapes don't matter)
          for (let i = 0; i < matchingCards.length - 1; i++) {
            for (let j = i + 1; j < matchingCards.length; j++) {
              const cardIds = [matchingCards[i].id, matchingCards[j].id];
              groups.push({ value: floorNumber, cardIds, reason: "twoNumberSpecial" });
              
              // Mark each card as part of this special play
              for (const id of cardIds) {
                single.add(id);
                if (!reasons.has(id)) reasons.set(id, "twoNumberSpecial");
              }
            }
          }
          console.log(`[LEGAL_PLAYS] TWO-NUMBER SPECIAL: ${matchingCards.length} cards with value ${floorNumber}, ${groups.filter(g => g.reason === "twoNumberSpecial").length} pair combinations`);
        }
      }
    }

    // Only create groups for the valid play value
    if (numberMap.has(validGroupValueForMultiPlay)) {
      const cards = numberMap.get(validGroupValueForMultiPlay);
      if (cards.length >= 2) {
        // All combinations of 2+ cards with this value
        for (let i = 2; i <= cards.length; i++) {
          const cardIds = cards.slice(0, i).map(c => c.id);
          groups.push({ value: validGroupValueForMultiPlay, cardIds, reason: "numberGroup" });
          
          // Mark each card as part of a legal group play (add to single too)
          for (const id of cardIds) {
            single.add(id);
            if (!reasons.has(id)) reasons.set(id, "numberGroup");
          }
        }
        
        // Debug log
        if (validGroupValueForMultiPlay === floorNumber) {
          console.log(`[LEGAL_PLAYS] Multi-play groups: floor value ${floorNumber} ? ${cards.length} cards, ${groups.length} combinations`);
        } else {
          console.log(`[LEGAL_PLAYS] Multi-play groups: operation result ${validGroupValueForMultiPlay} ? ${cards.length} cards, ${groups.length} combinations`);
        }
      }
    }
  }

  // Single plays: numbers (shape match), actions, operations, power, swap
  // FREEZE RULE: When freezeActive is true, only Freeze cards can be played
  // After the frozen player draws, freezeActive becomes false and normal play resumes
  const freezeIsActive = state.freezeActive === true;
  // Also track if floor is a freeze card (for shape matching after freeze resolves)
  const floorIsFreezeCard = floorCard && floorCard.type === "action" && floorCard.action === "freeze";
  
  for (const c of hand) {
    let legal = false;
    let reason = null;

    if (c.type === "number") {
      // FREEZE RULE: Numbers cannot be played while freeze is ACTIVE
      if (freezeIsActive) {
        legal = false;
      }
      // Shape match (only when floor is NOT a Freeze)
      else if (floorShape != null && c.shape === floorShape) {
        legal = true;
        reason = "shape";
      }
      // Operation result match - BUT check if result has expired
      else if (isOperationResultMatchAllowed(state, c)) {
        // Verify result hasn't expired
        const resultActive = state.lastOperationExpiresAt != null && (state.lastOperationExpiresAt >= (state.turnCounter || 0));
        if (resultActive) {
          legal = true;
          reason = "result";
        }
      }
    } else if (c.type === "action") {
      // FREEZE RULE: When freeze is ACTIVE, only Freeze cards can be played
      if (freezeIsActive) {
        // Only Freeze cards can respond to an active freeze
        if (c.action === "freeze") {
          legal = true;
          reason = "actionMatch";
        }
      }
      // Normal action rules (when freeze is NOT active)
      else if (floorShape != null && c.shape === floorShape) {
        legal = true;
        reason = "action";
      } else if (floorCard && floorCard.type === "action") {
        // Take cards can be played on any Take floor (regardless of shape)
        const floorIsTake = floorCard.action === "take1" || floorCard.action === "take2";
        const cardIsTake = c.action === "take1" || c.action === "take2";
        if (floorIsTake && cardIsTake) {
          legal = true;
          reason = "actionMatch";
        }
        // Freeze cards can be played on any Freeze floor (regardless of shape)
        const floorIsFreeze = floorCard.action === "freeze";
        const cardIsFreeze = c.action === "freeze";
        if (floorIsFreeze && cardIsFreeze) {
          legal = true;
          reason = "actionMatch";
        }
      }
    } else if (c.type === "op") {
      // FREEZE RULE: Operations CAN be played during freeze to BREAK the freeze
      // Requires: 3 different ops (add, sub, mul) OR 2 of the same op
      // AND the current player must actually be frozen
      if (freezeIsActive) {
        // Only allow ops if this specific player is frozen (not just any player)
        const checkPlayerId = state._checkPlayerId;
        const playerIsFrozen = checkPlayerId != null && state.frozen && state.frozen[checkPlayerId];
        
        if (playerIsFrozen) {
          // Check if player can unfreeze with operations
          const ops = hand.filter(hc => hc.type === 'op');
          const opCounts = {};
          ops.forEach(o => { opCounts[o.op] = (opCounts[o.op] || 0) + 1; });
          const uniqueOps = Object.keys(opCounts).length;
          const hasTwoSameOp = Object.values(opCounts).some(count => count >= 2);
          const canUnfreeze = uniqueOps >= 3 || hasTwoSameOp;
          
          if (canUnfreeze) {
            // Allow playing operations to break freeze
            legal = true;
            reason = "unfreezeOp";
          }
          // If can't unfreeze, ops stay illegal (legal = false)
        }
        // If player is not frozen but freezeActive is true (opponent is frozen),
        // ops are not allowed during active freeze - legal stays false
      }
      // Normal operation rules (when freeze is NOT active)
      else {
        const hasNumberCard = hand.some(hc => hc.type === 'number');
        if (floorNumber != null && !hasPendingOp && !hasPendingTake && hasNumberCard) {
          legal = true;
          reason = "operation";
        }
      }
    } else if (c.type === "power") {
      // FREEZE RULE: Power cannot be played while freeze is active
      if (freezeIsActive) {
        legal = false;
      }
      // Power only playable if floor shape is established
      else if (floorShape != null) {
        legal = true;
        reason = "power";
      }
    } else if (c.type === "swap") {
      // FREEZE RULE: Swap cannot be played while freeze is active
      if (freezeIsActive) {
        legal = false;
      }
      // ACTION FLOOR RULE: On Take floors, Swap Reverse is not allowed
      // But Swap Hand IS allowed if opponent has exactly 2 cards
      else {
        const floorIsTake = floorCard && floorCard.type === "action" && (floorCard.action === "take1" || floorCard.action === "take2");
      
        if (floorIsTake) {
          // Check if Swap Hand is available (opponent has 2 cards)
          // We need to check opponent's hand size - use state._checkPlayerId to find opponent
          const checkPlayerId = state._checkPlayerId;
          if (checkPlayerId != null) {
            const oppId = checkPlayerId === 0 ? 1 : 0;
            const oppHandSize = state.hands[oppId]?.length || 0;
            if (oppHandSize === 2) {
              // Swap Hand is available - allow Swap
              legal = true;
              reason = "swapHand";
            }
            // Otherwise: no Swap allowed (can't reverse on action floor)
          }
        } else {
          // Normal: Swap always allowed
          legal = true;
          reason = "swap";
        }
      }
    }

    if (legal) {
      single.add(c.id);
      if (!reasons.has(c.id)) reasons.set(c.id, reason);
    }
  }

  return {
    single,
    groups,
    reasons,
    hasAnyMove: single.size > 0 || groups.length > 0
  };
}

/* -------------------- LEGAL MOVES (wrapper using getLegalPlays) -------------------- */

function getLegalMoves(state, playerId) {
  const hand = state.hands[playerId];
  const moves = [];

  // Special: pendingTake context
  if (state.pendingTakeCount > 0) {
    for (const c of hand) {
      if (c.type === "action" && (c.action === "take1" || c.action === "take2")) {
        moves.push({ kind: "PLAY", cardId: c.id });
      }
    }
    moves.push({ kind: "DRAW_STACK" });
    return moves;
  }

  // Special: opening phase with grab option
  if (state.openingPhase) {
    const fc = state.floorCard;
    if (isOpenFloorCard(fc)) {
      if ((fc.type === "power" || fc.type === "swap") && state.openingPhase) {
        moves.push({ kind: "GRAB_OPENING" });
      }
    }
  }

  // Get legal plays from unified source (set _checkPlayerId for ownership check)
  state._checkPlayerId = playerId;
  const plays = getLegalPlays(state, hand);
  delete state._checkPlayerId;

  // Add DRAW: available in normal phase, OR if player is pendingOp owner (but draw won't end their turn)
  if (!state.pendingOp && state.pendingTakeCount === 0) {
    moves.push({ kind: "DRAW" });
  } else if (state.pendingOp && state.pendingOp.ownerPlayerId === playerId) {
    // Owner can draw during their pending op (but turn won't end)
    moves.push({ kind: "DRAW" });
  }

  // Convert single plays
  for (const cardId of plays.single) {
    moves.push({ kind: "PLAY", cardId });
  }

  // Convert group plays to PLAY_DOUBLE format (legacy support)
  for (const group of plays.groups) {
    moves.push({ kind: "PLAY_DOUBLE", cardIds: group.cardIds, cards: hand.filter(c => group.cardIds.includes(c.id)) });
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
    // Silent reshuffle - don't clutter log
  }
  const newFloor = state.drawPile.pop() || null;
  
  // DEBUG: Trace floor reveal from deck (this is the ONLY place floorReveal should happen)
  if (typeof traceAndValidate === 'function' && newFloor) {
    traceAndValidate('floorReveal', { card: cardShort(newFloor), type: newFloor.type });
  }
  
  setFloorCard(state, newFloor);
}

// Maintain a short recent-discard history (most-recent first at end) capped at 4 cards.
function setFloorCard(state, newCard) {
  // Ensure discardHistory exists
  state.discardHistory = state.discardHistory || [];
  // NOTE: floorReveal trace is now ONLY in flipNewFloor() to prevent false logging on play actions

  const prev = state.floorCard;
  // If previous floor exists and is different from the new floor, push it into recent history
  if (prev && prev !== newCard) {
    state.discardHistory.push(prev);
  }

  // Set the new floor
  state.floorCard = newCard;
  
  // Clear pending Swap Reverse UI when a new floor-changing play happens
  if (typeof pendingSwapReverseUi !== 'undefined' && pendingSwapReverseUi.active) {
    if (typeof traceAndValidate === 'function') {
      traceAndValidate('swapReverseUiCleared', { 
        newFloorCard: newCard ? cardShort(newCard) : null, 
        prevFloorCard: pendingSwapReverseUi.floorCardAtTime 
      });
    }
    
    // Remove the ORIGINAL floor card (before swap) AND the Swap card from recentTimeline
    // Keep the duplicate floor card that was added after the swap
    // Timeline before: [...history] → [original floor] → [Swap] → [duplicate floor]
    // Timeline after:  [...history] → [duplicate floor]
    for (let i = recentTimeline.length - 1; i >= 0; i--) {
      if (recentTimeline[i].isSwapReverse) {
        // Found the Swap card - remove it AND the card before it (original floor)
        // i = Swap index, i-1 = original floor index
        if (i > 0) {
          recentTimeline.splice(i - 1, 2); // Remove original floor and swap card
        } else {
          recentTimeline.splice(i, 1); // Just remove swap if it's the first entry
        }
        break;
      }
    }
    
    pendingSwapReverseUi.active = false;
  }

  // Update floorShape/floorNumber appropriately based on the new floor card type.
  if (!newCard) {
    state.floorShape = null;
    state.floorNumber = null;
  } else if (newCard.type === 'number') {
    state.floorShape = newCard.shape;
    state.floorNumber = newCard.value;
  } else if (newCard.type === 'action') {
    // Actions set the shape but do not set a floor number
    state.floorShape = newCard.shape;
    state.floorNumber = null;
  } else {
    // For op/swap/power, keep existing floorShape/floorNumber (they remain until a number establishes or resolves)
    // No action here to avoid overwriting shape/number unintentionally.
  }

  // If discardHistory exceeds cap, move the oldest back into draw pile and shuffle
  const CAP = 4;
  if (state.discardHistory.length > CAP) {
    const excess = state.discardHistory.length - CAP;
    const toMove = state.discardHistory.splice(0, excess);
    state.drawPile = state.drawPile.concat(toMove);
    shuffle(state.drawPile);
    // Removed noisy log: recycling cards is automatic maintenance
  }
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
    logLine(`Opening action sets floor shape: ${shapeDisplay(state.floorShape)}`);
  }
}

function applyMove(state, playerId, move) {
  // Abort if no state (game was reset)
  if (!state || !state.players || !state.hands) {
    return;
  }
  
  const player = state.players[playerId];

  // Clear idle timer when a new move is made
  if (move.kind === 'PLAY' || move.kind === 'PLAY_DOUBLE' || move.kind === 'DRAW' || move.kind === 'DRAW_STACK' || move.kind === 'SWAP_BURN') {
    clearPlayerIdleTimer();
    
    // Show move message for all players (gets card info for PLAY moves)
    if (move.kind === 'PLAY' && move.cardId) {
      const card = state.hands[playerId]?.find(c => c.id === move.cardId);
      if (card) {
        // Skip Power cards here - message shown after shape is chosen
        if (card.type !== 'power') {
          showMoveMessage(playerId, move, card);
        }
      }
    } else if (move.kind === 'DRAW_STACK') {
      // Pass the take count before it gets reset
      const takeCount = state.pendingTakeCount || 1;
      showMoveMessage(playerId, move, null, { takeCount });
    } else if (move.kind === 'DRAW') {
      showMoveMessage(playerId, move, null);
    } else if (move.kind === 'PLAY_DOUBLE') {
      // Get the cards being played for the message
      const doubleCards = move.cardIds ? move.cardIds.map(id => state.hands[playerId]?.find(c => c.id === id)).filter(Boolean) : [];
      const chosenShape = move._chosenShape || (doubleCards.length > 0 ? doubleCards[doubleCards.length - 1]?.shape : null);
      showMoveMessage(playerId, move, null, { cards: doubleCards, chosenShape });
    } else if (move.kind === 'SWAP_BURN') {
      showMoveMessage(playerId, move, null);
    }
  }

  // Turn state machine: lock while resolving
  if (!state.turnPhase) state.turnPhase = 'ACTIVE';
  if (state.turnPhase !== 'ACTIVE' && move.kind !== 'UNFREEZE' && move.kind !== 'UNFREEZE_SKIP' && move.kind !== 'FREEZE_PASS' && move.kind !== 'UNFREEZE_COMBO' && move.kind !== 'CHECK_FREEZE') {
    console.warn('[TURN_GUARD] Move attempted while turn is resolving', { move, playerId });
    return;
  }
  state.turnPhase = 'RESOLVING';

  // Auto normalize on entry
  normalizeFloorIfNeeded(state);

  // If player is frozen at start of their turn, check if they can break freeze
  if (state.frozen[playerId]) {
    if (playerId === 0 && move.kind !== "UNFREEZE_SKIP" && move.kind !== "UNFREEZE" && move.kind !== "FREEZE_PASS" && move.kind !== "UNFREEZE_COMBO") {
      // Check if player can break freeze:
      // - Has 3 different operations (add, subtract, multiply)
      // - OR has 2 of the same operation
      // - OR has a Freeze card to pass it back
      const hand = state.hands[playerId];
      const ops = hand.filter(c => c.type === 'op');
      const freezeCards = hand.filter(c => c.type === 'action' && c.action === 'freeze');
      
      // Count ops by type
      const opsByType = { add: [], sub: [], mul: [] };
      ops.forEach(c => {
        if (opsByType[c.op]) opsByType[c.op].push(c);
      });
      
      const hasAdd = opsByType.add.length > 0;
      const hasSub = opsByType.sub.length > 0;
      const hasMul = opsByType.mul.length > 0;
      const uniqueOps = (hasAdd ? 1 : 0) + (hasSub ? 1 : 0) + (hasMul ? 1 : 0);
      
      // Check for combo options
      const hasThreeDifferent = uniqueOps >= 3;
      const hasTwoAdd = opsByType.add.length >= 2;
      const hasTwoSub = opsByType.sub.length >= 2;
      const hasTwoMul = opsByType.mul.length >= 2;
      
      const canUnfreeze = hasThreeDifferent || hasTwoAdd || hasTwoSub || hasTwoMul;
      const canPassFreeze = freezeCards.length > 0;
      
      // Always show prompt with ALL available options
      if (canUnfreeze || canPassFreeze) {
        state.turnPhase = 'ACTIVE';
        const options = [];
        
        // Add each available combo option with color-coded emojis
        // Green for add (+), Red for minus (-), Orange for multiply (×)
        if (hasThreeDifferent) {
          // Get one of each op type for the combo
          const comboCards = [opsByType.add[0], opsByType.sub[0], opsByType.mul[0]];
          options.push({ 
            label: 'Play your OPS cards <span style="color:#f97316">✖</span><span style="color:#ef4444">➖</span><span style="color:#22c55e">➕</span>', 
            value: "combo_three", 
            primary: true,
            comboCards: comboCards,
            html: true
          });
        }
        
        if (hasTwoAdd) {
          const comboCards = [opsByType.add[0], opsByType.add[1]];
          options.push({ 
            label: 'Play your OPS cards <span style="color:#22c55e">➕➕</span>', 
            value: "combo_add",
            primary: !hasThreeDifferent,
            comboCards: comboCards,
            html: true
          });
        }
        
        if (hasTwoSub) {
          const comboCards = [opsByType.sub[0], opsByType.sub[1]];
          options.push({ 
            label: 'Play your OPS cards <span style="color:#ef4444">➖➖</span>', 
            value: "combo_sub",
            primary: !hasThreeDifferent && !hasTwoAdd,
            comboCards: comboCards,
            html: true
          });
        }
        
        if (hasTwoMul) {
          const comboCards = [opsByType.mul[0], opsByType.mul[1]];
          options.push({ 
            label: 'Play your OPS cards <span style="color:#f97316">✖✖</span>', 
            value: "combo_mul",
            primary: !hasThreeDifferent && !hasTwoAdd && !hasTwoSub,
            comboCards: comboCards,
            html: true
          });
        }
        
        // Add freeze pass option(s) - show each freeze card if multiple
        if (canPassFreeze) {
          if (freezeCards.length === 1) {
            // Single freeze card - show with card image
            const fc = freezeCards[0];
            const shapeCap = fc.shape.charAt(0).toUpperCase() + fc.shape.slice(1).toLowerCase();
            options.push({ 
              label: `Pass Freeze (${shapeCap})`, 
              value: "freeze_pass_0",
              primary: !canUnfreeze,
              freezeCard: fc,
              cardShape: fc.shape,
              cardValue: 'Freeze',
              card: fc,
              isFreezePass: true
            });
          } else {
            // Multiple freeze cards - show each as separate option with card image
            freezeCards.forEach((fc, idx) => {
              const shapeCap = fc.shape.charAt(0).toUpperCase() + fc.shape.slice(1).toLowerCase();
              options.push({ 
                label: `Pass ${shapeCap} Freeze`, 
                value: `freeze_pass_${idx}`,
                primary: !canUnfreeze && idx === 0,
                freezeCard: fc,
                cardShape: fc.shape,
                cardValue: 'Freeze',
                card: fc,
                isFreezePass: true
              });
            });
          }
        }
        
        // Always add skip option
        options.push({ label: "Draw 1 & Skip Turn", value: "skip", cancel: true });
        
        // Show title with unfreeze message only if operation combos are available
        const title = canUnfreeze ? "YOU CAN UNFREEZE YOURSELF" : "OPTIONS (UNFREEZE)";
        
        showChoiceModal(title, options, (choice) => {
          if (choice === "skip") {
            applyMove(state, playerId, { kind: "UNFREEZE_SKIP" });
          } else if (choice && choice.startsWith("freeze_pass_")) {
            // Find the selected freeze card option
            const selectedOption = options.find(o => o.value === choice);
            if (selectedOption && selectedOption.freezeCard) {
              applyMove(state, playerId, { kind: "FREEZE_PASS", cardId: selectedOption.freezeCard.id });
            }
          } else if (choice && choice.startsWith("combo_")) {
            // Find the selected option and get its combo cards
            const selectedOption = options.find(o => o.value === choice);
            if (selectedOption && selectedOption.comboCards) {
              applyMove(state, playerId, { 
                kind: "UNFREEZE_COMBO", 
                cardIds: selectedOption.comboCards.map(c => c.id) 
              });
            }
          }
        });
        return;
      } else {
        // Cannot unfreeze - auto draw and skip
        applyMove(state, playerId, { kind: "UNFREEZE_SKIP" });
        return;
      }
    }
    
    if (move.kind === "UNFREEZE_COMBO") {
      // Player breaks freeze by playing a combo of operation cards
      const cardIds = move.cardIds || [];
      const playedCards = [];
      
      // Remove all combo cards from hand and add to discard
      cardIds.forEach(cardId => {
        const card = removeFromHandById(state, playerId, cardId);
        if (card) {
          playedCards.push(card);
          pushToDiscard(state, card);
        }
      });
      
      if (playedCards.length >= 2) {
        // Successfully broke freeze
        state.frozen[playerId] = false;
        state.freezeActive = false;
        state.freezeBreakOps = null;
        state.unfreezeMode = false;
        
        // Floor shape stays as freeze card shape (already set when freeze was played)
        // Don't change floorCard or floorShape
        
        // Log and trace the unfreeze
        const opSymbols = playedCards.map(c => OP_ICON[c.op] || c.op).join(', ');
        logAction(player.name, 'freezeResolve', { message: `${player.name} breaks freeze with ${opSymbols}!` });
        traceAndValidate('unfreeze', { playerId, method: 'combo', cards: playedCards.map(c => cardShort(c)) });
        
        // Play sound
        playSFX('playCard');
        
        // Store played cards for recent timeline display
        state.lastMultiPlayCards = [...playedCards];
        state.lastPlayedStack = playedCards.map(c => cardShort(c));
        state.lastPlayedCard = playedCards[0]; // Set first op to trigger recent timeline
        
        // Show icon for the operation
        if (playedCards.length > 0) {
          showCardIcon(playedCards[0]);
        }
        
        // Render FIRST to capture the ops in recent timeline before endTurn clears lastPlayedStack
        render();
        
        // Check for win
        if (state.hands[playerId].length === 0) return win(state, playerId);
        
        // Turn ENDS - pass to next player (opponent resumes with freeze card's shape)
        endTurn(state);
        return;
      } else {
        // Failed to break freeze - shouldn't happen but fallback to skip
        applyMove(state, playerId, { kind: "UNFREEZE_SKIP" });
        return;
      }
    }
    
    if (move.kind === "UNFREEZE_SKIP") {
      state.frozen[playerId] = false;
      state.freezeActive = false; // Clear freeze - it has resolved
      state.freezeBreakOps = null; // Clear any partial freeze break progress
      state.unfreezeMode = false;
      playSFX('draw'); // SFX: Draw from freeze
      drawCards(state, playerId, 1);
      
      // Show frozen draw message
      const playerName = playerId === 0 ? 'You' : (state.players[playerId]?.name || `Player ${playerId + 1}`);
      const frozenMsg = `${playerName} ${playerId === 0 ? 'are' : 'is'} frozen and drew a card`;
      showTurnActionMessage(frozenMsg, false, false);
      
      logAction(player.name, 'draw', { message: `${player.name} draws and skips turn. Freeze resolved.` });
      endTurn(state);
      return;
    }
    
    if (move.kind === "FREEZE_PASS") {
      // Player passes freeze by playing a freeze card
      const freezeCard = removeFromHandById(state, playerId, move.cardId);
      if (!freezeCard || freezeCard.type !== 'action' || freezeCard.action !== 'freeze') {
        // Invalid move - return card if it exists
        if (freezeCard) state.hands[playerId].push(freezeCard);
        return;
      }
      
      state.frozen[playerId] = false;
      state.freezeBreakOps = null; // Clear any partial freeze break progress
      state.unfreezeMode = false;
      const nextPlayer = nextIndex(state, playerId, 1);
      state.frozen[nextPlayer] = true;
      state.freezeActive = true; // Freeze is still active - just passed to opponent
      
      setFloorCard(state, freezeCard);
      state.floorShape = freezeCard.shape;
      state.lastPlayedCard = freezeCard;
      pushToDiscard(state, freezeCard);
      
      playSFX('freeze'); // SFX: Freeze
      showCardIcon(freezeCard); // Pass full card object for icon mapping
      logAction(player.name, 'play', { message: `${player.name} plays Freeze ${shapeDisplay(freezeCard.shape)} to pass it – ${state.players[nextPlayer].name} is frozen!` });
      playSFX('draw'); // SFX: Draw from freeze
      drawCards(state, nextPlayer, 1);
      
      // Check for win - freeze card played as last card
      if (state.hands[playerId].length === 0) return win(state, playerId);
      
      endTurn(state);
      return;
    }
    
    if (move.kind === "UNFREEZE") {
      // Player unfreezes by paying operations
      state.frozen[playerId] = false;
      state.freezeActive = false;
      logAction(player.name, 'freezeResolve', { message: `${player.name} breaks freeze by paying operations!` });
      // After unfreezing, pass turn to next player
      endTurn(state);
      return;
    }
    
    // CPU freeze handling: check if CPU can unfreeze with operations
    if (playerId !== 0) {
      // GUARD: If CPU sent a PLAY move but is frozen without proper unfreeze ability,
      // reject the move and fall through to auto-skip
      if (move.kind === "PLAY") {
        const card = state.hands[playerId]?.find(c => c.id === move.cardId);
        if (card && card.type !== 'action') {
          // Non-freeze-pass card attempted while frozen - ignore and auto-skip
          console.warn('[FREEZE_GUARD] CPU attempted illegal play while frozen:', cardShort(card));
          if (typeof traceAndValidate === 'function') {
            traceAndValidate('cpuPlayRejected', { card: cardShort(card), reason: 'frozen-illegal-play' });
          }
          // Fall through to auto-skip below
        } else if (card && card.type === 'action' && card.action === 'freeze') {
          // This is a freeze pass - convert to proper FREEZE_PASS move
          applyMove(state, playerId, { kind: "FREEZE_PASS", cardId: card.id });
          return;
        }
      }
      
      const hand = state.hands[playerId];
      const ops = hand.filter(c => c.type === 'op');
      const freezeCard = hand.find(c => c.type === 'action' && c.action === 'freeze');
      
      // Count ops by type for combo selection
      const opsByType = { add: [], sub: [], mul: [] };
      ops.forEach(c => {
        if (opsByType[c.op]) opsByType[c.op].push(c);
      });
      
      const hasThreeDifferent = opsByType.add.length > 0 && opsByType.sub.length > 0 && opsByType.mul.length > 0;
      const hasTwoAdd = opsByType.add.length >= 2;
      const hasTwoSub = opsByType.sub.length >= 2;
      const hasTwoMul = opsByType.mul.length >= 2;
      const canUnfreeze = hasThreeDifferent || hasTwoAdd || hasTwoSub || hasTwoMul;
      
      // CPU priority: pass freeze if possible, then unfreeze with ops, else draw
      if (freezeCard) {
        // Pass freeze to opponent
        applyMove(state, playerId, { kind: "FREEZE_PASS", cardId: freezeCard.id });
        return;
      } else if (canUnfreeze) {
        // CPU uses UNFREEZE_COMBO just like human player
        // Choose best combo: prefer 2 same (saves ops) over 3 different
        let comboCards = null;
        if (hasTwoMul) {
          comboCards = [opsByType.mul[0], opsByType.mul[1]];
        } else if (hasTwoSub) {
          comboCards = [opsByType.sub[0], opsByType.sub[1]];
        } else if (hasTwoAdd) {
          comboCards = [opsByType.add[0], opsByType.add[1]];
        } else if (hasThreeDifferent) {
          comboCards = [opsByType.add[0], opsByType.sub[0], opsByType.mul[0]];
        }
        
        if (comboCards) {
          applyMove(state, playerId, { 
            kind: "UNFREEZE_COMBO", 
            cardIds: comboCards.map(c => c.id) 
          });
          return;
        }
      }
      
      // No options - auto-skip with draw
      state.frozen[playerId] = false;
      state.freezeActive = false;
      state.freezeBreakOps = null; // Clear any partial freeze break progress
      playSFX('draw'); // SFX: Draw from freeze
      drawCards(state, playerId, 1);
      // Trace the freeze-skip draw
      traceAndValidate('draw', { playerId, handSize: state.hands[playerId].length, reason: 'freeze-skip' });
      logAction(player.name, 'draw', { message: `${player.name} draws and skips turn.` });
      endTurn(state);
      return;
    }
  }

  // Resolve take stack
  // Resolve pending Take
  if (state.pendingTakeCount > 0) {
    if (move.kind === "PLAY") {
      const c = removeFromHandById(state, playerId, move.cardId);
      if (!c) return;
      
      // Reset draw loop counter on any card play (Fix #3)
      consecutiveDrawCount = 0;
      
      // Only allow take1/take2 as responses
      if (!(c.type === "action" && (c.action === "take1" || c.action === "take2"))) {
        // invalid: return card back
        state.hands[playerId].push(c);
        return;
      }
      // add to pending count
      const amt = (c.action === "take1" ? 1 : 2);
      state.pendingTakeCount += amt;
      // Update floor shape to the last Take played (per rules: last Take sets shape)
      state.pendingTakeShape = c.shape;
      setFloorCard(state, c);
      state.floorShape = c.shape; // Floor shape becomes the last Take's shape
      state.lastPlayedCard = c;
      pushToDiscard(state, c); // keep history
      playSFX('playCard'); // SFX: Take stacked
      logAction(player.name, 'play', { message: `${player.name.toUpperCase()} STACKS ${ACTION_LABEL[c.action].toUpperCase()} (+${amt}). TAKE STACK IS NOW ${state.pendingTakeCount}.` });
      // DEBUG: Trace take stack increment
      traceAndValidate('takeStackIncrement', { amt, total: state.pendingTakeCount, shape: c.shape });
      state.takeActive = true; // Keep take active while stacking
      endTurn(state);
      return;
    }

    if (move.kind === "DRAW_STACK") {
      playSFX('draw'); // SFX: Draw from take stack
      drawCards(state, playerId, state.pendingTakeCount);
      logAction(player.name, 'takeStack', { message: `${player.name.toUpperCase()} TAKES ${state.pendingTakeCount} AND LOSES THEIR TURN.` });
      // DEBUG: Trace take stack resolution
      traceAndValidate('takeStackResolve', { drawn: state.pendingTakeCount, playerId });
      // After drawing, CLEAR pendingTakeCount and set floorShape to pendingTakeShape
      const shape = state.pendingTakeShape;
      state.pendingTakeCount = 0;
      state.pendingTakeShape = null;
      state.takeActive = false;
      if (shape != null) state.floorShape = shape; // Lock shape to last Take's shape
      state.lastTakePlayerId = null; // Clear taker tracking
      // Immediately advance to next player (auto-resolution: no extra click needed)
      endTurn(state);
      return;
    }

    // default fallback
    return;
  }

  // Opening grab
  if (move.kind === "GRAB_OPENING") {
    if (!state.openingPhase) {
      console.log('[GRAB_OPENING] Blocked - not in opening phase');
      state.turnPhase = 'ACTIVE';
      render();
      return;
    }
    const fc = state.floorCard;
    if (!(fc && (fc.type === "power" || fc.type === "swap"))) {
      console.log('[GRAB_OPENING] Blocked - floor is not Power/Swap', fc);
      state.turnPhase = 'ACTIVE';
      render();
      return;
    }

    console.log('[GRAB_OPENING] Executing - grabbing', cardShort(fc));
    
    // Add the Power/Swap card to the player's hand
    state.hands[playerId].push(fc);
    logAction(player.name, 'draw', { message: `${player.name} grabs opening ${cardShort(fc)} (now ${state.hands[playerId].length} cards) and loses turn.` });
    
    // Add grabbed card to history before dealing new floor
    state.discardHistory = state.discardHistory || [];
    state.discardHistory.push(fc);
    
    // Clear floor reference and flip new card from deck
    state.floorCard = null;
    flipNewFloor(state);
    
    console.log('[GRAB_OPENING] New floor card:', state.floorCard ? cardShort(state.floorCard) : 'none');
    console.log('[GRAB_OPENING] Player hand size:', state.hands[playerId].length);
    
    // Check if the new floor card is also Power/Swap - if so, keep openingPhase for next player
    const newFloor = state.floorCard;
    if (newFloor && (newFloor.type === "power" || newFloor.type === "swap")) {
      // Keep openingPhase = true so next player also gets the grab option
      state.openingPromptShown = false; // Reset so next player sees prompt
    } else {
      // End opening phase if new floor is not Power/Swap
      state.openingPhase = false;
    }
    
    // Reset turn phase before ending turn
    state.turnPhase = 'ACTIVE';
    
    // End the current player's turn (they lose their turn for grabbing)
    endTurn(state);
    return;
  }

  if (move.kind === "SWAP_BURN") {
    // Discard Swap to draw bottom card. This does NOT end the turn.
    // Player may continue to play another card or draw normally.
    playSFX('swap'); // SFX: Swap burn
    state.swapActionType = 'picknew';
    
    // Track current player before swap for invariant
    const playerBeforeSwap = state.currentPlayer;
    const floorBefore = state.floorCard;
    
    if (state.drawPile.length === 0) {
      const keep = state.floorCard;
      const pool = state.discardPile.splice(0);
      shuffle(pool);
      state.drawPile = pool;
      state.floorCard = keep;
      // Silent reshuffle
    }
    const bottom = state.drawPile.shift();
    if (bottom) {
      state.hands[playerId].push(bottom);
      logAction(player.name, 'swapDiscard', { message: `${player.name} burns SWAP and draws from bottom. Turn continues.` });
      
      // DEBUG: Trace swap discard
      traceAndValidate('swapDiscard', { 
        playerId, 
        newCard: cardShort(bottom), 
        handSize: state.hands[playerId].length 
      });
    } else {
      logAction(player.name, 'swapDiscard', { message: `${player.name} burns Swap but bottom draw failed.` });
      traceAndValidate('swapDiscard', { playerId, newCard: null, failed: true });
    }
    
    // INVARIANT: Floor must not change during swap discard
    if (DEBUG_ENABLED && state.floorCard !== floorBefore) {
      console.error('[SWAP_DISCARD_BUG] Floor changed during swap discard!', {
        before: floorBefore ? cardShort(floorBefore) : null,
        after: state.floorCard ? cardShort(state.floorCard) : null
      });
    }
    
    // INVARIANT: Current player must remain the same
    if (DEBUG_ENABLED && state.currentPlayer !== playerBeforeSwap) {
      console.error('[SWAP_DISCARD_BUG] Player changed during swap discard!', {
        before: playerBeforeSwap,
        after: state.currentPlayer
      });
    }
    
    // DO NOT call endTurn - player continues their turn
    state.turnPhase = 'ACTIVE';
    render();
    
    // If CPU, continue their turn (they may play or draw)
    if (state.players[state.currentPlayer].isCPU) {
      maybeCPUTurn();
    }
    return;
  }

  if (move.kind === "DRAW") {
    // Capture floor state before draw for invariant check
    const floorBefore = state.floorCard;
    const floorShapeBefore = state.floorShape;
    const floorNumberBefore = state.floorNumber;
    
    // FREEZE RULE: Drawing while freeze is active resolves the freeze
    // ONLY if the FROZEN player draws (not any player)
    // After the frozen player draws, they are unfrozen and normal play resumes
    if (state.freezeActive && state.frozen[playerId]) {
      state.freezeActive = false;
      state.frozen[playerId] = false;
      console.log(`[FREEZE] ${player.name} (frozen) draws to resolve freeze - freeze is now inactive`);
    }
    
    // Check if player is drawing during their own pending operation
    const isOwnerDuringPendingOp = state.pendingOp && state.pendingOp.ownerPlayerId === playerId;
    
    drawCards(state, playerId, 1);
    logAction(player.name, 'draw', { message: `${player.name} draws 1.` });
    
    // DEBUG: Trace draw action
    traceAndValidate('draw', { playerId, handSize: state.hands[playerId].length, duringPendingOp: isOwnerDuringPendingOp });
    
    // If drawing during own pending op: DO NOT clear pendingOp, DO NOT end turn
    // Player must still resolve their operation
    if (isOwnerDuringPendingOp) {
      console.log(`[DRAW] ${player.name} draws during own pending operation - turn continues`);
      state.turnPhase = 'ACTIVE';
      render();
      // If CPU, continue trying to resolve
      if (state.players[state.currentPlayer].isCPU) maybeCPUTurn();
      return;
    }
    
    // Track consecutive draws for debugging/analytics (no longer flips floor)
    consecutiveDrawCount++;
    // Note: Removed auto-flip after 6 draws - players should keep drawing until someone can play
    
    endTurn(state);
    return;
  }

  if (move.kind === "PLAY_DOUBLE") {
    // Multiple number cards with same value. Last card played sets shape.
    // Reset draw loop counter on any card play (Fix #3)
    consecutiveDrawCount = 0;
    
    // Clear operation equation display on new play (UI only)
    state.opEquationDisplay = null;
    
    const cards = move.cardIds.map(id => removeFromHandById(state, playerId, id));
    if (cards.some(c => !c)) {
      // Return all cards if any missing
      cards.filter(c => c).forEach(c => state.hands[playerId].push(c));
      return;
    }
    
    // Validate all cards are numbers with same value
    const value = cards[0].value;
    if (!cards.every(c => c.type === "number" && c.value === value)) {
      cards.forEach(c => state.hands[playerId].push(c));
      return;
    }
    
    // Floor must be a number to allow this
    if (!(state.floorCard && state.floorCard.type === "number" && state.floorNumber != null)) {
      cards.forEach(c => state.hands[playerId].push(c));
      return;
    }

    // Require the value to match the floorNumber
    if (value !== state.floorNumber) {
      cards.forEach(c => state.hands[playerId].push(c));
      return;
    }

    // Get unique shapes from the cards
    const shapes = [...new Set(cards.map(c => c.shape))];
    
    // Log multi-number play details
    const shapesList = shapes.map(s => shapeDisplay(s)).join(', ');
    const valuesList = cards.map(c => c.value).join(',');
    logAction(player.name, 'play', {
      message: `${player.name} plays ${cards.length} cards: ${valuesList} (mixed shapes: ${shapesList})`
    });

    // Check if shape was pre-selected via card selection modal
    if (move._chosenShape && shapes.includes(move._chosenShape)) {
      const chosenShape = move._chosenShape;
      playSFX('playCard');
      cards.forEach(c => pushToDiscard(state, c));
      const lastCard = cards.find(c => c.shape === chosenShape) || cards[cards.length - 1];
      
      // Reorder cards so chosen-shape card is last for floor preview
      const orderedCards = cards.filter(c => c.shape !== chosenShape).concat(cards.filter(c => c.shape === chosenShape));
      state.lastPlayedStack = orderedCards.map(c => cardShort(c));
      state.lastMultiPlayCards = orderedCards; // Store actual cards for recent timeline
      
      setFloorCard(state, lastCard);
      state.floorShape = chosenShape;
      state.floorNumber = value;
      state.openingPhase = false;
      state.lastPlayedCard = lastCard;
      if (state.multiPlay) state.multiPlay.stage = 'idle';
      logAction(player.name, 'play', { message: `Floor set to ${shapeDisplay(chosenShape)} ${value}.` });
      if (state.hands[playerId].length === 0) return win(state, playerId);
      endTurn(state);
      return;
    }

    // If player is human and multiple shapes available, ask which shape to set
    if (!state.players[playerId].isCPU && shapes.length > 1) {
      // Get remaining hand (excluding cards being played)
      const cardsBeingPlayedIds = new Set(cards.map(c => c.id));
      const remainingHand = state.hands[playerId].filter(c => !cardsBeingPlayedIds.has(c.id));
      const remainingCounts = getShapeCounts(remainingHand);
      const opts = shapes.map(s => ({ key: s, label: `${shapeDisplay(s)} ${s} (${remainingCounts[s]} cards available)` }));
      
      // Set turnPhase to ACTIVE before showing prompt to prevent blocking (Fix: Multi-play blocking)
      state.turnPhase = 'ACTIVE';
      
      // Set multi-play stage to chooseShape
      if (state.multiPlay) {
        state.multiPlay.stage = 'chooseShape';
        state.multiPlay.ownerPlayerId = playerId;
      }
      
      showChoicePrompt('Choose shape to set', opts, (chosenShape) => {
        if (!chosenShape) {
          // Back to hand
          cards.forEach(c => state.hands[playerId].push(c));
          if (state.multiPlay) state.multiPlay.stage = 'idle';
          render();
          return;
        }
        
        // DEBUG: Trace shape chosen
        if (typeof traceAndValidate === 'function') {
          traceAndValidate('multiShapeChosen', { shape: chosenShape, shapeSym: shapeDisplay(chosenShape), playerId });
        }
        
        // Apply the double play
        playSFX('playCard');
        cards.forEach(c => pushToDiscard(state, c));
        const lastCard = cards.find(c => c.shape === chosenShape) || cards[cards.length - 1];
        
        // Reorder cards so chosen-shape card is last for floor preview
        const orderedCards = cards.filter(c => c.shape !== chosenShape).concat(cards.filter(c => c.shape === chosenShape));
        state.lastPlayedStack = orderedCards.map(c => cardShort(c));
        
        // DEBUG: Trace multi-play commit
        if (typeof traceAndValidate === 'function') {
          traceAndValidate('multiCommit', { cards: state.lastPlayedStack, count: cards.length, chosenShape, floorShape: chosenShape });
        }
        state.lastMultiPlayCards = orderedCards; // Store actual cards for recent timeline
        
        setFloorCard(state, lastCard);
        state.floorShape = chosenShape;
        state.floorNumber = value;
        state.openingPhase = false;
        state.lastPlayedCard = lastCard;
        // Clear operation result - multi-play resets the floor context
        state.lastOperationResult = null;
        state.lastOperationExpiresAt = null;
        state.lastOperation = null;
        if (state.multiPlay) state.multiPlay.stage = 'idle';
        logAction(player.name, 'play', { message: `Floor set to ${shapeDisplay(chosenShape)} ${value}.` });
        if (state.hands[playerId].length === 0) return win(state, playerId);
        endTurn(state);
      }, true);
      return;
    }
    
    // CPU or single shape: use last card's shape
    playSFX('playCard');
    cards.forEach(c => pushToDiscard(state, c));
    const lastCard = cards[cards.length - 1];
    
    // Set lastPlayedStack for floor preview
    state.lastPlayedStack = cards.map(c => cardShort(c));
    state.lastMultiPlayCards = [...cards]; // Store actual cards for recent timeline
    
    // DEBUG: Trace multi-play commit
    if (typeof traceAndValidate === 'function') {
      traceAndValidate('multiCommit', { cards: state.lastPlayedStack, count: cards.length, chosenShape: lastCard.shape, floorShape: lastCard.shape });
    }
    
    setFloorCard(state, lastCard);
    state.floorShape = lastCard.shape;
    state.floorNumber = value;
    state.openingPhase = false;
    state.lastPlayedCard = lastCard;
    // Clear operation result - multi-play resets the floor context
    state.lastOperationResult = null;
    state.lastOperationExpiresAt = null;
    state.lastOperation = null;
    if (state.multiPlay) state.multiPlay.stage = 'idle';
    logAction(player.name, 'play', { message: `Floor set to ${shapeDisplay(lastCard.shape)} ${value}.` });
    if (state.hands[playerId].length === 0) return win(state, playerId);
    endTurn(state);
    return;
  }

  if (move.kind === "PLAY") {
    // Clear swap reverse flag when a new card is played
    state.swapReverseActive = false;
    state.swapActionType = null;
    // NOTE: Do NOT clear freezeActive here - it must persist until freeze is resolved
    // (via draw/skip, freeze-break ops, or freeze-pass). Clearing here would break
    // the freeze-break detection at line 8951.
    state.powerActive = false;
    // DON'T reset takeActive here - it's managed in the pending Take section above
    
    // Clear operation equation display on new play (UI only)
    state.opEquationDisplay = null;
    
    // Reset draw loop counter on any card play (Fix #3)
    consecutiveDrawCount = 0;
    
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
        render();
        return;
      }
    }

    // Pending operation: must be a number
    if (state.pendingOp) {
      const owner = state.pendingOperation?.byPlayer;
      const actor = playerId === 0 ? 'You' : state.players[playerId].name;
      const actorType = playerId === 0 ? 'human' : 'cpu';
      if (owner && owner !== actorType) {
        // Prevent resolving someone else's pending operation
        state.hands[playerId].push(c);
        setNotice("You cannot resolve the opponent's Operation.", "warn");
        render();
        return;
      }
      if (c.type !== "number") {
        state.hands[playerId].push(c);
        setNotice("You must play a Number to resolve the Operation.", "warn");
        render();
        return;
      }
      const { opType, baseNumber } = state.pendingOp;
      const result = resolveOperation(opType, baseNumber, c.value);
      state.pendingOp = null;
      state.pendingOperation = null;
      
      // Reset draw loop counter on successful play (Fix #3)
      consecutiveDrawCount = 0;
      
      // Move resolving number to discard and make it the new floor (last card to close operation)
      pushToDiscard(state, c);
      setFloorCard(state, c);
      state.lastPlayedCard = c;
      state.floorShape = c.shape;
      // The floor's numeric value is the resolving card's value
      state.floorNumber = c.value;
      state.openingPhase = false;

      // Also record the operation result separately so players may play the result-match option
      state.lastOperation = { opType: opType, a: baseNumber, b: c.value, result: result };
      state.lastOperationResult = result;
      lastOperationResult = result;
      // Set expiry so this operation result is available ONLY for the current turn (immediate follow-up play)
      // Once the turn ends, the result expires and cannot be used on future turns
      state.lastOperationExpiresAt = (state.turnCounter || 0) + 1;
      
      // Set operation equation display for UI overlay
      // Calculate true result before modulo for display purposes
      let trueResult;
      if (opType === 'add') trueResult = baseNumber + c.value;
      else if (opType === 'mul') trueResult = baseNumber * c.value;
      else if (opType === 'sub') trueResult = Math.max(baseNumber, c.value) - Math.min(baseNumber, c.value);
      else trueResult = result;
      
      state.opEquationDisplay = { 
        baseNumber: baseNumber, 
        opType: opType, 
        operand: c.value, 
        result: result,
        trueResult: trueResult
      };

      // Log operation resolution with full detail
      const player = state.players.find(p => p.id === playerId);
      const opSymbol = OP_ICON[opType] || opType;
      logAction(player.name, 'operationResolve', {
        message: `${player.name} resolves: ${baseNumber} ${opSymbol} ${c.value} = ${result} ? Floor: ${shapeDisplay(c.shape)} ${c.value}`
      });

      // DEBUG: Trace operation resolution
      traceAndValidate('operationResolve', { opType, baseNumber, operand: c.value, result, floorShape: c.shape });

      if (state.hands[playerId].length === 0) return win(state, playerId);
      endTurn(state);
      return;
    }

    // Normal validation by card type
    if (c.type === "number") {
      // If floorShape is not set yet (opening op or action), allow number to establish.
      if (state.floorShape == null && state.openingPhase) {
        // This is the first number establishing the floor after open floor.
        pushToDiscard(state, c);
        setFloorCard(state, c);
        state.lastPlayedCard = c;
        establishFloorFromNumber(state, c);
        showCardIcon(c); // Show number shape icon
        logAction(player.name, 'play', { message: `${player.name} sets floor with ${cardShort(c)}.` });
        if (state.hands[playerId].length === 0) return win(state, playerId);
        endTurn(state);
        return;
      }

      if (!canPlayNumber(state, c) && !isOperationResultMatchAllowed(state, c)) {
        state.hands[playerId].push(c);
        // DEBUG: Trace failed play with shape comparison
        if (typeof traceAndValidate === 'function') {
          const floorShapeSym = shapeDisplay(state.floorShape) || 'none';
          const cardShapeSym = shapeDisplay(c.shape) || '?';
          traceAndValidate('playFailed', { card: cardShort(c), reason: `Shape mismatch: ${cardShapeSym} ≠ ${floorShapeSym}` });
        }
        setNotice("Not playable: Number must match Floor Shape (unless result-match).", "warn");
        state.turnPhase = 'ACTIVE';
        render();
        return;
      }

      // If this is an operation-result match (special case) AND the card doesn't match floor shape normally,
      // play it as a result match. If shape already matches, skip this and use normal play path.
      if (!canPlayNumber(state, c) && isOperationResultMatchAllowed(state, c)) {
        // Verify result hasn't expired before allowing play (Fix #2)
        const resultActive = state.lastOperationExpiresAt != null && (state.lastOperationExpiresAt >= (state.turnCounter || 0));
        if (!resultActive) {
          state.hands[playerId].push(c);
          // DEBUG: Trace failed play
          if (typeof traceAndValidate === 'function') {
            traceAndValidate('playFailed', { card: cardShort(c), reason: 'Operation result expired' });
          }
          setNotice("Operation result has expired. Number must match Floor Shape.", "warn");
          state.turnPhase = 'ACTIVE';
          render();
          return;
        }
        
        pushToDiscard(state, c);
        setFloorCard(state, c);
        state.lastPlayedCard = c;
        state.floorShape = c.shape;
        state.floorNumber = c.value;
        
        // Consume the special result-match state
        lastOperationResult = null;
        state.lastOperation = null;
        state.lastOperationExpiresAt = null;
        state.lastOperationResult = null;
        
        // Reset draw loop counter on successful play (Fix #3)
        consecutiveDrawCount = 0;
        
        showCardIcon(c); // Show number shape icon
        logAction(player.name, 'play', { message: `${player.name} plays ${cardShort(c)} (result match).` });
        // DEBUG: Trace result-match play
        traceAndValidate('playResultMatch', { card: cardShort(c), value: c.value, shape: c.shape });
        if (state.hands[playerId].length === 0) return win(state, playerId);
        endTurn(state);
        return;
      }

      // Normal number play becomes the new floor
      pushToDiscard(state, c);
      setFloorCard(state, c);
      state.lastPlayedCard = c;
      state.floorShape = c.shape;
      if (state.floorNumber == null) state.floorNumber = c.value;
      state.openingPhase = false;
      
      // Reset draw loop counter on successful play (Fix #3)
      consecutiveDrawCount = 0;
      
      showCardIcon(c); // Show number shape icon
      logAction(player.name, 'play', { message: `${player.name} plays ${cardShort(c)}.` });
      // DEBUG: Trace normal play
      traceAndValidate('playNumber', { card: cardShort(c), value: c.value, shape: c.shape });
      if (state.hands[playerId].length === 0) return win(state, playerId);
      endTurn(state);
      return;
    }

    if (c.type === "op") {
      if (!canPlayOperation(state, c, playerId)) {
        // During opening, operations are illegal if no floor number is set.
        if (state.openingPhase && state.floorNumber == null) {
          state.hands[playerId].push(c);
          // DEBUG: Trace failed play
          if (typeof traceAndValidate === 'function') {
            traceAndValidate('playFailed', { card: cardShort(c), reason: 'Op not allowed in opening without Number' });
          }
          setNotice("Operations are not allowed during opening when floor has no Number.", "warn");
          state.turnPhase = 'ACTIVE';
          render();
          return;
        }
        state.hands[playerId].push(c);
        // DEBUG: Trace failed play
        if (typeof traceAndValidate === 'function') {
          traceAndValidate('playFailed', { card: cardShort(c), reason: 'Op needs Number on floor' });
        }
        setNotice("Operation can only be played when a Number is on the floor.", "warn");
        state.turnPhase = 'ACTIVE';
        render();
        return;
      }

      // Normal operation play: go to pending resolve with a number
      pushToDiscard(state, c);
      setFloorCard(state, c);
      state.lastPlayedCard = c;
      state.pendingOp = { opType: c.op, baseNumber: state.floorNumber, ownerPlayerId: playerId };
      // DEBUG: Trace operation play
      traceAndValidate('playOp', { opType: c.op, baseNumber: state.floorNumber, card: cardShort(c), owner: playerId });
      state.pendingOperation = {
        byPlayer: state.players[playerId].isCPU ? 'cpu' : 'human',
        opCardId: c.id,
        opType: c.op,
        baseNumber: state.floorNumber,
        step: 'awaitOperand'
      };
      
      // Set partial operation equation display (awaiting operand)
      state.opEquationDisplay = {
        baseNumber: state.floorNumber,
        opType: c.op,
        operand: null,
        result: null,
        pending: true
      };
      
      logAction(player.name, 'play', { message: `${player.name} plays Operation ${OP_ICON[c.op]} — must now play a Number.` });
      playSFX('playCard'); // SFX: Operation played
      showCardIcon(c); // Show operation icon
      
      // Turn does NOT end until resolved; keep current player.
      state.turnPhase = 'ACTIVE';
      render();
      // If CPU played the operation, prompt CPU to resolve it immediately.
      if (state.players[state.currentPlayer].isCPU) maybeCPUTurn();
      return;
    }

    if (c.type === "action") {
      // When pendingTakeCount > 0, only Take1/Take2 are legal (enforced by getLegalMoves)
      // No need to clear pending state here - it persists until someone draws it

      // If floorShape exists, action must match shape (normal). During opening action handling, match already enforced.
      if (!state.openingPhase && !canPlayActionNormal(state, c)) {
        state.hands[playerId].push(c);
        // DEBUG: Trace failed play with shape comparison
        if (typeof traceAndValidate === 'function') {
          const floorShapeSym = shapeDisplay(state.floorShape) || 'none';
          const cardShapeSym = shapeDisplay(c.shape) || '?';
          traceAndValidate('playFailed', { card: cardShort(c), reason: `Action shape mismatch: ${cardShapeSym} ≠ ${floorShapeSym}` });
        }
        setNotice("Action must match Floor Shape.", "warn");
        render();
        return;
      }

      pushToDiscard(state, c);
      setFloorCard(state, c);
      state.lastPlayedCard = c;
      state.floorShape = c.shape;
      state.openingPhase = false;

      if (c.action === "freeze") {
        playSFX('freeze'); // SFX: Freeze
        showCardIcon(c); // Pass full card object for icon mapping
        const target = nextIndex(state, playerId, 1);
        state.frozen[target] = true;
        state.freezeActive = true;
        const targetPlayer = state.players[target];
        logAction(player.name, 'play', { message: `${player.name} plays Freeze ${shapeDisplay(c.shape)} ? ${targetPlayer.name} is frozen!` });
        playSFX('draw'); // SFX: Draw from freeze
        drawCards(state, target, 1); // immediate draw per your rules
      }

      if (c.action === "take1" || c.action === "take2") {
        // Start / add pending take
        const amt = (c.action === "take1" ? 1 : 2);
        showCardIcon(c); // Pass full card object for icon mapping
        state.pendingTakeCount += amt;
        state.pendingTakeShape = c.shape;
        state.takeActive = true;
        logAction(player.name, 'play', { message: `${player.name.toUpperCase()} PLAYS ${ACTION_LABEL[c.action].toUpperCase()} ${shapeDisplay(c.shape).toUpperCase()} (+${amt}). TAKE STACK IS NOW ${state.pendingTakeCount}.` });
        // DEBUG: Trace take card play with stack total
        traceAndValidate('takePlay', { card: cardShort(c), action: c.action, amt, total: state.pendingTakeCount, shape: c.shape });
        // record who played the last take so we can return turn to them if opponent draws the stack
        state.lastTakePlayerId = playerId;
        playSFX('playCard'); // SFX: Take
      }

      if (state.hands[playerId].length === 0) {
        // In your rules: take cards can be winning if legally played; we allow it here.
        return win(state, playerId);
      }

      endTurn(state);
      return;
    }

    if (c.type === "power") {
      logAction(player.name, 'play', { message: `${player.name} plays POWER.` });
      // DEBUG: Trace power card play
      traceAndValidate('powerPlay', { card: 'Power', playerId });
      // Human: show clickable shape choices; CPU chooses randomly
      if (!state.players[playerId].isCPU) {
        const handCounts = getShapeCounts(state.hands[playerId]);
        const opts = SHAPES.map(s => ({ key: s, label: `${shapeDisplay(s)} ${s} (${handCounts[s]} cards available)` }));
        
        // Set turnPhase to ACTIVE before showing prompt to prevent blocking (Fix: POWER card blocking)
        state.turnPhase = 'ACTIVE';
        
        showChoicePrompt('Choose new power shape', opts, (choice) => {
          if (!choice) {
            // back to hand
            state.hands[playerId].push(c);
            state.turnPhase = 'ACTIVE';
            render();
            return;
          }
          playSFX('power'); // SFX: Power
          c.shape = choice;
          showCardIcon(c); // Pass card with shape set for icon mapping
          // Safety: ensure card is removed from hand before resolving power
          state.hands[playerId] = state.hands[playerId].filter(card => card.id !== c.id);
          pushToDiscard(state, c);
          setFloorCard(state, c);
          state.powerActive = true;
          state.floorShape = choice;
          state.openingPhase = false;
          state.lastPlayedCard = c; // Track for recent timeline (will be skipped but triggers initialization)
          
          // Show Power message with chosen shape
          showMoveMessage(playerId, { kind: 'PLAY' }, { type: 'power', shape: choice });
          
          logAction(player.name, 'powerPick', { message: `${player.name} sets POWER shape to ${shapeDisplay(choice)}.` });
          // DEBUG: Trace power shape choice
          traceAndValidate('powerChoice', { shape: choice, shapeSym: shapeDisplay(choice), playerId });
          if (state.hands[playerId].length === 0) return win(state, playerId);
          endTurn(state);
        }, true);
        return;
      }

      // CPU: strategic shape selection based on hand composition
      playSFX('power'); // SFX: Power
      // Get hand WITHOUT the power card being played
      const handWithoutPower = state.hands[playerId].filter(card => card.id !== c.id);
      const cpuShape = cpuChooseBestPowerShape(state, handWithoutPower);
      c.shape = cpuShape;
      showCardIcon(c); // Pass card with shape set for icon mapping
      // Safety: ensure card is removed from hand before resolving power
      state.hands[playerId] = state.hands[playerId].filter(card => card.id !== c.id);
      pushToDiscard(state, c);
      setFloorCard(state, c);
      state.floorShape = cpuShape;
      state.openingPhase = false;
      state.lastPlayedCard = c; // Track for recent timeline (will be skipped but triggers initialization)
      
      // Show Power message with chosen shape
      showMoveMessage(playerId, { kind: 'PLAY' }, { type: 'power', shape: cpuShape });
      
      logAction(player.name, 'powerPick', { message: `${player.name} sets POWER shape to ${shapeDisplay(cpuShape)}.` });
      // DEBUG: Trace power shape choice (CPU) - force update to show immediately
      traceAndValidate('powerChoice', { shape: cpuShape, shapeSym: shapeDisplay(cpuShape), playerId }, true);
      if (state.hands[playerId].length === 0) return win(state, playerId);
      endTurn(state);
      return;
    }

    if (c.type === "swap") {
      // Swap implementation with multiplayer targeting:
      // - If any opponent has exactly 2 cards, can swap hands with them
      // - In multiplayer, player can TARGET any player with 2 cards (unique targeting mechanic)
      // - Else reverse direction.
      
      // Find all opponents with exactly 2 cards (eligible for swap hand)
      const eligibleTargets = state.players.filter(p => p.id !== playerId && state.hands[p.id].length === 2);
      const hasEligibleTarget = eligibleTargets.length > 0;
      
      // For 2-player backwards compatibility
      const opp = state.players.find(p => p.id !== playerId);
      const oppHandSize = state.hands[opp.id].length;
      const isLastCard = state.hands[playerId].length === 1;
      logAction(player.name, 'play', { message: `${player.name} plays SWAP.` });

      // Human player: show clickable options and allow returning card to hand
      if (!state.players[playerId].isCPU) {
        const opts = [];
        
        // Check if floor is an action card (Take or Freeze) - Reverse not allowed
        const floorIsAction = state.floorCard && state.floorCard.type === "action";
        
        // If Swap is the last card, reverse is not applicable (can't swap hands with 1 card)
        if (isLastCard) {
          opts.push({ key: 'bottom', label: 'Trade for new card (keep turn)', primary: true });
          opts.push({ key: 'keep_swap', label: 'Keep Swap on floor & draw new card' });
        } else {
          // Normal options when not last card
          if (hasEligibleTarget) opts.push({ key: 'swap', label: 'Swap Hand (charged)' });
          // Reverse NOT allowed on action floors (Take/Freeze)
          if (!floorIsAction) {
            opts.push({ key: 'reverse', label: 'Reverse direction' });
          }
          opts.push({ key: 'bottom', label: 'Trade for new card (keep turn)' });
        }

        // Set turnPhase to ACTIVE before showing prompt to prevent blocking (Fix: SWAP card blocking)
        state.turnPhase = 'ACTIVE';
        
        showChoicePrompt('Swap options', opts, (choice) => {
          if (!choice) {
            // back to hand - only allowed if not last card
            if (!isLastCard) {
              state.hands[playerId].push(c);
              state.turnPhase = 'ACTIVE';
              render();
              return;
            } else {
              // Force the player to choose an option if last card
              setNotice("Swap is your last card - choose an option.", "warn");
              render();
              return;
            }
          }

          // For 'bottom' choice: use SWAP_BURN (non-play action)
          if (choice === 'bottom') {
            // Discard the Swap card (remove from hand)
            pushToDiscard(state, c);
            // Call SWAP_BURN to draw bottom without modifying floor state
            applyMove(state, playerId, { kind: 'SWAP_BURN' });
            return;
          }
          
          // For 'keep_swap' choice: place swap on floor and draw a new card, end turn
          if (choice === 'keep_swap') {
            playSFX('swap'); // SFX: Swap
            pushToDiscard(state, c);
            setFloorCard(state, c);
            state.openingPhase = false;
            state.lastPlayedCard = c;
            logAction(player.name, 'swap', { message: `${player.name} places SWAP on floor and draws a new card.` });
            // Draw a new card
            if (state.deck.length > 0) {
              const newCard = state.deck.pop();
              state.hands[playerId].push(newCard);
              logAction(player.name, 'draw', { message: `${player.name} draws a card.` });
            }
            endTurn(state);
            return;
          }

          // For 'swap' and 'reverse': treat as a play (don't set swap card on floor)
          playSFX('swap'); // SFX: Swap
          pushToDiscard(state, c);
          state.openingPhase = false;

          if (choice === 'swap') {
            state.swapActionType = 'hand';
            showCardIcon(c); // Pass card; showCardIcon will check state.swapReverseActive (false here)
            
            // Helper function to perform swap with target
            const performSwapWithTarget = (targetId) => {
              const target = state.players.find(p => p.id === targetId);
              
              // Check if target has a Swap card to counter
              const targetSwapCards = state.hands[targetId].filter(card => card.type === 'swap');
              
              if (targetSwapCards.length > 0) {
                // Target can counter! They play their Swap to block (discard it)
                if (target.isCPU) {
                  // CPU blocks by playing their Swap
                  const cpuSwapCard = targetSwapCards[0];
                  const cpuSwapIdx = state.hands[targetId].findIndex(card => card.id === cpuSwapCard.id);
                  if (cpuSwapIdx !== -1) {
                    state.hands[targetId].splice(cpuSwapIdx, 1);
                    pushToDiscard(state, cpuSwapCard);
                  }
                  logAction(target.name, 'swapCounter', { message: `${target.name} plays SWAP to block! Swap hand prevented.` });
                  traceAndValidate('swapCounter', { playerId, targetId, blockedBy: target.name, cpuBlock: true });
                  // Swap is blocked - turn passes to next player
                  endTurn(state);
                  return;
                } else {
                  // Human target gets choice to counter or accept
                  const counterOpts = [];
                  if (targetSwapCards.length === 1) {
                    counterOpts.push({ 
                      key: 'counter', 
                      label: 'Block with Swap', 
                      value: 'counter_0',
                      primary: true,
                      cardShape: 'swap',
                      cardValue: 'Swap',
                      card: targetSwapCards[0],
                      isSwapCounter: true
                    });
                  } else {
                    // Multiple swap cards - show each
                    targetSwapCards.forEach((sc, idx) => {
                      counterOpts.push({ 
                        key: `counter_${idx}`, 
                        label: 'Block with Swap', 
                        value: `counter_${idx}`,
                        primary: idx === 0,
                        cardShape: 'swap',
                        cardValue: 'Swap',
                        card: sc,
                        isSwapCounter: true
                      });
                    });
                  }
                  counterOpts.push({ key: 'accept', label: 'Accept Swap', value: 'accept', cancel: true });
                  
                  showChoiceModal(`${player.name} wants to SWAP HANDS!`, counterOpts, (counterChoice) => {
                    if (counterChoice && counterChoice.startsWith('counter')) {
                      // Human plays Swap to block - discard it
                      const selectedOpt = counterOpts.find(o => o.value === counterChoice);
                      if (selectedOpt && selectedOpt.card) {
                        const counterCard = selectedOpt.card;
                        const counterIdx = state.hands[targetId].findIndex(card => card.id === counterCard.id);
                        if (counterIdx !== -1) {
                          state.hands[targetId].splice(counterIdx, 1);
                          pushToDiscard(state, counterCard);
                        }
                      }
                      logAction(target.name, 'swapCounter', { message: `${target.name} plays SWAP to block! Swap hand prevented.` });
                      traceAndValidate('swapCounter', { playerId, targetId, blockedBy: target.name, humanBlock: true });
                      // Swap is blocked - turn passes to next player
                      endTurn(state);
                    } else {
                      // Accept the swap
                      [state.hands[playerId], state.hands[targetId]] = [state.hands[targetId], state.hands[playerId]];
                      logAction(player.name, 'swapChoice', { message: `${player.name} uses SWAP: swapped hands with ${target.name}.` });
                      if (state.hands[playerId].length === 0) {
                        logAction(player.name, 'swapChoice', { message: `${player.name} cannot win on Swap. (Prototype keeps game going.)` });
                        drawCards(state, playerId, 1);
                      }
                      endTurn(state);
                    }
                  });
                  return;
                }
              } else {
                // No counter available - swap happens normally
                [state.hands[playerId], state.hands[targetId]] = [state.hands[targetId], state.hands[playerId]];
                logAction(player.name, 'swapChoice', { message: `${player.name} uses SWAP: swapped hands with ${target.name}.` });
                if (state.hands[playerId].length === 0) {
                  logAction(player.name, 'swapChoice', { message: `${player.name} cannot win on Swap. (Prototype keeps game going.)` });
                  drawCards(state, playerId, 1);
                }
                endTurn(state);
              }
            };
            
            // Multiplayer targeting: if multiple eligible targets, let player choose
            if (eligibleTargets.length > 1 && state.players.length > 2) {
              // Build seat position labels for multiplayer
              const seatMap = getSeatMap(state.players.length);
              const getSeatPosition = (playerId) => {
                if (playerId === seatMap.seatTopIndex) return 'Top';
                if (playerId === seatMap.seatRightIndex) return 'Right';
                if (playerId === seatMap.seatLeftIndex) return 'Left';
                return '';
              };
              
              // Show player selection UI with seat positions
              const targetOpts = eligibleTargets.map(t => ({
                key: t.id,
                label: `${t.name} (${getSeatPosition(t.id)})`,
                value: t.id,
                primary: false
              }));
              
              showChoiceModal('Choose a player to swap hands with:', targetOpts, (targetChoice) => {
                if (targetChoice) {
                  performSwapWithTarget(targetChoice);
                } else {
                  // Shouldn't happen, but just in case - pick first target
                  performSwapWithTarget(eligibleTargets[0].id);
                }
              });
              return;
            } else if (eligibleTargets.length === 1) {
              // Only one target - use them directly
              performSwapWithTarget(eligibleTargets[0].id);
              return;
            } else {
              // No eligible targets (shouldn't happen if 'swap' option was shown)
              logAction(player.name, 'swapChoice', { message: `No eligible targets for Swap Hand.` });
              endTurn(state);
              return;
            }
          }

          if (choice === 'reverse') {
            state.swapReverseActive = true;
            state.swapActionType = 'reverse';
            showCardIcon(c); // Pass card; showCardIcon will check state.swapReverseActive (true here)
            
            // UI: Add Swap card to recentTimeline, then add floor card again
            // This makes the Swap slide left while floor card remains as "last played"
            recentTimeline.push({ card: c, opHint: false, isSwapReverse: true });
            if (state.floorCard) {
              recentTimeline.push({ card: state.floorCard, opHint: false });
              recentLastRecordedCard = state.floorCard; // Prevent duplicate add in renderRecent
            }
            
            // UI-only: arm pendingSwapReverseUi for delayed direction icon update
            pendingSwapReverseUi = {
              active: true,
              playedBy: playerId,
              floorCardAtTime: state.floorCard ? cardShort(state.floorCard) : null,
              directionBeforeSwap: state.direction // Store BEFORE flip
            };
            // DEBUG: Trace swap reverse UI armed
            if (typeof traceAndValidate === 'function') {
              traceAndValidate('swapReverseUiArmed', { floorCard: pendingSwapReverseUi.floorCardAtTime, directionAfterSwap: state.direction * -1 });
            }
            
            state.direction *= -1;
            state.openingPhase = false;
            logAction(player.name, 'swapChoice', { message: `${player.name} uses SWAP: direction reversed.` });
            
            // Show reverse indicator in multiplayer
            showReverseIndicator(state.direction);
            
            // Show turn action message for reverse (all player counts)
            const reversePlayerName = playerId === 0 ? 'You' : player.name;
            const reverseVerb = playerId === 0 ? 'swapped' : 'swapped';
            showTurnActionMessage(`${reversePlayerName} ${reverseVerb} game direction`);
            
            // Revert icon to floor card after brief swap icon display
            const gameIdAtHumanSwap = currentGameId;
            setTimeout(() => {
              if (currentGameId !== gameIdAtHumanSwap) return; // game changed
              if (state.floorCard) {
                showFloorCardIcon(state.floorCard, true);
              }
            }, 1200);
            
            // In 2-player mode, Swap Reverse acts as "skip turn" - the player who played it goes again
            if (state.players.length === 2) {
              // Manually end turn but stay on same player (skip opponent)
              state.turnCounter = (state.turnCounter || 0) + 1;
              // currentPlayer stays the same - they get another turn
              state.lastPlayedStack = [];
              state.turnStartActionSeq = state.lastActionSeq || 0;
              state.turnStartLogCount = state.logCount || 0;
              state.turnPhase = 'ACTIVE';
              logAction(player.name, 'skipTurn', { message: `${state.players[nextIndex(state, playerId, 1)].name}'s turn is skipped.` });
              traceAndValidate('swapReverseSkip', { playerId, skippedPlayer: nextIndex(state, playerId, 1) });
              render();
              maybeCPUTurn();
            } else {
              endTurn(state);
            }
            return;
          }
        }, true);
        return;
      }

      // CPU behavior: keep previous logic (treat as play)
      playSFX('swap'); // SFX: Swap
      pushToDiscard(state, c);
      state.openingPhase = false;
      
      // Check if floor is an action card (Take or Freeze) - Reverse not allowed
      const floorIsActionCPU = state.floorCard && state.floorCard.type === "action";

      // CPU targets: for multiplayer, CPU picks strategically
      // Priority: target the player closest to winning (smallest hand, and 2 cards = can swap)
      // Secondary: prefer human player over other CPUs (more impactful)
      let cpuTarget = null;
      if (eligibleTargets.length > 0) {
        if (state.players.length === 2) {
          // 2-player mode: only one possible target
          cpuTarget = eligibleTargets[0];
        } else {
          // Multiplayer: prioritize human player if eligible, else any eligible target
          const humanTarget = eligibleTargets.find(t => !t.isCPU);
          cpuTarget = humanTarget || eligibleTargets[0];
        }
      }

      if (cpuTarget) {
        state.swapActionType = 'hand';
        showCardIcon(c); // Pass card; showCardIcon will check state.swapReverseActive (false here)
        
        // Check if target has a Swap card to counter
        const targetSwapCards = state.hands[cpuTarget.id].filter(card => card.type === 'swap');
        
        if (targetSwapCards.length > 0 && !cpuTarget.isCPU) {
          // Human target can counter the CPU's swap attempt
          const counterOpts = [];
          if (targetSwapCards.length === 1) {
            counterOpts.push({ 
              key: 'counter', 
              label: 'Block with Swap', 
              value: 'counter_0',
              primary: true,
              cardShape: 'swap',
              cardValue: 'Swap',
              card: targetSwapCards[0],
              isSwapCounter: true
            });
          } else {
            // Multiple swap cards - show each
            targetSwapCards.forEach((sc, idx) => {
              counterOpts.push({ 
                key: `counter_${idx}`, 
                label: 'Block with Swap', 
                value: `counter_${idx}`,
                primary: idx === 0,
                cardShape: 'swap',
                cardValue: 'Swap',
                card: sc,
                isSwapCounter: true
              });
            });
          }
          counterOpts.push({ key: 'accept', label: 'Accept Swap', value: 'accept', cancel: true });
          
          showChoiceModal(`${player.name} wants to SWAP HANDS with ${cpuTarget.name}!`, counterOpts, (counterChoice) => {
            if (counterChoice && counterChoice.startsWith('counter')) {
              // Human plays Swap to block - discard it
              const selectedOpt = counterOpts.find(o => o.value === counterChoice);
              if (selectedOpt && selectedOpt.card) {
                const counterCard = selectedOpt.card;
                const counterIdx = state.hands[cpuTarget.id].findIndex(card => card.id === counterCard.id);
                if (counterIdx !== -1) {
                  state.hands[cpuTarget.id].splice(counterIdx, 1);
                  pushToDiscard(state, counterCard);
                }
              }
              logAction(cpuTarget.name, 'swapCounter', { message: `${cpuTarget.name} plays SWAP to block! Swap hand prevented.` });
              traceAndValidate('swapCounter', { playerId, targetId: cpuTarget.id, blockedBy: cpuTarget.name, humanBlock: true });
              // Swap is blocked - turn passes to next player
              endTurn(state);
            } else {
              // Accept the swap
              [state.hands[playerId], state.hands[cpuTarget.id]] = [state.hands[cpuTarget.id], state.hands[playerId]];
              logAction(player.name, 'swapChoice', { message: `${player.name} uses SWAP: swapped hands with ${cpuTarget.name}.` });
              endTurn(state);
            }
          });
          return;
        } else if (cpuTarget.isCPU && targetSwapCards.length > 0) {
          // CPU target plays Swap to block - discard it
          const cpuSwapCard = targetSwapCards[0];
          const cpuSwapIdx = state.hands[cpuTarget.id].findIndex(card => card.id === cpuSwapCard.id);
          if (cpuSwapIdx !== -1) {
            state.hands[cpuTarget.id].splice(cpuSwapIdx, 1);
            pushToDiscard(state, cpuSwapCard);
          }
          logAction(cpuTarget.name, 'swapCounter', { message: `${cpuTarget.name} plays SWAP to block! Swap hand prevented.` });
          traceAndValidate('swapCounter', { playerId, targetId: cpuTarget.id, blockedBy: cpuTarget.name, cpuBlock: true });
          // Swap is blocked - turn passes to next player
          endTurn(state);
          return;
        } else {
          // No counter available - swap happens normally
          [state.hands[playerId], state.hands[cpuTarget.id]] = [state.hands[cpuTarget.id], state.hands[playerId]];
          logAction(player.name, 'swapChoice', { message: `${player.name} uses SWAP: swapped hands with ${cpuTarget.name}.` });
        }
      } else if (!floorIsActionCPU) {
        // Reverse direction only if floor is NOT an action card
        state.swapReverseActive = true;
        state.swapActionType = 'reverse';
        showCardIcon(c); // Pass card; showCardIcon will check state.swapReverseActive (true here)
        
        // UI: Add Swap card to recentTimeline, then add floor card again
        // This makes the Swap slide left while floor card remains as "last played"
        recentTimeline.push({ card: c, opHint: false, isSwapReverse: true });
        if (state.floorCard) {
          recentTimeline.push({ card: state.floorCard, opHint: false });
          recentLastRecordedCard = state.floorCard; // Prevent duplicate add in renderRecent
        }
        
        // UI-only: arm pendingSwapReverseUi for delayed direction icon update
        pendingSwapReverseUi = {
          active: true,
          playedBy: playerId,
          floorCardAtTime: state.floorCard ? cardShort(state.floorCard) : null,
          directionBeforeSwap: state.direction // Store BEFORE flip
        };
        // DEBUG: Trace swap reverse UI armed
        if (typeof traceAndValidate === 'function') {
          traceAndValidate('swapReverseUiArmed', { floorCard: pendingSwapReverseUi.floorCardAtTime, directionAfterSwap: state.direction * -1 });
        }
        
        state.direction *= -1;
        logAction(player.name, 'swapChoice', { message: `${player.name} uses SWAP: direction reversed.` });
        
        // Show reverse indicator in multiplayer
        showReverseIndicator(state.direction);
        
        // Show turn action message for reverse (all player counts)
        showTurnActionMessage(`${player.name} swapped game direction`);
        
        // After showing swap icon briefly, revert to floor card icon
        const gameIdAtCpuSwap = currentGameId;
        setTimeout(() => {
          if (currentGameId !== gameIdAtCpuSwap) return; // game changed
          if (state.floorCard) {
            showFloorCardIcon(state.floorCard, true);
          }
        }, 1200);
        
        // In 2-player mode, Swap Reverse acts as "skip turn" - the player who played it goes again
        if (state.players.length === 2) {
          if (state.hands[playerId].length === 0) {
            logAction(player.name, 'swapChoice', { message: `${player.name} cannot win on Swap. (Prototype keeps game going.)` });
            drawCards(state, playerId, 1);
          }
          // Manually end turn but stay on same player (skip opponent)
          state.turnCounter = (state.turnCounter || 0) + 1;
          // currentPlayer stays the same - they get another turn
          state.lastPlayedStack = [];
          state.turnStartActionSeq = state.lastActionSeq || 0;
          state.turnStartLogCount = state.logCount || 0;
          state.turnPhase = 'ACTIVE';
          logAction(player.name, 'skipTurn', { message: `${state.players[nextIndex(state, playerId, 1)].name}'s turn is skipped.` });
          traceAndValidate('swapReverseSkip', { playerId, skippedPlayer: nextIndex(state, playerId, 1) });
          render();
          maybeCPUTurn();
          return;
        }
      }

      if (state.hands[playerId].length === 0) {
        logAction(player.name, 'swapChoice', { message: `${player.name} cannot win on Swap. (Prototype keeps game going.)` });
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
  // v2: after an operation resolves, if you hold the result number you may play it regardless of shape.
  // We consider both the state-held result and global variable to be safe.
  const res = (state.lastOperationResult != null) ? state.lastOperationResult : lastOperationResult;
  if (res == null) return false;
  return numberCard.type === "number" && numberCard.value === res;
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
      // Silent reshuffle
    }
    const c = state.drawPile.pop();
    if (c) state.hands[playerId].push(c);
  }
}

function endTurn(state) {
  // Abort if no state (game was reset)
  if (!state || !state.players) {
    return;
  }
  
  // BLOCK: Cannot end turn while pendingOp is active
  if (state.pendingOp != null) {
    console.warn('[ENDTURN_BLOCKED] Cannot end turn with pending operation', {
      pendingOp: state.pendingOp,
      floorCard: state.floorCard ? cardShort(state.floorCard) : null
    });
    if (typeof traceAndValidate === 'function') {
      traceAndValidate('endTurnBlocked', { reason: 'pendingOpActive', owner: state.pendingOp.ownerPlayerId });
    }
    // Do NOT advance turn - keep current player
    render();
    maybeCPUTurn();
    return;
  }
  
  // Guard: ensure at least one action + log occurred this turn
  const prevActionSeq = state.turnStartActionSeq || 0;
  const prevLogCount = state.turnStartLogCount || 0;
  if (state.lastActionSeq === prevActionSeq || state.logCount === prevLogCount) {
    console.warn('[TURN_GUARD] No action/log detected before endTurn()', {
      currentPlayer: state.currentPlayer,
      lastActionSeq: state.lastActionSeq,
      prevActionSeq,
      logCount: state.logCount,
      prevLogCount,
      pendingOp: state.pendingOp,
      pendingOperation: state.pendingOperation,
      floorCard: state.floorCard
    });
  }

  // If an operation just resolved, we should store lastOperationResult for the "result match" exception.
  // We update lastOperationResult when pendingOp is cleared inside resolution. Here we infer it from floorNumber when last move was op.
  // For simplicity, we always set it when floorNumber exists and last floor change was via operation resolution (not tracked). Minimal.
  // You can later add a flag.
  // We'll keep lastOperationResult as floorNumber for 1 cycle if last action was op; in this prototype: only set when pendingOp resolved.
  // (So update there.)
  // advance turn counter and current player
  state.turnCounter = (state.turnCounter || 0) + 1;
  state.currentPlayer = nextIndex(state, state.currentPlayer, 1);
  
  // Clear multi-play stack preview at end of turn (single-turn display only)
  state.lastPlayedStack = [];
  // Note: lastMultiPlayCards is cleared in renderRecent after being processed

  // Mark start of next turn
  state.turnStartActionSeq = state.lastActionSeq || 0;
  state.turnStartLogCount = state.logCount || 0;
  state.turnPhase = 'ACTIVE';

  // expire last operation result after its window
  // Use > because turnCounter was already incremented; we want the result to last for one full turn
  if (state.lastOperationExpiresAt != null && state.turnCounter > state.lastOperationExpiresAt) {
    state.lastOperation = null;
    state.lastOperationExpiresAt = null;
    state.lastOperationResult = null;
    lastOperationResult = null;
  }

  // DEBUG: Trace end of turn
  const lastCard = state.lastPlayedCard ? cardShort(state.lastPlayedCard) : null;
  traceAndValidate('endTurn', { turnCounter: state.turnCounter, nextPlayer: state.currentPlayer, card: lastCard });

  // Log simplified floor status
  if (state.floorCard) {
    const floorVal = state.floorNumber != null ? state.floorNumber : state.floorCard.value;
    const floorShape = state.floorShape || state.floorCard.shape || '';
    const shapeIcon = floorShape ? shapeDisplay(floorShape) : '';
    logLine(`Floor: ${floorVal} ${shapeIcon}`);
  }

  render();
  
  // AUTO-TRIGGER: If next player is human and frozen, show unfreeze prompt automatically
  if (state.currentPlayer === 0 && state.frozen[0] && !state.players[0].isCPU) {
    // Trigger the freeze prompt by attempting a dummy action
    // This will be caught by the freeze handler in applyMove
    const gameIdAtCall = currentGameId;
    setTimeout(() => {
      // Skip if game changed
      if (currentGameId !== gameIdAtCall) return;
      if (state.frozen[0]) {
        applyMove(state, 0, { kind: "CHECK_FREEZE" });
      }
    }, 100);
    return; // Don't call maybeCPUTurn - it's human's turn
  }
  
  // Post-play pause based on speed setting (gives time to see what happened)
  const timings = getSpeedTimings();
  if (timings.postPlayPause > 0 && state.players[state.currentPlayer]?.isCPU) {
    const gameIdAtCall = currentGameId;
    setTimeout(() => {
      // Skip if game changed
      if (currentGameId !== gameIdAtCall) return;
      maybeCPUTurn();
    }, timings.postPlayPause);
  } else {
    maybeCPUTurn();
  }
  
  // Start idle timer if it's now the human player's turn
  if (state.currentPlayer === 0 && !state.players[0]?.isCPU) {
    startPlayerIdleTimer();
  }
}

async function win(state, playerId) {
  // Trace the win for action tracker
  const winnerName = state.players[playerId]?.name || `P${playerId + 1}`;
  traceAndValidate('gameWin', { playerId, winner: winnerName });
  
  setNotice(`${state.players[playerId].name} wins!`, "ok");
  ui.drawBtn.disabled = true;
  if (ui.endBtn) ui.endBtn.disabled = true;
  
  // Revert logo to default
  revertLogoToDefault();
  
  // Hide badge on game end
  const badge = document.getElementById('superscriptBadge');
  if (badge) badge.style.display = 'none';
  
  // Hide turn indicators on game end
  turnIndicatorEnabled = false;
  const turnIndicator = document.getElementById('turnIndicator');
  const oppTurnIndicator = document.getElementById('oppTurnIndicator');
  if (turnIndicator) turnIndicator.classList.remove('active');
  if (oppTurnIndicator) oppTurnIndicator.classList.remove('active');
  
  // Clear operation equation overlay on game end
  state.opEquationDisplay = null;
  document.querySelectorAll('.opEqOverlay, .opResultOverlay').forEach(el => el.remove());
  
  // Hide hand counter on game end (clear any pending timer)
  hideHandCounter();
  if (handCounterTimer) {
    clearTimeout(handCounterTimer);
    handCounterTimer = null;
  }
  
  // Animate winning card to floor before showing modal
  const isPlayer = playerId === 0;
  
  // Animate the winning card with spin effect (works for both player and CPU)
  await animateWinningCardToFloor(isPlayer);
  
  // Render final state so floor shows the winning card
  render();
  
  // Brief delay so player can see the final floor card
  await new Promise(r => setTimeout(r, 300));
  
  // Show win/lose modal
  showGameOverModal(isPlayer);
}

function showGameOverModal(playerWon) {
  playSFX(playerWon ? 'win' : 'lose'); // SFX: Win or Lose
  
  // Stop music on game end (UI-only, no gameplay impact)
  if (musicAudio) {
    musicAudio.pause();
  }
  
  // Create a completely transparent overlay - no background, no blur, fully see-through
  const overlay = document.createElement('div');
  overlay.className = 'modalOverlay gameOverOverlay';
  overlay.style.cssText = `
    position: absolute;
    inset: 0;
    z-index: 10000;
    pointer-events: none;
    background: none;
    backdrop-filter: none;
  `;
  
  // Create the modal box centered on screen
  const box = document.createElement('div');
  box.className = 'modalBox gameOverBox';
  box.style.cssText = `
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    background: rgba(0, 0, 0, 0.95);
    border: 2px solid rgba(94, 234, 212, 0.5);
    border-radius: 20px;
    padding: 24px 32px;
    text-align: center;
    max-width: 280px;
    box-shadow: 0 20px 60px rgba(0,0,0,0.5), 0 0 40px rgba(94,234,212,0.2);
    pointer-events: auto;
  `;
  
  // Logo
  const logo = document.createElement('img');
  logo.src = 'Assets/UI/Logo/Logo.webp';
  logo.alt = 'COMPOUND';
  logo.style.cssText = `
    max-width: 180px;
    display: block;
    margin: 0 auto 16px;
  `;
  box.appendChild(logo);
  
  // Message
  const message = document.createElement('div');
  message.style.cssText = `
    font-size: 28px;
    font-weight: 900;
    margin-bottom: 20px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  `;
  
  if (playerWon) {
    message.textContent = 'You Win!';
    message.style.color = '#5eead4';
    message.style.textShadow = '0 0 20px rgba(94,234,212,0.6)';
  } else {
    message.textContent = 'You Lose!';
    message.style.color = '#94a3b8';
    message.style.textShadow = '0 0 20px rgba(148,163,184,0.4)';
  }
  box.appendChild(message);
  
  // Show who played the winning card
  const winnerInfo = document.createElement('div');
  winnerInfo.style.cssText = `
    font-size: 13px;
    color: #94a3b8;
    margin-bottom: 16px;
  `;
  if (state && state.lastPlayedCard) {
    const cardName = cardShort(state.lastPlayedCard);
    const winnerName = playerWon ? 'You' : 'Compound';
    winnerInfo.textContent = `${winnerName} played ${cardName}`;
  }
  box.appendChild(winnerInfo);
  
  // Try Again button
  const tryAgainBtn = document.createElement('button');
  tryAgainBtn.textContent = 'Play Again';
  tryAgainBtn.className = 'btn primary';
  tryAgainBtn.style.cssText = `
    font-size: 15px;
    padding: 10px 28px;
    background: linear-gradient(180deg, #5eead4 0%, #2dd4bf 100%);
    color: #0f172a;
    border: none;
    border-radius: 12px;
    font-weight: 700;
    cursor: pointer;
    transition: transform 0.15s, box-shadow 0.15s;
  `;
  tryAgainBtn.onmouseenter = () => {
    tryAgainBtn.style.transform = 'scale(1.05)';
    tryAgainBtn.style.boxShadow = '0 4px 20px rgba(94,234,212,0.4)';
  };
  tryAgainBtn.onmouseleave = () => {
    tryAgainBtn.style.transform = 'scale(1)';
    tryAgainBtn.style.boxShadow = 'none';
  };
  tryAgainBtn.onclick = () => {
    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    startNewGame();
  };
  box.appendChild(tryAgainBtn);
  
  overlay.appendChild(box);
  const gameStage = document.querySelector('.gameStage');
  if (gameStage) {
    gameStage.appendChild(overlay);
  } else {
    document.body.appendChild(overlay);
  }
}

// Guard flag to prevent duplicate modal opens
let choiceModalOpen = false;

/**
 * Show a card selection modal for multi-play.
 * User selects exactly `targetCount` cards from `availableCards`, then picks floor shape.
 * @param {Array} availableCards - Array of card objects that can be selected
 * @param {number} targetCount - How many cards to select
 * @param {Function} callback - Called with { selectedCards, chosenShape } or null if cancelled
 */
function showCardSelectionModal(availableCards, targetCount, callback) {
  if (choiceModalOpen) {
    console.warn('[MODAL_GUARD] showCardSelectionModal blocked - modal already open');
    return;
  }
  choiceModalOpen = true;
  
  const selectedCardIds = new Set();
  
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.9);display:flex;align-items:center;justify-content:center;z-index:10000;backdrop-filter:blur(8px);';
  
  const box = document.createElement('div');
  box.style.cssText = 'background:linear-gradient(180deg,rgba(30,41,59,0.98),rgba(15,23,42,0.98));border:2px solid rgba(94,234,212,0.3);border-radius:20px;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,0.5);text-align:center;max-width:400px;min-width:320px;';
  
  // Title
  const title = document.createElement('div');
  title.textContent = `Select ${targetCount} Cards`;
  title.style.cssText = 'font-size:18px;font-weight:700;margin-bottom:8px;color:#e2e8f0;letter-spacing:0.02em;';
  box.appendChild(title);
  
  // Subtitle
  const subtitle = document.createElement('div');
  subtitle.textContent = 'Tap cards to select/deselect';
  subtitle.style.cssText = 'font-size:13px;color:#94a3b8;margin-bottom:16px;';
  box.appendChild(subtitle);
  
  // Card grid
  const cardGrid = document.createElement('div');
  cardGrid.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-bottom:16px;';
  
  // Counter display
  const counter = document.createElement('div');
  counter.style.cssText = 'font-size:14px;color:#5eead4;margin-bottom:16px;font-weight:600;';
  
  function updateCounter() {
    counter.textContent = `Selected: ${selectedCardIds.size} / ${targetCount}`;
  }
  updateCounter();
  
  // Render selectable cards
  availableCards.forEach(card => {
    const cardEl = document.createElement('div');
    cardEl.style.cssText = 'width:60px;height:84px;border-radius:8px;cursor:pointer;transition:all 0.15s;display:flex;align-items:center;justify-content:center;flex-direction:column;font-size:12px;font-weight:700;border:2px solid rgba(255,255,255,0.2);background:rgba(30,41,59,0.8);';
    
    const shapeSym = shapeDisplay(card.shape) || '?';
    const assetPath = getAssetPathForCard(card);
    
    if (assetPath) {
      const img = document.createElement('img');
      img.src = assetPath;
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:6px;';
      cardEl.appendChild(img);
    } else {
      cardEl.innerHTML = `<div style="font-size:20px;">${shapeSym}</div><div>${card.value}</div>`;
    }
    
    function updateCardStyle() {
      if (selectedCardIds.has(card.id)) {
        cardEl.style.border = '3px solid #5eead4';
        cardEl.style.boxShadow = '0 0 12px rgba(94,234,212,0.5)';
        cardEl.style.transform = 'scale(1.05)';
      } else {
        cardEl.style.border = '2px solid rgba(255,255,255,0.2)';
        cardEl.style.boxShadow = 'none';
        cardEl.style.transform = 'scale(1)';
      }
    }
    
    cardEl.onclick = () => {
      if (selectedCardIds.has(card.id)) {
        selectedCardIds.delete(card.id);
      } else if (selectedCardIds.size < targetCount) {
        selectedCardIds.add(card.id);
      }
      updateCardStyle();
      updateCounter();
    };
    
    cardGrid.appendChild(cardEl);
  });
  
  box.appendChild(cardGrid);
  box.appendChild(counter);
  
  // Button container
  const btnContainer = document.createElement('div');
  btnContainer.style.cssText = 'display:flex;gap:10px;justify-content:center;';
  
  // Confirm button
  const confirmBtn = document.createElement('button');
  confirmBtn.textContent = 'Confirm';
  confirmBtn.className = 'btn';
  confirmBtn.style.cssText = 'font-size:14px;padding:10px 20px;background:linear-gradient(180deg,rgba(94,234,212,0.25),rgba(94,234,212,0.15));border:2px solid rgba(94,234,212,0.5);color:#5eead4;cursor:pointer;border-radius:8px;';
  confirmBtn.onclick = () => {
    if (selectedCardIds.size !== targetCount) {
      counter.textContent = `Please select exactly ${targetCount} cards!`;
      counter.style.color = '#ef4444';
      setTimeout(() => {
        updateCounter();
        counter.style.color = '#5eead4';
      }, 1500);
      return;
    }
    
    const selectedCards = availableCards.filter(c => selectedCardIds.has(c.id));
    const shapes = [...new Set(selectedCards.map(c => c.shape))];
    
    // If multiple shapes, ask which one sets the floor
    if (shapes.length > 1) {
      // Show shape picker with count per shape
      choiceModalOpen = false;
      removeOverlay(overlay);
      
      // Count remaining cards per shape in hand (excluding cards being selected/played)
      const selectedCardIds = new Set(selectedCards.map(c => c.id));
      const remainingHand = state.hands[0].filter(c => !selectedCardIds.has(c.id));
      const remainingCounts = getShapeCounts(remainingHand);
      
      const shapeOpts = shapes.map(s => ({ 
        key: s, 
        label: `${shapeDisplay(s)} ${s} (${remainingCounts[s]} cards available)` 
      }));
      showChoicePrompt('Choose shape to set', shapeOpts, (chosenShape) => {
        if (!chosenShape) {
          callback(null);
          return;
        }
        // DEBUG trace
        if (typeof traceAndValidate === 'function') {
          traceAndValidate('multiShapeChosen', { shape: chosenShape, shapeSym: shapeDisplay(chosenShape), playerId: 0 });
        }
        callback({ selectedCards, chosenShape });
      }, true);
    } else {
      // Single shape
      choiceModalOpen = false;
      removeOverlay(overlay);
      callback({ selectedCards, chosenShape: shapes[0] });
    }
  };
  
  // Cancel button
  const cancelBtn = document.createElement('button');
  cancelBtn.textContent = 'Cancel';
  cancelBtn.className = 'btn';
  cancelBtn.style.cssText = 'font-size:14px;padding:10px 20px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.15);color:#94a3b8;cursor:pointer;border-radius:8px;';
  cancelBtn.onclick = () => {
    choiceModalOpen = false;
    removeOverlay(overlay);
    callback(null);
  };
  
  btnContainer.appendChild(confirmBtn);
  btnContainer.appendChild(cancelBtn);
  box.appendChild(btnContainer);
  
  overlay.appendChild(box);
  const gameStage = document.querySelector('.gameStage');
  if (gameStage) {
    overlay.style.position = 'absolute';
    gameStage.appendChild(overlay);
  } else {
    document.body.appendChild(overlay);
  }
}

// Custom modal for gameplay choices
function showChoiceModal(title, options, callback) {
  // Prevent duplicate modal opens
  if (choiceModalOpen) {
    console.warn('[MODAL_GUARD] showChoiceModal blocked - modal already open');
    return;
  }
  choiceModalOpen = true;
  
  // Create overlay (matches tutorial style)
  const overlay = document.createElement('div');
  overlay.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.35);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10000;
  `;
  
  // Create box (matches tutorialCard style)
  const box = document.createElement('div');
  box.style.cssText = `
    background: linear-gradient(135deg, rgba(10, 10, 15, 0.98), rgba(15, 10, 20, 0.98));
    border: 2px solid rgba(94, 234, 212, 0.5);
    border-radius: 16px;
    padding: 28px;
    box-shadow: 0 25px 50px rgba(0, 0, 0, 0.9), inset 0 1px 1px rgba(255, 255, 255, 0.1);
    text-align: center;
    max-width: 360px;
    min-width: 300px;
    position: relative;
    animation: slideIn 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
  `;
  
  // Logo (subtle in corner like tutorial)
  const logo = document.createElement('img');
  logo.src = 'Assets/UI/Logo/Logo.webp';
  logo.alt = 'COMPOUND';
  logo.style.cssText = `
    position: absolute;
    right: 10px;
    bottom: 10px;
    width: 80px;
    height: 80px;
    object-fit: contain;
    opacity: 0.18;
    pointer-events: none;
    z-index: 0;
    filter: drop-shadow(0 8px 20px rgba(0, 0, 0, 0.55));
  `;
  box.appendChild(logo);
  
  // Icon mapping for special prompts (Freeze/Unfreeze with shape)
  // Check if title contains unfreeze or freeze and determine icon based on floor shape
  const titleLower = title.toLowerCase();
  let promptIcon = null;
  
  if (titleLower.includes('unfreeze') || titleLower.includes('freeze')) {
    // Get floor shape to determine which freeze icon to show
    const floorShape = state && state.floorShape ? state.floorShape : 'circle';
    const shapeCapitalized = floorShape.charAt(0).toUpperCase() + floorShape.slice(1).toLowerCase();
    // Use unfreeze icon for unfreeze prompts, freeze icon otherwise
    if (titleLower.includes('unfreeze')) {
      promptIcon = `Assets/UI/Playicons/unfreeze${floorShape.toLowerCase()}.webp`;
    } else {
      promptIcon = `Assets/UI/Playicons/freeze${floorShape.toLowerCase()}.webp`;
    }
  }
  
  // Title (matches tutorialHeader h2 style) - with optional large icon
  const titleEl = document.createElement('div');
  
  if (promptIcon) {
    // Layout: large icon on top, text below (like Power/Swap)
    titleEl.style.cssText = `
      font-size: 14px;
      font-weight: 700;
      margin-bottom: 20px;
      padding-bottom: 12px;
      border-bottom: 1px solid rgba(94, 234, 212, 0.2);
      color: #5eeadc;
      font-family: 'Orbitron', sans-serif;
      letter-spacing: 1.5px;
      text-transform: uppercase;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
    `;
    
    // Large icon on top
    const icon = document.createElement('img');
    icon.src = promptIcon;
    icon.alt = '';
    icon.style.cssText = `
      width: 160px;
      height: 160px;
      object-fit: contain;
      filter: drop-shadow(0 4px 12px rgba(94, 234, 212, 0.5));
    `;
    titleEl.appendChild(icon);
    
    // Title text below icon (remove "OPTIONS" prefix)
    const textSpan = document.createElement('span');
    const cleanTitle = title.replace(/^OPTIONS\s*\(?/i, '').replace(/\)?$/, '');
    textSpan.textContent = cleanTitle.toUpperCase();
    titleEl.appendChild(textSpan);
  } else {
    // Default layout
    titleEl.textContent = title;
    titleEl.style.cssText = `
      font-size: 16px;
      font-weight: 700;
      margin-bottom: 20px;
      padding-bottom: 12px;
      border-bottom: 1px solid rgba(94, 234, 212, 0.2);
      color: #5eeadc;
      font-family: 'Orbitron', sans-serif;
      letter-spacing: 1.5px;
      text-transform: uppercase;
    `;
  }
  box.appendChild(titleEl);
  
  // Options container
  const optionsContainer = document.createElement('div');
  optionsContainer.style.cssText = `
    display: flex;
    flex-direction: column;
    gap: 10px;
    position: relative;
    z-index: 1;
  `;
  
  // Helper to get card image path - use the ASSETS manifest for correct paths
  const getCardImagePath = (shape, value, card = null) => {
    // If we have the full card object, use the proper asset lookup
    if (card && card.id) {
      const assetPath = getAssetPathForCard(card);
      if (assetPath) return assetPath;
    }
    // Special case for Swap cards
    if (value === 'Swap' || (card && card.type === 'swap')) {
      return 'Assets/Cards/Globals/Swap/ActionCard_Swap(4 Count).webp';
    }
    // Special case for Freeze cards
    if (value === 'Freeze' || (card && card.action === 'freeze')) {
      const shapeCap = shape.charAt(0).toUpperCase() + shape.slice(1).toLowerCase();
      return `Assets/Cards/Numbers/${shapeCap}/${shapeCap}_Freeze(1).webp`;
    }
    // Fallback: construct path manually (handles (1) vs (2) suffix)
    const shapeCap = shape.charAt(0).toUpperCase() + shape.slice(1);
    const suffix = (value === 0) ? '(1)' : '(2)';
    return `Assets/Cards/Numbers/${shapeCap}/${shapeCap}_${value}${suffix}.webp`;
  };

  options.forEach(option => {
    const btn = document.createElement('button');
    
    // Check if this option has card info (for multi-play)
    const hasCardIcon = option.cardShape && option.cardValue !== undefined;
    
    // Determine button style based on type
    let btnStyle;
    if (option.primary) {
      // Primary action - teal gradient
      btnStyle = `
        font-size: 13px;
        padding: ${hasCardIcon ? '10px 16px' : '12px 20px'};
        width: 100%;
        cursor: pointer;
        border-radius: 10px;
        font-family: 'Orbitron', sans-serif;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        transition: all 0.2s ease;
        background: linear-gradient(135deg, #5eeadc, #34d399);
        border: none;
        color: #000;
        ${hasCardIcon ? 'display: flex; align-items: center; justify-content: flex-start; gap: 12px;' : ''}
      `;
      btn.onmouseenter = () => {
        btn.style.background = 'linear-gradient(135deg, #34d399, #00ff88)';
        btn.style.transform = 'translateY(-2px)';
        btn.style.boxShadow = '0 8px 20px rgba(94, 234, 212, 0.3)';
      };
      btn.onmouseleave = () => {
        btn.style.background = 'linear-gradient(135deg, #5eeadc, #34d399)';
        btn.style.transform = 'none';
        btn.style.boxShadow = 'none';
      };
    } else if (option.cancel) {
      // Cancel/back action - subtle gray
      btnStyle = `
        font-size: 11px;
        padding: 10px 16px;
        width: 100%;
        cursor: pointer;
        border-radius: 10px;
        font-family: 'Orbitron', sans-serif;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        transition: all 0.2s ease;
        background: transparent;
        border: 1px solid rgba(255, 255, 255, 0.15);
        color: #94a3b8;
        margin-top: 8px;
      `;
      btn.onmouseenter = () => {
        btn.style.background = 'rgba(255, 255, 255, 0.05)';
        btn.style.borderColor = 'rgba(255, 255, 255, 0.3)';
      };
      btn.onmouseleave = () => {
        btn.style.background = 'transparent';
        btn.style.borderColor = 'rgba(255, 255, 255, 0.15)';
      };
    } else {
      // Normal option - teal outline (like tutorialSecondary)
      btnStyle = `
        font-size: 13px;
        padding: ${hasCardIcon ? '10px 16px' : '12px 20px'};
        width: 100%;
        cursor: pointer;
        border-radius: 10px;
        font-family: 'Orbitron', sans-serif;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        transition: all 0.2s ease;
        background: transparent;
        border: 1px solid rgba(94, 234, 212, 0.5);
        color: #5eeadc;
        ${hasCardIcon ? 'display: flex; align-items: center; justify-content: flex-start; gap: 12px;' : ''}
      `;
      btn.onmouseenter = () => {
        btn.style.background = 'rgba(94, 234, 212, 0.1)';
        btn.style.borderColor = '#5eeadc';
        btn.style.color = '#34d399';
      };
      btn.onmouseleave = () => {
        btn.style.background = 'transparent';
        btn.style.borderColor = 'rgba(94, 234, 212, 0.5)';
        btn.style.color = '#5eeadc';
      };
    }
    
    btn.style.cssText = btnStyle;
    
    // Add card icon and text for multi-play options
    if (hasCardIcon) {
      // For multi-play (count > 1), show the actual different card images
      const cardCount = option.cardCount || 1;
      const actualCards = option.cards || []; // Array of actual card objects with different shapes
      
      if (cardCount > 1 && actualCards.length > 0) {
        // Container for stacked cards showing actual different cards
        const iconContainer = document.createElement('div');
        iconContainer.style.cssText = `
          position: relative;
          width: ${36 + (actualCards.length - 1) * 12}px;
          height: 50px;
          flex-shrink: 0;
        `;
        
        // Create stacked card images showing actual cards (different shapes)
        actualCards.slice(0, 4).forEach((card, i) => {
          const icon = document.createElement('img');
          icon.src = getCardImagePath(card.shape, card.value, card);
          icon.alt = `${card.shape} ${card.value}`;
          icon.style.cssText = `
            position: absolute;
            left: ${i * 10}px;
            top: ${i * 2}px;
            width: 36px;
            height: auto;
            object-fit: contain;
            filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));
            border-radius: 4px;
            z-index: ${10 - i};
          `;
          iconContainer.appendChild(icon);
        });
        
        btn.appendChild(iconContainer);
      } else if (cardCount > 1) {
        // Fallback: show stacked copies of same card
        const iconContainer = document.createElement('div');
        iconContainer.style.cssText = `
          position: relative;
          width: ${36 + (cardCount - 1) * 10}px;
          height: 50px;
          flex-shrink: 0;
        `;
        
        for (let i = 0; i < Math.min(cardCount, 4); i++) {
          const icon = document.createElement('img');
          icon.src = getCardImagePath(option.cardShape, option.cardValue, option.card);
          icon.alt = `${option.cardShape} ${option.cardValue}`;
          icon.style.cssText = `
            position: absolute;
            left: ${i * 8}px;
            top: ${i * 2}px;
            width: 36px;
            height: auto;
            object-fit: contain;
            filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));
            border-radius: 4px;
            z-index: ${10 - i};
          `;
          iconContainer.appendChild(icon);
        }
        
        btn.appendChild(iconContainer);
      } else {
        // Single card icon for solo play
        const icon = document.createElement('img');
        icon.src = getCardImagePath(option.cardShape, option.cardValue, option.card);
        icon.alt = `${option.cardShape} ${option.cardValue}`;
        icon.style.cssText = `
          width: 36px;
          height: auto;
          object-fit: contain;
          filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));
          border-radius: 4px;
        `;
        btn.appendChild(icon);
      }
      
      // Text container
      const textSpan = document.createElement('span');
      textSpan.style.cssText = `
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        line-height: 1.2;
      `;
      
      // Main label - customize for freeze pass and swap counter
      const labelSpan = document.createElement('span');
      if (option.isFreezePass) {
        labelSpan.textContent = 'PASS FREEZE';
      } else if (option.isSwapCounter) {
        labelSpan.textContent = 'BLOCK SWAP';
      } else {
        labelSpan.textContent = option.cardCount === 1 ? 'PLAY SOLO' : `PLAY ${option.cardCount} CARDS`;
      }
      labelSpan.style.cssText = `font-size: 13px;`;
      textSpan.appendChild(labelSpan);
      
      // Card description (smaller) - customize for freeze pass and swap counter
      const descSpan = document.createElement('span');
      if (option.isFreezePass) {
        descSpan.textContent = `${option.cardShape.toUpperCase()} SHAPE`;
      } else if (option.isSwapCounter) {
        descSpan.textContent = 'USE YOUR SWAP CARD';
      } else {
        descSpan.textContent = `${option.cardShape.toUpperCase()} ${option.cardValue}`;
      }
      descSpan.style.cssText = `
        font-size: 10px;
        opacity: 0.7;
        font-weight: 400;
      `;
      textSpan.appendChild(descSpan);
      
      btn.appendChild(textSpan);
    } else {
      // Support HTML labels (for colored emoji symbols)
      if (option.html) {
        btn.innerHTML = option.label;
        btn.style.fontSize = '13px';
        btn.style.letterSpacing = '1px';
      } else {
        btn.textContent = option.label;
      }
    }
    
    btn.onclick = () => {
      choiceModalOpen = false; // Reset guard on close
      removeOverlay(overlay);
      callback(option.value);
    };
    
    optionsContainer.appendChild(btn);
  });
  
  box.appendChild(optionsContainer);
  overlay.appendChild(box);
  const gameStage = document.querySelector('.gameStage');
  if (gameStage) {
    // Use absolute positioning within gameStage
    overlay.style.position = 'absolute';
    gameStage.appendChild(overlay);
  } else {
    document.body.appendChild(overlay);
  }
}

/* -------------------- RENDER -------------------- */

function renderFloorCard() {
  const c = state.floorCard;
  ui.floorCard.innerHTML = "";
  ui.floorCard.classList.remove("back");
  
  // Add visual highlight for power/swap cards ONLY during opening phase
  if (state.openingPhase && c && (c.type === 'power' || c.type === 'swap')) {
    ui.floorCard.classList.add('specialCard');
  } else {
    ui.floorCard.classList.remove('specialCard');
  }
  
  // Show full art for any card when available; no small overlay descriptors
  const imgPath = getAssetPathForCard(c);
  if (imgPath) {
    const img = document.createElement('img');
    img.src = imgPath;
    img.alt = cardShort(c);
    img.className = 'floorImg';
    ui.floorCard.appendChild(img);
    ui.floorCard.style.position = 'relative';
  } else if (c) {
    const main = document.createElement("div");
    main.style.fontWeight = "900";
    main.style.fontSize = "20px";
    main.style.letterSpacing = ".02em";
    main.textContent = cardShort(c);
    ui.floorCard.appendChild(main);
  }
  
  // Render multi-play stack preview if available (display-only)
  if (state.lastPlayedStack && state.lastPlayedStack.length > 1) {
    const stackPreview = document.createElement('div');
    stackPreview.className = 'floorStackPreview';
    stackPreview.style.cssText = 'position:absolute;bottom:-24px;left:50%;transform:translateX(-50%);display:flex;gap:4px;font-size:11px;color:#94a3b8;background:rgba(15,23,42,0.85);padding:3px 8px;border-radius:8px;white-space:nowrap;z-index:10;';
    stackPreview.innerHTML = state.lastPlayedStack.map((cardStr, i) => {
      const isLast = i === state.lastPlayedStack.length - 1;
      return `<span style="color:${isLast ? '#5eead4' : '#64748b'};font-weight:${isLast ? '700' : '400'};">${cardStr}</span>`;
    }).join('<span style="color:#475569;"> → </span>');
    ui.floorCard.appendChild(stackPreview);
    
    // Auto-collapse after 2 seconds (display-only)
    setTimeout(() => {
      if (stackPreview.parentNode) {
        stackPreview.remove();
      }
    }, 2000);
  }
  
  // Show floor card icon in logo slot when floor is revealed (UI only)
  // Delay slightly to ensure floor card reveal animation completes before showing icon
  // Timing varies by player count: 3P/4P deal takes longer due to more cards
  if (c) {
    const playerCount = state && state.players ? state.players.length : 2;
    // Base delay for 2P, add extra delay for 3P/4P to account for longer deal animation
    const iconDelay = playerCount === 2 ? 1300 : 1800;
    const gameIdAtFloorReveal = currentGameId;
    setTimeout(() => {
      if (currentGameId !== gameIdAtFloorReveal) return; // game changed
      showFloorCardIcon(c);
    }, iconDelay);
  }
  
  // Update floor badge (pass state for swap info and previous floor value)
  updateFloorBadge(c, state);

  // Render Floor Status Icons
  const floorStatus = document.getElementById('floorStatus');
  const drawStatus = document.getElementById('drawStatus');
  if (floorStatus && c) {
    try {
      floorStatus.innerHTML = '';
      if (drawStatus) drawStatus.innerHTML = '';
      const icons = getIconPath(c);
      
      const iconsToRender = [];
      
      // If swap hand action is active (not reverse), show swap icon instead of shape
      // For Swap Reverse, we keep showing the normal shape since floor card doesn't change
      if (state.swapActionType && state.swapActionType !== 'reverse') {
        iconsToRender.push({ type: 'swap', src: 'Assets/UI/Globals/Swap Icon.webp', height: '68px' });
      } else {
        // Collect shape icon first (reversed order) - show for normal cards AND swap reverse
        if (icons && icons.shape) {
          iconsToRender.push({ type: 'shape', src: icons.shape, height: '68px' });
        }
      }
      
      // Then action/type icon
      if (icons && icons.action) {
        iconsToRender.push({ type: 'action', src: icons.action, height: '72px' });
      }
      
      // Then operation icon if there's a pending operation
      if (state.pendingOp) {
        const opIconMap = {
          add: 'Assets/UI/Ops/Operation Symbol Add.webp',
          sub: 'Assets/UI/Ops/Operation Symbol Subtract.webp',
          mul: 'Assets/UI/Ops/Operation Symbol Multiply.webp'
        };
        const opPath = opIconMap[state.pendingOp.opType];
        if (opPath) {
          iconsToRender.push({ type: 'operation', src: opPath, height: '68px' });
        }
      }
      
      // Then freeze icon if freeze is active
      if (state.freezeActive) {
        iconsToRender.push({ type: 'freeze', src: 'Assets/Cards/Backside/Globals/Freeze.webp', height: '68px' });
      }
      
      // Then power icon if power is active
      if (state.powerActive) {
        iconsToRender.push({ type: 'power', src: 'Assets/Cards/Backside/Globals/Power.webp', height: '68px' });
      }
      
      // Render icons: first icon in floorStatus, second icon in drawStatus if available
      iconsToRender.forEach((iconData, idx) => {
        // Create container for icon and label (if needed)
        const iconContainer = document.createElement('div');
        iconContainer.style.display = 'flex';
        iconContainer.style.flexDirection = 'column';
        iconContainer.style.alignItems = 'center';
        iconContainer.style.gap = '4px';
        
        const img = document.createElement('img');
        img.src = iconData.src;
        img.style.height = iconData.height;
        img.style.width = 'auto';
        img.style.objectFit = 'contain';
        img.style.flex = '0 0 auto';
        img.onerror = () => {
          img.style.display = 'none';
          console.warn(`Failed to load ${iconData.type} icon:`, iconData.src);
        };
        
        iconContainer.appendChild(img);
        
        // Add action-specific labels below icons
        const labelText = getActionLabel(iconData.type, state);
        if (labelText) {
          const label = document.createElement('div');
          label.style.fontSize = '13px';
          label.style.fontWeight = '900';
          label.style.color = '#5eead4';
          label.style.textShadow = '0 0 8px rgba(94,234,212,0.4)';
          label.style.letterSpacing = '0.05em';
          label.style.whiteSpace = 'nowrap';
          label.textContent = labelText;
          iconContainer.appendChild(label);
        }
        
        // First icon goes to floorStatus, second to drawStatus
        if (idx === 0) {
          floorStatus.appendChild(iconContainer);
        } else if (idx === 1 && drawStatus) {
          drawStatus.appendChild(iconContainer);
        } else {
          // Additional icons go to floorStatus
          floorStatus.appendChild(iconContainer);
        }
      });
    } catch(e) {
      console.error('Error rendering floor status icons:', e);
      // Gracefully degrade: still show the floor even if icons fail
      floorStatus.innerHTML = '';
    }
  }


  const effects = [];
  if (state.pendingOp) effects.push(`Pending Op: ${OP_ICON[state.pendingOp.opType]} (must play a Number)`);
  if (state.pendingTakeCount > 0) effects.push(`Take Stack: ${state.pendingTakeCount}`);
  const frozenList = state.players
    .filter(p => state.frozen[p.id])
    .map(p => p.name);
  if (frozenList.length) effects.push(`Frozen: ${frozenList.join(", ")}`);

  // Render floor info display (moved to top panel)
  if (ui.floorInfo) {
    if (effects.length > 0) {
      ui.floorInfo.textContent = effects.join(" � ");
    } else {
      // Show current floor state
      const shapeStr = state.floorShape ? `${shapeDisplay(state.floorShape)}` : "�";
      const numStr = (c && c.type === 'number') ? c.value : "�";
      ui.floorInfo.textContent = `Floor: ${shapeStr} � ${numStr}`;
    }
  }

  // Operation result panel (shows last operation result with full detail)
  if (ui.opResult) {
    const res = (state.lastOperationResult != null) ? state.lastOperationResult : lastOperationResult;
    if (res != null && state.lastOperation) {
      const op = state.lastOperation;
      const opSymbol = OP_ICON[op.opType] || op.opType;
      ui.opResult.textContent = `Op: ${op.a} ${opSymbol} ${op.b} = ${op.result} ? Floor: ${res}`;
    } else {
      ui.opResult.textContent = "";
    }
  }
}

// Render operation equation overlay (shows equation above/below floor icon during/after operation)
function renderOpEquationOverlay() {
  // Remove any existing overlays first
  document.querySelectorAll('.opEqOverlay, .opEqOverlayTop, .opEqOverlayBottom').forEach(el => el.remove());
  
  // Clear reverse indicator when operation is played (it replaces that hint area)
  hideReverseIndicator();
  
  if (!state || !state.opEquationDisplay) return;
  
  const { baseNumber, opType, operand, result, pending } = state.opEquationDisplay;
  
  // Get operation symbol
  const opSymbol = opType === 'add' ? '+' : (opType === 'sub' ? '−' : '×');
  
  // Find the logo container (the icon area) to position overlays around it
  const logoContainer = document.querySelector('.logoContainer');
  if (!logoContainer) return;
  
  // Check table color slider for dark text mode
  const tableSlider = document.getElementById('tableColorSlider');
  const sliderValue = tableSlider ? parseFloat(tableSlider.value) : 0;
  const useDarkText = sliderValue >= 65;
  
  if (pending) {
    // Pending state: show equation building at BOTTOM
    const bottomOverlay = document.createElement('div');
    bottomOverlay.className = 'opEqOverlayBottom';
    bottomOverlay.innerHTML = `
      <div class="opEqEquation">
        <span class="opNum">${baseNumber}</span>
        <span class="opSymbol">${opSymbol}</span>
        <span class="opPending">?</span>
      </div>
    `;
    if (useDarkText) {
      bottomOverlay.style.color = '#000000';
      bottomOverlay.querySelectorAll('.opNum, .opSymbol, .opPending').forEach(el => {
        el.style.color = '#000000';
      });
    }
    logoContainer.appendChild(bottomOverlay);
  } else {
    // Complete state: show play options on TOP, equation on BOTTOM
    const fullResult = state.opEquationDisplay.trueResult ?? result;
    const playableDigit = result;
    
    // Get floor shape icon path
    const shapeIconMap = {
      circle: 'Assets/UI/Icons/Circle Card Icon.webp',
      square: 'Assets/UI/Icons/Square Card Icon.webp',
      triangle: 'Assets/UI/Icons/Triangle Icon.webp',
      star: 'Assets/UI/Icons/Star Card Icon.webp'
    };
    const floorShape = state.floorShape;
    const shapeIconPath = shapeIconMap[floorShape] || '';
    const shapeIconHtml = shapeIconPath ? `<img src="${shapeIconPath}" class="opLabelIcon" alt="${floorShape}">` : '';
    
    // TOP overlay: Play options
    const topOverlay = document.createElement('div');
    topOverlay.className = 'opEqOverlayTop';
    topOverlay.innerHTML = `
      <div class="opEqLabel">Play any ${shapeIconHtml}</div>
    `;
    if (useDarkText) {
      topOverlay.style.color = '#000000';
      const labelEl = topOverlay.querySelector('.opEqLabel');
      if (labelEl) {
        labelEl.style.color = '#000000';
        labelEl.style.textShadow = 'none';
      }
    }
    logoContainer.appendChild(topOverlay);
    
    // BOTTOM overlay: Cycling between Equation and "can play any X"
    let resultHtml = '';
    let playableResultHtml = '';
    const hasDoubleDig = fullResult >= 10;
    if (hasDoubleDig) {
      const tensDigit = Math.floor(fullResult / 10);
      const onesDigit = fullResult % 10;
      resultHtml = `<span class="opResultTens" id="opTensFade">${tensDigit}</span><span class="opResultOnes">${onesDigit}</span><span class="opCheckmark" id="opCheckmark">✓</span>`;
      // Only show the ones digit in playable hint (tens disappears)
      playableResultHtml = `<span class="opResultOnes">${onesDigit}</span>`;
    } else {
      resultHtml = `<span class="opResultOnes">${fullResult}</span><span class="opCheckmark" id="opCheckmark">✓</span>`;
      playableResultHtml = `<span class="opResultOnes">${fullResult}</span>`;
    }
    
    const bottomOverlay = document.createElement('div');
    bottomOverlay.className = 'opEqOverlayBottom';
    bottomOverlay.innerHTML = `
      <div class="opEqCycleContainer">
        <div class="opEqCycleItem opEqCycleEquation" id="opEqCycleEq">
          <span class="opNum">${baseNumber}</span>
          <span class="opSymbol">${opSymbol}</span>
          <span class="opNum">${operand}</span>
          <span class="opEquals">=</span>
          ${resultHtml}
        </div>
        <div class="opEqCycleItem opEqCyclePlayable" id="opEqCyclePlay">
          or can play any&nbsp; ${playableResultHtml}
        </div>
      </div>
    `;
    if (useDarkText) {
      bottomOverlay.style.color = '#000000';
      // Also apply to all child elements
      bottomOverlay.querySelectorAll('.opNum, .opSymbol, .opEquals, .opResultOnes, .opResultTens, .opCheckmark').forEach(el => {
        el.style.color = '#000000';
      });
    }
    logoContainer.appendChild(bottomOverlay);
    
    // JavaScript-controlled animation timing
    const eqEl = bottomOverlay.querySelector('#opEqCycleEq');
    const playEl = bottomOverlay.querySelector('#opEqCyclePlay');
    const tensEl = bottomOverlay.querySelector('#opTensFade');
    const checkEl = bottomOverlay.querySelector('#opCheckmark');
    
    // Initial state
    eqEl.style.opacity = '1';
    playEl.style.opacity = '0';
    if (checkEl) checkEl.style.opacity = '0';
    
    // Clear any existing cycle timer
    if (window.opEqCycleTimer) clearTimeout(window.opEqCycleTimer);
    if (window.opEqCycleInterval) clearInterval(window.opEqCycleInterval);
    
    function runCycle() {
      // Phase 1: Show full equation for 2 seconds
      eqEl.style.transition = 'opacity 0.3s ease';
      playEl.style.transition = 'opacity 0.3s ease';
      eqEl.style.opacity = '1';
      playEl.style.opacity = '0';
      if (tensEl) {
        tensEl.style.transition = 'none';
        tensEl.style.opacity = '1';
      }
      if (checkEl) {
        checkEl.style.transition = 'none';
        checkEl.style.opacity = '0';
      }
      
      // Phase 2: After 1.3s, fade tens and show checkmark, hold for 1.65 seconds
      window.opEqCycleTimer = setTimeout(() => {
        if (hasDoubleDig && tensEl) {
          tensEl.style.transition = 'opacity 0.5s ease';
          tensEl.style.opacity = '0';
        }
        if (checkEl) {
          checkEl.style.transition = 'opacity 0.4s ease 0.2s';
          checkEl.style.opacity = '1';
        }
        
        // Phase 3: After 1.65s with checkmark, switch to "can play any X"
        window.opEqCycleTimer = setTimeout(() => {
          eqEl.style.opacity = '0';
          playEl.style.opacity = '1';
          
          // After 2s on playable, loop back
          window.opEqCycleTimer = setTimeout(() => {
            runCycle();
          }, 2000);
        }, 1650);
      }, 1300);
    }
    
    runCycle();
  }
}

function renderHand() {
  ui.hand.innerHTML = "";
  const pid = 0; // You
  const hand = handDisplayOrder || ((state && state.hands && state.hands[pid]) ? state.hands[pid] : []);

  // Freeze hand when it's not player's turn (grayscale + no hover)
  const isMyTurn = state && state.currentPlayer === 0;
  if (isMyTurn) {
    ui.hand.classList.remove('handFrozen');
  } else {
    ui.hand.classList.add('handFrozen');
  }

  // Hide hand container if dealing for the first time
  if (!hasDealtAnimationPlayed) {
    ui.hand.classList.add('handDealHidden');
  } else {
    ui.hand.classList.remove('handDealHidden');
  }

  // Update hand title with player's name
  const handTitle = document.getElementById('handTitle');
  if (handTitle && state && state.players && state.players[pid]) {
    handTitle.textContent = state.players[pid].name;
  }

  // Use unified legal plays for all card highlighting
  // Set _checkPlayerId so ownership checks work (e.g., don't highlight cards when CPU has pending op)
  state._checkPlayerId = pid;
  const plays = getLegalPlays(state, hand);
  delete state._checkPlayerId;
  
  const playableIds = plays.single;
  
  // Track operation result cards (playable due to result match, not shape match)
  const operationResultCards = new Set();
  for (const [cardId, reason] of plays.reasons.entries()) {
    if (reason === "result") {
      operationResultCards.add(cardId);
    }
  }
  
  const doublePlayIds = new Set(); // Cards that are part of any double-play option (yellow)
  const doublePlayMoves = new Map(); // Map card ID to all double-play moves it's part of
  
  plays.groups.forEach(group => {
    group.cardIds.forEach(id => {
      doublePlayIds.add(id);
      if (!doublePlayMoves.has(id)) doublePlayMoves.set(id, []);
      doublePlayMoves.get(id).push(group);
    });
  });
  
  // Carousel: render only visible cards (handStartIndex to handStartIndex + HAND_VISIBLE_COUNT)
  const totalCards = hand.length;
  const prevBtn = document.getElementById("handPrevBtn");
  const nextBtn = document.getElementById("handNextBtn");
  const hasOverflow = totalCards > HAND_VISIBLE_COUNT;
  if (!hasOverflow) {
    handStartIndex = 0;
    if (ui.hand) ui.hand.scrollLeft = 0;
  }
  if (prevBtn) prevBtn.classList.toggle('isHidden', !hasOverflow);
  if (nextBtn) nextBtn.classList.toggle('isHidden', !hasOverflow);
  const endIndex = Math.min(handStartIndex + HAND_VISIBLE_COUNT, totalCards);
  const visibleCards = hand.slice(handStartIndex, endIndex);

  // Update carousel counter
  if (ui.handCounter) {
    const displayStart = handStartIndex + 1;
    const displayEnd = Math.min(handStartIndex + HAND_VISIBLE_COUNT, totalCards);
    if (totalCards === 0) {
      ui.handCounter.innerHTML = "Holding <strong>0</strong>";
    } else if (displayEnd === 0) {
      ui.handCounter.innerHTML = "Holding <strong>0</strong>";
    } else {
      ui.handCounter.innerHTML = "Holding <strong>" + totalCards + "</strong>";
    }
  }

  // Render visible cards
  visibleCards.forEach((c) => {
    const el = document.createElement("button");
    el.className = "handCard";
    
    // Hide cards initially if dealing for the first time
    if (!hasDealtAnimationPlayed) {
      el.classList.add('cardHidden');
    }
    
    el.dataset.cardId = c.id; // Store card ID for highlighting
    if (playableIds.has(c.id)) el.classList.add("playable");
    
    // Highlight double-play cards in yellow
    if (doublePlayIds.has(c.id)) {
      el.classList.add("doublePlay"); // Yellow: part of a double-play option
    }
    
    // Highlight operation result cards in blue
    if (operationResultCards.has(c.id) && !playableIds.has(c.id)) {
      el.classList.add("resultCard"); // Blue: playable due to operation result only
    }

    const assetPath = getAssetPathForCard(c);
    if (assetPath) el.classList.add('hasImage');
    const midContent = assetPath ? `<img src="${assetPath}" class="cardImg" alt="${cardShort(c)}">` : `<div style="font-size:20px;font-weight:800">${renderMid(c)}</div>`;

    // Check if this number card is playable only due to operation result match
    let resultLabel = "";
    if (c.type === "number" && operationResultCards.has(c.id) && !playableIds.has(c.id)) {
      resultLabel = `<div class="resultLabel">(no shape)</div>`;
    }

    el.innerHTML = `<div class="handCardInner"><div class="mid">${midContent}</div>${resultLabel}</div>`;

    el.addEventListener("click", async () => {
      if (inputFrozen || animationInProgress) return; // Ignore clicks during animation
      
      // UI INPUT LOCK: Block human clicks if not their turn
      if (state.currentPlayer !== 0) {
        console.log('[UI_LOCK] Ignoring click - not human turn');
        return;
      }
      
      // UI INPUT LOCK: Block human clicks during CPU's pending operation
      if (state.pendingOp && state.pendingOp.ownerPlayerId !== 0) {
        console.log('[UI_LOCK] Ignoring click - CPU has pending operation');
        if (typeof traceAndValidate === 'function') {
          traceAndValidate('clickBlocked', { reason: 'cpuPendingOp', card: cardShort(c) });
        }
        return;
      }
      
      // UI INPUT LOCK: Block clicks during pending multi-play that belongs to CPU
      if (state.multiPlay && state.multiPlay.stage !== 'idle' && state.multiPlay.ownerPlayerId !== 0) {
        console.log('[UI_LOCK] Ignoring click - CPU has pending multi-play');
        if (typeof traceAndValidate === 'function') {
          traceAndValidate('clickBlocked', { reason: 'cpuPendingMultiPlay', card: cardShort(c), stage: state.multiPlay.stage });
        }
        return;
      }
      
      // DEBUG: Trace card click with playability explanation
      if (typeof traceAndValidate === 'function') {
        const legalCheck = getLegalMoves(state, 0);
        const isPlayable = legalCheck.some(m => (m.kind === "PLAY" && m.cardId === c.id) || (m.kind === "PLAY_DOUBLE" && m.cardIds?.includes(c.id)));
        let status = '';
        if (isPlayable) {
          status = '✓ Playable';
        } else {
          // Explain why not playable
          if (state.pendingOp) {
            status = `✗ Must resolve Op first`;
          } else if (state.pendingTakeCount > 0) {
            status = `✗ Take stack active`;
          } else if (state.frozen && state.frozen[0]) {
            status = `✗ Frozen`;
          } else if (c.type === 'number' && state.floorShape && c.shape !== state.floorShape) {
            status = `✗ ${shapeDisplay(c.shape)} ≠ Floor ${shapeDisplay(state.floorShape)}`;
          } else if (c.type === 'action' && state.floorShape && c.shape !== state.floorShape) {
            status = `✗ Action ${shapeDisplay(c.shape)} ≠ Floor ${shapeDisplay(state.floorShape)}`;
          } else if (c.type === 'op' && state.floorNumber == null) {
            status = `✗ No number on floor`;
          } else {
            status = `✗ Not legal now`;
          }
        }
        traceAndValidate('cardClick', { card: cardShort(c), type: c.type, shape: c.shape, value: c.value, op: c.op, action: c.action, status });
      }
      
      const legalNow = getLegalMoves(state, 0);
      
      // Check if this card can be played as part of double-play(s)
      const doubleMoves = legalNow.filter(m => m.kind === "PLAY_DOUBLE" && Array.isArray(m.cardIds) && m.cardIds.includes(c.id));
      const canPlaySolo = legalNow.some(m => m.kind === "PLAY" && m.cardId === c.id);
      
      // Guard: prevent opening multi-play prompt if one is already in progress
      if (state.multiPlay && state.multiPlay.stage !== 'idle') {
        if (typeof traceAndValidate === 'function') {
          traceAndValidate('multiPlayBlocked', { card: cardShort(c), stage: state.multiPlay.stage, reason: 'Multi-play already in progress' });
        }
        return;
      }
      
      // If card can be played as double AND solo, show all options
      if (doubleMoves.length > 0 && canPlaySolo && c.type === "number") {
        // Set multi-play state to prevent duplicate prompts
        state.multiPlay = {
          stage: 'chooseCount',
          number: c.value,
          candidates: doubleMoves.flatMap(m => m.cardIds),
          chosenCount: 0,
          chosenShape: null,
          ownerPlayerId: 0
        };
        
        // DEBUG: Trace multi-play prompt open
        if (typeof traceAndValidate === 'function') {
          traceAndValidate('multiPromptOpen', { card: cardShort(c), value: c.value, optionCount: doubleMoves.length + 1 });
        }
        
        // Check if clicked card can truly be played solo (shape matches floor)
        const canClickedCardPlaySolo = c.shape === state.floorShape;
        
        const options = [];
        
        // Only add solo option if clicked card's shape matches floor
        if (canClickedCardPlaySolo) {
          options.push({ label: "Play Solo", value: "solo", primary: true, cardShape: c.shape, cardValue: c.value, cardCount: 1, card: c });
        }
        
        // Deduplicate by card count - show only one option per unique count
        const countToMoveIdx = new Map();
        doubleMoves.forEach((move, idx) => {
          const count = move.cardIds.length;
          if (!countToMoveIdx.has(count)) {
            countToMoveIdx.set(count, idx);
          }
        });
        
        // Add options for each unique card count, including actual card info for display
        const sortedCounts = [...countToMoveIdx.keys()].sort((a, b) => a - b);
        sortedCounts.forEach((count, i) => {
          const idx = countToMoveIdx.get(count);
          const move = doubleMoves[idx];
          // Get the actual cards for this option to show different shapes
          const cardsForOption = move.cardIds.map(cardId => state.hands[0].find(card => card.id === cardId)).filter(Boolean);
          options.push({ 
            label: `Play ${count} Cards`, 
            value: `double_${idx}`,
            primary: !canClickedCardPlaySolo && i === 0,
            cardShape: c.shape, 
            cardValue: c.value, 
            cardCount: count,
            cards: cardsForOption // Pass actual cards with their shapes
          });
        });
        
        options.push({ label: "Cancel", value: "cancel", cancel: true });
        
        // Dynamic prompt name based on max card count
        const maxCount = sortedCounts.length > 0 ? sortedCounts[sortedCounts.length - 1] : 2;
        let promptName;
        if (maxCount === 2) promptName = 'DOUBLE PLAY';
        else if (maxCount === 3) promptName = 'TRIPLE PLAY';
        else if (maxCount === 4) promptName = 'FOUR OF A KIND';
        else promptName = `${maxCount} CARD MULTIPLAY`;
        
        showChoiceModal(`${promptName} (${cardShort(c).toUpperCase()})`, options, async (choice) => {
          if (choice === "solo") {
            // DEBUG: Trace count chosen
            if (typeof traceAndValidate === 'function') {
              traceAndValidate('multiCountChosen', { count: 1, type: 'solo' });
            }
            state.multiPlay.stage = 'idle'; // Reset state
            animationInProgress = true;
            await animateCardToFloor(el, true); // Freeze input during animation
            applyMove(state, 0, { kind: "PLAY", cardId: c.id });
            animationInProgress = false;
          } else if (choice && choice.startsWith("double_")) {
            const chosenCount = parseInt(choice.split("_")[1].split("_")[0]);
            // Find actual count from the move
            const idx = parseInt(choice.split("_")[1]);
            const targetCount = doubleMoves[idx].cardIds.length;
            
            // DEBUG: Trace count chosen
            if (typeof traceAndValidate === 'function') {
              traceAndValidate('multiCountChosen', { count: targetCount, type: 'double' });
            }
            
            // Get all matching cards with same value for selection
            const matchingCards = state.hands[0].filter(card => card.type === 'number' && card.value === c.value);
            
            // If only exact number of cards, no selection needed
            if (matchingCards.length === targetCount) {
              state.multiPlay.chosenCount = targetCount;
              state.multiPlay.stage = 'committing';
              animationInProgress = true;
              await animateCardToFloor(el, true);
              applyMove(state, 0, { kind: "PLAY_DOUBLE", cardIds: matchingCards.map(c => c.id) });
              animationInProgress = false;
              state.multiPlay.stage = 'idle';
            } else {
              // Show card selection modal
              state.multiPlay.stage = 'selectCards';
              showCardSelectionModal(matchingCards, targetCount, async (result) => {
                if (!result) {
                  state.multiPlay.stage = 'idle';
                  return;
                }
                
                const { selectedCards, chosenShape } = result;
                
                // DEBUG: Trace multi-commit
                if (typeof traceAndValidate === 'function') {
                  traceAndValidate('multiCommit', { 
                    cards: selectedCards.map(c => cardShort(c)), 
                    count: selectedCards.length, 
                    chosenShape, 
                    floorShape: chosenShape 
                  });
                }
                
                state.multiPlay.chosenCount = targetCount;
                state.multiPlay.chosenShape = chosenShape;
                state.multiPlay.stage = 'committing';
                
                // Reorder cards so chosen-shape card is last
                const orderedCards = selectedCards.filter(c => c.shape !== chosenShape)
                  .concat(selectedCards.filter(c => c.shape === chosenShape));
                
                animationInProgress = true;
                await animateCardToFloor(el, true);
                applyMove(state, 0, { kind: "PLAY_DOUBLE", cardIds: orderedCards.map(c => c.id), _chosenShape: chosenShape });
                animationInProgress = false;
                state.multiPlay.stage = 'idle';
              });
            }
          } else {
            // Cancel: reset state
            state.multiPlay.stage = 'idle';
          }
        });
        return;
      }
      
      // If card can only be played as double, show double options
      if (doubleMoves.length > 0 && !canPlaySolo && c.type === "number") {
        // Set multi-play state to prevent duplicate prompts
        state.multiPlay = {
          stage: 'chooseCount',
          number: c.value,
          candidates: doubleMoves.flatMap(m => m.cardIds),
          chosenCount: 0,
          chosenShape: null,
          ownerPlayerId: 0
        };
        
        // DEBUG: Trace multi-play prompt open
        if (typeof traceAndValidate === 'function') {
          traceAndValidate('multiPromptOpen', { card: cardShort(c), value: c.value, optionCount: doubleMoves.length, doubleOnly: true });
        }
        
        // Deduplicate by card count - show only one option per unique count
        const countToMoveIdx = new Map();
        doubleMoves.forEach((move, idx) => {
          const count = move.cardIds.length;
          if (!countToMoveIdx.has(count)) {
            countToMoveIdx.set(count, idx);
          }
        });
        
        const options = [];
        
        // Add options for each unique card count, including actual card info for display
        const sortedCounts = [...countToMoveIdx.keys()].sort((a, b) => a - b);
        sortedCounts.forEach((count, i) => {
          const idx = countToMoveIdx.get(count);
          const move = doubleMoves[idx];
          // Get the actual cards for this option to show different shapes
          const cardsForOption = move.cardIds.map(cardId => state.hands[0].find(card => card.id === cardId)).filter(Boolean);
          options.push({ 
            label: `Play ${count} Cards`, 
            value: `double_${idx}`, 
            primary: i === 0, 
            cardShape: c.shape, 
            cardValue: c.value, 
            cardCount: count,
            cards: cardsForOption // Pass actual cards with their shapes
          });
        });
        
        options.push({ label: "Cancel", value: "cancel", cancel: true });
        
        // Dynamic prompt name based on max card count
        const maxCount = sortedCounts.length > 0 ? sortedCounts[sortedCounts.length - 1] : 2;
        let promptName;
        if (maxCount === 2) promptName = 'DOUBLE PLAY';
        else if (maxCount === 3) promptName = 'TRIPLE PLAY';
        else if (maxCount === 4) promptName = 'FOUR OF A KIND';
        else promptName = `${maxCount} CARD MULTIPLAY`;
        
        showChoiceModal(`${promptName} (${cardShort(c).toUpperCase()})`, options, async (choice) => {
          if (choice && choice.startsWith("double_")) {
            const idx = parseInt(choice.split("_")[1]);
            const targetCount = doubleMoves[idx].cardIds.length;
            
            // DEBUG: Trace count chosen
            if (typeof traceAndValidate === 'function') {
              traceAndValidate('multiCountChosen', { count: targetCount, type: 'double' });
            }
            
            // Get all matching cards with same value for selection
            const matchingCards = state.hands[0].filter(card => card.type === 'number' && card.value === c.value);
            
            // If only exact number of cards, no selection needed
            if (matchingCards.length === targetCount) {
              state.multiPlay.chosenCount = targetCount;
              state.multiPlay.stage = 'committing';
              animationInProgress = true;
              await animateCardToFloor(el, true);
              applyMove(state, 0, { kind: "PLAY_DOUBLE", cardIds: matchingCards.map(c => c.id) });
              animationInProgress = false;
              state.multiPlay.stage = 'idle';
            } else {
              // Show card selection modal
              state.multiPlay.stage = 'selectCards';
              showCardSelectionModal(matchingCards, targetCount, async (result) => {
                if (!result) {
                  state.multiPlay.stage = 'idle';
                  return;
                }
                
                const { selectedCards, chosenShape } = result;
                
                // DEBUG: Trace multi-commit
                if (typeof traceAndValidate === 'function') {
                  traceAndValidate('multiCommit', { 
                    cards: selectedCards.map(c => cardShort(c)), 
                    count: selectedCards.length, 
                    chosenShape, 
                    floorShape: chosenShape 
                  });
                }
                
                state.multiPlay.chosenCount = targetCount;
                state.multiPlay.chosenShape = chosenShape;
                state.multiPlay.stage = 'committing';
                
                // Reorder cards so chosen-shape card is last
                const orderedCards = selectedCards.filter(c => c.shape !== chosenShape)
                  .concat(selectedCards.filter(c => c.shape === chosenShape));
                
                animationInProgress = true;
                await animateCardToFloor(el, true);
                applyMove(state, 0, { kind: "PLAY_DOUBLE", cardIds: orderedCards.map(c => c.id), _chosenShape: chosenShape });
                animationInProgress = false;
                state.multiPlay.stage = 'idle';
              });
            }
          } else {
            // Cancel: reset state
            state.multiPlay.stage = 'idle';
          }
        });
        return;
      }
      
      // Try to play card solo
      if (!canPlaySolo) {
        // DEBUG: Trace failed play with context
        if (typeof traceAndValidate === 'function') {
          let reason = 'Not legal now';
          if (state.pendingOp) reason = 'Must resolve pending Op first';
          else if (state.pendingTakeCount > 0) reason = 'Must Take stack or add Take card';
          else if (state.frozen && state.frozen[0]) reason = 'Frozen - need Ops to break';
          else if (c.type === 'number' && state.floorShape && c.shape !== state.floorShape) {
            reason = `Shape: ${shapeDisplay(c.shape)} ≠ Floor ${shapeDisplay(state.floorShape)}`;
          }
          traceAndValidate('playFailed', { card: cardShort(c), reason });
        }
        setNotice("That card isn't playable right now.", "warn");
        render();
        return;
      }
      
      // Animate card to floor before applying move (freeze input during)
      animationInProgress = true;
      await animateCardToFloor(el, true); // Freeze input during animation
      applyMove(state, 0, { kind: "PLAY", cardId: c.id });
      animationInProgress = false;
    });

    ui.hand.appendChild(el);
  });

  // Carousel navigation
  if (prevBtn) {
    prevBtn.disabled = handStartIndex === 0;
    prevBtn.onclick = () => {
      if (handStartIndex > 0) {
        handStartIndex--;
        render();
      }
    };
  }
  if (nextBtn) {
    nextBtn.disabled = endIndex >= totalCards;
    nextBtn.onclick = () => {
      if (endIndex < totalCards) {
        handStartIndex++;
        render();
      }
    };
  }
  
  // Update card tracker
  updateCardTracker(hand, playableIds);
  
  // Trigger pile-then-fan deal animation for initial deal
  if (!hasDealtAnimationPlayed) {
    const startOpeningDeal = () => {
      if (hasDealtAnimationPlayed) return;
      hasDealtAnimationPlayed = true;
      openingDealStartQueued = false;
      
      // Initialize deterministic RNG for this deal sequence
      initializeDealRNG();

      const cardElements = Array.from(ui.hand.querySelectorAll('.handCard'));
      if (cardElements.length === 0) return;

      // Calculate hand anchor pile position (fan start point)
      const handRect = ui.hand.getBoundingClientRect();
      const cardW = 119; // --cardW
      const cardH = 158; // --cardH
      const anchorX = handRect.left + handRect.width / 2 - cardW / 2;
      const anchorY = handRect.top + handRect.height / 2 - cardH / 2;

      // Determine table layout (2P/3P/4P) for round-robin dealing
      const mode = getSelectedMode();
      const playerCount = getPlayerCountFromMode(mode);
      const seatMap = getSeatMap(playerCount);

      // Seat order follows clockwise: you → right → top → left
      let seatOrder = ['you', 'top'];
      if (playerCount === 3) {
        seatOrder = ['you', 'right', 'top'];
      } else if (playerCount === 4) {
        seatOrder = ['you', 'right', 'top', 'left'];
      }

      // Set opening-deal flag to prevent seat re-renders mid-animation
      isOpeningDealActive = true;

      // Build opponent and seat back cards (visual only)
      const oppHandDisplay = document.getElementById('opponentHandDisplay');
      const topPlayerIndex = seatMap.seatTopIndex;
      const topCardCount = (state && state.hands && state.hands[topPlayerIndex]) ? state.hands[topPlayerIndex].length : 0;
      const topCardsToShow = Math.min(topCardCount, dealCardCount);
      if (oppHandDisplay) {
        oppHandDisplay.innerHTML = '';
        for (let i = 0; i < topCardsToShow; i++) {
          const backCard = document.createElement('div');
          backCard.className = 'opponentBackCard';
          oppHandDisplay.appendChild(backCard);
        }
        oppHandDisplay.classList.add('opponentPreDealClosed');
      }

      const player3HandDisplay = document.getElementById('player3HandDisplay');
      const player4HandDisplay = document.getElementById('player4HandDisplay');
      const seatLeft = document.querySelector('.seatLeft');
      const seatRight = document.querySelector('.seatRight');

      // Left seat shows seatLeftIndex (P3 in 4P)
      const leftPlayerIndex = seatMap.seatLeftIndex;
      const leftCardCount = (leftPlayerIndex !== null && state && state.hands && state.hands[leftPlayerIndex]) ? state.hands[leftPlayerIndex].length : dealCardCount;
      const leftCardsToShow = Math.min(leftCardCount, 7);

      // Right seat shows seatRightIndex (P1 in 3P/4P)
      const rightPlayerIndex = seatMap.seatRightIndex;
      const rightCardCount = (rightPlayerIndex !== null && state && state.hands && state.hands[rightPlayerIndex]) ? state.hands[rightPlayerIndex].length : dealCardCount;
      const rightCardsToShow = Math.min(rightCardCount, 7);

      if (player3HandDisplay && seatLeft && leftPlayerIndex !== null) {
        player3HandDisplay.innerHTML = '';
        for (let i = 0; i < leftCardsToShow; i++) {
          const backCard = document.createElement('div');
          backCard.className = 'seatBackCard';
          player3HandDisplay.appendChild(backCard);
        }
        player3HandDisplay.parentElement.classList.add('seatHandPreDealClosed');
      }

      if (player4HandDisplay && seatRight && rightPlayerIndex !== null) {
        player4HandDisplay.innerHTML = '';
        for (let i = 0; i < rightCardsToShow; i++) {
          const backCard = document.createElement('div');
          backCard.className = 'seatBackCard';
          player4HandDisplay.appendChild(backCard);
        }
        player4HandDisplay.parentElement.classList.add('seatHandPreDealClosed');
      }

      // Round-robin deal: 1 card per player per round
      const playerDealCount = Math.min(cardElements.length, dealCardCount);
      const seatCounts = {
        you: playerDealCount,
        top: topCardsToShow,
        right: (rightPlayerIndex !== null) ? rightCardsToShow : 0,
        left: (leftPlayerIndex !== null) ? leftCardsToShow : 0
      };

      const maxCount = Math.max(...seatOrder.map(seat => seatCounts[seat]), 0);
      const dealStepDelay = 18; // fast dealing completes before deck returns
      let stepIndex = 0;
      const animationPromises = [];

      for (let cardIndex = 0; cardIndex < maxCount; cardIndex++) {
        seatOrder.forEach((seat) => {
          if (cardIndex >= seatCounts[seat]) return;
          const delay = stepIndex * dealStepDelay;
          stepIndex++;

          if (seat === 'you') {
            const isLastPlayerCard = cardIndex === (playerDealCount - 1);
            animationPromises.push(
              animateDealCardToPile(cardElements[cardIndex], { x: anchorX, y: anchorY }, delay, isLastPlayerCard)
            );
          } else if (seat === 'top') {
            animationPromises.push(animateDealCardToOpponent(delay));
          } else if (seat === 'right') {
            animationPromises.push(animateDealCardToPlayer4(delay));  // Right seat uses player4 animation
          } else if (seat === 'left') {
            animationPromises.push(animateDealCardToPlayer3(delay));  // Left seat uses player3 animation
          }
        });
      }

      // After all cards reach their pile anchors, reveal and fan out
      Promise.all(animationPromises).then((ghosts) => {
        const lastGhost = ghosts.find((g) => g);

        // Player hand: remove pre-deal closed state and fan out
        ui.hand.classList.remove('handPreDealClosed');
        ui.hand.classList.remove('handDealHidden');

        const dealtPlayerCards = cardElements.slice(0, playerDealCount);
        dealtPlayerCards.forEach((el) => {
          el.classList.remove('cardHidden');
          el.classList.add('fanAnchor');
          el.style.transitionDelay = '0ms';
        });

        // Crossfade the last ghost into the real cards while starting fan
        const fadeDuration = 160;
        const fanSpreadDelay = 270; // Hold stacked cards before fanning (tunable: 220-320ms)
        if (lastGhost) {
          lastGhost.style.transition = `opacity ${fadeDuration}ms ease-out`;
          lastGhost.style.opacity = '0';
        }

        // Delay before triggering fan spread
        setTimeout(() => {
          requestAnimationFrame(() => {
            dealtPlayerCards.forEach((el, index) => {
              el.classList.remove('fanAnchor');
              el.classList.add('fanSpread');
              el.style.transitionDelay = (index * 40) + 'ms';
            });
          });
        }, fanSpreadDelay);

        if (lastGhost) {
          setTimeout(() => {
            if (lastGhost.parentNode) {
              lastGhost.parentNode.removeChild(lastGhost);
            }
          }, fadeDuration);
        }

        // Opponent + seats: reveal after base delay with random offsets
        const baseDelay = 135;
        const player2RandomOffset = Math.random() * 80;
        const player3RandomOffset = Math.random() * 80;
        const player4RandomOffset = Math.random() * 80;

        if (oppHandDisplay) {
          setTimeout(() => {
            oppHandDisplay.classList.remove('opponentPreDealClosed');
            const oppCards = oppHandDisplay.querySelectorAll('.opponentBackCard');
            oppCards.forEach((card, idx) => {
              setTimeout(() => {
                card.style.visibility = 'visible';
                card.style.opacity = '1';
              }, idx * 40);
            });
          }, baseDelay + player2RandomOffset);
        }

        const seatHandParents = document.querySelectorAll('.seatHandPreDealClosed');
        seatHandParents.forEach((parent, parentIdx) => {
          const randomOffset = parentIdx === 0 ? player3RandomOffset : player4RandomOffset;
          setTimeout(() => {
            parent.classList.remove('seatHandPreDealClosed');
            const cardsInHand = parent.querySelectorAll('.seatBackCard');
            cardsInHand.forEach((card, idx) => {
              setTimeout(() => {
                card.style.visibility = 'visible';
                card.style.opacity = '1';
              }, idx * 40);
            });
          }, baseDelay + randomOffset);
        });

        // Allow seat renders again after opening deal completes
        const maxSeatCards = Math.max(
          topCardsToShow,
          (rightPlayerIndex !== null) ? rightCardsToShow : 0,
          (leftPlayerIndex !== null) ? leftCardsToShow : 0,
          0
        );
        const revealHold = baseDelay + 80 + Math.max(0, maxSeatCards - 1) * 40 + 200;
        setTimeout(() => {
          isOpeningDealActive = false;
        }, revealHold);
      });
    };

    if (openingDealStartAllowed) {
      startOpeningDeal();
    } else if (!openingDealStartQueued) {
      openingDealStartQueued = true;
      pendingOpeningDeal = startOpeningDeal;
    }
  }
}

function updateCardTracker(hand, playableIds) {
  const trackerDiv = document.getElementById('cardTracker');
  const trackerContent = document.getElementById('trackerContent');
  const trackerStatus = document.getElementById('trackerStatus');
  
  if (!trackerDiv || !trackerContent || !trackerStatus) return;
  
  // Count cards by type
  const counts = {
    circle: 0,
    triangle: 0,
    square: 0,
    star: 0,
    power: 0,
    swap: 0,
    freeze: 0,
    take: 0,
    operation: 0
  };
  
  // Count playable cards by type
  const playableCounts = {
    circle: 0,
    triangle: 0,
    square: 0,
    star: 0,
    power: 0,
    swap: 0,
    freeze: 0,
    take: 0,
    operation: 0
  };
  
  // Map to store card IDs by type
  const cardsByType = {
    circle: [],
    triangle: [],
    square: [],
    star: [],
    power: [],
    swap: [],
    freeze: [],
    take: [],
    operation: []
  };
  
  hand.forEach(c => {
    const isPlayable = playableIds.has(c.id);
    
    if (c.shape && counts.hasOwnProperty(c.shape)) {
      counts[c.shape]++;
      cardsByType[c.shape].push(c.id);
      if (isPlayable) playableCounts[c.shape]++;
    }
    if (c.type === 'power') {
      counts.power++;
      cardsByType.power.push(c.id);
      if (isPlayable) playableCounts.power++;
    }
    if (c.type === 'swap') {
      counts.swap++;
      cardsByType.swap.push(c.id);
      if (isPlayable) playableCounts.swap++;
    }
    if (c.type === 'action' && c.action === 'freeze') {
      counts.freeze++;
      cardsByType.freeze.push(c.id);
      if (isPlayable) playableCounts.freeze++;
    }
    if (c.type === 'action' && (c.action === 'take1' || c.action === 'take2')) {
      counts.take++;
      cardsByType.take.push(c.id);
      if (isPlayable) playableCounts.take++;
    }
    if (c.type === 'op') {
      counts.operation++;
      cardsByType.operation.push(c.id);
      if (isPlayable) playableCounts.operation++;
    }
  });
  
  // Build tracker content (compact, wider badges)
  trackerContent.innerHTML = '';
  
  const labels = {
    circle: { text: '?', color: '#ef4444' },
    triangle: { text: '?', color: '#22c55e' },
    square: { text: '�', color: '#3b82f6' },
    star: { text: '?', color: '#eab308' },
    power: { text: '?', color: '#a855f7' },
    swap: { text: '??', color: '#ffffff' },
    freeze: { text: '??', color: '#ffffff' },
    take: { text: '??', color: '#ffffff' },
    operation: { text: '?', color: '#ffffff' }
  };
  
  // Sort types: playable first, then by count
  const sortedTypes = Object.keys(counts).sort((a, b) => {
    // First by playable count (descending)
    if (playableCounts[b] !== playableCounts[a]) {
      return playableCounts[b] - playableCounts[a];
    }
    // Then by total count (descending)
    return counts[b] - counts[a];
  });
  
  let hasAny = false;
  
  sortedTypes.forEach(key => {
    const count = counts[key];
    const playableCount = playableCounts[key];
    
    // Only show badge if we have cards of this type and at least one is playable
    if (count > 0 && playableCount > 0) {
      hasAny = true;
      
      const badge = document.createElement('span');
      badge.style.padding = '3px 10px';
      badge.style.background = 'rgba(255,255,255,.12)';
      badge.style.borderRadius = '6px';
      badge.style.whiteSpace = 'nowrap';
      badge.style.fontSize = '11px';
      badge.style.cursor = 'pointer';
      badge.style.transition = 'all .15s ease';
      badge.style.minWidth = '40px';
      badge.style.textAlign = 'center';
      badge.innerHTML = `<span style="color:${labels[key].color}">${labels[key].text}</span>${count}`;
      badge.dataset.cardType = key;
      
      // Add hover effect
      badge.onmouseenter = () => {
        badge.style.background = 'rgba(255,255,255,.22)';
        badge.style.transform = 'scale(1.05)';
        highlightCardsByType(key, cardsByType[key], true);
      };
      badge.onmouseleave = () => {
        badge.style.background = 'rgba(255,255,255,.12)';
        badge.style.transform = 'scale(1)';
        highlightCardsByType(key, cardsByType[key], false);
      };
      
      // Mobile touch support
      badge.ontouchstart = (e) => {
        e.preventDefault();
        badge.style.background = 'rgba(255,255,255,.22)';
        highlightCardsByType(key, cardsByType[key], true);
      };
      badge.ontouchend = (e) => {
        e.preventDefault();
        badge.style.background = 'rgba(255,255,255,.12)';
        highlightCardsByType(key, cardsByType[key], false);
      };
      
      trackerContent.appendChild(badge);
    }
  });
  
  // Update status message
  const playableCount = playableIds.size;
  if (playableCount === 0) {
    trackerStatus.textContent = 'NO CARDS TO PLAY';
    trackerStatus.style.color = '#ef4444';
    trackerStatus.style.fontSize = '11px';
    trackerStatus.style.fontWeight = '900';
  } else {
    trackerStatus.textContent = 'YOU GOT GAME!';
    trackerStatus.style.color = '#34d399';
    trackerStatus.style.fontSize = '11px';
    trackerStatus.style.fontWeight = '900';
  }
  
  // Show tracker only if we have playable cards
  trackerDiv.style.display = hasAny ? 'flex' : 'none';
}

function highlightCardsByType(cardType, cardIds, highlight) {
  const handCards = document.querySelectorAll('.handCard');
  handCards.forEach(el => {
    const cardId = el.dataset.cardId;
    if (cardId && cardIds.includes(parseInt(cardId))) {
      if (highlight) {
        el.style.transform = 'scale(1.10)';
        el.style.zIndex = '10';
        // Strengthen existing highlight color with brighter, more intense background
        if (el.classList.contains('playable')) {
          el.style.boxShadow = '0 0 0 4px rgba(94,234,212,.5), 0 0 16px rgba(94,234,212,.4)';
          el.style.backgroundColor = 'rgba(94,234,212,.35) !important';
        } else if (el.classList.contains('doublePlay')) {
          el.style.boxShadow = '0 0 0 4px rgba(250,204,21,.5), 0 0 16px rgba(250,204,21,.4)';
          el.style.backgroundColor = 'rgba(250,204,21,.35) !important';
        } else if (el.classList.contains('resultCard')) {
          el.style.boxShadow = '0 0 0 2px rgba(96,165,250,.4), 0 0 12px rgba(96,165,250,.3)';
          el.style.backgroundColor = 'rgba(96,165,250,.25) !important';
        } else {
          el.style.boxShadow = '0 0 0 4px rgba(255,255,255,.3), 0 0 12px rgba(255,255,255,.2)';
          el.style.backgroundColor = 'rgba(255,255,255,.25) !important';
        }
      } else {
        el.style.transform = '';
        el.style.zIndex = '';
        el.style.boxShadow = '';
        el.style.backgroundColor = '';
      }
    }
  });
}

function updateFloorBadge(card, state) {
  const floorBadge = document.getElementById('floorStatusBadge');
  const boardFloorBadge = document.getElementById('boardFloorStatusBadge');
  if (!floorBadge && !boardFloorBadge) return;
  
  const shapeLabels = {
    circle: { text: '?', color: '#ef4444' },
    triangle: { text: '?', color: '#22c55e' },
    square: { text: '�', color: '#3b82f6' },
    star: { text: '?', color: '#eab308' }
  };
  
  if (!card) {
    if (floorBadge) floorBadge.innerHTML = 'FLOOR STATUS';
    if (boardFloorBadge) boardFloorBadge.innerHTML = 'FLOOR STATUS';
    return;
  }
  
  let displayText = '';
  const yellow = '#eab308';
  
  // Build display based on card type
  if (card.type === 'power') {
    displayText = `<span style="color:${yellow}">POWER</span>`;
    if (card.shape && shapeLabels[card.shape]) {
      displayText += ` <span style="color:${shapeLabels[card.shape].color}">${shapeLabels[card.shape].text}</span>`;
    }
  } else if (card.type === 'swap') {
    // Show specific swap action type
    let swapType = 'SWAP';
    if (state && state.swapActionType) {
      if (state.swapActionType === 'reverse') {
        swapType = 'REVERSE';
      } else if (state.swapActionType === 'hand') {
        swapType = 'HAND SWAP';
      }
    }
    displayText = `<span style="color:${yellow}">${swapType}</span>`;
    if (card.shape && shapeLabels[card.shape]) {
      displayText += ` <span style="color:${shapeLabels[card.shape].color}">${shapeLabels[card.shape].text}</span>`;
    }
  } else if (card.type === 'action') {
    if (card.action === 'freeze') {
      displayText = `<span style="color:${yellow}">FREEZE</span>`;
    } else if (card.action === 'take1') {
      displayText = `<span style="color:${yellow}">TAKE 1</span>`;
    } else if (card.action === 'take2') {
      displayText = `<span style="color:${yellow}">TAKE 2</span>`;
    }
    if (card.shape && shapeLabels[card.shape]) {
      displayText += ` <span style="color:${shapeLabels[card.shape].color}">${shapeLabels[card.shape].text}</span>`;
    }
  } else if (card.type === 'op') {
    // Show specific operation name
    let opName = 'OP';
    if (card.op === 'add') opName = 'ADD';
    else if (card.op === 'sub') opName = 'SUBTRACT';
    else if (card.op === 'mul') opName = 'MULTIPLY';
    
    displayText = `<span style="color:${yellow}">${opName}</span>`;
    if (card.shape && shapeLabels[card.shape]) {
      displayText += ` <span style="color:${shapeLabels[card.shape].color}">${shapeLabels[card.shape].text}</span>`;
    }
  } else if (card.type === 'number') {
    // Number card - show shape and value
    if (card.shape && shapeLabels[card.shape]) {
      displayText = `<span style="color:${shapeLabels[card.shape].color}">${shapeLabels[card.shape].text}</span> <span style="color:${yellow}">${card.value || ''}</span>`;
    }
    
    // If there's a recent operation result, show both the floor card value and the result
    if (state && state.lastOperationResult != null && state.lastOperation) {
      const resultValue = state.lastOperationResult;
      displayText += ` <span style="color:#666">?</span> <span style="color:${yellow}">RESULT: ${resultValue}</span>`;
    }
  }
  
  if (displayText) {
    if (floorBadge) floorBadge.innerHTML = displayText;
    if (boardFloorBadge) boardFloorBadge.innerHTML = displayText;
  } else {
    if (floorBadge) floorBadge.innerHTML = 'FLOOR STATUS';
    if (boardFloorBadge) boardFloorBadge.innerHTML = 'FLOOR STATUS';
  }
}

// Sorting helper: sort player's hand in-place
function sortPlayerHand(order) {
  if (!state) return;
  const hand = state.hands[0];
  
  if (order === 'default') {
    // Keep current order (Smart Filter will apply if enabled)
    state.turnPhase = 'ACTIVE';
    render();
    return;
  }
  
  // Secondary sorting (applied after Smart Filter if enabled)
  if (order === 'shape') {
    hand.sort((a,b) => (a.shape || '').localeCompare(b.shape || '') || (a.value||0) - (b.value||0));
  } else if (order === 'number') {
    hand.sort((a,b) => (a.type === 'number' ? 0 : 1) - (b.type === 'number' ? 0 : 1) || (a.value||0) - (b.value||0));
  } else if (order === 'type') {
    hand.sort((a,b) => (a.type || '').localeCompare(b.type || '') || (a.shape||'').localeCompare(b.shape||'') );
  } else if (order === 'playable') {
    // Manual playable-first sort (overrides Smart Filter temporarily)
    const legal = getLegalMoves(state, 0);
    const playableIds = new Set(legal.filter(m => m.kind === "PLAY").map(m => m.cardId));
    legal.filter(m => m.kind === "PLAY_DOUBLE").forEach(m => {
      playableIds.add(m.cardIdA);
      playableIds.add(m.cardIdB);
    });
    hand.sort((a, b) => {
      const aPlayable = playableIds.has(a.id) ? 0 : 1;
      const bPlayable = playableIds.has(b.id) ? 0 : 1;
      return aPlayable - bPlayable;
    });
  }
  
  render();
}

function renderMid(c) {
  if (c.type === "number") return `${c.value}`;
  if (c.type === "op") return `${OP_ICON[c.op]}`;
  return "?";
}

function renderBot(c) {
  if (c.type === "number") return `${shapeDisplay(c.shape)} number`;
  if (c.type === "op") return `Operation`;
  if (c.type === "action") return `${ACTION_LABEL[c.action]}`;
  if (c.type === "swap") return `Swap`;
  if (c.type === "power") return `Power`;
  return "";
}

function renderHUD() {
  ui.turnPill.textContent = `Turn: ${state.players[state.currentPlayer].name}`;
  ui.deckPill.textContent = `Deck: ${state.drawPile.length}`;
  // Hand counts for both players
  const counts = state.players.map(p => state.hands[p.id].length);
  if (ui.handPill) {
    ui.handPill.textContent = `${state.players[0].name}: ${counts[0]} — Compound: ${counts[1]}`;
  }
}

// Show opening grab prompt for Power/Swap floor card
// Can be called initially or when player clicks on the highlighted floor card
function showOpeningGrabPrompt() {
  if (!state || !state.floorCard) return;
  
  const floorType = state.floorCard.type;
  if (floorType !== 'power' && floorType !== 'swap') return;
  
  const cardName = floorType === 'power' ? 'Power' : 'Swap';
  const iconPath = floorType === 'power' 
    ? 'Assets/UI/Globals/Power Icon.webp'
    : 'Assets/UI/Globals/Swap Icon.webp';
  
  const options = [
    { label: `Take ${cardName} (lose turn)`, value: 'grab', primary: true },
    { label: 'Play from Hand', value: 'play', cancel: true }
  ];
  
  showChoicePrompt(`${cardName} is the opening card`, options, (choice) => {
    if (choice === 'grab') {
      applyMove(state, 0, { kind: 'GRAB_OPENING' });
    }
    // If 'play', just close prompt - player can play normally
    // Floor card remains clickable to re-open prompt
  }, iconPath);
}

// Turn indicator state
let turnIndicatorEnabled = false;

// CPU player turn highlight colors (assigned randomly each game)
let cpuTurnColors = {}; // Maps player index to color
const CPU_HIGHLIGHT_COLORS = [
  { name: 'yellow', rgb: '250, 204, 21', hex: '#facc15' },
  { name: 'blue', rgb: '59, 130, 246', hex: '#3b82f6' },
  { name: 'red', rgb: '239, 68, 68', hex: '#ef4444' },
  { name: 'pink', rgb: '236, 72, 153', hex: '#ec4899' },
  { name: 'orange', rgb: '249, 115, 22', hex: '#f97316' }
];

function assignCpuTurnColors(playerCount) {
  cpuTurnColors = {};
  // Shuffle colors and assign to CPU players (indices 1, 2, 3)
  const shuffled = [...CPU_HIGHLIGHT_COLORS].sort(() => Math.random() - 0.5);
  for (let i = 1; i < playerCount; i++) {
    cpuTurnColors[i] = shuffled[i - 1];
  }
}

function getCpuTurnColor(playerIndex) {
  return cpuTurnColors[playerIndex] || CPU_HIGHLIGHT_COLORS[0];
}

function render() {
  // Get player count and seat mapping for multiplayer
  const playerCount = state ? state.players.length : 2;
  const seatMap = getSeatMap(playerCount);
  
  // Show/hide seat elements based on player count
  const seatLeft = document.querySelector('.seatLeft');
  const seatRight = document.querySelector('.seatRight');
  
  if (seatLeft) {
    seatLeft.style.display = (seatMap.seatLeftIndex !== null) ? 'flex' : 'none';
  }
  if (seatRight) {
    seatRight.style.display = (seatMap.seatRightIndex !== null) ? 'flex' : 'none';
  }
  
  // Update turn indicators (only show if enabled after game start delay)
  const turnIndicator = document.getElementById('turnIndicator');
  const oppTurnIndicator = document.getElementById('oppTurnIndicator');
  
  if (turnIndicator) {
    if (turnIndicatorEnabled && state && state.currentPlayer === 0) {
      turnIndicator.classList.add('active');
    } else {
      turnIndicator.classList.remove('active');
    }
  }
  
  // Top opponent indicator: active when top seat player's turn
  // CPU number = player index + 1 (Player 0 is You, Player 1 is CPU 2, etc.)
  if (oppTurnIndicator) {
    const topPlayerIndex = seatMap.seatTopIndex;
    const isTopPlayerTurn = turnIndicatorEnabled && state && state.currentPlayer === topPlayerIndex;
    if (isTopPlayerTurn) {
      oppTurnIndicator.classList.add('active');
    } else {
      oppTurnIndicator.classList.remove('active');
    }
    // Update turn text: "COMPOUND" for top seat (all player counts)
    const turnText = oppTurnIndicator.querySelector('.turnText');
    if (turnText && topPlayerIndex !== null) {
      turnText.textContent = 'COMPOUND TURN';
    }
    
    // Toggle activeTurn on opponentZone for glowing border effect (matching side seats)
    const opponentZone = document.querySelector('.opponentZone');
    const opponentHand = document.querySelector('.opponentHand');
    if (opponentZone) {
      opponentZone.classList.toggle('activeTurn', isTopPlayerTurn);
      // Apply CPU-specific highlight color
      if (opponentHand && topPlayerIndex !== null) {
        const color = getCpuTurnColor(topPlayerIndex);
        if (isTopPlayerTurn) {
          opponentHand.style.boxShadow = `0 0 20px rgba(${color.rgb}, 0.6), 0 0 40px rgba(${color.rgb}, 0.3)`;
          opponentHand.style.borderColor = `rgba(${color.rgb}, 0.8)`;
          opponentHand.style.background = `rgba(${color.rgb}, 0.05)`;
        } else {
          opponentHand.style.boxShadow = '';
          opponentHand.style.borderColor = '';
          opponentHand.style.background = '';
        }
      }
    }
  }
  
  // Update seat labels to reflect correct CPU numbers
  // Right seat: in 3P/4P, this is Player 1 = CPU 2
  if (seatRight && seatMap.seatRightIndex !== null) {
    const rightCpuNumber = seatMap.seatRightIndex + 1;
    const rightLabel = seatRight.querySelector('.seatLabel');
    if (rightLabel) rightLabel.textContent = `CPU ${rightCpuNumber}`;
    const rightTurnText = seatRight.querySelector('.seatTurnIndicator .turnText');
    if (rightTurnText) rightTurnText.textContent = `CPU ${rightCpuNumber} TURN`;
  }
  
  // Left seat: in 4P, this is Player 3 = CPU 4
  if (seatLeft && seatMap.seatLeftIndex !== null) {
    const leftCpuNumber = seatMap.seatLeftIndex + 1;
    const leftLabel = seatLeft.querySelector('.seatLabel');
    if (leftLabel) leftLabel.textContent = `CPU ${leftCpuNumber}`;
    const leftTurnText = seatLeft.querySelector('.seatTurnIndicator .turnText');
    if (leftTurnText) leftTurnText.textContent = `CPU ${leftCpuNumber} TURN`;
  }
  
  // Left seat turn indicator
  if (seatLeft) {
    const isLeftPlayerTurn = turnIndicatorEnabled && state && seatMap.seatLeftIndex !== null && state.currentPlayer === seatMap.seatLeftIndex;
    seatLeft.classList.toggle('activeTurn', isLeftPlayerTurn);
    // Apply CPU-specific highlight color
    if (seatMap.seatLeftIndex !== null) {
      const color = getCpuTurnColor(seatMap.seatLeftIndex);
      if (isLeftPlayerTurn) {
        seatLeft.style.boxShadow = `0 0 20px rgba(${color.rgb}, 0.6), 0 0 40px rgba(${color.rgb}, 0.3)`;
        seatLeft.style.borderColor = `rgba(${color.rgb}, 0.8)`;
        seatLeft.style.background = `rgba(${color.rgb}, 0.05)`;
      } else {
        seatLeft.style.boxShadow = '';
        seatLeft.style.borderColor = '';
        seatLeft.style.background = '';
      }
    }
  }
  
  // Right seat turn indicator
  if (seatRight) {
    const isRightPlayerTurn = turnIndicatorEnabled && state && seatMap.seatRightIndex !== null && state.currentPlayer === seatMap.seatRightIndex;
    seatRight.classList.toggle('activeTurn', isRightPlayerTurn);
    // Apply CPU-specific highlight color
    if (seatMap.seatRightIndex !== null) {
      const color = getCpuTurnColor(seatMap.seatRightIndex);
      if (isRightPlayerTurn) {
        seatRight.style.boxShadow = `0 0 20px rgba(${color.rgb}, 0.6), 0 0 40px rgba(${color.rgb}, 0.3)`;
        seatRight.style.borderColor = `rgba(${color.rgb}, 0.8)`;
        seatRight.style.background = `rgba(${color.rgb}, 0.05)`;
      } else {
        seatRight.style.boxShadow = '';
        seatRight.style.borderColor = '';
        seatRight.style.background = '';
      }
    }
  }
  
  // Auto-apply Smart Filter if enabled
  const smartFilterEl = document.getElementById('smartFilter');
  if (smartFilterEl && smartFilterEl.checked && state) {
    const hand = (state.hands && state.hands[0]) ? state.hands[0] : [];
    const legal = getLegalMoves(state, 0) || [];
    const playableIds = new Set(legal.filter(m => m.kind === "PLAY").map(m => m.cardId));
    
    // Include double-number plays
    legal.filter(m => m.kind === "PLAY_DOUBLE").forEach(m => {
      if (Array.isArray(m.cardIds)) {
        m.cardIds.forEach(id => playableIds.add(id));
      } else {
        if (m.cardIdA) playableIds.add(m.cardIdA);
        if (m.cardIdB) playableIds.add(m.cardIdB);
      }
    });
    
    // Stable sort: playable cards first, preserve order within groups
    handDisplayOrder = hand.slice().sort((a, b) => {
      const aPlayable = playableIds.has(a.id) ? 0 : 1;
      const bPlayable = playableIds.has(b.id) ? 0 : 1;
      return aPlayable - bPlayable;
    });
  } else {
    handDisplayOrder = null;
  }
  
  renderHUD();
  renderFloorCard();
  renderOpEquationOverlay();
  renderHand();
  renderRecent();

  // Show recent area and move logo home after first card played
  if (state && state.lastPlayedCard) {
    document.body.classList.add('hasPlayedCard');
    
    // Trigger logo slide-home animation on first play
    if (document.body.classList.contains('logoCentered')) {
      document.body.classList.remove('logoCentered');
      document.body.classList.add('logoHome');
      document.body.classList.add('logoFirstPlay');
      
      // Remove animation class after it completes
      setTimeout(() => {
        document.body.classList.remove('logoFirstPlay');
      }, 280);
    }
  }

  // Show opening card prompt when Power or Swap is the opening floor card
  try {
    if (ui.grabBtn) {
      ui.grabBtn.style.display = 'none'; // Hide old button, use prompt instead
    }
    
    // Check if user has disabled opening card prompts for this session
    const canGrab = state && state.currentPlayer === 0 && state.openingPhase && isOpenFloorCard(state.floorCard);
    if (canGrab && state.floorCard && !state.openingPromptShown && !window.openingPromptDisabledSession) {
      const floorType = state.floorCard.type;
      
      // Only show prompt for Power or Swap (not ops)
      if (floorType === 'power' || floorType === 'swap') {
        state.openingPromptShown = true; // Prevent duplicate prompts
        
        // Delay prompt by 2.2 seconds after floor card is revealed
        setTimeout(() => {
          // Double-check ALL conditions still valid after delay, including floor card type
          if (state && state.openingPhase && state.currentPlayer === 0 && state.floorCard) {
            const currentFloorType = state.floorCard.type;
            // Only show if floor card is still Power or Swap
            if (currentFloorType === 'power' || currentFloorType === 'swap') {
              showOpeningGrabPrompt();
            }
          }
        }, 2200);
      }
    }
    
    // Add click handler on floor card to re-show opening prompt when dismissed
    // Only when opening phase is active and floor is Power/Swap
    if (ui.floorCard && canGrab && state.floorCard && (state.floorCard.type === 'power' || state.floorCard.type === 'swap')) {
      ui.floorCard.style.cursor = 'pointer';
      ui.floorCard.onclick = function() {
        if (state && state.openingPhase && state.currentPlayer === 0 && state.floorCard) {
          const floorType = state.floorCard.type;
          if (floorType === 'power' || floorType === 'swap') {
            showOpeningGrabPrompt();
          }
        }
      };
    } else if (ui.floorCard) {
      ui.floorCard.style.cursor = '';
      ui.floorCard.onclick = null;
    }
  } catch (e) {}

  ui.drawBtn.disabled = (state.currentPlayer !== 0);
  if (ui.endBtn) ui.endBtn.disabled = (state.currentPlayer !== 0);

  // Add visual highlight when player needs to draw (only when no playable cards)
  if (state.currentPlayer === 0 && !ui.drawBtn.disabled) {
    const legalMoves = getLegalMoves(state, 0);
    const hasPlayableCards = legalMoves.some(m => m.kind === "PLAY" || m.kind === "PLAY_DOUBLE");
    if (!hasPlayableCards) {
      ui.drawBtn.classList.add('needsDraw');
    } else {
      ui.drawBtn.classList.remove('needsDraw');
    }
  } else {
    ui.drawBtn.classList.remove('needsDraw');
  }

  // Helpful notice
  if (state.currentPlayer !== 0) {
  } else if (state.pendingOp) {
    setNotice("You played an Operation. Now you must play a Number to resolve it.", "warn");
  } else if (state.pendingTakeCount > 0) {
    setNotice("Take stack active. Play Take1/Take2 to stack, or click Draw to take the stack.", "warn");
  } else if (state.openingPhase && isOpenFloorCard(state.floorCard)) {
    setNotice("Opening Open Floor: you may play any card. If Power/Swap is first card, you may grab it.", "muted");
  } else if (state.openingPhase && openerIsAction(state.floorCard)) {
    setNotice("Opening Action: shape is set. Match action OR match shape, or draw 1.", "muted");
  } else {
    setNotice("Play a card or draw 1.", "muted");
  }

  // Suggest Swap options if player holds a Swap and opponent has 2 cards
  try {
    if (state.currentPlayer === 0 && !state.players[0].isCPU && !state.pendingOp && state.pendingTakeCount === 0) {
      const hand = state.hands[0];
      const hasSwap = hand.some(c => c.type === 'swap');
      const opp = state.players.find(p => p.id !== 0);
      const oppCount = state.hands[opp.id].length;
      const now = Date.now();
      if (hasSwap && oppCount === 2 && (!state.lastSwapSuggestTs || now - state.lastSwapSuggestTs > 9000)) {
        state.lastSwapSuggestTs = now;
        showChoicePrompt('(SWAP HAND)', [
          { key: 'open', label: 'Play Swap Hand' },
          { key: 'dismiss', label: 'Go Back to Hand' }
        ], (choice) => {
          if (choice === 'open') {
            const swapCard = state.hands[0].find(c => c.type === 'swap');
            if (swapCard) applyMove(state, 0, { kind: 'PLAY', cardId: swapCard.id });
          }
        }, true);
      }
    }
  } catch (e) {
    // ignore UI suggestion errors
  }

  // AUTO-RESOLVE TAKE STACK: If pendingTakeCount > 0 and current player has no legal Take stacks, auto-draw
  if (state && state.pendingTakeCount > 0 && state.currentPlayer === 0 && !state.players[0].isCPU) {
    const legal = getLegalMoves(state, 0);
    const hasStackMove = legal.some(m => m.kind === "PLAY");
    if (!hasStackMove) {
      setNotice("No stacks available. Auto-drawing...", "warn");
      setTimeout(() => {
        applyMove(state, 0, { kind: "DRAW_STACK" });
      }, 300);
    }
  }

  // Update superscript badge based on current game state
  if (state) {
    updateSuperscriptBadge(state);
  }
  
  // Update debug HUD if enabled
  if (typeof updateDebugHud === 'function') updateDebugHud();
}

function renderRecent() {
  if (!ui.recentHistory) return;
  // Append to recent timeline when a new card is actually played
  if (state.lastPlayedCard && state.lastPlayedCard !== recentLastRecordedCard) {
    // On first play, prepend the starting floor card into Slot 1
    // This happens even for Power cards to initialize the timeline
    if (recentTimeline.length === 0) {
      const hist = (state.discardHistory || []);
      const startingFloor = hist.length ? hist[hist.length - 1] : null;
      if (startingFloor) recentTimeline.push({ card: startingFloor, opHint: false });
    }
    
    // Skip Power cards - they modify shape but don't replace the floor card visually
    // The original floor number remains relevant for operations
    const skipCard = state.lastPlayedCard.type === 'power';
    
    if (!skipCard) {
      // Check if this is a multi-play (multiple cards played at once)
      if (state.lastMultiPlayCards && state.lastMultiPlayCards.length > 1) {
        // Add all multi-play cards to timeline
        state.lastMultiPlayCards.forEach((card, idx) => {
          const entry = { card: card, opHint: false, isMultiPlay: true, multiPlayIndex: idx };
          recentTimeline.push(entry);
        });
        // Clear the multi-play cards after processing
        state.lastMultiPlayCards = [];
        if (!recentLabelLocked && recentTimeline.length >= 4) recentLabelLocked = true;
      } else {
        // Single card play
        const entry = { card: state.lastPlayedCard, opHint: false };
        if (state.lastPlayedCard.type === 'op') {
          // Clear all previous operation hints when new operation starts
          recentTimeline.forEach(e => e.opHint = false);
          
          entry.opHint = true;
          recentPendingOpHintIndex = recentTimeline.length;
          // Mark the previous number card (if exists) with op hint
          if (recentTimeline.length > 0 && recentTimeline[recentTimeline.length - 1].card.type === 'number') {
            recentTimeline[recentTimeline.length - 1].opHint = true;
          }
        } else if (recentPendingOpHintIndex != null && state.lastPlayedCard.type === 'number') {
          entry.opHint = true;
          recentPendingOpHintIndex = null;
        }

        recentTimeline.push(entry);
        if (!recentLabelLocked && recentTimeline.length >= 4) recentLabelLocked = true;
        
        // Clear multi-play cards if set (defensive)
        if (state.lastMultiPlayCards) state.lastMultiPlayCards = [];
      }
    }
    
    // Always update recentLastRecordedCard to prevent re-processing
    recentLastRecordedCard = state.lastPlayedCard;
  }

  // Build visible window (oldest -> newest), newest ends in Slot 4
  let visible = recentTimeline.slice(-4);
  
  const visibleCount = visible.length;

  // Label placement: show on slot 2 after first card, slot 3 after second, slot 4 after third and beyond
  let labelSlot = null;
  if (visibleCount >= 4) {
    labelSlot = 4;
  } else if (visibleCount >= 3) {
    labelSlot = 3;
  } else if (visibleCount >= 2) {
    labelSlot = 2;
  }

  const slotNodes = [0, 1, 2, 3].map(i => {
    const entry = visible[i];
    const slotIndex = i + 1;
    const isLastPlayedSlot = (labelSlot === slotIndex && slotIndex >= 2);
    const labelMarkup = isLastPlayedSlot
      ? `<div class="recentLastLabel">Last card played</div>`
      : "";

    if (!entry || !entry.card) {
      const lastClass = isLastPlayedSlot ? " isLastPlayed" : "";
      const trackerMarkup = `<div class="recentLastTag" aria-hidden="true"><span class="lastDot"></span><span class="lastText">LAST CARD</span></div>`;
      return `<div class="recentSlot empty${lastClass}">${labelMarkup}${trackerMarkup}</div>`;
    }

    const c = entry.card;
    
    const p = getAssetPathForCard(c);
    const hintClass = entry.opHint ? " recentOpHint" : "";
    const lastClass = isLastPlayedSlot ? " isLastPlayed" : "";
    const trackerMarkup = `<div class="recentLastTag" aria-hidden="true"><span class="lastDot"></span><span class="lastText">LAST CARD</span></div>`;
    if (p) {
      return `<div class="recentSlot${hintClass}${lastClass}">${labelMarkup}<img src="${p}" class="cardImg" alt="${cardShort(c)}">${trackerMarkup}</div>`;
    }
    return `<div class="recentSlot${hintClass}${lastClass}">${labelMarkup}${cardShort(c)}${trackerMarkup}</div>`;
  });

  ui.recentHistory.innerHTML = slotNodes.join('');
}

/* -------------------- CPU AI EVALUATION HELPERS -------------------- */

/**
 * Count how many cards from a hand would be playable if the floor shape were `virtualShape`.
 * Uses getLegalPlays() logic without mutating state.
 * @param {Object} state - Current game state (read-only)
 * @param {Array} hand - CPU's hand
 * @param {string} virtualShape - Hypothetical floor shape to evaluate
 * @returns {number} Count of immediately playable cards
 */
function countPlayableWithShape(state, hand, virtualShape) {
  let count = 0;
  for (const c of hand) {
    if (c.type === "number" && c.shape === virtualShape) {
      count++;
    } else if (c.type === "action" && c.shape === virtualShape) {
      count++;
    }
    // Power, Swap, and Ops remain playable regardless of shape (not shape-dependent)
  }
  return count;
}

/**
 * Count doubles/triples: how many cards with the same value as floorNumber are in hand.
 * If CPU holds 2+ of the same value as current floorNumber, they could do a multi-play.
 * @param {Array} hand - CPU's hand
 * @param {number} targetValue - The floor number value to check against
 * @returns {number} Number of matching cards (2+ means double is possible)
 */
function countDoublesForValue(hand, targetValue) {
  if (targetValue == null) return 0;
  return hand.filter(c => c.type === "number" && c.value === targetValue).length;
}

/**
 * Score a shape for CPU Power card selection.
 * Higher score = better choice for CPU.
 * @param {Object} state - Current game state
 * @param {Array} hand - CPU's hand (excluding the Power card being played)
 * @param {string} shape - Shape to evaluate
 * @returns {number} Score for this shape
 */
function scorePowerShape(state, hand, shape) {
  const W1 = 10;  // Weight: playable now
  const W2 = 3;   // Weight: number cards of this shape (playable soon)
  const W3 = 8;   // Weight: doubles available bonus
  const W4 = 5;   // Weight: action cards of this shape

  let score = 0;
  
  // Count immediately playable numbers of this shape
  const playableNow = countPlayableWithShape(state, hand, shape);
  score += W1 * playableNow;
  
  // Count all number cards of this shape (future plays)
  const numberCardsOfShape = hand.filter(c => c.type === "number" && c.shape === shape).length;
  score += W2 * numberCardsOfShape;
  
  // Check for doubles: if CPU has 2+ cards matching the floor number with this shape
  // This is a bonus - can dump multiple cards
  if (state.floorNumber != null) {
    const doublesCount = countDoublesForValue(hand, state.floorNumber);
    if (doublesCount >= 2) {
      score += W3;
    }
  }
  
  // Action cards of this shape
  const actionCardsOfShape = hand.filter(c => c.type === "action" && c.shape === shape).length;
  score += W4 * actionCardsOfShape;
  
  return score;
}

/**
 * Choose the best shape for CPU when playing Power card.
 * Returns the shape that maximizes CPU's advantage.
 * @param {Object} state - Current game state
 * @param {Array} hand - CPU's hand (excluding the Power card being played)
 * @returns {string} Best shape to choose
 */
function cpuChooseBestPowerShape(state, hand) {
  const shapeScores = {};
  let bestShape = SHAPES[0];
  let bestScore = -Infinity;
  
  for (const shape of SHAPES) {
    const score = scorePowerShape(state, hand, shape);
    shapeScores[shape] = score;
    if (score > bestScore) {
      bestScore = score;
      bestShape = shape;
    }
  }
  
  // Trace for debugging
  if (typeof traceAndValidate === 'function') {
    traceAndValidate('cpuPowerShapeEval', {
      shapeScores,
      chosenShape: bestShape,
      handSize: hand.length
    });
  }
  
  return bestShape;
}

/**
 * Score a move for CPU move selection. Higher = better.
 * @param {Object} state - Current game state
 * @param {number} pid - Player ID (CPU)
 * @param {Object} move - Move object from getLegalMoves
 * @param {Array} hand - CPU's hand
 * @returns {number} Score for this move
 */
function scoreCpuMove(state, pid, move, hand) {
  let score = 0;
  const handSize = hand.length;
  const isEndgame = handSize <= 3;
  
  // DRAW moves: low priority (score = 0), but necessary fallback
  if (move.kind === "DRAW") {
    return 0;
  }
  
  if (move.kind === "DRAW_STACK") {
    // Taking the stack is usually bad, score it low
    return -10;
  }
  
  if (move.kind === "GRAB_OPENING") {
    // Grabbing Power/Swap in opening - evaluate if it helps
    // AI should only grab if it improves their chances of playing more cards
    const floorCard = state.floorCard;
    if (!floorCard) return 0;
    
    // Count how many playable cards the AI currently has
    const playableCount = hand.filter(c => {
      // Check if card can be played (simplified check)
      if (c.type === 'number') return true; // Numbers are generally playable early
      if (c.type === 'power' || c.type === 'swap') return true; // Globals always useful
      return false;
    }).length;
    
    // If grabbing Power/Swap:
    // - Power: helps if AI has few high-value cards to play
    // - Swap: helps if opponent has fewer cards
    if (floorCard.type === 'power') {
      // Power is useful - moderate grab priority
      // Less useful in endgame (adds a card to hand)
      if (isEndgame) return -5; // Don't grab in endgame - adds card to hand
      return playableCount >= 5 ? 10 : 5; // Grab if we have good hand
    } else if (floorCard.type === 'swap') {
      // Swap is useful if opponent has fewer cards
      const oppId = pid === 0 ? 1 : 0;
      const oppHandSize = state.hands[oppId] ? state.hands[oppId].length : 7;
      if (isEndgame) return -10; // Don't grab Swap in endgame
      if (oppHandSize <= 3) return 20; // Very useful if opponent is close to winning
      return 5; // Moderate value otherwise
    }
    
    return 5; // Default moderate priority
  }
  
  if (move.kind === "PLAY_DOUBLE" && move.cardIds) {
    // Multi-card play: HUGE bonus for hand reduction
    const cardsRemoved = move.cardIds.length;
    score += 50 + (cardsRemoved * 25); // Base 50 + 25 per card
    
    // Endgame: even higher priority
    if (isEndgame) {
      score += 50;
    }
    
    // If this would win the game, maximum priority
    if (cardsRemoved >= handSize) {
      score += 1000;
    }
    
    return score;
  }
  
  if (move.kind === "PLAY" && move.cardId) {
    const card = hand.find(c => c.id === move.cardId);
    if (!card) return 0;
    
    // Base score for playing a card
    score += 20;
    
    // Type-based scoring
    if (card.type === "number") {
      // Numbers are good - basic hand reduction
      score += 10;
      
      // Prefer matching operation results (tactical)
      if (state.lastOperationResult != null && card.value === state.lastOperationResult) {
        score += 15;
      }
    } else if (card.type === "power") {
      // Power is strategic - can set up favorable shape
      const handWithoutPower = hand.filter(c => c.id !== card.id);
      const bestShape = cpuChooseBestPowerShape(state, handWithoutPower);
      const shapeScore = scorePowerShape(state, handWithoutPower, bestShape);
      
      // CRITICAL: Don't play Power if best shape is already the floor shape (wasteful)
      if (bestShape === state.floorShape) {
        // This would be a wasted Power card - heavily penalize
        return -50;
      }
      
      // If Power enables many plays, it's valuable
      if (shapeScore >= 20) {
        score += 25;
      } else if (shapeScore >= 10) {
        score += 15;
      }
      
      // Endgame: Power can be a winning card!
      if (isEndgame) {
        if (handSize === 1) {
          score += 500; // Win condition
        } else {
          score += 20; // Good for setting up final plays
        }
      }
    } else if (card.type === "swap") {
      // Swap: useful but situational
      score += 10;
      
      // Check if swap would be good (opponent has 2 cards = swap possible)
      const opp = state.players.find(p => p.id !== pid);
      if (opp && state.hands[opp.id]?.length === 2) {
        score += 20; // Charged swap is valuable
      }
      
      // Endgame: can be a winning card
      if (handSize === 1) {
        score += 500; // Win condition
      }
    } else if (card.type === "action") {
      // Action cards: situational
      if (card.action === "freeze") {
        score += 12;
      } else if (card.action === "take1" || card.action === "take2") {
        // Take cards: good for offense
        score += 15;
        if (card.action === "take2") {
          score += 5; // Take2 is slightly better
        }
      }
      
      // Endgame: action cards can win
      if (handSize === 1) {
        score += 500;
      }
    } else if (card.type === "op") {
      // Operations: need careful evaluation
      // Good if we have numbers to resolve favorably
      const numbers = hand.filter(c => c.type === "number");
      if (numbers.length > 0) {
        score += 10;
        
        // Higher value numbers + operation = good swing
        const maxNum = Math.max(...numbers.map(n => n.value));
        if (maxNum >= 7) {
          score += 10;
        }
      }
    }
    
    // Endgame bonus: any play that reduces hand is good
    if (isEndgame) {
      score += 15;
    }
    
    return score;
  }
  
  return score;
}

/**
 * Rank all legal moves for CPU and return them sorted by score (descending).
 * @param {Object} state - Current game state
 * @param {number} pid - Player ID
 * @param {Array} legalMoves - Array of legal moves from getLegalMoves
 * @returns {Array} Moves sorted by score, each with {move, score}
 */
function rankCpuMoves(state, pid, legalMoves) {
  const hand = state.hands[pid];
  const ranked = legalMoves.map(move => ({
    move,
    score: scoreCpuMove(state, pid, move, hand)
  }));
  
  // Sort by score descending
  ranked.sort((a, b) => b.score - a.score);
  
  // Trace top candidates for debugging
  if (typeof traceAndValidate === 'function') {
    const topCandidates = ranked.slice(0, 5).map(r => ({
      kind: r.move.kind,
      cardId: r.move.cardId || (r.move.cardIds ? r.move.cardIds.join(',') : undefined),
      score: r.score
    }));
    traceAndValidate('cpuMoveRanked', { topCandidates, totalMoves: ranked.length });
  }
  
  return ranked;
}

/* -------------------- CPU -------------------- */

function cpuChooseMove() {
  const pid = state.currentPlayer;
  const legal = getLegalMoves(state, pid);
  const hand = state.hands[pid];

  // If a human-owned operation is pending, CPU should not act
  if (state.pendingOperation && state.pendingOperation.byPlayer === 'human') {
    return { kind: "WAIT" };
  }

  // Helper: check if a card ID is in the legal moves
  function isCardLegal(cardId) {
    return legal.some(m => (m.kind === "PLAY" && m.cardId === cardId) || (m.kind === "PLAY_DOUBLE" && m.cardIds?.includes(cardId)));
  }

  // ===== SPECIAL CASE: Pending Take - must respond =====
  if (state.pendingTakeCount > 0) {
    // Prefer stacking a Take card if possible (keeps the pressure on opponent)
    const stackMove = legal.find(m => m.kind === "PLAY");
    return stackMove || legal.find(m => m.kind === "DRAW_STACK");
  }

  // ===== SPECIAL CASE: Pending Operation - must resolve =====
  if (state.pendingOp) {
    // Only consider numbers that are actually in legal moves
    const legalPlayIds = new Set(legal.filter(m => m.kind === "PLAY").map(m => m.cardId));
    const nums = hand.filter(c => c.type === "number" && legalPlayIds.has(c.id));
    
    // Strategy: pick number that creates best result for CPU
    // Prefer higher numbers for multiply/add, lower for subtract (opponent's op)
    // But simplified: just pick highest value to maximize impact
    nums.sort((a, b) => b.value - a.value);
    if (nums[0]) return { kind: "PLAY", cardId: nums[0].id };
    
    // No legal numbers - draw instead
    return legal.find(m => m.kind === "DRAW") || { kind: "DRAW" };
  }

  // ===== NORMAL MOVE SELECTION: Use intelligent ranking =====
  const ranked = rankCpuMoves(state, pid, legal);
  
  // Filter out DRAW moves to see if we have actual plays
  const rankedPlays = ranked.filter(r => r.move.kind !== "DRAW");
  
  // Endgame awareness: if hand size <= 3, strongly prefer plays over draws
  const isEndgame = hand.length <= 3;
  
  // Check for double/triple plays (highest priority for hand reduction)
  const doubleMove = ranked.find(r => r.move.kind === "PLAY_DOUBLE");
  if (doubleMove && doubleMove.score > 0) {
    // In endgame or when doubles are clearly beneficial, take them
    if (isEndgame || doubleMove.move.cardIds.length >= 2) {
      return doubleMove.move;
    }
  }
  
  // Check for operation result match (tactical advantage)
  if (state.lastOperationResult != null) {
    const resultMatch = ranked.find(r => {
      if (r.move.kind !== "PLAY" || !r.move.cardId) return false;
      const card = hand.find(c => c.id === r.move.cardId);
      return card && card.type === "number" && card.value === state.lastOperationResult;
    });
    if (resultMatch) {
      return resultMatch.move;
    }
  }
  
  // Opening: if can grab Power/Swap, make intelligent decision
  const grabIndex = ranked.findIndex(r => r.move.kind === "GRAB_OPENING");
  if (grabIndex >= 0) {
    const grabMove = ranked[grabIndex];
    // Only grab if the score is positive (means it's beneficial)
    // The scoreCpuMove function already evaluates if grabbing helps
    if (grabMove.score > 0) {
      // Add some randomness but weighted by score
      const grabChance = Math.min(0.8, grabMove.score / 30); // Higher score = higher chance
      if (Math.random() < grabChance) {
        return grabMove.move;
      }
    }
    // If score is negative or zero, skip grabbing - just play normally
  }
  
  // Pick the highest-scored move
  if (ranked.length > 0 && ranked[0].score > 0) {
    return ranked[0].move;
  }
  
  // Fallback: prefer any play over draw
  const anyPlay = ranked.find(r => r.move.kind === "PLAY" || r.move.kind === "PLAY_DOUBLE");
  if (anyPlay) {
    return anyPlay.move;
  }

  // Last resort: draw
  return legal.find(m => m.kind === "DRAW") || { kind: "DRAW" };
}

async function maybeCPUTurn() {
  // Abort if no state or invalid state
  if (!state || !state.players || !state.hands) {
    return;
  }
  
  if (state.players[state.currentPlayer].isCPU) {
    if (state.pendingOperation && state.pendingOperation.byPlayer === 'human') return;
    const timings = getSpeedTimings();
    const gameIdAtCall = currentGameId;
    setTimeout(async () => {
      // Skip if game changed (new game started)
      if (currentGameId !== gameIdAtCall) return;
      
      // Double check state is still valid
      if (!state || !state.players || !state.hands) return;
      
      const pid = state.currentPlayer;
      let cpuBusy = true;
      try {
        const move = cpuChooseMove();

        // Fix #1: CPU WAIT Deadlock - End turn when CPU waits for human operation
        if (move && move.kind === "WAIT") {
          console.warn('[CPU_WAIT] CPU waiting for human operation - ending turn to give control back');
          // Clear the stale operation and end turn
          if (state.pendingOp || state.pendingOperation) {
            state.pendingOp = null;
            state.pendingOperation = null;
          }
          endTurn(state);
          return;
        }
        
        // Log the move with detailed description
        try {
          let logMsg = null;
          if (move.kind === "PLAY" && move.cardId) {
            const card = state.hands[pid].find(c => c.id === move.cardId);
            // Don't log here - applyMove will log it
            logMsg = null;
          } else if (move.kind === "PLAY_DOUBLE" && move.cardIds) {
            // Don't log here either - applyMove handles it
            logMsg = null;
          } else if (move.kind === "DRAW") {
            logMsg = null; // Don't log here - applyMove will log it
          } else if (move.kind === "DRAW_STACK") {
            logMsg = `COMPOUND: draws ${state.pendingTakeCount} (take stack)`;
          } else {
            logMsg = "COMPOUND: " + move.kind;
          }
          if (logMsg) logLine(logMsg);
        } catch(e) {
          console.warn('CPU log error (move will execute):', e);
        }
        
        // Capture state before move to detect failures
        const handSizeBefore = state.hands[pid]?.length || 0;
        const turnBefore = state.turnCounter;
        const playerBefore = state.currentPlayer;
        
        // Animate CPU card to floor before applying move (for PLAY moves)
        if (move && (move.kind === "PLAY" || move.kind === "PLAY_DOUBLE")) {
          // DEBUG: Trace CPU card play
          if (typeof traceAndValidate === 'function') {
            if (move.kind === "PLAY" && move.cardId) {
              const card = state.hands[pid].find(c => c.id === move.cardId);
              if (card) {
                traceAndValidate('cpuPlay', { card: cardShort(card), type: card.type, shape: card.shape, value: card.value, op: card.op, status: '✓ CPU plays' });
              }
            } else if (move.kind === "PLAY_DOUBLE" && move.cardIds) {
              const cards = move.cardIds.map(id => state.hands[pid].find(c => c.id === id)).filter(Boolean);
              const cardStr = cards.map(c => cardShort(c)).join(' + ');
              traceAndValidate('cpuPlay', { card: cardStr, type: 'double', status: '✓ CPU double play' });
            }
          }
          await animateCPUCardToFloor(pid);
          
          // Abort if game changed during animation
          if (currentGameId !== gameIdAtCall) return;
        }
        
        // Execute the move (applyMove will show turn action message for all players)
        applyMove(state, pid, move);
        
        // FAILSAFE: Detect if a PLAY move failed (card rejected back to hand, turn didn't advance)
        if ((move.kind === "PLAY" || move.kind === "PLAY_DOUBLE") && 
            state.currentPlayer === pid && 
            state.hands[pid]?.length === handSizeBefore &&
            state.turnCounter === turnBefore) {
          // Play was rejected - log, draw, and end turn to recover
          const failedCard = move.cardId ? state.hands[pid].find(c => c.id === move.cardId) : null;
          const cardStr = failedCard ? cardShort(failedCard) : (move.cardIds ? move.cardIds.join(',') : 'unknown');
          console.warn('[CPU_FAILSAFE] Play rejected, recovering:', cardStr);
          
          // Trace the failure
          if (typeof traceAndValidate === 'function') {
            traceAndValidate('cpuPlayFailed', { card: cardStr, reason: 'Play rejected by validator' });
          }
          
          // Reset turnPhase so failsafe actions can execute
          state.turnPhase = 'ACTIVE';
          
          // Draw a card as fallback
          applyMove(state, pid, { kind: "DRAW" });
          
          // End turn if still stuck on same player
          if (state.currentPlayer === pid) {
            endTurn(state);
          }
        }
      } catch(e) {
        console.error('CPU turn error:', e);
        // Trace the error
        if (typeof traceAndValidate === 'function') {
          traceAndValidate('cpuPlayFailed', { card: 'unknown', reason: 'Exception: ' + e.message });
        }
        // FAILSAFE: Draw and end turn to recover
        try {
          applyMove(state, pid, { kind: "DRAW" });
          if (state.currentPlayer === pid) {
            endTurn(state);
          }
        } catch(e2) {
          console.error('CPU failsafe error:', e2);
          // Force end turn as last resort
          endTurn(state);
        }
        render();
      } finally {
        cpuBusy = false;
      }
    }, timings.cpuThinkDelay);
  }
}

/* -------------------- UI EVENTS -------------------- */

// Hand slider navigation
const handPrevBtn = document.getElementById('handPrevBtn');
const handNextBtn = document.getElementById('handNextBtn');
if (handPrevBtn) {
  handPrevBtn.addEventListener('click', () => {
    if (!state || !state.hands || !state.hands[0]) return;
    if (state.hands[0].length <= HAND_VISIBLE_COUNT) return;
    if (handStartIndex > 0) {
      handStartIndex--;
      render();
    }
  });
}
if (handNextBtn) {
  handNextBtn.addEventListener('click', () => {
    if (!state || !state.hands || !state.hands[0]) return;
    const totalCards = state.hands[0].length;
    if (totalCards <= HAND_VISIBLE_COUNT) return;
    const endIndex = Math.min(handStartIndex + HAND_VISIBLE_COUNT, totalCards);
    if (endIndex < totalCards) {
      handStartIndex++;
      render();
    }
  });
}

ui.drawBtn.addEventListener("click", () => {
  if (state.currentPlayer !== 0) return;
    if (state.pendingTakeCount > 0) {
      applyMove(state, 0, { kind: "DRAW_STACK" });
      return;
    }
  applyMove(state, 0, { kind: "DRAW" });
});

// also allow clicking the draw hint label to draw
const drawHintEl = document.getElementById('drawHint');
if (drawHintEl) drawHintEl.addEventListener('click', () => {
  if (state && state.currentPlayer === 0) {
    if (state.pendingTakeCount > 0) {
      applyMove(state, 0, { kind: 'DRAW_STACK' });
      return;
    }
    applyMove(state, 0, { kind: 'DRAW' });
  }
});

if (ui.grabBtn) {
  ui.grabBtn.addEventListener('click', () => {
    if (state && state.currentPlayer === 0 && state.openingPhase && isOpenFloorCard(state.floorCard)) {
      applyMove(state, 0, { kind: 'GRAB_OPENING' });
    }
  });
}

if (ui.endBtn) {
  ui.endBtn.addEventListener("click", () => {
    if (state.currentPlayer !== 0) return;
    logAction('You', 'end', { message: "You ended your turn." });
    endTurn(state);
  });
}

ui.newBtn.addEventListener("click", () => startNewGame());
// Hand sort control
const handSortEl = document.getElementById('handSort');
if (handSortEl) {
  handSortEl.addEventListener('change', (e) => {
    sortPlayerHand(e.target.value);
  });
}
// Smart Filter toggle
const smartFilterEl = document.getElementById('smartFilter');
if (smartFilterEl) {
  smartFilterEl.addEventListener('change', (e) => {
    localStorage.setItem('smart_filter_enabled', e.target.checked);
    const currentOrder = handSortEl ? handSortEl.value : 'default';
    sortPlayerHand(currentOrder);
  });
  // Load saved state
  const saved = localStorage.getItem('smart_filter_enabled');
  if (saved !== null) {
    smartFilterEl.checked = saved === 'true';
  }
}

// Top-right menu toggle (UI only)
const topRightMenuBtn = document.getElementById('topRightMenuBtn');
const topRightMenu = document.getElementById('topRightMenu');
if (topRightMenuBtn && topRightMenu) {
  topRightMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    topRightMenu.classList.toggle('open');
  });
  document.addEventListener('click', (e) => {
    if (!topRightMenu.contains(e.target) && e.target !== topRightMenuBtn) {
      topRightMenu.classList.remove('open');
    }
  });
}

// Menu quick actions for Number/Type selection (reuses existing handSort)
const menuSortButtons = document.querySelectorAll('[data-hand-sort]');
menuSortButtons.forEach((btn) => {
  btn.addEventListener('click', (e) => {
    const sortValue = e.currentTarget.getAttribute('data-hand-sort');
    if (handSortEl && sortValue) {
      handSortEl.value = sortValue;
      handSortEl.dispatchEvent(new Event('change'));
    }
  });
});

// Topbar player count selector (UI only - no gameplay changes)
const topbarPlayerCount = document.getElementById('topbarPlayerCount');
if (topbarPlayerCount) {
  // Function to apply seat layout visibility based on mode
  function applySeatLayout(mode) {
    const seatLeft = document.querySelector('.seatLeft');
    const seatRight = document.querySelector('.seatRight');
    
    if (!seatLeft || !seatRight) return;
    
    // Map 1v1 to 2P layout
    const layoutMode = (mode === '1v1') ? '2' : mode;
    
    // Apply visibility based on player count
    switch(layoutMode) {
      case '2':
        // 2-seat: hide both side seats
        seatLeft.classList.add('isHidden');
        seatRight.classList.add('isHidden');
        break;
      case '3':
        // 3-seat: show right (P1), hide left (clockwise: you→right→top)
        seatRight.classList.remove('isHidden');
        seatLeft.classList.add('isHidden');
        break;
      case '4':
        // 4-seat: show both (clockwise: you→right→top→left)
        seatRight.classList.remove('isHidden');
        seatLeft.classList.remove('isHidden');
        break;
      default:
        // Default to 2-seat
        seatLeft.classList.add('isHidden');
        seatRight.classList.add('isHidden');
    }
  }
  
  // Load saved layout mode
  let savedMode = localStorage.getItem('compound_player_layout') || localStorage.getItem('compound_mode') || '2';
  // Convert old 1v1 value to 2p
  if (savedMode === '1v1') savedMode = '2';
  topbarPlayerCount.value = savedMode;
  applySeatLayout(savedMode);
  
  // Handle layout changes - immediately restart game with new player count
  topbarPlayerCount.addEventListener('change', (e) => {
    const selectedMode = e.target.value;
    localStorage.setItem('compound_player_layout', selectedMode);
    localStorage.setItem('compound_mode', selectedMode);
    
    // Keep backward compatibility with old mode storage
    if (selectedMode !== '1v1') {
      localStorage.setItem('compound_player_count', selectedMode);
    }
    
    // Apply seat layout visually
    applySeatLayout(selectedMode);
    
    // Restart game with new player count
    startNewGame();
  });
}

// Game Speed selector
const gameSpeedSelect = document.getElementById('gameSpeedSelect');
if (gameSpeedSelect) {
  // Load saved speed setting
  const savedSpeed = localStorage.getItem('compound_game_speed') || 'normal';
  gameSpeedSelect.value = savedSpeed;
  
  // Handle speed changes
  gameSpeedSelect.addEventListener('change', (e) => {
    const selectedSpeed = e.target.value;
    localStorage.setItem('compound_game_speed', selectedSpeed);
  });
}

ui.clearLogBtn.addEventListener("click", () => {
  ui.log.innerHTML = "";
});

/* -------------------- START -------------------- */

// Flag to prevent double-triggering the opening cinematic
let openingCinematicTriggered = false;

/**
 * Wait for layout stability and then start opening cinematic
 * Ensures draw pile and hand are positioned before animations
 */
function startOpeningCinematicOncePerGame() {
  // Guard against double triggers
  if (openingCinematicTriggered) return;
  openingCinematicTriggered = true;
  
  // Check layout stability: draw and hand must exist and have non-zero rect
  const checkLayoutStable = () => {
    const drawBtn = document.getElementById('drawBtn');
    const hand = document.getElementById('hand');
    const tableScene = document.querySelector('.tableScene');
    
    // All elements must exist
    if (!drawBtn || !hand || !tableScene) return false;
    
    // Get rects
    const drawRect = drawBtn.getBoundingClientRect();
    const handRect = hand.getBoundingClientRect();
    const tableRect = tableScene.getBoundingClientRect();
    
    // Check if rects have non-zero dimensions (visible)
    if (drawRect.width === 0 || drawRect.height === 0) return false;
    if (handRect.width === 0 || handRect.height === 0) return false;
    if (tableRect.width === 0 || tableRect.height === 0) return false;
    
    return true;
  };
  
  // RAF loop until layout is stable
  const waitForStability = () => {
    if (checkLayoutStable()) {
      // Wait 2 more RAFs for final paint
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          // Start opening cinematic
          playDeckCeremony().then(() => {
            // Ceremony complete
          });
        });
      });
    } else {
      // Not stable yet, check again
      requestAnimationFrame(waitForStability);
    }
  };
  
  // Start stability check
  requestAnimationFrame(waitForStability);
}

function startNewGame() {
  playSFX('gameStart'); // SFX: Game start
  
  // Close game over modal if open
  closeGameOverModal();
  
  // Clear turn action message for fresh start
  clearTurnActionMessage();
  
  ui.drawBtn.disabled = false;
  if (ui.endBtn) ui.endBtn.disabled = false;
  state = newGameState();
  ui.log.innerHTML = "";
  lastOperationResult = null;
  
  // Assign random highlight colors to CPU players for this game
  assignCpuTurnColors(state.players.length);
  
  // Hide turn indicators completely until floor card icon appears
  turnIndicatorEnabled = false;
  document.body.classList.add('turnIndicatorsHidden');
  const turnIndicator = document.getElementById('turnIndicator');
  const oppTurnIndicator = document.getElementById('oppTurnIndicator');
  const opponentZone = document.querySelector('.opponentZone');
  const seatLeft = document.getElementById('seatLeft');
  const seatRight = document.getElementById('seatRight');
  if (turnIndicator) turnIndicator.classList.remove('active');
  if (oppTurnIndicator) oppTurnIndicator.classList.remove('active');
  if (opponentZone) opponentZone.classList.remove('activeTurn');
  if (seatLeft) seatLeft.classList.remove('activeTurn');
  if (seatRight) seatRight.classList.remove('activeTurn');
  
  // Hide hand counter and schedule show after delay
  hideHandCounter();
  scheduleHandCounter(1500);
  
  document.body.classList.add('openingCinematic');
  document.body.classList.remove('hasPlayedCard');
  document.body.classList.add('logoCentered');
  document.body.classList.remove('logoHome');
  document.body.classList.add('logoPrelock');
  document.body.classList.remove('logoFirstPlay');
  
  // Prevent hand fan flash before deal animation
  if (ui.hand) ui.hand.classList.add('handPreDealClosed');
  
  // Prevent opponent hand flash before deal animation
  const opponentHand = document.getElementById('opponentHandDisplay');
  if (opponentHand) opponentHand.classList.add('opponentPreDealClosed');
  
  // Initialize RNG and determine card count for this deal (4-7)
  initializeDealRNG();
  const cardsThisDeal = getRandomDealCardCount();
  
  // Initialize P3/P4 seat displays with variable card count
  const player3HandDisplay = document.getElementById('player3HandDisplay');
  const player4HandDisplay = document.getElementById('player4HandDisplay');
  const player3Count = document.getElementById('player3Count');
  const player4Count = document.getElementById('player4Count');
  
  if (player3HandDisplay) {
    player3HandDisplay.innerHTML = '';
    for (let i = 0; i < cardsThisDeal; i++) {
      const backCard = document.createElement('div');
      backCard.className = 'seatBackCard';
      player3HandDisplay.appendChild(backCard);
    }
    // Hide P3 cards until opening deal reveals them
    player3HandDisplay.parentElement.classList.add('seatHandPreDealClosed');
    if (player3Count) player3Count.textContent = cardsThisDeal;
  }
  
  if (player4HandDisplay) {
    player4HandDisplay.innerHTML = '';
    for (let i = 0; i < cardsThisDeal; i++) {
      const backCard = document.createElement('div');
      backCard.className = 'seatBackCard';
      player4HandDisplay.appendChild(backCard);
    }
    // Hide P4 cards until opening deal reveals them
    player4HandDisplay.parentElement.classList.add('seatHandPreDealClosed');
    if (player4Count) player4Count.textContent = cardsThisDeal;
  }
  
  // Reset animation flag for new game
  hasDealtAnimationPlayed = false;
  lastHandSize = 0;
  openingCinematicTriggered = false;
  openingDealStartAllowed = false;
  openingDealStartQueued = false;
  pendingOpeningDeal = null;

  // Reset Recent UI timeline (UI-only)
  recentTimeline = [];
  recentLastRecordedCard = null;
  recentLabelLocked = false;
  recentPendingOpHintIndex = null;
  if (ui.recentHistory) ui.recentHistory.innerHTML = "";
  
  // Reset swap reverse UI state
  pendingSwapReverseUi = { active: false, playedBy: null, floorCardAtTime: null, directionBeforeSwap: 1 };
  hideReverseIndicator();
  
  // Reset logo to default (clears any shape icons from previous game)
  revertLogoToDefault();
  
  // Start music with new random track (UI-only, no gameplay impact)
  const musicEnabled = localStorage.getItem('music_enabled') !== 'false';
  if (musicEnabled) {
    // Stop current track before starting new one
    if (musicAudio) {
      musicAudio.pause();
      musicAudio.currentTime = 0;
    }
    const randomIndex = selectRandomTrack();
    if (randomIndex !== null) {
      playTrack(randomIndex);
      if (musicAudio) {
        musicAudio.play().catch(err => console.log('Music play failed:', err));
      }
    }
  }

  logLine("New game started.");
  logLine("COMPOUND: I'm ready to play!");
  logLine(`Opening Floor Card: ${cardShort(state.floorCard)}`);

  // Normalize opener if needed (number/action sets shape immediately)
  normalizeFloorIfNeeded(state);

  // Show the logo when game starts
  const recentLogo = document.getElementById('recentLogo');
  if (recentLogo) {
    recentLogo.style.display = 'block';
    recentLogo.src = 'Assets/UI/Logo/Logo.webp';
  }

  render();
  
  
  // Calculate deal animation duration based on round-robin steps
  const layoutMode = localStorage.getItem('compound_player_layout') || '1v1';
  const mode = (layoutMode === '1v1') ? '2' : layoutMode;
  let seatOrder = ['you', 'cpu'];
  if (mode === '3') {
    seatOrder.push('p3');
  } else if (mode === '4') {
    seatOrder.push('p3', 'p4');
  }

  const seatCounts = {
    you: Math.min((state && state.hands && state.hands[0]) ? state.hands[0].length : 0, 7),
    cpu: Math.min((state && state.hands && state.hands[1]) ? state.hands[1].length : 0, 7),
    p3: Math.min((state && state.hands && state.hands[2]) ? state.hands[2].length : 0, 7),
    p4: Math.min((state && state.hands && state.hands[3]) ? state.hands[3].length : 0, 7)
  };

  const maxCount = Math.max(...seatOrder.map(seat => seatCounts[seat]), 0);
  let totalSteps = 0;
  for (let i = 0; i < maxCount; i++) {
    seatOrder.forEach((seat) => {
      if (i < seatCounts[seat]) totalSteps++;
    });
  }

  const dealStepDelay = 55; // match round-robin deal speed
  const dealAnimDuration = 150; // per-ghost travel duration
  const dealDuration = totalSteps > 0
    ? (totalSteps - 1) * dealStepDelay + dealAnimDuration + 100
    : 0;
  
  // After dealing completes, trigger ghost return
  setTimeout(() => {
    // Find the ghost element and trigger return
    const ghosts = document.querySelectorAll('div[style*="BackCard COMPOUND"]');
    ghosts.forEach(ghost => {
      if (ghost._returnGhost) {
        ghost._returnGhost();
      }
    });
  }, dealDuration);
  
  // Start opening cinematic after layout is stable
  startOpeningCinematicOncePerGame();
  
  // Trace initial game state with floor card
  if (typeof traceAndValidate === 'function' && state && state.floorCard) {
    traceAndValidate('gameStart', { 
      card: cardShort(state.floorCard), 
      floorShape: state.floorShape, 
      floorNumber: state.floorNumber 
    });
  }
  
  maybeCPUTurn();
  
  // Start idle timer after deal animation if it's human's turn
  setTimeout(() => {
    if (state && state.currentPlayer === 0 && !state.players[0]?.isCPU) {
      startPlayerIdleTimer();
    }
  }, dealDuration + 500);
}

function showTypewriterIntro() {
  const overlay = document.createElement('div');
  overlay.className = 'modalOverlay';
  overlay.style.background = '#000000';
  overlay.style.cursor = 'pointer';
  overlay.style.position = 'absolute';
  overlay.style.inset = '0';
  overlay.style.zIndex = '10000';

  const box = document.createElement('div');
  box.className = 'modalBox';
  box.style.background = 'transparent';
  box.style.border = 'none';
  box.style.textAlign = 'center';
  box.style.padding = '0';
  box.style.display = 'flex';
  box.style.flexDirection = 'column';
  box.style.alignItems = 'center';
  box.style.justifyContent = 'center';
  box.style.position = 'absolute';
  box.style.left = '50%';
  box.style.top = '50%';
  box.style.transform = 'translate(-50%, -50%)';
  box.style.width = '720px';
  box.style.maxWidth = '90%';
  box.style.pointerEvents = 'none';
  
  const textDiv = document.createElement('div');
  textDiv.id = 'typewriterText';
  textDiv.style.fontSize = '28px';
  textDiv.style.fontWeight = '600';
  textDiv.style.color = 'rgba(94, 234, 212, 0.9)';
  textDiv.style.minHeight = '60px';
  textDiv.style.marginBottom = '40px';
  const typewriterFonts = [
    "'Orbitron', 'Oxanium', 'Rajdhani', sans-serif",
    "'Press Start 2P', 'VT323', monospace",
    "'Share Tech Mono', 'VT323', monospace",
    "'Oxanium', 'Chakra Petch', sans-serif",
    "'Audiowide', 'Orbitron', sans-serif",
    "'Quantico', 'Rajdhani', sans-serif",
    "'Chakra Petch', 'Oxanium', sans-serif",
    "'VT323', 'Share Tech Mono', monospace"
  ];
  textDiv.style.fontFamily = typewriterFonts[Math.floor(Math.random() * typewriterFonts.length)];
  textDiv.style.letterSpacing = '1px';
  
  box.appendChild(textDiv);
  overlay.appendChild(box);
  const gameStage = document.querySelector('.gameStage');
  if (gameStage) {
    gameStage.appendChild(overlay);
  } else {
    document.body.appendChild(overlay);
  }
  
  const greetingMessages = [
    "Hi and welcome to",
    "Entering the world of",
    "Are you ready to",
    "Step into",
    "Welcome aboard",
    "Welcome, challenger, to",
    "Welcome to",
    "Entering",
    "Welcome, player, to",
    "Welcome, traveler, to",
    "Greetings and welcome to",
    "Your journey begins in",
    "Begin your journey in",
    "Step inside",
    "Come on in to",
    "Good to see you in",
    "Welcome back to",
    "Ready for",
    "The gate opens to",
    "Join us in",
    "Enter the realm of",
    "Step into the realm of",
    "Take your place in",
    "Let’s begin in",
    "Now entering",
    "Onward to",
    "Brace for"
  ];
  const mainText = greetingMessages[Math.floor(Math.random() * greetingMessages.length)];
  const nameText = "Compound";
  let index = 0;
  const textDiv_el = document.getElementById('typewriterText');
  let timeoutIds = [];
  let skipped = false;
  
  // Start typewriting sound (respects SFX settings, no unlock gate for intro)
  if (sfxEnabled) {
    if (!introTypewritingAudio) {
      introTypewritingAudio = new Audio(SFX.typewriting);
      introTypewritingAudio.loop = true;
    }
    introTypewritingAudio.volume = (sfxVolume / 100) * 0.25; // Quiet background
    introTypewritingAudio.currentTime = 0;
    introTypewritingAudio.play().catch(err => console.log('Typewriting sound autoplay failed:', err));
  }
  
  function stopTypewriting() {
    if (introTypewritingAudio) {
      introTypewritingAudio.pause();
      introTypewritingAudio.currentTime = 0;
    }
  }
  
  function skipAnimation() {
    if (skipped) return;
    skipped = true;
    timeoutIds.forEach(id => clearTimeout(id));
    textDiv_el.textContent = mainText + '...';
    stopTypewriting();
    setTimeout(() => {
      const gameStage = document.querySelector('.gameStage');
      if ((gameStage && gameStage.contains(overlay)) || document.body.contains(overlay)) {
        removeOverlay(overlay);
      }
      showWelcome();
    }, 100);
  }
  
  overlay.addEventListener('click', skipAnimation);
  
  function typeMainText() {
    if (skipped) return;
    if (index < mainText.length) {
      textDiv_el.textContent += mainText[index];
      index++;
      timeoutIds.push(setTimeout(typeMainText, 120));
    } else {
      // Main text done, add suspension dots
      typeLoadingDots();
    }
  }
  
  let dotCount = 0;
  function typeLoadingDots() {
    if (skipped) return;
    if (dotCount < 3) {
      textDiv_el.textContent += '.';
      dotCount++;
      timeoutIds.push(setTimeout(typeLoadingDots, 300));
    } else {
      // Dots complete, stop typewriting and transition
      stopTypewriting();
      timeoutIds.push(setTimeout(() => {
        if (skipped) return;
        const gameStage = document.querySelector('.gameStage');
        if ((gameStage && gameStage.contains(overlay)) || document.body.contains(overlay)) {
          removeOverlay(overlay);
        }
        showWelcome();
      }, 500));
    }
  }
  
  typeMainText();
}

function showEasterEggScreen(playerName) {
  const overlay = document.createElement('div');
  overlay.className = 'modalOverlay';
  overlay.style.background = '#000000';
  overlay.style.display = 'flex';
  overlay.style.alignItems = 'center';
  overlay.style.justifyContent = 'center';
  overlay.style.position = 'absolute';
  overlay.style.inset = '0';
  overlay.style.zIndex = '10000';
  
  const box = document.createElement('div');
  box.style.textAlign = 'center';
  box.style.padding = '60px 40px';
  
  // Main message
  const message = document.createElement('div');
  message.style.fontSize = '48px';
  message.style.fontWeight = 'bold';
  message.style.color = '#ff6b9d';
  message.style.marginBottom = '30px';
  message.style.fontStyle = 'italic';
  message.textContent = 'I love you';
  box.appendChild(message);
  
  // Mamasita
  const mamasita = document.createElement('div');
  mamasita.style.fontSize = '56px';
  mamasita.style.fontWeight = '900';
  mamasita.style.color = '#ff1493';
  mamasita.style.textShadow = '0 0 20px rgba(255, 20, 147, 0.8)';
  mamasita.style.letterSpacing = '0.05em';
  mamasita.textContent = 'MAMASITA';
  box.appendChild(mamasita);
  
  // Hearts container
  const heartsContainer = document.createElement('div');
  heartsContainer.style.marginTop = '40px';
  heartsContainer.style.fontSize = '60px';
  heartsContainer.style.letterSpacing = '15px';
  
  const hearts = ['??', '??', '??', '??'];
  let heartIndex = 0;
  
  function updateHearts() {
    heartsContainer.textContent = hearts.map((_, i) => {
      return (i === heartIndex) ? hearts[heartIndex] : '??';
    }).join(' ');
    heartIndex = (heartIndex + 1) % hearts.length;
  }
  
  updateHearts();
  const heartInterval = setInterval(updateHearts, 200);
  
  box.appendChild(heartsContainer);
  overlay.appendChild(box);
  const gameStage = document.querySelector('.gameStage');
  if (gameStage) {
    gameStage.appendChild(overlay);
  } else {
    document.body.appendChild(overlay);
  }
  
  // Auto proceed to game after 3 seconds
  setTimeout(() => {
    clearInterval(heartInterval);
    if (gameStage && overlay.parentNode === gameStage) {
      gameStage.removeChild(overlay);
    } else if (overlay.parentNode === document.body) {
      document.body.removeChild(overlay);
    }
    
    const playerNameForGame = 'Mamasita';
    localStorage.setItem('playerName', playerNameForGame);
    
    // Try to play bundled background music on user gesture
    try{ if (audioEl && audioEl.src) audioEl.play().catch(()=>{}); }catch(e){}
    
    // Load asset manifest first, then start game so images are available.
    loadAssets().then(() => {
      // If we have a deck-back image in assets, set it as draw button background
      try{
        const k = Object.keys(ASSETS.cards || {}).find(x => /backcard|back/i.test(x) || /backcard/i.test(ASSETS.cards[x]||''));
        const path = k ? ASSETS.cards[k] : null;
        if (path && ui.drawBtn) ui.drawBtn.style.backgroundImage = `url('${path}')`;
      }catch(e){}
      
      // Update player name in state after it's created
      setTimeout(() => {
        if (state && state.players) {
          state.players[0].name = playerNameForGame;
        }
        render();
      }, 100);
      
      startNewGame();
    }).catch(() => startNewGame());
  }, 3000);
}

function showWelcome() {
  const overlay = document.createElement('div');
  overlay.className = 'welcomeOverlay';
  overlay.style.position = 'absolute';
  overlay.style.inset = '0';

  // Load saved player name and mode
  const savedName = localStorage.getItem('playerName') || '';
  let savedMode = localStorage.getItem('compound_mode') || '2';
  // Convert old 1v1 value to 2p
  if (savedMode === '1v1') savedMode = '2';

  // Ensure logo anchor variables match gameplay logo position
  const centerZone = document.querySelector('.centerZone');
  const absoluteCenterX = window.innerWidth / 2;
  const absoluteCenterY = window.innerHeight / 2;
  if (centerZone) {
    const centerRect = centerZone.getBoundingClientRect();
    const logoCenterX = centerRect.left + centerRect.width / 2;
    const logoCenterY = centerRect.top + centerRect.height / 2;
    document.body.style.setProperty('--logoCX', logoCenterX + 'px');
    document.body.style.setProperty('--logoCY', logoCenterY + 'px');
  } else {
    document.body.style.setProperty('--logoCX', absoluteCenterX + 'px');
    document.body.style.setProperty('--logoCY', absoluteCenterY + 'px');
  }

  const menuRoot = document.createElement('div');
  menuRoot.className = 'welcomeMenu';
  overlay.appendChild(menuRoot);

  // Anchored logo (same asset as gameplay)
  const logoAnchor = document.createElement('button');
  logoAnchor.type = 'button';
  logoAnchor.id = 'welcomeLogoAnchor';
  logoAnchor.className = 'menuLogoAnchor';
  logoAnchor.setAttribute('aria-label', 'Start game');
  // Anchor absolutely inside .gameStage, matching table logo visual position
  // Table logo sits in .centerZone which has margin-top: 150px, so account for that offset
  logoAnchor.style.position = 'absolute';
  logoAnchor.style.left = '50%';
  logoAnchor.style.top = '45%';
  logoAnchor.style.transform = 'translate(-50%, -50%)';

  const logo = document.createElement('img');
  logo.src = 'Assets/UI/Logo/Logo.webp';
  logo.alt = 'COMPOUND';
  logo.className = 'menuLogo';
  logoAnchor.appendChild(logo);
  menuRoot.appendChild(logoAnchor);

  // Orbiting shape menu
  const orbitWrap = document.createElement('div');
  orbitWrap.className = 'orbitWrap';
  // Anchor absolutely inside .gameStage, matching logo visual position
  orbitWrap.style.position = 'absolute';
  orbitWrap.style.left = '50%';
  orbitWrap.style.top = '45%';
  orbitWrap.style.transform = 'translate(-50%, -50%)';
  const orbitRing = document.createElement('div');
  orbitRing.className = 'orbitRing';

  const orbitItems = [
    { label: 'Rules', target: 'rulesGame', icon: 'Assets/UI/Icons/Circle Card Icon.webp', angle: '0deg' },
    { label: 'Tutorial', target: 'faqGame', icon: 'Assets/UI/Icons/Triangle Icon.webp', angle: '90deg' },
    { label: 'About', target: 'aboutGame', icon: 'Assets/UI/Icons/Square Card Icon.webp', angle: '180deg' },
    { label: 'How to Play', target: 'objectiveGame', icon: 'Assets/UI/Icons/Star Card Icon.webp', angle: '270deg' }
  ];

  orbitItems.forEach((item) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'orbitItem';
    btn.dataset.target = item.target;
    btn.dataset.label = item.label;
    btn.style.setProperty('--angle', item.angle);
    const floatAmp = 4 + Math.random() * 6;
    const floatDur = 5 + Math.random() * 4;
    const floatDelay = Math.random() * 2;
    btn.style.setProperty('--orbitFloat', `${floatAmp.toFixed(1)}px`);
    btn.style.setProperty('--orbitFloatDur', `${floatDur.toFixed(2)}s`);
    btn.style.setProperty('--orbitFloatDelay', `${floatDelay.toFixed(2)}s`);

    const inner = document.createElement('span');
    inner.className = 'orbitInner';

    const img = document.createElement('img');
    img.src = item.icon;
    img.alt = item.label;
    img.className = 'orbitIcon';

    const label = document.createElement('span');
    label.className = 'orbitLabel';
    label.textContent = item.label;

    inner.appendChild(img);
    inner.appendChild(label);
    btn.appendChild(inner);
    orbitRing.appendChild(btn);
  });

  orbitWrap.appendChild(orbitRing);
  menuRoot.appendChild(orbitWrap);

  // Add shooting stars
  for (let i = 0; i < 4; i++) {
    const star = document.createElement('div');
    star.className = 'shootingStar';
    overlay.appendChild(star);
  }

  // Name input block
  const nameBlock = document.createElement('div');
  nameBlock.className = 'menuNameBlock introTopRightHUD';

  const nameLabel = document.createElement('label');
  nameLabel.className = 'menuNameLabel';
  nameLabel.setAttribute('for', 'playerNameInput');
  nameLabel.textContent = 'Your name';

  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.id = 'playerNameInput';
  nameInput.value = savedName || 'Player Uno';
  nameInput.placeholder = 'Player Uno';
  nameInput.className = 'menuNameInput';
  
  // Handle focus/blur for Player Uno placeholder behavior
  nameInput.addEventListener('focus', () => {
    if (nameInput.value === 'Player Uno') {
      nameInput.value = '';
      nameInput.classList.add('menuNameInput-active');
    }
  });
  
  nameInput.addEventListener('blur', () => {
    if (nameInput.value.trim() === '') {
      nameInput.value = 'Player Uno';
      nameInput.classList.remove('menuNameInput-active');
    } else {
      nameInput.classList.add('menuNameInput-active');
    }
    localStorage.setItem('playerName', nameInput.value === 'Player Uno' ? '' : nameInput.value);
  });
  
  nameInput.addEventListener('input', () => {
    if (nameInput.value !== '') {
      nameInput.classList.add('menuNameInput-active');
    }
  });

  const modeLabel = document.createElement('label');
  modeLabel.className = 'menuModeLabel';
  modeLabel.textContent = 'Game Mode';

  const playerCountSelector = document.createElement('select');
  playerCountSelector.id = 'playerCountSelector';
  playerCountSelector.className = 'menuModeSelect';
  playerCountSelector.innerHTML = `
    <option value="2">2p</option>
    <option value="3">3p</option>
    <option value="4">4p</option>
  `;
  
  // Set saved mode selection
  playerCountSelector.value = savedMode;
  
  // Sync mode selection with gameplay menu and localStorage
  playerCountSelector.addEventListener('change', (e) => {
    const selectedMode = e.target.value;
    localStorage.setItem('compound_mode', selectedMode);
    localStorage.setItem('compound_player_layout', selectedMode);
    if (selectedMode !== '1v1') {
      localStorage.setItem('compound_player_count', selectedMode);
    }
    
    // Sync with gameplay menu if it exists
    const topbarPlayerCount = document.getElementById('topbarPlayerCount');
    if (topbarPlayerCount) {
      topbarPlayerCount.value = selectedMode;
    }
  });

  const modeNote = document.createElement('div');
  modeNote.className = 'menuModeNote';
  modeNote.textContent = 'CPUs will fill remaining seats';

  const startBtn = document.createElement('button');
  startBtn.id = 'modalStart';
  startBtn.type = 'button';
  startBtn.className = 'menuStartLink';
  startBtn.textContent = 'Start';

  nameBlock.appendChild(nameLabel);
  
  // Row for name input and player select
  const inputRow = document.createElement('div');
  inputRow.style.display = 'flex';
  inputRow.style.gap = '12px';
  inputRow.style.alignItems = 'center';
  inputRow.style.justifyContent = 'center';
  inputRow.appendChild(nameInput);
  inputRow.appendChild(playerCountSelector);
  nameBlock.appendChild(inputRow);
  
  nameBlock.appendChild(modeLabel);
  nameBlock.appendChild(modeNote);
  nameBlock.appendChild(startBtn);
  menuRoot.appendChild(nameBlock);

  // Modal overlay for orbit items
  const modalOverlay = document.createElement('div');
  modalOverlay.className = 'menuModalOverlay';
  const modalBox = document.createElement('div');
  modalBox.className = 'menuModal';

  const modalHeader = document.createElement('div');
  modalHeader.className = 'menuModalHeader';
  const modalTitle = document.createElement('div');
  modalTitle.className = 'menuModalTitle';
  const modalClose = document.createElement('button');
  modalClose.type = 'button';
  modalClose.className = 'menuModalClose';
  modalClose.textContent = '×';
  const modalBody = document.createElement('div');
  modalBody.className = 'menuModalBody';

  modalHeader.appendChild(modalTitle);
  modalHeader.appendChild(modalClose);
  modalBox.appendChild(modalHeader);
  modalBox.appendChild(modalBody);
  modalOverlay.appendChild(modalBox);
  overlay.appendChild(modalOverlay);

  const gameStage = document.querySelector('.gameStage');
  if (gameStage) {
    gameStage.appendChild(overlay);
  } else {
    document.body.appendChild(overlay);
  }

  if (savedMode) {
    playerCountSelector.value = savedMode;
  }

  let modalOpen = false;
  let modalPinned = false;
  let pauseTimeout = null;
  
  const setOrbitPaused = (paused) => {
    overlay.classList.toggle('orbitPaused', paused);
  };

  const openModal = (title, targetId) => {
    const source = document.getElementById(targetId);
    modalTitle.textContent = title;
    modalBody.innerHTML = source ? source.innerHTML : '<p>Content unavailable.</p>';
    
    // Remove all position classes
    modalBox.className = 'menuModal centered';
    modalOverlay.classList.add('active');
    overlay.classList.add('orbitImplode');
    modalOpen = true;
    setOrbitPaused(true);
  };

  const closeModal = () => {
    modalOverlay.classList.remove('active');
    overlay.classList.remove('orbitImplode');
    modalOpen = false;
    modalPinned = false;
    setOrbitPaused(false);
  };

  orbitRing.querySelectorAll('.orbitItem').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const label = btn.dataset.label;
      
      // Tutorial, Rules, and How to Play open the tutorial slides
      if (label === 'Tutorial' || label === 'Rules' || label === 'How to Play') {
        // Close modal if open
        if (modalOpen) closeModal();
        // Open tutorial from the beginning
        if (typeof openTutorial === 'function') {
          openTutorial();
        } else if (typeof window.openTutorial === 'function') {
          window.openTutorial();
        }
        return;
      }
      
      if (modalOpen && modalTitle.textContent === label) {
        // Clicking same icon again - close and resume rotation
        closeModal();
      } else {
        // Open modal and stop rotation
        openModal(label, btn.dataset.target);
        modalPinned = true;
      }
    });
  });

  modalClose.addEventListener('click', closeModal);
  modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) closeModal();
  });

  const handleKey = (e) => {
    if (e.key === 'Escape' && modalOpen) {
      closeModal();
    }
  };
  document.addEventListener('keydown', handleKey);

  // Animate logo scale-in in place
  requestAnimationFrame(() => {
    overlay.classList.add('logoIntroReady');
  });

  // Play intro SFX and music shortly after logo appears
  setTimeout(() => {
    if (sfxEnabled) {
      if (!introStartupAudio) {
        introStartupAudio = new Audio(SFX.startup);
      }
      if (!introExplosionAudio) {
        introExplosionAudio = new Audio(SFX.explosion);
      }
      const volume = sfxVolume / 100;
      introStartupAudio.volume = volume;
      introExplosionAudio.volume = volume;
      introStartupAudio.currentTime = 0;
      introExplosionAudio.currentTime = 0;
      introStartupAudio.play().catch(err => console.log('Startup sound play failed:', err));
      introExplosionAudio.play().catch(err => console.log('Explosion sound play failed:', err));
    }

    setTimeout(() => {
      const musicEnabled = localStorage.getItem('music_enabled') !== 'false';
      const musicAutostart = localStorage.getItem('music_autostart') === null ? true : localStorage.getItem('music_autostart') !== 'false';
      const musicMuted = localStorage.getItem('music_muted') === 'true';
      if (musicEnabled && musicAutostart) {
        if (!musicAudio) {
          initMusic();
        }
        if (musicAudio) {
          musicAudio.muted = musicMuted;
          musicAudio.play().catch(err => {
            console.log('Music autoplay failed (will retry on user interaction):', err);
            musicUnlocked = false;
          });
        }
      }
    }, 700);
  }, 120);
  
  // === TUTORIAL TRIGGER: Show tutorial after menu is ready ===
  setTimeout(() => {
    const tutorialSeen = localStorage.getItem('compound_tutorial_seen') === '1';
    const forceShowTutorial = new URLSearchParams(window.location.search).has('tutorial');
    
    console.log('Tutorial trigger check on menu - seen:', tutorialSeen, 'force:', forceShowTutorial);
    
    if (!tutorialSeen || forceShowTutorial) {
      console.log('Tutorial should open on menu screen');
      openTutorial();
    }
  }, 1000); // 1 second after menu appears
  
  // Function to capitalize first letter of each word
  const capitalizeWords = (str) => {
    return str.split(' ').map(word => 
      word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    ).join(' ');
  };
  
  // Function to start the actual game (called after tutorial or directly)
  // Made available at window level for tutorial access
  window.startGameSequence = (playerName) => {
    console.log('Starting game sequence with player:', playerName);
    // Load asset manifest first, then start game so images are available.
    loadAssets().then(() => {
      // If we have a deck-back image in assets, set it as draw button background
      try{
        // prefer any manifest card path that includes 'Back' or 'backcard'
        const k = Object.keys(ASSETS.cards || {}).find(x => /backcard|back/i.test(x) || /backcard/i.test(ASSETS.cards[x]||''));
        const path = k ? ASSETS.cards[k] : null;
        if (path && ui.drawBtn) ui.drawBtn.style.backgroundImage = `url('${path}')`;
      }catch(e){}
      
      // Update player name in state after it's created
      setTimeout(() => {
        if (state && state.players) {
          state.players[0].name = playerName;
        }
        render();
      }, 100);
      
      startNewGame();
    }).catch(() => startNewGame());
  };
  
  // Function to submit/start game
  const submitName = () => {
    const playerName = (nameInput.value.trim() || 'Player Uno').substring(0, 20);
    
    // Capitalize first letter of each word
    const formattedName = capitalizeWords(playerName);
    localStorage.setItem('playerName', formattedName);
    
    // Save player count selection and sync both localStorage keys
    const playerCountSelector = document.getElementById('playerCountSelector');
    if (playerCountSelector) {
      const selectedMode = playerCountSelector.value;
      localStorage.setItem('compound_mode', selectedMode);
      localStorage.setItem('compound_player_layout', selectedMode);
      if (selectedMode !== '1v1') {
        localStorage.setItem('compound_player_count', selectedMode);
      }
      
      // Sync with gameplay menu if it exists
      const topbarPlayerCount = document.getElementById('topbarPlayerCount');
      if (topbarPlayerCount) {
        topbarPlayerCount.value = selectedMode;
      }
    }
    
    // Try to play bundled background music on user gesture
    try{ if (audioEl && audioEl.src) audioEl.play().catch(()=>{}); }catch(e){}
    
    // Stop intro music before starting gameplay music
    if (musicAudio) {
      musicAudio.pause();
      musicAudio.currentTime = 0;
    }
    document.removeEventListener('keydown', handleKey);
    removeOverlay(overlay);
    
    // Start game directly (tutorial already shown on menu if needed)
    window.startGameSequence(formattedName);
  };
  
  // Focus and select name input
  setTimeout(() => nameInput.focus(), 100);
  
  // Clear input on click (if it has a saved value)
  nameInput.addEventListener('click', () => {
    if (nameInput.value) {
      nameInput.value = '';
    }
  });
  
  // Clear input on first keystroke if it still has the saved value
  let inputCleared = false;
  nameInput.addEventListener('input', () => {
    if (!inputCleared && nameInput.value.length > 0) {
      // First character typed - keep it but mark as cleared
      inputCleared = true;
    }
  });
  
  // Allow Enter key to start
  nameInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') submitName();
  });

  // Make logo clickable to submit
  logoAnchor.addEventListener('click', submitName);

  startBtn.addEventListener('click', submitName);
}

// Music/sound helpers
let audioEl = null;
function createAudioElement(url, autoplay = false){
  if (audioEl) {
    audioEl.src = url || audioEl.src;
    if (autoplay && audioEl.src) audioEl.play().catch(()=>{});
    return audioEl;
  }
  audioEl = document.createElement('audio');
  audioEl.id = 'bgMusic';
  audioEl.loop = true;
  audioEl.controls = true;
  audioEl.style.position = 'fixed';
  audioEl.style.right = '8px';
  audioEl.style.bottom = '8px';
  audioEl.style.zIndex = 9999;
  audioEl.src = url || '';
  document.body.appendChild(audioEl);
  if (autoplay && audioEl.src) audioEl.play().catch(()=>{});
  return audioEl;
}
function setupMusic(url){ return createAudioElement(url, true); }
function stopMusic(){ if (audioEl) try{ audioEl.pause(); audioEl.currentTime = 0; }catch(e){} }

// Simple click sound via WebAudio
let _ac = null;
function playClick(){
  try{
    if (!_ac) _ac = new (window.AudioContext || window.webkitAudioContext)();
    const o = _ac.createOscillator();
    const g = _ac.createGain();
    o.type = 'sine'; o.frequency.value = 880;
    g.gain.value = 0.08;
    o.connect(g); g.connect(_ac.destination);
    o.start(); o.stop(_ac.currentTime + 0.08);
  }catch(e){}
}

// Select random track (avoiding immediate repeat)
function selectRandomTrack() {
  if (MUSIC_PLAYLIST.length === 0) return null;
  if (MUSIC_PLAYLIST.length === 1) return 0;
  
  let randomIndex;
  do {
    randomIndex = Math.floor(Math.random() * MUSIC_PLAYLIST.length);
  } while (randomIndex === lastTrackIndex && MUSIC_PLAYLIST.length > 1);
  
  lastTrackIndex = randomIndex;
  return randomIndex;
}

// Play specific track by index
function playTrack(index) {
  if (index < 0 || index >= MUSIC_PLAYLIST.length) return;
  
  const wasPlaying = musicAudio && !musicAudio.paused;
  const volume = musicAudio ? musicAudio.volume : 0.5;
  const muted = musicAudio ? musicAudio.muted : false;
  
  // Create new Audio element for selected track
  musicAudio = new Audio(MUSIC_PLAYLIST[index]);
  musicAudio.volume = volume;
  musicAudio.muted = muted;
  currentTrackIndex = index;
  
  // Auto-play next track when current ends
  musicAudio.onended = () => {
    const nextIndex = selectRandomTrack();
    if (nextIndex !== null) {
      playTrack(nextIndex);
      // Auto-play the next track
      if (musicAudio) {
        musicAudio.play().catch(err => console.log('Auto-play next track failed:', err));
      }
    }
  };
  
  // Resume playback if was playing before
  if (wasPlaying) {
    musicAudio.play().catch(err => console.log('Play failed:', err));
  }
  
}

function initMusic() {
  // Set defaults if not set
  if (localStorage.getItem('music_enabled') === null) localStorage.setItem('music_enabled', 'true');
  if (localStorage.getItem('music_autostart') === null) localStorage.setItem('music_autostart', 'true');
  if (localStorage.getItem('music_muted') === null) localStorage.setItem('music_muted', 'false');
  if (localStorage.getItem('sfx_enabled') === null) localStorage.setItem('sfx_enabled', 'true');
  if (localStorage.getItem('sfx_volume') === null) localStorage.setItem('sfx_volume', '70');
  
  const enabled = localStorage.getItem('music_enabled') !== 'false'; // default true
  const autostart = localStorage.getItem('music_autostart') !== 'false'; // default true
  const muted = localStorage.getItem('music_muted') === 'true';
  const volume = parseInt(localStorage.getItem('music_volume') || '50');

  if (!enabled) return;

  // Select and create audio for random track (DO NOT play yet)
  const randomIndex = selectRandomTrack();
  if (randomIndex === null) return;
  
  musicAudio = new Audio(MUSIC_PLAYLIST[randomIndex]);
  musicAudio.volume = volume / 100;
  musicAudio.muted = muted;
  currentTrackIndex = randomIndex;
  
  // Auto-play next track when current ends
  musicAudio.onended = () => {
    const nextIndex = selectRandomTrack();
    if (nextIndex !== null) {
      playTrack(nextIndex);
      // Auto-play the next track immediately
      if (musicAudio) {
        musicAudio.play().catch(err => console.log('Auto-play next track failed:', err));
      }
    }
  };

}

function unlockMusicOnce() {
  if (!musicAudio || musicUnlocked) return;

  const autostart = localStorage.getItem('music_autostart') === 'true';
  if (!autostart) return;

  musicAudio.play()
    .then(() => {
      musicUnlocked = true;
      const toggleBtn = document.getElementById('musicToggle');
    })
    .catch(() => {
    });
}

// One-time unlock on first interaction
['click', 'touchstart', 'keydown'].forEach(evt => {
  document.addEventListener(evt, unlockMusicOnce, { once: true });
});

// Initialize tutorial controls after DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initTutorialControls);
} else {
  initTutorialControls();
}

function initMusicUI() {
  const toggleBtn = document.getElementById('musicToggle');
  const nextBtn = document.getElementById('musicNext');
  const volumeSlider = document.getElementById('musicVolume');
  const settingsBtn = document.getElementById('musicSettings');
  const settingsPanel = document.getElementById('musicSettingsPanel');
  const enabledCheckbox = document.getElementById('musicEnabled');
  const autostartCheckbox = document.getElementById('musicAutostart');
  const mutedCheckbox = document.getElementById('musicMuted');

  if (!toggleBtn || !volumeSlider || !settingsBtn) return;

  // Load settings
  const musicEnabled = localStorage.getItem('music_enabled') !== 'false';
  const musicAutostart = localStorage.getItem('music_autostart') === null ? true : localStorage.getItem('music_autostart') !== 'false';
  const musicMuted = localStorage.getItem('music_muted') === 'true';
  const savedVolume = parseInt(localStorage.getItem('music_volume') || '50');

  enabledCheckbox.checked = musicEnabled;
  autostartCheckbox.checked = musicAutostart;
  mutedCheckbox.checked = musicMuted;
  volumeSlider.value = savedVolume;

  // Play/Pause toggle
  toggleBtn.onclick = () => {
    if (!musicAudio) {
      initMusic(); // Create if needed
      if (!musicAudio) return;
    }
    if (!enabledCheckbox.checked) {
      alert('Enable music in settings first');
      return;
    }
    if (musicAudio.paused) {
      musicAudio.play().catch(err => console.log('Play failed:', err));
    } else {
      musicAudio.pause();
    }
  };

  // Next Track button
  if (nextBtn) {
    nextBtn.onclick = () => {
      if (!musicAudio) {
        initMusic(); // Create if needed
        if (!musicAudio) return;
      }
      if (!enabledCheckbox.checked) {
        alert('Enable music in settings first');
        return;
      }
      const nextIndex = selectRandomTrack();
      if (nextIndex !== null) {
        playTrack(nextIndex);
        if (!musicAudio.paused) {
          musicAudio.play().catch(err => console.log('Play failed:', err));
        }
      }
    };
  }

  // Volume control
  volumeSlider.oninput = () => {
    if (!musicAudio) return;
    const vol = parseInt(volumeSlider.value);
    musicAudio.volume = vol / 100;
    musicAudio.muted = false;
    localStorage.setItem('music_volume', vol);
    if (mutedCheckbox.checked) {
      mutedCheckbox.checked = false;
      localStorage.setItem('music_muted', 'false');
    }
    // Update button colors based on volume
    if (vol === 0) {
      if (toggleBtn) toggleBtn.setAttribute('data-zero-volume', '');
      if (nextBtn) nextBtn.setAttribute('data-zero-volume', '');
      if (settingsBtn) settingsBtn.setAttribute('data-zero-volume', '');
    } else {
      if (toggleBtn) toggleBtn.removeAttribute('data-zero-volume');
      if (nextBtn) nextBtn.removeAttribute('data-zero-volume');
      if (settingsBtn) settingsBtn.removeAttribute('data-zero-volume');
    }
  };
  
  // Initialize button colors on load
  const initialVol = parseInt(volumeSlider.value);
  if (initialVol === 0) {
    if (toggleBtn) toggleBtn.setAttribute('data-zero-volume', '');
    if (nextBtn) nextBtn.setAttribute('data-zero-volume', '');
    if (settingsBtn) settingsBtn.setAttribute('data-zero-volume', '');
  }

  // Settings panel toggle
  settingsBtn.onclick = (e) => {
    e.stopPropagation();
    settingsPanel.style.display = settingsPanel.style.display === 'none' ? 'block' : 'none';
  };

  // Close settings when clicking outside
  document.addEventListener('click', (e) => {
    if (!settingsPanel.contains(e.target) && e.target !== settingsBtn) {
      settingsPanel.style.display = 'none';
    }
  });

  // Save settings on change
  enabledCheckbox.onchange = () => {
    localStorage.setItem('music_enabled', enabledCheckbox.checked);
    if (!enabledCheckbox.checked && musicAudio && !musicAudio.paused) {
      musicAudio.pause();
    }
  };

  autostartCheckbox.onchange = () => {
    localStorage.setItem('music_autostart', autostartCheckbox.checked);
  };

  mutedCheckbox.onchange = () => {
    localStorage.setItem('music_muted', mutedCheckbox.checked);
    if (musicAudio) {
      musicAudio.muted = mutedCheckbox.checked;
    }
  };

  // SFX Controls
  const sfxEnabledCheckbox = document.getElementById('sfxEnabled');
  const sfxVolumeSlider = document.getElementById('sfxVolume');
  const sfxVolumeLabel = document.getElementById('sfxVolumeLabel');
  
  if (sfxEnabledCheckbox && sfxVolumeSlider) {
    // Set defaults if not set
    if (localStorage.getItem('sfx_enabled') === null) localStorage.setItem('sfx_enabled', 'true');
    if (localStorage.getItem('sfx_volume') === null) localStorage.setItem('sfx_volume', '70');
    
    // Load SFX settings
    sfxEnabled = localStorage.getItem('sfx_enabled') !== 'false'; // default true
    sfxVolume = parseInt(localStorage.getItem('sfx_volume') || '70');
    
    sfxEnabledCheckbox.checked = sfxEnabled;
    sfxVolumeSlider.value = sfxVolume;
    if (sfxVolumeLabel) sfxVolumeLabel.textContent = `${sfxVolume}%`;
    
    // Save SFX settings
    sfxEnabledCheckbox.onchange = () => {
      sfxEnabled = sfxEnabledCheckbox.checked;
      localStorage.setItem('sfx_enabled', sfxEnabled);
    };
    
    sfxVolumeSlider.oninput = () => {
      sfxVolume = parseInt(sfxVolumeSlider.value);
      localStorage.setItem('sfx_volume', sfxVolume);
      if (sfxVolumeLabel) sfxVolumeLabel.textContent = `${sfxVolume}%`;
    };
  }

  // Update button icon on play/pause
  if (musicAudio) {
  }
}

// ============= GAME STARTUP =============
// Load assets and start the game
loadAssets().then(() => {
  // Hide hand counter by default, show after 2.5s on initial page load
  hideHandCounter();
  scheduleHandCounter(2500);
  
  initMusic(); // Arm music (doesn't play yet)
  showTypewriterIntro();
  initMusicUI();
  
  // Setup in-game accordion handlers
  document.querySelectorAll('.accordion-header-game').forEach(header => {
    header.onclick = () => {
      const target = header.getAttribute('data-target');
      const contentEl = document.getElementById(target);
      if (contentEl) {
        const isVisible = contentEl.style.display !== 'none';
        contentEl.style.display = isVisible ? 'none' : 'block';
        header.textContent = (isVisible ? '? ' : '? ') + header.textContent.substring(2);
      }
    };
  });
  
  // === TABLETOP UI INITIALIZATION ===
  
  // Initialize opponent hand display (visual back cards only)
  // Uses seat mapping: top seat shows the player at seatTopIndex
  function updateOpponentHandDisplay() {
    const oppHandDisplay = document.getElementById('opponentHandDisplay');
    if (!oppHandDisplay) return;
    
    // Get seat mapping based on player count
    const playerCount = state ? state.players.length : 2;
    const seatMap = getSeatMap(playerCount);
    const topPlayerIndex = seatMap.seatTopIndex;
    
    const oppCardCount = (state && state.hands && state.hands[topPlayerIndex]) ? state.hands[topPlayerIndex].length : 0;
    
    oppHandDisplay.innerHTML = '';
    
    // Create visual back cards based on opponent hand count (capped at 7 for layout)
    const cardsToShow = Math.min(oppCardCount, 7);
    for (let i = 0; i < cardsToShow; i++) {
      const backCard = document.createElement('div');
      backCard.className = 'opponentBackCard';
      oppHandDisplay.appendChild(backCard);
    }
  }
  
  // Initialize Left Seat display (Player 3 in 4P mode)
  // Uses seat mapping: left seat shows the player at seatLeftIndex
  function updateLeftSeatDisplay() {
    const player3HandDisplay = document.getElementById('player3HandDisplay');
    const player3Count = document.getElementById('player3Count');
    const seatLeft = document.querySelector('.seatLeft');
    const seatLabel = seatLeft ? seatLeft.querySelector('.seatLabel') : null;
    if (!player3HandDisplay) return;
    
    // Get seat mapping based on player count
    const playerCount = state ? state.players.length : 2;
    const seatMap = getSeatMap(playerCount);
    const leftPlayerIndex = seatMap.seatLeftIndex;
    
    // If no left seat player, hide and return
    if (leftPlayerIndex === null) {
      player3HandDisplay.innerHTML = '';
      if (player3Count) player3Count.textContent = '0';
      return;
    }
    
    const cardCount = (state && state.hands && state.hands[leftPlayerIndex]) ? state.hands[leftPlayerIndex].length : 0;
    const playerName = (state && state.players && state.players[leftPlayerIndex]) ? state.players[leftPlayerIndex].name : 'Player 3';
    
    // Update seat label
    if (seatLabel) seatLabel.textContent = playerName;
    
    player3HandDisplay.innerHTML = '';
    
    // Create visual back cards (capped at 7 to match CPU opponent)
    const cardsToShow = Math.min(cardCount, 7);
    for (let i = 0; i < cardsToShow; i++) {
      const backCard = document.createElement('div');
      backCard.className = 'seatBackCard';
      player3HandDisplay.appendChild(backCard);
    }
    
    // Update count badge
    if (player3Count) {
      player3Count.textContent = cardCount;
    }
  }
  
  // Initialize Right Seat display (Player 1 in 3P/4P mode)
  // Uses seat mapping: right seat shows the player at seatRightIndex
  function updateRightSeatDisplay() {
    const player4HandDisplay = document.getElementById('player4HandDisplay');
    const player4Count = document.getElementById('player4Count');
    const seatRight = document.querySelector('.seatRight');
    const seatLabel = seatRight ? seatRight.querySelector('.seatLabel') : null;
    if (!player4HandDisplay) return;
    
    // Get seat mapping based on player count
    const playerCount = state ? state.players.length : 2;
    const seatMap = getSeatMap(playerCount);
    const rightPlayerIndex = seatMap.seatRightIndex;
    
    // If no right seat player, hide and return
    if (rightPlayerIndex === null) {
      player4HandDisplay.innerHTML = '';
      if (player4Count) player4Count.textContent = '0';
      return;
    }
    
    const cardCount = (state && state.hands && state.hands[rightPlayerIndex]) ? state.hands[rightPlayerIndex].length : 0;
    const playerName = (state && state.players && state.players[rightPlayerIndex]) ? state.players[rightPlayerIndex].name : 'Player 4';
    
    // Update seat label
    if (seatLabel) seatLabel.textContent = playerName;
    
    player4HandDisplay.innerHTML = '';
    
    // Create visual back cards (capped at 7 to match CPU opponent)
    const cardsToShow = Math.min(cardCount, 7);
    for (let i = 0; i < cardsToShow; i++) {
      const backCard = document.createElement('div');
      backCard.className = 'seatBackCard';
      player4HandDisplay.appendChild(backCard);
    }
    
    // Update count badge
    if (player4Count) {
      player4Count.textContent = cardCount;
    }
  }
  
  // Hook all seat display updates into the main render function
  // BUT: Skip during opening deal animation to preserve dealHidden classes
  const originalRender = window.render;
  window.render = function() {
    const result = originalRender.apply(this, arguments);
    
    // Skip seat updates during opening deal animation to preserve dealHidden state
    if (!isOpeningDealActive) {
      updateOpponentHandDisplay();
      updateLeftSeatDisplay();
      updateRightSeatDisplay();
    }
    return result;
  };
  
  // === ROUND-ROBIN DEAL ANIMATION (UI ONLY) ===
  let isOpeningDealActive = false;
  
  function playRoundRobinDealAnimation() {
    if (isOpeningDealActive) return;
    isOpeningDealActive = true;
    
    // Get mode from localStorage (same as game state uses)
    const mode = getSelectedMode();
    const playerCount = getPlayerCountFromMode(mode);
    const seatMap = getSeatMap(playerCount);
    
    // Determine seat order based on player count (clockwise: you → right → top → left)
    // 2P: you (P0) → top (P1)
    // 3P: you (P0) → right (P1) → top (P2)
    // 4P: you (P0) → right (P1) → top (P2) → left (P3)
    let seatOrder = ['you', 'top'];
    if (playerCount === 3) {
      seatOrder = ['you', 'right', 'top'];
    } else if (playerCount === 4) {
      seatOrder = ['you', 'right', 'top', 'left'];
    }
    
    // Ensure side seat hands exist before animation
    const player3HandDisplay = document.getElementById('player3HandDisplay');
    const player4HandDisplay = document.getElementById('player4HandDisplay');
    
    // Update seat displays to populate cards (if needed)
    if (seatMap.seatRightIndex !== null && player4HandDisplay && !player4HandDisplay.querySelector('.seatBackCard')) {
      updateRightSeatDisplay();
    }
    if (seatMap.seatLeftIndex !== null && player3HandDisplay && !player3HandDisplay.querySelector('.seatBackCard')) {
      updateLeftSeatDisplay();
    }
    
    // Get all card elements from each seat
    const seats = {
      you: Array.from(document.querySelectorAll('#hand .handCard')),
      top: Array.from(document.querySelectorAll('#opponentHandDisplay .opponentBackCard')),
      right: Array.from(document.querySelectorAll('#player4HandDisplay .seatBackCard')),
      left: Array.from(document.querySelectorAll('#player3HandDisplay .seatBackCard'))
    };
    
    // Add dealHidden class to all cards initially
    Object.values(seats).forEach(cards => {
      cards.forEach(card => card.classList.add('dealHidden'));
    });
    
    // Find max card count across all seats
    const maxCount = Math.max(...seatOrder.map(seat => seats[seat].length), 0);
    
    if (maxCount === 0) {
      isOpeningDealActive = false;
      return;
    }
    
    // Reveal cards player-by-player: all cards for one player fan in, then move to next player
    let seatIndex = 0;
    const cardRevealDelay = 60; // ms between each card within a hand fanning
    const seatDelayAfterFan = 200; // ms before next seat's hand starts fanning
    
    function revealNextPlayerHand() {
      if (seatIndex >= seatOrder.length) {
        // Animation complete
        isOpeningDealActive = false;
        return;
      }
      
      const currentSeat = seatOrder[seatIndex];
      const cards = seats[currentSeat];
      
      if (cards.length > 0) {
        // Reveal all cards for this player with stagger
        let cardInHandIndex = 0;
        
        function revealCardInHand() {
          if (cardInHandIndex < cards.length) {
            cards[cardInHandIndex].classList.remove('dealHidden');
            cardInHandIndex++;
            setTimeout(revealCardInHand, cardRevealDelay);
          } else {
            // This player's hand is done fanning, move to next player
            seatIndex++;
            setTimeout(revealNextPlayerHand, seatDelayAfterFan);
          }
        }
        
        // Start this player's hand reveal
        revealCardInHand();
      } else {
        // Skip empty seats
        seatIndex++;
        revealNextPlayerHand();
      }
    }
    
    // Start with the first player's hand after a short delay
    setTimeout(revealNextPlayerHand, 150);
  }
  
  // Expose function globally so it can be called from startNewGame
  window.playRoundRobinDealAnimation = playRoundRobinDealAnimation;

  // === LOG TOGGLE FUNCTIONALITY ===
  const logToggleBtn = document.getElementById('logToggleBtn');
  const logPanel = document.querySelector('.logPanel');
  
  if (logToggleBtn && logPanel) {
    logToggleBtn.addEventListener('click', () => {
      logPanel.classList.toggle('collapsed');
      logToggleBtn.textContent = logPanel.classList.contains('collapsed') ? '+' : '-';
    });
  }
});

// =============================================================================
// UI SCALE MANAGER — scales .gameStage down on mobile/tablet, keeps desktop at 1
// =============================================================================
(function initUiScaleManager() {
  const DESIGN_W = 1600;
  const DESIGN_H = 765;
  const PADDING = 16; // Small margin from viewport edges
  const MIN_SCALE = 0.22; // Never go microscopic
  const DESKTOP_VERTICAL_OFFSET = '52%'; // Current desktop value
  const SCALED_VERTICAL_OFFSET = '50%'; // Centered when scaling is active

  // Detect if debug mode is enabled via ?uiDebug=1
  const urlParams = new URLSearchParams(window.location.search);
  const uiDebug = urlParams.get('uiDebug') === '1';

  // Detect mobile/tablet via media queries (coarse pointer or no hover)
  function isMobileDevice() {
    return window.matchMedia('(pointer: coarse)').matches ||
           window.matchMedia('(hover: none)').matches;
  }

  // Check if viewport is "small" enough to require scaling
  function isSmallViewport() {
    return window.innerWidth <= 1100 || window.innerHeight <= 820;
  }

  // Determine if scaling should be active
  function shouldScale() {
    return isMobileDevice() || isSmallViewport();
  }

  // Calculate and apply UI scale
  function setUiScale() {
    const root = document.documentElement;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const scalingActive = shouldScale();
    let scale = 1;

    if (scalingActive) {
      const availableW = vw - PADDING;
      const availableH = vh - PADDING;
      const scaleW = availableW / DESIGN_W;
      const scaleH = availableH / DESIGN_H;
      scale = Math.min(scaleW, scaleH, 1);
      scale = Math.max(scale, MIN_SCALE); // Clamp to minimum
    }

    // Apply CSS custom properties
    root.style.setProperty('--uiScale', scale);
    root.style.setProperty('--gameVerticalOffset', scale < 1 ? SCALED_VERTICAL_OFFSET : DESKTOP_VERTICAL_OFFSET);

    // Debug logging (only when ?uiDebug=1)
    if (uiDebug) {
      console.log('[UI Scale]', {
        innerWidth: vw,
        innerHeight: vh,
        pointerCoarse: window.matchMedia('(pointer: coarse)').matches,
        hoverNone: window.matchMedia('(hover: none)').matches,
        scalingActive,
        scale: scale.toFixed(4)
      });
    }
  }

  // Debounced resize handler using requestAnimationFrame
  let resizeRafId = null;
  function onResize() {
    if (resizeRafId) return;
    resizeRafId = requestAnimationFrame(() => {
      resizeRafId = null;
      setUiScale();
    });
  }

  // Hook into events
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);

  // Initial call
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setUiScale);
  } else {
    setUiScale();
  }
})();
