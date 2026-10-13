import { tokenize } from "../packages/tokenizer/src/index.ts";
import { categoryAliases, genderAliases, colorGroupAliases, sizeAliases, featureAliases } from "../packages/parser-rules/src/lexicon.ts";

export const roles = ["category", "gender", "color", "size", "feature", "price", "availability", "unsupported"] as const;
export type Role = typeof roles[number];
export const labels = ["O", ...roles.flatMap(role => [`B-${role}`, `I-${role}`])];
export interface Segment { text: string; role?: Role | "gift" | "material" }
export interface Example {
  query: string; template: string;
  tokens: { text: string; normalized: string; start: number; end: number; label: string }[];
}

/** Label composed segments directly; never run the rules parser as a label oracle. */
export function annotate(segments: Segment[], template: string): Example {
  let query = "";
  const ranges = segments.map(segment => {
    if (query) query += " ";
    const start = query.length;
    query += segment.text;
    return { ...segment, start, end: query.length };
  });
  const started = new Set<number>();
  const tokens = tokenize(query).map(token => {
    const index = ranges.findIndex(range => token.start >= range.start && token.end <= range.end);
    if (index < 0) throw new Error("Token crosses annotation boundary");
    const role = ranges[index]!.role;
    const label = role ? `${started.has(index) ? "I" : "B"}-${role}` : "O";
    started.add(index);
    return { ...token, label };
  });
  return { query, template, tokens };
}

// Numbers share an ID; the decoder retains the original token for exact money/size values.
export function vocabularyKey(normalized: string): string {
  return /^\d+(?:,\d{3})*(?:\.\d+)?$/.test(normalized) ? "<number>" : normalized;
}

export const templateSplits = {
  train: ["compact", "show", "find", "want", "size-first", "price-first", "feature-first", "color-last"],
  validation: ["please", "gender-last"],
  test: ["would-like", "price-middle"],
} as const;
export type Split = keyof typeof templateSplits;

export function generateDataset(namedColors: string[], perTemplate = 800, seed = 20261012): Record<Split, Example[]> {
  if (!Number.isInteger(perTemplate) || perTemplate < 1) throw new Error("perTemplate must be a positive integer");
  let state = seed >>> 0;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  const aliases = (items: [string, string[]][]) => items.flatMap(([, values]) => values);
  const colors = [...aliases(colorGroupAliases), ...namedColors];
  if (!colors.length) throw new Error("No colors");
  const seen = new Set<string>();
  const output: Record<Split, Example[]> = { train: [], validation: [], test: [] };
  for (const split of Object.keys(templateSplits) as Split[]) {
    for (const template of templateSplits[split]) {
      let count = 0;
      for (let attempts = 0; count < perTemplate; attempts++) {
        if (attempts > perTemplate * 30) throw new Error("Cannot generate enough unique queries");
        const c: Segment = { text: pick(aliases(categoryAliases)), role: "category" };
        const g: Segment = { text: pick(aliases(genderAliases)), role: "gender" };
        const color: Segment = { text: pick(colors), role: "color" };
        const size: Segment = { text: pick([...aliases(sizeAliases), "28", "30", "32", "34", "36"]), role: "size" };
        const f: Segment = { text: pick(aliases(featureAliases)), role: "feature" };
        const amount = String(30 + Math.floor(random() * 200)) + (random() < .25 ? ".50" : "");
        const p: Segment = { text: `${pick(["under", "below", "at most", "over", "at least"])} ${pick(["$", "€", "£"])}${amount}`, role: "price" };
        const o = (text: string): Segment => ({ text });
        const s: Segment[] = random() < .65 ? [o("size"), size] : [];
        const optional = random() < .5 ? [f] : [];
        const layouts: Record<string, Segment[]> = {
          compact: [g, color, c, ...s, p], show: [o("show me"), g, c, o("in"), color, ...s, p],
          find: [o("find"), color, ...optional, c, o("for"), g, ...s, p],
          want: [o("i want"), g, ...optional, c, o("in"), color, p, ...s],
          "size-first": [...s, color, c, o("for"), g, p],
          "price-first": [p, g, c, o("in"), color, ...s, ...optional],
          "feature-first": [f, g, color, c, p, ...s],
          "color-last": [g, c, ...s, p, o("in"), color, ...optional],
          please: [o("please show me"), g, c, ...optional, ...s, o("in"), color, p],
          "gender-last": [color, c, p, ...s, ...optional, o("for"), g],
          "would-like": [o("i would like"), color, ...optional, c, ...s, o("for"), g, p],
          "price-middle": [g, c, p, o("in"), color, ...s, ...optional],
        };
        const omitGender = random() < .25;
        const omitColor = random() < .25;
        const omitPrice = random() < .35;
        const segments = layouts[template]!.filter(segment =>
          !(omitGender && (segment.role === "gender" || segment.text === "for")) &&
          !(omitColor && (segment.role === "color" || segment.text === "in")) &&
          !(omitPrice && segment.role === "price"));
        // Availability and unsupported language are explicit annotations, not implicit negatives.
        if (random() < .2) segments.push({ text: pick(["in stock", "available", "include sold out too"]), role: "availability" });
        if (random() < .2) segments.push({ text: pick(["not red", "cheap", "for hiking", "or shoes", "luxurious", "xyzzy"]), role: "unsupported" });
        if (random() < .2) segments.push(o(pick(["please", "thanks", "for me"])));
        if (random() < .2) segments.unshift(o(pick(["please", "hey", "can you find", "i would like"])));
        if (random() < .2) for (const segment of segments) segment.text = segment.text.toUpperCase();
        if (random() < .2) for (const segment of segments) segment.text = segment.text.replaceAll("'", "’");
        const example = annotate(segments, template);
        const key = example.tokens.map(t => t.normalized).join(" ");
        if (seen.has(key)) continue;
        seen.add(key); output[split].push(example); count++;
      }
    }
  }
  return output;
}
