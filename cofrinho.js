window.CofrinhoCDI = (() => {
  const TAXA_PADRAO_ANUAL = 100;
  let aporteEditandoId = null;

  const fmt = (v) =>
    Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const fmtVivo = (v) =>
    Number(v || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 4,
      maximumFractionDigits: 4
    });

  function formatarChaveData(ano, mes, dia) {
    return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  }

  function formatarDataBR(dataISO) {
    if (!dataISO) return null;
    const partes = String(dataISO).slice(0, 10).split('-');
    if (partes.length !== 3) return dataISO;
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }

  // Algoritmo de Meeus/Jones/Butcher para Domingo de Páscoa
  function calcularPascoa(ano) {
    const a = ano % 19;
    const b = Math.floor(ano / 100);
    const c = ano % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mes = Math.floor((h + l - 7 * m + 114) / 31);
    const dia = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(ano, mes - 1, dia, 0, 0, 0, 0);
  }

  function adicionarDiasData(dataBase, deltaDias) {
    const dt = new Date(
      dataBase.getFullYear(),
      dataBase.getMonth(),
      dataBase.getDate() + deltaDias,
      0,
      0,
      0,
      0
    );
    return formatarChaveData(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
  }

  function obterFeriadosAno(ano, cache = new Map()) {
    if (cache.has(ano)) return cache.get(ano);

    const feriados = new Set([
      `${ano}-01-01`, // Confraternização Universal
      `${ano}-04-21`, // Tiradentes
      `${ano}-05-01`, // Dia do Trabalhador
      `${ano}-09-07`, // Independência do Brasil
      `${ano}-10-12`, // Nossa Senhora Aparecida
      `${ano}-11-02`, // Finados
      `${ano}-11-15`, // Proclamação da República
      `${ano}-11-20`, // Dia Nacional de Zumbi e da Consciência Negra
      `${ano}-12-25`  // Natal
    ]);

    const pascoa = calcularPascoa(ano);
    feriados.add(adicionarDiasData(pascoa, -48)); // Carnaval (segunda)
    feriados.add(adicionarDiasData(pascoa, -47)); // Carnaval (terça)
    feriados.add(adicionarDiasData(pascoa, -2));  // Sexta-feira Santa
    feriados.add(adicionarDiasData(pascoa, 60));  // Corpus Christi

    cache.set(ano, feriados);
    return feriados;
  }

  function ehDiaUtil(dataLocal, cacheFeriados = new Map()) {
    const diaSemana = dataLocal.getDay();
    if (diaSemana === 0 || diaSemana === 6) return false;

    const chave = formatarChaveData(
      dataLocal.getFullYear(),
      dataLocal.getMonth() + 1,
      dataLocal.getDate()
    );
    const feriadosAno = obterFeriadosAno(dataLocal.getFullYear(), cacheFeriados);
    return !feriadosAno.has(chave);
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

    const cacheFeriados = new Map();
    let diasUteis = 0;
    const cursor = new Date(inicio);
    const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), 0, 0, 0, 0);

    while (cursor < inicioHoje) {
      if (ehDiaUtil(cursor, cacheFeriados)) {
        diasUteis += 1;
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    if (ehDiaUtil(inicioHoje, cacheFeriados)) {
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

  function renderizarLista(movimentos, _segundosExtras, handlers = {}, saldoCarteiraAtual = null) {
    const listaEl = document.getElementById('lista-cofrinho');
    if (!listaEl) return;

    const onDelete = typeof handlers === 'function' ? handlers : handlers.onDelete;
    const onSaveEdit = typeof handlers === 'object' && handlers ? handlers.onSaveEdit : null;

    listaEl.innerHTML =
      movimentos && movimentos.length
        ? movimentos
            .map((item) => {
              const calc = calcularItem(item);
              const dataFmt = formatarDataBR(item.data_inicio) || '-';
              const emEdicao = String(aporteEditandoId) === String(item.id);

              if (emEdicao) {
                const descEscapada = String(item.descricao || '').replace(/"/g, '&quot;');
                const dataVal = item.data_inicio ? String(item.data_inicio).slice(0, 10) : '';
                return `
                  <li class="py-3 space-y-2 bg-teal-50/40 dark:bg-slate-800/60 px-2 rounded-lg">
                    <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        id="cofre-edit-desc-${item.id}"
                        type="text"
                        value="${descEscapada}"
                        class="sm:col-span-2 border dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2.5 py-1.5 rounded text-xs"
                      />
                      <input
                        id="cofre-edit-val-${item.id}"
                        type="number"
                        step="0.01"
                        value="${Number(item.valor_inicial) || 0}"
                        class="border dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2.5 py-1.5 rounded text-xs text-right"
                      />
                      <input
                        id="cofre-edit-pct-${item.id}"
                        type="number"
                        step="1"
                        value="${calc.pctCdi}"
                        class="border dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2.5 py-1.5 rounded text-xs text-right"
                      />
                    </div>
                    <div class="flex flex-wrap justify-between items-center gap-2">
                      <label class="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <span>Início:</span>
                        <input
                          id="cofre-edit-data-${item.id}"
                          type="date"
                          value="${dataVal}"
                          class="border dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1 rounded text-xs"
                        />
                      </label>
                      <div class="flex items-center gap-2">
                        <button type="button" data-cofre-save="${item.id}" class="bg-teal-600 hover:bg-teal-700 text-white px-3 py-1 rounded text-xs font-medium">
                          Salvar
                        </button>
                        <button type="button" data-cofre-cancel="${item.id}" class="text-xs text-slate-500 hover:underline px-1">
                          Cancelar
                        </button>
                      </div>
                    </div>
                  </li>
                `;
              }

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
                    <button type="button" data-cofre-edit="${item.id}" class="text-xs text-blue-600 dark:text-blue-400 hover:underline">Editar</button>
                    <button type="button" data-cofre-del="${item.id}" class="text-xs text-red-400 hover:text-red-600">✕</button>
                  </div>
                </li>
              `;
            })
            .join('')
        : `<li class="py-4 text-center text-slate-400">Nenhum valor guardado no cofrinho ainda. Faça seu primeiro depósito ao lado.</li>`;

    listaEl.querySelectorAll('[data-cofre-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        aporteEditandoId = btn.getAttribute('data-cofre-edit');
        renderizarLista(movimentos, _segundosExtras, handlers, saldoCarteiraAtual);
      });
    });

    listaEl.querySelectorAll('[data-cofre-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        aporteEditandoId = null;
        renderizarLista(movimentos, _segundosExtras, handlers, saldoCarteiraAtual);
      });
    });

    listaEl.querySelectorAll('[data-cofre-save]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-cofre-save');
        const desc = (document.getElementById(`cofre-edit-desc-${id}`)?.value || '').trim();
        const val = parseFloat(String(document.getElementById(`cofre-edit-val-${id}`)?.value || '').replace(',', '.'));
        const pct = parseFloat(String(document.getElementById(`cofre-edit-pct-${id}`)?.value || '').replace(',', '.'));
        const dataInicio = document.getElementById(`cofre-edit-data-${id}`)?.value || '';

        if (!desc || isNaN(val) || val <= 0) {
          alert('Preencha uma descrição e um valor inicial maior que zero.');
          return;
        }

        const payload = {
          descricao: desc,
          valor_inicial: val,
          percentual_cdi: !isNaN(pct) && pct > 0 ? pct : 100,
          data_inicio: dataInicio || itemDataFallback(movimentos, id)
        };

        if (typeof onSaveEdit === 'function') {
          const ok = await onSaveEdit(id, payload);
          if (ok !== false) {
            aporteEditandoId = null;
          }
        }
      });
    });

    if (typeof onDelete === 'function') {
      listaEl.querySelectorAll('[data-cofre-del]').forEach((btn) => {
        btn.addEventListener('click', () => onDelete(btn.getAttribute('data-cofre-del')));
      });
    }

    atualizarValoresVivo(movimentos, saldoCarteiraAtual);
  }

  function itemDataFallback(movimentos, id) {
    const encontrado = (movimentos || []).find((m) => String(m.id) === String(id));
    return encontrado && encontrado.data_inicio
      ? String(encontrado.data_inicio).slice(0, 10)
      : new Date().toISOString().slice(0, 10);
  }

  return {
    getTaxaAnual,
    salvarTaxaAnual,
    calcularItem,
    atualizarValoresVivo,
    renderizarLista
  };
})();
