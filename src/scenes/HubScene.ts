import * as THREE from 'three';
import {
  createContactShadowTexture,
  createFeltTexture,
  createMarbleTexture,
  createPoolBallTexture,
  createStudioRenderer,
  createWalnutTexture,
  scheduleNextFrame,
  StudioContext,
} from '../engine/threeUtils';

export type HubGameId = 'darts' | 'chess' | 'pool' | 'golf';

const GAME_ORDER: HubGameId[] = ['darts', 'chess', 'pool', 'golf'];

export class HubScene {
  private studio: StudioContext;
  private camera: THREE.PerspectiveCamera;
  private carousel = new THREE.Group();
  private plinths: Record<HubGameId, THREE.Group>;
  private motes: THREE.InstancedMesh;
  private moteData: { x: number; y: number; z: number; sp: number; ph: number; s: number }[] = [];
  private dummy = new THREE.Object3D();
  private flagMesh: THREE.Mesh | null = null;
  private dartWheelGroup: THREE.Group | null = null;

  private active = true;
  private frameId = 0;
  private lastTime = performance.now();
  private viewMode: 'title' | 'menu' = 'title';
  private focusedGame: HubGameId = 'darts';
  private pointerX = 0;
  private pointerY = 0;

  private camPosTarget = new THREE.Vector3(0, 3.1, 8.6);
  private camLookTarget = new THREE.Vector3(0, 0.9, 0);
  private camLookCurrent = new THREE.Vector3(0, 0.9, 0);
  private carouselRotTarget = 0;

  private ro: ResizeObserver;

  constructor(private container: HTMLElement) {
    this.studio = createStudioRenderer(container, 0x16100c, 0.042);
    const { scene, renderer } = this.studio;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 80);
    this.camera.position.copy(this.camPosTarget);

    // Warm Golden Hour 3-point studio lighting + cool dusk hemisphere fill
    const hemi = new THREE.HemisphereLight(0xc8d8f0, 0x3b2214, 0.65);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffdfb0, 2.3);
    key.position.set(7, 11, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 32;
    const d = 9;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xff9e4a, 1.15);
    rim.position.set(-8, 6, -6);
    scene.add(rim);

    const warmFill = new THREE.PointLight(0xffc978, 3.2, 18, 1.5);
    warmFill.position.set(0, 4.2, 4.5);
    scene.add(warmFill);

    // Grand lounge circular timber floor + brass inlay ring
    const walnutTex = createWalnutTexture(renderer, 0);
    walnutTex.repeat.set(6, 6);
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 18, 0.4, 64),
      new THREE.MeshStandardMaterial({ map: walnutTex, roughness: 0.42, metalness: 0.08 })
    );
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    scene.add(floor);

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xe8b95b,
      roughness: 0.24,
      metalness: 0.88,
    });
    const inlayRing = new THREE.Mesh(new THREE.RingGeometry(4.35, 4.46, 80), brassMat);
    inlayRing.rotation.x = -Math.PI / 2;
    inlayRing.position.y = 0.015;
    scene.add(inlayRing);

    const outerRing = new THREE.Mesh(new THREE.RingGeometry(7.6, 7.68, 80), brassMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.015;
    scene.add(outerRing);

    // Subtle warm architectural background columns
    const colGeo = new THREE.CylinderGeometry(0.28, 0.34, 9, 16);
    const colMat = new THREE.MeshStandardMaterial({ color: 0x261a13, roughness: 0.65, metalness: 0.1 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.35;
      const col = new THREE.Mesh(colGeo, colMat);
      col.position.set(Math.cos(a) * 11.5, 4.5, Math.sin(a) * 11.5);
      scene.add(col);
    }

    // Build the 4 composite hero sculptures arranged on the showcase carousel
    const shadowTex = createContactShadowTexture();
    const plinthWalnut = createWalnutTexture(renderer, 1);
    const radius = 3.2;

    this.plinths = {
      darts: this.buildPlinth(plinthWalnut, brassMat, shadowTex, this.buildDartsSculpture(renderer, brassMat)),
      chess: this.buildPlinth(plinthWalnut, brassMat, shadowTex, this.buildChessSculpture(renderer, brassMat)),
      pool: this.buildPlinth(plinthWalnut, brassMat, shadowTex, this.buildPoolSculpture(renderer, brassMat)),
      golf: this.buildPlinth(plinthWalnut, brassMat, shadowTex, this.buildGolfSculpture(renderer, brassMat)),
    };

    GAME_ORDER.forEach((id, i) => {
      const angle = (i / 4) * Math.PI * 2;
      const g = this.plinths[id];
      g.position.set(Math.sin(angle) * radius, 0, Math.cos(angle) * radius);
      g.rotation.y = angle;
      this.carousel.add(g);
    });
    scene.add(this.carousel);

    // Floating warm golden dust motes (InstancedMesh)
    const count = 75;
    const moteGeo = new THREE.SphereGeometry(0.032, 8, 8);
    const moteMat = new THREE.MeshBasicMaterial({
      color: 0xffd98e,
      transparent: true,
      opacity: 0.55,
    });
    this.motes = new THREE.InstancedMesh(moteGeo, moteMat, count);
    this.motes.frustumCulled = false;
    for (let i = 0; i < count; i++) {
      this.moteData.push({
        x: (Math.random() - 0.5) * 15,
        y: 0.4 + Math.random() * 5.2,
        z: (Math.random() - 0.5) * 15,
        sp: 0.14 + Math.random() * 0.25,
        ph: Math.random() * Math.PI * 2,
        s: 0.5 + Math.random() * 1.1,
      });
    }
    scene.add(this.motes);

    this.ro = new ResizeObserver(() => this.onResize());
    this.ro.observe(container);
    window.addEventListener('pointermove', this.onPointerMove);

    this.tick();
  }

  private buildPlinth(
    walnut: THREE.CanvasTexture,
    brassMat: THREE.Material,
    shadowTex: THREE.CanvasTexture,
    hero: THREE.Group
  ): THREE.Group {
    const group = new THREE.Group();

    // Soft contact shadow on floor
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 3.4),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.65 })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    group.add(shadow);

    // Tiered walnut & brass pedestal (3 parts)
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 1.32, 0.26, 36),
      new THREE.MeshStandardMaterial({ map: walnut, roughness: 0.36, metalness: 0.08 })
    );
    base.position.y = 0.13;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const trim = new THREE.Mesh(new THREE.TorusGeometry(1.19, 0.032, 12, 48), brassMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.y = 0.26;
    group.add(trim);

    const topPlate = new THREE.Mesh(
      new THREE.CylinderGeometry(1.12, 1.15, 0.06, 36),
      new THREE.MeshStandardMaterial({ color: 0x221811, roughness: 0.55, metalness: 0.12 })
    );
    topPlate.position.y = 0.29;
    topPlate.receiveShadow = true;
    group.add(topPlate);

    hero.position.y = 0.32;
    group.add(hero);
    return group;
  }

  private buildDartsSculpture(renderer: THREE.WebGLRenderer, brassMat: THREE.Material): THREE.Group {
    const root = new THREE.Group();
    const standMat = new THREE.MeshStandardMaterial({ color: 0x2c1b10, roughness: 0.4, metalness: 0.12 });

    // Sculpted brass-footed easel stand
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.85, 12), standMat);
    legL.position.set(-0.42, 0.42, -0.1);
    legL.rotation.z = -0.18;
    root.add(legL);
    const legR = legL.clone();
    legR.position.x = 0.42;
    legR.rotation.z = 0.18;
    root.add(legR);

    // Wheel canvas texture
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    ctx.translate(256, 256);
    const n = 20;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      ctx.fillStyle = i === 0 ? '#11965c' : i % 2 ? '#b81d31' : '#1b191c';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 236, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = '#e8b95b';
    ctx.lineWidth = 6;
    [236, 208, 124, 102].forEach((r) => {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.fillStyle = '#14b870';
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const wheelTex = new THREE.CanvasTexture(c);
    wheelTex.colorSpace = THREE.SRGBColorSpace;
    wheelTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(0, 1.15, 0.06);

    const cabinet = new THREE.Mesh(
      new THREE.CylinderGeometry(0.88, 0.9, 0.14, 48),
      new THREE.MeshStandardMaterial({ color: 0x3b2213, roughness: 0.34, metalness: 0.15 })
    );
    cabinet.rotation.x = Math.PI / 2;
    cabinet.castShadow = true;
    wheelGroup.add(cabinet);

    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.04, 14, 48), brassMat);
    bezel.position.z = 0.06;
    wheelGroup.add(bezel);

    const face = new THREE.Mesh(
      new THREE.CylinderGeometry(0.82, 0.82, 0.04, 48),
      new THREE.MeshStandardMaterial({ map: wheelTex, roughness: 0.45, metalness: 0.1 })
    );
    face.rotation.x = Math.PI / 2;
    face.position.z = 0.07;
    wheelGroup.add(face);

    // 3 composite 3D darts pinned into the wheel
    const dartCoords: [number, number, number][] = [
      [0.12, 0.24, 0x16c784],
      [-0.3, -0.1, 0xe84855],
      [0.28, -0.26, 0xf2c14e],
    ];
    for (const [dx, dy, col] of dartCoords) {
      const dart = new THREE.Group();
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.018, 0.26, 12),
        new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.2, metalness: 0.9 })
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.z = 0.14;
      dart.add(barrel);

      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.014, 0.22, 10),
        new THREE.MeshStandardMaterial({ color: 0x1d1a18, roughness: 0.5 })
      );
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = 0.36;
      dart.add(shaft);

      const flightMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, side: THREE.DoubleSide });
      const fin1 = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.16), flightMat);
      fin1.position.z = 0.48;
      fin1.rotation.y = Math.PI / 2;
      dart.add(fin1);
      const fin2 = fin1.clone();
      fin2.rotation.z = Math.PI / 2;
      dart.add(fin2);

      dart.position.set(dx, dy, 0.08);
      dart.rotation.set(-0.18, 0.14, 0);
      wheelGroup.add(dart);
    }

    this.dartWheelGroup = wheelGroup;
    root.add(wheelGroup);
    return root;
  }

  private buildChessSculpture(renderer: THREE.WebGLRenderer, brassMat: THREE.Material): THREE.Group {
    const root = new THREE.Group();
    const ivoryTex = createMarbleTexture(renderer, 'ivory');
    const obsTex = createMarbleTexture(renderer, 'obsidian');

    // Mini 2x2 inlaid marble board slab
    const tileGeo = new THREE.BoxGeometry(0.62, 0.1, 0.62);
    const lightMat = new THREE.MeshStandardMaterial({ map: ivoryTex, roughness: 0.26, metalness: 0.05 });
    const darkMat = new THREE.MeshStandardMaterial({ map: obsTex, roughness: 0.28, metalness: 0.15 });
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        const sq = new THREE.Mesh(tileGeo, (r + c) % 2 === 0 ? lightMat : darkMat);
        sq.position.set((c - 0.5) * 0.64, 0.05, (r - 0.5) * 0.64);
        sq.receiveShadow = true;
        root.add(sq);
      }
    }

    // Lathed Ivory King with golden crown collar + cross
    const kingPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.32, 0),
      new THREE.Vector2(0.3, 0.12),
      new THREE.Vector2(0.22, 0.24),
      new THREE.Vector2(0.15, 0.58),
      new THREE.Vector2(0.24, 0.72),
      new THREE.Vector2(0.17, 0.8),
      new THREE.Vector2(0.26, 1.12),
      new THREE.Vector2(0.14, 1.24),
      new THREE.Vector2(0, 1.26),
    ];
    const king = new THREE.Group();
    const kingBody = new THREE.Mesh(new THREE.LatheGeometry(kingPts, 28), lightMat);
    kingBody.castShadow = true;
    king.add(kingBody);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.032, 10, 28), brassMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.74;
    king.add(collar);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.06), brassMat);
    crossV.position.y = 1.4;
    king.add(crossV);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.06), brassMat);
    crossH.position.y = 1.44;
    king.add(crossH);
    king.position.set(-0.3, 0.1, 0.14);
    root.add(king);

    // Carved Obsidian Queen / Rook companion
    const qPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.28, 0),
      new THREE.Vector2(0.26, 0.1),
      new THREE.Vector2(0.19, 0.22),
      new THREE.Vector2(0.13, 0.54),
      new THREE.Vector2(0.21, 0.66),
      new THREE.Vector2(0.15, 0.74),
      new THREE.Vector2(0.24, 1.0),
      new THREE.Vector2(0.12, 1.06),
      new THREE.Vector2(0, 1.08),
    ];
    const queen = new THREE.Group();
    const qBody = new THREE.Mesh(new THREE.LatheGeometry(qPts, 28), darkMat);
    qBody.castShadow = true;
    queen.add(qBody);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 16), brassMat);
    orb.position.y = 1.14;
    queen.add(orb);
    const qRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 10, 24), brassMat);
    qRing.rotation.x = Math.PI / 2;
    qRing.position.y = 0.67;
    queen.add(qRing);
    queen.position.set(0.32, 0.1, -0.14);
    root.add(queen);

    return root;
  }

  private buildPoolSculpture(renderer: THREE.WebGLRenderer, brassMat: THREE.Material): THREE.Group {
    const root = new THREE.Group();
    const feltTex = createFeltTexture(renderer, 'emerald');
    const walnutTex = createWalnutTexture(renderer, 0);

    // Mini billiard felt table top with mahogany rails
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(1.72, 0.18, 1.24),
      new THREE.MeshStandardMaterial({ map: walnutTex, roughness: 0.32, metalness: 0.1 })
    );
    frame.position.y = 0.1;
    frame.castShadow = true;
    frame.receiveShadow = true;
    root.add(frame);

    const cloth = new THREE.Mesh(
      new THREE.BoxGeometry(1.48, 0.04, 1.0),
      new THREE.MeshStandardMaterial({ map: feltTex, roughness: 0.85, metalness: 0.0 })
    );
    cloth.position.y = 0.19;
    cloth.receiveShadow = true;
    root.add(cloth);

    // 4 gloss clearcoat billiard balls (8-ball, 1-yellow, 3-red, cue)
    const ballGeo = new THREE.SphereGeometry(0.15, 24, 24);
    const specs: [number, number, number][] = [
      [8, 0, 0],
      [1, -0.26, -0.16],
      [3, 0.26, -0.16],
      [0, 0.08, 0.34],
    ];
    for (const [num, bx, bz] of specs) {
      const tex = createPoolBallTexture(renderer, num, false);
      const ball = new THREE.Mesh(
        ballGeo,
        new THREE.MeshPhysicalMaterial({
          map: tex,
          roughness: 0.09,
          metalness: 0.02,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
        })
      );
      ball.position.set(bx, 0.36, bz);
      ball.rotation.y = -Math.PI / 2;
      ball.castShadow = true;
      root.add(ball);
    }

    // Angled 3D Maple & Ebony Cue Stick
    const cue = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.028, 1.1, 14),
      new THREE.MeshStandardMaterial({ color: 0xf2dbb0, roughness: 0.28 })
    );
    shaft.rotation.z = Math.PI / 2;
    shaft.position.x = 0.55;
    cue.add(shaft);
    const joint = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.029, 0.05, 14), brassMat);
    joint.rotation.z = Math.PI / 2;
    joint.position.x = 1.1;
    cue.add(joint);
    const butt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.029, 0.038, 0.65, 14),
      new THREE.MeshStandardMaterial({ color: 0x26140c, roughness: 0.32 })
    );
    butt.rotation.z = Math.PI / 2;
    butt.position.x = 1.44;
    cue.add(butt);
    cue.position.set(0.28, 0.44, 0.44);
    cue.rotation.set(0, -0.58, 0.16);
    root.add(cue);

    return root;
  }

  private buildGolfSculpture(renderer: THREE.WebGLRenderer, brassMat: THREE.Material): THREE.Group {
    const root = new THREE.Group();
    const greenTex = createFeltTexture(renderer, 'turf');

    // Tiered golf green mound
    const mound = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 1.04, 0.24, 36),
      new THREE.MeshStandardMaterial({ map: greenTex, roughness: 0.78, metalness: 0.02 })
    );
    mound.position.y = 0.12;
    mound.receiveShadow = true;
    root.add(mound);

    // Golden sand bunker crescent
    const bunker = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.36, 0.04, 24),
      new THREE.MeshStandardMaterial({ color: 0xe6cb92, roughness: 0.92 })
    );
    bunker.scale.set(1.2, 1, 0.7);
    bunker.position.set(-0.46, 0.23, 0.36);
    root.add(bunker);

    // Cup & fluttering brass flagstick
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.03, 20),
      new THREE.MeshBasicMaterial({ color: 0x0b0a09 })
    );
    cup.position.set(0.18, 0.235, -0.1);
    root.add(cup);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 1.35, 10), brassMat);
    pole.position.set(0.18, 0.9, -0.1);
    pole.castShadow = true;
    root.add(pole);

    const flagGeo = new THREE.PlaneGeometry(0.46, 0.28, 8, 2);
    flagGeo.translate(0.23, 0, 0);
    const flag = new THREE.Mesh(
      flagGeo,
      new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.55, side: THREE.DoubleSide })
    );
    flag.position.set(0.18, 1.42, -0.1);
    this.flagMesh = flag;
    root.add(flag);

    // Dimpled golf ball on wooden tee
    const tee = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.01, 0.14, 10),
      new THREE.MeshStandardMaterial({ color: 0xdab276, roughness: 0.5 })
    );
    tee.position.set(-0.18, 0.3, 0.36);
    root.add(tee);

    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 24, 24),
      new THREE.MeshPhysicalMaterial({ color: 0xfbf8f2, roughness: 0.22, clearcoat: 0.7 })
    );
    ball.position.set(-0.18, 0.44, 0.36);
    ball.castShadow = true;
    root.add(ball);

    // Composite 4-part pine tree
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.08, 0.4, 10),
      new THREE.MeshStandardMaterial({ color: 0x4f311d, roughness: 0.85 })
    );
    trunk.position.y = 0.2;
    tree.add(trunk);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6d2c, roughness: 0.72 });
    for (let k = 0; k < 3; k++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32 - k * 0.07, 0.42, 12), leafMat);
      cone.position.y = 0.5 + k * 0.24;
      cone.castShadow = true;
      tree.add(cone);
    }
    tree.position.set(-0.56, 0.24, -0.34);
    root.add(tree);

    return root;
  }

  public setMode(mode: 'title' | 'menu'): void {
    this.viewMode = mode;
    this.updateTargets();
  }

  public focusGame(id: HubGameId): void {
    this.focusedGame = id;
    const idx = GAME_ORDER.indexOf(id);
    this.carouselRotTarget = -(idx / 4) * Math.PI * 2;
    this.updateTargets();
  }

  private updateTargets(): void {
    if (this.viewMode === 'title') {
      this.camPosTarget.set(0, 3.2, 8.8);
      this.camLookTarget.set(0, 1.05, 0);
    } else {
      // Frame the active 3D sculpture cleanly in the upper-right / center stage
      this.camPosTarget.set(0.35, 2.25, 6.25);
      this.camLookTarget.set(0, 0.95, 2.4);
    }
  }

  private onPointerMove = (e: PointerEvent) => {
    this.pointerX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.pointerY = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
  };

  private onResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.studio.renderer.setSize(w, h, false);
  }

  private tick = (): void => {
    if (!this.active) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const t = now / 1000;

    if (this.viewMode === 'title') {
      this.carousel.rotation.y += dt * 0.18;
    } else {
      // Shortest angular path to target rotation
      let diff = this.carouselRotTarget - this.carousel.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.carousel.rotation.y += diff * (1 - Math.exp(-5.5 * dt));
    }

    // Gentle plinth idle rotation
    GAME_ORDER.forEach((id, i) => {
      const p = this.plinths[id];
      const baseAngle = (i / 4) * Math.PI * 2;
      const spin = this.viewMode === 'menu' && id === this.focusedGame ? Math.sin(t * 0.7) * 0.35 : 0;
      p.rotation.y = THREE.MathUtils.damp(p.rotation.y, baseAngle + spin, 4, dt);
    });

    if (this.dartWheelGroup) {
      this.dartWheelGroup.rotation.z = t * 0.32;
    }
    if (this.flagMesh) {
      const pos = this.flagMesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        pos.setZ(i, Math.sin(x * 10 - t * 6.5) * 0.045 * x);
      }
      pos.needsUpdate = true;
    }

    // Floating sunlit dust motes
    for (let i = 0; i < this.moteData.length; i++) {
      const m = this.moteData[i];
      const y = ((m.y + t * m.sp) % 5.6) + 0.25;
      this.dummy.position.set(m.x + Math.sin(t * 0.5 + m.ph) * 0.35, y, m.z + Math.cos(t * 0.4 + m.ph) * 0.35);
      this.dummy.scale.setScalar(m.s * (0.7 + 0.3 * Math.sin(t * 2 + m.ph)));
      this.dummy.updateMatrix();
      this.motes.setMatrixAt(i, this.dummy.matrix);
    }
    this.motes.instanceMatrix.needsUpdate = true;

    // Damped camera parallax
    const px = this.camPosTarget.x + this.pointerX * 0.38;
    const py = this.camPosTarget.y - this.pointerY * 0.18;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, px, 4.5, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, py, 4.5, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camPosTarget.z, 4.5, dt);

    this.camLookCurrent.x = THREE.MathUtils.damp(this.camLookCurrent.x, this.camLookTarget.x, 4.5, dt);
    this.camLookCurrent.y = THREE.MathUtils.damp(this.camLookCurrent.y, this.camLookTarget.y, 4.5, dt);
    this.camLookCurrent.z = THREE.MathUtils.damp(this.camLookCurrent.z, this.camLookTarget.z, 4.5, dt);
    this.camera.lookAt(this.camLookCurrent);

    this.studio.renderer.render(this.studio.scene, this.camera);
    scheduleNextFrame(
      this.studio.renderer,
      this.tick,
      (id) => (this.frameId = id),
      () => this.active
    );
  };

  public dispose(): void {
    this.active = false;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('pointermove', this.onPointerMove);
    this.ro.disconnect();
    this.studio.dispose();
  }
}
