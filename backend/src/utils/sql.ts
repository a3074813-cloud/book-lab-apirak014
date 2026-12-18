/** Escape LIKE wildcards. Always use with ESCAPE '\\' and bind the value as a parameter. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Build a WHERE fragment for a LIKE search across allowed columns. */
export function likePattern(search: string): string {
  return `%${escapeLike(search)}%`;
}
