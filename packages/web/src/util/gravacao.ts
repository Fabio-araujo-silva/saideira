import { useCallback, useEffect, useRef, useState } from 'react';

const LIMITE_MS = 30_000;

/** O formato que este navegador grava (Chrome/Android: webm; iPhone: mp4). */
function formatoGravacao(): string | undefined {
  const opcoes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return opcoes.find((t) => MediaRecorder.isTypeSupported?.(t));
}

export function gravacaoDisponivel(): boolean {
  // getUserMedia só existe em página segura (https ou localhost)
  return typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
}

function paraBase64(blob: Blob): Promise<string> {
  return new Promise((ok, falha) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(String(leitor.result).split(',')[1] ?? '');
    leitor.onerror = () => falha(leitor.error);
    leitor.readAsDataURL(blob);
  });
}

/**
 * Grava o microfone (toca pra começar, toca pra parar; para sozinho em 30 s)
 * e entrega o áudio em base64, pra ElevenLabs transcrever no servidor.
 */
export function useGravacao(aoTerminar: (audio: { base64: string; tipoMidia: string }) => void, aoErro: (msg: string) => void) {
  const [ouvindo, setOuvindo] = useState(false);
  const gravador = useRef<MediaRecorder | null>(null);
  const limite = useRef<number>(0);

  const parar = useCallback(() => {
    window.clearTimeout(limite.current);
    if (gravador.current?.state === 'recording') gravador.current.stop();
  }, []);

  const comecar = useCallback(async () => {
    if (gravador.current) return;
    let fluxo: MediaStream;
    try {
      fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      aoErro('Sem acesso ao microfone. Libera nas permissões do navegador.');
      return;
    }
    const formato = formatoGravacao();
    const g = new MediaRecorder(fluxo, formato ? { mimeType: formato } : undefined);
    const pedacos: Blob[] = [];
    g.ondataavailable = (e) => e.data.size > 0 && pedacos.push(e.data);
    g.onstop = async () => {
      fluxo.getTracks().forEach((t) => t.stop());
      gravador.current = null;
      setOuvindo(false);
      const tipoMidia = (g.mimeType || formato || 'audio/webm').split(';')[0]!;
      const blob = new Blob(pedacos, { type: tipoMidia });
      if (blob.size < 1500) return; // toque sem fala
      aoTerminar({ base64: await paraBase64(blob), tipoMidia });
    };
    gravador.current = g;
    g.start();
    setOuvindo(true);
    limite.current = window.setTimeout(parar, LIMITE_MS);
  }, [aoTerminar, aoErro, parar]);

  useEffect(() => () => parar(), [parar]);
  return { disponivel: gravacaoDisponivel(), ouvindo, comecar, parar };
}
