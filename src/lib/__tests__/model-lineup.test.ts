import fs from 'fs';
import path from 'path';
import { ANGLES, LINEUP_MODELS, angleIndexForDegrees, modelImagePath, nextAngleIndex } from '@/lib/model-lineup';

describe('model lineup data', () => {
  it('has exactly five angles in turntable order', () => {
    expect(ANGLES.map((a) => a.id)).toEqual(['front', 'side', 'back', 'three-quarter', 'close-up']);
  });

  it('has four models, each with garments and a search query per garment', () => {
    expect(LINEUP_MODELS.map((m) => m.id)).toEqual(['women', 'men', 'girls', 'boys']);
    for (const m of LINEUP_MODELS) {
      expect(m.garments.length).toBeGreaterThan(0);
      for (const g of m.garments) expect(g.query.trim()).toBeTruthy();
    }
  });

  it('the women model uses the six-view sheet (incl. head close-ups)', () => {
    const women = LINEUP_MODELS.find((m) => m.id === 'women')!;
    expect(women.angles!.map((a) => a.id)).toEqual([
      'front', 'side', 'back', 'close-up', 'close-up-side', 'close-up-back',
    ]);
    for (const m of LINEUP_MODELS.filter((m) => m.id !== 'women')) {
      expect(m.angles ?? ANGLES).toEqual(ANGLES);
    }
  });

  it('every angle card exists on disk', () => {
    for (const m of LINEUP_MODELS) {
      for (const a of m.angles ?? ANGLES) {
        const file = path.join(process.cwd(), 'public', modelImagePath(m.id, a.id).replace(/^\//, ''));
        expect(fs.existsSync(file)).toBe(true);
      }
    }
  });
});

describe('angleIndexForDegrees', () => {
  it('maps headings to the nearest stop', () => {
    expect(angleIndexForDegrees(0)).toBe(0);
    expect(angleIndexForDegrees(45)).toBe(1);
    expect(angleIndexForDegrees(90)).toBe(1);
    expect(angleIndexForDegrees(180)).toBe(2);
    expect(angleIndexForDegrees(270)).toBe(3);
    expect(angleIndexForDegrees(360)).toBe(0);
    expect(angleIndexForDegrees(-90)).toBe(3);
  });

  it('reserves the close-up for a full turn', () => {
    expect(angleIndexForDegrees(315)).toBe(4);
    expect(angleIndexForDegrees(300)).toBe(3);
  });

  it('honours a model-specific stop list', () => {
    const women = LINEUP_MODELS.find((m) => m.id === 'women')!;
    expect(angleIndexForDegrees(270, women.angles)).toBe(3);
    expect(angleIndexForDegrees(330, women.angles)).toBe(5);
    expect(angleIndexForDegrees(0, women.angles)).toBe(0);
  });
});

describe('nextAngleIndex', () => {
  it('wraps in both directions', () => {
    expect(nextAngleIndex(4, 1)).toBe(0);
    expect(nextAngleIndex(0, -1)).toBe(4);
    expect(nextAngleIndex(2)).toBe(3);
  });
});
