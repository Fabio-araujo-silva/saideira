import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiBlob } from '../../api/cliente';
import type { RoleCompleto } from '../../api/tipos';
import { Icone } from '../../componentes/Icone';

/** As fotos de comanda que deram leitura (as que falharam não ajudam a conferir). */
export function fotosDaComanda(dados: RoleCompleto) {
  return dados.comandas.filter((c) => c.status === 'lida');
}

/** Botão discreto "ver a foto da comanda" que abre a foto inteira por cima de tudo. */
export function BotaoFotosComanda({ slug, dados }: { slug: string; dados: RoleCompleto }) {
  const [aberta, setAberta] = useState(false);
  const fotos = fotosDaComanda(dados);
  if (fotos.length === 0) return null;
  return (
    <>
      <button className="botao botao--texto" style={{ justifySelf: 'center' }} onClick={() => setAberta(true)}>
        <Icone nome="comanda" tam={20} /> ver {fotos.length > 1 ? `as ${fotos.length} fotos` : 'a foto'} da comanda
      </button>
      {aberta && <VerFotos slug={slug} roleId={dados.role.id} ids={fotos.map((f) => f.id)} aoFechar={() => setAberta(false)} />}
    </>
  );
}

/**
 * A foto inteira, sem cortar. Toca pra ampliar (aí dá pra arrastar e
 * conferir cada linha); com mais de uma foto, setas pra passar.
 */
function VerFotos({ slug, roleId, ids, aoFechar }: { slug: string; roleId: string; ids: string[]; aoFechar: () => void }) {
  const [indice, setIndice] = useState(0);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [erro, setErro] = useState('');
  const [ampliada, setAmpliada] = useState(false);
  const id = ids[indice]!;

  useEffect(() => {
    const parar = new AbortController();
    const criadas: string[] = [];
    void (async () => {
      for (const foto of ids) {
        try {
          const blob = await apiBlob(`/api/grupos/${slug}/roles/${roleId}/comandas/${foto}/imagem`, { slug, sinal: parar.signal });
          const url = URL.createObjectURL(blob);
          criadas.push(url);
          setUrls((u) => ({ ...u, [foto]: url }));
        } catch (e) {
          if ((e as Error).name !== 'AbortError') setErro('Não deu pra abrir a foto.');
        }
      }
    })();
    return () => {
      parar.abort();
      criadas.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [slug, roleId, ids]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') aoFechar();
      if (e.key === 'ArrowRight') setIndice((i) => Math.min(ids.length - 1, i + 1));
      if (e.key === 'ArrowLeft') setIndice((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', tecla);
    const anterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', tecla);
      document.body.style.overflow = anterior;
    };
  }, [aoFechar, ids.length]);

  const trocar = (n: number) => {
    setAmpliada(false);
    setIndice(n);
  };

  return createPortal(
    <div className="ver-foto" role="dialog" aria-modal="true" aria-label="Foto da comanda">
      <div className="ver-foto__topo">
        <span className="mini">{ids.length > 1 ? `foto ${indice + 1} de ${ids.length} · ` : ''}toca pra {ampliada ? 'ver inteira' : 'ampliar'}</span>
        <button className="botao botao--icone" onClick={aoFechar} aria-label="Fechar">
          ✕
        </button>
      </div>
      <div className={`ver-foto__palco ${ampliada ? 'ver-foto__palco--ampliada' : ''}`}>
        {urls[id] ? (
          <img src={urls[id]} alt="Foto da comanda" onClick={() => setAmpliada((a) => !a)} />
        ) : (
          <p className="mini" style={{ textAlign: 'center', marginTop: 40 }}>{erro || 'abrindo a foto…'}</p>
        )}
      </div>
      {ids.length > 1 && (
        <div className="ver-foto__setas">
          <button className="botao botao--icone" onClick={() => trocar(indice - 1)} disabled={indice === 0} aria-label="Foto anterior">
            <Icone nome="voltar" />
          </button>
          <button className="botao botao--icone" onClick={() => trocar(indice + 1)} disabled={indice === ids.length - 1} aria-label="Próxima foto">
            <Icone nome="seguir" />
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}
