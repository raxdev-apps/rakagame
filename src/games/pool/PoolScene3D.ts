import { rxOn } from '../../engine/rxShop';
import * as THREE from 'three';
import {
  createContactShadowTexture,
  createFeltTexture,
  createPoolBallTexture,
  createStudioRenderer,
  createWalnutTexture,
  isSoftwareGl,
  scheduleNextFrame,
  StudioContext,
} from '../../engine/threeUtils';
import {
  BallGroup,
  getPoolParams,
  PoolBall,
  PoolStyle,
  rayCastAim,
  remainingInGroup,
  TABLE_L,
  TABLE_W,
  typeOfBall,
} from './poolLogic';

export type PoolCamMode = 'salon' | 'overhead';

export interface PoolSceneCallbacks {
  onAimChange: (angle: number) => void;
  onCueBallMoved: (x: number, y: number) => void;
}

const SCALE = 0.04; // 254 -> 10.16 world units, 127 -> 5.08 world units
const HALF_L = (TABLE_L * SCALE) / 2;
const HALF_W = (TABLE_W * SCALE) / 2;

export class PoolScene3D {
  private studio: StudioContext;
  private camera: THREE.PerspectiveCamera;
  private tableGroup: THREE.Group;
  private ballsGroup: THREE.Group;
  private strikerGroup: THREE.Group;
  private aimGroup: THREE.Group;

  private ballMeshes = new Map<number, { mesh: THREE.Mesh; shadow: THREE.Mesh; prevX: number; prevY: number }>();
  private aimLine: THREE.Line;
  private ghostRing: THREE.Mesh;
  private objLine: THREE.Line;
  private deflLine: THREE.Line;
  private bihRing: THREE.Mesh;

  private style: PoolStyle = 'cue';
  private camMode: PoolCamMode = 'salon';
  private ballsRef: PoolBall[] = [];
  private aimAngle = 0;
  private aimPower = 0;
  private phase: 'aim' | 'roll' | 'done' = 'aim';
  private ballInHand = false;
  private activeGroup: BallGroup = null;
  private isAiTurn = false;
  private strikeAnim = 0;

  private camPos = new THREE.Vector3(0, 7.6, 6.2);
  private camLook = new THREE.Vector3(0, 0, 0);

  private raycaster = new THREE.Raycaster();
  private tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private dragMode: 'none' | 'aim' | 'place' = 'none';

  private callbacks: PoolSceneCallbacks;
  private container: HTMLElement;
  private resizeObs: ResizeObserver;
  private active = true;
  private rafId = 0;
  private lastTs = performance.now();

  constructor(container: HTMLElement, style: PoolStyle, callbacks: PoolSceneCallbacks) {
    this.container = container;
    this.style = style;
    this.callbacks = callbacks;

    this.studio = createStudioRenderer(container, style === 'foot' ? 0x101d15 : 0x160f0a, 0.025);
    const { scene, renderer } = this.studio;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 80);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // Warm Golden Salon / Sunlit Pitch Lighting
    const hemi = new THREE.HemisphereLight(style === 'foot' ? 0xfff2d6 : 0xffe8c2, 0x1f140d, 0.82);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffe7c2, 2.3);
    key.position.set(2.5, 11, 3.8);
    if (!isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.left = -7;
      key.shadow.camera.right = 7;
      key.shadow.camera.top = 5;
      key.shadow.camera.bottom = -5;
      key.shadow.bias = -0.0006;
    }
    scene.add(key);

    const lamp1 = new THREE.PointLight(0xffd796, 1.8, 16);
    lamp1.position.set(-2.5, 4.6, 0);
    scene.add(lamp1);

    const lamp2 = new THREE.PointLight(0xffd796, 1.8, 16);
    lamp2.position.set(2.5, 4.6, 0);
    scene.add(lamp2);

    this.tableGroup = new THREE.Group();
    this.ballsGroup = new THREE.Group();
    this.strikerGroup = new THREE.Group();
    this.aimGroup = new THREE.Group();
    scene.add(this.tableGroup, this.ballsGroup, this.strikerGroup, this.aimGroup);

    // Build Aim Helpers
    const makeLine = (hex: number, opacity: number) => {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      const mat = new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity });
      return new THREE.Line(geo, mat);
    };
    this.aimLine = makeLine(0xfbf3e0, 0.88);
    this.objLine = makeLine(0x3ce39e, 0.95);
    this.deflLine = makeLine(0xfbf3e0, 0.42);
    this.aimGroup.add(this.aimLine, this.objLine, this.deflLine);

    const brWorld = getPoolParams(style).br * SCALE;
    this.ghostRing = new THREE.Mesh(
      new THREE.RingGeometry(brWorld * 0.82, brWorld * 1.05, 32),
      new THREE.MeshBasicMaterial({ color: 0xfbf3e0, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    this.ghostRing.rotation.x = -Math.PI / 2;
    this.ghostRing.position.y = 0.015;
    this.aimGroup.add(this.ghostRing);

    this.bihRing = new THREE.Mesh(
      new THREE.RingGeometry(brWorld * 1.45, brWorld * 1.72, 32),
      new THREE.MeshBasicMaterial({ color: 0xf5c860, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    this.bihRing.rotation.x = -Math.PI / 2;
    this.bihRing.position.y = 0.02;
    this.bihRing.visible = false;
    this.aimGroup.add(this.bihRing);

    this.buildTable();
    this.buildStriker();

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);

    this.resizeObs = new ResizeObserver(() => this.handleResize());
    this.resizeObs.observe(container);
    this.handleResize();

    this.lastTs = performance.now();
    this.tick();
  }

  private toWorld(x: number, y: number): [number, number] {
    return [x * SCALE - HALF_L, y * SCALE - HALF_W];
  }

  private fromWorld(wx: number, wz: number): [number, number] {
    return [(wx + HALF_L) / SCALE, (wz + HALF_W) / SCALE];
  }

  private buildTable(): void {
    while (this.tableGroup.children.length > 0) {
      this.tableGroup.remove(this.tableGroup.children[0]);
    }
    const { renderer } = this.studio;
    const foot = this.style === 'foot';
    const params = getPoolParams(this.style);
    const pr = params.pr * SCALE;
    const railW = foot ? 0.42 : 0.56;
    const railH = foot ? 0.3 : 0.34;

    // Floor beneath the table
    const floorMat = new THREE.MeshStandardMaterial({
      color: foot ? 0x16291b : 0x1f140d,
      roughness: 0.85,
      metalness: 0.04,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.35;
    floor.receiveShadow = !isSoftwareGl;
    this.tableGroup.add(floor);

    // Table pedestal / mahogany apron & legs
    const blue = !foot && rxOn('modra_miza'); // samo videz
    const walnutTex = createWalnutTexture(renderer, 0);
    const railMat = foot
      ? new THREE.MeshStandardMaterial({ color: 0x1b3c70, roughness: 0.38, metalness: 0.16 })
      : new THREE.MeshStandardMaterial({ map: walnutTex, roughness: 0.3, metalness: 0.08 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xe6bb60, roughness: 0.25, metalness: 0.88 });
    const cushionMat = new THREE.MeshStandardMaterial({
      color: foot ? 0xedf2ef : blue ? 0x123f7d : 0x0d5c3f,
      roughness: 0.72,
      metalness: 0.02,
    });

    const underBox = new THREE.Mesh(
      new THREE.BoxGeometry(HALF_L * 2 + railW * 1.4, 0.72, HALF_W * 2 + railW * 1.4),
      railMat
    );
    underBox.position.y = -0.4;
    underBox.castShadow = !isSoftwareGl;
    this.tableGroup.add(underBox);

    // 4 sculpted legs
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.18, 1.85, 16), railMat);
        leg.position.set(sx * (HALF_L - 0.55), -1.45, sz * (HALF_W - 0.45));
        this.tableGroup.add(leg);
        const footCap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.14, 16), brassMat);
        footCap.position.set(sx * (HALF_L - 0.55), -2.28, sz * (HALF_W - 0.45));
        this.tableGroup.add(footCap);
      }
    }

    // Playing Surface Cloth / Turf
    const feltTex = createFeltTexture(renderer, foot ? 'turf' : blue ? 'royal' : 'emerald');
    feltTex.repeat.set(foot ? 2 : 1, 1);
    const surface = new THREE.Mesh(
      new THREE.PlaneGeometry(HALF_L * 2, HALF_W * 2),
      new THREE.MeshStandardMaterial({ map: feltTex, roughness: 0.86, metalness: 0.02 })
    );
    surface.rotation.x = -Math.PI / 2;
    surface.receiveShadow = !isSoftwareGl;
    this.tableGroup.add(surface);

    // Markings on baize / turf
    const lineMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: foot ? 0.65 : 0.18,
    });
    if (foot) {
      const midLine = new THREE.Mesh(new THREE.PlaneGeometry(0.05, HALF_W * 2), lineMat);
      midLine.rotation.x = -Math.PI / 2;
      midLine.position.y = 0.005;
      this.tableGroup.add(midLine);

      const centerRing = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.67, 48), lineMat);
      centerRing.rotation.x = -Math.PI / 2;
      centerRing.position.y = 0.005;
      this.tableGroup.add(centerRing);
    } else {
      const baulk = new THREE.Mesh(new THREE.PlaneGeometry(0.025, HALF_W * 2), lineMat);
      baulk.rotation.x = -Math.PI / 2;
      baulk.position.set(-HALF_L * 0.5, 0.005, 0);
      this.tableGroup.add(baulk);

      const spot = new THREE.Mesh(new THREE.CircleGeometry(0.04, 16), lineMat);
      spot.rotation.x = -Math.PI / 2;
      spot.position.set(HALF_L * 0.44, 0.005, 0);
      this.tableGroup.add(spot);
    }

    // 4 Outer Rails + Inner Cushions
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(HALF_L * 2 + railW * 2, railH, railW), railMat);
    topRail.position.set(0, railH * 0.4, -HALF_W - railW / 2);
    const botRail = topRail.clone();
    botRail.position.z = HALF_W + railW / 2;

    const leftRail = new THREE.Mesh(new THREE.BoxGeometry(railW, railH, HALF_W * 2), railMat);
    leftRail.position.set(-HALF_L - railW / 2, railH * 0.4, 0);
    const rightRail = leftRail.clone();
    rightRail.position.x = HALF_L + railW / 2;
    this.tableGroup.add(topRail, botRail, leftRail, rightRail);

    // 6 Cushion strips between pockets
    const cushThick = 0.14;
    const segLen = HALF_L - pr * 2.1;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.22, cushThick), cushionMat);
        c.position.set(sx * (HALF_L / 2 + pr * 0.08), 0.11, sz * (HALF_W + cushThick * 0.25));
        this.tableGroup.add(c);
      }
    }
    const endSegLen = HALF_W * 2 - pr * 2.4;
    for (const sx of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(cushThick, 0.22, endSegLen), cushionMat);
      c.position.set(sx * (HALF_L + cushThick * 0.25), 0.11, 0);
      this.tableGroup.add(c);
    }

    // Brass Corner Castings & Diamond Sights
    const diamondMat = new THREE.MeshStandardMaterial({
      color: foot ? 0xffffff : 0xf4d898,
      roughness: 0.3,
      metalness: 0.7,
    });
    for (let i = 1; i < 8; i++) {
      if (i === 4) continue;
      const dx = (i / 8) * HALF_L * 2 - HALF_L;
      for (const sz of [-1, 1]) {
        const d = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), diamondMat);
        d.scale.set(1.2, 0.25, 0.8);
        d.position.set(dx, railH * 0.9, sz * (HALF_W + railW * 0.5));
        this.tableGroup.add(d);
      }
    }
    for (let i = 1; i < 4; i++) {
      const dz = (i / 4) * HALF_W * 2 - HALF_W;
      for (const sx of [-1, 1]) {
        const d = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), diamondMat);
        d.scale.set(0.8, 0.25, 1.2);
        d.position.set(sx * (HALF_L + railW * 0.5), railH * 0.9, dz);
        this.tableGroup.add(d);
      }
    }

    // 6 Recessed Pockets + Metallic Rings
    const holeMat = new THREE.MeshBasicMaterial({ color: 0x050404 });
    const pocketRimMat = foot
      ? new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.2 })
      : brassMat;
    for (const [px, py] of params.pockets) {
      const [wx, wz] = this.toWorld(px, py);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(pr * 1.06, 28), holeMat);
      hole.rotation.x = -Math.PI / 2;
      hole.position.set(wx, 0.012, wz);
      this.tableGroup.add(hole);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(pr * 1.12, 0.045, 10, 28), pocketRimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(wx, 0.04, wz);
      this.tableGroup.add(rim);
    }
  }

  private buildStriker(): void {
    while (this.strikerGroup.children.length > 0) {
      this.strikerGroup.remove(this.strikerGroup.children[0]);
    }
    const foot = this.style === 'foot';
    if (!foot) {
      // Composite 5-part Maple & Ebony Billiard Cue pointing along +X (tip near origin, butt at -X)
      const tipMat = new THREE.MeshStandardMaterial({ color: 0x3b86d6, roughness: 0.85 });
      const ferruleMat = new THREE.MeshStandardMaterial({ color: 0xf7f0e2, roughness: 0.28 });
      const mapleMat = new THREE.MeshStandardMaterial({ color: 0xe6c490, roughness: 0.32 });
      const ebonyMat = new THREE.MeshStandardMaterial({ color: 0x26150c, roughness: 0.25 });
      const brassMat = new THREE.MeshStandardMaterial({ color: 0xe4b856, roughness: 0.22, metalness: 0.9 });

      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.05, 12), tipMat);
      tip.rotation.z = Math.PI / 2;
      tip.position.x = -0.04;

      const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.14, 12), ferruleMat);
      ferrule.rotation.z = Math.PI / 2;
      ferrule.position.x = -0.135;

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.056, 2.2, 14), mapleMat);
      shaft.rotation.z = Math.PI / 2;
      shaft.position.x = -1.3;

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.06, 0.1, 14), brassMat);
      collar.rotation.z = Math.PI / 2;
      collar.position.x = -2.42;

      const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.082, 1.8, 16), ebonyMat);
      butt.rotation.z = Math.PI / 2;
      butt.position.x = -3.37;

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.12, 16), brassMat);
      cap.rotation.z = Math.PI / 2;
      cap.position.x = -4.32;

      this.strikerGroup.add(tip, ferrule, shaft, collar, butt, cap);
      this.strikerGroup.rotation.z = -0.075; // realistic slight cue elevation
    } else {
      // Composite 3D Football Boot striker
      const upperMat = new THREE.MeshStandardMaterial({ color: 0xe84b5c, roughness: 0.35, metalness: 0.12 });
      const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfaf3e6, roughness: 0.4 });
      const soleMat = new THREE.MeshStandardMaterial({ color: 0x1b1a1e, roughness: 0.65 });
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xe6bb60, roughness: 0.25, metalness: 0.85 });

      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.1, 0.34), soleMat);
      sole.position.set(-0.46, 0.05, 0);

      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.24, 0.3), upperMat);
      upper.position.set(-0.46, 0.19, 0);

      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), upperMat);
      toe.scale.set(1.3, 0.78, 0.94);
      toe.position.set(-0.08, 0.16, 0);

      const ankle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.34, 14), upperMat);
      ankle.position.set(-0.72, 0.38, 0);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.07, 0.32), stripeMat);
      stripe.position.set(-0.42, 0.21, 0);

      const stud1 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.07, 8), goldMat);
      stud1.position.set(-0.22, 0.0, 0.1);
      const stud2 = stud1.clone();
      stud2.position.z = -0.1;

      this.strikerGroup.add(sole, upper, toe, ankle, stripe, stud1, stud2);
    }
  }

  public setStyle(style: PoolStyle): void {
    if (this.style === style) return;
    this.style = style;
    this.studio.scene.background = new THREE.Color(style === 'foot' ? 0x101d15 : 0x160f0a);
    this.buildTable();
    this.buildStriker();
    // Rebuild ball meshes with updated radius & football/billiard textures
    this.ballMeshes.forEach(({ mesh, shadow }) => {
      this.ballsGroup.remove(mesh, shadow);
      mesh.geometry.dispose();
    });
    this.ballMeshes.clear();
    const brWorld = getPoolParams(style).br * SCALE;
    this.ghostRing.geometry.dispose();
    this.ghostRing.geometry = new THREE.RingGeometry(brWorld * 0.82, brWorld * 1.05, 32);
    this.bihRing.geometry.dispose();
    this.bihRing.geometry = new THREE.RingGeometry(brWorld * 1.45, brWorld * 1.72, 32);
  }

  public setCameraMode(mode: PoolCamMode): void {
    this.camMode = mode;
  }

  public triggerStrikeAnim(): void {
    this.strikeAnim = 1;
  }

  public syncState(state: {
    balls: PoolBall[];
    aim: number;
    power: number;
    phase: 'aim' | 'roll' | 'done';
    ballInHand: boolean;
    activeGroup: BallGroup;
    isAiTurn: boolean;
  }): void {
    this.ballsRef = state.balls;
    this.aimAngle = state.aim;
    this.aimPower = state.power;
    this.phase = state.phase;
    this.ballInHand = state.ballInHand;
    this.activeGroup = state.activeGroup;
    this.isAiTurn = state.isAiTurn;

    const brWorld = getPoolParams(this.style).br * SCALE;
    const shadowTex = createContactShadowTexture();

    for (const b of state.balls) {
      let entry = this.ballMeshes.get(b.n);
      if (!entry) {
        const tex = createPoolBallTexture(this.studio.renderer, b.n, this.style === 'foot');
        const mat = new THREE.MeshPhysicalMaterial({
          map: tex,
          roughness: this.style === 'foot' ? 0.38 : 0.12,
          metalness: 0.02,
          clearcoat: this.style === 'foot' ? 0.2 : 1.0,
          clearcoatRoughness: 0.08,
        });
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(brWorld, 24, 18), mat);
        mesh.castShadow = !isSoftwareGl;
        mesh.receiveShadow = !isSoftwareGl;
        const shadow = new THREE.Mesh(
          new THREE.PlaneGeometry(brWorld * 2.6, brWorld * 2.6),
          new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.65, depthWrite: false })
        );
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.y = 0.008;
        this.ballsGroup.add(mesh, shadow);
        entry = { mesh, shadow, prevX: b.x, prevY: b.y };
        this.ballMeshes.set(b.n, entry);
      }

      if (b.in) {
        const u = b.sink;
        const x = b.x + (b.px - b.x) * u;
        const y = b.y + (b.py - b.y) * u;
        const [wx, wz] = this.toWorld(x, y);
        entry.mesh.visible = u < 0.98;
        entry.shadow.visible = false;
        entry.mesh.position.set(wx, brWorld * (1 - u * 2.2), wz);
        entry.mesh.scale.setScalar(Math.max(0.1, 1 - u * 0.45));
      } else {
        const [wx, wz] = this.toWorld(b.x, b.y);
        entry.mesh.visible = true;
        entry.shadow.visible = true;
        entry.mesh.scale.setScalar(1);
        entry.mesh.position.set(wx, brWorld, wz);
        entry.shadow.position.set(wx, 0.008, wz);

        // Realistic 3D quaternion rolling based on displacement
        const dx = (b.x - entry.prevX) * SCALE;
        const dz = (b.y - entry.prevY) * SCALE;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.0002 && dist < 1.2) {
          const axis = new THREE.Vector3(dz / dist, 0, -dx / dist).normalize();
          const q = new THREE.Quaternion().setFromAxisAngle(axis, dist / brWorld);
          entry.mesh.quaternion.premultiply(q);
        }
      }
      entry.prevX = b.x;
      entry.prevY = b.y;
    }

    this.updateAimVisuals();
  }

  private updateAimVisuals(): void {
    const cb = this.ballsRef[0];
    if (!cb || cb.in || this.phase === 'done') {
      this.aimGroup.visible = false;
      this.strikerGroup.visible = false;
      return;
    }

    const params = getPoolParams(this.style);
    const brWorld = params.br * SCALE;
    const [cx, cz] = this.toWorld(cb.x, cb.y);

    // Striker (Cue / Football Boot) placement
    const showStriker = this.phase === 'aim' || this.strikeAnim > 0.01;
    this.strikerGroup.visible = showStriker;
    if (showStriker) {
      const pullDist =
        this.strikeAnim > 0.01
          ? -brWorld * 0.4 * Math.sin(this.strikeAnim * Math.PI)
          : brWorld * 1.45 + this.aimPower * 1.35;
      const sx = cx - Math.cos(this.aimAngle) * pullDist;
      const sz = cz - Math.sin(this.aimAngle) * pullDist;
      this.strikerGroup.position.set(sx, brWorld * 1.05, sz);
      this.strikerGroup.rotation.y = -this.aimAngle;
    }

    if (this.phase !== 'aim') {
      this.aimGroup.visible = false;
      return;
    }

    this.aimGroup.visible = true;
    const rc = rayCastAim(this.ballsRef, this.aimAngle, params.br);
    const dx = Math.cos(this.aimAngle);
    const dy = Math.sin(this.aimAngle);
    const gx = cb.x + dx * rc.t;
    const gy = cb.y + dy * rc.t;
    const [gwx, gwz] = this.toWorld(gx, gy);

    // Aim ray from cue ball to ghost ball
    this.aimLine.geometry.setFromPoints([
      new THREE.Vector3(cx + dx * brWorld, 0.03, cz + dy * brWorld),
      new THREE.Vector3(gwx, 0.03, gwz),
    ]);
    this.ghostRing.position.set(gwx, 0.02, gwz);

    if (rc.ball) {
      const b = rc.ball;
      const [bwx, bwz] = this.toWorld(b.x, b.y);
      const nx = (b.x - gx) / (2 * params.br);
      const ny = (b.y - gy) / (2 * params.br);
      const cleared = this.activeGroup ? remainingInGroup(this.ballsRef, this.activeGroup) === 0 : false;
      const legal = !this.activeGroup
        ? b.n !== 8
        : typeOfBall(b.n) === this.activeGroup || (cleared && b.n === 8);

      (this.objLine.material as THREE.LineBasicMaterial).color.setHex(legal ? 0x3ce39e : 0xff5a6e);
      this.objLine.visible = true;
      this.objLine.geometry.setFromPoints([
        new THREE.Vector3(bwx, 0.032, bwz),
        new THREE.Vector3(bwx + nx * 1.4, 0.032, bwz + ny * 1.4),
      ]);

      const dot = dx * nx + dy * ny;
      const tx = dx - dot * nx;
      const ty = dy - dot * ny;
      this.deflLine.visible = true;
      this.deflLine.geometry.setFromPoints([
        new THREE.Vector3(gwx, 0.028, gwz),
        new THREE.Vector3(gwx + tx * 0.75, 0.028, gwz + ty * 0.75),
      ]);
    } else {
      this.objLine.visible = false;
      this.deflLine.visible = false;
    }

    this.bihRing.visible = this.ballInHand && !this.isAiTurn;
    if (this.bihRing.visible) {
      this.bihRing.position.set(cx, 0.022, cz);
    }
  }

  private screenToTable(clientX: number, clientY: number): [number, number] | null {
    const rect = this.studio.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const pt = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.tablePlane, pt)) return null;
    return this.fromWorld(pt.x, pt.z);
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'aim' || this.isAiTurn || !this.ballsRef.length) return;
    const hit = this.screenToTable(e.clientX, e.clientY);
    if (!hit) return;
    const [tx, ty] = hit;
    const cb = this.ballsRef[0];
    const br = getPoolParams(this.style).br;

    if (this.ballInHand && Math.hypot(tx - cb.x, ty - cb.y) < br * 4.5) {
      this.dragMode = 'place';
      return;
    }
    this.dragMode = 'aim';
    const angle = Math.atan2(ty - cb.y, tx - cb.x);
    this.callbacks.onAimChange(angle);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.dragMode === 'none' || this.phase !== 'aim' || this.isAiTurn) return;
    const hit = this.screenToTable(e.clientX, e.clientY);
    if (!hit) return;
    const [tx, ty] = hit;
    const cb = this.ballsRef[0];
    const br = getPoolParams(this.style).br;

    if (this.dragMode === 'place') {
      const nx = Math.max(br, Math.min(TABLE_L - br, tx));
      const ny = Math.max(br, Math.min(TABLE_W - br, ty));
      const blocked = this.ballsRef.some((o) => !o.in && o.n !== 0 && Math.hypot(o.x - nx, o.y - ny) < br * 2.08);
      if (!blocked) {
        this.callbacks.onCueBallMoved(nx, ny);
      }
      return;
    }
    const angle = Math.atan2(ty - cb.y, tx - cb.x);
    this.callbacks.onAimChange(angle);
  };

  private onPointerUp = (): void => {
    this.dragMode = 'none';
  };

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.studio.renderer.setSize(w, h, false);
  }

  private tick = (): void => {
    if (!this.active) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTs) / 1000);
    this.lastTs = now;

    if (this.strikeAnim > 0) {
      this.strikeAnim = Math.max(0, this.strikeAnim - dt * 4.2);
      this.updateAimVisuals();
    }

    // Smooth camera framing adapting to viewport aspect & preset
    const aspect = this.camera.aspect || 1.6;
    const portraitMul = aspect < 1.15 ? 1.38 : aspect < 1.45 ? 1.12 : 1;
    const targetPos =
      this.camMode === 'overhead'
        ? new THREE.Vector3(0, 12.6 * portraitMul, 0.05)
        : new THREE.Vector3(0, 7.2 * portraitMul, 6.4 * portraitMul);

    this.camPos.lerp(targetPos, 1 - Math.exp(-dt * 5));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(0, -0.15, 0);

    if (this.bihRing.visible) {
      const pulse = 1 + Math.sin(now * 0.006) * 0.08;
      this.bihRing.scale.setScalar(pulse);
    }

    this.studio.renderer.render(this.studio.scene, this.camera);
    scheduleNextFrame(
      this.studio.renderer,
      this.tick,
      (id) => (this.rafId = id),
      () => this.active
    );
  };

  public dispose(): void {
    this.active = false;
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.rafId);
    this.resizeObs.disconnect();
    const dom = this.studio.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.studio.dispose();
  }
}
