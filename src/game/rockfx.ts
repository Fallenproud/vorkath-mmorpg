import * as THREE from 'three'
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { fbm, mulberry32 } from '../engine/noise'
import { PBR, PBR_MEAN } from './pbr'

/**
 * Fractured basalt boulder (NEW procedural asset, replaces the smooth "egg" boulders).
 * An icosphere is squashed to the supplied bounding box, displaced with low-frequency form noise plus ridged detail,
 * then chiselled by a handful of cut planes (vertices past a plane are projected onto it, leaving flat fracture faces).
 * Normals are creased at ~35 degrees so fracture edges stay crisp while worn surfaces stay smooth.
 */
export function rockGeometry(seed: number, box: THREE.Box3, level: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 104729 + 11)
  const detail = level >= 2 ? 6 : level === 1 ? 5 : 3
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail)
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  g = mergeVertices(g, 1e-4)
  const size = new THREE.Vector3()
  box.getSize(size)
  const sx = Math.max(0.2, size.x / 2)
  const sy = Math.max(0.2, size.y / 2)
  const sz = Math.max(0.2, size.z / 2)
  const planes: { n: THREE.Vector3; c: number }[] = []
  const nPlanes = 5 + Math.floor(rnd() * 3)
  for (let i = 0; i < nPlanes; i += 1) {
    const n = new THREE.Vector3(rnd() * 2 - 1, rnd() * 1.6 - 0.35, rnd() * 2 - 1).normalize()
    planes.push({ n, c: 0.58 + rnd() * 0.2 })
  }
  const pos = g.attributes.position
  const v = new THREE.Vector3()
  const d = new THREE.Vector3()
  for (let i = 0; i < pos.count; i += 1) {
    d.fromBufferAttribute(pos, i).normalize()
    const form = fbm(d.x * 1.6 + d.y * 1.1 + seed, d.z * 1.6 - d.y * 0.9, 3, seed) - 0.5
    const ridged = 1 - Math.abs(fbm(d.x * 4.2 + d.y * 2.3, d.z * 4.2 - d.y * 1.7, 3, seed + 7) * 2 - 1)
    const r = 1 + form * 0.55 + (ridged - 0.5) * 0.14
    v.copy(d).multiplyScalar(r)
    for (const pl of planes) {
      const over = v.dot(pl.n) - pl.c
      if (over > 0) v.addScaledVector(pl.n, -over)
    }
    // Bedding planes: faint horizontal steps like layered basalt.
    v.y += Math.round(v.y * 5) * 0.0 + Math.sin(v.y * 17 + seed) * 0.012
    pos.setXYZ(i, v.x * sx, Math.max(v.y, -0.55) * sy, v.z * sz)
  }
  g = toCreasedNormals(g, 0.62)
  g.computeBoundingBox()
  const bb = g.boundingBox!
  g.translate(0, box.min.y - bb.min.y - 0.04 * sy, 0)
  const n = g.attributes.position.count
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3))
  g.computeBoundingSphere()
  return g
}

/**
 * Close-range triplanar PBR detail for any MeshStandard instanced rock material: weathering normals, AO from the ARM
 * map, albedo breakup and roughness variation. Fades out with distance and does nothing until the Ultra PBR set is ready.
 */
export function enhanceRock(mat: THREE.MeshStandardMaterial, layer = 1, scale = 1.9, key = 'rk'): void {
  const prev = mat.onBeforeCompile
  const prevKey = mat.customProgramCacheKey?.bind(mat)
  const mean = PBR_MEAN[layer]
  const lumMean = (mean[0] * 0.2126 + mean[1] * 0.7152 + mean[2] * 0.0722).toFixed(5)
  mat.onBeforeCompile = (s, r) => {
    prev?.call(mat, s, r)
    s.uniforms.uPbrMix = PBR.mix
    s.uniforms.tPbrDiff = PBR.diff
    s.uniforms.tPbrNor = PBR.nor
    s.uniforms.tPbrArm = PBR.arm
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRkW;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvec4 rkW4 = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nrkW4 = instanceMatrix * rkW4;\n#endif\nvRkW = (modelMatrix * rkW4).xyz;',
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vRkW;\nuniform float uPbrMix;\nuniform highp sampler2DArray tPbrDiff;\nuniform highp sampler2DArray tPbrNor;\nuniform highp sampler2DArray tPbrArm;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float rkF = uPbrMix * (1.0 - smoothstep(16.0, 70.0, length(vViewPosition)));
vec3 rkOff = vec3(0.0);
float rkRg = 0.0;
if (rkF > 0.002) {
  vec3 rkG = normalize(cross(dFdx(vRkW), dFdy(vRkW)));
  vec3 rkWt = pow(abs(rkG), vec3(4.0)); rkWt /= (rkWt.x + rkWt.y + rkWt.z + 1e-4);
  vec2 uvX = vec2(vRkW.z, -vRkW.y) / ${scale.toFixed(2)}, uvY = vec2(vRkW.x, vRkW.z) / ${scale.toFixed(2)}, uvZ = vec2(vRkW.x, -vRkW.y) / ${scale.toFixed(2)};
  float L = ${layer.toFixed(1)};
  vec3 tX = texture(tPbrNor, vec3(uvX, L)).rgb * 2.0 - 1.0;
  vec3 tY = texture(tPbrNor, vec3(uvY, L)).rgb * 2.0 - 1.0;
  vec3 tZ = texture(tPbrNor, vec3(uvZ, L)).rgb * 2.0 - 1.0;
  vec3 aX = texture(tPbrArm, vec3(uvX, L)).rgb, aY = texture(tPbrArm, vec3(uvY, L)).rgb, aZ = texture(tPbrArm, vec3(uvZ, L)).rgb;
  vec3 dX = texture(tPbrDiff, vec3(uvX, L)).rgb, dY = texture(tPbrDiff, vec3(uvY, L)).rgb, dZ = texture(tPbrDiff, vec3(uvZ, L)).rgb;
  vec3 oX = vec3(0.0, tX.y, tX.x) * 0.9;
  vec3 oY = vec3(tY.x, 0.0, -tY.y) * 0.9;
  vec3 oZ = vec3(tZ.x, tZ.y, 0.0) * 0.9;
  rkOff = oX * rkWt.x + oY * rkWt.y + oZ * rkWt.z;
  vec3 arm = aX * rkWt.x + aY * rkWt.y + aZ * rkWt.z;
  vec3 dif = dX * rkWt.x + dY * rkWt.y + dZ * rkWt.z;
  float lum = dot(dif, vec3(0.2126, 0.7152, 0.0722));
  float brk = clamp(lum / ${lumMean}, 0.45, 1.9);
  diffuseColor.rgb *= mix(1.0, pow(arm.r, 1.6) * mix(0.8, 1.0, brk * 0.5) * clamp(brk, 0.7, 1.35), rkF);
  rkRg = arm.g - 0.82;
}`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + rkRg * 0.9 * rkF, 0.15, 1.0);')
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nif (rkF > 0.002) { vec3 rkNs = normalize((vec4(normal, 0.0) * viewMatrix).xyz); vec3 rkNd = normalize(rkNs + rkOff * rkF * 0.75); normal = normalize((viewMatrix * vec4(rkNd, 0.0)).xyz); }',
      )
  }
  mat.customProgramCacheKey = () => `${prevKey ? prevKey() : 'm'}-${key}${layer}`
}
