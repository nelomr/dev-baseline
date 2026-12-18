#!/usr/bin/env node
// Render the workspace crate graph as Mermaid text from `cargo metadata`, for review and CI artifacts.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

export type CargoMetadata = {
  packages: { id: string; name: string; dependencies: { name: string; kind: string | null }[] }[];
  workspace_members: string[];
};

type Edge = { from: string; to: string };

const memberNames = (metadata: CargoMetadata): string[] =>
  metadata.workspace_members.flatMap((id) =>
    metadata.packages.filter((pkg) => pkg.id === id).map((pkg) => pkg.name),
  );

const memberEdges = (metadata: CargoMetadata, names: Set<string>): Edge[] =>
  metadata.packages
    .filter((pkg) => names.has(pkg.name))
    .flatMap((pkg) =>
      pkg.dependencies
        .filter((dep) => dep.kind !== "dev" && names.has(dep.name))
        .map((dep) => ({ from: pkg.name, to: dep.name })),
    );

const compareText = (left: string, right: string): number => {
  if (left < right) return -1;
  return left > right ? 1 : 0;
};

const compareEdges = (left: Edge, right: Edge): number =>
  compareText(left.from, right.from) || compareText(left.to, right.to);

const edgeLines = (edges: Edge[]): string[] => [
  ...new Set(edges.toSorted(compareEdges).map(({ from, to }) => `  ${from} --> ${to}`)),
];

export const toMermaid = (metadata: CargoMetadata): string => {
  const names = memberNames(metadata);
  const lines = ["graph LR", ...names.map((name) => `  ${name}`)];
  const edges = memberEdges(metadata, new Set(names));
  return [...lines, ...edgeLines(edges)].join("\n") + "\n";
};

const isCargoMetadata = (value: unknown): value is CargoMetadata =>
  typeof value === "object" &&
  value !== null &&
  "packages" in value &&
  Array.isArray(value.packages) &&
  "workspace_members" in value &&
  Array.isArray(value.workspace_members);

const readMetadata = (): CargoMetadata => {
  const output = execFileSync("cargo", ["metadata", "--format-version", "1", "--no-deps"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const parsed: unknown = JSON.parse(output);
  if (!isCargoMetadata(parsed)) throw new Error("rs-crate-graph: unexpected cargo metadata shape");
  return parsed;
};

if (import.meta.main) {
  mkdirSync("reports", { recursive: true });
  writeFileSync("reports/crate-graph.mmd", toMermaid(readMetadata()));
}
