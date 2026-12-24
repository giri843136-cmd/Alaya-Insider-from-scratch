// Metres, Y up. Each section describes a full circumference, including the back.
// Separate surfaces share the same waist, shoulder, wrist and ankle landmarks.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export async function loadAvatar(url = '/studio/alaya-v1.glb') {
  // Embedded textures use the site's img-src blob allowance, without broadening connect-src.
  const loader = new GLTFLoader().register((parser) => {
    parser.textureLoader = new T.TextureLoader(parser.options.manager);
    return { name: 'AlayaEmbeddedImages' };
  });
  const { scene } = await loader.loadAsync(url);
  scene.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeVertexNormals();
    o.material.toneMapped = false;
  });
  return scene;
}

const { sin, cos, PI } = Math;
const clamp = (x) => Math.max(0, Math.min(1, x));
const V = T.Vector3;

export function dressAvatar(base, look) {
  const group = new T.Group(),
    root = new T.Group();
  group.add(root);
  root.scale.setScalar(2.1);
  root.position.y = -1.79;
  const pants = look.pants || look.kurta;
  const skin = ['#ffffff', '#deae90', '#b58669', '#875d4b'][look.skinTone || 0];
  for (const part of base.children) {
    if (part.name.startsWith('Leg') && pants) continue;
    const mesh = part.clone();
    mesh.userData.sharedGeometry = true;
    if (mesh.name.startsWith('Leg')) {
      // Tuck the hidden thighs inside the skirt, keeping visible knees and calves intact.
      mesh.geometry = part.geometry.clone();
      mesh.userData.sharedGeometry = false;
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const ease = 1 - 0.22 * clamp((pos.getY(i) - 0.64) / 0.12);
        pos.setXYZ(i, pos.getX(i) * ease, pos.getY(i), pos.getZ(i) * ease);
      }
    }
    if (mesh.name === 'Neck' || (mesh.name.startsWith('Arm') && !part.material.map)) {
      mesh.material = new T.MeshLambertMaterial({ color: '#c09279', side: T.DoubleSide });
    } else mesh.material = part.material.clone();
    if (!mesh.name.startsWith('Hair')) mesh.material.color.multiply(new T.Color(skin));
    root.add(mesh);
  }
  const mats = new Map();
  function put(geometry, col, x = 0, y = 0, z = 0, metal = 0) {
    const id = col + ':' + metal;
    if (!mats.has(id))
      mats.set(
        id,
        new T.MeshStandardMaterial({
          color: col,
          roughness: metal ? 0.29 : 0.78,
          metalness: metal,
          side: T.DoubleSide,
        }),
      );
    const mesh = new T.Mesh(geometry, mats.get(id));
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  }
  function oval(x, y, z, w, h, d, col, metal = 0) {
    const mesh = put(new T.SphereGeometry(1, 28, 16), col, x, y, z, metal);
    mesh.scale.set(w, h, d);
    return mesh;
  }
  function trim(points, r, col, metal = 0, closed = false) {
    return put(
      new T.TubeGeometry(new T.CatmullRomCurve3(points, closed), Math.max(24, points.length), r, 7, closed),
      col,
      0,
      0,
      0,
      metal,
    );
  }
  // Section rows run from top to bottom: y, half-width, front, back, optional centre x.
  function tailor(rows, col, warp, segments = 112) {
    const positions = [],
      index = [],
      rings = [];
    function ring(row) {
      const [y, w, front, back, cx = 0] = row;
      const points = [];
      for (let j = 0; j < segments; j++) {
        const a = (j * 2 * PI) / segments;
        const v = new V(cx + w * sin(a), y, (front - back) / 2 + (cos(a) * (front + back)) / 2);
        warp?.(v, a, y);
        points.push(v);
        const i = positions.length / 3,
          next = j === segments - 1 ? i - j : i + 1;
        if (rings.length) index.push(i - segments, i, next, next, next - segments, i - segments);
        positions.push(v.x, v.y, v.z);
      }
      rings.push(points);
    }
    for (let n = 0; n < rows.length - 1; n++) {
      const a = rows[n],
        b = rows[n + 1],
        steps = Math.max(3, Math.ceil((a[0] - b[0]) * 85));
      const prev = rows[n - 1] || a,
        after = rows[n + 2] || b;
      for (let j = 0; j < steps; j++) {
        const t = j / steps;
        ring(
          a.map((x, i) => {
            if (!i) return x + t * (b[i] - x);
            const slope = (left, right) => (left * right <= 0 ? 0 : (2 * left * right) / (left + right));
            const delta = b[i] - x;
            const left = slope((x - prev[i]) / (prev[0] - a[0] || 1), delta / (a[0] - b[0])) * (a[0] - b[0]);
            const right = slope(delta / (a[0] - b[0]), (after[i] - b[i]) / (b[0] - after[0] || 1)) * (a[0] - b[0]);
            return x + t * t * (3 - 2 * t) * delta + t * (1 - t) * ((1 - t) * left - t * right);
          }),
        );
      }
    }
    ring(rows.at(-1));
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    put(g, col);
    return rings;
  }
  const fabric = look.color,
    metal = look.metal || '#d4a45b',
    skirt = look.bottom || fabric;
  const seam = (c) => '#' + new T.Color(c).multiplyScalar(0.62).getHexString();
  const hem = look.hem ?? (look.short ? 0.24 : 0);
  const length = look.kurta ? 0.51 : hem > 0.55 ? 0.653 : hem > 0.35 ? 0.485 : hem > 0.1 ? 0.322 : 0.102;
  const fitted = look.shape > 0,
    flare = look.shape < 0;
  const separate = pants && !look.kurta;
  const sleeve = look.sleeve || 'none';
  const fold = (a, y) =>
    sin(14 * a + y * 2.1 + 0.5 * sin(4 * a)) + 0.45 * sin(22 * a - y * 3) + 0.23 * cos(9 * a + 5 * y);
  const upper = tailor(
    [
      [1.444, 0.073, 0.069, 0.064],
      [1.423, 0.125, 0.081, 0.078],
      [1.399, 0.168, 0.092, 0.088],
      [1.366, 0.167, 0.109, 0.094],
      [1.321, 0.152, 0.143, 0.1],
      [1.268, 0.153, 0.161, 0.107],
      [1.218, 0.144, 0.143, 0.105],
      [1.164, 0.132, 0.111, 0.101],
      [1.116, 0.128, 0.102, 0.098],
      [1.088, 0.135, 0.105, 0.101],
    ],
    fabric,
    (v, a, y) => {
      const f = clamp((y - 1.31) / 0.134);
      const cut = look.neck === 'v' ? Math.max(0, 1 - Math.abs(sin(a)) * 1.55) : Math.pow(Math.max(0, cos(a)), 3);
      const drop = (cos(a) > 0 ? (look.neck === 'v' ? 0.095 : 0.054) * cut : 0.012) * f * f;
      v.y -= drop;
      v.z += drop * 0.59;
      v.z -= 0.012 * Math.exp(-Math.pow(sin(a) * 4, 2) - Math.pow((y - 1.268) * 19, 2)) * Math.max(0, cos(a));
      v.z += 0.0028 * sin(12 * a + 14 * y) * (1 - f);
    },
  );
  trim(upper[0], 0.0027, seam(fabric), 0, true);
  if (look.jacket) {
    // Recess the inner top between two folded lapels.
    const inset = [],
      triangles = [];
    for (let i = 0; i < upper.length; i++) {
      const t = i / (upper.length - 1);
      const edge = Math.max(0, Math.round((1 - t) * 15));
      for (let j = -15; j <= 15; j++) {
        const col = Math.round((edge * j) / 15);
        const point = upper[i].at(col);
        inset.push(point.x, point.y, point.z + 0.0025);
        if (i && j > -15) {
          const k = i * 31 + j + 15;
          triangles.push(k - 32, k - 1, k, k - 32, k, k - 31);
        }
      }
    }
    const panel = new T.BufferGeometry();
    panel.setAttribute('position', new T.Float32BufferAttribute(inset, 3));
    panel.setIndex(triangles);
    panel.computeVertexNormals();
    put(panel, look.under || '#fff8ea');
    for (const sign of [-1, 1]) {
      const line = upper.map((row, i) => {
        const p = row.at(sign * Math.round((1 - i / (upper.length - 1)) * 15)).clone();
        p.z += 0.004;
        return p;
      });
      trim(line, 0.006, seam(fabric));
    }
  }
  if (look.buttons && !look.jacket)
    for (let i = 4; i < upper.length - 1; i += 5) {
      const p = upper[i][0];
      oval(p.x, p.y, p.z + 0.002, 0.0048, 0.0048, 0.003, metal, 0.63);
    }
  if (!separate) {
    const w = look.kurta
      ? 0.237
      : fitted
        ? 0.181
        : flare
          ? 0.24 + 0.15 * (0.74 - length)
          : 0.228 + 0.11 * (0.74 - length);
    const lower = tailor(
      [
        [1.113, 0.13, 0.105, 0.102],
        [1.085, 0.139, 0.108, 0.104],
        [1.006, 0.181, 0.121, 0.127],
        [0.924, 0.206, 0.129, 0.153],
        [0.83, 0.217, 0.124, 0.15],
        [0.736, 0.219, 0.13, 0.148],
        [length, w, w * 0.59 + 0.028, w * 0.63 + 0.03],
      ],
      skirt,
      (v, a, y) => {
        const t = clamp((1.023 - y) / (1.023 - length));
        const d =
          (0.002 + Math.pow(t, 1.32) * (fitted ? 0.005 : flare ? 0.023 : hem > 0.55 ? 0.007 : 0.014)) * fold(a, y);
        v.x += d * sin(a);
        v.z += d * cos(a);
        v.y += 0.005 * t * t * sin(8 * a + 0.5);
      },
      160,
    );
    trim(lower.at(-1), 0.002, seam(skirt), 0, true);
  }
  if (separate) {
    const c = look.trouser;
    const hips = tailor(
      [
        [1.114, 0.13, 0.105, 0.102],
        [1.08, 0.142, 0.108, 0.104],
        [0.99, 0.181, 0.121, 0.127],
        [0.925, 0.201, 0.129, 0.148],
        [0.87, 0.209, 0.128, 0.143],
        [0.796, 0.212, 0.115, 0.127],
      ],
      c,
      (v, a, y) => {
        const t = clamp((0.915 - y) / 0.119);
        const u = Math.abs(sin(a));
        v.z +=
          t *
          t *
          (Math.sign(cos(a)) * (0.115 * Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)) - 0.121 * Math.abs(cos(a))));
        v.y += 0.012 * t * u;
      },
    );
    if (look.denim) {
      const thread = '#b69062';
      if (!look.belt) oval(0, 1.101, 0.114, 0.009, 0.009, 0.003, thread, 0.65);
      // Follow the hip surface so both pockets wrap around the side seam.
      for (const sign of [-1, 1]) {
        const front = hips.slice(3, 12).map((ring, i) => {
          const point = ring.at(sign * (10 + Math.round(i * 1.85))).clone();
          point.z += 0.002;
          return point;
        });
        trim(front, 0.0018, thread);
        const pocket = [
          [9, 6],
          [16, 6],
          [17, 12],
          [14, 16],
          [10, 12],
          [9, 6],
        ].map(([column, row]) => {
          const pt = hips[row].at(56 + sign * column).clone();
          pt.z -= 0.003;
          return pt;
        });
        trim(pocket, 0.0016, thread);
      }
      trim(
        hips.slice(3, 15).map((row) => row[1].clone().add(new V(0, 0, 0.003))),
        0.0016,
        thread,
      );
    }
  }
  const band = look.belt || seam(separate ? look.trouser : skirt);
  tailor(
    [
      [1.123, 0.132, 0.108, 0.106],
      [1.106, 0.135, 0.11, 0.107],
      [1.081, 0.145, 0.113, 0.11],
    ],
    band,
  );
  if (look.coordinatedSet) {
    const blouse = tailor(
      [
        [1.17, 0.134, 0.116, 0.108],
        [1.116, 0.143, 0.119, 0.111],
        [1.075, 0.165, 0.129, 0.12],
        [1.021, 0.198, 0.145, 0.146],
      ],
      fabric,
      (v, a, y) => {
        const ripple = clamp((1.17 - y) / 0.149) * 0.007 * fold(a, y);
        v.z += ripple * cos(a);
        v.x += ripple * sin(a);
      },
    );
    trim(blouse.at(-1), 0.002, seam(fabric), 0, true);
  }
  if (look.belt || look.buckle) {
    put(new RoundedBoxGeometry(0.048, 0.034, 0.008, 3, 0.004), metal, 0, 1.102, 0.113, 0.72);
    put(new T.BoxGeometry(0.034, 0.022, 0.004), band, 0, 1.102, 0.117);
  }
  for (const s of [-1, 1]) {
    const x = s > 0 ? 0.097 : -0.052,
      z = s > 0 ? 0.008 : -0.035;
    if (pants) {
      const wide = look.wide ? 0.035 : 0;
      const leg = tailor(
        [
          [0.889, 0.094, 0.093, 0.107, s * 0.099],
          [0.81, 0.104, 0.111, 0.123, s * 0.105],
          [0.68, 0.092 + wide * 0.15, 0.099, 0.11, s * 0.1],
          [0.482, 0.072 + wide * 0.52, 0.085, 0.09, s * 0.091],
          [0.34, 0.067 + wide * 0.58, 0.077, 0.097, s > 0 ? 0.094 : -0.083],
          [0.16, 0.055 + wide, 0.061 + z + wide, 0.062 - z + wide, x],
          [0.062, 0.054 + wide, 0.065 + z + wide, 0.064 - z + wide, x],
        ],
        look.trouser,
        (v, a, y) => {
          if (look.kurta) {
            const blend = clamp((y - 0.49) / 0.14);
            v.x *= 1 - 0.38 * blend;
            v.z *= 1 - 0.42 * blend;
          }
          v.z += 0.002 * fold(a, y) * clamp((0.82 - y) * 5);
          v.x += 0.001 * sin(8 * a + y);
        },
        72,
      );
      trim(leg.at(-1), 0.002, seam(look.trouser), 0, true);
      if (look.denim)
        trim(
          leg.map((row) => row.at(s * 17)),
          0.0015,
          '#b69062',
        );
    }
    if (sleeve !== 'none') {
      const rows = [
        [1.422, 0.02, 0.043, 0.04, s * 0.132],
        [1.398, 0.056, 0.07, 0.066, s * 0.148],
        [1.352, 0.061, 0.074, 0.065, s * 0.17],
        [1.25, 0.05, 0.063, 0.053, s * 0.18],
        [1.202, 0.057, 0.062, 0.049, s * 0.183],
      ];
      if (sleeve === 'long')
        rows.push(
          [1.12, 0.059, 0.063, 0.048, s * 0.201],
          [1.035, 0.05, 0.068, 0.031, s * 0.227],
          [0.948, 0.043, 0.077, 0.004, s * 0.258],
          [0.926, 0.036, 0.074, -0.001, s * 0.266],
        );
      const arm = tailor(
        rows,
        fabric,
        (v, a, y) => {
          v.z += 0.0028 * fold(a, y);
        },
        60,
      );
      trim(arm.at(-1), 0.003, seam(fabric), 0, true);
    }
    const shoe = look.shoe || '#48312c';
    const inset = look.socks || '#' + new T.Color('#bd886e').multiply(new T.Color(skin)).getHexString();
    tailor(
      [
        [0.102, 0.03, 0.033 + z, 0.032 - z, x],
        [0.068, 0.032, 0.039 + z, 0.033 - z, x],
        [0.045, 0.036, 0.074 + z, 0.038 - z, x],
        [0.026, 0.04, 0.095 + z, 0.04 - z, x],
      ],
      inset,
      null,
      48,
    );
    const vamp = tailor(
      [
        [0.067, 0.037, 0.049 + z, 0.044 - z, x],
        [0.045, 0.043, 0.12 + z, 0.046 - z, x],
        [0.026, 0.047, 0.165 + z, 0.048 - z, x],
        [0.004, 0.044, 0.169 + z, 0.047 - z, x],
      ],
      shoe,
      (v, a, y) => {
        v.y -= 0.017 * clamp((y - 0.02) / 0.047) * Math.max(0, cos(a));
        v.x += 0.004 * sin(a) * cos(a);
      },
      64,
    );
    trim(vamp[0], 0.002, seam(shoe), 0, true);
    oval(x, 0.005, z + 0.061, 0.046, 0.009, 0.112, look.trainers ? '#eee8dc' : '#291c16');
    if (look.socks && !pants)
      tailor(
        [
          [0.179, 0.039, 0.043 + z, 0.044 - z, x],
          [0.095, 0.036, 0.042 + z, 0.04 - z, x],
          [0.043, 0.041, 0.048 + z, 0.045 - z, x],
        ],
        look.socks,
        null,
        48,
      );
    if (look.earrings) put(new T.TorusGeometry(0.015, 0.002, 10, 36), metal, s * 0.069, 1.526, 0.064, 0.82);
    if (s > 0 ? look.watch : look.bracelet) {
      put(new T.TorusGeometry(0.031, 0.004, 8, 32), metal, s * 0.276, 0.902, 0.045, 0.73).rotation.x = PI / 2;
      if (s > 0) oval(0.276, 0.902, 0.077, 0.016, 0.018, 0.005, '#252122', 0.6);
    }
    if (look.shades) oval(s * 0.034, 1.602, 0.109, 0.033, 0.022, 0.007, '#271d21', 0.33);
  }
  if (look.drape) {
    // The pallu crosses the bodice and falls down the back of the left shoulder.
    const rows = [
      [0.953, -0.156, 0.039, 0.046],
      [0.989, -0.13, 0.102, 0.068],
      [1.02, -0.086, 0.134, 0.091],
      [1.126, -0.018, 0.14, 0.103],
      [1.25, 0.049, 0.174, 0.095],
      [1.35, 0.102, 0.136, 0.074],
      [1.426, 0.13, 0.067, 0.057],
      [1.432, 0.139, -0.017, 0.058],
      [1.388, 0.14, -0.108, 0.061],
      [1.192, 0.162, -0.151, 0.066],
      [0.944, 0.174, -0.164, 0.083],
      [0.61, 0.176, -0.162, 0.09],
    ];
    const verts = [],
      indices = [],
      edges = [[], []];
    for (let i = 0; i < rows.length; i++) {
      const [y, x, z, width] = rows[i];
      for (let j = 0; j <= 36; j++) {
        const t = j / 18 - 1;
        const v = new V(x + t * width, y - (i < 6 ? 0.038 * t : 0), z + 0.009 * sin(14 * t));
        verts.push(v.x, v.y, v.z);
        if (j === 0 || j === 36) edges[j / 36].push(v);
        if (i && j) {
          const k = i * 37 + j;
          indices.push(k - 38, k - 37, k, k - 38, k, k - 1);
        }
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    put(geometry, skirt);
    edges.forEach((points) => trim(points, 0.004, metal, 0.5));
  }
  if (look.shades) put(new T.BoxGeometry(0.024, 0.004, 0.004), metal, 0, 1.605, 0.11, 0.6);
  if (look.jewels) {
    trim(
      [
        [-0.064, 1.446, 0.029],
        [-0.071, 1.4, 0.087],
        [0, 1.319, 0.148],
        [0.071, 1.4, 0.087],
        [0.064, 1.446, 0.029],
      ].map((p) => new V(...p)),
      0.0018,
      metal,
      0.8,
    );
    oval(0, 1.313, 0.151, 0.009, 0.013, 0.004, metal, 0.7);
  }
  if (look.bag) {
    const c = look.bag,
      x = -0.298;
    put(new RoundedBoxGeometry(0.172, 0.128, 0.076, 4, 0.014), c, x, 0.647, 0.105);
    put(new RoundedBoxGeometry(0.164, 0.069, 0.012, 3, 0.006), seam(c), x, 0.675, 0.143);
    trim(
      [
        new V(x - 0.056, 0.708, 0.116),
        new V(x - 0.036, 0.773, 0.075),
        new V(x, 0.793, 0.066),
        new V(x + 0.036, 0.773, 0.075),
        new V(x + 0.056, 0.708, 0.116),
      ],
      0.006,
      c,
    );
    oval(x, 0.644, 0.154, 0.012, 0.012, 0.005, metal, 0.88);
  }
  return group;
}
