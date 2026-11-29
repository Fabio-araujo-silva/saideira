import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api/cliente';
import { chaves, useEnvios, useGrupo, useRole } from '../api/consultas';
import type { Envio, Membro } from '../api/tipos';
import { Avatar } from '../componentes/Avatar';
import { useAvisos } from '../componentes/Avisos';
import { BarraFixa, Carregando, Folha } from '../componentes/Controles';
import { reais } from '../util/formato';
import { Icone } from '../componentes/Icone';

const ROTULO: Record<Envio['tipo'], string> = {
  cobranca: 'cobrança',
  acumulado: 'anotado',
  maquininha: 'maquininha',
  quitado: 'zerado',
  lembrete: 'lembrete',
  aviso: 'aviso',
};

/**
 * Fila de envio: um botão por pessoa que abre a conversa dela no WhatsApp
 * com a mensagem pronta. Vai marcando quem já foi; quando pagam, aparece.
 */
export function Enviar() {
  const { slug = '', roleId = '' } = useParams();
  const grupo = useGrupo(slug);
  const role = useRole(slug, roleId);
  const envios = useEnvios(slug, roleId);
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const [vendo, setVendo] = useState<Envio | null>(null);
  const resumo = sessionStorage.getItem(`saideira:resumo:${roleId}`);
  const membros = useMemo(() => new Map<string, Membro>((grupo.data?.membros ?? []).map((m) => [m.id, m])), [grupo.data?.membros]);

  const enviar = async (e: Envio) => {
    window.open(e.linkWhatsapp, '_blank', 'noopener');
    cliente.setQueryData(chaves.envios(slug, roleId), (atual: { envios: Envio[] } | undefined) =>
      atual ? { envios: atual.envios.map((x) => (x.id === e.id ? { ...x, enviadoEm: new Date().toISOString() } : x)) } : atual,
    );
    await api('POST', `/api/grupos/${slug}/roles/${roleId}/envios/${e.id}/enviado`, { slug, corpo: {} }).catch(() => undefined);
  };

  const copiar = async (texto: string, msg = 'Copiado!') => {
    try {
      await navigator.clipboard.writeText(texto);
      avisos.mostrar(msg);
    } catch {
      avisos.mostrar('Não deu pra copiar.', { tipo: 'erro' });
    }
  };

  if (!envios.data || !grupo.data) return <Carregando />;
  const lista = envios.data.envios;
  const faltam = lista.filter((e) => !e.enviadoEm).length;
  const proximo = lista.find((e) => !e.enviadoEm);

  return (
    <main className="pagina" style={{ paddingBottom: 140 }}>
      <header className="cabecalho">
        <Link to={`/g/${slug}`} className="botao botao--icone" aria-label="Início">
          <Icone nome="voltar" />
        </Link>
        <h1 className="letreiro">
          <span className="sobre">{role.data?.role.nome}</span>
          Manda no zap
        </h1>
      </header>

      <div className="lousa">
        <p className="giz" style={{ margin: 0 }}>
          {faltam === 0 ? 'Tudo enviado! Agora é só esperar o Pix cair.' : `Faltam ${faltam}. Toca em cada um: abre o zap da pessoa com a mensagem pronta, é só mandar.`}
        </p>
      </div>

      <section className="coluna" style={{ gap: 10 }}>
        {lista.map((e) => {
          const m = membros.get(e.membroId);
          const paga = e.statusCobranca === 'paga';
          return (
            <article key={e.id} className={`envio ${e.enviadoEm && !paga ? 'envio--feito' : ''}`}>
              {m && <Avatar membro={m} tam={40} />}
              <button style={{ flex: 1, textAlign: 'left' }} onClick={() => setVendo(e)}>
                <strong>{e.nome}</strong>
                <div className="mini">
                  {ROTULO[e.tipo]} · <span className="dinheiro">{reais(e.valorCentavos)}</span>
                  {!e.temWhatsapp && ' · sem WhatsApp'}
                </div>
              </button>
              {paga ? (
                <span className="etiqueta etiqueta--ok">pago</span>
              ) : (
                <button className={`botao botao--pequeno ${e.enviadoEm ? '' : 'botao--zap'}`} onClick={() => void enviar(e)}>
                  {e.enviadoEm ? 'De novo' : 'Mandar'}
                </button>
              )}
            </article>
          );
        })}
      </section>

      {resumo && (
        <button className="botao" onClick={() => void copiar(resumo, 'Resumo copiado. Cola no grupo da galera!')}>
          Copiar resumo pro grupo da galera
        </button>
      )}

      {proximo && (
        <BarraFixa>
          <button className="botao botao--zap botao--grande" onClick={() => void enviar(proximo)}>
            Mandar pro {proximo.nome.split(' ')[0]} →
          </button>
        </BarraFixa>
      )}

      <Folha aberta={vendo != null} aoFechar={() => setVendo(null)} titulo={vendo ? `Mensagem pro ${vendo.nome.split(' ')[0]}` : undefined}>
        {vendo && (
          <div className="coluna">
            <div className="balao">{vendo.texto}</div>
            <div className="linha" style={{ gap: 8 }}>
              <button className="botao" style={{ flex: 1 }} onClick={() => void copiar(vendo.texto)}>
                Copiar
              </button>
              <a className="botao" style={{ flex: 1, textDecoration: 'none' }} href={vendo.linkPagina} target="_blank" rel="noreferrer">
                Ver página
              </a>
            </div>
            <button className="botao botao--zap botao--grande" onClick={() => void enviar(vendo).then(() => setVendo(null))}>
              Abrir no WhatsApp
            </button>
          </div>
        )}
      </Folha>
    </main>
  );
}
