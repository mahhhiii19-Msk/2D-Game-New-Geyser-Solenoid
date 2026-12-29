/* =========================================================================
   Geyser Solenoid — Foundation Game Script (Vanilla JS only)
   Architecture:
     1. CONFIG & GAME_STATES
     2. LEVEL_DATA (exactly 2 data-driven playable levels)
     3. Math & AABB Collision Utilities
     4. StateManager
     5. InputManager (keyboard + responsive mouse coordinates)
     6. Player Entity
     7. LevelRuntime (platforms, geysers, hazards, solenoid pins)
     8. PressurePulseSystem (timing bar, pulse shockwaves, feedback)
     9. ParticleSystem (steam plumes, sparks, lock bursts)
    10. WorldRenderer & HUDRenderer
    11. Game Controller & Main Loop
   ========================================================================= */

"use strict";

/* -------------------------------------------------------------------------
   1. CONFIG & GAME_STATES
   ------------------------------------------------------------------------- */
const CONFIG = Object.freeze({
  WIDTH: 1280,
  HEIGHT: 720,
  WALL_LEFT: 24,
  WALL_RIGHT: 1256,
  CEILING_Y: 78,
  FLOOR_Y: 580,
  MAX_DT: 0.05, // Prevents huge physics jumps if tab loses focus

  PLAYER: {
    WIDTH: 36,
    HEIGHT: 48,
    SPEED: 325,
    GROUND_ACCEL: 2400,
    GROUND_DECEL: 2600,
    AIR_ACCEL: 1700,
    AIR_DECEL: 650,
    TURN_BOOST: 1.35,
    GRAVITY: 1500,
    MAX_FALL_SPEED: 860,
    JUMP_VELOCITY: -600,
    JUMP_CUT_MULTIPLIER: 0.52, // Short hop when releasing jump early
    MAX_COLLISION_STEP: 8,     // Sub-step limit prevents platform tunneling
    COYOTE_TIME: 0.11,
    JUMP_BUFFER: 0.12,
    MAX_INTEGRITY: 100,
    HAZARD_DAMAGE: 25,
    INVULN_DURATION: 1.0,
    PULSE_RANGE_PLAYER: 128,
    PULSE_RANGE_MOUSE_ORIGIN: 260,
    PULSE_MOUSE_PIN_RADIUS: 62,
  },

  PULSE: {
    COOLDOWN: 0.30,
    MISS_COOLDOWN: 0.24,
    GRACE_TOLERANCE: 0.025, // Forgiving edge cushion on timing windows
    SWEET_PROGRESS: 100,    // Full beat / lock in green sweet spot
    OUTER_PROGRESS: 50,     // Half beat / partial charge in amber zone
    MACHINE_RANGE_PLAYER: 122,
    MACHINE_RANGE_MOUSE_ORIGIN: 290,
    MACHINE_MOUSE_HIT_RADIUS: 68,
    TUTORIAL_DONE_DISPLAY: 2.8,
  },

  PRESSURE: {
    MIN: 0,
    MAX: 100,
    WARNING_AT: 55,           // 0..54 SAFE, 55..79 WARNING, 80..100 CRITICAL
    CRITICAL_AT: 80,
    START_L1: 18,
    START_L2: 28,
    AMBIENT_RATE_L1: 0.85,    // Gentle PSI/sec rise for beginner-friendly Level 1
    AMBIENT_RATE_L2: 1.45,    // Brisker yet fair PSI/sec rise for Level 2
    PERFECT_RELIEF: -18,      // Green full-beat solenoid activation vents pressure
    GOOD_RELIEF: -10,         // Amber half-beat solenoid activation vents pressure
    LOCK_BONUS_RELIEF: -12,   // Sealing a magnetic pin lock relieves chamber pressure
    MISS_SPIKE: 12,           // Timing miss causes a pressure spike
    GEYSER_SURGE: 5,          // Riding a geyser vents steam into the manifold
    HAZARD_SPIKE: 10,         // Getting hit by scalding steam raises pressure
    OVERPRESSURE_DAMAGE: 15,  // Integrity penalty when emergency hold expires at 100 PSI
    OVERPRESSURE_RESET: 58,   // Clean drop into WARNING zone after emergency release
    OVERPRESSURE_GRACE: 2.5,  // Seconds before another overpressure cycle can start
    CRITICAL_HOLD_TIME: 2.5,  // Fair last-chance window at 100 PSI to vent before blast
    BLEED_RELIEF: -24,        // Emergency bleed station manual pressure vent
    BLEED_COOLDOWN: 9.0,      // Recharge time between manual vents
    BLEED_RANGE: 98,          // Player interaction reach for bleed valve
    SEAL_RATE_REDUCTION: 0.14,// Each sealed solenoid permanently eases ambient PSI buildup
    HAZARD_SPEED_WARN: 1.15,  // Clear escalation when pressure enters WARNING zone
    HAZARD_SPEED_CRIT: 1.30,  // Clear escalation when pressure enters CRITICAL zone
    NEEDLE_SPEED_WARN: 1.06,  // Slightly brisker pulse rhythm under WARNING pressure
    NEEDLE_SPEED_CRIT: 1.12,  // Brisker pulse rhythm under CRITICAL pressure
  },

  LEVEL_TRANSITION_DELAY: 1.5,

  COLORS: {
    bgTop: "#0b1c29",
    bgBottom: "#192632",
    grid: "rgba(130, 165, 190, 0.05)",
    pipe: "#5b4634",
    pipeHighlight: "#9a7048",
    platformBody: "#293845",
    platformTop: "#547084",
    brass: "#d99a4e",
    brassLight: "#f4c47d",
    cyan: "#5ce1ff",
    emerald: "#3ef0a8",
    hazard: "#ff5e3a",
    hazardWarn: "#ffbc42",
    text: "#eef4f7",
    textMuted: "#9eb3c2",
    hudPanel: "rgba(11, 18, 25, 0.84)",
    hudBorder: "rgba(217, 154, 78, 0.5)",
  },
});

const ENVIRONMENT_THEMES = Object.freeze({
  1: {
    name: "Sulfur Twilight",
    skyStops: [
      [0.0, "#091722"],
      [0.34, "#153242"],
      [0.64, "#274a54"],
      [0.86, "#6c5743"],
      [1.0, "#b87f4a"],
    ],
    sun: { x: 860, y: 405, radius: 220, inner: "rgba(255, 212, 140, 0.34)", outer: "rgba(255, 164, 82, 0)" },
    rayColor: "rgba(255, 224, 170, 0.055)",
    cloudColor: "rgba(214, 232, 238, 0.14)",
    farColor: "#243d4c",
    farRim: "#6c8791",
    midColor: "#1b2e3b",
    midRim: "#967657",
    nearColor: "#14222c",
    nearRim: "#5c7582",
    mistRgb: "194, 226, 232",
    volcanoGlow: "rgba(255, 158, 72, 0.34)",
    volcanoPlume: "rgba(220, 234, 238, 0.22)",
    rockDark: "#1a2026",
    rockMid: "#29323b",
    rockLight: "#465661",
    mineralVein: "#53dbe0",
    floorTop: "#5a686e",
    floorHighlight: "#86999e",
    magmaRgb: "245, 138, 62",
    moteColor: "#ffe2b0",
    fumaroleRgb: "190, 232, 240",
    frameRock: "#141b21",
    frameHighlight: "#2f3d47",
    lampGlow: "rgba(255, 198, 108, 0.48)",
    sinterColor: "#5f8c94",
    sinterLight: "#a7dce0",
  },
  2: {
    name: "Magma Caldera",
    skyStops: [
      [0.0, "#100f20"],
      [0.32, "#24192e"],
      [0.62, "#492731"],
      [0.85, "#8d3a28"],
      [1.0, "#d4602e"],
    ],
    sun: { x: 390, y: 395, radius: 240, inner: "rgba(255, 140, 74, 0.36)", outer: "rgba(255, 86, 40, 0)" },
    rayColor: "rgba(255, 162, 108, 0.05)",
    cloudColor: "rgba(232, 190, 174, 0.12)",
    farColor: "#2d2033",
    farRim: "#8a483c",
    midColor: "#211827",
    midRim: "#b85835",
    nearColor: "#17121d",
    nearRim: "#7d4137",
    mistRgb: "238, 178, 146",
    volcanoGlow: "rgba(255, 92, 42, 0.5)",
    volcanoPlume: "rgba(235, 192, 176, 0.2)",
    rockDark: "#1c171b",
    rockMid: "#2c2329",
    rockLight: "#4c3b40",
    mineralVein: "#ff8c44",
    floorTop: "#574442",
    floorHighlight: "#8a665a",
    magmaRgb: "255, 92, 38",
    moteColor: "#ffb068",
    fumaroleRgb: "242, 188, 166",
    frameRock: "#181317",
    frameHighlight: "#382b30",
    lampGlow: "rgba(255, 128, 72, 0.5)",
    sinterColor: "#756d72",
    sinterLight: "#b8cfd4",
  },
});

const GAME_STATES = Object.freeze({
  START: "START",
  PLAYING: "PLAYING",
  PAUSED: "PAUSED",
  WIN: "WIN",
  GAME_OVER: "GAME_OVER",
});

/* -------------------------------------------------------------------------
   2. LEVEL_DATA — Exactly 2 Data-Driven Playable Levels
   Each level object defines:
     - id, name, subtitle
     - spawn: { x, y }
     - timing: { needleSpeed, sweetWidth, outerWidth }
     - platforms: Array<{ x, y, w, h, isFloor? }>
     - geysers: Array<{ x, y, w, h, boost, steamHeight }>
     - hazards: Array<{ x, y, w, h, jetHeight, offTime, warnTime, activeTime, phase }>
     - machines: Array<{ id, label, step, color, x, y, pinIds, isTutorial?, timing? }>
     - pins: Array<{ id, x, y }>
   ------------------------------------------------------------------------- */
const LEVEL_DATA = Object.freeze([
  {
    id: 1,
    name: "Intake Valve",
    subtitle: "Activate SOL-T1 → SOL-A1 → SOL-A2 in sequence to seal the valve.",
    enforceSequence: true,
    spawn: { x: 64, y: CONFIG.FLOOR_Y - CONFIG.PLAYER.HEIGHT },
    timing: {
      needleSpeed: 0.72, // Cycles across bar per second
      sweetWidth: 0.18,  // Fraction of full bar (0..1)
      outerWidth: 0.38,  // Fraction of full bar (0..1)
    },
    platforms: [
      { x: 24, y: CONFIG.FLOOR_Y, w: 1232, h: 36, isFloor: true },
      { x: 200, y: 490, w: 200, h: 24 },
      { x: 470, y: 400, w: 230, h: 24 },
      { x: 810, y: 490, w: 220, h: 24 },
      { x: 910, y: 330, w: 230, h: 24 },
      { x: 560, y: 240, w: 210, h: 24 },
    ],
    geysers: [
      { x: 1158, y: CONFIG.FLOOR_Y - 16, w: 72, h: 16, boost: -940, steamHeight: 260 },
    ],
    hazards: [
      {
        x: 540,
        y: CONFIG.FLOOR_Y - 16,
        w: 68,
        h: 16,
        jetHeight: 92,
        offTime: 2.3,
        warnTime: 1.2,
        activeTime: 1.3,
        phase: 0.2,
      },
      {
        x: 720,
        y: CONFIG.FLOOR_Y - 16,
        w: 68,
        h: 16,
        jetHeight: 92,
        offTime: 2.3,
        warnTime: 1.2,
        activeTime: 1.3,
        phase: 2.2,
      },
      {
        x: 845,
        y: CONFIG.FLOOR_Y - 16,
        w: 68,
        h: 16,
        jetHeight: 190,
        offTime: 2.5,
        warnTime: 1.25,
        activeTime: 1.4,
        phase: 0.9,
        blocksRoute: true,
      },
    ],
    safeZones: [
      { id: "SAFE-A1", x: 792, y: CONFIG.FLOOR_Y, w: 48, label: "WAIT" },
    ],
    bleedStations: [
      { id: "BLEED-1", x: 375, y: CONFIG.FLOOR_Y },
    ],
    machines: [
      {
        id: "SOL-T1",
        label: "Tutorial Coil",
        step: 1,
        color: "#5ce1ff", // Channel A — Cyan
        x: 152,
        y: CONFIG.FLOOR_Y,
        pinIds: ["PIN-A1"],
        isTutorial: true,
        timing: {
          needleSpeed: 0.56,
          sweetWidth: 0.26,
          outerWidth: 0.50,
          phase: 0.12,
          beats: [
            { center: 0.5, sweetWidth: 0.26, outerWidth: 0.50, speed: 0.56 },
          ],
        },
      },
      {
        id: "SOL-A1",
        label: "Intake Coil",
        step: 2,
        color: "#f6b756", // Channel B — Amber Gold
        x: 512,
        y: 400,
        pinIds: ["PIN-A2"],
        timing: {
          needleSpeed: 0.68,
          sweetWidth: 0.20,
          outerWidth: 0.42,
          phase: 0.42,
          beats: [
            { center: 0.5, sweetWidth: 0.20, outerWidth: 0.42, speed: 0.68 },
          ],
        },
      },
      {
        id: "SOL-A2",
        label: "Upper Valve",
        step: 3,
        color: "#c084fc", // Channel C — Violet
        x: 948,
        y: 330,
        pinIds: ["PIN-A3"],
        timing: {
          needleSpeed: 0.72,
          sweetWidth: 0.18,
          outerWidth: 0.38,
          phase: 0.72,
          beats: [
            { center: 0.5, sweetWidth: 0.18, outerWidth: 0.38, speed: 0.72 },
            { center: 0.36, sweetWidth: 0.16, outerWidth: 0.36, speed: 0.84 },
          ],
        },
      },
    ],
    pins: [
      { id: "PIN-A1", x: 300, y: 446 },
      { id: "PIN-A2", x: 618, y: 356 },
      { id: "PIN-A3", x: 1068, y: 286 },
    ],
    sequencePuzzles: [
      {
        id: "VAULT-A",
        name: "Intake Tandem Lock",
        machineIds: ["SOL-A1", "SOL-A2"],
        instruction: "After SOL-T1, lock SOL-A1 → SOL-A2 in order",
        rewardRelief: -8,
      },
    ],
  },
  {
    id: 2,
    name: "Core Manifold",
    subtitle: "Expanded Caldera — Seal 5 Solenoids & collect 3 Relief Valves.",
    worldWidth: 1920,
    enforceSequence: true,
    briefing: [
      "Seal 5 Solenoids in order: ① → ② → ③ → ④ → ⑤",
      "Collect 3 glowing Relief Valves to vent extra PSI",
      "Ride Geysers east & follow edge arrows if off-screen",
    ],
    spawn: { x: 74, y: CONFIG.FLOOR_Y - CONFIG.PLAYER.HEIGHT },
    timing: {
      needleSpeed: 0.96,
      sweetWidth: 0.14,
      outerWidth: 0.31,
    },
    platforms: [
      { x: 24, y: CONFIG.FLOOR_Y, w: 1872, h: 36, isFloor: true },
      { x: 120, y: 475, w: 150, h: 24 },
      { x: 80, y: 285, w: 195, h: 24 },
      { x: 430, y: 390, w: 220, h: 24 },
      { x: 575, y: 220, w: 215, h: 24 },
      { x: 820, y: 420, w: 195, h: 24 },
      { x: 1090, y: 315, w: 200, h: 24 },
      { x: 1170, y: 465, w: 115, h: 24 },
      { x: 1365, y: 390, w: 215, h: 24 },
      { x: 1665, y: 255, w: 210, h: 24 },
    ],
    geysers: [
      { x: 292, y: CONFIG.FLOOR_Y - 16, w: 68, h: 16, boost: -980, steamHeight: 295 },
      { x: 475, y: 390 - 16, w: 68, h: 16, boost: -840, steamHeight: 190 },
      { x: 1294, y: CONFIG.FLOOR_Y - 16, w: 68, h: 16, boost: -980, steamHeight: 290 },
      { x: 1586, y: CONFIG.FLOOR_Y - 16, w: 68, h: 16, boost: -1020, steamHeight: 335 },
    ],
    hazards: [
      {
        x: 400,
        y: CONFIG.FLOOR_Y - 16,
        w: 72,
        h: 16,
        jetHeight: 102,
        offTime: 1.7,
        warnTime: 1.15,
        activeTime: 1.4,
        phase: 0.0,
      },
      {
        x: 690,
        y: CONFIG.FLOOR_Y - 16,
        w: 72,
        h: 16,
        jetHeight: 102,
        offTime: 1.7,
        warnTime: 1.15,
        activeTime: 1.4,
        phase: 1.4,
      },
      {
        x: 910,
        y: CONFIG.FLOOR_Y - 16,
        w: 72,
        h: 16,
        jetHeight: 102,
        offTime: 1.7,
        warnTime: 1.15,
        activeTime: 1.4,
        phase: 2.5,
      },
      {
        x: 880,
        y: 420 - 16,
        w: 56,
        h: 16,
        jetHeight: 82,
        offTime: 1.9,
        warnTime: 1.15,
        activeTime: 1.25,
        phase: 0.9,
      },
      {
        x: 1455,
        y: CONFIG.FLOOR_Y - 16,
        w: 72,
        h: 16,
        jetHeight: 106,
        offTime: 1.6,
        warnTime: 1.15,
        activeTime: 1.4,
        phase: 0.6,
      },
      {
        x: 1730,
        y: CONFIG.FLOOR_Y - 16,
        w: 72,
        h: 16,
        jetHeight: 106,
        offTime: 1.6,
        warnTime: 1.15,
        activeTime: 1.4,
        phase: 2.0,
      },
      {
        x: 1090,
        y: CONFIG.FLOOR_Y - 16,
        w: 72,
        h: 16,
        jetHeight: 205,
        offTime: 2.3,
        warnTime: 1.2,
        activeTime: 1.55,
        phase: 1.1,
        blocksRoute: true,
      },
    ],
    safeZones: [
      { id: "SAFE-B1", x: 1030, y: CONFIG.FLOOR_Y, w: 54, label: "WAIT" },
      { id: "SAFE-B2", x: 1168, y: CONFIG.FLOOR_Y, w: 46, label: "WAIT" },
    ],
    reliefValves: [
      { id: "VALVE-1", x: 195, y: 434 },
      { id: "VALVE-2", x: 1190, y: 274 },
      { id: "VALVE-3", x: 1392, y: CONFIG.FLOOR_Y - 44 },
    ],
    bleedStations: [
      { id: "BLEED-2", x: 812, y: CONFIG.FLOOR_Y },
      { id: "BLEED-3", x: 1218, y: CONFIG.FLOOR_Y },
    ],
    machines: [
      {
        id: "SOL-B1",
        label: "West Coil",
        step: 1,
        color: "#5ce1ff", // Channel A — Cyan
        x: 130,
        y: 285,
        pinIds: ["PIN-B1"],
        timing: {
          needleSpeed: 0.78,
          sweetWidth: 0.17,
          outerWidth: 0.36,
          phase: 0.1,
          beats: [
            { center: 0.5, sweetWidth: 0.17, outerWidth: 0.36, speed: 0.78 },
            { center: 0.62, sweetWidth: 0.16, outerWidth: 0.34, speed: 0.86 },
          ],
        },
      },
      {
        id: "SOL-B2",
        label: "Apex Coil",
        step: 2,
        color: "#f6b756", // Channel B — Amber Gold
        x: 618,
        y: 220,
        pinIds: ["PIN-B2"],
        timing: {
          needleSpeed: 0.88,
          sweetWidth: 0.15,
          outerWidth: 0.33,
          phase: 0.5,
          beats: [
            { center: 0.38, sweetWidth: 0.15, outerWidth: 0.33, speed: 0.88 },
            { center: 0.64, sweetWidth: 0.15, outerWidth: 0.32, speed: 0.96 },
          ],
        },
      },
      {
        id: "SOL-B3",
        label: "Bridge Coil",
        step: 3,
        color: "#c084fc", // Channel C — Violet
        x: 1035,
        y: CONFIG.FLOOR_Y,
        pinIds: ["PIN-B3"],
        timing: {
          needleSpeed: 0.90,
          sweetWidth: 0.15,
          outerWidth: 0.33,
          phase: 0.75,
          beats: [
            { center: 0.5, sweetWidth: 0.15, outerWidth: 0.33, speed: 0.90 },
            { center: 0.34, sweetWidth: 0.14, outerWidth: 0.31, speed: 0.98 },
          ],
        },
      },
      {
        id: "SOL-B4",
        label: "East Tower",
        step: 4,
        color: "#fb7185", // Channel D — Coral Rose
        x: 1412,
        y: 390,
        pinIds: ["PIN-B4"],
        timing: {
          needleSpeed: 0.94,
          sweetWidth: 0.14,
          outerWidth: 0.31,
          phase: 0.25,
          beats: [
            { center: 0.5, sweetWidth: 0.14, outerWidth: 0.31, speed: 0.94 },
            { center: 0.32, sweetWidth: 0.14, outerWidth: 0.30, speed: 1.02 },
            { center: 0.68, sweetWidth: 0.14, outerWidth: 0.30, speed: 1.06 },
          ],
        },
      },
      {
        id: "SOL-B5",
        label: "Summit Core",
        step: 5,
        color: "#38bdf8", // Channel E — Sky Blue
        x: 1715,
        y: 255,
        pinIds: ["PIN-B5"],
        timing: {
          needleSpeed: 0.92,
          sweetWidth: 0.15,
          outerWidth: 0.33,
          phase: 0.4,
          beats: [
            { center: 0.5, sweetWidth: 0.15, outerWidth: 0.33, speed: 0.92 },
            { center: 0.68, sweetWidth: 0.15, outerWidth: 0.32, speed: 0.98 },
            { center: 0.32, sweetWidth: 0.15, outerWidth: 0.32, speed: 1.04 },
          ],
        },
      },
    ],
    pins: [
      { id: "PIN-B1", x: 222, y: 241 },
      { id: "PIN-B2", x: 722, y: 176 },
      { id: "PIN-B3", x: 1128, y: CONFIG.FLOOR_Y - 44 },
      { id: "PIN-B4", x: 1510, y: 346 },
      { id: "PIN-B5", x: 1815, y: 211 },
    ],
    sequencePuzzles: [
      {
        id: "VAULT-B",
        name: "Core Triple Lock",
        machineIds: ["SOL-B3", "SOL-B4", "SOL-B5"],
        instruction: "Lock east trio in order: SOL-B3 → SOL-B4 → SOL-B5",
        rewardRelief: -10,
      },
    ],
  },
]);

/* -------------------------------------------------------------------------
   3. Math & AABB Collision Utilities
   ------------------------------------------------------------------------- */
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function distance(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

/**
 * Checks whether two axis-aligned rectangles overlap.
 * @param {{x:number, y:number, w:number, h:number}} a
 * @param {{x:number, y:number, w:number, h:number}} b
 */
function rectsOverlap(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

/**
 * Moves a value toward a target by at most maxDelta.
 */
function moveToward(current, target, maxDelta) {
  if (Math.abs(target - current) <= maxDelta) {
    return target;
  }
  return current + Math.sign(target - current) * maxDelta;
}

/**
 * Resolves entity motion along X and Y axes against solid platforms using
 * sub-stepping so fast falls or lag spikes can never tunnel through platforms.
 * Returns { justLanded, landingSpeed, hitCeiling, hitWall }.
 */
function moveAndCollide(entity, platforms, dt, worldWidth = CONFIG.WIDTH) {
  const wasGrounded = entity.onGround;
  const wallRight = worldWidth - CONFIG.WALL_LEFT;
  const maxMove = Math.max(Math.abs(entity.vx * dt), Math.abs(entity.vy * dt));
  const steps = Math.max(1, Math.ceil(maxMove / CONFIG.PLAYER.MAX_COLLISION_STEP));
  const stepDt = dt / steps;
  const eps = 0.001;

  let landedNow = false;
  let peakLandingSpeed = 0;
  let hitCeiling = false;
  let hitWall = false;

  for (let s = 0; s < steps; s += 1) {
    // 1. Horizontal axis pass
    entity.x += entity.vx * stepDt;
    for (const plat of platforms) {
      if (rectsOverlap(entity, plat)) {
        if (entity.vx > 0) {
          entity.x = plat.x - entity.w - eps;
          hitWall = true;
        } else if (entity.vx < 0) {
          entity.x = plat.x + plat.w + eps;
          hitWall = true;
        }
        entity.vx = 0;
      }
    }

    // Clamp cleanly inside left/right chamber boundaries
    if (entity.x < CONFIG.WALL_LEFT) {
      entity.x = CONFIG.WALL_LEFT;
      entity.vx = 0;
      hitWall = true;
    } else if (entity.x + entity.w > wallRight) {
      entity.x = wallRight - entity.w;
      entity.vx = 0;
      hitWall = true;
    }

    // 2. Vertical axis pass
    const prevVy = entity.vy;
    let groundedThisStep = false;
    entity.y += entity.vy * stepDt;

    for (const plat of platforms) {
      if (rectsOverlap(entity, plat)) {
        if (entity.vy > 0) {
          entity.y = plat.y - entity.h;
          if (!wasGrounded && prevVy > peakLandingSpeed) {
            peakLandingSpeed = prevVy;
          }
          entity.vy = 0;
          groundedThisStep = true;
          landedNow = true;
        } else if (entity.vy < 0) {
          entity.y = plat.y + plat.h + eps;
          entity.vy = 0;
          hitCeiling = true;
        }
      }
    }

    // Clamp cleanly against chamber ceiling and safety floor
    if (entity.y < CONFIG.CEILING_Y) {
      entity.y = CONFIG.CEILING_Y;
      if (entity.vy < 0) {
        entity.vy = 0;
      }
      hitCeiling = true;
    } else if (entity.y + entity.h >= CONFIG.FLOOR_Y) {
      entity.y = CONFIG.FLOOR_Y - entity.h;
      if (entity.vy > 0) {
        if (!wasGrounded && prevVy > peakLandingSpeed) {
          peakLandingSpeed = prevVy;
        }
        entity.vy = 0;
      }
      groundedThisStep = true;
      landedNow = true;
    }

    entity.onGround = groundedThisStep;
  }

  // Final resting-contact probe prevents onGround flickering false on substeps
  if (!entity.onGround && entity.vy >= 0) {
    const feetY = entity.y + entity.h;
    if (Math.abs(feetY - CONFIG.FLOOR_Y) <= 0.5) {
      entity.onGround = true;
    } else {
      for (const plat of platforms) {
        const horizOverlap = entity.x + entity.w > plat.x + eps && entity.x < plat.x + plat.w - eps;
        if (horizOverlap && Math.abs(feetY - plat.y) <= 0.5) {
          entity.onGround = true;
          break;
        }
      }
    }
  }

  return {
    justLanded: !wasGrounded && (landedNow || entity.onGround),
    landingSpeed: peakLandingSpeed,
    hitCeiling,
    hitWall,
  };
}

/**
 * Safety check that nudges an entity cleanly above any platform it overlaps
 * (for example, on spawn or after a forced reset).
 */
function ensureUnstuck(entity, platforms, worldWidth = CONFIG.WIDTH) {
  const wallRight = worldWidth - CONFIG.WALL_LEFT;
  for (const plat of platforms) {
    if (rectsOverlap(entity, plat)) {
      entity.y = Math.max(CONFIG.CEILING_Y, plat.y - entity.h);
      entity.vy = 0;
      entity.onGround = true;
    }
  }
  entity.x = clamp(entity.x, CONFIG.WALL_LEFT, wallRight - entity.w);
  entity.y = clamp(entity.y, CONFIG.CEILING_Y, CONFIG.FLOOR_Y - entity.h);
}

/* -------------------------------------------------------------------------
   4. StateManager — Clean Finite State Machine
   ------------------------------------------------------------------------- */
class StateManager {
  constructor(initialState, onChange) {
    this.allowed = new Set(Object.values(GAME_STATES));
    this.current = initialState;
    this.previous = null;
    this.onChange = onChange;
  }

  setState(nextState) {
    if (!this.allowed.has(nextState)) {
      throw new Error(`Invalid game state: ${nextState}`);
    }
    if (this.current === nextState) {
      return;
    }
    this.previous = this.current;
    this.current = nextState;
    if (typeof this.onChange === "function") {
      this.onChange(this.current, this.previous);
    }
  }

  is(state) {
    return this.current === state;
  }
}

/* -------------------------------------------------------------------------
   5. InputManager — Keyboard & Scaled Mouse Coordinates
   ------------------------------------------------------------------------- */
class InputManager {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.heldKeys = new Set();
    this.jumpBufferTimer = 0;
    this.jumpCutPending = false;
    this.lastHorizontalDir = 0; // Resolves simultaneous left+right smoothly

    this.mouse = {
      x: CONFIG.WIDTH / 2,
      y: CONFIG.HEIGHT / 2,
      inside: false,
      down: false,
    };

    this._onKeyDown = this.handleKeyDown.bind(this);
    this._onKeyUp = this.handleKeyUp.bind(this);
    this._onMouseMove = this.handleMouseMove.bind(this);
    this._onMouseDown = this.handleMouseDown.bind(this);
    this._onMouseUp = this.handleMouseUp.bind(this);
    this._onMouseLeave = this.handleMouseLeave.bind(this);
    this._onWindowBlur = this.clearHeldInputs.bind(this);

    window.addEventListener("keydown", this._onKeyDown, { passive: false });
    window.addEventListener("keyup", this._onKeyUp);
    window.addEventListener("blur", this._onWindowBlur);
    canvas.addEventListener("mousemove", this._onMouseMove);
    canvas.addEventListener("mousedown", this._onMouseDown);
    window.addEventListener("mouseup", this._onMouseUp);
    canvas.addEventListener("mouseleave", this._onMouseLeave);
  }

  /** Converts viewport CSS pixels into logical 1280x720 canvas coordinates. */
  updateMouseFromEvent(event) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    this.mouse.x = clamp((event.clientX - rect.left) * scaleX, 0, CONFIG.WIDTH);
    this.mouse.y = clamp((event.clientY - rect.top) * scaleY, 0, CONFIG.HEIGHT);
  }

  handleKeyDown(event) {
    const code = event.code;
    const preventKeys = new Set([
      "ArrowLeft",
      "ArrowRight",
      "ArrowUp",
      "ArrowDown",
      "Space",
    ]);
    if (preventKeys.has(code)) {
      event.preventDefault();
    }

    const isRepeat = event.repeat;
    this.heldKeys.add(code);

    if (isRepeat) {
      return;
    }

    if (code === "KeyA" || code === "ArrowLeft") {
      this.lastHorizontalDir = -1;
    } else if (code === "KeyD" || code === "ArrowRight") {
      this.lastHorizontalDir = 1;
    }

    if (code === "Space" || code === "KeyW" || code === "ArrowUp") {
      this.jumpBufferTimer = CONFIG.PLAYER.JUMP_BUFFER;
    }

    if (code === "KeyE" || code === "KeyF" || code === "ShiftLeft" || code === "ShiftRight") {
      this.callbacks.onPulseRequested("keyboard");
    } else if (code === "KeyP" || code === "Escape") {
      this.callbacks.onPauseToggle();
    } else if (code === "KeyM") {
      if (this.callbacks.onMuteToggle) {
        this.callbacks.onMuteToggle();
      }
    } else if (code === "KeyR") {
      this.callbacks.onRestartRequested();
    } else if (code === "Enter") {
      this.callbacks.onConfirmKey();
    }
  }

  handleKeyUp(event) {
    const code = event.code;
    this.heldKeys.delete(code);

    if (code === "Space" || code === "KeyW" || code === "ArrowUp") {
      if (!this.isJumpHeld()) {
        this.jumpCutPending = true;
      }
    }
  }

  handleMouseMove(event) {
    this.updateMouseFromEvent(event);
    this.mouse.inside = true;
  }

  handleMouseDown(event) {
    if (event.button !== 0) {
      return;
    }
    this.updateMouseFromEvent(event);
    this.mouse.down = true;
    this.mouse.inside = true;
    this.callbacks.onPulseRequested("mouse");
  }

  handleMouseUp(event) {
    if (event.button === 0) {
      this.mouse.down = false;
    }
  }

  handleMouseLeave() {
    this.mouse.inside = false;
  }

  getMoveAxis() {
    const left = this.heldKeys.has("KeyA") || this.heldKeys.has("ArrowLeft");
    const right = this.heldKeys.has("KeyD") || this.heldKeys.has("ArrowRight");
    if (left && right) {
      return this.lastHorizontalDir;
    }
    if (left) {
      return -1;
    }
    if (right) {
      return 1;
    }
    return 0;
  }

  isJumpHeld() {
    return (
      this.heldKeys.has("Space") ||
      this.heldKeys.has("KeyW") ||
      this.heldKeys.has("ArrowUp")
    );
  }

  consumeJumpCut() {
    if (this.jumpCutPending) {
      this.jumpCutPending = false;
      return true;
    }
    return false;
  }

  consumeJumpBuffer() {
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = 0;
      return true;
    }
    return false;
  }

  tick(dt) {
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }
  }

  clearHeldInputs() {
    this.heldKeys.clear();
    this.jumpBufferTimer = 0;
    this.jumpCutPending = false;
    this.lastHorizontalDir = 0;
    this.mouse.down = false;
  }
}

/* -------------------------------------------------------------------------
   6. Player Entity
   ------------------------------------------------------------------------- */
class Player {
  constructor() {
    this.w = CONFIG.PLAYER.WIDTH;
    this.h = CONFIG.PLAYER.HEIGHT;
    this.reset(80, CONFIG.FLOOR_Y - this.h);
  }

  reset(x, y) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.onGround = false;
    this.coyoteTimer = 0;
    this.facing = 1; // 1 = right, -1 = left
    this.integrity = CONFIG.PLAYER.MAX_INTEGRITY;
    this.invulnTimer = 0;
    this.geyserCooldown = 0;
    this.landSquash = 0;
    this.pulseGlow = 0;
    this.runCycle = 0;
    this.nearPin = false;
    this.fromGeyser = false;
  }

  get centerX() {
    return this.x + this.w / 2;
  }

  get centerY() {
    return this.y + this.h / 2;
  }

  applyDamage(amount, sourceCenterX) {
    if (this.invulnTimer > 0) {
      return false;
    }
    this.integrity = Math.max(0, this.integrity - amount);
    this.invulnTimer = CONFIG.PLAYER.INVULN_DURATION;
    const pushDir = this.centerX >= sourceCenterX ? 1 : -1;
    this.vx = pushDir * 240;
    this.vy = -340;
    this.onGround = false;
    this.fromGeyser = false;
    return true;
  }

  update(dt, input, platforms, particles, worldWidth = CONFIG.WIDTH) {
    // Update timers
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }
    if (this.geyserCooldown > 0) {
      this.geyserCooldown = Math.max(0, this.geyserCooldown - dt);
    }
    if (this.landSquash !== 0) {
      this.landSquash = moveToward(this.landSquash, 0, dt * 1.45);
    }
    if (this.pulseGlow > 0) {
      this.pulseGlow = Math.max(0, this.pulseGlow - dt * 2.8);
    }

    // Smooth horizontal movement with separate ground/air acceleration & friction
    const moveAxis = input.getMoveAxis();
    if (moveAxis !== 0) {
      // Subtle turnaround puff when sharply reversing on the ground
      if (this.onGround && Math.sign(this.vx) !== 0 && Math.sign(this.vx) !== moveAxis && Math.abs(this.vx) > 150 && particles) {
        particles.spawn({
          x: this.centerX,
          y: this.y + this.h - 2,
          vx: -moveAxis * (30 + Math.random() * 35),
          vy: -18 - Math.random() * 20,
          radius: 3 + Math.random() * 2,
          life: 0.28,
          color: "rgba(210, 224, 232, 0.55)",
          grow: 6,
        });
      }
      this.facing = moveAxis;
    }

    const targetVx = moveAxis * CONFIG.PLAYER.SPEED;
    const reversingOnGround = this.onGround && moveAxis !== 0 && Math.sign(this.vx) === -moveAxis;
    let accelRate;
    if (this.invulnTimer > 0.72) {
      // Brief knockback preservation right after hazard hit
      accelRate = 650;
    } else if (this.onGround) {
      accelRate =
        moveAxis !== 0
          ? CONFIG.PLAYER.GROUND_ACCEL * (reversingOnGround ? CONFIG.PLAYER.TURN_BOOST : 1)
          : CONFIG.PLAYER.GROUND_DECEL;
    } else {
      accelRate = moveAxis !== 0 ? CONFIG.PLAYER.AIR_ACCEL : CONFIG.PLAYER.AIR_DECEL;
    }
    this.vx = moveToward(this.vx, targetVx, accelRate * dt);

    // Coyote time lets jumps feel forgiving just after stepping off a ledge
    if (this.onGround) {
      this.coyoteTimer = CONFIG.PLAYER.COYOTE_TIME;
    } else if (this.coyoteTimer > 0) {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (this.coyoteTimer > 0 && input.consumeJumpBuffer()) {
      this.vy = CONFIG.PLAYER.JUMP_VELOCITY;
      this.onGround = false;
      this.coyoteTimer = 0;
      this.fromGeyser = false;
      this.landSquash = -0.17; // Stretch upward briefly
      this.justJumped = true;
      if (particles) {
        for (let i = 0; i < 5; i += 1) {
          particles.spawn({
            x: this.centerX + (Math.random() - 0.5) * 18,
            y: this.y + this.h - 1,
            vx: (Math.random() - 0.5) * 65,
            vy: -18 - Math.random() * 24,
            radius: 3 + Math.random() * 2.5,
            life: 0.3,
            color: "rgba(180, 232, 245, 0.55)",
            grow: 8,
          });
        }
      }
    }

    // Variable jump height: releasing jump early trims normal jump arc cleanly
    if (input.consumeJumpCut() && this.vy < -120 && !this.fromGeyser) {
      this.vy *= CONFIG.PLAYER.JUMP_CUT_MULTIPLIER;
    }

    // Gravity
    this.vy = Math.min(CONFIG.PLAYER.MAX_FALL_SPEED, this.vy + CONFIG.PLAYER.GRAVITY * dt);

    // Move and resolve platform collisions with sub-stepping
    const result = moveAndCollide(this, platforms, dt, worldWidth);
    if (result.justLanded) {
      this.fromGeyser = false;
      if (result.landingSpeed > 220) {
        this.landSquash = clamp((result.landingSpeed / 860) * 0.28, 0.12, 0.28);
        if (particles) {
          for (let i = 0; i < 6; i += 1) {
            particles.spawn({
              x: this.centerX + (Math.random() - 0.5) * 20,
              y: this.y + this.h - 1,
              vx: (i % 2 === 0 ? -1 : 1) * (28 + Math.random() * 48),
              vy: -12 - Math.random() * 18,
              radius: 2.5 + Math.random() * 2.5,
              life: 0.32,
              color: "rgba(195, 212, 222, 0.52)",
              grow: 7,
            });
          }
        }
      }
    }

    // Advance run cycle smoothly proportional to ground speed
    if (this.onGround && Math.abs(this.vx) > 20) {
      this.runCycle += (Math.abs(this.vx) / CONFIG.PLAYER.SPEED) * dt * 13;
    } else if (this.onGround) {
      this.runCycle = 0;
    }
  }

  draw(ctx) {
    // Flicker gently while invulnerable
    if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 16) % 2 === 0) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      this._drawBody(ctx);
      ctx.restore();
      return;
    }
    this._drawBody(ctx);
  }

  _drawBody(ctx) {
    const scaleY = 1 - this.landSquash;
    const scaleX = 1 + this.landSquash * 0.65;
    const footX = this.x + this.w / 2;
    const footY = this.y + this.h;
    const speedRatio = clamp(this.vx / CONFIG.PLAYER.SPEED, -1, 1);
    const lean = speedRatio * 0.085;
    const stride = this.onGround && Math.abs(this.vx) > 20 ? Math.sin(this.runCycle) : 0;
    const bob = this.onGround && Math.abs(this.vx) > 20 ? Math.abs(Math.cos(this.runCycle)) * 2.2 : 0;

    ctx.save();
    ctx.translate(footX, footY);

    // Grounded contact shadow (stays flat on floor/platform)
    if (this.onGround) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.34)";
      ctx.beginPath();
      ctx.ellipse(0, 0, this.w * 0.56, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.rotate(lean);
    ctx.scale(scaleX, scaleY);
    ctx.translate(0, -bob);

    // Animated boots / legs
    const leftBootY = this.onGround ? -8 - Math.max(0, stride) * 4 : this.vy < 0 ? -10 : -7;
    const rightBootY = this.onGround ? -8 - Math.max(0, -stride) * 4 : this.vy < 0 ? -6 : -9;
    const leftBootX = -12 + (this.onGround ? stride * 4 : -2);
    const rightBootX = 2 + (this.onGround ? -stride * 4 : 2);
    ctx.fillStyle = "#2b3945";
    ctx.strokeStyle = "#547084";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(leftBootX, leftBootY, 10, 8, 2);
    ctx.roundRect(rightBootX, rightBootY, 10, 8, 2);
    ctx.fill();
    ctx.stroke();

    // Backpack pressure tank on trailing side
    const tankX = this.facing >= 0 ? -this.w / 2 - 5 : this.w / 2 - 1;
    ctx.fillStyle = "#4b5f6e";
    ctx.strokeStyle = "#9eb3c2";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(tankX, -this.h + 15, 6, 20, 3);
    ctx.fill();
    ctx.stroke();

    // Main rig chassis
    ctx.fillStyle = "#c8863c";
    ctx.strokeStyle = "#f4c47d";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-this.w / 2, -this.h + 4, this.w, this.h - 10, 9);
    ctx.fill();
    ctx.stroke();

    // Top dome & brass cap
    ctx.fillStyle = "#324454";
    ctx.beginPath();
    ctx.roundRect(-13, -this.h, 26, 12, 5);
    ctx.fill();
    ctx.strokeStyle = "#f4c47d";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Solenoid interaction coil / antenna tip glows when near an unlocked pin
    ctx.strokeStyle = "#f4c47d";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -this.h);
    ctx.lineTo(0, -this.h - 7);
    ctx.stroke();
    ctx.fillStyle =
      this.pulseGlow > 0.1
        ? CONFIG.COLORS.emerald
        : this.nearPin
          ? CONFIG.COLORS.cyan
          : "#8f6537";
    ctx.beginPath();
    ctx.arc(0, -this.h - 8, this.nearPin ? 3.8 : 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Glowing visor facing movement direction
    const visorX = this.facing >= 0 ? -2 : -14;
    ctx.fillStyle = this.pulseGlow > 0.1 ? CONFIG.COLORS.emerald : CONFIG.COLORS.cyan;
    ctx.beginPath();
    ctx.roundRect(visorX, -this.h + 11, 16, 9, 4);
    ctx.fill();

    // Chest solenoid core indicator
    ctx.fillStyle = this.pulseGlow > 0.1 ? "#ffffff" : this.nearPin ? CONFIG.COLORS.emerald : "#5ce1ff";
    ctx.beginPath();
    ctx.arc(0, -18, 5.5 + this.pulseGlow * 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

/* -------------------------------------------------------------------------
   3b. Deterministic Environment Generator
   Precomputes mountain silhouettes, volcanic rocks, fumaroles, fissures,
   and drifting ambient motes once per level load so visuals never jitter.
   ------------------------------------------------------------------------- */
function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const EnvironmentBuilder = {
  build(levelDef) {
    const isLevel2 = levelDef.id === 2;
    const worldWidth = levelDef.worldWidth || CONFIG.WIDTH;
    const rng = createSeededRandom(levelDef.id * 9176 + 1337);
    const theme = ENVIRONMENT_THEMES[levelDef.id] || ENVIRONMENT_THEMES[1];

    // Mountain ridge helper: spans full worldWidth so scrolling reveals fresh peaks
    const makeRidge = (baseY, minHeight, maxHeight, segments, jaggedness) => {
      const points = [];
      for (let i = 0; i <= segments; i += 1) {
        const t = i / segments;
        const x = t * worldWidth;
        const wave =
          Math.sin(t * Math.PI * (2.2 + (isLevel2 ? 1.4 : 0)) + levelDef.id * 1.4) * 0.4 +
          Math.sin(t * Math.PI * (isLevel2 ? 8.2 : 5.6) + levelDef.id * 0.7) * 0.35 +
          (rng() - 0.5) * jaggedness;
        const height = clamp(
          minHeight + (maxHeight - minHeight) * (0.5 + wave * 0.65),
          minHeight * 0.65,
          maxHeight
        );
        points.push({ x, y: baseY - height });
      }
      return points;
    };

    const farMountains = makeRidge(CONFIG.FLOOR_Y, 175, 345, isLevel2 ? 32 : 22, 0.55);
    const midMountains = makeRidge(CONFIG.FLOOR_Y, 110, 245, isLevel2 ? 26 : 18, 0.65);
    const nearRidges = makeRidge(CONFIG.FLOOR_Y, 45, 130, isLevel2 ? 24 : 16, 0.75);

    // Distant iconic smoking volcano cone
    const volcano = {
      x: isLevel2 ? 640 : 860,
      baseY: CONFIG.FLOOR_Y - 110,
      peakY: isLevel2 ? 158 : 178,
      baseHalfW: isLevel2 ? 275 : 230,
      craterHalfW: isLevel2 ? 46 : 34,
    };

    // High drifting cloud / vapor ribbons
    const clouds = Array.from({ length: isLevel2 ? 9 : 6 }, (_, i) => ({
      x: i * 240 + rng() * 90,
      y: 96 + (i % 3) * 58 + rng() * 24,
      w: 170 + rng() * 140,
      h: 22 + rng() * 18,
      speed: 8 + rng() * 11,
    }));

    // Subtle volcanic boulders tucked low behind the floor line (non-blocking)
    const boulders = [];
    for (let x = 52; x < worldWidth - 60; x += 68 + rng() * 72) {
      const w = 36 + rng() * 54;
      const h = 14 + rng() * 26;
      const peakOffset = (rng() - 0.5) * w * 0.35;
      boulders.push({
        x,
        w,
        h,
        peakOffset,
        hasVein: rng() > 0.55,
      });
    }

    // Background fumaroles (far-ground ambient steam wisps, distinct from hazards)
    const fumaroles = isLevel2
      ? [
          { x: 210, scale: 0.9, phase: 0.4 },
          { x: 525, scale: 0.75, phase: 1.8 },
          { x: 805, scale: 1.0, phase: 3.1 },
          { x: 1140, scale: 0.85, phase: 4.5 },
          { x: 1470, scale: 0.95, phase: 2.2 },
          { x: 1745, scale: 0.85, phase: 5.0 },
        ]
      : [
          { x: 165, scale: 0.85, phase: 0.5 },
          { x: 455, scale: 0.95, phase: 2.0 },
          { x: 880, scale: 0.9, phase: 3.7 },
        ];

    // Subterranean magma cracks spanning beneath FLOOR_Y across full worldWidth
    const crackCount = isLevel2 ? 18 : 9;
    const cracks = [];
    for (let i = 0; i < crackCount; i += 1) {
      const startX = 60 + i * ((worldWidth - 120) / crackCount) + (rng() - 0.5) * 48;
      const segs = [{ x: startX, y: CONFIG.FLOOR_Y + 6 }];
      let cx = startX;
      let cy = CONFIG.FLOOR_Y + 6;
      const count = 3 + Math.floor(rng() * 3);
      for (let s = 0; s < count; s += 1) {
        cx += (rng() - 0.5) * 44;
        cy += 22 + rng() * 28;
        segs.push({ x: cx, y: Math.min(CONFIG.HEIGHT - 6, cy) });
      }
      cracks.push({
        segs,
        phase: rng() * Math.PI * 2,
        width: 1.5 + rng() * 1.8,
      });
    }

    // Basalt column segments framing left and right edges (never inside play area)
    const buildSideColumns = (isRight) => {
      const cols = [];
      let y = 0;
      while (y < CONFIG.HEIGHT) {
        const segH = 44 + rng() * 52;
        const depth = 16 + rng() * 8;
        cols.push({ y, h: segH, depth, shade: rng() });
        y += segH;
      }
      return { isRight, cols };
    };

    // Precompute jagged volcanic stone undersides for each elevated platform
    const platformRocks = levelDef.platforms.map((p) => {
      if (p.isFloor) {
        return null;
      }
      const underside = [];
      const steps = Math.max(4, Math.round(p.w / 34));
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const edgeFade = Math.sin(t * Math.PI); // Taper cleanly at left/right edges
        const depth = 10 + edgeFade * (18 + rng() * 20);
        underside.push({
          dx: t * p.w,
          dy: p.h + depth,
        });
      }
      return {
        underside,
        veinX: p.w * (0.25 + rng() * 0.5),
        veinDrop: 16 + rng() * 12,
      };
    });

    // Subtle floating atmospheric dust / ember motes spanning worldWidth
    const motes = Array.from({ length: isLevel2 ? 42 : 28 }, () => ({
      x: CONFIG.WALL_LEFT + rng() * (worldWidth - CONFIG.WALL_LEFT * 2),
      y: CONFIG.CEILING_Y + rng() * (CONFIG.FLOOR_Y - CONFIG.CEILING_Y),
      vx: (rng() - 0.35) * 14,
      vy: -10 - rng() * 20,
      radius: 1.2 + rng() * 2.2,
      alpha: 0.16 + rng() * 0.28,
      phase: rng() * Math.PI * 2,
    }));

    return {
      worldWidth,
      theme,
      farMountains,
      midMountains,
      nearRidges,
      volcano,
      clouds,
      boulders,
      fumaroles,
      cracks,
      leftColumns: buildSideColumns(false),
      rightColumns: buildSideColumns(true),
      platformRocks,
      motes,
    };
  },
};

/* -------------------------------------------------------------------------
   7. LevelRuntime — Instantiates Active Entities from LEVEL_DATA
   ------------------------------------------------------------------------- */
class LevelRuntime {
  constructor(levelDef) {
    this.def = levelDef;
    this.worldWidth = levelDef.worldWidth || CONFIG.WIDTH;
    this.environment = EnvironmentBuilder.build(levelDef);
    this.platforms = levelDef.platforms.map((p) => ({ ...p }));
    this.reliefValves = (levelDef.reliefValves || []).map((v) => ({
      ...v,
      radius: 18,
      collected: false,
      bobPhase: Math.random() * Math.PI * 2,
    }));
    this.bleedStations = (levelDef.bleedStations || []).map((b) => ({
      ...b,
      cooldown: 0,
      maxCooldown: CONFIG.PRESSURE.BLEED_COOLDOWN,
      ventFlash: 0,
    }));
    this.briefingTimer = Array.isArray(levelDef.briefing) && levelDef.briefing.length > 0 ? 11.0 : 0;
    this.geysers = levelDef.geysers.map((g) => ({
      ...g,
      activeFlash: 0,
      steamTimer: Math.random() * 0.15,
    }));
    this.hazards = levelDef.hazards.map((h) => ({
      ...h,
      clock: h.phase || 0,
      state: "off", // "off" | "warn" | "active"
    }));
    this.safeZones = (levelDef.safeZones || []).map((sz) => ({ ...sz }));
    this.pins = levelDef.pins.map((pin) => ({
      ...pin,
      radius: 22,
      progress: 0, // 0..100
      locked: false,
      lockFlash: 0,
      boltSlide: 0, // Animated magnetic bolt closure 0..1
      pulsePhase: Math.random() * Math.PI * 2,
      machineId: null,
    }));

    // Build interactive solenoid machines and link them to their magnetic pins
    const pinById = new Map(this.pins.map((pin) => [pin.id, pin]));
    this.enforceSequence = Boolean(levelDef.enforceSequence);
    this.machines = (levelDef.machines || []).map((m, idx) => {
      const rawTiming = m.timing || levelDef.timing;
      const step = m.step !== undefined ? m.step : idx + 1;
      const color = m.color || CONFIG.COLORS.cyan;
      const beats = Array.isArray(rawTiming.beats) && rawTiming.beats.length > 0
        ? rawTiming.beats.map((b) => ({
            center: b.center !== undefined ? b.center : 0.5,
            sweetWidth: b.sweetWidth !== undefined ? b.sweetWidth : rawTiming.sweetWidth,
            outerWidth: b.outerWidth !== undefined ? b.outerWidth : rawTiming.outerWidth,
            speed: b.speed !== undefined ? b.speed : rawTiming.needleSpeed,
          }))
        : [
            {
              center: 0.5,
              sweetWidth: rawTiming.sweetWidth,
              outerWidth: rawTiming.outerWidth,
              speed: rawTiming.needleSpeed,
            },
          ];
      const timing = {
        ...rawTiming,
        beats,
        needleSpeed: beats[0].speed,
        sweetWidth: beats[0].sweetWidth,
        outerWidth: beats[0].outerWidth,
        center: beats[0].center,
      };
      for (const pinId of m.pinIds) {
        const pin = pinById.get(pinId);
        if (pin) {
          pin.machineId = m.id;
          pin.step = step;
          pin.channelColor = color;
        }
      }
      return {
        ...m,
        step,
        color,
        w: 58,
        h: 62,
        coilY: m.y - 48, // Center of top coil / rhythm dome
        timing,
        beats,
        beatIndex: 0,
        totalBeats: beats.length,
        beatScore: 0,       // Continuous progress across all beats (0..totalBeats)
        beatFlash: 0,       // Glow pulse when needle enters green window
        wasInSweet: false,
        needlePos: timing.phase !== undefined ? clamp(timing.phase, 0, 1) : 0.15,
        needleDir: 1,
        activationFlash: 0,
        missFlash: 0,
        complete: false,
        pulsePhase: Math.random() * Math.PI * 2,
      };
    });
    this.machines.sort((a, b) => a.step - b.step);

    // Build advanced multi-solenoid pin lock sequence puzzles
    this.sequencePuzzles = (levelDef.sequencePuzzles || []).map((p) => {
      p.machineIds.forEach((mId, keyIdx) => {
        const machine = this.machines.find((m) => m.id === mId);
        if (machine) {
          machine.puzzleId = p.id;
          machine.puzzleKeyIndex = keyIdx + 1;
          machine.puzzleTotalKeys = p.machineIds.length;
          for (const pinId of machine.pinIds) {
            const pin = pinById.get(pinId);
            if (pin) {
              pin.puzzleId = p.id;
              pin.puzzleKeyIndex = keyIdx + 1;
              pin.puzzleTotalKeys = p.machineIds.length;
            }
          }
        }
      });
      return {
        ...p,
        solved: false,
        correctFlash: 0,
        errorFlash: 0,
        feedbackTimer: 0,
        lastFeedback: "",
      };
    });

    // Traveling glowing pulse packets sent from a solenoid machine to its linked pin(s)
    this.cablePulses = [];

    // Tutorial state (active only when a level contains an isTutorial machine)
    this.tutorial = {
      active: this.machines.some((m) => m.isTutorial),
      step: "approach", // "approach" | "timing" | "done"
      reachedMachine: false,
      hadMiss: false,
      doneTimer: 0,
      completed: false,
    };
  }

  get totalPins() {
    return this.pins.length;
  }

  get lockedPinsCount() {
    return this.pins.reduce((sum, pin) => sum + (pin.locked ? 1 : 0), 0);
  }

  get totalValves() {
    return this.reliefValves.length;
  }

  get collectedValvesCount() {
    return this.reliefValves.reduce((sum, v) => sum + (v.collected ? 1 : 0), 0);
  }

  allValvesCollected() {
    return this.collectedValvesCount >= this.totalValves;
  }

  allObjectivesComplete(pressureSystem = null) {
    const pressureOk = !pressureSystem || pressureSystem.getZone() !== "CRITICAL";
    return this.allPinsLocked() && this.allValvesCollected() && pressureOk;
  }

  allPinsLocked() {
    return this.lockedPinsCount >= this.totalPins;
  }

  getPinById(pinId) {
    return this.pins.find((pin) => pin.id === pinId) || null;
  }

  getLinkedPins(machine) {
    return machine.pinIds
      .map((id) => this.getPinById(id))
      .filter((pin) => pin !== null);
  }

  isMachineComplete(machine) {
    const linked = this.getLinkedPins(machine);
    return linked.length > 0 && linked.every((pin) => pin.locked);
  }

  getMachineById(machineId) {
    return this.machines.find((m) => m.id === machineId) || null;
  }

  /** Returns the next solenoid machine required in sequence order (or null when all sealed). */
  getNextSequenceMachine() {
    return this.machines.find((m) => !this.isMachineComplete(m)) || null;
  }

  /** Returns live progress for a multi-solenoid pin lock sequence puzzle. */
  getPuzzleProgress(puzzle) {
    const machines = puzzle.machineIds
      .map((id) => this.getMachineById(id))
      .filter((m) => m !== null);
    let completed = 0;
    let nextRequired = null;
    for (const m of machines) {
      if (this.isMachineComplete(m)) {
        completed += 1;
      } else if (!nextRequired) {
        nextRequired = m;
      }
    }
    return {
      completed,
      total: machines.length,
      solved: machines.length > 0 && completed >= machines.length,
      nextRequired,
      machines,
    };
  }

  getActiveSequencePuzzle() {
    if (!this.sequencePuzzles || this.sequencePuzzles.length === 0) {
      return null;
    }
    return this.sequencePuzzles.find((p) => !p.solved) || this.sequencePuzzles[this.sequencePuzzles.length - 1];
  }

  /** Records immediate feedback for correct or wrong-order puzzle actions. */
  recordPuzzleFeedback(machine, isCorrect, message) {
    if (!machine || !machine.puzzleId) {
      return null;
    }
    const puzzle = this.sequencePuzzles.find((p) => p.id === machine.puzzleId);
    if (!puzzle) {
      return null;
    }
    if (isCorrect) {
      puzzle.correctFlash = 1.0;
      const prog = this.getPuzzleProgress(puzzle);
      puzzle.solved = prog.solved;
      puzzle.lastFeedback = message || (prog.solved ? "VAULT SEALED!" : `KEY ${prog.completed}/${prog.total} ENGAGED!`);
      puzzle.feedbackTimer = prog.solved ? 3.2 : 2.2;
    } else {
      puzzle.errorFlash = 1.0;
      puzzle.lastFeedback = message || "WRONG ORDER!";
      puzzle.feedbackTimer = 2.4;
    }
    return puzzle;
  }

  isMachineUnlockedInSequence(machine) {
    if (!this.enforceSequence || !machine) {
      return true;
    }
    const next = this.getNextSequenceMachine();
    return !next || next.id === machine.id;
  }

  /** Returns a clear human-readable activation status for a solenoid machine. */
  getMachineStatus(machine) {
    if (this.isMachineComplete(machine)) {
      return "SEALED";
    }
    if (!this.isMachineUnlockedInSequence(machine)) {
      return "STANDBY";
    }
    const linked = this.getLinkedPins(machine);
    if (linked.some((pin) => pin.progress > 0 && !pin.locked)) {
      return "CHARGING";
    }
    return "NEXT";
  }

  /** Returns the currently active beat configuration for a solenoid machine. */
  getActiveBeat(machine) {
    if (!machine || !machine.beats || machine.beats.length === 0) {
      return {
        center: 0.5,
        sweetWidth: 0.18,
        outerWidth: 0.38,
        speed: 0.72,
      };
    }
    const idx = clamp(machine.beatIndex || 0, 0, machine.beats.length - 1);
    return machine.beats[idx];
  }

  /** Evaluates timing quality with a small forgiving edge cushion (GRACE_TOLERANCE). */
  getMachineTimingQuality(machine) {
    const beat = this.getActiveBeat(machine);
    const grace = CONFIG.PULSE.GRACE_TOLERANCE;
    const distFromCenter = Math.abs(machine.needlePos - beat.center);
    if (distFromCenter <= beat.sweetWidth / 2 + grace) {
      return "sweet";
    }
    if (distFromCenter <= beat.outerWidth / 2 + grace) {
      return "outer";
    }
    return "miss";
  }

  /** Tells the player whether a missed press was EARLY or LATE relative to the beat window. */
  getMachineMissDirection(machine) {
    const beat = this.getActiveBeat(machine);
    const delta = machine.needlePos - beat.center;
    if (machine.needleDir > 0) {
      return delta < 0 ? "EARLY" : "LATE";
    }
    return delta > 0 ? "EARLY" : "LATE";
  }

  /**
   * Advances a machine's multi-beat sequence and returns the resulting progress state.
   * Sweet spot advances a full beat (1.0); outer band advances half a beat (0.5).
   */
  advanceMachineBeat(machine, quality) {
    const delta = quality === "sweet" ? 1.0 : 0.5;
    machine.beatScore = Math.min(machine.totalBeats, machine.beatScore + delta);
    const prevBeat = machine.beatIndex;
    machine.beatIndex = Math.min(machine.totalBeats - 1, Math.floor(machine.beatScore + 0.0001));

    // Sync active timing mirror for HUD/compatibility
    const activeBeat = this.getActiveBeat(machine);
    machine.timing.center = activeBeat.center;
    machine.timing.sweetWidth = activeBeat.sweetWidth;
    machine.timing.outerWidth = activeBeat.outerWidth;
    machine.timing.needleSpeed = activeBeat.speed;

    const percent = Math.min(100, Math.round((machine.beatScore / machine.totalBeats) * 100));
    const finished = machine.beatScore >= machine.totalBeats - 0.0001;
    const beatAdvanced = !finished && machine.beatIndex > prevBeat;
    return { percent, finished, beatAdvanced, beatNumber: machine.beatIndex + 1 };
  }

  /** Spawns a visible energy pulse packet traveling along the cable to a pin. */
  emitCablePulse(machine, pin, color, onArrive) {
    this.cablePulses.push({
      machine,
      pin,
      color,
      t: 0,
      duration: 0.28,
      onArrive,
    });
  }

  getHazardHitbox(hazard) {
    return {
      x: hazard.x + 8,
      y: hazard.y - hazard.jetHeight,
      w: hazard.w - 16,
      h: hazard.jetHeight + hazard.h,
    };
  }

  update(dt, particles, hazardSpeedMult = 1, needleSpeedMult = 1) {
    // Animate geyser pads
    for (const geyser of this.geysers) {
      if (geyser.activeFlash > 0) {
        geyser.activeFlash = Math.max(0, geyser.activeFlash - dt * 2.5);
      }
      geyser.steamTimer -= dt;
      if (geyser.steamTimer <= 0) {
        geyser.steamTimer = 0.085;
        particles.spawn({
          x: geyser.x + 12 + Math.random() * (geyser.w - 24),
          y: geyser.y,
          vx: (Math.random() - 0.5) * 26,
          vy: -135 - Math.random() * 80,
          radius: 4 + Math.random() * 4,
          life: 0.75 + Math.random() * 0.35,
          color: "rgba(130, 232, 255, 0.55)",
          grow: 10,
        });
      }
    }

    // Cycle hazard steam vents: off -> warn -> active (scales with pressure zone)
    for (const hazard of this.hazards) {
      const cycle = hazard.offTime + hazard.warnTime + hazard.activeTime;
      hazard.clock = (hazard.clock + dt * hazardSpeedMult) % cycle;

      if (hazard.clock < hazard.offTime) {
        hazard.state = "off";
        hazard.warnRemaining = 0;
        hazard.warnProgress = 0;
      } else if (hazard.clock < hazard.offTime + hazard.warnTime) {
        hazard.state = "warn";
        hazard.warnRemaining = Math.max(0, hazard.offTime + hazard.warnTime - hazard.clock);
        hazard.warnProgress = clamp(1 - hazard.warnRemaining / Math.max(0.01, hazard.warnTime), 0, 1);
        // Emit rising amber pre-eruption steam wisps so players spot vents charging up
        if (Math.random() < dt * (10 + hazard.warnProgress * 14)) {
          particles.spawn({
            x: hazard.x + 12 + Math.random() * (hazard.w - 24),
            y: hazard.y,
            vx: (Math.random() - 0.5) * 18,
            vy: -65 - hazard.warnProgress * 55,
            radius: 3.5 + Math.random() * 2.5,
            life: 0.38,
            color: "rgba(255, 195, 75, 0.68)",
            grow: 5,
          });
        }
      } else {
        hazard.state = "active";
        hazard.warnRemaining = 0;
        hazard.warnProgress = 1;
        if (Math.random() < dt * 28) {
          particles.spawn({
            x: hazard.x + 10 + Math.random() * (hazard.w - 20),
            y: hazard.y,
            vx: (Math.random() - 0.5) * 22,
            vy: -hazard.jetHeight * 2.6 - Math.random() * 60,
            radius: 5 + Math.random() * 4,
            life: 0.36,
            color: "rgba(255, 110, 68, 0.72)",
            grow: 8,
          });
        }
      }
    }

    // Update interactive solenoid machines & rhythmic pulse oscillators
    for (const m of this.machines) {
      m.pulsePhase += dt * 4.2;
      m.complete = this.isMachineComplete(m);
      if (m.activationFlash > 0) {
        m.activationFlash = Math.max(0, m.activationFlash - dt * 2.2);
      }
      if (m.missFlash > 0) {
        m.missFlash = Math.max(0, m.missFlash - dt * 2.4);
      }
      if (m.beatFlash > 0) {
        m.beatFlash = Math.max(0, m.beatFlash - dt * 2.8);
      }
      if (!m.complete) {
        const beat = this.getActiveBeat(m);
        m.needlePos += m.needleDir * beat.speed * needleSpeedMult * dt;
        if (m.needlePos >= 1) {
          m.needlePos = 1;
          m.needleDir = -1;
        } else if (m.needlePos <= 0) {
          m.needlePos = 0;
          m.needleDir = 1;
        }
        // Trigger a subtle visual beat pulse right as needle enters the sweet spot
        const inSweetNow =
          Math.abs(m.needlePos - beat.center) <= beat.sweetWidth / 2;
        if (inSweetNow && !m.wasInSweet) {
          m.beatFlash = 1;
        }
        m.wasInSweet = inSweetNow;
      } else {
        // Lock completed coil gently in center
        m.needlePos += (0.5 - m.needlePos) * Math.min(1, dt * 8);
        m.wasInSweet = false;
      }
    }

    // Advance traveling cable energy packets
    for (let i = this.cablePulses.length - 1; i >= 0; i -= 1) {
      const cp = this.cablePulses[i];
      cp.t += dt / cp.duration;
      if (cp.t >= 1) {
        this.cablePulses.splice(i, 1);
        if (typeof cp.onArrive === "function") {
          cp.onArrive();
        }
      }
    }

    // Advance tutorial completion banner countdown & sequence puzzle animations
    if (this.tutorial.completed && this.tutorial.doneTimer > 0) {
      this.tutorial.doneTimer = Math.max(0, this.tutorial.doneTimer - dt);
    }
    for (const puzzle of this.sequencePuzzles) {
      if (puzzle.correctFlash > 0) {
        puzzle.correctFlash = Math.max(0, puzzle.correctFlash - dt * 1.9);
      }
      if (puzzle.errorFlash > 0) {
        puzzle.errorFlash = Math.max(0, puzzle.errorFlash - dt * 2.1);
      }
      if (puzzle.feedbackTimer > 0) {
        puzzle.feedbackTimer = Math.max(0, puzzle.feedbackTimer - dt);
      }
    }

    // Animate collectible relief valves, bleed stations & briefing fade timer
    for (const v of this.reliefValves) {
      v.bobPhase += dt * 3.8;
    }
    for (const b of this.bleedStations) {
      if (b.cooldown > 0) {
        b.cooldown = Math.max(0, b.cooldown - dt);
      }
      if (b.ventFlash > 0) {
        b.ventFlash = Math.max(0, b.ventFlash - dt * 2.2);
      }
    }
    if (this.briefingTimer > 0) {
      this.briefingTimer = Math.max(0, this.briefingTimer - dt);
    }

    // Animate magnetic solenoid pins
    for (const pin of this.pins) {
      pin.pulsePhase += dt * 3.4;
      if (pin.lockFlash > 0) {
        pin.lockFlash = Math.max(0, pin.lockFlash - dt * 2.2);
      }
      const targetSlide = pin.progress / 100;
      pin.boltSlide += (targetSlide - pin.boltSlide) * Math.min(1, dt * 10);
    }
  }
}

/* -------------------------------------------------------------------------
   8. PressurePulseSystem — Timing Bar & Shockwaves
   ------------------------------------------------------------------------- */
class PressurePulseSystem {
  constructor() {
    this.waves = [];
    this.floatingTexts = [];
    this.reset({ needleSpeed: 0.72, sweetWidth: 0.18, outerWidth: 0.38 });
  }

  reset(timingConfig) {
    this.timing = timingConfig;
    this.needlePos = 0.08;
    this.needleDir = 1;
    this.cooldown = 0;
    this.lastResultLabel = "READY";
    this.lastResultColor = CONFIG.COLORS.cyan;
    this.feedbackTimer = 0;
    this.streak = 0;
    this.waves.length = 0;
    this.floatingTexts.length = 0;
  }

  update(dt) {
    // Oscillate the pressure needle smoothly between 0 and 1
    this.needlePos += this.needleDir * this.timing.needleSpeed * dt;
    if (this.needlePos >= 1) {
      this.needlePos = 1;
      this.needleDir = -1;
    } else if (this.needlePos <= 0) {
      this.needlePos = 0;
      this.needleDir = 1;
    }

    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - dt);
    }

    if (this.feedbackTimer > 0) {
      this.feedbackTimer = Math.max(0, this.feedbackTimer - dt);
      if (this.feedbackTimer === 0 && this.cooldown === 0) {
        this.lastResultLabel = "READY";
        this.lastResultColor = CONFIG.COLORS.cyan;
      }
    }

    // Update expanding shockwave rings
    for (let i = this.waves.length - 1; i >= 0; i -= 1) {
      const wave = this.waves[i];
      wave.age += dt;
      wave.radius += wave.speed * dt;
      if (wave.age >= wave.life) {
        this.waves.splice(i, 1);
      }
    }

    // Update world-space feedback callouts
    for (let i = this.floatingTexts.length - 1; i >= 0; i -= 1) {
      const item = this.floatingTexts[i];
      item.age += dt;
      item.y -= 42 * dt;
      if (item.age >= item.life) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  evaluateTiming() {
    const distFromCenter = Math.abs(this.needlePos - 0.5);
    if (distFromCenter <= this.timing.sweetWidth / 2) {
      return "sweet";
    }
    if (distFromCenter <= this.timing.outerWidth / 2) {
      return "outer";
    }
    return "miss";
  }

  addWave(x, y, maxRadius, color) {
    this.waves.push({
      x,
      y,
      radius: 14,
      speed: (maxRadius - 14) / 0.32,
      age: 0,
      life: 0.32,
      color,
    });
  }

  addText(x, y, text, color) {
    this.floatingTexts.push({
      x,
      y,
      text,
      color,
      age: 0,
      life: 0.95,
    });
  }
}

/* -------------------------------------------------------------------------
   8b. GeothermalPressureSystem — Central Boiler Pressure & Zone Alerts
   ------------------------------------------------------------------------- */
class GeothermalPressureSystem {
  constructor() {
    this.reset(CONFIG.PRESSURE.START_L1, CONFIG.PRESSURE.AMBIENT_RATE_L1);
  }

  reset(initialValue = CONFIG.PRESSURE.START_L1, ambientRate = CONFIG.PRESSURE.AMBIENT_RATE_L1) {
    this.value = clamp(initialValue, CONFIG.PRESSURE.MIN, CONFIG.PRESSURE.MAX);
    this.displayValue = this.value;
    this.baseAmbientRate = ambientRate;
    this.ambientRate = ambientRate;
    this.sealedCount = 0;
    this.criticalHoldTimer = 0; // Fair countdown at 100 PSI before emergency vent
    this.lastDelta = 0;
    this.lastReason = "NOMINAL";
    this.feedbackTimer = 0;
    this.flashTimer = 0;
    this.overpressureGrace = 0;
    this.overpressureCount = 0;
    this.criticalPulse = 0;
  }

  /** Permanently eases ambient pressure buildup as solenoids are sealed. */
  setSealedCount(count) {
    this.sealedCount = Math.max(0, count);
    const factor = Math.max(0.25, 1 - this.sealedCount * CONFIG.PRESSURE.SEAL_RATE_REDUCTION);
    this.ambientRate = this.baseAmbientRate * factor;
  }

  getHazardSpeedMult() {
    const zone = this.getZone();
    if (zone === "CRITICAL") {
      return CONFIG.PRESSURE.HAZARD_SPEED_CRIT;
    }
    if (zone === "WARNING") {
      return CONFIG.PRESSURE.HAZARD_SPEED_WARN;
    }
    return 1.0;
  }

  getNeedleSpeedMult() {
    const zone = this.getZone();
    if (zone === "CRITICAL") {
      return CONFIG.PRESSURE.NEEDLE_SPEED_CRIT;
    }
    if (zone === "WARNING") {
      return CONFIG.PRESSURE.NEEDLE_SPEED_WARN;
    }
    return 1.0;
  }

  getHoldProgress() {
    if (this.criticalHoldTimer <= 0) {
      return 0;
    }
    return clamp(this.criticalHoldTimer / CONFIG.PRESSURE.CRITICAL_HOLD_TIME, 0, 1);
  }

  getZone() {
    if (this.value >= CONFIG.PRESSURE.CRITICAL_AT) {
      return "CRITICAL";
    }
    if (this.value >= CONFIG.PRESSURE.WARNING_AT) {
      return "WARNING";
    }
    return "SAFE";
  }

  getZoneColor() {
    const zone = this.getZone();
    if (zone === "CRITICAL") {
      return CONFIG.COLORS.hazard;
    }
    if (zone === "WARNING") {
      return CONFIG.COLORS.hazardWarn;
    }
    return CONFIG.COLORS.emerald;
  }

  /** Adjusts pressure and records a clear cause label for the gauge feedback pill. */
  adjust(delta, reason) {
    const prev = this.value;
    this.value = clamp(this.value + delta, CONFIG.PRESSURE.MIN, CONFIG.PRESSURE.MAX);
    const actual = Math.round(this.value - prev);
    this.lastDelta = actual !== 0 ? actual : Math.round(delta);
    this.lastReason = reason || (delta < 0 ? "PRESSURE VENTED" : "PRESSURE RISE");
    this.feedbackTimer = 2.0;
    this.flashTimer = 0.65;

    // Venting below 100 PSI immediately cancels any emergency hold countdown
    if (this.value < CONFIG.PRESSURE.MAX) {
      this.criticalHoldTimer = 0;
    }

    return false; // Overpressure fires fairly via criticalHoldTimer countdown in update()
  }

  triggerOverpressureRelease() {
    this.overpressureCount += 1;
    this.value = CONFIG.PRESSURE.OVERPRESSURE_RESET;
    this.criticalHoldTimer = 0;
    this.lastDelta = CONFIG.PRESSURE.OVERPRESSURE_RESET - CONFIG.PRESSURE.MAX;
    this.lastReason = "OVERPRESSURE VENT!";
    this.feedbackTimer = 2.5;
    this.flashTimer = 1.0;
    this.overpressureGrace = CONFIG.PRESSURE.OVERPRESSURE_GRACE;
  }

  update(dt, isActive) {
    if (this.overpressureGrace > 0) {
      this.overpressureGrace = Math.max(0, this.overpressureGrace - dt);
    }
    if (this.feedbackTimer > 0) {
      this.feedbackTimer = Math.max(0, this.feedbackTimer - dt);
    }
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt * 1.8);
    }

    let overpressured = false;
    if (isActive && this.ambientRate > 0) {
      this.value = clamp(this.value + this.ambientRate * dt, CONFIG.PRESSURE.MIN, CONFIG.PRESSURE.MAX);
      if (this.value >= CONFIG.PRESSURE.MAX && this.overpressureGrace <= 0) {
        this.criticalHoldTimer += dt;
        if (this.criticalHoldTimer >= CONFIG.PRESSURE.CRITICAL_HOLD_TIME) {
          overpressured = true;
        }
      } else {
        this.criticalHoldTimer = Math.max(0, this.criticalHoldTimer - dt * 2.0);
      }
    }

    // Smooth needle spring interpolation
    this.displayValue += (this.value - this.displayValue) * Math.min(1, dt * 8.5);
    this.criticalPulse += dt * (this.getZone() === "CRITICAL" ? 8.5 : 4.2);

    return overpressured;
  }
}

/* -------------------------------------------------------------------------
   9. ParticleSystem — Lightweight Effects
   ------------------------------------------------------------------------- */
class ParticleSystem {
  constructor(maxCount = 260) {
    this.maxCount = maxCount;
    this.items = [];
  }

  clear() {
    this.items.length = 0;
  }

  spawn(config) {
    if (this.items.length >= this.maxCount) {
      this.items.shift();
    }
    this.items.push({
      x: config.x,
      y: config.y,
      vx: config.vx || 0,
      vy: config.vy || 0,
      radius: config.radius || 4,
      grow: config.grow || 0,
      life: config.life || 0.5,
      age: 0,
      color: config.color || "#ffffff",
    });
  }

  spawnBurst(x, y, count, color, speed = 170) {
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const mag = speed * (0.45 + Math.random() * 0.75);
      this.spawn({
        x,
        y,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag,
        radius: 3 + Math.random() * 3.5,
        life: 0.4 + Math.random() * 0.25,
        color,
      });
    }
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i -= 1) {
      const p = this.items[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.items.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.radius = Math.max(0.5, p.radius + p.grow * dt);
    }
  }

  draw(ctx) {
    for (const p of this.items) {
      const alpha = 1 - p.age / p.life;
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

/* -------------------------------------------------------------------------
   9b. SoundManager — Procedural Web Audio SFX (Optional & Zero External Files)
   ------------------------------------------------------------------------- */
class SoundManager {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.muted = this._loadMuted();
    this.cooldowns = new Map();
  }

  _loadMuted() {
    try {
      return typeof localStorage !== "undefined" && localStorage.getItem("gs_muted") === "1";
    } catch (_e) {
      return false;
    }
  }

  _saveMuted() {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem("gs_muted", this.muted ? "1" : "0");
      }
    } catch (_e) {
      // Ignore storage errors (private browsing, sandboxed iframes, etc.)
    }
  }

  unlock() {
    if (this.muted) {
      return null;
    }
    const AudioCtx = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
    if (!AudioCtx) {
      return null;
    }
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch (_e) {
        return null;
      }
    }
    if (this.ctx.state === "suspended" && typeof this.ctx.resume === "function") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    this._saveMuted();
    if (!this.muted) {
      this.unlock();
      this.playTone(580, 740, 0.09, "sine", 0.08);
    }
    return this.muted;
  }

  _canPlay(key, minGapMs) {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const prev = this.cooldowns.get(key) || 0;
    if (now - prev < minGapMs) {
      return false;
    }
    this.cooldowns.set(key, now);
    return true;
  }

  playTone(freqStart, freqEnd, duration, type = "sine", volume = 0.1, delay = 0) {
    const ctx = this.unlock();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  playNoise(duration, cutoff = 1100, volume = 0.08, delay = 0) {
    const ctx = this.unlock();
    if (!ctx) return;
    if (!this.noiseBuffer) {
      const length = Math.floor(ctx.sampleRate * 0.6);
      const buf = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(cutoff, t0);
    filter.Q.setValueAtTime(1.1, t0);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  playJump() { this.playTone(230, 410, 0.11, "triangle", 0.075); }
  playGeyser() { this.playNoise(0.28, 860, 0.09); this.playTone(200, 560, 0.22, "sine", 0.06); }
  playPerfect() { this.playTone(523, 523, 0.11, "triangle", 0.11, 0); this.playTone(784, 880, 0.16, "sine", 0.11, 0.07); }
  playGood() { this.playTone(440, 523, 0.13, "triangle", 0.09); }
  playPinLock() { this.playTone(392, 523, 0.1, "square", 0.055, 0); this.playTone(659, 659, 0.18, "triangle", 0.11, 0.06); }
  playVaultSolved() { this.playTone(523, 523, 0.14, "triangle", 0.1, 0); this.playTone(659, 659, 0.14, "triangle", 0.1, 0.09); this.playTone(1046, 1046, 0.28, "sine", 0.12, 0.18); }
  playValve() { this.playNoise(0.24, 1500, 0.065); this.playTone(587, 880, 0.18, "sine", 0.095); }
  playBleed() { this.playNoise(0.36, 1800, 0.09); this.playTone(420, 260, 0.18, "triangle", 0.06); }
  playMiss() { this.playTone(210, 125, 0.18, "sawtooth", 0.075); }
  playWrongOrder() { this.playTone(185, 145, 0.1, "square", 0.06, 0); this.playTone(150, 115, 0.14, "square", 0.06, 0.11); }
  playHazardWarn() { if (this._canPlay("hazWarn", 1900)) this.playNoise(0.22, 2200, 0.042); }
  playHazardHit() { this.playNoise(0.26, 700, 0.11); this.playTone(155, 72, 0.22, "sawtooth", 0.09); }
  playPressureWarn() { if (this._canPlay("psiWarn", 4200)) this.playTone(620, 620, 0.14, "sine", 0.065); }
  playPressureCritical() { if (this._canPlay("psiCrit", 2300)) { this.playTone(840, 840, 0.09, "triangle", 0.085, 0); this.playTone(840, 740, 0.11, "triangle", 0.08, 0.12); } }
  playOverpressure() { this.playNoise(0.45, 520, 0.13); this.playTone(165, 55, 0.35, "sawtooth", 0.1); }
  playWin() { [523, 659, 784, 1046].forEach((f, i) => this.playTone(f, f, 0.22, "triangle", 0.1, i * 0.1)); }
  playGameOver() { [330, 277, 220].forEach((f, i) => this.playTone(f, f * 0.96, 0.24, "sawtooth", 0.075, i * 0.13)); }
}

/* -------------------------------------------------------------------------
   9c. FeedbackSystem — Toasts, Screen Shake, Flashes & Hazard Proximity
   ------------------------------------------------------------------------- */
class FeedbackSystem {
  constructor() {
    this.reset();
  }

  reset() {
    this.toast = null; // { title, detail, color, age, life }
    this.shakeIntensity = 0;
    this.shakeTimer = 0;
    this.shakeDuration = 0.001;
    this.flashColor = "#ffffff";
    this.flashAlpha = 0;
    this.flashTimer = 0;
    this.flashDuration = 0.001;
    this.nearbyHazard = null; // { dir, distance, state }
  }

  showToast(title, detail = "", color = CONFIG.COLORS.cyan, life = 2.1) {
    this.toast = { title, detail, color, age: 0, life };
  }

  addShake(intensity = 5, duration = 0.18) {
    if (intensity >= this.shakeIntensity || this.shakeTimer <= 0) {
      this.shakeIntensity = intensity;
      this.shakeTimer = duration;
      this.shakeDuration = Math.max(0.001, duration);
    }
  }

  addFlash(color = CONFIG.COLORS.emerald, alpha = 0.16, duration = 0.22) {
    this.flashColor = color;
    this.flashAlpha = alpha;
    this.flashTimer = duration;
    this.flashDuration = Math.max(0.001, duration);
  }

  getShakeOffset() {
    if (this.shakeTimer <= 0) {
      return { x: 0, y: 0 };
    }
    const strength = this.shakeIntensity * (this.shakeTimer / this.shakeDuration);
    return {
      x: (Math.random() * 2 - 1) * strength,
      y: (Math.random() * 2 - 1) * strength,
    };
  }

  update(dt, player, level) {
    if (this.toast) {
      this.toast.age += dt;
      if (this.toast.age >= this.toast.life) {
        this.toast = null;
      }
    }
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
    }

    // Track closest active or warming steam hazard within proximity radius
    this.nearbyHazard = null;
    if (player && level) {
      let bestDist = 148;
      for (const h of level.hazards) {
        if (h.state === "off") continue;
        const hx = h.x + h.w / 2;
        const hy = h.y - h.jetHeight * 0.35;
        const d = distance(player.centerX, player.centerY, hx, hy);
        if (d < bestDist) {
          bestDist = d;
          this.nearbyHazard = {
            x: hx,
            y: h.y,
            distance: d,
            state: h.state,
            dir: hx > player.centerX + 14 ? "RIGHT" : hx < player.centerX - 14 ? "LEFT" : "NEAR",
          };
        }
      }
    }
  }

  draw(ctx, player, cameraX) {
    // 1. Subtle screen flash pulse on major events
    if (this.flashTimer > 0) {
      const a = this.flashAlpha * (this.flashTimer / this.flashDuration);
      ctx.save();
      ctx.globalAlpha = clamp(a, 0, 0.32);
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
      ctx.restore();
    }

    // 2. Non-blocking nearby steam hazard warning pill above player
    if (this.nearbyHazard && player) {
      const sx = clamp(player.centerX - cameraX, 92, CONFIG.WIDTH - 92);
      const sy = Math.max(106, player.y - 26);
      const isActive = this.nearbyHazard.state === "active";
      const label =
        this.nearbyHazard.dir === "RIGHT"
          ? "▲ STEAM RIGHT"
          : this.nearbyHazard.dir === "LEFT"
            ? "▲ STEAM LEFT"
            : "▲ STEAM HAZARD";
      const c = isActive ? CONFIG.COLORS.hazard : CONFIG.COLORS.hazardWarn;

      ctx.save();
      ctx.fillStyle = isActive ? "rgba(56, 18, 14, 0.92)" : "rgba(46, 32, 14, 0.9)";
      ctx.strokeStyle = c;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(sx - 56, sy - 10, 112, 19, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = c;
      ctx.font = "800 9.5px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(label, sx, sy + 2.8);
      ctx.restore();
    }

    // 3. Single crisp Event Toast sitting cleanly inside floor gap (y = 584..610)
    if (this.toast) {
      const t = this.toast;
      const fadeOut = clamp((t.life - t.age) / 0.35, 0, 1);
      const fadeIn = clamp(t.age / 0.14, 0, 1);
      const text = t.detail ? `${t.title}  •  ${t.detail}` : t.title;

      ctx.save();
      ctx.globalAlpha = Math.min(fadeIn, fadeOut);
      ctx.font = "800 11px Segoe UI, sans-serif";
      const w = Math.max(190, ctx.measureText(text).width + 28);
      const h = 24;
      const x = (CONFIG.WIDTH - w) / 2;
      const y = 586;
      ctx.fillStyle = "rgba(9, 17, 24, 0.92)";
      ctx.strokeStyle = t.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = t.color;
      ctx.textAlign = "center";
      ctx.fillText(text, CONFIG.WIDTH / 2, y + 15.5);
      ctx.restore();
    }
  }
}

/* -------------------------------------------------------------------------
   10. WorldRenderer & HUDRenderer
   ------------------------------------------------------------------------- */
/**
 * Finds the nearest ready emergency bleed valve station reachable by player or mouse.
 */
function findTargetBleedStation(player, level, mouse) {
  let best = null;
  let bestDist = Infinity;

  for (const b of level.bleedStations) {
    if (b.cooldown > 0) {
      continue;
    }
    const anchorY = b.y - 30;
    const playerDist = distance(player.centerX, player.centerY, b.x, anchorY);
    const withinPlayer = playerDist <= CONFIG.PRESSURE.BLEED_RANGE;
    const withinMouse =
      mouse.inside &&
      playerDist <= CONFIG.PULSE.MACHINE_RANGE_MOUSE_ORIGIN &&
      distance(mouse.x, mouse.y, b.x, anchorY) <= 58;

    if ((withinPlayer || withinMouse) && playerDist < bestDist) {
      bestDist = playerDist;
      best = b;
    }
  }
  return best;
}

/**
 * Finds the nearest unlocked solenoid machine reachable by the player or hovered by mouse.
 */
function findTargetMachine(player, level, mouse) {
  let best = null;
  let bestDist = Infinity;

  for (const m of level.machines) {
    if (m.complete) {
      continue;
    }
    const anchorY = m.y - m.h * 0.5;
    const playerDist = distance(player.centerX, player.centerY, m.x, anchorY);
    const withinPlayer = playerDist <= CONFIG.PULSE.MACHINE_RANGE_PLAYER;
    const withinMouse =
      mouse.inside &&
      playerDist <= CONFIG.PULSE.MACHINE_RANGE_MOUSE_ORIGIN &&
      distance(mouse.x, mouse.y, m.x, anchorY) <= CONFIG.PULSE.MACHINE_MOUSE_HIT_RADIUS;

    if ((withinPlayer || withinMouse) && playerDist < bestDist) {
      bestDist = playerDist;
      best = m;
    }
  }
  return best;
}

/**
 * Finds the nearest unlocked magnetic pin lock reachable directly by player or mouse.
 */
function findTargetPin(player, level, mouse) {
  let bestPin = null;
  let bestDist = Infinity;

  for (const pin of level.pins) {
    if (pin.locked) {
      continue;
    }
    const playerDist = distance(player.centerX, player.centerY, pin.x, pin.y);
    const withinPlayer = playerDist <= CONFIG.PLAYER.PULSE_RANGE_PLAYER;
    const withinMouse =
      mouse.inside &&
      playerDist <= CONFIG.PLAYER.PULSE_RANGE_MOUSE_ORIGIN &&
      distance(mouse.x, mouse.y, pin.x, pin.y) <= CONFIG.PLAYER.PULSE_MOUSE_PIN_RADIUS;

    if ((withinPlayer || withinMouse) && playerDist < bestDist) {
      bestDist = playerDist;
      bestPin = pin;
    }
  }
  return bestPin;
}

/** Returns a smooth cubic bezier point between a solenoid machine and a linked magnetic pin. */
function sampleCablePoint(machine, pin, t) {
  const x0 = machine.x;
  const y0 = machine.coilY;
  const x3 = pin.x;
  const y3 = pin.y;
  const midX = (x0 + x3) * 0.5;
  const arch = Math.min(72, Math.abs(x3 - x0) * 0.22 + 28);
  const cx1 = midX;
  const cy1 = y0 - arch;
  const cx2 = midX;
  const cy2 = y3 + (y3 < y0 ? arch * 0.35 : -arch * 0.5);
  const u = 1 - t;
  return {
    x: u * u * u * x0 + 3 * u * u * t * cx1 + 3 * u * t * t * cx2 + t * t * t * x3,
    y: u * u * u * y0 + 3 * u * u * t * cy1 + 3 * u * t * t * cy2 + t * t * t * y3,
    cx1,
    cy1,
    cx2,
    cy2,
  };
}

const WorldRenderer = {
  /** Renders the full atmospheric geothermal backdrop with subtle parallax scrolling. */
  drawBackground(ctx, env, time, cameraX = 0) {
    const theme = env.theme;
    const worldW = env.worldWidth || CONFIG.WIDTH;

    // 1. Atmospheric sky gradient filling the entire canvas
    const skyGrad = ctx.createLinearGradient(0, 0, 0, CONFIG.FLOOR_Y);
    for (const [stop, color] of theme.skyStops) {
      skyGrad.addColorStop(stop, color);
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.FLOOR_Y);

    // 2. Warm geothermal horizon glow / hidden sun scatter (slow parallax)
    const sunX = theme.sun.x - cameraX * 0.1;
    const sunGrad = ctx.createRadialGradient(
      sunX,
      theme.sun.y,
      12,
      sunX,
      theme.sun.y,
      theme.sun.radius
    );
    sunGrad.addColorStop(0, theme.sun.inner);
    sunGrad.addColorStop(1, theme.sun.outer);
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.FLOOR_Y);

    // Subtle crepuscular light shafts slicing diagonally through vapor
    ctx.save();
    for (let i = 0; i < 4; i += 1) {
      const sway = Math.sin(time * 0.25 + i * 1.3) * 24;
      const baseX = 240 + i * 260 + sway - cameraX * 0.14;
      ctx.fillStyle = theme.rayColor;
      ctx.beginPath();
      ctx.moveTo(baseX, 0);
      ctx.lineTo(baseX + 86, 0);
      ctx.lineTo(baseX - 90, CONFIG.FLOOR_Y);
      ctx.lineTo(baseX - 195, CONFIG.FLOOR_Y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 3. Drifting vapor clouds across the upper sky
    for (const cloud of env.clouds) {
      const span = Math.max(CONFIG.WIDTH, worldW * 0.72) + cloud.w * 2;
      const cx = ((cloud.x + time * cloud.speed - cameraX * 0.15) % span + span) % span - cloud.w;
      const grad = ctx.createRadialGradient(
        cx,
        cloud.y,
        cloud.h * 0.15,
        cx,
        cloud.y,
        cloud.w * 0.55
      );
      grad.addColorStop(0, theme.cloudColor);
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cloud.y, cloud.w * 0.55, cloud.h, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Far mountain range silhouette (slow parallax)
    ctx.save();
    ctx.translate(-cameraX * 0.18, 0);
    this._drawMountainLayer(ctx, env.farMountains, theme.farColor, theme.farRim, 1.5, worldW);
    ctx.restore();

    // Atmospheric mist band between far range and volcano
    this._drawMistBand(ctx, 320, 140, theme.mistRgb, 0.16);

    // 5. Iconic distant volcano cone with crater glow and drifting plume
    ctx.save();
    ctx.translate(-cameraX * 0.22, 0);
    this._drawVolcano(ctx, env.volcano, theme, time);
    ctx.restore();

    // 6. Mid volcanic mountain range
    ctx.save();
    ctx.translate(-cameraX * 0.34, 0);
    this._drawMountainLayer(ctx, env.midMountains, theme.midColor, theme.midRim, 1.8, worldW);
    ctx.restore();

    // Mist band separating mid mountains from near ridges
    this._drawMistBand(ctx, 415, 130, theme.mistRgb, 0.18);

    // 7. Distant valley fumaroles (world-synced depth)
    ctx.save();
    ctx.translate(-cameraX * 0.65, 0);
    this._drawBackgroundFumaroles(ctx, env.fumaroles, theme, time);
    ctx.restore();

    // 8. Near volcanic ridge silhouette
    ctx.save();
    ctx.translate(-cameraX * 0.52, 0);
    this._drawMountainLayer(ctx, env.nearRidges, theme.nearColor, theme.nearRim, 1.5, worldW);
    ctx.restore();

    // Ground-hugging caldera mist for rich depth behind playable floor
    this._drawMistBand(ctx, CONFIG.FLOOR_Y - 82, 92, theme.mistRgb, 0.22);

    // 9–11. World-space boulders, conduit pipes, and ambient motes aligned with camera
    ctx.save();
    ctx.translate(-cameraX, 0);
    this._drawFloorBoulders(ctx, env.boulders, theme);
    this._drawDistantPipes(ctx, theme, time, worldW);
    this._drawAmbientMotes(ctx, env.motes, theme, time, worldW);
    ctx.restore();
  },

  /** Draws foreground volcanic crust, magma fissures, and outer basalt walls across worldWidth. */
  drawChamberFrame(ctx, env, time, cameraX = 0) {
    const theme = env.theme;
    const worldW = env.worldWidth || CONFIG.WIDTH;

    // Deep subterranean rock beneath FLOOR_Y (houses the bottom Timing HUD)
    const earthGrad = ctx.createLinearGradient(0, CONFIG.FLOOR_Y, 0, CONFIG.HEIGHT);
    earthGrad.addColorStop(0, theme.rockMid);
    earthGrad.addColorStop(0.28, theme.rockDark);
    earthGrad.addColorStop(1, "#0b0e12");
    ctx.fillStyle = earthGrad;
    ctx.fillRect(0, CONFIG.FLOOR_Y, CONFIG.WIDTH, CONFIG.HEIGHT - CONFIG.FLOOR_Y);

    // Glowing geothermal fissure cracks scrolling cleanly with the chamber floor
    ctx.save();
    ctx.translate(-cameraX, 0);
    for (const crack of env.cracks) {
      const pulse = 0.42 + 0.25 * Math.sin(time * 2.1 + crack.phase);
      ctx.strokeStyle = `rgba(${theme.magmaRgb}, ${pulse.toFixed(3)})`;
      ctx.lineWidth = crack.width + 2.2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      crack.segs.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 226, 175, ${(pulse * 0.6).toFixed(3)})`;
      ctx.lineWidth = crack.width * 0.65;
      ctx.stroke();
    }

    // Left & right physical canyon walls at 0 and worldW
    this._drawSideBasaltWall(ctx, env.leftColumns, theme, 0);
    this._drawSideBasaltWall(ctx, env.rightColumns, theme, worldW);

    const lampYs = [195, 395];
    for (const ly of lampYs) {
      this._drawWallLantern(ctx, CONFIG.WALL_LEFT, ly, 1, theme, time);
      this._drawWallLantern(ctx, worldW - CONFIG.WALL_LEFT, ly, -1, theme, time);
    }
    ctx.restore();

    // Soft top rim atmospheric veil behind top HUD so text stays crisp
    const topGrad = ctx.createLinearGradient(0, 0, 0, CONFIG.CEILING_Y);
    topGrad.addColorStop(0, "rgba(7, 13, 19, 0.72)");
    topGrad.addColorStop(0.75, "rgba(7, 13, 19, 0.34)");
    topGrad.addColorStop(1, "rgba(7, 13, 19, 0)");
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.CEILING_Y);

    // Thin riveted brass ceiling rail marking physical CEILING_Y
    ctx.strokeStyle = "rgba(217, 154, 78, 0.26)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, CONFIG.CEILING_Y);
    ctx.lineTo(CONFIG.WIDTH, CONFIG.CEILING_Y);
    ctx.stroke();
  },

  _drawMountainLayer(ctx, points, fillColor, rimColor, rimWidth, worldW = CONFIG.WIDTH) {
    ctx.beginPath();
    ctx.moveTo(0, CONFIG.FLOOR_Y);
    for (const pt of points) {
      ctx.lineTo(pt.x, pt.y);
    }
    ctx.lineTo(worldW, CONFIG.FLOOR_Y);
    ctx.closePath();
    ctx.fillStyle = fillColor;
    ctx.fill();

    // Subtle atmospheric rim highlight along ridge crest
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = rimWidth;
    ctx.globalAlpha = 0.42;
    ctx.beginPath();
    points.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    ctx.globalAlpha = 1;
  },

  _drawVolcano(ctx, v, theme, time) {
    // Rising volcanic crater steam plume
    ctx.save();
    for (let i = 0; i < 6; i += 1) {
      const progress = ((time * 0.14 + i / 6) % 1);
      const px = v.x + progress * 92 + Math.sin(time * 0.9 + i) * 14;
      const py = v.peakY - 12 - progress * 145;
      const rx = 28 + progress * 72;
      const ry = 18 + progress * 34;
      ctx.globalAlpha = (1 - progress) * 0.85;
      ctx.fillStyle = theme.volcanoPlume;
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, -0.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Cone glow reflected into sky behind crater
    const glowGrad = ctx.createRadialGradient(v.x, v.peakY, 8, v.x, v.peakY, 130);
    glowGrad.addColorStop(0, theme.volcanoGlow);
    glowGrad.addColorStop(1, "rgba(255, 100, 40, 0)");
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.arc(v.x, v.peakY, 130, 0, Math.PI * 2);
    ctx.fill();

    // Main volcanic cone body
    const coneGrad = ctx.createLinearGradient(v.x, v.peakY, v.x, v.baseY + 120);
    coneGrad.addColorStop(0, theme.midRim);
    coneGrad.addColorStop(0.18, theme.farColor);
    coneGrad.addColorStop(1, theme.nearColor);
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(v.x - v.baseHalfW, CONFIG.FLOOR_Y);
    ctx.quadraticCurveTo(v.x - v.baseHalfW * 0.45, v.peakY + 110, v.x - v.craterHalfW, v.peakY);
    ctx.lineTo(v.x - v.craterHalfW * 0.4, v.peakY + 10);
    ctx.lineTo(v.x + v.craterHalfW * 0.35, v.peakY + 8);
    ctx.lineTo(v.x + v.craterHalfW, v.peakY + 2);
    ctx.quadraticCurveTo(v.x + v.baseHalfW * 0.45, v.peakY + 115, v.x + v.baseHalfW, CONFIG.FLOOR_Y);
    ctx.closePath();
    ctx.fill();

    // Soft crater rim highlight
    ctx.strokeStyle = theme.volcanoGlow;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(v.x - v.craterHalfW, v.peakY);
    ctx.lineTo(v.x + v.craterHalfW, v.peakY + 2);
    ctx.stroke();
  },

  _drawMistBand(ctx, topY, height, rgb, maxAlpha) {
    const grad = ctx.createLinearGradient(0, topY, 0, topY + height);
    grad.addColorStop(0, `rgba(${rgb}, 0)`);
    grad.addColorStop(0.5, `rgba(${rgb}, ${maxAlpha})`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, topY, CONFIG.WIDTH, height);
  },

  _drawBackgroundFumaroles(ctx, fumaroles, theme, time) {
    ctx.save();
    for (const f of fumaroles) {
      // Distant soft rising vapor wisps
      for (let i = 0; i < 4; i += 1) {
        const p = (time * 0.32 + f.phase + i * 0.25) % 1;
        const x = f.x + Math.sin(time * 1.1 + f.phase + i) * 14 * p;
        const y = CONFIG.FLOOR_Y - 12 - p * 125 * f.scale;
        const r = (10 + p * 28) * f.scale;
        ctx.fillStyle = `rgba(${theme.fumaroleRgb}, ${((1 - p) * 0.16).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  },

  _drawFloorBoulders(ctx, boulders, theme) {
    for (const b of boulders) {
      ctx.fillStyle = theme.rockDark;
      ctx.beginPath();
      ctx.moveTo(b.x, CONFIG.FLOOR_Y);
      ctx.lineTo(b.x + b.w * 0.22, CONFIG.FLOOR_Y - b.h * 0.72);
      ctx.lineTo(b.x + b.w * 0.5 + b.peakOffset, CONFIG.FLOOR_Y - b.h);
      ctx.lineTo(b.x + b.w * 0.8, CONFIG.FLOOR_Y - b.h * 0.68);
      ctx.lineTo(b.x + b.w, CONFIG.FLOOR_Y);
      ctx.closePath();
      ctx.fill();

      // Subtle rim highlight along top ridge
      ctx.strokeStyle = theme.rockLight;
      ctx.lineWidth = 1.2;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.moveTo(b.x + b.w * 0.22, CONFIG.FLOOR_Y - b.h * 0.72);
      ctx.lineTo(b.x + b.w * 0.5 + b.peakOffset, CONFIG.FLOOR_Y - b.h);
      ctx.lineTo(b.x + b.w * 0.8, CONFIG.FLOOR_Y - b.h * 0.68);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Occasional faint mineral vein glint
      if (b.hasVein) {
        ctx.strokeStyle = theme.mineralVein;
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(b.x + b.w * 0.48, CONFIG.FLOOR_Y - b.h * 0.6);
        ctx.lineTo(b.x + b.w * 0.55, CONFIG.FLOOR_Y - 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  },

  _drawDistantPipes(ctx, theme, time, worldW = CONFIG.WIDTH) {
    // Low-contrast background industrial conduits tying the station into the valley
    const pipeXs = worldW > CONFIG.WIDTH ? [152, 772, 1210, 1560, 1835] : [152, 772, 1184];
    for (const px of pipeXs) {
      ctx.fillStyle = "rgba(38, 32, 29, 0.45)";
      ctx.fillRect(px, CONFIG.CEILING_Y, 22, CONFIG.FLOOR_Y - CONFIG.CEILING_Y);
      ctx.strokeStyle = "rgba(180, 128, 76, 0.16)";
      ctx.lineWidth = 1;
      ctx.strokeRect(px, CONFIG.CEILING_Y, 22, CONFIG.FLOOR_Y - CONFIG.CEILING_Y);

      // Horizontal flange collars
      for (let y = 160; y < CONFIG.FLOOR_Y; y += 140) {
        ctx.fillStyle = "rgba(130, 96, 62, 0.28)";
        ctx.fillRect(px - 3, y, 28, 6);
      }
    }

    const pulseAlpha = 0.08 + 0.06 * Math.sin(time * 2.4);
    ctx.strokeStyle = `rgba(92, 225, 255, ${pulseAlpha.toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(163, CONFIG.CEILING_Y);
    ctx.lineTo(163, CONFIG.FLOOR_Y);
    ctx.moveTo(783, CONFIG.CEILING_Y);
    ctx.lineTo(783, CONFIG.FLOOR_Y);
    ctx.stroke();
  },

  _drawAmbientMotes(ctx, motes, theme, time, worldW = CONFIG.WIDTH) {
    const spanX = worldW - CONFIG.WALL_LEFT * 2;
    ctx.save();
    for (const m of motes) {
      const mx =
        CONFIG.WALL_LEFT +
        (((m.x - CONFIG.WALL_LEFT + m.vx * time) % spanX + spanX) % spanX);
      const my =
        CONFIG.CEILING_Y +
        (((m.y - CONFIG.CEILING_Y + m.vy * time) % (CONFIG.FLOOR_Y - CONFIG.CEILING_Y) +
          (CONFIG.FLOOR_Y - CONFIG.CEILING_Y)) %
          (CONFIG.FLOOR_Y - CONFIG.CEILING_Y));
      const twinkle = 0.65 + 0.35 * Math.sin(time * 2.6 + m.phase);
      ctx.globalAlpha = m.alpha * twinkle;
      ctx.fillStyle = theme.moteColor;
      ctx.beginPath();
      ctx.arc(mx, my, m.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  },

  _drawSideBasaltWall(ctx, side, theme, worldW = CONFIG.WIDTH) {
    for (const seg of side.cols) {
      const x = side.isRight ? worldW - seg.depth : 0;
      ctx.fillStyle = seg.shade > 0.5 ? theme.frameRock : theme.rockDark;
      ctx.fillRect(x, seg.y, seg.depth, seg.h + 1);

      // Inner vertical highlight bevel
      const edgeX = side.isRight ? x : x + seg.depth - 3;
      ctx.fillStyle = theme.frameHighlight;
      ctx.globalAlpha = 0.55;
      ctx.fillRect(edgeX, seg.y + 1, 3, seg.h - 2);
      ctx.globalAlpha = 1;

      // Subtle horizontal basalt seam
      ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, seg.y);
      ctx.lineTo(x + seg.depth, seg.y);
      ctx.stroke();
    }
  },

  _drawWallLantern(ctx, wallX, y, dir, theme, time) {
    const cx = wallX + dir * 10;
    const flicker = 0.85 + 0.15 * Math.sin(time * 7.5 + y);

    // Warm radial glow
    const glow = ctx.createRadialGradient(cx, y, 2, cx, y, 42);
    glow.addColorStop(0, theme.lampGlow);
    glow.addColorStop(1, "rgba(255, 180, 90, 0)");
    ctx.save();
    ctx.globalAlpha = flicker;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, y, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Brass bracket & glowing bulb
    ctx.fillStyle = "#4b3827";
    ctx.fillRect(dir > 0 ? wallX : wallX - 8, y - 3, 8, 6);
    ctx.fillStyle = "#ffe5a8";
    ctx.beginPath();
    ctx.arc(cx, y, 4, 0, Math.PI * 2);
    ctx.fill();
  },

  drawPlatforms(ctx, platforms, env) {
    const theme = env.theme;
    for (let i = 0; i < platforms.length; i += 1) {
      const p = platforms[i];
      const rockMeta = env.platformRocks[i];

      if (p.isFloor) {
        // Thick volcanic basalt floor crust matching exact FLOOR_Y collision top
        const crustGrad = ctx.createLinearGradient(0, p.y, 0, p.y + p.h);
        crustGrad.addColorStop(0, theme.floorTop);
        crustGrad.addColorStop(0.22, theme.rockMid);
        crustGrad.addColorStop(1, theme.rockDark);
        ctx.fillStyle = crustGrad;
        ctx.fillRect(p.x, p.y, p.w, p.h);

        // Crisp walking edge highlight so ground level reads instantly
        ctx.fillStyle = theme.floorHighlight;
        ctx.fillRect(p.x, p.y, p.w, 4);

        // Subtle stone slab seams along floor
        ctx.strokeStyle = "rgba(10, 14, 18, 0.5)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let sx = p.x + 88; sx < p.x + p.w; sx += 96) {
          ctx.moveTo(sx, p.y + 4);
          ctx.lineTo(sx - 6, p.y + p.h);
        }
        ctx.stroke();

        // Subtle brass safety trim beneath the floor edge
        ctx.strokeStyle = "rgba(217, 154, 78, 0.35)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y + p.h);
        ctx.lineTo(p.x + p.w, p.y + p.h);
        ctx.stroke();
        continue;
      }

      // Jagged hanging volcanic rock underside (purely decorative below hitbox)
      if (rockMeta) {
        ctx.fillStyle = theme.rockDark;
        ctx.beginPath();
        ctx.moveTo(p.x + 4, p.y + p.h - 2);
        for (const pt of rockMeta.underside) {
          ctx.lineTo(p.x + pt.dx, p.y + pt.dy);
        }
        ctx.lineTo(p.x + p.w - 4, p.y + p.h - 2);
        ctx.closePath();
        ctx.fill();

        // Subtle stone highlight edge
        ctx.strokeStyle = theme.rockLight;
        ctx.lineWidth = 1.2;
        ctx.globalAlpha = 0.38;
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Glowing mineral crystal vein nestled under platform rock
        ctx.strokeStyle = theme.mineralVein;
        ctx.globalAlpha = 0.4;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(p.x + rockMeta.veinX, p.y + p.h + 1);
        ctx.lineTo(p.x + rockMeta.veinX + 6, p.y + p.h + rockMeta.veinDrop);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Solid industrial stone-and-brass deck matching exact collision hitbox
      const deckGrad = ctx.createLinearGradient(0, p.y, 0, p.y + p.h);
      deckGrad.addColorStop(0, "#3b4e5c");
      deckGrad.addColorStop(1, "#22303b");
      ctx.fillStyle = deckGrad;
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, p.w, p.h, 3);
      ctx.fill();

      // Crisp bright top walking trim for instant player readability
      ctx.fillStyle = "#7a9db0";
      ctx.fillRect(p.x + 2, p.y, p.w - 4, 4.5);

      // Brass edge frame & rivets
      ctx.strokeStyle = "rgba(217, 154, 78, 0.58)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, p.w, p.h, 3);
      ctx.stroke();

      ctx.fillStyle = CONFIG.COLORS.brassLight;
      ctx.beginPath();
      ctx.arc(p.x + 11, p.y + p.h / 2 + 2, 2.3, 0, Math.PI * 2);
      ctx.arc(p.x + p.w - 11, p.y + p.h / 2 + 2, 2.3, 0, Math.PI * 2);
      ctx.fill();

      // Center brass strut bracket
      ctx.fillStyle = "rgba(217, 154, 78, 0.35)";
      ctx.fillRect(p.x + p.w / 2 - 14, p.y + p.h - 6, 28, 6);
    }
  },

  drawGeysers(ctx, geysers, env, time) {
    const theme = env.theme;
    for (const g of geysers) {
      const centerX = g.x + g.w / 2;
      const colHeight = g.steamHeight * 0.72;

      // Wide billowing outer steam column
      const outerGrad = ctx.createLinearGradient(0, g.y, 0, g.y - colHeight);
      const outerAlpha = 0.2 + g.activeFlash * 0.28 + Math.sin(time * 5.2) * 0.04;
      outerGrad.addColorStop(0, `rgba(92, 225, 255, ${outerAlpha.toFixed(3)})`);
      outerGrad.addColorStop(0.55, `rgba(170, 240, 255, ${(outerAlpha * 0.55).toFixed(3)})`);
      outerGrad.addColorStop(1, "rgba(170, 240, 255, 0)");
      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.moveTo(g.x + 6, g.y);
      ctx.lineTo(g.x - 10, g.y - colHeight);
      ctx.lineTo(g.x + g.w + 10, g.y - colHeight);
      ctx.lineTo(g.x + g.w - 6, g.y);
      ctx.closePath();
      ctx.fill();

      // Bright pressurized core jet
      const coreGrad = ctx.createLinearGradient(0, g.y, 0, g.y - colHeight * 0.75);
      coreGrad.addColorStop(0, `rgba(232, 252, 255, ${(0.38 + g.activeFlash * 0.35).toFixed(3)})`);
      coreGrad.addColorStop(1, "rgba(232, 252, 255, 0)");
      ctx.fillStyle = coreGrad;
      ctx.fillRect(centerX - 11, g.y - colHeight * 0.75, 22, colHeight * 0.75);

      // Rising translucent pressure rings
      ctx.save();
      for (let i = 0; i < 3; i += 1) {
        const p = (time * 1.1 + i / 3) % 1;
        const ry = g.y - 10 - p * colHeight * 0.8;
        const rx = 18 + p * 18;
        ctx.globalAlpha = (1 - p) * 0.45;
        ctx.strokeStyle = "#bcf6ff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(centerX, ry, rx, 5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Mineral sinter / travertine cone mound framing the nozzle
      ctx.fillStyle = theme.sinterColor;
      ctx.beginPath();
      ctx.moveTo(g.x - 12, g.y + g.h);
      ctx.lineTo(g.x + 2, g.y + 3);
      ctx.lineTo(g.x + g.w - 2, g.y + 3);
      ctx.lineTo(g.x + g.w + 12, g.y + g.h);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = theme.sinterLight;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.moveTo(g.x - 10, g.y + g.h - 2);
      ctx.lineTo(g.x + 2, g.y + 4);
      ctx.moveTo(g.x + g.w + 10, g.y + g.h - 2);
      ctx.lineTo(g.x + g.w - 2, g.y + 4);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Pressurized brass & cyan nozzle collar (matches exact hitbox)
      ctx.fillStyle = "#183340";
      ctx.strokeStyle = CONFIG.COLORS.cyan;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(g.x, g.y, g.w, g.h, [5, 5, 2, 2]);
      ctx.fill();
      ctx.stroke();

      // Glowing turquoise rim slot
      ctx.fillStyle = "#a2f6ff";
      ctx.fillRect(g.x + 8, g.y + 2, g.w - 16, 4);

      // Clean upward chevrons indicating boost direction
      ctx.strokeStyle = "rgba(210, 250, 255, 0.85)";
      ctx.lineWidth = 2.2;
      const offset = (time * 42) % 24;
      for (let i = 0; i < 2; i += 1) {
        const y = g.y - 14 - i * 24 - offset;
        ctx.beginPath();
        ctx.moveTo(centerX - 10, y + 6);
        ctx.lineTo(centerX, y - 2);
        ctx.lineTo(centerX + 10, y + 6);
        ctx.stroke();
      }
    }
  },

  /** Draws marked Safe Waiting Areas beside route-blocking steam eruptions. */
  drawSafeZones(ctx, safeZones, time) {
    for (const sz of safeZones) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 3.5);
      ctx.save();
      ctx.fillStyle = `rgba(62, 240, 168, ${(0.12 + pulse * 0.08).toFixed(3)})`;
      ctx.fillRect(sz.x, sz.y - 6, sz.w, 6);

      ctx.strokeStyle = "rgba(62, 240, 168, 0.72)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sz.x, sz.y - 6);
      ctx.lineTo(sz.x + sz.w, sz.y - 6);
      ctx.stroke();

      ctx.fillStyle = "rgba(62, 240, 168, 0.9)";
      ctx.font = "800 8.5px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(sz.label || "SAFE", sz.x + sz.w / 2, sz.y - 10);
      ctx.restore();
    }
  },

  drawHazards(ctx, hazards, theme, time) {
    for (const h of hazards) {
      const centerX = h.x + h.w / 2;

      // Charred volcanic rock collar framing the fissure
      ctx.fillStyle = theme.rockDark;
      ctx.beginPath();
      ctx.moveTo(h.x - 10, h.y + h.h);
      ctx.lineTo(h.x + 3, h.y + 2);
      ctx.lineTo(h.x + h.w - 3, h.y + 2);
      ctx.lineTo(h.x + h.w + 10, h.y + h.h);
      ctx.closePath();
      ctx.fill();

      // Vent metal grate & state border
      const borderColor =
        h.state === "active"
          ? CONFIG.COLORS.hazard
          : h.state === "warn"
            ? CONFIG.COLORS.hazardWarn
            : "#785346";

      ctx.fillStyle = h.state === "off" ? "#261a18" : "#401e17";
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(h.x, h.y, h.w, h.h, [4, 4, 2, 2]);
      ctx.fill();
      ctx.stroke();

      // Industrial warning grate slats
      ctx.strokeStyle = h.state === "off" ? "rgba(190, 120, 90, 0.35)" : borderColor;
      ctx.lineWidth = 1.8;
      for (let gx = h.x + 12; gx < h.x + h.w - 8; gx += 12) {
        ctx.beginPath();
        ctx.moveTo(gx, h.y + 3);
        ctx.lineTo(gx, h.y + h.h - 3);
        ctx.stroke();
      }

      // Faint magma shimmer inside fissure even when dormant
      if (h.state === "off") {
        const ember = 0.16 + 0.1 * Math.sin(time * 3.5 + h.x);
        ctx.fillStyle = `rgba(255, 92, 42, ${ember.toFixed(3)})`;
        ctx.fillRect(h.x + 8, h.y - 3, h.w - 16, 4);
      }

      // Telegraph warning shimmer before eruption
      if (h.state === "warn") {
        const blink = 0.3 + 0.25 * Math.sin(time * 26);
        const warnGrad = ctx.createLinearGradient(0, h.y, 0, h.y - h.jetHeight * 0.72);
        const progress = h.warnProgress || 0;
        const remain = h.warnRemaining !== undefined ? h.warnRemaining : 0;
        const freq = 14 + progress * 24;
        const blinkAmp = 0.35 + 0.35 * Math.sin(time * freq);
        const tremorX = remain < 0.45 ? Math.sin(time * 65) * 1.6 : 0;

        // Dashed danger-zone silhouette showing exact eruption reach
        ctx.save();
        ctx.strokeStyle = `rgba(255, 188, 66, ${(0.38 + progress * 0.42).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.strokeRect(h.x + 8 + tremorX, h.y - h.jetHeight, h.w - 16, h.jetHeight);
        ctx.setLineDash([]);

        warnGrad.addColorStop(0, `rgba(255, 188, 66, ${blinkAmp.toFixed(3)})`);
        warnGrad.addColorStop(1, "rgba(255, 188, 66, 0)");
        ctx.fillStyle = warnGrad;
        ctx.fillRect(h.x + 8 + tremorX, h.y - h.jetHeight * 0.72, h.w - 16, h.jetHeight * 0.72);

        // Flashing hazard beacon lamp on vent center
        ctx.fillStyle = blinkAmp > 0.5 ? "#ff5e3a" : "#ffbc42";
        ctx.beginPath();
        ctx.arc(centerX + tremorX, h.y + 4, 4.5, 0, Math.PI * 2);
        ctx.fill();

        // High-contrast countdown pill + shrinking bar
        const pillW = 66;
        const pillX = centerX - pillW / 2 + tremorX;
        const pillY = h.y - 36;
        ctx.fillStyle = "rgba(38, 22, 14, 0.92)";
        ctx.strokeStyle = progress > 0.7 ? CONFIG.COLORS.hazard : CONFIG.COLORS.hazardWarn;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.roundRect(pillX, pillY, pillW, 22, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = progress > 0.7 ? "#ff9b85" : CONFIG.COLORS.hazardWarn;
        ctx.font = "800 9.5px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText(`ERUPT ${remain.toFixed(1)}s`, centerX + tremorX, pillY + 12.5);

        // Shrinking countdown bar inside bottom of pill
        ctx.fillStyle = "#2b1610";
        ctx.fillRect(pillX + 5, pillY + 16, pillW - 10, 3);
        ctx.fillStyle = progress > 0.7 ? CONFIG.COLORS.hazard : CONFIG.COLORS.hazardWarn;
        ctx.fillRect(pillX + 5, pillY + 16, (pillW - 10) * (1 - progress), 3);
        ctx.restore();
      }

      // Active roaring scalding steam jet matching exact hazard.jetHeight hitbox
      if (h.state === "active") {
        const outerJet = ctx.createLinearGradient(0, h.y, 0, h.y - h.jetHeight);
        outerJet.addColorStop(0, "rgba(255, 92, 48, 0.92)");
        outerJet.addColorStop(0.65, "rgba(255, 134, 68, 0.52)");
        outerJet.addColorStop(1, "rgba(255, 134, 68, 0)");
        ctx.fillStyle = outerJet;
        ctx.fillRect(h.x + 6, h.y - h.jetHeight, h.w - 12, h.jetHeight);

        // White-hot pressurized core flicker
        const coreW = 14 + Math.sin(time * 42 + h.x) * 4;
        const innerJet = ctx.createLinearGradient(0, h.y, 0, h.y - h.jetHeight * 0.82);
        innerJet.addColorStop(0, "rgba(255, 240, 210, 0.85)");
        innerJet.addColorStop(1, "rgba(255, 180, 110, 0)");
        ctx.fillStyle = innerJet;
        ctx.fillRect(centerX - coreW / 2, h.y - h.jetHeight * 0.82, coreW, h.jetHeight * 0.82);

        // Base glow halo on floor crust
        const halo = ctx.createRadialGradient(centerX, h.y, 4, centerX, h.y, 46);
        halo.addColorStop(0, "rgba(255, 118, 56, 0.45)");
        halo.addColorStop(1, "rgba(255, 118, 56, 0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(centerX, h.y, 46, 0, Math.PI * 2);
        ctx.fill();

        // Swirling eruption rings & ROUTE BLOCKED badge for route-blocking steam walls
        if (h.blocksRoute) {
          ctx.save();
          for (let r = 0; r < 3; r += 1) {
            const p = (time * 1.9 + r / 3) % 1;
            const ry = h.y - 14 - p * (h.jetHeight - 24);
            ctx.globalAlpha = (1 - p) * 0.65;
            ctx.strokeStyle = "#ffd6a8";
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.ellipse(centerX, ry, (h.w - 16) * 0.48, 5, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
          ctx.fillStyle = "rgba(56, 18, 14, 0.92)";
          ctx.strokeStyle = CONFIG.COLORS.hazard;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(centerX - 42, h.y - h.jetHeight + 6, 84, 16, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#ffb8a6";
          ctx.font = "800 8.5px Segoe UI, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("ROUTE BLOCKED", centerX, h.y - h.jetHeight + 17);
          ctx.restore();
        }
      }
    }
  },

  /** Draws physical color-coded conduit cables linking each machine to its magnetic lock. */
  drawMachineCables(ctx, level, targetMachine, time) {
    for (const machine of level.machines) {
      const linkedPins = level.getLinkedPins(machine);
      const isHighlighted = targetMachine === machine;
      const status = level.getMachineStatus(machine);
      const isNext = status === "NEXT" || status === "CHARGING";

      for (const pin of linkedPins) {
        const sample = sampleCablePoint(machine, pin, 0.5);

        // Dark outer conduit jacket
        ctx.save();
        ctx.strokeStyle = pin.locked ? "#164838" : "#22242a";
        ctx.lineWidth = pin.locked || isHighlighted ? 9 : 7.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(machine.x, machine.coilY);
        ctx.bezierCurveTo(sample.cx1, sample.cy1, sample.cx2, sample.cy2, pin.x, pin.y);
        ctx.stroke();

        // Channel-colored inner core line matching machine ↔ pin identity
        const pulseAlpha = isHighlighted ? 0.98 : isNext ? 0.72 + 0.25 * Math.sin(time * 6) : 0.34;
        ctx.globalAlpha = pin.locked ? 0.95 : pulseAlpha;
        ctx.strokeStyle = pin.locked ? CONFIG.COLORS.emerald : machine.color;
        ctx.lineWidth = pin.locked || isHighlighted ? 3.5 : isNext ? 2.8 : 2.0;
        if (!pin.locked) {
          ctx.setLineDash(isNext || isHighlighted ? [11, 7] : [6, 9]);
          ctx.lineDashOffset = -time * (isHighlighted ? 58 : isNext ? 40 : 12);
        }
        ctx.beginPath();
        ctx.moveTo(machine.x, machine.coilY);
        ctx.bezierCurveTo(sample.cx1, sample.cy1, sample.cx2, sample.cy2, pin.x, pin.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;

        // Tiny channel label pill at the midpoint of the cable when highlighted or active step
        if (isHighlighted || (isNext && !pin.locked)) {
          const midPt = sampleCablePoint(machine, pin, 0.5);
          ctx.fillStyle = "rgba(10, 18, 25, 0.88)";
          ctx.strokeStyle = machine.color;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(midPt.x - 21, midPt.y - 9, 42, 18, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = machine.color;
          ctx.font = "800 9px Segoe UI, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(`CH-${machine.step}`, midPt.x, midPt.y + 3.2);
        }
        ctx.restore();
      }
    }

    // Draw traveling high-energy pulse packets sent along the cables
    for (const cp of level.cablePulses) {
      const pt = sampleCablePoint(cp.machine, cp.pin, clamp(cp.t, 0, 1));
      ctx.save();
      ctx.fillStyle = cp.color;
      ctx.shadowColor = cp.color;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  },

  /** Draws interactive solenoid machines with unique ID, channel color, sequence badge, and status. */
  drawSolenoidMachines(ctx, level, targetMachine, time) {
    for (const m of level.machines) {
      const isTargeted = targetMachine === m;
      const status = level.getMachineStatus(m);
      const isStandby = status === "STANDBY";
      const isNext = status === "NEXT" || status === "CHARGING";
      const quality = level.getMachineTimingQuality(m);
      const isSweet = !isStandby && quality === "sweet";
      const isOuter = !isStandby && quality === "outer";
      const pulseWave = Math.sin(m.pulsePhase) * 0.5 + 0.5;
      const nextMachine = level.getNextSequenceMachine();
      const accent = m.complete ? CONFIG.COLORS.emerald : isStandby ? "#6b7d8a" : m.color;

      ctx.save();
      ctx.translate(m.x, m.y);

      // Gentle ground beacon halo underneath interactive machine
      if (!m.complete) {
        ctx.fillStyle = isStandby ? "rgba(107, 125, 138, 0.12)" : m.color;
        ctx.globalAlpha = isTargeted ? 0.28 : isNext ? 0.16 + pulseWave * 0.08 : 0.08;
        ctx.beginPath();
        ctx.ellipse(0, 0, 38 + (isNext || isTargeted ? pulseWave * 8 : 0), 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Guiding bounce arrow above whichever machine is currently NEXT in sequence
      if (isNext && !m.complete && !isTargeted) {
        const arrowY = -104 + Math.sin(time * 5.6) * 6;
        ctx.fillStyle = m.color;
        ctx.beginPath();
        ctx.moveTo(0, arrowY + 13);
        ctx.lineTo(-9, arrowY);
        ctx.lineTo(9, arrowY);
        ctx.closePath();
        ctx.fill();
        ctx.font = "800 10px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "#0b141c";
        ctx.fillText(m.isTutorial ? "START HERE" : `NEXT (#${m.step})`, 1, arrowY - 6);
        ctx.fillStyle = m.color;
        ctx.fillText(m.isTutorial ? "START HERE" : `NEXT (#${m.step})`, 0, arrowY - 7);
      }

      // Outer dashed activation ring when in keyboard/mouse range
      if (isTargeted && !m.complete) {
        ctx.strokeStyle = isStandby
          ? CONFIG.COLORS.hazardWarn
          : isSweet
            ? CONFIG.COLORS.emerald
            : m.color;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(0, -34, 46 + pulseWave * 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Heavy bolted pedestal base sitting flush on platform/floor
      ctx.fillStyle = "#1f2b36";
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-29, -14, 58, 14, [4, 4, 0, 0]);
      ctx.fill();
      ctx.stroke();

      // Anchor bolts
      ctx.fillStyle = "#c9d6e0";
      ctx.fillRect(-23, -10, 5, 5);
      ctx.fillRect(18, -10, 5, 5);

      // Vertical brass housing frame
      ctx.fillStyle = isStandby ? "#212931" : "#2b3742";
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-22, -52, 44, 38, 6);
      ctx.fill();
      ctx.stroke();

      // Glass solenoid pressure cylinder with glowing rhythmic energy fill
      ctx.fillStyle = "#101c24";
      ctx.beginPath();
      ctx.roundRect(-13, -48, 26, 30, 4);
      ctx.fill();

      const fillHeight = m.complete
        ? 28
        : isStandby
          ? 7
          : Math.max(4, Math.round(m.needlePos * 26));
      const fillColor = m.complete
        ? CONFIG.COLORS.emerald
        : m.missFlash > 0.1
          ? CONFIG.COLORS.hazard
          : isStandby
            ? "#495a66"
            : isSweet
              ? CONFIG.COLORS.emerald
              : isOuter
                ? CONFIG.COLORS.brassLight
                : m.color;
      ctx.fillStyle = fillColor;
      ctx.beginPath();
      ctx.roundRect(-11, -18 - fillHeight, 22, fillHeight, 3);
      ctx.fill();

      // Copper solenoid induction coil rings wrapping the cylinder
      ctx.strokeStyle = m.activationFlash > 0.1 ? "#ffffff" : accent;
      ctx.lineWidth = 2.6;
      for (const cy of [-24, -33, -42]) {
        ctx.beginPath();
        ctx.moveTo(-16, cy);
        ctx.lineTo(16, cy);
        ctx.stroke();
      }

      // Top coil dome & rhythmic status beacon
      ctx.fillStyle = m.complete ? "#174235" : isStandby ? "#252c33" : "#3b2c1d";
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-18, -60, 36, 12, [6, 6, 2, 2]);
      ctx.fill();
      ctx.stroke();

      // Sequence number medallion on top-left corner of machine
      ctx.fillStyle = m.complete ? CONFIG.COLORS.emerald : isStandby ? "#32404c" : m.color;
      ctx.strokeStyle = "#0b141c";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(-22, -52, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#0b141c";
      ctx.font = "900 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(m.complete ? "✓" : String(m.step), -22, -48.2);

      // Status lamp glow on dome
      const lampColor = m.complete
        ? CONFIG.COLORS.emerald
        : m.missFlash > 0.1
          ? CONFIG.COLORS.hazard
          : isStandby
            ? "#5a6b77"
            : isSweet
              ? CONFIG.COLORS.emerald
              : isOuter
                ? CONFIG.COLORS.brassLight
                : m.color;
      ctx.fillStyle = lampColor;
      ctx.beginPath();
      ctx.arc(0, -54, 4.5 + m.activationFlash * 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Diegetic mini horizontal rhythm gauge & prompt above active machine
      if (!m.complete && (isTargeted || (m.isTutorial && isNext))) {
        const gw = 68;
        const gh = 8;
        const gx = -gw / 2;
        const gy = -78;

        if (isStandby && nextMachine) {
          ctx.fillStyle = "rgba(38, 28, 16, 0.94)";
          ctx.strokeStyle = CONFIG.COLORS.hazardWarn;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(-64, gy - 12, 128, 20, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = CONFIG.COLORS.hazardWarn;
          ctx.font = "800 10px Segoe UI, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(`DO ${nextMachine.id} FIRST (#${nextMachine.step})`, 0, gy + 1.5);
        } else {
          // Mini beat progress pips when a machine uses a multi-beat sequence
          if (m.totalBeats > 1) {
            const pipGap = 11;
            const pipStartX = -((m.totalBeats - 1) * pipGap) / 2;
            const pipY = gy - 32;
            for (let b = 0; b < m.totalBeats; b += 1) {
              const filled = m.beatScore >= b + 0.99;
              const half = !filled && m.beatScore >= b + 0.49;
              const px = pipStartX + b * pipGap;
              ctx.fillStyle = filled ? CONFIG.COLORS.emerald : half ? CONFIG.COLORS.brassLight : "#16242f";
              ctx.strokeStyle = filled ? "#c9ffe8" : m.color;
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.arc(px, pipY, 3.6, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
          }

          // Active beat window coordinates (supports shifting sweet spots!)
          const beat = level.getActiveBeat(m);
          const outerW = Math.min(gw - 2, gw * beat.outerWidth);
          const sweetW = Math.min(gw - 2, gw * beat.sweetWidth);
          const outerX = clamp(gx + beat.center * gw - outerW / 2, gx + 1, gx + gw - outerW - 1);
          const sweetX = clamp(gx + beat.center * gw - sweetW / 2, gx + 1, gx + gw - sweetW - 1);

          // Beat-entry pulse glow around the mini bar when needle hits green
          if (m.beatFlash > 0.08 && !isStandby) {
            ctx.save();
            ctx.globalAlpha = m.beatFlash * 0.55;
            ctx.strokeStyle = CONFIG.COLORS.emerald;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.roundRect(gx - 2, gy - 2, gw + 4, gh + 4, 5);
            ctx.stroke();
            ctx.restore();
          }

          ctx.fillStyle = "rgba(10, 18, 25, 0.9)";
          ctx.strokeStyle = isSweet ? CONFIG.COLORS.emerald : m.color;
          ctx.lineWidth = isSweet ? 1.8 : 1.2;
          ctx.beginPath();
          ctx.roundRect(gx, gy, gw, gh, 4);
          ctx.fill();
          ctx.stroke();

          // Outer amber & sweet green timing bands
          ctx.fillStyle = isOuter ? "rgba(244, 196, 125, 0.72)" : "rgba(217, 154, 78, 0.52)";
          ctx.fillRect(outerX, gy + 1.5, outerW, gh - 3);
          ctx.fillStyle = isSweet ? "#48ffc0" : "rgba(62, 240, 168, 0.9)";
          ctx.fillRect(sweetX, gy + 1.5, sweetW, gh - 3);

          // Synced oscillating needle
          const nx = gx + m.needlePos * gw;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(nx - 1.5, gy - 2, 3, gh + 4);

          // Clear activation prompt pill
          const promptText = isSweet ? "NOW! [E / CLICK]" : "WAIT → GREEN";
          ctx.fillStyle = isSweet ? "rgba(18, 56, 42, 0.96)" : "rgba(13, 25, 34, 0.92)";
          ctx.strokeStyle = isSweet ? CONFIG.COLORS.emerald : m.color;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(-52, gy - 24, 104, 18, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = isSweet ? "#b9ffe0" : "#e3f9ff";
          ctx.font = "800 10px Segoe UI, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(promptText, 0, gy - 11.5);
        }
      }

      // Unique machine ID + clear activation status badge below pedestal
      const badgeText = `${m.id} • ${status}`;
      ctx.textAlign = "center";
      ctx.font = "800 9.5px Segoe UI, sans-serif";
      const badgeW = Math.max(82, ctx.measureText(badgeText).width + 12);
      ctx.fillStyle = "rgba(9, 16, 22, 0.88)";
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(-badgeW / 2, 3, badgeW, 15, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = m.complete
        ? CONFIG.COLORS.emerald
        : isStandby
          ? "#8ea2b0"
          : isNext
            ? m.color
            : CONFIG.COLORS.brassLight;
      ctx.fillText(badgeText, 0, 14);

      ctx.restore();
    }
  },

  drawPins(ctx, pins, targetPin) {
    for (const pin of pins) {
      const isTargeted = targetPin === pin;
      const pulse = 1 + Math.sin(pin.pulsePhase) * 0.08;
      const chColor = pin.locked ? CONFIG.COLORS.emerald : pin.channelColor || CONFIG.COLORS.brass;

      ctx.save();
      ctx.translate(pin.x, pin.y);

      // Reachable lock ring prompt (when player targets pin directly)
      if (isTargeted && !pin.locked) {
        ctx.strokeStyle = chColor;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, 34 * pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = "#dff8ff";
        ctx.font = "700 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("LOCK [E / CLICK]", 0, -40);
      }

      // Outer progress ring around magnetic lock
      ctx.strokeStyle = "rgba(158, 179, 194, 0.25)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, pin.radius + 5, 0, Math.PI * 2);
      ctx.stroke();

      if (pin.progress > 0) {
        const endAngle = -Math.PI / 2 + (Math.PI * 2 * pin.progress) / 100;
        ctx.strokeStyle = pin.locked ? CONFIG.COLORS.emerald : CONFIG.COLORS.brassLight;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, pin.radius + 5, -Math.PI / 2, endAngle);
        ctx.stroke();
      }

      // Magnetic housing body colored by linked machine channel
      ctx.fillStyle = pin.locked ? "#143d32" : "#22252b";
      ctx.strokeStyle = chColor;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, pin.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Flanking magnet pole jaws (north/south arcs)
      ctx.fillStyle = pin.locked ? CONFIG.COLORS.emerald : "#6a8396";
      ctx.fillRect(-16, -7, 6, 14);
      ctx.fillRect(10, -7, 6, 14);

      // Sliding magnetic locking bolt driven by progress (0..1)
      const boltY = -10 + pin.boltSlide * 10;
      ctx.fillStyle = pin.locked
        ? CONFIG.COLORS.emerald
        : pin.progress >= 50
          ? CONFIG.COLORS.brassLight
          : "#8f6537";
      ctx.strokeStyle = pin.locked ? "#d6ffec" : "#f4c47d";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-6, boltY - 5, 12, 16 + pin.lockFlash * 2, 3);
      ctx.fill();
      ctx.stroke();

      // Matching sequence number badge on top-right of magnetic lock
      if (pin.step !== undefined) {
        ctx.fillStyle = chColor;
        ctx.strokeStyle = "#0b141c";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(pin.radius - 2, -pin.radius + 4, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#0b141c";
        ctx.font = "900 10px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(pin.locked ? "✓" : String(pin.step), pin.radius - 2, -pin.radius + 7.5);
      }

      // Pin ID, controlling machine link & optional sequence puzzle key badge
      ctx.fillStyle = pin.locked ? CONFIG.COLORS.emerald : chColor;
      ctx.font = "700 10px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(pin.locked ? `${pin.id} LOCKED` : `${pin.id}`, 0, pin.radius + 17);
      if (pin.machineId && !pin.locked) {
        ctx.fillStyle = "rgba(195, 212, 224, 0.85)";
        ctx.font = "600 9px Segoe UI, sans-serif";
        const keyTag = pin.puzzleId ? `  [${pin.puzzleKeyIndex}/${pin.puzzleTotalKeys}]` : "";
        ctx.fillText(`← ${pin.machineId}${keyTag}`, 0, pin.radius + 28);
      } else if (pin.locked && pin.puzzleId) {
        ctx.fillStyle = CONFIG.COLORS.emerald;
        ctx.font = "700 8.5px Segoe UI, sans-serif";
        ctx.fillText(`KEY ${pin.puzzleKeyIndex}/${pin.puzzleTotalKeys} ✓`, 0, pin.radius + 28);
      }

      ctx.restore();
    }
  },

  /** Compact step-by-step tutorial panel teaching solenoid interaction on Level 1. */
  drawTutorialCard(ctx, level, time) {
    const tut = level.tutorial;
    if (!tut.active) {
      return;
    }
    if (tut.completed && tut.doneTimer <= 0) {
      return;
    }

    const cardX = 32;
    const cardY = 88;
    const cardW = 354;
    const cardH = tut.completed ? 66 : 92;

    ctx.save();
    ctx.fillStyle = tut.completed ? "rgba(14, 44, 34, 0.92)" : "rgba(11, 22, 31, 0.9)";
    ctx.strokeStyle = tut.completed ? CONFIG.COLORS.emerald : CONFIG.COLORS.cyan;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "left";
    if (tut.completed) {
      ctx.fillStyle = CONFIG.COLORS.emerald;
      ctx.font = "800 12px Segoe UI, sans-serif";
      ctx.fillText("TUTORIAL COMPLETE  ✓", cardX + 16, cardY + 26);
      ctx.fillStyle = "#dcffef";
      ctx.font = "600 12px Segoe UI, sans-serif";
      ctx.fillText("Pin sealed! Activate SOL-A1 and SOL-A2 next.", cardX + 16, cardY + 48);
      ctx.restore();
      return;
    }

    ctx.fillStyle = CONFIG.COLORS.cyan;
    ctx.font = "800 11px Segoe UI, sans-serif";
    ctx.fillText("TUTORIAL PUZZLE — SOLENOID SYNC", cardX + 16, cardY + 22);

    const step1Done = tut.reachedMachine;
    const step2Active = step1Done;

    ctx.font = "600 12px Segoe UI, sans-serif";
    ctx.fillStyle = step1Done ? CONFIG.COLORS.emerald : CONFIG.COLORS.text;
    ctx.fillText(
      `${step1Done ? "✓" : "1."} Approach SOL-T1 on the left floor`,
      cardX + 16,
      cardY + 44
    );

    const blink = 0.8 + 0.2 * Math.sin(time * 5);
    ctx.fillStyle = step2Active
      ? `rgba(244, 196, 125, ${blink.toFixed(3)})`
      : CONFIG.COLORS.textMuted;
    ctx.fillText(
      "2. Press [E] or Click when the needle hits GREEN",
      cardX + 16,
      cardY + 64
    );

    ctx.fillStyle = tut.hadMiss ? CONFIG.COLORS.hazardWarn : CONFIG.COLORS.textMuted;
    ctx.font = "600 11px Segoe UI, sans-serif";
    ctx.fillText(
      tut.hadMiss
        ? "Tip: Watch the glowing coil ring or bottom bar!"
        : "GREEN = 100% Instant Lock   AMBER = 50% Charge",
      cardX + 16,
      cardY + 82
    );

    ctx.restore();
  },

  drawPulseEffects(ctx, pulseSystem) {
    for (const wave of pulseSystem.waves) {
      const alpha = 1 - wave.age / wave.life;
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.strokeStyle = wave.color;
      ctx.lineWidth = 4 * alpha + 1.5;
      ctx.beginPath();
      ctx.arc(wave.x, wave.y, wave.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const item of pulseSystem.floatingTexts) {
      const alpha = 1 - item.age / item.life;
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.font = "800 14px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#091016";
      ctx.fillText(item.text, item.x + 1, item.y + 1);
      ctx.fillStyle = item.color;
      ctx.fillText(item.text, item.x, item.y);
      ctx.restore();
    }
  },

  drawMouseReticle(ctx, player, mouse, active) {
    if (!active || !mouse.inside) {
      return;
    }

    // Subtle aim tether when cursor is within extended pulse reach
    const dist = distance(player.centerX, player.centerY, mouse.x, mouse.y);
    if (dist <= CONFIG.PLAYER.PULSE_RANGE_MOUSE_ORIGIN) {
      ctx.save();
      ctx.strokeStyle = "rgba(92, 225, 255, 0.22)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(player.centerX, player.centerY);
      ctx.lineTo(mouse.x, mouse.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    ctx.save();
    ctx.strokeStyle = dist <= CONFIG.PLAYER.PULSE_RANGE_MOUSE_ORIGIN
      ? "rgba(92, 225, 255, 0.85)"
      : "rgba(158, 179, 194, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mouse.x - 14, mouse.y);
    ctx.lineTo(mouse.x - 6, mouse.y);
    ctx.moveTo(mouse.x + 6, mouse.y);
    ctx.lineTo(mouse.x + 14, mouse.y);
    ctx.moveTo(mouse.x, mouse.y - 14);
    ctx.lineTo(mouse.x, mouse.y - 6);
    ctx.moveTo(mouse.x, mouse.y + 6);
    ctx.lineTo(mouse.x, mouse.y + 14);
    ctx.stroke();
    ctx.restore();
  },

  /** Draws manual emergency steam-bleed stations for fair active pressure management. */
  drawBleedStations(ctx, stations, targetBleed, pressure, time) {
    const isUrgent = pressure && pressure.getZone() !== "SAFE";
    for (const b of stations) {
      const ready = b.cooldown <= 0;
      const isTargeted = targetBleed === b;
      const pulse = 0.5 + 0.5 * Math.sin(time * 6);
      const accent = ready ? (isUrgent ? "#48ffc0" : CONFIG.COLORS.cyan) : "#627380";

      ctx.save();
      ctx.translate(b.x, b.y);

      // Gentle floor halo when ready and pressure is elevated
      if (ready && (isTargeted || isUrgent)) {
        ctx.fillStyle = isUrgent ? "rgba(62, 240, 168, 0.22)" : "rgba(92, 225, 255, 0.16)";
        ctx.beginPath();
        ctx.ellipse(0, 0, 32 + pulse * 6, 7, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Vertical steam standpipe column
      ctx.fillStyle = "#263440";
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-14, -46, 28, 46, [6, 6, 0, 0]);
      ctx.fill();
      ctx.stroke();

      // Base flange
      ctx.fillStyle = "#19232b";
      ctx.fillRect(-22, -8, 44, 8);

      // Rotating pressure release wheel
      ctx.save();
      ctx.translate(0, -28);
      ctx.rotate(b.ventFlash * 6);
      ctx.strokeStyle = ready ? "#ffd166" : "#5e6e7a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-11, 0);
      ctx.lineTo(11, 0);
      ctx.moveTo(0, -11);
      ctx.lineTo(0, 11);
      ctx.stroke();
      ctx.restore();

      // Cooldown recharge arc or READY indicator
      if (!ready) {
        const pct = 1 - b.cooldown / b.maxCooldown;
        ctx.strokeStyle = "rgba(92, 225, 255, 0.35)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, -28, 17, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
        ctx.stroke();

        ctx.fillStyle = "#9eb3c2";
        ctx.font = "700 9px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`RECHARGE ${Math.ceil(b.cooldown)}s`, 0, -54);
      } else {
        ctx.fillStyle = isTargeted ? "#0f382d" : "rgba(10, 20, 28, 0.88)";
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.roundRect(-48, -70, 96, 17, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isTargeted ? "#c7ffe6" : accent;
        ctx.font = "800 9.5px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(
          isTargeted ? `VENT ${CONFIG.PRESSURE.BLEED_RELIEF} [E]` : "BLEED VALVE",
          0,
          -58.5
        );
      }

      // Station label under base
      ctx.fillStyle = ready ? accent : "#6c7f8c";
      ctx.font = "700 9px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(b.id, 0, 11);

      ctx.restore();
    }
  },

  /** Draws collectible brass Relief Valves (additional Level 2 pressure-venting objective). */
  drawReliefValves(ctx, valves, time) {
    for (const v of valves) {
      if (v.collected) {
        continue;
      }
      const bobY = v.y + Math.sin(v.bobPhase) * 5;
      const pulse = 0.5 + 0.5 * Math.sin(time * 5 + v.bobPhase);

      ctx.save();
      ctx.translate(v.x, bobY);

      // Soft warm cyan/gold halo beacon
      const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 32 + pulse * 6);
      glow.addColorStop(0, "rgba(255, 214, 102, 0.55)");
      glow.addColorStop(0.55, "rgba(92, 225, 255, 0.25)");
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 32 + pulse * 6, 0, Math.PI * 2);
      ctx.fill();

      // Rotating brass valve wheel
      ctx.save();
      ctx.rotate(time * 0.9);
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 4; i += 1) {
        const a = (Math.PI * i) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * -14, Math.sin(a) * -14);
        ctx.lineTo(Math.cos(a) * 14, Math.sin(a) * 14);
        ctx.stroke();
      }
      ctx.restore();

      // Glowing core jewel
      ctx.fillStyle = CONFIG.COLORS.cyan;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();

      // Compact tag
      ctx.fillStyle = "#ffe59e";
      ctx.font = "800 9px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("VALVE (-12 PSI)", 0, -23);

      ctx.restore();
    }
  },

  /** Draws Level 2 briefing instructions & live objectives card in top-left playfield. */
  drawBriefingCard(ctx, level) {
    const lines = level.def.briefing;
    if (!Array.isArray(lines) || lines.length === 0) {
      return;
    }
    const cardX = 24;
    const cardY = 96;
    const showFull = level.briefingTimer > 0 && !level.allObjectivesComplete();
    const cardW = showFull ? 360 : 254;
    const cardH = showFull ? 88 : 42;

    ctx.save();
    ctx.fillStyle = level.allObjectivesComplete()
      ? "rgba(14, 48, 36, 0.92)"
      : "rgba(10, 20, 29, 0.88)";
    ctx.strokeStyle = level.allObjectivesComplete()
      ? CONFIG.COLORS.emerald
      : CONFIG.COLORS.brassLight;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = CONFIG.COLORS.brassLight;
    ctx.font = "800 10.5px Segoe UI, sans-serif";
    ctx.fillText(
      `SECTOR 2 OBJECTIVES  •  PINS ${level.lockedPinsCount}/${level.totalPins}  •  VALVES ${level.collectedValvesCount}/${level.totalValves}`,
      cardX + 12,
      cardY + 18
    );

    if (showFull) {
      ctx.fillStyle = "#ddeaf2";
      ctx.font = "600 11px Segoe UI, sans-serif";
      lines.forEach((line, i) => {
        ctx.fillText(line, cardX + 12, cardY + 38 + i * 17);
      });
    } else {
      ctx.fillStyle = level.allValvesCollected() ? CONFIG.COLORS.emerald : CONFIG.COLORS.cyan;
      ctx.font = "600 10.5px Segoe UI, sans-serif";
      ctx.fillText(
        level.allValvesCollected()
          ? "✓ All Relief Valves vented!"
          : `Find remaining Relief Valve (${level.totalValves - level.collectedValvesCount} left)`,
        cardX + 12,
        cardY + 34
      );
    }

    ctx.restore();
  },

  /** Draws subtle edge arrows when the next solenoid machine or final valve is off-screen. */
  drawOffscreenWaypoints(ctx, level, cameraX, time) {
    const target =
      level.getNextSequenceMachine() ||
      level.reliefValves.find((v) => !v.collected) ||
      null;
    if (!target) {
      return;
    }

    const screenX = target.x - cameraX;
    const isOffLeft = screenX < 36;
    const isOffRight = screenX > CONFIG.WIDTH - 36;
    if (!isOffLeft && !isOffRight) {
      return;
    }

    const isMachine = Array.isArray(target.pinIds);
    const label = isMachine ? `NEXT: ${target.id}` : `VALVE: ${target.id}`;
    const color = isMachine ? target.color : "#ffd166";
    const pulse = 0.78 + 0.22 * Math.sin(time * 6);
    const y = clamp(target.y - (isMachine ? 38 : 0), 175, 505);
    const x = isOffRight ? CONFIG.WIDTH - 96 : 96;

    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = "rgba(10, 18, 25, 0.9)";
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(x - 62, y - 15, 124, 30, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = "800 11px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(isOffRight ? `${label}  →` : `←  ${label}`, x, y + 4);
    ctx.restore();
  },

  drawLevelTransitionBanner(ctx, levelName, nextName) {
    ctx.save();
    ctx.fillStyle = "rgba(9, 16, 23, 0.86)";
    ctx.strokeStyle = CONFIG.COLORS.emerald;
    ctx.lineWidth = 2;
    const boxW = 600;
    const boxH = 136;
    const boxX = (CONFIG.WIDTH - boxW) / 2;
    const boxY = (CONFIG.HEIGHT - boxH) / 2 - 20;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = CONFIG.COLORS.emerald;
    ctx.font = "800 16px Segoe UI, sans-serif";
    ctx.fillText(`${levelName.toUpperCase()} SEALED`, CONFIG.WIDTH / 2, boxY + 40);

    ctx.fillStyle = CONFIG.COLORS.text;
    ctx.font = "700 26px Segoe UI, sans-serif";
    ctx.fillText(`Entering ${nextName} (Expanded Sector)`, CONFIG.WIDTH / 2, boxY + 76);

    ctx.fillStyle = CONFIG.COLORS.brassLight;
    ctx.font = "600 13px Segoe UI, sans-serif";
    ctx.fillText("Seal 5 Solenoids in sequence & collect 3 Relief Valves!", CONFIG.WIDTH / 2, boxY + 108);
    ctx.restore();
  },
};

const HUDRenderer = {
  /** Draws reserved HUD areas for Pin Lock Progress, Integrity, Level, Central Pressure Gauge, and Pulse Timing. */
  draw(ctx, level, player, pulseSystem, elapsedTime, showActiveDetails, activeMachine, pressureSystem, worldTime, cameraX = 0) {
    // 1. Top-left HUD area: PIN LOCK PROGRESS
    this._drawPanel(ctx, 24, 12, 330, 54);
    ctx.textAlign = "left";
    ctx.fillStyle = CONFIG.COLORS.brassLight;
    ctx.font = "700 11px Segoe UI, sans-serif";
    ctx.fillText("PIN LOCK PROGRESS", 38, 30);

    const lockedCount = level.lockedPinsCount;
    const totalCount = level.totalPins;
    ctx.fillStyle = CONFIG.COLORS.text;
    ctx.font = "800 15px Segoe UI, sans-serif";
    ctx.fillText(`${lockedCount} / ${totalCount}`, 38, 52);

    // Individual solenoid pin lock slots (auto-fit width for 3, 4, or 5 pins)
    const slotStartX = 96;
    const slotW = totalCount > 4 ? 30 : 34;
    const slotGap = totalCount > 4 ? 42 : 44;
    for (let i = 0; i < totalCount; i += 1) {
      const pin = level.pins[i];
      const sx = slotStartX + i * slotGap;
      const sy = 38;
      ctx.fillStyle = "#18242e";
      ctx.strokeStyle = pin.locked ? CONFIG.COLORS.emerald : "rgba(158, 179, 194, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(sx, sy, slotW, 16, 4);
      ctx.fill();
      ctx.stroke();

      if (pin.progress > 0) {
        ctx.fillStyle = pin.locked ? CONFIG.COLORS.emerald : CONFIG.COLORS.brassLight;
        const fillW = Math.round(((slotW - 4) * pin.progress) / 100);
        ctx.beginPath();
        ctx.roundRect(sx + 2, sy + 2, fillW, 12, 3);
        ctx.fill();
      }
    }

    // Compact Sector Radar bar for wide scrolling chambers (Level 2: 1920 px)
    if (showActiveDetails && level.worldWidth > CONFIG.WIDTH) {
      const rx = 24;
      const ry = 74;
      const rw = 330;
      const rh = 14;
      const scale = rw / level.worldWidth;

      ctx.fillStyle = "rgba(10, 18, 25, 0.85)";
      ctx.strokeStyle = "rgba(217, 154, 78, 0.42)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, 4);
      ctx.fill();
      ctx.stroke();

      // Visible camera viewport highlight box
      const vx = rx + (cameraX || 0) * scale;
      const vw = CONFIG.WIDTH * scale;
      ctx.fillStyle = "rgba(92, 225, 255, 0.14)";
      ctx.strokeStyle = "rgba(92, 225, 255, 0.55)";
      ctx.lineWidth = 1;
      ctx.fillRect(vx, ry + 1, vw, rh - 2);
      ctx.strokeRect(vx, ry + 1, vw, rh - 2);

      // Solenoid machine dots
      for (const m of level.machines) {
        ctx.fillStyle = m.complete ? CONFIG.COLORS.emerald : m.color;
        ctx.beginPath();
        ctx.arc(rx + m.x * scale, ry + rh / 2, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Uncollected relief valve diamonds
      for (const v of level.reliefValves) {
        if (v.collected) continue;
        ctx.fillStyle = "#ffd166";
        ctx.fillRect(rx + v.x * scale - 2, ry + rh / 2 - 2, 4, 4);
      }

      // Player marker
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(rx + player.centerX * scale, ry + rh / 2, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Top-center HUD area: LEVEL & INTEGRITY
    this._drawPanel(ctx, 374, 12, 466, 54);
    ctx.textAlign = "left";
    ctx.fillStyle = CONFIG.COLORS.cyan;
    ctx.font = "700 11px Segoe UI, sans-serif";
    ctx.fillText(`LEVEL ${level.def.id} OF ${LEVEL_DATA.length}`, 390, 30);

    ctx.fillStyle = CONFIG.COLORS.text;
    ctx.font = "800 16px Segoe UI, sans-serif";
    ctx.fillText(level.def.name, 390, 52);

    // Integrity bar
    const barX = 602;
    const barY = 39;
    const barW = 148;
    const barH = 14;
    const integrityRatio = clamp(player.integrity / CONFIG.PLAYER.MAX_INTEGRITY, 0, 1);
    ctx.fillStyle = CONFIG.COLORS.textMuted;
    ctx.font = "700 11px Segoe UI, sans-serif";
    ctx.fillText(`INTEGRITY  ${Math.round(player.integrity)}%`, barX, 30);

    ctx.fillStyle = "#17222b";
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 4);
    ctx.fill();
    ctx.fillStyle =
      integrityRatio > 0.5
        ? CONFIG.COLORS.emerald
        : integrityRatio > 0.25
          ? CONFIG.COLORS.hazardWarn
          : CONFIG.COLORS.hazard;
    if (integrityRatio > 0) {
      ctx.beginPath();
      ctx.roundRect(barX + 2, barY + 2, (barW - 4) * integrityRatio, barH - 4, 3);
      ctx.fill();
    }

    // Timer readout
    ctx.textAlign = "right";
    ctx.fillStyle = CONFIG.COLORS.textMuted;
    ctx.font = "700 11px Segoe UI, sans-serif";
    ctx.fillText("TIME", 824, 30);
    ctx.fillStyle = CONFIG.COLORS.text;
    ctx.font = "700 15px Consolas, monospace";
    ctx.fillText(formatTime(elapsedTime), 824, 52);

    // 3. Bottom-center reserved HUD area: PRESSURE PULSE TIMING
    const panelW = 620;
    const panelH = 84;
    const panelX = (CONFIG.WIDTH - panelW) / 2;
    const panelY = CONFIG.HEIGHT - panelH - 18;
    this._drawPanel(ctx, panelX, panelY, panelW, panelH);

    // Synchronize the HUD gauge directly with the active solenoid machine's active beat
    const activeBeat = activeMachine ? level.getActiveBeat(activeMachine) : null;
    const hudCenter = activeBeat ? activeBeat.center : 0.5;
    const hudOuterWidth = activeBeat ? activeBeat.outerWidth : pulseSystem.timing.outerWidth;
    const hudSweetWidth = activeBeat ? activeBeat.sweetWidth : pulseSystem.timing.sweetWidth;
    const hudNeedle = activeMachine ? activeMachine.needlePos : pulseSystem.needlePos;
    const hudQuality = activeMachine ? level.getMachineTimingQuality(activeMachine) : null;
    const beatTag =
      activeMachine && activeMachine.totalBeats > 1
        ? `  •  BEAT ${activeMachine.beatIndex + 1}/${activeMachine.totalBeats}`
        : "";
    const streakTag = pulseSystem.streak >= 2 ? `  •  x${pulseSystem.streak} STREAK` : "";
    const headerLabel = activeMachine
      ? `PRESSURE PULSE TIMING  •  ${activeMachine.id} → ${activeMachine.pinIds.join(" + ")}${beatTag}`
      : `PRESSURE PULSE TIMING${streakTag}`;

    ctx.textAlign = "left";
    ctx.fillStyle = activeMachine ? activeMachine.color : CONFIG.COLORS.brassLight;
    ctx.font = "700 12px Segoe UI, sans-serif";
    ctx.fillText(headerLabel, panelX + 20, panelY + 24);

    // Beat progress pips inside HUD panel when active machine has multiple beats
    if (activeMachine && activeMachine.totalBeats > 1) {
      const pipBaseX = panelX + panelW - 210;
      for (let b = 0; b < activeMachine.totalBeats; b += 1) {
        const filled = activeMachine.beatScore >= b + 0.99;
        const half = !filled && activeMachine.beatScore >= b + 0.49;
        ctx.fillStyle = filled
          ? CONFIG.COLORS.emerald
          : half
            ? CONFIG.COLORS.brassLight
            : "#192631";
        ctx.strokeStyle = filled ? "#c8ffe8" : activeMachine.color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(pipBaseX + b * 15, panelY + 20, 4.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.textAlign = "right";
    ctx.fillStyle = pulseSystem.lastResultColor;
    ctx.font = "800 12px Segoe UI, sans-serif";
    ctx.fillText(pulseSystem.lastResultLabel, panelX + panelW - 20, panelY + 24);

    // Timing track
    const trackX = panelX + 20;
    const trackY = panelY + 37;
    const trackW = panelW - 40;
    const trackH = 22;

    ctx.fillStyle = "#16212a";
    ctx.strokeStyle =
      hudQuality === "sweet"
        ? CONFIG.COLORS.emerald
        : hudQuality === "outer"
          ? CONFIG.COLORS.brassLight
          : "rgba(158, 179, 194, 0.35)";
    ctx.lineWidth = hudQuality === "sweet" ? 2.2 : 1.5;
    ctx.beginPath();
    ctx.roundRect(trackX, trackY, trackW, trackH, 6);
    ctx.fill();
    ctx.stroke();

    // Shiftable outer valid band (GOOD) & sweet spot zone (PERFECT)
    const outerW = Math.min(trackW - 4, trackW * hudOuterWidth);
    const sweetW = Math.min(trackW - 4, trackW * hudSweetWidth);
    const outerX = clamp(
      trackX + hudCenter * trackW - outerW / 2,
      trackX + 2,
      trackX + trackW - outerW - 2
    );
    const sweetX = clamp(
      trackX + hudCenter * trackW - sweetW / 2,
      trackX + 2,
      trackX + trackW - sweetW - 2
    );

    ctx.fillStyle = hudQuality === "outer" ? "rgba(244, 196, 125, 0.56)" : "rgba(217, 154, 78, 0.38)";
    ctx.fillRect(outerX, trackY + 2, outerW, trackH - 4);

    ctx.fillStyle = hudQuality === "sweet" ? "rgba(72, 255, 192, 0.88)" : "rgba(62, 240, 168, 0.65)";
    ctx.fillRect(sweetX, trackY + 2, sweetW, trackH - 4);

    // Center tick line aligned with the active beat window
    const centerTickX = clamp(trackX + hudCenter * trackW, trackX + 8, trackX + trackW - 8);
    ctx.strokeStyle = "#e8fff5";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(centerTickX, trackY - 3);
    ctx.lineTo(centerTickX, trackY + trackH + 3);
    ctx.stroke();

    // Moving needle indicator
    const needleX = trackX + hudNeedle * trackW;
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = hudQuality === "sweet" ? CONFIG.COLORS.emerald : CONFIG.COLORS.cyan;
    ctx.shadowBlur = hudQuality === "sweet" ? 14 : 10;
    ctx.beginPath();
    ctx.roundRect(needleX - 3.5, trackY - 5, 7, trackH + 10, 3);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Compact legend under track
    ctx.textAlign = "left";
    ctx.fillStyle = CONFIG.COLORS.textMuted;
    ctx.font = "600 11px Segoe UI, sans-serif";
    ctx.fillText(
      activeMachine && pulseSystem.streak >= 2
        ? `GREEN: Full Beat   AMBER: Half Beat   •   Streak x${pulseSystem.streak}`
        : "GREEN: Full Beat (PERFECT)   AMBER: Half Beat (GOOD)",
      trackX,
      panelY + 75
    );

    ctx.textAlign = "right";
    ctx.fillText(
      showActiveDetails ? "Trigger: [E] / [F] / [Shift] / Left Click" : "Ready",
      trackX + trackW,
      panelY + 75
    );
    // 4. Top-right Activation Sequence strip (auto-fits 3, 4, or 5 machines)
    if (showActiveDetails && level.machines.length > 0) {
      const chipW = level.machines.length > 4 ? 88 : 104;
      const chipH = 26;
      const gap = level.machines.length > 4 ? 10 : 14;
      const totalStripW = level.machines.length * chipW + (level.machines.length - 1) * gap;
      const padX = 12;
      const stripW = totalStripW + padX * 2;
      const stripX = CONFIG.WIDTH - 24 - stripW;
      const stripY = 86;

      this._drawPanel(ctx, stripX, stripY, stripW, 46);
      ctx.textAlign = "left";
      ctx.fillStyle = CONFIG.COLORS.textMuted;
      ctx.font = "700 9.5px Segoe UI, sans-serif";
      ctx.fillText("ACTIVATION SEQUENCE", stripX + padX, stripY + 13);

      for (let i = 0; i < level.machines.length; i += 1) {
        const m = level.machines[i];
        const status = level.getMachineStatus(m);
        const cx = stripX + padX + i * (chipW + gap);
        const cy = stripY + 17;
        const isCurrent = status === "NEXT" || status === "CHARGING";
        const chipBorder =
          m.complete
            ? CONFIG.COLORS.emerald
            : isCurrent
              ? m.color
              : "rgba(130, 150, 165, 0.35)";

        // Connecting sequence arrow between chips
        if (i > 0) {
          ctx.strokeStyle = "rgba(158, 179, 194, 0.45)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(cx - gap + 2, cy + chipH / 2);
          ctx.lineTo(cx - 3, cy + chipH / 2);
          ctx.stroke();
        }

        ctx.fillStyle = m.complete
          ? "rgba(22, 66, 52, 0.9)"
          : isCurrent
            ? "rgba(16, 30, 42, 0.96)"
            : "rgba(15, 22, 28, 0.72)";
        ctx.strokeStyle = chipBorder;
        ctx.lineWidth = isCurrent || m.complete ? 1.8 : 1;
        ctx.beginPath();
        ctx.roundRect(cx, cy, chipW, chipH, 5);
        ctx.fill();
        ctx.stroke();

        // Step dot
        ctx.fillStyle = m.complete ? CONFIG.COLORS.emerald : isCurrent ? m.color : "#4d606e";
        ctx.beginPath();
        ctx.arc(cx + 12, cy + chipH / 2, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#0b141c";
        ctx.font = "900 9.5px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(m.complete ? "✓" : String(m.step), cx + 12, cy + chipH / 2 + 3.2);

        // Machine ID & mini status text
        ctx.textAlign = "left";
        ctx.fillStyle = m.complete ? CONFIG.COLORS.emerald : isCurrent ? "#eef6fb" : "#7e93a2";
        ctx.font = "800 9.5px Segoe UI, sans-serif";
        ctx.fillText(m.id, cx + 25, cy + 12);

        ctx.fillStyle = m.complete ? "#9ef7d0" : isCurrent ? m.color : "#637685";
        ctx.font = "700 8px Segoe UI, sans-serif";
        ctx.fillText(status, cx + 25, cy + 21.5);
      }

      // Compact multi-solenoid Pin Lock Puzzle card right beneath sequence strip
      const puzzle = level.getActiveSequencePuzzle();
      if (puzzle) {
        const prog = level.getPuzzleProgress(puzzle);
        const shakeX = puzzle.errorFlash > 0.1 ? Math.sin(worldTime * 55) * puzzle.errorFlash * 5 : 0;
        const pCardW = Math.min(372, Math.max(300, stripW * 0.78));
        const pCardH = 54;
        const pCardX = CONFIG.WIDTH - 24 - pCardW + shakeX;
        const pCardY = stripY + 52;

        ctx.save();
        ctx.fillStyle = prog.solved
          ? "rgba(14, 48, 36, 0.92)"
          : puzzle.errorFlash > 0.1
            ? "rgba(56, 20, 18, 0.92)"
            : "rgba(10, 19, 27, 0.88)";
        ctx.strokeStyle = prog.solved
          ? CONFIG.COLORS.emerald
          : puzzle.errorFlash > 0.1
            ? CONFIG.COLORS.hazard
            : puzzle.correctFlash > 0.1
              ? "#72ffcb"
              : "rgba(217, 154, 78, 0.5)";
        ctx.lineWidth = puzzle.errorFlash > 0.1 || puzzle.correctFlash > 0.1 ? 2.2 : 1.3;
        ctx.beginPath();
        ctx.roundRect(pCardX, pCardY, pCardW, pCardH, 7);
        ctx.fill();
        ctx.stroke();

        // Title + tumbler completion counter
        ctx.textAlign = "left";
        ctx.fillStyle = prog.solved ? CONFIG.COLORS.emerald : CONFIG.COLORS.brassLight;
        ctx.font = "800 9.5px Segoe UI, sans-serif";
        ctx.fillText(`${puzzle.id}: ${puzzle.name.toUpperCase()}`, pCardX + 12, pCardY + 15);

        ctx.textAlign = "right";
        ctx.fillStyle = prog.solved ? CONFIG.COLORS.emerald : CONFIG.COLORS.text;
        ctx.font = "800 9.5px Consolas, monospace";
        ctx.fillText(`${prog.completed}/${prog.total} KEYS`, pCardX + pCardW - 12, pCardY + 15);

        // Individual glowing tumbler lock slots
        const tGap = 8;
        const tW = 54;
        const tH = 14;
        const tStartX = pCardX + 12;
        const tY = pCardY + 21;
        for (let i = 0; i < prog.machines.length; i += 1) {
          const km = prog.machines[i];
          const unlocked = level.isMachineComplete(km);
          const isNextKey = prog.nextRequired && prog.nextRequired.id === km.id;
          const tx = tStartX + i * (tW + tGap);
          ctx.fillStyle = unlocked ? "rgba(62, 240, 168, 0.25)" : "#15212b";
          ctx.strokeStyle = unlocked ? CONFIG.COLORS.emerald : isNextKey ? km.color : "rgba(130, 150, 165, 0.35)";
          ctx.lineWidth = unlocked || isNextKey ? 1.5 : 1;
          ctx.beginPath();
          ctx.roundRect(tx, tY, tW, tH, 4);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = unlocked ? CONFIG.COLORS.emerald : isNextKey ? km.color : "#7e93a2";
          ctx.font = "800 8px Segoe UI, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(unlocked ? `✓ ${km.id.slice(-2)}` : `K${i + 1}:${km.id.slice(-2)}`, tx + tW / 2, tY + 9.8);
        }

        // Clear instruction or immediate feedback message
        ctx.textAlign = "left";
        const showFeedback = puzzle.feedbackTimer > 0 && puzzle.lastFeedback;
        ctx.fillStyle = showFeedback
          ? puzzle.errorFlash > 0.1
            ? "#ff9b85"
            : CONFIG.COLORS.emerald
          : "#a9bfce";
        ctx.font = showFeedback ? "800 9px Segoe UI, sans-serif" : "600 9px Segoe UI, sans-serif";
        ctx.fillText(
          showFeedback ? puzzle.lastFeedback : puzzle.instruction,
          pCardX + 12,
          pCardY + 47
        );
        ctx.restore();
      }
    }

    // 5. Central Geothermal Pressure Gauge (SAFE / WARNING / CRITICAL)
    if (pressureSystem) {
      this.drawCentralPressureGauge(ctx, pressureSystem, worldTime || 0, showActiveDetails);
    }
  },

  /** Draws the central brass boiler pressure dial with live zone colors and action delta feedback. */
  drawCentralPressureGauge(ctx, pressure, time, showActiveDetails) {
    const zone = pressure.getZone();
    const zoneColor = pressure.getZoneColor();
    const isWarning = zone === "WARNING";
    const isCritical = zone === "CRITICAL";
    const cx = 576;
    const cy = 129;
    const radius = 41;
    const shakeX = isCritical ? Math.sin(time * 42) * 1.8 : 0;
    const shakeY = isCritical ? Math.cos(time * 38) * 1.0 : 0;

    // Subtle canvas-edge atmospheric warning glow when pressure reaches WARNING / CRITICAL
    if (showActiveDetails && (isWarning || isCritical)) {
      const pulse = 0.5 + 0.5 * Math.sin(pressure.criticalPulse);
      const edgeAlpha = isCritical ? 0.14 + pulse * 0.18 : 0.06 + pulse * 0.07;
      ctx.save();
      ctx.strokeStyle = isCritical
        ? `rgba(255, 94, 58, ${edgeAlpha.toFixed(3)})`
        : `rgba(255, 188, 66, ${edgeAlpha.toFixed(3)})`;
      ctx.lineWidth = isCritical ? 14 : 8;
      ctx.strokeRect(
        CONFIG.WALL_LEFT + 4,
        CONFIG.CEILING_Y + 4,
        CONFIG.WALL_RIGHT - CONFIG.WALL_LEFT - 8,
        CONFIG.FLOOR_Y - CONFIG.CEILING_Y - 8
      );
      ctx.restore();
    }

    ctx.save();
    ctx.translate(shakeX, shakeY);

    // Compact brass-trimmed backing housing mounted under top HUD
    const boxW = 204;
    const boxH = 74;
    const boxX = cx - boxW / 2;
    const boxY = 74;
    ctx.fillStyle = "rgba(10, 17, 24, 0.88)";
    ctx.strokeStyle = isCritical
      ? CONFIG.COLORS.hazard
      : isWarning
        ? CONFIG.COLORS.hazardWarn
        : "rgba(217, 154, 78, 0.52)";
    ctx.lineWidth = isCritical ? 2.4 : isWarning ? 2 : 1.5;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, [0, 0, 12, 12]);
    ctx.fill();
    ctx.stroke();

    // Critical outer halo bloom
    if (isCritical || pressure.flashTimer > 0.1) {
      const glowAlpha = isCritical
        ? 0.25 + 0.2 * Math.sin(pressure.criticalPulse)
        : pressure.flashTimer * 0.3;
      const halo = ctx.createRadialGradient(cx, cy - 10, 18, cx, cy - 10, 68);
      halo.addColorStop(0, zoneColor);
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.save();
      ctx.globalAlpha = glowAlpha;
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy - 10, 68, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Semicircular pressure scale arc (180° left -> 0° right)
    const startAngle = Math.PI;
    const endAngle = Math.PI * 2;
    const safeEnd = startAngle + Math.PI * (CONFIG.PRESSURE.WARNING_AT / 100);
    const warnEnd = startAngle + Math.PI * (CONFIG.PRESSURE.CRITICAL_AT / 100);

    // Dark track base
    ctx.lineWidth = 10;
    ctx.lineCap = "butt";
    ctx.strokeStyle = "#192631";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, startAngle, endAngle);
    ctx.stroke();

    // SAFE zone (0–55)
    ctx.strokeStyle = zone === "SAFE" ? "#3ef0a8" : "rgba(62, 240, 168, 0.45)";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, startAngle, safeEnd - 0.025);
    ctx.stroke();

    // WARNING zone (55–80)
    ctx.strokeStyle = zone === "WARNING" ? "#ffbc42" : "rgba(255, 188, 66, 0.45)";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, safeEnd + 0.025, warnEnd - 0.025);
    ctx.stroke();

    // CRITICAL zone (80–100)
    ctx.strokeStyle = zone === "CRITICAL" ? "#ff5e3a" : "rgba(255, 94, 58, 0.45)";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, warnEnd + 0.025, endAngle);
    ctx.stroke();

    // Crisp dial tick marks
    ctx.strokeStyle = "rgba(232, 244, 248, 0.55)";
    ctx.lineWidth = 1.3;
    for (let i = 0; i <= 10; i += 1) {
      const a = startAngle + (Math.PI * i) / 10;
      const innerR = i % 5 === 0 ? radius - 10 : radius - 7;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * innerR, cy + Math.sin(a) * innerR);
      ctx.lineTo(cx + Math.cos(a) * (radius + 5), cy + Math.sin(a) * (radius + 5));
      ctx.stroke();
    }

    // Smooth needle pointer
    const ratio = clamp(pressure.displayValue / CONFIG.PRESSURE.MAX, 0, 1);
    const needleAngle = startAngle + ratio * Math.PI;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(needleAngle) * (radius - 3), cy + Math.sin(needleAngle) * (radius - 3));
    ctx.stroke();

    // Brass pivot cap
    ctx.fillStyle = CONFIG.COLORS.brassLight;
    ctx.strokeStyle = "#0b141c";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Numeric PSI readout flanking inside housing
    ctx.textAlign = "left";
    ctx.fillStyle = CONFIG.COLORS.textMuted;
    ctx.font = "700 8.5px Segoe UI, sans-serif";
    ctx.fillText("PRESSURE", boxX + 12, boxY + 18);

    ctx.fillStyle = zoneColor;
    ctx.font = "900 18px Consolas, monospace";
    ctx.fillText(`${Math.round(pressure.value)}`, boxX + 12, boxY + 38);
    ctx.fillStyle = CONFIG.COLORS.textMuted;
    ctx.font = "700 8.5px Segoe UI, sans-serif";
    ctx.fillText(`PSI  +${pressure.ambientRate.toFixed(1)}/s`, boxX + 12, boxY + 51);

    // Right-side status zone & active consequence readout
    ctx.textAlign = "right";
    ctx.fillStyle = zoneColor;
    ctx.font = "900 10.5px Segoe UI, sans-serif";
    ctx.fillText(zone, boxX + boxW - 12, boxY + 20);

    const holdRatio = pressure.getHoldProgress();
    ctx.fillStyle = isCritical
      ? "#ffd0c4"
      : isWarning
        ? "#ffe6b0"
        : "#9eb3c2";
    ctx.font = "700 8.2px Segoe UI, sans-serif";
    if (holdRatio > 0) {
      const secsLeft = Math.max(0, CONFIG.PRESSURE.CRITICAL_HOLD_TIME - pressure.criticalHoldTimer);
      ctx.fillText("RELEASE IN", boxX + boxW - 12, boxY + 32);
      ctx.fillStyle = "#ff8566";
      ctx.font = "900 9.5px Consolas, monospace";
      ctx.fillText(`${secsLeft.toFixed(1)}s!`, boxX + boxW - 12, boxY + 43);
    } else if (isCritical) {
      ctx.fillText("VENTS +30%", boxX + boxW - 12, boxY + 32);
      ctx.fillText("PULSE/BLEED!", boxX + boxW - 12, boxY + 42);
    } else if (isWarning) {
      ctx.fillText("VENTS +15%", boxX + boxW - 12, boxY + 32);
      ctx.fillText("EASE PSI SOON", boxX + boxW - 12, boxY + 42);
    } else {
      ctx.fillText("STABLE", boxX + boxW - 12, boxY + 32);
      if (pressure.sealedCount > 0) {
        ctx.fillStyle = CONFIG.COLORS.emerald;
        ctx.fillText(`-${Math.round((1 - pressure.ambientRate / Math.max(0.01, pressure.baseAmbientRate)) * 100)}% RATE`, boxX + boxW - 12, boxY + 42);
      }
    }

    // Emergency 100 PSI hold countdown bar along bottom edge of gauge housing
    if (holdRatio > 0) {
      const hBarW = boxW - 24;
      const hBarX = boxX + 12;
      const hBarY = boxY + boxH - 8;
      ctx.fillStyle = "#2f1512";
      ctx.fillRect(hBarX, hBarY, hBarW, 4);
      ctx.fillStyle = CONFIG.COLORS.hazard;
      ctx.fillRect(hBarX, hBarY, hBarW * (1 - holdRatio), 4);
    }

    // Small cause-and-effect delta pill underneath dial (shows exactly how player actions moved pressure)
    if (showActiveDetails && pressure.feedbackTimer > 0 && pressure.lastDelta !== 0) {
      const isRelief = pressure.lastDelta < 0;
      const sign = isRelief ? "" : "+";
      const pillText = `${pressure.lastReason}  ${sign}${pressure.lastDelta} PSI`;
      const pillColor = isRelief ? CONFIG.COLORS.emerald : CONFIG.COLORS.hazard;
      const alpha = clamp(pressure.feedbackTimer / 0.45, 0, 1);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = "800 10px Segoe UI, sans-serif";
      const pillW = Math.max(128, ctx.measureText(pillText).width + 18);
      const pillY = boxY + boxH + 5;
      ctx.fillStyle = isRelief ? "rgba(14, 48, 36, 0.92)" : "rgba(52, 22, 16, 0.92)";
      ctx.strokeStyle = pillColor;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(cx - pillW / 2, pillY, pillW, 18, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pillColor;
      ctx.textAlign = "center";
      ctx.fillText(pillText, cx, pillY + 12.5);
      ctx.restore();
    }

    ctx.restore();
  },

  _drawPanel(ctx, x, y, w, h) {
    ctx.fillStyle = CONFIG.COLORS.hudPanel;
    ctx.strokeStyle = CONFIG.COLORS.hudBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
  },
};

function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/* -------------------------------------------------------------------------
   11. Game Controller & Main Loop
   ------------------------------------------------------------------------- */
class GeyserSolenoidGame {
  constructor() {
    this.canvas = document.getElementById("gameCanvas");
    this.ctx = this.canvas.getContext("2d");

    this.ui = {
      hudControls: document.getElementById("hudControls"),
      overlayStart: document.getElementById("overlayStart"),
      overlayPaused: document.getElementById("overlayPaused"),
      overlayWin: document.getElementById("overlayWin"),
      overlayGameOver: document.getElementById("overlayGameOver"),
      winStats: document.getElementById("winStats"),
      gameOverStats: document.getElementById("gameOverStats"),
      btnStart: document.getElementById("btnStart"),
      btnSelectL1: document.getElementById("btnSelectL1"),
      btnSelectL2: document.getElementById("btnSelectL2"),
      btnMute: document.getElementById("btnMute"),
      btnMutePaused: document.getElementById("btnMutePaused"),
      btnPause: document.getElementById("btnPause"),
      btnRestartTop: document.getElementById("btnRestartTop"),
      btnResume: document.getElementById("btnResume"),
      btnRestartPaused: document.getElementById("btnRestartPaused"),
      btnMenuFromPause: document.getElementById("btnMenuFromPause"),
      btnPlayAgain: document.getElementById("btnPlayAgain"),
      btnMenuFromWin: document.getElementById("btnMenuFromWin"),
      btnRetry: document.getElementById("btnRetry"),
      btnMenuFromOver: document.getElementById("btnMenuFromOver"),
    };

    this.state = new StateManager(GAME_STATES.START, (next) => this.syncOverlays(next));
    this.player = new Player();
    this.pulseSystem = new PressurePulseSystem();
    this.pressure = new GeothermalPressureSystem();
    this.particles = new ParticleSystem();
    this.sound = new SoundManager();
    this.feedback = new FeedbackSystem();
    this.prevPressureZone = "SAFE";

    this.levelIndex = 0;
    this.selectedStartLevel = 0;
    this.level = new LevelRuntime(LEVEL_DATA[0]);
    this.cameraX = 0;
    this.worldTime = 0;
    this.runTime = 0;
    this.perfectLocks = 0;
    this.totalPinsLocked = 0;
    this.valvesCollected = 0;
    this.transitionTimer = 0;
    this.lastFrameTime = 0;

    this.input = new InputManager(this.canvas, {
      onPulseRequested: (source) => this.handlePulseInput(source),
      onPauseToggle: () => this.togglePause(),
      onMuteToggle: () => this.toggleMute(),
      onRestartRequested: () => this.handleRestartShortcut(),
      onConfirmKey: () => this.handleConfirmKey(),
    });

    this.bindUIEvents();
    this.syncMuteButtons();
    this.loadLevel(0, false);
    this.syncOverlays(this.state.current);

    this.lastFrameTime = performance.now();
    this._loop = this.loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  bindUIEvents() {
    const blurAndRun = (button, action) => {
      button.addEventListener("click", () => {
        button.blur();
        action();
      });
    };

    blurAndRun(this.ui.btnStart, () => this.startNewGame(this.selectedStartLevel));
    blurAndRun(this.ui.btnSelectL1, () => this.selectStartLevel(0));
    blurAndRun(this.ui.btnSelectL2, () => this.selectStartLevel(1));
    blurAndRun(this.ui.btnMute, () => this.toggleMute());
    blurAndRun(this.ui.btnMutePaused, () => this.toggleMute());
    blurAndRun(this.ui.btnPause, () => this.togglePause());
    blurAndRun(this.ui.btnRestartTop, () => this.restartCurrentLevel());
    blurAndRun(this.ui.btnResume, () => this.resumeGame());
    blurAndRun(this.ui.btnRestartPaused, () => this.restartCurrentLevel());
    blurAndRun(this.ui.btnMenuFromPause, () => this.returnToMenu());
    blurAndRun(this.ui.btnPlayAgain, () => this.startNewGame());
    blurAndRun(this.ui.btnMenuFromWin, () => this.returnToMenu());
    blurAndRun(this.ui.btnRetry, () => this.restartCurrentLevel());
    blurAndRun(this.ui.btnMenuFromOver, () => this.returnToMenu());
  }

  syncOverlays(currentState) {
    const show = (el, visible) => {
      el.classList.toggle("is-hidden", !visible);
    };

    show(this.ui.overlayStart, currentState === GAME_STATES.START);
    show(this.ui.overlayPaused, currentState === GAME_STATES.PAUSED);
    show(this.ui.overlayWin, currentState === GAME_STATES.WIN);
    show(this.ui.overlayGameOver, currentState === GAME_STATES.GAME_OVER);
    show(this.ui.hudControls, currentState === GAME_STATES.PLAYING);
  }

  selectStartLevel(index) {
    this.selectedStartLevel = clamp(index, 0, LEVEL_DATA.length - 1);
    const l1 = this.selectedStartLevel === 0;
    if (this.ui.btnSelectL1) {
      this.ui.btnSelectL1.classList.toggle("is-selected", l1);
      this.ui.btnSelectL1.setAttribute("aria-pressed", l1 ? "true" : "false");
    }
    if (this.ui.btnSelectL2) {
      this.ui.btnSelectL2.classList.toggle("is-selected", !l1);
      this.ui.btnSelectL2.setAttribute("aria-pressed", !l1 ? "true" : "false");
    }
    this.loadLevel(this.selectedStartLevel, false);
  }

  startNewGame(startIndex = 0) {
    this.runTime = 0;
    this.perfectLocks = 0;
    this.totalPinsLocked = 0;
    this.valvesCollected = 0;
    this.loadLevel(startIndex, true);
    this.state.setState(GAME_STATES.PLAYING);
    this.canvas.focus();
  }

  restartCurrentLevel() {
    this.loadLevel(this.levelIndex, true);
    this.state.setState(GAME_STATES.PLAYING);
    this.canvas.focus();
  }

  returnToMenu() {
    this.loadLevel(0, false);
    this.state.setState(GAME_STATES.START);
  }

  togglePause() {
    if (this.state.is(GAME_STATES.PLAYING)) {
      this.input.clearHeldInputs();
      this.state.setState(GAME_STATES.PAUSED);
    } else if (this.state.is(GAME_STATES.PAUSED)) {
      this.resumeGame();
    }
  }

  resumeGame() {
    if (this.state.is(GAME_STATES.PAUSED)) {
      this.state.setState(GAME_STATES.PLAYING);
      this.canvas.focus();
    }
  }

  handleRestartShortcut() {
    if (
      this.state.is(GAME_STATES.PLAYING) ||
      this.state.is(GAME_STATES.PAUSED) ||
      this.state.is(GAME_STATES.GAME_OVER)
    ) {
      this.restartCurrentLevel();
    } else if (this.state.is(GAME_STATES.WIN)) {
      this.startNewGame();
    }
  }

  handleConfirmKey() {
    if (this.state.is(GAME_STATES.START)) {
      this.startNewGame(this.selectedStartLevel);
    } else if (this.state.is(GAME_STATES.WIN)) {
      this.startNewGame(0);
    } else if (this.state.is(GAME_STATES.GAME_OVER)) {
      this.restartCurrentLevel();
    } else if (this.state.is(GAME_STATES.PAUSED)) {
      this.resumeGame();
    }
  }

  getWorldMouse() {
    return {
      x: this.input.mouse.x + this.cameraX,
      y: this.input.mouse.y,
      inside: this.input.mouse.inside,
      down: this.input.mouse.down,
    };
  }

  getMaxCameraX() {
    return Math.max(0, this.level.worldWidth - CONFIG.WIDTH);
  }

  toggleMute() {
    this.sound.toggleMute();
    this.syncMuteButtons();
    if (this.state.is(GAME_STATES.PLAYING)) {
      this.feedback.showToast(
        this.sound.muted ? "SOUND MUTED" : "SOUND ENABLED",
        "Press [M] to toggle anytime",
        this.sound.muted ? CONFIG.COLORS.textMuted : CONFIG.COLORS.cyan,
        1.5
      );
    }
  }

  syncMuteButtons() {
    const label = this.sound.muted ? "SFX: Off" : "SFX: On";
    const pressed = this.sound.muted ? "true" : "false";
    for (const btn of [this.ui.btnMute, this.ui.btnMutePaused]) {
      if (!btn) continue;
      btn.textContent = label;
      btn.setAttribute("aria-pressed", pressed);
      btn.classList.toggle("is-muted", this.sound.muted);
    }
  }

  loadLevel(index, clearEffects) {
    this.levelIndex = clamp(index, 0, LEVEL_DATA.length - 1);
    const levelDef = LEVEL_DATA[this.levelIndex];
    this.level = new LevelRuntime(levelDef);
    this.cameraX = 0;
    this.player.reset(levelDef.spawn.x, levelDef.spawn.y);
    ensureUnstuck(this.player, this.level.platforms, this.level.worldWidth);
    this.pulseSystem.reset(levelDef.timing);
    this.pressure.reset(
      levelDef.id === 2 ? CONFIG.PRESSURE.START_L2 : CONFIG.PRESSURE.START_L1,
      levelDef.id === 2 ? CONFIG.PRESSURE.AMBIENT_RATE_L2 : CONFIG.PRESSURE.AMBIENT_RATE_L1
    );
    this.prevPressureZone = this.pressure.getZone();
    if (this.feedback) {
      this.feedback.reset();
    }
    this.transitionTimer = 0;
    this.input.clearHeldInputs();
    if (clearEffects) {
      this.particles.clear();
    }
  }

  applyPinLockProgress(pin, gain, isSweet, sourceMachine) {
    if (!pin || pin.locked) {
      return;
    }

    pin.progress = Math.min(100, pin.progress + gain);
    pin.lockFlash = 1;

    if (pin.progress >= 100) {
      pin.locked = true;
      if (sourceMachine) {
        sourceMachine.complete = this.level.isMachineComplete(sourceMachine);
      }
      this.totalPinsLocked += 1;
      if (isSweet) {
        this.perfectLocks += 1;
      }
      const sealedCount = this.level.machines.filter((m) => m.complete).length;
      this.pressure.setSealedCount(sealedCount);
      this.pressure.adjust(CONFIG.PRESSURE.LOCK_BONUS_RELIEF, `${pin.id} SEALED`);
      this.sound.playPinLock();
      this.feedback.addFlash(CONFIG.COLORS.emerald, 0.12, 0.2);
      this.feedback.showToast(`${pin.id} LOCKED`, `${CONFIG.PRESSURE.LOCK_BONUS_RELIEF} PSI`, CONFIG.COLORS.emerald, 1.9);

      // Trigger multi-solenoid sequence puzzle progress & completion bonus
      if (sourceMachine && sourceMachine.puzzleId) {
        const puzzle = this.level.recordPuzzleFeedback(sourceMachine, true);
        if (puzzle && puzzle.solved) {
          this.sound.playVaultSolved();
          this.feedback.addFlash(CONFIG.COLORS.emerald, 0.2, 0.3);
          this.feedback.showToast(`${puzzle.id} SEALED!`, `Bonus ${puzzle.rewardRelief || -8} PSI`, CONFIG.COLORS.emerald, 2.5);
          this.pressure.adjust(puzzle.rewardRelief || -8, `${puzzle.id} SEALED`);
          this.pulseSystem.addText(pin.x, pin.y - 58, `${puzzle.id} SEALED! (${puzzle.rewardRelief || -8} PSI)`, CONFIG.COLORS.emerald);
        } else if (puzzle) {
          const prog = this.level.getPuzzleProgress(puzzle);
          this.pulseSystem.addText(pin.x, pin.y - 56, `KEY ${prog.completed}/${prog.total}!`, sourceMachine.color);
        }
      }
      this.pulseSystem.lastResultLabel = isSweet ? "PERFECT LOCK!" : "PIN LOCKED!";
      this.pulseSystem.lastResultColor = CONFIG.COLORS.emerald;
      this.pulseSystem.addWave(pin.x, pin.y, 108, CONFIG.COLORS.emerald);
      this.pulseSystem.addText(pin.x, pin.y - 34, "LOCKED!", CONFIG.COLORS.emerald);
      this.particles.spawnBurst(pin.x, pin.y, 20, CONFIG.COLORS.emerald, 220);

      if (sourceMachine && sourceMachine.isTutorial && !this.level.tutorial.completed) {
        this.level.tutorial.completed = true;
        this.level.tutorial.step = "done";
        this.level.tutorial.doneTimer = CONFIG.PULSE.TUTORIAL_DONE_DISPLAY;
      }

      if (this.checkLevelObjectives()) {
        return;
      } else if (this.level.allPinsLocked() && !this.level.allValvesCollected()) {
        this.pulseSystem.lastResultLabel = "VALVES REMAINING!";
        this.pulseSystem.lastResultColor = "#ffd166";
        this.pulseSystem.addText(pin.x, pin.y - 54, "COLLECT RELIEF VALVES!", "#ffd166");
      }
    } else {
      this.pulseSystem.lastResultLabel = "PARTIAL LOCK (50%)";
      this.pulseSystem.lastResultColor = CONFIG.COLORS.brassLight;
      this.pulseSystem.addWave(pin.x, pin.y, 82, CONFIG.COLORS.brassLight);
      this.pulseSystem.addText(pin.x, pin.y - 34, "+50% LOCK", CONFIG.COLORS.brassLight);
      this.particles.spawnBurst(pin.x, pin.y, 12, CONFIG.COLORS.brassLight, 160);
    }
  }

  handlePulseInput(source) {
    if (!this.state.is(GAME_STATES.PLAYING) || this.transitionTimer > 0) {
      return;
    }
    if (this.pulseSystem.cooldown > 0) {
      return;
    }

    const worldMouse = this.getWorldMouse();
    const targetMachine = findTargetMachine(this.player, this.level, worldMouse);
    const targetBleed = findTargetBleedStation(this.player, this.level, worldMouse);
    const targetPin = findTargetPin(this.player, this.level, worldMouse);

    // 0. If player stands at/clicks a ready Bleed Valve and not a solenoid, vent cleanly!
    if (targetBleed && (!targetMachine || !this.level.isMachineUnlockedInSequence(targetMachine))) {
      targetBleed.cooldown = targetBleed.maxCooldown;
      targetBleed.ventFlash = 1;
      this.pulseSystem.cooldown = CONFIG.PULSE.COOLDOWN;
      this.pulseSystem.feedbackTimer = 0.9;
      this.pressure.adjust(CONFIG.PRESSURE.BLEED_RELIEF, `${targetBleed.id} VENT`);
      this.sound.playBleed();
      this.feedback.addShake(3.5, 0.18);
      this.feedback.showToast("PRESSURE VENTED", `${targetBleed.id}  ${CONFIG.PRESSURE.BLEED_RELIEF} PSI`, CONFIG.COLORS.cyan, 2.0);
      this.pulseSystem.lastResultLabel = `PRESSURE VENTED (${CONFIG.PRESSURE.BLEED_RELIEF} PSI)`;
      this.pulseSystem.lastResultColor = CONFIG.COLORS.emerald;
      this.pulseSystem.addWave(targetBleed.x, targetBleed.y - 28, 112, CONFIG.COLORS.emerald);
      this.pulseSystem.addText(
        targetBleed.x,
        targetBleed.y - 68,
        `${CONFIG.PRESSURE.BLEED_RELIEF} PSI VENTED`,
        CONFIG.COLORS.emerald
      );
      this.particles.spawnBurst(targetBleed.x, targetBleed.y - 34, 18, "rgba(155, 244, 255, 0.85)", 200);
      this.checkLevelObjectives();
      return;
    }

    // Sync timing evaluation with the targeted solenoid machine when present
    const timingQuality = targetMachine
      ? this.level.getMachineTimingQuality(targetMachine)
      : this.pulseSystem.evaluateTiming();

    this.pulseSystem.cooldown = CONFIG.PULSE.COOLDOWN;
    this.pulseSystem.feedbackTimer = 0.9;
    this.player.pulseGlow = 1;

    // 1. Primary interaction: activating an interactive solenoid machine
    if (targetMachine) {
      // Enforce required activation sequence with clear friendly feedback + puzzle shake
      if (!this.level.isMachineUnlockedInSequence(targetMachine)) {
        const nextMachine = this.level.getNextSequenceMachine();
        targetMachine.missFlash = 1;
        const msg = nextMachine
          ? `WRONG ORDER! DO ${nextMachine.id} FIRST (#${nextMachine.step})`
          : "SEQUENCE LOCKED";
        this.level.recordPuzzleFeedback(targetMachine, false, msg);
        this.pressure.adjust(6, "WRONG ORDER");
        this.sound.playWrongOrder();
        this.feedback.addShake(4.5, 0.18);
        this.feedback.addFlash(CONFIG.COLORS.hazard, 0.12, 0.18);
        this.feedback.showToast("WRONG SEQUENCE", msg, CONFIG.COLORS.hazardWarn, 2.4);
        this.pulseSystem.lastResultLabel = msg;
        this.pulseSystem.lastResultColor = CONFIG.COLORS.hazard;
        this.pulseSystem.addWave(targetMachine.x, targetMachine.coilY, 78, CONFIG.COLORS.hazard);
        this.pulseSystem.addText(
          targetMachine.x,
          targetMachine.y - 78,
          `${msg} (+6 PSI)`,
          CONFIG.COLORS.hazard
        );
        return;
      }

      if (timingQuality === "miss") {
        targetMachine.missFlash = 1;
        this.pulseSystem.streak = 0;
        this.pulseSystem.cooldown = CONFIG.PULSE.MISS_COOLDOWN;
        if (targetMachine.isTutorial) {
          this.level.tutorial.hadMiss = true;
        }
        const dir = this.level.getMachineMissDirection(targetMachine);
        const overpressured = this.pressure.adjust(CONFIG.PRESSURE.MISS_SPIKE, "MISS SPIKE");
        this.sound.playMiss();
        this.feedback.addShake(3.5, 0.15);
        this.feedback.showToast(`TIMING MISS (TOO ${dir})`, `+${CONFIG.PRESSURE.MISS_SPIKE} PSI`, CONFIG.COLORS.hazard, 1.8);
        this.pulseSystem.lastResultLabel = `TOO ${dir}!`;
        this.pulseSystem.lastResultColor = CONFIG.COLORS.hazard;
        this.pulseSystem.addWave(targetMachine.x, targetMachine.coilY, 92, CONFIG.COLORS.hazard);
        this.pulseSystem.addText(
          targetMachine.x,
          targetMachine.y - 76,
          `TOO ${dir} (+${CONFIG.PRESSURE.MISS_SPIKE} PSI)`,
          CONFIG.COLORS.hazard
        );
        this.particles.spawnBurst(
          targetMachine.x,
          targetMachine.coilY,
          10,
          CONFIG.COLORS.hazard,
          120
        );
        if (overpressured) {
          this.handleOverpressure();
        }
        return;
      }

      const isSweet = timingQuality === "sweet";
      const pulseColor = isSweet ? CONFIG.COLORS.emerald : CONFIG.COLORS.brassLight;
      this.pulseSystem.streak += 1;
      targetMachine.activationFlash = 1;
      this.pressure.adjust(
        isSweet ? CONFIG.PRESSURE.PERFECT_RELIEF : CONFIG.PRESSURE.GOOD_RELIEF,
        `${targetMachine.id} ${isSweet ? "PERFECT" : "GOOD"}`
      );
      if (isSweet) {
        this.sound.playPerfect();
        this.feedback.addShake(2.5, 0.1);
      } else {
        this.sound.playGood();
      }

      const beatState = this.level.advanceMachineBeat(targetMachine, timingQuality);
      const streakSuffix = this.pulseSystem.streak >= 2 ? ` x${this.pulseSystem.streak}` : "";

      this.pulseSystem.addWave(targetMachine.x, targetMachine.coilY, 128, pulseColor);
      this.pulseSystem.addText(
        targetMachine.x,
        targetMachine.y - 82,
        beatState.finished
          ? isSweet
            ? `SYNC PERFECT!${streakSuffix}`
            : "LOCK PULSE SENT!"
          : beatState.beatAdvanced
            ? `BEAT ${beatState.beatNumber}/${targetMachine.totalBeats}!`
            : "GOOD (+50% BEAT)",
        pulseColor
      );
      this.particles.spawnBurst(targetMachine.x, targetMachine.coilY, 16, pulseColor, 185);
      this.pulseSystem.lastResultLabel = beatState.finished
        ? isSweet
          ? `MACHINE SYNCED!${streakSuffix}`
          : "FINAL SURGE SENT!"
        : beatState.beatAdvanced
          ? `BEAT ${beatState.beatNumber}/${targetMachine.totalBeats} NEXT`
          : `CHARGE ${beatState.percent}%`;
      this.pulseSystem.lastResultColor = pulseColor;

      // Sync pin progress along the conduit cable(s) via a glowing energy pulse
      const linkedPins = this.level.getLinkedPins(targetMachine).filter((p) => !p.locked);
      for (const pin of linkedPins) {
        const targetPercent = beatState.percent;
        this.level.emitCablePulse(targetMachine, pin, pulseColor, () => {
          const delta = Math.max(0, targetPercent - pin.progress);
          this.applyPinLockProgress(pin, delta, isSweet, targetMachine);
        });
      }
      return;
    }

    // 2. Fallback direct magnetic pin pulse (if player stands right next to a pin)
    const waveOriginX =
      source === "mouse" && targetPin && worldMouse.inside
        ? targetPin.x
        : this.player.centerX;
    const waveOriginY =
      source === "mouse" && targetPin && worldMouse.inside
        ? targetPin.y
        : this.player.centerY;

    if (timingQuality === "miss") {
      this.pulseSystem.lastResultLabel = "TIMING MISS";
      this.pulseSystem.lastResultColor = CONFIG.COLORS.hazard;
      this.pulseSystem.addWave(this.player.centerX, this.player.centerY, 85, CONFIG.COLORS.hazard);
      this.pulseSystem.addText(
        this.player.centerX,
        this.player.y - 12,
        "MISS",
        CONFIG.COLORS.hazard
      );
      this.particles.spawnBurst(this.player.centerX, this.player.centerY, 8, CONFIG.COLORS.hazard, 110);
      return;
    }

    const isSweet = timingQuality === "sweet";
    const pulseColor = isSweet ? CONFIG.COLORS.emerald : CONFIG.COLORS.brassLight;
    this.pulseSystem.addWave(waveOriginX, waveOriginY, 120, pulseColor);

    if (!targetPin) {
      this.pulseSystem.lastResultLabel = isSweet ? "GOOD PULSE (NO MACHINE)" : "PULSE (NO MACHINE)";
      this.pulseSystem.lastResultColor = pulseColor;
      this.pulseSystem.addText(
        this.player.centerX,
        this.player.y - 12,
        "APPROACH SOLENOID",
        CONFIG.COLORS.textMuted
      );
      return;
    }

    const gain = isSweet ? CONFIG.PULSE.SWEET_PROGRESS : CONFIG.PULSE.OUTER_PROGRESS;
    const linkedMachine =
      this.level.machines.find((m) => m.id === targetPin.machineId) || null;
    if (linkedMachine && !this.level.isMachineUnlockedInSequence(linkedMachine)) {
      const nextMachine = this.level.getNextSequenceMachine();
      const msg = nextMachine
        ? `ACTIVATE ${nextMachine.id} FIRST (#${nextMachine.step})`
        : "SEQUENCE LOCKED";
      this.pulseSystem.lastResultLabel = msg;
      this.pulseSystem.lastResultColor = CONFIG.COLORS.hazardWarn;
      this.pulseSystem.addText(targetPin.x, targetPin.y - 34, msg, CONFIG.COLORS.hazardWarn);
      return;
    }
    this.applyPinLockProgress(targetPin, gain, isSweet, linkedMachine);
  }

  checkLevelObjectives() {
    if (this.level.allObjectivesComplete(this.pressure)) {
      this.handleLevelComplete();
      return true;
    }
    if (
      this.level.allPinsLocked() &&
      this.level.allValvesCollected() &&
      this.pressure.getZone() === "CRITICAL"
    ) {
      this.feedback.showToast(
        "PRESSURE CRITICAL!",
        "Use a Bleed Valve to stabilize & seal sector",
        CONFIG.COLORS.hazard,
        2.4
      );
    }
    return false;
  }

  handleLevelComplete() {
    this.sound.playWin();
    if (this.levelIndex < LEVEL_DATA.length - 1) {
      this.transitionTimer = CONFIG.LEVEL_TRANSITION_DELAY;
      this.feedback.showToast(`${this.level.def.name.toUpperCase()} SEALED`, "Advancing to Core Manifold", CONFIG.COLORS.emerald, 2.4);
    } else {
      this.ui.winStats.textContent =
        `Cleared all ${LEVEL_DATA.length} levels • Pins locked: ${this.totalPinsLocked} ` +
        `• Valves: ${this.valvesCollected} • Perfect locks: ${this.perfectLocks} • Time: ${formatTime(this.runTime)}`;
      this.input.clearHeldInputs();
      this.state.setState(GAME_STATES.WIN);
    }
  }

  handleOverpressure() {
    this.pressure.triggerOverpressureRelease();
    this.sound.playOverpressure();
    this.feedback.addShake(9, 0.36);
    this.feedback.addFlash(CONFIG.COLORS.hazard, 0.25, 0.35);
    this.feedback.showToast("OVERPRESSURE VENT!", `-${CONFIG.PRESSURE.OVERPRESSURE_DAMAGE} Integrity • Reset to ${CONFIG.PRESSURE.OVERPRESSURE_RESET} PSI`, CONFIG.COLORS.hazard, 2.8);
    this.player.invulnTimer = 0; // Emergency steam blast affects integrity directly
    this.player.applyDamage(CONFIG.PRESSURE.OVERPRESSURE_DAMAGE, CONFIG.WIDTH / 2);
    this.pulseSystem.addWave(576, 118, 175, CONFIG.COLORS.hazard);
    this.pulseSystem.addText(
      this.player.centerX,
      this.player.y - 18,
      `OVERPRESSURE! -${CONFIG.PRESSURE.OVERPRESSURE_DAMAGE}`,
      CONFIG.COLORS.hazard
    );
    this.particles.spawnBurst(576, 129, 24, CONFIG.COLORS.hazard, 240);
    if (this.player.integrity <= 0) {
      this.triggerGameOver();
    }
  }

  triggerGameOver() {
    this.sound.playGameOver();
    this.ui.gameOverStats.textContent =
      `Level ${this.level.def.id} (${this.level.def.name}) • ` +
      `Pins locked: ${this.level.lockedPinsCount}/${this.level.totalPins} • ` +
      `Pressure: ${Math.round(this.pressure.value)} PSI • ` +
      `Time: ${formatTime(this.runTime)}`;
    this.input.clearHeldInputs();
    this.state.setState(GAME_STATES.GAME_OVER);
  }

  update(dt) {
    this.worldTime += dt;

    // Gentle idle animation on Start screen
    if (this.state.is(GAME_STATES.START)) {
      this.level.update(dt, this.particles);
      this.particles.update(dt);
      this.pulseSystem.update(dt);
      return;
    }

    if (!this.state.is(GAME_STATES.PLAYING)) {
      return;
    }

    this.runTime += dt;
    this.input.tick(dt);
    this.level.update(
      dt,
      this.particles,
      this.pressure.getHazardSpeedMult(),
      this.pressure.getNeedleSpeedMult()
    );
    this.particles.update(dt);
    this.pulseSystem.update(dt);

    // Smooth pause-free transition from Level 1 to Level 2
    if (this.transitionTimer > 0) {
      this.pressure.update(dt, false);
      this.transitionTimer -= dt;
      if (this.transitionTimer <= 0) {
        this.loadLevel(this.levelIndex + 1, true);
      }
      return;
    }

    if (this.pressure.update(dt, true)) {
      this.handleOverpressure();
      if (!this.state.is(GAME_STATES.PLAYING)) {
        return;
      }
    }

    // Emit gentle throttled warnings when crossing or staying in high pressure zones
    const currentZone = this.pressure.getZone();
    if (currentZone !== this.prevPressureZone) {
      if (currentZone === "WARNING") {
        this.sound.playPressureWarn();
        this.feedback.showToast("PRESSURE WARNING", "Activate solenoid or bleed valve soon", CONFIG.COLORS.hazardWarn, 2.4);
      } else if (currentZone === "CRITICAL") {
        this.sound.playPressureCritical();
        this.feedback.addFlash(CONFIG.COLORS.hazard, 0.14, 0.24);
        this.feedback.showToast("CRITICAL PRESSURE!", "Vents +30% faster • Pulse or Bleed!", CONFIG.COLORS.hazard, 2.6);
      } else if (currentZone === "SAFE" && this.prevPressureZone !== "SAFE") {
        this.feedback.showToast("PRESSURE STABILIZED", "Chamber back in SAFE zone", CONFIG.COLORS.emerald, 1.8);
      }
      this.prevPressureZone = currentZone;
    } else if (currentZone === "CRITICAL") {
      this.sound.playPressureCritical();
    }

    this.player.update(dt, this.input, this.level.platforms, this.particles, this.level.worldWidth);
    if (this.player.justJumped) {
      this.player.justJumped = false;
      this.sound.playJump();
    }
    this.feedback.update(dt, this.player, this.level);
    if (this.feedback.nearbyHazard) {
      this.sound.playHazardWarn();
    }

    // Smooth horizontal camera follow inside expanded scrolling levels
    const targetCamX = clamp(this.player.centerX - CONFIG.WIDTH / 2, 0, this.getMaxCameraX());
    this.cameraX += (targetCamX - this.cameraX) * Math.min(1, dt * 6.5);

    const worldMouse = this.getWorldMouse();
    const activeMachine = findTargetMachine(this.player, this.level, worldMouse);
    const activeBleed = findTargetBleedStation(this.player, this.level, worldMouse);
    const activePin = findTargetPin(this.player, this.level, worldMouse);
    this.player.nearPin = Boolean(activeMachine || activeBleed || activePin);

    // Collect Relief Valves (Level 2 secondary objective — immediately vents -12 PSI)
    for (const valve of this.level.reliefValves) {
      if (valve.collected) {
        continue;
      }
      if (distance(this.player.centerX, this.player.centerY, valve.x, valve.y) <= valve.radius + 26) {
        valve.collected = true;
        this.valvesCollected += 1;
        this.pressure.adjust(-12, `${valve.id} VENTED`);
        this.sound.playValve();
        this.feedback.addFlash("#ffd166", 0.14, 0.22);
        this.feedback.showToast(`${valve.id} COLLECTED`, "-12 PSI Relief", "#ffd166", 2.0);
        this.particles.spawnBurst(valve.x, valve.y, 18, "#ffd166", 195);
        this.pulseSystem.addWave(valve.x, valve.y, 92, "#ffd166");
        this.pulseSystem.addText(valve.x, valve.y - 28, "VALVE VENTED -12 PSI", "#ffd166");
        if (this.checkLevelObjectives()) {
          return;
        }
      }
    }

    // Advance tutorial guidance once the player approaches the tutorial solenoid
    if (
      this.level.tutorial.active &&
      !this.level.tutorial.completed &&
      activeMachine &&
      activeMachine.isTutorial
    ) {
      this.level.tutorial.reachedMachine = true;
      this.level.tutorial.step = "timing";
    }

    // Check geyser lift pads
    for (const geyser of this.level.geysers) {
      if (this.player.geyserCooldown <= 0 && rectsOverlap(this.player, geyser)) {
        this.player.vy = geyser.boost;
        this.player.onGround = false;
        this.player.fromGeyser = true;
        this.player.geyserCooldown = 0.28;
        this.player.landSquash = -0.22;
        geyser.activeFlash = 1;
        this.sound.playGeyser();
        this.feedback.addShake(2.8, 0.16);
        if (this.pressure.adjust(CONFIG.PRESSURE.GEYSER_SURGE, "GEYSER SURGE")) {
          this.handleOverpressure();
          if (!this.state.is(GAME_STATES.PLAYING)) {
            return;
          }
        }
        this.particles.spawnBurst(
          geyser.x + geyser.w / 2,
          geyser.y,
          14,
          "rgba(130, 232, 255, 0.85)",
          165
        );
        this.pulseSystem.addText(
          geyser.x + geyser.w / 2,
          geyser.y - 26,
          "GEYSER LIFT",
          CONFIG.COLORS.cyan
        );
      }
    }

    // Check active steam hazard vents
    for (const hazard of this.level.hazards) {
      if (hazard.state !== "active") {
        continue;
      }
      const hitbox = this.level.getHazardHitbox(hazard);
      if (rectsOverlap(this.player, hitbox)) {
        // Route-blocking eruptions push the player cleanly out horizontally without breaking collision
        if (hazard.blocksRoute) {
          const hazardCenter = hazard.x + hazard.w / 2;
          if (this.player.centerX < hazardCenter) {
            this.player.x = Math.max(CONFIG.WALL_LEFT, hitbox.x - this.player.w - 1);
          } else {
            this.player.x = Math.min(this.level.worldWidth - CONFIG.WALL_LEFT - this.player.w, hitbox.x + hitbox.w + 1);
          }
        }
        const tookDamage = this.player.applyDamage(
          CONFIG.PLAYER.HAZARD_DAMAGE,
          hazard.x + hazard.w / 2
        );
        if (tookDamage) {
          this.pressure.adjust(CONFIG.PRESSURE.HAZARD_SPIKE, "STEAM HIT");
          this.sound.playHazardHit();
          this.feedback.addShake(6.5, 0.26);
          this.feedback.addFlash(CONFIG.COLORS.hazard, 0.22, 0.26);
          this.feedback.showToast("STEAM HAZARD HIT", `-${CONFIG.PLAYER.HAZARD_DAMAGE} Integrity • +${CONFIG.PRESSURE.HAZARD_SPIKE} PSI`, CONFIG.COLORS.hazard, 2.2);
          this.particles.spawnBurst(
            this.player.centerX,
            this.player.centerY,
            14,
            CONFIG.COLORS.hazard,
            190
          );
          this.pulseSystem.addText(
            this.player.centerX,
            this.player.y - 12,
            `-${CONFIG.PLAYER.HAZARD_DAMAGE} INTEGRITY`,
            CONFIG.COLORS.hazard
          );
          if (this.player.integrity <= 0) {
            this.triggerGameOver();
            return;
          }
        }
      }
    }
  }

  render() {
    const ctx = this.ctx;
    const env = this.level.environment;
    const activePlay = this.state.is(GAME_STATES.PLAYING);
    const worldMouse = this.getWorldMouse();
    const targetMachine = activePlay
      ? findTargetMachine(this.player, this.level, worldMouse)
      : null;
    const targetBleed = activePlay && (!targetMachine || !this.level.isMachineUnlockedInSequence(targetMachine))
      ? findTargetBleedStation(this.player, this.level, worldMouse)
      : null;
    const targetPin = activePlay && !targetMachine && !targetBleed
      ? findTargetPin(this.player, this.level, worldMouse)
      : null;

    // Parallax atmospheric backdrop & frame strata
    WorldRenderer.drawBackground(ctx, env, this.worldTime, this.cameraX);
    WorldRenderer.drawChamberFrame(ctx, env, this.worldTime, this.cameraX);

    // World-space gameplay layer translated by cameraX + subtle micro screen-shake
    const shake = activePlay ? this.feedback.getShakeOffset() : { x: 0, y: 0 };
    ctx.save();
    ctx.translate(-this.cameraX + shake.x, shake.y);
    WorldRenderer.drawPlatforms(ctx, this.level.platforms, env);
    WorldRenderer.drawSafeZones(ctx, this.level.safeZones, this.worldTime);
    WorldRenderer.drawGeysers(ctx, this.level.geysers, env, this.worldTime);
    WorldRenderer.drawHazards(ctx, this.level.hazards, env.theme, this.worldTime);
    WorldRenderer.drawBleedStations(ctx, this.level.bleedStations, targetBleed, this.pressure, this.worldTime);
    WorldRenderer.drawMachineCables(ctx, this.level, targetMachine, this.worldTime);
    WorldRenderer.drawSolenoidMachines(ctx, this.level, targetMachine, this.worldTime);
    WorldRenderer.drawPins(ctx, this.level.pins, targetPin);
    WorldRenderer.drawReliefValves(ctx, this.level.reliefValves, this.worldTime);
    this.particles.draw(ctx);
    this.player.draw(ctx);
    WorldRenderer.drawPulseEffects(ctx, this.pulseSystem);
    WorldRenderer.drawMouseReticle(ctx, this.player, worldMouse, activePlay);
    ctx.restore();

    // Screen-space guidance, off-screen waypoints, feedback alerts, and HUD
    if (activePlay) {
      WorldRenderer.drawTutorialCard(ctx, this.level, this.worldTime);
      WorldRenderer.drawBriefingCard(ctx, this.level);
      WorldRenderer.drawOffscreenWaypoints(ctx, this.level, this.cameraX, this.worldTime);
      this.feedback.draw(ctx, this.player, this.cameraX);
    }

    HUDRenderer.draw(
      ctx,
      this.level,
      this.player,
      this.pulseSystem,
      this.runTime,
      activePlay,
      targetMachine,
      this.pressure,
      this.worldTime,
      this.cameraX
    );

    if (this.transitionTimer > 0 && this.levelIndex < LEVEL_DATA.length - 1) {
      WorldRenderer.drawLevelTransitionBanner(
        ctx,
        this.level.def.name,
        LEVEL_DATA[this.levelIndex + 1].name
      );
    }
  }

  loop(now) {
    const dt = Math.min(CONFIG.MAX_DT, Math.max(0, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    this.update(dt);
    this.render();

    requestAnimationFrame(this._loop);
  }
}

/* Boot once the DOM is ready */
window.addEventListener("DOMContentLoaded", () => {
  new GeyserSolenoidGame();
});
