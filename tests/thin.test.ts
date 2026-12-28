import { BoxGeometry, BufferAttribute, SphereGeometry } from 'three';
import { expect, test } from 'vitest';
import { thinned } from '../src/engine/thin';

test('a round shape keeps its size with far fewer triangles', async () => {
  const ball = new SphereGeometry(1, 64, 48);
  const index = await thinned(ball, 0.35);
  expect(index.count).toBeLessThan(ball.index!.count * 0.4);
  expect(index.count).toBeGreaterThan(ball.index!.count * 0.2);
  const at = ball.attributes['position']!;
  const top = Math.max(...Array.from(index.array, (i) => at.getY(i)));
  expect(top).toBeGreaterThan(0.97);
});

test('colour borders survive', async () => {
  const wall = new BoxGeometry(1, 1, 1, 12, 12, 12);
  const at = wall.attributes['position']!;
  wall.setAttribute('color', new BufferAttribute(Float32Array.from({ length: at.count * 3 }, (_, i) => (at.getX(Math.floor(i / 3)) > 0.01 ? 1 : 0)), 3));
  const plain = await thinned(new BoxGeometry(1, 1, 1, 12, 12, 12), 0);
  expect((await thinned(wall, 0)).count).toBeGreaterThan(plain.count);
});
