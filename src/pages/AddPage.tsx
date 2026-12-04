import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { AppBar } from '../components/bits';
import { firstFree, LinePicker, PositionPicker, SizePicker, StatusPicker } from '../components/pickers';
import { useUi } from '../components/UiProvider';
import { SIZE_INFO, type Size, type Status } from '../config/categories';
import { SECTION_COUNT, SLOTS_PER_SECTION, SLOT_NAMES } from '../config/farm';
import { newId, nowISO, perform, performMany } from '../data/actions';
import { useOccupancy, useSatki } from '../data/hooks';
import { isOnline } from '../data/sync';
import { todayISO } from '../domain/dates';
import { formatPosition, isValidPosition, positionKey, type Position } from '../domain/position';
import type { Op } from '../domain/satka';
import { errorText, t } from '../i18n/bg';

type Where = 'unplaced' | 'placed';

/**
 * Add new or replacement satki: one at a time, or many at once. Normally they
 * are created on shore without a position, labelled, and placed at sea by
 * scanning; they can also be put on a position straight away.
 */
export function AddPage() {
  const [params] = useSearchParams();
  const fromMap = params.has('line');
  const [mode, setMode] = useState<'one' | 'many'>('one');

  return (
    <>
      <AppBar title={t.nav.add} />
      <div className="page">
        {!fromMap && (
          <div className="grid2">
            <button className={`btn ${mode === 'one' ? 'primary' : ''}`} aria-pressed={mode === 'one'} onClick={() => setMode('one')}>Една сатка</button>
            <button className={`btn ${mode === 'many' ? 'primary' : ''}`} aria-pressed={mode === 'many'} onClick={() => setMode('many')}>Много наведнъж</button>
          </div>
        )}
        {mode === 'one' ? <AddOne /> : <AddMany />}
      </div>
    </>
  );
}

function WherePicker({ value, onChange, placedLabel }: { value: Where; onChange(w: Where): void; placedLabel: string }) {
  return (
    <fieldset>
      <legend>Къде е сатката?</legend>
      <div className="stack">
        <button type="button" className={`btn ${value === 'unplaced' ? 'primary selected' : ''}`} aria-pressed={value === 'unplaced'} onClick={() => onChange('unplaced')}>
          На брега — без позиция
        </button>
        <button type="button" className={`btn ${value === 'placed' ? 'primary selected' : ''}`} aria-pressed={value === 'placed'} onClick={() => onChange('placed')}>
          {placedLabel}
        </button>
      </div>
      {value === 'unplaced' && (
        <span className="muted small">Отпечатайте етикета и поставете сатката в морето, като сканирате етикета на позицията и на сатката.</span>
      )}
    </fieldset>
  );
}

function AddOne() {
  const [params] = useSearchParams();
  const occupancy = useOccupancy(useSatki());
  const { userName } = useAuth();
  const { toast, confirm } = useUi();
  const navigate = useNavigate();

  const fromUrl = { line: Number(params.get('line')), section: Number(params.get('section')), slot: Number(params.get('slot')) };
  const urlPos = isValidPosition(fromUrl) ? fromUrl : null;
  const [where, setWhere] = useState<Where>(urlPos ? 'placed' : 'unplaced');
  const [pos, setPos] = useState<Position | null>(urlPos);
  const [size, setSize] = useState<Size | null>(null);
  const [status, setStatus] = useState<Status>(urlPos ? 'in_water' : 'on_land');
  const [date, setDate] = useState(todayISO());

  const value = pos ?? firstFree(occupancy, 1) ?? { line: 1, section: 1, slot: 1 };
  const position = where === 'placed' ? value : null;
  const taken = position !== null && occupancy.has(positionKey(position));

  const save = async () => {
    if (!size) return toast('Изберете размер.', 'error');
    const ok = await confirm({ title: t.nav.add, text: `${SIZE_INFO[size].label} · ${formatPosition(position)}` });
    if (!ok) return;
    const satkaId = newId();
    try {
      toast(await perform({
        kind: 'create', opId: newId(), satkaId, size, status, position, processedOn: date, performedAt: nowISO(), note: '',
      }, userName));
      navigate(`/satka/${satkaId}`, { replace: true });
    } catch (e) {
      toast(errorText(e), 'error');
    }
  };

  return (
    <>
      <h2 style={{ fontSize: '1.05rem' }}>1. Къде?</h2>
      <WherePicker value={where} onChange={(w) => { setWhere(w); setStatus(w === 'placed' ? 'in_water' : 'on_land'); }} placedLabel="Направо на позиция" />
      {where === 'placed' && <PositionPicker value={value} onChange={setPos} occupancy={occupancy} />}
      {taken && <div className="banner danger">{t.errors.POSITION_TAKEN}</div>}
      <h2 style={{ fontSize: '1.05rem' }}>2. Какво?</h2>
      <SizePicker value={size} onChange={setSize} />
      <StatusPicker value={status} onChange={setStatus} />
      <label className="field">{t.fields.lastProcessed}
        <input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />
      </label>
      <button className="btn primary" disabled={taken || !size} onClick={() => void save()}>
        ➕ {t.nav.add}
      </button>
    </>
  );
}

const MAX_UNPLACED = 200;

function AddMany() {
  const occupancy = useOccupancy(useSatki());
  const { userName } = useAuth();
  const { toast, confirm } = useUi();
  const navigate = useNavigate();

  const [where, setWhere] = useState<Where>('unplaced');
  const [count, setCount] = useState('10');
  const [line, setLine] = useState(1);
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(SECTION_COUNT);
  const [slots, setSlots] = useState<number[]>([1, 2, 3, 4]);
  const [size, setSize] = useState<Size | null>(null);
  const [status, setStatus] = useState<Status>('on_land');
  const [date, setDate] = useState(todayISO());

  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const { free, skipped } = useMemo(() => {
    const free: Position[] = [];
    let skipped = 0;
    for (let section = lo; section <= hi; section++)
      for (const slot of slots) {
        const p = { line, section, slot };
        if (occupancy.has(positionKey(p))) skipped++;
        else free.push(p);
      }
    return { free, skipped };
  }, [line, lo, hi, slots, occupancy]);

  const n = Number(count);
  const countValid = Number.isInteger(n) && n >= 1 && n <= MAX_UNPLACED;
  const positions: (Position | null)[] = where === 'placed' ? free : countValid ? Array<null>(n).fill(null) : [];

  const toggleSlot = (s: number) => setSlots(slots.includes(s) ? slots.filter((x) => x !== s) : [...slots, s].sort());

  const save = async () => {
    if (!size) return toast('Изберете размер.', 'error');
    if (where === 'unplaced' && !countValid) return toast(`Броят трябва да е между 1 и ${MAX_UNPLACED}.`, 'error');
    if (!positions.length) return toast('Няма свободни позиции в избрания участък.', 'error');
    const ok = await confirm({
      title: `Създаване на ${positions.length} сатки`,
      text: where === 'placed'
        ? `${SIZE_INFO[size].label} · Линия ${line}, секции ${lo}–${hi}.` + (skipped ? ` ${skipped} заети позиции се пропускат.` : '') + ' Всяка сатка получава собствен номер.'
        : `${SIZE_INFO[size].label} · без позиция. Всяка сатка получава собствен номер; после отпечатайте етикетите им.`,
    });
    if (!ok) return;
    const performedAt = nowISO();
    const ops: Op[] = positions.map((position) => ({
      kind: 'create', opId: newId(), satkaId: newId(), size, status, position, processedOn: date, performedAt, note: '',
    }));
    const saved = await performMany(ops, userName);
    toast(`Създадени ${saved} сатки.${isOnline() ? '' : ' Номерата ще дойдат при синхронизация.'}`);
    navigate(where === 'placed' ? '/map' : '/labels?unplaced=1', { replace: true });
  };

  const sectionOptions = Array.from({ length: SECTION_COUNT }, (_, i) => i + 1);
  return (
    <>
      <WherePicker value={where} onChange={(w) => { setWhere(w); setStatus(w === 'placed' ? 'in_water' : 'on_land'); }} placedLabel="Направо на линия (по позиции)" />
      {where === 'unplaced' ? (
        <label className="field">Брой сатки
          <input type="number" inputMode="numeric" min={1} max={MAX_UNPLACED} value={count} onChange={(e) => setCount(e.target.value)} />
        </label>
      ) : (
        <>
          <LinePicker value={line} onChange={setLine} />
          <div className="grid2">
            <label className="field">От секция
              <select value={from} onChange={(e) => setFrom(Number(e.target.value))}>
                {sectionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="field">До секция
              <select value={to} onChange={(e) => setTo(Number(e.target.value))}>
                {sectionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          </div>
          <fieldset>
            <legend>Позиции във всяка секция</legend>
            <div className="slot-grid">
              {Array.from({ length: SLOTS_PER_SECTION }, (_, i) => i + 1).map((s) => (
                <button key={s} type="button" className={`btn ${slots.includes(s) ? 'primary' : ''}`} aria-pressed={slots.includes(s)} onClick={() => toggleSlot(s)}>
                  {slots.includes(s) ? '✓ ' : ''}{SLOT_NAMES[s]}
                </button>
              ))}
            </div>
          </fieldset>
        </>
      )}
      <SizePicker value={size} onChange={setSize} />
      <StatusPicker value={status} onChange={setStatus} />
      <label className="field">{t.fields.lastProcessed}
        <input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />
      </label>
      <div className="banner info">
        Ще бъдат създадени <b>{positions.length}</b> сатки{where === 'placed' && skipped ? ` (${skipped} заети позиции се пропускат)` : ''}.
      </div>
      <button className="btn primary" disabled={!size || !positions.length} onClick={() => void save()}>
        ➕ Създай {positions.length} сатки
      </button>
    </>
  );
}
