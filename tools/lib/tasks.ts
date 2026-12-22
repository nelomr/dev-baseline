// The tasks a repository starts with: one command per task, or a list when several ecosystems have one.

import type { Module } from './manifest.ts';

export type Tasks = Record<string, string | string[]>;

export function tasksOf(selected: readonly Module[]): Tasks {
  const tasks: Tasks = {};
  for (const [name, command] of selected.flatMap((m) => Object.entries(m.tasks ?? {}))) {
    const known = tasks[name];
    tasks[name] = known === undefined ? command : [known, command].flat();
  }
  return tasks;
}
