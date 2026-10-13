import type { Token } from "../../tokenizer/src/index.ts";
import type { ModelManifest, Prediction } from "./types.ts";

/** Interpret the same token-score matrix for both CPU and GPU runtimes. */
export function predictionsFromLogits(
  tokens: readonly Token[],
  tokenIds: readonly number[],
  logits: Float32Array,
  manifest: ModelManifest,
): Prediction[] {
  const labels = manifest.contract.labels;
  validateLogits(tokens.length, tokenIds.length, logits, labels.length);

  return tokens.map((token, tokenPosition) => {
    const tokenScores = logits.subarray(
      tokenPosition * labels.length,
      (tokenPosition + 1) * labels.length,
    );
    const bestLabelIndex = findBestLabel(tokenScores);
    return {
      ...token,
      tokenId: tokenIds[tokenPosition]!,
      label: labels[bestLabelIndex]!,
      confidence: labelConfidence(tokenScores, bestLabelIndex),
    };
  });
}

function validateLogits(tokenCount: number, tokenIdCount: number, logits: Float32Array, labelCount: number): void {
  if (
    tokenIdCount !== tokenCount ||
    logits.length !== tokenCount * labelCount ||
    logits.some(score => !Number.isFinite(score))
  ) {
    throw new Error("Invalid model logits");
  }
}

function findBestLabel(tokenScores: Float32Array): number {
  let bestLabelIndex = 0;
  for (let labelIndex = 1; labelIndex < tokenScores.length; labelIndex++) {
    if (tokenScores[labelIndex]! > tokenScores[bestLabelIndex]!) bestLabelIndex = labelIndex;
  }
  return bestLabelIndex;
}

/** Softmax probability for the selected label; subtract its score for numerical stability. */
function labelConfidence(tokenScores: Float32Array, bestLabelIndex: number): number {
  const bestScore = tokenScores[bestLabelIndex]!;
  const exponentialSum = tokenScores.reduce((sum, score) => sum + Math.exp(score - bestScore), 0);
  return 1 / exponentialSum;
}
