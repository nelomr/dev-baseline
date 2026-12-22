// The parts of a document that belong to the baseline, between `baseline:begin <id>` and `baseline:end <id>`.

export function blockOf(text: string, id: string): string | undefined {
  const begin = `<!-- baseline:begin ${id} -->`;
  const start = text.indexOf(begin);
  if (start === -1) return undefined;
  const end = text.indexOf(`<!-- baseline:end ${id} -->`, start);
  return end === -1 ? undefined : text.slice(start + begin.length, end);
}
