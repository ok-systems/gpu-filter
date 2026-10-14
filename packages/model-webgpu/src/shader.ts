/** Shared binding layout; tensor offsets are supplied from the verified manifest. */


// Passes:
// -----------
// Token IDs → Embeddings → Convolution + ReLU
//                        → Convolution + ReLU → Label scores
//

export const shader = /* wgsl */ `
struct Params {
  length: u32,
  in_width: u32,
  out_width: u32,
  weight_offset: u32,
  bias_offset: u32,
};

@group(0) @binding(0) var<storage, read> weights: array<f32>;
@group(0) @binding(1) var<storage, read> ids: array<u32>;
@group(0) @binding(2) var<storage, read> inputs: array<f32>;
@group(0) @binding(3) var<storage, read_write> outputs: array<f32>;
@group(0) @binding(4) var<uniform> params: Params;

// Look up the learned embedding for each token ID.
// Ref. https://github.com/microsoft/onnxruntime/blob/main/js/web/lib/wasm/jsep/webgpu/ops/gather.ts
@compute @workgroup_size(64)
fn embedding(@builtin(global_invocation_id) gid: vec3<u32>) {
  let index = gid.x;
  if (index >= params.length * params.out_width) {
    return;
  }
  let position = index / params.out_width;
  let channel = index % params.out_width;
  outputs[index] = weights[
    params.weight_offset + ids[position] * params.out_width + channel
  ];
}

// Apply a width-three convolution and ReLU, using zero outside the sequence.
// Ref. https://github.com/microsoft/onnxruntime/blob/main/js/web/lib/wasm/jsep/webgpu/ops/conv.ts
@compute @workgroup_size(64)
fn convolution(@builtin(global_invocation_id) gid: vec3<u32>) {
  let index = gid.x;
  if (index >= params.length * params.out_width) {
    return;
  }
  let position = index / params.out_width;
  let out_channel = index % params.out_width;
  var sum = weights[params.bias_offset + out_channel];
  for (var channel = 0u; channel < params.in_width; channel++) {
    for (var k = 0u; k < 3u; k++) {
      let neighbor = i32(position) + i32(k) - 1;
      if (neighbor >= 0 && neighbor < i32(params.length)) {
        let value = inputs[u32(neighbor) * params.in_width + channel];
        let weight = weights[
          params.weight_offset + (out_channel * params.in_width + channel) * 3u + k
        ];
        sum += value * weight;
      }
    }
  }
  outputs[index] = max(0.0, sum);
}

// Compute a score for each token and output label.
// Ref. https://github.com/microsoft/onnxruntime/blob/main/js/web/lib/wasm/jsep/webgpu/ops/matmul.ts
@compute @workgroup_size(64)
fn classifier(@builtin(global_invocation_id) gid: vec3<u32>) {
  let index = gid.x;
  if (index >= params.length * params.out_width) {
    return;
  }
  let position = index / params.out_width;
  let label = index % params.out_width;
  var sum = weights[params.bias_offset + label];

  for (var channel = 0u; channel < params.in_width; channel++) {
    sum += inputs[position * params.in_width + channel] *
      weights[params.weight_offset + label * params.in_width + channel];
  }

  outputs[index] = sum;
}
`;
