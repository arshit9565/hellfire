import type { FighterConfig } from './schema';

const fighterModules = import.meta.glob<{ default: FighterConfig }>('./*.json', {
  eager: true
});

export const FIGHTER_REGISTRY: FighterConfig[] = Object.values(fighterModules)
  .map((mod) => mod.default)
  .sort(
    (a, b) =>
      (a.sortOrder ?? 99) - (b.sortOrder ?? 99) || a.name.localeCompare(b.name)
  );

export function getFighterConfig(id: string): FighterConfig {
  const found = FIGHTER_REGISTRY.find((f) => f.id === id);
  return found ?? FIGHTER_REGISTRY[0];
}
