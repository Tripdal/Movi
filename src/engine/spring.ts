/** A swinging part: hair, a cape, ears or a tail. Follows its rest position like a soft spring. */
export class Spring {
  value = 0;
  private speed = 0;
  constructor(
    private readonly stiffness: number,
    private readonly damping: number,
  ) {}
  update(target: number, dt: number): number {
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const step = Math.min(left, 1 / 120);
      this.speed += ((target - this.value) * this.stiffness - this.speed * this.damping) * step;
      this.value += this.speed * step;
    }
    return this.value;
  }
  kick(speed: number): void {
    this.speed += speed;
  }
}
