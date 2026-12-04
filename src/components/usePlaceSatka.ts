import { useCallback } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { newId, nowISO, perform } from '../data/actions';
import { db } from '../data/localDb';
import { formatPosition, formatPositionShort, samePosition, type Position } from '../domain/position';
import { displayCode, occupantAt, type OccupiedPolicy, type Satka } from '../domain/satka';
import { errorText, t } from '../i18n/bg';
import { useUi, type Choice } from './UiProvider';

export type PlaceResult = 'placed' | 'same' | 'cancelled' | 'failed';

/**
 * Puts a satka on a position (new placement or a move). If another satka is
 * there, the user is always asked what happens to it: swap places (only when
 * the mover had a position), leave it without a position, or cancel.
 */
export function usePlaceSatka() {
  const { userName } = useAuth();
  const { toast, choose } = useUi();

  return useCallback(async (satka: Satka, position: Position): Promise<PlaceResult> => {
    if (satka.archivedAt) {
      toast(t.errors.ARCHIVED, 'error');
      return 'failed';
    }
    if (samePosition(satka.position, position)) return 'same';

    const others = (await db.satki.toArray()).filter((s) => s.id !== satka.id);
    const other = occupantAt(others, position);
    let occupied: OccupiedPolicy = 'error';
    if (other) {
      const choices: Choice<OccupiedPolicy>[] = [];
      if (satka.position) {
        choices.push({ value: 'swap', label: `Размени: ${displayCode(other)} отива на ${formatPositionShort(satka.position)}`, primary: true });
      }
      choices.push({ value: 'unplace', label: `${displayCode(other)} остава без позиция`, primary: !satka.position });
      const answer = await choose({
        title: 'Позицията е заета',
        text: `На ${formatPosition(position)} вече е ${displayCode(other)}. Какво да стане с нея?`,
        choices,
      });
      if (!answer) return 'cancelled';
      occupied = answer;
    }

    try {
      await perform({ kind: 'move', opId: newId(), satkaId: satka.id, position, occupied, performedAt: nowISO(), note: '' }, userName);
      return 'placed';
    } catch (e) {
      toast(errorText(e), 'error');
      return 'failed';
    }
  }, [userName, toast, choose]);
}
