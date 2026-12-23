// Alaya's original showroom objects, built locally without remote meshes or textures.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { couture } from './couture';
export function buildObject(kind, look) {
  const root = new T.Group(),
    mats = new Map();
  const V = T.Vector3,
    pi = Math.PI;
  function obj(geo, col, x = 0, y = 0, z = 0, metal = 0, parent = root) {
    let k = col + ':' + metal;
    if (typeof col === 'string' && !mats.has(k))
      mats.set(k, new T.MeshStandardMaterial({ color: col, roughness: metal ? 0.27 : 0.63, metalness: metal }));
    let m = new T.Mesh(geo, typeof col === 'string' ? mats.get(k) : col);
    parent.add(m);
    m.position.set(x, y, z);
    return m;
  }
  const box = (w, h, d, r, ...a) =>
    obj(r ? new RoundedBoxGeometry(w, h, d, 3, r) : new T.BoxGeometry(w, h, d), ...a);
  function cyl(r, h, col, x, y, z, metal = 0, face = false, p = root) {
    let m = obj(new T.CylinderGeometry(r, r, h, 56), col, x, y, z, metal, p);
    if (face) m.rotation.x = pi / 2;
    return m;
  }
  function ball(w, h, d, col, x, y, z, metal = 0) {
    let m = obj(new T.SphereGeometry(1, 32, 24), col, x, y, z, metal);
    m.scale.set(w, h, d);
    return m;
  }
  function tube(pts, r, col, metal = 0) {
    return obj(
      new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((a) => new V(...a))), 36, r, 10, false),
      col,
      0,
      0,
      0,
      metal,
    );
  }
  function tor(r, h, col, x, y, z, metal = 0) {
    return obj(new T.TorusGeometry(r, h, 16, 64), col, x, y, z, metal);
  }
  const charcoal = '#202023',
    gold = '#c19a62',
    white = '#f8f3e9',
    silver = '#aaa8a4',
    leather = '#924720',
    ink = '#12161e';
  const light = new T.MeshBasicMaterial({ color: 0xffedc3 });
  function collectionObject(id) {
    const sage = '#6e7958',
      oak = '#c88d53',
      dark = '#432920',
      red = '#8c2432',
      copper = '#ce7d48';
    if (id === 14) phone();
    else if (id === 51) machine();
    else if (id === 28) {
      for (let i = 0; i < 2; i++) {
        let x = i ? 0.47 : -0.46,
          y = i ? -0.87 : 0.13,
          r = i ? 0.39 : 0.57,
          h = i ? 1.83 : 3.02;
        cyl(r, h, i ? '#b59674' : sage, x, y + 0.22, 0);
        for (let j = 1; j < 7; j++)
          cyl((r * j) / 7, 0.018, i ? '#7c624b' : '#47523c', x, y + 0.22 + h / 2 + j * 0.009, 0);
        for (let s of [-1, 1]) cyl(r + 0.017, 0.17, dark, x, y + 0.22 + s * h * 0.29, 0);
      }
    } else if (id === 35) {
      cyl(1.26, 0.27, oak, 0, -1.43, 0);
      cyl(0.155, 2.54, oak, 0, -0.04, 0);
      ['#8e7353', '#6b8989', '#e5b868', '#cc7b64', '#dca980'].forEach((color, k) => {
        let r = 1.19 - k * 0.134;
        obj(
          new T.LatheGeometry(
            Array.from(
              { length: 21 },
              (_, i) =>
                new T.Vector2(
                  0.18 + (r - 0.18) * (0.5 + 0.5 * Math.cos((pi * i) / 10)),
                  0.245 * Math.sin((pi * i) / 10),
                ),
            ),
            48,
          ),
          color,
          0,
          -1.08 + 0.485 * k,
          0,
        );
      });
      ball(0.447, 0.447, 0.447, oak, 0, 1.36, 0);
    } else if (id === 39) {
      box(2.08, 2.78, 1.32, 0.44, sage, 0, -0.13, 0);
      box(2.16, 0.77, 1.46, 0.3, '#596444', 0, 0.82, 0.09);
      box(1.69, 1.25, 0.52, 0.22, '#73805c', 0, -0.76, 0.61);
      tube(
        [
          [-0.36, 1.12, 0],
          [-0.3, 1.51, 0],
          [0.3, 1.51, 0],
          [0.36, 1.12, 0],
        ],
        0.072,
        dark,
      );
      for (let s of [-1, 1]) {
        let x = s * 0.552;
        box(0.14, 1.87, 0.08, 0.03, dark, x, 0.26, 0.86);
        box(0.22, 0.32, 0.115, 0.05, charcoal, x, 0.26, 0.91);
        box(0.125, 0.175, 0.051, 0.01, gold, x, 0.26, 0.96, 0.8);
        box(0.47, 1.13, 1.04, 0.21, '#586243', s * 1, -0.76, 0);
        tube(
          [
            [x, 0.84, -0.54],
            [x, 0.44, -1],
            [x, -0.84, -0.99],
            [s * 0.8, -1.29, -0.56],
          ],
          0.143,
          '#424b36',
        );
      }
    } else if (id === 40) {
      tor(1.31, 0.18, charcoal, 0, 0, 0);
      for (let s of [-1, 1]) {
        let arc = obj(new T.TorusGeometry(1.31, 0.188, 12, 28, 0.96), leather);
        arc.rotation.z = s > 0 ? -0.48 : pi - 0.48;
        for (let a of [-0.48, 0.48]) {
          let ring = tor(0.19, 0.018, gold, s * 1.31 * Math.cos(a), 1.31 * Math.sin(a), 0, 0.6);
          ring.rotation.x = pi / 2;
          ring.rotation.y = a * s;
        }
        for (let j = 0; j < 26; j++) {
          let a = -0.45 + j * 0.036;
          ball(0.015, 0.014, 0.013, dark, s * 1.31 * Math.cos(a), 1.31 * Math.sin(a), 0.188);
        }
      }
    } else if (id === 42) {
      cyl(0.765, 1.47, '#cfb898', 0, -0.84, 0);
      tor(0.739, 0.052, white, 0, -0.107, 0).rotation.x = pi / 2;
      cyl(0.662, 0.02, dark, 0, -0.095, 0);
      for (let j = 0; j < 10; j++) {
        let u = (2 * pi * j) / 10,
          g = new T.Group();
        root.add(g);
        let l = 1.83 + 0.26 * Math.sin(9 * j);
        g.position.set(0.39 * Math.cos(u), -0.53, 0.39 * Math.sin(u));
        g.rotation.z = -0.36 * Math.cos(u);
        g.rotation.x = 0.28 * Math.sin(u);
        cyl(0.043, l, [oak, red, charcoal][j % 3], 0, l / 2, 0, 0, false, g);
        cyl(0.061, 0.31, gold, 0, l, 0, 0.79, false, g);
        obj(new T.ConeGeometry(0.079, 0.41, 16), j % 2 ? dark : copper, 0, l + 0.346, 0, 0, g);
      }
    } else if (id === 44) {
      box(1.66, 1.06, 1, 0.185, '#828784', 0.21, 0.72, 0, 0.58);
      box(0.43, 1.03, 0.95, 0.16, ink, 1.025, 0.72, 0);
      box(0.58, 1.69, 0.68, 0.16, charcoal, 0.39, -0.337, 0).rotation.z = 0.16;
      box(0.27, 0.36, 0.42, 0.055, red, -0.025, -0.02, 0);
      box(1.24, 0.51, 1, 0.12, ink, 0.5, -1.23, 0);
      box(1.08, 0.115, 0.95, 0.055, red, 0.5, -1.32, 0);
      for (let [x, r, l, color] of [
        [-0.56, 0.468, 0.37, charcoal],
        [-0.878, 0.346, 0.47, silver],
        [-1.145, 0.213, 0.208, ink],
        [-1.46, 0.073, 0.46, silver],
      ]) {
        cyl(r, l, color, x, 0.72, 0, 0.56).rotation.z = pi / 2;
      }
      for (let s of [-1, 1])
        for (let j = 0; j < 5; j++) box(0.048, 0.29, 0.026, 0.01, ink, 0.43 + 0.085 * j, 0.83, 0.5 * s);
    } else if (id === 47) {
      obj(new T.CylinderGeometry(0.91, 0.63, 1.55, 48), '#c1b29e', 0, -0.815, 0);
      cyl(0.824, 0.04, dark, 0, -0.06, 0);
      tor(0.897, 0.055, '#ece1ce', 0, -0.055, 0).rotation.x = pi / 2;
      for (let k = 0; k < 29; k++) {
        let a = k * 2.4,
          r = 0.5 + (k % 5) / 6,
          h = 0.7 + 0.88 * (1 - k / 29);
        let leaf = ball(
          0.24,
          h * 0.56,
          0.055,
          ['#627855', '#3c5332', '#6a8042'][k % 3],
          r * 0.55 * Math.sin(a),
          h * 0.42,
          r * 0.55 * Math.cos(a),
        );
        leaf.rotation.order = 'YXZ';
        leaf.rotation.y = a;
        leaf.rotation.x = 0.1 + (1.1 * k) / 29;
      }
    } else if (id === 53) {
      let points = Array.from({ length: 64 }, (_, i) => {
        let a = (2 * pi * i) / 64;
        return new V(1.07 * Math.cos(a), 1.13 * Math.sin(a), 0.58 * Math.sin(2 * a));
      });
      obj(new T.TubeGeometry(new T.CatmullRomCurve3(points, true), 96, 0.344, 20, true), white, 0, 0.04, 0, 0.12);
      cyl(0.88, 0.195, '#c8a781', 0, -1.519, 0, 0.48);
    } else if (id === 54) {
      box(2.24, 1.95, 2.12, 0.06, white, 0, -0.49, 0);
      box(2.32, 0.43, 2.21, 0.047, '#e3d4b9', 0, 0.59, 0);
      box(0.305, 2.31, 2.259, 0.016, red, 0, -0.31, 0, 0.25);
      box(2.36, 2.33, 0.305, 0.013, red, 0, -0.308, 0, 0.27);
      ball(0.205, 0.164, 0.232, red, 0, 0.923, 0);
      for (let s of [-1, 1]) {
        let bow = tube(
          [
            [0, 0.926, 0],
            [s * 0.44, 1.348, 0],
            [s * 0.862, 1.346, 0],
            [s * 0.79, 1.043, 0],
            [0, 0.92, 0],
          ],
          0.07,
          red,
          0.17,
        );
        bow.scale.z = 2.6;
      }
    } else accessory(id);
  }
  function phone() {
    let rose = '#ddbaaa';
    box(1.68, 3.38, 0.21, 0.11, rose, 0, 0, 0, 0.78);
    box(1.61, 3.31, 0.08, 0.045, '#eccabd', 0, 0, 0.086, 0.3);
    box(0.92, 0.96, 0.12, 0.08, rose, -0.3, 1.13, 0.17, 0.62);
    for (let [x, y] of [
      [-0.5, 1.35],
      [-0.5, 0.91],
      [-0.1, 1.13],
    ]) {
      cyl(0.203, 0.12, silver, x, y, 0.255, 0.95, true);
      cyl(0.175, 0.045, ink, x, y, 0.327, 0.48, true);
      cyl(0.102, 0.02, '#151b28', x, y, 0.355, 0.9, true);
      ball(0.035, 0.035, 0.009, '#8ca3c6', x - 0.03, y + 0.04, 0.37, 0.5);
    }
    cyl(0.069, 0.02, white, -0.09, 1.45, 0.25, 0.2, true);
    cyl(0.052, 0.02, ink, -0.09, 0.8, 0.25, 0.3, true);
    box(1.62, 3.31, 0.075, 0.04, ink, 0, 0, -0.086, 0.45);
    box(1.53, 3.21, 0.016, 0.01, '#273543', 0, 0, -0.129, 0.72);
    box(0.46, 0.082, 0.025, 0.02, ink, 0, 1.49, -0.143);
    for (let s of [-1, 1]) box(0.041, 0.48, 0.085, 0.018, rose, s * 0.849, 0.48, 0, 0.85);
    box(0.34, 0.025, 0.081, 0.01, ink, 0, -1.69, 0);
  }
  function machine() {
    box(2.42, 3.08, 2.25, 0.085, '#eeece7', 0, 0, 0, 0.26);
    box(2.38, 0.53, 0.1, 0.035, white, 0, 1.18, 1.117, 0.16);
    box(1.04, 0.28, 0.065, 0.025, charcoal, 0.57, 1.17, 1.18, 0.48);
    for (let j = 0; j < 5; j++) box(0.042, 0.032, 0.016, 0, light, 0.23 + j * 0.17, 1.17, 1.22);
    box(0.64, 0.37, 0.045, 0.015, '#d6d4cf', -0.83, 1.18, 1.18, 0.22);
    box(0.45, 0.04, 0.028, 0.01, silver, -0.83, 1.08, 1.21, 0.8);
    cyl(0.196, 0.17, silver, -0.24, 1.18, 1.23, 0.86, true);
    cyl(0.16, 0.04, white, -0.24, 1.18, 1.32, 0.2, true);
    cyl(0.976, 0.16, ink, 0, -0.23, 1.17, 0.33, true);
    tor(0.87, 0.087, silver, 0, -0.23, 1.29, 0.94);
    tor(0.717, 0.095, charcoal, 0, -0.23, 1.3, 0.64);
    ball(0.67, 0.67, 0.108, '#25313c', 0, -0.23, 1.31, 0.83);
    box(0.35, 0.24, 0.04, 0.02, '#e6e3df', 0.83, -1.31, 1.13, 0.25);
    for (let s of [-1, 1]) {
      for (let j = 0; j < 6; j++) box(0.03, 1.86, 0.052, 0.015, '#cccac6', s * 1.21, -0.1, -0.76 + j * 0.3, 0.25);
      for (let k of [-1, 1]) cyl(0.124, 0.125, charcoal, s * 0.91, -1.57, k * 0.85);
    }
    cyl(0.32, 0.1, silver, 0, 0.74, -1.13, 0.64, true);
    tube(
      [
        [0, 0.74, -1.14],
        [0.6, 0.31, -1.29],
        [0.65, -0.95, -1.21],
        [0.27, -1.28, -1.23],
      ],
      0.045,
      silver,
    );
  }
  function bag(x, y, z, s, color) {
    let g = new T.Group();
    root.add(g);
    let a = root.children.length;
    box(2.66, 1.59, 1, 0.16, color, 0, 0, 0);
    box(2.6, 0.63, 1.035, 0.095, color, 0, 0.52, 0);
    box(0.39, 0.27, 0.095, 0.02, gold, 0, 0.235, 0.54, 0.91);
    tube(
      [
        [-0.66, 0.8, 0],
        [-0.48, 1.51, 0],
        [0, 1.68, 0],
        [0.48, 1.51, 0],
        [0.66, 0.8, 0],
      ],
      0.069,
      color,
    );
    for (let sign of [-1, 1]) {
      box(0.14, 0.38, 0.18, 0.035, gold, sign * 0.66, 0.79, 0, 0.74);
      box(0.2, 1.46, 0.08, 0.025, color, sign * 1.02, 0, 0.5);
    }
    root.children.slice(a).forEach((c) => g.add(c));
    g.scale.setScalar(s);
    g.position.set(x, y, z);
  }
  function accessory(kind) {
    // Variants: the scene's colour follows the look the visitor last chose
    // (deterministic palette pick), so the same room can show several
    // finishes instead of one fixed generic shape.
    const variantPalette = ['#8e7353', '#6b8989', '#cc7b64', '#52705a', '#517ba7', '#b59674'];
    const seed = (look && typeof look.color === 'string' ? look.color : '') + ':' + kind;
    let hash = 0; for (const c of seed) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
    const variant = variantPalette[hash % variantPalette.length];
    if (kind === 48) {
      box(2.08, 2.72, 1.18, 0.22, variant, 0, -0.13, 0, 0.84);
      for (let s of [-1, 1]) {
        for (let i = -4; i <= 4; i++) box(0.069, 2.44, 0.052, 0.025, silver, i * 0.21, -0.13, 0.584 * s, 0.82);
        box(0.08, 0.79, 0.1, 0.028, silver, s * 0.41, 1.47, -0.38, 0.78);
        for (let j of [-1, 1]) ball(0.14, 0.18, 0.14, ink, s * 0.77, -1.57, 0.36 * j);
      }
      box(0.96, 0.13, 0.18, 0.06, ink, 0, 1.87, -0.38);
    } else if (kind === 25) {
      box(2.12, 2.47, 0.95, 0.16, variant, 0, -0.3, 0, 0.42);
      box(1.88, 2.21, 0.69, 0.12, '#ca7025', 0, -0.28, 0, 0.35);
      cyl(0.32, 0.37, gold, 0, 1.08, 0, 0.93);
      box(1.23, 0.62, 0.85, 0.06, gold, 0, 1.5, 0, 0.9);
    } else if (kind === 50) {
      tube(
        [
          [-1.3, -0.3, 0],
          [-1.34, 0.74, 0],
          [-0.82, 1.44, 0],
          [0, 1.64, 0],
          [0.82, 1.44, 0],
          [1.34, 0.74, 0],
          [1.3, -0.3, 0],
        ],
        0.137,
        ink,
      );
      for (let s of [-1, 1]) {
        ball(0.42, 0.85, 0.68, charcoal, s * 0.93, -0.57, 0);
        ball(0.32, 0.82, 0.67, silver, s * 1.26, -0.57, 0, 0.87);
        box(0.125, 0.68, 0.17, 0.044, silver, s * 1.38, 0.18, 0, 0.89);
      }
    } else if (kind === 30) {
      cyl(1.04, 0.3, leather, 0, -1.09, 0);
      ball(1.45, 0.49, 1.28, white, 0, -0.68, 0);
      ball(1.42, 1.24, 0.5, white, 0, 0.14, -0.83);
      for (let s of [-1, 1]) ball(0.41, 0.64, 1.06, white, s * 1.17, -0.15, 0);
    } else {
      // Unknown kind: an explicit empty plinth, never a disguised product.
      cyl(1.15, 0.22, charcoal, 0, -1.35, 0);
      cyl(0.16, 2.5, silver, 0, -0.1, 0);
      cyl(1.15, 0.22, charcoal, 0, 1.25, 0);
    }
  }

  if (kind === 0) couture({ root, look, ball, box, tor, tube, obj, bag });
  else collectionObject(kind);
  light.dispose();
  const bounds = new T.Box3().setFromObject(root),
    size = bounds.getSize(new V()),
    center = bounds.getCenter(new V());
  const scale = 3.62 / Math.max(size.x, size.y, size.z);
  root.position.copy(center).multiplyScalar(-scale);
  root.scale.setScalar(scale);
  const group = new T.Group();
  group.add(root);
  group.userData.bottom = (-size.y * scale) / 2;
  return group;
}
