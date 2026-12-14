window.BackupJSON = (() => {
  const TABELAS = ['entradas', 'despesas', 'carteira_ajustes', 'cofrinho_movimentos'];

  function setStatus(msg, isError = false) {
    const el = document.getElementById('backup-status');
    if (!el) return;
    el.textContent = msg;
    el.className = isError ? 'text-xs text-red-600 font-medium' : 'text-xs text-slate-600';
  }

  function escaparHTML(valor) {
    return String(valor ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]);
  }

  function baixarArquivo(nome, conteudo, tipo) {
    const blob = new Blob([conteudo], { type: tipo });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function obterUsuarioId(sb) {
    const { data, error } = await sb.auth.getUser();
    if (error) throw new Error(`Não foi possível identificar o usuário: ${error.message}`);
    const uid = data?.user?.id;
    if (!uid) throw new Error('Faça login novamente antes de gerar ou restaurar um backup.');
    return uid;
  }

  async function buscarTabela(sb, tabela, uid) {
    const { data, error } = await sb.from(tabela).select('*').eq('user_id', uid).order('id');
    if (error) throw new Error(`Falha ao consultar ${tabela}: ${error.message}`);
    return Array.isArray(data) ? data : [];
  }

  function exportarExcel({ mes, entradas = [], despesas = [], ajustes = [], cofrinho = [], calcularCofrinhoItem }) {
    try {
      const moeda = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      const linha = (rotulo, valor) => `<tr><th>${escaparHTML(rotulo)}</th><td>${escaparHTML(valor)}</td></tr>`;
      const tabela = (titulo, cabecalho, linhas) => `
        <h2>${escaparHTML(titulo)}</h2>
        <table border="1" cellspacing="0" cellpadding="5">
          <thead><tr>${cabecalho.map((h) => `<th>${escaparHTML(h)}</th>`).join('')}</tr></thead>
          <tbody>${linhas.length ? linhas.map((l) => `<tr>${l.map((v) => `<td>${escaparHTML(v)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${cabecalho.length}">Sem registros</td></tr>`}</tbody>
        </table>`;
      const ganhos = entradas.map((e) => [e.descricao, moeda(e.valor), e.data_recebimento || '']);
      const contas = despesas.map((d) => [d.descricao, d.categoria || '', moeda(d.valor), d.data_vencimento || '', d.pago ? 'Paga' : 'Pendente', d.parcela_info || '']);
      const carteira = ajustes.map((a) => [a.descricao, moeda(a.valor)]);
      const cofres = cofrinho.map((c) => {
        const calc = typeof calcularCofrinhoItem === 'function' ? calcularCofrinhoItem(c) : null;
        return [c.descricao, moeda(c.valor_inicial), `${Number(c.percentual_cdi) || 100}%`, c.data_inicio || '', calc ? moeda(calc.saldoAtual) : ''];
      });
      const totalGanhos = entradas.reduce((s, e) => s + Number(e.valor || 0), 0);
      const totalDespesas = despesas.reduce((s, d) => s + Number(d.valor || 0), 0);
      const totalAjustes = ajustes.reduce((s, a) => s + Number(a.valor || 0), 0);
      const html = `<!doctype html><html><head><meta charset="utf-8"></head><body>
        <h1>Controle Financeiro Pessoal</h1><p>Referência: ${escaparHTML(mes || 'Mês atual')}</p>
        <h2>Resumo</h2><table border="1" cellspacing="0" cellpadding="5"><tbody>
          ${linha('Total de ganhos', moeda(totalGanhos))}${linha('Total de despesas', moeda(totalDespesas))}${linha('Ajustes da carteira', moeda(totalAjustes))}${linha('Saldo após ajustes e despesas', moeda(totalGanhos - totalDespesas + totalAjustes))}
        </tbody></table>
        ${tabela('Ganhos', ['Descrição', 'Valor', 'Data de recebimento'], ganhos)}
        ${tabela('Contas e cartões', ['Descrição', 'Categoria', 'Valor', 'Vencimento', 'Status', 'Parcela'], contas)}
        ${tabela('Movimentações da carteira', ['Descrição', 'Valor'], carteira)}
        ${tabela('Cofrinho', ['Descrição', 'Principal', '% CDI', 'Data inicial', 'Saldo estimado'], cofres)}
      </body></html>`;
      baixarArquivo(`relatorio-financeiro-${mes || 'geral'}.xls`, '\ufeff' + html, 'application/vnd.ms-excel;charset=utf-8');
      return true;
    } catch (err) {
      console.error(err);
      setStatus(`Erro ao gerar Excel: ${err.message}`, true);
      return false;
    }
  }

  async function fazerBackupJSON({ sb, taxaCdiAtual } = {}) {
    if (!sb) throw new Error('Cliente Supabase não inicializado.');
    setStatus('Gerando backup completo...');
    try {
      const uid = await obterUsuarioId(sb);
      const [entradas, despesas, ajustes, cofrinho] = await Promise.all([
        buscarTabela(sb, 'entradas', uid),
        buscarTabela(sb, 'despesas', uid),
        buscarTabela(sb, 'carteira_ajustes', uid),
        buscarTabela(sb, 'cofrinho_movimentos', uid)
      ]);
      const taxa = Number.isFinite(Number(taxaCdiAtual)) ? Number(taxaCdiAtual) : 13.65;
      const payload = {
        formato: 'controle-financeiro-backup',
        versao: 3,
        exportado_em: new Date().toISOString(),
        usuario_id_origem: uid,
        taxa_cdi_anual: taxa,
        entradas, despesas, ajustes, cofrinho
      };
      baixarArquivo(`backup-financeiro-completo-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
      setStatus(`Backup completo exportado: ${entradas.length} ganhos, ${despesas.length} contas, ${ajustes.length} ajustes e ${cofrinho.length} aportes.`);
      return payload;
    } catch (err) {
      console.error(err);
      setStatus(`Falha ao gerar backup: ${err.message}`, true);
      throw err;
    }
  }

  function limparRegistro(tabela, item, dados, mesFallback) {
    const mes = item.mes_referencia || dados.mes_referencia || mesFallback;
    const descricao = String(item.descricao || '').trim();
    const valor = Number(item.valor);
    if (!descricao || !Number.isFinite(valor)) return null;
    if (tabela === 'entradas') {
      return { mes_referencia: mes, descricao, valor, data_recebimento: item.data_recebimento || null };
    }
    if (tabela === 'despesas') {
      return {
        mes_referencia: mes, descricao, valor,
        categoria: item.categoria || null,
        parcela_info: item.parcela_info || null,
        data_vencimento: item.data_vencimento || null,
        pago: Boolean(item.pago),
        data_pagamento: item.pago ? (item.data_pagamento || null) : null
      };
    }
    if (tabela === 'carteira_ajustes') return { mes_referencia: mes, descricao, valor };
    const principal = Number(item.valor_inicial ?? item.valor);
    if (!Number.isFinite(principal)) return null;
    const percentual = Number(item.percentual_cdi);
    return {
      descricao,
      valor_inicial: principal,
      percentual_cdi: Number.isFinite(percentual) && percentual >= 0 ? percentual : 100,
      data_inicio: item.data_inicio || new Date().toISOString().slice(0, 10)
    };
  }

  function assinatura(tabela, item) {
    const campos = {
      entradas: ['mes_referencia', 'descricao', 'valor', 'data_recebimento'],
      despesas: ['mes_referencia', 'descricao', 'valor', 'categoria', 'parcela_info', 'data_vencimento', 'pago', 'data_pagamento'],
      carteira_ajustes: ['mes_referencia', 'descricao', 'valor'],
      cofrinho_movimentos: ['descricao', 'valor_inicial', 'percentual_cdi', 'data_inicio']
    }[tabela];
    return JSON.stringify(campos.map((campo) => item[campo] ?? null));
  }

  async function restaurarBackupJSON({ sb, file, mesFallback, ignorarDuplicatas = true, substituirExistentes = false, onAfterAction } = {}) {
    if (!sb) throw new Error('Cliente Supabase não inicializado.');
    if (!file) {
      setStatus('Selecione um arquivo JSON antes de restaurar.', true);
      return;
    }
    setStatus('Lendo e validando arquivo...');
    try {
      const uid = await obterUsuarioId(sb);
      const dados = JSON.parse(await file.text());
      if (!dados || typeof dados !== 'object' || Array.isArray(dados)) throw new Error('Estrutura JSON inválida.');
      const arrays = {
        entradas: Array.isArray(dados.entradas) ? dados.entradas : [],
        despesas: Array.isArray(dados.despesas) ? dados.despesas : [],
        carteira_ajustes: Array.isArray(dados.ajustes) ? dados.ajustes : (Array.isArray(dados.carteira_ajustes) ? dados.carteira_ajustes : []),
        cofrinho_movimentos: Array.isArray(dados.cofrinho) ? dados.cofrinho : (Array.isArray(dados.cofrinho_movimentos) ? dados.cofrinho_movimentos : [])
      };
      const preparados = {};
      for (const tabela of TABELAS) {
        preparados[tabela] = arrays[tabela].map((item) => limparRegistro(tabela, item, dados, mesFallback)).filter(Boolean).map((item) => ({ ...item, user_id: uid }));
      }
      const total = TABELAS.reduce((s, t) => s + preparados[t].length, 0);
      if (!total) throw new Error('O arquivo não contém registros válidos para restaurar.');

      const contagens = {};
      for (const tabela of TABELAS) {
        const atuais = await buscarTabela(sb, tabela, uid);
        let novos = preparados[tabela];
        if (substituirExistentes) {
          contagens[tabela] = { recebidos: novos.length, duplicados: 0, inseridos: novos.length };
        } else if (ignorarDuplicatas) {
          const existentes = new Set(atuais.map((item) => assinatura(tabela, item)));
          const vistos = new Set();
          const filtrados = [];
          let duplicados = 0;
          for (const item of novos) {
            const chave = assinatura(tabela, item);
            if (existentes.has(chave) || vistos.has(chave)) { duplicados += 1; continue; }
            vistos.add(chave);
            filtrados.push(item);
          }
          novos = filtrados;
          preparados[tabela] = novos;
          contagens[tabela] = { recebidos: arrays[tabela].length, duplicados, inseridos: novos.length };
        } else {
          contagens[tabela] = { recebidos: arrays[tabela].length, duplicados: 0, inseridos: novos.length };
        }
      }

      const resumo = TABELAS.map((t) => `${contagens[t].inseridos} ${t}`).join(', ');
      const confirmaTexto = substituirExistentes
        ? `ATENÇÃO: isso apagará os registros atuais deste usuário nas quatro tabelas antes de importar. A operação não é transacional. Continuar?\n\nArquivo: ${file.name}\n${resumo}`
        : `Importar os registros válidos do arquivo "${file.name}"?\n${resumo}\nDuplicados ignorados: ${TABELAS.reduce((s, t) => s + contagens[t].duplicados, 0)}.`;
      if (!window.confirm(confirmaTexto)) { setStatus('Restauração cancelada.'); return; }

      setStatus('Restaurando registros...');
      if (substituirExistentes) {
        // Deleta somente registros do usuário autenticado; a confirmação explicita que não há transação entre tabelas.
        for (const tabela of TABELAS) {
          const { error } = await sb.from(tabela).delete().eq('user_id', uid);
          if (error) throw new Error(`Falha ao limpar ${tabela}: ${error.message}`);
        }
      }
      for (const tabela of TABELAS) {
        const registros = preparados[tabela];
        if (!registros.length) continue;
        const { error } = await sb.from(tabela).insert(registros);
        if (error) throw new Error(`Falha ao importar ${tabela}: ${error.message}`);
      }

      if (dados.taxa_cdi_anual !== undefined && Number.isFinite(Number(dados.taxa_cdi_anual)) && Number(dados.taxa_cdi_anual) >= 0) {
        localStorage.setItem('taxa_cdi_anual', String(Number(dados.taxa_cdi_anual)));
        const elTaxa = document.getElementById('taxa-cdi-anual');
        if (elTaxa) { elTaxa.value = String(Number(dados.taxa_cdi_anual)); elTaxa.dataset.inicializado = '1'; }
      }
      if (typeof onAfterAction === 'function') await onAfterAction();
      const totalInserido = TABELAS.reduce((s, t) => s + contagens[t].inseridos, 0);
      const totalDuplicado = TABELAS.reduce((s, t) => s + contagens[t].duplicados, 0);
      setStatus(`Restauração concluída: ${totalInserido} registro(s) importado(s); ${totalDuplicado} duplicado(s) ignorado(s).`);
      return { success: true, contagens };
    } catch (err) {
      console.error(err);
      setStatus(`Falha na restauração: ${err.message}. Verifique se alguma tabela já recebeu parte dos dados antes da falha.`, true);
      throw err;
    }
  }

  return {
    setStatus,
    exportarExcel,
    fazerBackupJSON,
    restaurarBackupJSON,
    // Aliases mantidos para compatibilidade com versões anteriores.
    exportar: fazerBackupJSON,
    restaurar: restaurarBackupJSON,
    abrirSeletor(inputId = 'arquivo-backup') {
      const input = document.getElementById(inputId);
      if (input) { input.value = ''; input.click(); }
    }
  };
})();
