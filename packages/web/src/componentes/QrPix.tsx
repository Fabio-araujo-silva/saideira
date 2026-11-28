import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

/**
 * QR Code do Pix. Usa a imagem do Mercado Pago quando vem pronta; senão
 * desenha a partir do copia-e-cola (serve para a chave Pix também).
 */
export function QrPix({ copiaECola, base64, tamanho = 220 }: { copiaECola: string; base64?: string | null; tamanho?: number }) {
  const [src, setSrc] = useState<string | null>(base64 ? `data:image/png;base64,${base64}` : null);
  useEffect(() => {
    if (base64) return;
    let vivo = true;
    QRCode.toDataURL(copiaECola, { margin: 1, width: tamanho * 2, errorCorrectionLevel: 'M', color: { dark: '#1a110a', light: '#fff8ea' } })
      .then((url) => vivo && setSrc(url))
      .catch(() => vivo && setSrc(null));
    return () => {
      vivo = false;
    };
  }, [copiaECola, base64, tamanho]);
  if (!src) return null;
  return (
    <img
      src={src}
      width={tamanho}
      height={tamanho}
      alt="QR Code do Pix"
      style={{ borderRadius: 18, background: '#fff8ea', padding: 10, boxShadow: '0 10px 30px rgba(0,0,0,.4)', margin: '0 auto' }}
    />
  );
}
