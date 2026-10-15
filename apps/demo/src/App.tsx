import { useCatalogue } from "./hooks/useCatalogue.ts";
import { useProductSearch } from "./hooks/useProductSearch.ts";
import { SearchPlayground } from "./components/SearchPlayground.tsx";
import { ExampleQueries } from "./components/ExampleQueries.tsx";
import { ProductResults } from "./components/ProductResults.tsx";
import { CodeExample } from "./components/CodeExample.tsx";
import vuoriLogo from "./assets/vuori-logo.svg";

export function App() {
  const { catalogue, error } = useCatalogue();
  const search = useProductSearch(catalogue);
  return (
    <>
      <header className="masthead">
        <img className="brand-logo" src={vuoriLogo} alt="Vuori" width="112" height="18" />
      </header>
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

      </footer>
    </>
  );
}
