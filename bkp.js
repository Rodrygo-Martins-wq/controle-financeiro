window.BackupJSON = (() => {
  function setStatus(msg, isError = false) {
    const el = document.getElementById('backup-status');
    if (!el) return;
    el.textContent = msg;
    el.className = isError
      ? 'text-xs text-red-600 font-medium'
      : 'text-xs text-slate-600';
  }

  async function exportar({ sb, mes, onAfterAction }) {
    if (!sb) {
      setStatus('Cliente Supabase não inicializado.', true);
      return;
    }

    setStatus('Gerando backup...');

    const { data: entradas, error: errEnt } = await sb
      .from('entradas')
      .select('*')
      .eq('mes_referencia', mes)
      .order('id');

    const { data: despesas, error: errDesp } = await sb
      .from('despesas')
      .select('*')
      .eq('mes_referencia', mes)
      .order('id');

    const { data: ajustes, error: errAj } = await sb
      .from('carteira_ajustes')
      .select('*')
      .eq('mes_referencia', mes)
      .order('id');

    const { data: cofrinho, error: errCof } = await sb
      .from('cofrinho_movimentos')
      .select('*')
      .order('id');

    if (errEnt || errDesp) {
      setStatus('Erro ao buscar entradas ou despesas para exportar.', true);
      return;
    }

    const payload = {
      versao: 2,
      exportado_em: new Date().toISOString(),
      mes_referencia: mes,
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
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    if (!sb) {
      setStatus('Cliente Supabase não inicializado.', true);
      return;
    }

    try {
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
          valor: Number(e.valor)
        }));

      const despesasLimpa = despesasRaw
        .filter((d) => d && d.descricao && !isNaN(Number(d.valor)))
        .map((d) => ({
          mes_referencia: d.mes_referencia || dados.mes_referencia || mesFallback,
          descricao: String(d.descricao).trim(),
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
        `Restaurar ${entradasLimpa.length} ganho(s), ${despesasLimpa.length} conta(s), ${ajustesLimpa.length} ajuste(s) e ${cofrinhoLimpa.length} movimento(s) do cofrinho do arquivo "${file.name}"?`
      );
      if (!confirmar) {
        setStatus('Restauração cancelada.');
        return;
      }

      setStatus('Restaurando registros...');

      if (entradasLimpa.length) {
        const { error } = await sb.from('entradas').insert(entradasLimpa);
        if (error) throw error;
      }

      if (despesasLimpa.length) {
        const { error } = await sb.from('despesas').insert(despesasLimpa);
        if (error) throw error;
      }

      if (ajustesLimpa.length) {
        const { error } = await sb.from('carteira_ajustes').insert(ajustesLimpa);
        if (error) {
          const chave = `carteira_ajustes_${mesFallback || 'padrao'}`;
          const atual = JSON.parse(localStorage.getItem(chave) || '[]');
          const novos = ajustesLimpa.map((item, idx) => ({
            id: Date.now() + idx,
            ...item
          }));
          localStorage.setItem(chave, JSON.stringify([...atual, ...novos]));
        }
      }

      if (cofrinhoLimpa.length) {
        const { error } = await sb.from('cofrinho_movimentos').insert(cofrinhoLimpa);
        if (error) throw error;
      }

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
    setStatus,
    exportar,
    abrirSeletor,
    restaurar
  };
})();
