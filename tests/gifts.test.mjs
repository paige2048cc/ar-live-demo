import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GiftRegistry} from '../src/gifts/registry.ts';
import {GiftEvents} from '../src/events.ts';
import {GiftParameters} from '../src/gifts/parameters.ts';
import {GiftScheduler} from '../src/gifts/scheduler.ts';
import {ResourceScope} from '../src/gifts/resources.ts';
import {defineGift} from '../src/gifts/types.ts';
import {calculateStage} from '../src/shared/stage.ts';
import {testRegistry, legacyGiftIds} from './helpers/gift-registry.mjs';
const settle = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise(r=>resolve=r); return {promise,resolve}; };
const stage = calculateStage({width:1280,height:720},{width:393,height:852});
function fixture(overrides = {}) {
  const calls = [], contexts = [];
  const create = id => defineGift({id,name:id,price:1,icon:'/assets/test.svg',prompt:`Use ${id}`,durationMs:100,isAr:true,
    parameters: [{id:'strength',label:'Strength',kind:'number',min:0,max:10,step:.1,default:1}],
    onEnter(context) { calls.push(`${id}:enter`); contexts.push(context); context.resources.add(()=>calls.push(`${id}:release`)); return {id}; },
    onFrame(frame,state,context) { calls.push([state.id, frame.deltaMs, frame.bounds, context.parameters.strength]); context.setDiagnostics({test:'running'}); },
    onExit(state) { calls.push(`${id}:exit:${state?.id}`); }, ...overrides[id]});
  const registry = new GiftRegistry([create('a'),create('b'),create('c')]);
  const events = new GiftEvents(registry), parameters = new GiftParameters(registry);
  let currentStage = stage;
  const scheduler = new GiftScheduler(registry,events,parameters,()=>currentStage);
  const frame = time => scheduler.frame(time,{stage:currentStage,perception:{},canvas:{},context:{save(){},restore(){}},obstacles:[]});
  return {calls,contexts,registry,events,parameters,scheduler,frame,resize(next){currentStage=next;}};
}
test('registry discovers all migrated placeholders with zero-duration lifecycles, rejecting bad IDs and duplicate metadata', () => {
  assert.ok(legacyGiftIds.every(id => testRegistry.get(id)));
  assert.ok(legacyGiftIds.map(id=>testRegistry.get(id)).every(g=>g.durationMs===0 && ['onEnter','onFrame','onExit'].every(k=>typeof g[k]==='function')));
  const gift=testRegistry.list()[0];
  assert.throws(()=>new GiftRegistry([gift,gift]),/duplicate/);
  assert.throws(()=>new GiftRegistry([{...gift,id:'BAD ID'}]),/Invalid/);
  assert.throws(()=>new GiftRegistry([{...gift,icon:'https://external/icon.svg'}]),/metadata/);
});
test('event producer resolves names from registry, rejects unknown IDs, and reports the debug source', t=> {
  t.mock.method(console,'log',()=>{});
  const f=fixture(), received=[];
  f.events.on('gift:received',event=>received.push(event));
  f.events.receive('a','debug',123);
  assert.deepEqual(received,[{id:'a',name:'a',source:'debug',receivedAt:123}]);
  assert.ok(Object.isFrozen(received[0])); assert.throws(()=>f.events.receive('unknown','debug'),/Unknown/);
});
test('different modes queue FIFO, matching current gifts extend without reentry, cleanup precedes next enter', async()=> {
  const f=fixture(); f.scheduler.setReady(true); f.scheduler.receive('a'); await settle();
  f.frame(0); f.frame(40); f.scheduler.receive('b'); f.scheduler.receive('c'); f.scheduler.receive('a');
  assert.equal(f.scheduler.snapshot().remainingMs,160); assert.equal(f.scheduler.snapshot().waiting,2);
  f.frame(199); assert.equal(f.scheduler.snapshot().remainingMs,1);
  f.frame(200); await settle();
  assert.equal(f.scheduler.snapshot().activeId,'b');
  assert.ok(f.calls.indexOf('a:release') < f.calls.indexOf('b:enter'));
  assert.equal(f.calls.filter(x=>x==='a:enter').length,1);
  f.frame(201); f.frame(301); await settle(); assert.equal(f.scheduler.snapshot().activeId,'c');
  await f.scheduler.dispose(); assert.equal(f.scheduler.snapshot().waiting,0);
});
test('load time and hidden time do not consume mode duration; frame parameters and stage stay live', async()=> {
  const load=deferred(); const f=fixture({a:{async onEnter(context){f.contexts.push(context);await load.promise;return{id:'a'};}}});
  f.scheduler.receive('a'); assert.equal(f.scheduler.snapshot().waiting,1);
  f.scheduler.setReady(true); await settle(); f.frame(5000);
  assert.equal(f.scheduler.snapshot().phase,'entering'); f.scheduler.receive('a'); load.resolve(); await settle();
  assert.equal(f.scheduler.snapshot().remainingMs,200);
  f.frame(10000); f.frame(10040); f.scheduler.pause(); f.frame(99999); f.scheduler.resume(); f.frame(100000);
  assert.equal(f.scheduler.snapshot().remainingMs,160);
  f.parameters.set('a','strength',4); f.resize({...stage,width:420}); f.frame(100010);
  assert.equal(f.contexts[0].stage.width,420); assert.equal(f.calls.at(-1)[3],4);
  assert.equal(f.calls.at(-1)[2].right,420); assert.deepEqual(f.scheduler.snapshot().diagnostics,{test:'running'});
  await f.scheduler.dispose();
});
test('canceling pending entry clears queue, waits for late resource cleanup, and serializes restart', async()=> {
  const load=deferred(), released=[];
  const f=fixture({a:{async onEnter(context){await load.promise;context.resources.add(()=>released.push('late'));return{id:'a'};}}});
  f.scheduler.setReady(true);f.scheduler.receive('a');await settle();f.scheduler.receive('b');
  const stopped=f.scheduler.stop(); assert.equal(f.scheduler.snapshot().waiting,0);
  f.scheduler.setReady(true);f.scheduler.receive('c');await settle();
  assert.equal(f.scheduler.snapshot().phase,'exiting'); assert.ok(!f.calls.includes('c:enter'));
  load.resolve();await stopped;await settle();
  assert.deepEqual(released,['late']);assert.equal(f.scheduler.snapshot().activeId,'c');
  assert.equal(f.calls.filter(x=>x==='a:exit:a').length,1);await f.scheduler.dispose();
});
test('entry, frame and cleanup failures release resources and allow the next gift to run', async t=> {
  t.mock.method(console,'warn',()=>{});
  for (const failing of ['enter','frame','exit']) {
    const released=[];
    const f=fixture({a:{onEnter(context){context.resources.add(()=>released.push('released'));if(failing==='enter')throw Error('entry failure');return{id:'a'};},
      onFrame(){if(failing==='frame')throw Error('frame failure');},onExit(){if(failing==='exit')throw Error('exit failure');}}});
    f.scheduler.setReady(true);f.scheduler.receive('a');f.scheduler.receive('b');await settle();
    if(failing!=='enter') {f.frame(0);f.frame(100);await settle();}
    assert.deepEqual(released,['released']); assert.equal(f.scheduler.snapshot().activeId,'b');
    await f.scheduler.dispose();
  }
});
test('resource scopes are idempotent, release in reverse order, and survive one broken disposer', async()=> {
  const calls=[]; const scope=new ResourceScope(()=>calls.push('error'));
  scope.add(()=>calls.push(1));scope.add(()=>{calls.push(2);throw Error('bad');});scope.add(async()=>calls.push(3));
  await Promise.all([scope.dispose(),scope.dispose()]);assert.deepEqual(calls,[3,2,'error',1]);
  scope.add(()=>calls.push('late'));await settle();assert.equal(calls.at(-1),'late');
});
test('shared parameter state synchronizes both views and validates values', ()=> {
  const f=fixture();let host=0,viewer=0;
  const off=f.parameters.onChange(()=>host++);f.parameters.onChange(()=>viewer++);
  f.parameters.set('a','strength',3);assert.equal(host,1);assert.equal(viewer,1);
  assert.throws(()=>f.parameters.set('a','strength',11),/Invalid/);
  assert.throws(()=>f.parameters.set('a','missing',1),/Unknown/);
  const snapshot=f.parameters.get('a');assert.ok(Object.isFrozen(snapshot));assert.equal(snapshot.strength,3);
  off();f.parameters.set('a','strength',2);assert.equal(host,1);assert.equal(viewer,2);
});

test('zero-duration placeholders complete while camera is off or paused without leaving a waiting prompt',async()=> {
  const f=fixture({a:{durationMs:0}});f.scheduler.pause();f.scheduler.receive('a');await settle();
  assert.equal(f.scheduler.snapshot().phase,'idle');assert.equal(f.scheduler.snapshot().waiting,0);
  assert.deepEqual(f.calls,['a:enter','a:exit:a','a:release']);await f.scheduler.dispose();
});

test('stopping before the entry microtask does not start a resource download',async()=> {
  const f=fixture();f.scheduler.setReady(true);f.scheduler.receive('a');await f.scheduler.stop();
  assert.ok(!f.calls.includes('a:enter'));assert.equal(f.calls.filter(x=>x==='a:exit:undefined').length,1);
  assert.equal(f.scheduler.snapshot().phase,'idle');
});

test('gift shows preparation and retains the full duration until its perception gate opens', async () => {
  const f = fixture({a: {
    canStart: perception => perception.hasFace,
    preparingPrompt: 'Find your face',
  }});
  f.scheduler.setReady(true);
  f.scheduler.receive('a');
  await settle();
  assert.equal(f.scheduler.snapshot().prompt, 'Find your face');
  assert.equal(f.scheduler.needsFrame, true);
  f.frame(180);
  f.frame(320);
  f.scheduler.receive('a');
  assert.equal(f.scheduler.snapshot().remainingMs, 200);
  assert.equal(f.calls.filter(Array.isArray).length, 0);
  const canvasContext = {save(){},restore(){}};
  f.scheduler.frame(420, {stage, perception:{hasFace:true}, canvas:{}, context:canvasContext, obstacles:[]});
  assert.equal(f.scheduler.snapshot().remainingMs, 200);
  assert.equal(f.scheduler.snapshot().prompt, 'Use a');
  assert.equal(f.calls.filter(Array.isArray).length, 1);
  f.scheduler.frame(440, {stage, perception:{hasFace:true}, canvas:{}, context:canvasContext, obstacles:[]});
  assert.equal(f.scheduler.snapshot().remainingMs, 180);
  await f.scheduler.dispose();
});
