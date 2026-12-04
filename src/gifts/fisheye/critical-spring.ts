/** Exact critically damped step, with velocity limited on a target change
 * so it cannot carry the output past the newest observation. */
export class CriticalSpring {
  private velocity = 0;

  value: number;

  constructor(value: number) { this.value = value; }

  update(target: number, deltaMs: number, timeConstant: number): number {
    const distance = target - this.value;
    if (distance === 0) {
      this.velocity = 0;
      return this.value;
    }
    const omega = 1 / timeConstant;
    const direction = Math.sign(distance);
    const velocity = direction * Math.max(0, Math.min(direction * this.velocity, omega * Math.abs(distance)));
    const ramp = velocity - omega * distance;
    const decay = Math.exp(-omega * deltaMs);
    this.value = target + (-distance + ramp * deltaMs) * decay;
    this.velocity = (velocity - omega * ramp * deltaMs) * decay;
    return this.value;
  }
}
