import {
  BackSide,
  BufferAttribute,
  Color,
  CylinderGeometry,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  type BufferGeometry,
  type Scene,
} from 'three';

/** Repeatable, so the meadow looks the same every time. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a * 16807) % 2147483647;
    return a / 2147483647;
  };
}

/** Pushes the points of a shape in and out a little, so nothing looks machine-made. */
function rough(geometry: BufferGeometry, amount: number, seed: number): BufferGeometry {
  const position = geometry.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const n = Math.sin(x * 5.1 + seed) * Math.sin(y * 4.3 + seed * 2) * Math.sin(z * 4.7 + seed * 3);
    position.setXYZ(i, x * (1 + n * amount), y * (1 + n * amount), z * (1 + n * amount));
  }
  geometry.computeVertexNormals();
  return geometry;
}

const groundHeight = (x: number, z: number) => {
  const away = Math.max(0, Math.hypot(x, z) - 5);
  return Math.min(1, away / 7) * (0.8 * Math.sin(x * 0.23 + 1) + 0.6 * Math.sin(z * 0.31 - x * 0.11)) + away * away * 0.0021;
};

/** A sunny meadow made of placeholder shapes. Real art comes with the art pipeline in M3b. */
export class World {
  private readonly clouds: Group[] = [];
  private readonly crowns: Mesh[] = [];
  private readonly grass: InstancedMesh;
  private time = 0;

  constructor(scene: Scene) {
    const horizon = new Color('#d9ecd2');
    scene.fog = new Fog(horizon, 14, 62);
    scene.add(new HemisphereLight('#cfeaff', '#8a9a4d', 1.5));

    scene.add(
      new Mesh(
        new SphereGeometry(90, 32, 20),
        new ShaderMaterial({
          side: BackSide,
          depthWrite: false,
          uniforms: { top: { value: new Color('#4aa9d8') }, low: { value: horizon } },
          vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader:
            'uniform vec3 top; uniform vec3 low; varying float h; void main(){ gl_FragColor = vec4(mix(low, top, smoothstep(0.0, 0.42, h)), 1.0);\n#include <colorspace_fragment>\n}',
        }),
      ),
    );

    const ground = new PlaneGeometry(130, 90, 120, 90).rotateX(-Math.PI / 2).translate(0, 0, -28);
    const position = ground.getAttribute('position') as BufferAttribute;
    const colours = new Float32Array(position.count * 3);
    const [light, dark, sand] = [new Color('#a9cc58'), new Color('#6fae57'), new Color('#f0d391')];
    for (let i = 0; i < position.count; i++) {
      const [x, z] = [position.getX(i), position.getZ(i)];
      position.setY(i, groundHeight(x, z));
      const patch = 0.5 + 0.5 * Math.sin(x * 0.7) * Math.sin(z * 0.6 + x * 0.3);
      const colour = light.clone().lerp(dark, patch);
      const path = Math.hypot(x * 0.62, z * 1.05 - 0.2);
      colour.lerp(sand, 1 - Math.min(1, Math.max(0, (path - 1.7) / 0.7)));
      colour.toArray(colours, i * 3);
    }
    ground.setAttribute('color', new BufferAttribute(colours, 3));
    ground.computeVertexNormals();
    const floor = new Mesh(ground, new MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    floor.receiveShadow = true;
    scene.add(floor);

    this.addTrees(scene);
    this.addClouds(scene);
    this.grass = this.addGrass(scene);
  }

  update(dt: number): void {
    this.time += dt;
    this.clouds.forEach((cloud, i) => {
      cloud.position.x += dt * (0.18 + i * 0.03);
      if (cloud.position.x > 34) cloud.position.x = -34;
    });
    this.crowns.forEach((crown, i) => (crown.rotation.z = Math.sin(this.time * 0.9 + i) * 0.025));
    this.grass.rotation.z = Math.sin(this.time * 1.3) * 0.006;
  }

  private addTrees(scene: Scene): void {
    const trunk = new CylinderGeometry(0.16, 0.27, 1.9, 10).translate(0, 0.9, 0);
    const bark = new MeshStandardMaterial({ color: '#8b5b3c', roughness: 1 });
    const greens = ['#4f9d58', '#6cb255', '#3e8a5c'].map((color) => new MeshStandardMaterial({ color, roughness: 0.95 }));
    const spots = [
      [-7.4, -6.5, 1.15], [7.9, -7.4, 1.25], [-10.5, -9, 1.7], [10.8, -10.5, 1.8], [-5.4, -14, 1.2], [5.4, -16, 1.3],
      [-16, -15, 2.1], [16.5, -16, 2.2], [1.6, -27, 1.5], [-9.5, -21, 2], [9, -23, 2],
    ] as const;
    spots.forEach(([x, z, size], i) => {
      const tree = new Group();
      const stem = new Mesh(trunk, bark);
      const crown = new Mesh(rough(new SphereGeometry(1.05, 40, 28), 0.3, i + 1), greens[i % 3]!);
      crown.position.y = 2.4;
      crown.scale.set(1, 1.12, 1);
      const small = new Mesh(rough(new SphereGeometry(0.62, 28, 20), 0.28, i + 5), greens[(i + 1) % 3]!);
      small.position.set(i % 2 ? 0.75 : -0.75, 1.95, 0.25);
      for (const part of [stem, crown, small]) {
        part.castShadow = true;
        part.receiveShadow = true;
      }
      tree.add(stem, crown, small);
      tree.position.set(x, groundHeight(x, z) - 0.08, z);
      tree.rotation.y = i * 1.7;
      tree.scale.setScalar(size);
      this.crowns.push(crown);
      scene.add(tree);
    });
  }

  private addClouds(scene: Scene): void {
    const white = new MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#ffe9c9', emissiveIntensity: 0.28, fog: false });
    const ball = new SphereGeometry(1, 20, 14);
    for (let i = 0; i < 6; i++) {
      const cloud = new Group();
      for (const [x, y, s] of [[0, 0, 1.3], [1.35, -0.2, 0.95], [-1.4, -0.22, 1], [0.6, 0.55, 0.85], [2.2, -0.42, 0.55]] as const) {
        const puff = new Mesh(ball, white);
        puff.position.set(x, y, 0);
        puff.scale.set(s, s * 0.78, s * 0.7);
        cloud.add(puff);
      }
      cloud.position.set(-30 + i * 11.5, 10.5 + (i % 3) * 2.6, -34 - (i % 2) * 8);
      cloud.scale.setScalar(1 + (i % 3) * 0.35);
      this.clouds.push(cloud);
      scene.add(cloud);
    }
  }

  private addGrass(scene: Scene): InstancedMesh {
    const random = seeded(11);
    const blade = new PlaneGeometry(0.07, 0.34, 1, 3).translate(0, 0.17, 0);
    const shape = blade.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < shape.count; i++) {
      const up = shape.getY(i) / 0.34;
      shape.setX(i, shape.getX(i) * (1 - up * 0.9));
      shape.setZ(i, up * up * 0.1);
    }
    // Normals that point up make each blade take the light of the ground, so the meadow looks soft and even.
    const normal = blade.getAttribute('normal') as BufferAttribute;
    for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);
    const count = 6500;
    const grass = new InstancedMesh(blade, new MeshStandardMaterial({ roughness: 1 }), count);
    const dummy = new Object3D();
    const colour = new Color();
    for (let i = 0; i < count; i++) {
      let [x, z] = [0, 0];
      do {
        x = (random() - 0.5) * 26;
        z = 3.2 - random() * 17;
      } while (Math.hypot(x * 0.62, z * 1.05 - 0.2) < 2.15);
      const flower = random() < 0.05;
      const size = z > 1.5 ? 0.7 : 1;
      dummy.position.set(x, groundHeight(x, z) - 0.02, z);
      dummy.rotation.set((random() - 0.5) * 0.3, (random() - 0.5) * 1.8, (random() - 0.5) * 0.5);
      dummy.scale.set(flower ? 1.5 : 1, flower ? 0.62 : 0.5 + random() * 0.6, 1);
      dummy.scale.multiplyScalar(size);
      dummy.updateMatrix();
      grass.setMatrixAt(i, dummy.matrix);
      if (flower) colour.set(random() < 0.5 ? '#fff3d9' : '#ff9a76');
      else colour.set('#7dbb55').lerp(new Color('#c4dc6a'), random());
      grass.setColorAt(i, colour);
    }
    grass.receiveShadow = true;
    scene.add(grass);
    return grass;
  }
}
