import type { HandDetector } from './poseDetector';
import { findBlade } from './props/blade';
import { isClosed } from './props/grip';
import { findLight } from './props/light';
import type { Spot } from './props/pixels';
import { LM, type ExtraWishes, type FrameExtras, type RawLandmark } from './types';

type Side = 'left' | 'right';
type Picture = ImageBitmap | HTMLVideoElement;

const IDS = {
  left: { wrist: LM.leftWrist, index: LM.leftIndex, shoulder: LM.leftShoulder, hip: LM.leftHip },
  right: { wrist: LM.rightWrist, index: LM.rightIndex, shoulder: LM.rightShoulder, hip: LM.rightHip },
};
/** Cut-outs around a hand: width in torso lengths and in pixels. */
const LIGHT_CUT = { reach: 1.7, pixels: 72 };
const BLADE_CUT = { reach: 3, pixels: 104 };
const HAND_CUT = { reach: 1.0, pixels: 224 };

/** Looks for closed hands, lights and toy swords next to the wrists that the pose detector has found. */
export class ExtraFinder {
  private readonly canvas = new OffscreenCanvas(HAND_CUT.pixels, HAND_CUT.pixels);
  private readonly context = this.canvas.getContext('2d', { willReadFrequently: true })!;
  private hands: HandDetector | null = null;
  private loading = false;
  private turn: Side = 'right';
  private grips: { left?: 'open' | 'closed'; right?: 'open' | 'closed' } = {};

  constructor(private readonly loadHands: () => Promise<HandDetector>) {}

  find(picture: Picture, width: number, height: number, pose: RawLandmark[] | undefined, wishes: ExtraWishes): FrameExtras | undefined {
    if (!pose || !(wishes.grips || wishes.light || wishes.blade)) return undefined;
    const unit = this.torso(pose, width, height);
    if (unit < 8) return undefined;
    const extras: FrameExtras = {};
    const sides = (['left', 'right'] as const).filter((side) => pose[IDS[side].wrist]!.visibility > 0.4);
    let bestLight = 0;
    let bestBlade = 0;
    for (const side of sides) {
      const wrist = this.spot(pose, IDS[side].wrist, width, height);
      const index = this.spot(pose, IDS[side].index, width, height);
      const hand = { x: wrist.x + (index.x - wrist.x) * 0.7, y: wrist.y + (index.y - wrist.y) * 0.7 };
      if (wishes.light) {
        const cut = this.cut(picture, hand, unit, LIGHT_CUT);
        const light = findLight(cut.pixels, cut.middle, cut.unit);
        if (light && light.confidence > Math.max(0.3, bestLight)) {
          bestLight = light.confidence;
          extras.light = { side, at: cut.back(light.at, width, height), colour: light.colour };
        }
      }
      if (wishes.blade) {
        const cut = this.cut(picture, wrist, unit, BLADE_CUT);
        const blade = findBlade(cut.pixels, cut.middle, cut.unit, wishes.blade === true ? null : wishes.blade);
        if (blade && blade.confidence > bestBlade) {
          bestBlade = blade.confidence;
          const [hilt, tip] = [cut.back(blade.hilt, width, height), cut.back(blade.tip, width, height)];
          extras.blade = { side, hilt, tip, hue: blade.hue, confidence: blade.confidence };
        }
      }
    }
    if (wishes.grips) this.findGrip(picture, width, height, pose, unit, sides, extras);
    return extras;
  }

  close(): void {
    this.hands?.close();
  }

  /** The hand model is the slowest part, so it looks at one hand per frame: always the higher one, now and then the other. */
  private findGrip(picture: Picture, width: number, height: number, pose: RawLandmark[], unit: number, sides: Side[], extras: FrameExtras): void {
    if (!this.hands && !this.loading) {
      this.loading = true;
      this.loadHands().then(
        (hands) => (this.hands = hands),
        (error: unknown) => console.warn('Closed hands cannot be recognised here.', error),
      );
    }
    if (!this.hands || sides.length === 0) return;
    const [first] = [...sides].sort((a, b) => pose[IDS[a].wrist]!.y - pose[IDS[b].wrist]!.y);
    this.turn = first!;
    const wrist = this.spot(pose, IDS[this.turn].wrist, width, height);
    const index = this.spot(pose, IDS[this.turn].index, width, height);
    const middle = { x: (wrist.x + index.x) / 2, y: (wrist.y + index.y) / 2 };
    this.draw(picture, middle, unit, HAND_CUT);
    const hand = this.hands.detect(this.canvas);
    // An undecided picture keeps the last answer. The drawing code bridges short mistakes.
    if (hand) this.grips = { [this.turn]: isClosed(hand) ? 'closed' : 'open' };
    extras.grips = { ...this.grips };
  }

  private spot(pose: RawLandmark[], id: number, width: number, height: number): Spot {
    return { x: pose[id]!.x * width, y: pose[id]!.y * height };
  }

  private torso(pose: RawLandmark[], width: number, height: number): number {
    const [ls, rs, lh, rh] = [IDS.left.shoulder, IDS.right.shoulder, IDS.left.hip, IDS.right.hip].map((id) => this.spot(pose, id, width, height));
    const long = Math.hypot((ls!.x + rs!.x - lh!.x - rh!.x) / 2, (ls!.y + rs!.y - lh!.y - rh!.y) / 2);
    return Math.max(long, Math.hypot(ls!.x - rs!.x, ls!.y - rs!.y) * 1.3);
  }

  private draw(picture: Picture, middle: Spot, unit: number, { reach, pixels }: { reach: number; pixels: number }): void {
    const side = reach * unit;
    this.context.fillStyle = '#000';
    this.context.fillRect(0, 0, pixels, pixels);
    this.context.drawImage(picture, middle.x - side / 2, middle.y - side / 2, side, side, 0, 0, pixels, pixels);
  }

  private cut(picture: Picture, middle: Spot, unit: number, size: { reach: number; pixels: number }) {
    this.draw(picture, middle, unit, size);
    const scale = size.pixels / (size.reach * unit);
    return {
      pixels: this.context.getImageData(0, 0, size.pixels, size.pixels),
      middle: { x: size.pixels / 2, y: size.pixels / 2 },
      unit: unit * scale,
      back: (p: Spot, width: number, height: number) => ({
        x: (middle.x + (p.x - size.pixels / 2) / scale) / width,
        y: (middle.y + (p.y - size.pixels / 2) / scale) / height,
      }),
    };
  }
}
