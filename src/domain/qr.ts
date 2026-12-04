// QR labels encode a link, so a phone's built-in camera app also opens them:
//   satka     https://user.github.io/oyster-farm/#/s/SAT-00012
//   position  https://user.github.io/oyster-farm/#/p/L3-S12-P1
// The in-app scanner accepts those links or the bare codes.
import { isValidPosition, type Position } from './position';

const CODE_RE = /^SAT-\d{5,}$/;
const POSITION_RE = /^L(\d{1,2})-S(\d{1,2})-P(\d{1,2})$/;

export function normaliseCode(raw: string): string | null {
  const t = raw.trim().toUpperCase();
  if (CODE_RE.test(t)) return t;
  const m = /^(?:SAT[-\s]?)?0*(\d{1,9})$/.exec(t);
  if (m) return `SAT-${m[1].padStart(5, '0')}`;
  return null;
}

/** "L3-S12-P1" = line 3, section 12, slot 1. Latin letters so any scanner reads it. */
export function positionCode(p: Position): string {
  return `L${p.line}-S${p.section}-P${p.slot}`;
}

export function parsePositionCode(raw: string): Position | null {
  const m = POSITION_RE.exec(raw.trim().toUpperCase());
  if (!m) return null;
  const p = { line: Number(m[1]), section: Number(m[2]), slot: Number(m[3]) };
  return isValidPosition(p) ? p : null;
}

export type ScanResult =
  | { kind: 'satka'; code: string }
  | { kind: 'position'; position: Position };

/** Works out what was scanned (or typed): a satka label or a position label. */
export function parseScan(text: string): ScanResult | null {
  const t = text.trim();
  const posLink = /#\/p\/([^/?#\s]+)/.exec(t);
  if (posLink) {
    const position = parsePositionCode(decodeURIComponent(posLink[1]));
    return position ? { kind: 'position', position } : null;
  }
  const satkaLink = /#\/s\/([^/?#\s]+)/.exec(t);
  const raw = satkaLink ? decodeURIComponent(satkaLink[1]) : t;
  const position = parsePositionCode(raw);
  if (position) return { kind: 'position', position };
  const code = normaliseCode(raw);
  return code ? { kind: 'satka', code } : null;
}

/** Satka codes only (kept for callers that expect a satka). */
export function parseScannedText(text: string): string | null {
  const r = parseScan(text);
  return r?.kind === 'satka' ? r.code : null;
}

export function satkaLink(appUrl: string, code: string): string {
  const base = appUrl.split('#')[0];
  return `${base}#/s/${encodeURIComponent(code)}`;
}

export function positionLink(appUrl: string, p: Position): string {
  const base = appUrl.split('#')[0];
  return `${base}#/p/${positionCode(p)}`;
}
