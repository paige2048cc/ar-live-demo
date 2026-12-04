import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ExpressionBaseline, classifyExpression} from '../src/shared/expressions.ts';
import {readObstacleRects} from '../src/shared/obstacles.ts';
import {calculateStage, normalizedToStagePixel, stageBounds} from '../src/shared/stage.ts';

test('baseline belongs to perception, survives face loss and classifies only relative expressions',()=> {
  const baseline=new ExpressionBaseline();let state;
  const relaxed={jawOpen:.15,mouthSmileLeft:.2,mouthSmileRight:.2};
  for(let t=0;t<=1000;t+=100)state=baseline.update(relaxed,t);
  assert.ok(state.calibrated);assert.equal(classifyExpression(state),'neutral');
  const happy=baseline.update({...relaxed,mouthSmileLeft:.9,mouthSmileRight:.9},1100);
  assert.equal(classifyExpression(happy),'happy');assert.ok(happy.relative.mouthSmileLeft>.8);
  const missing=baseline.update(undefined,1200);assert.deepEqual(missing.relative,{});assert.equal(classifyExpression(missing),'neutral');
  assert.deepEqual(missing.baseline,happy.baseline);assert.ok(!new ExpressionBaseline().update(relaxed,1300).calibrated);
  assert.equal(classifyExpression({raw:{jawOpen:.9},relative:{jawOpen:0},baseline:{jawOpen:.9},calibrated:true}),'neutral');
});
test('absence does not count as calibration and the relaxed quantile adapts slowly',()=> {
  const tracker=new ExpressionBaseline();tracker.update({jawOpen:.3},0);tracker.update(undefined,100);
  assert.equal(tracker.update({jawOpen:.3},10000).calibrated,false);
  let state;for(let t=10100;t<=11100;t+=100)state=tracker.update({jawOpen:.3},t);
  assert.ok(state.calibrated);
  const next=tracker.update({jawOpen:0},11200);assert.ok(next.baseline.jawOpen>.29,'single transient must not reset baseline');
  for(let t=11300;t<23000;t+=100)state=tracker.update({jawOpen:0},t);
  assert.ok(state.baseline.jawOpen<.15,'sustained relaxed samples slowly lower baseline');
});
test('stage bounds and converted model points share CSS pixels with no X mirroring',()=> {
  const stage=calculateStage({width:1280,height:720},{width:393,height:852});
  assert.deepEqual(stageBounds(stage),{left:0,top:0,right:393,bottom:852});
  const a=normalizedToStagePixel({x:.45,y:.5},stage),b=normalizedToStagePixel({x:.55,y:.5},stage);
  assert.ok(a.x<b.x);assert.equal(a.y,426);assert.equal(normalizedToStagePixel({x:0,y:.5},stage),null);
});
test('DOM obstacles are clipped and scaled in explicitly unmirrored view coordinates, hidden UI omitted',t=> {
  const previous=globalThis.getComputedStyle; globalThis.getComputedStyle=node=>({visibility:node.visibility??'visible'});
  t.after(()=>{if(previous)globalThis.getComputedStyle=previous;else delete globalThis.getComputedStyle;});
  const container={getBoundingClientRect:()=>({left:100,top:200,right:300,bottom:600,width:200,height:400})};
  const element=(id,box,visible=true)=>({getAttribute:()=>id,getClientRects:()=>visible?[box]:[],getBoundingClientRect:()=>box});
  const rects=readObstacleRects(container,[element('toolbar',{left:250,top:550,right:350,bottom:650}),element('hidden',{left:120,top:220,right:130,bottom:230},false)],{width:400,height:800});
  assert.deepEqual(rects,[{id:'toolbar',x:300,y:700,width:100,height:100}]);
});
