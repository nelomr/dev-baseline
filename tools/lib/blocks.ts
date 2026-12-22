// The parts of a document that belong to the baseline, between `baseline:begin <id>` and `baseline:end <id>`.

export function blockOf(text: string, id: string): string | undefined {
  const begin = `<!-- baseline:begin ${id} -->`;
  const start = text.indexOf(begin);
  if (start === -1) return undefined;
  const end = text.indexOf(`<!-- baseline:end ${id} -->`, start);
  return end === -1 ? undefined : text.slice(start + begin.length, end);
}

export function blockIds(text: string): string[] {
  return [...text.matchAll(/^<!-- baseline:begin (\S+) -->$/gm)].map((match) => match[1] ?? '');
}

// Puts the block in its place, or at the end when the document does not have it.
export function replaceBlock(text: string, id: string, content: string): string {
  const begin = `<!-- baseline:begin ${id} -->`;
  const current = blockOf(text, id);
  if (current === undefined) return `${text.trimEnd()}\n\n${begin}${content}<!-- baseline:end ${id} -->\n`.trimStart();
  const start = text.indexOf(begin) + begin.length;
  return text.slice(0, start) + content + text.slice(start + current.length);
}
