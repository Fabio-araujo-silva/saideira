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
    QRCode.toDataURL(copiaECola, { margin: 1, width: tamanho * 2, errorCorrectionLevel: 'M', color: { dark: '#17211c', light: '#f3efe4' } })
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
      style={{ borderRadius: 6, background: '#f3efe4', padding: 8, transform: 'rotate(-1deg)', margin: '0 auto' }}
    />
  );
}
