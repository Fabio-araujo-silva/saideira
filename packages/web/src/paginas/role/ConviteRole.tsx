import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/cliente';
import { useAvisos } from '../../componentes/Avisos';
import { Carregando, Interruptor } from '../../componentes/Controles';
import { Icone } from '../../componentes/Icone';

interface Convite {
  codigo: string;
  pin: string;
  convidadosMarcam: boolean;
}

/**
 * Chamar a galera pra conta: link do rolê + senha. Quem recebe abre, digita
 * a senha e (por padrão) marca o que consumiu.
 */
export function ConviteRole({ slug, roleId, nomeRole }: { slug: string; roleId: string; nomeRole: string }) {
  const chave = ['convite-role', slug, roleId];
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const convite = useQuery({ queryKey: chave, queryFn: () => api<Convite>('GET', `/api/grupos/${slug}/roles/${roleId}/convite`, { slug }) });
  const [novaSenha, setNovaSenha] = useState('');

  if (!convite.data) return <Carregando />;
  const c = convite.data;
  const link = `${window.location.origin}/c/${c.codigo}`;
  const texto = c.convidadosMarcam
    ? `Conta do *${nomeRole}* 🍻\n${link}\nSenha: *${c.pin}*\nAbre, toca no seu nome e marca o que você consumiu.`
    : `Conta do *${nomeRole}* 🍻\n${link}\nSenha: *${c.pin}*`;

  const mudar = async (corpo: Partial<Convite>) => {
    try {
      const r = await api<Convite>('PATCH', `/api/grupos/${slug}/roles/${roleId}/convite`, { slug, corpo });
      cliente.setQueryData(chave, r);
      if (corpo.pin) {
        setNovaSenha('');
        avisos.mostrar('Senha trocada.');
      }
    } catch (e) {
      avisos.erro(e);
    }
  };

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      avisos.mostrar('Link e senha copiados!');
    } catch {
      avisos.mostrar('Não deu pra copiar aqui. Usa o botão do zap.', { tipo: 'erro' });
    }
  };

  return (
    <div className="coluna" style={{ gap: 18 }}>
      <div style={{ textAlign: 'center', display: 'grid', gap: 4 }}>
        <span className="discreto">senha da conta</span>
        <div className="valor-gigante" style={{ letterSpacing: '0.15em' }}>
          {c.pin}
        </div>
        <span className="mini" style={{ wordBreak: 'break-all' }}>
          {link}
        </span>
      </div>

      <a className="botao botao--zap botao--grande" href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer">
        <Icone nome="zap" /> Mandar no grupo do zap
      </a>
      <button className="botao" onClick={() => void copiar()}>
        Copiar link e senha
      </button>

      <Interruptor
        ligado={c.convidadosMarcam}
        aoMudar={(v) => void mudar({ convidadosMarcam: v })}
        rotulo="Quem recebe pode marcar o que consumiu"
        descricao={c.convidadosMarcam ? 'Cada um toca no próprio nome e nos itens dele.' : 'Só dá pra ver a conta.'}
      />

      <div className="linha" style={{ alignItems: 'end' }}>
        <label className="campo" style={{ flex: 1 }}>
          <span>Trocar a senha</span>
          <input
            className="entrada dinheiro"
            inputMode="numeric"
            maxLength={4}
            placeholder="4 números"
            value={novaSenha}
            onChange={(e) => setNovaSenha(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
        </label>
        <button className="botao" disabled={novaSenha.length !== 4} onClick={() => void mudar({ pin: novaSenha })}>
          Trocar
        </button>
      </div>
    </div>
  );
}
