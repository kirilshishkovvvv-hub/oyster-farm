import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AppBar } from '../components/bits';
import { usePlaceSatka } from '../components/usePlaceSatka';
import { useOccupancy, useSatki } from '../data/hooks';
import { db } from '../data/localDb';
import { formatPosition, positionKey, type Position } from '../domain/position';
import { parsePositionCode, parseScan } from '../domain/qr';
import { displayCode, type Satka } from '../domain/satka';

type CamError = 'insecure' | 'unsupported' | 'denied' | 'notfound' | 'busy' | 'failed';

const CAM_ERROR_TEXT: Record<CamError, { title: string; help: string }> = {
  insecure: {
    title: 'Камерата работи само през защитена връзка (https).',
    help: 'Отворете приложението от официалния му адрес, започващ с https://.',
  },
  unsupported: {
    title: 'Този браузър не поддържа камера.',
    help: 'Използвайте Chrome (Android) или Safari (iPhone), или въведете кодовете ръчно.',
  },
  denied: {
    title: 'Достъпът до камерата е отказан.',
    help: 'Android/Chrome: натиснете катинарчето до адреса → Разрешения → Камера → Разреши. iPhone: Настройки → Safari → Камера → Разреши. След това натиснете „Опитай отново“.',
  },
  notfound: {
    title: 'Не е открита камера на устройството.',
    help: 'Въведете кодовете ръчно.',
  },
  busy: {
    title: 'Камерата се използва от друго приложение.',
    help: 'Затворете другите приложения с камера (или видеоразговор) и натиснете „Опитай отново“.',
  },
  failed: {
    title: 'Камерата не можа да се стартира.',
    help: 'Натиснете „Опитай отново“ или въведете кодовете ръчно.',
  },
};

function classify(e: unknown): CamError {
  const name = (e as { name?: string })?.name ?? String(e);
  if (/NotAllowed|Permission|Security/i.test(name)) return 'denied';
  if (/NotFound|DevicesNotFound|Overconstrained/i.test(name)) return 'notfound';
  if (/NotReadable|TrackStart|AbortError/i.test(name)) return 'busy';
  return 'failed';
}

const looksRear = (label: string) => /back|rear|environment|задн|основн|wide|ultra/i.test(label);
const looksFront = (label: string) => /front|user|face|предн/i.test(label);

/**
 * Asks for camera permission and finds the rear camera: tries the exact
 * "environment" camera, then a preferred one, then any camera.
 */
async function findCamera(): Promise<{ deviceId: string; cameras: MediaDeviceInfo[] }> {
  const attempts: MediaStreamConstraints[] = [
    { video: { facingMode: { exact: 'environment' } } },
    { video: { facingMode: 'environment' } },
    { video: true },
  ];
  let stream: MediaStream | null = null;
  let lastError: unknown = null;
  for (const c of attempts) {
    try {
      stream = await navigator.mediaDevices.getUserMedia(c);
      break;
    } catch (e) {
      lastError = e;
      if (classify(e) === 'denied' || classify(e) === 'busy') throw e;
    }
  }
  if (!stream) throw lastError;
  const track = stream.getVideoTracks()[0];
  let deviceId = track.getSettings().deviceId ?? '';
  const facing = track.getSettings().facingMode;
  stream.getTracks().forEach((tr) => tr.stop());

  // Labels are only available after permission was granted.
  const cameras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  const current = cameras.find((c) => c.deviceId === deviceId);
  if (facing !== 'environment' && (!current || looksFront(current.label))) {
    const rear = cameras.find((c) => looksRear(c.label));
    if (rear) deviceId = rear.deviceId;
  }
  return { deviceId: deviceId || cameras[0]?.deviceId || '', cameras };
}

const REPEAT_MS = 3000; // the same label seen again within this time is ignored

/**
 * Placing satki at sea: scan the position's label and the satka's label, in
 * either order. The camera stays on, so a whole line can be done in one go.
 */
export default function ScanPage() {
  const [params] = useSearchParams();
  const placeSatka = usePlaceSatka();
  const occupancy = useOccupancy(useSatki());
  const scanner = useRef<Html5Qrcode | null>(null);
  const generation = useRef(0);
  const busy = useRef(false);
  const lastSeen = useRef({ text: '', at: 0 });
  // Labels of the pair just placed stay in front of the camera for a moment;
  // ignore them until a different label is scanned, so nothing is moved twice.
  const blocked = useRef(new Set<string>());
  const pendingTexts = useRef<{ position?: string; satka?: string }>({});

  const [pendingPos, setPendingPos] = useState<Position | null>(() => parsePositionCode(params.get('pos') ?? ''));
  const [pendingSatka, setPendingSatka] = useState<Satka | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [error, setError] = useState<CamError | null>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [cameraId, setCameraId] = useState<string>('');
  const [running, setRunning] = useState(false);
  const [manual, setManual] = useState('');

  const clearPending = () => {
    setPendingPos(null);
    setPendingSatka(null);
    pendingTexts.current = {};
  };

  const place = async (satka: Satka, position: Position) => {
    busy.current = true;
    const res = await placeSatka(satka, position);
    busy.current = false;
    const texts = pendingTexts.current;
    blocked.current = new Set([texts.position, texts.satka].filter((x): x is string => !!x));
    clearPending();
    if (res === 'placed') {
      navigator.vibrate?.([80, 60, 80]);
      setResult({ ok: true, text: `✓ ${displayCode(satka)} → ${formatPosition(position)}` });
    } else if (res === 'same') {
      setResult({ ok: true, text: `${displayCode(satka)} вече е на ${formatPosition(position)}.` });
    } else if (res === 'cancelled') {
      setResult({ ok: false, text: 'Отказано. Нищо не е променено.' });
    } else {
      setResult(null);
    }
  };

  const handle = async (text: string) => {
    const r = parseScan(text);
    if (!r) {
      setResult({ ok: false, text: 'Този QR код не е от фермата.' });
      return;
    }
    if (r.kind === 'position') {
      pendingTexts.current.position = text;
      if (pendingSatka) return place(pendingSatka, r.position);
      navigator.vibrate?.(40);
      setPendingPos(r.position);
      setResult(null);
      return;
    }
    const satka = await db.satki.where('code').equals(r.code).first();
    if (!satka) {
      setResult({ ok: false, text: `Сатка ${r.code} не е намерена на това устройство. Ако е създадена току-що от друг телефон, изчакайте синхронизация.` });
      return;
    }
    if (satka.archivedAt) {
      setResult({ ok: false, text: `${displayCode(satka)} е архивирана и не може да се поставя.` });
      return;
    }
    pendingTexts.current.satka = text;
    if (pendingPos) return place(satka, pendingPos);
    navigator.vibrate?.(40);
    setPendingSatka(satka);
    setResult(null);
  };

  // The camera callback is created once; it always calls the latest handler.
  const handleRef = useRef(handle);
  useEffect(() => {
    handleRef.current = handle;
  });

  const onScan = useCallback((text: string) => {
    if (busy.current) return;
    const now = Date.now();
    if (text === lastSeen.current.text && now - lastSeen.current.at < REPEAT_MS) return;
    lastSeen.current = { text, at: now };
    if (blocked.current.has(text)) return;
    blocked.current.clear();
    void handleRef.current(text);
  }, []);

  const stop = useCallback(async () => {
    const sc = scanner.current;
    scanner.current = null;
    setRunning(false);
    if (!sc) return;
    try {
      if (sc.isScanning) await sc.stop();
      sc.clear();
    } catch {
      /* already stopped */
    }
  }, []);

  const start = useCallback(async (preferredId?: string) => {
    const myGen = ++generation.current;
    await stop();
    setError(null);
    if (!window.isSecureContext) return setError('insecure');
    if (!navigator.mediaDevices?.getUserMedia) return setError('unsupported');
    try {
      let id = preferredId;
      if (!id) {
        const found = await findCamera();
        id = found.deviceId;
        setCameras(found.cameras);
      }
      // A newer start (or leaving the screen) happened while we waited.
      if (myGen !== generation.current) return;
      setCameraId(id);
      const sc = new Html5Qrcode('qr-reader', { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], verbose: false });
      scanner.current = sc;
      await sc.start(
        id || { facingMode: 'environment' },
        { fps: 10, qrbox: (w, h) => { const s = Math.floor(Math.min(w, h) * 0.75); return { width: s, height: s }; } },
        onScan,
        () => { /* no code in this frame */ },
      );
      if (myGen !== generation.current) {
        try {
          await sc.stop();
          sc.clear();
        } catch {
          /* already stopped */
        }
        if (scanner.current === sc) scanner.current = null;
        return;
      }
      setRunning(true);
    } catch (e) {
      if (myGen !== generation.current) return;
      await stop();
      setError(classify(e));
    }
  }, [stop, onScan]);

  useEffect(() => {
    const gen = generation;
    void start();
    return () => {
      gen.current++;
      void stop();
    };
    // Start once on open; release the camera when leaving the screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitManual = (e: FormEvent) => {
    e.preventDefault();
    if (!manual.trim()) return;
    blocked.current.clear();
    void handle(manual.trim());
    setManual('');
  };

  const occupant = pendingPos ? occupancy.get(positionKey(pendingPos)) : undefined;

  return (
    <>
      <AppBar title="Сканиране" />
      <div className="page">
        <div id="qr-reader" style={{ width: '100%', minHeight: running ? 280 : 0, background: '#000', borderRadius: 14, overflow: 'hidden' }} />
        {running && !pendingPos && !pendingSatka && (
          <p className="muted" style={{ margin: 0, textAlign: 'center' }}>
            Сканирайте етикета на позицията и етикета на сатката — в произволен ред.
          </p>
        )}

        {result && <div className={`banner ${result.ok ? 'success' : 'warn'}`} role="status">{result.text}</div>}

        <div className="card stack" aria-live="polite">
          <div className={`scan-step ${pendingPos ? 'done' : ''}`}>
            <span className="scan-step-mark">{pendingPos ? '✓' : '1'}</span>
            <div>
              <div className="muted small">Позиция</div>
              <b>{pendingPos ? formatPosition(pendingPos) : 'сканирайте етикета на позицията'}</b>
              {pendingPos && (
                <div className="small">
                  {occupant
                    ? <>Сега там: <Link to={`/satka/${occupant.id}`}>{displayCode(occupant)}</Link></>
                    : 'Свободна позиция'}
                </div>
              )}
            </div>
          </div>
          <div className={`scan-step ${pendingSatka ? 'done' : ''}`}>
            <span className="scan-step-mark">{pendingSatka ? '✓' : '2'}</span>
            <div>
              <div className="muted small">Сатка</div>
              <b>{pendingSatka ? displayCode(pendingSatka) : 'сканирайте етикета на сатката'}</b>
              {pendingSatka && (
                <div className="small">
                  {formatPosition(pendingSatka.position)} · <Link to={`/satka/${pendingSatka.id}`}>Отвори досието</Link>
                </div>
              )}
            </div>
          </div>
          {(pendingPos || pendingSatka) && (
            <button className="btn" onClick={() => { clearPending(); setResult(null); }}>Изчисти и започни отначало</button>
          )}
        </div>

        {error && (
          <div className="banner danger" role="alert">
            <div>{CAM_ERROR_TEXT[error].title}</div>
            <div style={{ fontWeight: 500, marginTop: 6 }}>{CAM_ERROR_TEXT[error].help}</div>
          </div>
        )}
        {(error || !running) && error !== 'insecure' && error !== 'unsupported' && (
          <button className="btn primary" onClick={() => void start(cameraId || undefined)}>📷 Опитай отново</button>
        )}
        {cameras.length > 1 && running && (
          <label className="field">Камера
            <select value={cameraId} onChange={(e) => void start(e.target.value)}>
              {cameras.map((c, i) => <option key={c.deviceId} value={c.deviceId}>{c.label || `Камера ${i + 1}`}</option>)}
            </select>
          </label>
        )}

        <form className="card stack" onSubmit={submitManual}>
          <label className="field">Или въведете код ръчно
            <input type="text" className="big-input" placeholder="12 или L3-S12-P1" value={manual}
              autoCapitalize="characters" onChange={(e) => setManual(e.target.value)} />
          </label>
          <span className="muted small">Номер на сатка (напр. 12) или код на позиция от етикета (напр. L3-S12-P1).</span>
          <button className="btn">Въведи</button>
        </form>
      </div>
    </>
  );
}
