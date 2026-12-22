import * as T from 'three';

// Each pattern row defines height, radii, centre, pleat depth and bias.
// Interpolating the circular seams gives the dress a continuous drape.
export function couture({ root, look, ball, box, tor, tube, obj, bag }) {
  const { cos, sin, PI } = Math;
  const skin = '#b97652',
    hair = '#241615',
    gold = '#e6b866',
    ink = '#201619';
  const fabric = new T.MeshPhysicalMaterial({
    color: look.color,
    roughness: 0.44,
    sheen: 0.76,
    sheenColor: new T.Color(look.color).lerp(new T.Color('#fff0cb'), 0.21),
    sheenRoughness: 0.52,
    side: T.DoubleSide,
  });
  function panels(rows, col, folds = 14, count = 96) {
    const points = [],
      faces = [];
    for (let j = 0; j < rows.length; j++) {
      const [y, w, d, x = 0, z = 0, f = 0, bias = 0] = rows[j];
      for (let i = 0; i < count; i++) {
        const a = (2 * PI * i) / count,
          s = sin(a),
          c = cos(a),
          b = folds * a + 0.42 * sin(3 * a) + 0.53 * y;
        const fluting = f * (sin(b) + 0.26 * cos(2 * b) + 0.33 * sin(5 * a - 0.78 * y));
        points.push(x + s * (w + fluting), y + bias * s + 0.19 * fluting, z + c * (d + fluting));
        if (j) {
          const q = j * count + i,
            n = j * count + ((i + 1) % count);
          faces.push(q - count, n - count, q, n - count, n, q);
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    g.setIndex(faces);
    g.computeVertexNormals();
    const m = obj(g, col);
    m.material.side = T.DoubleSide;
    return m;
  }
  // A turned head, sculpted jaw, swept hair, chignon and oversized cat-eye frames.
  const first = root.children.length;
  panels(
    [
      [1.322, 0.015, 0.028, 0, 0.098],
      [1.338, 0.058, 0.084, 0, 0.054],
      [1.39, 0.106, 0.122, 0, 0.037],
      [1.46, 0.139, 0.148, 0, 0.026],
      [1.515, 0.15, 0.16, 0, 0.014],
      [1.589, 0.154, 0.169, 0, 0.004],
      [1.67, 0.145, 0.158],
      [1.747, 0.089, 0.114],
      [1.764, 0.012, 0.03],
    ],
    skin,
  );
  panels(
    [
      [1.43, 0.009, 0.009, 0, 0.169],
      [1.444, 0.024, 0.018, 0, 0.177],
      [1.457, 0.02, 0.023, 0, 0.178],
      [1.53, 0.012, 0.011, 0, 0.165],
    ],
    skin,
    0,
    24,
  );
  ball(0.04, 0.009, 0.012, '#74322d', 0, 1.401, 0.164);
  ball(0.032, 0.009, 0.011, '#ac5449', 0, 1.39, 0.162);
  ball(0.175, 0.196, 0.205, hair, 0, 1.612, -0.036);
  ball(0.116, 0.072, 0.063, hair, 0, 1.716, 0.094);
  ball(0.151, 0.182, 0.117, hair, 0, 1.52, -0.108);
  ball(0.132, 0.122, 0.131, hair, 0, 1.785, -0.137);
  for (let j = 0; j < 9; j++)
    tor(0.119, 0.009, j === 1 ? gold : '#36221e', 0, 1.746 + j * 0.009, -0.134, j === 1 ? 0.68 : 0).rotation.x =
      PI * 0.5 + 0.13 * j;
  for (const s of [-1, 1]) {
    ball(0.027, 0.05, 0.025, skin, 0.147 * s, 1.464, 0.002);
    ball(0.019, 0.019, 0.014, gold, 0.156 * s, 1.431, 0.021, 0.74);
    tor(0.05, 0.008, gold, 0.17 * s, 1.378, 0.024, 0.78).scale.set(0.68, 1, 0.8);
    ball(0.017, 0.024, 0.017, '#ffefc8', 0.17 * s, 1.321, 0.024, 0.28);
    for (let j = 0; j < 8; j++) {
      const h = 0.009 * j;
      tube(
        [
          [-0.022, 1.688 + h, 0.164 - h],
          [0.087 * s, 1.664 + h, 0.144 - h],
          [0.156 * s, 1.574 + h, 0.055],
          [0.161 * s, 1.563 + h, -0.086],
          [0.061 * s, 1.7 + h, -0.18],
        ],
        0.013,
        j % 3 ? '#2c1b18' : '#402720',
      );
    }
    const lens = ball(0.084, 0.052, 0.016, ink, s * 0.091, 1.511, 0.163, 0.21);
    lens.rotation.y = s * 0.34;
    lens.rotation.z = s * 0.14;
    const rim = tor(0.074, 0.006, gold, s * 0.092, 1.511, 0.163, 0.72);
    rim.rotation.y = s * 0.34;
    rim.rotation.z = s * 0.14;
    rim.scale.set(1.15, 0.707, 1);
    tube(
      [
        [0.016 * s, 1.54, 0.192],
        [0.084 * s, 1.561, 0.183],
        [0.183 * s, 1.561, 0.138],
        [0.171 * s, 1.518, 0.051],
        [0.153 * s, 1.499, -0.011],
      ],
      0.008,
      ink,
    );
  }
  tube(
    [
      [-0.022, 1.52, 0.185],
      [0, 1.528, 0.195],
      [0.022, 1.52, 0.185],
    ],
    0.005,
    gold,
    0.7,
  );
  const head = new T.Group();
  root.children.slice(first).forEach((m) => head.add(m));
  head.rotation.y = -0.19;
  root.add(head);
  panels(
    [
      [0.94, 0.289, 0.173],
      [1.06, 0.354, 0.16],
      [1.12, 0.363, 0.145],
      [1.165, 0.315, 0.134],
      [1.202, 0.175, 0.11],
      [1.249, 0.105, 0.102],
      [1.32, 0.087, 0.09],
      [1.457, 0.101, 0.097],
    ],
    skin,
  );
  // Different elbow and wrist positions on the bag and bracelet sides.
  for (const s of [-1, 1]) {
    const x = s < 0 ? -0.594 : 0.486,
      z = s < 0 ? 0.125 : 0.226;
    panels(
      [
        [-0.039, 0.028, 0.032, x, z],
        [0.053, 0.052, 0.058, x, z],
        [0.132, 0.044, 0.045, x - 0.008 * s, z - 0.022],
        [0.284, 0.056, 0.056, 0.532 * s, 0.097],
        [0.475, 0.069, 0.073, 0.497 * s, 0.02],
        [0.554, 0.07, 0.078, 0.478 * s, -0.023],
        [0.753, 0.082, 0.084, 0.441 * s, -0.026],
        [0.968, 0.091, 0.095, 0.394 * s, 0],
        [1.063, 0.086, 0.1, 0.366 * s, 0],
        [1.123, 0.065, 0.078, 0.349 * s, 0],
        [1.153, 0.021, 0.032, 0.328 * s, 0],
      ],
      skin,
      0,
      40,
    );
    for (let j = 0; j < 4; j++) {
      const t = z + (j - 1.5) * 0.021;
      tube(
        [
          [x, -0.01, t],
          [x + 0.009 * s, -0.053, t + 0.013],
          [x - 0.01 * s, -0.095 + Math.abs(j - 1) * 0.009, t + 0.023],
        ],
        0.012,
        skin,
      );
    }
    tube(
      [
        [x, 0.065, z + 0.033],
        [x - 0.031 * s, 0.012, z + 0.056],
        [x - 0.037 * s, -0.034, z + 0.043],
      ],
      0.018,
      skin,
    );
    for (let j = 0; j < 3; j++)
      tor(0.056, 0.006, gold, x - 0.008 * s, 0.128 + j * 0.017, z - 0.026 - j * 0.012, 0.78).rotation.x = PI * 0.5;
    // Pointed shoes and ankles, visible on the short hem.
    const leg = 0.15 * s,
      step = s === 1 ? 0.092 : -0.076;
    panels(
      [
        [-1.765, 0.069, 0.114, leg, step + 0.034],
        [-1.63, 0.052, 0.06, leg, step],
        [-1.53, 0.056, 0.065, leg, step],
        [-1.288, 0.088, 0.09, leg, step - 0.024],
        [-0.85, 0.099, 0.114, leg, step],
      ],
      skin,
      0,
      36,
    );
    if (look.short)
      panels(
        [
          [-1.705, 0.066, 0.087, leg, step],
          [-1.57, 0.061, 0.07, leg, step],
          [-1.486, 0.067, 0.075, leg, step],
          [-1.462, 0.067, 0.074, leg, step],
        ],
        '#f5e8cd',
        0,
        40,
      );
    ball(0.092, 0.065, 0.212, ink, leg, -1.766, step + 0.074);
    box(0.159, 0.023, 0.355, 0.011, ink, leg, -1.817, step + 0.087);
    box(0.088, 0.018, 0.031, 0.009, gold, leg, -1.713, step + 0.181, 0.71);
  }
  // Bias-cut satin, pleated skirt, gilt piping and a double-ring closure.
  const hem = look.short ? -1.102 : -1.755,
    wide = look.short ? 0.565 : 0.716;
  panels(
    [
      [hem, wide, 0.468, -0.038, -0.074, 0.052],
      [hem + 0.055, wide - 0.01, 0.462, -0.038, -0.072, 0.052],
      [hem + 0.34, wide - 0.073, 0.412, -0.028, -0.052, 0.044],
      [-0.48, 0.43, 0.32, -0.015, -0.032, 0.03],
      [0.024, 0.39, 0.258, 0, -0.012, 0.019],
      [0.225, 0.344, 0.231, 0, -0.006, 0.009],
      [0.469, 0.25, 0.159, 0, 0, 0.003],
    ],
    fabric,
    19,
    160,
  );
  panels(
    [
      [hem + 0.02, wide + 0.001, 0.471, -0.038, -0.074, 0.053],
      [hem + 0.032, wide, 0.47, -0.038, -0.074, 0.053],
    ],
    gold,
    19,
    160,
  );
  panels(
    [
      [0.407, 0.277, 0.181],
      [0.491, 0.262, 0.174],
      [0.641, 0.28, 0.191, 0, 0, 0.009],
      [0.811, 0.333, 0.213, 0, 0.021, 0.013],
      [0.923, 0.353, 0.222, 0, 0.019, 0.01],
      [1.011, 0.344, 0.191, 0, 0.009, 0.009, 0.072],
      [1.071, 0.36, 0.188, 0, 0.002, 0.003, 0.116],
    ],
    fabric,
    12,
  );
  for (let j = 0; j < 4; j++) {
    const y = 1.07 - j * 0.03;
    tube(
      [
        [-0.35, y - 0.11, 0.041],
        [-0.25, y - 0.079, 0.161 + j * 0.009],
        [0, y - 0.003, 0.202 + j * 0.011],
        [0.231, y + 0.076, 0.155 + j * 0.008],
        [0.336, y + 0.109, 0.069],
      ],
      j === 0 ? 0.008 : 0.013,
      j === 0 ? gold : fabric,
      j === 0 ? 0.7 : 0,
    );
  }
  panels(
    [
      [0.403, 0.308, 0.21],
      [0.483, 0.284, 0.192],
    ],
    ink,
  );
  for (const y of [0.403, 0.483]) {
    const ring = tor(0.287, 0.006, gold, 0, y, 0, 0.74);
    ring.scale.set(y > 0.42 ? 0.99 : 1.075, 0.68, 1);
    ring.rotation.x = PI / 2;
  }
  for (const s of [-1, 1]) tor(0.039, 0.009, gold, 0.029 * s, 0.447, 0.201, 0.82);
  if (look.bag) bag(-0.637, -0.309, 0.159, 0.146, look.bag);
}
