/** Stable frozen IDs are metadata; file paths use descriptive names. */
const files: Record<string, string> = {
  'shopping-v1': 'shopping', 'catalog-colors-v1': 'catalog-colors',
  'phrasing-v2': 'phrasing', 'prices-v1': 'prices-original',
  'prices-v2': 'prices', 'mixed-facets-v1': 'mixed-facets',
};
export function suiteFile(id: string): string { return files[id] ?? id; }
export function frozenId(file: string): string { return Object.entries(files).find(([, value]) => value === file)?.[0] ?? file; }
