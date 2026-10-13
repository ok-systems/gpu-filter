# V0.6.1 price and neutral-context model

Versioned correction to the initial v6 price model. Training adds explicit neutral
for contexts without using evaluation answers as labels. Runtime inputs are
weights.bin and manifest.json; training/parity/evaluation reports are separate.
See training/v6.md and benchmarks/query-understanding/v6-analysis.md.

The production browser build passed 13 validation checks on Apple Metal 3
WebGPU. CPU/GPU outputs matched across 273 development/price queries and
3 extended facet lists. All 60 supported price targets were exact and all
30 unsupported price targets were blocked. This is a single-device correctness
check, not a performance benchmark; see webgpu-evaluation.json.
