import type { MoveDefinition } from '../configs/fighters/schema';
import type { StageConfig } from '../configs/stages/schema';
import {
  clampToStageBounds,
  isMoveArmored,
  setFighterState,
  updateFighterColliders
} from './FighterStateMachine';
import type { CombatEvent, FighterRuntime, SphereCollider } from './types';

function spheresOverlap(a: SphereCollider, b: SphereCollider): boolean {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  const sumR = a.radius + b.radius;
  return dx * dx + dy * dy + dz * dz <= sumR * sumR;
}

function getTargetHurtboxes(defender: FighterRuntime): SphereCollider[] {
  return [
    defender.hurtboxes.head,
    defender.hurtboxes.torso,
    defender.hurtboxes.legs
  ];
}

function isDefenderCrouching(defender: FighterRuntime): boolean {
  return (
    defender.state === 'CROUCH' ||
    (defender.currentMove?.animStyle === 'sweep' &&
      (defender.state === 'STARTUP' || defender.state === 'ACTIVE'))
  );
}

function canBlockAttack(defender: FighterRuntime, move: MoveDefinition): boolean {
  if (move.unblockable || move.isThrow) {
    return false;
  }

  // Tekken 3 Neutral Guard (IDLE) + active Back (WALK_BACK) + Crouch Back (CROUCH + isCrouchBlocking)
  const guardableState =
    defender.state === 'IDLE' ||
    defender.state === 'WALK_BACK' ||
    defender.state === 'CROUCH' ||
    defender.state === 'BLOCKSTUN';

  if (!guardableState || !defender.isBlocking) {
    return false;
  }

  if (defender.isCrouchBlocking) {
    return move.height === 'LOW';
  }
  return move.height === 'HIGH' || move.height === 'MID';
}

export class CombatResolver {
  public resolve(
    p1: FighterRuntime,
    p2: FighterRuntime,
    stage: StageConfig
  ): { events: CombatEvent[]; hitstopTicks: number } {
    const events: CombatEvent[] = [];
    let hitstopTicks = 0;

    const r1 = this.checkAttack(p1, p2, stage);
    if (r1.event) {
      events.push(r1.event);
      hitstopTicks = Math.max(hitstopTicks, r1.hitstop);
    }

    const r2 = this.checkAttack(p2, p1, stage);
    if (r2.event) {
      events.push(r2.event);
      hitstopTicks = Math.max(hitstopTicks, r2.hitstop);
    }

    return { events, hitstopTicks };
  }

  private checkAttack(
    attacker: FighterRuntime,
    defender: FighterRuntime,
    stage: StageConfig
  ): { event: CombatEvent | null; hitstop: number } {
    if (
      attacker.state !== 'ACTIVE' ||
      !attacker.currentMove ||
      !attacker.activeHitbox ||
      attacker.moveHitConnected
    ) {
      return { event: null, hitstop: 0 };
    }

    if (
      defender.state === 'KO' ||
      defender.state === 'KNOCKDOWN' ||
      defender.invulnTicks > 0
    ) {
      return { event: null, hitstop: 0 };
    }

    const move = attacker.currentMove;

    // 0. Check Special Move Connection (range + facing cone so sidestepping can dodge!)
    if (attacker.isExecutingSpecial) {
      const sp = attacker.config.specialMove;
      const dx = defender.x - attacker.x;
      const dz = defender.z - attacker.z;
      const dist = Math.hypot(dx, dz);
      if (dist > sp.range) {
        return { event: null, hitstop: 0 };
      }

      // Check attacker facing alignment (sidestepping close-range grapples evades them!)
      const fx = Math.sin(attacker.facingAngle);
      const fz = Math.cos(attacker.facingAngle);
      const dot = dist > 0.01 ? (dx * fx + dz * fz) / dist : 1;
      const minDot = sp.specialId === 'hulk_smash' ? 0.55 : 0.35;
      if (dot < minDot) {
        return { event: null, hitstop: 0 };
      }

      if (
        !sp.unblockable &&
        canBlockAttack(defender, move)
      ) {
        attacker.moveHitConnected = true;
        defender.stunDuration = move.blockstunFrames;
        setFighterState(defender, 'BLOCKSTUN');
        return {
          event: {
            type: 'BLOCK',
            attackerSlot: attacker.slot,
            defenderSlot: defender.slot,
            position: { x: defender.x, y: 1.15, z: defender.z },
            moveName: sp.name,
            damage: 0,
            comboCount: 0
          },
          hitstop: 6
        };
      }

      attacker.moveHitConnected = true;
      return {
        event: {
          type: 'SPECIAL_START',
          attackerSlot: attacker.slot,
          defenderSlot: defender.slot,
          position: { x: defender.x, y: 1.1, z: defender.z },
          moveName: sp.name,
          damage: 0,
          comboCount: attacker.comboHitsDealt,
          specialId: sp.specialId
        },
        hitstop: 0
      };
    }

    // HIGH attacks and Throws whiff cleanly against crouching fighters!
    if ((move.height === 'HIGH' || move.isThrow) && isDefenderCrouching(defender)) {
      return { event: null, hitstop: 0 };
    }

    const hitbox = attacker.activeHitbox;
    const hurtboxes = getTargetHurtboxes(defender);
    const overlaps = hurtboxes.some((hb) => spheresOverlap(hitbox, hb));
    if (!overlaps) {
      return { event: null, hitstop: 0 };
    }

    attacker.moveHitConnected = true;

    const remainingAttackerFrames =
      move.startupFrames +
      move.activeFrames +
      move.recoveryFrames -
      attacker.moveFrame;

    const dx = defender.x - attacker.x;
    const dz = defender.z - attacker.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const dirX = dx / dist;
    const dirZ = dz / dist;

    // 1. Check Armor Frames on defender (unless throw)
    if (!move.isThrow && isMoveArmored(defender)) {
      defender.armorAbsorbed = true;
      defender.armorFlashTicks = 12;
      const chip = Math.round(move.damage * 0.45);
      defender.health = Math.max(1, defender.health - chip);

      return {
        event: {
          type: 'ARMOR',
          attackerSlot: attacker.slot,
          defenderSlot: defender.slot,
          position: { x: hitbox.x, y: hitbox.y, z: hitbox.z },
          moveName: move.name,
          damage: chip,
          comboCount: attacker.comboHitsDealt
        },
        hitstop: 5
      };
    }

    // 2. Check Guard / Block (Neutral Guard, Back, or Down-Back)
    if (canBlockAttack(defender, move)) {
      defender.health = Math.max(1, defender.health - move.chipDamage);
      defender.stunDuration = move.blockstunFrames;
      defender.vx = dirX * move.pushbackBlock * 12;
      defender.vz = dirZ * move.pushbackBlock * 12;
      defender.currentMove = null;
      defender.isExecutingSpecial = false;
      defender.moveFrame = 0;
      defender.activeHitbox = null;
      setFighterState(defender, 'BLOCKSTUN');

      const adv =
        remainingAttackerFrames > 0
          ? move.blockstunFrames - remainingAttackerFrames
          : move.blockstunFrames;
      attacker.lastFrameAdvantage = adv;
      attacker.lastFrameAdvantageLabel = `${adv >= 0 ? '+' : ''}${adv} on block`;

      return {
        event: {
          type: 'BLOCK',
          attackerSlot: attacker.slot,
          defenderSlot: defender.slot,
          position: { x: hitbox.x, y: hitbox.y, z: hitbox.z },
          moveName: move.name,
          move,
          damage: move.chipDamage,
          comboCount: 0
        },
        hitstop: Math.max(4, move.hitstopFrames - 1)
      };
    }

    // 3. Clean Hit, Counter Hit, or Throw
    const isCounterHit =
      !move.isThrow &&
      (defender.state === 'STARTUP' || defender.state === 'ACTIVE');
    const chBonus = isCounterHit ? move.counterHitBonus : undefined;

    const dmgScale =
      defender.state === 'LAUNCHED'
        ? Math.max(0.4, 1 - defender.juggleHits * 0.12)
        : 1.0;

    const finalDamage = Math.round(
      move.damage * (chBonus?.damageMultiplier ?? 1) * dmgScale
    );
    const finalHitstun = move.hitstunFrames + (chBonus?.extraHitstun ?? 0);

    defender.health = Math.max(0, defender.health - finalDamage);
    defender.currentMove = null;
    defender.isExecutingSpecial = false;
    defender.moveFrame = 0;
    defender.activeHitbox = null;
    defender.isBlocking = false;
    defender.isCrouchBlocking = false;
    defender.comboHitsTaken++;

    attacker.comboHitsDealt = defender.comboHitsTaken;
    attacker.comboDamageDealt += finalDamage;

    if (isCounterHit) {
      defender.counterHitFlashTicks = 12;
    }

    const adv = finalHitstun - remainingAttackerFrames;
    attacker.lastFrameAdvantage = adv;
    attacker.lastFrameAdvantageLabel = `${adv >= 0 ? '+' : ''}${adv} on hit${
      isCounterHit ? ' (CH)' : ''
    }`;

    // KO check
    if (defender.health <= 0) {
      defender.vx = dirX * Math.max(move.pushbackHit, 1.2) * 8;
      defender.vz = dirZ * Math.max(move.pushbackHit, 1.2) * 8;
      defender.vy = 5.4;
      setFighterState(defender, 'KO');

      return {
        event: {
          type: 'KO',
          attackerSlot: attacker.slot,
          defenderSlot: defender.slot,
          position: { x: hitbox.x, y: hitbox.y, z: hitbox.z },
          moveName: move.name,
          move,
          damage: finalDamage,
          comboCount: attacker.comboHitsDealt
        },
        hitstop: 10
      };
    }

    // Tekken 3 Air Juggle Launch physics (tuned for 3-5 hit juggles!)
    const launchY = chBonus?.launchVelocityY ?? move.launchVelocityY ?? 0;
    if (launchY > 0 || defender.state === 'LAUNCHED') {
      const airLift =
        launchY > 0
          ? launchY
          : Math.max(3.6, 5.9 - defender.juggleHits * 0.45);
      const pushX =
        defender.state === 'LAUNCHED'
          ? 1.55
          : move.launchVelocityX ?? move.pushbackHit * 3.0;
      defender.vy = airLift;
      defender.vx = dirX * pushX;
      defender.vz = dirZ * pushX;
      if (defender.state === 'LAUNCHED') {
        defender.juggleHits++;
      } else {
        defender.juggleHits = 1;
      }
      setFighterState(defender, 'LAUNCHED');

      return {
        event: {
          type: isCounterHit ? 'COUNTER_HIT' : 'LAUNCH',
          attackerSlot: attacker.slot,
          defenderSlot: defender.slot,
          position: { x: hitbox.x, y: hitbox.y, z: hitbox.z },
          moveName: move.name,
          move,
          damage: finalDamage,
          comboCount: attacker.comboHitsDealt
        },
        hitstop: move.hitstopFrames
      };
    }

    // Knockdown / Throw
    if (move.knockdown || move.isThrow) {
      defender.vx = dirX * move.pushbackHit * 8.5;
      defender.vz = dirZ * move.pushbackHit * 8.5;
      defender.stunDuration = 32;
      setFighterState(defender, 'KNOCKDOWN');
      return {
        event: {
          type: move.isThrow ? 'THROW' : isCounterHit ? 'COUNTER_HIT' : 'HIT',
          attackerSlot: attacker.slot,
          defenderSlot: defender.slot,
          position: { x: hitbox.x, y: hitbox.y, z: hitbox.z },
          moveName: move.name,
          move,
          damage: finalDamage,
          comboCount: attacker.comboHitsDealt
        },
        hitstop: move.hitstopFrames
      };
    }

    // Standard Hitstun + wall-splat probe
    defender.stunDuration = finalHitstun;
    defender.vx = dirX * move.pushbackHit * 13;
    defender.vz = dirZ * move.pushbackHit * 13;
    setFighterState(defender, 'HITSTUN');

    const wantsWallSplat = Boolean(move.wallSplat || chBonus?.wallSplat);
    if (wantsWallSplat) {
      const probe = {
        ...defender,
        x: defender.x + dirX * 0.75,
        z: defender.z + dirZ * 0.75
      };
      const wallCheck = clampToStageBounds(probe, stage);
      if (wallCheck.hitWall) {
        defender.wallSplat = true;
        defender.stunDuration = Math.max(finalHitstun + 18, 38);
        defender.x = probe.x;
        defender.z = probe.z;
        defender.vx = wallCheck.wallNormalX * 1.4;
        defender.vz = wallCheck.wallNormalZ * 1.4;
        updateFighterColliders(defender);

        return {
          event: {
            type: 'WALL_SPLAT',
            attackerSlot: attacker.slot,
            defenderSlot: defender.slot,
            position: { x: defender.x, y: 1.15, z: defender.z },
            moveName: move.name,
            move,
            damage: finalDamage,
            comboCount: attacker.comboHitsDealt
          },
          hitstop: move.hitstopFrames + 2
        };
      }
    }

    return {
      event: {
        type: isCounterHit ? 'COUNTER_HIT' : 'HIT',
        attackerSlot: attacker.slot,
        defenderSlot: defender.slot,
        position: { x: hitbox.x, y: hitbox.y, z: hitbox.z },
        moveName: move.name,
        move,
        damage: finalDamage,
        comboCount: attacker.comboHitsDealt
      },
      hitstop: move.hitstopFrames
    };
  }
}
