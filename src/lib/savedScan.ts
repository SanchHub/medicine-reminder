export type Photo = { uri: string; width: number; height: number };
export type SavedScan = { photo: Photo; answer: unknown; readOn: string };
/** Only the web version has one (savedScan.web.ts), so that the phone app does not carry the picture. */
export const savedScan: SavedScan | null = null as SavedScan | null;
