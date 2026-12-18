// =========================================================================
// SPECTRE OS v5.0 — Painel Operacional BI (assets/spectre_bi.js)
// =========================================================================
const IS_PUBLIC_MODE =
  typeof window.IS_PUBLIC_MODE !== "undefined"
    ? Boolean(window.IS_PUBLIC_MODE)
    : window.location.protocol === "file:" ||
      window.location.hostname.includes("github.io");

const SUPERINTENDENTE_OPERACAO = {
  cargo: "SUPERINTENDENTE",
  nome: "Isabel Mariana",
};

// Mapeamento canônico de gerentes (unifica grafias como DRIELY / DRIELLY automaticamente)
const NOMES_CANONICOS_GERENTE = {
  DRIELY: "DRIELY",
  DANIELEN: "DANIELLEN",
  JOAO_OTO: "JOÃO OTTO",
  CRISTIAN: "CRISTIAN",
};

function normalizarChavePessoa(nome) {
  return String(nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9/\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/([A-Z])\1+/g, "$1");
}

function normalizarGerenteInfo(rawNome) {
  const bruto = String(rawNome || "").trim();
  const chave = normalizarChavePessoa(bruto);
  if (!chave || chave === "SEM GERENTE") {
    return { chave: "SEM GERENTE", nome: "Sem Gerente" };
  }
  const chaveUnderscore = chave.replace(/\s+/g, "_");
  const canonico =
    NOMES_CANONICOS_GERENTE[chaveUnderscore] ||
    NOMES_CANONICOS_GERENTE[chave] ||
    bruto.toUpperCase();
  return { chave, nome: canonico };
}

function drawRoundedRect(ctx, x, y, w, h, r, fill, stroke = null, lineWidth = 1.5) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function wrapCanvasText(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const lines = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = words.slice(i).join(" ");
        let trimmed = rest;
        while (trimmed.length > 1 && ctx.measureText(trimmed + "…").width > maxWidth) {
          trimmed = trimmed.slice(0, -1);
        }
        lines.push(trimmed === rest ? rest : trimmed + "…");
        return lines;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

const API =
  window.location.port === "5500" || !window.location.protocol.startsWith("http")
    ? "http://127.0.0.1:8765"
    : window.location.origin;

const DADOS_DEMO = {
  atualizado_em: "Modo Demonstração",
  campanhas: {
    total_no_ar: 0,
    com_desconto: 0,
    fora_do_desconto: 0,
    faixa_curta: 0,
    faixa_longa: 0,
    ativas: [],
  },
  carga_c6: {
    ultima_data: "--",
    mes_ref: "--",
    entradas_dia: 0,
    saidas_dia: 0,
    entradas_mes: 0,
    saidas_mes: 0,
    historico: [],
  },
  operadores_c6: {
    data_ref: "",
    presentes: 0,
    faltaram: 0,
    atestados: 0,
    historico: [],
    historico_faltas: {},
    historico_atestados: {},
    historico_listas: {},
    lista: [],
    setores: [],
    cadastro: [],
    log_movimentacoes: [],
    ranking_faltas: [],
  },
};

const DATA = window.SPECTRE_BI_DATA || DADOS_DEMO;
const charts = {};

const esc = (v) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

function mostrarToast(msg) {
  const el = document.getElementById("spectre-toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

async function copiar(txt) {
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(txt);
      return true;
    } catch (e) {}
  }
  const ta = document.createElement("textarea");
  ta.value = txt;
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(ta);
  return ok;
}

async function postAPI(rota, payload) {
  const r = await fetch(API + rota, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const j = await r.json();
  if (!r.ok || !j.ok) throw new Error(j.erro || "Erro no servidor");
  return j;
}

const lerArquivoBase64 = (file) =>
  new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result);
    fr.onerror = rej;
    fr.readAsDataURL(file);
  });

function exportarCanvasPNG(cv, nomeArquivo, copiarClipboard = false) {
  cv.toBlob(async (blob) => {
    if (!blob) return alert("Erro ao gerar imagem PNG.");
    if (copiarClipboard) {
      if (navigator.clipboard && window.ClipboardItem) {
        try {
          await navigator.clipboard.write([
            new ClipboardItem({ "image/png": blob }),
          ]);
          mostrarToast("📋 Imagem 4K copiada! Pode dar Ctrl+V no e-mail ou Teams.");
          return;
        } catch (err) {
          console.warn("Clipboard bloqueado, baixando arquivo:", err);
        }
      }
      mostrarToast("⚠️ Navegador bloqueou cópia direta — baixando PNG...");
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.download = nomeArquivo;
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    if (!copiarClipboard) mostrarToast(`✅ PNG salvo: ${nomeArquivo}`);
  }, "image/png");
}

// --- NAVEGAÇÃO ENTRE ABAS ---
const TITULOS = {
    "tab-capacity": [
    "Capacity Operacional por Setor — C6 Bank",
    "Quadro de funcionários ativos, supervisores, faixas e datas de admissão (sem desligados)",
  ],

  "tab-campanhas": [
    "Campanhas no Ar & Elegibilidade de Desconto",
    "Acompanhamento de campanhas ativas e faixas de atraso (Curta ≤60d / Longa 61d+)",
  ],
  "tab-carga": [
    "Acompanhamento de Carga & Motivos de Saída — C6 Bank",
    "Entradas, Saídas por DU, análise de motivos (Pizza) e busca ao vivo na CARGA_C6",
  ],
  "tab-operadores": [
    "Presença de Operadores (ABS) & Setores — C6 Bank",
    "Importação em lote (data automática pelo D4), virada de mês, desligamentos e relatórios 4K",
  ],
};

document.getElementById("lbl-atualizado").textContent =
  "Atualizado: " + (DATA.atualizado_em || "--");
document.getElementById("badge-upd").textContent = DATA.atualizado_em || "--";

function ativarAba(id) {
  if (!TITULOS[id]) id = "tab-campanhas";
  document
    .querySelectorAll("#nav-menu button")
    .forEach((b) => b.classList.toggle("active", b.dataset.tab === id));
  document
    .querySelectorAll(".tab-page")
    .forEach((p) => p.classList.toggle("active", p.id === id));
  document.getElementById("page-title").textContent = TITULOS[id][0];
  document.getElementById("page-sub").textContent = TITULOS[id][1];
  localStorage.setItem("spectre_tab", id);
  setTimeout(() => {
    Object.values(charts).forEach((ch) => {
      if (ch && typeof ch.resize === "function") ch.resize();
    });
  }, 60);
}

document.querySelectorAll("#nav-menu button").forEach((btn) =>
  btn.addEventListener("click", () => ativarAba(btn.dataset.tab))
);
const ultimaAba = localStorage.getItem("spectre_tab");
ativarAba(ultimaAba && TITULOS[ultimaAba] ? ultimaAba : "tab-campanhas");

const optBar = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { labels: { color: "#F3F5F8" } } },
  scales: {
    x: { ticks: { color: "#8A94A6" }, grid: { display: false } },
    y: { ticks: { color: "#8A94A6" }, grid: { color: "#222733" } },
  },
};

// =========================================================================
// 1. CAMPANHAS & DESCONTOS
// =========================================================================
const c = DATA.campanhas || DADOS_DEMO.campanhas;
const ativas = Array.isArray(c.ativas) ? c.ativas : [];
const comDesc = Number(c.com_desconto || 0);
const foraDesc = Number(c.fora_do_desconto || 0);
const fxCurta = Number(
  c.faixa_curta ?? ativas.reduce((a, x) => a + Number(x.faixa_curta || 0), 0)
);
const fxLonga = Number(
  c.faixa_longa ?? ativas.reduce((a, x) => a + Number(x.faixa_longa || 0), 0)
);
const totFx = fxCurta + fxLonga;

document.getElementById("kpi-camp-ar").textContent = Number(
  c.total_no_ar || ativas.length
);
document.getElementById("kpi-com-desc").textContent =
  comDesc.toLocaleString("pt-BR");
document.getElementById("kpi-fora-desc").textContent =
  foraDesc.toLocaleString("pt-BR");
document.getElementById("kpi-pct-desc").textContent =
  (comDesc + foraDesc
    ? ((comDesc / (comDesc + foraDesc)) * 100).toFixed(1)
    : "0.0") + "%";
document.getElementById("kpi-fx-curta").textContent =
  fxCurta.toLocaleString("pt-BR");
document.getElementById("kpi-fx-longa").textContent =
  fxLonga.toLocaleString("pt-BR");
if (totFx > 0) {
  document.getElementById("kpi-fx-curta-pct").textContent = `${(
    (fxCurta / totFx) *
    100
  ).toFixed(1)}% do total`;
  document.getElementById("kpi-fx-longa-pct").textContent = `${(
    (fxLonga / totFx) *
    100
  ).toFixed(1)}% do total`;
}
document.getElementById("lbl-qtd-camp").textContent = `${ativas.length} campanha(s) no ar`;
document.getElementById("tbody-campanhas").innerHTML = ativas
  .map(
    (i) => `<tr>
      <td><strong>${esc(i.nome)}</strong></td>
      <td>${esc(i.tipo)}</td>
      <td style="color:#00E676;font-weight:700;">${Number(i.contratos || 0).toLocaleString("pt-BR")}</td>
      <td style="color:#FF4D6D;font-weight:700;">${Number(i.fora_desconto || 0).toLocaleString("pt-BR")}</td>
      <td style="color:#00D4FF;font-weight:700;">${Number(i.faixa_curta || 0).toLocaleString("pt-BR")}</td>
      <td style="color:#FFB020;font-weight:700;">${Number(i.faixa_longa || 0).toLocaleString("pt-BR")}</td>
      <td><span class="pill pill-ok">${esc(i.status || "NO AR")}</span></td>
    </tr>`
  )
  .join("");

charts.camp = new Chart(document.getElementById("chartCampanhas"), {
  type: "bar",
  data: {
    labels: ativas.map((x) => x.nome),
    datasets: [
      {
        label: "Com Desconto",
        data: ativas.map((x) => Number(x.contratos || 0)),
        backgroundColor: "#00E676",
        borderRadius: 6,
      },
      {
        label: "Fora do Desconto",
        data: ativas.map((x) => Number(x.fora_desconto || 0)),
        backgroundColor: "#FF4D6D",
        borderRadius: 6,
      },
    ],
  },
  options: optBar,
});

charts.faixa = new Chart(document.getElementById("chartFaixaAtraso"), {
  type: "doughnut",
  data: {
    labels: ["Faixa Curta (≤60d)", "Faixa Longa (61d+)"],
    datasets: [
      {
        data: [fxCurta, fxLonga],
        backgroundColor: ["#00D4FF", "#FFB020"],
        borderColor: "#13161C",
        borderWidth: 3,
      },
    ],
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "66%",
    plugins: {
      legend: { position: "bottom", labels: { color: "#F3F5F8", padding: 14 } },
    },
  },
});

// =========================================================================
// 2. DADOS DE CARGA (C6) + GRÁFICO DE PIZZA DE MOTIVOS DE SAÍDA
// =========================================================================
const cg = DATA.carga_c6 || DADOS_DEMO.carga_c6;
const histCarga = Array.isArray(cg.historico) ? cg.historico : [];
const sDia = (cg.entradas_dia || 0) - (cg.saidas_dia || 0);
const sMes = (cg.entradas_mes || 0) - (cg.saidas_mes || 0);

document.getElementById("kpi-ent-dia").textContent = (
  cg.entradas_dia || 0
).toLocaleString("pt-BR");
document.getElementById("kpi-sai-dia").textContent = (
  cg.saidas_dia || 0
).toLocaleString("pt-BR");
document.getElementById("kpi-ent-mes").textContent = (
  cg.entradas_mes || 0
).toLocaleString("pt-BR");
document.getElementById("kpi-sai-mes").textContent = (
  cg.saidas_mes || 0
).toLocaleString("pt-BR");
document.getElementById("kpi-carga-data").textContent =
  "Data: " + (cg.ultima_data || "--");
document.getElementById("kpi-carga-mes").textContent =
  "Referência: " + (cg.mes_ref || "--");
document.getElementById("kpi-saldo-dia").textContent = `Saldo do dia: ${
  sDia >= 0 ? "+" : ""
}${sDia.toLocaleString("pt-BR")}`;
document.getElementById("kpi-saldo-mes").textContent = `Saldo do mês: ${
  sMes >= 0 ? "+" : ""
}${sMes.toLocaleString("pt-BR")}`;

charts.cargaDia = new Chart(document.getElementById("chartCargaDiaria"), {
  type: "bar",
  data: {
    labels: histCarga.map((x, i) => `${i + 1}º DU (${x.data})`),
    datasets: [
      {
        label: "Entradas (C6)",
        data: histCarga.map((x) => Number(x.entradas || 0)),
        backgroundColor: "#00E676",
        borderRadius: 6,
      },
      {
        label: "Saídas (C6)",
        data: histCarga.map((x) => Number(x.saidas || 0)),
        backgroundColor: "#FF4D6D",
        borderRadius: 6,
      },
    ],
  },
  options: optBar,
});

// Pizza inicial (vazia até clicar em Analisar)
charts.motivosSaida = new Chart(document.getElementById("chartMotivosSaida"), {
  type: "pie",
  data: {
    labels: ["Clique em 🔄 Analisar"],
    datasets: [
      {
        data: [1],
        backgroundColor: ["#2A303C"],
        borderColor: "#13161C",
        borderWidth: 2,
      },
    ],
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { position: "bottom", labels: { color: "#F3F5F8", padding: 10 } },
    },
  },
});

let _ultimosMotivosItens = [];
function renderizarMotivosSaidaSalvos(r) {
  if (!r || !Array.isArray(r.resumo) || !r.resumo.length) return;
  const resumo = r.resumo;
  const info = document.getElementById("lbl-motivos-info");
  const tbodyRes = document.getElementById("tbody-resumo-motivos");
  const rotPer =
    r.periodo === "dia"
      ? `Último dia (${r.ultima_data})`
      : `Mês atual até ${r.ultima_data}`;
  if (info) {
    info.textContent = `${rotPer} • Total analisado: ${Number(
      r.total_saidas || 0
    ).toLocaleString("pt-BR")} saída(s)`;
  }
  if (charts.motivosSaida) charts.motivosSaida.destroy();
  charts.motivosSaida = new Chart(document.getElementById("chartMotivosSaida"), {
    type: "pie",
    data: {
      labels: resumo.map((x) => `${x.motivo} (${x.qtd})`),
      datasets: [
        {
          data: resumo.map((x) => x.qtd),
          backgroundColor: resumo.map((x) => x.cor),
          borderColor: "#13161C",
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "bottom",
          labels: { color: "#F3F5F8", padding: 10, font: { size: 11 } },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const item = resumo[ctx.dataIndex];
              return item
                ? ` ${item.motivo}: ${item.qtd.toLocaleString("pt-BR")} (${item.pct}%)`
                : "";
            },
          },
        },
      },
    },
  });
  if (tbodyRes) {
    tbodyRes.innerHTML = resumo
      .map(
        (x) => `<tr>
          <td><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${esc(
            x.cor
          )};margin-right:8px;"></span><strong>${esc(x.motivo)}</strong></td>
          <td><strong>${Number(x.qtd).toLocaleString("pt-BR")}</strong></td>
          <td><span class="pill pill-muted">${x.pct}%</span></td>
        </tr>`
      )
      .join("");
  }
}

if (cg.motivos_saida) {
  renderizarMotivosSaidaSalvos(cg.motivos_saida);
}

async function carregarMotivosSaida() {
  const periodo = document.getElementById("sel-periodo-motivos")?.value || "mes";
  const btn = document.getElementById("btn-analisar-saidas");
  const info = document.getElementById("lbl-motivos-info");
  const tbodyRes = document.getElementById("tbody-resumo-motivos");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "⏳ Analisando...";
  }
  if (info) info.textContent = "⏳ Cruzando CARGA_C6 com Quitação, Honorários, Retomados, BSC e Jurídico...";
  try {
    const r = await postAPI("/api/carga/motivos-saida", { periodo, limite: 500 });
    const resumo = r.resumo || [];
    _ultimosMotivosItens = r.itens || [];
    const rotPer = periodo === "dia" ? `Último dia (${r.ultima_data})` : `Mês atual até ${r.ultima_data}`;
    if (info) {
      info.textContent = `${rotPer} • Total analisado: ${Number(r.total_saidas || 0).toLocaleString("pt-BR")} saída(s)`;
    }
    // Atualiza Gráfico de Pizza
    if (charts.motivosSaida) charts.motivosSaida.destroy();
    charts.motivosSaida = new Chart(document.getElementById("chartMotivosSaida"), {
      type: "pie",
      data: {
        labels: resumo.length ? resumo.map((x) => `${x.motivo} (${x.qtd})`) : ["Sem saídas"],
        datasets: [
          {
            data: resumo.length ? resumo.map((x) => x.qtd) : [1],
            backgroundColor: resumo.length ? resumo.map((x) => x.cor) : ["#2A303C"],
            borderColor: "#13161C",
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: "bottom",
            labels: { color: "#F3F5F8", padding: 10, font: { size: 11 } },
          },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const item = resumo[ctx.dataIndex];
                return item
                  ? ` ${item.motivo}: ${item.qtd.toLocaleString("pt-BR")} (${item.pct}%)`
                  : "";
              },
            },
          },
        },
        onClick: (_, elements) => {
          if (elements && elements.length && resumo[elements[0].index]) {
            filtrarSaidasPorMotivo(resumo[elements[0].index].motivo);
          }
        },
      },
    });
    // Atualiza tabela resumo (clicável para filtrar na tabela inferior)
    tbodyRes.innerHTML =
      resumo
        .map(
          (x) => `<tr style="cursor:pointer;" onclick="filtrarSaidasPorMotivo('${esc(x.motivo)}')" title="Clique para ver os contratos deste motivo abaixo">
            <td><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${esc(x.cor)};margin-right:8px;"></span><strong>${esc(x.motivo)}</strong></td>
            <td><strong>${Number(x.qtd).toLocaleString("pt-BR")}</strong></td>
            <td><span class="pill pill-muted">${x.pct}%</span></td>
          </tr>`
        )
        .join("") ||
      `<tr><td colspan="3" class="empty-cell">Nenhuma saída encontrada neste período.</td></tr>`;
    filtrarSaidasPorMotivo("TODOS");
    mostrarToast(`🍕 Análise concluída: ${Number(r.total_saidas || 0).toLocaleString("pt-BR")} saída(s) classificadas!`);
  } catch (e) {
    if (info) info.textContent = "❌ Erro ao analisar saídas: " + e.message;
    tbodyRes.innerHTML = `<tr><td colspan="3" class="empty-cell" style="color:#FF4D6D;">Erro: ${esc(e.message)}</td></tr>`;
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "🔄 Analisar";
    }
  }
}

function filtrarSaidasPorMotivo(motivo) {
  const tbody = document.getElementById("tbody-consulta-carga");
  const lbl = document.getElementById("lbl-status-carga-busca");
  const lista =
    motivo === "TODOS"
      ? _ultimosMotivosItens
      : _ultimosMotivosItens.filter((x) => x.motivo === motivo);
  lbl.textContent =
    motivo === "TODOS"
      ? `Saídas classificadas por motivo • Exibindo ${lista.length} contrato(s) (clique no gráfico ou resumo para filtrar)`
      : `Filtro por motivo: "${motivo}" • Exibindo ${lista.length} contrato(s)`;
    tbody.innerHTML =
    lista
      .map(
        (i) => `<tr>
          <td><strong><code>${esc(i.contrato)}</code></strong><div class="sub-cell">${esc(i.cliente || "--")}</div></td>
          <td><span class="pill ${
            i.motivo === "Quitação Total" || i.motivo === "Pagamento / Honorários"
              ? "pill-ok"
              : i.motivo === "Devolução / Remanejamento C6"
              ? "pill-bad"
              : "pill-warn"
          }">${esc(i.motivo)}</span><div class="sub-cell">${esc(i.detalhe || "--")}</div></td>
          <td><strong>${esc(i.aging || "--")}</strong></td>
          <td>Última: ${esc(i.ultima_carga)}</td>
          <td><strong style="color:#FF4D6D;">${esc(i.data_saida || "--")}</strong></td>
          <td><button class="btn btn-sm" onclick="copiar('${esc(i.contrato)}').then(() => mostrarToast('📋 Contrato copiado!'))">📋 Copiar</button></td>
        </tr>`
      )
      .join("") ||
    `<tr><td colspan="6" class="empty-cell">Nenhum contrato encontrado para este motivo na amostra.</td></tr>`;
}

function baixarMotivosSaidaCSV() {
  const periodo = document.getElementById("sel-periodo-motivos")?.value || "mes";
  const tipo = periodo === "dia" ? "motivos_dia" : "motivos_mes";
  mostrarToast("📥 Gerando CSV completo de saídas com motivo...");
  window.location.href = `${API}/api/carga/exportar?tipo=${encodeURIComponent(tipo)}`;
}

function renderizarFaixasCargaSalvas(r) {
  if (!r || !Array.isArray(r.faixas) || !r.faixas.length) return;
  const faixas = r.faixas;
  const info = document.getElementById("lbl-faixas-carga-info");
  const tbody = document.getElementById("tbody-faixas-carga");
  const rotPer =
    r.periodo === "dia"
      ? `Último dia (${r.ultima_data})`
      : `Mês atual até ${r.ultima_data}`;

  if (info) {
    info.textContent = `${rotPer} • Entraram: ${Number(r.total_entradas || 0).toLocaleString("pt-BR")} | Saíram: ${Number(r.total_saidas || 0).toLocaleString("pt-BR")}`;
  }

  const cv = document.getElementById("chartFaixasCarga");
  if (cv) {
    if (charts.faixasCarga) charts.faixasCarga.destroy();
    charts.faixasCarga = new Chart(cv, {
      type: "bar",
      data: {
        labels: faixas.map((x) => x.faixa),
        datasets: [
          {
            label: "Entraram",
            data: faixas.map((x) => Number(x.entradas || 0)),
            backgroundColor: "#00E676",
            borderRadius: 6,
          },
          {
            label: "Saíram",
            data: faixas.map((x) => Number(x.saidas || 0)),
            backgroundColor: "#FF4D6D",
            borderRadius: 6,
          },
        ],
      },
      options: optBar,
    });
  }

  if (tbody) {
    tbody.innerHTML = faixas
      .map((x) => {
        const saldo = Number(x.saldo || 0);
        const corSaldo = saldo >= 0 ? "pill-ok" : "pill-bad";
        const sinal = saldo > 0 ? "+" : "";
        return `<tr>
          <td><strong>${esc(x.faixa)}</strong></td>
          <td style="color:#00E676;font-weight:700;">${Number(x.entradas || 0).toLocaleString("pt-BR")}</td>
          <td style="color:#FF4D6D;font-weight:700;">${Number(x.saidas || 0).toLocaleString("pt-BR")}</td>
          <td><span class="pill ${corSaldo}">${sinal}${saldo.toLocaleString("pt-BR")}</span></td>
        </tr>`;
      })
      .join("");
  }
}

if (cg.faixas_movimentacao) {
  renderizarFaixasCargaSalvas(cg.faixas_movimentacao);
}

async function carregarFaixasCarga() {
  const periodo = document.getElementById("sel-periodo-faixas")?.value || "mes";
  const btn = document.getElementById("btn-atualizar-faixas");
  const info = document.getElementById("lbl-faixas-carga-info");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "⏳ Calculando...";
  }
  if (info) info.textContent = "⏳ Agrupando entradas e saídas por AGING_ENTRADA no MySQL...";
  try {
    const r = await postAPI("/api/carga/faixas-movimentacao", { periodo });
    renderizarFaixasCargaSalvas(r);
    mostrarToast("📊 Gráfico por Faixa de Entrada atualizado!");
  } catch (e) {
    if (info) info.textContent = "❌ Erro ao carregar faixas: " + e.message;
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "🔄 Atualizar Faixas";
    }
  }
}


// =========================================================================
// 3. OPERADORES ABS, VIRADA DE MÊS, DESLIGAMENTO & RELATÓRIOS 4K
// =========================================================================
const op = DATA.operadores_c6 || DADOS_DEMO.operadores_c6;
const setores = op.setores || [];
const cadastro = op.cadastro || [];
const logs = op.log_movimentacoes || [];
const mapaEntrada = {};
const mapaFaixa = {};
const mapaCadastro = {};
const mapaSupLocal = {};

setores.forEach((s) => {
  mapaSupLocal[s.nome] = s.supervisor || "--";
});
cadastro.forEach((item) => {
  const k = (item.login || "").trim().toLowerCase();
  mapaEntrada[k] = item.data_entrada || "";
  mapaFaixa[k] = item.faixa || "Faixa Curta";
  mapaCadastro[k] = item;
});

const parseDataBR = (d) => {
  const p = String(d || "").split("/");
  return p.length === 3 ? new Date(+p[2], +p[1] - 1, +p[0]).getTime() : 0;
};
const extrairMesAno = (d) => {
  const p = String(d || "").split("/");
  return p.length === 3 ? `${p[1].padStart(2, "0")}/${p[2]}` : "";
};
const parseMesAno = (mmYyyy) => {
  const p = String(mmYyyy || "").split("/");
  return p.length === 2 ? new Date(+p[1], +p[0] - 1, 1).getTime() : 0;
};

const histListas = Object.assign({}, op.historico_listas || {});
const histFaltas = op.historico_faltas || {};
const histAtest = op.historico_atestados || {};

Object.keys(histFaltas).forEach((dt) => {
  if (histListas[dt] && histListas[dt].length) return;
  const faltSet = new Set(
    (histFaltas[dt] || []).map((x) => String(x).trim().toLowerCase())
  );
  const atestSet = new Set(
    (histAtest[dt] || []).map((x) => String(x).trim().toLowerCase())
  );
  histListas[dt] = cadastro
    .filter((cItem) => cItem.ativo !== false)
    .map((cItem) => {
      const k = (cItem.login || "").trim().toLowerCase();
      const st = faltSet.has(k)
        ? "FALTOU"
        : atestSet.has(k)
        ? "ATESTADO"
        : "PRESENTE";
      return {
        login: cItem.login,
        nome: cItem.nome,
        setor: cItem.setor || "Sem Setor",
        supervisor: mapaSupLocal[cItem.setor] || "--",
        status: st,
        cadastrado: true,
      };
    });
});

if (op.data_ref && !histListas[op.data_ref] && (op.lista || []).length) {
  histListas[op.data_ref] = op.lista;
}

// Remove desligados de todo o módulo ABS (tabela do dia, gráfico, ranking e PNGs 4K)
const ehAtivoABS = (login) => {
  const cad = mapaCadastro[(login || "").trim().toLowerCase()];
  return !cad || cad.ativo !== false;
};
Object.keys(histListas).forEach((dt) => {
  histListas[dt] = (histListas[dt] || []).filter((x) => ehAtivoABS(x.login));
});
if (Array.isArray(op.lista)) {
  op.lista = op.lista.filter((x) => ehAtivoABS(x.login));
}


document.getElementById("lbl-qtd-setores").textContent = `${setores.length} setor(es)`;
document.getElementById("tbody-setores").innerHTML =
  setores
    .map(
      (s) => `<tr>
        <td><strong>${esc(s.nome)}</strong></td>
        <td>${esc(s.supervisor)}</td>
        <td><span class="pill pill-c6">${esc(normalizarGerenteInfo(s.gerente).nome)}</span></td>
        <td style="white-space:nowrap;">
          <button class="btn btn-sm" onclick="editarSetor('${esc(s.nome)}','${esc(s.supervisor)}','${esc(s.gerente || "")}')" title="Editar setor/supervisor/gerente">✏️</button>
          <button class="btn btn-danger" onclick="excluirSetor('${esc(s.nome)}')" title="Excluir setor">✕</button>
        </td>
      </tr>`
    )
    .join("") ||
  `<tr><td colspan="4" class="empty-cell">Nenhum setor cadastrado.</td></tr>`;

function editarSetor(nome, supervisor, gerente = "") {
  document.getElementById("inp-setor-antigo").value = nome;
  document.getElementById("inp-setor-nome").value = nome;
  document.getElementById("inp-setor-sup").value =
    supervisor === "--" ? "" : supervisor;
  const inpGer = document.getElementById("inp-setor-gerente");
  if (inpGer) inpGer.value = gerente === "Sem Gerente" ? "" : gerente;
  document.getElementById("inp-setor-nome").focus();
}


const optsSetores =
  `<option value="Sem Setor">Sem Setor</option>` +
  setores
    .map(
      (s) =>
        `<option value="${esc(s.nome)}">${esc(s.nome)} (${esc(s.supervisor)})</option>`
    )
    .join("");

document.getElementById("sel-op-setor").innerHTML = optsSetores;
document.getElementById("filtro-setor-dia").innerHTML =
  `<option value="TODOS">Todos os setores</option>` + optsSetores;

const selDetSetor = document.getElementById("filtro-setor-detalhe-op");
if (selDetSetor) {
  selDetSetor.innerHTML = `<option value="TODOS">Todos os setores</option>` + optsSetores;
}

function renderCadastroOperadores() {
  const filtroAtivo = document.getElementById("filtro-cad-ativo")?.value || "ATIVOS";
  const buscaCad = (document.getElementById("busca-cad-op")?.value || "")
    .trim()
    .toLowerCase();

  const filtrados = cadastro.filter((o) => {
    const ehAtivo = o.ativo !== false;
    if (filtroAtivo === "ATIVOS" && !ehAtivo) return false;
    if (filtroAtivo === "DESLIGADOS" && ehAtivo) return false;
    if (
      buscaCad &&
      !`${o.nome} ${o.login} ${o.setor || ""}`.toLowerCase().includes(buscaCad)
    )
      return false;
    return true;
  });

  const ativosCount = cadastro.filter((o) => o.ativo !== false).length;
  const desligCount = cadastro.length - ativosCount;
  const lblCad = document.getElementById("lbl-qtd-cad-op");
  if (lblCad) {
    lblCad.textContent = `${ativosCount} ativo(s) • ${desligCount} desligado(s)`;
  }

  document.getElementById("tbody-cadastro-op").innerHTML =
    filtrados
      .map((o) => {
        const ehAtivo = o.ativo !== false;
        const badgeDesl = !ehAtivo
          ? `<div class="sub-cell"><span class="pill pill-muted">Desligado${
              o.data_desligamento ? " em " + esc(o.data_desligamento) : ""
            }</span></div>`
          : "";
        const btnStatus = ehAtivo
          ? `<button class="btn btn-sm btn-amber" onclick="inativarOperador('${esc(
              o.login
            )}','${esc(o.nome)}')" title="Desligar operador (preserva histórico passado)">🚫</button>`
          : `<button class="btn btn-sm btn-accent" onclick="reativarOperador('${esc(
              o.login
            )}')" title="Reativar operador">♻️</button>`;
        return `<tr class="${ehAtivo ? "" : "row-inativo"}">
          <td><code>${esc(o.login)}</code></td>
          <td><strong>${esc(o.nome)}</strong>${badgeDesl}</td>
          <td>
            <select style="padding:4px 7px;" onchange="moverSetorOperador('${esc(
              o.login
            )}','${esc(o.nome)}',this.value)" ${ehAtivo ? "" : "disabled"}>
              <option value="Sem Setor" ${
                o.setor === "Sem Setor" ? "selected" : ""
              }>Sem Setor</option>
              ${setores
                .map(
                  (s) =>
                    `<option value="${esc(s.nome)}" ${
                      o.setor === s.nome ? "selected" : ""
                    }>${esc(s.nome)}</option>`
                )
                .join("")}
            </select>
          </td>
          <td style="white-space:nowrap;">
            <button class="btn btn-sm" onclick="editarOperador('${esc(
              o.login
            )}','${esc(o.nome)}','${esc(o.setor || "Sem Setor")}','${esc(
              o.data_entrada || ""
            )}','${esc(o.faixa || "Faixa Curta")}')" title="Editar">✏️</button>
            ${btnStatus}
            <button class="btn btn-danger" onclick="excluirOperador('${esc(
              o.login
            )}')" title="Excluir definitivamente do cadastro e do dia atual">✕</button>
          </td>
        </tr>`;
      })
      .join("") ||
    `<tr><td colspan="4" class="empty-cell">Nenhum operador encontrado nesse filtro.</td></tr>`;

  if (typeof renderDetalhamentoOperadores === "function") {
    renderDetalhamentoOperadores();
  }
}

// =========================================================================
// DETALHAMENTO DO OPERADOR (ATIVOS & DESLIGADOS)
// =========================================================================
function renderDetalhamentoOperadores() {
  const busca = (document.getElementById("busca-detalhe-op")?.value || "")
    .trim()
    .toLowerCase();

  const fStatus =
    document.getElementById("filtro-status-detalhe-op")?.value || "TODOS";
  const fFaixa =
    document.getElementById("filtro-faixa-detalhe-op")?.value || "TODAS";
  const fSetor =
    document.getElementById("filtro-setor-detalhe-op")?.value || "TODOS";

  // Base completa de funcionários cadastrados
  const baseOps =
    cadastro && cadastro.length
      ? cadastro
      : (op.lista || []).map((x) => ({
          login: x.login,
          nome: x.nome,
          setor: x.setor,
          faixa: mapaFaixa[(x.login || "").trim().toLowerCase()] || "Faixa Curta",
          data_entrada:
            mapaEntrada[(x.login || "").trim().toLowerCase()] || "",
          ativo: true,
        }));

  const filtrados = baseOps.filter((o) => {
    const ehAtivo = o.ativo !== false;
    if (fStatus === "ATIVOS" && !ehAtivo) return false;
    if (fStatus === "DESLIGADOS" && ehAtivo) return false;

    const k = (o.login || "").trim().toLowerCase();
    const fx = o.faixa || mapaFaixa[k] || "Faixa Curta";
    if (fFaixa !== "TODAS" && fx !== fFaixa) return false;

    const setorOp = o.setor || "Sem Setor";
    if (fSetor !== "TODOS" && setorOp !== fSetor) return false;

    if (busca) {
      const sup = mapaSupLocal[setorOp] || o.supervisor || "--";
      const texto = `${o.nome} ${o.login} ${setorOp} ${sup} ${fx}`.toLowerCase();
      if (!texto.includes(busca)) return false;
    }
    return true;
  });

  // Ordenação: Ativos primeiro, depois ordem alfabética por nome
  filtrados.sort((a, b) => {
    const ativoA = a.ativo !== false ? 0 : 1;
    const ativoB = b.ativo !== false ? 0 : 1;
    if (ativoA !== ativoB) return ativoA - ativoB;
    return (a.nome || "").localeCompare(b.nome || "");
  });

  const ativosQtd = baseOps.filter((x) => x.ativo !== false).length;
  const desligQtd = baseOps.length - ativosQtd;
  const lbl = document.getElementById("lbl-qtd-detalhe-op");
  if (lbl) {
    lbl.textContent = `${filtrados.length} exibido(s) • ${ativosQtd} ativo(s) • ${desligQtd} desligado(s)`;
  }

  const tbody = document.getElementById("tbody-detalhamento-op");
  if (!tbody) return;

  tbody.innerHTML =
    filtrados
      .map((o) => {
        const ehAtivo = o.ativo !== false;
        const k = (o.login || "").trim().toLowerCase();
        const setorOp = o.setor || "Sem Setor";
        const supOp = mapaSupLocal[setorOp] || o.supervisor || "--";
        const fx = o.faixa || mapaFaixa[k] || "Faixa Curta";
        const dtAdmissao = o.data_entrada || mapaEntrada[k] || "--";
        const dtDemissao = o.data_desligamento || "--";

        const faixaPill =
          fx === "Faixa Curta"
            ? "pill-safra"
            : fx === "Faixa Longa"
            ? "pill-warn"
            : "pill-c6";

        let statusHtml = "";
        if (ehAtivo) {
          statusHtml = `<span class="pill pill-ok">ATIVO</span>`;
        } else {
          statusHtml = `
            <span class="pill pill-bad">DESLIGADO</span>
            <div class="sub-cell" style="color:#FF4D6D;font-weight:600;margin-top:2px;">
              Demissão: ${esc(dtDemissao)}
            </div>
          `;
        }

        const labelEquipe = ehAtivo
          ? `<strong>${esc(setorOp)}</strong>`
          : `<span style="color:var(--muted);font-size:11px;">Era:</span> <strong>${esc(setorOp)}</strong>`;

        const labelSup = ehAtivo
          ? `${esc(supOp)}`
          : `<span style="color:var(--muted);font-size:11px;">Era:</span> ${esc(supOp)}`;

        return `
          <tr class="${ehAtivo ? "" : "row-inativo"}">
            <td>
              <strong>${esc(o.nome)}</strong>
              <div class="sub-cell"><code>${esc(o.login)}</code></div>
            </td>
            <td>${labelEquipe}</td>
            <td>${labelSup}</td>
            <td><span class="pill ${faixaPill}">${esc(fx)}</span></td>
            <td><strong style="color:var(--text);">${esc(dtAdmissao)}</strong></td>
            <td>${statusHtml}</td>
            <td style="white-space:nowrap;">
              <button 
                class="btn btn-sm" 
                onclick="editarOperador('${esc(o.login)}','${esc(o.nome)}','${esc(setorOp)}','${esc(o.data_entrada || "")}','${esc(fx)}')" 
                title="Editar dados no formulário de cadastro">✏️</button>
            </td>
          </tr>
        `;
      })
      .join("") ||
    `<tr><td colspan="7" class="empty-cell">Nenhum operador encontrado com os critérios de busca.</td></tr>`;
}

renderCadastroOperadores();
renderDetalhamentoOperadores();

const mesesSet = new Set();
Object.keys(histListas).forEach((dt) => {
  const m = extrairMesAno(dt);
  if (m) mesesSet.add(m);
});
const mesesDisponiveis = Array.from(mesesSet).sort(
  (a, b) => parseMesAno(b) - parseMesAno(a)
);

const selMesAbs = document.getElementById("filtro-mes-abs");
if (selMesAbs) {
  selMesAbs.innerHTML =
    mesesDisponiveis
      .map((m) => `<option value="${esc(m)}">🗓️ Mês ${esc(m)}</option>`)
      .join("") + `<option value="TODOS">📚 Todos os meses</option>`;
  if (!mesesDisponiveis.length) {
    selMesAbs.innerHTML = `<option value="TODOS">Sem histórico</option>`;
  }
}

function obterDatasDoMesSelecionado() {
  const mesSel = document.getElementById("filtro-mes-abs")?.value || "TODOS";
  return Object.keys(histListas)
    .filter((dt) => mesSel === "TODOS" || extrairMesAno(dt) === mesSel)
    .sort((a, b) => parseDataBR(b) - parseDataBR(a));
}

function calcularRankingDoMes() {
  const datasMes = obterDatasDoMesSelecionado();
  const porOp = {};
  datasMes.forEach((dt) => {
    const listaDia = histListas[dt] || [];
    listaDia.forEach((item) => {
      if (item.status !== "FALTOU") return;
      const k = (item.login || "").trim().toLowerCase();
      if (!porOp[k]) {
        const cad = mapaCadastro[k];
        const setorAtual = cad ? cad.setor || "Sem Setor" : item.setor || "Sem Setor";
        porOp[k] = {
          login: cad ? cad.login : item.login,
          nome: cad ? cad.nome : item.nome,
          setor: setorAtual,
          supervisor: mapaSupLocal[setorAtual] || item.supervisor || "--",
          ativo: cad ? cad.ativo !== false : true,
          faltas: 0,
          datas: [],
        };
      }
      porOp[k].faltas++;
      porOp[k].datas.push(dt);
    });
  });
  return Object.values(porOp).sort(
    (a, b) => b.faltas - a.faltas || a.nome.localeCompare(b.nome)
  );
}

function atualizarKPIsDia(dataSel, listaDia) {
  const pres = listaDia.filter((x) => x.status === "PRESENTE").length;
  const falt = listaDia.filter((x) => x.status === "FALTOU").length;
  const atest = listaDia.filter((x) => x.status === "ATESTADO").length;
  const tot = pres + falt + atest;
  document.getElementById("kpi-op-pres").textContent = pres;
  document.getElementById("kpi-op-falt").textContent = falt;
  document.getElementById("kpi-op-atest").textContent = atest
    ? `🩺 ${atest} com atestado`
    : "Ausentes no relatório";
  document.getElementById("kpi-op-tot").textContent = tot;
  document.getElementById("kpi-op-data").textContent = "Ref.: " + (dataSel || "--");
  document.getElementById("kpi-op-pct").textContent =
    (tot ? ((pres / tot) * 100).toFixed(1) : "0.0") + "%";
}

function renderOperadoresDia() {
  const dataSel = document.getElementById("filtro-data-dia").value;
  const listaDiaBase =
    histListas[dataSel] && histListas[dataSel].length
      ? histListas[dataSel]
      : op.lista || [];
  atualizarKPIsDia(dataSel || op.data_ref, listaDiaBase);
  const fSetor = document.getElementById("filtro-setor-dia").value;
  const fStatus = document.getElementById("filtro-status-dia").value;
  const fFaixa = document.getElementById("filtro-faixa-dia").value;
  const termo = (document.getElementById("busca-op-dia").value || "")
    .trim()
    .toLowerCase();
  const lista = listaDiaBase.filter((o) => {
    const fx = mapaFaixa[(o.login || "").trim().toLowerCase()] || "Não definida";
    return (
      (fSetor === "TODOS" || (o.setor || "Sem Setor") === fSetor) &&
      (fStatus === "TODOS" || o.status === fStatus) &&
      (fFaixa === "TODAS" || fx === fFaixa) &&
      (!termo ||
        `${o.nome} ${o.login} ${o.setor || ""}`.toLowerCase().includes(termo))
    );
  });
  document.getElementById("tbody-operadores").innerHTML =
    lista
      .map((o) => {
        const k = (o.login || "").trim().toLowerCase();
        const dtEnt = mapaEntrada[k] || "";
        const fx = mapaFaixa[k] || "Não definida";
        const pillCls =
          o.status === "PRESENTE"
            ? "pill-ok"
            : o.status === "ATESTADO"
            ? "pill-warn"
            : "pill-bad";
        const btnAtest =
          o.status === "FALTOU"
            ? `<button class="btn btn-sm btn-amber" style="margin-left:4px;" onclick="alternarAtestado('${esc(
                o.login
              )}', true)" title="Marcar atestado médico neste dia">🩺</button>`
            : o.status === "ATESTADO"
            ? `<button class="btn btn-sm" style="margin-left:4px;" onclick="alternarAtestado('${esc(
                o.login
              )}', false)" title="Remover atestado">↩️</button>`
            : "";
        return `<tr>
          <td><strong>${esc(o.nome)}</strong><div class="sub-cell">${esc(
          o.login || ""
        )}</div></td>
          <td>${esc(o.setor || "Sem Setor")}<div class="sub-cell">Sup: ${esc(
          o.supervisor || "--"
        )}</div></td>
          <td><span class="pill ${
            fx === "Faixa Curta"
              ? "pill-safra"
              : fx === "Faixa Longa"
              ? "pill-warn"
              : "pill-c6"
          }">${esc(fx)}</span></td>
          <td style="white-space:nowrap;">
            <span class="pill ${pillCls}">${esc(o.status)}</span>${btnAtest}
            <button class="btn btn-sm" style="margin-left:4px;" onclick="editarOperador('${esc(
              o.login
            )}','${esc(o.nome)}','${esc(o.setor || "Sem Setor")}','${esc(
          dtEnt
        )}','${esc(fx === "Não definida" ? "Faixa Curta" : fx)}')" title="Editar operador">✏️</button>
          </td>
        </tr>`;
      })
      .join("") ||
    `<tr><td colspan="4" class="empty-cell">Nenhum operador encontrado.</td></tr>`;
}


function atualizarPorMes() {
  const mesSel = document.getElementById("filtro-mes-abs")?.value || "TODOS";
  const datasDoMes = obterDatasDoMesSelecionado();
  const selDataDia = document.getElementById("filtro-data-dia");
  selDataDia.innerHTML = datasDoMes.length
    ? datasDoMes
        .map((d) => `<option value="${esc(d)}">📅 ${esc(d)}</option>`)
        .join("")
    : `<option value="">Sem datas</option>`;

  const datasAsc = [...datasDoMes].reverse();
  const labelsGraf = datasAsc.map((d) => d.slice(0, 5));
  const dadosPres = datasAsc.map(
    (d) => (histListas[d] || []).filter((x) => x.status === "PRESENTE").length
  );
  const dadosFalt = datasAsc.map(
    (d) => (histListas[d] || []).filter((x) => x.status === "FALTOU").length
  );
  if (charts.op) charts.op.destroy();
  charts.op = new Chart(document.getElementById("chartOperadores"), {
    type: "bar",
    data: {
      labels: labelsGraf,
      datasets: [
        {
          label: "Presentes (C6)",
          data: dadosPres,
          backgroundColor: "#00E676",
          borderRadius: 6,
          maxBarThickness: 36,
        },
        {
          label: "Faltaram (C6)",
          data: dadosFalt,
          backgroundColor: "#FF4D6D",
          borderRadius: 6,
          maxBarThickness: 36,
        },
      ],
    },
    options: optBar,
  });

  const rankingMes = calcularRankingDoMes();
  document.getElementById("lbl-qtd-rank").textContent = `${
    rankingMes.length
  } operador(es) • ${mesSel === "TODOS" ? "Todos os meses" : "Mês " + mesSel}`;
  document.getElementById("tbody-ranking-faltas").innerHTML =
    rankingMes
      .map(
        (r, i) => `<tr>
          <td><strong>${i + 1}º</strong></td>
          <td><strong>${esc(r.nome)}</strong><div class="sub-cell">${esc(
          r.login
        )}${r.ativo === false ? " • Desligado" : ""}</div></td>
          <td>${esc(r.setor)}<div class="sub-cell">Sup: ${esc(
          r.supervisor
        )}</div></td>
          <td><span class="pill pill-bad">${r.faltas} falta(s)</span></td>
        </tr>`
      )
      .join("") ||
    `<tr><td colspan="4" class="empty-cell">Nenhuma falta registrada neste período.</td></tr>`;

  renderOperadoresDia();
}

atualizarPorMes();

document.getElementById("lbl-qtd-log").textContent = `${logs.length} registro(s)`;
document.getElementById("tbody-log-mov").innerHTML =
  logs
    .map(
      (l) => `<tr>
        <td>${esc(l.data)}</td>
        <td><strong>${esc(l.nome)}</strong><div class="sub-cell">${esc(
        l.login
      )}</div></td>
        <td><span class="pill pill-warn">${esc(l.de)}</span></td>
        <td><span class="pill ${
          String(l.para || "").includes("REMOVIDO") ||
          String(l.para || "").includes("DESLIGADO")
            ? "pill-bad"
            : "pill-ok"
        }">${esc(l.para)}</span></td>
      </tr>`
    )
    .join("") ||
  `<tr><td colspan="4" class="empty-cell">Nenhuma movimentação registrada.</td></tr>`;

function editarOperador(login, nome, setor, dataEntrada, faixa) {
  document.getElementById("inp-op-login").value = login;
  document.getElementById("inp-op-nome").value = nome || "";
  document.getElementById("inp-op-entrada").value = dataEntrada || "";
  const sel = document.getElementById("sel-op-setor");
  if ([...sel.options].some((o) => o.value === setor)) sel.value = setor;
  const selF = document.getElementById("sel-op-faixa");
  if (selF && [...selF.options].some((o) => o.value === faixa)) selF.value = faixa;
  document
    .getElementById("inp-op-nome")
    .scrollIntoView({ behavior: "smooth", block: "center" });
  document.getElementById("inp-op-nome").focus();
}

function gerarRelatorioPNG(copiarClipboard = false) {
  try {
    const dataSel =
      document.getElementById("filtro-data-dia")?.value || op.data_ref || "Hoje";
    const lista =
      histListas[dataSel] && histListas[dataSel].length
        ? histListas[dataSel]
        : op.lista || [];
    const ausentes = lista.filter((x) => x.status === "FALTOU");
    const atestadosLista = lista.filter((x) => x.status === "ATESTADO");
    const presentesLista = lista.filter((x) => x.status === "PRESENTE");
    const rankTop = calcularRankingDoMes().slice(0, 8);

    const presentes = presentesLista.length;
    const faltaram = ausentes.length;
    const atestados = atestadosLista.length;
    const total = presentes + faltaram + atestados;
    const pct = total ? ((presentes / total) * 100).toFixed(1) : "0.0";

    const porSetor = {};
    lista.forEach((x) => {
      const s = x.setor || "Sem Setor";
      if (!porSetor[s])
        porSetor[s] = { sup: x.supervisor || "--", pres: 0, falt: 0, atest: 0 };
      if (x.status === "PRESENTE") porSetor[s].pres++;
      else if (x.status === "ATESTADO") porSetor[s].atest++;
      else porSetor[s].falt++;
    });
    const setoresArr = Object.entries(porSetor).sort(
      (a, b) => b[1].falt - a[1].falt
    );

    const W = 760;
    const linhasPres = Math.ceil(presentesLista.length / 3);
    const altSetores = Math.max(1, setoresArr.length) * 32 + 44;
    const altAusentes = Math.max(1, ausentes.length) * 26 + 44;
    const altAtest = atestadosLista.length ? atestadosLista.length * 26 + 44 : 0;
    const altPresentes = Math.max(1, linhasPres) * 24 + 44;
    const altRanking = Math.max(1, rankTop.length) * 26 + 44;
    const H =
      215 +
      altSetores +
      altAusentes +
      altAtest +
      altPresentes +
      altRanking +
      45;

    const SCALE = Math.min(3840 / W, 16000 / H);
    const cv = document.createElement("canvas");
    cv.width = Math.round(W * SCALE);
    cv.height = Math.round(H * SCALE);
    const ctx = cv.getContext("2d");
    ctx.scale(SCALE, SCALE);

    const cortar = (t, m) => {
      const s = String(t || "");
      return s.length > m ? s.slice(0, m - 1) + "…" : s;
    };

    ctx.fillStyle = "#0B0D10";
    ctx.fillRect(0, 0, W, H);
    const grad = ctx.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, "#00E676");
    grad.addColorStop(0.5, "#00D4FF");
    grad.addColorStop(1, "#A855F7");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, 6);

    ctx.fillStyle = "#00E676";
    ctx.font = "bold 12px Segoe UI";
    ctx.fillText("SPECTRE OS • RELATÓRIO DIÁRIO DE ABS (C6 BANK)", 28, 36);
    ctx.fillStyle = "#F3F5F8";
    ctx.font = "bold 24px Segoe UI";
    ctx.fillText(`Presença & ABS — ${dataSel}`, 28, 68);

    [
      { lbl: "PRESENTES", val: String(presentes), cor: "#00E676" },
      { lbl: "FALTARAM", val: String(faltaram), cor: "#FF4D6D" },
      { lbl: "ATESTADOS", val: String(atestados), cor: "#FFB020" },
      { lbl: "PRESENÇA", val: pct + "%", cor: "#00D4FF" },
    ].forEach((k, i) => {
      const x = 28 + i * 179;
      const y = 88;
      ctx.fillStyle = "#13161C";
      ctx.fillRect(x, y, 168, 76);
      ctx.fillStyle = k.cor;
      ctx.fillRect(x, y, 168, 4);
      ctx.fillStyle = "#8A94A6";
      ctx.font = "bold 11px Segoe UI";
      ctx.fillText(k.lbl, x + 12, y + 25);
      ctx.fillStyle = "#F3F5F8";
      ctx.font = "bold 28px Segoe UI";
      ctx.fillText(k.val, x + 12, y + 60);
    });

    let y = 195;
    ctx.fillStyle = "#00D4FF";
    ctx.font = "bold 14px Segoe UI";
    ctx.fillText("🏢 RESUMO POR OPERAÇÃO / SUPERVISOR", 28, y);
    y += 14;
    setoresArr.forEach(([nome, info]) => {
      ctx.fillStyle = "#13161C";
      ctx.fillRect(28, y, W - 56, 26);
      const totS = info.pres + info.falt + info.atest;
      const pctS = totS ? ((info.pres / totS) * 100).toFixed(0) : "0";
      ctx.fillStyle = "#F3F5F8";
      ctx.font = "bold 12px Segoe UI";
      ctx.fillText(cortar(`${nome} (${info.sup})`, 36), 38, y + 17);
      ctx.fillStyle = "#00E676";
      ctx.fillText(`Pres: ${info.pres}`, 380, y + 17);
      ctx.fillStyle = "#FF4D6D";
      ctx.fillText(`Falt: ${info.falt}`, 475, y + 17);
      ctx.fillStyle = "#FFB020";
      ctx.fillText(`Atest: ${info.atest}`, 565, y + 17);
      ctx.fillStyle = "#00D4FF";
      ctx.fillText(`${pctS}%`, 675, y + 17);
      y += 32;
    });

    y += 18;
    ctx.fillStyle = "#FF4D6D";
    ctx.font = "bold 14px Segoe UI";
    ctx.fillText(`🚨 FALTARAM NO DIA (${ausentes.length})`, 28, y);
    y += 14;
    if (!ausentes.length) {
      ctx.fillStyle = "#00E676";
      ctx.font = "bold 13px Segoe UI";
      ctx.fillText("🎉 Nenhuma falta injustificada hoje!", 38, y + 16);
      y += 26;
    } else {
      ausentes.forEach((a) => {
        const fxA = mapaFaixa[(a.login || "").trim().toLowerCase()] || "";
        ctx.fillStyle = "#1C1419";
        ctx.fillRect(28, y, W - 56, 22);
        ctx.fillStyle = "#FF4D6D";
        ctx.fillRect(28, y, 3, 22);
        ctx.fillStyle = "#F3F5F8";
        ctx.font = "bold 12px Segoe UI";
        ctx.fillText(cortar(a.nome, 30), 38, y + 15);
        ctx.fillStyle = "#A0AAB8";
        ctx.font = "11px Segoe UI";
        ctx.fillText(
          cortar(
            `${a.setor || "Sem Setor"}${fxA ? " • " + fxA : ""} • Sup: ${
              a.supervisor || "--"
            }`,
            48
          ),
          330,
          y + 15
        );
        y += 26;
      });
    }

    if (atestadosLista.length) {
      y += 18;
      ctx.fillStyle = "#FFB020";
      ctx.font = "bold 14px Segoe UI";
      ctx.fillText(`🩺 ATESTADO MÉDICO (${atestadosLista.length})`, 28, y);
      y += 14;
      atestadosLista.forEach((a) => {
        ctx.fillStyle = "#211C12";
        ctx.fillRect(28, y, W - 56, 22);
        ctx.fillStyle = "#FFB020";
        ctx.fillRect(28, y, 3, 22);
        ctx.fillStyle = "#F3F5F8";
        ctx.font = "bold 12px Segoe UI";
        ctx.fillText(cortar(a.nome, 30), 38, y + 15);
        ctx.fillStyle = "#A0AAB8";
        ctx.font = "11px Segoe UI";
        ctx.fillText(
          cortar(`${a.setor || "Sem Setor"} • Sup: ${a.supervisor || "--"}`, 48),
          330,
          y + 15
        );
        y += 26;
      });
    }

    y += 18;
    ctx.fillStyle = "#00E676";
    ctx.font = "bold 14px Segoe UI";
    ctx.fillText(`✅ VIERAM NO DIA (${presentesLista.length})`, 28, y);
    y += 14;
    if (!presentesLista.length) {
      ctx.fillStyle = "#8A94A6";
      ctx.font = "12px Segoe UI";
      ctx.fillText("Nenhum operador presente registrado.", 38, y + 16);
      y += 24;
    } else {
      const colW = (W - 56 - 16) / 3;
      for (let i = 0; i < presentesLista.length; i += 3) {
        [presentesLista[i], presentesLista[i + 1], presentesLista[i + 2]].forEach(
          (p, col) => {
            if (!p) return;
            const x = 28 + col * (colW + 8);
            ctx.fillStyle = "#121A17";
            ctx.fillRect(x, y, colW, 20);
            ctx.fillStyle = "#00E676";
            ctx.fillRect(x, y, 3, 20);
            ctx.fillStyle = "#F3F5F8";
            ctx.font = "bold 11px Segoe UI";
            ctx.fillText(cortar(p.nome, 24), x + 9, y + 14);
          }
        );
        y += 24;
      }
    }

    y += 18;
    ctx.fillStyle = "#FFB020";
    ctx.font = "bold 14px Segoe UI";
    ctx.fillText(`🏆 RANKING — QUEM MAIS FALTOU (TOP ${rankTop.length})`, 28, y);
    y += 14;
    if (!rankTop.length) {
      ctx.fillStyle = "#8A94A6";
      ctx.font = "12px Segoe UI";
      ctx.fillText("Nenhuma falta acumulada no mês.", 38, y + 16);
      y += 26;
    } else {
      rankTop.forEach((r, idx) => {
        ctx.fillStyle = "#161922";
        ctx.fillRect(28, y, W - 56, 22);
        ctx.fillStyle = idx < 3 ? "#FFB020" : "#8A94A6";
        ctx.font = "bold 12px Segoe UI";
        ctx.fillText(`${idx + 1}º`, 38, y + 15);
        ctx.fillStyle = "#F3F5F8";
        ctx.fillText(cortar(r.nome, 28), 68, y + 15);
        ctx.fillStyle = "#8A94A6";
        ctx.font = "11px Segoe UI";
        ctx.fillText(
          cortar(`${r.setor || "Sem Setor"} (${r.supervisor || "--"})`, 36),
          330,
          y + 15
        );
        ctx.fillStyle = "#FF4D6D";
        ctx.font = "bold 12px Segoe UI";
        ctx.fillText(`${r.faltas} falta(s)`, 645, y + 15);
        y += 26;
      });
    }

    ctx.fillStyle = "#8A94A6";
    ctx.font = "11px Segoe UI";
    ctx.fillText(
      `Gerado em 4K pelo Spectre OS em ${new Date().toLocaleString("pt-BR")}`,
      28,
      H - 16
    );

    exportarCanvasPNG(
      cv,
      `RELATORIO_ABS_C6_${dataSel.replace(/\//g, "-")}_4K.png`,
      copiarClipboard
    );
  } catch (e) {
    alert("Erro ao gerar relatório PNG: " + e.message);
  }
}

function gerarRelatorioCompletoPNG(copiarClipboard = false) {
  try {
    const mesSel = document.getElementById("filtro-mes-abs")?.value || "TODOS";
    const datasOrd = obterDatasDoMesSelecionado().reverse();
    if (!datasOrd.length) {
      return alert("Importe pelo menos 1 planilha de ABS para gerar o Detalhamento Completo.");
    }

    const resumoOp = {};
    let totPres = 0,
      totFalt = 0,
      totAtest = 0;

    datasOrd.forEach((dt) => {
      (histListas[dt] || []).forEach((item) => {
        const k = (item.login || item.nome || "").trim().toLowerCase();
        if (!resumoOp[k]) {
          resumoOp[k] = {
            nome: item.nome,
            setor: item.setor || "Sem Setor",
            porDia: {},
            veio: 0,
            faltou: 0,
            atestado: 0,
          };
        }
        resumoOp[k].porDia[dt] = item.status;
        if (item.status === "PRESENTE") {
          resumoOp[k].veio++;
          totPres++;
        } else if (item.status === "ATESTADO") {
          resumoOp[k].atestado++;
          totAtest++;
        } else {
          resumoOp[k].faltou++;
          totFalt++;
        }
      });
    });

    const opsArr = Object.values(resumoOp).sort(
      (a, b) =>
        b.faltou - a.faltou ||
        a.setor.localeCompare(b.setor) ||
        a.nome.localeCompare(b.nome)
    );
    const rankTop = calcularRankingDoMes().slice(0, 15);

    const colNomeW = 370;
    const colDiaW = datasOrd.length > 22 ? 44 : datasOrd.length > 14 ? 52 : 60;
    const colTotW = 110;
    const leftW = Math.max(920, colNomeW + datasOrd.length * colDiaW + colTotW);
    const rightW = 480;
    const pad = 36;
    const W = pad + leftW + 28 + rightW + pad;

    const rowH = 34;
    const altTabela = 42 + opsArr.length * rowH;
    const altDireita = 220 + Math.max(1, rankTop.length) * 36 + 60;
    const H = 124 + Math.max(altTabela, altDireita) + 52;

    const SCALE = Math.max(
      2,
      Math.min(3.2, 4200 / W, Math.sqrt(45000000 / (W * H)))
    );
    const cv = document.createElement("canvas");
    cv.width = Math.round(W * SCALE);
    cv.height = Math.round(H * SCALE);
    const ctx = cv.getContext("2d");
    ctx.scale(SCALE, SCALE);
    ctx.textBaseline = "alphabetic";

    const cortar = (t, m) => {
      const s = String(t || "");
      return s.length > m ? s.slice(0, m - 1) + "…" : s;
    };

    ctx.fillStyle = "#0B0D10";
    ctx.fillRect(0, 0, W, H);
    const grad = ctx.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, "#00E676");
    grad.addColorStop(0.5, "#00D4FF");
    grad.addColorStop(1, "#A855F7");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, 8);

    ctx.fillStyle = "#00E676";
    ctx.font = "bold 15px Segoe UI";
    ctx.fillText(
      "SPECTRE OS • DETALHAMENTO COMPLETO DE FREQUÊNCIA (C6 BANK)",
      pad,
      40
    );
    ctx.fillStyle = "#F3F5F8";
    ctx.font = "bold 28px Segoe UI";
    const periodoTxt =
      datasOrd.length > 1
        ? `${datasOrd[0]} a ${datasOrd[datasOrd.length - 1]}`
        : datasOrd[0];
    ctx.fillText(
      `Matriz de Presença — ${periodoTxt} (${datasOrd.length} dia(s))`,
      pad,
      78
    );

    const legX = W - pad - 410;
    ctx.font = "bold 14px Segoe UI";
    ctx.fillStyle = "#00E676";
    ctx.fillText("■ ✓ Presente", legX, 74);
    ctx.fillStyle = "#FF4D6D";
    ctx.fillText("■ ✕ Faltou", legX + 135, 74);
    ctx.fillStyle = "#FFB020";
    ctx.fillText("■ A Atestado", legX + 255, 74);

    const topY = 112;
    ctx.fillStyle = "#13161C";
    ctx.fillRect(pad, topY, leftW, altTabela);
    ctx.fillStyle = "#1A1E26";
    ctx.fillRect(pad, topY, leftW, 40);
    ctx.fillStyle = "#8A94A6";
    ctx.font = "bold 13px Segoe UI";
    ctx.fillText("OPERADOR / SETOR", pad + 14, topY + 25);

    datasOrd.forEach((dt, idx) => {
      const cx = pad + colNomeW + idx * colDiaW;
      ctx.fillStyle = "#00D4FF";
      ctx.textAlign = "center";
      ctx.fillText(dt.slice(0, 5), cx + colDiaW / 2, topY + 25);
    });
    const totX = pad + colNomeW + datasOrd.length * colDiaW;
    ctx.fillStyle = "#00E676";
    ctx.fillText("P", totX + 28, topY + 25);
    ctx.fillStyle = "#FF4D6D";
    ctx.fillText("F", totX + 80, topY + 25);
    ctx.textAlign = "left";

    opsArr.forEach((o, i) => {
      const ry = topY + 42 + i * rowH;
      ctx.fillStyle = i % 2 === 0 ? "#13161C" : "#181D26";
      ctx.fillRect(pad, ry, leftW, rowH);
      ctx.fillStyle = "#F3F5F8";
      ctx.font = "bold 14px Segoe UI";
      ctx.fillText(cortar(o.nome, 24), pad + 14, ry + 22);
      ctx.fillStyle = "#8A94A6";
      ctx.font = "12px Segoe UI";
      ctx.fillText(cortar(o.setor, 15), pad + 245, ry + 22);

      ctx.textAlign = "center";
      ctx.font = "bold 14px Segoe UI";
      datasOrd.forEach((dt, idx) => {
        const st = o.porDia[dt];
        const cx = pad + colNomeW + idx * colDiaW;
        const bx = cx + 4,
          bw = colDiaW - 8;
        if (st === "PRESENTE") {
          ctx.fillStyle = "#0E2F1E";
          ctx.fillRect(bx, ry + 5, bw, 24);
          ctx.fillStyle = "#00E676";
          ctx.fillText("✓", cx + colDiaW / 2, ry + 22);
        } else if (st === "FALTOU") {
          ctx.fillStyle = "#33141B";
          ctx.fillRect(bx, ry + 5, bw, 24);
          ctx.fillStyle = "#FF4D6D";
          ctx.fillText("✕", cx + colDiaW / 2, ry + 22);
        } else if (st === "ATESTADO") {
          ctx.fillStyle = "#33260D";
          ctx.fillRect(bx, ry + 5, bw, 24);
          ctx.fillStyle = "#FFB020";
          ctx.fillText("A", cx + colDiaW / 2, ry + 22);
        } else {
          ctx.fillStyle = "#4B5563";
          ctx.fillText("-", cx + colDiaW / 2, ry + 22);
        }
      });
      ctx.fillStyle = "#00E676";
      ctx.font = "bold 14px Segoe UI";
      ctx.fillText(String(o.veio), totX + 28, ry + 22);
      ctx.fillStyle = o.faltou > 0 ? "#FF4D6D" : "#8A94A6";
      ctx.fillText(String(o.faltou), totX + 80, ry + 22);
      ctx.textAlign = "left";
    });

    const rx = pad + leftW + 28;
    const totGeral = totPres + totFalt + totAtest;
    const pctGeral = totGeral ? ((totPres / totGeral) * 100).toFixed(1) : "0.0";

    const kpis = [
      { lbl: "PRESENÇAS", val: String(totPres), cor: "#00E676" },
      { lbl: "FALTAS", val: String(totFalt), cor: "#FF4D6D" },
      { lbl: "ATESTADOS", val: String(totAtest), cor: "#FFB020" },
      { lbl: "TAXA PRESENÇA", val: pctGeral + "%", cor: "#00D4FF" },
    ];
    kpis.forEach((k, idx) => {
      const kx = rx + (idx % 2) * 246;
      const ky = topY + Math.floor(idx / 2) * 96;
      ctx.fillStyle = "#13161C";
      ctx.fillRect(kx, ky, 234, 84);
      ctx.fillStyle = k.cor;
      ctx.fillRect(kx, ky, 234, 5);
      ctx.fillStyle = "#8A94A6";
      ctx.font = "bold 12px Segoe UI";
      ctx.fillText(k.lbl, kx + 14, ky + 28);
      ctx.fillStyle = "#F3F5F8";
      ctx.font = "bold 32px Segoe UI";
      ctx.fillText(k.val, kx + 14, ky + 68);
    });

    let ryRank = topY + 214;
    ctx.fillStyle = "#FFB020";
    ctx.font = "bold 16px Segoe UI";
    ctx.fillText(`🏆 RANKING — QUEM MAIS FALTOU (TOP ${rankTop.length})`, rx, ryRank);
    ryRank += 18;

    if (!rankTop.length) {
      ctx.fillStyle = "#8A94A6";
      ctx.font = "14px Segoe UI";
      ctx.fillText("Nenhuma falta acumulada no período.", rx, ryRank + 20);
    } else {
      rankTop.forEach((r, idx) => {
        ctx.fillStyle = "#13161C";
        ctx.fillRect(rx, ryRank, rightW, 30);
        ctx.fillStyle = idx < 3 ? "#FFB020" : "#8A94A6";
        ctx.font = "bold 14px Segoe UI";
        ctx.fillText(`${idx + 1}º`, rx + 12, ryRank + 20);
        ctx.fillStyle = "#F3F5F8";
        ctx.fillText(cortar(r.nome, 22), rx + 44, ryRank + 20);
        ctx.fillStyle = "#8A94A6";
        ctx.font = "12px Segoe UI";
        ctx.fillText(cortar(r.setor || "Sem Setor", 14), rx + 265, ryRank + 20);
        ctx.fillStyle = "#FF4D6D";
        ctx.font = "bold 14px Segoe UI";
        ctx.textAlign = "right";
        ctx.fillText(`${r.faltas} falta(s)`, rx + rightW - 12, ryRank + 20);
        ctx.textAlign = "left";
        ryRank += 36;
      });
    }

    ctx.fillStyle = "#8A94A6";
    ctx.font = "13px Segoe UI";
    ctx.fillText(
      `Gerado em 4K Ultra HD pelo Spectre OS em ${new Date().toLocaleString("pt-BR")}`,
      pad,
      H - 18
    );

    const sufixoMes = mesSel === "TODOS" ? "GERAL" : mesSel.replace(/\//g, "-");
    exportarCanvasPNG(
      cv,
      `DETALHAMENTO_COMPLETO_ABS_C6_${sufixoMes}_4K.png`,
      copiarClipboard
    );
  } catch (e) {
    alert("Erro ao gerar Detalhamento Completo: " + e.message);
  }
}

function gerarRelatorioCapacity() {
  try {
    const ativosCad = cadastro.filter((item) => item.ativo !== false);
    const base = ativosCad.length
      ? ativosCad.map((item) => ({
          faixa: item.faixa || "Não definida",
          nome: item.nome || item.login,
          login: item.login || "",
          setor: item.setor || "Sem Setor",
          supervisor: mapaSupLocal[item.setor] || "--",
          entrada: item.data_entrada || "",
        }))
      : (op.lista || []).map((item) => {
          const k = (item.login || "").trim().toLowerCase();
          return {
            faixa: mapaFaixa[k] || "Não definida",
            nome: item.nome || item.login,
            login: item.login || "",
            setor: item.setor || "Sem Setor",
            supervisor: item.supervisor || mapaSupLocal[item.setor] || "--",
            entrada: mapaEntrada[k] || "",
          };
        });

    if (!base.length)
      return alert("Nenhum operador ativo cadastrado para gerar o Capacity.");

    base.sort(
      (a, b) =>
        a.faixa.localeCompare(b.faixa) ||
        a.setor.localeCompare(b.setor) ||
        a.nome.localeCompare(b.nome)
    );

    const limpar = (v) => `"${String(v || "").replace(/"/g, '""')}"`;
    const linhas = [
      [
        "Faixa",
        "Nome do Operador",
        "Login",
        "Operação / Setor",
        "Supervisor",
        "Data de Entrada",
      ]
        .map(limpar)
        .join(";"),
      ...base.map((r) =>
        [r.faixa, r.nome, r.login, r.setor, r.supervisor, r.entrada]
          .map(limpar)
          .join(";")
      ),
    ];

    const blob = new Blob(["\uFEFF" + linhas.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `CAPACITY_OPERADORES_C6_${new Date()
      .toLocaleDateString("pt-BR")
      .replace(/\//g, "-")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    mostrarToast("📋 Capacity exportado com sucesso!");
  } catch (e) {
    alert("Erro ao gerar Capacity: " + e.message);
  }
}

// =========================================================================
// CAPACITY (C6) — SOMENTE ATIVOS (SEM DESLIGADOS NA TELA E NO PNG 4K)
// =========================================================================
function obterBaseCapacityAtivos() {
  const ativos = (cadastro || []).filter((o) => o.ativo !== false);
  return ativos.map((o) => {
    const k = (o.login || "").trim().toLowerCase();
    const setor = o.setor || "Sem Setor";
    return {
      nome: o.nome || o.login,
      login: o.login || "",
      setor,
      supervisor: mapaSupLocal[setor] || o.supervisor || "--",
      faixa: o.faixa || mapaFaixa[k] || "Faixa Curta",
      admissao: o.data_entrada || mapaEntrada[k] || "--",
    };
  }).sort((a, b) => a.setor.localeCompare(b.setor) || a.nome.localeCompare(b.nome));
}

function montarHierarquiaCapacity(baseAtivos) {
  const mapaGerentePorSetor = {};
  (op.setores || []).forEach((s) => {
    mapaGerentePorSetor[s.nome] = normalizarGerenteInfo(s.gerente);
  });

  const porGerente = {};
  baseAtivos.forEach((o) => {
    const gerInfo =
      mapaGerentePorSetor[o.setor] || normalizarGerenteInfo("Sem Gerente");
    const supRaw =
      o.supervisor && o.supervisor !== "--"
        ? o.supervisor.trim()
        : "Sem Supervisor";
    const chaveSup = normalizarChavePessoa(supRaw) || "SEM SUPERVISOR";

    if (!porGerente[gerInfo.chave]) {
      porGerente[gerInfo.chave] = {
        nome: gerInfo.nome,
        total: 0,
        sups: {},
      };
    }

    const gerObj = porGerente[gerInfo.chave];
    gerObj.total += 1;

    if (!gerObj.sups[chaveSup]) {
      gerObj.sups[chaveSup] = {
        supervisor: supRaw.toUpperCase(),
        setores: {},
        qtd: 0,
        ehAdm: false,
      };
    }

    const supObj = gerObj.sups[chaveSup];
    supObj.qtd += 1;
    const setorNome = o.setor || "Sem Setor";
    supObj.setores[setorNome] = (supObj.setores[setorNome] || 0) + 1;
    if (/ADM|ADMIN/i.test(setorNome)) supObj.ehAdm = true;
  });

  return Object.values(porGerente)
    .map((ger) => ({
      nome: ger.nome,
      total: ger.total,
      supervisores: Object.values(ger.sups)
        .map((s) => ({
          supervisor: s.supervisor,
          qtd: s.qtd,
          ehAdm: s.ehAdm,
          setoresLista: Object.entries(s.setores)
            .sort((a, b) => b[1] - a[1])
            .map(([st, q]) => ({ nome: st, qtd: q })),
          setoresTexto: Object.keys(s.setores).join(" / "),
        }))
        .sort((a, b) => b.qtd - a.qtd || a.supervisor.localeCompare(b.supervisor)),
    }))
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
}

function renderHierarquiaCapacity(baseAtivos) {
  const box = document.getElementById("grid-hierarquia-capacity");
  const info = document.getElementById("lbl-hierarquia-info");
  if (!box) return;

  const gerentes = montarHierarquiaCapacity(baseAtivos);
  const totalSups = gerentes.reduce((acc, g) => acc + g.supervisores.length, 0);
  const totalAdm = baseAtivos.filter((o) => /ADM|ADMIN/i.test(o.setor)).length;

  if (info) {
    info.textContent = `${SUPERINTENDENTE_OPERACAO.cargo}: ${SUPERINTENDENTE_OPERACAO.nome} • ${baseAtivos.length} ativo(s) • ${gerentes.length} gerente(s) • ${totalSups} supervisor(es) • ADM: ${totalAdm}`;
  }

  if (!gerentes.length) {
    box.innerHTML = `<div class="empty-cell">Nenhum operador ativo cadastrado.</div>`;
    return;
  }

  const cardSuper = `
    <div style="grid-column:1 / -1;background:linear-gradient(135deg,#131924 0%,#10202C 100%);border:1px solid #263B4D;border-top:3px solid #FFB020;border-radius:14px;padding:14px 18px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
      <div>
        <div style="font-size:10.5px;letter-spacing:1.4px;color:#FFB020;font-weight:800;text-transform:uppercase;">👑 ${esc(SUPERINTENDENTE_OPERACAO.cargo)}</div>
        <div style="font-size:20px;font-weight:800;color:#EDF4F8;margin-top:2px;">${esc(SUPERINTENDENTE_OPERACAO.nome)}</div>
      </div>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
        <span class="pill pill-ok" style="font-size:13px;padding:5px 12px;">${baseAtivos.length} Colaboradores Ativos</span>
        <span class="pill pill-safra" style="font-size:12px;padding:5px 11px;">${gerentes.length} Gerentes</span>
        <span class="pill pill-c6" style="font-size:12px;padding:5px 11px;">${totalSups} Supervisores</span>
      </div>
    </div>
  `;

  const cardsGerentes = gerentes
    .map((ger) => {
      const linhas = ger.supervisores
        .map((s) => {
          const detalheSetores =
            s.setoresLista.length > 1
              ? s.setoresLista.map((st) => `${st.nome} (${st.qtd})`).join(" • ")
              : s.setoresTexto;
          return `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:9px 11px;border-radius:10px;background:#0D131D;border:1px solid #1C2736;margin-top:7px;">
            <div style="min-width:0;">
              <strong style="color:#EDF4F8;font-size:13px;">${esc(s.supervisor)}</strong>
              <div class="sub-cell" style="margin-top:2px;line-height:1.35;">${esc(detalheSetores)} ${
                s.ehAdm
                  ? '<span class="pill pill-c6" style="margin-left:4px;">ADM</span>'
                  : ""
              }</div>
            </div>
            <span class="pill pill-ok" style="font-size:13px;flex-shrink:0;">${s.qtd} OP${
              s.qtd === 1 ? "" : "s"
            }</span>
          </div>`;
        })
        .join("");

      return `<div style="background:#131924;border:1px solid #1E2A3A;border-top:3px solid #00E676;border-radius:14px;padding:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid #1E2A3A;">
          <div>
            <div style="font-size:10.5px;color:#7893A8;font-weight:700;letter-spacing:1px;text-transform:uppercase;">Gerente</div>
            <div style="font-size:17px;font-weight:800;color:#EDF4F8;">${esc(ger.nome)}</div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:23px;font-weight:800;color:#00E676;line-height:1;">${ger.total}</div>
            <div style="font-size:11px;color:#7893A8;margin-top:2px;">OPs no total</div>
          </div>
        </div>
        ${linhas}
      </div>`;
    })
    .join("");

  box.innerHTML = cardSuper + cardsGerentes;
}

function gerarHierarquiaCapacityPNG(copiarClipboard = false) {
  try {
    const base = obterBaseCapacityAtivos();
    if (!base.length) return alert("Nenhum funcionário ativo cadastrado.");

    const gerentes = montarHierarquiaCapacity(base);
    const totalSups = gerentes.reduce((acc, g) => acc + g.supervisores.length, 0);
    const totalAdm = base.filter((o) => /ADM|ADMIN/i.test(o.setor)).length;
    const hoje = new Date().toLocaleDateString("pt-BR");

    const PAD = 44;
    const GAP_COL = 26;
    const NUM_GER = gerentes.length;
    const COL_W = NUM_GER <= 3 ? 470 : NUM_GER === 4 ? 390 : 340;
    const W = Math.max(
      1320,
      PAD * 2 + NUM_GER * COL_W + Math.max(0, NUM_GER - 1) * GAP_COL
    );

    const HEADER_H = 114;
    const SUPER_W = 420;
    const SUPER_H = 104;
    const SUPER_Y = HEADER_H + 18;

    const BUS_Y = SUPER_Y + SUPER_H + 34;
    const GER_Y = BUS_Y + 26;
    const GER_H = 84;

    const BOX_SUP_Y = GER_Y + GER_H + 28;
    const SUP_CARD_H = 66;
    const SUP_CARD_GAP = 10;
    const BOX_PAD = 14;

    const alturasBoxSup = gerentes.map(
      (g) =>
        BOX_PAD * 2 +
        24 +
        Math.max(1, g.supervisores.length) * SUP_CARD_H +
        Math.max(0, g.supervisores.length - 1) * SUP_CARD_GAP
    );
    const maxBoxSupH = Math.max(...alturasBoxSup, 140);
    const H = BOX_SUP_Y + maxBoxSupH + 58;

    const SCALE = Math.max(2, Math.min(3840 / W, 16000 / H, 2.8));
    const cv = document.createElement("canvas");
    cv.width = Math.round(W * SCALE);
    cv.height = Math.round(H * SCALE);
    const ctx = cv.getContext("2d");
    ctx.scale(SCALE, SCALE);
    ctx.textBaseline = "alphabetic";

    // 1. Fundo Dark Premium Spectre OS + Barra Neon Gradiente no Topo
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, "#090E14");
    bgGrad.addColorStop(1, "#0B0D10");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const topGrad = ctx.createLinearGradient(0, 0, W, 0);
    topGrad.addColorStop(0, "#00E676");
    topGrad.addColorStop(0.5, "#00D4FF");
    topGrad.addColorStop(1, "#A855F7");
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, W, 7);

    // 2. Cabeçalho Executivo + Pílulas de KPI
    ctx.fillStyle = "#00E676";
    ctx.font = "bold 13px Segoe UI";
    ctx.fillText("SPECTRE OS • ORGANOGRAMA OPERACIONAL C6 BANK", PAD, 42);

    ctx.fillStyle = "#F3F5F8";
    ctx.font = "bold 28px Segoe UI";
    ctx.fillText("Organograma Operação C6 BANK — JCS Junior Advogados", PAD, 76);

    ctx.fillStyle = "#8A94A6";
    ctx.font = "600 13px Segoe UI";
    ctx.fillText(`Base Ativa em ${hoje}  •  Sem desligados`, PAD, 100);

    const kpisTopo = [
      { lbl: "ATIVOS", val: String(base.length), cor: "#00E676" },
      { lbl: "GERENTES", val: String(NUM_GER), cor: "#00D4FF" },
      { lbl: "SUPERVISORES", val: String(totalSups), cor: "#FFB020" },
      { lbl: "ADM", val: String(totalAdm), cor: "#A855F7" },
    ];
    const kW = 104,
      kGap = 10;
    const startKX = W - PAD - (kpisTopo.length * kW + (kpisTopo.length - 1) * kGap);
    kpisTopo.forEach((k, idx) => {
      const kx = startKX + idx * (kW + kGap);
      drawRoundedRect(ctx, kx, 28, kW, 64, 10, "#131822", "#233042", 1.2);
      ctx.fillStyle = k.cor;
      ctx.fillRect(kx + 12, 28, kW - 24, 3);
      ctx.textAlign = "center";
      ctx.fillStyle = "#8A94A6";
      ctx.font = "bold 10px Segoe UI";
      ctx.fillText(k.lbl, kx + kW / 2, 49);
      ctx.fillStyle = "#F3F5F8";
      ctx.font = "bold 24px Segoe UI";
      ctx.fillText(k.val, kx + kW / 2, 79);
    });
    ctx.textAlign = "left";

    ctx.fillStyle = "#1E2A3A";
    ctx.fillRect(PAD, HEADER_H, W - PAD * 2, 1.5);

    // 3. NÍVEL 1 — SUPERINTENDENTE (ISABEL MARIANA) NO TOPO
    const superX = (W - SUPER_W) / 2;
    drawRoundedRect(ctx, superX, SUPER_Y, SUPER_W, SUPER_H, 14, "#131A24", "#FFB020", 2);
    drawRoundedRect(ctx, superX, SUPER_Y, SUPER_W, 28, 12, "#2A210D", "#FFB020", 1);

    ctx.textAlign = "center";
    ctx.fillStyle = "#FFB020";
    ctx.font = "bold 12px Segoe UI";
    ctx.fillText(`👑 ${SUPERINTENDENTE_OPERACAO.cargo}`, superX + SUPER_W / 2, SUPER_Y + 19);

    ctx.fillStyle = "#F3F5F8";
    ctx.font = "bold 24px Segoe UI";
    ctx.fillText(SUPERINTENDENTE_OPERACAO.nome, superX + SUPER_W / 2, SUPER_Y + 60);

    const pillSupW = 216;
    drawRoundedRect(
      ctx,
      superX + (SUPER_W - pillSupW) / 2,
      SUPER_Y + 71,
      pillSupW,
      24,
      12,
      "#0E2F1E",
      "#00E676",
      1
    );
    ctx.fillStyle = "#00E676";
    ctx.font = "bold 12px Segoe UI";
    ctx.fillText(
      `${base.length} COLABORADORES ATIVOS`,
      superX + SUPER_W / 2,
      SUPER_Y + 87
    );

    // 4. CONECTORES ORTOGONAIS (SUPERINTENDENTE -> BARRA -> GERENTES)
    const larguraTotalGer = NUM_GER * COL_W + Math.max(0, NUM_GER - 1) * GAP_COL;
    const startGerX = (W - larguraTotalGer) / 2;
    const centrosGer = gerentes.map(
      (_, idx) => startGerX + idx * (COL_W + GAP_COL) + COL_W / 2
    );

    ctx.strokeStyle = "#334E68";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(W / 2, SUPER_Y + SUPER_H);
    ctx.lineTo(W / 2, BUS_Y);
    if (centrosGer.length > 1) {
      ctx.moveTo(centrosGer[0], BUS_Y);
      ctx.lineTo(centrosGer[centrosGer.length - 1], BUS_Y);
    }
    centrosGer.forEach((cx) => {
      ctx.moveTo(cx, BUS_Y);
      ctx.lineTo(cx, GER_Y);
    });
    ctx.stroke();

    const drawNodeDot = (nx, ny, cor) => {
      ctx.beginPath();
      ctx.arc(nx, ny, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = cor;
      ctx.fill();
    };
    drawNodeDot(W / 2, BUS_Y, "#FFB020");
    centrosGer.forEach((cx) => drawNodeDot(cx, BUS_Y, "#00D4FF"));

    // 5. NÍVEL 2 (GERENTES) + NÍVEL 3 (QUADRADO ÚNICO DE SUPERVISORES POR GERENTE)
    const coresGerente = ["#00E676", "#00D4FF", "#A855F7", "#FFB020", "#38BDF8"];

    gerentes.forEach((ger, idx) => {
      const gx = startGerX + idx * (COL_W + GAP_COL);
      const cx = centrosGer[idx];
      const corGer = coresGerente[idx % coresGerente.length];

      drawRoundedRect(ctx, gx, GER_Y, COL_W, GER_H, 13, "#131A24", corGer, 1.8);
      ctx.fillStyle = corGer;
      ctx.fillRect(gx + 16, GER_Y, COL_W - 32, 4);

      ctx.textAlign = "left";
      ctx.fillStyle = "#8A94A6";
      ctx.font = "bold 11px Segoe UI";
      ctx.fillText("GERENTE", gx + 18, GER_Y + 26);

      ctx.fillStyle = "#F3F5F8";
      ctx.font = "bold 22px Segoe UI";
      ctx.fillText(ger.nome, gx + 18, GER_Y + 56);

      const gerPillW = 142;
      drawRoundedRect(
        ctx,
        gx + COL_W - gerPillW - 16,
        GER_Y + 24,
        gerPillW,
        36,
        18,
        "#0E2F1E",
        "#00E676",
        1.2
      );
      ctx.textAlign = "center";
      ctx.fillStyle = "#00E676";
      ctx.font = "bold 13.5px Segoe UI";
      ctx.fillText(
        `${ger.total} Colaborador${ger.total === 1 ? "" : "es"}`,
        gx + COL_W - gerPillW / 2 - 16,
        GER_Y + 47
      );

      // Conector curto do Gerente para o quadrado único dos seus supervisores
      ctx.strokeStyle = "#334E68";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx, GER_Y + GER_H);
      ctx.lineTo(cx, BOX_SUP_Y);
      ctx.stroke();
      drawNodeDot(cx, BOX_SUP_Y, corGer);

      // Quadrado único agrupando todos os supervisores desse gerente
      const boxH = alturasBoxSup[idx];
      drawRoundedRect(ctx, gx, BOX_SUP_Y, COL_W, boxH, 14, "#0E141D", "#243447", 1.6);

      ctx.textAlign = "left";
      ctx.fillStyle = "#7893A8";
      ctx.font = "bold 10.5px Segoe UI";
      ctx.fillText(
        `SUPERVISORES (${ger.supervisores.length})`,
        gx + BOX_PAD + 2,
        BOX_SUP_Y + 22
      );

      let sy = BOX_SUP_Y + 34;
      ger.supervisores.forEach((s) => {
        const innerW = COL_W - BOX_PAD * 2;
        const accentSup = s.ehAdm ? "#A855F7" : corGer;

        drawRoundedRect(ctx, gx + BOX_PAD, sy, innerW, SUP_CARD_H, 10, "#16202E", "#223246", 1);
        ctx.fillStyle = accentSup;
        ctx.fillRect(gx + BOX_PAD, sy + 8, 4, SUP_CARD_H - 16);

        const badgeW = 78;
        const badgeX = gx + BOX_PAD + innerW - badgeW - 12;
        drawRoundedRect(
          ctx,
          badgeX,
          sy + (SUP_CARD_H - 28) / 2,
          badgeW,
          28,
          14,
          "#0E2F1E",
          "#00E676",
          1
        );
        ctx.textAlign = "center";
        ctx.fillStyle = "#00E676";
        ctx.font = "bold 13px Segoe UI";
        ctx.fillText(
          `${s.qtd} OP${s.qtd === 1 ? "" : "s"}`,
          badgeX + badgeW / 2,
          sy + SUP_CARD_H / 2 + 5
        );

        const textMaxW = innerW - badgeW - 34;
        ctx.textAlign = "left";
        ctx.fillStyle = "#F3F5F8";
        ctx.font = "bold 15px Segoe UI";
        const nomeExib = s.ehAdm ? `${s.supervisor}  [ADM]` : s.supervisor;
        ctx.fillText(
          wrapCanvasText(ctx, nomeExib, textMaxW, 1)[0],
          gx + BOX_PAD + 14,
          sy + 24
        );

        const setoresStr =
          s.setoresLista.length > 1
            ? s.setoresLista.map((st) => `${st.nome} (${st.qtd})`).join(" • ")
            : s.setoresTexto;
        ctx.fillStyle = "#94A3B8";
        ctx.font = "600 11px Segoe UI";
        const linhasSetor = wrapCanvasText(ctx, setoresStr, textMaxW, 2);
        linhasSetor.forEach((ln, li) => {
          ctx.fillText(ln, gx + BOX_PAD + 14, sy + 42 + li * 14);
        });

        sy += SUP_CARD_H + SUP_CARD_GAP;
      });
    });

    // 6. Rodapé
    ctx.textAlign = "left";
    ctx.fillStyle = "#64748B";
    ctx.font = "12px Segoe UI";
    ctx.fillText(
      `Gerado em 4K Ultra HD pelo Spectre OS em ${new Date().toLocaleString("pt-BR")}`,
      PAD,
      H - 18
    );

    exportarCanvasPNG(
      cv,
      `ORGANOGRAMA_CAPACITY_C6_${hoje.replace(/\//g, "-")}_4K.png`,
      copiarClipboard
    );
  } catch (e) {
    alert("Erro ao gerar Organograma PNG: " + e.message);
  }
}

function renderCapacity() {
  const tbody = document.getElementById("tbody-capacity");
  if (!tbody) return;

  const selSetor = document.getElementById("filtro-cap-setor");
  if (selSetor && !selSetor.options.length) {
    selSetor.innerHTML = `<option value="TODOS">Todos os setores</option>` + optsSetores;
  }

  const base = obterBaseCapacityAtivos();
  const porSetor = {};
  let curta = 0,
    longa = 0;
  base.forEach((o) => {
    porSetor[o.setor] = (porSetor[o.setor] || 0) + 1;
    if (o.faixa === "Faixa Curta") curta++;
    else if (o.faixa === "Faixa Longa") longa++;
  });

  document.getElementById("kpi-cap-total").textContent = base.length;
  document.getElementById("kpi-cap-curta").textContent = curta;
  document.getElementById("kpi-cap-longa").textContent = longa;
  document.getElementById("kpi-cap-setores").textContent = Object.keys(porSetor).length;

  const setoresOrd = Object.entries(porSetor).sort((a, b) => b[1] - a[1]);
  if (charts.capacitySetor) charts.capacitySetor.destroy();
  const cvChart = document.getElementById("chartCapacitySetor");
  if (cvChart) {
    charts.capacitySetor = new Chart(cvChart, {
      type: "bar",
      data: {
        labels: setoresOrd.map((x) => x[0]),
        datasets: [
          {
            label: "Ativos no Setor",
            data: setoresOrd.map((x) => x[1]),
            backgroundColor: "#00D4FF",
            borderRadius: 6,
            maxBarThickness: 42,
          },
        ],
      },
      options: optBar,
    });
  }

  const busca = (document.getElementById("busca-cap")?.value || "")
    .trim()
    .toLowerCase();
  const fSetor = selSetor?.value || "TODOS";
  const fFaixa = document.getElementById("filtro-cap-faixa")?.value || "TODAS";

  const filtrados = base.filter((o) => {
    if (fSetor !== "TODOS" && o.setor !== fSetor) return false;
    if (fFaixa !== "TODAS" && o.faixa !== fFaixa) return false;
    if (
      busca &&
      !`${o.nome} ${o.login} ${o.setor} ${o.supervisor} ${o.admissao}`
        .toLowerCase()
        .includes(busca)
    )
      return false;
    return true;
  });

  document.getElementById("lbl-qtd-cap").textContent = `${filtrados.length} ativo(s)`;
  tbody.innerHTML =
    filtrados
      .map((o) => {
        const pillFx =
          o.faixa === "Faixa Curta"
            ? "pill-safra"
            : o.faixa === "Faixa Longa"
            ? "pill-warn"
            : "pill-c6";
        return `<tr>
          <td><strong>${esc(o.setor)}</strong></td>
          <td>${esc(o.supervisor)}</td>
          <td><strong>${esc(o.nome)}</strong><div class="sub-cell"><code>${esc(o.login)}</code></div></td>
          <td><span class="pill ${pillFx}">${esc(o.faixa)}</span></td>
          <td><strong>${esc(o.admissao)}</strong></td>
          <td><span class="pill pill-ok">ATIVO</span></td>
        </tr>`;
      })
      .join("") ||
    `<tr><td colspan="6" class="empty-cell">Nenhum funcionário ativo encontrado.</td></tr>`;

  renderHierarquiaCapacity(base);
}

function gerarCapacityPNG(copiarClipboard = false) {
  try {
    const base = obterBaseCapacityAtivos(); // Somente ativos (SEM desligados!)
    if (!base.length) return alert("Nenhum funcionário ativo cadastrado para gerar o Capacity PNG.");

    const grupos = {};
    base.forEach((o) => {
      if (!grupos[o.setor]) grupos[o.setor] = { sup: o.supervisor, ops: [] };
      grupos[o.setor].ops.push(o);
    });
    
    const setoresArr = Object.entries(grupos).sort(
      (a, b) => b[1].ops.length - a[1].ops.length
    );


    const curta = base.filter((x) => x.faixa === "Faixa Curta").length;
    const longa = base.filter((x) => x.faixa === "Faixa Longa").length;

    // Layout Widescreen (2 colunas balanceadas para ficar "gordinho" e legível sem zoom)
    const NUM_COLS = setoresArr.length > 1 ? 2 : 1;
    const PAD = 32;
    const GAP = 24;
    const COL_W = 776;
    const W = PAD * 2 + NUM_COLS * COL_W + (NUM_COLS - 1) * GAP; // 1640px com 2 colunas
    const ROW_H = 30;
    const HDR_H = 38;
    const BLOCK_GAP = 18;

    // Distribui cada setor na coluna mais curta para equilibrar a altura
    const colunas = Array.from({ length: NUM_COLS }, () => ({ altura: 0, itens: [] }));
    setoresArr.forEach(([nomeSetor, g]) => {
      let menor = 0;
      for (let i = 1; i < NUM_COLS; i++) {
        if (colunas[i].altura < colunas[menor].altura) menor = i;
      }
      const altBloco = HDR_H + 4 + g.ops.length * ROW_H + BLOCK_GAP;
      colunas[menor].itens.push([nomeSetor, g]);
      colunas[menor].altura += altBloco;
    });

    const maxColH = Math.max(...colunas.map((c) => c.altura));
    const TOP_CONTENT_Y = 204;
    const H = TOP_CONTENT_Y + maxColH + 48;

    const SCALE = Math.min(3840 / W, 16000 / H, 2.5);
    const cv = document.createElement("canvas");
    cv.width = Math.round(W * SCALE);
    cv.height = Math.round(H * SCALE);
    const ctx = cv.getContext("2d");
    ctx.scale(SCALE, SCALE);

    const cortar = (t, m) => {
      const s = String(t || "");
      return s.length > m ? s.slice(0, m - 1) + "…" : s;
    };

    // Fundo + barra gradiente no topo
    ctx.fillStyle = "#0B0D10";
    ctx.fillRect(0, 0, W, H);
    const grad = ctx.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, "#00E676");
    grad.addColorStop(0.5, "#00D4FF");
    grad.addColorStop(1, "#A855F7");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, 7);

    // Cabeçalho
    const hoje = new Date().toLocaleDateString("pt-BR");
    ctx.fillStyle = "#00D4FF";
    ctx.font = "bold 13px Segoe UI";
    ctx.fillText("SPECTRE OS • CAPACITY OPERACIONAL POR SETOR (SOMENTE ATIVOS)", PAD, 38);
    ctx.fillStyle = "#F3F5F8";
    ctx.font = "bold 28px Segoe UI";
    ctx.fillText(`Capacity C6 Bank — ${hoje}`, PAD, 74);

    // 4 KPI Cards distribuídos em toda a largura
    const kpis = [
      { lbl: "ATIVOS TOTAL", val: String(base.length), cor: "#00E676" },
      { lbl: "FAIXA CURTA (≤60d)", val: String(curta), cor: "#00D4FF" },
      { lbl: "FAIXA LONGA (61d+)", val: String(longa), cor: "#FFB020" },
      { lbl: "SETORES ATIVOS", val: String(setoresArr.length), cor: "#A855F7" },
    ];
    const kpiGap = 18;
    const kpiW = (W - PAD * 2 - kpiGap * 3) / 4;
    kpis.forEach((k, i) => {
      const x = PAD + i * (kpiW + kpiGap);
      ctx.fillStyle = "#13161C";
      ctx.fillRect(x, 96, kpiW, 82);
      ctx.fillStyle = k.cor;
      ctx.fillRect(x, 96, kpiW, 5);
      ctx.fillStyle = "#8A94A6";
      ctx.font = "bold 12px Segoe UI";
      ctx.fillText(k.lbl, x + 16, 124);
      ctx.fillStyle = "#F3F5F8";
      ctx.font = "bold 34px Segoe UI";
      ctx.fillText(k.val, x + 16, 164);
    });

    // Renderização das colunas lado a lado
    colunas.forEach((col, colIdx) => {
      const x = PAD + colIdx * (COL_W + GAP);
      let y = TOP_CONTENT_Y;

      col.itens.forEach(([nomeSetor, g]) => {
        // Cabeçalho do setor
        ctx.fillStyle = "#1A1E26";
        ctx.fillRect(x, y, COL_W, HDR_H);
        ctx.fillStyle = "#00D4FF";
        ctx.fillRect(x, y, 5, HDR_H);

        ctx.fillStyle = "#F3F5F8";
        ctx.font = "bold 14px Segoe UI";
        ctx.fillText(
          `${cortar(nomeSetor.toUpperCase(), 26)}  •  SUP: ${cortar(g.sup, 24)}`,
          x + 14,
          y + 24
        );

        ctx.fillStyle = "#00E676";
        ctx.font = "bold 13px Segoe UI";
        ctx.textAlign = "right";
        ctx.fillText(`${g.ops.length} ATIVO(S)`, x + COL_W - 14, y + 24);
        ctx.textAlign = "left";
        y += HDR_H + 4;

        // Funcionários do setor
        g.ops.forEach((o, idx) => {
          ctx.fillStyle = idx % 2 === 0 ? "#13161C" : "#171C26";
          ctx.fillRect(x, y, COL_W, ROW_H - 2);

          ctx.fillStyle = "#F3F5F8";
          ctx.font = "bold 13px Segoe UI";
          ctx.fillText(cortar(o.nome, 30), x + 14, y + 19);

          ctx.fillStyle = "#8A94A6";
          ctx.font = "12px Consolas";
          ctx.fillText(cortar(o.login, 15), x + 310, y + 19);

          ctx.fillStyle =
            o.faixa === "Faixa Curta"
              ? "#00D4FF"
              : o.faixa === "Faixa Longa"
              ? "#FFB020"
              : "#A855F7";
          ctx.font = "bold 12px Segoe UI";
          ctx.fillText(o.faixa, x + 465, y + 19);

          ctx.fillStyle = "#A8F0C6";
          ctx.font = "bold 12px Segoe UI";
          ctx.textAlign = "right";
          ctx.fillText(`Adm: ${o.admissao}`, x + COL_W - 14, y + 19);
          ctx.textAlign = "left";

          y += ROW_H;
        });

        y += BLOCK_GAP;
      });
    });

    // Rodapé
    ctx.fillStyle = "#8A94A6";
    ctx.font = "12px Segoe UI";
    ctx.fillText(
      `Gerado em 4K pelo Spectre OS em ${new Date().toLocaleString("pt-BR")}`,
      PAD,
      H - 16
    );

    exportarCanvasPNG(cv, `CAPACITY_C6_${hoje.replace(/\//g, "-")}_4K.png`, copiarClipboard);
  } catch (e) {
    alert("Erro ao gerar Capacity PNG: " + e.message);
  }
}


renderCapacity();

async function salvarSetor() {
  try {
    const gerenteBruto = document.getElementById("inp-setor-gerente")?.value || "";
    const gerentePadrao = gerenteBruto.trim()
      ? normalizarGerenteInfo(gerenteBruto).nome
      : "";
    await postAPI("/api/setor", {
      acao: "salvar",
      nome_antigo: document.getElementById("inp-setor-antigo").value.trim(),
      nome: document.getElementById("inp-setor-nome").value,
      supervisor: document.getElementById("inp-setor-sup").value,
      gerente: gerentePadrao,
    });
    location.reload();
  } catch (e) {
    alert("Erro (verifique se bi_server.py está rodando): " + e.message);
  }
}


async function excluirSetor(nome) {
  if (!confirm(`Remover o setor "${nome}"?`)) return;
  try {
    await postAPI("/api/setor", { acao: "excluir", nome });
    location.reload();
  } catch (e) {
    alert(e.message);
  }
}

async function salvarOperador() {
  try {
    await postAPI("/api/operador", {
      acao: "salvar",
      login: document.getElementById("inp-op-login").value,
      nome: document.getElementById("inp-op-nome").value,
      setor: document.getElementById("sel-op-setor").value,
      data_entrada: document.getElementById("inp-op-entrada").value.trim(),
      faixa: document.getElementById("sel-op-faixa").value,
    });
    location.reload();
  } catch (e) {
    alert("Erro (verifique se bi_server.py está rodando): " + e.message);
  }
}

async function moverSetorOperador(login, nome, setor) {
  try {
    await postAPI("/api/operador", { acao: "salvar", login, nome, setor });
    location.reload();
  } catch (e) {
    alert(e.message);
  }
}

async function inativarOperador(login, nome) {
  if (
    !confirm(
      `Desligar "${nome}" (${login})?\n\n• Histórico dos dias anteriores continua preservado.\n• Não entra mais nos próximos ABS e sai do ABS de hoje.`
    )
  )
    return;
  try {
    await postAPI("/api/operador", {
      acao: "inativar",
      login,
      remover_do_dia_atual: true,
    });
    location.reload();
  } catch (e) {
    alert("Erro ao desligar operador: " + e.message);
  }
}

async function reativarOperador(login) {
  if (!confirm(`Reativar o operador "${login}" no Capacity ativo?`)) return;
  try {
    await postAPI("/api/operador", { acao: "reativar", login });
    location.reload();
  } catch (e) {
    alert("Erro ao reativar operador: " + e.message);
  }
}

async function excluirOperador(login) {
  if (
    !confirm(
      `Excluir definitivamente "${login}" do cadastro?\n(Ele também será removido do ABS do dia atual.)`
    )
  )
    return;
  try {
    await postAPI("/api/operador", { acao: "excluir", login });
    location.reload();
  } catch (e) {
    alert(e.message);
  }
}

async function alternarAtestado(login, darAtestado) {
  const dataAlvo =
    document.getElementById("filtro-data-dia").value || op.data_ref || "";
  try {
    await postAPI("/api/abs/atestado", {
      login,
      data_ref: dataAlvo,
      atestado: darAtestado,
    });
    location.reload();
  } catch (e) {
    alert("Erro ao atualizar atestado: " + e.message);
  }
}

async function importarAbsExcel() {
  const inp = document.getElementById("inp-abs-file");
  const btn = document.getElementById("btn-importar-abs");
  if (!inp.files.length)
    return alert("Selecione 1 ou mais arquivos Excel/CSV de ABS primeiro.");
  const arquivos = Array.from(inp.files);
  const dataManual = document.getElementById("inp-abs-data").value.trim();
  const resumos = [];
  if (btn) btn.disabled = true;
  try {
    for (let i = 0; i < arquivos.length; i++) {
      const arq = arquivos[i];
      if (btn) btn.textContent = `⏳ Importando ${i + 1}/${arquivos.length}...`;
      const b64 = await lerArquivoBase64(arq);
      const r = await postAPI("/api/abs/importar", {
        arquivo_base64: b64,
        nome_arquivo: arq.name,
        data_ref: arquivos.length === 1 ? dataManual : "",
      });
      resumos.push(
        `📅 ${r.resumo.data_ref} (${arq.name}): ${r.resumo.presentes}P | ${r.resumo.faltaram}F | ${r.resumo.atestados}A`
      );
    }
    alert(`✅ ${resumos.length} planilha(s) importada(s)!\n\n` + resumos.join("\n"));
    location.reload();
  } catch (e) {
    alert("Erro ao importar ABS: " + e.message);
    if (btn) {
      btn.disabled = false;
      btn.textContent = "📊 Processar ABS no BI";
    }
  }
}

document.getElementById("busca-email").addEventListener("input", renderEmails);
renderEmails();

// =========================================================================
// 5. CONSULTA DE CONTRATOS NA CARGA_C6 (MYSQL AO VIVO)
// =========================================================================
async function consultarCargaC6(modo) {
  const termo = (
    document.getElementById("inp-busca-contrato-carga")?.value || ""
  ).trim();
  const tbody = document.getElementById("tbody-consulta-carga");
  const lbl = document.getElementById("lbl-status-carga-busca");

  if (modo === "buscar" && !termo) {
    return alert("Digite pelo menos parte do número do contrato para pesquisar.");
  }

    if (IS_PUBLIC_MODE) {
    const basePub = window.SPECTRE_BASE_ATIVA_C6;
    if (!basePub || !basePub.contratos) {
      lbl.textContent = "⚠️ Base pública de contratos ainda não foi publicada.";
      tbody.innerHTML = `<tr><td colspan="6" class="empty-cell">Atualize os gráficos e publique no GitHub para liberar a consulta.</td></tr>`;
      return;
    }
    const termoUp = termo.toUpperCase();
    const mapa = basePub.contratos;
    const encontrados = [];
    if (mapa[termoUp]) {
      encontrados.push([termoUp, mapa[termoUp]]);
    } else {
      for (const [ct, fx] of Object.entries(mapa)) {
        if (ct.includes(termoUp)) {
          encontrados.push([ct, fx]);
          if (encontrados.length >= 100) break;
        }
      }
    }
    lbl.textContent = `Consulta Pública • Base ativa de ${basePub.data} (${Number(basePub.total || 0).toLocaleString("pt-BR")} contratos)`;
    if (!encontrados.length) {
      tbody.innerHTML = `<tr>
        <td><strong><code>${esc(termoUp)}</code></strong></td>
        <td><span class="pill pill-bad">NÃO ESTÁ NA BASE ATUAL</span></td>
        <td>--</td>
        <td>--</td>
        <td>Carga ref.: ${esc(basePub.data)}</td>
        <td><button class="btn btn-sm" onclick="copiar('${esc(termoUp)}').then(() => mostrarToast('📋 Contrato copiado!'))">📋 Copiar</button></td>
      </tr>`;
      return;
    }
    tbody.innerHTML = encontrados
      .map(
        ([ct, fx]) => `<tr>
          <td><strong><code>${esc(ct)}</code></strong></td>
          <td><span class="pill pill-ok">ATIVO NA BASE</span></td>
          <td>Faixa: <strong>${esc(fx)}</strong></td>
          <td>--</td>
          <td>Na carga de <strong>${esc(basePub.data)}</strong></td>
          <td><button class="btn btn-sm" onclick="copiar('${esc(ct)}').then(() => mostrarToast('📋 Contrato copiado!'))">📋 Copiar</button></td>
        </tr>`
      )
      .join("");
    return;
  }


  lbl.textContent = "⏳ Consultando tabela CARGA_C6 no MySQL...";
  tbody.innerHTML =
    `<tr><td colspan="6" class="empty-cell">Consultando banco de dados...</td></tr>`;

  try {
    const r = await postAPI("/api/carga/consultar", { modo, termo, limite: 500 });
    const itens = r.itens || [];
    const rotuloModo =
      {
        buscar: `Busca por "${termo}"`,
        base: "Base Atual",
        saidas_dia: "Saídas do Dia",
        saidas_mes: "Saídas do Mês",
      }[modo] || modo;

    lbl.textContent = `${rotuloModo} • Total no MySQL: ${Number(
      r.total || 0
    ).toLocaleString("pt-BR")} contrato(s) (exibindo ${
      itens.length
    }) • Última carga: ${r.ultima_data}`;

        tbody.innerHTML =
      itens
        .map((i) => {
          const ativo = i.status === "ATIVO NA BASE";
          const entrouTxt = i.primeira_carga && i.primeira_carga !== "--" ? i.primeira_carga : "--";
          const diasTxt = i.dias_base ? `<div class="sub-cell">${i.dias_base} dia(s) na base</div>` : "";
          const saiuTxt = ativo
            ? `<span style="color:#7893A8;">Ativo (últ: ${esc(i.ultima_carga)})</span>`
            : `<strong style="color:#FF4D6D;">${esc(i.data_saida || "--")}</strong><div class="sub-cell">Últ: ${esc(i.ultima_carga)}</div>`;
          return `<tr>
            <td><strong><code>${esc(i.contrato)}</code></strong><div class="sub-cell">${esc(i.cliente || "--")}</div></td>
            <td><span class="pill ${ativo ? "pill-ok" : "pill-bad"}">${esc(i.status)}</span></td>
            <td><strong>${esc(i.aging || "--")}</strong></td>
            <td><strong>${esc(entrouTxt)}</strong>${diasTxt}</td>
            <td>${saiuTxt}</td>
            <td><button class="btn btn-sm" onclick="copiar('${esc(i.contrato)}').then(() => mostrarToast('📋 Contrato copiado!'))">📋 Copiar</button></td>
          </tr>`;
        })
        .join("") ||
      `<tr><td colspan="6" class="empty-cell">Nenhum contrato encontrado para essa consulta.</td></tr>`;
  } 
  catch (e) {
    lbl.textContent = "❌ Erro ao consultar MySQL";
    tbody.innerHTML = `<tr><td colspan="6" class="empty-cell" style="color:#FF4D6D;">Erro: ${esc(
      e.message
    )}</td></tr>`;
  }
}

function baixarCargaCSV(tipo) {
  const termo = (
    document.getElementById("inp-busca-contrato-carga")?.value || ""
  ).trim();
  const url = `${API}/api/carga/exportar?tipo=${encodeURIComponent(
    tipo
  )}&termo=${encodeURIComponent(termo)}`;
  mostrarToast("📥 Gerando CSV completo direto do MySQL...");
  window.location.href = url;
}

// --- BOTÃO ATUALIZAR SQL ---
async function atualizarGraficosBI() {
  const btn = document.getElementById("btn-atualizar-bi");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "⏳ Atualizando SQL...";
  }
  try {
    await postAPI("/atualizar-bi", {});
    location.reload();
  } catch (e) {
    alert(
      "Deixe o bi_server.py rodando para usar o botão.\n\nDetalhe: " + e.message
    );
    if (btn) {
      btn.disabled = false;
      btn.textContent = "🔄 Atualizar Gráficos";
    }
  }
}

// =========================================================================
// 6. MODO PÚBLICO (SOMENTE LEITURA) & AUTO-ATUALIZAÇÃO (GITHUB PAGES)
// =========================================================================


(function inicializarModoPublicoEAutoSync() {
  if (!IS_PUBLIC_MODE) return;

  document.body.classList.add("modo-publico");

  // 1. Injeta CSS para ocultar botões/ações que dependem do servidor local
  const style = document.createElement("style");
  style.id = "spectre-public-css";
  style.textContent = `
    body.modo-publico #btn-atualizar-bi,
    body.modo-publico #btn-analisar-saidas,
    body.modo-publico #btn-importar-abs,
    body.modo-publico #btn-atualizar-faixas,
    body.modo-publico #sel-periodo-motivos,
    body.modo-publico #sel-periodo-faixas,
    body.modo-publico button[onclick*="salvarSetor"],
    body.modo-publico button[onclick*="excluirSetor"],
    body.modo-publico button[onclick*="editarSetor"],
    body.modo-publico button[onclick*="salvarOperador"],
    body.modo-publico button[onclick*="excluirOperador"],
    body.modo-publico button[onclick*="editarOperador"],
    body.modo-publico button[onclick*="inativarOperador"],
    body.modo-publico button[onclick*="reativarOperador"],
    body.modo-publico button[onclick*="alternarAtestado"],
    body.modo-publico button[onclick*="importarAbsExcel"],
    body.modo-publico button[onclick*="consultarCargaC6('base')"],
    body.modo-publico button[onclick*="consultarCargaC6('saidas_dia')"],
    body.modo-publico button[onclick*="consultarCargaC6('saidas_mes')"],
    body.modo-publico button[onclick*="baixarCargaCSV"],
    body.modo-publico button[onclick*="carregarMotivosSaida"],
    body.modo-publico button[onclick*="baixarMotivosSaidaCSV"],
    body.modo-publico .somente-local {
      display: none !important;
    }
    body.modo-publico select[onchange*="moverSetorOperador"] {
      pointer-events: none;
      opacity: 0.85;
    }
  `;
  document.head.appendChild(style);

  // 2. Oculta painéis que são exclusivamente formulários de cadastro/consulta MySQL
  [
    "inp-setor-nome",
    "inp-op-login",
    "inp-abs-file",
  ].forEach((id) => {
    const el = document.getElementById(id);
    const panel = el ? el.closest(".panel") : null;
    if (panel) panel.classList.add("somente-local");
  });

  // 3. Atualiza selo de status na barra lateral e aviso da pizza
  const pill = document.querySelector(".status-pill");
  if (pill) {
    const rotulo =
      window.location.protocol === "file:"
        ? "MODO VISUALIZAÇÃO"
        : "MODO PÚBLICO • AUTO-SYNC";
    pill.innerHTML = `<span class="status-dot"></span> ${rotulo}`;
  }

  const infoMotivos = document.getElementById("lbl-motivos-info");
  if (infoMotivos) {
    infoMotivos.textContent =
      "Análise ao vivo no MySQL disponível apenas no servidor local.";
  }

  // 4. Auto-atualização a cada 60s quando hospedado via HTTP/HTTPS (GitHub Pages)
  if (!window.location.protocol.startsWith("http")) return;

  const versaoAtual = DATA.atualizado_em || "";
  const INTERVALO_MS = 60000;

  async function verificarNovaVersao() {
    if (document.visibilityState !== "visible") return;
    try {
      const resp = await fetch(`dados/spectre_bi_data.js?t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!resp.ok) return;

      const texto = await resp.text();
      const match = texto.match(/"atualizado_em"\s*:\s*"([^"]+)"/);
      if (match && match[1] !== versaoAtual) {
        mostrarToast("🔄 Novos dados publicados! Atualizando painel...");
        setTimeout(() => window.location.reload(), 1500);
      }
    } catch (err) {
      console.warn("Auto-sync indisponível no momento:", err);
    }
  }

  setInterval(verificarNovaVersao, INTERVALO_MS);
})();
