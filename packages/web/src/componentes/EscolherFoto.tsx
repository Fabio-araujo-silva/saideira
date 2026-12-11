import { useRef } from 'react';

/**
 * Câmera OU galeria. Com `capture`, o Safari do iPhone abre direto a câmera
 * e não deixa escolher foto já tirada; por isso são duas entradas: uma com
 * `capture` (tirar agora) e outra sem (a galeria / os arquivos).
 */
export function useEscolherFoto(aoEscolher: (arquivos: File[]) => void) {
  const camera = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const mudou = (e: React.ChangeEvent<HTMLInputElement>) => {
    const lista = e.target.files ? [...e.target.files] : [];
    e.target.value = '';
    if (lista.length > 0) aoEscolher(lista);
  };
  return {
    entradas: (
      <>
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={mudou} />
        <input ref={galeria} type="file" accept="image/*" multiple hidden onChange={mudou} />
      </>
    ),
    tirarFoto: () => camera.current?.click(),
    abrirGaleria: () => galeria.current?.click(),
  };
}
