import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {ExpressionWindow,WinkDetector,RevealState} from '../src/gifts/x-ray/reveal-state.ts';
import {FacePoseTracker,lensIntersectsFace} from '../src/gifts/x-ray/face-pose.ts';
import {lensFromHand,emojiPopScale} from '../src/gifts/x-ray/reveal.ts';
import {stepFallingBody} from '../src/gifts/x-ray/motion.ts';
import {XRAY,FACE_OVAL,FACE_EYE_AXIS,EMOJI} from '../src/gifts/x-ray/config.ts';
import {calculateStage} from '../src/shared/stage.ts';
const state=(relative={})=>({calibrated:true,raw:{jawOpen:.1,eyeBlinkLeft:0,eyeBlinkRight:0,...relative},baseline:{},relative});
const stage=calculateStage({width:720,height:1280},{width:393,height:852});
function faceFrame(time,hasFace=true){
 const points=Array.from({length:478},()=>({x:.5,y:.4,z:0}));
 FACE_OVAL.forEach((id,i)=>{const a=i/FACE_OVAL.length*Math.PI*2;points[id]={x:.5+Math.cos(a)*.2,y:.4+Math.sin(a)*.15,z:0};});
 points[FACE_EYE_AXIS[0]]={x:.4,y:.37,z:0};points[FACE_EYE_AXIS[1]]={x:.6,y:.37,z:0};
 return {timestampMs:time,hasFace,faceLandmarks:hasFace?[points]:[]};
}
test('expression window discards old samples and uses baseline-relative values',()=>{
 const history=new ExpressionWindow();history.add(state({jawOpen:.9}),0);history.add(state({mouthPucker:.8}),400);
 assert.equal(history.mean(400).relative.jawOpen,undefined);assert.equal(history.mean(400).relative.mouthPucker,.8);
 assert.equal(history.mean(701),null);
 history.add({...state(),calibrated:false},800);assert.equal(history.mean(800),null);
});
test('lens/face contact detects containment, edge contact and separation',()=>{
 const polygon=[{x:0,y:0},{x:100,y:0},{x:100,y:100},{x:0,y:100}];
 assert.ok(lensIntersectsFace({center:{x:50,y:50},radius:1},polygon));
 assert.ok(lensIntersectsFace({center:{x:110,y:50},radius:10},polygon));
 assert.ok(lensIntersectsFace({center:{x:50,y:50},radius:200},polygon));
 assert.equal(lensIntersectsFace({center:{x:120,y:50},radius:10},polygon),false);
});
test('face pose reprojects on resize, retains 500ms grace, and never refreshes grace from cached frames',()=>{
 const tracker=new FacePoseTracker();const frame=faceFrame(0);
 const pose=tracker.update(frame,stage,0);assert.ok(pose.width>0);assert.equal(pose.angle,0);
 const resized=tracker.update(frame,{...stage,width:stage.width*2,height:stage.height*2},100);
 assert.ok(Math.abs(resized.width-pose.width*2)<1e-7);
 assert.ok(tracker.update(faceFrame(200,false),stage,500));
 assert.equal(tracker.update(faceFrame(300,false),stage,501),null);
 const same=new FacePoseTracker();same.update(frame,stage,0);assert.equal(same.update(frame,stage,501),null);
});
test('face width and rotation follow the eye axis rather than a fixed stage orientation',()=>{
 const frame=faceFrame(0),a=.3,c=Math.cos(a),s=Math.sin(a);
 frame.faceLandmarks[0]=frame.faceLandmarks[0].map(p=>{
  const x=(p.x-.5)*720,y=(p.y-.4)*1280;
  return {x:.5+(x*c-y*s)/720,y:.4+(x*s+y*c)/1280,z:0};
 });
 const pose=new FacePoseTracker().update(frame,stage,0);assert.ok(Math.abs(pose.angle-a)<1e-6);
});
test('lens uses fingertip 8, wrist-to-middle MCP length and common unmirrored cover coordinates',()=>{
 const hand={handedness:'Right',points:Array.from({length:21},()=>[.5,.5,0])};
 hand.points[8]=[.6,.3,0];hand.points[9]=[.5,.4,0];
 const lens=lensFromHand(hand,stage,1.1);assert.ok(Math.abs(lens.radius-.1*stage.crop.sourceHeight/stage.crop.height*stage.height*1.1)<1e-6);
 assert.ok(lens.center.x>stage.width/2);assert.ok(lens.center.y<stage.height/2);
 assert.ok(emojiPopScale(0)<1);assert.equal(emojiPopScale(1000),1);
});
test('wink requires 150ms unilateral closure, fires once per hold and rejects bilateral blinks and gaps',()=>{
 const wink=new WinkDetector();assert.equal(wink.update(state(),0),false);
 assert.equal(wink.update(state({eyeBlinkLeft:.9}),10),false);assert.equal(wink.update(state({eyeBlinkLeft:.9}),159),false);
 assert.equal(wink.update(state({eyeBlinkLeft:.9}),160),true);assert.equal(wink.update(state({eyeBlinkLeft:.9}),300),false);
 wink.update(state(),310);wink.update(state({eyeBlinkLeft:.9,eyeBlinkRight:.9}),320);
 assert.equal(wink.update(state({eyeBlinkLeft:.9,eyeBlinkRight:.9}),500),false);
 assert.equal(wink.update(state({eyeBlinkLeft:.9}),600),false,'blink release cannot become a wink');
 wink.update(state(),610);wink.update(state({eyeBlinkRight:.9}),620);
 assert.equal(wink.update(state({eyeBlinkRight:.9}),900),false,'missing frames cannot satisfy a continuous hold');
});
test('first touch locks an expression and ordinary expression changes or lens reentry cannot reroll it',()=>{
 const reveal=new RevealState(()=>.9);
 assert.equal(reveal.observe(state({mouthSmileLeft:.9,mouthSmileRight:.9}),true,0,0,false,0),null);
 const happy=reveal.observe(state({mouthSmileLeft:.9,mouthSmileRight:.9}),true,100,100,true,0);
 assert.equal(happy.id,'happy');assert.equal(happy.source,'expression');
 reveal.observe(state({mouthPucker:1}),true,200,200,false,0);reveal.observe(state({mouthPucker:1}),true,600,600,true,0);
 assert.equal(reveal.choice,happy);reveal.observe(state(),false,700,700,false,0);assert.equal(reveal.choice,happy);
});
test('all five baseline-relative expression mappings are selectable without random eggs',()=>{
 for(const [id,relative] of Object.entries({happy:{mouthSmileLeft:.9,mouthSmileRight:.9},surprised:{jawOpen:.9},angry:{browDownLeft:.8,browDownRight:.8},kiss:{mouthPucker:.9},neutral:{}})){
  const reveal=new RevealState(()=>.9);assert.equal(reveal.observe(state(relative),true,0,0,true,0).id,id);
 }
});
test('a wink rescans without lens contact; three separate winks within two seconds force clown at probability zero',()=>{
 const reveal=new RevealState(()=>.9);reveal.observe(state(),true,0,0,true,0);
 let result;
 for(let n=0;n<3;n++){
  const t=n*450+100;
  reveal.observe(state(),true,t,t,false,0);reveal.observe(state({eyeBlinkLeft:.9}),true,t+20,t+20,false,0);
  result=reveal.observe(state({eyeBlinkLeft:.9}),true,t+170,t+170,false,0);
  assert.ok(result);assert.equal(reveal.observe(state({eyeBlinkLeft:.9}),true,t+170,t+170,false,0),null,'cached rAF cannot count a second wink');
 }
 assert.equal(reveal.winkCount,3);assert.equal(result.id,'clown');assert.equal(result.source,'easter egg');
});
test('probability zero disables random eggs, probability one selects only configured eggs',()=>{
 assert.equal(new RevealState(()=>0).observe(state(),true,0,0,true,0).source,'expression');
 const choice=new RevealState(()=>0).observe(state(),true,0,0,true,1);assert.equal(choice.id,'clown');assert.equal(choice.source,'easter egg');
});
test('shared drop motion bounces at the same floor and sides, with finite rotation and no boundary escape',()=>{
 const body={x:95,y:90,vx:200,vy:200,size:20,angle:0,spin:2,ageMs:0};
 const bounds={left:0,top:0,right:100,bottom:100},settings={gravity:1500,bounce:.5,wallBounce:.6,friction:.8};
 stepFallingBody(body,16,bounds,settings);assert.ok(body.x<=90);assert.ok(body.y<=90);assert.ok(body.vx<0);assert.ok(body.vy<0);
 for(let i=0;i<200;i++)stepFallingBody(body,16,bounds,settings);
 assert.ok(body.x>=10 && body.x<=90);assert.ok(body.y<=90);assert.ok(Number.isFinite(body.angle));assert.equal(body.ageMs,3216);
});
test('only the nine used Twemoji SVGs are self-hosted, unmodified and hash verified with a full CC license',async()=>{
 const root=new URL('../public/assets/emoji/',import.meta.url),manifest=JSON.parse(await readFile(new URL('manifest.json',root)));
 assert.equal(manifest.assets.length,9);assert.equal(manifest.license,'CC-BY-4.0');
 for(const asset of manifest.assets){
  assert.ok(Object.values(EMOJI).some(emoji=>`${emoji.file}.svg`===asset.file));
  const bytes=await readFile(new URL(asset.file,root));assert.equal(bytes.length,asset.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256);
  assert.doesNotMatch(bytes.toString(),/(?:href|src)=["'](?:https?:|\/\/)/);
 }
 assert.match(await readFile(new URL('LICENSE-GRAPHICS',root),'utf8'),/Attribution 4.0 International/);
 const credits=await readFile(new URL('../src/xray-credits.ts',import.meta.url),'utf8');assert.match(credits,/Twemoji graphics © Twitter/);
});
