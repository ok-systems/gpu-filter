# Tiny filter model v0.5.0

Archived CPU/WebGPU model. V5 adds separately annotated neutral-word, punctuation
and USD/EUR/GBP symbol/code/name prefix/suffix variations to the original v4
training examples. Frozen benchmark answers are not training labels; exact texts
are excluded by hash. Weights and manifest are runtime inputs; training/parity
and development reports are separate. See training/v5.md and
benchmarks/query-understanding/v5-analysis.md for reproduction and limits.
