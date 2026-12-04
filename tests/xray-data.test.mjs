import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { XRAY_MODEL_ATTRIBUTION, howToPlayMarkup } from '../src/xray-credits.ts';

const root = new URL('../public/assets/xray/', import.meta.url);
const jsonBytes = await readFile(new URL('hand.json', root));
const metadata = JSON.parse(jsonBytes);
const binary = await readFile(new URL('hand.bin', root));
function decode(mesh) {
  const positions = Array.from({length: mesh.vertexCount}, (_, i) => [0,1,2].map(axis => binary.readFloatLE(mesh.positions.byteOffset + 12*i + 4*axis)));
  const indices = Array.from({length: mesh.indices.count}, (_, i) => binary.readUInt16LE(mesh.indices.byteOffset + 2*i));
  return {positions, indices};
}

test('X0 binary and metadata fit the combined budget and enforce per-mesh limits', () => {
  assert.ok(binary.length + jsonBytes.length < 200_000);
  assert.equal(metadata.binaryByteLength, binary.length);
  assert.equal(metadata.binarySha256, createHash('sha256').update(binary).digest('hex'));
  assert.equal(metadata.meshes.length, 16);
  const intervals = [];
  for (const mesh of metadata.meshes) {
    assert.ok(mesh.vertexCount <= (mesh.kind === 'palm' ? 3000 : 300));
    assert.equal(mesh.positions.byteOffset % 4, 0); assert.equal(mesh.indices.byteOffset % 2, 0);
    const positionEnd = mesh.positions.byteOffset + mesh.vertexCount * 12;
    const indexEnd = mesh.indices.byteOffset + mesh.indices.count * 2;
    assert.ok(positionEnd <= binary.length && indexEnd <= binary.length);
    assert.equal(mesh.indices.count, mesh.triangleCount * 3);
    intervals.push([mesh.positions.byteOffset, positionEnd], [mesh.indices.byteOffset, indexEnd]);
    const {positions, indices} = decode(mesh);
    assert.ok(positions.flat().every(Number.isFinite));
    assert.ok(indices.every(index => index < positions.length));
    if (mesh.kind !== 'palm') {
      assert.ok(Math.abs(Math.min(...positions.map(p=>p[0]))) < 1e-6);
      assert.ok(Math.abs(Math.max(...positions.map(p=>p[0])) - 1) < 1e-6);
    }
    const m = mesh.localToSource;
    const determinant = m[0]*(m[5]*m[10]-m[9]*m[6])-m[4]*(m[1]*m[10]-m[9]*m[2])+m[8]*(m[1]*m[6]-m[5]*m[2]);
    assert.ok(determinant > 0, 'stored source frames must be right-handed');
    for(let i=0;i<indices.length;i+=3) {
      const [a,b,c]=indices.slice(i,i+3).map(index=>positions[index]);
      const u=b.map((v,j)=>v-a[j]), v=c.map((n,j)=>n-a[j]);
      const area=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]);
      assert.ok(area > 1e-12, 'triangle must not collapse to a line or point');
    }
    for (let axis=0;axis<3;axis++) {
      const m = mesh.localToSource;
      const length = Math.hypot(m[axis*4],m[axis*4+1],m[axis*4+2]);
      assert.ok(length > 0);
      for(let other=axis+1;other<3;other++) {
        const dot=m[axis*4]*m[other*4]+m[axis*4+1]*m[other*4+1]+m[axis*4+2]*m[other*4+2];
        assert.ok(Math.abs(dot) < 1e-5, 'frame axes must be orthogonal');
      }
    }
  }
  intervals.sort((a,b)=>a[0]-b[0]);
  for(let i=1;i<intervals.length;i++) assert.ok(intervals[i][0]>=intervals[i-1][1], 'binary blocks must not overlap');
});

test('15 segments are thumb metacarpal plus 14 phalanges, without duplicating palm geometry', () => {
  assert.equal(metadata.meshes.filter(m=>m.kind==='phalanx').length,14);
  const thumb = metadata.meshes.find(m=>m.id==='thumb-1');
  assert.equal(thumb.kind,'metacarpal'); assert.deepEqual(thumb.joints,[1,2]);
  assert.equal(thumb.source.conceptId,'FMA24464');
  const palm = metadata.meshes[0];
  assert.equal(palm.id,'palm'); assert.equal(palm.sourceComponents.length,12);
  assert.ok(palm.sourceComponents.every(part=>part.conceptId!==thumb.source.conceptId));
  assert.equal(palm.sourceComponents.reduce((sum,p)=>sum+p.vertexCount,0),palm.vertexCount);
  assert.deepEqual(palm.anchors['0'],[0,0,0]);
  assert.equal(Object.keys(metadata.referenceJointsInPalmSpace).length,21);
  assert.ok(palm.anchors['5'][0] < palm.anchors['17'][0]);
  assert.ok(Math.abs(palm.anchors['5'][1] - palm.anchors['17'][1]) < 1e-7);
});

test('left-hand Z reflection with reversed winding preserves the outward face normal', () => {
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const minus=(a,b)=>a.map((v,i)=>v-b[i]);
  const reflect=p=>[p[0],p[1],-p[2]];
  assert.deepEqual(metadata.coordinateSystem.leftHand.reflection,[1,1,-1]);
  for(const mesh of metadata.meshes) {
    const {positions,indices}=decode(mesh);
    const [a,b,c]=indices.slice(0,3).map(i=>positions[i]);
    const normal=cross(minus(b,a),minus(c,a));
    const mirroredNormal=cross(minus(reflect(c),reflect(a)),minus(reflect(b),reflect(a)));
    assert.ok(mirroredNormal.every((v,i)=>Math.abs(v-reflect(normal)[i])<1e-10));
  }
});

test('credits retain the required attribution, CC BY 4.0 link and modification disclosure', () => {
  assert.equal(metadata.license.attribution,XRAY_MODEL_ATTRIBUTION);
  assert.equal(metadata.license.spdx,'CC-BY-4.0');
  assert.ok(howToPlayMarkup().includes(XRAY_MODEL_ATTRIBUTION));
  assert.match(howToPlayMarkup(),/simplified and realigned/);
  assert.match(howToPlayMarkup(),/https:\/\/creativecommons.org\/licenses\/by\/4.0\//);
});
