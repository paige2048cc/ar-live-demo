import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Vector3} from 'three';
import {HandSmoother,projectHand,palmMatrix,boneMatrix} from '../src/gifts/x-ray/pose.ts';
import {decodeHandData} from '../src/gifts/x-ray/model.ts';
import {createBoneGeometry} from '../src/gifts/x-ray/effect.ts';
import {fadeOpacity,XRAY} from '../src/gifts/x-ray/config.ts';
import {calculateStage} from '../src/shared/stage.ts';
const metadata=JSON.parse(await readFile(new URL('../public/assets/xray/hand.json',import.meta.url)));
const bytes=await readFile(new URL('../public/assets/xray/hand.bin',import.meta.url));
const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
const data=decodeHandData(metadata,buffer);
const near=(a,b)=>assert.ok(a.distanceTo(b)<1e-6,`${a.toArray()} != ${b.toArray()}`);
function hand(x,label='Right') {
  return {handedness:label,confidence:1,landmarks:Array.from({length:21},(_,i)=>({x:x+i*.001,y:.5-i*.01,z:-i*.001}))};
}
test('runtime decoder accepts only bounded committed meshes and rejects truncated/invalid buffers',()=> {
  assert.equal(data.bones.length,16);assert.equal(data.bones.filter(b=>b.joints).length,15);
  assert.equal(data.bones.reduce((n,b)=>n+b.positions.length/3,0),4316);
  assert.throws(()=>decodeHandData(metadata,buffer.slice(0,100)),/package/);
  const corrupt=structuredClone(metadata);corrupt.meshes[1].indices.byteOffset=102878;
  assert.throws(()=>decodeHandData(corrupt,buffer),/buffers/);
  const invalid=buffer.slice(0);new DataView(invalid).setFloat32(0,NaN,true);
  assert.throws(()=>decodeHandData(metadata,invalid),/values/);
});
test('palm three-anchor fit preserves the exact wrist and both knuckles in full 3D',()=> {
  const points=Array(21).fill(null);
  points[0]=new Vector3(100,200,10);points[5]=new Vector3(60,330,25);points[17]=new Vector3(200,300,-20);
  const matrix=palmMatrix(points,data.indexAnchor,data.littleAnchor);
  assert.ok(matrix);near(new Vector3().applyMatrix4(matrix),points[0]);
  near(new Vector3(...data.indexAnchor).applyMatrix4(matrix),points[5]);
  near(new Vector3(...data.littleAnchor).applyMatrix4(matrix),points[17]);
  assert.ok(matrix.determinant()>0);points[5]=null;assert.equal(palmMatrix(points,data.indexAnchor,data.littleAnchor),null);
});
test('segment endpoints and roll reference survive bending, foreshortening and edge-on fingers',()=> {
  for(const end of [new Vector3(2,50,4),new Vector3(60,10,0),new Vector3(2,10,45)]) {
    const start=new Vector3(2,10,0),index=new Vector3(0,0,0),little=new Vector3(60,0,0);
    const matrix=boneMatrix(start,end,index,little,new Vector3(0,0,1));assert.ok(matrix);
    near(new Vector3().applyMatrix4(matrix),start);near(new Vector3(1,0,0).applyMatrix4(matrix),end);assert.ok(matrix.determinant()>0);
  }
  assert.equal(boneMatrix(new Vector3(),new Vector3(),new Vector3(),new Vector3(1,0,0)),null);
});
test('anatomical left-hand reflection changes only local Z and reverses winding; never camera/stage X',()=> {
  for(const bone of data.bones) {
    const right=createBoneGeometry(bone,false),left=createBoneGeometry(bone,true);
    const r=right.getAttribute('position'),l=left.getAttribute('position');
    for(let i=0;i<r.count;i++){assert.equal(l.getX(i),r.getX(i));assert.equal(l.getY(i),r.getY(i));assert.equal(l.getZ(i),-r.getZ(i));}
    assert.equal(left.index.getX(1),right.index.getX(2));
    assert.ok(Array.from(left.getAttribute('normal').array).every(Number.isFinite));right.dispose();left.dispose();
  }
});
test('hand smoothing removes jitter without advancing on duplicate video frames or changing input',()=> {
  const filter=new HandSmoother(),raw=hand(.4),snapshot=structuredClone(raw);
  const first=filter.update([raw],0)[0];const noisy=hand(.41);
  const second=filter.update([noisy],33)[0];assert.ok(second.points[0][0]>.4 && second.points[0][0]<.41);
  assert.equal(filter.update([hand(.8)],33)[0],second);assert.deepEqual(raw,snapshot);
  assert.equal(first.points[0][0],.4);assert.deepEqual(filter.update([],66),[null,null]);
  const reacquired=filter.update([hand(.8)],500).find(Boolean);assert.equal(reacquired.points[0][0],.8);
});
test('two hand slots remain stable when detector order reverses and no duplicate hand is rendered',()=> {
  const filter=new HandSmoother();const a=hand(.25,'Left'),b=hand(.7,'Right');
  const first=filter.update([a,b],0);assert.equal(first[0].handedness,'Left');
  const reversed=filter.update([b,a],33);assert.equal(reversed[0].handedness,'Left');assert.equal(reversed[1].handedness,'Right');
  const single=filter.update([b],66);assert.equal(single[0],null);assert.equal(single[1].handedness,'Right');
});
test('projection follows cover crop and resize with no repeated X mirror; off-stage joints stay omitted',()=> {
  const smoother=new HandSmoother();const smoothed=smoother.update([hand(.49)],0)[0];
  for(const size of [{width:393,height:852},{width:852,height:393}]) {
    const stage=calculateStage({width:1280,height:720},size),points=projectHand(smoothed,stage);
    assert.ok(points[0].x<points[20].x);near(points[0],new Vector3((.49*1280-stage.crop.x)/stage.crop.width*size.width,size.height/2,0));
  }
  const stage=calculateStage({width:1280,height:720},{width:393,height:852});
  assert.ok(projectHand({points:[[0,.5,0]],handedness:'Right'},stage).every(p=>p===null));
});
test('mode uses configured 30 second duration and a continuous final fade',()=> {
  assert.equal(XRAY.durationMs,30000);assert.equal(fadeOpacity(10000),1);assert.equal(fadeOpacity(XRAY.fadeMs/2),.5);assert.equal(fadeOpacity(0),0);
});
