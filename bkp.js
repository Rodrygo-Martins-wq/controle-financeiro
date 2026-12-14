window.BackupJSON = (() => {
  function baixarArquivo(conteudo, nomeArquivo, tipoMime) {
    const blob = new Blob([conteudo], { type: tipoMime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = nomeArquivo;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function escaparHTML(valor) {
    return String(valor ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatarDataBR(dataISO) {
    if (!dataISO) return null;
    const partes = String(dataISO).slice(0, 10).split('-');
    if (partes.length !== 3) return dataISO;
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }

  function hojeISO() {
    const dt = new Date();
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function setStatus(msg, tipo = 'neutro') {
    const statusEl = document.getElementById('backup-status');
    if (!statusEl) return;
    if (tipo === 'erro') {
      statusEl.className = 'text-sm font-medium text-red-600 dark:text-red-400';
    } else if (tipo === 'sucesso') {
      statusEl.className = 'text-sm font-medium text-emerald-600 dark:text-emerald-400';
    } else {
      statusEl.className = 'text-sm font-medium text-slate-600 dark:text-slate-300';
    }
    statusEl.innerText = msg;
  }

  function exportarExcel({
    mes,
    entradas = [],
    despesas = [],
    ajustes = [],
    cofrinho = [],
    calcularCofrinhoItem
  }) {
    const mesRef = mes || hojeISO().slice(0, 7);
    const totalGanhos = entradas.reduce((s, i) => s + Number(i.valor), 0);
    const totalDespesas = despesas.reduce((s, i) => s + Number(i.valor), 0);
    const totalPago = despesas.filter((i) => i.pago).reduce((s, i) => s + Number(i.valor), 0);
    const faltaPagar = totalDespesas - totalPago;
    const totalAjustes = ajustes.reduce((s, i) => s + Number(i.valor), 0);
    const valorCarteira = totalGanhos - totalPago + totalAjustes;

    const linhasGanhos = entradas
      .map(
        (e) => `
        <tr>
          <td>${escaparHTML(e.descricao)}</td>
          <td>${escaparHTML(formatarDataBR(e.data_recebimento) || '-')}</td>
          <td>${Number(e.valor).toFixed(2).replace('.', ',')}</td>
        </tr>
      `
      )
      .join('');

    const linhasDespesas = despesas
      .map(
        (d) => `
        <tr>
          <td>${d.pago ? 'Pago' : 'Em aberto'}</td>
          <td>${escaparHTML(d.descricao)}</td>
          <td>${escaparHTML(d.parcela_info || '-')}</td>
          <td>${escaparHTML(formatarDataBR(d.data_vencimento) || '-')}</td>
          <td>${Number(d.valor).toFixed(2).replace('.', ',')}</td>
        </tr>
      `
      )
      .join('');

    const linhasCarteira = ajustes
      .map(
        (a) => `
        <tr>
          <td>${escaparHTML(a.descricao)}</td>
          <td>${Number(a.valor).toFixed(2).replace('.', ',')}</td>
        </tr>
      `
      )
      .join('');

    const linhasCofrinho = cofrinho
      .map((c) => {
        const calc = typeof calcularCofrinhoItem === 'function' ? calcularCofrinhoItem(c) : null;
        const pct = calc ? calc.pctCdi : Number(c.percentual_cdi) || 100;
        const principal = calc ? calc.principal : Number(c.valor_inicial) || 0;
        const saldoAtual = calc ? calc.saldoAtual : principal;
        return `
          <tr>
            <td>${escaparHTML(c.descricao)}</td>
            <td>${escaparHTML(formatarDataBR(c.data_inicio) || '-')}</td>
            <td>${pct}</td>
            <td>${principal.toFixed(2).replace('.', ',')}</td>
            <td>${saldoAtual.toFixed(4).replace('.', ',')}</td>
          </tr>
        `;
      })
      .join('');

    const htmlPlanilha = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office"
            xmlns:x="urn:schemas-microsoft-com:office:excel"
            xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="UTF-8"></head>
      <body>
        <h3>Resumo - ${escaparHTML(mesRef)}</h3>
        <table border="1">
          <tr><th>Indicador</th><th>Valor (R$)</th></tr>
          <tr><td>Total Ganhos</td><td>${totalGanhos.toFixed(2).replace('.', ',')}</td></tr>
          <tr><td>Total Despesas</td><td>${totalDespesas.toFixed(2).replace('.', ',')}</td></tr>
          <tr><td>Já Pago</td><td>${totalPago.toFixed(2).replace('.', ',')}</td></tr>
          <tr><td>Falta Pagar</td><td>${faltaPagar.toFixed(2).replace('.', ',')}</td></tr>
          <tr><td>Saldo Real na Carteira</td><td>${valorCarteira.toFixed(2).replace('.', ',')}</td></tr>
        </table>
        <br/>
        <h3>Ganhos (${escaparHTML(mesRef)})</h3>
        <table border="1">
          <tr><th>Descrição</th><th>Data Recebimento</th><th>Valor (R$)</th></tr>
          ${linhasGanhos || '<tr><td colspan="3">Sem ganhos no mês</td></tr>'}
        </table>
        <br/>
        <h3>Contas e Cartões (${escaparHTML(mesRef)})</h3>
        <table border="1">
          <tr><th>Status</th><th>Descrição</th><th>Parcela</th><th>Vencimento</th><th>Valor (R$)</th></tr>
          ${linhasDespesas || '<tr><td colspan="5">Sem contas no mês</td></tr>'}
        </table>
        <br/>
        <h3>Ajustes da Carteira (${escaparHTML(mesRef)})</h3>
        <table border="1">
          <tr><th>Descrição</th><th>Valor (R$)</th></tr>
          ${linhasCarteira || '<tr><td colspan="2">Sem ajustes no mês</td></tr>'}
        </table>
        <br/>
        <h3>Cofrinho CDI</h3>
        <table border="1">
          <tr><th>Descrição</th><th>Data Início</th><th>% CDI</th><th>Valor Inicial (R$)</th><th>Saldo Atual (R$)</th></tr>
          ${linhasCofrinho || '<tr><td colspan="5">Sem aportes no cofrinho</td></tr>'}
        </table>
      </body>
      </html>
    `;

    baixarArquivo(
      '\ufeff' + htmlPlanilha,
      `controle-financeiro-${mesRef}.xls`,
      'application/vnd.ms-excel;charset=utf-8;'
    );
  }

  async function fazerBackupJSON({
    sb,
    mes,
    entradasFallback = [],
    despesasFallback = [],
    ajustesFallback = [],
    cofrinhoFallback = [],
    taxaCdiAtual
  }) {
    const mesRef = mes || hojeISO().slice(0, 7);
    const { data: todasEntradas } = await sb.from('entradas').select('*').order('id');
    const { data: todasDespesas } = await sb.from('despesas').select('*').order('id');
    const resCart = await sb.from('carteira_ajustes').select('*').order('id');
    const resCofre = await sb.from('cofrinho_movimentos').select('*').order('id');

    const taxaSalva =
      typeof taxaCdiAtual !== 'undefined'
        ? taxaCdiAtual
        : parseFloat(localStorage.getItem('taxa_cdi_anual') || '100');

    const payloadBackup = {
      versao: 1,
      gerado_em: new Date().toISOString(),
      mes_selecionado: mesRef,
      taxa_cdi_anual: taxaSalva,
      entradas: todasEntradas || entradasFallback,
      despesas: todasDespesas || despesasFallback,
      carteira_ajustes: !resCart.error && Array.isArray(resCart.data) ? resCart.data : ajustesFallback,
      cofrinho_movimentos:
        !resCofre.error && Array.isArray(resCofre.data) ? resCofre.data : cofrinhoFallback
    };

    baixarArquivo(
      JSON.stringify(payloadBackup, null, 2),
      `backup-financeiro-${hojeISO()}.json`,
      'application/json;charset=utf-8;'
    );
  }

  function validarBackupJSON(dados) {
    if (!dados || typeof dados !== 'object' || Array.isArray(dados)) {
      throw new Error('O arquivo não contém um objeto JSON válido.');
    }

    const listas = ['entradas', 'despesas', 'carteira_ajustes', 'cofrinho_movimentos'];
    const possuiAlgumaLista = listas.some((chave) => Array.isArray(dados[chave]));
    if (!possuiAlgumaLista) {
      throw new Error('O backup não contém listas de lançamentos reconhecidas.');
    }

    listas.forEach((chave) => {
      if (typeof dados[chave] !== 'undefined' && !Array.isArray(dados[chave])) {
        throw new Error(`O campo "${chave}" deve ser uma lista.`);
      }
    });

    const validarMes = (m) => /^\d{4}-\d{2}$/.test(String(m || ''));

    const entradasValidas = (dados.entradas || []).map((e, idx) => {
      const valor = Number(e && e.valor);
      if (!e || !String(e.descricao || '').trim() || !validarMes(e.mes_referencia) || !Number.isFinite(valor)) {
        throw new Error(`Registro de ganho inválido na posição ${idx + 1}.`);
      }
      return {
        mes_referencia: e.mes_referencia,
        descricao: String(e.descricao).trim(),
        valor,
        data_recebimento: e.data_recebimento ? String(e.data_recebimento).slice(0, 10) : null
      };
    });

    const despesasValidas = (dados.despesas || []).map((d, idx) => {
      const valor = Number(d && d.valor);
      if (!d || !String(d.descricao || '').trim() || !validarMes(d.mes_referencia) || !Number.isFinite(valor)) {
        throw new Error(`Registro de despesa inválido na posição ${idx + 1}.`);
      }
      return {
        mes_referencia: d.mes_referencia,
        descricao: String(d.descricao).trim(),
        categoria: d.categoria || null,
        valor,
        parcela_info: d.parcela_info || null,
        data_vencimento: d.data_vencimento ? String(d.data_vencimento).slice(0, 10) : null,
        pago: Boolean(d.pago),
        data_pagamento: d.data_pagamento ? String(d.data_pagamento).slice(0, 10) : null
      };
    });

    const ajustesValidos = (dados.carteira_ajustes || []).map((a, idx) => {
      const valor = Number(a && a.valor);
      if (!a || !String(a.descricao || '').trim() || !validarMes(a.mes_referencia) || !Number.isFinite(valor)) {
        throw new Error(`Registro de ajuste de carteira inválido na posição ${idx + 1}.`);
      }
      return {
        mes_referencia: a.mes_referencia,
        descricao: String(a.descricao).trim(),
        valor
      };
    });

    const cofrinhoValido = (dados.cofrinho_movimentos || []).map((c, idx) => {
      const valorInicial = Number(c && c.valor_inicial);
      const pct = Number(c && c.percentual_cdi);
      if (!c || !String(c.descricao || '').trim() || !Number.isFinite(valorInicial) || valorInicial === 0) {
        throw new Error(`Registro de cofrinho inválido na posição ${idx + 1}.`);
      }
      return {
        descricao: String(c.descricao).trim(),
        valor_inicial: valorInicial,
        percentual_cdi: Number.isFinite(pct) && pct >= 0 ? pct : 100,
        data_inicio: c.data_inicio ? String(c.data_inicio).slice(0, 10) : hojeISO()
      };
    });

    return {
      entradas: entradasValidas,
      despesas: despesasValidas,
      carteira_ajustes: ajustesValidos,
      cofrinho_movimentos: cofrinhoValido,
      taxa_cdi_anual: dados.taxa_cdi_anual
    };
  }

  async function restaurarBackupJSON({ sb, onAfterRestore }) {
    const inputFile = document.getElementById('arquivo-backup');
    const substituirEl = document.getElementById('substituir-backup');
    const substituir = Boolean(substituirEl && substituirEl.checked);

    setStatus('', 'neutro');

    if (!inputFile || !inputFile.files || !inputFile.files.length) {
      setStatus('Selecione um arquivo de backup (.json) primeiro.', 'erro');
      return;
    }

    try {
      const texto = await inputFile.files[0].text();
      const bruto = JSON.parse(texto);
      const dados = validarBackupJSON(bruto);

      const msgConfirm = substituir
        ? 'Isso irá APAGAR seus lançamentos atuais antes de restaurar os dados do backup. Deseja continuar?'
        : 'Deseja importar os lançamentos deste backup para sua conta?';
      if (!confirm(msgConfirm)) return;

      setStatus('Restaurando dados...', 'neutro');

      const {
        data: { user }
      } = await sb.auth.getUser();
      if (!user || !user.id) {
        throw new Error('Sessão de usuário não encontrada para gravar com segurança.');
      }
      const uid = user.id;

      if (substituir) {
        await sb.from('entradas').delete().eq('user_id', uid);
        await sb.from('despesas').delete().eq('user_id', uid);
        await sb.from('carteira_ajustes').delete().eq('user_id', uid);
        await sb.from('cofrinho_movimentos').delete().eq('user_id', uid);
      }

      if (dados.entradas.length) {
        const rowsEnt = dados.entradas.map((e) => ({ ...e, user_id: uid }));
        const { error } = await sb.from('entradas').insert(rowsEnt);
        if (error) throw error;
      }

      if (dados.despesas.length) {
        const rowsDesp = dados.despesas.map((d) => ({ ...d, user_id: uid }));
        const { error } = await sb.from('despesas').insert(rowsDesp);
        if (error) throw error;
      }

      if (dados.carteira_ajustes.length) {
        const rowsCart = dados.carteira_ajustes.map((a) => ({ ...a, user_id: uid }));
        await sb.from('carteira_ajustes').insert(rowsCart);
      }

      if (dados.cofrinho_movimentos.length) {
        const rowsCofre = dados.cofrinho_movimentos.map((c) => ({ ...c, user_id: uid }));
        await sb.from('cofrinho_movimentos').insert(rowsCofre);
      }

      if (typeof dados.taxa_cdi_anual !== 'undefined') {
        const taxaNum = Number(dados.taxa_cdi_anual);
        if (Number.isFinite(taxaNum) && taxaNum >= 0) {
          localStorage.setItem('taxa_cdi_anual', String(taxaNum));
          const elTaxa = document.getElementById('taxa-cdi-anual');
          if (elTaxa) {
            elTaxa.value = String(taxaNum);
            elTaxa.dataset.inicializado = '1';
          }
        }
      }

      inputFile.value = '';
      setStatus('Backup restaurado com sucesso!', 'sucesso');
      if (typeof onAfterRestore === 'function') {
        await onAfterRestore();
      }
    } catch (err) {
      setStatus('Falha ao restaurar backup: ' + (err.message || 'arquivo inválido'), 'erro');
    }
  }

  return {
    exportarExcel,
    fazerBackupJSON,
    restaurarBackupJSON
  };
})();
