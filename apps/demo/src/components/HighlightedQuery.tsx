import { Fragment } from "react";
import type { SourceSpan } from "gpu-filter";

/** Keep filler text and UTF-16 source offsets intact when highlighting tokens. */
export function HighlightedQuery({
  query,
  spans = [],
}: {
  query: string;
  spans?: SourceSpan[];
}) {
  let cursor = 0;
  const tokens = [...spans]
    .sort((a, b) => a.start - b.start)
    .flatMap((span) => {
      if (
        span.role === "ignored" ||
        span.start < cursor ||
        span.end > query.length ||
        span.end <= span.start
      )
        return [];
      const prefix = query.slice(cursor, span.start);
      cursor = span.end;
      return [
        <Fragment key={`${span.start}-${span.end}`}>
          {prefix}
          <mark className={`role-${span.role}`}>
            {query.slice(span.start, span.end)}
          </mark>
        </Fragment>,
      ];
    });
  return (
    <>
      {tokens}
      {query.slice(cursor)}
    </>
  );
}
