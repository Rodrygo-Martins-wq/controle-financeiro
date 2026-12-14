window.BackupJSON = (() => {
  const TAXA_CDI_PADRAO = 13.65;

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
      ? 'text-xs text-red-600 dark:text-red-400 font-medium'
      : 'text-xs text-slate-600 dark:text-slate-300';
  }

  async function obterUsuarioId(sb) {
    if (!sb || !sb.auth || typeof sb.auth.getSession !== 'function') return null;
    try {
      const { data } = await sb.auth.getSession();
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

    return { data, error };
  }

  async function inserirRegistros(sb, tabela, registros, uid) {
    if (!Array.isArray(registros) || !registros.length) return;

    const comUsuario = uid
      ? registros.map((item) => ({ user_id: uid, ...item }))
      : registros;

    let { error } = await sb.from(tabela).insert(comUsuario);

    if (error && uid && String(error.message || '').includes('user_id')) {
      const resFallback = await sb.from(tabela).insert(registros);
      error = resFallback.error;
    }

    if (error) throw error;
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

  async function restaurar(event, { sb, mesFallback, onAfterAction }) {
    const file = event?.target?.files && event.target.files[0];
    if (!file) return;

    if (!sb) {
      setStatus('Cliente Supabase não inicializado.', true);
      return;
    }

    try {
      const uid = await obterUsuarioId(sb);
      const texto = await file.text();
      const dados = JSON.parse(texto);

      const entradasRaw = Array.isArray(dados.entradas) ? dados.entradas : [];
      const despesasRaw = Array.isArray(dados.despesas) ? dados.despesas : [];
      const ajustesRaw = Array.isArray(dados.ajustes)
        ? dados.ajustes
        : (Array.isArray(dados.carteira_ajustes) ? dados.carteira_ajustes : []);
      const cofrinhoRaw = Array.isArray(dados.cofrinho)
        ? dados.cofrinho
        : (Array.isArray(dados.cofrinho_movimentos) ? dados.cofrinho_movimentos : []);

      if (!entradasRaw.length && !despesasRaw.length && !ajustesRaw.length && !cofrinhoRaw.length) {
        setStatus('Arquivo JSON válido, mas sem registros para restaurar.', true);
        return;
      }

      const entradasLimpa = entradasRaw
        .filter((e) => e && e.descricao && !isNaN(Number(e.valor)))
        .map((e) => ({
          mes_referencia: e.mes_referencia || dados.mes_referencia || mesFallback,
          descricao: String(e.descricao).trim(),
          valor: Number(e.valor),
          ...(e.data_recebimento ? { data_recebimento: String(e.data_recebimento).slice(0, 10) } : {})
        }));

      const despesasLimpa = despesasRaw
        .filter((d) => d && d.descricao && !isNaN(Number(d.valor)))
        .map((d) => ({
          mes_referencia: d.mes_referencia || dados.mes_referencia || mesFallback,
          descricao: String(d.descricao).trim(),
          ...(d.categoria ? { categoria: String(d.categoria).trim() } : {}),
          valor: Number(d.valor),
          parcela_info: d.parcela_info || null,
          data_vencimento: d.data_vencimento || null,
          pago: Boolean(d.pago),
          data_pagamento: d.pago ? (d.data_pagamento || new Date().toISOString().slice(0, 10)) : null
        }));

      const ajustesLimpa = ajustesRaw
        .filter((a) => a && a.descricao && !isNaN(Number(a.valor)))
        .map((a) => ({
          mes_referencia: a.mes_referencia || dados.mes_referencia || mesFallback,
          descricao: String(a.descricao).trim(),
          valor: Number(a.valor)
        }));

      const cofrinhoLimpa = cofrinhoRaw
        .filter((c) => c && c.descricao && !isNaN(Number(c.valor_inicial ?? c.valor)))
        .map((c) => ({
          descricao: String(c.descricao).trim(),
          valor_inicial: Number(c.valor_inicial ?? c.valor),
          percentual_cdi: !isNaN(Number(c.percentual_cdi)) && Number(c.percentual_cdi) > 0
            ? Number(c.percentual_cdi)
            : 100,
          data_inicio: c.data_inicio || new Date().toISOString().slice(0, 10)
        }));

      const confirmar = confirm(
        `Restaurar ${entradasLimpa.length} ganho(s), ${despesasLimpa.length} conta(s), ${ajustesLimpa.length} ajuste(s) e ${cofrinhoLimpa.length} movimento(s) do cofrinho do arquivo "${escapeHtml(file.name)}"?`
      );
      if (!confirmar) {
        setStatus('Restauração cancelada.');
        return;
      }

      setStatus('Restaurando registros...');

      await inserirRegistros(sb, 'entradas', entradasLimpa, uid);
      await inserirRegistros(sb, 'despesas', despesasLimpa, uid);

      if (ajustesLimpa.length) {
        try {
          await inserirRegistros(sb, 'carteira_ajustes', ajustesLimpa, uid);
        } catch (_) {
          const scopeUid = uid || 'anon';
          const chave = `carteira_ajustes_${scopeUid}_${mesFallback || 'padrao'}`;
          const atual = JSON.parse(localStorage.getItem(chave) || '[]');
          const novos = ajustesLimpa.map((item, idx) => ({
            id: Date.now() + idx,
            ...item
          }));
          localStorage.setItem(chave, JSON.stringify([...atual, ...novos]));
        }
      }

      await inserirRegistros(sb, 'cofrinho_movimentos', cofrinhoLimpa, uid);

      if (typeof onAfterAction === 'function') {
        await onAfterAction();
      }

      setStatus(
        `Restaurado: ${entradasLimpa.length} ganho(s), ${despesasLimpa.length} conta(s), ${ajustesLimpa.length} ajuste(s) e ${cofrinhoLimpa.length} movimento(s) no cofrinho.`
      );
    } catch (err) {
      console.error(err);
      setStatus('Falha ao restaurar: verifique se o arquivo é um JSON de backup válido.', true);
    }
  }

  return {
    escapeHtml,
    setStatus,
    exportar,
    abrirSeletor,
    restaurar
  };
})();
