import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { annotate, generateDataset, labels, templateSplits, vocabularyKey } from "../training/dataset.ts";
import { tokenize } from "../packages/tokenizer/src/index.ts";

test("annotations preserve UTF-16 spans and BIO boundaries across numeric/Unicode tokens", () => {
  const example = annotate([{ text: "🛍 please" }, { text: "women’s", role: "gender" },
    { text: "4-way stretch", role: "feature" }, { text: "3XL", role: "size" },
    { text: "under €99.50", role: "price" }], "test");
  for (const token of example.tokens) assert.equal(example.query.slice(token.start, token.end), token.text);
  assert.deepEqual(example.tokens.map(t => [t.normalized, t.label]), [
    ["🛍", "O"], ["please", "O"], ["women's", "B-gender"], ["4", "B-feature"],
    ["-", "I-feature"], ["way", "I-feature"], ["stretch", "I-feature"],
    ["3", "B-size"], ["xl", "I-size"], ["under", "B-price"], ["€", "I-price"], ["99.50", "I-price"],
  ]);
  assert.equal(vocabularyKey("1,234.50"), "<number>");
  assert.equal(vocabularyKey("xl"), "xl");
});

test("export parity token IDs agree with the shared browser tokenizer and vocabulary", () => {
  const manifest = JSON.parse(readFileSync(new URL("../models/tiny-filter-v1/manifest.json", import.meta.url), "utf8")) as {
    contract: { vocabulary: string[]; labels: string[] };
  };
  const fixtures = JSON.parse(readFileSync(new URL("../models/tiny-filter-v1/parity.json", import.meta.url), "utf8")) as {
    query: string; tokenIds: number[]; logits: number[][]; labelIds: number[];
  }[];
  const vocabulary = new Map(manifest.contract.vocabulary.map((value, id) => [value, id]));
  assert.deepEqual(manifest.contract.labels, labels);
  for (const fixture of fixtures) {
    const ids = tokenize(fixture.query).map(token => vocabulary.get(vocabularyKey(token.normalized)) ?? 1);
    assert.deepEqual(ids, fixture.tokenIds);
    assert.equal(fixture.logits.length, ids.length);
    fixture.logits.forEach((logits, index) => {
      assert.equal(logits.length, labels.length);
      assert.equal(logits.indexOf(Math.max(...logits)), fixture.labelIds[index]);
    });
  }
});

test("generator is reproducible, keeps templates and normalized queries separate, and uses valid labels", () => {
  const data = generateDataset(["Navy Heather", "Black"], 30);
  assert.deepEqual(data, generateDataset(["Navy Heather", "Black"], 30));
  const seen = new Set<string>();
  for (const split of Object.keys(templateSplits) as (keyof typeof templateSplits)[]) {
    assert.equal(data[split].length, templateSplits[split].length * 30);
    for (const row of data[split]) {
      assert.ok((templateSplits[split] as readonly string[]).includes(row.template));
      const key = row.tokens.map(t => t.normalized).join(" ");
      assert.ok(!seen.has(key)); seen.add(key);
      for (const token of row.tokens) {
        assert.ok(labels.includes(token.label));
        assert.equal(row.query.slice(token.start, token.end), token.text);
      }
    }
  }
  assert.throws(() => generateDataset([], 0), /positive integer/);
});
