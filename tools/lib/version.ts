export function isOlder(a: string, b: string): boolean {
  const [left, right] = [a, b].map((v) => v.split('.').map(Number));
  const i = (left ?? []).findIndex((n, at) => n !== right?.[at]);
  return i !== -1 && (left?.[i] ?? 0) < (right?.[i] ?? 0);
}
