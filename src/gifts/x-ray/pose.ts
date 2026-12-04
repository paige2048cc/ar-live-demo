import { Matrix4, Vector3 } from 'three';
import type { HandObservation } from '../../vision.ts';
import { normalizedToStagePixel, type Stage } from '../../shared/stage.ts';
import type { Triple } from './model.ts';
import { XRAY } from './config.ts';
export interface SmoothedHand {
  readonly points: readonly Triple[];
  readonly handedness: HandObservation['handedness'];
}
interface Track { hand: SmoothedHand; seen: number; visible: boolean }
const distance = (a: Triple, b: Triple) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);
/** Two persistent slots; assign by wrist proximity and handedness, never by result array order. */
export class HandSmoother {
  private readonly tracks: (Track | null)[] = [null, null];
  private lastFrame = -Infinity;
  update(hands: readonly HandObservation[], timestampMs: number): readonly (SmoothedHand | null)[] {
    if (timestampMs === this.lastFrame) return this.visible();
    this.lastFrame = timestampMs;
    const valid = hands.filter(h => h.landmarks.length === 21 && h.landmarks.every(p=>[p.x,p.y,p.z].every(Number.isFinite))).slice(0,2);
    const cost = (slot: number, hand: HandObservation): number => {
      const track = this.tracks[slot], wrist = hand.landmarks[0]!;
      if (!track || timestampMs-track.seen > XRAY.reacquireMs) return 1;
      return distance(track.hand.points[0]!, [wrist.x,wrist.y,wrist.z]) +
        (track.hand.handedness !== hand.handedness ? 0.2 : 0);
    };
    const assignment = valid.length === 2 ?
      (cost(0,valid[0]!) + cost(1,valid[1]!) <= cost(1,valid[0]!) + cost(0,valid[1]!) ? [0,1] : [1,0]) :
      valid.length === 1 ? [cost(0,valid[0]!) <= cost(1,valid[0]!) ? 0 : 1] : [];
    for (const track of this.tracks) if (track) track.visible = false;
    valid.forEach((hand,index) => {
      const slot = assignment[index]!, previous = this.tracks[slot];
      const raw: Triple[] = hand.landmarks.map(p=>[p.x,p.y,p.z]);
      const reset = !previous || timestampMs-previous.seen > XRAY.reacquireMs ||
        previous.hand.handedness !== hand.handedness || distance(raw[0]!,previous.hand.points[0]!) > XRAY.jumpDistance;
      const dt = previous ? Math.max(0,timestampMs-previous.seen) : 0;
      const speed = previous && dt > 0 ? distance(raw[0]!,previous.hand.points[0]!) * 1000 / dt : 0;
      const alpha = reset ? 1 : 1-Math.exp(-dt / (XRAY.smoothingMs / (1+speed*3)));
      const points: Triple[] = raw.map((p,n) => reset ? p : p.map((v,axis)=>previous!.hand.points[n]![axis]! + (v-previous!.hand.points[n]![axis]!)*alpha) as unknown as Triple);
      this.tracks[slot] = {hand:{points,handedness:hand.handedness},seen:timestampMs,visible:true};
    });
    return this.visible();
  }
  private visible(): readonly (SmoothedHand | null)[] { return this.tracks.map(track=>track?.visible ? track.hand : null); }
}
/** Only Y changes convention for Three; all screen X passes through the common crop converter. */
export function projectHand(hand: SmoothedHand, stage: Stage): readonly (Vector3 | null)[] {
  const depth = stage.crop.sourceWidth * stage.width / stage.crop.width * XRAY.depthScale;
  return hand.points.map(([x,y,z]) => {
    // An off-stage joint is still a valid pose anchor. Dropping it hides whole palms
    // and invalidates every finger's knuckle-based roll. WebGL clips the geometry.
    const point = normalizedToStagePixel({x,y},stage,{clip:false});
    return point ? new Vector3(point.x, stage.height-point.y, -z*depth) : null;
  });
}
/** Exact affine three-anchor fit: wrist, index MCP and little MCP. */
export function palmMatrix(points: readonly (Vector3 | null)[], indexAnchor: Triple, littleAnchor: Triple): Matrix4 | null {
  const wrist=points[0], index=points[5], little=points[17];
  if (!wrist || !index || !little) return null;
  const determinant=indexAnchor[0]*littleAnchor[1]-littleAnchor[0]*indexAnchor[1];
  if (Math.abs(determinant)<1e-6) return null;
  const a=index.clone().sub(wrist), b=little.clone().sub(wrist);
  const x=a.clone().multiplyScalar(littleAnchor[1]).addScaledVector(b,-indexAnchor[1]).divideScalar(determinant);
  const y=b.clone().multiplyScalar(indexAnchor[0]).addScaledVector(a,-littleAnchor[0]).divideScalar(determinant);
  const z=new Vector3().crossVectors(x,y);
  if (z.lengthSq()<1e-8) return null;
  z.normalize().multiplyScalar(Math.sqrt(x.length()*y.length()));
  return new Matrix4().makeBasis(x,y,z).setPosition(wrist);
}
/** +X follows the segment; index→little knuckles fixes rotation about its long axis. */
export function boneMatrix(start: Vector3 | null | undefined, end: Vector3 | null | undefined,
  index: Vector3 | null | undefined, little: Vector3 | null | undefined, palmNormal?: Vector3): Matrix4 | null {
  if (!start || !end || !index || !little) return null;
  const x=end.clone().sub(start), length=x.length();
  if (length<0.5) return null;
  x.divideScalar(length);
  const y=little.clone().sub(index); y.addScaledVector(x,-y.dot(x));
  if (y.lengthSq()<1e-6) y.crossVectors(palmNormal ?? new Vector3(0,0,1),x);
  if (y.lengthSq()<1e-6) return null;
  y.normalize(); const z=new Vector3().crossVectors(x,y).normalize();
  return new Matrix4().makeBasis(x.multiplyScalar(length),y.multiplyScalar(length),z.multiplyScalar(length)).setPosition(start);
}
