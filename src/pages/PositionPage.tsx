import { Link, useParams } from 'react-router-dom';
import { AppBar, SizeChip, StatusBadge } from '../components/bits';
import { useOccupancy, useSatki } from '../data/hooks';
import { formatDate } from '../domain/dates';
import { formatPosition, positionKey } from '../domain/position';
import { parsePositionCode, positionCode } from '../domain/qr';
import { displayCode } from '../domain/satka';

/** /p/L3-S12-P1 — the address inside a position's QR label. */
export default function PositionPage() {
  const { code } = useParams();
  const position = parsePositionCode(code ?? '');
  const satki = useSatki();
  const occupancy = useOccupancy(satki);

  if (!position) {
    return (
      <>
        <AppBar title="Позиция" />
        <div className="page">
          <div className="banner warn">Непознат код на позиция: {code}</div>
          <Link to="/scan" className="btn primary">📷 Сканиране</Link>
        </div>
      </>
    );
  }

  const occupant = occupancy.get(positionKey(position));
  const pos = positionCode(position);
  return (
    <>
      <AppBar title={formatPosition(position)} />
      <div className="page">
        {occupant ? (
          <div className="card stack">
            <div className="muted small">Сега на тази позиция</div>
            <span className="code big-code">{displayCode(occupant)}</span>
            <div className="row"><SizeChip size={occupant.size} /><StatusBadge status={occupant.status} /></div>
            <div className="muted">Последна обработка: {formatDate(occupant.lastProcessedOn)}</div>
            <Link to={`/satka/${occupant.id}`} className="btn primary">Отвори досието</Link>
          </div>
        ) : satki === undefined ? null : (
          <div className="banner info">Позицията е свободна.</div>
        )}
        <Link to={`/scan?pos=${pos}`} className="btn big primary">
          <span className="ico">📷</span>{occupant ? 'Сложи друга сатка тук' : 'Сканирай сатка за тази позиция'}
        </Link>
        {!occupant && (
          <Link to={`/add?line=${position.line}&section=${position.section}&slot=${position.slot}`} className="btn">
            ➕ Създай нова сатка тук
          </Link>
        )}
        <p className="muted small" style={{ margin: 0 }}>Код на етикета: <span className="code">{pos}</span></p>
      </div>
    </>
  );
}
