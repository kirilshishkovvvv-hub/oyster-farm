import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { satkaLink } from '../domain/qr';

/** The app's own address, used inside QR codes (works for GitHub Pages sub-paths). */
export function appUrl(): string {
  return window.location.href.split('#')[0];
}

/**
 * A QR image (data URL) for any text. Error correction "H" keeps a label
 * readable with up to ~30 % of it scratched, faded or overgrown at sea.
 */
export function useQrText(text: string | null, size = 240): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!text) return;
    let alive = true;
    QRCode.toDataURL(text, { width: size, margin: 1, errorCorrectionLevel: 'H' })
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setUrl(null));
    return () => {
      alive = false;
    };
  }, [text, size]);
  return text ? url : null;
}

/** QR image for a satka's label (a link that opens its record). */
export function useQrDataUrl(code: string | null, size = 240): string | null {
  return useQrText(code ? satkaLink(appUrl(), code) : null, size);
}

export function QrImage({ code, size = 240 }: { code: string; size?: number }) {
  const url = useQrDataUrl(code, size);
  if (!url) return null;
  return <img src={url} width={size} height={size} alt={`QR код ${code}`} style={{ background: '#fff', padding: 8, borderRadius: 8 }} />;
}
