import type { Pixels } from '../tracking/props/pixels';

/** Draws simple pictures of a hand with a light or a toy sword, with camera noise and motion blur. For tests only. */
export class Picture implements Pixels {
  readonly data: Uint8ClampedArray;
  constructor(
    readonly width: number,
    readonly height: number,
    private readonly random: () => number,
    background: [number, number, number] = [96, 88, 80],
  ) {
    this.data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      // Furniture: soft patches of slightly different brightness.
      const patch = 1 + 0.25 * Math.sin((i % width) * 0.09) * Math.cos(Math.floor(i / width) * 0.07);
      this.data.set([background[0] * patch, background[1] * patch, background[2] * patch, 255], i * 4);
    }
  }

  private mix(x: number, y: number, colour: [number, number, number], share: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const i = (Math.floor(y) * this.width + Math.floor(x)) * 4;
    for (let c = 0; c < 3; c++) this.data[i + c] = this.data[i + c]! + (colour[c]! - this.data[i + c]!) * share;
  }

  /** `soft` pixels of falling brightness around the edge. */
  disc(cx: number, cy: number, r: number, colour: [number, number, number], soft = 1): this {
    for (let y = Math.floor(cy - r - soft); y <= cy + r + soft; y++) {
      for (let x = Math.floor(cx - r - soft); x <= cx + r + soft; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        const share = d < r ? 1 : Math.max(0, 1 - (d - r) / soft);
        if (share > 0) this.mix(x, y, colour, share * share);
      }
    }
    return this;
  }

  line(ax: number, ay: number, bx: number, by: number, thick: number, colour: [number, number, number], share = 1): this {
    const length = Math.hypot(bx - ax, by - ay);
    for (let y = Math.floor(Math.min(ay, by) - thick - 1); y <= Math.max(ay, by) + thick + 1; y++) {
      for (let x = Math.floor(Math.min(ax, bx) - thick - 1); x <= Math.max(ax, bx) + thick + 1; x++) {
        const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (length * length || 1)));
        const d = Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t);
        const cover = Math.min(1, Math.max(0, thick / 2 + 0.5 - d));
        if (cover > 0) this.mix(x, y, colour, cover * share);
      }
    }
    return this;
  }

  noise(strength = 10): this {
    for (let i = 0; i < this.data.length; i++) if (i % 4 !== 3) this.data[i] = this.data[i]! + (this.random() + this.random() - 1) * strength;
    return this;
  }
}
