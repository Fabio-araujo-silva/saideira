import { useCallback, useEffect, useRef, useState } from 'react';

type Reconhecimento = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

function construtor(): (new () => Reconhecimento) | null {
  const w = window as unknown as { SpeechRecognition?: new () => Reconhecimento; webkitSpeechRecognition?: new () => Reconhecimento };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Ditado em português (Web Speech API). Segura o botão e fala "a pizza
 * foi minha e da Ana": o texto vai aparecendo e, ao soltar, é entregue.
 */
export function useDitado(aoTerminar: (texto: string) => void) {
  const [ouvindo, setOuvindo] = useState(false);
  const [parcial, setParcial] = useState('');
  const rec = useRef<Reconhecimento | null>(null);
  const texto = useRef('');
  const disponivel = construtor() != null;

  const parar = useCallback(() => rec.current?.stop(), []);

  const comecar = useCallback(() => {
    const C = construtor();
    if (!C || rec.current) return;
    const r = new C();
    r.lang = 'pt-BR';
    r.interimResults = true;
    r.continuous = true;
    texto.current = '';
    r.onresult = (e) => {
      let tudo = '';
      for (let i = 0; i < e.results.length; i++) tudo += e.results[i]![0]!.transcript;
      texto.current = tudo;
      setParcial(tudo);
    };
    r.onend = () => {
      rec.current = null;
      setOuvindo(false);
      setParcial('');
      if (texto.current.trim()) aoTerminar(texto.current.trim());
    };
    r.onerror = () => r.stop();
    rec.current = r;
    setOuvindo(true);
    r.start();
  }, [aoTerminar]);

  useEffect(() => () => rec.current?.stop(), []);
  return { disponivel, ouvindo, parcial, comecar, parar };
}
