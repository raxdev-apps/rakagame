import { rxOn } from '../../engine/rxShop';
import * as THREE from 'three';
import {
  createStudioRenderer,
  createWalnutTexture,
  isSoftwareGl,
  scheduleNextFrame,
  StudioContext,
} from '../../engine/threeUtils';
import {
  buildWheelTexture,
  DART_FLIGHT_HEX,
  RIM,
  TAU,
  ThrowStyle,
  VenueId,
  VENUES,
  WheelId,
  WHEELS,
} from './dartsLogic';

export interface DartsSceneCallbacks {
  onDartImpact: (nx: number, ny: number, isAi: boolean) => void;
  onAimChange?: (active: boolean, power: number) => void;
}

interface FlyingDart {
  mesh: THREE.Group;
  start: THREE.Vector3;
  end: THREE.Vector3;
  t: number;
  dur: number;
  isAi: boolean;
  playerIdx: number;
}

interface StuckDart {
  mesh: THREE.Group;
  wobble: number;
  wobblePhase: number;
}

interface Spark {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

const BOARD_R = 2.05; // 3D scoring radius (outer rim is BOARD_R * RIM)

export class DartsScene3D {
  private studio: StudioContext;
  private camera: THREE.PerspectiveCamera;
  private wheelGroup: THREE.Group;
  private wheelFaceMesh: THREE.Mesh;
  private wheelWireGroup: THREE.Group;
  private cabinetGroup: THREE.Group;
  private aimGroup: THREE.Group;
  private aimRing: THREE.Mesh;
  private powerArcMesh: THREE.Mesh;
  private impactGlow: THREE.Mesh;
  private impactGlowMat: THREE.MeshBasicMaterial;
  private keyLight: THREE.SpotLight;
  private rimLight: THREE.PointLight;
  private ambientInst: THREE.InstancedMesh;
  private ambientData: { x: number; y: number; z: number; sp: number; ph: number }[] = [];

  private callbacks: DartsSceneCallbacks;
  private wheelId: WheelId = 'roulette';
  private venueId: VenueId = 'lounge';
  private throwStyle: ThrowStyle = 'sling';
  private activePlayerIdx = 0;

  private rot = 0;
  private spinning = false;
  private spinSpeed = 3;
  private wind = 0; // -1..1 horizontal drift
  private locked = false;

  // Focus slow-mo state
  private focusActive = false;
  private focusRemaining = 0;
  private focusDuration = 2.4;

  // Pointer aiming
  private dragging = false;
  private dragStartWorld = new THREE.Vector3();
  private dragStartScreen = { x: 0, y: 0 };
  private aimPos = new THREE.Vector2(0, 0); // normalized board coords
  private aimPower = 0;
  private swayTime = 0;
  private raycaster = new THREE.Raycaster();
  private boardPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

  // Entities
  private flying: FlyingDart | null = null;
  private stuck: StuckDart[] = [];
  private sparks: Spark[] = [];
  private impactGlowAlpha = 0;
  private shake = 0;

  private wheelTextures = new Map<WheelId, THREE.CanvasTexture>();
  private active = true;
  private rafId = 0;
  private lastTs = performance.now();
  private resizeObs: ResizeObserver;
  private container: HTMLElement;

  constructor(container: HTMLElement, callbacks: DartsSceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.studio = createStudioRenderer(container, VENUES.lounge.bgHex, 0.045);
    const { scene, renderer } = this.studio;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 60);
    this.camera.position.set(0, 0.15, 7.6);
    this.camera.lookAt(0, 0.05, 0);

    // Warm Golden Hour Club Lighting
    const hemi = new THREE.HemisphereLight(0xffe6c4, 0x24160e, 0.72);
    scene.add(hemi);

    this.keyLight = new THREE.SpotLight(0xffdfad, 2.9, 24, Math.PI * 0.36, 0.55, 1.1);
    this.keyLight.position.set(0, 4.6, 5.2);
    this.keyLight.target.position.set(0, 0, 0);
    if (!isSoftwareGl) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(1024, 1024);
      this.keyLight.shadow.bias = -0.0005;
    }
    scene.add(this.keyLight);
    scene.add(this.keyLight.target);

    this.rimLight = new THREE.PointLight(0xf59e42, 1.5, 16);
    this.rimLight.position.set(-4.2, -1.5, 3.8);
    scene.add(this.rimLight);

    const fillRight = new THREE.PointLight(0xffe3b3, 0.9, 15);
    fillRight.position.set(4.2, 1.6, 3.5);
    scene.add(fillRight);

    // Build Mahogany & Brass Architectural Cabinet Backdrop
    this.cabinetGroup = this.buildCabinet(renderer);
    scene.add(this.cabinetGroup);

    // Build Spinning Wheel Group
    this.wheelGroup = new THREE.Group();
    scene.add(this.wheelGroup);

    const wheelTex = this.getWheelTexture('roulette');
    const faceGeo = new THREE.CircleGeometry(BOARD_R * RIM, 72);
    const faceMat = new THREE.MeshStandardMaterial({
      map: wheelTex,
      roughness: 0.42,
      metalness: 0.08,
    });
    this.wheelFaceMesh = new THREE.Mesh(faceGeo, faceMat);
    this.wheelFaceMesh.receiveShadow = !isSoftwareGl;
    this.wheelGroup.add(this.wheelFaceMesh);

    // Thick wood cylinder backing for the spinning wheel
    const woodTex = createWalnutTexture(renderer, 1);
    const bodyGeo = new THREE.CylinderGeometry(BOARD_R * RIM, BOARD_R * RIM * 1.01, 0.24, 64);
    bodyGeo.rotateX(Math.PI / 2);
    const bodyMat = new THREE.MeshStandardMaterial({
      map: woodTex,
      roughness: 0.35,
      metalness: 0.08,
    });
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.position.z = -0.125;
    bodyMesh.castShadow = !isSoftwareGl;
    this.wheelGroup.add(bodyMesh);

    // 3D Beveled Brass Rim Torus
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xe6bb62,
      roughness: 0.24,
      metalness: 0.88,
    });
    const outerBrass = new THREE.Mesh(new THREE.TorusGeometry(BOARD_R * RIM, 0.055, 16, 72), brassMat);
    outerBrass.position.z = 0.015;
    this.wheelGroup.add(outerBrass);

    const innerBrass = new THREE.Mesh(new THREE.TorusGeometry(BOARD_R, 0.022, 12, 72), brassMat);
    innerBrass.position.z = 0.012;
    this.wheelGroup.add(innerBrass);

    // Raised 3D Wire Rings for Double/Triple/Center
    this.wheelWireGroup = new THREE.Group();
    this.wheelGroup.add(this.wheelWireGroup);
    this.rebuildWheelWires('roulette');

    // Impact glow ring
    this.impactGlowMat = new THREE.MeshBasicMaterial({
      color: 0xffe49e,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.impactGlow = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.24, 32), this.impactGlowMat);
    this.impactGlow.position.z = 0.03;
    scene.add(this.impactGlow);

    // 3D Aim Reticle & Tension Ring
    this.aimGroup = new THREE.Group();
    this.aimGroup.position.z = 0.06;
    this.aimGroup.visible = false;
    scene.add(this.aimGroup);

    const retMat = new THREE.MeshBasicMaterial({
      color: 0xf7dca0,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.aimRing = new THREE.Mesh(new THREE.RingGeometry(0.085, 0.115, 32), retMat);
    this.aimGroup.add(this.aimRing);

    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.024, 16), retMat);
    this.aimGroup.add(dot);

    const powerMat = new THREE.MeshBasicMaterial({
      color: 0x35e09b,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.powerArcMesh = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.21, 32), powerMat);
    this.aimGroup.add(this.powerArcMesh);

    // Floating atmospheric particles (gold dust / embers / sunset wind / snow)
    const count = isSoftwareGl ? 36 : 85;
    const pGeo = new THREE.SphereGeometry(0.028, 6, 6);
    const pMat = new THREE.MeshBasicMaterial({
      color: VENUES.lounge.particleHex,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.ambientInst = new THREE.InstancedMesh(pGeo, pMat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const d = {
        x: (Math.random() - 0.5) * 11,
        y: (Math.random() - 0.5) * 7,
        z: -2 + Math.random() * 6,
        sp: 0.2 + Math.random() * 0.5,
        ph: Math.random() * TAU,
      };
      this.ambientData.push(d);
      dummy.position.set(d.x, d.y, d.z);
      dummy.updateMatrix();
      this.ambientInst.setMatrixAt(i, dummy.matrix);
    }
    this.ambientInst.instanceMatrix.needsUpdate = true;
    scene.add(this.ambientInst);

    // Bind pointer events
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

  private buildCabinet(renderer: THREE.WebGLRenderer): THREE.Group {
    const g = new THREE.Group();
    const walnut = createWalnutTexture(renderer, 0);
    const woodMat = new THREE.MeshStandardMaterial({ map: walnut, roughness: 0.42, metalness: 0.06 });
    const darkFeltMat = new THREE.MeshStandardMaterial({ color: 0x1e140e, roughness: 0.9, metalness: 0.02 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xdfb154, roughness: 0.28, metalness: 0.84 });

    // Recessed back panel wall
    const back = new THREE.Mesh(new THREE.BoxGeometry(16, 11, 0.3), darkFeltMat);
    back.position.set(0, 0, -0.75);
    back.receiveShadow = !isSoftwareGl;
    g.add(back);

    // Octagonal mahogany surround ring behind the wheel
    const surround = new THREE.Mesh(new THREE.CylinderGeometry(BOARD_R * 1.44, BOARD_R * 1.5, 0.34, 8), woodMat);
    surround.rotation.x = Math.PI / 2;
    surround.rotation.y = Math.PI / 8;
    surround.position.z = -0.35;
    surround.receiveShadow = !isSoftwareGl;
    g.add(surround);

    // Brass decorative octagonal trim
    const trim = new THREE.Mesh(new THREE.TorusGeometry(BOARD_R * 1.38, 0.032, 8, 8), brassMat);
    trim.rotation.z = Math.PI / 8;
    trim.position.z = -0.17;
    g.add(trim);

    // Overhead brass gallery light bar
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.8, 12), brassMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, BOARD_R * 1.48, 0.85);
    g.add(bar);

    const lampGlow = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.06, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xfff0cc })
    );
    lampGlow.position.set(0, BOARD_R * 1.45, 0.85);
    g.add(lampGlow);

    return g;
  }

  private getWheelTexture(id: WheelId): THREE.CanvasTexture {
    let tex = this.wheelTextures.get(id);
    if (!tex) {
      tex = buildWheelTexture(this.studio.renderer, id);
      this.wheelTextures.set(id, tex);
    }
    return tex;
  }

  private rebuildWheelWires(id: WheelId): void {
    while (this.wheelWireGroup.children.length > 0) {
      const c = this.wheelWireGroup.children[0] as THREE.Mesh;
      this.wheelWireGroup.remove(c);
      c.geometry.dispose();
    }
    const w = WHEELS[id];
    const wireMat = new THREE.MeshStandardMaterial({ color: 0xf0ca72, roughness: 0.25, metalness: 0.9 });
    const radii = [...new Set(w.bands.flatMap((b) => [b.r0, b.r1]))];
    for (const r of radii) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(BOARD_R * r, 0.0085, 8, 64), wireMat);
      t.position.z = 0.012;
      this.wheelWireGroup.add(t);
    }
    for (const c of w.center) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(BOARD_R * c.r, 0.009, 8, 48), wireMat);
      t.position.z = 0.012;
      this.wheelWireGroup.add(t);
    }
  }

  private createDartMesh(playerIdx: number): THREE.Group {
    const g = new THREE.Group();
    const flightHex = DART_FLIGHT_HEX[playerIdx % DART_FLIGHT_HEX.length];

    const steelMat = new THREE.MeshStandardMaterial({ color: 0xe6e8ed, roughness: 0.22, metalness: 0.95 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xe4b857, roughness: 0.26, metalness: 0.88 });
    const gold = playerIdx === 0 && rxOn('zlate_puscice'); // samo videz
    const gripMat = new THREE.MeshStandardMaterial({ color: gold ? 0xffd76a : 0x261d17, roughness: 0.55, metalness: 0.35 });
    const flightMat = new THREE.MeshStandardMaterial({
      color: gold ? 0xf0c24b : flightHex,
      roughness: gold ? 0.2 : 0.32,
      metalness: gold ? 0.75 : 0.2,
      side: THREE.DoubleSide,
    });

    // Orient dart along -Z (tip at z = 0 pointing into board at -Z, flights at +Z)
    // 1. Needle tip
    const needle = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.24, 10), steelMat);
    needle.rotation.x = -Math.PI / 2;
    needle.position.z = 0.12;
    g.add(needle);

    // 2. Knurled brass barrel
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.022, 0.36, 14), brassMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = 0.41;
    g.add(barrel);

    // 3. Three recessed grip bands
    for (let i = 0; i < 3; i++) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.006, 6, 16), gripMat);
      band.position.z = 0.32 + i * 0.08;
      g.add(band);
    }

    // 4. Slim stem shaft
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.34, 10), gripMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.74;
    g.add(shaft);

    // 5. Quad-fin aerodynamic flights
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(0.14, 0.05);
    finShape.lineTo(0.15, 0.24);
    finShape.lineTo(0.04, 0.29);
    finShape.lineTo(0, 0.26);
    finShape.closePath();
    const finGeo = new THREE.ShapeGeometry(finShape);
    for (let k = 0; k < 4; k++) {
      const fin = new THREE.Mesh(finGeo, flightMat);
      fin.rotation.y = Math.PI / 2;
      fin.rotation.x = -Math.PI / 2;
      const holder = new THREE.Group();
      holder.rotation.z = (k * Math.PI) / 2 + Math.PI / 4;
      holder.position.z = 0.84;
      holder.add(fin);
      g.add(holder);
    }

    return g;
  }

  public setWheel(id: WheelId): void {
    this.wheelId = id;
    const mat = this.wheelFaceMesh.material as THREE.MeshStandardMaterial;
    mat.map = this.getWheelTexture(id);
    mat.needsUpdate = true;
    const sc = WHEELS[id].scale;
    this.wheelGroup.scale.set(sc, sc, 1);
    this.rebuildWheelWires(id);
  }

  public setVenue(id: VenueId): void {
    this.venueId = id;
    const v = VENUES[id];
    this.studio.scene.background = new THREE.Color(v.bgHex);
    if (this.studio.scene.fog instanceof THREE.FogExp2) {
      this.studio.scene.fog.color.setHex(v.fogHex);
    }
    this.keyLight.color.setHex(v.keyHex);
    this.rimLight.color.setHex(v.rimHex);
    (this.ambientInst.material as THREE.MeshBasicMaterial).color.setHex(v.particleHex);
  }

  public setConfig(opts: {
    spinning?: boolean;
    spinSpeed?: number;
    wind?: number;
    throwStyle?: ThrowStyle;
    activePlayerIdx?: number;
    locked?: boolean;
  }): void {
    if (opts.spinning !== undefined) this.spinning = opts.spinning;
    if (opts.spinSpeed !== undefined) this.spinSpeed = opts.spinSpeed;
    if (opts.wind !== undefined) this.wind = opts.wind;
    if (opts.throwStyle !== undefined) this.throwStyle = opts.throwStyle;
    if (opts.activePlayerIdx !== undefined) this.activePlayerIdx = opts.activePlayerIdx;
    if (opts.locked !== undefined) this.locked = opts.locked;
  }

  public triggerFocus(): boolean {
    if (this.focusActive || this.locked) return false;
    this.focusActive = true;
    this.focusRemaining = this.focusDuration;
    return true;
  }

  public isFocusActive(): boolean {
    return this.focusActive;
  }

  public clearDarts(): void {
    for (const s of this.stuck) {
      this.wheelGroup.remove(s.mesh);
    }
    this.stuck = [];
    if (this.flying) {
      this.studio.scene.remove(this.flying.mesh);
      this.flying = null;
    }
  }

  public throwAiDart(localNx: number, localNy: number, sigma: number, timingErr: number, windComp: number): void {
    if (this.flying) return;
    // Predict wheel angle at impact (flight ~0.32s)
    const flightDur = 0.34;
    const rate = this.spinning ? 0.08 + this.spinSpeed * 0.08 : 0;
    const futureRot = this.rot + rate * (flightDur + (Math.random() - 0.5) * 2 * timingErr);

    // Local wheel coords -> world board coords at impact
    const sc = WHEELS[this.wheelId].scale;
    const wx = localNx * BOARD_R * sc;
    const wy = localNy * BOARD_R * sc;
    // wheelGroup.rotation.z = -rot => rotate (wx, wy) by -futureRot
    const c = Math.cos(-futureRot);
    const s = Math.sin(-futureRot);
    let tx = wx * c - wy * s;
    let ty = wx * s + wy * c;

    // Add Gaussian inaccuracy + uncompensated wind
    const gauss = () => {
      let u = 0;
      while (!u) u = Math.random();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * Math.random());
    };
    tx += gauss() * sigma * BOARD_R * sc + this.wind * (1 - windComp) * 0.42;
    ty += gauss() * sigma * BOARD_R * sc;

    this.launchDart(tx, ty, true);
  }

  private launchDart(targetX: number, targetY: number, isAi: boolean): void {
    const mesh = this.createDartMesh(this.activePlayerIdx);
    const start = new THREE.Vector3(targetX * 0.25, -2.6, 5.6);
    const end = new THREE.Vector3(targetX, targetY, 0.02);
    mesh.position.copy(start);
    this.studio.scene.add(mesh);
    this.flying = {
      mesh,
      start,
      end,
      t: 0,
      dur: 0.32,
      isAi,
      playerIdx: this.activePlayerIdx,
    };
    this.focusActive = false;
    this.focusRemaining = 0;
  }

  private screenToBoard(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.studio.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const pt = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.boardPlane, pt);
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.locked || this.flying) return;
    const pt = this.screenToBoard(e.clientX, e.clientY);
    if (!pt) return;
    this.dragging = true;
    this.dragStartWorld.copy(pt);
    this.dragStartScreen = { x: e.clientX, y: e.clientY };
    this.aimPos.set(pt.x, pt.y);
    this.aimPower = this.throwStyle === 'flick' ? 0.72 : 0.15;
    this.aimGroup.visible = true;
    this.callbacks.onAimChange?.(true, this.aimPower);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    const dx = e.clientX - this.dragStartScreen.x;
    const dy = e.clientY - this.dragStartScreen.y;
    const dist = Math.hypot(dx, dy);

    if (this.throwStyle === 'sling') {
      // Pull down/back to charge power, steer fine aim smoothly
      this.aimPower = Math.min(1, Math.max(0.15, dist / 140));
      const pt = this.screenToBoard(e.clientX, e.clientY);
      if (pt) {
        // Pull-back gives subtle inverse fine adjustment around anchor
        const adjX = THREE.MathUtils.clamp((this.dragStartWorld.x - pt.x) * 0.22, -0.55, 0.55);
        const adjY = THREE.MathUtils.clamp((this.dragStartWorld.y - pt.y) * 0.22, -0.55, 0.55);
        this.aimPos.set(this.dragStartWorld.x + adjX, this.dragStartWorld.y + adjY);
      }
    } else {
      // Flick upward directly toward cursor
      const pt = this.screenToBoard(e.clientX, e.clientY);
      if (pt) {
        this.aimPos.set(pt.x, pt.y);
      }
      this.aimPower = Math.min(1, Math.max(0.4, -dy / 120));
    }
    this.callbacks.onAimChange?.(true, this.aimPower);
  };

  private onPointerUp = (): void => {
    if (!this.dragging) return;
    this.dragging = false;
    this.aimGroup.visible = false;
    this.callbacks.onAimChange?.(false, 0);

    if (this.locked || this.flying) return;

    // Sweet spot power is 0.55..0.90; under/over-power adds slight vertical drop/lift
    const venue = VENUES[this.venueId];
    const focusMul = this.focusActive ? 0.28 : 1;
    const swayAmt = venue.sway * BOARD_R * focusMul;
    const swayX = Math.sin(this.swayTime * 2.1) * swayAmt;
    const swayY = Math.cos(this.swayTime * 1.65) * swayAmt;

    const powerBiasY = (this.aimPower - 0.74) * 0.52;
    const windDriftX = this.wind * 0.42;

    const finalX = this.aimPos.x + swayX + windDriftX;
    const finalY = this.aimPos.y + swayY + powerBiasY;
    this.launchDart(finalX, finalY, false);
  };

  private spawnSparks(pos: THREE.Vector3, colorHex: number): void {
    const count = isSoftwareGl ? 8 : 18;
    const geo = new THREE.SphereGeometry(0.025, 6, 6);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(pos);
      const a = Math.random() * TAU;
      const sp = 1.2 + Math.random() * 2.8;
      this.studio.scene.add(m);
      this.sparks.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(a) * sp, Math.sin(a) * sp, 1.2 + Math.random() * 1.8),
        life: 0,
        maxLife: 0.38 + Math.random() * 0.25,
      });
    }
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    // Pull back slightly on portrait screens so full wheel fits comfortably
    const baseZ = w / h < 0.85 ? 9.6 : w / h < 1.15 ? 8.3 : 7.2;
    this.camera.userData.baseZ = baseZ;
    this.camera.updateProjectionMatrix();
    this.studio.renderer.setSize(w, h, false);
  }

  private tick = (): void => {
    if (!this.active) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTs) / 1000);
    this.lastTs = now;

    // Focus timer
    if (this.focusActive) {
      this.focusRemaining -= dt;
      if (this.focusRemaining <= 0) {
        this.focusActive = false;
        this.focusRemaining = 0;
      }
    }
    const timeScale = this.focusActive ? 0.22 : 1;
    this.swayTime += dt * timeScale;

    // Spin wheel
    if (this.spinning) {
      const rate = 0.08 + this.spinSpeed * 0.08;
      this.rot = (this.rot + rate * dt * timeScale) % TAU;
    }
    this.wheelGroup.rotation.z = -this.rot;

    // Update aim reticle with live sway
    if (this.dragging && this.aimGroup.visible) {
      const venue = VENUES[this.venueId];
      const swayAmt = venue.sway * BOARD_R * (this.focusActive ? 0.28 : 1);
      const sx = this.aimPos.x + Math.sin(this.swayTime * 2.1) * swayAmt;
      const sy = this.aimPos.y + Math.cos(this.swayTime * 1.65) * swayAmt;
      this.aimGroup.position.set(sx, sy, 0.08);
      const scale = 0.7 + this.aimPower * 0.9;
      this.powerArcMesh.scale.setScalar(scale);
      const inSweet = this.aimPower >= 0.56 && this.aimPower <= 0.88;
      (this.powerArcMesh.material as THREE.MeshBasicMaterial).color.setHex(inSweet ? 0x2dd496 : 0xf59e42);
    }

    // Update flying dart
    if (this.flying) {
      const f = this.flying;
      f.t += dt / f.dur;
      const u = Math.min(1, f.t);
      const pos = new THREE.Vector3().lerpVectors(f.start, f.end, u);
      pos.y += Math.sin(u * Math.PI) * 0.65; // realistic parabolic loft
      f.mesh.position.copy(pos);

      // Pitch along trajectory tangent
      const uNext = Math.min(1, u + 0.04);
      const nextPos = new THREE.Vector3().lerpVectors(f.start, f.end, uNext);
      nextPos.y += Math.sin(uNext * Math.PI) * 0.65;
      f.mesh.lookAt(nextPos.clone().add(nextPos.clone().sub(pos).negate()));

      if (u >= 1) {
        this.studio.scene.remove(f.mesh);
        // Attach dart in wheel's local frame so it spins with the wheel!
        const localPt = this.wheelGroup.worldToLocal(f.end.clone());
        f.mesh.position.set(localPt.x, localPt.y, 0.01);
        f.mesh.rotation.set(0.06, (Math.random() - 0.5) * 0.08, 0);
        this.wheelGroup.add(f.mesh);
        this.stuck.push({ mesh: f.mesh, wobble: 1, wobblePhase: 0 });

        // Impact glow & sparks
        this.impactGlow.position.set(f.end.x, f.end.y, 0.04);
        this.impactGlowAlpha = 1;
        this.shake = 0.12;
        this.spawnSparks(f.end, DART_FLIGHT_HEX[f.playerIdx % DART_FLIGHT_HEX.length]);

        const nx = localPt.x / BOARD_R;
        const ny = localPt.y / BOARD_R;
        const wasAi = f.isAi;
        this.flying = null;
        this.callbacks.onDartImpact(nx, ny, wasAi);
      }
    }

    // Spring wobble for stuck darts
    for (const s of this.stuck) {
      if (s.wobble > 0.01) {
        s.wobblePhase += dt * 36;
        s.wobble *= Math.exp(-dt * 7);
        s.mesh.rotation.x = 0.06 + Math.sin(s.wobblePhase) * 0.16 * s.wobble;
        s.mesh.rotation.y = Math.cos(s.wobblePhase * 0.8) * 0.1 * s.wobble;
      }
    }

    // Impact glow decay
    if (this.impactGlowAlpha > 0) {
      this.impactGlowAlpha = Math.max(0, this.impactGlowAlpha - dt * 2.2);
      this.impactGlowMat.opacity = this.impactGlowAlpha * 0.85;
      const sc = 1 + (1 - this.impactGlowAlpha) * 2.2;
      this.impactGlow.scale.setScalar(sc);
    }

    // Sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.studio.scene.remove(sp.mesh);
        (sp.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
        continue;
      }
      sp.vel.y -= 7.5 * dt;
      sp.mesh.position.addScaledVector(sp.vel, dt);
      const rem = 1 - sp.life / sp.maxLife;
      sp.mesh.scale.setScalar(rem);
      (sp.mesh.material as THREE.MeshBasicMaterial).opacity = rem;
    }

    // Ambient particles (drift with wind on Riviera or float softly)
    const dummy = new THREE.Object3D();
    for (let i = 0; i < this.ambientData.length; i++) {
      const p = this.ambientData[i];
      p.ph += dt * p.sp;
      if (this.venueId === 'yacht') {
        p.x += (this.wind * 2.8 + 0.4) * dt;
        if (p.x > 6) p.x = -6;
        if (p.x < -6) p.x = 6;
      } else if (this.venueId === 'alpine') {
        p.y -= p.sp * 0.7 * dt;
        p.x += Math.sin(p.ph) * 0.2 * dt;
        if (p.y < -3.8) p.y = 3.8;
      } else {
        p.y += Math.sin(p.ph) * 0.14 * dt;
      }
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.setScalar(0.65 + 0.35 * Math.sin(p.ph * 2));
      dummy.updateMatrix();
      this.ambientInst.setMatrixAt(i, dummy.matrix);
    }
    this.ambientInst.instanceMatrix.needsUpdate = true;

    // Smooth camera focus zoom + gentle micro-shake
    const baseZ = (this.camera.userData.baseZ as number) || 7.2;
    const targetFov = this.focusActive ? 30 : 40;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-dt * 7));
    this.camera.updateProjectionMatrix();

    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 0.65);
    const shX = (Math.random() - 0.5) * this.shake;
    const shY = (Math.random() - 0.5) * this.shake;
    this.camera.position.set(shX, 0.12 + shY, baseZ);
    this.camera.lookAt(0, 0.05, 0);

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
    this.wheelTextures.forEach((t) => t.dispose());
    this.wheelTextures.clear();
    this.studio.dispose();
  }
}
