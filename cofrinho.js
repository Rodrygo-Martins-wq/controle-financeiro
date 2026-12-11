(function () {
  const FERIADOS_FIXOS = new Set([
    '01-01', // Confraternização Universal
    '04-21', // Tiradentes
    '05-01', // Dia do Trabalho
    '09-07', // Independência do Brasil
    '10-12', // Nossa Senhora Aparecida
    '11-02', // Finados
    '11-15', // Proclamação da República
    '11-20', // Dia Nacional de Zumbi e da Consciência Negra
    '12-25'  // Natal
  ]);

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
    return new Date(ano, mes - 1, dia);
  }

  function formatarChaveData(dt) {
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${m}-${d}`;
  }

  function getFeriadosMoveis(ano) {
    const pascoa = calcularPascoa(ano);
    const carnavalSeg = new Date(ano, pascoa.getMonth(), pascoa.getDate() - 48);
    const carnavalTer = new Date(ano, pascoa.getMonth(), pascoa.getDate() - 47);
    const sextaSanta = new Date(ano, pascoa.getMonth(), pascoa.getDate() - 2);
    const corpusChristi = new Date(ano, pascoa.getMonth(), pascoa.getDate() + 60);
    return new Set([
      formatarChaveData(carnavalSeg),
      formatarChaveData(carnavalTer),
      formatarChaveData(sextaSanta),
      formatarChaveData(corpusChristi)
    ]);
  }

  const cacheFeriados = new Map();
  function isFeriadoNacional(dt) {
    const md = formatarChaveData(dt);
    if (FERIADOS_FIXOS.has(md)) return true;
    const ano = dt.getFullYear();
    if (!cacheFeriados.has(ano)) {
      cacheFeriados.set(ano, getFeriadosMoveis(ano));
    }
    return cacheFeriados.get(ano).has(md);
  }

  function isDiaUtil(dt) {
    const diaSemana = dt.getDay();
    if (diaSemana === 0 || diaSemana === 6) return false;
    return !isFeriadoNacional(dt);
  }

  function parseDataLocal(dataStr) {
    if (!dataStr) return new Date();
    const s = String(dataStr).slice(0, 10);
    const partes = s.split('-').map(Number);
    if (partes.length === 3 && partes.every(n => !isNaN(n))) {
      return new Date(partes[0], partes[1] - 1, partes[2], 0, 0, 0, 0);
    }
    const parsed = new Date(dataStr);
    return isNaN(parsed.getTime()) ? new Date() : parsed;
  }

  function contarDiasUteis(inicioStr, fimDate = new Date()) {
    const inicio = parseDataLocal(inicioStr);
    const fimDia = new Date(fimDate.getFullYear(), fimDate.getMonth(), fimDate.getDate(), 0, 0, 0, 0);
    if (fimDia <= inicio) return 0;

    let diasUteis = 0;
    const cursor = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + 1, 0, 0, 0, 0);
    while (cursor <= fimDia) {
      if (isDiaUtil(cursor)) {
        diasUteis += 1;
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return diasUteis;
  }

  function getTaxaAnual() {
    const input = document.getElementById('taxa-cdi-anual');
    const salva = parseFloat(localStorage.getItem('taxa_cdi_anual') || '100');
    if (input) {
      if (!input.dataset.inicializado) {
        input.value = isNaN(salva) ? '100' : String(salva);
        input.dataset.inicializado = '1';
      }
      const valInput = parseFloat(String(input.value).replace(',', '.'));
      if (!isNaN(valInput) && valInput >= 0) return valInput;
    }
    return isNaN(salva) ? 100 : salva;
  }

  function salvarTaxaAnual() {
    const input = document.getElementById('taxa-cdi-anual');
    if (!input) return;
    const val = parseFloat(String(input.value).replace(',', '.'));
    if (!isNaN(val) && val >= 0) {
      localStorage.setItem('taxa_cdi_anual', String(val));
    }
  }

  function calcularItem(item, referenciaDate = new Date()) {
    const dataRef = typeof referenciaDate === 'string' ? parseDataLocal(referenciaDate) : referenciaDate;
    const principal = Number(item.valor_inicial || 0);
    const pctCdi = Number(item.percentual_cdi || 100);
    const cdiAnualPct = getTaxaAnual();

    const taxaAnualEfetiva = (cdiAnualPct / 100) * (pctCdi / 100);
    const taxaDiaria = taxaAnualEfetiva > 0
      ? Math.pow(1 + taxaAnualEfetiva, 1 / 252) - 1
      : 0;

    const diasUteis = contarDiasUteis(item.data_inicio, dataRef);
    const saldoAtual = principal * Math.pow(1 + taxaDiaria, diasUteis);
    const rendimento = saldoAtual - principal;
    const ritmoDiaUtil = saldoAtual * taxaDiaria;

    return {
      principal,
      pctCdi,
      cdiAnualPct,
      taxaDiaria,
      diasUteis,
      saldoAtual,
      rendimento,
      ritmoDiaUtil
    };
  }

  function fmtBRL(v, decimais = 2) {
    return Number(v || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: decimais,
      maximumFractionDigits: decimais
    });
  }

  function formatarDataCurta(dataISO) {
    if (!dataISO) return '-';
    const partes = String(dataISO).slice(0, 10).split('-');
    if (partes.length !== 3) return dataISO;
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }

  function escaparAttr(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  let editandoAporteId = null;
  let ultimoMovimentos = [];
  let ultimoCallbacks = {};
  let ultimoSaldoCarteira = 0;

  function atualizarValoresVivo(movimentos, saldoCarteira = 0) {
    ultimoMovimentos = Array.isArray(movimentos) ? movimentos : [];
    ultimoSaldoCarteira = Number(saldoCarteira || 0);

    const agora = new Date();
    let totalPrincipal = 0;
    let totalSaldo = 0;
    let totalRendimento = 0;
    let totalRitmoDia = 0;
    let somaPctPonderada = 0;

    ultimoMovimentos.forEach((item) => {
      const calc = calcularItem(item, agora);
      totalPrincipal += calc.principal;
      totalSaldo += calc.saldoAtual;
      totalRendimento += calc.rendimento;
      totalRitmoDia += calc.ritmoDiaUtil;
      somaPctPonderada += calc.pctCdi * calc.principal;

      const elItemSaldo = document.getElementById(`cofre-item-saldo-${item.id}`);
      const elItemRend = document.getElementById(`cofre-item-rend-${item.id}`);
      if (elItemSaldo) elItemSaldo.innerText = fmtBRL(calc.saldoAtual, 4);
      if (elItemRend) {
        const sinal = calc.rendimento >= 0 ? '+' : '';
        elItemRend.innerText = `${sinal}${fmtBRL(calc.rendimento, 4)}`;
      }
    });

    const mediaPct = totalPrincipal > 0 ? (somaPctPonderada / totalPrincipal) : 100;
    const sinalTotal = totalRendimento >= 0 ? '+' : '';

    const elVivo = document.getElementById('cofre-saldo-vivo');
    const elRitmo = document.getElementById('cofre-ritmo-dia');
    const elPrin = document.getElementById('cofre-principal');
    const elRend = document.getElementById('cofre-rendimento');
    const elMedia = document.getElementById('cofre-media-pct');
    const elResumoCofre = document.getElementById('resumo-cofrinho');
    const elResumoPat = document.getElementById('resumo-patrimonio');

    if (elVivo) elVivo.innerText = fmtBRL(totalSaldo, 4);
    if (elRitmo) elRitmo.innerText = `Ritmo estimado: +${fmtBRL(totalRitmoDia, 4)}/dia útil`;
    if (elPrin) elPrin.innerText = fmtBRL(totalPrincipal, 2);
    if (elRend) elRend.innerText = `${sinalTotal}${fmtBRL(totalRendimento, 4)}`;
    if (elMedia) elMedia.innerText = `Média ponderada: ${mediaPct.toFixed(1)}% do CDI`;
    if (elResumoCofre) elResumoCofre.innerText = fmtBRL(totalSaldo, 4);
    if (elResumoPat) elResumoPat.innerText = fmtBRL(ultimoSaldoCarteira + totalSaldo, 2);
  }

  async function salvarEdicaoLocal(id) {
    const descEl = document.getElementById(`cofre-edit-desc-${id}`);
    const valEl = document.getElementById(`cofre-edit-val-${id}`);
    const pctEl = document.getElementById(`cofre-edit-pct-${id}`);
    const dataEl = document.getElementById(`cofre-edit-data-${id}`);

    if (!descEl || !valEl || !pctEl || !dataEl) return;

    const descricao = descEl.value.trim();
    const valor_inicial = parseFloat(String(valEl.value).replace(',', '.'));
    const percentual_cdi = parseFloat(String(pctEl.value).replace(',', '.'));
    const data_inicio = dataEl.value;

    if (!descricao) {
      alert('A descrição do aporte não pode ficar vazia.');
      return;
    }
    if (isNaN(valor_inicial) || valor_inicial <= 0) {
      alert('Digite um valor inicial maior que zero.');
      return;
    }
    if (isNaN(percentual_cdi) || percentual_cdi <= 0) {
      alert('Digite um percentual do CDI maior que zero.');
      return;
    }
    if (!data_inicio) {
      alert('Selecione a data de início.');
      return;
    }

    if (typeof ultimoCallbacks.onSaveEdit === 'function') {
      const ok = await ultimoCallbacks.onSaveEdit(id, {
        descricao,
        valor_inicial,
        percentual_cdi,
        data_inicio
      });
      if (ok) {
        editandoAporteId = null;
      }
    }
  }

  function iniciarEdicaoAporte(id) {
    editandoAporteId = id;
    renderizarLista(ultimoMovimentos, 0, ultimoCallbacks, ultimoSaldoCarteira);
  }

  function cancelarEdicaoAporte() {
    editandoAporteId = null;
    renderizarLista(ultimoMovimentos, 0, ultimoCallbacks, ultimoSaldoCarteira);
  }

  function renderizarLista(movimentos, _unused, callbacks = {}, saldoCarteira = 0) {
    ultimoMovimentos = Array.isArray(movimentos) ? movimentos : [];
    ultimoCallbacks = callbacks || {};
    ultimoSaldoCarteira = Number(saldoCarteira || 0);

    const lista = document.getElementById('lista-cofrinho');
    if (!lista) return;

    if (!ultimoMovimentos.length) {
      lista.innerHTML = `<li class="py-6 text-center text-slate-400">Nenhum depósito no cofrinho ainda. Adicione um aporte ao lado para acompanhar o rendimento em CDI.</li>`;
      atualizarValoresVivo([], ultimoSaldoCarteira);
      return;
    }

    const agora = new Date();
    lista.innerHTML = ultimoMovimentos.map((item) => {
      const calc = calcularItem(item, agora);
      const emEdicao = editandoAporteId === item.id;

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
                step="1"
                value="${calc.pctCdi}"
                class="border dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2.5 py-1.5 rounded text-xs text-right"
              />
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 text-xs">
                <span class="text-slate-500 dark:text-slate-400">Data início:</span>
                <input
                  id="cofre-edit-data-${item.id}"
                  type="date"
                  value="${escaparAttr(String(item.data_inicio || '').slice(0, 10))}"
                  class="border dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1 rounded text-xs"
                />
              </div>
              <div class="flex items-center gap-2">
                <button type="button" onclick="window.CofrinhoCDI.salvarEdicaoLocal(${item.id})" class="bg-teal-600 hover:bg-teal-700 text-white px-3 py-1 rounded text-xs font-medium">
                  Salvar
                </button>
                <button type="button" onclick="window.CofrinhoCDI.cancelarEdicaoAporte()" class="text-xs text-slate-400 hover:text-slate-600 px-2 py-1">
                  Cancelar
                </button>
              </div>
            </div>
          </li>
        `;
      }

      const sinal = calc.rendimento >= 0 ? '+' : '';
      return `
        <li class="py-3 flex flex-wrap justify-between items-center gap-3">
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-semibold text-slate-800 dark:text-white">${escaparAttr(item.descricao)}</span>
              <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-teal-100 dark:bg-teal-900/50 text-teal-700 dark:text-teal-300">
                ${calc.pctCdi}% do CDI
              </span>
            </div>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Início: ${formatarDataCurta(item.data_inicio)} • Inicial: ${fmtBRL(calc.principal, 2)} • ${calc.diasUteis} dia(s) útil(eis)
            </p>
          </div>
          <div class="flex items-center gap-3">
            <div class="text-right tabular-nums">
              <div id="cofre-item-saldo-${item.id}" class="font-bold text-teal-600 dark:text-teal-400">${fmtBRL(calc.saldoAtual, 4)}</div>
              <div id="cofre-item-rend-${item.id}" class="text-xs text-emerald-600 dark:text-emerald-400">${sinal}${fmtBRL(calc.rendimento, 4)}</div>
            </div>
            <button type="button" onclick="window.CofrinhoCDI.iniciarEdicaoAporte(${item.id})" class="text-xs text-blue-600 dark:text-blue-400 hover:underline">
              Editar
            </button>
            <button type="button" onclick="window.CofrinhoCDI._deleteItem(${item.id})" class="text-xs text-red-400 hover:text-red-600">
              ✕
            </button>
          </div>
        </li>
      `;
    }).join('');

    atualizarValoresVivo(ultimoMovimentos, ultimoSaldoCarteira);
  }

  function _deleteItem(id) {
    if (typeof ultimoCallbacks.onDelete === 'function') {
      ultimoCallbacks.onDelete(id);
    }
  }

  window.CofrinhoCDI = {
    getTaxaAnual,
    salvarTaxaAnual,
    calcularItem,
    atualizarValoresVivo,
    renderizarLista,
    iniciarEdicaoAporte,
    cancelarEdicaoAporte,
    salvarEdicaoLocal,
    _deleteItem
  };
})();
