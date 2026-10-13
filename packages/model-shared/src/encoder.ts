import { tokenize } from "../../tokenizer/src/index.ts";
import type { ModelManifest } from "./types.ts";

/** Numeric spellings share one vocabulary entry; their original values stay in the tokens. */
export function vocabularyKey(value: string): string {
  return /^\d+(?:,\d{3})*(?:\.\d+)?$/.test(value) ? "<number>" : value;
}

/** Padding ID zero is reserved for training batches, not real query tokens. */
export function validateTokenIds(tokenIds: readonly number[], manifest: ModelManifest): void {
  if (tokenIds.length > 128) throw new RangeError("Model supports at most 128 tokens");
  const vocabularySize = manifest.contract.vocabulary.length;
  if (tokenIds.some(tokenId => !Number.isInteger(tokenId) || tokenId < 1 || tokenId >= vocabularySize)) {
    throw new RangeError("Invalid real-token ID");
  }
}

/** Tokenize a query, look up its vocabulary IDs and check the input limits. */
export function createEncoder(manifest: ModelManifest) {
  const tokenIdByWord = new Map(
    manifest.contract.vocabulary.map((word, tokenId) => [word, tokenId]),
  );
  return (query: string) => {
    const tokens = tokenize(query);
    const tokenIds = tokens.map(token =>
      tokenIdByWord.get(vocabularyKey(token.normalized)) ?? manifest.contract.unknownId,
    );
    validateTokenIds(tokenIds, manifest);
    return { tokens, ids: tokenIds };
  };
}
