import * as T from 'three';

// Sections measured in the original 362 x 538 studio portraits. Each ring
// describes height, silhouette, depth radius and forward offset. Front UVs
// follow the portrait. The unseen surfaces use separate cloth/hair swatches.
export function couture({ root, look, obj, ball, tor, tube }) {
  const { male, portrait, color, short, bag, trouser } = look;
  // Skin tones: 0 fair, 1 medium, 2 deep, 3 rich. The portrait texture is
  // multiplied by the tone and ear/jewellery accents use matching tints, so
  // the model is not always the single tone printed on the source photo.
  const skinTones = ['#ffffff', '#f2c9a4', '#cf9266', '#9a6540'];
  const earTones = ['#bb7757', '#c98a5e', '#a06a42', '#7d4f30'];
  const skinTone = Math.min(3, Math.max(0, look.skinTone || 0));
  const skin = new T.MeshBasicMaterial({ map: portrait, toneMapped: false });
  skin.color.set(skinTones[skinTone]);
  const fabric = skin.clone();
  fabric.color.set(color);
  const pants = skin.clone();
  pants.color.set(trouser || '#ffffff');
  const hemRatio=look.hem??(short?0.3:0);
  const hemY=424-183*hemRatio;
  const footwear=look.shoe?new T.MeshStandardMaterial({color:look.shoe,roughness:0.62}):skin;
  const skirtFabric=fabric.clone();
  if(look.bottom)skirtFabric.color.set(look.bottom);
  const hair = '#211915';
  function loft(rows, material, back, design = '') {
    const points = [],
      uv = [],
      colors = [],
      indices = [],
      steps = design === 'face' ? 72 : design === 'skirt' ? 96 : 44;
    let row = 0;
    function ring([y, left, right, depth, offset = 0]) {
      const face = design === 'face',
        skirt = design === 'skirt';
      for (let j = 0; j <= steps; j++) {
        const angle = Math.PI * ((2 * j) / steps - 0.5);
        const s = Math.sin(angle),
          c = Math.cos(angle);
        const x = (left + right + s * (right - left)) / 2;
        const fold = skirt
          ? Math.min(1, Math.max(0, (y - 180) / 120)) * (2.35 * Math.sin(angle * 14 + 0.22 * Math.sin(y / 60)) + 1.1 * Math.cos(angle * 23 + y / 150))
          : 0;
        let z = offset + c * (depth + fold);
        if (face && c > 0) {
          const bump = (cx, cy, rx, ry) => Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2));
          const center = male ? 180 : 181;
          z +=
            5.3 * bump(center, 48, 3.7, 4) +
            3 * bump(center, 42, 3, 8) +
            1.7 * bump(center, 56, 7, 3) -
            1.6 * (bump(center - 8, 39, 6, 3) + bump(center + 8, 39, 6, 3));
        }
        const hem=skirt?Math.max(0,y-241)*hemRatio:0;
        const taper=skirt?(look.shape||0)*Math.min(1,Math.max(0,(y-235)/175)):0;
        const inset=taper*0.47;
        z-=c*depth*inset;
        points.push(x - 181 + s * fold - s * (right-left)*inset/2, 266 - y + hem, z);
        const [u, v] = back ? back(x, y, s, c) : [x, y];
        // Never project the handbag or wrist onto the dress underneath.
        const hidden = skirt && y > 245 && y < 399 && x < 151;
        const front = j <= steps / 2;
        // The source portrait has a maxi skirt. Newly visible calves must
        // sample the lower leg instead of exposing the original fabric.
        const leg = design === 'calf'||design==='cloth';
        const sourceX = leg || !front ? u : hidden ? 152 + (151 - x) * 0.45 : x;
        const sourceY = leg || !front ? v : y;
        uv.push(sourceX / 362, 1 - sourceY / 538);
        const tint = material !== skin;
        const neckline = material === fabric && front && y < 116 && Math.abs(x - 182) < (116 - y) * 0.42;
        const edge = 1 - Math.pow(Math.abs(s), 6) * 0.14;
        const drape = skirt ? (0.97 + fold * 0.022) : 1;
        const shade = edge * drape * (front ? 1 : 0.82 + 0.09 * Math.sin(5 * angle) + 0.05 * Math.cos(9 * angle));
        const tone = tint && !neckline ? material.color : skin.color;
        colors.push(tone.r * shade, tone.g * shade, tone.b * shade);
        const i = row * (steps + 1) + j;
        if (row && j) indices.push(i - steps - 2, i - 1, i, i - steps - 2, i, i - steps - 1);
      }
      row++;
    }
    for (let r = 0; r < rows.length; r++) {
      const a = rows[r],
        b = rows[r + 1];
      ring(a);
      if (b) {
        const count = Math.ceil((b[0] - a[0]) / (design === 'face' ? 1.4 : design === 'skirt' ? 6 : 9));
        for (let k = 1; k < count; k++) ring(a.map((n, i) => n + ((b[i] - n) * k) / count));
      }
    }
    for (let j = 1; j < steps - 1; j++) {
      const last = (row - 1) * (steps + 1);
      indices.push(0, j, j + 1, last, last + j + 1, last + j);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    const surface = material.clone();
    surface.vertexColors = true;
    surface.color.set('#ffffff');
    obj(geo, surface);
  }
  // Jaw, cheekbones, brow and crown. The back uses only hair, never a second face.
  loft(
    male
      ? [
          [6, 177, 187, 7, -3],
          [10, 166, 198, 17, -3],
          [17, 158, 203, 23, -2],
          [26, 157, 203, 25, 0],
          [35, 160, 201, 24, 1],
          [45, 161, 199, 22, 3],
          [56, 163, 197, 18, 6],
          [64, 169, 192, 11, 13],
          [69, 176, 186, 5, 18],
        ]
      : [
          [10, 177, 185, 7, -3],
          [13, 170, 193, 16, -3],
          [20, 163, 199, 22, -2],
          [30, 160, 202, 24, -1],
          [40, 161, 201, 23, 1],
          [50, 164, 198, 19, 5],
          [61, 169, 193, 13, 10],
          [68, 177, 186, 6, 17],
        ],
    skin,
    (_x, _y, s, c) => [181 + s * 4, Math.min(12, Math.max(3, 8 - c * 3))],
    'face',
  );
  if (look.jewels) {
    // The chain follows the collar edge around the neck and drops to a pendant.
    const gold = look.metal||'#dfa951';
    tube([[-12,192,4],[-14,185,14],[-11,174,24],[0,157,30],[11,174,24],[14,185,14],[12,192,4]],1.03,gold,0.66);
    tor(3.6,0.88,gold,0,153,31,0.68);
    ball(2.8,3.5,1.5,'#f9eada',0,153,31,0.22);
    // Earrings sit on the ears (model x ±18, y 220) — previously at x ±57,
    // floating ~38 units beside the head.
    for (const side of [-1, 1]) tor(4.4, 1.1, gold, side * 18, 220, 4, 0.65).rotation.x = Math.PI / 2;
  }
  const metal=look.metal||'#dfa951';
  if(!male&&(look.bracelet??look.jewels)){
    for(const y of [18,22]) tor(8.2,1.2,metal,-57,y,30,0.65).rotation.x=Math.PI/2;
  }
  if(look.watch){
    const [x,y,z]=male?[52,46,11]:[-57,24,29];
    tor(10,2.4,'#463126',x,y,z,0.23).rotation.x=Math.PI/2;
    ball(6.3,6.3,2.2,metal,x,y,z+10,0.72);
    ball(5,5,1.6,'#fbefda',x,y,z+11,0.12);
    tube([[x-2,y+2,z+13],[x,y,z+13],[x+3,y+1,z+13]],0.42,'#312622');
  }
  if(male&&look.belt){
    loft([[200,141,224,30],[209,140,226,33]],new T.MeshStandardMaterial({color:look.belt}),null);
    ball(7,4,1.4,metal,0,61,33,0.6);
  }
  // Hair for both genders — the man previously had no hair at all.
  ball(15, 15, 14, hair, 0, 222, -22);
  for (const side of [-1, 1]) {
    ball(3, 7, 4, earTones[skinTone], side * 19, 222, 0);
    if (!male && look.earrings !== false) tor(3.7, 0.85, metal, side * 18, 209, 4, 0.74);
  }
  const nape = (_x, y, s) => [181 + s * 9, Math.min(76, Math.max(70, y))];
  loft(
    [
      [45, 170, 192, 11, 0],
      [61, 168, 194, 14, 1],
      [76, 166, 196, 16, 1],
      [92, 159, 203, 19, 1],
      [107, 172, 192, 10, 4],
    ],
    skin,
    nape,
  );
  const back = (_x, y, s) => [156 + 11 * s, Math.max(103, Math.min(161, y))];
  const sleeve = (_x, y, s) => [121 + 6 * s, Math.max(y, 117)];
  const foot = (_x, _y, s) => [162 + s * 6, 507];
  // Belt at the waist (model y 96) and a watch on the left wrist — both
  // portraits wear them; neither existed in the geometry before.
  tor(29, 2.1, '#4a2c1a', 0, 96, 2, 0.35).rotation.x = Math.PI / 2;
  tor(5.6, 1.5, '#dfa951', male ? -55 : -52, male ? 18 : -22, 18, 0.75);
  ball(4.6, 4.6, 2.2, '#1c2530', male ? -55 : -52, male ? 18 : -22, 20, 0.5);
  if (look.jewels) {
    // Sunglasses when jewellery is on: two lenses and a bridge across the face.
    for (const side of [-1, 1]) ball(7, 5, 3, '#14181f', side * 12, 245, 22, 0.55);
    tube([[-12, 245, 22], [0, 247, 22], [12, 245, 22]], 1.1, '#14181f', 0.55);
  }
  if (male) {
    loft(
      [
        [71, 166, 197, 16, 0],
        [82, 153, 211, 22, 0],
        [98, 127, 236, 29, 0],
        [114, 126, 236, 32, 0],
        [136, 134, 229, 33, 1],
        [166, 138, 226, 30, 0],
        [193, 135, 230, 33, 1],
        [202, 143, 222, 26, 0],
      ],
      fabric,
      back,
    );
    loft(
      [
        [96, 125, 132, 6, 0],
        [107, 118, 136, 13, 0],
        [132, 113, 137, 15, 0],
        [162, 107, 133, 15, -2],
        [172, 103, 131, 16, -4],
        [188, 105, 131, 15, -2],
        [194, 108, 130, 12, 0],
      ],
      fabric,
      sleeve,
    );
    loft(
      [
        [96, 230, 237, 6, 0],
        [107, 226, 244, 13, 0],
        [140, 228, 251, 14, -2],
        [169, 231, 258, 16, -3],
        [189, 232, 258, 15, -1],
        [194, 235, 254, 11, 1],
      ],
      fabric,
      sleeve,
    );
    loft(
      [
        [190, 108, 129, 11, 0],
        [209, 114, 131, 11, 7],
        [236, 124, 138, 9, 17],
        [248, 131, 139, 5, 20],
      ],
      skin,
    );
    loft(
      [
        [190, 234, 255, 11, 0],
        [209, 232, 249, 11, 6],
        [234, 226, 241, 10, 17],
        [248, 223, 234, 5, 20],
      ],
      skin,
    );
    const weave = (_x, y, s) => [153 + 8 * s, Math.max(254, Math.min(479, y))];
    loft(
      [
        [202, 142, 223, 29, 0],
        [213, 141, 224, 31, 0],
        [234, 128, 236, 36, -1],
        [257, 128, 236, 35, -2],
        [276, 143, 219, 28, -2],
        [284, 171, 192, 11, 0],
      ],
      pants,
      weave,
    );
    loft(
      [
        [224, 141, 176, 17, 0],
        [245, 127, 183, 34, -1],
        [278, 128, 181, 34, 1],
        [356, 134, 171, 24, 2],
        [433, 136, 168, 20, 1],
        [469, 138, 173, 22, 0],
        [491, 139, 171, 21, 1],
      ],
      pants,
      weave,
    );
    loft(
      [
        [225, 188, 226, 19, 0],
        [244, 182, 236, 34, -1],
        [278, 181, 234, 32, 0],
        [366, 188, 224, 23, 0],
        [433, 188, 220, 20, 0],
        [473, 182, 216, 22, 1],
        [491, 183, 215, 20, 1],
      ],
      pants,
      weave,
    );
    // Socks above the ankle, then leather loafers over the feet (the
    // portraits wear loafers; the model previously had bare skin-coloured feet).
    const sock = skin.clone(); sock.map = null; sock.color.set('#e8e2d6');
    const shoe = skin.clone(); shoe.map = null; shoe.color.set('#6b3f27');
    loft([[458, 140, 174, 20, 1], [476, 140, 173, 20, 1], [492, 142, 172, 19, 2]], sock, weave);
    loft([[458, 184, 218, 20, 1], [476, 183, 217, 20, 1], [492, 184, 216, 19, 2]], sock, weave);
    loft(
      [
        [482, 152, 173, 13, 1],
        [500, 149, 174, 20, 6],
        [512, 142, 170, 33, 16],
        [520, 141, 169, 33, 16],
        [524, 147, 163, 26, 16],
      ],
      footwear,
      foot,
    );
    loft(
      [
        [483, 182, 202, 13, 1],
        [500, 182, 205, 20, 6],
        [512, 184, 210, 33, 16],
        [520, 184, 210, 33, 16],
        [524, 188, 206, 26, 16],
      ],
      footwear,
      foot,
    );
    if(!look.watch)ball(4, 5, 2, '#c8b69c', 60, 31, 25, 0.65);
  } else {
    loft(
      [
        [93, 135, 142, 6, 0],
        [100, 127, 144, 11, -1],
        [120, 124, 146, 12, 0],
        [164, 125, 141, 10, 4],
        [187, 122, 140, 11, 8],
        [241, 120, 128, 7, 28],
        [257, 119, 130, 7, 33],
        [274, 115, 134, 9, 40],
        [288, 118, 134, 7, 41],
        [291, 121, 129, 4, 41],
      ],
      skin,
    );
    loft(
      [
        [93, 219, 226, 5, 0],
        [99, 218, 233, 10, 0],
        [113, 218, 237, 12, 0],
        [151, 222, 239, 10, 1],
        [179, 227, 242, 10, 4],
        [207, 222, 234, 8, 6],
        [229, 214, 228, 6, 4],
      ],
      skin,
    );
    loft(
      [
        [75, 166, 196, 16, 0],
        [85, 157, 205, 22, 0],
        [93, 140, 221, 25, 0],
        [108, 142, 221, 27, 1],
        [137, 145, 219, 32, 4],
        [169, 150, 212, 24, 1],
        [180, 149, 213, 24, 0],
      ],
      fabric,
      back,
    );
    loft(
      [
        [168, 149, 212, 25, 1],
        [174, 148, 213, 26, 1],
        [182, 148, 213, 26, 1],
      ],
      fabric,
      (_x, y, s) => [161 + s * 8, y],
    );
    loft(
      [
        [180, 150, 212, 24, 0],
        [196, 143, 220, 30, 0],
        [218, 136, 230, 35, -1],
        [245, 132, 232, 37, -2],
        [297, 129, 239, 39, -1],
        [358, 122, 247, 45, 1],
        [414, 117, 254, 51, 2],
        [424, 143, 233, 46, 2],
      ],
      skirtFabric,
      (_x, y, s) => [164 + 10 * s, y],
      'skirt',
    );
    if(look.kurta){
      // Taper the sleeve over the upper arm. Sample the tunic's own cloth on
      // both sides so exposed skin never becomes part of its printed surface.
      const sleeveUV=(_x,y,s)=>[158+s*9,111+(y-90)*0.46];
      const legUV=(_x,y,s)=>[161+s*11,242+(y-318)*0.84];
      for(const sign of [-1,1]){
        const at=(y,off,r,depth,z)=>[y,181+sign*off-r,181+sign*off+r,depth,z];
        loft([at(316,18,16,19,0),at(361,18,17,19,0),at(409,17,16,18,1),
          at(441,16,14,15,1),at(472,14,13,13,2),at(478,14,14,14,2),
          at(484,14,13,13,1),at(490,14,14,13,2)],pants,legUV,'cloth');
        loft([at(88,35,3,5,0),at(93,41,8,11,1),at(101,46,12,14,1),
          at(119,50,13,15,2),at(143,51,12,14,3),at(166,51,11,12,5),
          at(181,50,12,13,7),at(193,50,11,12,9)],fabric,sleeveUV,'cloth');
      }
    }
    const calf = (x, y, s) => {
      const t = Math.min(1, Math.max(0, (y-hemY)/(488-hemY)));
      const centre = x < 181 ? 164 + 7 * t : 198 - 5 * t;
      return [centre + s * (8 - 3 * t), 430 + 56 * t];
    };
    loft(
      [
        [Math.min(350,hemY-15), 153, 176, 14, 0],
        [378, 153, 176, 13, 2],
        [407, 152, 176, 15, 2],
        [424, 154, 175, 14, 2],
        [468, 163, 175, 9, 3],
        [495, 163, 180, 10, 1],
      ],
      skin,
      calf,
      'calf',
    );
    loft(
      [
        [Math.min(350,hemY-15), 187, 209, 14, 1],
        [378, 187, 209, 13, 2],
        [407, 186, 210, 15, 1],
        [424, 187, 209, 14, 1],
        [468, 188, 201, 9, 1],
        [495, 186, 200, 10, 1],
      ],
      skin,
      calf,
      'calf',
    );
    const shoe = skin.clone(); shoe.map = null; shoe.color.set('#5e3320');
    loft(
      [
        [489, 164, 180, 11, 1],
        [500, 161, 181, 16, 7],
        [510, 156, 183, 31, 15],
        [517, 157, 182, 30, 15],
        [520, 162, 179, 23, 15],
      ],
      footwear,
      foot,
    );
    loft(
      [
        [489, 186, 199, 11, 1],
        [500, 184, 203, 16, 7],
        [510, 184, 209, 31, 15],
        [517, 184, 209, 30, 15],
        [520, 188, 204, 23, 15],
      ],
      footwear,
      foot,
    );
    if (bag) {
      const leather = skin.clone();
      leather.color.set(bag === '#53221b' ? '#ffffff' : bag === '#151319' ? '#332d34' : '#f7e6c5');
      if (bag === '#f7e6c5') leather.map = null;
      if(look.metal){leather.map=null;leather.color.set(bag);}
      loft(
        [
          [313, 106, 131, 7, 46],
          [320, 104, 143, 12, 46],
          [352, 97, 147, 15, 46],
          [358, 108, 147, 14, 46],
          [362, 124, 146, 11, 46],
        ],
        leather,
        (_x, _y, s) => [123 + s * 8, 348],
      );
      tube(
        [
          [-70, -47, 47],
          [-64, -24, 47],
          [-55, -21, 46],
          [-48, -23, 46],
          [-41, -52, 47],
        ],
        1.8,
        bag,
      );
      ball(2.5, 3, 1, '#bc8f51', -67, -72, 60, 0.65);
    }
  }
  if(look.shoe){
    const soles=male?[[-26,-256],[16,-256]]:[[-12,-252],[15,-252]];
    for(const [x,y] of soles){
      ball(12.5,2.4,30,'#654b39',x,y,14);
      if(look.trainers){
        ball(12.7,2.1,31,'#eee8df',x,y+1,14);
        for(let k=0;k<3;k++)tube([[x-6,y+10+k*3,37-k*2],[x,y+11+k*3,39-k*2],
          [x+6,y+10+k*3,37-k*2]],0.88,'#faf6eb');
      }
    }
  }
  root.name = male ? 'Linen shirt and tailored trousers' : 'Belted shirt dress';
}
