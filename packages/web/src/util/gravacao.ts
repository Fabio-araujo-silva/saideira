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
 * Enquanto grava, expõe o volume ao vivo (0..1), os segundos e se está em
 * silêncio há um tempo — pra tela mostrar que está ouvindo de verdade.
 */
export function useGravacao(aoTerminar: (audio: { base64: string; tipoMidia: string; segundos: number }) => void, aoErro: (msg: string) => void) {
  const [ouvindo, setOuvindo] = useState(false);
  const [nivel, setNivel] = useState(0);
  const [segundos, setSegundos] = useState(0);
  const [silencio, setSilencio] = useState(false);
  const gravador = useRef<MediaRecorder | null>(null);
  const limite = useRef<number>(0);
  const quadro = useRef<number>(0);
  const contexto = useRef<AudioContext | null>(null);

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
    const inicio = performance.now();

    // medidor de volume ao vivo
    try {
      const ctx = new AudioContext();
      contexto.current = ctx;
      const analisador = ctx.createAnalyser();
      analisador.fftSize = 512;
      ctx.createMediaStreamSource(fluxo).connect(analisador);
      const amostras = new Uint8Array(analisador.fftSize);
      let ultimoSom = performance.now();
      let ultimoQuadro = 0;
      const medir = (agora: number) => {
        quadro.current = requestAnimationFrame(medir);
        if (agora - ultimoQuadro < 50) return; // ~20 por segundo basta
        ultimoQuadro = agora;
        analisador.getByteTimeDomainData(amostras);
        let soma = 0;
        for (const a of amostras) soma += ((a - 128) / 128) ** 2;
        const rms = Math.sqrt(soma / amostras.length);
        const n = Math.min(1, rms * 5.5);
        setNivel((antes) => antes * 0.4 + n * 0.6);
        if (n > 0.08) ultimoSom = agora;
        setSilencio(agora - ultimoSom > 2500);
        setSegundos(Math.floor((agora - inicio) / 1000));
      };
      quadro.current = requestAnimationFrame(medir);
    } catch {
      // sem medidor; a gravação segue
    }

    g.ondataavailable = (e) => e.data.size > 0 && pedacos.push(e.data);
    g.onstop = async () => {
      cancelAnimationFrame(quadro.current);
      void contexto.current?.close().catch(() => undefined);
      contexto.current = null;
      fluxo.getTracks().forEach((t) => t.stop());
      gravador.current = null;
      setOuvindo(false);
      setNivel(0);
      setSilencio(false);
      const duracao = Math.round((performance.now() - inicio) / 100) / 10;
      const tipoMidia = (g.mimeType || formato || 'audio/webm').split(';')[0]!;
      const blob = new Blob(pedacos, { type: tipoMidia });
      if (blob.size < 1500) {
        aoErro('Não deu pra ouvir nada. Toca, fala e toca de novo.');
        return;
      }
      aoTerminar({ base64: await paraBase64(blob), tipoMidia, segundos: duracao });
    };
    gravador.current = g;
    g.start();
    setSegundos(0);
    setOuvindo(true);
    limite.current = window.setTimeout(parar, LIMITE_MS);
  }, [aoTerminar, aoErro, parar]);

  useEffect(() => () => parar(), [parar]);
  return { disponivel: gravacaoDisponivel(), ouvindo, nivel, segundos, silencio, limiteSegundos: LIMITE_MS / 1000, comecar, parar };
}
