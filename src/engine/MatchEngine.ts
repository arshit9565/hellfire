import type { FighterConfig, MoveDefinition } from '../configs/fighters/schema';
import type { StageConfig } from '../configs/stages/schema';
import { CombatResolver } from './CombatResolver';
import {
  clampToStageBounds,
  createFighterRuntime,
  resetFighterForRound,
  resolveBodyPushbox,
  setFighterState,
  stepFighter
} from './FighterStateMachine';
import { InputBuffer } from './InputBuffer';
import { InputManager } from './InputManager';
import {
  FIXED_DT,
  ROUND_TIMER_SECONDS,
  type AnnouncerBanner,
  type CombatEvent,
  type DummyMode,
  type FighterRuntime,
  type MatchSnapshot,
  type MatchStats,
  type RawPlayerInput,
  type RoundPhase,
  type SpecialCinematicState,
  type Vec3
} from './types';

export interface MatchCallbacks {
  onCombatEvent?: (event: CombatEvent) => void;
  onAttackStartup?: (fighter: FighterRuntime, move: MoveDefinition) => void;
  onHit?: (event: CombatEvent, move: MoveDefinition | null) => void;
  onBlock?: (event: CombatEvent, move: MoveDefinition | null) => void;
  onKnockdown?: (fighter: FighterRuntime) => void;
  onSpecialMove?: (stage: 'START' | 'HIT', event: CombatEvent) => void;
  onBanner?: (banner: AnnouncerBanner) => void;
  onMatchEnd?: (snapshot: MatchSnapshot) => void;
}

export class MatchEngine {
  private inputManager: InputManager;
  private inputBuffers: [InputBuffer, InputBuffer] = [new InputBuffer(), new InputBuffer()];
  private combatResolver = new CombatResolver();
  private stage: StageConfig;
  private fighters: [FighterRuntime, FighterRuntime];
  private callbacks: MatchCallbacks;

  private tick = 0;
  private accumulator = 0;
  private phase: RoundPhase = 'INTRO';
  private phaseTicks = 0;
  private roundNumber = 1;
  private totalRounds: 1 | 3 | 5 = 3;
  private roundsToWin = 2;
  private timerTicks = ROUND_TIMER_SECONDS * 60;
  private hitstopTicks = 0;
  private dummyMode: DummyMode = 'OFF';
  private banner: AnnouncerBanner | null = null;
  private winnerSlot: 0 | 1 | 'DRAW' | null = null;
  private specialCinematic: SpecialCinematicState | null = null;
  private craters: Vec3[] = [];
  private dummyRngState = 1337;

  private stats: MatchStats = {
    p1DamageDealt: 0,
    p2DamageDealt: 0,
    p1MaxCombo: 0,
    p2MaxCombo: 0,
    p1CounterHits: 0,
    p2CounterHits: 0
  };

  constructor(
    p1Config: FighterConfig,
    p2Config: FighterConfig,
    stage: StageConfig,
    inputManager: InputManager,
    callbacks: MatchCallbacks = {},
    initialDummyMode: DummyMode = 'OFF',
    totalRounds: 1 | 3 | 5 = 3
  ) {
    this.inputManager = inputManager;
    this.stage = stage;
    this.callbacks = callbacks;
    this.dummyMode = initialDummyMode;
    this.totalRounds = totalRounds;
    this.roundsToWin = Math.ceil(totalRounds / 2);

    this.fighters = [
      createFighterRuntime(0, p1Config, -1.8, 0, Math.PI / 2),
      createFighterRuntime(1, p2Config, 1.8, 0, -Math.PI / 2)
    ];

    this.beginRound(1);
  }

  public setDummyMode(mode: DummyMode): void {
    this.dummyMode = mode;
  }

  public getDummyMode(): DummyMode {
    return this.dummyMode;
  }

  public getStage(): StageConfig {
    return this.stage;
  }

  public getSnapshot(): MatchSnapshot {
    return {
      tick: this.tick,
      phase: this.phase,
      roundNumber: this.roundNumber,
      roundsToWin: this.roundsToWin,
      totalRounds: this.totalRounds,
      timerSeconds: Math.ceil(this.timerTicks / 60),
      hitstopTicks: this.hitstopTicks,
      dummyMode: this.dummyMode,
      fighters: this.fighters,
      banner: this.banner,
      winnerSlot: this.winnerSlot,
      stats: this.stats,
      specialCinematic: this.specialCinematic,
      craters: this.craters
    };
  }

  private setBanner(
    text: string,
    tone: 'red' | 'blue' | 'gold',
    ticks: number,
    subtext?: string
  ): void {
    this.banner = { text, tone, ticksRemaining: ticks, subtext };
    this.callbacks.onBanner?.(this.banner);
  }

  private beginRound(roundNum: number): void {
    this.roundNumber = roundNum;
    this.phase = 'INTRO';
    this.phaseTicks = 0;
    this.timerTicks = ROUND_TIMER_SECONDS * 60;
    this.hitstopTicks = 0;
    this.specialCinematic = null;
    this.craters = [];
    this.inputBuffers[0].reset();
    this.inputBuffers[1].reset();
    resetFighterForRound(this.fighters[0], -1.8, 0, Math.PI / 2);
    resetFighterForRound(this.fighters[1], 1.8, 0, -Math.PI / 2);
    this.setBanner(`ROUND ${roundNum}`, 'red', 70, this.stage.name);
  }

  public advanceFrameTime(realDt: number): void {
    const clampedDt = Math.min(realDt, 0.1);
    this.accumulator += clampedDt;
    while (this.accumulator >= FIXED_DT) {
      this.stepSimulationTick();
      this.accumulator -= FIXED_DT;
    }
  }

  public stepSimulationTick(): void {
    this.tick++;
    this.phaseTicks++;

    if (this.banner) {
      this.banner.ticksRemaining--;
      if (this.banner.ticksRemaining <= 0) {
        this.banner = null;
      }
    }

    // Active Special Move Cutaway Sequence (pauses round timer!)
    if (this.specialCinematic && this.specialCinematic.active) {
      this.stepSpecialCinematic();
      return;
    }

    if (this.hitstopTicks > 0) {
      this.hitstopTicks--;
      return;
    }

    const [p1, p2] = this.fighters;

    if (this.phase === 'INTRO') {
      if (this.phaseTicks === 72) {
        this.setBanner('FIGHT!', 'blue', 45);
        this.phase = 'FIGHT';
        this.phaseTicks = 0;
      }
      return;
    }

    if (this.phase === 'ROUND_END') {
      stepFighter(p1, p2, this.inputBuffers[0], this.stage, false);
      stepFighter(p2, p1, this.inputBuffers[1], this.stage, false);

      if (this.phaseTicks >= 115) {
        if (p1.roundsWon >= this.roundsToWin || p2.roundsWon >= this.roundsToWin) {
          this.phase = 'MATCH_END';
          this.phaseTicks = 0;
          this.winnerSlot = p1.roundsWon >= this.roundsToWin ? 0 : 1;
          this.callbacks.onMatchEnd?.(this.getSnapshot());
        } else {
          this.beginRound(this.roundNumber + 1);
        }
      }
      return;
    }

    if (this.phase === 'MATCH_END') {
      return;
    }

    const p1FacingRight = p2.x >= p1.x;
    const p2FacingRight = p1.x >= p2.x;

    const rawP1 = this.inputManager.pollPlayer(0);
    const rawP2 =
      this.dummyMode === 'OFF'
        ? this.inputManager.pollPlayer(1)
        : this.generateDummyInput(p2, p1, p2FacingRight);

    this.inputBuffers[0].push(this.tick, rawP1, p1FacingRight);
    this.inputBuffers[1].push(this.tick, rawP2, p2FacingRight);

    const prevP1State = p1.state;
    const prevP2State = p2.state;
    const prevP1Move = p1.currentMove;
    const prevP2Move = p2.currentMove;

    const step1 = stepFighter(p1, p2, this.inputBuffers[0], this.stage, true);
    const step2 = stepFighter(p2, p1, this.inputBuffers[1], this.stage, true);

    if (
      p1.state === 'STARTUP' &&
      p1.currentMove &&
      !p1.isExecutingSpecial &&
      (prevP1State !== 'STARTUP' || p1.currentMove !== prevP1Move)
    ) {
      this.callbacks.onAttackStartup?.(p1, p1.currentMove);
    }
    if (
      p2.state === 'STARTUP' &&
      p2.currentMove &&
      !p2.isExecutingSpecial &&
      (prevP2State !== 'STARTUP' || p2.currentMove !== prevP2Move)
    ) {
      this.callbacks.onAttackStartup?.(p2, p2.currentMove);
    }

    if (prevP1State !== 'KNOCKDOWN' && p1.state === 'KNOCKDOWN') {
      this.callbacks.onKnockdown?.(p1);
    }
    if (prevP2State !== 'KNOCKDOWN' && p2.state === 'KNOCKDOWN') {
      this.callbacks.onKnockdown?.(p2);
    }

    this.handleWallBounce(p1, p2, step1.hitWallWhileKnocked);
    this.handleWallBounce(p2, p1, step2.hitWallWhileKnocked);

    resolveBodyPushbox(p1, p2, this.stage);

    const { events, hitstopTicks } = this.combatResolver.resolve(p1, p2, this.stage);
    if (hitstopTicks > 0) {
      this.hitstopTicks = hitstopTicks;
    }

    for (const ev of events) {
      if (ev.type === 'SPECIAL_START') {
        this.beginSpecialCinematic(ev.attackerSlot, ev.defenderSlot);
        this.callbacks.onSpecialMove?.('START', ev);
        this.callbacks.onCombatEvent?.(ev);
        return;
      }

      this.recordEventStats(ev);
      if (ev.type === 'BLOCK') {
        this.callbacks.onBlock?.(ev, ev.move ?? null);
      } else if (ev.type === 'ARMOR') {
        this.callbacks.onBlock?.(ev, ev.move ?? null);
      } else {
        this.callbacks.onHit?.(ev, ev.move ?? null);
      }
      this.callbacks.onCombatEvent?.(ev);

      if (ev.type === 'COUNTER_HIT') {
        this.setBanner('COUNTER HIT!', 'blue', 36, ev.moveName);
      } else if (ev.type === 'WALL_SPLAT') {
        this.setBanner('WALL SPLAT!', 'red', 38, ev.moveName);
      } else if (ev.type === 'THROW') {
        this.setBanner('THROW!', 'gold', 30, ev.moveName);
      } else if (ev.type === 'KO') {
        this.endRoundByKO(ev.attackerSlot);
        return;
      }
    }

    if (this.dummyMode === 'OFF' && this.timerTicks > 0) {
      this.timerTicks--;
      if (this.timerTicks <= 0) {
        this.endRoundByTimeout();
      }
    }
  }

  private beginSpecialCinematic(attackerSlot: 0 | 1, defenderSlot: 0 | 1): void {
    const att = this.fighters[attackerSlot];
    const def = this.fighters[defenderSlot];
    const sp = att.config.specialMove;

    att.activeHitbox = null;
    def.activeHitbox = null;
    def.currentMove = null;
    def.isExecutingSpecial = false;

    this.specialCinematic = {
      active: true,
      specialId: sp.specialId,
      moveName: sp.name,
      attackerSlot,
      defenderSlot,
      tick: 0,
      totalTicks: sp.cinematicTicks,
      damageApplied: false,
      impactTriggered: false,
      originPos: { x: att.x, y: att.y, z: att.z },
      targetPos: { x: def.x, y: def.y, z: def.z }
    };

    this.setBanner(
      sp.name.toUpperCase(),
      attackerSlot === 0 ? 'red' : 'blue',
      sp.cinematicTicks,
      `${att.config.name} HYPER SPECIAL`
    );
  }

  private stepSpecialCinematic(): void {
    const cin = this.specialCinematic;
    if (!cin) return;

    cin.tick++;
    const att = this.fighters[cin.attackerSlot];
    const def = this.fighters[cin.defenderSlot];
    const t = cin.tick / cin.totalTicks;

    // Choreograph attacker & defender positions per Special ID
    switch (cin.specialId) {
      case 'hulk_smash': {
        if (t < 0.32) {
          const lift = Math.sin((t / 0.32) * (Math.PI / 2));
          att.y = lift * 2.25;
          def.x = att.x + Math.sin(att.facingAngle) * 0.55;
          def.z = att.z + Math.cos(att.facingAngle) * 0.55;
          def.y = att.y + 0.75;
          setFighterState(def, 'LAUNCHED');
        } else if (t < 0.52) {
          const drop = (t - 0.32) / 0.2;
          att.y = Math.max(0, 2.25 * (1 - drop));
          def.y = Math.max(0, 3.0 * (1 - drop));
          if (t >= 0.48 && !cin.impactTriggered) {
            cin.impactTriggered = true;
            const crater = { x: def.x, y: 0.015, z: def.z };
            this.craters.push(crater);
            this.applySpecialImpactDamage(cin, crater);
          }
        } else {
          att.y = 0;
          const toss = (t - 0.52) / 0.48;
          def.x = cin.targetPos.x + Math.sin(att.facingAngle) * toss * 1.8;
          def.z = cin.targetPos.z + Math.cos(att.facingAngle) * toss * 1.8;
          def.y = Math.max(0, Math.sin(toss * Math.PI) * 1.15);
          clampToStageBounds(def, this.stage);
          setFighterState(def, 'KNOCKDOWN');
        }
        break;
      }

      case 'penance_chain': {
        if (t < 0.24) {
          setFighterState(def, 'HITSTUN');
        } else if (t < 0.64) {
          const spinT = (t - 0.24) / 0.4;
          const angle = att.facingAngle + spinT * Math.PI * 2;
          const radius = 2.4;
          def.x = att.x + Math.sin(angle) * radius;
          def.z = att.z + Math.cos(angle) * radius;
          def.y = 0.6 + Math.sin(spinT * Math.PI) * 0.85;
          clampToStageBounds(def, this.stage);
          setFighterState(def, 'LAUNCHED');
        } else {
          if (!cin.impactTriggered) {
            cin.impactTriggered = true;
            def.y = 0.2;
            this.applySpecialImpactDamage(cin);
          }
          def.y = Math.max(0, def.y * 0.85);
          setFighterState(def, 'KNOCKDOWN');
        }
        break;
      }

      case 'latverian_rift': {
        if (t < 0.25) {
          setFighterState(def, 'HITSTUN');
        } else if (t < 0.58) {
          const pull = (t - 0.25) / 0.33;
          def.y = Math.max(0, 0.3 - pull * 0.9);
          setFighterState(def, 'HITSTUN');
        } else if (t < 0.78) {
          const drop = (t - 0.58) / 0.2;
          def.x = cin.targetPos.x;
          def.z = cin.targetPos.z;
          def.y = Math.max(0, 3.2 * (1 - drop));
          setFighterState(def, 'LAUNCHED');
          if (t >= 0.74 && !cin.impactTriggered) {
            cin.impactTriggered = true;
            this.applySpecialImpactDamage(cin);
          }
        } else {
          def.y = 0;
          setFighterState(def, 'KNOCKDOWN');
        }
        break;
      }

      case 'airstrike_lockon': {
        if (t < 0.26) {
          const hop = Math.sin((t / 0.26) * Math.PI);
          att.x = cin.originPos.x - Math.sin(att.facingAngle) * (t / 0.26) * 0.9;
          att.z = cin.originPos.z - Math.cos(att.facingAngle) * (t / 0.26) * 0.9;
          att.y = hop * 0.85;
          clampToStageBounds(att, this.stage);
          setFighterState(def, 'HITSTUN');
        } else if (t < 0.6) {
          att.y = 0;
          setFighterState(def, 'HITSTUN');
        } else {
          if (!cin.impactTriggered) {
            cin.impactTriggered = true;
            def.vy = 4.2;
            this.applySpecialImpactDamage(cin);
          }
          def.y = Math.max(0, def.y + (t < 0.82 ? 0.04 : -0.14));
          setFighterState(def, 'KNOCKDOWN');
        }
        break;
      }

      default: {
        if (t >= 0.55 && !cin.impactTriggered) {
          cin.impactTriggered = true;
          this.applySpecialImpactDamage(cin);
        }
      }
    }

    if (cin.tick >= cin.totalTicks) {
      att.y = 0;
      att.currentMove = null;
      att.isExecutingSpecial = false;
      att.moveFrame = 0;
      setFighterState(att, 'IDLE');

      def.y = 0;
      def.vy = 0;
      def.vx = 0;
      def.vz = 0;
      clampToStageBounds(att, this.stage);
      clampToStageBounds(def, this.stage);

      this.specialCinematic = null;

      if (def.health <= 0) {
        setFighterState(def, 'KO');
        this.endRoundByKO(cin.attackerSlot);
      } else {
        def.stunDuration = 24;
        setFighterState(def, 'KNOCKDOWN');
      }
    }
  }

  private applySpecialImpactDamage(
    cin: SpecialCinematicState,
    craterPos?: Vec3
  ): void {
    if (cin.damageApplied) return;
    cin.damageApplied = true;

    const att = this.fighters[cin.attackerSlot];
    const def = this.fighters[cin.defenderSlot];
    const dmg = Math.round(def.config.maxHealth * att.config.specialMove.damagePercent);

    def.health = Math.max(0, def.health - dmg);
    def.comboHitsTaken++;
    att.comboHitsDealt = def.comboHitsTaken;
    att.comboDamageDealt += dmg;

    const ev: CombatEvent = {
      type: 'SPECIAL_HIT',
      attackerSlot: cin.attackerSlot,
      defenderSlot: cin.defenderSlot,
      position: { x: def.x, y: Math.max(0.6, def.y + 0.6), z: def.z },
      moveName: cin.moveName,
      damage: dmg,
      comboCount: att.comboHitsDealt,
      specialId: cin.specialId,
      craterPos
    };
    this.recordEventStats(ev);
    this.callbacks.onSpecialMove?.('HIT', ev);
    this.callbacks.onCombatEvent?.(ev);
  }

  private handleWallBounce(
    victim: FighterRuntime,
    attacker: FighterRuntime,
    hitWall: boolean
  ): void {
    if (!hitWall || victim.wallSplat) return;
    const clampRes = clampToStageBounds(victim, this.stage);
    if (Math.hypot(victim.vx, victim.vz) > 4.2) {
      victim.wallSplat = true;
      victim.stunDuration = Math.max(victim.stunDuration, 32);
      victim.vx = clampRes.wallNormalX * 1.2;
      victim.vz = clampRes.wallNormalZ * 1.2;
      setFighterState(victim, 'HITSTUN');
      this.callbacks.onCombatEvent?.({
        type: 'WALL_SPLAT',
        attackerSlot: attacker.slot,
        defenderSlot: victim.slot,
        position: { x: victim.x, y: 1.1, z: victim.z },
        moveName: 'Wall Impact',
        damage: 0,
        comboCount: attacker.comboHitsDealt
      });
    }
  }

  private recordEventStats(ev: CombatEvent): void {
    if (ev.attackerSlot === 0) {
      this.stats.p1DamageDealt += ev.damage;
      this.stats.p1MaxCombo = Math.max(this.stats.p1MaxCombo, ev.comboCount);
      if (ev.type === 'COUNTER_HIT') this.stats.p1CounterHits++;
    } else {
      this.stats.p2DamageDealt += ev.damage;
      this.stats.p2MaxCombo = Math.max(this.stats.p2MaxCombo, ev.comboCount);
      if (ev.type === 'COUNTER_HIT') this.stats.p2CounterHits++;
    }
  }

  private endRoundByKO(winnerSlot: 0 | 1): void {
    this.phase = 'ROUND_END';
    this.phaseTicks = 0;
    const winner = this.fighters[winnerSlot];
    const loser = this.fighters[winnerSlot === 0 ? 1 : 0];
    winner.roundsWon++;
    const perfect = winner.health === winner.config.maxHealth;
    this.setBanner(
      perfect ? 'PERFECT K.O.!' : 'K.O.!',
      winnerSlot === 0 ? 'red' : 'blue',
      110,
      `${winner.config.name} DEFEATS ${loser.config.name}`
    );
  }

  private endRoundByTimeout(): void {
    this.phase = 'ROUND_END';
    this.phaseTicks = 0;
    const [p1, p2] = this.fighters;
    const p1Pct = p1.health / p1.config.maxHealth;
    const p2Pct = p2.health / p2.config.maxHealth;

    if (p1Pct > p2Pct) {
      p1.roundsWon++;
      this.setBanner('TIME OVER', 'red', 110, `${p1.config.name} WINS`);
    } else if (p2Pct > p1Pct) {
      p2.roundsWon++;
      this.setBanner('TIME OVER', 'blue', 110, `${p2.config.name} WINS`);
    } else {
      p1.roundsWon++;
      p2.roundsWon++;
      this.setBanner('DRAW GAME', 'gold', 110);
    }
  }

  private nextDummyRand(): number {
    this.dummyRngState = (this.dummyRngState * 1664525 + 1013904223) >>> 0;
    return this.dummyRngState / 0xffffffff;
  }

  private generateDummyInput(
    dummy: FighterRuntime,
    player: FighterRuntime,
    facingRight: boolean
  ): RawPlayerInput {
    const out: RawPlayerInput = {
      up: false,
      down: false,
      left: false,
      right: false,
      sidestepLeft: false,
      sidestepRight: false,
      b1: false,
      b2: false,
      b3: false,
      b4: false,
      special: false
    };

    if (this.dummyMode === 'IDLE') {
      return out;
    }

    if (this.dummyMode === 'GUARD_ALL') {
      const isLowIncoming =
        player.currentMove?.height === 'LOW' &&
        (player.state === 'STARTUP' || player.state === 'ACTIVE');
      if (isLowIncoming) {
        out.down = true;
      }
      if (facingRight) out.left = true;
      else out.right = true;
      return out;
    }

    if (this.dummyMode === 'RANDOM_JAB') {
      const dist = Math.hypot(player.x - dummy.x, player.z - dummy.z);
      if (dist > 2.2) {
        if (facingRight) out.right = true;
        else out.left = true;
      } else if (this.tick % 48 === 0) {
        const r = this.nextDummyRand();
        if (r < 0.55) out.b1 = true;
        else if (r < 0.8) out.b3 = true;
        else out.b2 = true;
      }
    }

    return out;
  }
}
