import { useCatalogue } from "./hooks/useCatalogue.ts";
import { useProductSearch } from "./hooks/useProductSearch.ts";
import { SearchPlayground } from "./components/SearchPlayground.tsx";
import { ExampleQueries } from "./components/ExampleQueries.tsx";
import { ProductResults } from "./components/ProductResults.tsx";
import { CodeExample } from "./components/CodeExample.tsx";

export function App() {
  const { catalogue, error } = useCatalogue();
  const search = useProductSearch(catalogue);
  return (
    <>
      <main>
        <section className="intro narrow">
          <h1>Plain English to Algolia Product Filters</h1>
          <p>A small neural model, running locally in your browser.</p>
        </section>
        <SearchPlayground search={search} ready={catalogue !== null} />
        <ExampleQueries
          query={search.query}
          disabled={!catalogue}
          onSelect={search.selectExample}
        />
        <ProductResults
          search={search}
          stats={catalogue?.stats}
          catalogueError={error}
        />
        <CodeExample
          query={search.result?.request.query ?? search.query}
          output={search.result?.output ?? null}
        />
      </main>
      <footer>
        gpu-filter
        <span>
          A small experiment in understanding what you're looking for.
        </span>
      </footer>
    </>
  );
}
