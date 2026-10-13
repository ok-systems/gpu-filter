import { annotate } from "./dataset.ts";
import type { Segment, Split } from "./dataset.ts";
import type { GroundedExample } from "./catalogue-dataset.ts";
import { augmentPrices } from "./augment-prices.ts";

/** Restore explicit neutral 'for' contexts without reading benchmark answers. */
export function augmentContext(
  base: Record<Split, GroundedExample[]>,
): Record<Split, GroundedExample[]> {

  const data = augmentPrices(base);
  let state = 20261015;

  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  for (const split of Object.keys(base) as Split[])
    for (const row of [...data[split]]) {
      if (row.unsupported || random() > 0.45) continue;
      const segments: Segment[] = [];

      for (let i = 0; i < row.tokens.length;) {
        const t = row.tokens[i]!,
          role =
            t.label === "O" ? undefined : (t.label.slice(2) as Segment["role"]);
        let end = i + 1;
        while (
          end < row.tokens.length &&
          (role
            ? row.tokens[end]!.label === `I-${role}`
            : row.tokens[end]!.label === "O")
        )
          end++;
        if (role === "gender" || role === "price")
          segments.push({ text: "for" });
        segments.push({
          text: row.query.slice(t.start, row.tokens[end - 1]!.end),
          ...(role ? { role } : {}),
        });
        i = end;
      }

      segments.push({ text: "for me please" });

      const example = annotate(segments, row.template);
      if (example.tokens.length <= 128)
        data[split].push({ ...row, ...example });
    }
  return data;
}
