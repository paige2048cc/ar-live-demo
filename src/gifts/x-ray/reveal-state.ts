import {classifyExpression, type ExpressionState} from '../../shared/expressions.ts';
import {EASTER_EGGS, XRAY, type EmojiId} from './config.ts';
export interface EmojiChoice { readonly id: EmojiId; readonly source: 'expression' | 'easter egg'; readonly since: number }
/** Time window contains only actual, calibrated face samples; never rAF duplicates. */
export class ExpressionWindow {
  private samples: {time:number; state:ExpressionState}[]=[];
  add(state: ExpressionState, now: number): void {
    this.samples=this.samples.filter(s=>s.time>=now-XRAY.expressionWindowMs);
    if(state.calibrated && Object.keys(state.raw).length) this.samples.push({time:now,state});
  }
  mean(now: number): ExpressionState | null {
    const samples=this.samples.filter(s=>s.time>=now-XRAY.expressionWindowMs);
    if(!samples.length) return null;
    const relative: Record<string,number>={};
    for(const sample of samples) for(const [key,value] of Object.entries(sample.state.relative)) relative[key]=(relative[key]??0)+value/samples.length;
    const latest=samples.at(-1)!.state;
    return {...latest,relative};
  }
}
export class WinkDetector {
  private candidate: 'left' | 'right' | null=null;
  private since=0;
  private armed=true;
  private last: number | null=null;
  update(state: ExpressionState | null, now: number): boolean {
    if(!state?.calibrated || !Object.keys(state.raw).length) {this.candidate=null;this.armed=false;this.last=null;return false;}
    if(this.last!==null && now-this.last>XRAY.winkMaxGapMs) {this.candidate=null;this.armed=false;}
    this.last=now;
    const left=state.relative.eyeBlinkLeft??0,right=state.relative.eyeBlinkRight??0;
    if(left<XRAY.winkOpen && right<XRAY.winkOpen) {this.armed=true;this.candidate=null;return false;}
    if(left>XRAY.winkClosed && right>XRAY.winkClosed) {this.armed=false;this.candidate=null;return false;}
    const side=left>XRAY.winkClosed && right<XRAY.winkOpen ? 'left' : right>XRAY.winkClosed && left<XRAY.winkOpen ? 'right' : null;
    if(!side || !this.armed) {this.candidate=null;return false;}
    if(this.candidate!==side) {this.candidate=side;this.since=now;return false;}
    if(now-this.since<XRAY.winkHoldMs) return false;
    this.armed=false;this.candidate=null;return true;
  }
}
/** Selection stays locked through leaving the lens and face loss, until another valid wink. */
export class RevealState {
  readonly history=new ExpressionWindow();
  readonly wink=new WinkDetector();
  choice: EmojiChoice | null=null;
  winkCount=0;
  private recentWinks: number[]=[];
  private lastSample=-Infinity;
  private readonly random: () => number;
  constructor(random: () => number = Math.random) {this.random=random;}
  observe(state: ExpressionState, hasFace: boolean, sampleTime: number, now: number, intersects: boolean, probability: number): EmojiChoice | null {
    let wink=false;
    if(sampleTime!==this.lastSample) {
      this.lastSample=sampleTime;
      this.history.add(hasFace ? state : {...state,raw:{},relative:{},calibrated:false},now);
      wink=this.wink.update(hasFace ? state : null,now);
    }
    // Even when only the crop/lens changes between video frames, first contact may lock.
    if(!hasFace || (!this.choice && !intersects) || (this.choice && !wink)) return null;
    const mean=this.history.mean(now);if(!mean) return null;
    let forced=false;
    if(wink) {
      this.winkCount++;
      this.recentWinks=this.recentWinks.filter(time=>now-time<=XRAY.winkBurstMs);
      this.recentWinks.push(now);forced=this.recentWinks.length>=3;
    }
    const egg=forced || this.random()<probability;
    const id: EmojiId=forced ? 'clown' : egg ? EASTER_EGGS[Math.min(EASTER_EGGS.length-1,Math.floor(this.random()*EASTER_EGGS.length))]! : classifyExpression(mean,XRAY.expressionThresholds);
    this.choice={id,source:egg?'easter egg':'expression',since:now};
    return this.choice;
  }
}
