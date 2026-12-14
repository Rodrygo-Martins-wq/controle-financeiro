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

  function formatarDataBR(dataISO) {
    if (!dataISO) return null;
    const partes = String(dataISO).slice(0, 10).split('-');
    if (partes.length !== 3) return dataISO;
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }

  function escaparHTML(valor) {
    return String(valor ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getTaxaAnual() {
    const el = document.getElementById('taxa-cdi-anual');
    const salvo = localStorage.getItem('taxa_cdi_anual');
    if (el && !el.dataset.inicializado && salvo) {
      el.value = salvo;
      el.dataset.inicializado = '1';
    }
    const val = parseFloat(el ? el.value : salvo || '100');
    return isNaN(val) ? 100 : Math.max(0, val);
  }

  function salvarTaxaAnual() {
    const el = document.getElementById('taxa-cdi-anual');
    if (!el) return;
    const val = parseFloat(el.value);
    if (!isNaN(val) && val >= 0) {
      localStorage.setItem('taxa_cdi_anual', String(val));
    }
  }

  function diasUteisEntre(dataInicioISO, dataFim = new Date()) {
    if (!dataInicioISO) return 0;
    const [ano, mes, dia] = String(dataInicioISO).slice(0, 10).split('-').map(Number);
    const inicio = new Date(ano, mes - 1, dia, 0, 0, 0);
    if (inicio >= dataFim) return 0;

    let diasUteis = 0;
    const cursor = new Date(inicio);
    const fimDia = new Date(dataFim.getFullYear(), dataFim.getMonth(), dataFim.getDate(), 0, 0, 0);

    while (cursor < fimDia) {
      const diaSemana = cursor.getDay();
      if (diaSemana !== 0 && diaSemana !== 6) {
        diasUteis += 1;
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    const hojeDiaSemana = dataFim.getDay();
    if (hojeDiaSemana !== 0 && hojeDiaSemana !== 6) {
      const inicioHoje = new Date(dataFim.getFullYear(), dataFim.getMonth(), dataFim.getDate(), 0, 0, 0);
      const fracaoDia = Math.max(0, Math.min(1, (dataFim - inicioHoje) / 86400000));
      diasUteis += fracaoDia;
    }

    return diasUteis;
  }

  function calcularItem(item, segundosExtras = 0) {
    const principal = Number(item.valor_inicial) || 0;
    const pctNum = Number(item.percentual_cdi) || 100;

    if (principal <= 0) {
      return {
        principal,
        saldoAtual: principal,
        rendimento: 0,
        ganhoDiarioEstimado: 0,
        pctCdi: 0,
        ehResgate: principal < 0
      };
    }

    const cdiAnual = getTaxaAnual() / 100;
    const pctCdi = pctNum / 100;
    const taxaEfetivaAno = cdiAnual * pctCdi;
    const diasUteis = diasUteisEntre(item.data_inicio, new Date());

    const saldoBase = principal * Math.pow(1 + taxaEfetivaAno, diasUteis / 252);
    const ganhoPorSegundo = (saldoBase * (Math.pow(1 + taxaEfetivaAno, 1 / 252) - 1)) / 86400;
    const saldoAtual = saldoBase + ganhoPorSegundo * segundosExtras;
    const rendimento = saldoAtual - principal;
    const ganhoDiarioEstimado = saldoBase * (Math.pow(1 + taxaEfetivaAno, 1 / 252) - 1);

    return {
      principal,
      saldoAtual,
      rendimento,
      ganhoDiarioEstimado,
      pctCdi: pctNum,
      ehResgate: false
    };
  }

  function atualizarValoresVivo(movimentos, segundosExtras = 0) {
    let totalPrincipal = 0;
    let totalSaldo = 0;
    let totalGanhoDia = 0;
    let somaPct = 0;
    let qtdAtivos = 0;

    (movimentos || []).forEach((item) => {
      const calc = calcularItem(item, segundosExtras);
      totalPrincipal += calc.principal;
      totalSaldo += calc.saldoAtual;
      totalGanhoDia += calc.ganhoDiarioEstimado;
      if (!calc.ehResgate) {
        somaPct += calc.pctCdi;
        qtdAtivos += 1;
      }

      const elSaldoItem = document.getElementById(`cofre-item-saldo-${item.id}`);
      const elRendItem = document.getElementById(`cofre-item-rend-${item.id}`);
      if (elSaldoItem) elSaldoItem.innerText = fmtVivo(calc.saldoAtual);
      if (elRendItem && !calc.ehResgate) {
        elRendItem.innerText = `${calc.rendimento >= 0 ? '+' : ''}${fmtVivo(calc.rendimento)}`;
      }
    });

    const totalRendimento = totalSaldo - totalPrincipal;
    const mediaPct = qtdAtivos > 0 ? (somaPct / qtdAtivos).toFixed(0) : 100;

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

  function renderizarLista(movimentos, segundosExtras = 0, onDelete, onMovimentar) {
    const listaEl = document.getElementById('lista-cofrinho');
    if (!listaEl) return;

    listaEl.innerHTML =
      movimentos && movimentos.length
        ? movimentos
            .map((item) => {
              const calc = calcularItem(item, segundosExtras);
              const dataFmt = formatarDataBR(item.data_inicio) || '-';
              return `
                <li class="py-3 flex flex-wrap justify-between items-center gap-3">
                  <div>
                    <p class="font-semibold text-slate-800 dark:text-white">${escaparHTML(item.descricao)}</p>
                    <p class="text-xs text-slate-500 dark:text-slate-400">
                      ${
                        calc.ehResgate
                          ? `<strong class="text-amber-600 dark:text-amber-400">Resgate</strong> • Data: ${dataFmt}`
                          : `Base: ${fmt(item.valor_inicial)} • <strong>${calc.pctCdi}% do CDI</strong> • Desde ${dataFmt}`
                      }
                    </p>
                  </div>
                  <div class="flex flex-wrap items-center justify-end gap-2.5">
                    <div class="text-right tabular-nums mr-1">
                      <p id="cofre-item-saldo-${item.id}" class="font-bold ${calc.ehResgate ? 'text-amber-600 dark:text-amber-400' : 'text-teal-600 dark:text-teal-400'}">${fmtVivo(calc.saldoAtual)}</p>
                      <p id="cofre-item-rend-${item.id}" class="text-[11px] ${calc.ehResgate ? 'text-slate-400' : 'text-emerald-600 dark:text-emerald-400'}">${calc.ehResgate ? 'Resgatado' : `${calc.rendimento >= 0 ? '+' : ''}${fmtVivo(calc.rendimento)}`}</p>
                    </div>
                    <button
                      type="button"
                      data-cofre-mov="aporte"
                      data-cofre-id="${item.id}"
                      class="bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 rounded-md text-xs font-semibold transition-colors"
                    >
                      + Aportar
                    </button>
                    <button
                      type="button"
                      data-cofre-mov="resgate"
                      data-cofre-id="${item.id}"
                      class="bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1 rounded-md text-xs font-semibold transition-colors"
                    >
                      - Resgatar
                    </button>
                    <button
                      type="button"
                      data-cofre-del="${item.id}"
                      class="text-xs text-red-400 hover:text-red-600 px-1"
                      title="Excluir"
                    >
                      ✕
                    </button>
                  </div>
                </li>
              `;
            })
            .join('')
        : `<li class="py-4 text-center text-slate-400">Nenhum valor guardado no cofrinho ainda. Faça seu primeiro depósito ao lado.</li>`;

    if (typeof onMovimentar === 'function') {
      listaEl.querySelectorAll('[data-cofre-mov]').forEach((btn) => {
        btn.addEventListener('click', () => {
          onMovimentar(btn.getAttribute('data-cofre-id'), btn.getAttribute('data-cofre-mov'));
        });
      });
    }

    if (typeof onDelete === 'function') {
      listaEl.querySelectorAll('[data-cofre-del]').forEach((btn) => {
        btn.addEventListener('click', () => onDelete(btn.getAttribute('data-cofre-del')));
      });
    }

    atualizarValoresVivo(movimentos, segundosExtras);
  }

  return {
    getTaxaAnual,
    salvarTaxaAnual,
    calcularItem,
    atualizarValoresVivo,
    renderizarLista
  };
})();
