import type { StageConfig } from './schema';

const stageModules = import.meta.glob<{ default: StageConfig }>('./*.json', {
  eager: true
});

export const STAGE_REGISTRY: StageConfig[] = Object.values(stageModules)
  .map((mod) => mod.default)
  .sort(
    (a, b) =>
      (a.sortOrder ?? 99) - (b.sortOrder ?? 99) || a.name.localeCompare(b.name)
  );

export function getStageConfig(id: string): StageConfig {
  const found = STAGE_REGISTRY.find((s) => s.id === id);
  return found ?? STAGE_REGISTRY[0];
}
