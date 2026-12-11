window.CofrinhoCDI = (() => {
  const fmt = (v) =>
    Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const fmtVivo = (v) =>
    Number(v || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 4,
      maximumFractionDigits: 4
    });

  const fmtPct = (v) =>
    `${Number(v || 0).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}%`;

  function formatarDataBR(dataISO) {
    if (!dataISO) return null;
    const partes = String(dataISO).slice(0, 10).split('-');
    if (partes.length !== 3) return dataISO;
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }

  function escaparAttr(str) {
    return String(str ?? '')
      .replace(/&/g, '&')
      .replace(/"/g, '"')
      .replace(/</g, '<')
      .replace(/>/g, '>');
  }

  function parseNum(raw, fallback = 0) {
    if (raw === null || raw === undefined || String(raw).trim() === '') return fallback;
    const n = parseFloat(String(raw).replace(',', '.'));
    return isNaN(n) ? fallback : n;
  }

  function getTaxaAnual() {
    const el = document.getElementById('taxa-cdi-anual');
    const salvo = localStorage.getItem('taxa_cdi_anual');
    if (el && !el.dataset.inicializado && salvo !== null) {
      el.value = salvo;
      el.dataset.inicializado = '1';
    }
    const val = parseNum(el ? el.value : (salvo ?? '10.65'), 10.65);
    return Math.max(0, val);
  }

  function salvarTaxaAnual() {
    const el = document.getElementById('taxa-cdi-anual');
    if (!el) return;
    const val = parseNum(el.value, NaN);
    if (!isNaN(val) && val >= 0) {
      localStorage.setItem('taxa_cdi_anual', String(val));
    }
  }

  function parseDataLocal(dataStr) {
    if (!dataStr) return new Date();
    const partes = String(dataStr).slice(0, 10).split('-').map(Number);
    if (partes.length === 3 && partes.every((n) => !isNaN(n))) {
      return new Date(partes[0], partes[1] - 1, partes[2], 0, 0, 0, 0);
    }
    const dt = new Date(dataStr);
    return isNaN(dt.getTime()) ? new Date() : dt;
  }

  function diasUteisEntre(dataInicioISO, dataFim = new Date()) {
    if (!dataInicioISO) return 0;
    const inicio = parseDataLocal(dataInicioISO);
    if (inicio >= dataFim) return 0;

    let diasUteis = 0;
    const cursor = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate(), 0, 0, 0, 0);
    const fimDia = new Date(dataFim.getFullYear(), dataFim.getMonth(), dataFim.getDate(), 0, 0, 0, 0);

    while (cursor < fimDia) {
      const diaSemana = cursor.getDay();
      if (diaSemana !== 0 && diaSemana !== 6) {
        diasUteis += 1;
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    const hojeDiaSemana = dataFim.getDay();
    if (hojeDiaSemana !== 0 && hojeDiaSemana !== 6) {
      const inicioHoje = new Date(dataFim.getFullYear(), dataFim.getMonth(), dataFim.getDate(), 0, 0, 0, 0);
      const fracaoDia = Math.max(0, Math.min(1, (dataFim - inicioHoje) / 86400000));
      diasUteis += fracaoDia;
    }

    return diasUteis;
  }

  function calcularItem(item, segundosExtras = 0, dataReferencia = new Date(), overridePctCdi = null) {
    const dtRef = typeof dataReferencia === 'string' ? parseDataLocal(dataReferencia) : dataReferencia;
    const cdiAnual = getTaxaAnual() / 100;
    const pctBruto = overridePctCdi !== null && overridePctCdi !== undefined
      ? parseNum(overridePctCdi, 100)
      : parseNum(item.percentual_cdi, 100);
    const pctCdi = pctBruto / 100;
    const taxaEfetivaAno = cdiAnual * pctCdi;
    const principal = Number(item.valor_inicial) || 0;
    const diasUteis = diasUteisEntre(item.data_inicio, dtRef);

    const saldoBase = principal * Math.pow(1 + taxaEfetivaAno, diasUteis / 252);
    const ganhoPorSegundo = (saldoBase * (Math.pow(1 + taxaEfetivaAno, 1 / 252) - 1)) / 86400;
    const saldoAtual = saldoBase + ganhoPorSegundo * segundosExtras;
    const rendimento = saldoAtual - principal;
    const pctRendimento = principal > 0 ? (rendimento / principal) * 100 : 0;
    const ganhoDiarioEstimado = saldoBase * (Math.pow(1 + taxaEfetivaAno, 1 / 252) - 1);
    const pctDiarioEstimado = saldoBase > 0 ? (ganhoDiarioEstimado / saldoBase) * 100 : 0;

    return {
      principal,
      saldoAtual,
      rendimento,
      pctRendimento,
      ganhoDiarioEstimado,
      pctDiarioEstimado,
      pctCdi: pctBruto
    };
  }

  let editandoId = null;
  let ultimosMovimentos = [];
  let ultimosCallbacks = {};
  let ultimoSegundosExtras = 0;

  function obterPctEmEdicao(id) {
    if (editandoId !== Number(id)) return null;
    const el = document.getElementById(`cofre-edit-pct-${id}`);
    return el ? el.value : null;
  }

  function atualizarValoresVivo(movimentos, segundosExtras = 0) {
    ultimosMovimentos = Array.isArray(movimentos) ? movimentos : [];
    ultimoSegundosExtras = Number(segundosExtras || 0);

    let totalPrincipal = 0;
    let totalSaldo = 0;
    let totalGanhoDia = 0;
    let somaPct = 0;

    ultimosMovimentos.forEach((item) => {
      const pctOverride = obterPctEmEdicao(item.id);
      const calc = calcularItem(item, ultimoSegundosExtras, new Date(), pctOverride);
      totalPrincipal += calc.principal;
      totalSaldo += calc.saldoAtual;
      totalGanhoDia += calc.ganhoDiarioEstimado;
      somaPct += calc.pctCdi;

      const elSaldoItem = document.getElementById(`cofre-item-saldo-${item.id}`);
      const elRendItem = document.getElementById(`cofre-item-rend-${item.id}`);
      const elDiarioItem = document.getElementById(`cofre-item-diario-${item.id}`);

      if (elSaldoItem) elSaldoItem.innerText = fmtVivo(calc.saldoAtual);
      if (elRendItem) {
        elRendItem.innerText = `${calc.rendimento >= 0 ? '+' : ''}${fmtVivo(calc.rendimento)} (${calc.pctRendimento >= 0 ? '+' : ''}${fmtPct(calc.pctRendimento)})`;
      }
      if (elDiarioItem) {
        elDiarioItem.innerText = `Diário: +${fmtVivo(calc.ganhoDiarioEstimado)} (+${fmtPct(calc.pctDiarioEstimado)})`;
      }
    });

    const totalRendimento = totalSaldo - totalPrincipal;
    const totalPctRend = totalPrincipal > 0 ? (totalRendimento / totalPrincipal) * 100 : 0;
    const totalPctDia = totalSaldo > 0 ? (totalGanhoDia / totalSaldo) * 100 : 0;
    const mediaPct = ultimosMovimentos.length ? (somaPct / ultimosMovimentos.length).toFixed(0) : 100;

    const elVivo = document.getElementById('cofre-saldo-vivo');
    const elPrincipal = document.getElementById('cofre-principal');
    const elRend = document.getElementById('cofre-rendimento');
    const elRitmo = document.getElementById('cofre-ritmo-dia');
    const elMedia = document.getElementById('cofre-media-pct');
    const elResumo = document.getElementById('resumo-cofrinho');

    if (elVivo) elVivo.innerText = fmtVivo(totalSaldo);
    if (elPrincipal) elPrincipal.innerText = fmt(totalPrincipal);
    if (elRend) {
      elRend.innerText = `${totalRendimento >= 0 ? '+' : ''}${fmtVivo(totalRendimento)} (${totalPctRend >= 0 ? '+' : ''}${fmtPct(totalPctRend)})`;
    }
    if (elRitmo) {
      elRitmo.innerText = `Diário: +${fmtVivo(totalGanhoDia)} (+${fmtPct(totalPctDia)})`;
    }
    if (elMedia) elMedia.innerText = `Média: ${mediaPct}% do CDI (${getTaxaAnual().toFixed(2)}% a.a.)`;
    if (elResumo) elResumo.innerText = fmtVivo(totalSaldo);
  }

  function iniciarEdicao(id) {
    editandoId = Number(id);
    renderizarLista(ultimosMovimentos, ultimoSegundosExtras, ultimosCallbacks);
  }

  function cancelarEdicao() {
    editandoId = null;
    renderizarLista(ultimosMovimentos, ultimoSegundosExtras, ultimosCallbacks);
  }

  async function salvarEdicao(id) {
    const descEl = document.getElementById(`cofre-edit-desc-${id}`);
    const valEl = document.getElementById(`cofre-edit-val-${id}`);
    const pctEl = document.getElementById(`cofre-edit-pct-${id}`);
    const dataEl = document.getElementById(`cofre-edit-data-${id}`);
    if (!descEl || !valEl || !pctEl || !dataEl) return;

    const descricao = descEl.value.trim();
    const valor_inicial = parseNum(valEl.value, NaN);
    const percentual_cdi = parseNum(pctEl.value, NaN);
    const data_inicio = dataEl.value;

    if (!descricao || isNaN(valor_inicial) || valor_inicial <= 0 || isNaN(percentual_cdi) || percentual_cdi <= 0 || !data_inicio) {
      alert('Preencha descrição, valor inicial (> 0), % do CDI (> 0) e data de início.');
      return;
    }

    if (typeof ultimosCallbacks.onSaveEdit === 'function') {
      const ok = await ultimosCallbacks.onSaveEdit(id, {
        descricao,
        valor_inicial,
        percentual_cdi,
        data_inicio
      });
      if (ok) editandoId = null;
    }
  }

  function renderizarLista(movimentos, segundosExtras = 0, callbacksOrDelete) {
    ultimosMovimentos = Array.isArray(movimentos) ? movimentos : [];
    ultimoSegundosExtras = Number(segundosExtras || 0);
    ultimosCallbacks = typeof callbacksOrDelete === 'function'
      ? { onDelete: callbacksOrDelete }
      : (callbacksOrDelete || {});

    const listaEl = document.getElementById('lista-cofrinho');
    if (!listaEl) return;

    listaEl.innerHTML =
      ultimosMovimentos.length
        ? ultimosMovimentos
            .map((item) => {
              const pctOverride = obterPctEmEdicao(item.id);
              const calc = calcularItem(item, ultimoSegundosExtras, new Date(), pctOverride);
              const dataFmt = formatarDataBR(item.data_inicio) || '-';
              const emEdicao = editandoId === Number(item.id);

              if (emEdicao) {
                return `
                  <li class="py-3 space-y-2">
                    <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        id="cofre-edit-desc-${item.id}"
                        type="text"
                        value="${escaparAttr(item.descricao)}"
                        class="sm:col-span-2 border dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2.5 py-1.5 rounded text-xs"
                      />
                      <input
                        id="cofre-edit-val-${item.id}"
                        type="number"
                        step="0.01"
                        value="${calc.principal}"
                        class="border dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2.5 py-1.5 rounded text-xs text-right"
                      />
                      <input
                        id="cofre-edit-pct-${item.id}"
                        type="number"
                        step="0.1"
                        value="${calc.pctCdi}"
                        class="border dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2.5 py-1.5 rounded text-xs text-right"
                      />
                    </div>
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="flex flex-wrap items-center gap-2">
                        <input
                          id="cofre-edit-data-${item.id}"
                          type="date"
                          value="${escaparAttr(String(item.data_inicio || '').slice(0, 10))}"
                          class="border dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1 rounded text-xs"
                        />
                        <span id="cofre-item-diario-${item.id}" class="text-[11px] text-teal-600 dark:text-teal-400 tabular-nums">
                          Diário: +${fmtVivo(calc.ganhoDiarioEstimado)} (+${fmtPct(calc.pctDiarioEstimado)})
                        </span>
                      </div>
                      <div class="flex items-center gap-2">
                        <button type="button" data-cofre-save="${item.id}" class="bg-teal-600 hover:bg-teal-700 text-white px-3 py-1 rounded text-xs font-medium">Salvar</button>
                        <button type="button" data-cofre-cancel="1" class="text-xs text-slate-400 hover:text-slate-600 px-2 py-1">Cancelar</button>
                      </div>
                    </div>
                  </li>
                `;
              }

              return `
                <li class="py-3 flex flex-wrap justify-between items-center gap-3">
                  <div>
                    <p class="font-semibold text-slate-800 dark:text-white">${escaparAttr(item.descricao)}</p>
                    <p class="text-xs text-slate-500 dark:text-slate-400">
                      Inicial: ${fmt(item.valor_inicial)} • <strong>${calc.pctCdi}% do CDI</strong> • Desde ${dataFmt}
                    </p>
                  </div>
                  <div class="flex items-center gap-3">
                    <div class="text-right tabular-nums">
                      <p id="cofre-item-saldo-${item.id}" class="font-bold text-teal-600 dark:text-teal-400">${fmtVivo(calc.saldoAtual)}</p>
                      <p id="cofre-item-rend-${item.id}" class="text-[11px] text-emerald-600 dark:text-emerald-400">${calc.rendimento >= 0 ? '+' : ''}${fmtVivo(calc.rendimento)} (${calc.pctRendimento >= 0 ? '+' : ''}${fmtPct(calc.pctRendimento)})</p>
                      <p id="cofre-item-diario-${item.id}" class="text-[11px] text-slate-500 dark:text-slate-400">Diário: +${fmtVivo(calc.ganhoDiarioEstimado)} (+${fmtPct(calc.pctDiarioEstimado)})</p>
                    </div>
                    <button type="button" data-cofre-edit="${item.id}" class="text-xs text-blue-600 dark:text-blue-400 hover:underline">Editar</button>
                    <button type="button" data-cofre-del="${item.id}" class="text-xs text-red-400 hover:text-red-600">✕</button>
                  </div>
                </li>
              `;
            })
            .join('')
        : `<li class="py-4 text-center text-slate-400">Nenhum valor guardado no cofrinho ainda. Faça seu primeiro depósito ao lado.</li>`;

    listaEl.querySelectorAll('[data-cofre-edit]').forEach((btn) => {
      btn.addEventListener('click', () => iniciarEdicao(btn.getAttribute('data-cofre-edit')));
    });

    listaEl.querySelectorAll('[data-cofre-save]').forEach((btn) => {
      btn.addEventListener('click', () => salvarEdicao(btn.getAttribute('data-cofre-save')));
    });

    listaEl.querySelectorAll('[data-cofre-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => cancelarEdicao());
    });

    if (editandoId !== null) {
      const pctInput = document.getElementById(`cofre-edit-pct-${editandoId}`);
      const valInput = document.getElementById(`cofre-edit-val-${editandoId}`);
      const dataInput = document.getElementById(`cofre-edit-data-${editandoId}`);
      const recalcularLinha = () => {
        const alvo = ultimosMovimentos.find((m) => Number(m.id) === Number(editandoId));
        if (!alvo || !pctInput) return;
        const itemTemp = {
          ...alvo,
          valor_inicial: valInput ? parseNum(valInput.value, alvo.valor_inicial) : alvo.valor_inicial,
          data_inicio: dataInput && dataInput.value ? dataInput.value : alvo.data_inicio
        };
        const calc = calcularItem(itemTemp, ultimoSegundosExtras, new Date(), pctInput.value);
        const elDiario = document.getElementById(`cofre-item-diario-${editandoId}`);
        if (elDiario) {
          elDiario.innerText = `Diário: +${fmtVivo(calc.ganhoDiarioEstimado)} (+${fmtPct(calc.pctDiarioEstimado)})`;
        }
        atualizarValoresVivo(ultimosMovimentos, ultimoSegundosExtras);
      };
      if (pctInput) pctInput.addEventListener('input', recalcularLinha);
      if (valInput) valInput.addEventListener('input', recalcularLinha);
      if (dataInput) dataInput.addEventListener('input', recalcularLinha);
    }

    if (typeof ultimosCallbacks.onDelete === 'function') {
      listaEl.querySelectorAll('[data-cofre-del]').forEach((btn) => {
        btn.addEventListener('click', () => ultimosCallbacks.onDelete(btn.getAttribute('data-cofre-del')));
      });
    }

    atualizarValoresVivo(ultimosMovimentos, ultimoSegundosExtras);
  }

  return {
    getTaxaAnual,
    salvarTaxaAnual,
    calcularItem,
    atualizarValoresVivo,
    renderizarLista
  };
})();
