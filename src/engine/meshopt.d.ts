declare module 'three/addons/libs/meshopt_simplifier.module.js' {
  export const MeshoptSimplifier: {
    ready: Promise<void>;
    simplify(index: Uint32Array, points: Float32Array, stride: number, target: number, error: number): [Uint32Array, number];
    simplifyWithAttributes(index: Uint32Array, points: Float32Array, stride: number, tones: Float32Array, tonesStride: number, weights: number[], lock: Uint8Array | null, target: number, error: number): [Uint32Array, number];
  };
}
