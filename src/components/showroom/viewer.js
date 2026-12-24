import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildObject } from './objects';
import { cpu } from './software';

function disposeModel(model) {
  const materials = new Set();
  model.traverse((o) => {
    if (o.isMesh) {
      if (!o.userData.sharedGeometry) o.geometry.dispose();
      materials.add(o.material);
    }
  });
  materials.forEach((m) => m.dispose());
}

export function createViewer(canvas, onLost, onBusy = (_busy) => {}) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true });
  const renderer = gl ? new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true }) : cpu(canvas);
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-2, 2, 2, -2, 0.1, 80);
  const rig = new T.Group();
  scene.add(rig);
  let env;
  if (gl) {
    const pm = new T.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    env = pm.fromScene(room, 0.035);
    scene.environment = env.texture;
    scene.environmentIntensity = 0.65;
    room.dispose();
    pm.dispose();
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.13;
  }
  const key = new T.DirectionalLight(0xffe5cd, 2.42),
    rim = new T.DirectionalLight(0xffe8c4, 3.48);
  key.position.set(-3, 4, 3);
  rim.position.set(3, 3, -3);
  scene.add(key, rim, new T.HemisphereLight(0xfffbf4, 0xae8c79, 0.93));
  camera.position.set(0, 1.02, 12);
  camera.lookAt(0, 0, 0);
  let avatar, sequence = 0;
  let active,
    frame = 0,
    zoom = 1,
    angle = 0,
    tilt = 0,
    alive = true,
    kind = 0;
  const draw = () => {
    frame = 0;
    if (!alive || !active) return;
    rig.rotation.set(tilt, angle, 0, 'XYZ');
    const height = canvas.clientHeight,
      width = canvas.clientWidth;
    if (!width || !height) return;
    const h = Math.max(2.02, ((kind === 0 ? 0.91 : 2.18) * height) / width) / zoom;
    camera.top = h;
    camera.bottom = -h;
    camera.right = (h * width) / height;
    camera.left = -camera.right;
    const elevation = kind === 0 ? 0 : 1.02;
    camera.position.y = elevation + (zoom - 1) * (kind === 0 ? 1.63 : 0);
    camera.lookAt(0, camera.position.y - elevation, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };
  const redraw = () => {
    if (!frame && alive) frame = requestAnimationFrame(draw);
  };
  const portraits = new Map();
  function portrait(male) {
    const url = male ? '/studio/m4.webp' : '/studio/m0.webp';
    if (!portraits.has(url)) {
      const texture = new T.TextureLoader().load(url, redraw, undefined, () => {
        if (alive && kind === 0) onLost();
      });
      texture.colorSpace = T.SRGBColorSpace;
      portraits.set(url, texture);
    }
    return portraits.get(url);
  }
  function resize() {
    if (canvas.clientWidth && canvas.clientHeight)
      renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    redraw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  function lost(e) {
    e.preventDefault();
    onLost();
  }
  canvas.addEventListener('webglcontextlost', lost);
  function reset() {
    angle = kind === 0 ? 0 : -0.46;
    tilt = 0;
    zoom = 1;
    redraw();
  }
  // Cache the geometry only for this stage. A delayed download must never
  // replace a more recent selection or draw after the dialog has closed.
  function releaseAvatar(base) {
    base.traverse(o => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      o.material.map?.dispose();
      o.material.map?.image?.close?.();
      o.material.dispose();
    });
  }
  return {
    async update(next, look) {
      const ticket = ++sequence;
      try {
        let model;
        if (next === 0 && !look.male) {
          onBusy(true);
          const { loadAvatar, dressAvatar } = await import('./garments');
          if (!alive || sequence !== ticket) return;
          avatar ??= loadAvatar();
          const base = await avatar;
          if (!alive || sequence !== ticket) return;
          model = dressAvatar(base, look);
        } else {
          model = buildObject(next, next === 0 ? { ...look, portrait: portrait(true) } : look);
        }
        if (active) {
          rig.remove(active);
          disposeModel(active);
        }
        active = model;
        rig.add(model);
        if (kind !== next) {
          kind = next;
          reset();
        }
        onBusy(false);
        redraw();
      } catch {
        if (alive && ticket === sequence) onLost();
      }
    },
    inspect(side) {
      angle = side * Math.PI / 2;
      tilt = 0;
      zoom = 1;
      redraw();
    },
    rotate(x, y = 0) {
      angle += x;
      tilt = T.MathUtils.clamp(tilt + y, -0.53, 0.56);
      redraw();
    },
    zoom(amount) {
      zoom = T.MathUtils.clamp(zoom + amount, 0.8, 1.85);
      redraw();
    },
    reset,
    dispose() {
      alive = false;
      canvas.removeEventListener('webglcontextlost', lost);
      observer.disconnect();
      cancelAnimationFrame(frame);
      if (active) disposeModel(active);
      avatar?.then(releaseAvatar, () => {});
      portraits.forEach((t) => t.dispose());
      env?.dispose();
      renderer.dispose();
    },
  };
}
