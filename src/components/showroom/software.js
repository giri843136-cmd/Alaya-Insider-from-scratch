import * as T from 'three';
// CPU depth buffer for browsers without WebGL2. Shares the camera and meshes.
export function cpu(canvas) {
  let ctx = canvas.getContext('2d'),
    w,
    h,
    buf,
    depth,
    texCache = new WeakMap();
  function texture(tex) {
    if (texCache.has(tex)) return texCache.get(tex);
    let off = document.createElement('canvas');
    off.width = off.height = 640;
    let p = off.getContext('2d');
    p.drawImage(tex.image, 0, 0, 640, 640);
    let raw = p.getImageData(0, 0, 640, 640).data;
    texCache.set(tex, raw);
    return raw;
  }
  function aColor(g, A, B, C, a, b, c, k) {
    const t = g.attributes.color?.array;
    if (!t) return 1;
    return Math.sqrt(t[(A / 5) * 3 + k] * a + t[(B / 5) * 3 + k] * b + t[(C / 5) * 3 + k] * c);
  }
  function render(scene, cam) {
    scene.updateMatrixWorld();
    cam.updateMatrixWorld();
    let pv = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    ctx.clearRect(0, 0, w, h);
    buf = ctx.getImageData(0, 0, w, h);
    depth.fill(Infinity);
    let dst = buf.data;
    let m = new T.Matrix4(),
      p = new T.Vector3(),
      n = new T.Vector3(),
      normal = new T.Matrix3(),
      frustum = new T.Frustum().setFromProjectionMatrix(pv);
    scene.traverseVisible((mesh) => {
      if (!mesh.isMesh || mesh.material.transparent || !frustum.intersectsObject(mesh)) return;
      let mat = mesh.material,
        g = mesh.geometry,
        a = g.attributes,
        pos = a.position,
        idx = g.index?.array,
        len = idx ? idx.length : pos.count,
        uv = a.uv,
        tex = mat.map?.image && texture(mat.map),
        metal = mat.metalness || 0;
      let rgb = mat.color.clone().convertLinearToSRGB().multiplyScalar(255);
      m.multiplyMatrices(pv, mesh.matrixWorld);
      normal.getNormalMatrix(mesh.matrixWorld);
      let z = new Float32Array(pos.count * 5);
      for (let i = 0, k = 0; i < pos.count; i++, k += 5) {
        p.fromBufferAttribute(pos, i).applyMatrix4(m);
        n.fromBufferAttribute(a.normal, i).applyMatrix3(normal).normalize();
        z[k] = (p.x * 0.5 + 0.5) * w;
        z[k + 1] = (0.5 - p.y * 0.5) * h;
        z[k + 2] = p.z;
        let dot = -0.48 * n.x + 0.68 * n.y + 0.55 * n.z;
        z[k + 3] = mat.isMeshBasicMaterial
          ? 1
          : 0.69 + 0.36 * dot + 0.09 * n.y + 0.07 * n.z + metal * (0.13 * Math.sin(12 * n.x + 4 * n.y) - 0.04);
        z[k + 4] = (metal * 0.55 + 0.07) * Math.pow(Math.max(0, -0.32 * n.x + 0.39 * n.y + 0.86 * n.z), 24) * 235;
      }
      for (let i = 0; i < len; i += 3) {
        let A = (idx ? idx[i] : i) * 5,
          B = (idx ? idx[i + 1] : i + 1) * 5,
          C = (idx ? idx[i + 2] : i + 2) * 5;
        let x0 = z[A],
          y0 = z[A + 1],
          x1 = z[B],
          y1 = z[B + 1],
          x2 = z[C],
          y2 = z[C + 1],
          dx = x1 - x0,
          dy = y1 - y0,
          ex = x2 - x0,
          ey = y2 - y0;
        let det = dx * ey - dy * ex;
        if ((det > 0 && mat.side !== T.DoubleSide) || Math.abs(det) < 0.00001) continue;
        let xMin = Math.max(0, Math.ceil(Math.min(x0, x1, x2))),
          xMax = Math.min(w - 1, Math.floor(Math.max(x0, x1, x2))),
          yMin = Math.max(0, Math.ceil(Math.min(y0, y1, y2))),
          yMax = Math.min(h - 1, Math.floor(Math.max(y0, y1, y2)));
        for (let y = yMin; y <= yMax; y++)
          for (let x = xMin; x <= xMax; x++) {
            let b = ((x - x0) * ey - (y - y0) * ex) / det,
              c = ((y - y0) * dx - (x - x0) * dy) / det,
              a = 1 - b - c;
            if (a < -0.00001 || b < -0.00001 || c < -0.00001) continue;
            let j = x + w * y,
              d = z[A + 2] * a + z[B + 2] * b + z[C + 2] * c;
            if (d >= depth[j] || d > 1 || d < -1) continue;
            depth[j] = d;
            j *= 4;
            dst[j + 3] = 255;
            if (tex) {
              let u = uv.getX(A / 5) * a + uv.getX(B / 5) * b + uv.getX(C / 5) * c,
                v = uv.getY(A / 5) * a + uv.getY(B / 5) * b + uv.getY(C / 5) * c;
              let l = 4 * (Math.round(u * 639) + 640 * Math.round((mat.map.flipY ? 1 - v : v) * 639));
              for (let channel = 0; channel < 3; channel++) {
                const col = aColor(g, A, B, C, a, b, c, channel);
                dst[j + channel] = tex[l + channel] * col * (channel === 0 ? rgb.r : channel === 1 ? rgb.g : rgb.b) / 255;
              }
            } else {
              let l = z[A + 3] * a + z[B + 3] * b + z[C + 3] * c,
                f = z[A + 4] * a + z[B + 4] * b + z[C + 4] * c;
              dst[j] = rgb.r * l * aColor(g, A, B, C, a, b, c, 0) + f;
              dst[j + 1] = rgb.g * l * aColor(g, A, B, C, a, b, c, 1) + f;
              dst[j + 2] = rgb.b * l * aColor(g, A, B, C, a, b, c, 2) + f;
            }
          }
      }
    });
    ctx.putImageData(buf, 0, 0);
  }
  return {
    domElement: canvas,
    setSize(x, y) {
      let ratio = Math.min(1.5, 840 / Math.max(x, y));
      w = canvas.width = Math.round(x * ratio);
      h = canvas.height = Math.round(y * ratio);
      depth = new Float32Array(w * h);
    },
    render,
    setPixelRatio() {},
    dispose() {},
    forceContextLoss() {},
  };
}
