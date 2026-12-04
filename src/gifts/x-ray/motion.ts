import type {StageBounds} from '../../shared/stage.ts';
export interface FallingBody {x:number;y:number;vx:number;vy:number;angle:number;spin:number;size:number;ageMs:number}
export interface MotionSettings {gravity:number;bounce:number;wallBounce:number;friction:number}
/** Shared stage-space integrator for detached emoji and the future X3 coin. */
export function stepFallingBody(body: FallingBody, deltaMs: number, bounds: StageBounds, settings: MotionSettings): void {
  let remaining=Math.max(0,Math.min(deltaMs,100))/1000;
  body.ageMs+=Math.max(0,deltaMs);
  const radius=Math.min(body.size/2,(bounds.right-bounds.left)/2);
  while(remaining>0) {
    const dt=Math.min(remaining,1/120);remaining-=dt;
    body.vy+=settings.gravity*dt;body.x+=body.vx*dt;body.y+=body.vy*dt;body.angle+=body.spin*dt;
    if(body.x-radius<bounds.left) {body.x=bounds.left+radius;if(body.vx<0)body.vx*=-settings.wallBounce;}
    if(body.x+radius>bounds.right) {body.x=bounds.right-radius;if(body.vx>0)body.vx*=-settings.wallBounce;}
    if(body.y+radius>bounds.bottom) {
      body.y=bounds.bottom-radius;
      if(body.vy>0)body.vy=body.vy<30 ? 0 : -body.vy*settings.bounce;
      body.vx*=settings.friction;body.spin*=settings.friction;
    }
  }
}
