window.BackupJSON = (() => {
  const TAXA_CDI_PADRAO = 13.65;
  let restauracaoPendente = null;

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function setStatus(msg, isError = false) {
    const el = document.getElementById('backup-status');
    if (!el) return;
    el.textContent = String(msg ?? '');
    el.className = isError
      ? 'text-xs text-red-600 dark:text-red-400 font-semibold'
      : 'text-xs text-slate-600 dark:text-slate-300 font-medium';
  }

  function garantirContainerPrevia() {
    let box = document.getElementById('backup-preview');
    if (box) return box;

    const statusEl = document.getElementById('backup-status');
    const anchor = statusEl ? statusEl.parentElement : document.body;
    box = document.createElement('div');
    box.id = 'backup-preview';
    box.className =
      'hidden mt-4 p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 space-y-3 text-xs';
    anchor.appendChild(box);
    return box;
  }

  function limparPrevia() {
    restauracaoPendente = null;
    const box = document.getElementById('backup-preview');
    if (box) {
      box.innerHTML = '';
      box.classList.add('hidden');
    }
  }

  async function obterUsuarioId(sb) {
    if (!sb || !sb.auth || typeof sb.auth.getSession !== 'function') return null;
    try {
      const { data, error } = await sb.auth.getSession();
      if (error) return null;
      return data?.session?.user?.id || null;
    } catch (_) {
      return null;
    }
  }

  async function buscarTabelaFiltrada(sb, tabela, uid, mes = null) {
    let query = sb.from(tabela).select('*');
    if (mes) {
      query = query.eq('mes_referencia', mes);
    }
    if (uid) {
      query = query.eq('user_id', uid);
    }

    let { data, error } = await query.order('id');

    if (error && uid && String(error.message || '').includes('user_id')) {
      let qFallback = sb.from(tabela).select('*');
      if (mes) {
        qFallback = qFallback.eq('mes_referencia', mes);
      }
      const resFallback = await qFallback.order('id');
      data = resFallback.data;
      error = resFallback.error;
    }

    if (error) {
      return { data: [], error };
    }

    return { data: Array.isArray(data) ? data : [], error: null };
  }

  async function buscarExistentesUsuario(sb, uid) {
    const [resEnt, resDesp, resCart, resCofre] = await Promise.all([
      buscarTabelaFiltrada(sb, 'entradas', uid, null),
      buscarTabelaFiltrada(sb, 'despesas', uid, null),
      buscarTabelaFiltrada(sb, 'carteira_ajustes', uid, null),
      buscarTabelaFiltrada(sb, 'cofrinho_movimentos', uid, null)
    ]);

    const erro = resEnt.error || resDesp.error || resCart.error;
    if (erro) {
      return { error: erro, existentes: null };
    }

    return {
      error: null,
      existentes: {
        entradas: resEnt.data,
        despesas: resDesp.data,
        carteira_ajustes: resCart.data,
        cofrinho_movimentos: resCofre.data
      }
    };
  }

  function chaveEntrada(item) {
    return [
      String(item.mes_referencia || '').trim(),
      String(item.descricao || '').trim().toLowerCase(),
      Number(item.valor || 0).toFixed(2),
      String(item.data_recebimento || '').slice(0, 10)
    ].join('|');
  }

  function chaveDespesa(item) {
    return [
      String(item.mes_referencia || '').trim(),
      String(item.descricao || '').trim().toLowerCase(),
      Number(item.valor || 0).toFixed(2),
      String(item.parcela_info || '').trim().toLowerCase(),
      String(item.data_vencimento || '').slice(0, 10)
    ].join('|');
  }

  function chaveAjuste(item) {
    return [
      String(item.mes_referencia || '').trim(),
      String(item.descricao || '').trim().toLowerCase(),
      Number(item.valor || 0).toFixed(2)
    ].join('|');
  }

  function chaveCofrinho(item) {
    return [
      String(item.descricao || '').trim().toLowerCase(),
      Number(item.valor_inicial ?? item.valor ?? 0).toFixed(4),
      Number(item.percentual_cdi ?? 100).toFixed(2),
      String(item.data_inicio || '').slice(0, 10)
    ].join('|');
  }

  function classificarDuplicidades(itensLimpos, itensExistentes, fnChave) {
    const setExistentes = new Set((itensExistentes || []).map(fnChave));
    const vistosNoArquivo = new Set();
    const novos = [];
    const duplicados = [];

    for (const item of itensLimpos) {
      const chave = fnChave(item);
      if (setExistentes.has(chave) || vistosNoArquivo.has(chave)) {
        duplicados.push(item);
      } else {
        vistosNoArquivo.add(chave);
        novos.push(item);
      }
    }

    return { novos, duplicados };
  }

  function normalizarDadosBackup(dados, mesFallback) {
    const origem =
      dados && typeof dados === 'object' && dados.dados && typeof dados.dados === 'object'
        ? dados.dados
        : dados;

    const entradasRaw = Array.isArray(origem?.entradas) ? origem.entradas : [];
    const despesasRaw = Array.isArray(origem?.despesas) ? origem.despesas : [];
    const ajustesRaw = Array.isArray(origem?.ajustes)
      ? origem.ajustes
      : Array.isArray(origem?.carteira_ajustes)
      ? origem.carteira_ajustes
      : [];
    const cofrinhoRaw = Array.isArray(origem?.cofrinho)
      ? origem.cofrinho
      : Array.isArray(origem?.cofrinho_movimentos)
      ? origem.cofrinho_movimentos
      : [];

    const mesPadrao = dados?.mes_referencia || dados?.mes_referencia_ativo || mesFallback;

    const entradas = entradasRaw
      .filter((e) => e && e.descricao && !isNaN(Number(e.valor)))
      .map((e) => ({
        mes_referencia: e.mes_referencia || mesPadrao,
        descricao: String(e.descricao).trim(),
        valor: Number(e.valor),
        ...(e.data_recebimento ? { data_recebimento: String(e.data_recebimento).slice(0, 10) } : {})
      }));

    const despesas = despesasRaw
      .filter((d) => d && d.descricao && !isNaN(Number(d.valor)))
      .map((d) => ({
        mes_referencia: d.mes_referencia || mesPadrao,
        descricao: String(d.descricao).trim(),
        ...(d.categoria ? { categoria: String(d.categoria).trim() } : {}),
        valor: Number(d.valor),
        parcela_info: d.parcela_info || null,
        data_vencimento: d.data_vencimento || null,
        pago: Boolean(d.pago),
        data_pagamento: d.pago ? d.data_pagamento || new Date().toISOString().slice(0, 10) : null
      }));

    const ajustes = ajustesRaw
      .filter((a) => a && a.descricao && !isNaN(Number(a.valor)))
      .map((a) => ({
        mes_referencia: a.mes_referencia || mesPadrao,
        descricao: String(a.descricao).trim(),
        valor: Number(a.valor)
      }));

    const cofrinho = cofrinhoRaw
      .filter((c) => c && c.descricao && !isNaN(Number(c.valor_inicial ?? c.valor)))
      .map((c) => ({
        descricao: String(c.descricao).trim(),
        valor_inicial: Number(c.valor_inicial ?? c.valor),
        percentual_cdi:
          !isNaN(Number(c.percentual_cdi)) && Number(c.percentual_cdi) > 0
            ? Number(c.percentual_cdi)
            : 100,
        data_inicio: c.data_inicio || new Date().toISOString().slice(0, 10)
      }));

    return { entradas, despesas, ajustes, cofrinho };
  }

  async function inserirRegistrosValidado(sb, tabela, registros, uid) {
    if (!Array.isArray(registros) || !registros.length) {
      return { inseridosIds: [], error: null };
    }

    const payload = uid
      ? registros.map((item) => ({ user_id: uid, ...item }))
      : registros;

    let res = await sb.from(tabela).insert(payload).select('id');

    if (res.error && uid && String(res.error.message || '').includes('user_id')) {
      res = await sb.from(tabela).insert(registros).select('id');
    }

    if (res.error) {
      return { inseridosIds: [], error: res.error };
    }

    const ids = Array.isArray(res.data) ? res.data.map((r) => r.id).filter((id) => id != null) : [];
    if (ids.length !== registros.length) {
      return {
        inseridosIds: ids,
        error: new Error(`Validação falhou em ${tabela}: esperado ${registros.length}, inserido ${ids.length}.`)
      };
    }

    return { inseridosIds: ids, error: null };
  }

  async function reverterInsercoes(sb, inseridosPorTabela) {
    for (const [tabela, ids] of Object.entries(inseridosPorTabela)) {
      if (Array.isArray(ids) && ids.length) {
        await sb.from(tabela).delete().in('id', ids);
      }
    }
  }

  async function executarRestauracaoValidada(sb, uid, pacotes, substituirTudo) {
    // 1. Tenta execução transacional nativa no PostgreSQL via RPC (se a função existir no banco)
    if (uid) {
      const { data: rpcData, error: rpcError } = await sb.rpc('restaurar_backup_transacional', {
        p_substituir: Boolean(substituirTudo),
        p_entradas: pacotes.entradas,
        p_despesas: pacotes.despesas,
        p_ajustes: pacotes.ajustes,
        p_cofrinho: pacotes.cofrinho
      });

      if (!rpcError) {
        return { ok: true, modo: 'transacional_rpc', detalhe: rpcData };
      }

      const msgRpc = String(rpcError.message || '');
      const funcaoAusente =
        msgRpc.includes('restaurar_backup_transacional') ||
        msgRpc.includes('Could not find the function') ||
        rpcError.code === '42883';

      if (!funcaoAusente) {
        return { ok: false, error: rpcError };
      }
    }

    // 2. Fallback com validação estrita por etapa e reversão em caso de erro
    const inseridos = {
      entradas: [],
      despesas: [],
      carteira_ajustes: [],
      cofrinho_movimentos: []
    };

    if (substituirTudo) {
      if (!uid) {
        return {
          ok: false,
          error: new Error('Substituição completa exige usuário autenticado para isolar os dados.')
        };
      }

      const tabelasLimpar = ['entradas', 'despesas', 'carteira_ajustes', 'cofrinho_movimentos'];
      for (const tabela of tabelasLimpar) {
        const { error } = await sb.from(tabela).delete().eq('user_id', uid);
        if (error) {
          return { ok: false, error };
        }
      }
    }

    const etapas = [
      { tabela: 'entradas', dados: pacotes.entradas },
      { tabela: 'despesas', dados: pacotes.despesas },
      { tabela: 'carteira_ajustes', dados: pacotes.ajustes },
      { tabela: 'cofrinho_movimentos', dados: pacotes.cofrinho }
    ];

    for (const etapa of etapas) {
      const res = await inserirRegistrosValidado(sb, etapa.tabela, etapa.dados, uid);
      if (res.error) {
        await reverterInsercoes(sb, inseridos);
        return { ok: false, error: res.error };
      }
      inseridos[etapa.tabela] = res.inseridosIds;
    }

    return { ok: true, modo: 'validado_etapas' };
  }

  function renderizarPrevia({
    nomeArquivo,
    substituirTudo,
    ignorarDuplicatas,
    analise,
    onConfirmar,
    onCancelar
  }) {
    const box = garantirContainerPrevia();

    const linhasResumo = [
      { label: 'Ganhos', info: analise.entradas },
      { label: 'Contas e Cartões', info: analise.despesas },
      { label: 'Ajustes Carteira', info: analise.ajustes },
      { label: 'Cofrinho CDI', info: analise.cofrinho }
    ]
      .map(
        ({ label, info }) => `
        <tr class="border-b border-slate-200 dark:border-slate-700">
          <td class="py-1.5 font-semibold text-slate-700 dark:text-slate-200">${escapeHtml(label)}</td>
          <td class="py-1.5 text-right">${info.novos.length + info.duplicados.length}</td>
          <td class="py-1.5 text-right text-emerald-600 dark:text-emerald-400 font-semibold">${info.novos.length}</td>
          <td class="py-1.5 text-right text-amber-600 dark:text-amber-400 font-semibold">${info.duplicados.length}</td>
        </tr>`
      )
      .join('');

    const totalDuplicados =
      analise.entradas.duplicados.length +
      analise.despesas.duplicados.length +
      analise.ajustes.duplicados.length +
      analise.cofrinho.duplicados.length;

    const exemplosNovos = [
      ...analise.entradas.novos.slice(0, 2).map((i) => `Ganho: ${i.descricao} (${i.mes_referencia})`),
      ...analise.despesas.novos.slice(0, 2).map((i) => `Conta: ${i.descricao} (${i.mes_referencia})`),
      ...analise.ajustes.novos.slice(0, 2).map((i) => `Carteira: ${i.descricao}`),
      ...analise.cofrinho.novos.slice(0, 2).map((i) => `Cofrinho: ${i.descricao}`)
    ].slice(0, 5);

    box.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p class="font-bold text-slate-800 dark:text-white">Prévia da Restauração — ${escapeHtml(nomeArquivo)}</p>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">
            ${
              substituirTudo
                ? 'Modo SUBSTITUIÇÃO: seus registros atuais serão apagados antes de importar.'
                : ignorarDuplicatas
                ? 'Modo MESCLAR (sem duplicatas): apenas itens novos serão adicionados.'
                : 'Modo MESCLAR (incluindo duplicatas): todos os itens válidos serão adicionados.'
            }
          </p>
        </div>
        <span class="px-2.5 py-1 rounded-full font-semibold ${
          totalDuplicados > 0
            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
        }">
          ${totalDuplicados} duplicidade(s) detectada(s)
        </span>
      </div>

      <table class="w-full text-left border-collapse">
        <thead>
          <tr class="border-b border-slate-300 dark:border-slate-600 text-[11px] uppercase text-slate-500 dark:text-slate-400">
            <th class="py-1">Tabela</th>
            <th class="py-1 text-right">No arquivo</th>
            <th class="py-1 text-right">Novos</th>
            <th class="py-1 text-right">Duplicados</th>
          </tr>
        </thead>
        <tbody>${linhasResumo}</tbody>
      </table>

      ${
        exemplosNovos.length
          ? `<div class="text-[11px] text-slate-600 dark:text-slate-300">
               <span class="font-semibold">Amostra de itens:</span> ${escapeHtml(exemplosNovos.join(' • '))}
             </div>`
          : ''
      }

      <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
        <button id="btn-cancelar-previa-backup" type="button" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold">
          Cancelar
        </button>
        <button id="btn-confirmar-previa-backup" type="button" class="px-4 py-1.5 rounded-lg ${
          substituirTudo ? 'bg-red-600 hover:bg-red-700' : 'bg-emerald-600 hover:bg-emerald-700'
        } text-white font-semibold">
          ${substituirTudo ? 'Confirmar e Substituir Dados' : 'Confirmar Importação'}
        </button>
      </div>
    `;

    box.classList.remove('hidden');

    document.getElementById('btn-cancelar-previa-backup')?.addEventListener('click', () => {
      if (typeof onCancelar === 'function') onCancelar();
    });
    document.getElementById('btn-confirmar-previa-backup')?.addEventListener('click', () => {
      if (typeof onConfirmar === 'function') onConfirmar();
    });
  }

  async function exportar({ sb, mes, onAfterAction }) {
    if (!sb) {
      setStatus('Cliente Supabase não inicializado.', true);
      return;
    }

    setStatus('Gerando backup...');
    const uid = await obterUsuarioId(sb);

    const [
      { data: entradas, error: errEnt },
      { data: despesas, error: errDesp },
      { data: ajustes, error: errAj },
      { data: cofrinho, error: errCof }
    ] = await Promise.all([
      buscarTabelaFiltrada(sb, 'entradas', uid, mes),
      buscarTabelaFiltrada(sb, 'despesas', uid, mes),
      buscarTabelaFiltrada(sb, 'carteira_ajustes', uid, mes),
      buscarTabelaFiltrada(sb, 'cofrinho_movimentos', uid, null)
    ]);

    if (errEnt || errDesp) {
      setStatus('Erro ao buscar entradas ou despesas para exportar.', true);
      return;
    }

    const payload = {
      versao: 2,
      exportado_em: new Date().toISOString(),
      mes_referencia: mes,
      taxa_cdi_anual: Number(localStorage.getItem('cofrinho_taxa_cdi_anual') || TAXA_CDI_PADRAO),
      entradas: entradas || [],
      despesas: despesas || [],
      ajustes: !errAj && Array.isArray(ajustes) ? ajustes : [],
      cofrinho: !errCof && Array.isArray(cofrinho) ? cofrinho : []
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup-financeiro-${mes || 'geral'}.json`;
    a.click();
    URL.revokeObjectURL(url);

    setStatus(
      `Backup exportado (${payload.entradas.length} ganhos, ${payload.despesas.length} contas, ${payload.ajustes.length} ajustes, ${payload.cofrinho.length} movimentos no cofrinho).`
    );

    if (typeof onAfterAction === 'function') {
      await onAfterAction();
    }
  }

  function abrirSeletor(inputId = 'input-restaurar-json') {
    const input = document.getElementById(inputId);
    if (!input) return;
    input.value = '';
    input.click();
  }

  async function confirmarRestauracaoPendente() {
    if (!restauracaoPendente) return;
    const { sb, uid, analise, substituirTudo, ignorarDuplicatas, dadosCompletos, onAfterAction, fileInput } =
      restauracaoPendente;

    const pacotes = substituirTudo
      ? {
          entradas: [...analise.entradas.novos, ...analise.entradas.duplicados],
          despesas: [...analise.despesas.novos, ...analise.despesas.duplicados],
          ajustes: [...analise.ajustes.novos, ...analise.ajustes.duplicados],
          cofrinho: [...analise.cofrinho.novos, ...analise.cofrinho.duplicados]
        }
      : ignorarDuplicatas
      ? {
          entradas: analise.entradas.novos,
          despesas: analise.despesas.novos,
          ajustes: analise.ajustes.novos,
          cofrinho: analise.cofrinho.novos
        }
      : {
          entradas: [...analise.entradas.novos, ...analise.entradas.duplicados],
          despesas: [...analise.despesas.novos, ...analise.despesas.duplicados],
          ajustes: [...analise.ajustes.novos, ...analise.ajustes.duplicados],
          cofrinho: [...analise.cofrinho.novos, ...analise.cofrinho.duplicados]
        };

    const totalAImportar =
      pacotes.entradas.length +
      pacotes.despesas.length +
      pacotes.ajustes.length +
      pacotes.cofrinho.length;

    if (!substituirTudo && totalAImportar === 0) {
      setStatus('Todos os registros do arquivo já existem no sistema. Nenhuma duplicata foi inserida.');
      limparPrevia();
      return;
    }

    setStatus('Validando e restaurando registros...');
    const resultado = await executarRestauracaoValidada(sb, uid, pacotes, substituirTudo);

    if (!resultado.ok) {
      console.error(resultado.error);
      setStatus(
        `Falha na restauração: ${resultado.error?.message || 'erro ao gravar no banco'}. Nenhuma alteração incompleta foi mantida.`,
        true
      );
      return;
    }

    if (typeof dadosCompletos?.taxa_cdi_anual === 'number' && dadosCompletos.taxa_cdi_anual > 0) {
      localStorage.setItem('cofrinho_taxa_cdi_anual', String(dadosCompletos.taxa_cdi_anual));
      const inputTaxa = document.getElementById('taxa-cdi-anual');
      if (inputTaxa) inputTaxa.value = String(dadosCompletos.taxa_cdi_anual);
    }

    if (fileInput) fileInput.value = '';
    limparPrevia();

    if (typeof onAfterAction === 'function') {
      await onAfterAction(false);
    }

    setStatus(
      `Restaurado (${resultado.modo}): ${pacotes.entradas.length} ganho(s), ${pacotes.despesas.length} conta(s), ${pacotes.ajustes.length} ajuste(s) e ${pacotes.cofrinho.length} movimento(s) no cofrinho.`
    );
  }

  async function restaurar(eventOrCtx, ctxArg) {
    let file = null;
    let fileInput = null;
    let ctx = ctxArg;

    if (eventOrCtx && eventOrCtx.target && eventOrCtx.target.files) {
      fileInput = eventOrCtx.target;
      file = fileInput.files[0];
    } else {
      ctx = eventOrCtx || {};
      fileInput = document.getElementById('arquivo-backup') || document.getElementById('input-restaurar-json');
      file = fileInput?.files?.[0] || null;
    }

    const { sb, mesFallback, onAfterAction } = ctx || {};

    if (!file) {
      setStatus('Selecione um arquivo .json antes de restaurar.', true);
      return;
    }

    if (!sb) {
      setStatus('Cliente Supabase não inicializado.', true);
      return;
    }

    try {
      const uid = await obterUsuarioId(sb);
      const texto = await file.text();
      const dados = JSON.parse(texto);
      const normalizado = normalizarDadosBackup(dados, mesFallback);

      const totalItens =
        normalizado.entradas.length +
        normalizado.despesas.length +
        normalizado.ajustes.length +
        normalizado.cofrinho.length;

      if (!totalItens) {
        setStatus('Arquivo JSON válido, mas sem registros válidos para restaurar.', true);
        limparPrevia();
        return;
      }

      setStatus('Analisando prévia e verificando duplicidades...');
      const { error: errExist, existentes } = await buscarExistentesUsuario(sb, uid);
      if (errExist) {
        setStatus(`Erro ao consultar registros atuais para detecção de duplicidades: ${errExist.message}`, true);
        return;
      }

      const analise = {
        entradas: classificarDuplicidades(normalizado.entradas, existentes.entradas, chaveEntrada),
        despesas: classificarDuplicidades(normalizado.despesas, existentes.despesas, chaveDespesa),
        ajustes: classificarDuplicidades(normalizado.ajustes, existentes.carteira_ajustes, chaveAjuste),
        cofrinho: classificarDuplicidades(normalizado.cofrinho, existentes.cofrinho_movimentos, chaveCofrinho)
      };

      const chkSubstituir = document.getElementById('substituir-backup');
      const chkIgnorarDup = document.getElementById('ignorar-duplicatas-backup');
      const substituirTudo = Boolean(chkSubstituir && chkSubstituir.checked);
      const ignorarDuplicatas = chkIgnorarDup ? Boolean(chkIgnorarDup.checked) : true;

      restauracaoPendente = {
        sb,
        uid,
        analise,
        substituirTudo,
        ignorarDuplicatas,
        dadosCompletos: dados,
        onAfterAction,
        fileInput
      };

      setStatus('Prévia gerada. Confirme abaixo para aplicar a restauração.');
      renderizarPrevia({
        nomeArquivo: file.name,
        substituirTudo,
        ignorarDuplicatas,
        analise,
        onConfirmar: confirmarRestauracaoPendente,
        onCancelar: () => {
          limparPrevia();
          setStatus('Restauração cancelada.');
        }
      });
    } catch (err) {
      console.error(err);
      setStatus('Falha ao ler o arquivo: verifique se é um JSON de backup válido.', true);
    }
  }

  return {
    escapeHtml,
    setStatus,
    exportar,
    fazerBackupJSON: exportar,
    abrirSeletor,
    restaurar,
    restaurarBackupJSON: (ctx) => restaurar(null, ctx)
  };
})();
