window.CofrinhoCDI = (() => {
  const TAXA_CDI_PADRAO = 13.65;
  const DIAS_UTEIS_ANO = 252;

  const FERIADOS_E_SEM_PREGAO = new Set([
    // 2026
    '2026-01-01', // Confraternização Universal
    '2026-02-16', // Carnaval (segunda-feira)
    '2026-02-17', // Carnaval (terça-feira)
    '2026-04-03', // Paixão de Cristo
    '2026-04-21', // Tiradentes
    '2026-05-01', // Dia do Trabalho
    '2026-06-04', // Corpus Christi
    '2026-09-07', // Independência do Brasil
    '2026-10-12', // Nossa Senhora Aparecida
    '2026-11-02', // Finados
    '2026-11-20', // Dia Nacional de Zumbi e da Consciência Negra
    '2026-12-24', // Véspera de Natal (sem sessão de negociação na B3)
    '2026-12-25', // Natal
    '2026-12-31', // Último dia do ano (sem sessão de negociação na B3)

    // 2027
    '2027-01-01', // Confraternização Universal
    '2027-02-08', // Carnaval (segunda-feira)
    '2027-02-09', // Carnaval (terça-feira)
    '2027-03-26', // Paixão de Cristo
    '2027-04-21', // Tiradentes
    '2027-05-27', // Corpus Christi
    '2027-09-07', // Independência do Brasil
    '2027-10-12', // Nossa Senhora Aparecida
    '2027-11-02', // Finados
    '2027-11-15', // Proclamação da República
    '2027-12-24', // Véspera de Natal (sem sessão de negociação na B3)
    '2027-12-31'  // Último dia do ano (sem sessão de negociação na B3)
  ]);

  const fmt = (v) =>
    Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const fmtVivo = (v) =>
    Number(v || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 4,
      maximumFractionDigits: 4
    });

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatarDataISO(dt) {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function formatarDataBR(dataISO) {
    if (!dataISO) return null;
    const partes = String(dataISO).slice(0, 10).split('-');
    if (partes.length !== 3) return dataISO;
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }

  function isDiaUtilFinanceiro(dt) {
    const diaSemana = dt.getDay();
    if (diaSemana === 0 || diaSemana === 6) return false;
    return !FERIADOS_E_SEM_PREGAO.has(formatarDataISO(dt));
  }

  function getTaxaAnual() {
    const el = document.getElementById('taxa-cdi-anual');
    const salvo = localStorage.getItem('cofrinho_taxa_cdi_anual') || localStorage.getItem('taxa_cdi_anual');
    if (el && !el.dataset.inicializado && salvo) {
      el.value = salvo;
      el.dataset.inicializado = '1';
    }
    const raw = el ? el.value : salvo;
    const val = parseFloat(String(raw ?? TAXA_CDI_PADRAO).replace(',', '.'));
    return isNaN(val) || val < 0 ? TAXA_CDI_PADRAO : val;
  }

  function salvarTaxaAnual() {
    const el = document.getElementById('taxa-cdi-anual');
    if (!el) return;
    const val = parseFloat(String(el.value).replace(',', '.'));
    const taxaFinal = !isNaN(val) && val >= 0 ? val : TAXA_CDI_PADRAO;
    el.value = taxaFinal;
    localStorage.setItem('cofrinho_taxa_cdi_anual', String(taxaFinal));
    localStorage.setItem('taxa_cdi_anual', String(taxaFinal));
  }

  function diasUteisEntre(dataInicioISO, dataFim = new Date()) {
    if (!dataInicioISO) return 0;
    const partes = String(dataInicioISO).slice(0, 10).split('-').map(Number);
    if (partes.length !== 3 || partes.some(isNaN)) return 0;

    const inicio = new Date(partes[0], partes[1] - 1, partes[2], 0, 0, 0, 0);
    if (dataFim <= inicio) return 0;

    let diasUteis = 0;
    const cursor = new Date(partes[0], partes[1] - 1, partes[2], 0, 0, 0, 0);
    const fimDia = new Date(dataFim.getFullYear(), dataFim.getMonth(), dataFim.getDate(), 0, 0, 0, 0);

    while (cursor < fimDia) {
      if (isDiaUtilFinanceiro(cursor)) {
        diasUteis += 1;
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    if (isDiaUtilFinanceiro(fimDia)) {
      const inicioHoje = new Date(dataFim.getFullYear(), dataFim.getMonth(), dataFim.getDate(), 0, 0, 0, 0);
      const fracaoDia = Math.max(0, Math.min(1, (dataFim - inicioHoje) / 86400000));
      diasUteis += fracaoDia;
    }

    return diasUteis;
  }

  function calcularItem(item, agora = new Date()) {
    const dataRef = agora instanceof Date ? agora : new Date();
    const principal = Number(item.valor_inicial) || 0;
    const pctNumero = Number(item.percentual_cdi ?? 100);

    if (principal <= 0 || pctNumero <= 0) {
      return {
        principal,
        saldoAtual: principal,
        rendimento: 0,
        ganhoDiarioEstimado: 0,
        pctCdi: pctNumero || 0
      };
    }

    const cdiAnual = getTaxaAnual() / 100;
    const pctCdi = pctNumero / 100;
    const taxaEfetivaAno = cdiAnual * pctCdi;
    const diasUteis = diasUteisEntre(item.data_inicio, dataRef);

    const saldoAtual = principal * Math.pow(1 + taxaEfetivaAno, diasUteis / DIAS_UTEIS_ANO);
    const rendimento = saldoAtual - principal;
    const ganhoDiarioEstimado = saldoAtual * (Math.pow(1 + taxaEfetivaAno, 1 / DIAS_UTEIS_ANO) - 1);

    return {
      principal,
      saldoAtual,
      rendimento,
      ganhoDiarioEstimado,
      pctCdi: pctNumero
    };
  }

  function atualizarValoresVivo(movimentos) {
    const agora = new Date();
    let totalPrincipal = 0;
    let totalSaldo = 0;
    let totalGanhoDia = 0;
    let somaPct = 0;

    (movimentos || []).forEach((item) => {
      const calc = calcularItem(item, agora);
      totalPrincipal += calc.principal;
      totalSaldo += calc.saldoAtual;
      totalGanhoDia += calc.ganhoDiarioEstimado;
      somaPct += calc.pctCdi;

      const elSaldoItem = document.getElementById(`cofre-item-saldo-${item.id}`);
      const elRendItem = document.getElementById(`cofre-item-rend-${item.id}`);
      if (elSaldoItem) elSaldoItem.innerText = fmtVivo(calc.saldoAtual);
      if (elRendItem) {
        elRendItem.innerText = `${calc.rendimento >= 0 ? '+' : ''}${fmtVivo(calc.rendimento)}`;
      }
    });

    const totalRendimento = totalSaldo - totalPrincipal;
    const mediaPct = movimentos && movimentos.length ? (somaPct / movimentos.length).toFixed(0) : 100;

    const elVivo = document.getElementById('cofre-saldo-vivo');
    const elPrincipal = document.getElementById('cofre-principal');
    const elRend = document.getElementById('cofre-rendimento');
    const elRitmo = document.getElementById('cofre-ritmo-dia');
    const elMedia = document.getElementById('cofre-media-pct');
    const elResumo = document.getElementById('resumo-cofrinho');

    if (elVivo) elVivo.innerText = fmtVivo(totalSaldo);
    if (elPrincipal) elPrincipal.innerText = fmt(totalPrincipal);
    if (elRend) {
      elRend.innerText = `${totalRendimento >= 0 ? '+' : ''}${fmtVivo(totalRendimento)}`;
    }
    if (elRitmo) elRitmo.innerText = `Ritmo: +${fmtVivo(totalGanhoDia)}/dia útil`;
    if (elMedia) elMedia.innerText = `Média: ${mediaPct}% do CDI (${getTaxaAnual().toFixed(2)}% a.a.)`;
    if (elResumo) elResumo.innerText = fmtVivo(totalSaldo);
  }

  function renderizarLista(movimentos, onDelete, onPrepararMovimento) {
    const listaEl = document.getElementById('lista-cofrinho');
    if (!listaEl) return;

    const agora = new Date();
    listaEl.innerHTML =
      movimentos && movimentos.length
        ? movimentos
            .map((item) => {
              const calc = calcularItem(item, agora);
              const isPositivo = calc.principal > 0;
              const dataFmt = formatarDataBR(item.data_inicio) || '-';
              return `
                <li class="py-3 flex flex-wrap justify-between items-center gap-3">
                  <div>
                    <p class="font-semibold text-slate-800 dark:text-white">${escapeHtml(item.descricao)}</p>
                    <p class="text-xs text-slate-500 dark:text-slate-400">
                      Inicial: ${fmt(item.valor_inicial)} • <strong>${calc.pctCdi}% do CDI</strong> • Desde ${dataFmt}
                    </p>
                  </div>
                  <div class="flex items-center gap-2.5 flex-wrap">
                    <div class="text-right tabular-nums mr-1">
                      <p id="cofre-item-saldo-${item.id}" class="font-bold text-teal-600 dark:text-teal-400">${fmtVivo(calc.saldoAtual)}</p>
                      <p id="cofre-item-rend-${item.id}" class="text-[11px] text-emerald-600 dark:text-emerald-400">${calc.rendimento >= 0 ? '+' : ''}${fmtVivo(calc.rendimento)}</p>
                    </div>
                    ${
                      isPositivo
                        ? `<button type="button" data-cofre-acao="aporte" data-cofre-id="${item.id}" class="px-2.5 py-1 rounded-lg text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white shadow-sm transition-colors">
                             + Aporte
                           </button>
                           <button type="button" data-cofre-acao="resgate" data-cofre-id="${item.id}" class="px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white shadow-sm transition-colors">
                             - Resgate
                           </button>`
                        : ''
                    }
                    <button type="button" data-cofre-del="${item.id}" class="px-2 py-1 rounded-lg text-xs font-semibold text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors" title="Excluir">✕</button>
                  </div>
                </li>
              `;
            })
            .join('')
        : `<li class="py-4 text-center text-slate-400">Nenhum valor guardado no cofrinho ainda. Faça seu primeiro depósito ao lado.</li>`;

    listaEl.querySelectorAll('[data-cofre-acao]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const acao = btn.getAttribute('data-cofre-acao');
        const id = btn.getAttribute('data-cofre-id');
        if (typeof onPrepararMovimento === 'function') {
          onPrepararMovimento(id, acao);
        } else if (typeof window.prepararMovimentoCofrinho === 'function') {
          window.prepararMovimentoCofrinho(id, acao);
        }
      });
    });

    if (typeof onDelete === 'function') {
      listaEl.querySelectorAll('[data-cofre-del]').forEach((btn) => {
        btn.addEventListener('click', () => onDelete(btn.getAttribute('data-cofre-del')));
      });
    }

    atualizarValoresVivo(movimentos);
  }

  return {
    getTaxaAnual,
    salvarTaxaAnual,
    calcularItem,
    atualizarValoresVivo,
    renderizarLista
  };
})();
