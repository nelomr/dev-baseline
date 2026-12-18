// Mutation areas (CLAUDE.md, "TDD and mutation testing"): calculation and security code only.
// Each area lists the source globs Stryker mutates; Vitest runs the tests that cover them.
export interface MutationArea {
  mutate: string[];
}

// Example: "pricing": { mutate: ["src/pricing/calculate.ts"] }
export const AREAS: Record<string, MutationArea> = {};
