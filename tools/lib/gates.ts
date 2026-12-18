// Extracts the GATES or COMMANDS block from a markdown document.

const MARKER_PATTERN = /<!-- (?:GATES|COMMANDS) -->/;

export function extractBlock(markdown: string, block: 'GATES' | 'COMMANDS'): string {
  const marker = `<!-- ${block} -->`;
  const start = markdown.indexOf(marker);
  if (start === -1) return '';
  const rest = markdown.slice(start + marker.length);
  const next = rest.search(MARKER_PATTERN);
  return (next === -1 ? rest : rest.slice(0, next)).trim();
}
