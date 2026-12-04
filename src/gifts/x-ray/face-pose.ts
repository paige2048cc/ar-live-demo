import {normalizedToStagePixel, type Point, type Stage} from '../../shared/stage.ts';
import type {PerceptionResult} from '../../vision.ts';
import {FACE_OVAL, FACE_EYE_AXIS, XRAY} from './config.ts';
export interface FacePose {readonly center:Point; readonly width:number; readonly angle:number; readonly polygon:readonly Point[]}
export interface Lens {readonly center:Point; readonly radius:number}
export class FacePoseTracker {
  private points: Point[] | null=null;
  private lastSample=-Infinity;
  private seen=-Infinity;
  update(frame: PerceptionResult, stage: Stage, now: number): FacePose | null {
    if(frame.timestampMs!==this.lastSample) {
      this.lastSample=frame.timestampMs;
      const source=frame.hasFace ? frame.faceLandmarks[0] : undefined;
      const indices=[...FACE_OVAL,...FACE_EYE_AXIS];
      if(source && indices.every(index=>source[index] && Number.isFinite(source[index]!.x) && Number.isFinite(source[index]!.y))) {
        const reset=!this.points || now-this.seen>XRAY.faceGraceMs;
        const alpha=reset ? 1 : 1-Math.exp(-Math.max(0,now-this.seen)/XRAY.faceSmoothingMs);
        this.points=indices.map((index,n)=>{
          const point=source[index]!,previous=this.points?.[n];
          return previous && !reset ? {x:previous.x+(point.x-previous.x)*alpha,y:previous.y+(point.y-previous.y)*alpha} : {x:point.x,y:point.y};
        });
        this.seen=now;
      }
    }
    if(!this.points || now-this.seen>XRAY.faceGraceMs) return null;
    const projected=this.points.map(point=>normalizedToStagePixel(point,stage,{clip:false})!);
    const polygon=projected.slice(0,FACE_OVAL.length),a=projected.at(-2)!,b=projected.at(-1)!;
    let angle=Math.atan2(b.y-a.y,b.x-a.x);
    if(angle>Math.PI/2) angle-=Math.PI; if(angle< -Math.PI/2) angle+=Math.PI;
    const c=Math.cos(angle),s=Math.sin(angle),u=polygon.map(p=>p.x*c+p.y*s),v=polygon.map(p=>-p.x*s+p.y*c);
    const minU=Math.min(...u),maxU=Math.max(...u),midU=(minU+maxU)/2,midV=(Math.min(...v)+Math.max(...v))/2;
    if(maxU-minU<1) return null;
    return {center:{x:midU*c-midV*s,y:midU*s+midV*c},width:maxU-minU,angle,polygon};
  }
}
/** Circle/polygon contact, including a circle crossing an edge with its center outside. */
export function lensIntersectsFace(lens: Lens, polygon: readonly Point[]): boolean {
  if(polygon.length<3 || lens.radius<=0) return false;
  const {x,y}=lens.center;let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
    const a=polygon[i]!,b=polygon[j]!;
    if((a.y>y)!==(b.y>y) && x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x) inside=!inside;
    const dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy;
    const t=length ? Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/length)) : 0;
    if(Math.hypot(x-a.x-t*dx,y-a.y-t*dy)<=lens.radius) return true;
  }
  return inside;
}
