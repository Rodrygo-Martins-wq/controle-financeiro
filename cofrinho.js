window.CofrinhoCDI = (() => {
  const fmt = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const fmtVivo = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 4, maximumFractionDigits: 4 });

  function escaparHTML(valor) {
    return String(valor ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  function formatarDataBR(dataISO) {
    if (!dataISO) return null;
    const partes = String(dataISO).slice(0, 10).split('-');
    if (partes.length !== 3 || partes.some((p) => !/^\d+$/.test(p))) return String(dataISO);
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }

  function getTaxaAnual() {
    const el = document.getElementById('taxa-cdi-anual');
    const salvo = localStorage.getItem('taxa_cdi_anual');
    if (el && !el.dataset.inicializado && salvo !== null) {
      el.value = salvo;
      el.dataset.inicializado = '1';
    }
    const bruto = el ? el.value : (salvo ?? '13.65');
    const val = Number.parseFloat(String(bruto).replace(',', '.'));
    return Number.isFinite(val) && val >= 0 ? val : 13.65;
  }

  function salvarTaxaAnual() {
    const el = document.getElementById('taxa-cdi-anual');
    if (!el) return false;
    const val = Number.parseFloat(String(el.value).replace(',', '.'));
    if (!Number.isFinite(val) || val < 0) return false;
    localStorage.setItem('taxa_cdi_anual', String(val));
    el.dataset.inicializado = '1';
    return true;
  }

  function diasUteisEntre(dataInicioISO, dataFim = new Date()) {
    if (!dataInicioISO) return 0;
    const partes = String(dataInicioISO).slice(0, 10).split('-').map(Number);
    if (partes.length !== 3 || partes.some((n) => !Number.isFinite(n))) return 0;
    const inicio = new Date(partes[0], partes[1] - 1, partes[2]);
    if (Number.isNaN(inicio.getTime()) || inicio >= dataFim) return 0;
    let diasUteis = 0;
    const cursor = new Date(inicio);
    const fimDia = new Date(dataFim.getFullYear(), dataFim.getMonth(), dataFim.getDate());
    while (cursor < fimDia) {
      const diaSemana = cursor.getDay();
      if (diaSemana !== 0 && diaSemana !== 6) diasUteis += 1;
      cursor.setDate(cursor.getDate() + 1);
    }
    const hojeDiaSemana = dataFim.getDay();
    if (hojeDiaSemana !== 0 && hojeDiaSemana !== 6) {
      const inicioHoje = new Date(dataFim.getFullYear(), dataFim.getMonth(), dataFim.getDate());
      diasUteis += Math.max(0, Math.min(1, (dataFim - inicioHoje) / 86400000));
    }
    return diasUteis;
  }

  function calcularItem(item, segundosExtras = 0) {
    const cdiAnual = getTaxaAnual() / 100;
    const pctBruto = Number(item?.percentual_cdi);
    const pctCdi = Number.isFinite(pctBruto) && pctBruto >= 0 ? pctBruto / 100 : 1;
    const taxaEfetivaAno = cdiAnual * pctCdi;
    const principalBruto = Number(item?.valor_inicial);
    // Registros negativos antigos são tratados como movimento inválido, não como investimento negativo.
    const principal = Number.isFinite(principalBruto) ? Math.max(0, principalBruto) : 0;
    const diasUteis = diasUteisEntre(item?.data_inicio, new Date());
    const fatorDia = Math.pow(1 + taxaEfetivaAno, 1 / 252);
    const saldoBase = principal * Math.pow(1 + taxaEfetivaAno, diasUteis / 252);
    const ganhoPorSegundo = (saldoBase * (fatorDia - 1)) / 86400;
    const extras = Number.isFinite(Number(segundosExtras)) ? Math.max(0, Number(segundosExtras)) : 0;
    const saldoAtual = saldoBase + ganhoPorSegundo * extras;
    const rendimento = saldoAtual - principal;
    const ganhoDiarioEstimado = saldoBase * (fatorDia - 1);
    return { principal, saldoAtual, rendimento, ganhoDiarioEstimado, pctCdi: pctCdi * 100 };
  }

  function atualizarValoresVivo(movimentos, segundosExtras = 0) {
    let totalPrincipal = 0, totalSaldo = 0, totalGanhoDia = 0, somaPct = 0, quantidade = 0;
    (movimentos || []).forEach((item) => {
      const calc = calcularItem(item, segundosExtras);
      totalPrincipal += calc.principal;
      totalSaldo += calc.saldoAtual;
      totalGanhoDia += calc.ganhoDiarioEstimado;
      if (calc.principal > 0) { somaPct += calc.pctCdi; quantidade += 1; }
      const elSaldoItem = document.getElementById(`cofre-item-saldo-${item.id}`);
      const elRendItem = document.getElementById(`cofre-item-rend-${item.id}`);
      if (elSaldoItem) elSaldoItem.innerText = fmtVivo(calc.saldoAtual);
      if (elRendItem) elRendItem.innerText = `${calc.rendimento >= 0 ? '+' : ''}${fmtVivo(calc.rendimento)}`;
    });
    const totalRendimento = totalSaldo - totalPrincipal;
    const mediaPct = quantidade ? (somaPct / quantidade).toFixed(0) : '100';
    const elVivo = document.getElementById('cofre-saldo-vivo');
    const elPrincipal = document.getElementById('cofre-principal');
    const elRend = document.getElementById('cofre-rendimento');
    const elRitmo = document.getElementById('cofre-ritmo-dia');
    const elMedia = document.getElementById('cofre-media-pct');
    const elResumo = document.getElementById('resumo-cofrinho');
    if (elVivo) elVivo.innerText = fmtVivo(totalSaldo);
    if (elPrincipal) elPrincipal.innerText = fmt(totalPrincipal);
    if (elRend) elRend.innerText = `${totalRendimento >= 0 ? '+' : ''}${fmtVivo(totalRendimento)}`;
    if (elRitmo) elRitmo.innerText = `Ritmo: +${fmtVivo(totalGanhoDia)}/dia útil`;
    if (elMedia) elMedia.innerText = `Média: ${mediaPct}% do CDI (${getTaxaAnual().toFixed(2)}% a.a.)`;
    if (elResumo) elResumo.innerText = fmtVivo(totalSaldo);
  }

  // Assinatura alinhada ao index.html: (movimentos, onDelete, onPrepare).
  function renderizarLista(movimentos, onDelete, onPrepare) {
    const listaEl = document.getElementById('lista-cofrinho');
    if (!listaEl) return;
    const itensValidos = Array.isArray(movimentos) ? movimentos : [];
    listaEl.innerHTML = itensValidos.length ? itensValidos.map((item) => {
      const calc = calcularItem(item);
      const dataFmt = formatarDataBR(item.data_inicio) || '-';
      return `
        <li class="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div class="min-w-0 flex-1">
            <p class="font-semibold text-slate-800 dark:text-white break-words">${escaparHTML(item.descricao)}</p>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Inicial: ${fmt(item.valor_inicial)} <span class="mx-1">•</span> <strong>${calc.pctCdi}% do CDI</strong> <span class="mx-1">•</span> Desde ${escaparHTML(dataFmt)}</p>
          </div>
          <div class="flex flex-col sm:items-end gap-3">
            <div class="text-left sm:text-right tabular-nums">
              <p id="cofre-item-saldo-${escaparHTML(item.id)}" class="text-lg font-bold text-teal-600 dark:text-teal-400">${fmtVivo(calc.saldoAtual)}</p>
              <p id="cofre-item-rend-${escaparHTML(item.id)}" class="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">${calc.rendimento >= 0 ? '+' : ''}${fmtVivo(calc.rendimento)}</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" data-cofre-action="aporte" data-id="${escaparHTML(item.id)}" class="inline-flex items-center justify-center gap-1.5 min-h-9 px-3 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 active:bg-teal-800 text-white text-xs font-semibold shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900">
                <span aria-hidden="true" class="text-sm leading-none">+</span> Aporte
              </button>
              <button type="button" data-cofre-action="resgate" data-id="${escaparHTML(item.id)}" class="inline-flex items-center justify-center gap-1.5 min-h-9 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white text-xs font-semibold shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900">
                <span aria-hidden="true" class="text-sm leading-none">−</span> Resgate
              </button>
              <button type="button" data-cofre-del="${escaparHTML(item.id)}" aria-label="Excluir ${escaparHTML(item.descricao)}" class="inline-flex items-center justify-center gap-1.5 min-h-9 px-3 py-2 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-900/50 text-red-600 dark:text-red-400 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900">
                <span aria-hidden="true">×</span> Excluir
              </button>
            </div>
          </div>
        </li>`;
    }).join('') : '<li class="py-4 text-center text-slate-400">Nenhum valor guardado no cofrinho ainda. Faça seu primeiro depósito ao lado.</li>';

    if (typeof onDelete === 'function') {
      listaEl.querySelectorAll('[data-cofre-del]').forEach((btn) => btn.addEventListener('click', () => onDelete(btn.getAttribute('data-cofre-del'))));
    }
    if (typeof onPrepare === 'function') {
      listaEl.querySelectorAll('[data-cofre-action]').forEach((btn) => btn.addEventListener('click', () => onPrepare(btn.getAttribute('data-id'), btn.getAttribute('data-cofre-action'))));
    }
    atualizarValoresVivo(itensValidos);
  }

  return { getTaxaAnual, salvarTaxaAnual, calcularItem, atualizarValoresVivo, renderizarLista };
})();
