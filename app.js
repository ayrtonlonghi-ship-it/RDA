(() => {
  "use strict";

  const CFG = window.RDA_CONFIG || {};
  const SCHEMA = window.RDA_SCHEMA;

  const LS_SESSION = "rda2cia_session_v1";
  const LS_WEBAPP = "rda2cia_webapp_url";
  const LS_DRAFT_PREFIX = "rda2cia_draft_v1_";

  // Companhias de reserva — usadas se o schema.js carregado for antigo (cache) ou se
  // a lista não tiver chegado do servidor. Evita que o formulário quebre.
  const COMPANHIAS_FALLBACK = ["1ª Cia", "2ª Cia", "3ª Cia", "4ª Cia", "PTT"];

  function listaCompanhias() {
    if (state.companies && state.companies.length) return state.companies;
    const base = (SCHEMA && SCHEMA.COMPANHIAS) || COMPANHIAS_FALLBACK;
    return base.map(c => (typeof c === "string" ? { nome: c } : c));
  }

  function equipesDe(companhia) {
    if (SCHEMA && typeof SCHEMA.equipesDaCompanhia === "function") {
      const e = SCHEMA.equipesDaCompanhia(companhia);
      if (e && e.length) return e;
    }
    if (SCHEMA && SCHEMA.EQUIPES_POR_COMPANHIA && SCHEMA.EQUIPES_POR_COMPANHIA[companhia]) {
      return SCHEMA.EQUIPES_POR_COMPANHIA[companhia];
    }
    return SCHEMA.EQUIPES;
  }

  const MONTH_NAMES = [
    "janeiro", "fevereiro", "março", "abril", "maio", "junho",
    "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"
  ];

  const state = {
    token: null,
    user: null,
    month: currentYearMonth(),
    view: "resumo-mensal",
    companies: [],
    dailyCompany: "",
    launches: [],
    officers: [],
    dailySheets: [],
    monthConfig: { folderId: "", templateId: CFG.TEMPLATE_SPREADSHEET_ID || "" },
    editingLaunch: null,
    formValues: {},
    formBos: [],
    expandedActivities: new Set(),
    collapsedSections: new Set(),
    selectedLaunchIds: new Set(),
    companyDrafts: {},
    resetPending: false,
    registerPending: false
  };

  // ===== UTILITÁRIOS =====
  function $(id) {
    return document.getElementById(id);
  }

  function currentYearMonth() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  function todayIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function daysInMonth(ym) {
    const [y, m] = (ym || currentYearMonth()).split("-").map(Number);
    return new Date(y, m, 0).getDate();
  }

  function formatMonthLabel(ym) {
    const [y, m] = (ym || "").split("-").map(Number);
    if (!y || !m) return ym || "—";
    return `${MONTH_NAMES[m - 1]} de ${y}`;
  }

  function formatDateBr(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso || "—";
    const [y, m, d] = iso.slice(0, 10).split("-");
    return `${d}/${m}/${y}`;
  }

  function formatDateTimeBr(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleString("pt-BR", {
      day: "2-digit", month: "2-digit", year: "numeric",
      hour: "2-digit", minute: "2-digit"
    });
  }

  function formatInt(n) {
    return Number(n || 0).toLocaleString("pt-BR");
  }

  function formatDec(n) {
    return Number(n || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function norm(s) {
    return String(s == null ? "" : s)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  let toastTimer = null;
  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 3400);
  }

  function getWebappUrl() {
    return (localStorage.getItem(LS_WEBAPP) || CFG.WEBAPP_URL || "").trim();
  }

  function setConnStatus(mode, text) {
    const dot = $("connDot");
    const label = $("connLabel");
    if (!dot || !label) return;
    dot.className = "status-dot " + (mode === "ok" ? "" : mode === "err" ? "err" : "warn");
    label.textContent = text;
  }

  // ===== CHAMADA À API APPS SCRIPT (CORS-SAFE TEXT/PLAIN POST) =====
  async function apiCall(action, payload = {}, opts = {}) {
    const url = getWebappUrl();
    if (!url) {
      throw new Error("URL do Web App não configurada. Clique em 'Configurar conexão' ou preencha config.js.");
    }

    const body = JSON.stringify({
      action,
      token: opts.skipAuth ? undefined : state.token,
      ...payload
    });

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 100000); // Apps Script pode demorar em operações pesadas (ex.: refazer o dia)
    let res;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body,
        signal: controller.signal
      });
    } catch (err) {
      setConnStatus("err", "Falha de conexão");
      const motivo = err && err.name === "AbortError"
        ? "O servidor do Google Apps Script não respondeu a tempo (operação pesada ou conexão instável). Tente novamente."
        : "Não foi possível conectar ao Google Apps Script. Verifique a internet e a URL de implantação.";
      throw new Error(motivo);
    } finally {
      clearTimeout(timeoutId);
    }

    let data;
    try {
      data = await res.json();
    } catch (err) {
      throw new Error("Resposta inválida do servidor Apps Script. Confirme se a implantação está publicada como 'Qualquer pessoa'.");
    }

    if (!data || !data.ok) {
      if (data && data.code === "unauthorized" && !opts.skipAuth) {
        clearSession();
        showAuthScreen("Sua sessão expirou. Faça login novamente.", "info");
      }
      throw new Error((data && (data.erro || data.error || data.message)) || "Erro ao processar solicitação.");
    }

    setConnStatus("ok", "Sheets conectado");
    return data;
  }

  // ===== SESSÃO E AUTENTICAÇÃO =====
  function saveSession(token, user) {
    state.token = token;
    state.user = user;
    try {
      localStorage.setItem(LS_SESSION, JSON.stringify({ token, user }));
    } catch (e) {}
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(LS_SESSION);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.token && parsed.user) {
        state.token = parsed.token;
        state.user = parsed.user;
        return true;
      }
    } catch (e) {}
    return false;
  }

  function clearSession() {
    state.token = null;
    state.user = null;
    try { localStorage.removeItem(LS_SESSION); } catch (e) {}
  }

  // Encerra a sessão também no servidor (melhor esforço; falha é ignorada)
  function tryServerLogout() {
    if (!state.token) return;
    apiCall("logout", {}).catch(() => {});
  }

  function isAdmin() {
    return state.user && state.user.role === "Administrador";
  }

  function showAuthAlert(msg, type = "error") {
    const box = $("authAlert");
    if (!msg) {
      box.classList.add("hidden");
      box.textContent = "";
      return;
    }
    box.className = `auth-alert ${type}`;
    box.textContent = msg;
    box.classList.remove("hidden");
  }

  function switchAuthMode(mode) {
    ["loginForm", "resetForm", "registerForm"].forEach(id => {
      if ($(id)) $(id).classList.add("hidden");
    });
    if ($(mode)) $(mode).classList.remove("hidden");
    showAuthAlert("");
  }

  function showAuthScreen(message, type = "info") {
    $("appShell").classList.add("hidden");
    $("authScreen").classList.remove("hidden");
    switchAuthMode("loginForm");
    if (message) showAuthAlert(message, type);
  }

  const ADMIN_VIEWS = new Set(["resumo-mensal", "resumo-geral", "policiais", "planilhas"]);

  async function enterApp() {
    $("authScreen").classList.add("hidden");
    $("appShell").classList.remove("hidden");
    renderUserHeader();
    applyRoleVisibility();
    try { populateFilterSelects(); } catch (err) {
      // Se os selects falharem (ex.: schema antigo em cache), a aplicação continua abrindo
      console.warn("populateFilterSelects:", err);
    }
    $("globalMonthPicker").value = state.month;

    if (isAdmin()) {
      setView("resumo-mensal");
    } else {
      startNewLaunch();
    }

    await refreshAllData();
    if (state.user && state.user.mustChangePassword) {
      openChangePasswordModal(true);
    }
  }

  function renderUserHeader() {
    if (!state.user) return;
    const name = state.user.name || "Policial";
    $("userAvatar").textContent = name.trim().charAt(0).toUpperCase() || "P";
    $("userDisplayName").textContent = name;
    $("userDisplaySub").textContent = `${state.user.re} · ${state.user.role}`;
    $("bannerUserName").textContent = `Você está lançando como ${name}`;
    $("bannerUserSub").textContent = `Identificação ${state.user.re} · ${state.user.companhia || ""} · ${state.user.team}`;
  }

  function applyRoleVisibility() {
    const admin = isAdmin();
    document.querySelectorAll(".admin-only").forEach(el => {
      el.classList.toggle("hidden", !admin);
    });
    if (!admin && ADMIN_VIEWS.has(state.view)) {
      startNewLaunch();
    }
  }

  // ===== CARREGAMENTO DE DADOS =====
  // v3.10: no servidor as consultas não esperam mais o cadeado global, então elas
  // rodam EM PARALELO (antes eram 2 a 5 idas ao Google, uma depois da outra).
  // { light: true } = só a lista de lançamentos (usado em segundo plano depois de um envio).
  let refreshSeq = 0;
  async function refreshAllData(opts = {}) {
    const seq = ++refreshSeq;
    const admin = isAdmin();
    const light = opts.light === true;
    try {
      const pedirCompanhias = !light || !(state.companies && state.companies.length);
      const tarefas = [
        apiCall("listLaunches", { month: state.month }),
        pedirCompanhias ? apiCall("listCompanies").catch(() => null) : Promise.resolve(null)
      ];
      if (admin && !light) {
        tarefas.push(
          apiCall("listDailySheets", { month: state.month, company: state.dailyCompany }).catch(err => ({ __erro: err })),
          apiCall("getMonthlyInfo", { month: state.month }).catch(() => null),
          apiCall("listOfficers").catch(err => ({ __erro: err }))
        );
      }
      const [launchRes, compRes, sheetRes, monthlyRes, offRes] = await Promise.all(tarefas);
      if (seq !== refreshSeq) return; // já existe uma atualização mais nova em andamento

      state.launches = launchRes.launches || [];
      if (compRes && compRes.companies) state.companies = compRes.companies;

      if (admin && !light) {
        if (sheetRes && sheetRes.__erro) {
          toast(sheetRes.__erro.message);
        } else if (sheetRes) {
          state.dailySheets = sheetRes.days || [];
          if (sheetRes.config) state.monthConfig = sheetRes.config;
        }
        state.monthlyInfo = monthlyRes && monthlyRes.info ? monthlyRes.info : null;
        if (offRes && offRes.__erro) {
          toast(offRes.__erro.message);
        } else if (offRes && offRes.officers) {
          state.officers = offRes.officers;
        }
      }
      renderCurrentView();
      populateCompanySelects();
    } catch (err) {
      if (seq === refreshSeq) toast(err.message);
    }
  }


  // ===== NAVEGAÇÃO =====
  function setView(viewName) {
    if (ADMIN_VIEWS.has(viewName) && !isAdmin()) {
      toast("Acesso restrito ao Administrador.");
      return;
    }
    state.view = viewName;
    // 1) troca a tela PRIMEIRO — o clique nunca "morre" por erro de renderização
    document.querySelectorAll(".view-panel").forEach(el => {
      el.classList.toggle("hidden", el.id !== `view-${viewName}`);
    });
    document.querySelectorAll(".nav-item").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });
    $("sidebar").classList.remove("open");
    // 2) renderiza o conteúdo; se algo falhar, mostra o motivo em vez de tela travada
    try {
      renderCurrentView();
    } catch (err) {
      toast("A tela abriu, mas houve erro ao carregar o conteúdo: " + err.message);
    }
  }

  function renderCurrentView() {
    if (state.view === "resumo-mensal") renderResumoMensal();
    else if (state.view === "resumo-geral") renderResumoGeral();
    else if (state.view === "novo-lancamento") renderLaunchFormView();
    else if (state.view === "lancamentos") renderLancamentos();
    else if (state.view === "policiais") renderOfficers();
    else if (state.view === "planilhas") renderPlanilhas();
  }

  // ===== CÁLCULOS DE MÉTRICAS =====
  function num(v) {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function computeLaunchKpis(item) {
    const v = item.values || {};
    const autuacoes = num(v.r51) + num(v.r52) + num(v.r53) + num(v.r54);
    const veicFisc = ["r38", "r39", "r40", "r41", "r42", "r43", "r44", "r45"].reduce((s, k) => s + num(v[k]), 0);
    const veicRem = ["r30", "r31", "r32", "r33", "r34", "r35"].reduce((s, k) => s + num(v[k]), 0);
    const ocorrencias = num(v.r8);
    const efetivo = num(v.r15);
    const viaturas = num(v.r16) + num(v.r17);
    return { autuacoes, veicFisc, veicRem, ocorrencias, efetivo, viaturas };
  }

  // v3.12: os envios do acesso sem login são gravados como RDA com equipe
  // "DEJEM Matutina"/"DELEGADA MATUTINA" — no filtro e no Resumo Geral eles contam
  // como DEJEM/DELEGADA (qualquer turno: Matutina, Vespertina ou Noturna).
  function atividadeEfetiva(item) {
    if (item.operation === "RDA") {
      const t = norm(item.team || "");
      if (t.startsWith("dejem")) return "DEJEM";
      if (t.startsWith("delegada")) return "DELEGADA";
    }
    return item.operation;
  }

  function matchAtividade(item, activity) {
    if (!activity || activity === "ALL") return true;
    if (item.operation === activity) return true; // "RDA" continua achando tudo gravado como RDA
    return atividadeEfetiva(item) === activity;
  }

  function filterLaunches({ team, activity, date, search, includeDeleted, company }) {
    const q = norm(search);
    const myRe = !isAdmin() && state.user ? norm(state.user.re) : "";
    return state.launches.filter(item => {
      if (myRe && norm(item.responsavelRe) !== myRe) return false;
      if (!includeDeleted && item.deleted) return false;
      if (company && company !== "ALL" && (item.company || "2ª Cia") !== company) return false;
      if (team && team !== "ALL" && item.team !== team) return false;
      if (!matchAtividade(item, activity)) return false;
      if (date && item.date !== date) return false;
      if (q) {
        const hay = norm(`${item.responsavelNome} ${item.responsavelRe} ${item.team} ${item.operation} ${item.location} ${item.area} ${item.notes}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function populateCompanySelects() {
    const comps = listaCompanhias();
    const compSelects = ["rmFilterCompany", "rgFilterCompany", "lcFilterCompany"];
    compSelects.forEach(id => {
      const sel = $(id);
      if (!sel) return;
      const prev = sel.value || "ALL";
      sel.innerHTML = `<option value="ALL">Todas as companhias</option>` +
        comps.map(c => `<option value="${esc(c.nome)}">${esc(c.nome)}</option>`).join("");
      sel.value = prev;
    });
  }

  function populateTeamOptions(sel, companhia) {
    const equipes = equipesDe(companhia);
    sel.innerHTML = equipes.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
  }

  function populateFilterSelects() {
    populateCompanySelects();
    const compSel = $("selDailyCompany");
    if (compSel) {
      const comps = listaCompanhias();
      const prev = compSel.value || state.dailyCompany || (state.user && state.user.companhia) || comps[0].nome;
      compSel.innerHTML = comps.map(c => `<option value="${esc(c.nome)}">${esc(c.nome)}</option>`).join("");
      if (comps.some(c => c.nome === prev)) compSel.value = prev;
      state.dailyCompany = compSel.value;
    }

    const teamSelects = ["rmFilterTeam", "rgFilterTeam", "lcFilterTeam"];
    teamSelects.forEach(id => {
      const sel = $(id);
      const prev = sel.value || "ALL";
      sel.innerHTML = `<option value="ALL">Todas as equipes</option>` +
        SCHEMA.EQUIPES.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
      sel.value = prev;
    });

    const actSelects = ["rmFilterActivity", "lcFilterActivity"];
    actSelects.forEach(id => {
      const sel = $(id);
      const prev = sel.value || "ALL";
      sel.innerHTML = `<option value="ALL">Todas as atividades</option>` +
        SCHEMA.ACTIVITY_ORDER.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join("");
      sel.value = prev;
    });

    // Selects do formulário de lançamento e cadastro
    const fCompany = $("fCompany");
    if (fCompany) {
      const comps = listaCompanhias();
      fCompany.innerHTML = comps.map(c => `<option value="${esc(c.nome)}">${esc(c.nome)}</option>`).join("");
    }
    populateTeamOptions($("fTeam"), $("fCompany") ? $("fCompany").value : "");
    $("fShift").innerHTML = `<option value="">Selecione o turno</option>` +
      SCHEMA.TURNOS.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
    $("fOperation").innerHTML = SCHEMA.ACTIVITY_ORDER.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join("");
    const ofCompany = $("ofCompany");
    if (ofCompany) {
      const comps = listaCompanhias();
      ofCompany.innerHTML = comps.map(c => `<option value="${esc(c.nome)}">${esc(c.nome)}</option>`).join("");
    }
    $("ofTeam").innerHTML = SCHEMA.EQUIPES.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
  }

  function driveBadgeHtml(item) {
    if (item.deleted) return `<span class="pill-badge red">Excluído</span>`;
    if (item.driveStatus === "CONCLUIDO" || item.driveStatus === "SINCRONIZADO") {
      if (item.driveUrl) {
        return `<a href="${esc(item.driveUrl)}" target="_blank" rel="noopener" class="pill-badge green" style="text-decoration:none;">Planilha gerada</a>`;
      }
      return `<span class="pill-badge green">Planilha gerada</span>`;
    }
    if (item.driveStatus === "ERRO") {
      return `<span class="pill-badge red" title="${esc(item.driveError || '')}">Erro na geração</span>`;
    }
    return `<span class="pill-badge amber" title="Salvo no backup da Mestra. Gere a planilha do dia na aba Planilhas.">Aguardando geração</span>`;
  }

  // ===== VIEW 1: RESUMO MENSAL =====
  function renderResumoMensal() {
    const team = $("rmFilterTeam").value || "ALL";
    const activity = $("rmFilterActivity").value || "ALL";
    const date = $("rmFilterDate").value || "";
    const company = $("rmFilterCompany") ? ($("rmFilterCompany").value || "ALL") : "ALL";
    const filtered = filterLaunches({ team, activity, date, company, includeDeleted: false });

    const teamTxt = team === "ALL" ? "Todas as equipes" : team;
    $("rmSubtitle").textContent = `${formatMonthLabel(state.month)} · ${teamTxt}`;

    let totalAut = 0, totalOcor = 0, totalRem = 0, totalEf = 0, totalVtr = 0;
    // v3.12: totais do quadro "Resumo operacional"
    let totalDrogasKg = 0, totalMotosRem = 0, totalCaminhoesRem = 0;
    let totalAutEst = 0, totalAutMun = 0, totalArmas = 0, totalProcurados = 0;
    const daysActive = new Set();
    const daysCount = daysInMonth(state.month);
    const byDay = Array.from({ length: daysCount }, () => 0);

    filtered.forEach(item => {
      const v = item.values || {};
      const k = computeLaunchKpis(item);
      totalAut += k.autuacoes;
      totalOcor += k.ocorrencias;
      totalRem += k.veicRem;
      totalEf += k.efetivo;
      totalVtr += k.viaturas;
      // Drogas = peso total (cocaína + crack + maconha + outros, em kg)
      totalDrogasKg += num(v.r111) + num(v.r112) + num(v.r113) + num(v.r114kg);
      totalMotosRem += num(v.r30);
      totalCaminhoesRem += num(v.r32);
      totalAutEst += num(v.r51);
      totalAutMun += num(v.r52);
      totalArmas += num(v.r109);
      totalProcurados += num(v.r91);
      if (item.date && item.date.startsWith(state.month)) {
        daysActive.add(item.date);
        const dayNum = parseInt(item.date.slice(8, 10), 10);
        if (dayNum >= 1 && dayNum <= daysCount) byDay[dayNum - 1] += k.autuacoes;
      }
    });

    $("kpiAutuacoes").textContent = formatInt(totalAut);
    $("kpiOcorrencias").textContent = formatInt(totalOcor);

    // v3.12: quadro "Resumo operacional" (respeita os filtros da tela)
    $("roDrogas").textContent = `${formatDec(totalDrogasKg)} kg`;
    $("roVeicRem").textContent = formatInt(totalRem);
    $("roMotosRem").textContent = formatInt(totalMotosRem);
    $("roCaminhoesRem").textContent = formatInt(totalCaminhoesRem);
    $("roAutEstaduais").textContent = formatInt(totalAutEst);
    $("roAutMunicipais").textContent = formatInt(totalAutMun);
    $("roArmas").textContent = formatInt(totalArmas);
    $("roProcurados").textContent = formatInt(totalProcurados);

    $("statLancamentos").textContent = formatInt(filtered.length);
    $("statDias").textContent = `${daysActive.size} / ${daysCount}`;
    $("statEfetivo").textContent = formatInt(totalEf);
    $("statViaturas").textContent = formatInt(totalVtr);
    $("chartDaysPill").textContent = `${daysCount} dias`;

    renderDailyChart(byDay, daysCount);
    renderLaunchTableRows($("rmRecentBody"), filtered.slice(0, 8), "Nenhum lançamento encontrado no período.");
  }

  function renderDailyChart(byDay, daysCount) {
    const maxVal = Math.max(0, ...byDay);
    const chartEl = $("dailyChart");
    const axisLabels = [1, 5, 10, 15, 20, 25, daysCount];

    let html = `
      <div class="chart-yaxis">
        <span>${formatInt(maxVal)}</span>
        <span>0</span>
      </div>
    `;

    byDay.forEach((val, idx) => {
      const day = idx + 1;
      const pct = maxVal > 0 ? Math.max(3, Math.round((val / maxVal) * 100)) : 0;
      const showLabel = axisLabels.includes(day) ? String(day).padStart(2, "0") : "";
      html += `
        <div class="chart-bar-col">
          <div class="chart-tooltip">Dia ${String(day).padStart(2, "0")}: ${formatInt(val)} autuações</div>
          <div class="chart-bar ${val === 0 ? "zero" : ""}" style="height:${val === 0 ? 2 : pct}%;"></div>
          ${showLabel ? `<span class="chart-xlabel">${showLabel}</span>` : ""}
        </div>
      `;
    });

    chartEl.innerHTML = html;
  }

  function canDeleteLaunch(item) {
    if (!item || item.deleted) return false;
    return isAdmin() || (state.user && state.user.re === item.responsavelRe);
  }

  function updateBulkDeleteUI(visibleList) {
    const btn = $("btnDeleteSelectedLaunches");
    const selectAll = $("lcSelectAll");
    if (!btn) return;
    const count = state.selectedLaunchIds.size;
    btn.textContent = `Excluir selecionados (${count})`;
    btn.classList.toggle("hidden", count === 0);
    if (selectAll) {
      const deletable = (visibleList || []).filter(canDeleteLaunch);
      selectAll.disabled = deletable.length === 0;
      selectAll.checked = deletable.length > 0 && deletable.every(x => state.selectedLaunchIds.has(x.id));
    }
  }

  function renderLaunchTableRows(tbody, list, emptyMsg, opts = {}) {
    const selectable = Boolean(opts.selectable);
    const cols = selectable ? 7 : 6;
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="${cols}"><div class="empty-state">${esc(emptyMsg)}</div></td></tr>`;
      if (selectable) updateBulkDeleteUI(list);
      return;
    }

    tbody.innerHTML = list.map(item => {
      const k = computeLaunchKpis(item);
      const metaSub = `${item.company || "2ª Cia"} · ${item.operation} · ${item.shift}${item.deleted ? " · Excluído" : ""}`;
      const respSub = `${item.responsavelRe} · ${formatDateTimeBr(item.updatedAt || item.createdAt)}`;
      const deletable = canDeleteLaunch(item);
      const checked = state.selectedLaunchIds.has(item.id) ? "checked" : "";
      const checkCell = selectable
        ? `<td>${deletable ? `<input type="checkbox" class="lc-row-check" data-select-launch="${esc(item.id)}" ${checked} />` : ""}</td>`
        : "";
      return `
        <tr>
          ${checkCell}
          <td>
            <div class="cell-main">${formatDateBr(item.date)}</div>
            <div class="cell-sub">${esc(metaSub)}</div>
          </td>
          <td>${esc(item.team)}</td>
          <td>
            <div class="cell-main">${esc(item.responsavelNome)}</div>
            <div class="cell-sub">${esc(respSub)}</div>
          </td>
          <td><strong>${formatInt(k.autuacoes)}</strong></td>
          <td>${driveBadgeHtml(item)}</td>
          <td style="text-align:right;">
            <button class="link-action" type="button" data-detail-id="${esc(item.id)}">Ver detalhes</button>
          </td>
        </tr>
      `;
    }).join("");

    if (selectable) updateBulkDeleteUI(list);
  }

  // ===== VIEW 2: RESUMO GERAL =====
  function renderResumoGeral() {
    const team = $("rgFilterTeam").value || "ALL";
    const date = $("rgFilterDate").value || "";
    const company = $("rgFilterCompany") ? ($("rgFilterCompany").value || "ALL") : "ALL";
    const filtered = filterLaunches({ team, activity: "ALL", date, company, includeDeleted: false });

    const teamTxt = team === "ALL" ? "Todas as equipes" : team;
    const dateTxt = date ? ` · ${formatDateBr(date)}` : "";
    $("rgSubtitle").textContent = `${formatMonthLabel(state.month)} · ${teamTxt}${dateTxt}`;

    const grouped = {};
    SCHEMA.ACTIVITY_ORDER.forEach(op => {
      grouped[op] = {
        count: 0, autuacoes: 0, veicFisc: 0, ocorrencias: 0, veicRem: 0, values: {}
      };
    });

    filtered.forEach(item => {
      // v3.12: RDA das equipes DEJEM/DELEGADA (acesso sem login) conta nas linhas e
      // cartões DEJEM/DELEGADA do Resumo Geral — e não na linha RDA
      const ef = atividadeEfetiva(item);
      const op = SCHEMA.ATIVIDADES[ef] ? ef : "OPERAÇÃO DIVERSA";
      const g = grouped[op];
      const k = computeLaunchKpis(item);
      g.count += 1;
      g.autuacoes += k.autuacoes;
      g.veicFisc += k.veicFisc;
      g.ocorrencias += k.ocorrencias;
      g.veicRem += k.veicRem;
      Object.entries(item.values || {}).forEach(([mid, val]) => {
        g.values[mid] = (g.values[mid] || 0) + num(val);
      });
    });

    $("rgSummaryBody").innerHTML = SCHEMA.ACTIVITY_ORDER.map(op => {
      const g = grouped[op];
      const color = SCHEMA.ATIVIDADE_CORES[op] || "#6b7280";
      return `
        <tr style="cursor:pointer;" data-expand-op="${esc(op)}">
          <td>
            <span class="act-dot" style="background:${color};"></span>
            <strong>${esc(op)}</strong>
          </td>
          <td>${formatInt(g.count)}</td>
          <td>${formatInt(g.autuacoes)}</td>
          <td>${formatInt(g.veicFisc)}</td>
          <td>${formatInt(g.ocorrencias)}</td>
          <td>${formatInt(g.veicRem)}</td>
        </tr>
      `;
    }).join("");

    $("rgActivityCards").innerHTML = SCHEMA.ACTIVITY_ORDER.map(op => {
      const g = grouped[op];
      const cfg = SCHEMA.ATIVIDADES[op];
      const color = cfg.color || "#6b7280";
      const isOpen = state.expandedActivities.has(op);

      let bodyHtml = "";
      if (isOpen) {
        bodyHtml = `<div class="activity-acc-body">` + cfg.sections.map(sec => {
          const rows = sec.fields.map(f => {
            const val = f.autoTotal
              ? (SCHEMA.TOTAIS[f.id] || []).reduce((s, pid) => s + num(g.values[pid]), 0)
              : num(g.values[f.id]);
            const label = f.sheetLabel || f.label;
            return `<div class="ind-row"><span>${esc(label)}</span><strong>${formatInt(val)}</strong></div>`;
          }).join("");
          return `<div class="ind-section-title">${esc(sec.title)}</div>${rows}`;
        }).join("") + `</div>`;
      }

      return `
        <div id="acc-${esc(op.replace(/\W+/g, "_"))}" class="activity-acc-card" style="border-left-color:${color};">
          <button class="activity-acc-head" type="button" data-toggle-op="${esc(op)}">
            <div class="activity-acc-title">
              <span class="act-dot" style="background:${color};margin-right:0;"></span>
              <span>${esc(op)}</span>
            </div>
            <div class="activity-acc-meta">${formatInt(g.count)} ${g.count === 1 ? "lançamento" : "lançamentos"}</div>
          </button>
          ${bodyHtml}
        </div>
      `;
    }).join("");
  }

  // ===== VIEW 3: NOVO LANÇAMENTO / EDIÇÃO =====
  function startNewLaunch() {
    try {
    state.editingLaunch = null;
    state.formValues = {};
    state.formBos = [];
    $("nlEyebrow").textContent = "REGISTRO DA EQUIPE";
    $("nlTitle").textContent = "Novo lançamento";
    $("nlSub").textContent = "Informe apenas os resultados deste serviço.";
    $("btnCancelEdit").classList.add("hidden");
    $("fOperation").disabled = false;

    $("fDate").value = todayIso();
    const compUser = state.user && state.user.companhia ? state.user.companhia : "2ª Cia";
    if ($("fCompany")) {
      $("fCompany").value = compUser;
      $("fCompany").disabled = !isAdmin();
    }
    populateTeamOptions($("fTeam"), compUser);
    $("fTeam").value = (state.user && equipesDe(compUser).includes(state.user.team)) ? state.user.team : "ADM";
    $("fOperation").value = "RDA";
    $("fShift").value = "";
    $("fStartTime").value = "";
    $("fEndTime").value = "";
    $("fLocation").value = "";
    $("fArea").value = `1º BPTran / ${compUser}`;
    $("fOsNumber").value = "";
    $("fNotes").value = "";
    $("metricSearch").value = "";

    loadDraftForCurrentOp();
    } catch (err) {
      // Nunca deixa o clique morrer: abre a tela e mostra o motivo
      toast("Aba abriu, mas houve erro ao preparar o formulário: " + err.message);
    }
    setView("novo-lancamento");
  }

  function startEditLaunch(launch) {
    state.editingLaunch = launch;
    state.formValues = { ...(launch.values || {}) };
    state.formBos = (launch.bo || []).map(b => ({ ...b }));

    $("nlEyebrow").textContent = "RETIFICAÇÃO DE ENVIO";
    $("nlTitle").textContent = `Editar lançamento · ${formatDateBr(launch.date)}`;
    $("nlSub").textContent = `Editando envio de ${launch.responsavelNome} (${launch.team} · ${launch.operation}).`;
    $("btnCancelEdit").classList.remove("hidden");

    $("fDate").value = launch.date || todayIso();
    if ($("fCompany")) {
      $("fCompany").value = launch.company || (state.user && state.user.companhia) || "2ª Cia";
      $("fCompany").disabled = !isAdmin();
    }
    populateTeamOptions($("fTeam"), $("fCompany") ? $("fCompany").value : "");
    $("fTeam").value = launch.team || "ADM";
    $("fOperation").value = launch.operation || "RDA";
    $("fOperation").disabled = true; // preserva chave única no Sheets diário
    $("fShift").value = launch.shift || "";
    $("fStartTime").value = launch.startTime || "";
    $("fEndTime").value = launch.endTime || "";
    $("fLocation").value = launch.location || "";
    $("fArea").value = launch.area || "";
    $("fOsNumber").value = launch.osNumber || "";
    $("fNotes").value = launch.notes || "";
    $("metricSearch").value = "";

    setView("novo-lancamento");
  }

  function draftStorageKey(op) {
    const re = state.user ? state.user.re : "anon";
    return `${LS_DRAFT_PREFIX}${re}_${op}`;
  }

  function saveDraft() {
    if (state.editingLaunch || state.view !== "novo-lancamento") return;
    const op = $("fOperation").value || "RDA";
    try {
      localStorage.setItem(draftStorageKey(op), JSON.stringify({
        date: $("fDate").value,
        team: $("fTeam").value,
        shift: $("fShift").value,
        startTime: $("fStartTime").value,
        endTime: $("fEndTime").value,
        location: $("fLocation").value,
        area: $("fArea").value,
        osNumber: $("fOsNumber").value,
        notes: $("fNotes").value,
        values: state.formValues,
        bo: state.formBos
      }));
    } catch (e) {}
  }

  function loadDraftForCurrentOp() {
    if (state.editingLaunch) return;
    const op = $("fOperation").value || "RDA";
    try {
      const raw = localStorage.getItem(draftStorageKey(op));
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d.date) $("fDate").value = d.date;
      if (d.team) $("fTeam").value = d.team;
      if (d.shift) $("fShift").value = d.shift;
      if (d.startTime) $("fStartTime").value = d.startTime;
      if (d.endTime) $("fEndTime").value = d.endTime;
      if (d.location) $("fLocation").value = d.location;
      if (d.area) $("fArea").value = d.area;
      if (d.osNumber) $("fOsNumber").value = d.osNumber;
      if (d.notes) $("fNotes").value = d.notes;
      state.formValues = d.values || {};
      state.formBos = Array.isArray(d.bo) ? d.bo : [];
    } catch (e) {}
  }

  function clearDraftForCurrentOp() {
    const op = $("fOperation").value || "RDA";
    try { localStorage.removeItem(draftStorageKey(op)); } catch (e) {}
  }

  function isDejemDelegadaTeam(team) {
    return /^DEJEM\b/i.test(String(team || "")) || /^DELEGADA\b/i.test(String(team || ""));
  }

  // Roteamento DEJEM/DELEGADA: em lançamentos RDA dessas equipes, somente os indicadores
  // do conjunto oficial (SCHEMA.DEJEM_DELEGADA_RDA_ALLOWED — espelho do Codigo.gs) são
  // enviados ao Sheets. Antes este conjunto existia no schema mas nunca era usado, e o
  // servidor descartava silenciosamente todo campo fora da lista oficial.
  function sectionsFor(op, team) {
    const cfg = SCHEMA.ATIVIDADES[op] || SCHEMA.ATIVIDADES["RDA"];
    if (op !== "RDA" || !isDejemDelegadaTeam(team)) return cfg.sections;
    const allowed = SCHEMA.DEJEM_DELEGADA_RDA_ALLOWED;
    const filtered = cfg.sections
      .map(sec => ({ title: sec.title, fields: sec.fields.filter(f => allowed.has(f.id)) }))
      .filter(sec => sec.fields.length > 0);
    return filtered.length ? filtered : cfg.sections;
  }

  function applyTeamShiftRules() {
    const team = $("fTeam").value;
    const op = $("fOperation").value;
    const isDejemTeam = /^DEJEM\b/i.test(team);
    const isDelegadaTeam = /^DELEGADA\b/i.test(team);

    // Sugere turno automático se compatível com equipe DEJEM/DELEGADA
    if (isDejemTeam || isDelegadaTeam) {
      if (/noturn/i.test(team)) $("fShift").value = "Noturno";
      else if (/vespert/i.test(team)) $("fShift").value = "Vespertino";
      else if (/matut/i.test(team)) $("fShift").value = "Matutino";
    }

    const showRouting = op === "RDA" && (isDejemTeam || isDelegadaTeam);
    $("routingHint").classList.toggle("hidden", !showRouting);

    // No roteamento DEJEM/DELEGADA remove do rascunho valores fora da lista oficial
    if (showRouting) {
      const allowed = SCHEMA.DEJEM_DELEGADA_RDA_ALLOWED;
      Object.keys(state.formValues).forEach(id => {
        if (!allowed.has(id)) delete state.formValues[id];
      });
    }

    const cfg = SCHEMA.ATIVIDADES[op] || SCHEMA.ATIVIDADES["RDA"];
    $("osNumberWrap").classList.toggle("hidden", !cfg.hasOsNumber);
    // Nas operações, estes campos preenchem o cabeçalho da coluna na planilha diária
    const precisaCabecalho = op !== "RDA" && !cfg.requiresShift3;
    document.querySelectorAll("[data-req-op]").forEach(el => el.classList.toggle("hidden", !precisaCabecalho));
    document.querySelectorAll("[data-req-loc]").forEach(el => el.classList.toggle("hidden", !precisaCabecalho || !!cfg.hasOsNumber));
    $("btnAddBo").classList.toggle("hidden", !cfg.supportsBo);
    if (!cfg.supportsBo) state.formBos = [];
  }

  function recalcFormTotals() {
    Object.entries(SCHEMA.TOTAIS).forEach(([totalId, partIds]) => {
      const sum = partIds.reduce((acc, pid) => acc + num(state.formValues[pid]), 0);
      state.formValues[totalId] = sum;
      const inp = document.querySelector(`[data-metric-id="${totalId}"]`);
      if (inp) inp.value = sum > 0 ? String(sum) : "0";
    });
  }

  function renderLaunchFormView() {
    if (!isAdmin()) {
      $("fDate").max = todayIso();
    } else {
      $("fDate").removeAttribute("max");
    }

    applyTeamShiftRules();
    renderMetricSections();
    renderBoRows();
  }

  function renderMetricSections() {
    const op = $("fOperation").value || "RDA";
    const team = $("fTeam").value || "";
    const cfg = SCHEMA.ATIVIDADES[op] || SCHEMA.ATIVIDADES["RDA"];
    const sections = sectionsFor(op, team);
    const q = norm($("metricSearch").value);

    recalcFormTotals();

    $("metricHelperText").innerHTML = `Campos da atividade <strong>${esc(op)}</strong>. Todos os indicadores são opcionais: preencha apenas o que tiver resultado — campo vazio é tratado como zero. Totais são calculados automaticamente.`;

    let totalFilled = 0;
    const html = sections.map((sec, idx) => {
      const secKey = `${op}::${sec.title}`;
      const matchingFields = sec.fields.filter(f => !q || norm(f.label).includes(q) || norm(sec.title).includes(q));
      if (q && !matchingFields.length) return "";

      let secFilled = 0;
      sec.fields.forEach(f => {
        if (!f.lockedInRda && state.formValues[f.id] !== undefined && state.formValues[f.id] !== "") {
          secFilled++;
          if (!f.autoTotal) totalFilled++;
        }
      });

      const isCollapsed = !q && state.collapsedSections.has(secKey);
      const bodyHtml = isCollapsed ? "" : `
        <div class="form-section-grid">
          ${matchingFields.map(f => {
            const val = state.formValues[f.id] !== undefined ? state.formValues[f.id] : "";
            const isLocked = !!f.lockedInRda || !!f.autoTotal;
            const subNote = f.lockedInRda
              ? `<div class="metric-item-sub">Não precisa preencher (somado das operações)</div>`
              : f.autoTotal
                ? `<div class="metric-item-sub">Calculado automaticamente</div>`
                : "";
            return `
              <div class="metric-item ${isLocked ? "locked" : ""}">
                <div>
                  <div class="metric-item-label">${esc(f.label)}</div>
                  ${subNote}
                </div>
                <input
                  class="input metric-num-input"
                  data-metric-id="${esc(f.id)}"
                  type="number"
                  min="0"
                  step="${f.step || "1"}"
                  ${isLocked ? "readonly tabindex='-1'" : ""}
                  placeholder="${f.lockedInRda ? "—" : "0"}"
                  value="${f.lockedInRda ? "" : esc(val)}"
                />
              </div>
            `;
          }).join("")}
        </div>
      `;

      return `
        <div class="form-section-box">
          <button class="form-section-head" type="button" data-toggle-sec="${esc(secKey)}">
            <span>${isCollapsed ? "▸" : "▾"} ${esc(sec.title)}</span>
            <span class="pill-badge">${secFilled} / ${sec.fields.length}</span>
          </button>
          ${bodyHtml}
        </div>
      `;
    }).join("");

    $("metricSectionsWrap").innerHTML = html || `<div class="empty-state">Nenhum indicador encontrado para "${esc($("metricSearch").value)}".</div>`;
    $("filledCountBadge").textContent = `${totalFilled} ${totalFilled === 1 ? "campo preenchido" : "campos preenchidos"}`;
  }

  function renderBoRows() {
    const op = $("fOperation").value || "RDA";
    const cfg = SCHEMA.ATIVIDADES[op] || SCHEMA.ATIVIDADES["RDA"];
    const wrap = $("boListWrap");
    if (!cfg.supportsBo) {
      wrap.innerHTML = "";
      return;
    }
    if (!state.formBos.length) {
      wrap.innerHTML = `<p class="page-sub" style="margin-bottom:8px;">Nenhum BO / BOPM adicionado. Clique em "+ Adicionar BO / BOPM" se houver ocorrência — ela vai para o quadro de BOs da aba RDA da ${esc(($("fCompany") && $("fCompany").value) || "companhia")}.</p>`;
      return;
    }
    wrap.innerHTML = state.formBos.map((b, i) => `
      <div class="bo-row" data-bo-index="${i}">
        <div class="field-group">
          <label class="field-label">VTR</label>
          <input class="input" data-bo-field="vehicle" type="text" placeholder="Ex.: T-01215" value="${esc(b.vehicle || "")}" />
        </div>
        <div class="field-group">
          <label class="field-label">Talão</label>
          <input class="input" data-bo-field="ticket" type="text" placeholder="Ex.: 05359" value="${esc(b.ticket || "")}" />
        </div>
        <div class="field-group">
          <label class="field-label">Natureza / BOPC</label>
          <input class="input" data-bo-field="nature" type="text" placeholder="Ex.: L-12 ou BOPC QR3947" value="${esc(b.nature || "")}" />
        </div>
        <div class="field-group">
          <label class="field-label">DP / Destino</label>
          <input class="input" data-bo-field="station" type="text" placeholder="Ex.: 89º DP NOC" value="${esc(b.station || "")}" />
        </div>
        <button class="btn btn-danger btn-sm" type="button" data-remove-bo="${i}">Remover</button>
      </div>
    `).join("");
  }

  function collectCleanValues(op, team) {
    const cfg = SCHEMA.ATIVIDADES[op] || SCHEMA.ATIVIDADES["RDA"];
    const routingAllowed = (op === "RDA" && isDejemDelegadaTeam(team))
      ? SCHEMA.DEJEM_DELEGADA_RDA_ALLOWED
      : null;
    const allowed = new Set();
    cfg.sections.forEach(s => s.fields.forEach(f => {
      if (!f.lockedInRda && !f.autoTotal && (!routingAllowed || routingAllowed.has(f.id))) allowed.add(f.id);
    }));
    const clean = {};
    allowed.forEach(id => {
      const raw = state.formValues[id];
      if (raw !== undefined && raw !== "") {
        const n = Number(raw);
        if (Number.isFinite(n) && n >= 0) clean[id] = n;
      }
    });
    return clean;
  }

  function validateLaunchForm() {
    const date = $("fDate").value;
    const team = $("fTeam").value;
    const shift = $("fShift").value;
    const op = $("fOperation").value;

    if (!date) return "Informe a data de início do serviço.";
    if (!isAdmin() && date > todayIso()) {
      return "Somente administradores podem lançar datas futuras.";
    }
    if (!team) return "Selecione a equipe / pelotão.";
    if (!shift) return "Selecione o turno do serviço.";

    const cfg = SCHEMA.ATIVIDADES[op];
    if (cfg && cfg.requiresShift3 && !["Matutino", "Vespertino", "Noturno"].includes(shift)) {
      return `Para ${op}, selecione o turno Matutino, Vespertino ou Noturno.`;
    }

    if (cfg && op !== "RDA" && !cfg.requiresShift3) {
      if (cfg.hasOsNumber && !$("fOsNumber").value.trim()) return "Informe o número da Ordem de Serviço.";
      if (!cfg.hasOsNumber && !$("fLocation").value.trim()) return "Informe o local / endereço da operação.";
      if (!$("fArea").value.trim()) return "Informe o batalhão de área / CPA.";
      if (!$("fStartTime").value || !$("fEndTime").value) return "Informe o horário inicial e o final da operação.";
    }

    // Indicadores numéricos são todos opcionais: campo vazio é tratado como zero.
    // Preencha apenas o que tiver resultado.
    return null;
  }

  function buildWhatsappText(item) {
    const op = item.operation;
    const cfg = SCHEMA.ATIVIDADES[op] || SCHEMA.ATIVIDADES["RDA"];
    const vals = item.values || {};
    const lines = [
      item.version > 1 ? "RDA DIÁRIO — RETIFICADO" : "RDA DIÁRIO",
      `Data: ${formatDateBr(item.date)}`,
      `Companhia: ${item.company || "2ª Cia"}`,
      `Equipe: ${item.team}`,
      `Turno: ${item.shift}`,
      `Atividade: ${op}`,
      `Responsável: ${item.responsavelNome} (${item.responsavelRe})`
    ];
    if (item.startTime || item.endTime) lines.push(`Horário: ${item.startTime || "--:--"} às ${item.endTime || "--:--"}`);
    if (item.location) lines.push(`Local: ${item.location}`);
    if (item.area) lines.push(`Área/CPA: ${item.area}`);
    if (item.osNumber) lines.push(`OS Nº: ${item.osNumber}`);

    cfg.sections.forEach(sec => {
      const secLines = [];
      sec.fields.forEach(f => {
        const v = f.autoTotal
          ? (SCHEMA.TOTAIS[f.id] || []).reduce((s, pid) => s + num(vals[pid]), 0)
          : num(vals[f.id]);
        if (v > 0) secLines.push(`${f.sheetLabel || f.label}: ${v}`);
      });
      if (secLines.length) {
        lines.push("", sec.title.toUpperCase(), ...secLines);
      }
    });

    if (Array.isArray(item.bo) && item.bo.length) {
      lines.push("", "OCORRÊNCIAS / BOs:");
      item.bo.forEach(b => {
        lines.push(`- VTR: ${b.vehicle || "-"} | Talão: ${b.ticket || "-"} | Nat: ${b.nature || "-"} | DP: ${b.station || "-"}${b.bopc ? ` | BOPC: ${b.bopc}` : ""}`);
      });
    }
    if (item.notes && item.notes.trim()) {
      lines.push("", "OBSERVAÇÕES:", item.notes.trim());
    }
    return lines.join("\n");
  }

  async function copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    }
  }

  // ===== VIEW 4: LANÇAMENTOS =====
  function renderLancamentos() {
    const team = $("lcFilterTeam").value || "ALL";
    const activity = $("lcFilterActivity").value || "ALL";
    const date = $("lcFilterDate").value || "";
    const search = $("lcSearch").value || "";
    const showDeleted = $("lcShowDeleted").checked;
    const company = $("lcFilterCompany") ? ($("lcFilterCompany").value || "ALL") : "ALL";

    const deletedCount = state.launches.filter(x => x.deleted).length;
    $("lcDeletedLabel").textContent = `Mostrar lançamentos excluídos (${deletedCount})`;

    const filtered = filterLaunches({ team, activity, date, search, company, includeDeleted: showDeleted });
    $("lcCountTitle").textContent = `${filtered.length} ${filtered.length === 1 ? "lançamento encontrado" : "lançamentos encontrados"}`;
    $("lcMonthPill").textContent = formatMonthLabel(state.month);

    const validIds = new Set(filtered.filter(canDeleteLaunch).map(x => x.id));
    Array.from(state.selectedLaunchIds).forEach(id => {
      if (!validIds.has(id)) state.selectedLaunchIds.delete(id);
    });

    renderLaunchTableRows($("lcTableBody"), filtered, "Nenhum lançamento encontrado com esses filtros.", { selectable: true });
  }

  function openDetailModal(launchId) {
    const item = state.launches.find(x => x.id === launchId);
    if (!item) return;

    const cfg = SCHEMA.ATIVIDADES[item.operation] || SCHEMA.ATIVIDADES["RDA"];
    const vals = item.values || {};

    $("detailTitle").textContent = `${item.operation} · ${formatDateBr(item.date)}`;
    $("detailSub").textContent = `${item.team} · ${item.shift} · Enviado por ${item.responsavelNome} (${item.responsavelRe})`;

    let body = `
      <div class="form-grid-2" style="margin-bottom:14px;">
        <div><strong>Local:</strong> ${esc(item.location || "—")}</div>
        <div><strong>Área/CPA:</strong> ${esc(item.area || "—")}</div>
        <div><strong>Horário:</strong> ${esc(item.startTime && item.endTime ? `${item.startTime} às ${item.endTime}` : "—")}</div>
        <div><strong>Drive:</strong> ${driveBadgeHtml(item)}</div>
      </div>
    `;

    // Lançamentos feitos pelo acesso sem login (Delegada/Dejem)
    if (item.origem === "SEM_LOGIN" || item.idEscala) {
      body += `
        <div class="auth-alert info" style="margin-bottom:14px;">
          <strong>Acesso sem login (Delegada/Dejem)</strong> — identificação declarada pelo responsável.<br />
          ID da escala: <strong>${esc(item.idEscala || "—")}</strong>
          ${item.pelotao ? ` · Equipe / pelotão: <strong>${esc(item.pelotao)}</strong>` : ""}
        </div>
      `;
    }

    if (item.driveError) {
      body += `<div class="auth-alert error">Motivo no Drive: ${esc(item.driveError)}</div>`;
    }

    const filledHtml = cfg.sections.map(sec => {
      const rows = sec.fields.map(f => {
        const v = f.autoTotal
          ? (SCHEMA.TOTAIS[f.id] || []).reduce((s, pid) => s + num(vals[pid]), 0)
          : num(vals[f.id]);
        if (!v) return "";
        return `<div class="ind-row"><span>${esc(f.sheetLabel || f.label)}</span><strong>${formatInt(v)}</strong></div>`;
      }).filter(Boolean).join("");
      return rows ? `<div class="ind-section-title">${esc(sec.title)}</div>${rows}` : "";
    }).filter(Boolean).join("");

    body += filledHtml || `<p class="page-sub">Todos os indicadores numéricos estão zerados.</p>`;

    if (item.bo && item.bo.length) {
      body += `<div class="ind-section-title">BOs / BOPMs</div>` + item.bo.map(b =>
        `<div class="ind-row"><span>VTR ${esc(b.vehicle)} · Talão ${esc(b.ticket)} · ${esc(b.nature)}${b.bopc ? ` · BOPC ${esc(b.bopc)}` : ""}</span><strong>${esc(b.station)}</strong></div>`
      ).join("");
    }
    if (item.notes) {
      body += `<div class="ind-section-title">Observações</div><p class="page-sub">${esc(item.notes)}</p>`;
    }

    const waText = buildWhatsappText(item);
    body += `<div class="ind-section-title">Resumo para WhatsApp</div><div class="pre-whatsapp">${esc(waText)}</div>`;
    $("detailBody").innerHTML = body;

    const canEdit = !item.deleted && (isAdmin() || (state.user && state.user.re === item.responsavelRe && (Date.now() - new Date(item.createdAt).getTime()) < 24 * 3600 * 1000));
    const canDelete = !item.deleted && (isAdmin() || (state.user && state.user.re === item.responsavelRe));

    const actions = [
      `<button class="btn btn-secondary" type="button" id="mdlCopyWa">Copiar texto</button>`,
      `<button class="btn btn-wa" type="button" id="mdlShareWa">WhatsApp</button>`
    ];
    if (!item.deleted && item.driveStatus !== "CONCLUIDO" && isAdmin()) {
      actions.push(`<button class="btn btn-secondary" type="button" id="mdlRetryDrive">Gerar planilha do dia</button>`);
    }
    if (canEdit) {
      actions.push(`<button class="btn btn-primary" type="button" id="mdlEdit">Editar</button>`);
    }
    if (canDelete) {
      actions.push(`<button class="btn btn-danger" type="button" id="mdlDelete">Excluir</button>`);
    }

    $("detailActions").innerHTML = actions.join("");
    $("detailModal").classList.remove("hidden");

    $("mdlCopyWa").onclick = async () => {
      await copyToClipboard(waText);
      toast("Resumo copiado.");
    };
    $("mdlShareWa").onclick = () => {
      window.open("https://wa.me/?text=" + encodeURIComponent(waText), "_blank");
    };
    if ($("mdlRetryDrive")) {
      $("mdlRetryDrive").onclick = async () => {
        try {
          const r = await apiCall("syncDayToSheet", { date: item.date, company: item.company });
          toast(`Planilha do dia gerada (${r.synced || 0} lançamento(s)).`);
          $("detailModal").classList.add("hidden");
          await refreshAllData();
        } catch (err) { toast(err.message); }
      };
    }
    if ($("mdlEdit")) {
      $("mdlEdit").onclick = () => {
        $("detailModal").classList.add("hidden");
        startEditLaunch(item);
      };
    }
    if ($("mdlDelete")) {
      $("mdlDelete").onclick = async () => {
        if (!confirm("Excluir este lançamento? Os valores também serão estornados da planilha diária.")) return;
        try {
          await apiCall("deleteLaunch", { id: item.id });
          toast("Lançamento excluído e planilha diária atualizada.");
          $("detailModal").classList.add("hidden");
          await refreshAllData();
        } catch (err) { toast(err.message); }
      };
    }
  }

  // ===== VIEW 5: POLICIAIS (ADMIN) =====
  function renderOfficers() {
    const q = norm($("officerSearch").value);
    const filtered = state.officers.filter(o => {
      if (!q) return true;
      return norm(`${o.name} ${o.re} ${o.team} ${o.email} ${o.role}`).includes(q);
    });

    $("officerCountLabel").textContent = `${filtered.length} de ${state.officers.length} policiais`;

    if (!filtered.length) {
      $("officersBody").innerHTML = `<tr><td colspan="6"><div class="empty-state">Nenhum policial encontrado.</div></td></tr>`;
      return;
    }

    $("officersBody").innerHTML = filtered.map(o => `
      <tr>
        <td>
          <div class="cell-main">${esc(o.name)}</div>
          <div class="cell-sub">${esc(o.role)}${o.mustChangePassword ? " · Trocar senha no login" : ""}</div>
        </td>
        <td>${esc(o.re)}</td>
        <td>
          <div class="cell-main">${esc(o.team)}</div>
          <div class="cell-sub">${esc(o.companhia || "2ª Cia")}</div>
        </td>
        <td>${esc(o.email || "—")}</td>
        <td>
          <span class="pill-badge ${o.active ? "green" : "red"}">${o.active ? "Ativo" : "Inativo"}</span>
        </td>
        <td>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button class="link-action" type="button" data-edit-officer="${esc(o.id)}">Editar cadastro</button>
            <button class="link-action" type="button" data-reset-officer="${esc(o.id)}">Redefinir senha</button>
            <button class="link-action ${o.active ? "danger" : ""}" type="button" data-toggle-officer="${esc(o.id)}">
              ${o.active ? "Desativar" : "Reativar"}
            </button>
          </div>
        </td>
      </tr>
    `).join("");
  }

  function openOfficerModal(officer = null) {
    $("ofId").value = officer ? officer.id : "";
    $("ofName").value = officer ? officer.name : "";
    $("ofRe").value = officer ? officer.re : "";
    $("ofEmail").value = officer ? (officer.email || "") : "";
    $("ofTeam").value = officer ? officer.team : "ADM";
    if ($("ofCompany")) $("ofCompany").value = officer ? (officer.companhia || "2ª Cia") : "2ª Cia";
    $("ofRole").value = officer ? officer.role : "Policial";
    $("ofPass").value = "";

    if (officer) {
      $("officerModalTitle").textContent = "Editar policial";
      $("officerModalSub").textContent = "Atualize nome, identificação, e-mail, equipe ou perfil.";
      $("ofPassWrap").classList.add("hidden");
      $("ofPass").required = false;
      $("ofSubmitBtn").textContent = "Salvar alterações";
    } else {
      $("officerModalTitle").textContent = "Cadastrar policial";
      $("officerModalSub").textContent = "Crie uma identificação individual e uma senha temporária.";
      $("ofPassWrap").classList.remove("hidden");
      $("ofPass").required = true;
      $("ofSubmitBtn").textContent = "Cadastrar policial";
    }

    $("officerModal").classList.remove("hidden");
  }

  // ===== VIEW 6: PLANILHAS DIÁRIAS =====
  function renderPlanilhas() {
    const ymCode = state.month.replace("-", "_");
    $("cfgMonthCode").textContent = ymCode;
    if ($("cfgFolderId")) $("cfgFolderId").value = state.monthConfig.folderId || "";
    if ($("cfgTemplateId")) $("cfgTemplateId").value = state.monthConfig.templateId || CFG.TEMPLATE_SPREADSHEET_ID || "";
    if ($("cfgMonthlyTemplateId")) $("cfgMonthlyTemplateId").value = state.monthConfig.monthlyTemplateId || "";
    if ($("cfgMonthLabel")) $("cfgMonthLabel").textContent = formatMonthLabel(state.month);
    const comps = listaCompanhias();
    const sel = $("selDailyCompany");
    if (sel) {
      const prev = sel.value || state.dailyCompany || (state.user && state.user.companhia) || comps[0].nome;
      sel.innerHTML = comps.map(c => `<option value="${esc(c.nome)}">${esc(c.nome)}</option>`).join("");
      if (comps.some(c => c.nome === prev)) sel.value = prev;
      state.dailyCompany = sel.value;
    }
    renderCompanyConfig();
    const mensalInfo = state.monthlyInfo;
    if ($("monthlyStatus")) {
      $("monthlyStatus").textContent = mensalInfo
        ? `Planilha mensal pronta: ${mensalInfo.nome} (${mensalInfo.dias || 0} dia(s), ${mensalInfo.lancamentos || 0} lançamento(s)).`
        : "Clique em 'Baixar mensal (.xlsx)' para baixar os dados compilados do mês selecionado.";
    }

    const tbody = $("dailySheetsBody");
    if (!state.dailySheets.length) {
      tbody.innerHTML = `<tr><td colspan="5"><div class="empty-state">Nenhum lançamento registrado neste mês ainda. Assim que o primeiro policial enviar um resultado, o dia aparecerá aqui para gerar a planilha.</div></td></tr>`;
      return;
    }

    tbody.innerHTML = state.dailySheets.map(d => {
      const status = d.notGenerated
        ? `<span class="pill-badge amber">Não gerada</span>`
        : d.stale
          ? `<span class="pill-badge red">Desatualizada</span>`
          : `<span class="pill-badge green">Em dia</span>`;

      const linkHtml = d.spreadsheetUrl
        ? `<a href="${esc(d.spreadsheetUrl)}" target="_blank" rel="noopener" class="link-action">${esc(d.spreadsheetName || "Abrir no Google Sheets")}</a>`
        : `<span class="page-sub">—</span>`;

      const btnGerar = `<button class="btn btn-primary btn-sm" type="button" data-generate-day="${esc(d.date)}">${d.notGenerated ? "Gerar planilha do dia" : "Atualizar planilha"}</button>`;
      const btnBaixar = d.notGenerated
        ? `<button class="btn btn-secondary btn-sm" type="button" data-download-day="${esc(d.date)}" title="Gera e baixa a planilha do dia em .xlsx">Baixar (.xlsx)</button>`
        : `<button class="btn btn-secondary btn-sm" type="button" data-download-day="${esc(d.date)}">Baixar (.xlsx)</button>`;
      const btnCsv = `<button class="btn btn-secondary btn-sm" type="button" data-download-day-csv="${esc(d.date)}" title="Baixa os dados do dia em CSV (abre no Excel)">Baixar (CSV)</button>`;

      return `
        <tr>
          <td><strong>${formatDateBr(d.date)}</strong></td>
          <td>${linkHtml}</td>
          <td>${formatInt(d.totalCount)}</td>
          <td>${status}</td>
          <td>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${btnGerar}
              ${btnBaixar}
              ${btnCsv}
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }

  // Companhias: modelo diário e pasta no Drive de cada companhia (em branco = padrão do mês)
  function renderCompanyConfig() {
    const tbody = $("companyConfigBody");
    if (!tbody) return;
    const comps = listaCompanhias();
    tbody.innerHTML = comps.map(c => {
      const draft = state.companyDrafts[c.nome] || {};
      const tpl = draft.templateId !== undefined ? draft.templateId : (c.templateId || "");
      const fol = draft.folderId !== undefined ? draft.folderId : (c.folderId || "");
      return `
        <tr data-company-row="${esc(c.nome)}">
          <td><strong>${esc(c.nome)}</strong></td>
          <td><input class="input" type="text" data-company-field="templateId" value="${esc(tpl)}" placeholder="ID modelo diário (opcional)" aria-label="ID do modelo diário — ${esc(c.nome)}" /></td>
          <td><input class="input" type="text" data-company-field="folderId" value="${esc(fol)}" placeholder="ID pasta Drive (opcional)" aria-label="ID da pasta no Drive — ${esc(c.nome)}" /></td>
          <td><button class="btn btn-secondary btn-sm" type="button" data-save-company="${esc(c.nome)}">Salvar</button></td>
        </tr>
      `;
    }).join("");
  }

  // Verificação dos IDs: mostra qual modelo/pasta cada companhia usa e se o ID abre corretamente
  async function runTemplateCheck(btn) {
    const box = $("templateCheckResult");
    if (!box) return;
    const label = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Verificando..."; }
    box.classList.remove("hidden");
    box.innerHTML = `<p class="page-sub">Abrindo cada planilha modelo e pasta no Drive… isso pode levar alguns segundos.</p>`;
    try {
      const res = await apiCall("checkTemplates", { month: state.month });
      const itens = res.itens || [];
      const erros = itens.filter(i => i.ok === false).length;
      const avisos = itens.filter(i => i.ok && i.avisos && i.avisos.length).length;
      const statusHtml = i => {
        if (i.ok === false) return `<span class="pill-badge red">Erro</span><div class="cell-sub tpl-check-msg">${esc(i.erro || "")}</div>`;
        if (i.ok === null) return `<span class="pill-badge amber">Não configurado</span>`;
        const av = (i.avisos || []).map(a => `<div class="cell-sub tpl-check-msg">⚠ ${esc(a)}</div>`).join("");
        return `<span class="pill-badge ${av ? "amber" : "green"}">${av ? "OK com aviso" : "OK"}</span>${av}`;
      };
      box.innerHTML = `
        <div class="auth-alert ${erros ? "error" : avisos ? "info" : "success"}" style="margin:0 0 10px;">
          ${erros ? `${erros} ID(s) com erro — corrija antes de lançar nessas companhias.` : avisos ? "Todos os IDs abrem, mas há avisos para conferir." : "Todos os IDs estão corretos."}
          Mês verificado: <strong>${esc(formatMonthLabel(res.month || state.month))}</strong>.
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Companhia</th><th>Item</th><th>Arquivo / pasta encontrado</th><th>ID usado</th><th>Resultado</th></tr></thead>
            <tbody>
              ${itens.map(i => `
                <tr>
                  <td><strong>${esc(i.grupo)}</strong></td>
                  <td>${esc(i.item)}</td>
                  <td>${esc(i.nome || "—")}</td>
                  <td><code class="tpl-check-id">${esc(i.id || "—")}</code></td>
                  <td>${statusHtml(i)}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>`;
    } catch (err) {
      box.innerHTML = `<div class="auth-alert error" style="margin:0;">${esc(err.message)}</div>`;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = label; }
    }
  }

  function openChangePasswordModal(forced) {
    $("cpCurrent").value = "";
    $("cpNew").value = "";
    $("cpConfirm").value = "";
    $("cpCurrentWrap").classList.toggle("hidden", !!forced);
    $("cpCurrent").required = !forced;
    $("cpCloseBtn").classList.toggle("hidden", !!forced);
    $("cpTitle").textContent = forced ? "Defina sua senha pessoal" : "Alterar minha senha";
    $("cpSub").textContent = forced
      ? "Você entrou com uma senha temporária. Cadastre sua nova senha para continuar."
      : "Escolha uma nova senha com pelo menos 6 caracteres.";
    $("changePassModal").classList.remove("hidden");
  }

  function openDayExportModal() {
    const team = $("rmFilterTeam").value || "ALL";
    const activity = $("rmFilterActivity").value || "ALL";
    const date = $("rmFilterDate").value || "";
    const company = $("rmFilterCompany") ? ($("rmFilterCompany").value || "ALL") : "ALL";
    const filtered = filterLaunches({ team, activity, date, company, includeDeleted: false });

    const title = date ? `Resumo do dia ${formatDateBr(date)}` : `Resumo de ${formatMonthLabel(state.month)}`;
    let aut = 0, fisc = 0, rem = 0, ocor = 0, ef = 0, vtr = 0;
    filtered.forEach(item => {
      const k = computeLaunchKpis(item);
      aut += k.autuacoes; fisc += k.veicFisc; rem += k.veicRem; ocor += k.ocorrencias; ef += k.efetivo; vtr += k.viaturas;
    });

    const summaryTxt = [
      `RDA · 1º BPTRAN — ${title.toUpperCase()}`,
      `Filtro companhia: ${company === "ALL" ? "Todas" : company} | Equipe: ${team === "ALL" ? "Todas" : team} | Atividade: ${activity === "ALL" ? "Todas" : activity}`,
      `Lançamentos: ${filtered.length}`,
      `Autuações: ${aut}`,
      `Veículos fiscalizados: ${fisc}`,
      `Veículos removidos: ${rem}`,
      `Ocorrências atendidas: ${ocor}`,
      `Efetivo empregado (soma): ${ef} | Viaturas: ${vtr}`
    ].join("\n");

    $("detailTitle").textContent = title;
    $("detailSub").textContent = `${filtered.length} lançamentos considerados no filtro atual`;
    $("detailBody").innerHTML = `<div class="pre-whatsapp">${esc(summaryTxt)}</div>`;
    $("detailActions").innerHTML = `
      <button class="btn btn-secondary" type="button" id="expCopyBtn">Copiar resumo</button>
      <button class="btn btn-wa" type="button" id="expWaBtn">WhatsApp</button>
      <button class="btn btn-primary" type="button" id="expCsvBtn">Baixar CSV</button>
    `;
    $("detailModal").classList.remove("hidden");

    $("expCopyBtn").onclick = async () => { await copyToClipboard(summaryTxt); toast("Resumo copiado."); };
    $("expWaBtn").onclick = () => { window.open("https://wa.me/?text=" + encodeURIComponent(summaryTxt), "_blank"); };
    $("expCsvBtn").onclick = () => {
      const headers = ["Data", "Equipe", "Turno", "Atividade", "Responsável", "RE", "Autuações", "Veículos Fiscalizados", "Veículos Removidos", "Ocorrências", "Efetivo"];
      const rows = filtered.map(it => {
        const k = computeLaunchKpis(it);
        return [it.date, it.team, it.shift, it.operation, it.responsavelNome, it.responsavelRe, k.autuacoes, k.veicFisc, k.veicRem, k.ocorrencias, k.efetivo]
          .map(x => `"${String(x == null ? "" : x).replaceAll('"', '""')}"`).join(";");
      });
      const csv = "\uFEFF" + headers.join(";") + "\n" + rows.join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `RDA_2CIA_${date || state.month}.csv`;
      a.click();
    };
  }

  // ===== DOWNLOADS (planilha do dia .xlsx / dados do mês .csv) =====
  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function downloadDayXlsx(date, btn) {
    const label = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Preparando..."; }
    try {
      const res = await apiCall("exportDayXlsx", { date, company: state.dailyCompany });
      if (!res.base64) throw new Error("Resposta sem arquivo do servidor.");
      const bin = atob(res.base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      triggerDownload(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), res.filename || ("RDA_2CIA_" + date + ".xlsx"));
      toast("Planilha do dia baixada (.xlsx).");
      await refreshAllData();
    } catch (err) {
      // Fallback: oferece o download em CSV (sempre funciona, sai dos dados do backup)
      const querCsv = confirm("O download da planilha formatada (.xlsx) falhou:\n" + err.message + "\n\nBaixar os dados do dia em CSV (abre no Excel)?");
      if (querCsv) await downloadDayCsv(date, null);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = label; }
    }
  }

  async function downloadMonthCsv(btn) {
    const label = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Preparando..."; }
    try {
      const res = await apiCall("exportMonthCsv", { month: state.month });
      if (!res.csv) throw new Error("Resposta sem dados do servidor.");
      triggerDownload(new Blob(["\uFEFF" + res.csv], { type: "text/csv;charset=utf-8;" }), res.filename || ("RDA_2CIA_DADOS_" + state.month + ".csv"));
      toast("Dados do mês baixados (CSV — abre no Excel).");
    } catch (err) {
      toast(err.message);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = label; }
    }
  }

  async function downloadDayCsv(date, btn) {
    const label = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Preparando..."; }
    try {
      const res = await apiCall("exportDayCsv", { date, company: state.dailyCompany });
      if (!res.csv) throw new Error("Resposta sem dados do servidor.");
      triggerDownload(new Blob(["\uFEFF" + res.csv], { type: "text/csv;charset=utf-8;" }), res.filename || ("RDA_2CIA_DADOS_" + date + ".csv"));
      toast("Dados do dia baixados (CSV — abre no Excel).");
    } catch (err) {
      toast(err.message);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = label; }
    }
  }

  // ===== EVENTOS =====
  function bindEvents() {
    // Login & Auth
    $("btnShowReset").onclick = () => {
      state.resetPending = false;
      $("resetStep2").classList.add("hidden");
      $("btnResetSubmit").textContent = "Enviar código por e-mail";
      switchAuthMode("resetForm");
    };
    $("btnBackFromReset").onclick = () => switchAuthMode("loginForm");
    if ($("btnShowRegister")) {
      $("btnShowRegister").onclick = () => {
        state.registerPending = false;
        if ($("btnRegSubmit")) $("btnRegSubmit").textContent = "Concluir cadastro";
        switchAuthMode("registerForm");
      };
    }
    if ($("btnBackFromRegister")) {
      $("btnBackFromRegister").onclick = () => switchAuthMode("loginForm");
    }
    $("btnShowConfig").onclick = () => {
      $("cfgWebappUrl").value = getWebappUrl();
      $("configUrlModal").classList.remove("hidden");
    };

    $("loginForm").onsubmit = async (e) => {
      e.preventDefault();
      showAuthAlert("");
      const btn = $("btnLogin");
      btn.disabled = true;
      try {
        const res = await apiCall("login", {
          re: $("loginRe").value.trim(),
          password: $("loginPass").value
        }, { skipAuth: true });
        saveSession(res.token, res.user);
        $("loginPass").value = "";
        await enterApp();
      } catch (err) {
        showAuthAlert(err.message, "error");
      } finally {
        btn.disabled = false;
      }
    };

    function isPmEmail(email) {
      return /^[^\s@]+@policiamilitar\.sp\.gov\.br$/i.test(String(email || "").trim());
    }

    ["regName", "ofName", "regRe", "loginRe", "resetRe", "ofRe"].forEach((id) => {
      const el = $(id);
      if (el) {
        el.addEventListener("input", () => {
          const start = el.selectionStart;
          const end = el.selectionEnd;
          el.value = el.value.toUpperCase();
          if (typeof start === "number" && typeof end === "number") {
            el.setSelectionRange(start, end);
          }
        });
      }
    });

    $("resetForm").onsubmit = async (e) => {
      e.preventDefault();
      showAuthAlert("");
      const btn = $("btnResetSubmit");
      btn.disabled = true;
      try {
        if (!state.resetPending) {
          const resetEmail = $("resetEmail").value.trim().toLowerCase();
          if (!isPmEmail(resetEmail)) {
            throw new Error("Informe um e-mail institucional válido (@policiamilitar.sp.gov.br).");
          }
          await apiCall("requestPasswordReset", {
            re: $("resetRe").value.trim(),
            email: resetEmail
          }, { skipAuth: true });
          state.resetPending = true;
          $("resetStep2").classList.remove("hidden");
          $("btnResetSubmit").textContent = "Redefinir senha agora";
          showAuthAlert("Se o RE e o e-mail conferirem, enviamos um código de 6 dígitos para o seu e-mail.", "success");
        } else {
          await apiCall("confirmPasswordReset", {
            re: $("resetRe").value.trim(),
            email: $("resetEmail").value.trim(),
            code: $("resetCode").value.trim(),
            newPassword: $("resetNewPass").value
          }, { skipAuth: true });
          showAuthAlert("Senha redefinida com sucesso! Faça login com a nova senha.", "success");
          setTimeout(() => switchAuthMode("loginForm"), 1400);
        }
      } catch (err) {
        showAuthAlert(err.message, "error");
      } finally {
        btn.disabled = false;
      }
    };

    if ($("registerForm")) {
      $("registerForm").onsubmit = async (e) => {
        e.preventDefault();
        showAuthAlert("");
        const btn = $("btnRegSubmit");
        btn.disabled = true;
        try {
          const regName = $("regName").value.trim().toUpperCase();
          const regEmail = $("regEmail").value.trim().toLowerCase();
          const pass = $("regPass").value;
          const confirmPass = $("regPassConfirm").value;

          if (!isPmEmail(regEmail)) {
            throw new Error("O cadastro aceita apenas e-mail institucional @policiamilitar.sp.gov.br.");
          }
          if (pass.length < 6) {
            throw new Error("A senha deve ter pelo menos 6 caracteres.");
          }
          if (pass !== confirmPass) {
            throw new Error("A confirmação de senha não confere.");
          }

          $("regName").value = regName;
          await apiCall("register", {
            name: regName,
            re: $("regRe").value.trim(),
            email: regEmail,
            password: pass
          }, { skipAuth: true });

          $("registerForm").reset();
          showAuthAlert("Cadastro concluído! Aguarde o Administrador ativar o seu acesso na aba Policiais.", "success");
          setTimeout(() => switchAuthMode("loginForm"), 2200);
        } catch (err) {
          showAuthAlert(err.message, "error");
        } finally {
          btn.disabled = false;
        }
      };
    }

    // Header / Sidebar / Nav
    $("mobileMenuBtn").onclick = () => $("sidebar").classList.toggle("open");
    $("btnLogout").onclick = () => { tryServerLogout(); clearSession(); showAuthScreen("Você saiu do sistema.", "info"); };
    $("btnSwitchUser").onclick = () => { tryServerLogout(); clearSession(); showAuthScreen("Entre com o usuário desejado.", "info"); };
    $("userProfileBtn").onclick = () => openChangePasswordModal(false);

    $("globalMonthPicker").onchange = async (e) => {
      if (!e.target.value) return;
      state.month = e.target.value;
      await refreshAllData();
    };

    document.querySelectorAll(".nav-item").forEach(btn => {
      btn.onclick = () => {
        if (btn.dataset.view === "novo-lancamento") startNewLaunch();
        else setView(btn.dataset.view);
      };
    });

    document.querySelectorAll("[data-go-new]").forEach(btn => {
      btn.onclick = () => startNewLaunch();
    });

    document.querySelectorAll(".btn-refresh-data").forEach(btn => {
      btn.onclick = () => refreshAllData();
    });

    $("btnViewAllLancamentos").onclick = () => setView("lancamentos");
    $("btnExportDay").onclick = openDayExportModal;

    // Filtros Resumo Mensal (v3.12: filtro de Companhia também re-renderiza a tela — correção)
    ["rmFilterTeam", "rmFilterActivity", "rmFilterDate", "rmFilterCompany"].forEach(id => {
      $(id).onchange = renderResumoMensal;
    });
    $("rmClearFilters").onclick = () => {
      $("rmFilterTeam").value = "ALL";
      $("rmFilterActivity").value = "ALL";
      $("rmFilterDate").value = "";
      if ($("rmFilterCompany")) $("rmFilterCompany").value = "ALL";
      renderResumoMensal();
    };

    // Filtros Resumo Geral (v3.12: filtro de Companhia também re-renderiza a tela — correção)
    ["rgFilterTeam", "rgFilterDate", "rgFilterCompany"].forEach(id => {
      $(id).onchange = renderResumoGeral;
    });
    $("rgClearFilters").onclick = () => {
      $("rgFilterTeam").value = "ALL";
      $("rgFilterDate").value = "";
      if ($("rgFilterCompany")) $("rgFilterCompany").value = "ALL";
      renderResumoGeral();
    };

    $("rgSummaryBody").onclick = (e) => {
      const tr = e.target.closest("[data-expand-op]");
      if (!tr) return;
      const op = tr.dataset.expandOp;
      state.expandedActivities.add(op);
      renderResumoGeral();
      const target = $(`acc-${op.replace(/\W+/g, "_")}`);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "nearest" });
    };

    $("rgActivityCards").onclick = (e) => {
      const btn = e.target.closest("[data-toggle-op]");
      if (!btn) return;
      const op = btn.dataset.toggleOp;
      if (state.expandedActivities.has(op)) state.expandedActivities.delete(op);
      else state.expandedActivities.add(op);
      renderResumoGeral();
    };

    // Filtros Lançamentos
    ["lcFilterCompany", "lcFilterTeam", "lcFilterActivity", "lcFilterDate", "lcShowDeleted"].forEach(id => {
      if ($(id)) $(id).onchange = renderLancamentos;
    });
    $("lcSearch").oninput = renderLancamentos;
    $("lcClearFilters").onclick = () => {
      if ($("lcFilterCompany")) $("lcFilterCompany").value = "ALL";
      $("lcFilterTeam").value = "ALL";
      $("lcFilterActivity").value = "ALL";
      $("lcFilterDate").value = "";
      $("lcSearch").value = "";
      $("lcShowDeleted").checked = false;
      state.selectedLaunchIds.clear();
      renderLancamentos();
    };

    if ($("lcSelectAll")) {
      $("lcSelectAll").onchange = (e) => {
        const checked = e.target.checked;
        document.querySelectorAll("#lcTableBody .lc-row-check").forEach(cb => {
          const id = cb.dataset.selectLaunch;
          cb.checked = checked;
          if (checked) state.selectedLaunchIds.add(id);
          else state.selectedLaunchIds.delete(id);
        });
        const visible = filterLaunches({
          company: $("lcFilterCompany") ? ($("lcFilterCompany").value || "ALL") : "ALL",
          team: $("lcFilterTeam").value || "ALL",
          activity: $("lcFilterActivity").value || "ALL",
          date: $("lcFilterDate").value || "",
          search: $("lcSearch").value || "",
          includeDeleted: $("lcShowDeleted").checked
        });
        updateBulkDeleteUI(visible);
      };
    }

    $("lcTableBody").addEventListener("change", (e) => {
      const cb = e.target.closest(".lc-row-check");
      if (!cb) return;
      const id = cb.dataset.selectLaunch;
      if (cb.checked) state.selectedLaunchIds.add(id);
      else state.selectedLaunchIds.delete(id);
      const visible = filterLaunches({
        company: $("lcFilterCompany") ? ($("lcFilterCompany").value || "ALL") : "ALL",
        team: $("lcFilterTeam").value || "ALL",
        activity: $("lcFilterActivity").value || "ALL",
        date: $("lcFilterDate").value || "",
        search: $("lcSearch").value || "",
        includeDeleted: $("lcShowDeleted").checked
      });
      updateBulkDeleteUI(visible);
    });

    if ($("btnDeleteSelectedLaunches")) {
      $("btnDeleteSelectedLaunches").onclick = async () => {
        const ids = Array.from(state.selectedLaunchIds);
        if (!ids.length) return;
        if (!confirm(`Excluir ${ids.length} lançamento(s) selecionado(s)? Os valores também serão estornados da planilha diária.`)) return;
        const btn = $("btnDeleteSelectedLaunches");
        btn.disabled = true;
        let okCount = 0;
        let lastErr = "";
        for (const id of ids) {
          try {
            await apiCall("deleteLaunch", { id });
            state.selectedLaunchIds.delete(id);
            okCount++;
          } catch (err) {
            lastErr = err.message || String(err);
          }
        }
        btn.disabled = false;
        if (okCount > 0) {
          toast(`${okCount} lançamento(s) excluído(s) e estornado(s) da planilha.`);
          await refreshAllData();
        }
        if (lastErr) {
          toast(`Erro ao excluir: ${lastErr}`);
        }
      };
    }

    // Ver detalhes (delegado para tabelas)
    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-detail-id]");
      if (btn) openDetailModal(btn.dataset.detailId);
      const closeTarget = e.target.closest("[data-close-modal]");
      if (closeTarget) $(closeTarget.dataset.closeModal).classList.add("hidden");
    });

    // Formulário de lançamento
    if ($("fCompany")) {
      $("fCompany").onchange = () => {
        // Equipes por companhia: mantém a equipe escolhida se ela existir na nova companhia
        const equipeAnterior = $("fTeam").value;
        populateTeamOptions($("fTeam"), $("fCompany").value);
        const opcoes = Array.from($("fTeam").options).map(o => o.value);
        $("fTeam").value = opcoes.includes(equipeAnterior) ? equipeAnterior : "";
        // Batalhão de área padrão acompanha a companhia ("1º BPTran / 3ª Cia")
        if (/^1º BPTran \/ /.test($("fArea").value || "")) $("fArea").value = `1º BPTran / ${$("fCompany").value}`;
        applyTeamShiftRules();
        renderLaunchFormView();
      };
    }
    $("fTeam").onchange = () => {
      applyTeamShiftRules();
      // Re-renderiza os indicadores: no roteamento DEJEM/DELEGADA a lista de campos visíveis depende da equipe
      renderLaunchFormView();
      saveDraft();
    };
    $("fOperation").onchange = () => {
      if (!state.editingLaunch) {
        state.formValues = {};
        state.formBos = [];
        loadDraftForCurrentOp();
      }
      renderLaunchFormView();
    };
    ["fDate", "fShift", "fStartTime", "fEndTime", "fLocation", "fArea", "fOsNumber", "fNotes"].forEach(id => {
      $(id).addEventListener("input", saveDraft);
      $(id).addEventListener("change", saveDraft);
    });

    $("metricSearch").oninput = renderMetricSections;

    $("metricSectionsWrap").addEventListener("input", (e) => {
      const inp = e.target.closest("[data-metric-id]");
      if (!inp) return;
      const id = inp.dataset.metricId;
      state.formValues[id] = inp.value;
      recalcFormTotals();
      const op = $("fOperation").value;
      let filled = 0;
      sectionsFor(op, $("fTeam").value).forEach(s => s.fields.forEach(f => {
        if (!f.lockedInRda && !f.autoTotal && state.formValues[f.id] !== undefined && state.formValues[f.id] !== "") filled++;
      }));
      $("filledCountBadge").textContent = `${filled} ${filled === 1 ? "campo preenchido" : "campos preenchidos"}`;
      saveDraft();
    });

    $("metricSectionsWrap").addEventListener("click", (e) => {
      const head = e.target.closest("[data-toggle-sec]");
      if (!head) return;
      const k = head.dataset.toggleSec;
      if (state.collapsedSections.has(k)) state.collapsedSections.delete(k);
      else state.collapsedSections.add(k);
      renderMetricSections();
    });

    $("btnAddBo").onclick = () => {
      state.formBos.push({ vehicle: "", ticket: "", nature: "", station: "" });
      renderBoRows();
      saveDraft();
    };

    $("boListWrap").addEventListener("input", (e) => {
      const row = e.target.closest("[data-bo-index]");
      if (!row) return;
      const idx = Number(row.dataset.boIndex);
      const field = e.target.dataset.boField;
      if (state.formBos[idx] && field) {
        state.formBos[idx][field] = e.target.value;
        saveDraft();
      }
    });

    $("boListWrap").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-remove-bo]");
      if (!btn) return;
      state.formBos.splice(Number(btn.dataset.removeBo), 1);
      renderBoRows();
      saveDraft();
    });

    $("btnClearDraft").onclick = () => {
      if (!confirm("Limpar todos os valores preenchidos neste formulário?")) return;
      state.formValues = {};
      state.formBos = [];
      $("fNotes").value = "";
      clearDraftForCurrentOp();
      renderLaunchFormView();
      toast("Campos limpos.");
    };

    $("btnCancelEdit").onclick = () => {
      state.editingLaunch = null;
      setView("lancamentos");
    };

    $("btnCopyWhats").onclick = async () => {
      const op = $("fOperation").value;
      const tmp = {
        version: state.editingLaunch ? state.editingLaunch.version + 1 : 1,
        date: $("fDate").value,
        team: $("fTeam").value,
        shift: $("fShift").value,
        operation: op,
        startTime: $("fStartTime").value,
        endTime: $("fEndTime").value,
        location: $("fLocation").value.trim(),
        area: $("fArea").value.trim(),
        osNumber: $("fOsNumber").value.trim(),
        notes: $("fNotes").value.trim(),
        bo: state.formBos,
        values: collectCleanValues(op, $("fTeam").value),
        responsavelNome: state.user ? state.user.name : "",
        responsavelRe: state.user ? state.user.re : ""
      };
      await copyToClipboard(buildWhatsappText(tmp));
      toast("Texto copiado para WhatsApp.");
    };

    $("launchForm").onsubmit = async (e) => {
      e.preventDefault();
      const errMsg = validateLaunchForm();
      if (errMsg) {
        toast(errMsg);
        return;
      }

      const op = $("fOperation").value;
      const team = $("fTeam").value;
      const company = $("fCompany") ? $("fCompany").value : (state.user && state.user.companhia) || "2ª Cia";
      const isDejemOrDelegadaRda = op === "RDA" && (/^DEJEM\b/i.test(team) || /^DELEGADA\b/i.test(team));

      const btn = $("btnSubmitLaunch");
      btn.disabled = true;
      btn.textContent = "Enviando e sincronizando...";

      try {
        const cleanBo = state.formBos.filter(b => b.vehicle || b.ticket || b.nature || b.station);
        const payload = {
          id: state.editingLaunch ? state.editingLaunch.id : undefined,
          version: state.editingLaunch ? (state.editingLaunch.version + 1) : 1,
          date: $("fDate").value,
          team,
          company,
          shift: $("fShift").value,
          operation: op,
          startTime: $("fStartTime").value,
          endTime: $("fEndTime").value,
          location: $("fLocation").value.trim(),
          area: $("fArea").value.trim(),
          osNumber: $("fOsNumber").value.trim(),
          notes: $("fNotes").value.trim(),
          bo: cleanBo,
          routingVersion: isDejemOrDelegadaRda ? 1 : undefined,
          values: collectCleanValues(op, team)
        };

        const res = await apiCall("submitLaunch", { registro: payload });
        clearDraftForCurrentOp();
        state.editingLaunch = null;
        const mesEnviado = payload.date.slice(0, 7);
        if (mesEnviado !== state.month) state.launches = [];
        state.month = mesEnviado;
        $("globalMonthPicker").value = state.month;
        // v3.10: mostra o lançamento na hora; a lista completa atualiza em segundo plano
        if (res.launch && res.launch.id) {
          state.launches = [res.launch, ...(state.launches || []).filter(l => l.id !== res.launch.id)];
        }
        refreshAllData({ light: true });

        if (res.driveError) {
          toast("Lançamento salvo no backup, mas houve aviso na geração: " + res.driveError);
        } else {
          toast("Lançamento salvo e gravado na planilha do dia.");
        }
        setView("lancamentos");
        if (res.launch && res.launch.id) openDetailModal(res.launch.id);
      } catch (err) {
        toast(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "Enviar e sincronizar planilha";
      }
    };

    // Policiais (Admin)
    $("officerSearch").oninput = renderOfficers;
    $("btnOpenNewOfficer").onclick = () => openOfficerModal(null);

    $("officersBody").onclick = async (e) => {
      const editId = e.target.closest("[data-edit-officer]")?.dataset.editOfficer;
      const resetId = e.target.closest("[data-reset-officer]")?.dataset.resetOfficer;
      const toggleId = e.target.closest("[data-toggle-officer]")?.dataset.toggleOfficer;

      if (editId) {
        const off = state.officers.find(o => o.id === editId);
        if (off) openOfficerModal(off);
      } else if (resetId) {
        const off = state.officers.find(o => o.id === resetId);
        if (!off) return;
        $("raUserId").value = off.id;
        $("raNewPass").value = "";
        $("resetAdminSub").textContent = `Policial: ${off.name} (${off.re})`;
        $("resetAdminModal").classList.remove("hidden");
      } else if (toggleId) {
        const off = state.officers.find(o => o.id === toggleId);
        if (!off) return;
        const actionTxt = off.active ? "desativar" : "reativar";
        if (!confirm(`Deseja ${actionTxt} o acesso de ${off.name}?`)) return;
        try {
          await apiCall("toggleOfficerActive", { id: off.id, active: !off.active });
          toast(`Acesso ${off.active ? "desativado" : "reativado"}.`);
          await refreshAllData();
        } catch (err) { toast(err.message); }
      }
    };

    $("officerForm").onsubmit = async (e) => {
      e.preventDefault();
      const id = $("ofId").value;
      const ofEmail = $("ofEmail").value.trim().toLowerCase();
      if (ofEmail && !isPmEmail(ofEmail)) {
        toast("Utilize apenas e-mail institucional @policiamilitar.sp.gov.br.");
        return;
      }
      const payload = {
        id: id || undefined,
        name: $("ofName").value.trim().toUpperCase(),
        re: $("ofRe").value.trim(),
        email: ofEmail,
        team: $("ofTeam").value,
        company: $("ofCompany") ? $("ofCompany").value : undefined,
        role: $("ofRole").value,
        password: id ? undefined : $("ofPass").value
      };
      try {
        await apiCall("saveOfficer", payload);
        $("officerModal").classList.add("hidden");
        toast(id ? "Cadastro atualizado." : "Policial cadastrado!");
        await refreshAllData();
      } catch (err) { toast(err.message); }
    };

    $("resetAdminForm").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await apiCall("adminResetPassword", {
          id: $("raUserId").value,
          newPassword: $("raNewPass").value
        });
        $("resetAdminModal").classList.add("hidden");
        toast("Senha temporária atualizada.");
        await refreshAllData();
      } catch (err) { toast(err.message); }
    };

    $("changePassForm").onsubmit = async (e) => {
      e.preventDefault();
      const np = $("cpNew").value;
      if (np !== $("cpConfirm").value) {
        toast("As novas senhas não conferem.");
        return;
      }
      try {
        await apiCall("changePassword", {
          currentPassword: $("cpCurrent").value,
          newPassword: np
        });
        state.user.mustChangePassword = false;
        saveSession(state.token, state.user);
        $("changePassModal").classList.add("hidden");
        toast("Senha atualizada com sucesso.");
      } catch (err) { toast(err.message); }
    };

    // Planilhas e Configuração
    $("btnOpenConfigModal").onclick = () => {
      $("cfgWebappUrl").value = getWebappUrl();
      $("configUrlModal").classList.remove("hidden");
    };

    $("configUrlForm").onsubmit = async (e) => {
      e.preventDefault();
      const url = $("cfgWebappUrl").value.trim();
      localStorage.setItem(LS_WEBAPP, url);
      try {
        const res = await apiCall("health", {}, { skipAuth: true });
        $("configUrlModal").classList.add("hidden");
        toast(`Conectado com sucesso! (servidor RDA v${res.versao || "?"})`);
      } catch (err) {
        toast("Salvo, mas o teste falhou: " + err.message);
      }
    };

    $("sheetConfigForm").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await apiCall("saveMonthConfig", {
          month: state.month,
          folderId: $("cfgFolderId").value.trim(),
          templateId: $("cfgTemplateId").value.trim(),
          monthlyTemplateId: $("cfgMonthlyTemplateId") ? $("cfgMonthlyTemplateId").value.trim() : ""
        });
        toast("Configuração da pasta e modelo salva.");
        await refreshAllData();
      } catch (err) { toast(err.message); }
    };

    if ($("btnCheckTemplates")) {
      $("btnCheckTemplates").onclick = () => runTemplateCheck($("btnCheckTemplates"));
    }

    if ($("companyConfigBody")) {
      $("companyConfigBody").oninput = (e) => {
        const field = e.target.dataset.companyField;
        const row = e.target.closest("[data-company-row]");
        if (!field || !row) return;
        const nome = row.dataset.companyRow;
        state.companyDrafts[nome] = state.companyDrafts[nome] || {};
        state.companyDrafts[nome][field] = e.target.value;
      };
      $("companyConfigBody").onclick = async (e) => {
        const btn = e.target.closest("[data-save-company]");
        if (!btn) return;
        const nome = btn.dataset.saveCompany;
        const row = btn.closest("[data-company-row]");
        const templateId = row.querySelector('[data-company-field="templateId"]').value.trim();
        const folderId = row.querySelector('[data-company-field="folderId"]').value.trim();
        const label = btn.textContent;
        btn.disabled = true;
        btn.textContent = "Salvando...";
        try {
          const res = await apiCall("saveCompanyConfig", { nome, templateId, folderId });
          delete state.companyDrafts[nome];
          const saved = res.company || { nome, templateId, folderId };
          const idx = state.companies.findIndex(c => c.nome === nome);
          if (idx >= 0) state.companies[idx] = { ...state.companies[idx], ...saved };
          else state.companies = listaCompanhias().map(c => c.nome === nome ? { ...c, ...saved } : c);
          renderCompanyConfig();
          const partes = [];
          partes.push(saved.templateId ? "modelo próprio" : "modelo padrão");
          partes.push(saved.folderId ? `pasta ${res.folderName ? `"${res.folderName}"` : "própria"}` : "pasta padrão");
          toast(`${nome}: configuração salva (${partes.join(" · ")}).`);
        } catch (err) {
          toast(err.message);
          btn.disabled = false;
          btn.textContent = label;
        }
      };
    }

    $("dailySheetsBody").onclick = async (e) => {
      const genDate = e.target.closest("[data-generate-day]")?.dataset.generateDay;
      if (genDate) {
        const btn = e.target.closest("[data-generate-day]");
        const label = btn.textContent;
        btn.disabled = true;
        btn.textContent = "Gerando...";
        try {
          const res = await apiCall("syncDayToSheet", { date: genDate, company: state.dailyCompany });
          if (res.erros && res.erros.length) {
            toast(`Planilha gerada com ${res.erros.length} erro(s): ${res.erros[0]}`);
          } else {
            toast(`Planilha de ${formatDateBr(genDate)} gerada (${res.synced || 0} lançamento(s)).`);
          }
          await refreshAllData();
        } catch (err) {
          toast(err.message);
          btn.disabled = false;
          btn.textContent = label;
        }
        return;
      }
      const dlDate = e.target.closest("[data-download-day]")?.dataset.downloadDay;
      if (dlDate) {
        await downloadDayXlsx(dlDate, e.target.closest("[data-download-day]"));
        return;
      }
      const dlCsvDate = e.target.closest("[data-download-day-csv]")?.dataset.downloadDayCsv;
      if (dlCsvDate) {
        await downloadDayCsv(dlCsvDate, e.target.closest("[data-download-day-csv]"));
        return;
      }
    };

    if ($("btnExportMonthCsv")) {
      $("btnExportMonthCsv").onclick = async () => await downloadMonthCsv($("btnExportMonthCsv"));
    }

    if ($("selDailyCompany")) {
      $("selDailyCompany").onchange = async (e) => {
        state.dailyCompany = e.target.value;
        if (isAdmin()) {
          try {
            const sheetRes = await apiCall("listDailySheets", { month: state.month, company: state.dailyCompany });
            state.dailySheets = sheetRes.days || [];
            renderCurrentView();
          } catch (err) { toast(err.message); }
        }
      };
    }

    if ($("btnGenerateMonthly")) {
      $("btnGenerateMonthly").onclick = async () => {
        const btn = $("btnGenerateMonthly");
        btn.disabled = true;
        btn.textContent = "Gerando...";
        try {
          const res = await apiCall("generateMonthly", { month: state.month });
          toast(`Planilha mensal compilada gerada (${res.dias || 0} dias, ${res.lancamentos || 0} lançamento(s)).`);
          await refreshAllData();
        } catch (err) {
          toast(err.message);
        } finally {
          btn.disabled = false;
          btn.textContent = "Gerar planilha mensal";
        }
      };
    }

    if ($("btnDownloadMonthly")) {
      $("btnDownloadMonthly").onclick = async () => {
        const btn = $("btnDownloadMonthly");
        const label = btn.textContent;
        btn.disabled = true;
        btn.textContent = "Preparando...";
        try {
          const res = await apiCall("exportMonthlyXlsx", { month: state.month });
          if (!res.base64) throw new Error("Resposta sem arquivo do servidor.");
          const bin = atob(res.base64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          triggerDownload(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), res.filename || ("RDA_MENSAL_" + state.month + ".xlsx"));
          toast("Planilha mensal baixada (.xlsx).");
        } catch (err) {
          toast(err.message);
        } finally {
          btn.disabled = false;
          btn.textContent = label;
        }
      };
    }
  }

  // ===== INICIALIZAÇÃO =====
  window.addEventListener("DOMContentLoaded", async () => {
    bindEvents();
    if (!getWebappUrl()) {
      setConnStatus("warn", "Web App não configurado");
    }
    if (loadSession()) {
      try {
        const me = await apiCall("me");
        if (me && me.user) {
          saveSession(state.token, me.user);
          await enterApp();
          return;
        }
      } catch (e) {
        clearSession();
      }
    }
    showAuthScreen();
  });
})();
