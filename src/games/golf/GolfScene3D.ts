import { rxOn } from '../../engine/rxShop';
import * as THREE from 'three';
import {
  createContactShadowTexture,
  createPoolBallTexture,
  createStudioRenderer,
  isSoftwareGl,
  scheduleNextFrame,
  StudioContext,
} from '../../engine/threeUtils';
import { BuiltHole, carryOf, ClubDef, GolfBall, GolfStyle, terrainOf, WindState } from './golfLogic';

export type GolfCamMode = 'follow' | 'aerial';

export interface GolfSceneCallbacks {
  onShoot: (dir: number, power: number) => void;
  onAimUpdate?: (power: number, distM: number) => void;
}

interface Particle3D {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

// World scale: 1 world unit = 4 meters (keeps 500m holes comfortably inside 125 units)
const WS = 0.25;

export class GolfScene3D {
  private studio: StudioContext;
  private camera: THREE.PerspectiveCamera;
  private courseGroup: THREE.Group;
  private flagCloth: THREE.Mesh | null = null;
  private flagGroup: THREE.Group | null = null;
  private waterMeshes: THREE.Mesh[] = [];
  private treeCanopies: { mesh: THREE.Object3D; ph: number }[] = [];

  private ballMesh: THREE.Mesh;
  private ballShadow: THREE.Mesh;
  private trailLine: THREE.Line;
  private trailPts: THREE.Vector3[] = [];
  private aimArcLine: THREE.Line;
  private landingRing: THREE.Mesh;
  private particles: Particle3D[] = [];

  private hole: BuiltHole | null = null;
  private style: GolfStyle = 'club';
  private club: ClubDef | null = null;
  private ballState: GolfBall | null = null;
  private wind: WindState = { x: 0, y: 0, s: 0, a: 0 };
  private phase: 'aim' | 'fly' | 'wait' = 'aim';
  private camMode: GolfCamMode = 'follow';

  private dragging = false;
  private dragStart = { x: 0, y: 0 };
  private aimDir = 0;
  private aimPow = 0;

  private camPos = new THREE.Vector3(-12, 10, 0);
  private camLook = new THREE.Vector3(20, 0, 0);
  private snapCam = true;

  private callbacks: GolfSceneCallbacks;
  private container: HTMLElement;
  private resizeObs: ResizeObserver;
  private active = true;
  private rafId = 0;
  private lastTs = performance.now();

  constructor(container: HTMLElement, style: GolfStyle, callbacks: GolfSceneCallbacks) {
    this.container = container;
    this.style = style;
    this.callbacks = callbacks;

    // Warm golden-hour sunlit open-air atmosphere
    this.studio = createStudioRenderer(container, 0xe8c496, 0.0042);
    const { scene, renderer } = this.studio;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.2, 420);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // Golden-hour outdoor sky dome & sunlit key
    const skyGeo = new THREE.SphereGeometry(280, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topCol: { value: new THREE.Color(0x5282ad) },
        midCol: { value: new THREE.Color(0xe6b983) },
        botCol: { value: new THREE.Color(0xf6d9ad) },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topCol;
        uniform vec3 midCol;
        uniform vec3 botCol;
        varying vec3 vPos;
        void main() {
          float h = normalize(vPos).y;
          vec3 col = mix(botCol, midCol, smoothstep(-0.05, 0.18, h));
          col = mix(col, topCol, smoothstep(0.15, 0.65, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    scene.add(new THREE.Mesh(skyGeo, skyMat));

    const hemi = new THREE.HemisphereLight(0xfff0d4, 0x3b632d, 0.95);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffe1b0, 2.35);
    sun.position.set(-45, 55, -35);
    if (!isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.left = -80;
      sun.shadow.camera.right = 80;
      sun.shadow.camera.top = 80;
      sun.shadow.camera.bottom = -80;
      sun.shadow.camera.near = 5;
      sun.shadow.camera.far = 220;
      sun.shadow.bias = -0.0008;
    }
    scene.add(sun);

    // Infinite sunlit meadow ground plane
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x386c2d,
      roughness: 0.95,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = !isSoftwareGl;
    scene.add(ground);

    this.courseGroup = new THREE.Group();
    scene.add(this.courseGroup);

    // Ball & Contact Shadow
    this.ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 18, 14),
      new THREE.MeshPhysicalMaterial({ color: 0xfbf9f4, roughness: 0.2, clearcoat: 0.8 })
    );
    this.ballMesh.castShadow = !isSoftwareGl;
    scene.add(this.ballMesh);

    const shadowTex = createContactShadowTexture();
    this.ballShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.65, 0.65),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.65, depthWrite: false })
    );
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.08;
    scene.add(this.ballShadow);

    // Ball Flight Ribbon Trail
    this.trailLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0xffe7a8, transparent: true, opacity: 0.85 })
    );
    scene.add(this.trailLine);

    // Slingshot Aiming Arc & Landing Reticle
    this.aimArcLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0xfff0b8, transparent: true, opacity: 0.92 })
    );
    this.aimArcLine.visible = false;
    scene.add(this.aimArcLine);

    this.landingRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.85, 32),
      new THREE.MeshBasicMaterial({ color: 0xffe494, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    this.landingRing.rotation.x = -Math.PI / 2;
    this.landingRing.visible = false;
    scene.add(this.landingRing);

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

  private createStripeTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? '#59ad42' : '#4a9836';
      ctx.fillRect(i * 32, 0, 32, 256);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 8);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public loadHole(H: BuiltHole, style: GolfStyle, wind: WindState): void {
    this.hole = H;
    this.style = style;
    this.wind = wind;
    this.snapCam = true;
    this.trailPts = [];

    // Rebuild ball mesh appearance (golf ball vs football)
    const rVis = style === 'foot' ? 0.34 : 0.22;
    this.ballMesh.geometry.dispose();
    this.ballMesh.geometry = new THREE.SphereGeometry(rVis, 20, 14);
    const oldMat = this.ballMesh.material as THREE.MeshPhysicalMaterial;
    if (style === 'foot') {
      oldMat.map = createPoolBallTexture(this.studio.renderer, 0, true);
      oldMat.color.setHex(0xffffff);
    } else {
      oldMat.map = null;
      oldMat.color.setHex(rxOn('zlata_zogica') ? 0xf5c33b : 0xfbf9f2);
    }
    oldMat.needsUpdate = true;

    // Clear previous course meshes
    while (this.courseGroup.children.length > 0) {
      this.courseGroup.remove(this.courseGroup.children[0]);
    }
    this.waterMeshes = [];
    this.treeCanopies = [];

    const stripeTex = this.createStripeTexture();
    const fairMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.92 });
    const teeMat = new THREE.MeshStandardMaterial({ color: 0x62ba4a, roughness: 0.88 });
    const fringeMat = new THREE.MeshStandardMaterial({ color: 0x5bb243, roughness: 0.88 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x76cc56, roughness: 0.8 });
    const sandLipMat = new THREE.MeshStandardMaterial({ color: 0xc29e5e, roughness: 0.96 });
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xe8d097, roughness: 0.95 });
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x2b86b8,
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
    });

    // 1. Fairway segments + rounded joints
    const pts = H.fair.pts;
    const fw = H.fair.w * WS;
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i];
      const disc = new THREE.Mesh(new THREE.CircleGeometry(fw, 24), fairMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(x * WS, 0.01, y * WS);
      disc.receiveShadow = !isSoftwareGl;
      this.courseGroup.add(disc);

      if (i < pts.length - 1) {
        const [x2, y2] = pts[i + 1];
        const dx = (x2 - x) * WS;
        const dz = (y2 - y) * WS;
        const len = Math.hypot(dx, dz);
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(len, fw * 2), fairMat);
        strip.rotation.x = -Math.PI / 2;
        strip.rotation.z = -Math.atan2(dz, dx);
        strip.position.set(((x + x2) * WS) / 2, 0.01, ((y + y2) * WS) / 2);
        strip.receiveShadow = !isSoftwareGl;
        this.courseGroup.add(strip);
      }
    }

    // 2. Tee box + gold tee markers
    const teeBox = new THREE.Mesh(new THREE.BoxGeometry(18 * H.cs * WS, 0.06, 12 * H.cs * WS), teeMat);
    teeBox.position.set(H.tee[0] * WS, 0.01, H.tee[1] * WS);
    teeBox.receiveShadow = !isSoftwareGl;
    this.courseGroup.add(teeBox);

    const markerMat = new THREE.MeshStandardMaterial({ color: 0xf7dca0, roughness: 0.3, metalness: 0.65 });
    for (const sy of [-4, 4]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.22 * H.cs, 12, 10), markerMat);
      m.position.set((H.tee[0] - 4 * H.cs) * WS, 0.18, (H.tee[1] + sy * H.cs) * WS);
      this.courseGroup.add(m);
    }

    // 3. Water hazards (including island-green ring)
    for (const w of H.water) {
      const [wx, wy, rx, ry, kind] = w;
      let geo: THREE.BufferGeometry;
      if (kind === 'ring') {
        const shape = new THREE.Shape();
        shape.absellipse(0, 0, rx * WS, ry * WS, 0, Math.PI * 2, false, 0);
        const holePath = new THREE.Path();
        const ir = (H.gR + 2 * H.cs) * WS;
        holePath.absellipse(0, 0, ir, ir, 0, Math.PI * 2, true, 0);
        shape.holes.push(holePath);
        geo = new THREE.ShapeGeometry(shape, 36);
      } else {
        const shape = new THREE.Shape();
        shape.absellipse(0, 0, rx * WS, ry * WS, 0, Math.PI * 2, false, 0);
        geo = new THREE.ShapeGeometry(shape, 32);
      }
      const wm = new THREE.Mesh(geo, waterMat);
      wm.rotation.x = -Math.PI / 2;
      wm.position.set(wx * WS, 0.025, wy * WS);
      this.courseGroup.add(wm);
      this.waterMeshes.push(wm);
    }

    // 4. Sculpted Golden Sand Bunkers
    for (const s of H.sand) {
      const [sx, sy, rx, ry] = s;
      const lipShape = new THREE.Shape();
      lipShape.absellipse(0, 0, (rx + 0.9 * H.cs) * WS, (ry + 0.9 * H.cs) * WS, 0, Math.PI * 2, false, 0);
      const lip = new THREE.Mesh(new THREE.ShapeGeometry(lipShape, 24), sandLipMat);
      lip.rotation.x = -Math.PI / 2;
      lip.position.set(sx * WS, 0.022, sy * WS);

      const sandShape = new THREE.Shape();
      sandShape.absellipse(0, 0, rx * WS, ry * WS, 0, Math.PI * 2, false, 0);
      const sand = new THREE.Mesh(new THREE.ShapeGeometry(sandShape, 24), sandMat);
      sand.rotation.x = -Math.PI / 2;
      sand.position.set(sx * WS, 0.032, sy * WS);
      sand.receiveShadow = !isSoftwareGl;
      this.courseGroup.add(lip, sand);
    }

    // 5. Green + Fringe + Cup + 3D Flagstick
    const fringe = new THREE.Mesh(new THREE.CircleGeometry((H.gR + 3 * H.cs) * WS, 40), fringeMat);
    fringe.rotation.x = -Math.PI / 2;
    fringe.position.set(H.gC[0] * WS, 0.03, H.gC[1] * WS);
    fringe.receiveShadow = !isSoftwareGl;
    this.courseGroup.add(fringe);

    const green = new THREE.Mesh(new THREE.CircleGeometry(H.gR * WS, 40), greenMat);
    green.rotation.x = -Math.PI / 2;
    green.position.set(H.gC[0] * WS, 0.042, H.gC[1] * WS);
    green.receiveShadow = !isSoftwareGl;
    this.courseGroup.add(green);

    // Subtle slope direction markers on green
    const slopeMag = Math.hypot(H.slope[0], H.slope[1]);
    if (slopeMag > 0.08) {
      const sAngle = Math.atan2(H.slope[1], H.slope[0]);
      const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25 });
      for (let ix = -1; ix <= 1; ix++) {
        for (let iy = -1; iy <= 1; iy++) {
          if (ix === 0 && iy === 0) continue;
          const cone = new THREE.Mesh(new THREE.ConeGeometry(0.28 * H.cs, 0.7 * H.cs, 3), arrowMat);
          cone.rotation.z = -Math.PI / 2;
          cone.rotation.y = -sAngle;
          cone.position.set(
            (H.gC[0] + ix * H.gR * 0.48) * WS,
            0.055,
            (H.gC[1] + iy * H.gR * 0.48) * WS
          );
          this.courseGroup.add(cone);
        }
      }
    }

    // Cup hole + white collar
    const cupRVis = Math.max(0.28, H.cupR * WS);
    const cupMesh = new THREE.Mesh(
      new THREE.CircleGeometry(cupRVis, 24),
      new THREE.MeshBasicMaterial({ color: 0x0a0b09 })
    );
    cupMesh.rotation.x = -Math.PI / 2;
    cupMesh.position.set(H.cup[0] * WS, 0.052, H.cup[1] * WS);
    this.courseGroup.add(cupMesh);

    const cupRim = new THREE.Mesh(
      new THREE.RingGeometry(cupRVis, cupRVis + 0.09, 24),
      new THREE.MeshBasicMaterial({ color: 0xfbf9f4 })
    );
    cupRim.rotation.x = -Math.PI / 2;
    cupRim.position.set(H.cup[0] * WS, 0.054, H.cup[1] * WS);
    this.courseGroup.add(cupRim);

    // 3D Flagstick & Wind-Fluttering Pennant
    const flagGroup = new THREE.Group();
    flagGroup.position.set(H.cup[0] * WS, 0.05, H.cup[1] * WS);
    const poleH = style === 'foot' ? 3.2 : 4.6;
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.055, poleH, 10),
      new THREE.MeshStandardMaterial({ color: 0xf7f1e1, roughness: 0.3, metalness: 0.25 })
    );
    pole.position.y = poleH / 2;
    pole.castShadow = !isSoftwareGl;
    flagGroup.add(pole);

    const finial = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xe8b95b, roughness: 0.25, metalness: 0.85 })
    );
    finial.position.y = poleH;
    flagGroup.add(finial);

    const flagShape = new THREE.Shape();
    flagShape.moveTo(0, 0);
    flagShape.lineTo(1.45, -0.35);
    flagShape.lineTo(0, -0.82);
    flagShape.closePath();
    const flagCloth = new THREE.Mesh(
      new THREE.ShapeGeometry(flagShape),
      new THREE.MeshStandardMaterial({
        color: style === 'foot' ? 0xf59e42 : 0xd93848,
        roughness: 0.55,
        side: THREE.DoubleSide,
      })
    );
    flagCloth.position.y = poleH - 0.1;
    flagCloth.rotation.y = -wind.a;
    flagGroup.add(flagCloth);
    this.courseGroup.add(flagGroup);
    this.flagGroup = flagGroup;
    this.flagCloth = flagCloth;

    // 6. Composite 4-Part 3D Trees
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.92 });
    const leafDark = new THREE.MeshStandardMaterial({ color: 0x2a5e27, roughness: 0.85 });
    const leafMid = new THREE.MeshStandardMaterial({ color: 0x387830, roughness: 0.82 });
    const leafTop = new THREE.MeshStandardMaterial({ color: 0x4c943b, roughness: 0.78 });

    for (let idx = 0; idx < H.trees.length; idx++) {
      const [tx, ty, tr] = H.trees[idx];
      const rad = tr * WS;
      const tGroup = new THREE.Group();
      tGroup.position.set(tx * WS, 0, ty * WS);

      const trunkH = rad * 1.45;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.14, rad * 0.22, trunkH, 8), trunkMat);
      trunk.position.y = trunkH / 2;
      trunk.castShadow = !isSoftwareGl;
      tGroup.add(trunk);

      const canopy = new THREE.Group();
      canopy.position.y = trunkH * 0.78;
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.92, rad * 1.65, 9), leafDark);
      c1.position.y = rad * 0.45;
      c1.castShadow = !isSoftwareGl;
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.74, rad * 1.45, 9), leafMid);
      c2.position.y = rad * 1.15;
      c2.castShadow = !isSoftwareGl;
      const c3 = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.5, rad * 1.15, 9), leafTop);
      c3.position.y = rad * 1.8;
      canopy.add(c1, c2, c3);
      tGroup.add(canopy);

      this.courseGroup.add(tGroup);
      this.treeCanopies.push({ mesh: canopy, ph: idx * 1.3 });
    }
  }

  public syncBall(ball: GolfBall, club: ClubDef, phase: 'aim' | 'fly' | 'wait', resetTrail = false): void {
    this.ballState = ball;
    this.club = club;
    this.phase = phase;

    const rVis = this.style === 'foot' ? 0.34 : 0.22;
    const bx = ball.x * WS;
    const by = ball.z * WS + rVis;
    const bz = ball.y * WS;
    this.ballMesh.position.set(bx, by, bz);
    this.ballShadow.position.set(bx, 0.06, bz);
    const shScale = Math.max(0.35, 1 - ball.z * 0.015);
    this.ballShadow.scale.setScalar(shScale);

    if (resetTrail) {
      this.trailPts = [];
      this.trailLine.visible = false;
      if (this.hole) {
        this.aimDir = Math.atan2(this.hole.cup[1] - ball.y, this.hole.cup[0] - ball.x);
      }
    } else if (phase === 'fly') {
      this.trailPts.push(new THREE.Vector3(bx, by, bz));
      if (this.trailPts.length > 120) this.trailPts.shift();
      if (this.trailPts.length >= 2) {
        this.trailLine.visible = true;
        this.trailLine.geometry.setFromPoints(this.trailPts);
      }
    }
  }

  public setCameraMode(mode: GolfCamMode): void {
    this.camMode = mode;
  }

  public spawnSplash(x: number, y: number): void {
    this.spawnParticles(x * WS, 0.2, y * WS, 0xd4f1ff, isSoftwareGl ? 10 : 20, 4.2);
  }

  public spawnLeaves(x: number, y: number): void {
    this.spawnParticles(x * WS, 2.5, y * WS, 0x4ca338, isSoftwareGl ? 8 : 14, 3.2);
  }

  private spawnParticles(wx: number, wy: number, wz: number, hex: number, count: number, speed: number): void {
    const geo = new THREE.SphereGeometry(0.14, 6, 6);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 1 });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(wx, wy, wz);
      const a = Math.random() * Math.PI * 2;
      const sp = (0.4 + Math.random() * 0.8) * speed;
      this.studio.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(a) * sp, 2.2 + Math.random() * 3.5, Math.sin(a) * sp),
        life: 0,
        maxLife: 0.75 + Math.random() * 0.35,
      });
    }
  }

  private updateAimPreview(): void {
    if (!this.dragging || !this.hole || !this.ballState || !this.club || this.aimPow < 0.04) {
      this.aimArcLine.visible = false;
      this.landingRing.visible = false;
      return;
    }

    const lie = terrainOf(this.hole, this.ballState.x, this.ballState.y);
    const dist = carryOf(this.club, this.aimPow, lie);
    const isPutt = this.club.ang === 0;
    const peakZ = isPutt ? 0.1 : Math.min(dist * Math.tan((this.club.ang * Math.PI) / 180) * 0.32, 34);

    const pts: THREE.Vector3[] = [];
    const segs = 24;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const px = this.ballState.x + Math.cos(this.aimDir) * dist * u;
      const py = this.ballState.y + Math.sin(this.aimDir) * dist * u;
      const pz = isPutt ? 0.35 : Math.sin(u * Math.PI) * peakZ + 0.3;
      pts.push(new THREE.Vector3(px * WS, pz * WS, py * WS));
    }

    this.aimArcLine.geometry.setFromPoints(pts);
    this.aimArcLine.visible = true;

    const endX = (this.ballState.x + Math.cos(this.aimDir) * dist) * WS;
    const endZ = (this.ballState.y + Math.sin(this.aimDir) * dist) * WS;
    this.landingRing.position.set(endX, 0.09, endZ);
    this.landingRing.visible = true;

    this.callbacks.onAimUpdate?.(this.aimPow, Math.round(dist));
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'aim' || !this.ballState || !this.hole) return;
    this.dragging = true;
    this.dragStart = { x: e.clientX, y: e.clientY };
    this.aimPow = 0;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging || !this.ballState || !this.hole) return;
    const dx = this.dragStart.x - e.clientX;
    const dy = this.dragStart.y - e.clientY;
    const dist = Math.hypot(dx, dy);
    if (dist < 6) {
      this.aimPow = 0;
      this.updateAimPreview();
      return;
    }

    // Project screen pull vector onto horizontal camera basis (forward/right on XZ plane)
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    fwd.y = 0;
    fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();

    // Dragging DOWN on screen pulls back -> shoots FORWARD along camera direction
    const worldVec = new THREE.Vector3()
      .addScaledVector(right, dx)
      .addScaledVector(fwd, -dy);

    this.aimDir = Math.atan2(worldVec.z, worldVec.x);
    this.aimPow = Math.min(1, dist / 180);
    this.updateAimPreview();
  };

  private onPointerUp = (): void => {
    if (!this.dragging) return;
    this.dragging = false;
    this.aimArcLine.visible = false;
    this.landingRing.visible = false;
    this.callbacks.onAimUpdate?.(0, 0);

    if (this.phase === 'aim' && this.aimPow > 0.05) {
      this.callbacks.onShoot(this.aimDir, this.aimPow);
    }
    this.aimPow = 0;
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

    // Gentle tree sway & flag flutter in wind
    const t = now * 0.001;
    const windAmt = 0.012 + this.wind.s * 0.004;
    for (const tc of this.treeCanopies) {
      tc.mesh.rotation.z = Math.sin(t * 1.6 + tc.ph) * windAmt;
    }
    if (this.flagCloth) {
      this.flagCloth.rotation.y = -this.wind.a + Math.sin(t * (4 + this.wind.s)) * 0.14;
    }
    if (this.flagGroup && this.ballState && this.hole) {
      const distCup = Math.hypot(this.ballState.x - this.hole.cup[0], this.ballState.y - this.hole.cup[1]);
      this.flagGroup.position.y = distCup < 4 * this.hole.cs ? 1.8 : 0.05; // lift pin slightly when putting close
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.studio.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= 9.8 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const rem = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(rem);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = rem;
    }

    // Dynamic 3D Camera (Follow behind ball looking at pin vs Aerial Hole Overview)
    if (this.hole && this.ballState) {
      const bx = this.ballState.x * WS;
      const by = this.ballState.z * WS;
      const bz = this.ballState.y * WS;
      const cx = this.hole.cup[0] * WS;
      const cz = this.hole.cup[1] * WS;

      let targetPos: THREE.Vector3;
      let targetLook: THREE.Vector3;

      if (this.camMode === 'aerial') {
        const midX = (bx + cx) / 2;
        const midZ = (bz + cz) / 2;
        const span = Math.max(16, Math.hypot(cx - bx, cz - bz));
        targetPos = new THREE.Vector3(midX, span * 0.92 + 10, midZ + span * 0.42);
        targetLook = new THREE.Vector3(midX, 0, midZ);
      } else {
        const dx = cx - bx;
        const dz = cz - bz;
        const dist = Math.max(1, Math.hypot(dx, dz));
        const ux = dx / dist;
        const uz = dz / dist;
        const backDist = this.phase === 'fly' ? 11 : Math.max(6.5, Math.min(14, dist * 0.32 + 5));
        const height = this.phase === 'fly' ? 6.5 + by * 0.65 : Math.max(4.8, Math.min(11, dist * 0.22 + 3.8));
        targetPos = new THREE.Vector3(bx - ux * backDist, height, bz - uz * backDist);
        targetLook = new THREE.Vector3(
          bx + ux * Math.min(dist, 24),
          Math.max(0.5, by * 0.5),
          bz + uz * Math.min(dist, 24)
        );
      }

      const k = this.snapCam ? 1 : 1 - Math.exp(-dt * 4.2);
      this.camPos.lerp(targetPos, k);
      this.camLook.lerp(targetLook, k);
      this.snapCam = false;

      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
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
