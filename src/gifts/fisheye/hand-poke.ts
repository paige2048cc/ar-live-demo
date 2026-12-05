import type { Point, Size } from '../../shared/stage.ts';
import { CriticalSpring } from './critical-spring.ts';
import type { HandObservation } from '../../vision.ts';
import { HAND_POKE as CONFIG, type FisheyeParameter } from './config.ts';

type Landmark = HandObservation['landmarks'][number];
type Options = Readonly<Record<FisheyeParameter, number>> & {
  readonly pokeByApproach: boolean;
  readonly pokeByDwell: boolean;
};
type Aspect = Point;

interface Observation {
  readonly hand: HandObservation;
  readonly wrist: Landmark;
  readonly tip: Landmark;
  readonly pip: Landmark;
  readonly palm: number;
  readonly reach: number;
  readonly pointing: boolean;
}

export interface HeldPoke {
  readonly point: Point;
  readonly radius: number;
  readonly strength: number;
  readonly proximity: number;
  readonly joint: Point;
}

interface Track {
  readonly observation: Observation;
  readonly seen: number;
  readonly palm: CriticalSpring;
  stillPoint: Point;
  stillSince: number;
  releaseSince: number | null;
  releaseConfirmed: boolean;
  heldSince: number | null;
  contact: Contact | null;
  straightTip: Point | null;
  readonly samples: { time: number; palm: number }[];
}

interface Contact {
  readonly point: Point;
  readonly palm: number;
  readonly joint: Point;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const imageDistance = (a: Point, b: Point, aspect: Aspect) => Math.hypot((a.x - b.x) * aspect.x, (a.y - b.y) * aspect.y);
const distance3D = (a: Landmark, b: Landmark, aspect: Aspect) =>
  Math.hypot(imageDistance(a, b, aspect), (a.z - b.z) * aspect.x);
const finite = (point: Landmark) => Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z);

function jointCosine(a: Landmark, b: Landmark, c: Landmark, aspect: Aspect): number {
  const ax = (b.x - a.x) * aspect.x, ay = (b.y - a.y) * aspect.y, az = (b.z - a.z) * aspect.x;
  const bx = (c.x - b.x) * aspect.x, by = (c.y - b.y) * aspect.y, bz = (c.z - b.z) * aspect.x;
  const length = Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz);
  return length > 0 ? (ax * bx + ay * by + az * bz) / length : 1;
}

function readHand(hand: HandObservation, aspect: Aspect): Observation | null {
  const points = hand.landmarks;
  if (points.length !== 21 || !points.every(finite)) return null;
  const wrist = points[0]!, middle = points[9]!;
  const [mcp, pipIndex, dipIndex, tipIndex] = CONFIG.index;
  const index = points[mcp]!, tip = points[tipIndex]!, dip = points[dipIndex]!, pip = points[pipIndex]!;
  const palm = (imageDistance(wrist, middle, aspect) + imageDistance(index, points[17]!, aspect)) / 2;
  if (palm <= 0) return null;
  const bends = ([a, b, c, d]: readonly [number, number, number, number]) =>
    Math.min(jointCosine(points[a]!, points[b]!, points[c]!, aspect), jointCosine(points[b]!, points[c]!, points[d]!, aspect));
  const indexPath = distance3D(index, pip, aspect) + distance3D(pip, dip, aspect) + distance3D(dip, tip, aspect);
  const reach = indexPath > 0 ? distance3D(index, tip, aspect) / indexPath : 0;
  const thumbFolded = bends(CONFIG.thumb) < CONFIG.thumbBendCosine ||
    imageDistance(points[CONFIG.thumb[3]]!, index, aspect) < palm * CONFIG.tuckedThumbPalmRatio;
  const pointing = reach >= CONFIG.indexReach &&
    CONFIG.foldedFingers.every(finger => bends(finger) <= CONFIG.curledFingerCosine) && thumbFolded;
  return { hand, wrist, tip, pip, palm, reach, pointing };
}

function describe(contact: Contact, options: Options): HeldPoke {
  const proximity = clamp01((contact.palm - options.pokeFarPalm) / (options.pokeNearPalm - options.pokeFarPalm));
  return {
    point: contact.point,
    joint: contact.joint,
    proximity,
    radius: options.pokeRadius + proximity * options.pokeRadiusGrowth,
    strength: options.pokeMagnification + proximity * options.pokeMagnificationGrowth,
  };
}

export class HandPokes {
  private tracks: [Track | null, Track | null] = [null, null];
  private lastTime = -Infinity;

  update(hands: readonly HandObservation[], timestampMs: number, size: Size, options: Options) {
    const released: { slot: number; time: number }[] = [];
    if (timestampMs > this.lastTime) {
      this.lastTime = timestampMs;
      const shortest = Math.min(size.width, size.height);
      const aspect = { x: size.width / shortest, y: size.height / shortest };
      const observations = hands.map(hand => readHand(hand, aspect))
        .filter((hand): hand is Observation => hand !== null).slice(0, 2);
      const cost = (slot: number, obs: Observation): number => {
        const previous = this.tracks[slot];
        if (!previous) return CONFIG.maxTrackDistance;
        const before = previous.observation.hand.handedness, after = obs.hand.handedness;
        const mismatch = before !== 'Unknown' && after !== 'Unknown' && before !== after;
        return imageDistance(previous.observation.wrist, obs.wrist, aspect) + (mismatch ? CONFIG.handednessPenalty : 0);
      };
      const [first, second] = observations;
      const assignments = first && second ? (
        cost(0, first) + cost(1, second) <= cost(0, second) + cost(1, first) ? [first, second] : [second, first]
      ) : first ? (cost(0, first) <= cost(1, first) ? [first, null] : [null, first]) : [];
      const advance = (slot: 0 | 1) => {
        const track = this.tracks[slot];
        const next = this.updateTrack(track, assignments[slot] ?? null, timestampMs, aspect, options);
        if (track?.contact && next?.releaseConfirmed) released.push({ slot, time: timestampMs });
        return next;
      };
      this.tracks = [
        advance(0), advance(1),
      ];
    }
    return {
      held: this.tracks.flatMap((track, slot) => track?.contact ? [{ slot, ...describe(track.contact, options) }] : []),
      released,
      pointing: this.tracks.filter(track => track?.seen === this.lastTime && track.observation.pointing).length,
    };
  }

  private updateTrack(previous: Track | null, observation: Observation | null, time: number, aspect: Aspect,
    options: Options): Track | null {
    if (previous && time - previous.seen >= options.pokeLostMs) previous = null;
    if (!observation || (previous?.contact &&
        imageDistance(previous.observation.wrist, observation.wrist, aspect) > CONFIG.maxTrackDistance)) {
      // Missing observations and implausible jumps cannot confirm a release.
      return previous ? { ...previous, releaseSince: null, releaseConfirmed: false, stillSince: time, samples: [] } : null;
    }
    const { tip, pip, palm, pointing, reach } = observation;
    const point = { x: tip.x, y: tip.y };
    if (previous && imageDistance(previous.observation.wrist, observation.wrist, aspect) > CONFIG.maxTrackDistance) {
      previous = null;
    }
    if (!previous) return {
      observation, seen: time, palm: new CriticalSpring(palm), stillPoint: point, stillSince: time,
      releaseSince: null, releaseConfirmed: false, heldSince: null, contact: null, straightTip: null,
      samples: pointing ? [{time, palm}] : [],
    };

    const gap = time - previous.seen;
    const smoothPalm = previous.palm.update(palm, gap, options.pokeSmoothingMs);
    const track: Track = {
      ...previous, observation, seen: time,
      releaseConfirmed: false,
      samples: pointing ? previous.samples.filter(sample => time - sample.time <= options.pokeApproachMs) : [],
    };
    const moved = imageDistance(track.stillPoint, point, aspect) > palm * options.pokeDwellRadius;
    if (!pointing || !previous.observation.pointing || moved || gap > options.pokeApproachMs) {
      track.stillPoint = point;
      track.stillSince = time;
    }

    // Use a tip-to-PIP vector so translating the whole hand is not a release.
    // Other fingers and palm scale only gate entry or change magnification.
    const tipDirection = { x: tip.x - pip.x, y: tip.y - pip.y };
    if (track.heldSince !== null) {
      if (reach >= CONFIG.indexReach) track.straightTip = tipDirection;
      const releaseMotion = palm * CONFIG.releaseTipMotion;
      const bending = reach < CONFIG.releaseReach && track.straightTip !== null && track.contact !== null &&
        imageDistance(track.straightTip, tipDirection, aspect) >= releaseMotion &&
        imageDistance(track.contact.point, tip, aspect) >= releaseMotion;
      track.releaseSince = bending
        ? (gap <= CONFIG.releaseMaxSampleGapMs ? track.releaseSince ?? time : time)
        : null;
      if (track.releaseSince !== null && time - track.releaseSince >= options.pokeReleaseMs) {
        track.heldSince = null;
        track.releaseConfirmed = true;
        track.contact = null;
        track.samples.length = 0;
        track.stillPoint = point;
        track.stillSince = time;
      }
    } else if (pointing) {
      const approached = options.pokeByApproach && track.samples.some(sample => palm >= sample.palm * (1 + options.pokeApproachGrowth));
      const dwelled = options.pokeByDwell && time - track.stillSince >= options.pokeDwellMs;
      if (approached || dwelled) {
        track.heldSince = time;
        track.straightTip = tipDirection;
        track.releaseSince = null;
      }
    }
    if (track.heldSince !== null && reach >= CONFIG.indexReach) {
      track.contact = { point, joint: pip, palm: smoothPalm };
    }
    if (pointing) track.samples.push({ time, palm });
    return track;
  }
}
