import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { AppBar, Loading } from '../components/bits';
import { firstFree, PositionPicker } from '../components/pickers';
import { useUi } from '../components/UiProvider';
import { usePlaceSatka } from '../components/usePlaceSatka';
import { useOccupancy, useSatka, useSatki } from '../data/hooks';
import { isOnline } from '../data/sync';
import { formatPosition, positionKey, samePosition, type Position } from '../domain/position';
import { displayCode } from '../domain/satka';
import { t } from '../i18n/bg';

/** Move a satka, or give a satka without a position its place, by choosing on screen. */
export function MovePage() {
  const { id } = useParams();
  const satka = useSatka(id);
  const occupancy = useOccupancy(useSatki());
  const placeSatka = usePlaceSatka();
  const { toast } = useUi();
  const navigate = useNavigate();
  const [target, setTarget] = useState<Position | null>(null);

  if (satka === undefined) return <Loading />;
  if (!satka || satka.archivedAt) return <Navigate to={id ? `/satka/${id}` : '/'} replace />;

  const placing = !satka.position;
  const value = target ?? satka.position ?? firstFree(occupancy, 1) ?? { line: 1, section: 1, slot: 1 };
  const occupant = occupancy.get(positionKey(value));
  const other = occupant && occupant.id !== satka.id ? occupant : null;
  const unchanged = samePosition(value, satka.position);
  const title = placing ? 'Постави на позиция' : t.actions.move;

  const save = async () => {
    const res = await placeSatka(satka, value);
    if (res === 'placed') {
      toast(isOnline() ? t.sync.saved : t.sync.savedOffline);
      navigate(`/satka/${satka.id}`, { replace: true });
    }
  };

  return (
    <>
      <AppBar title={`${title} ${displayCode(satka)}`} />
      <div className="page">
        <div className="banner info">Сега: {formatPosition(satka.position)}</div>
        <Link to="/scan" className="btn">📷 По-лесно: сканирайте етикета на позицията и на сатката</Link>
        <PositionPicker value={value} onChange={setTarget} occupancy={occupancy} selfId={satka.id} allowOccupied />
        {other && <div className="banner warn">Позицията е заета от {displayCode(other)}. Ще ви попитам какво да стане с нея.</div>}
        <button className="btn primary" disabled={unchanged} onClick={() => void save()}>
          {title} → {formatPosition(value)}
        </button>
      </div>
    </>
  );
}
