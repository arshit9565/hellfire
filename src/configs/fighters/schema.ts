export type AttackButton = '1' | '2' | '3' | '4' | 'S';

export type CommandDirection = 'N' | 'F' | 'B' | 'D' | 'U' | 'DF' | 'DB';

export type AttackHeight = 'HIGH' | 'MID' | 'LOW';

export type LimbId =
  | 'rightHand'
  | 'leftHand'
  | 'rightFoot'
  | 'leftFoot'
  | 'torso'
  | 'head';

export type SpecialId =
  | 'hulk_smash'
  | 'penance_chain'
  | 'latverian_rift'
  | 'airstrike_lockon'
  | 'generic_hellfire';

export interface CounterHitBonus {
  extraHitstun: number;
  damageMultiplier: number;
  launchVelocityY?: number;
  wallSplat?: boolean;
}

export interface MoveDefinition {
  id: string;
  name: string;
  notation: string;
  button: AttackButton;
  direction?: CommandDirection;
  isThrow?: boolean;
  throwPair?: ['1', '3'] | ['2', '4'];
  isWakeupAttack?: boolean;
  chainFrom?: string[];
  cancelWindow?: [number, number];
  startupFrames: number;
  activeFrames: number;
  recoveryFrames: number;
  damage: number;
  chipDamage: number;
  height: AttackHeight;
  hitstunFrames: number;
  blockstunFrames: number;
  hitstopFrames: number;
  pushbackHit: number;
  pushbackBlock: number;
  forwardStep?: number;
  launchVelocityY?: number;
  launchVelocityX?: number;
  knockdown?: boolean;
  wallSplat?: boolean;
  unblockable?: boolean;
  armorFrames?: [number, number];
  limb: LimbId;
  hitboxRadius: number;
  hitboxOffset?: [number, number, number];
  animStyle: string;
  counterHitBonus?: CounterHitBonus;
}

export interface SpecialMoveDefinition {
  id: string;
  specialId: SpecialId;
  name: string;
  startupFrames: number;
  activeFrames: number;
  recoveryFrames: number;
  range: number;
  hitboxRadius: number;
  unblockable: boolean;
  cinematicTicks: number;
  damagePercent: number;
  animStyle: string;
}

export interface FighterPropsConfig {
  horns?: boolean;
  hornSize?: number;
  cape?: boolean;
  flameGauntlets?: boolean;
  shoulderSpikes?: boolean;
  chestRune?: boolean;
  headband?: boolean;
  tornPants?: boolean;
  skullFlames?: boolean;
  hellfireChains?: boolean;
  bikerSpikes?: boolean;
  hoodedCloak?: boolean;
  doomMask?: boolean;
  webSuit?: boolean;
  chestSpider?: boolean;
  webShooters?: boolean;
}

export interface FighterVisualConfig {
  heightScale: number;
  shoulderWidth: number;
  limbThickness: number;
  chestDepth: number;
  skinColor: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  eyeColor: string;
  auraColor: string;
  archetypeStyle:
    | 'striker'
    | 'juggernaut'
    | 'hulk'
    | 'ghost_rider'
    | 'dr_doom'
    | 'spider_man';
  props: FighterPropsConfig;
  glbModelPath?: string;
}

export interface FighterConfig {
  id: string;
  name: string;
  title: string;
  archetype: string;
  bio: string;
  sortOrder?: number;
  maxHealth: number;
  walkForwardSpeed: number;
  walkBackSpeed: number;
  sidestepSpeed: number;
  hurtboxRadius: number;
  standingHeight: number;
  crouchingHeight: number;
  gravity: number;
  visuals: FighterVisualConfig;
  moves: MoveDefinition[];
  specialMove: SpecialMoveDefinition;
}
