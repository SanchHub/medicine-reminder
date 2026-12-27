import answer from './savedAnswer.json';
import type { SavedScan } from './savedScan';

/** The made-up prescription, and what server/scan.mjs returned for it. */
export const savedScan: SavedScan = { photo: require('../../docs/sample-prescription.png'), answer, readOn: '27 December 2026' };
