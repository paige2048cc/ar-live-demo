import { XRAY } from './config.ts';
export type Triple = readonly [number, number, number];
export interface BoneData {
  readonly id: string;
  readonly positions: Float32Array;
  readonly indices: Uint16Array;
  readonly joints: readonly [number, number] | null;
}
export interface HandData {
  readonly bones: readonly BoneData[];
  readonly indexAnchor: Triple;
  readonly littleAnchor: Triple;
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid X-Ray model metadata.');
  return value as Record<string, unknown>;
}
function integer(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error('Invalid X-Ray model offset.');
  return value;
}
function triple(value: unknown): Triple {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(v => typeof v === 'number' && Number.isFinite(v))) throw new Error('Invalid X-Ray palm anchor.');
  return value as unknown as Triple;
}
/** Decode only our independently prepared binary. No executable or embedded reference data. */
export function decodeHandData(metadata: unknown, binary: ArrayBuffer): HandData {
  const source = record(metadata);
  if (source.schemaVersion !== 1 || source.byteOrder !== 'little-endian' || source.binaryByteLength !== binary.byteLength ||
    binary.byteLength > 200_000 || !Array.isArray(source.meshes) || source.meshes.length !== 16) throw new Error('Invalid X-Ray model package.');
  let indexAnchor: Triple | undefined, littleAnchor: Triple | undefined;
  const bones: BoneData[] = source.meshes.map(value => {
    const mesh = record(value), p = record(mesh.positions), i = record(mesh.indices);
    const count = integer(mesh.vertexCount), offset = integer(p.byteOffset), indexCount = integer(i.count), indexOffset = integer(i.byteOffset);
    if (typeof mesh.id !== 'string' || p.componentType !== 'float32' || p.components !== 3 || i.componentType !== 'uint16' ||
      !count || count > (mesh.kind === 'palm' ? 3000 : 300) || offset % 4 || indexOffset % 2 || !indexCount || indexCount % 3 ||
      offset + count * 12 > binary.byteLength || indexOffset + indexCount * 2 > binary.byteLength) throw new Error('Invalid X-Ray mesh buffers.');
    // DataView makes the committed little-endian format explicit on every host.
    const view = new DataView(binary);
    const positions = Float32Array.from({length: count * 3}, (_, n) => view.getFloat32(offset + n * 4, true));
    const indices = Uint16Array.from({length: indexCount}, (_, n) => view.getUint16(indexOffset + n * 2, true));
    if (!positions.every(Number.isFinite) || !indices.every(n => n < count)) throw new Error('Invalid X-Ray mesh values.');
    let joints: readonly [number, number] | null = null;
    if (mesh.kind === 'palm') {
      const anchors = record(mesh.anchors);
      indexAnchor = triple(anchors['5']); littleAnchor = triple(anchors['17']);
    } else {
      if (!Array.isArray(mesh.joints) || mesh.joints.length !== 2 || !mesh.joints.every(n => Number.isInteger(n) && n >= 0 && n < 21)) throw new Error('Invalid X-Ray joint mapping.');
      joints = mesh.joints as [number, number];
    }
    return {id:mesh.id, positions, indices, joints};
  });
  if (!indexAnchor || !littleAnchor || bones.filter(b=>!b.joints).length !== 1 || new Set(bones.map(b=>b.id)).size !== 16) throw new Error('Invalid X-Ray palm structure.');
  return {bones, indexAnchor, littleAnchor};
}
export async function loadHandData(signal: AbortSignal): Promise<HandData> {
  const responses = await Promise.all([XRAY.metadataUrl, XRAY.binaryUrl].map(url => fetch(url, {signal})));
  if (responses.some(response => !response.ok)) throw new Error('X-Ray bones could not load. Send the gift again to retry.');
  const [metadata, binary] = await Promise.all([responses[0]!.json() as Promise<unknown>, responses[1]!.arrayBuffer()]);
  signal.throwIfAborted();
  return decodeHandData(metadata, binary);
}
