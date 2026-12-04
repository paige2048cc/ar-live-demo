import type {GiftContext, GiftFrame} from '../types.ts';
import {normalizedToStagePixel} from '../../shared/stage.ts';
import type {SmoothedHand} from './pose.ts';
import {EMOJI, XRAY, fadeOpacity, xrayParameter, type EmojiId} from './config.ts';
import type {EmojiAtlas} from './emoji-assets.ts';
import {FacePoseTracker,lensIntersectsFace,type FacePose,type Lens} from './face-pose.ts';
import {RevealState} from './reveal-state.ts';
import {stepFallingBody,type FallingBody} from './motion.ts';
interface DetachedEmoji extends FallingBody {id:EmojiId}
/** The hand filter already smooths normalized fingertip and palm landmarks. */
export function lensFromHand(hand: SmoothedHand, stage: GiftFrame['stage'], factor: number): Lens | null {
  const tip=hand.points[8],wrist=hand.points[0],middle=hand.points[9];
  if(!tip || !wrist || !middle)return null;
  const center=normalizedToStagePixel({x:tip[0],y:tip[1]},stage,{clip:false});
  const a=normalizedToStagePixel({x:wrist[0],y:wrist[1]},stage,{clip:false}),b=normalizedToStagePixel({x:middle[0],y:middle[1]},stage,{clip:false});
  if(!center || !a || !b)return null;
  const radius=Math.hypot(b.x-a.x,b.y-a.y)*factor;
  return Number.isFinite(radius) && radius>1 ? {center,radius} : null;
}
export function emojiPopScale(ageMs: number): number {
  const t=Math.max(0,Math.min(1,ageMs/XRAY.emojiPopMs)),q=t-1;
  return 0.7+0.3*(1+2.4*q*q*q+1.4*q*q);
}
export class FaceReveal {
  private readonly tracker=new FacePoseTracker();
  private readonly state=new RevealState();
  private readonly drops: DetachedEmoji[]=[];
  private readonly layer=document.createElement('canvas');
  private readonly mask=document.createElement('canvas');
  private readonly drawing: CanvasRenderingContext2D;
  private readonly maskDrawing: CanvasRenderingContext2D;
  private readonly atlas: EmojiAtlas;
  private disposed=false;
  constructor(atlas: EmojiAtlas) {
    this.atlas=atlas;
    const drawing=this.layer.getContext('2d'),mask=this.mask.getContext('2d');
    if(!drawing || !mask)throw new Error('X-Ray reveal drawing is unavailable.');
    this.drawing=drawing;this.maskDrawing=mask;
  }
  private drawEmoji(context: CanvasRenderingContext2D,id:EmojiId,pose:Pick<FacePose,'center'|'width'|'angle'>,alpha:number,pixelScale:number): void {
    const image=this.atlas.get(id);if(!image)return;
    context.save();context.translate(pose.center.x,pose.center.y);context.rotate(pose.angle);
    context.globalAlpha=alpha;context.shadowColor='#79eaff';context.shadowBlur=XRAY.emojiGlow*pixelScale;
    context.drawImage(image,-pose.width/2,-pose.width/2,pose.width,pose.width);
    context.restore();
  }
  update(frame:GiftFrame,hands:readonly(SmoothedHand|null)[],context:GiftContext): Readonly<Record<string,string|number>> {
    if(this.disposed)return {};
    const started=performance.now(),now=frame.timestampMs,fade=fadeOpacity(frame.remainingMs);
    const {width,height}=frame.stage;
    const face=this.tracker.update(frame.perception,frame.stage,now);
    // A stable filter slot is used in X2. Near-face hand arbitration is the X5 refinement.
    const primary=hands.find((hand):hand is SmoothedHand=>hand!==null);
    const lens=primary ? lensFromHand(primary,frame.stage,xrayParameter(context.parameters,'lensFactor')) : null;
    const previous=this.state.choice;
    const choice=this.state.observe(frame.perception.expressions,frame.perception.hasFace,frame.perception.timestampMs,now,
      Boolean(face && lens && lensIntersectsFace(lens,face.polygon)),xrayParameter(context.parameters,'easterEggProbability'));
    if(choice && previous && face) {
      this.drops.push({id:previous.id,x:face.center.x,y:face.center.y,size:face.width,angle:face.angle,
        vx:(Math.random()*2-1)*XRAY.dropSpeed,vy:0,spin:(Math.random()*2-1)*XRAY.dropSpin,ageMs:0});
      if(this.drops.length>XRAY.maxDrops)this.drops.shift();
    }
    for(const canvas of [this.layer,this.mask]) {
      if(canvas.width!==frame.canvas.width)canvas.width=frame.canvas.width;
      if(canvas.height!==frame.canvas.height)canvas.height=frame.canvas.height;
    }
    const scale=this.layer.width/width;
    this.drawing.setTransform(scale,0,0,this.layer.height/height,0,0);
    this.drawing.clearRect(0,0,width,height);
    const locked=this.state.choice;
    if(locked && face && lens) {
      this.drawEmoji(this.drawing,locked.id,{...face,width:face.width*emojiPopScale(now-locked.since)},XRAY.emojiAlpha,scale);
      this.maskDrawing.setTransform(scale,0,0,this.mask.height/height,0,0);this.maskDrawing.clearRect(0,0,width,height);
      const softness=xrayParameter(context.parameters,'lensSoftness');
      const {x,y}=lens.center;
      if(softness<=0) this.maskDrawing.fillStyle='white';
      else {
        const gradient=this.maskDrawing.createRadialGradient(x,y,lens.radius*(1-softness),x,y,lens.radius);
        gradient.addColorStop(0,'rgba(255,255,255,1)');gradient.addColorStop(1,'rgba(255,255,255,0)');this.maskDrawing.fillStyle=gradient;
      }
      this.maskDrawing.beginPath();this.maskDrawing.arc(x,y,lens.radius,0,Math.PI*2);this.maskDrawing.fill();
      this.drawing.save();this.drawing.globalCompositeOperation='destination-in';
      this.drawing.drawImage(this.mask,0,0,width,height);this.drawing.restore();
      frame.context.save();frame.context.globalAlpha=fade;frame.context.drawImage(this.layer,0,0,width,height);frame.context.restore();
    }
    if(lens) {
      frame.context.save();frame.context.globalAlpha=fade;frame.context.strokeStyle=XRAY.lensOutline;frame.context.lineWidth=XRAY.lensLineWidth;
      frame.context.beginPath();frame.context.arc(lens.center.x,lens.center.y,lens.radius,0,Math.PI*2);frame.context.stroke();frame.context.restore();
    }
    for(let i=this.drops.length-1;i>=0;i--) {
      const body=this.drops[i]!;
      stepFallingBody(body,frame.deltaMs,frame.bounds,{gravity:XRAY.dropGravity,bounce:XRAY.dropBounce,wallBounce:XRAY.dropWallBounce,friction:XRAY.dropFriction});
      if(body.ageMs>=XRAY.dropLifetimeMs){this.drops.splice(i,1);continue;}
      const alpha=Math.min(1,(XRAY.dropLifetimeMs-body.ageMs)/XRAY.dropFadeMs)*XRAY.emojiAlpha*fade;
      this.drawEmoji(frame.context,body.id,{center:body,width:body.size,angle:body.angle},alpha,scale);
    }
    return {'Emoji':locked ? EMOJI[locked.id].label : 'Not scanned','Emoji source':locked?.source??'—',
      'Wink count':this.state.winkCount,'Lens radius (px)':Number((lens?.radius??0).toFixed(1)),
      'Expression baseline':frame.perception.expressions.calibrated?'Ready':'Calibrating','Detached emoji':this.drops.length,
      'Emoji render CPU (ms)':Number((performance.now()-started).toFixed(2))};
  }
  dispose(): void {if(this.disposed)return;this.disposed=true;this.drops.length=0;this.layer.width=this.layer.height=this.mask.width=this.mask.height=0;}
}
