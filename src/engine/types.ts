import type {
  AttackButton,
  CommandDirection,
  FighterConfig,
  LimbId,
  MoveDefinition,
  SpecialId
} from '../configs/fighters/schema';

export const FIXED_DT = 1 / 60;
export const INPUT_BUFFER_FRAMES = 10;
export const ROUND_TIMER_SECONDS = 99;
export const ROUNDS_TO_WIN = 2;
export const MAX_SPECIAL_CHARGES = 2;

export type FighterState =
  | 'IDLE'
  | 'WALK_FORWARD'
  | 'WALK_BACK'
  | 'SIDESTEP_LEFT'
  | 'SIDESTEP_RIGHT'
  | 'CROUCH'
  | 'STARTUP'
  | 'ACTIVE'
  | 'RECOVERY'
  | 'HITSTUN'
  | 'BLOCKSTUN'
  | 'LAUNCHED'
  | 'KNOCKDOWN'
  | 'KO';

export type DummyMode = 'OFF' | 'IDLE' | 'GUARD_ALL' | 'RANDOM_JAB';

export type RoundPhase = 'INTRO' | 'FIGHT' | 'ROUND_END' | 'MATCH_END';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface SphereCollider {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface RawPlayerInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  sidestepLeft: boolean;
  sidestepRight: boolean;
  b1: boolean;
  b2: boolean;
  b3: boolean;
  b4: boolean;
  special: boolean;
}

export interface BufferedFrame {
  tick: number;
  dir: CommandDirection;
  forward: boolean;
  back: boolean;
  down: boolean;
  up: boolean;
  sidestepLeft: boolean;
  sidestepRight: boolean;
  dashForward: boolean;
  dashBack: boolean;
  pressedButtons: AttackButton[];
  heldButtons: AttackButton[];
  specialPressed: boolean;
}

export interface FighterHurtboxes {
  head: SphereCollider;
  torso: SphereCollider;
  legs: SphereCollider;
}

export interface FighterRuntime {
  slot: 0 | 1;
  config: FighterConfig;
  state: FighterState;
  stateFrame: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facingAngle: number;
  health: number;
  trailHealth: number;
  roundsWon: number;
  specialCharges: number;
  maxSpecialCharges: number;
  currentMove: MoveDefinition | null;
  isExecutingSpecial: boolean;
  moveFrame: number;
  moveHitConnected: boolean;
  armorAbsorbed: boolean;
  stunDuration: number;
  wallSplat: boolean;
  juggleHits: number;
  comboHitsTaken: number;
  comboHitsDealt: number;
  comboDamageDealt: number;
  lastFrameAdvantage: number | null;
  lastFrameAdvantageLabel: string;
  activeHitbox: SphereCollider | null;
  hurtboxes: FighterHurtboxes;
  limbPositions: Record<LimbId, Vec3>;
  isBlocking: boolean;
  isCrouchBlocking: boolean;
  sidestepDirection: -1 | 1;
  dashType: 'NONE' | 'FORWARD' | 'BACK';
  dashTicks: number;
  invulnTicks: number;
  wakeupActionUsed: boolean;
  counterHitFlashTicks: number;
  armorFlashTicks: number;
}

export interface SpecialCinematicState {
  active: boolean;
  specialId: SpecialId;
  moveName: string;
  attackerSlot: 0 | 1;
  defenderSlot: 0 | 1;
  tick: number;
  totalTicks: number;
  damageApplied: boolean;
  impactTriggered: boolean;
  originPos: Vec3;
  targetPos: Vec3;
}

export interface CombatEvent {
  type:
    | 'HIT'
    | 'COUNTER_HIT'
    | 'BLOCK'
    | 'ARMOR'
    | 'WALL_SPLAT'
    | 'LAUNCH'
    | 'THROW'
    | 'SPECIAL_START'
    | 'SPECIAL_HIT'
    | 'KO';
  attackerSlot: 0 | 1;
  defenderSlot: 0 | 1;
  position: Vec3;
  moveName: string;
  move?: MoveDefinition;
  damage: number;
  comboCount: number;
  specialId?: SpecialId;
  craterPos?: Vec3;
}

export interface MatchStats {
  p1DamageDealt: number;
  p2DamageDealt: number;
  p1MaxCombo: number;
  p2MaxCombo: number;
  p1CounterHits: number;
  p2CounterHits: number;
}

export interface AnnouncerBanner {
  text: string;
  subtext?: string;
  tone: 'red' | 'blue' | 'gold';
  ticksRemaining: number;
}

export interface MatchSnapshot {
  tick: number;
  phase: RoundPhase;
  roundNumber: number;
  roundsToWin: number;
  totalRounds: 1 | 3 | 5;
  timerSeconds: number;
  hitstopTicks: number;
  dummyMode: DummyMode;
  fighters: [FighterRuntime, FighterRuntime];
  banner: AnnouncerBanner | null;
  winnerSlot: 0 | 1 | 'DRAW' | null;
  stats: MatchStats;
  specialCinematic: SpecialCinematicState | null;
  craters: Vec3[];
}
