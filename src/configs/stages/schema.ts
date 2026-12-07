export interface StageBoundary {
  shape: 'octagon' | 'rectangle' | 'circle';
  radius?: number;
  halfWidth?: number;
  halfDepth?: number;
  wallHeight: number;
}

export interface StageVisualConfig {
  floorColor: string;
  accentColor: string;
  secondaryGlowColor: string;
  wallColor: string;
  fogColor: string;
  fogDensity: number;
  ambientColor: string;
  ambientIntensity: number;
  architecture: 'temple_octagon' | 'catacomb_rect' | 'underground_cage';
  pillarCount: number;
  torchColor: string;
  brazierColor: string;
}

export interface StageConfig {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  sortOrder?: number;
  bounds: StageBoundary;
  visuals: StageVisualConfig;
}
