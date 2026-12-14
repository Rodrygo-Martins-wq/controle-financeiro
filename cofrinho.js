(function () {
  const CHAVE_TAXA_CDI = 'cofrinho_taxa_cdi_anual';
  const TAXA_CDI_PADRAO = 13.65;
  const DIAS_UTEIS_ANO = 252;

  // Datas nacionais e sem sessão financeira/B3 (2026 e 2027) para desconto na contagem de dias úteis.
  // Para anos futuros, adicione as datas correspondentes no formato YYYY-MM-DD.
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

  const fmtMoeda = (v) =>
    Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const fmtMoedaVivo = (v) =>
    Number(v || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 4,
      maximumFractionDigits: 4
    });

  function escaparTexto(str) {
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

  function parseDataInicio(dataStr) {
    if (!dataStr) return new Date();
    const partes = String(dataStr).slice(0, 10).split('-').map(Number);
    if (partes.length === 3 && !partes.some(isNaN)) {
      return new Date(partes[0], partes[1] - 1, partes[2], 0, 0, 0, 0);
    }
    const dt = new Date(dataStr);
    return isNaN(dt.getTime()) ? new Date() : dt;
  }

  function isDiaUtilFinanceiro(dt) {
    const diaSemana = dt.getDay();
    if (diaSemana === 0 || diaSemana === 6) return false;
    return !FERIADOS_E_SEM_PREGAO.has(formatarDataISO(dt));
  }

  /**
   * Conta dias úteis decorridos entre a data inicial do aporte e o instante atual,
   * descontando fins de semana e feriados nacionais / datas sem pregão cadastradas.
   */
  function contarDiasUteisDecorridos(dataInicioStr, agora = new Date()) {
    const inicio = parseDataInicio(dataInicioStr);
    if (agora <= inicio) return 0;

    let diasUteis = 0;
    const cursor = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate());
    const hojeMeiaNoite = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());

    while (cursor < hojeMeiaNoite) {
      if (isDiaUtilFinanceiro(cursor)) {
        diasUteis += 1;
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    // Se hoje é dia útil financeiro, considera fração do dia útil já decorrida
    if (isDiaUtilFinanceiro(hojeMeiaNoite)) {
      const inicioHoje = new Date(
        agora.getFullYear(),
        agora.getMonth(),
        agora.getDate(),
        0,
        0,
        0,
        0
      );
      const fracDia = Math.max(0, Math.min(1, (agora - inicioHoje) / 86400000));
      diasUteis += fracDia;
    }

    return diasUteis;
  }

  function getTaxaAnual() {
    const input = document.getElementById('taxa-cdi-anual');
    if (input) {
      const valInput = parseFloat(String(input.value).replace(',', '.'));
      if (!isNaN(valInput) && valInput > 0) {
        return valInput;
      }
    }
    const salvo = parseFloat(localStorage.getItem(CHAVE_TAXA_CDI));
    if (!isNaN(salvo) && salvo > 0) {
      if (input && (!input.value || Number(input.value) <= 0)) {
        input.value = salvo;
      }
      return salvo;
    }
    if (input && (!input.value || Number(input.value) <= 0)) {
      input.value = TAXA_CDI_PADRAO;
    }
    return TAXA_CDI_PADRAO;
  }

  function salvarTaxaAnual() {
    const input = document.getElementById('taxa-cdi-anual');
    if (!input) return TAXA_CDI_PADRAO;
    const val = parseFloat(String(input.value).replace(',', '.'));
    const taxaFinal = !isNaN(val) && val > 0 ? val : TAXA_CDI_PADRAO;
    input.value = taxaFinal;
    localStorage.setItem(CHAVE_TAXA_CDI, String(taxaFinal));
    return taxaFinal;
  }

  function calcularItem(item, agora = new Date()) {
    const principal = Number(item.valor_inicial || 0);
    const pctCdi = Number(item.percentual_cdi ?? 100);
    const taxaCdiAnual = getTaxaAnual();

    // Resgates ou valores não positivos não acumulam rendimento positivo
    if (principal <= 0 || pctCdi <= 0) {
      return {
        principal,
        pctCdi,
        taxaEfetivaAnual: 0,
        diasUteis: 0,
        rendimento: 0,
        saldoAtual: principal,
        ganhoPorDiaUtil: 0
      };
    }

    const taxaEfetivaDecimal = (taxaCdiAnual / 100) * (pctCdi / 100);
    const taxaDiariaUtil = Math.pow(1 + taxaEfetivaDecimal, 1 / DIAS_UTEIS_ANO) - 1;
    const diasUteis = contarDiasUteisDecorridos(item.data_inicio, agora);

    const saldoAtual = principal * Math.pow(1 + taxaDiariaUtil, diasUteis);
    const rendimento = saldoAtual - principal;
    const ganhoPorDiaUtil = saldoAtual * taxaDiariaUtil;

    return {
      principal,
      pctCdi,
      taxaEfetivaAnual: taxaEfetivaDecimal * 100,
      diasUteis,
      rendimento,
      saldoAtual,
      ganhoPorDiaUtil
    };
  }

  function atualizarValoresVivo(movimentos) {
    const lista = Array.isArray(movimentos) ? movimentos : [];
    const agora = new Date();

    let totalPrincipal = 0;
    let totalSaldo = 0;
    let totalRendimento = 0;
    let ritmoDiaUtilTotal = 0;
    let somaPonderadaPct = 0;

    lista.forEach((item) => {
      const calc = calcularItem(item, agora);
      totalPrincipal += calc.principal;
      totalSaldo += calc.saldoAtual;
      totalRendimento += calc.rendimento;
      ritmoDiaUtilTotal += calc.ganhoPorDiaUtil;
      if (calc.principal > 0) {
        somaPonderadaPct += calc.pctCdi * calc.principal;
      }

      const elSaldo = document.getElementById(`cofre-item-saldo-${item.id}`);
      const elRend = document.getElementById(`cofre-item-rend-${item.id}`);
      const elDias = document.getElementById(`cofre-item-dias-${item.id}`);

      if (elSaldo) elSaldo.innerText = fmtMoedaVivo(calc.saldoAtual);
      if (elRend) {
        elRend.innerText = `${calc.rendimento >= 0 ? '+' : ''}${fmtMoedaVivo(calc.rendimento)}`;
      }
      if (elDias) {
        elDias.innerText = `${calc.diasUteis.toFixed(2)} d.u.`;
      }
    });

    const elTotalVivo = document.getElementById('cofre-saldo-vivo');
    const elPrincipal = document.getElementById('cofre-principal');
    const elRendimento = document.getElementById('cofre-rendimento');
    const elRitmo = document.getElementById('cofre-ritmo-dia');
    const elMediaPct = document.getElementById('cofre-media-pct');
    const elResumoVisao = document.getElementById('resumo-cofrinho');

    if (elTotalVivo) elTotalVivo.innerText = fmtMoedaVivo(totalSaldo);
    if (elPrincipal) elPrincipal.innerText = fmtMoeda(totalPrincipal);
    if (elRendimento) {
      elRendimento.innerText = `${totalRendimento >= 0 ? '+' : ''}${fmtMoedaVivo(totalRendimento)}`;
    }
    if (elRitmo) {
      elRitmo.innerText = `Ritmo estimado: +${fmtMoeda(ritmoDiaUtilTotal)}/dia útil`;
    }
    if (elMediaPct) {
      const mediaPct = totalPrincipal > 0 ? Math.round(somaPonderadaPct / totalPrincipal) : 100;
      elMediaPct.innerText = `Média ponderada: ${mediaPct}% do CDI (estimado)`;
    }
    if (elResumoVisao) {
      elResumoVisao.innerText = fmtMoedaVivo(totalSaldo);
    }
  }

  function renderizarLista(movimentos, onDeletar, onPrepararMovimento) {
    const ul = document.getElementById('lista-cofrinho');
    if (!ul) return;

    const lista = Array.isArray(movimentos) ? movimentos : [];
    if (!lista.length) {
      ul.innerHTML =
        '<li class="py-6 text-center text-slate-400">Nenhum depósito no cofrinho ainda. Adicione um aporte ao lado para simular o CDI.</li>';
      atualizarValoresVivo([]);
      return;
    }

    const agora = new Date();
    ul.innerHTML = lista
      .map((item) => {
        const calc = calcularItem(item, agora);
        const isPositivo = calc.principal > 0;
        const dataFmt = item.data_inicio
          ? String(item.data_inicio).slice(0, 10).split('-').reverse().join('/')
          : '-';

        return `
          <li class="py-3 flex flex-wrap justify-between items-center gap-3">
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-semibold text-slate-800 dark:text-white">${escaparTexto(item.descricao)}</span>
                <span class="text-[11px] font-semibold px-2 py-0.5 rounded bg-teal-100 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300">
                  ${calc.pctCdi}% do CDI
                </span>
                <span class="text-xs text-slate-400">desde ${dataFmt}</span>
                <span id="cofre-item-dias-${item.id}" class="text-xs text-slate-400">${calc.diasUteis.toFixed(2)} d.u.</span>
              </div>
              <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Principal: ${fmtMoeda(calc.principal)} • Rend. est.: <span id="cofre-item-rend-${item.id}" class="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">+${fmtMoedaVivo(calc.rendimento)}</span>
              </p>
            </div>

            <div class="flex items-center gap-2.5">
              <span id="cofre-item-saldo-${item.id}" class="font-bold text-teal-600 dark:text-teal-400 tabular-nums">${fmtMoedaVivo(calc.saldoAtual)}</span>
              ${
                isPositivo
                  ? `<button type="button" data-cofre-acao="aporte" data-cofre-id="${item.id}" class="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline">+ Aportar</button>
                     <button type="button" data-cofre-acao="resgate" data-cofre-id="${item.id}" class="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline">- Resgatar</button>`
                  : ''
              }
              <button type="button" data-cofre-acao="excluir" data-cofre-id="${item.id}" class="text-xs text-red-400 hover:text-red-600">✕</button>
            </div>
          </li>
        `;
      })
      .join('');

    ul.querySelectorAll('[data-cofre-acao]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const acao = btn.getAttribute('data-cofre-acao');
        const id = btn.getAttribute('data-cofre-id');
        if (acao === 'excluir' && typeof onDeletar === 'function') {
          onDeletar(id);
        } else if ((acao === 'aporte' || acao === 'resgate') && typeof onPrepararMovimento === 'function') {
          onPrepararMovimento(id, acao);
        }
      });
    });

    atualizarValoresVivo(lista);
  }

  window.CofrinhoCDI = {
    getTaxaAnual,
    salvarTaxaAnual,
    contarDiasUteisDecorridos,
    calcularItem,
    atualizarValoresVivo,
    renderizarLista
  };
})();
