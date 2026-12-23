import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const isSoftwareGl: boolean = (() => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
})();

export interface StudioContext {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  envTexture: THREE.Texture;
  dispose: () => void;
}

export function createStudioRenderer(container: HTMLElement, bgHex = 0x16100c, fogDensity = 0): StudioContext {
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const w = Math.max(1, container.clientWidth);
  const h = Math.max(1, container.clientHeight);
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(bgHex);
  if (fogDensity > 0) {
    scene.fog = new THREE.FogExp2(bgHex, fogDensity);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRt = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRt.texture;
  pmrem.dispose();

  const dispose = () => {
    disposeSceneObjects(scene);
    envRt.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  };

  return { renderer, scene, envTexture: envRt.texture, dispose };
}

export function scheduleNextFrame(
  renderer: THREE.WebGLRenderer,
  tick: () => void,
  setId: (id: number) => void,
  isActive: () => boolean
): void {
  if (!isActive()) return;
  if (!isSoftwareGl) {
    setId(requestAnimationFrame(tick));
    return;
  }
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if (!gl || typeof gl.fenceSync !== 'function') {
    setId(window.setTimeout(tick, 80));
    return;
  }
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    if (!isActive()) {
      if (sync) gl.deleteSync(sync);
      return;
    }
    const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
    if (state === gl.UNSIGNALED) {
      setId(window.setTimeout(poll, 5));
    } else {
      if (sync) gl.deleteSync(sync);
      setId(window.setTimeout(tick, 80));
    }
  };
  setId(window.setTimeout(poll, 5));
}

export function disposeSceneObjects(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        materials.add(m);
        for (const val of Object.values(m)) {
          if (val && (val as THREE.Texture).isTexture) {
            textures.add(val as THREE.Texture);
          }
        }
      }
    }
  });

  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  textures.forEach((t) => t.dispose());
}

// Seeded PRNG for deterministic procedural textures
function seeded(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export function createWalnutTexture(renderer: THREE.WebGLRenderer, warmTint = 0): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rand = seeded(101 + warmTint * 17);

  ctx.fillStyle = warmTint ? '#4d2b18' : '#3d2213';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 160; i++) {
    const y = rand() * 512;
    const h = 1 + rand() * 7;
    const tone = rand();
    ctx.fillStyle =
      tone > 0.65
        ? `rgba(115, 68, 36, ${0.18 + rand() * 0.2})`
        : `rgba(28, 13, 6, ${0.22 + rand() * 0.25})`;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 64) {
      ctx.lineTo(x, y + Math.sin(x * 0.018 + i) * (2 + rand() * 4));
    }
    ctx.lineTo(512, y + h);
    ctx.lineTo(0, y + h);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

export function createMarbleTexture(
  renderer: THREE.WebGLRenderer,
  variant: 'ivory' | 'obsidian'
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rand = seeded(variant === 'ivory' ? 303 : 707);

  ctx.fillStyle = variant === 'ivory' ? '#ede4d3' : '#252126';
  ctx.fillRect(0, 0, 512, 512);

  // Soft cloudy mottling
  for (let i = 0; i < 60; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 30 + rand() * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const col =
      variant === 'ivory'
        ? rand() > 0.5
          ? 'rgba(255,249,238,0.18)'
          : 'rgba(182,163,134,0.16)'
        : rand() > 0.5
        ? 'rgba(65,58,72,0.18)'
        : 'rgba(12,10,14,0.22)';
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine mineral veins
  for (let v = 0; v < 14; v++) {
    let x = rand() * 512;
    let y = rand() * 512;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 14; s++) {
      x += (rand() - 0.35) * 48;
      y += (rand() - 0.35) * 48;
      ctx.lineTo(x, y);
    }
    ctx.strokeStyle =
      variant === 'ivory'
        ? `rgba(176, 146, 98, ${0.14 + rand() * 0.16})`
        : `rgba(222, 178, 96, ${0.12 + rand() * 0.16})`;
    ctx.lineWidth = 0.8 + rand() * 1.8;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

export function createFeltTexture(
  renderer: THREE.WebGLRenderer,
  variant: 'emerald' | 'royal' | 'turf'
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rand = seeded(variant === 'turf' ? 808 : 505);

  if (variant !== 'turf') {
    const g = ctx.createRadialGradient(256, 256, 30, 256, 256, 360);
    g.addColorStop(0, variant === 'royal' ? '#2b6fc4' : '#168761');
    g.addColorStop(1, variant === 'royal' ? '#123f7d' : '#0c5c40');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
  } else {
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? '#349c48' : '#2c8a3e';
      ctx.fillRect(i * 64, 0, 64, 512);
    }
  }

  // Fine woven fiber grain
  const img = ctx.getImageData(0, 0, 512, 512);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * 14;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(10, 6, 3, 0.58)');
  g.addColorStop(0.55, 'rgba(10, 6, 3, 0.22)');
  g.addColorStop(1, 'rgba(10, 6, 3, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

export function createPoolBallTexture(
  renderer: THREE.WebGLRenderer,
  num: number,
  foot: boolean
): THREE.CanvasTexture {
  const COLORS = [
    '#f6f1e4',
    '#f5bd1f',
    '#1f56d4',
    '#d92b32',
    '#6f30a8',
    '#f2741b',
    '#138a46',
    '#821d26',
    '#161518',
  ];
  const col = num === 0 ? COLORS[0] : num === 8 ? COLORS[8] : COLORS[num > 8 ? num - 8 : num];
  const stripe = num > 8;

  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = stripe || num === 0 ? '#f6f1e4' : col;
  ctx.fillRect(0, 0, 512, 256);

  if (stripe) {
    ctx.fillStyle = col;
    ctx.fillRect(0, 62, 512, 132);
  }

  if (foot) {
    ctx.fillStyle = num === 0 ? '#18181b' : stripe ? 'rgba(20,20,22,0.52)' : 'rgba(255,255,255,0.45)';
    const pts = [
      [64, 64],
      [192, 64],
      [320, 64],
      [448, 64],
      [128, 192],
      [256, 192],
      [384, 192],
      [0, 192],
      [512, 192],
    ];
    for (const [px, py] of pts) {
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
        const rx = px + Math.cos(a) * 26;
        const ry = py + Math.sin(a) * 26;
        if (k === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  if (num > 0) {
    // Draw number circle on both sides of the sphere equator so it's always clearly visible
    for (const cx of [128, 384]) {
      ctx.fillStyle = '#fbf7ee';
      ctx.beginPath();
      ctx.arc(cx, 128, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.18)';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#141210';
      ctx.font = '800 44px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(num), cx, 131);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}
