import {
  AdditiveBlending,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  RingGeometry,
  SphereGeometry,
  Vector3,
} from 'three';

interface Particle {
  position: Vector3;
  velocity: Vector3;
  gravity: number;
  drag: number;
  size: number;
  spin: number;
  life: number;
  age: number;
}

/** A fixed pool of small things that fly around. No allocation while playing. */
class Pool {
  private readonly mesh: InstancedMesh;
  private readonly particles: Particle[];
  private readonly dummy = new Object3D();
  private next = 0;

  constructor(parent: Group, geometry: OctahedronGeometry | SphereGeometry, material: MeshStandardMaterial, count: number) {
    this.mesh = new InstancedMesh(geometry, material, count);
    this.mesh.frustumCulled = false;
    this.particles = Array.from({ length: count }, () => ({
      position: new Vector3(),
      velocity: new Vector3(),
      gravity: 0,
      drag: 0,
      size: 0,
      spin: 0,
      life: 1,
      age: 1,
    }));
    const white = new Color('#ffffff');
    for (let i = 0; i < count; i++) this.mesh.setColorAt(i, white);
    parent.add(this.mesh);
    this.update(0);
  }

  emit(particle: Omit<Particle, 'age'>, colour: Color): void {
    const i = this.next;
    this.next = (this.next + 1) % this.particles.length;
    Object.assign(this.particles[i]!, particle, { age: 0 });
    this.mesh.setColorAt(i, colour);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    this.particles.forEach((p, i) => {
      p.age += dt;
      const left = Math.max(0, 1 - p.age / p.life);
      p.velocity.y -= p.gravity * dt;
      p.velocity.multiplyScalar(Math.exp(-p.drag * dt));
      p.position.addScaledVector(p.velocity, dt);
      this.dummy.position.copy(p.position);
      this.dummy.rotation.set(p.age * p.spin, p.age * p.spin * 1.3, 0);
      // Pops up fast, then shrinks away.
      this.dummy.scale.setScalar(p.size * Math.min(1, p.age * 14) * left ** 0.6);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const CONFETTI = ['#ffbe3d', '#f4633f', '#fff3d9', '#8fd3e0', '#2c8f6b'].map((c) => new Color(c));
const DUST = new Color('#fff0cf');
const random = (low: number, high: number) => low + Math.random() * (high - low);

/** Dust, confetti, shock rings and hand trails. */
export class Effects {
  readonly group = new Group();
  private readonly confetti: Pool;
  private readonly dust: Pool;
  private readonly rings: { mesh: Mesh<RingGeometry, MeshBasicMaterial>; age: number; towardsCamera: boolean }[] = [];

  constructor(private readonly calm: boolean) {
    this.confetti = new Pool(
      this.group,
      new OctahedronGeometry(0.1),
      new MeshStandardMaterial({ roughness: 0.5, emissive: '#ffffff', emissiveIntensity: 0.12 }),
      140,
    );
    this.dust = new Pool(this.group, new SphereGeometry(0.12, 12, 9), new MeshStandardMaterial({ roughness: 1 }), 60);
    for (let i = 0; i < 4; i++) {
      const material = new MeshBasicMaterial({
        color: '#fff0c0',
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        side: DoubleSide,
        depthWrite: false,
      });
      const mesh = new Mesh(new RingGeometry(0.82, 1, 56), material);
      this.group.add(mesh);
      this.rings.push({ mesh, age: 9, towardsCamera: false });
    }
  }

  burst(at: Vector3, count: number, direction = new Vector3(0, 1, 0)): void {
    for (let i = 0; i < (this.calm ? count / 3 : count); i++) {
      this.confetti.emit(
        {
          position: at.clone(),
          velocity: direction
            .clone()
            .multiplyScalar(random(1.5, 4.5))
            .add(new Vector3(random(-2, 2), random(-0.5, 2.4), random(-1, 1.6))),
          gravity: 6.5,
          drag: 1.2,
          size: random(0.6, 1.4),
          spin: random(-9, 9),
          life: random(0.7, 1.3),
        },
        CONFETTI[i % CONFETTI.length]!,
      );
    }
  }

  puff(x: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      this.dust.emit(
        {
          position: new Vector3(x + Math.cos(angle) * 0.25, 0.08, Math.sin(angle) * 0.2),
          velocity: new Vector3(Math.cos(angle) * random(1.2, 2.2), random(0.2, 0.7), Math.sin(angle) * random(0.8, 1.6)),
          gravity: -0.3,
          drag: 4,
          size: random(0.6, 1.3),
          spin: 0,
          life: random(0.4, 0.7),
        },
        DUST,
      );
    }
  }

  ring(at: Vector3, towardsCamera: boolean): void {
    const ring = this.rings.reduce((a, b) => (a.age > b.age ? a : b));
    ring.age = 0;
    ring.towardsCamera = towardsCamera;
    ring.mesh.position.copy(at);
    ring.mesh.rotation.x = towardsCamera ? 0 : -Math.PI / 2;
  }

  /** A thin trail behind a fast hand. */
  trail(at: Vector3): void {
    this.confetti.emit(
      { position: at.clone(), velocity: new Vector3(), gravity: 0, drag: 0, size: 1.1, spin: 6, life: 0.35 },
      CONFETTI[0]!,
    );
  }

  update(dt: number): void {
    this.confetti.update(dt);
    this.dust.update(dt);
    for (const ring of this.rings) {
      ring.age += dt;
      const k = Math.min(1, ring.age / 0.6);
      ring.mesh.visible = k < 1;
      ring.mesh.scale.setScalar(0.4 + 2.4 * (1 - (1 - k) ** 3));
      if (ring.towardsCamera) ring.mesh.position.z += dt * 5;
      ring.mesh.material.opacity = 0.8 * (1 - k) ** 1.5;
    }
  }
}
