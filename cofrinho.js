window.CofrinhoCDI = (() => {
  const TAXA_PADRAO_ANUAL = 100;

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

  function getTaxaAnual() {
    const el = document.getElementById('taxa-cdi-anual');
    const salvo = localStorage.getItem('taxa_cdi_anual');

    if (el && !el.dataset.inicializado) {
      if (salvo !== null && salvo !== '' && Number(salvo) !== 10.65) {
        el.value = salvo;
      } else {
        el.value = String(TAXA_PADRAO_ANUAL);
        localStorage.setItem('taxa_cdi_anual', String(TAXA_PADRAO_ANUAL));
      }
      el.dataset.inicializado = '1';
    }

    const val = parseFloat(el ? el.value : salvo || String(TAXA_PADRAO_ANUAL));
    return isNaN(val) ? TAXA_PADRAO_ANUAL : Math.max(0, val);
  }

  function salvarTaxaAnual() {
    const el = document.getElementById('taxa-cdi-anual');
    if (!el) return;
    const val = parseFloat(String(el.value).replace(',', '.'));
    if (!isNaN(val) && val >= 0) {
      localStorage.setItem('taxa_cdi_anual', String(val));
    }
  }

  function diasUteisDecorridos(dataInicioISO, agora = new Date()) {
    if (!dataInicioISO) return 0;
    const [ano, mes, dia] = String(dataInicioISO).slice(0, 10).split('-').map(Number);
    if (!ano || !mes || !dia) return 0;

    const inicio = new Date(ano, mes - 1, dia, 0, 0, 0, 0);
    if (inicio >= agora) return 0;

    let diasUteis = 0;
    const cursor = new Date(inicio);
    const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), 0, 0, 0, 0);

    while (cursor < inicioHoje) {
      const diaSemana = cursor.getDay();
      if (diaSemana !== 0 && diaSemana !== 6) {
        diasUteis += 1;
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    const hojeDiaSemana = agora.getDay();
    if (hojeDiaSemana !== 0 && hojeDiaSemana !== 6) {
      const fracaoDia = Math.max(0, Math.min(1, (agora - inicioHoje) / 86400000));
      diasUteis += fracaoDia;
    }

    return diasUteis;
  }

  function calcularItem(item) {
    const cdiAnual = getTaxaAnual() / 100;
    const pctCdi = (Number(item.percentual_cdi) || 100) / 100;
    const taxaEfetivaAno = cdiAnual * pctCdi;

    const principal = Number(item.valor_inicial) || 0;
    const diasUteis = diasUteisDecorridos(item.data_inicio, new Date());

    const fatorDiario = Math.pow(1 + taxaEfetivaAno, 1 / 252);
    const saldoAtual = principal * Math.pow(fatorDiario, diasUteis);
    const rendimento = saldoAtual - principal;
    const ganhoDiarioEstimado = saldoAtual * (fatorDiario - 1);

    return {
      principal,
      saldoAtual,
      rendimento,
      ganhoDiarioEstimado,
      pctCdi: Number(item.percentual_cdi) || 100
    };
  }

  function atualizarValoresVivo(movimentos, saldoCarteiraAtual = null) {
    let totalPrincipal = 0;
    let totalSaldo = 0;
    let totalGanhoDia = 0;
    let somaPct = 0;

    (movimentos || []).forEach((item) => {
      const calc = calcularItem(item);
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
    const elPatrimonio = document.getElementById('resumo-patrimonio');

    if (elVivo) elVivo.innerText = fmtVivo(totalSaldo);
    if (elPrincipal) elPrincipal.innerText = fmt(totalPrincipal);
    if (elRend) elRend.innerText = `${totalRendimento >= 0 ? '+' : ''}${fmtVivo(totalRendimento)}`;
    if (elRitmo) elRitmo.innerText = `Ritmo: +${fmtVivo(totalGanhoDia)}/dia útil`;
    if (elMedia) elMedia.innerText = `Média: ${mediaPct}% do CDI (${getTaxaAnual().toFixed(2)}% a.a.)`;
    if (elResumo) elResumo.innerText = fmtVivo(totalSaldo);
    if (elPatrimonio && typeof saldoCarteiraAtual === 'number' && !isNaN(saldoCarteiraAtual)) {
      elPatrimonio.innerText = fmt(saldoCarteiraAtual + totalSaldo);
    }

    return totalSaldo;
  }

  function renderizarLista(movimentos, _segundosExtras, onDelete, saldoCarteiraAtual = null) {
    const listaEl = document.getElementById('lista-cofrinho');
    if (!listaEl) return;

    listaEl.innerHTML =
      movimentos && movimentos.length
        ? movimentos
            .map((item) => {
              const calc = calcularItem(item);
              const dataFmt = formatarDataBR(item.data_inicio) || '-';
              return `
                <li class="py-3 flex flex-wrap justify-between items-center gap-3">
                  <div>
                    <p class="font-semibold text-slate-800 dark:text-white">${item.descricao}</p>
                    <p class="text-xs text-slate-500 dark:text-slate-400">
                      Inicial: ${fmt(item.valor_inicial)} • <strong>${calc.pctCdi}% do CDI</strong> • Desde ${dataFmt}
                    </p>
                  </div>
                  <div class="flex items-center gap-3">
                    <div class="text-right tabular-nums">
                      <p id="cofre-item-saldo-${item.id}" class="font-bold text-teal-600 dark:text-teal-400">${fmtVivo(calc.saldoAtual)}</p>
                      <p id="cofre-item-rend-${item.id}" class="text-[11px] text-emerald-600 dark:text-emerald-400">${calc.rendimento >= 0 ? '+' : ''}${fmtVivo(calc.rendimento)}</p>
                    </div>
                    <button type="button" data-cofre-del="${item.id}" class="text-xs text-red-400 hover:text-red-600">✕</button>
                  </div>
                </li>
              `;
            })
            .join('')
        : `<li class="py-4 text-center text-slate-400">Nenhum valor guardado no cofrinho ainda. Faça seu primeiro depósito ao lado.</li>`;

    if (typeof onDelete === 'function') {
      listaEl.querySelectorAll('[data-cofre-del]').forEach((btn) => {
        btn.addEventListener('click', () => onDelete(btn.getAttribute('data-cofre-del')));
      });
    }

    atualizarValoresVivo(movimentos, saldoCarteiraAtual);
  }

  return {
    getTaxaAnual,
    salvarTaxaAnual,
    calcularItem,
    atualizarValoresVivo,
    renderizarLista
  };
})();
