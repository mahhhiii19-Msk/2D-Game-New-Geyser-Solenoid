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
    COOLDOWN: 0.34,
    SWEET_PROGRESS: 100, // Locks a pin in one timed hit
    OUTER_PROGRESS: 50,  // Two outer-band hits lock a pin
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
     - pins: Array<{ id, x, y }>
   ------------------------------------------------------------------------- */
const LEVEL_DATA = Object.freeze([
  {
    id: 1,
    name: "Intake Valve",
    subtitle: "Learn geyser lifts and lock all 3 solenoid pins.",
    spawn: { x: 86, y: CONFIG.FLOOR_Y - CONFIG.PLAYER.HEIGHT },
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
        offTime: 2.1,
        warnTime: 0.85,
        activeTime: 1.35,
        phase: 0.2,
      },
      {
        x: 720,
        y: CONFIG.FLOOR_Y - 16,
        w: 68,
        h: 16,
        jetHeight: 92,
        offTime: 2.1,
        warnTime: 0.85,
        activeTime: 1.35,
        phase: 2.2,
      },
    ],
    pins: [
      { id: "PIN-A1", x: 300, y: 446 },
      { id: "PIN-A2", x: 585, y: 356 },
      { id: "PIN-A3", x: 1020, y: 286 },
    ],
  },
  {
    id: 2,
    name: "Core Manifold",
    subtitle: "Tighter pulse timing and 4 manifold pins under heavy steam.",
    spawn: { x: 74, y: CONFIG.FLOOR_Y - CONFIG.PLAYER.HEIGHT },
    timing: {
      needleSpeed: 0.96,
      sweetWidth: 0.14,
      outerWidth: 0.31,
    },
    platforms: [
      { x: 24, y: CONFIG.FLOOR_Y, w: 1232, h: 36, isFloor: true },
      { x: 120, y: 475, w: 150, h: 24 },
      { x: 80, y: 285, w: 190, h: 24 },
      { x: 430, y: 390, w: 220, h: 24 },
      { x: 575, y: 220, w: 210, h: 24 },
      { x: 820, y: 420, w: 190, h: 24 },
      { x: 960, y: 320, w: 190, h: 24 },
    ],
    geysers: [
      { x: 292, y: CONFIG.FLOOR_Y - 16, w: 68, h: 16, boost: -980, steamHeight: 295 },
      { x: 475, y: 390 - 16, w: 68, h: 16, boost: -840, steamHeight: 190 },
      { x: 1166, y: CONFIG.FLOOR_Y - 16, w: 68, h: 16, boost: -980, steamHeight: 270 },
    ],
    hazards: [
      {
        x: 400,
        y: CONFIG.FLOOR_Y - 16,
        w: 72,
        h: 16,
        jetHeight: 102,
        offTime: 1.7,
        warnTime: 0.75,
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
        warnTime: 0.75,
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
        warnTime: 0.75,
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
        warnTime: 0.75,
        activeTime: 1.25,
        phase: 0.9,
      },
    ],
    pins: [
      { id: "PIN-B1", x: 175, y: 241 },
      { id: "PIN-B2", x: 680, y: 176 },
      { id: "PIN-B3", x: 1055, y: 276 },
      { id: "PIN-B4", x: 580, y: CONFIG.FLOOR_Y - 44 },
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
function moveAndCollide(entity, platforms, dt) {
  const wasGrounded = entity.onGround;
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
    } else if (entity.x + entity.w > CONFIG.WALL_RIGHT) {
      entity.x = CONFIG.WALL_RIGHT - entity.w;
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
function ensureUnstuck(entity, platforms) {
  for (const plat of platforms) {
    if (rectsOverlap(entity, plat)) {
      entity.y = Math.max(CONFIG.CEILING_Y, plat.y - entity.h);
      entity.vy = 0;
      entity.onGround = true;
    }
  }
  entity.x = clamp(entity.x, CONFIG.WALL_LEFT, CONFIG.WALL_RIGHT - entity.w);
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

  update(dt, input, platforms, particles) {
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
    const result = moveAndCollide(this, platforms, dt);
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
    const rng = createSeededRandom(levelDef.id * 9176 + 1337);
    const theme = ENVIRONMENT_THEMES[levelDef.id] || ENVIRONMENT_THEMES[1];

    // Mountain ridge helper: returns polyline points across 0..WIDTH
    const makeRidge = (baseY, minHeight, maxHeight, segments, jaggedness) => {
      const points = [];
      for (let i = 0; i <= segments; i += 1) {
        const t = i / segments;
        const x = t * CONFIG.WIDTH;
        const wave =
          Math.sin(t * Math.PI * (2.2 + (isLevel2 ? 0.5 : 0)) + levelDef.id * 1.4) * 0.4 +
          Math.sin(t * Math.PI * 5.6 + levelDef.id * 0.7) * 0.35 +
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

    const farMountains = makeRidge(CONFIG.FLOOR_Y, 175, 345, 22, 0.55);
    const midMountains = makeRidge(CONFIG.FLOOR_Y, 110, 245, 18, 0.65);
    const nearRidges = makeRidge(CONFIG.FLOOR_Y, 45, 130, 16, 0.75);

    // Distant iconic smoking volcano cone
    const volcano = {
      x: isLevel2 ? 390 : 860,
      baseY: CONFIG.FLOOR_Y - 110,
      peakY: isLevel2 ? 158 : 178,
      baseHalfW: isLevel2 ? 245 : 230,
      craterHalfW: isLevel2 ? 42 : 34,
    };

    // High drifting cloud / vapor ribbons
    const clouds = Array.from({ length: 6 }, (_, i) => ({
      x: i * 240 + rng() * 90,
      y: 96 + (i % 3) * 58 + rng() * 24,
      w: 170 + rng() * 140,
      h: 22 + rng() * 18,
      speed: 8 + rng() * 11,
    }));

    // Subtle volcanic boulders tucked low behind the floor line (non-blocking)
    const boulders = [];
    for (let x = 52; x < CONFIG.WIDTH - 60; x += 68 + rng() * 72) {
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
          { x: 1095, scale: 0.8, phase: 4.5 },
        ]
      : [
          { x: 165, scale: 0.85, phase: 0.5 },
          { x: 455, scale: 0.95, phase: 2.0 },
          { x: 880, scale: 0.9, phase: 3.7 },
        ];

    // Subterranean magma cracks spanning beneath FLOOR_Y
    const cracks = [];
    for (let i = 0; i < (isLevel2 ? 12 : 9); i += 1) {
      const startX = 60 + i * (1160 / (isLevel2 ? 12 : 9)) + (rng() - 0.5) * 48;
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

    // Subtle floating atmospheric dust / ember motes
    const motes = Array.from({ length: 28 }, () => ({
      x: CONFIG.WALL_LEFT + rng() * (CONFIG.WALL_RIGHT - CONFIG.WALL_LEFT),
      y: CONFIG.CEILING_Y + rng() * (CONFIG.FLOOR_Y - CONFIG.CEILING_Y),
      vx: (rng() - 0.35) * 14,
      vy: -10 - rng() * 20,
      radius: 1.2 + rng() * 2.2,
      alpha: 0.16 + rng() * 0.28,
      phase: rng() * Math.PI * 2,
    }));

    return {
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
    this.environment = EnvironmentBuilder.build(levelDef);
    this.platforms = levelDef.platforms.map((p) => ({ ...p }));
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
    this.pins = levelDef.pins.map((pin) => ({
      ...pin,
      radius: 22,
      progress: 0, // 0..100
      locked: false,
      lockFlash: 0,
      pulsePhase: Math.random() * Math.PI * 2,
    }));
  }

  get totalPins() {
    return this.pins.length;
  }

  get lockedPinsCount() {
    return this.pins.reduce((sum, pin) => sum + (pin.locked ? 1 : 0), 0);
  }

  allPinsLocked() {
    return this.lockedPinsCount >= this.totalPins;
  }

  getHazardHitbox(hazard) {
    return {
      x: hazard.x + 8,
      y: hazard.y - hazard.jetHeight,
      w: hazard.w - 16,
      h: hazard.jetHeight + hazard.h,
    };
  }

  update(dt, particles) {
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

    // Cycle hazard steam vents: off -> warn -> active
    for (const hazard of this.hazards) {
      const cycle = hazard.offTime + hazard.warnTime + hazard.activeTime;
      hazard.clock = (hazard.clock + dt) % cycle;

      if (hazard.clock < hazard.offTime) {
        hazard.state = "off";
      } else if (hazard.clock < hazard.offTime + hazard.warnTime) {
        hazard.state = "warn";
      } else {
        hazard.state = "active";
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

    // Animate solenoid pins
    for (const pin of this.pins) {
      pin.pulsePhase += dt * 3.4;
      if (pin.lockFlash > 0) {
        pin.lockFlash = Math.max(0, pin.lockFlash - dt * 2.2);
      }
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
   10. WorldRenderer & HUDRenderer
   ------------------------------------------------------------------------- */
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

const WorldRenderer = {
  /** Renders the full atmospheric geothermal backdrop, mountains, mist, and fumaroles. */
  drawBackground(ctx, env, time) {
    const theme = env.theme;

    // 1. Atmospheric sky gradient filling the entire canvas
    const skyGrad = ctx.createLinearGradient(0, 0, 0, CONFIG.FLOOR_Y);
    for (const [stop, color] of theme.skyStops) {
      skyGrad.addColorStop(stop, color);
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.FLOOR_Y);

    // 2. Warm geothermal horizon glow / hidden sun scatter
    const sunGrad = ctx.createRadialGradient(
      theme.sun.x,
      theme.sun.y,
      12,
      theme.sun.x,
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
      const baseX = 240 + i * 260 + sway;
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
      const cx = ((cloud.x + time * cloud.speed) % (CONFIG.WIDTH + cloud.w * 2)) - cloud.w;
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

    // 4. Far mountain range silhouette
    this._drawMountainLayer(ctx, env.farMountains, theme.farColor, theme.farRim, 1.5);

    // Atmospheric mist band between far range and volcano
    this._drawMistBand(ctx, 320, 140, theme.mistRgb, 0.16);

    // 5. Iconic distant volcano cone with crater glow and drifting plume
    this._drawVolcano(ctx, env.volcano, theme, time);

    // 6. Mid volcanic mountain range
    this._drawMountainLayer(ctx, env.midMountains, theme.midColor, theme.midRim, 1.8);

    // Mist band separating mid mountains from near ridges
    this._drawMistBand(ctx, 415, 130, theme.mistRgb, 0.18);

    // 7. Distant valley fumaroles (soft ambient vapor plumes behind platforms)
    this._drawBackgroundFumaroles(ctx, env.fumaroles, theme, time);

    // 8. Near volcanic ridge silhouette
    this._drawMountainLayer(ctx, env.nearRidges, theme.nearColor, theme.nearRim, 1.5);

    // Ground-hugging caldera mist for rich depth behind playable floor
    this._drawMistBand(ctx, CONFIG.FLOOR_Y - 82, 92, theme.mistRgb, 0.22);

    // 9. Low volcanic basalt boulder outcrops resting behind floor crust
    this._drawFloorBoulders(ctx, env.boulders, theme);

    // 10. Subtle distant geothermal station support pylons (low contrast)
    this._drawDistantPipes(ctx, theme, time);

    // 11. Subtle drifting atmospheric motes / warm embers
    this._drawAmbientMotes(ctx, env.motes, theme, time);
  },

  /** Draws foreground volcanic crust, side basalt walls, and subterranean magma veins. */
  drawChamberFrame(ctx, env, time) {
    const theme = env.theme;

    // Deep subterranean rock beneath FLOOR_Y (houses the bottom Timing HUD)
    const earthGrad = ctx.createLinearGradient(0, CONFIG.FLOOR_Y, 0, CONFIG.HEIGHT);
    earthGrad.addColorStop(0, theme.rockMid);
    earthGrad.addColorStop(0.28, theme.rockDark);
    earthGrad.addColorStop(1, "#0b0e12");
    ctx.fillStyle = earthGrad;
    ctx.fillRect(0, CONFIG.FLOOR_Y, CONFIG.WIDTH, CONFIG.HEIGHT - CONFIG.FLOOR_Y);

    // Glowing geothermal fissure cracks branching through the rock strata
    ctx.save();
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
    ctx.moveTo(CONFIG.WALL_LEFT, CONFIG.CEILING_Y);
    ctx.lineTo(CONFIG.WALL_RIGHT, CONFIG.CEILING_Y);
    ctx.stroke();

    // Sculpted hexagonal basalt column walls along left (0..24) and right (1256..1280)
    this._drawSideBasaltWall(ctx, env.leftColumns, theme);
    this._drawSideBasaltWall(ctx, env.rightColumns, theme);

    // Warm industrial lantern sconces mounted on the outer canyon walls
    const lampYs = [195, 395];
    for (const ly of lampYs) {
      this._drawWallLantern(ctx, CONFIG.WALL_LEFT, ly, 1, theme, time);
      this._drawWallLantern(ctx, CONFIG.WALL_RIGHT, ly, -1, theme, time);
    }
  },

  _drawMountainLayer(ctx, points, fillColor, rimColor, rimWidth) {
    ctx.beginPath();
    ctx.moveTo(0, CONFIG.FLOOR_Y);
    for (const pt of points) {
      ctx.lineTo(pt.x, pt.y);
    }
    ctx.lineTo(CONFIG.WIDTH, CONFIG.FLOOR_Y);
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

  _drawDistantPipes(ctx, theme, time) {
    // Low-contrast background industrial conduits tying the station into the valley
    const pipeXs = [152, 772, 1184];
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

  _drawAmbientMotes(ctx, motes, theme, time) {
    ctx.save();
    for (const m of motes) {
      const mx =
        CONFIG.WALL_LEFT +
        (((m.x - CONFIG.WALL_LEFT + m.vx * time) % (CONFIG.WALL_RIGHT - CONFIG.WALL_LEFT) +
          (CONFIG.WALL_RIGHT - CONFIG.WALL_LEFT)) %
          (CONFIG.WALL_RIGHT - CONFIG.WALL_LEFT));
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

  _drawSideBasaltWall(ctx, side, theme) {
    for (const seg of side.cols) {
      const x = side.isRight ? CONFIG.WIDTH - seg.depth : 0;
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
        const warnGrad = ctx.createLinearGradient(0, h.y, 0, h.y - h.jetHeight * 0.55);
        warnGrad.addColorStop(0, `rgba(255, 188, 66, ${blink.toFixed(3)})`);
        warnGrad.addColorStop(1, "rgba(255, 188, 66, 0)");
        ctx.fillStyle = warnGrad;
        ctx.fillRect(h.x + 6, h.y - h.jetHeight * 0.55, h.w - 12, h.jetHeight * 0.55);

        // High-contrast warning pill
        ctx.fillStyle = "rgba(38, 22, 14, 0.85)";
        ctx.beginPath();
        ctx.roundRect(centerX - 26, h.y - 28, 52, 16, 4);
        ctx.fill();
        ctx.fillStyle = CONFIG.COLORS.hazardWarn;
        ctx.font = "800 10px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("STEAM", centerX, h.y - 16.5);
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
      }
    }
  },

  drawPins(ctx, pins, targetPin) {
    for (const pin of pins) {
      const isTargeted = targetPin === pin;
      const pulse = 1 + Math.sin(pin.pulsePhase) * 0.08;

      ctx.save();
      ctx.translate(pin.x, pin.y);

      // Reachable lock ring prompt
      if (isTargeted && !pin.locked) {
        ctx.strokeStyle = "rgba(92, 225, 255, 0.85)";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, 34 * pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = "#dff8ff";
        ctx.font = "700 12px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("PULSE [E / CLICK]", 0, -44);
      }

      // Progress ring around pin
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

      // Solenoid coil housing
      ctx.fillStyle = pin.locked ? "#163f33" : "#2e241b";
      ctx.strokeStyle = pin.locked ? CONFIG.COLORS.emerald : CONFIG.COLORS.brass;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, pin.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner bolt core
      ctx.fillStyle = pin.locked
        ? CONFIG.COLORS.emerald
        : pin.progress >= 50
          ? CONFIG.COLORS.brassLight
          : "#8f6537";
      ctx.beginPath();
      ctx.arc(0, 0, 8 + pin.lockFlash * 5, 0, Math.PI * 2);
      ctx.fill();

      // Pin ID label
      ctx.fillStyle = pin.locked ? CONFIG.COLORS.emerald : CONFIG.COLORS.textMuted;
      ctx.font = "600 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(pin.locked ? "LOCKED" : pin.id, 0, pin.radius + 19);

      ctx.restore();
    }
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

  drawLevelTransitionBanner(ctx, levelName, nextName) {
    ctx.save();
    ctx.fillStyle = "rgba(9, 16, 23, 0.82)";
    ctx.strokeStyle = CONFIG.COLORS.emerald;
    ctx.lineWidth = 2;
    const boxW = 540;
    const boxH = 112;
    const boxX = (CONFIG.WIDTH - boxW) / 2;
    const boxY = (CONFIG.HEIGHT - boxH) / 2 - 20;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = CONFIG.COLORS.emerald;
    ctx.font = "800 16px Segoe UI, sans-serif";
    ctx.fillText(`${levelName.toUpperCase()} SEALED`, CONFIG.WIDTH / 2, boxY + 42);

    ctx.fillStyle = CONFIG.COLORS.text;
    ctx.font = "700 26px Segoe UI, sans-serif";
    ctx.fillText(`Entering ${nextName}...`, CONFIG.WIDTH / 2, boxY + 78);
    ctx.restore();
  },
};

const HUDRenderer = {
  /** Draws reserved HUD areas for Pin Lock Progress, Integrity, Level, and Pressure Pulse Timing. */
  draw(ctx, level, player, pulseSystem, elapsedTime, showActiveDetails) {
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

    // Individual solenoid pin lock slots
    const slotStartX = 96;
    const slotGap = 44;
    for (let i = 0; i < totalCount; i += 1) {
      const pin = level.pins[i];
      const sx = slotStartX + i * slotGap;
      const sy = 38;
      ctx.fillStyle = "#18242e";
      ctx.strokeStyle = pin.locked ? CONFIG.COLORS.emerald : "rgba(158, 179, 194, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(sx, sy, 34, 16, 4);
      ctx.fill();
      ctx.stroke();

      if (pin.progress > 0) {
        ctx.fillStyle = pin.locked ? CONFIG.COLORS.emerald : CONFIG.COLORS.brassLight;
        const fillW = Math.round(((34 - 4) * pin.progress) / 100);
        ctx.beginPath();
        ctx.roundRect(sx + 2, sy + 2, fillW, 12, 3);
        ctx.fill();
      }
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

    ctx.textAlign = "left";
    ctx.fillStyle = CONFIG.COLORS.brassLight;
    ctx.font = "700 12px Segoe UI, sans-serif";
    ctx.fillText("PRESSURE PULSE TIMING", panelX + 20, panelY + 24);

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
    ctx.strokeStyle = "rgba(158, 179, 194, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(trackX, trackY, trackW, trackH, 6);
    ctx.fill();
    ctx.stroke();

    // Outer valid band (50% lock)
    const outerW = trackW * pulseSystem.timing.outerWidth;
    ctx.fillStyle = "rgba(217, 154, 78, 0.38)";
    ctx.fillRect(trackX + (trackW - outerW) / 2, trackY + 2, outerW, trackH - 4);

    // Sweet spot zone (100% lock)
    const sweetW = trackW * pulseSystem.timing.sweetWidth;
    ctx.fillStyle = "rgba(62, 240, 168, 0.65)";
    ctx.fillRect(trackX + (trackW - sweetW) / 2, trackY + 2, sweetW, trackH - 4);

    // Center tick line
    ctx.strokeStyle = "#e8fff5";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(trackX + trackW / 2, trackY - 3);
    ctx.lineTo(trackX + trackW / 2, trackY + trackH + 3);
    ctx.stroke();

    // Moving needle indicator
    const needleX = trackX + pulseSystem.needlePos * trackW;
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = CONFIG.COLORS.cyan;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.roundRect(needleX - 3.5, trackY - 5, 7, trackH + 10, 3);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Compact legend under track
    ctx.textAlign = "left";
    ctx.fillStyle = CONFIG.COLORS.textMuted;
    ctx.font = "600 11px Segoe UI, sans-serif";
    ctx.fillText("GREEN: Full Lock (100%)   AMBER: Partial Lock (50%)", trackX, panelY + 75);

    ctx.textAlign = "right";
    ctx.fillText(
      showActiveDetails ? "Trigger: [E] / [F] / [Shift] / Left Click" : "Ready",
      trackX + trackW,
      panelY + 75
    );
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
    this.particles = new ParticleSystem();

    this.levelIndex = 0;
    this.level = new LevelRuntime(LEVEL_DATA[0]);
    this.worldTime = 0;
    this.runTime = 0;
    this.perfectLocks = 0;
    this.totalPinsLocked = 0;
    this.transitionTimer = 0;
    this.lastFrameTime = 0;

    this.input = new InputManager(this.canvas, {
      onPulseRequested: (source) => this.handlePulseInput(source),
      onPauseToggle: () => this.togglePause(),
      onRestartRequested: () => this.handleRestartShortcut(),
      onConfirmKey: () => this.handleConfirmKey(),
    });

    this.bindUIEvents();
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

    blurAndRun(this.ui.btnStart, () => this.startNewGame());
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

  startNewGame() {
    this.runTime = 0;
    this.perfectLocks = 0;
    this.totalPinsLocked = 0;
    this.loadLevel(0, true);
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
    if (this.state.is(GAME_STATES.START) || this.state.is(GAME_STATES.WIN)) {
      this.startNewGame();
    } else if (this.state.is(GAME_STATES.GAME_OVER)) {
      this.restartCurrentLevel();
    } else if (this.state.is(GAME_STATES.PAUSED)) {
      this.resumeGame();
    }
  }

  loadLevel(index, clearEffects) {
    this.levelIndex = clamp(index, 0, LEVEL_DATA.length - 1);
    const levelDef = LEVEL_DATA[this.levelIndex];
    this.level = new LevelRuntime(levelDef);
    this.player.reset(levelDef.spawn.x, levelDef.spawn.y);
    ensureUnstuck(this.player, this.level.platforms);
    this.pulseSystem.reset(levelDef.timing);
    this.transitionTimer = 0;
    this.input.clearHeldInputs();
    if (clearEffects) {
      this.particles.clear();
    }
  }

  handlePulseInput(source) {
    if (!this.state.is(GAME_STATES.PLAYING) || this.transitionTimer > 0) {
      return;
    }
    if (this.pulseSystem.cooldown > 0) {
      return;
    }

    const timingQuality = this.pulseSystem.evaluateTiming();
    this.pulseSystem.cooldown = CONFIG.PULSE.COOLDOWN;
    this.pulseSystem.feedbackTimer = 0.85;
    this.player.pulseGlow = 1;

    const targetPin = findTargetPin(this.player, this.level, this.input.mouse);
    const waveOriginX =
      source === "mouse" && targetPin && this.input.mouse.inside
        ? targetPin.x
        : this.player.centerX;
    const waveOriginY =
      source === "mouse" && targetPin && this.input.mouse.inside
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
      this.pulseSystem.lastResultLabel = isSweet ? "GOOD PULSE (NO PIN)" : "PULSE (NO PIN)";
      this.pulseSystem.lastResultColor = pulseColor;
      this.pulseSystem.addText(
        this.player.centerX,
        this.player.y - 12,
        "NO PIN IN RANGE",
        CONFIG.COLORS.textMuted
      );
      return;
    }

    // Apply lock progress to the targeted solenoid pin
    const gain = isSweet ? CONFIG.PULSE.SWEET_PROGRESS : CONFIG.PULSE.OUTER_PROGRESS;
    targetPin.progress = Math.min(100, targetPin.progress + gain);
    targetPin.lockFlash = 1;

    if (targetPin.progress >= 100) {
      targetPin.locked = true;
      this.totalPinsLocked += 1;
      if (isSweet) {
        this.perfectLocks += 1;
      }
      this.pulseSystem.lastResultLabel = isSweet ? "PERFECT LOCK!" : "PIN LOCKED!";
      this.pulseSystem.lastResultColor = CONFIG.COLORS.emerald;
      this.pulseSystem.addText(targetPin.x, targetPin.y - 34, "LOCKED!", CONFIG.COLORS.emerald);
      this.particles.spawnBurst(targetPin.x, targetPin.y, 20, CONFIG.COLORS.emerald, 220);

      if (this.level.allPinsLocked()) {
        this.handleLevelComplete();
      }
    } else {
      this.pulseSystem.lastResultLabel = "PARTIAL LOCK (50%)";
      this.pulseSystem.lastResultColor = CONFIG.COLORS.brassLight;
      this.pulseSystem.addText(targetPin.x, targetPin.y - 34, "+50% LOCK", CONFIG.COLORS.brassLight);
      this.particles.spawnBurst(targetPin.x, targetPin.y, 12, CONFIG.COLORS.brassLight, 160);
    }
  }

  handleLevelComplete() {
    if (this.levelIndex < LEVEL_DATA.length - 1) {
      this.transitionTimer = CONFIG.LEVEL_TRANSITION_DELAY;
    } else {
      this.ui.winStats.textContent =
        `Cleared all ${LEVEL_DATA.length} levels • Pins locked: ${this.totalPinsLocked} ` +
        `• Perfect locks: ${this.perfectLocks} • Time: ${formatTime(this.runTime)}`;
      this.input.clearHeldInputs();
      this.state.setState(GAME_STATES.WIN);
    }
  }

  triggerGameOver() {
    this.ui.gameOverStats.textContent =
      `Level ${this.level.def.id} (${this.level.def.name}) • ` +
      `Pins locked: ${this.level.lockedPinsCount}/${this.level.totalPins} • ` +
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
    this.level.update(dt, this.particles);
    this.particles.update(dt);
    this.pulseSystem.update(dt);

    // Smooth pause-free transition from Level 1 to Level 2
    if (this.transitionTimer > 0) {
      this.transitionTimer -= dt;
      if (this.transitionTimer <= 0) {
        this.loadLevel(this.levelIndex + 1, true);
      }
      return;
    }

    this.player.update(dt, this.input, this.level.platforms, this.particles);
    this.player.nearPin = Boolean(findTargetPin(this.player, this.level, this.input.mouse));

    // Check geyser lift pads
    for (const geyser of this.level.geysers) {
      if (this.player.geyserCooldown <= 0 && rectsOverlap(this.player, geyser)) {
        this.player.vy = geyser.boost;
        this.player.onGround = false;
        this.player.fromGeyser = true;
        this.player.geyserCooldown = 0.28;
        this.player.landSquash = -0.22;
        geyser.activeFlash = 1;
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
        const tookDamage = this.player.applyDamage(
          CONFIG.PLAYER.HAZARD_DAMAGE,
          hazard.x + hazard.w / 2
        );
        if (tookDamage) {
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
    WorldRenderer.drawBackground(ctx, env, this.worldTime);
    WorldRenderer.drawChamberFrame(ctx, env, this.worldTime);
    WorldRenderer.drawPlatforms(ctx, this.level.platforms, env);
    WorldRenderer.drawGeysers(ctx, this.level.geysers, env, this.worldTime);
    WorldRenderer.drawHazards(ctx, this.level.hazards, env.theme, this.worldTime);

    const activePlay = this.state.is(GAME_STATES.PLAYING);
    const targetPin = activePlay
      ? findTargetPin(this.player, this.level, this.input.mouse)
      : null;

    WorldRenderer.drawPins(ctx, this.level.pins, targetPin);
    this.particles.draw(ctx);
    this.player.draw(ctx);
    WorldRenderer.drawPulseEffects(ctx, this.pulseSystem);
    WorldRenderer.drawMouseReticle(ctx, this.player, this.input.mouse, activePlay);

    HUDRenderer.draw(
      ctx,
      this.level,
      this.player,
      this.pulseSystem,
      this.runTime,
      activePlay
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
