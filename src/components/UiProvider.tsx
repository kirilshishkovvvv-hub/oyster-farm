import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n/bg';

interface ConfirmOptions {
  title: string;
  text?: string;
  okLabel?: string;
  danger?: boolean;
}

export interface Choice<T extends string> {
  value: T;
  label: string;
  primary?: boolean;
  danger?: boolean;
}

interface ChooseOptions<T extends string> {
  title: string;
  text?: string;
  choices: Choice<T>[];
}

interface UiValue {
  toast(message: string, kind?: 'info' | 'error'): void;
  confirm(opts: ConfirmOptions): Promise<boolean>;
  /** Several big buttons plus Отказ. Resolves to the chosen value, or null for Отказ. */
  choose<T extends string>(opts: ChooseOptions<T>): Promise<T | null>;
}

const UiContext = createContext<UiValue | null>(null);

export function useUi(): UiValue {
  const v = useContext(UiContext);
  if (!v) throw new Error('useUi outside UiProvider');
  return v;
}

interface Sheet {
  title: string;
  text?: string;
  choices: Choice<string>[];
  resolve(value: string | null): void;
}

/** Toast messages and a bottom sheet for confirmations and choices, shared by all pages. */
export function UiProvider({ children }: { children: ReactNode }) {
  const [toastMsg, setToastMsg] = useState<{ text: string; kind: 'info' | 'error' } | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const toast = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setToastMsg({ text, kind });
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToastMsg(null), kind === 'error' ? 5000 : 3000);
  }, []);

  const choose = useCallback(
    <T extends string>(opts: ChooseOptions<T>) =>
      new Promise<T | null>((resolve) => setSheet({ ...opts, resolve: resolve as (v: string | null) => void })),
    [],
  );

  const confirm = useCallback(
    async (opts: ConfirmOptions) =>
      (await choose({
        title: opts.title,
        text: opts.text,
        choices: [{ value: 'ok', label: opts.okLabel ?? t.confirm, primary: !opts.danger, danger: opts.danger }],
      })) === 'ok',
    [choose],
  );

  const value = useMemo(() => ({ toast, confirm, choose }), [toast, confirm, choose]);
  const close = (v: string | null) => {
    sheet?.resolve(v);
    setSheet(null);
  };

  // One choice: Отказ and the choice side by side. Several: stacked, Отказ last.
  const single = sheet?.choices.length === 1;
  return (
    <UiContext.Provider value={value}>
      {children}
      {toastMsg && (
        <div className={`toast ${toastMsg.kind === 'error' ? 'error' : ''}`} role="status" aria-live="polite">
          {toastMsg.text}
        </div>
      )}
      {sheet && (
        <div className="sheet-backdrop" onClick={() => close(null)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="sheet-title">{sheet.title}</h2>
            {sheet.text && <p className="muted" style={{ margin: 0 }}>{sheet.text}</p>}
            <div className={single ? 'grid2' : 'stack'}>
              {single && <button className="btn" onClick={() => close(null)}>{t.cancel}</button>}
              {sheet.choices.map((c, i) => (
                <button key={c.value} className={`btn ${c.danger ? 'danger' : c.primary ? 'primary' : ''}`}
                  onClick={() => close(c.value)} autoFocus={i === 0}>
                  {c.label}
                </button>
              ))}
              {!single && <button className="btn" onClick={() => close(null)}>{t.cancel}</button>}
            </div>
          </div>
        </div>
      )}
    </UiContext.Provider>
  );
}
