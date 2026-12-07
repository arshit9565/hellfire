import type {
  FighterConfig,
  LimbId,
  MoveDefinition,
  SpecialMoveDefinition
} from '../configs/fighters/schema';
import type { StageConfig } from '../configs/stages/schema';
import { InputBuffer } from './InputBuffer';
import {
  FIXED_DT,
  MAX_SPECIAL_CHARGES,
  type BufferedFrame,
  type FighterRuntime,
  type FighterState,
  type SphereCollider,
  type Vec3
} from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function localToWorld(
  fx: number,
  fz: number,
  originX: number,
  originY: number,
  originZ: number,
  localLeft: number,
  localUp: number,
  localForward: number
): Vec3 {
  const lx = fz;
  const lz = -fx;
  return {
    x: originX + fx * localForward + lx * localLeft,
    y: originY + localUp,
    z: originZ + fz * localForward + lz * localLeft
  };
}

function specialToMoveDef(sp: SpecialMoveDefinition): MoveDefinition {
  return {
    id: sp.id,
    name: sp.name,
    notation: 'SPECIAL',
    button: 'S',
    startupFrames: sp.startupFrames,
    activeFrames: sp.activeFrames,
    recoveryFrames: sp.recoveryFrames,
    damage: 0, // Applied at cinematic climax (50% Max HP)
    chipDamage: 0,
    height: 'MID',
    hitstunFrames: 30,
    blockstunFrames: 18,
    hitstopFrames: 6,
    pushbackHit: 1.2,
    pushbackBlock: 0.6,
    forwardStep: sp.specialId === 'hulk_smash' ? 0.55 : 0.15,
    unblockable: sp.unblockable,
    limb: 'rightHand',
    hitboxRadius: sp.hitboxRadius,
    animStyle: sp.animStyle
  };
}

const WAKEUP_ATTACK_MOVE: MoveDefinition = {
  id: 'wakeup_kick',
  name: 'Wake-Up Kick',
  notation: 'WU+3',
  button: '3',
  isWakeupAttack: true,
  startupFrames: 9,
  activeFrames: 4,
  recoveryFrames: 18,
  damage: 75,
  chipDamage: 8,
  height: 'MID',
  hitstunFrames: 20,
  blockstunFrames: 12,
  hitstopFrames: 6,
  pushbackHit: 0.9,
  pushbackBlock: 0.45,
  forwardStep: 0.25,
  knockdown: true,
  limb: 'rightFoot',
  hitboxRadius: 0.44,
  animStyle: 'sweep'
};

export function createFighterRuntime(
  slot: 0 | 1,
  config: FighterConfig,
  startX: number,
  startZ: number,
  facingAngle: number
): FighterRuntime {
  const runtime: FighterRuntime = {
    slot,
    config,
    state: 'IDLE',
    stateFrame: 0,
    x: startX,
    y: 0,
    z: startZ,
    vx: 0,
    vy: 0,
    vz: 0,
    facingAngle,
    health: config.maxHealth,
    trailHealth: config.maxHealth,
    roundsWon: 0,
    specialCharges: MAX_SPECIAL_CHARGES,
    maxSpecialCharges: MAX_SPECIAL_CHARGES,
    currentMove: null,
    isExecutingSpecial: false,
    moveFrame: 0,
    moveHitConnected: false,
    armorAbsorbed: false,
    stunDuration: 0,
    wallSplat: false,
    juggleHits: 0,
    comboHitsTaken: 0,
    comboHitsDealt: 0,
    comboDamageDealt: 0,
    lastFrameAdvantage: null,
    lastFrameAdvantageLabel: '',
    activeHitbox: null,
    hurtboxes: {
      head: { x: startX, y: 1.55, z: startZ, radius: 0.25 },
      torso: { x: startX, y: 1.05, z: startZ, radius: config.hurtboxRadius },
      legs: { x: startX, y: 0.45, z: startZ, radius: config.hurtboxRadius * 0.92 }
    },
    limbPositions: {
      leftHand: { x: startX, y: 1.2, z: startZ },
      rightHand: { x: startX, y: 1.2, z: startZ },
      leftFoot: { x: startX, y: 0.15, z: startZ },
      rightFoot: { x: startX, y: 0.15, z: startZ },
      torso: { x: startX, y: 1.05, z: startZ },
      head: { x: startX, y: 1.6, z: startZ }
    },
    isBlocking: true,
    isCrouchBlocking: false,
    sidestepDirection: 1,
    dashType: 'NONE',
    dashTicks: 0,
    invulnTicks: 0,
    wakeupActionUsed: false,
    counterHitFlashTicks: 0,
    armorFlashTicks: 0
  };
  updateFighterColliders(runtime);
  return runtime;
}

export function resetFighterForRound(
  f: FighterRuntime,
  startX: number,
  startZ: number,
  facingAngle: number
): void {
  f.state = 'IDLE';
  f.stateFrame = 0;
  f.x = startX;
  f.y = 0;
  f.z = startZ;
  f.vx = 0;
  f.vz = 0;
  f.vy = 0;
  f.facingAngle = facingAngle;
  f.health = f.config.maxHealth;
  f.trailHealth = f.config.maxHealth;
  f.specialCharges = MAX_SPECIAL_CHARGES;
  f.maxSpecialCharges = MAX_SPECIAL_CHARGES;
  f.currentMove = null;
  f.isExecutingSpecial = false;
  f.moveFrame = 0;
  f.moveHitConnected = false;
  f.armorAbsorbed = false;
  f.stunDuration = 0;
  f.wallSplat = false;
  f.juggleHits = 0;
  f.comboHitsTaken = 0;
  f.comboHitsDealt = 0;
  f.comboDamageDealt = 0;
  f.lastFrameAdvantage = null;
  f.lastFrameAdvantageLabel = '';
  f.activeHitbox = null;
  f.isBlocking = true;
  f.isCrouchBlocking = false;
  f.dashType = 'NONE';
  f.dashTicks = 0;
  f.invulnTicks = 0;
  f.wakeupActionUsed = false;
  f.counterHitFlashTicks = 0;
  f.armorFlashTicks = 0;
  updateFighterColliders(f);
}

export function setFighterState(f: FighterRuntime, next: FighterState): void {
  if (f.state !== next) {
    f.state = next;
    f.stateFrame = 0;
    if (next !== 'KNOCKDOWN') {
      f.wakeupActionUsed = false;
    }
  }
}

export function startMove(
  f: FighterRuntime,
  move: MoveDefinition,
  isSpecial = false
): void {
  f.currentMove = move;
  f.isExecutingSpecial = isSpecial;
  f.moveFrame = 0;
  f.moveHitConnected = false;
  f.armorAbsorbed = false;
  f.isBlocking = false;
  f.isCrouchBlocking = false;
  f.dashType = 'NONE';
  f.dashTicks = 0;
  setFighterState(f, 'STARTUP');
}

export function isMoveInCancelWindow(f: FighterRuntime): boolean {
  if (!f.currentMove || !f.currentMove.cancelWindow || f.isExecutingSpecial) {
    return false;
  }
  const [start, end] = f.currentMove.cancelWindow;
  return f.moveFrame >= start && f.moveFrame <= end;
}

export function isMoveArmored(f: FighterRuntime): boolean {
  if (!f.currentMove || !f.currentMove.armorFrames || f.armorAbsorbed) return false;
  const [start, end] = f.currentMove.armorFrames;
  return f.moveFrame >= start && f.moveFrame <= end;
}

export function stepFighter(
  f: FighterRuntime,
  opp: FighterRuntime,
  inputBuffer: InputBuffer,
  stage: StageConfig,
  canAct: boolean
): { hitWallWhileKnocked: boolean } {
  f.stateFrame++;
  if (f.counterHitFlashTicks > 0) f.counterHitFlashTicks--;
  if (f.armorFlashTicks > 0) f.armorFlashTicks--;
  if (f.invulnTicks > 0) f.invulnTicks--;

  if (f.trailHealth > f.health) {
    f.trailHealth = Math.max(f.health, f.trailHealth - 3.6);
  }

  const dx = opp.x - f.x;
  const dz = opp.z - f.z;
  const dist = Math.hypot(dx, dz) || 0.001;
  const toOppX = dx / dist;
  const toOppZ = dz / dist;

  const canTrack =
    f.state === 'IDLE' ||
    f.state === 'WALK_FORWARD' ||
    f.state === 'WALK_BACK' ||
    f.state === 'SIDESTEP_LEFT' ||
    f.state === 'SIDESTEP_RIGHT' ||
    f.state === 'CROUCH' ||
    (f.state === 'STARTUP' && f.moveFrame <= 4);

  if (canTrack) {
    f.facingAngle = Math.atan2(toOppX, toOppZ);
  }

  const latest: BufferedFrame | null = inputBuffer.getLatest();
  const fx = Math.sin(f.facingAngle);
  const fz = Math.cos(f.facingAngle);
  const rx = -fz;
  const rz = fx;

  let hitWallWhileKnocked = false;

  const tryStartAttackOrSpecial = (): boolean => {
    if (!canAct || !latest) return false;

    if (
      latest.specialPressed &&
      f.specialCharges > 0 &&
      f.config.specialMove
    ) {
      f.specialCharges--;
      inputBuffer.consumeSpecialPress();
      startMove(f, specialToMoveDef(f.config.specialMove), true);
      return true;
    }

    const move = inputBuffer.matchMove(f.config.moves, null, false);
    if (move) {
      if (move.isThrow && move.throwPair) {
        inputBuffer.consumeThrowPresses(move.throwPair);
      } else {
        inputBuffer.consumeLatestPress(move.button);
      }
      startMove(f, move, false);
      return true;
    }
    return false;
  };

  switch (f.state) {
    case 'KO': {
      f.activeHitbox = null;
      f.isBlocking = false;
      f.isCrouchBlocking = false;
      f.isExecutingSpecial = false;
      if (f.y > 0 || f.vy > 0) {
        f.vy -= f.config.gravity * FIXED_DT;
        f.y = Math.max(0, f.y + f.vy * FIXED_DT);
        if (f.y === 0) f.vy = 0;
      }
      f.x += f.vx * FIXED_DT;
      f.z += f.vz * FIXED_DT;
      f.vx *= 0.86;
      f.vz *= 0.86;
      break;
    }

    case 'HITSTUN':
    case 'BLOCKSTUN': {
      f.activeHitbox = null;
      f.isExecutingSpecial = false;
      f.isBlocking = f.state === 'BLOCKSTUN';
      f.x += f.vx * FIXED_DT;
      f.z += f.vz * FIXED_DT;
      f.vx *= 0.82;
      f.vz *= 0.82;

      if (f.stateFrame >= f.stunDuration) {
        f.wallSplat = false;
        f.vx = 0;
        f.vz = 0;
        if (f.state === 'HITSTUN') {
          f.comboHitsTaken = 0;
        }
        setFighterState(f, 'IDLE');
      }
      break;
    }

    case 'LAUNCHED': {
      f.activeHitbox = null;
      f.isExecutingSpecial = false;
      f.isBlocking = false;
      f.isCrouchBlocking = false;
      f.vy -= f.config.gravity * FIXED_DT;
      f.y += f.vy * FIXED_DT;
      f.x += f.vx * FIXED_DT;
      f.z += f.vz * FIXED_DT;
      f.vx *= 0.96;
      f.vz *= 0.96;

      if (f.y <= 0) {
        f.y = 0;
        f.vy = 0;
        f.vx *= 0.4;
        f.vz *= 0.4;
        f.juggleHits = 0;
        f.comboHitsTaken = 0;
        f.stunDuration = 28;
        setFighterState(f, 'KNOCKDOWN');
      }
      break;
    }

    case 'KNOCKDOWN': {
      f.activeHitbox = null;
      f.isExecutingSpecial = false;
      f.isBlocking = false;
      f.isCrouchBlocking = false;
      f.x += f.vx * FIXED_DT;
      f.z += f.vz * FIXED_DT;
      f.vx *= 0.84;
      f.vz *= 0.84;

      // Tekken 3 Tech-Roll & Wake-Up Attack window
      if (canAct && latest && !f.wakeupActionUsed && f.stateFrame >= 6 && f.stateFrame <= 22) {
        const hasAttackBtn = latest.pressedButtons.some((b) => b !== 'S');
        if (hasAttackBtn) {
          f.wakeupActionUsed = true;
          f.invulnTicks = 8;
          f.comboHitsTaken = 0;
          latest.pressedButtons.forEach((b) => inputBuffer.consumeLatestPress(b));
          startMove(f, WAKEUP_ATTACK_MOVE, false);
          break;
        }
        if (latest.sidestepLeft || latest.sidestepRight || latest.back) {
          f.wakeupActionUsed = true;
          f.invulnTicks = 12;
          f.vx = 0;
          f.vz = 0;
          f.comboHitsTaken = 0;
          if (latest.sidestepLeft) {
            f.sidestepDirection = -1;
            setFighterState(f, 'SIDESTEP_LEFT');
          } else if (latest.sidestepRight) {
            f.sidestepDirection = 1;
            setFighterState(f, 'SIDESTEP_RIGHT');
          } else {
            f.x -= toOppX * 0.45;
            f.z -= toOppZ * 0.45;
            setFighterState(f, 'IDLE');
          }
          break;
        }
      }

      if (f.stateFrame >= f.stunDuration) {
        f.vx = 0;
        f.vz = 0;
        f.comboHitsTaken = 0;
        setFighterState(f, 'IDLE');
      }
      break;
    }

    case 'STARTUP':
    case 'ACTIVE':
    case 'RECOVERY': {
      const move = f.currentMove;
      if (!move) {
        f.isExecutingSpecial = false;
        setFighterState(f, 'IDLE');
        break;
      }

      f.moveFrame++;
      f.isBlocking = false;
      f.isCrouchBlocking = false;

      if (move.forwardStep && f.moveFrame <= move.startupFrames + 2) {
        const stepSpeed = (move.forwardStep / Math.max(1, move.startupFrames)) * 60;
        f.x += fx * stepSpeed * FIXED_DT;
        f.z += fz * stepSpeed * FIXED_DT;
      }

      if (canAct && isMoveInCancelWindow(f)) {
        const nextMove = inputBuffer.matchMove(f.config.moves, move.id, true);
        if (nextMove) {
          inputBuffer.consumeLatestPress(nextMove.button);
          startMove(f, nextMove, false);
          break;
        }
      }

      const activeStart = move.startupFrames + 1;
      const activeEnd = move.startupFrames + move.activeFrames;
      const totalFrames = activeEnd + move.recoveryFrames;

      if (f.moveFrame >= activeStart && f.moveFrame <= activeEnd) {
        setFighterState(f, 'ACTIVE');
      } else if (f.moveFrame > activeEnd && f.moveFrame <= totalFrames) {
        setFighterState(f, 'RECOVERY');
      } else if (f.moveFrame > totalFrames) {
        f.currentMove = null;
        f.isExecutingSpecial = false;
        f.moveFrame = 0;
        f.activeHitbox = null;
        setFighterState(f, 'IDLE');
      }
      break;
    }

    case 'SIDESTEP_LEFT':
    case 'SIDESTEP_RIGHT': {
      f.activeHitbox = null;
      f.isBlocking = false;
      f.isCrouchBlocking = false;

      if (tryStartAttackOrSpecial()) break;

      const tangentX = rx * f.sidestepDirection;
      const tangentZ = rz * f.sidestepDirection;
      f.x += tangentX * f.config.sidestepSpeed * FIXED_DT;
      f.z += tangentZ * f.config.sidestepSpeed * FIXED_DT;

      const newDist = Math.hypot(opp.x - f.x, opp.z - f.z);
      if (newDist > dist && dist > 1.0) {
        const pull = (newDist - dist) * 0.65;
        f.x += ((opp.x - f.x) / newDist) * pull;
        f.z += ((opp.z - f.z) / newDist) * pull;
      }

      const stillStepping =
        latest &&
        ((f.state === 'SIDESTEP_LEFT' && latest.sidestepLeft) ||
          (f.state === 'SIDESTEP_RIGHT' && latest.sidestepRight));

      if (f.stateFrame >= 16 || (!stillStepping && f.stateFrame >= 10)) {
        setFighterState(f, 'IDLE');
      }
      break;
    }

    case 'IDLE':
    case 'WALK_FORWARD':
    case 'WALK_BACK':
    case 'CROUCH': {
      f.activeHitbox = null;
      f.vx = 0;
      f.vz = 0;
      f.currentMove = null;
      f.isExecutingSpecial = false;
      f.moveFrame = 0;

      if (!canAct || !latest) {
        f.isBlocking = true; // Neutral Guard when standing idle
        f.isCrouchBlocking = false;
        f.dashType = 'NONE';
        f.dashTicks = 0;
        setFighterState(f, 'IDLE');
        break;
      }

      // 1. Attacks / Throws / Special always take top priority
      if (tryStartAttackOrSpecial()) break;

      // 2. Active Forward Dash or Backdash with Tekken 3 cancel windows
      if (f.dashTicks > 0) {
        f.dashTicks--;
        if (f.dashType === 'BACK') {
          // Backdash cancel window after 4 frames into crouch (KBD), sidestep, or forward
          if (f.stateFrame >= 4 && (latest.down || latest.sidestepLeft || latest.sidestepRight || latest.forward)) {
            f.dashType = 'NONE';
            f.dashTicks = 0;
          } else {
            f.isBlocking = true;
            f.isCrouchBlocking = false;
            setFighterState(f, 'WALK_BACK');
            f.x -= toOppX * f.config.walkBackSpeed * 2.4 * FIXED_DT;
            f.z -= toOppZ * f.config.walkBackSpeed * 2.4 * FIXED_DT;
            break;
          }
        } else if (f.dashType === 'FORWARD') {
          if (f.stateFrame >= 5 && (latest.back || latest.down || latest.sidestepLeft || latest.sidestepRight)) {
            f.dashType = 'NONE';
            f.dashTicks = 0;
          } else {
            f.isBlocking = false;
            f.isCrouchBlocking = false;
            setFighterState(f, 'WALK_FORWARD');
            f.x += toOppX * f.config.walkForwardSpeed * 2.2 * FIXED_DT;
            f.z += toOppZ * f.config.walkForwardSpeed * 2.2 * FIXED_DT;
            break;
          }
        }
        if (f.dashTicks <= 0) {
          f.dashType = 'NONE';
        }
      }

      // Trigger new dashes on double-tap
      if (latest.dashForward && !latest.down) {
        f.dashType = 'FORWARD';
        f.dashTicks = 13;
        f.isBlocking = false;
        setFighterState(f, 'WALK_FORWARD');
        f.x += toOppX * f.config.walkForwardSpeed * 2.2 * FIXED_DT;
        f.z += toOppZ * f.config.walkForwardSpeed * 2.2 * FIXED_DT;
        break;
      }
      if (latest.dashBack && !latest.down) {
        f.dashType = 'BACK';
        f.dashTicks = 13;
        f.isBlocking = true;
        setFighterState(f, 'WALK_BACK');
        f.x -= toOppX * f.config.walkBackSpeed * 2.4 * FIXED_DT;
        f.z -= toOppZ * f.config.walkBackSpeed * 2.4 * FIXED_DT;
        break;
      }

      // 3. 3D Sidesteps
      if (latest.sidestepLeft && !latest.down) {
        f.sidestepDirection = -1;
        f.isBlocking = false;
        setFighterState(f, 'SIDESTEP_LEFT');
        break;
      }
      if (latest.sidestepRight && !latest.down) {
        f.sidestepDirection = 1;
        f.isBlocking = false;
        setFighterState(f, 'SIDESTEP_RIGHT');
        break;
      }

      // 4. Crouch (Down-Back = Low guard; pure Down = crouch only)
      if (latest.down) {
        f.isBlocking = latest.back;
        f.isCrouchBlocking = latest.back;
        setFighterState(f, 'CROUCH');
        break;
      }

      f.isCrouchBlocking = false;

      // 5. Walk Forward / Back / Neutral Guard Idle
      if (latest.forward) {
        f.isBlocking = false;
        setFighterState(f, 'WALK_FORWARD');
        f.x += toOppX * f.config.walkForwardSpeed * FIXED_DT;
        f.z += toOppZ * f.config.walkForwardSpeed * FIXED_DT;
      } else if (latest.back) {
        f.isBlocking = true;
        setFighterState(f, 'WALK_BACK');
        f.x -= toOppX * f.config.walkBackSpeed * FIXED_DT;
        f.z -= toOppZ * f.config.walkBackSpeed * FIXED_DT;
      } else {
        // Tekken 3 Neutral Guard: standing IDLE automatically guards High & Mid
        f.isBlocking = true;
        setFighterState(f, 'IDLE');
      }
      break;
    }
  }

  const clamped = clampToStageBounds(f, stage);
  if (
    clamped.hitWall &&
    (f.state === 'HITSTUN' || f.state === 'LAUNCHED') &&
    Math.hypot(f.vx, f.vz) > 2.0
  ) {
    hitWallWhileKnocked = true;
  }

  updateFighterColliders(f);
  return { hitWallWhileKnocked };
}

export function clampToStageBounds(
  f: FighterRuntime,
  stage: StageConfig
): { hitWall: boolean; wallNormalX: number; wallNormalZ: number } {
  const margin = f.config.hurtboxRadius + 0.15;
  const b = stage.bounds;

  if (b.shape === 'circle') {
    const maxR = (b.radius ?? 6.5) - margin;
    const dist = Math.hypot(f.x, f.z);
    if (dist > maxR && dist > 0.0001) {
      const nx = -f.x / dist;
      const nz = -f.z / dist;
      f.x = (f.x / dist) * maxR;
      f.z = (f.z / dist) * maxR;
      return { hitWall: true, wallNormalX: nx, wallNormalZ: nz };
    }
    return { hitWall: false, wallNormalX: 0, wallNormalZ: 0 };
  }

  if (b.shape === 'octagon') {
    const maxR = (b.radius ?? 6.4) - margin;
    const apothem = maxR * Math.cos(Math.PI / 8);
    let hitWall = false;
    let nx = 0;
    let nz = 0;

    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const ax = Math.cos(a);
      const az = Math.sin(a);
      const proj = f.x * ax + f.z * az;
      if (proj > apothem) {
        const excess = proj - apothem;
        f.x -= ax * excess;
        f.z -= az * excess;
        hitWall = true;
        nx = -ax;
        nz = -az;
      }
    }
    return { hitWall, wallNormalX: nx, wallNormalZ: nz };
  }

  const hw = (b.halfWidth ?? 6.6) - margin;
  const hd = (b.halfDepth ?? 4.4) - margin;
  let hitWall = false;
  let nx = 0;
  let nz = 0;

  if (f.x > hw) {
    f.x = hw;
    hitWall = true;
    nx = -1;
  } else if (f.x < -hw) {
    f.x = -hw;
    hitWall = true;
    nx = 1;
  }

  if (f.z > hd) {
    f.z = hd;
    hitWall = true;
    nz = -1;
  } else if (f.z < -hd) {
    f.z = -hd;
    hitWall = true;
    nz = 1;
  }

  return { hitWall, wallNormalX: nx, wallNormalZ: nz };
}

export function resolveBodyPushbox(
  p1: FighterRuntime,
  p2: FighterRuntime,
  stage: StageConfig
): void {
  if (p1.state === 'KO' || p2.state === 'KO') return;
  const minSep = (p1.config.hurtboxRadius + p2.config.hurtboxRadius) * 0.92;
  const dx = p2.x - p1.x;
  const dz = p2.z - p1.z;
  const dist = Math.hypot(dx, dz);
  const verticalOverlap = Math.abs(p1.y - p2.y) < 1.3;

  if (verticalOverlap && dist < minSep) {
    const nx = dist > 0.0001 ? dx / dist : 1;
    const nz = dist > 0.0001 ? dz / dist : 0;
    const push = (minSep - dist) * 0.5;
    p1.x -= nx * push;
    p1.z -= nz * push;
    p2.x += nx * push;
    p2.z += nz * push;
    clampToStageBounds(p1, stage);
    clampToStageBounds(p2, stage);
    updateFighterColliders(p1);
    updateFighterColliders(p2);
  }
}

export function updateFighterColliders(f: FighterRuntime): void {
  const fx = Math.sin(f.facingAngle);
  const fz = Math.cos(f.facingAngle);
  const hScale = f.config.visuals.heightScale;
  const crouching =
    f.state === 'CROUCH' ||
    (f.currentMove?.animStyle === 'sweep' &&
      (f.state === 'STARTUP' || f.state === 'ACTIVE'));
  const knocked = f.state === 'KNOCKDOWN' || f.state === 'KO';

  const baseY = f.y;
  const r = f.config.hurtboxRadius;

  if (knocked) {
    f.hurtboxes = {
      head: { x: f.x - fx * 0.55, y: baseY + 0.25, z: f.z - fz * 0.55, radius: 0.28 },
      torso: { x: f.x, y: baseY + 0.28, z: f.z, radius: r * 0.95 },
      legs: { x: f.x + fx * 0.45, y: baseY + 0.22, z: f.z + fz * 0.45, radius: 0.3 }
    };
  } else if (crouching) {
    f.hurtboxes = {
      head: { x: f.x + fx * 0.14, y: baseY + 0.98 * hScale, z: f.z + fz * 0.14, radius: 0.25 },
      torso: { x: f.x, y: baseY + 0.66 * hScale, z: f.z, radius: r },
      legs: { x: f.x, y: baseY + 0.3 * hScale, z: f.z, radius: r * 0.95 }
    };
  } else {
    f.hurtboxes = {
      head: { x: f.x + fx * 0.06, y: baseY + 1.56 * hScale, z: f.z + fz * 0.06, radius: 0.25 },
      torso: { x: f.x, y: baseY + 1.06 * hScale, z: f.z, radius: r },
      legs: { x: f.x, y: baseY + 0.46 * hScale, z: f.z, radius: r * 0.9 }
    };
  }

  let rHand: [number, number, number] = [-0.26, 1.24 * hScale, 0.32];
  let lHand: [number, number, number] = [0.24, 1.26 * hScale, 0.36];
  let rFoot: [number, number, number] = [-0.18, 0.12, -0.14];
  let lFoot: [number, number, number] = [0.18, 0.12, 0.16];
  let torsoOff: [number, number, number] = [0, 1.06 * hScale, 0.05];
  let headOff: [number, number, number] = [0, 1.58 * hScale, 0.05];

  if (crouching) {
    rHand = [-0.24, 0.78 * hScale, 0.32];
    lHand = [0.22, 0.8 * hScale, 0.36];
    torsoOff = [0, 0.68 * hScale, 0.08];
    headOff = [0, 1.02 * hScale, 0.12];
  }

  if (
    f.currentMove &&
    (f.state === 'STARTUP' || f.state === 'ACTIVE' || f.state === 'RECOVERY')
  ) {
    const m = f.currentMove;
    const total = m.startupFrames + m.activeFrames + m.recoveryFrames;
    const activeMid = m.startupFrames + m.activeFrames * 0.5;
    let ext = 0;
    if (f.moveFrame <= activeMid) {
      ext = clamp(f.moveFrame / Math.max(1, m.startupFrames), 0, 1);
    } else {
      ext = clamp(1 - (f.moveFrame - activeMid) / Math.max(1, total - activeMid), 0, 1);
    }

    switch (m.animStyle) {
      case 'jab':
        lHand = [0.12 * (1 - ext), 1.36 * hScale, 0.34 + ext * 0.74];
        break;
      case 'cross':
      case 'palm_thrust':
      case 'throw_grab':
        rHand = [-0.1 * (1 - ext), 1.3 * hScale, 0.32 + ext * 0.84];
        lHand = [0.1 * (1 - ext), 1.3 * hScale, 0.32 + ext * 0.76];
        torsoOff = [0, 1.04 * hScale, ext * 0.22];
        break;
      case 'hook':
        rHand = [-0.28 * (1 - ext) + 0.12 * ext, 1.32 * hScale, 0.3 + ext * 0.78];
        torsoOff = [0, 1.04 * hScale, ext * 0.2];
        break;
      case 'uppercut':
        rHand = [-0.14, (0.95 + ext * 0.62) * hScale, 0.28 + ext * 0.72];
        torsoOff = [0, (0.96 + ext * 0.14) * hScale, ext * 0.2];
        break;
      case 'low_kick':
        lFoot = [0.08, 0.32 * hScale, 0.16 + ext * 0.88];
        break;
      case 'sweep':
        rFoot = [-0.08, 0.2 * hScale, 0.12 + ext * 0.96];
        torsoOff = [0, 0.68 * hScale, ext * 0.16];
        break;
      case 'roundhouse':
        rFoot = [-0.12 * (1 - ext), (0.25 + ext * 0.96) * hScale, 0.15 + ext * 0.9];
        break;
      case 'axe_kick':
        rFoot = [-0.05, (0.3 + ext * 1.1) * hScale, 0.18 + ext * 0.84];
        break;
      case 'overhead_slam':
        rHand = [-0.1, (1.65 - ext * 0.45) * hScale, 0.24 + ext * 0.84];
        lHand = [0.1, (1.65 - ext * 0.45) * hScale, 0.24 + ext * 0.84];
        torsoOff = [0, 1.06 * hScale, ext * 0.28];
        break;
      case 'shoulder_ram':
        torsoOff = [0, 1.02 * hScale, 0.1 + ext * 0.68];
        rHand = [-0.24, 1.05 * hScale, 0.3 + ext * 0.54];
        break;
    }
  }

  const mapLimb = (off: [number, number, number]): Vec3 =>
    localToWorld(fx, fz, f.x, baseY, f.z, off[0], off[1], off[2]);

  f.limbPositions = {
    rightHand: mapLimb(rHand),
    leftHand: mapLimb(lHand),
    rightFoot: mapLimb(rFoot),
    leftFoot: mapLimb(lFoot),
    torso: mapLimb(torsoOff),
    head: mapLimb(headOff)
  };

  if (f.state === 'ACTIVE' && f.currentMove) {
    if (f.isExecutingSpecial) {
      // Special hitbox reaches forward along facing angle up to specialMove.range
      const reach = Math.min(2.2, f.config.specialMove.range * 0.55);
      f.activeHitbox = {
        x: f.x + fx * reach,
        y: baseY + 1.1 * hScale,
        z: f.z + fz * reach,
        radius: f.currentMove.hitboxRadius
      };
      return;
    }

    const limbId: LimbId = f.currentMove.limb;
    const pos = f.limbPositions[limbId];
    const off = f.currentMove.hitboxOffset;
    const hitPos = off
      ? {
          x: pos.x + fx * off[2] + fz * off[0],
          y: pos.y + off[1],
          z: pos.z + fz * off[2] - fx * off[0]
        }
      : pos;
    f.activeHitbox = {
      x: hitPos.x,
      y: hitPos.y,
      z: hitPos.z,
      radius: f.currentMove.hitboxRadius
    } satisfies SphereCollider;
  } else {
    f.activeHitbox = null;
  }
}
