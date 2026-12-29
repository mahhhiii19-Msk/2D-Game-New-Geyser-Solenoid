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
    GRAVITY: 1500,
    MAX_FALL_SPEED: 860,
    JUMP_VELOCITY: -600,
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
    bgTop: "#101820",
    bgBottom: "#192632",
    grid: "rgba(130, 165, 190, 0.06)",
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
    hudPanel: "rgba(11, 18, 25, 0.86)",
    hudBorder: "rgba(217, 154, 78, 0.45)",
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
 * Resolves entity motion along X and Y axes against solid platforms.
 * Separating axes keeps corner handling simple and predictable.
 */
function moveAndCollide(entity, platforms, dt) {
  // Horizontal pass
  entity.x += entity.vx * dt;
  for (const plat of platforms) {
    if (rectsOverlap(entity, plat)) {
      if (entity.vx > 0) {
        entity.x = plat.x - entity.w;
      } else if (entity.vx < 0) {
        entity.x = plat.x + plat.w;
      }
      entity.vx = 0;
    }
  }

  // Clamp inside chamber side walls
  if (entity.x < CONFIG.WALL_LEFT) {
    entity.x = CONFIG.WALL_LEFT;
    entity.vx = 0;
  } else if (entity.x + entity.w > CONFIG.WALL_RIGHT) {
    entity.x = CONFIG.WALL_RIGHT - entity.w;
    entity.vx = 0;
  }

  // Vertical pass
  const wasGrounded = entity.onGround;
  entity.onGround = false;
  entity.y += entity.vy * dt;

  for (const plat of platforms) {
    if (rectsOverlap(entity, plat)) {
      if (entity.vy > 0) {
        entity.y = plat.y - entity.h;
        if (!wasGrounded && entity.vy > 220) {
          entity.landSquash = 0.22;
        }
        entity.vy = 0;
        entity.onGround = true;
      } else if (entity.vy < 0) {
        entity.y = plat.y + plat.h;
        entity.vy = 0;
      }
    }
  }

  // Clamp against chamber ceiling
  if (entity.y < CONFIG.CEILING_Y) {
    entity.y = CONFIG.CEILING_Y;
    if (entity.vy < 0) {
      entity.vy = 0;
    }
  }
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
    this.heldKeys.delete(event.code);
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
    let axis = 0;
    if (this.heldKeys.has("KeyA") || this.heldKeys.has("ArrowLeft")) {
      axis -= 1;
    }
    if (this.heldKeys.has("KeyD") || this.heldKeys.has("ArrowRight")) {
      axis += 1;
    }
    return axis;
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
    return true;
  }

  update(dt, input, platforms) {
    // Update timers
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }
    if (this.geyserCooldown > 0) {
      this.geyserCooldown = Math.max(0, this.geyserCooldown - dt);
    }
    if (this.landSquash > 0) {
      this.landSquash = Math.max(0, this.landSquash - dt * 1.4);
    }
    if (this.pulseGlow > 0) {
      this.pulseGlow = Math.max(0, this.pulseGlow - dt * 2.8);
    }

    // Horizontal movement
    const moveAxis = input.getMoveAxis();
    if (moveAxis !== 0) {
      this.facing = moveAxis;
    }

    // Preserve brief knockback feel right after taking hazard damage
    const targetVx = moveAxis * CONFIG.PLAYER.SPEED;
    const accel = this.invulnTimer > 0.72 ? 6.0 : 20.0;
    this.vx += (targetVx - this.vx) * Math.min(1, accel * dt);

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
      this.landSquash = -0.16; // Stretch upward briefly
    }

    // Gravity
    this.vy = Math.min(CONFIG.PLAYER.MAX_FALL_SPEED, this.vy + CONFIG.PLAYER.GRAVITY * dt);

    // Move and resolve platform collisions
    moveAndCollide(this, platforms, dt);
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

    ctx.save();
    ctx.translate(footX, footY);
    ctx.scale(scaleX, scaleY);

    // Grounded contact shadow
    if (this.onGround) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
      ctx.beginPath();
      ctx.ellipse(0, 0, this.w * 0.56, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Main rig chassis
    ctx.fillStyle = "#c8863c";
    ctx.strokeStyle = "#f4c47d";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-this.w / 2, -this.h + 4, this.w, this.h - 10, 9);
    ctx.fill();
    ctx.stroke();

    // Boots / feet
    ctx.fillStyle = "#2b3945";
    ctx.fillRect(-13, -8, 10, 8);
    ctx.fillRect(3, -8, 10, 8);

    // Top dome & brass cap
    ctx.fillStyle = "#324454";
    ctx.beginPath();
    ctx.roundRect(-13, -this.h, 26, 12, 5);
    ctx.fill();
    ctx.strokeStyle = "#f4c47d";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Glowing visor facing movement direction
    const visorX = this.facing >= 0 ? -2 : -14;
    ctx.fillStyle = this.pulseGlow > 0.1 ? CONFIG.COLORS.emerald : CONFIG.COLORS.cyan;
    ctx.beginPath();
    ctx.roundRect(visorX, -this.h + 11, 16, 9, 4);
    ctx.fill();

    // Chest solenoid core indicator
    ctx.fillStyle = this.pulseGlow > 0.1 ? "#ffffff" : "#5ce1ff";
    ctx.beginPath();
    ctx.arc(0, -18, 5.5 + this.pulseGlow * 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

/* -------------------------------------------------------------------------
   7. LevelRuntime — Instantiates Active Entities from LEVEL_DATA
   ------------------------------------------------------------------------- */
class LevelRuntime {
  constructor(levelDef) {
    this.def = levelDef;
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
  drawBackground(ctx, time) {
    const grad = ctx.createLinearGradient(0, 0, 0, CONFIG.HEIGHT);
    grad.addColorStop(0, CONFIG.COLORS.bgTop);
    grad.addColorStop(1, CONFIG.COLORS.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

    // Subtle structural blueprint grid
    ctx.strokeStyle = CONFIG.COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 64; x < CONFIG.WIDTH; x += 64) {
      ctx.moveTo(x, CONFIG.CEILING_Y);
      ctx.lineTo(x, CONFIG.FLOOR_Y);
    }
    for (let y = CONFIG.CEILING_Y; y <= CONFIG.FLOOR_Y; y += 64) {
      ctx.moveTo(CONFIG.WALL_LEFT, y);
      ctx.lineTo(CONFIG.WALL_RIGHT, y);
    }
    ctx.stroke();

    // Decorative background geothermal pipes
    ctx.fillStyle = "rgba(91, 70, 52, 0.28)";
    ctx.fillRect(145, CONFIG.CEILING_Y, 26, CONFIG.FLOOR_Y - CONFIG.CEILING_Y);
    ctx.fillRect(765, CONFIG.CEILING_Y, 30, CONFIG.FLOOR_Y - CONFIG.CEILING_Y);
    ctx.fillRect(1170, CONFIG.CEILING_Y, 24, CONFIG.FLOOR_Y - CONFIG.CEILING_Y);

    // Subtle ambient pipe pressure pulse lines
    const glowAlpha = 0.12 + 0.08 * Math.sin(time * 2.2);
    ctx.strokeStyle = `rgba(92, 225, 255, ${glowAlpha.toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(158, CONFIG.CEILING_Y);
    ctx.lineTo(158, CONFIG.FLOOR_Y);
    ctx.moveTo(780, CONFIG.CEILING_Y);
    ctx.lineTo(780, CONFIG.FLOOR_Y);
    ctx.stroke();

    // Outer chamber frame walls & ceiling rail
    ctx.fillStyle = "#121b23";
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.CEILING_Y);
    ctx.fillRect(0, 0, CONFIG.WALL_LEFT, CONFIG.HEIGHT);
    ctx.fillRect(CONFIG.WALL_RIGHT, 0, CONFIG.WIDTH - CONFIG.WALL_RIGHT, CONFIG.HEIGHT);
    ctx.fillRect(0, CONFIG.FLOOR_Y, CONFIG.WIDTH, CONFIG.HEIGHT - CONFIG.FLOOR_Y);

    ctx.strokeStyle = "rgba(217, 154, 78, 0.32)";
    ctx.lineWidth = 2;
    ctx.strokeRect(
      CONFIG.WALL_LEFT,
      CONFIG.CEILING_Y,
      CONFIG.WALL_RIGHT - CONFIG.WALL_LEFT,
      CONFIG.FLOOR_Y - CONFIG.CEILING_Y
    );
  },

  drawPlatforms(ctx, platforms) {
    for (const p of platforms) {
      ctx.fillStyle = CONFIG.COLORS.platformBody;
      ctx.fillRect(p.x, p.y, p.w, p.h);

      // Top highlight edge
      ctx.fillStyle = p.isFloor ? "#6b543b" : CONFIG.COLORS.platformTop;
      ctx.fillRect(p.x, p.y, p.w, 5);

      // Riveted outline
      ctx.strokeStyle = p.isFloor ? "rgba(217, 154, 78, 0.5)" : "rgba(158, 179, 194, 0.4)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(p.x, p.y, p.w, p.h);

      if (!p.isFloor) {
        ctx.fillStyle = "rgba(217, 154, 78, 0.55)";
        ctx.beginPath();
        ctx.arc(p.x + 12, p.y + p.h / 2 + 2, 2.5, 0, Math.PI * 2);
        ctx.arc(p.x + p.w - 12, p.y + p.h / 2 + 2, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  },

  drawGeysers(ctx, geysers, time) {
    for (const g of geysers) {
      // Soft vertical lift column indicator
      const columnGrad = ctx.createLinearGradient(0, g.y, 0, g.y - g.steamHeight * 0.65);
      const baseAlpha = 0.14 + g.activeFlash * 0.25 + Math.sin(time * 6) * 0.03;
      columnGrad.addColorStop(0, `rgba(92, 225, 255, ${baseAlpha.toFixed(3)})`);
      columnGrad.addColorStop(1, "rgba(92, 225, 255, 0)");
      ctx.fillStyle = columnGrad;
      ctx.fillRect(g.x + 6, g.y - g.steamHeight * 0.65, g.w - 12, g.steamHeight * 0.65);

      // Brass vent nozzle
      ctx.fillStyle = "#1f3442";
      ctx.strokeStyle = CONFIG.COLORS.cyan;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(g.x, g.y, g.w, g.h, [4, 4, 0, 0]);
      ctx.fill();
      ctx.stroke();

      // Upward chevrons showing lift direction
      ctx.strokeStyle = "rgba(180, 245, 255, 0.72)";
      ctx.lineWidth = 2;
      const offset = (time * 38) % 24;
      for (let i = 0; i < 2; i += 1) {
        const y = g.y - 12 - i * 24 - offset;
        ctx.beginPath();
        ctx.moveTo(g.x + g.w / 2 - 10, y + 6);
        ctx.lineTo(g.x + g.w / 2, y - 2);
        ctx.lineTo(g.x + g.w / 2 + 10, y + 6);
        ctx.stroke();
      }
    }
  },

  drawHazards(ctx, hazards, time) {
    for (const h of hazards) {
      // Vent base
      const borderColor =
        h.state === "active"
          ? CONFIG.COLORS.hazard
          : h.state === "warn"
            ? CONFIG.COLORS.hazardWarn
            : "#6d4c42";

      ctx.fillStyle = "#2b1d1b";
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(h.x, h.y, h.w, h.h, [4, 4, 0, 0]);
      ctx.fill();
      ctx.stroke();

      // Warning shimmer before eruption
      if (h.state === "warn") {
        const blink = 0.28 + 0.25 * Math.sin(time * 26);
        ctx.fillStyle = `rgba(255, 188, 66, ${blink.toFixed(3)})`;
        ctx.fillRect(h.x + 8, h.y - h.jetHeight * 0.45, h.w - 16, h.jetHeight * 0.45);

        ctx.fillStyle = CONFIG.COLORS.hazardWarn;
        ctx.font = "bold 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("STEAM", h.x + h.w / 2, h.y - 12);
      }

      // Active scalding steam column
      if (h.state === "active") {
        const jetGrad = ctx.createLinearGradient(0, h.y, 0, h.y - h.jetHeight);
        jetGrad.addColorStop(0, "rgba(255, 94, 58, 0.85)");
        jetGrad.addColorStop(0.65, "rgba(255, 130, 68, 0.42)");
        jetGrad.addColorStop(1, "rgba(255, 130, 68, 0)");
        ctx.fillStyle = jetGrad;
        ctx.fillRect(h.x + 6, h.y - h.jetHeight, h.w - 12, h.jetHeight);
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

    this.player.update(dt, this.input, this.level.platforms);

    // Check geyser lift pads
    for (const geyser of this.level.geysers) {
      if (this.player.geyserCooldown <= 0 && rectsOverlap(this.player, geyser)) {
        this.player.vy = geyser.boost;
        this.player.onGround = false;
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
    WorldRenderer.drawBackground(ctx, this.worldTime);
    WorldRenderer.drawPlatforms(ctx, this.level.platforms);
    WorldRenderer.drawGeysers(ctx, this.level.geysers, this.worldTime);
    WorldRenderer.drawHazards(ctx, this.level.hazards, this.worldTime);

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
