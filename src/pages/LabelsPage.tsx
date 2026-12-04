import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AppBar } from '../components/bits';
import { appUrl, useQrDataUrl, useQrText } from '../components/QrImage';
import { SIZE_INFO } from '../config/categories';
import { LINE_COUNT, SECTION_COUNT, SLOTS_PER_SECTION, SLOT_NAMES } from '../config/farm';
import { useSatki } from '../data/hooks';
import { formatPositionShort, type Position } from '../domain/position';
import { positionCode, positionLink } from '../domain/qr';
import type { Satka } from '../domain/satka';

type Kind = 'satki' | 'positions';
const UNPLACED = 0; // "line" value for satki without a position

function SatkaLabel({ s }: { s: Satka & { code: string } }) {
  const url = useQrDataUrl(s.code, 400);
  return (
    <div className="label">
      {url && <img src={url} alt="" />}
      <span className="code">{s.code}</span>
      <span style={{ fontSize: '9pt' }}>{s.position ? formatPositionShort(s.position) : SIZE_INFO[s.size].label}</span>
    </div>
  );
}

function PositionLabel({ p }: { p: Position }) {
  const url = useQrText(positionLink(appUrl(), p), 400);
  return (
    <div className="label label-position">
      {url && <img src={url} alt="" />}
      <span className="pos-main">Л{p.line} · С{p.section}</span>
      <span className="pos-slot">{SLOT_NAMES[p.slot]}</span>
      <span className="code" style={{ fontSize: '8pt' }}>{positionCode(p)}</span>
    </div>
  );
}

/**
 * Printable A4 sheets of QR labels: satki (one, a line, or those without a
 * position) and positions (all 100 of a line, to fix on the ropes).
 */
export default function LabelsPage() {
  const [params] = useSearchParams();
  const ids = params.get('ids')?.split(',').filter(Boolean) ?? [];
  const satki = useSatki() ?? [];
  const [kind, setKind] = useState<Kind>('satki');
  const [line, setLine] = useState<number>(params.get('unplaced') ? UNPLACED : 1);

  const chosenSatki = useMemo(() => satki
    .filter((s): s is Satka & { code: string } => !!s.code && !s.archivedAt)
    .filter((s) => (ids.length ? ids.includes(s.id) : line === UNPLACED ? !s.position : s.position?.line === line))
    .sort((a, b) => {
      if (a.position && b.position) return (a.position.section - b.position.section) || (a.position.slot - b.position.slot);
      return a.code.localeCompare(b.code);
    }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [satki, line, params]);

  const positions = useMemo(() => {
    const out: Position[] = [];
    if (line === UNPLACED) return out;
    for (let section = 1; section <= SECTION_COUNT; section++)
      for (let slot = 1; slot <= SLOTS_PER_SECTION; slot++) out.push({ line, section, slot });
    return out;
  }, [line]);

  const waitingForCodes = kind === 'satki' && line === UNPLACED && !ids.length
    && satki.some((s) => !s.code && !s.archivedAt && !s.position);
  const count = kind === 'satki' ? chosenSatki.length : positions.length;

  return (
    <>
      <AppBar title="QR етикети" />
      <div className="page">
        <div className="no-print stack">
          {!ids.length && (
            <>
              <div className="grid2">
                <button className={`btn ${kind === 'satki' ? 'primary' : ''}`} onClick={() => setKind('satki')}>Сатки</button>
                <button className={`btn ${kind === 'positions' ? 'primary' : ''}`} onClick={() => { setKind('positions'); if (line === UNPLACED) setLine(1); }}>Позиции</button>
              </div>
              <label className="field">{kind === 'satki' ? 'Кои сатки' : 'Етикети за позициите на линия'}
                <select value={line} onChange={(e) => setLine(Number(e.target.value))}>
                  {kind === 'satki' && <option value={UNPLACED}>Без позиция (на брега)</option>}
                  {Array.from({ length: LINE_COUNT }, (_, i) => <option key={i} value={i + 1}>Линия {i + 1}</option>)}
                </select>
              </label>
            </>
          )}
          <p className="muted" style={{ margin: 0 }}>
            {count} етикета.{' '}
            {kind === 'satki'
              ? 'Сатки без постоянен номер (още несинхронизирани) не се показват.'
              : 'Всеки етикет се закрепва на своята позиция по въжето. Под кода има надпис за ръчно въвеждане.'}
          </p>
          {waitingForCodes && <div className="banner warn">Някои нови сатки още чакат номер. Свържете се с интернет и изчакайте синхронизацията.</div>}
          <p className="muted small" style={{ margin: 0 }}>
            За гравиране или трайни етикети: Печат → „Запази като PDF“ и изпратете файла на фирмата.
          </p>
          <button className="btn primary" onClick={() => window.print()} disabled={!count}>🖨️ Печат</button>
        </div>
        <div className="label-sheet">
          {kind === 'satki'
            ? chosenSatki.map((s) => <SatkaLabel key={s.id} s={s} />)
            : positions.map((p) => <PositionLabel key={positionCode(p)} p={p} />)}
        </div>
      </div>
    </>
  );
}
