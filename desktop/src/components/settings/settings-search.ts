/** Keep section names as context, but never combine words from two different controls. */
export function matchSettingsGroup(query: string, heading: string, rows: string[]): boolean[] {
  const fold = (text: string) =>
    text
      .normalize('NFC')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/\p{Script=Latin}+/gu, (word) => word.normalize('NFD').replace(/\p{M}/gu, ''));
  const words = fold(query).trim().split(/\s+/).filter(Boolean);
  const category = fold(heading);
  const remaining = words.filter((word) => !category.includes(word));
  if (!remaining.length) return rows.map(() => true);
  return rows.map((row) => {
    const text = fold(row);
    return remaining.every((word) => text.includes(word));
  });
}
