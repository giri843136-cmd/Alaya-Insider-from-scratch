/**
 * UNIT G guard (owner defect, 2026-09-25: "the gate under-predicts … the
 * failure mode is the web process being killed while visitors are being
 * served — worse than no gate, because it creates false confidence").
 *
 * The projection formula is checked against MEASURED import deltas (raw runs
 * pasted in the ledger, scaffold deleted after capture):
 *   5k rows / 20k cat:  measured +61.3 MiB
 *   5k rows / 50k cat:  measured +103.3 MiB
 *   2k rows / 100k cat: measured +126.8 MiB
 *
 * THE PIN: estimateImportMiB(rows, cat) must be >= measured at every config
 * (never under-predict), and within 1.5x of it (a wildly over-predicting
 * gate would refuse everything the host could actually serve).
 */
import { estimateImportMiB } from '@/lib/import-apply';

// import-apply pulls the ESM-only uuid package; every suite in this repo
// stubs it (no DOM/network here — only the pure projection is under test).
jest.mock('uuid', () => ({
  v4: () => 'u-stub',
}));

const MEASURED: { rows: number; cat: number; deltaMiB: number }[] = [
  { rows: 5000, cat: 20000, deltaMiB: 61.3 },
  { rows: 5000, cat: 50000, deltaMiB: 103.3 },
  { rows: 2000, cat: 100000, deltaMiB: 126.8 },
];

describe('UNIT G: the memory gate never under-predicts the measured peak', () => {
  it.each(MEASURED)(
    '$rows rows / $cat catalogue: projection >= measured $deltaMiB MiB, within 1.5x',
    ({ rows, cat, deltaMiB }) => {
      const projection = estimateImportMiB(rows, cat);
      // eslint-disable-next-line no-console
      console.log(`GATE-FIT ${rows}/${cat}: projected=${projection} MiB, measured=${deltaMiB} MiB, ratio=${(projection / deltaMiB).toFixed(2)}`);
      expect(projection).toBeGreaterThanOrEqual(deltaMiB);
      expect(projection / deltaMiB).toBeLessThanOrEqual(1.5);
    },
  );
});
