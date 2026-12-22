// The risk map of `.baseline.json`: a tier for each area of the code, which decides how much rigor it needs.

export const TIERS = ['critical', 'standard', 'low'] as const;
export type Tier = (typeof TIERS)[number];

// Whether a glob matches a file of the repository.
export type Matches = (pattern: string) => boolean;

const NAME = /^[a-z0-9][a-z0-9-]*$/;

export function problemsOf(risk: unknown, matches: Matches): string[] {
  if (!isRecord(risk)) return ['.baseline.json has no `risk` map'];
  const { default: base, areas } = risk;
  return [
    ...(isTier(base) ? [] : [`the default tier is not one of ${TIERS.join(', ')}`]),
    ...(isRecord(areas) ? Object.entries(areas).flatMap(([name, area]) => areaProblems(name, area, matches)) : ['`risk.areas` is not a map']),
  ];
}

export function areasOf(risk: unknown, tier: Tier): string[] {
  const areas = isRecord(risk) && isRecord(risk['areas']) ? risk['areas'] : {};
  return Object.entries(areas).filter(([, area]) => isRecord(area) && area['tier'] === tier).map(([name]) => name);
}

function areaProblems(name: string, area: unknown, matches: Matches): string[] {
  const { tier, paths } = isRecord(area) ? area : {};
  const problems: string[] = [];
  if (!NAME.test(name)) problems.push('its name needs lower case letters, digits and dashes');
  if (!isTier(tier)) problems.push(`its tier is not one of ${TIERS.join(', ')}`);
  if (!Array.isArray(paths) || !paths.every((p) => typeof p === 'string') || !paths.some((p) => !p.startsWith('!'))) {
    problems.push('it has no paths');
  } else {
    problems.push(...paths.flatMap((path) => pathProblems(path, matches)));
  }
  return problems.map((problem) => `area "${name}": ${problem}`);
}

// A path that starts with `!` leaves files out, so it may match nothing.
function pathProblems(path: string, matches: Matches): string[] {
  const pattern = path.replace(/^!/, '');
  if (pattern.startsWith('/') || pattern.split('/').includes('..') || /[\s,]/.test(pattern)) return [`${path} is not a path of the repository`];
  return path.startsWith('!') || matches(pattern) ? [] : [`${path} matches no file`];
}

function isTier(value: unknown): value is Tier {
  return TIERS.some((tier) => tier === value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
