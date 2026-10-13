import { Fragment } from "react";
import { examples } from "../examples.ts";

export function ExampleQueries({
  query,
  disabled,
  onSelect,
}: {
  query: string;
  disabled: boolean;
  onSelect: (query: string) => void;
}) {
  return (
    <section className="examples-section narrow" aria-label="Example queries">
      <div className="examples">
        {examples.map((example) => (
          <button
            key={example.query}
            type="button"
            data-query={example.query}
            disabled={disabled}
            aria-pressed={query === example.query}
            onClick={() => onSelect(example.query)}
          >
            <span className="example-label">{example.label}</span>
            <span>
              {example.parts.map((part, index) => (
                <Fragment key={index}>
                  {index > 0 && " "}
                  {part.role ? (
                    <mark className={`role-${part.role}`}>{part.text}</mark>
                  ) : (
                    part.text
                  )}
                </Fragment>
              ))}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
