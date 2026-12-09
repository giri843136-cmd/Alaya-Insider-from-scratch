const fs = require('fs');
const { localImageVector } = require('./src/lib/discovery/provider');
const { cosine } = require('./src/lib/discovery/vector-index');
const sharp = require('sharp');

(async () => {
  const A = 'public/images/products/bo-beosound-a1.jpg';
  const B = 'public/images/products/muji-humidifier.jpg';
  const C = 'public/images/products/le-creuset-dutch-oven.jpg';

  const va = await localImageVector(new Uint8Array(fs.readFileSync(A)));
  const vb = await localImageVector(new Uint8Array(fs.readFileSync(B)));
  const vc = await localImageVector(new Uint8Array(fs.readFileSync(C)));

  // A shopper's photo: same product, re-encoded and downscaled.
  const reA = await sharp(A).resize(400).jpeg({ quality: 70 }).toBuffer();
  const vr = await localImageVector(new Uint8Array(reA));

  console.log('SAME product, re-encoded :', cosine(va, vr).toFixed(4), '  <-- must pass the floor');
  console.log('DIFFERENT A vs B         :', cosine(va, vb).toFixed(4));
  console.log('DIFFERENT A vs C         :', cosine(va, vc).toFixed(4));
  console.log('DIFFERENT B vs C         :', cosine(vb, vc).toFixed(4));
  console.log();
  console.log('floor in code (image)    : 0.9000');
  console.log('=> a different product scoring below 0.90 is unreachable,');
  console.log('   which is most real catalogue photos.');
})();
