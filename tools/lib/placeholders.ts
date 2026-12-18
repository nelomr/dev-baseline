// Placeholder substitution for `{{NAME}}` tokens in template sources.

import { MissingPlaceholderError } from './manifest.ts';

export function fillPlaceholders(
  text: string,
  values: Readonly<Record<string, string>>,
  names: readonly string[],
): string {
  return names.reduce((current, name) => fillOne(current, name, values[name]), text);
}

function fillOne(text: string, name: string, value: string | undefined): string {
  const token = `{{${name}}}`;
  if (!text.includes(token)) return text;
  if (value === undefined) throw new MissingPlaceholderError(`no value for placeholder ${name}`);
  return text.split(token).join(value);
}
