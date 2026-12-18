export interface SourceFile {
  readonly path: string;
  readonly text: string;
}

export interface Exception {
  readonly path: string;
  readonly pattern: string;
  readonly reason: string;
  readonly date: string;
}

export interface Finding {
  readonly path: string;
  readonly line: number;
  readonly text: string;
  readonly kind: "suppression" | "annotation-without-reason";
}

// Every keyword is assembled from parts so this file never contains one of the patterns it looks for.
const LINTER_COMMENT = new RegExp(`(?:ox|es)lint${"-dis"}able`);
const RUST_LINT_ATTRIBUTE = new RegExp(`^#!?\\[(?:${"al"}low|${"ex"}pect)\\(`);
const MUTATION_TOOL_COMMENT = new RegExp(`Stryker ${"dis"}able\\b(?<rest>.*)`);
const MUTATION_ATTRIBUTE = new RegExp(`^#\\[mutants::${"sk"}ip\\](?<rest>.*)`);
const SOURCE_EXTENSION = /\.(?:ts|mts|cts|tsx|js|mjs|cjs|vue|rs)$/;
const COMMENT_REASON = /^\s*\/\/\s*\S/;
const COLON_REASON = /:\s*\S/;

const isSuppression = (line: string): boolean =>
  LINTER_COMMENT.test(line) || RUST_LINT_ATTRIBUTE.test(line);

const lacksReason = (line: string): boolean => {
  const tool = MUTATION_TOOL_COMMENT.exec(line)?.groups?.["rest"];
  if (tool !== undefined) return !COLON_REASON.test(tool);
  const attribute = MUTATION_ATTRIBUTE.exec(line)?.groups?.["rest"];
  return attribute !== undefined && !COMMENT_REASON.test(attribute);
};

const classify = (line: string): Finding["kind"] | undefined => {
  if (isSuppression(line)) return "suppression";
  return lacksReason(line) ? "annotation-without-reason" : undefined;
};

const isExcepted = (path: string, line: string, exceptions: readonly Exception[]): boolean =>
  exceptions.some((entry) => entry.path === path && line.includes(entry.pattern));

const fileFindings = (file: SourceFile, exceptions: readonly Exception[]): Finding[] =>
  file.text.split("\n").flatMap((raw, index) => {
    const text = raw.trim();
    const kind = classify(text);
    if (kind === undefined || isExcepted(file.path, text, exceptions)) return [];
    return [{ path: file.path, line: index + 1, text, kind }];
  });

export function findSuppressions(
  files: readonly SourceFile[],
  exceptions: readonly Exception[],
): Finding[] {
  return files
    .filter((file) => SOURCE_EXTENSION.test(file.path))
    .flatMap((file) => fileFindings(file, exceptions));
}
