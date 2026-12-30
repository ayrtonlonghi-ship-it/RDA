(() => {
  "use strict";

  const CFG = window.RDA_CONFIG || {};
  const SCHEMA = window.RDA_SCHEMA;

  const drafts = new Map();
  const LS_SESSION = "rda2cia_session_v1";
  const LS_DRAFT_PREFIX = "rda2cia_draft_v1_";

  // Companhias de reserva — usadas se o schema.js carregado for antigo (cache) ou se
  // a lista não tiver chegado do servidor. Evita que o formulário quebre.
  const COMPANHIAS_FALLBACK = ["1ª Cia", "2ª Cia", "3ª Cia", "4ª Cia", "PTT", "EM"];

  function listaCompanhias() {
    if (state.companies && state.companies.length) return state.companies;
    const base = (SCHEMA && SCHEMA.COMPANHIAS) || COMPANHIAS_FALLBACK;
    return base.map(c => (typeof c === "string" ? { nome: c } : c));
  }


  const MONTH_NAMES = [
    "janeiro", "fevereiro", "março", "abril", "maio", "junho",
    "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"
  ];

  const state = {
    user: null,
    month: currentYearMonth(),
    view: "resumo-mensal",
    companies: [],
    dailyCompany: "",
    launches: [],
    officers: [],
    dailySheets: [],
    editingLaunch: null,
    formValues: {},
    formBos: [],
    expandedActivities: new Set(),
    collapsedSections: new Set(),
    selectedLaunchIds: new Set(),
    launchCursors: [null],
    requestKey: null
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

  function whatsappContact(phone,label) {
    const number = SCHEMA.normalizarTelefone(phone);
    return number
      ? `<a class="officer-contact" href="https://wa.me/${number}" target="_blank" rel="noopener noreferrer" title="Abrir conversa no WhatsApp">${esc(label)}</a>`
      : esc(label);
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

  function setConnStatus(mode, text) {
    const dot = $("connDot");
    const label = $("connLabel");
    if (!dot || !label) return;
    dot.className = "status-dot " + (mode === "ok" ? "" : mode === "err" ? "err" : "warn");
    label.textContent = text;
  }

  // ===== API DO RDA =====
  async function apiCall(action, payload = {}, opts = {}) {
    const canRetry = !opts.retried && (payload.paged === true ||
      (["submitLaunch","submitService"].includes(action) && payload.requestKey && !payload.registro?.id));
    const retry = async () => {
      await new Promise(resolve => setTimeout(resolve, 1200 + Math.random() * 1000));
      return apiCall(action,payload,{...opts,retried:true});
    };
    const body = JSON.stringify({
      action,
      ...payload
    });

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 100000);
    let res;
    try {
      res = await fetch(CFG.API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: controller.signal
      });
    } catch (err) {
      if (canRetry) return retry();
      setConnStatus("err", "Falha de conexão");
      const motivo = err && err.name === "AbortError"
        ? "O servidor do RDA não respondeu a tempo. Tente novamente."
        : "Não foi possível conectar ao servidor do RDA. Verifique a conexão e tente novamente.";
      throw new Error(motivo);
    } finally {
      clearTimeout(timeoutId);
    }

    let data;
    try {
      data = await res.json();
    } catch (err) {
      if (canRetry && [502,503,504].includes(res.status)) return retry();
      throw new Error("Resposta inválida do servidor do RDA.");
    }

    if (!data || !data.ok) {
      if (canRetry && data?.code === "db_busy") return retry();
      if (data && data.code === "unauthorized" && !opts.skipAuth) {
        clearSession();
        showAuthScreen("Sua sessão expirou. Faça login novamente.", "info");
      }
      const error = new Error((data && (data.erro || data.error || data.message)) || "Erro ao processar solicitação.");
      error.code = data?.code;
      throw error;
    }

    setConnStatus("ok", "Banco D1 conectado");
    return data;
  }

  // ===== SESSÃO E AUTENTICAÇÃO =====
  function clearSession() {
    force?.clear();
    orders.clear();
    state.user = null;
    editingOrder = false;
    state.launches = [];
    state.recent = [];
    state.monthly = [];
    state.general = [];
    state.officers = [];
    state.dailySheets = [];
    state.monthlyInfo = null;
    state.editingLaunch = null;
    state.requestKey = null;
    state.selectedLaunchIds.clear();
    drafts.clear();
    serviceOrders = [];
    viewSeq++;
    for (const id of ["lcTableBody","rmRecentBody","officersBody","dailySheetsBody","detailBody","checkBody","stepErr"]) {
      $(id).replaceChildren();
    }
    for (const modal of document.querySelectorAll(".modal-backdrop")) modal.classList.add("hidden");
    try {
      localStorage.removeItem(LS_SESSION);
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(LS_DRAFT_PREFIX)) localStorage.removeItem(key);
      }
    } catch {}
  }

  async function signOut(message) {
    try {
      await apiCall("logout");
      clearSession();
      showAuthScreen(message);
    } catch (err) { toast(err.message); }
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
    ["loginForm", "registerForm", "resetForm"].forEach(id => {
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

  const ADMIN_VIEWS = new Set(["resumo-mensal", "resumo-geral", "policiais", "planilhas", "frota"]);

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

    if (state.user.mustChangePassword) {
      openChangePasswordModal(true);
      return;
    }
    showPending(0);
    if (isAdmin()) {
      $("pendingOnly").value="";
      const user=state.user;
      apiCall("listOfficers",{countOnly:true}).then(r=>{
        if(state.user===user && state.view!=="policiais")showPending(r.pendingCount,r.neverCount);
      }).catch(()=>{});
      setView("resumo-mensal");
    } else {
      startNewLaunch();
    }

  }

  function renderUserHeader() {
    if (!state.user) return;
    const name = state.user.name || "Policial";
    $("userAvatar").textContent = name.trim().charAt(0).toUpperCase() || "P";
    $("userDisplayName").innerHTML = whatsappContact(state.user.phone,name);
    $("userDisplaySub").textContent = `${state.user.re} · ${state.user.isOwner ? "Proprietário" : state.user.role}`;
    $("bannerUserName").innerHTML = `Você está lançando como ${whatsappContact(state.user.phone,name)}`;
    $("bannerUserSub").textContent = `Identificação ${state.user.re} · ${state.user.companhia || ""}`;
  }

  let force;
  function applyRoleVisibility() {
    $("forceNav").classList.toggle("hidden",!force.allowed(state.user));
    const admin = isAdmin();
    $("ordersNav").classList.toggle("hidden",!state.user?.isOwner);
    if (!state.user?.isOwner) orders.clear();
    document.querySelectorAll(".admin-only").forEach(el => {
      el.classList.toggle("hidden", !admin);
    });
    if (!admin && ADMIN_VIEWS.has(state.view)) {
      startNewLaunch();
    }
  }

  // ===== CARREGAMENTO DE DADOS =====
  let viewSeq = 0;
  const refreshAllData = () => loadCurrentView();

  function filters(prefix) {
    return {
      month:state.month,
      company:$(prefix + "FilterCompany")?.value || "ALL",
      team:$(prefix + "FilterTeam")?.value || "ALL",
      activity:$(prefix + "FilterActivity")?.value || "ALL",
      date:$(prefix + "FilterDate")?.value || ""
    };
  }

  async function loadCurrentView(reset = true) {
    const seq = ++viewSeq;
    const view = state.view;
    const current = () => seq === viewSeq;
    if (!state.user || state.user.mustChangePassword) return;
    try {
      if (view === "mapa" || view === "frota") {
        await force.open(view,state.user);
        return;
      }
      if (view === "resumo-mensal" || view === "resumo-geral") {
        const general = view === "resumo-geral";
        const {groups, recent} = await apiCall("getLaunchSummary", {
          ...filters(general ? "rg" : "rm"), summary:general ? "general" : "monthly"
        });
        if (!current()) return;
        if (general) {
          state.general = groups;
          renderResumoGeral();
        } else {
          state.monthly = groups;
          state.recent = recent;
          renderResumoMensal();
        }
      } else if (view === "lancamentos") {
        if (reset) {
          state.launchPage = 0;
          state.launchCursors = [null];
        }
        state.selectedLaunchIds.clear();
        $("lcTableBody").replaceChildren();
        $("lcPageLabel").textContent = "Carregando…";
        $("lcPrev").disabled = $("lcNext").disabled = true;
        const page = await apiCall("listLaunches", {...filters("lc"), search:$("lcSearch").value,
          includeDeleted:$("lcShowDeleted").checked, cursor:state.launchCursors[state.launchPage]});
        if (!current()) return;
        state.launches = page.launches;
        state.launchTotal = page.total;
        state.deletedCount = page.deletedCount;
        state.launchCursors[state.launchPage + 1] = page.next;
        renderLancamentos();
      } else if (view === "policiais") {
        const {officers,pendingCount,neverCount} = await apiCall("listOfficers", {
          company:$("officerCompany").value, search:$("officerSearch").value
        });
        if (current()) {
          showPending(pendingCount,neverCount);
          state.officers = officers;
          renderOfficers();
        }
      } else if (view === "ordens" && state.user.isOwner) {
        await orders.load(state.month,current);
      } else if (view === "planilhas") {
        const company = state.dailyCompany || state.user.companhia;
        const [daily,monthly] = await Promise.all([
          apiCall("listDailySheets", {month:state.month, company}),
          apiCall("getMonthlyInfo", {month:state.month})
        ]);
        if (!current()) return;
        state.dailyCompany = company;
        state.dailySheets = daily.days;
        state.monthlyInfo = monthly.info;
        renderPlanilhas();
      }
    } catch (err) {
      if (current()) toast(err.message);
    }
  }

  // ===== NAVEGAÇÃO =====
  function setView(viewName) {
    if (viewName === "ordens" && !state.user?.isOwner) return;
    if (ADMIN_VIEWS.has(viewName) && !isAdmin()) {
      toast("Acesso restrito ao Administrador.");
      return;
    }
    if (viewName === "mapa" && !force.allowed(state.user)) return;
    if (viewName !== state.view) force.clear();
    state.view = viewName;
    if (viewName === "novo-lancamento") currentStep = state.editingLaunch?"service":"activity";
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
      if (viewName === "novo-lancamento") { viewSeq++; renderCurrentView(); }
      else loadCurrentView();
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

  function populateCompanySelects() {
    const comps = listaCompanhias();
    const compSelects = ["rmFilterCompany", "rgFilterCompany", "lcFilterCompany", "officerCompany", "osCompany"];
    compSelects.forEach(id => {
      const sel = $(id);
      if (!sel) return;
      const prev = sel.value || "ALL";
      sel.innerHTML = `<option value="ALL">Todas as companhias</option>` +
        comps.map(c => `<option value="${esc(c.nome)}">${esc(c.nome)}</option>`).join("");
      sel.value = prev;
    });
  }


  function populateFilterSelects() {
    populateCompanySelects();
    const compSel = $("selDailyCompany");
    if (compSel) {
      const comps = listaCompanhias();
      const prev = compSel.value || state.dailyCompany || (state.user && state.user.companhia) || comps[0].nome;
      compSel.innerHTML = comps.map(c => `<option value="${esc(c.nome)}">${esc(c.nome)}</option>`).join("")+
        '<option value="ALL">Batalhão consolidado</option>';
      if (prev === "ALL" || comps.some(c => c.nome === prev)) compSel.value = prev;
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
    $("rgFilterActivity").innerHTML = $("rmFilterActivity").innerHTML;
    $("fShift").innerHTML = `<option value="">Selecione o turno</option>` +
      SCHEMA.TURNOS.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
    $("fOperation").innerHTML = SCHEMA.ACTIVITY_ORDER.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join("");
    const ofCompany = $("ofCompany");
    if (ofCompany) {
      const comps = listaCompanhias();
      ofCompany.innerHTML = comps.map(c => `<option value="${esc(c.nome)}">${esc(c.nome)}</option>`).join("");
    }
  }

  function launchStatusHtml(item) {
    return item.deleted ? '<span class="pill-badge red">Excluído</span>'
      : '<span class="pill-badge green">Salvo no D1</span>';
  }

  function launchWarningsHtml(item) {
    const warnings = item.deleted ? [] : SCHEMA.avisosLancamento(item);
    return warnings.length ? `<div class="auth-alert info launch-warnings"><strong>Confira o preenchimento</strong>
      <ul>${warnings.map(warning=>`<li>${esc(warning)}</li>`).join("")}</ul></div>` : "";
  }

  function renderLaunchWarnings() {
    $("formLaunchWarnings").innerHTML = launchWarningsHtml({
      startTime:$("fStartTime").value,endTime:$("fEndTime").value,bo:state.formBos
    });
  }

  // ===== VIEW 1: RESUMO MENSAL =====
  function renderResumoMensal() {
    const team = $("rmFilterTeam").value || "ALL";
    const activity = $("rmFilterActivity").value || "ALL";
    const date = $("rmFilterDate").value || "";
    const company = $("rmFilterCompany") ? ($("rmFilterCompany").value || "ALL") : "ALL";
    const filtered = state.monthly || [];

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
      if (item.bucket && item.bucket.startsWith(state.month)) {
        daysActive.add(item.bucket);
        const dayNum = parseInt(item.bucket.slice(8, 10), 10);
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

    $("statLancamentos").textContent = formatInt(filtered.reduce((sum, group) => sum + group.count, 0));
    $("statDias").textContent = `${daysActive.size} / ${daysCount}`;
    $("statEfetivo").textContent = formatInt(totalEf);
    $("statViaturas").textContent = formatInt(totalVtr);
    $("chartDaysPill").textContent = `${daysCount} dias`;

    renderDailyChart(byDay, daysCount);
    renderLaunchTableRows($("rmRecentBody"), state.recent || [], "Nenhum lançamento encontrado no período.");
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

  function ownsLaunch(item) {
    return state.user && (item.responsavelId ? item.responsavelId === state.user.id :
      !item.idEscala && item.responsavelRe === state.user.re);
  }

  function canDeleteLaunch(item) {
    if (!item || item.deleted) return false;
    return isAdmin() || (ownsLaunch(item) && Date.now() - Date.parse(item.createdAt) < 86400000);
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
      const metaSub = `${item.company || "2ª Cia"} · ${launchActivity(item)} · ${item.shift}${item.deleted ? " · Excluído" : ""}`;
      const order = SCHEMA.ATIVIDADES[item.operation]?.hasOsNumber ? " · OS "+(item.osNumber || "a conferir") : "";
      const respSub = `${item.responsavelRe} · ${formatDateTimeBr(item.updatedAt || item.createdAt)}`;
      const deletable = canDeleteLaunch(item);
      const checked = state.selectedLaunchIds.has(item.id) ? "checked" : "";
      const warnings = !item.deleted && SCHEMA.avisosLancamento(item).length;
      const checkCell = selectable
        ? `<td>${deletable ? `<input type="checkbox" class="lc-row-check" data-select-launch="${esc(item.id)}" ${checked} />` : ""}</td>`
        : "";
      return `
        <tr>
          ${checkCell}
          <td>
            <div class="cell-main">${esc(formatDateBr(item.date))}</div>
            <div class="cell-sub">${esc(metaSub + order)}</div>
          </td>
          <td>${esc(launchTeamLabel(item) || "—")}</td>
          <td>
            <div class="cell-main">${whatsappContact(item.responsavelTelefone,item.responsavelNome)}</div>
            <div class="cell-sub">${esc(respSub)}</div>
          </td>
          <td><strong>${formatInt(k.autuacoes)}</strong></td>
          <td>${launchStatusHtml(item)}${warnings ? '<span class="pill-badge amber launch-warning-badge">Conferir preenchimento</span>' : ''}</td>
          <td style="text-align:right;">
            ${selectable && isAdmin() && !item.deleted ? `<button type="button" class="link-action" data-edit-launch="${esc(item.id)}">Editar</button> · ` : ""}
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
    const filtered = state.general || [];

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
      const op = Object.hasOwn(grouped, item.bucket) ? item.bucket : "OPERAÇÃO DIVERSA";
      const g = grouped[op];
      const k = computeLaunchKpis(item);
      g.count += item.count;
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
  // Only new ordinary services can include OS. Saved rows use the existing edit screen.
  let serviceOrders = [];
  const osSections = SCHEMA.ATIVIDADES["OS - Ordens de Serviço"].sections;
  const canCombine = () => !state.editingLaunch && $("fOperation").value === "RDA" && !isDejemDelegadaTeam(routingTeam());
  function shiftSummary(values) {
    const total = key => SCHEMA.TOTAIS[key].reduce((sum,id)=>sum+num(values[id]),0);
    return num(values.r61)+" pessoas abordadas · "+total("r46")+" veículos fiscalizados · "+total("r55")+" autuações";
  }

  function updateServiceTotals() {
    if (!canCombine()) return;
    const combined = {...state.formValues};
    serviceOrders.forEach((order,i)=>{
      for (const [key,value] of Object.entries(order.values)) combined[key] = num(combined[key])+num(value);
      const box = $("serviceOrders").children[i];
      if (!box) return;
      for (const input of box.querySelectorAll("[data-sum]")) {
        input.value = SCHEMA.TOTAIS[input.dataset.sum].reduce((sum,id)=>sum+num(order.values[id]),0);
      }
      for (const section of box.querySelectorAll("details")) {
        const count = [...section.querySelectorAll("[data-os-metric]")].filter(input=>+input.value).length;
        section.querySelector(".pill-badge").textContent = count+(count===1?" preenchido":" preenchidos");
      }
    });
    $("shiftTotal").textContent = "Total do serviço · "+shiftSummary(combined);
  }

  function renderServiceOrders() {
    const visible = canCombine();
    $("osQuestion").classList.toggle("hidden",!visible);
    $("serviceOrders").replaceChildren();
    if (!visible) return;
    const active = !!serviceOrders.length;
    $("osBody").classList.toggle("hidden",!active);
    for (const [id,selected] of [["osYes",active],["osNo",!active]]) {
      $(id).className = "btn btn-sm "+(selected?"btn-primary":"btn-secondary");
      $(id).setAttribute("aria-pressed",selected);
    }
    $("serviceOrders").innerHTML = serviceOrders.map((order,i)=>`
      <div class="service-order" data-order-index="${i}">
        <div class="step-header"><h3>Ordem de serviço ${i+1}</h3>
          <button type="button" class="link-action" data-remove-order>Remover</button></div>
        <div class="form-grid-4">
          ${[["osNumber","Número da OS","text"],["startTime","Horário inicial","time"],["endTime","Horário final","time"],["area","Batalhão de área / CPA","text"]].map(([key,label,type])=>`
          <label class="field-label">${label} <span class="req-star">*</span>
          <input class="input" type="${type}" required data-os-field="${key}" maxlength="200"
            ${key==="osNumber"?'inputmode="numeric" placeholder="XXX/XX/XX"':''} value="${esc(order[key]||'')}"></label>`).join("")}
        </div>
        ${osSections.map((section,index)=>`
          <details class="form-section-box" ${index===0?'open':''}>
            <summary class="form-section-head"><span>${esc(section.title)}</span><span class="pill-badge"></span></summary>
            <div class="form-section-grid">${section.fields.map(f=>`
              <label class="metric-item ${f.autoTotal?'locked':''}">
                <span class="metric-item-label">${esc(f.label)}${f.autoTotal?' · Total automático':''}</span>
                <input class="input metric-num-input" inputmode="numeric" type="number" min="0" max="1000000" step="${f.step||1}" placeholder="0"
                ${f.autoTotal?'readonly data-sum':'data-os-metric'}="${f.id}" value="${esc(String(order.values[f.id]??''))}">
              </label>`).join("")}</div>
          </details>`).join("")}
      </div>`).join("");
    updateServiceTotals();
  }

  function bindServiceOrders() {
    function add() {
      serviceOrders.push({area:"",values:{}});
      renderServiceOrders();
      saveDraft();
      $("serviceOrders").lastElementChild.querySelector("input").focus();
    }
    $("osYes").onclick = ()=>{ if (!serviceOrders.length) add(); };
    $("addOrder").onclick = add;
    $("osNo").onclick = ()=>{
      if (serviceOrders.length && confirm("Remover todas as OS deste formulário? Os resultados do RDA serão mantidos.")) {
        serviceOrders = [];
        renderServiceOrders();
        saveDraft();
      }
    };
    $("serviceOrders").onclick = e=>{
      if (!e.target.closest("[data-remove-order]") || !confirm("Remover esta OS do formulário?")) return;
      serviceOrders.splice(Number(e.target.closest("[data-order-index]").dataset.orderIndex),1);
      renderServiceOrders();
      saveDraft();
    };
    $("serviceOrders").oninput = e=>{
      const input = e.target;
      const order = serviceOrders[input.closest("[data-order-index]").dataset.orderIndex];
      const {osField,osMetric} = input.dataset;
      if (osField==="osNumber") $("fOsNumber").oninput(e);
      if (osField) order[osField] = input.value;
      if (osMetric) {
        if (input.value==="") delete order.values[osMetric];
        else order.values[osMetric] = Number(input.value);
      }
      updateServiceTotals();
      saveDraft();
    };
    $("serviceOrders").addEventListener("invalid",e=>{const d=e.target.closest("details"); if (d) d.open=true;},true);
    $("checkService").onclick = ()=>{
      const rows = ["RDA · "+shiftSummary(state.formValues),
        ...serviceOrders.map((o,i)=>"OS "+(o.osNumber||i+1)+" · "+shiftSummary(o.values)),$("shiftTotal").textContent];
      $("serviceReviewText").textContent = rows.join("\n\n");
      $("serviceReview").showModal();
    };
    $("closeReview").onclick = ()=>$("serviceReview").close();
  }


  let editingOrder = false;
  function startNewLaunch() {
    editingOrder = false;
    $("osOriginal").textContent = "";
    try {
    state.editingLaunch = null;
    state.formValues = {};
    state.formBos = [];
    $("nlEyebrow").textContent = "REGISTRO DO SERVIÇO";
    $("nlTitle").textContent = "Novo lançamento";
    $("nlSub").textContent = "Informe apenas os resultados deste serviço.";
    $("btnCancelEdit").classList.add("hidden");
    $("assignment").classList.add("hidden");$("fVehicle").classList.remove("hidden");
    picked="";mapSeq++;mapKey="";assigned=null;
    drawActivities();
    $("fOperation").disabled = false;
    $("fVehicle").required = true;
    $("vehicleStar").hidden = false;
    $("fVehicle").value = "";

    $("fDate").value = todayIso();
    const compUser = state.user && state.user.companhia ? state.user.companhia : "2ª Cia";
    if ($("fCompany")) {
      $("fCompany").value = compUser;
    }
    $("fOperation").value = "RDA";
    $("fShift").value = "";
    $("fStartTime").value = "";
    $("fEndTime").value = "";
    $("fLocation").value = "";
    $("fArea").value = "";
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
    editingOrder = state.view === "ordens";
    state.editingLaunch = launch;
    state.formValues = { ...(launch.values || {}) };
    state.formBos = (launch.bo || []).map(b => ({ ...b }));

    $("nlEyebrow").textContent = "RETIFICAÇÃO DE ENVIO";
    $("nlTitle").textContent = `Editar lançamento · ${formatDateBr(launch.date)}`;
    $("nlSub").innerHTML = `Editando envio de ${whatsappContact(launch.responsavelTelefone,launch.responsavelNome)} · ${esc(launchActivity(launch))}.`;
    $("btnCancelEdit").classList.remove("hidden");

    $("fDate").value = launch.date || todayIso();
    if ($("fCompany")) {
      $("fCompany").value = launch.company || (state.user && state.user.companhia) || "2ª Cia";
    }
    $("fVehicle").required = Boolean(launch.vehicle);
    $("vehicleStar").hidden = !$("fVehicle").required;
    $("fVehicle").value = launch.vehicle || "";
    mapKey="";mapSeq++;
    $("fOperation").value = launch.operation || "RDA";
    $("fOperation").disabled = !isAdmin();
    $("fShift").value = launch.shift || "";
    $("fStartTime").value = launch.startTime || "";
    $("fEndTime").value = launch.endTime || "";
    $("fLocation").value = launch.location || "";
    $("fArea").value = launch.area || "";
    const number = SCHEMA.numeroOSAnterior(launch.osNumber);
    $("fOsNumber").value = number;
    $("osOriginal").textContent = launch.osNumber && launch.osNumber !== number
      ? "Preenchimento anterior: "+launch.osNumber : "";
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
      drafts.set(draftStorageKey(op), JSON.stringify({
        date: $("fDate").value,
        company: $("fCompany").value,
        vehicle: $("fVehicle").value,
        shift: $("fShift").value,
        startTime: $("fStartTime").value,
        endTime: $("fEndTime").value,
        location: $("fLocation").value,
        area: $("fArea").value,
        osNumber: $("fOsNumber").value,
        notes: $("fNotes").value,
        orders: op==="RDA" ? serviceOrders : [],
        requestKey: state.requestKey,
        values: state.formValues,
        bo: state.formBos
      }));
    } catch (e) {}
  }

  function loadDraftForCurrentOp() {
    if (state.editingLaunch) return;
    serviceOrders = [];
    state.requestKey = null;
    const op = $("fOperation").value || "RDA";
    try {
      const raw = drafts.get(draftStorageKey(op));
      if (!raw) return;
      const d = JSON.parse(raw);
      serviceOrders = d.orders || [];
      state.requestKey = d.requestKey || null;
      if (d.date) $("fDate").value = d.date;
      if (listaCompanhias().some(unit => unit.nome === d.company)) {
        $("fCompany").value = d.company;
      }
      if (d.vehicle) $("fVehicle").value = d.vehicle;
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
    try { drafts.delete(draftStorageKey(op)); } catch (e) {}
  }

  function isDejemDelegadaTeam(team) {
    return /^DEJEM\b/i.test(String(team || "")) || /^DELEGADA\b/i.test(String(team || ""));
  }

  function launchActivity(launch) {
    return launch.operation === "RDA" && isDejemDelegadaTeam(launch.team) ? launch.team.split(" ")[0].toUpperCase() : launch.operation;
  }

  function routingTeam(){
    const team=state.editingLaunch?.team || "";
    return isDejemDelegadaTeam(team) && $("fOperation").value!=="RDA" ? "" : team;
  }
  function launchTeamLabel(launch) {
    if (launch.vehicle) return launch.vehicle;
    const oldTeam = isDejemDelegadaTeam(launch.team) ? launch.pelotao : launch.team;
    return oldTeam ? "Equipe " + oldTeam : "";
  }

  // Roteamento DEJEM/DELEGADA: em lançamentos RDA dessas equipes, somente os indicadores
  // do conjunto oficial (SCHEMA.DEJEM_DELEGADA_RDA_ALLOWED) são
  // incluídos no relatório. Antes este conjunto existia no schema mas nunca era usado, e o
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
    const team = routingTeam();
    const op = $("fOperation").value;
    const isDejemTeam = /^DEJEM\b/i.test(team);
    const isDelegadaTeam = /^DELEGADA\b/i.test(team);


    const showRouting = op === "RDA" && (isDejemTeam || isDelegadaTeam);
    $("routingHint").classList.toggle("hidden", !showRouting);

    // No roteamento DEJEM/DELEGADA remove do rascunho valores fora da lista oficial
    if (showRouting && !state.editingLaunch) {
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
    renderServiceOrders();
    renderBoRows();
    renderLaunchWarnings();
    renderSteps();
  }

  function countReports() {
    return state.formBos.length && SCHEMA.indicadoresEditaveis($("fOperation").value,routingTeam()).has("r8")
      ? state.formBos.length : 0;
  }

  function renderMetricSections() {
    const reports = countReports();
    if (reports) state.formValues.r8 = String(reports);
    const op = $("fOperation").value || "RDA";
    const team = routingTeam() || "";
    const cfg = SCHEMA.ATIVIDADES[op] || SCHEMA.ATIVIDADES["RDA"];
    const sections = sectionsFor(op, team);
    const q = norm($("metricSearch").value);

    recalcFormTotals();

    $("metricHelperText").innerHTML = `Campos da atividade <strong>${esc(op)}</strong>. Todos os indicadores são opcionais: preencha apenas o que tiver resultado — campo vazio é tratado como zero. Totais são calculados automaticamente.`;

    if (canCombine()) $("metricHelperText").textContent = "Informe apenas os resultados obtidos fora das OS. Registre cada ordem no passo 03. Campos vazios valem zero.";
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
            const isLocked = !!f.lockedInRda || !!f.autoTotal || (f.id === "r8" && reports > 0);
            const subNote = f.id === "r8" && reports ? '<div class="metric-item-sub">Calculado pelos BOs / BOPMs adicionados</div>' : f.lockedInRda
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
                  inputmode="${Number(f.step || 1) === 1 ? "numeric" : "decimal"}"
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
    const count = countReports();
    const summary = count ? `<p class="page-sub" role="status">Quantidade de ocorrências atendidas: <strong id="boCount">${count}</strong> · Atualizada automaticamente, uma por BO / BOPM.</p>` : "";
    wrap.innerHTML = summary + state.formBos.map((b, i) => `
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
          <label class="field-label" for="boNature-${i}">Natureza</label>
          <input id="boNature-${i}" class="input" data-bo-field="nature" type="text" placeholder="Ex.: L-12" value="${esc(b.nature || "")}" />
        </div>
        <div class="field-group">
          <label class="field-label" for="boBopc-${i}">BOPC</label>
          <input id="boBopc-${i}" class="input" data-bo-field="bopc" type="text" placeholder="Ex.: QR3947" value="${esc(b.bopc || "")}" />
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
    const allowed = SCHEMA.indicadoresEditaveis(op,team);
    const original = state.editingLaunch;
    const preserveHidden = original?.operation === op &&
      (op !== "RDA" || isDejemDelegadaTeam(team) === isDejemDelegadaTeam(original.team));
    const clean = preserveHidden ? Object.fromEntries(Object.entries(original.values || {}).filter(([id])=>!allowed.has(id))) : {};
    allowed.forEach(id => {
      const raw = state.formValues[id];
      if (raw !== undefined && raw !== "") {
        const n = Number(raw);
        if (Number.isFinite(n) && n >= 0) clean[id] = n;
      }
    });
    if (countReports()) clean.r8 = state.formBos.length;
    return clean;
  }

  // A etapa de OS pertence apenas ao RDA novo. Na edição, cada OS já é um registro próprio.
  let picked="", mapSeq=0, assigned=null, choices=[], mapKey="", noAssignment=false;
  function drawActivities(){
    const titles={"Event. Esportivos-Futebol, etc":"Eventos esportivos e futebol","OS - Ordens de Serviço":"OS · Ordens de Serviço","PP - PRODUTOS PERIGOSOS":"PP · Produtos perigosos"};
    const priority=["DEJEM","DELEGADA","OS - Ordens de Serviço"];
    const list=SCHEMA.ACTIVITY_ORDER.filter(o=>o!=="RDA").sort((a,b)=>(priority.includes(a)?priority.indexOf(a):3)-(priority.includes(b)?priority.indexOf(b):3));
    const radio=o=>'<input name="activityChoice" type="radio" value="'+esc(o)+'">';
    $("activities").innerHTML='<label class="pick mainPick"><span><strong>Atividade principal</strong>RDA · Relatório Diário de Atividades<small>Resultados do serviço regular. Você também poderá informar as ordens de serviço nesta opção.</small></span>'+radio("RDA")+'</label><strong>Atividades complementares</strong><div class="options">'+list.map(o=>'<label class="pick">'+esc(titles[o]||o)+radio(o)+'</label>').join("")+'</div>';
  }
  const manualVehicle=()=>["DEJEM","DELEGADA"].includes($("fOperation").value);
  const assignmentKey=()=>JSON.stringify([state.user?.id,$("fDate").value,$("fCompany").value,$("fOperation").value,state.editingLaunch?.id]);
  function mapMessage(text,style=""){
    $("mapInfo").className=style;
    $("assignmentInfo").textContent=text;
  }
  function chooseAssignment(index){
    const c=assigned=choices[index]||null;
    $("fVehicle").value=c?.vehicle||"";
    if(!c){
      $("fShift").value="";
      mapMessage("Escolha a escala correspondente ao serviço.","wait");
      return;
    }
    const h=Number(c.from.slice(0,2));
    $("fShift").value=h<5||h>=18?"Noturno":h<12?"Matutino":"Vespertino";
    if($("fOperation").value==="RDA"&&!state.editingLaunch){
      $("fStartTime").value=c.from;
      $("fEndTime").value=c.to;
    }
    mapMessage("Mapa Força · "+c.vehicle+" · "+c.from+" às "+c.to+". Confira o turno e os horários.","ready");
    renderLaunchWarnings();
  }
  async function refreshAssignment(){
    const key=assignmentKey();
    const retain=(!mapKey||mapKey===key)&&!assigned;
    const typed=retain?$("fVehicle").value:"";
    if(mapKey&&mapKey!==key&&assigned&&!state.editingLaunch){
      $("fShift").value="";
      if($("fOperation").value==="RDA")$("fStartTime").value=$("fEndTime").value="";
    }
    mapKey=key;
    noAssignment=false;
    const seq=++mapSeq;
    const previous=state.editingLaunch,manual=manualVehicle(),company=$("fCompany").value,day=$("fDate").value;
    const historical=previous&&!previous.manualVehicle&&!previous.assignmentId&&previous.company===company&&previous.date===day;
    const editable=previous&&(isAdmin()||historical);
    assigned=null;choices=[];
    $("assignment").classList.add("hidden");
    $("fVehicle").classList.remove("hidden");
    $("fVehicle").readOnly=!manual&&!editable;
    $("reloadMap").hidden=!!(manual||editable);
    if(editable||manual){
      if(previous&&!isAdmin()&&historical&&!manual){
        $("fVehicle").readOnly=true;
        $("fVehicle").value=previous.vehicle||"";
      }
      mapMessage(manual?"Informe a viatura utilizada. Este lançamento não baixa a pendência do RDA regular.":"Confira os dados do lançamento original.");
      return;
    }
    $("fVehicle").value="";
    if(!day||!company)return mapMessage("Informe a companhia e a data.","wait");
    mapMessage("Consultando sua escala…");
    try{
      const result=await apiCall("myAssignments",{company,day});
      if(seq!==mapSeq||key!==assignmentKey())return;
      choices=result.choices;
      if(!choices.length){
        noAssignment=true;
        $("fVehicle").readOnly=false;
        $("fVehicle").value=typed;
        $("fVehicle").required=true;
        $("vehicleStar").hidden=false;
        mapMessage("Escala não localizada. Confira a companhia e a data. Digite a viatura ou o POP e selecione o turno para continuar.","wait");
        return;
      }
      if(choices.length>1){
        $("assignment").innerHTML='<option value="">Selecione a escala</option>'+choices.map((c,i)=>'<option value="'+i+'">'+esc(c.vehicle+" · "+c.from+" às "+c.to)+'</option>').join("");
        $("assignment").classList.remove("hidden");
        $("fVehicle").classList.add("hidden");
      }
      const existing=choices.findIndex(c=>c.id===previous?.assignmentId&&c.vehicle===previous?.vehicle);
      const index=choices.length===1?0:existing;
      if(choices.length>1)$("assignment").value=index<0?"":String(index);
      const shift=$("fShift").value;
      chooseAssignment(index);
      if(existing>=0&&shift)$("fShift").value=shift;
    }catch(err){if(seq===mapSeq)mapMessage(err.message+" Tente atualizar a escala.","wait")}
  }
  const stepNames = {activity:"Atividade",service:"Serviço", results:"Resultados", orders:"OS", reports:"BOs", review:"Revisão"};
  let currentStep = "service";

  function launchSteps() {
    return Object.keys(stepNames).filter(key => key==="activity" ? !state.editingLaunch : key !== "orders" || canCombine());
  }

  function renderSteps() {
    const steps = launchSteps();
    if (!steps.includes(currentStep)) currentStep = "service";
    $("fOperation").parentElement.classList.toggle("hidden",!state.editingLaunch);
    $("chosenActivity").textContent=$("fOperation").value;
    $("chosenActivity").hidden=!!state.editingLaunch;
    $("btnClearDraft").style.display=$("clearMobile").style.display=currentStep==="activity"?"none":"";
    $("stepNext").disabled=currentStep==="activity"&&!picked;
    if(currentStep==="service"&&mapKey!==assignmentKey())refreshAssignment();
    const index = steps.indexOf(currentStep);
    $("tracks").innerHTML = steps.map((key,i) =>
      `<button type="button" data-goto="${key}" aria-current="${i===index?"step":"false"}" class="${i<index?"passed":""}">
        <span>${String(i+1).padStart(2,"0")}</span>${stepNames[key]}
      </button>`
    ).join("");
    for (const card of $("launchForm").querySelectorAll("[data-stage]")) {
      card.hidden = card.dataset.stage !== currentStep;
      if (!card.hidden) card.querySelector(".step-num").textContent = String(index+1).padStart(2,"0");
    }
    $("stepPosition").textContent = `Etapa ${index+1} de ${steps.length}`;
    $("stepBack").disabled = index === 0;
    $("stepNext").hidden = currentStep === "review";
    $("btnSubmitLaunch").hidden = currentStep !== "review";
    $("stepNext").textContent = currentStep === "reports" ? "Revisar →" : "Continuar →";
    $("stepErr").textContent = "";
    if (currentStep === "review") reviewService();
    else $("checkBody").replaceChildren();
  }

  function goStep(key) {
    if ($("btnSubmitLaunch").disabled) return;
    currentStep = key;
    renderSteps();
    const bar = $("tracks");
    const top = document.querySelector(".topbar");
    const offset = getComputedStyle(top).position === "sticky" ? top.offsetHeight : 0;
    if (innerWidth < 760 || scrollY > 20 || bar.getBoundingClientRect().top < offset) {
      window.scrollTo(0, Math.max(0,scrollY + bar.getBoundingClientRect().top - offset - 8));
    }
    bar.querySelector('[aria-current="step"]').focus({preventScroll:true});
  }

  function stepError(key, field, message) {
    goStep(key);
    $("stepErr").textContent = message;
    if (field) {
      const details = field.closest("details");
      if (details) details.open = true;
      field.focus();
      field.scrollIntoView({block:"center"});
      field.setCustomValidity(message);
      field.reportValidity();
      field.setCustomValidity("");
    }
    return false;
  }

  function checkStep(key) {
    const card = $("launchForm").querySelector(`[data-stage="${key}"]`);
    const op = $("fOperation").value;
    if(key==="activity")return !!picked||stepError(key,$("activities").querySelector("input"),"Escolha a atividade.");
    if (key === "service") {
      const fail = (id,msg) => stepError(key,$(id),msg);
      if (!$("fCompany").value) return fail("fCompany","Selecione a companhia.");
      if (!$("fDate").value) return fail("fDate","Informe a data de início do serviço.");
      if (!isAdmin() && $("fDate").value > todayIso()) return fail("fDate","Somente administradores podem lançar datas futuras.");
      if(!manualVehicle()&&(!state.editingLaunch||(!isAdmin()&&(state.editingLaunch.assignmentId||state.editingLaunch.manualVehicle||state.editingLaunch.date!==$("fDate").value||state.editingLaunch.company!==$("fCompany").value)))&&((!assigned&&!noAssignment)||mapKey!==assignmentKey()))
        return fail(choices.length>1?"assignment":"reloadMap","Confira sua escala no Mapa Força antes de continuar.");
      if ($("fVehicle").required && !$("fVehicle").value.trim()) return fail("fVehicle","Informe a viatura ou a identificação do POP.");
      if (!SCHEMA.TURNOS.includes($("fShift").value)) return fail("fShift","Selecione o turno do serviço.");
      if (!$("fArea").value.trim()) return fail("fArea","Informe o batalhão de área / CPA.");
      const cfg = SCHEMA.ATIVIDADES[op];
      if (!cfg) return fail("fOperation","Selecione a atividade.");
      if (op !== "RDA" && !cfg.requiresShift3) {
        if (cfg.hasOsNumber && !SCHEMA.numeroOS($("fOsNumber").value)) return fail("fOsNumber","Informe a OS no formato XXX/XX/XX.");
        if (!cfg.hasOsNumber && !$("fLocation").value.trim()) return fail("fLocation","Informe o local / endereço da operação.");
        if (!$("fStartTime").value) return fail("fStartTime","Informe o horário inicial da operação.");
        if (!$("fEndTime").value) return fail("fEndTime","Informe o horário final da operação.");
      }
    }
    if (key === "results") {
      // A busca e os grupos recolhidos removem campos do DOM, mas seus valores continuam no rascunho.
      for (const section of sectionsFor(op,routingTeam())) {
        for (const f of section.fields) {
          if (f.autoTotal || f.lockedInRda) continue;
          const n = Number(state.formValues[f.id] || 0);
          if (Number.isFinite(n) && n >= 0 && n <= 1000000 && (Number(f.step || 1) !== 1 || Number.isInteger(n))) continue;
          $("metricSearch").value = f.label;
          renderMetricSections();
          return stepError(key,card.querySelector(`[data-metric-id="${f.id}"]`),"Confira o valor de "+f.label+".");
        }
      }
    }
    if (key === "orders") {
      const seen = new Set();
      for (const [i,order] of serviceOrders.entries()) {
        const field = name => $("serviceOrders").children[i].querySelector(`[data-os-field="${name}"]`);
        const number = SCHEMA.numeroOS(order.osNumber);
        if (!number) return stepError(key,field("osNumber"),"Informe a OS no formato XXX/XX/XX.");
        if (seen.has(number)) return stepError(key,field("osNumber"),"OS repetida. Agrupe os resultados desta ordem.");
        seen.add(number);
        if (!order.startTime) return stepError(key,field("startTime"),"Informe o horário inicial da OS.");
        if (!order.endTime) return stepError(key,field("endTime"),"Informe o horário final da OS.");
        if (!order.area.trim()) return stepError(key,field("area"),"Informe o batalhão de área / CPA da OS.");
      }
    }
    if (key === "reports" && countReports()) {
      const empty = state.formBos.findIndex(b => ![b.vehicle,b.ticket,b.nature,b.bopc,b.station].some(value => String(value ?? "").trim()));
      if (empty >= 0) return stepError(key,card.querySelectorAll("[data-bo-field=vehicle]")[empty],
        "Preencha ou remova o BO / BOPM nº " + (empty+1) + " antes de revisar.");
    }
    const invalid = card.querySelector("input:invalid,select:invalid,textarea:invalid");
    return !invalid || stepError(key,invalid,invalid.validationMessage);
  }

  function checkAllSteps() {
    return launchSteps().filter(key => key !== "review").every(checkStep);
  }

  function nextStep() {
    const steps = launchSteps();
    const next = steps[steps.indexOf(currentStep)+1];
    if (next && (next === "review" ? checkAllSteps() : checkStep(currentStep))) goStep(next);
  }

  function bindSteps() {
    $("reloadMap").onclick=refreshAssignment;
    $("fDate").addEventListener("change",refreshAssignment);
    $("assignment").onchange=()=>{chooseAssignment($("assignment").value);saveDraft()};
    $("activities").onchange=e=>{
      const op=e.target.value;
      if(picked===op)return;
      if(picked)saveDraft();
      mapSeq++;assigned=null;mapKey="";
      picked=op;
      $("fOperation").value=op;
      $("fDate").value=todayIso();
      $("fCompany").value=state.user.companhia||"2ª Cia";
      for(const id of ["fVehicle","fShift","fStartTime","fEndTime","fLocation","fArea","fOsNumber","fNotes","metricSearch"])$(id).value="";
      $("fOperation").onchange();
    };
    $("stepBack").onclick = () => {
      const steps = launchSteps();
      goStep(steps[steps.indexOf(currentStep)-1]);
    };
    $("stepNext").onclick = nextStep;
    $("clearMobile").onclick = () => $("btnClearDraft").click();
    $("launchForm").addEventListener("click", event => {
      const button = event.target.closest("[data-goto]");
      if (!button) return;
      const key = button.dataset.goto;
      if(!state.editingLaunch&&key!=="activity"&&!checkStep("activity"))return;
      if(!state.editingLaunch&&!["activity","service"].includes(key)&&!checkStep("service"))return;
      if (key !== "review" || checkAllSteps()) goStep(key);
    });
    $("launchForm").addEventListener("input", () => { $("stepErr").textContent = ""; });
  }

  function reviewService() {
    const op = $("fOperation").value;
    const team = routingTeam();
    const values = collectCleanValues(op,team);
    const ordersForShift = canCombine() ? serviceOrders : [];
    const bo = state.formBos.filter(b => Object.values(b).some(Boolean));
    const get = (v,k) => SCHEMA.TOTAIS[k] ? SCHEMA.TOTAIS[k].reduce((s,p)=>s+num(v[p]),0) : num(v[k]);
    const part = (key,title,body) => `<div class="part">
      <div class="row"><h4>${esc(title)}</h4><button type="button" class="link-action" data-goto="${key}">Editar</button></div>${body}</div>`;
    const metrics = (activity,v) => sectionsFor(activity,team).flatMap(s=>s.fields)
      .filter(f=>get(v,f.id))
      .map(f=>`<div class="row"><span>${esc(f.label)}</span><b>${get(v,f.id).toLocaleString("pt-BR",{maximumFractionDigits:3})}</b></div>`).join("")
      || "<small>Nenhum indicador preenchido.</small>";
    const scores = [["Pessoas abordadas","r61"],["Veículos fiscalizados","r46"],["Autuações","r55"],["Veículos removidos","r36"]];
    const header = [$("fCompany").value,formatDateBr($("fDate").value),$("fVehicle").value.trim().toUpperCase(),$("fShift").value,op,
      SCHEMA.ATIVIDADES[op].hasOsNumber ? SCHEMA.numeroOS($("fOsNumber").value) : ""];
    const details = [[$("fStartTime").value,$("fEndTime").value].filter(Boolean).join(" – "),$("fArea").value,$("fLocation").value];
    const orderDetails = ordersForShift.map(o=>part("orders","OS "+SCHEMA.numeroOS(o.osNumber),
      "<small>"+esc([o.startTime,o.endTime,o.area].join(" · "))+"</small>"+metrics("OS - Ordens de Serviço",o.values))).join("");
    const reports = bo.map(b=>"<p>"+esc([b.vehicle,b.ticket,b.nature,b.bopc,b.station].filter(Boolean).join(" · "))+"</p>").join("");
    $("checkBody").innerHTML = `<div class="recap"><h4>Total do serviço</h4>
      <div class="score"><span>Indicador</span><span>${canCombine()?"RDA":"Ativ."}</span><span>${canCombine()?"OS":"—"}</span><span>Total</span></div>
      ${scores.map(([label,k])=>{
        const a=get(values,k), b=ordersForShift.reduce((s,o)=>s+get(o.values,k),0);
        return `<div class="score"><span>${label}</span><span>${a}</span><span>${canCombine()?b:"—"}</span><b>${a+b}</b></div>`;
      }).join("")}</div>` +
      part("service","Dados do serviço",`<small>${esc(header.filter(Boolean).join(" · "))}<br>${esc(details.filter(Boolean).join(" · "))}</small>`) +
      part("results","Resultados · "+op,metrics(op,values)) +
      (canCombine() ? orderDetails || part("orders","Ordem de serviço","<small>Nenhuma OS informada.</small>") : "") +
      part("reports","BOs / BOPMs e observações",reports+"<small>"+esc($("fNotes").value||"Sem observações.")+"</small>");
  }

  function buildWhatsappText(item) {
    const op = launchActivity(item);
    const cfg = SCHEMA.ATIVIDADES[item.operation] || SCHEMA.ATIVIDADES["RDA"];
    const vals = item.values || {};
    const lines = [
      item.version > 1 ? "RDA DIÁRIO — RETIFICADO" : "RDA DIÁRIO",
      `Data: ${formatDateBr(item.date)}`,
      `Companhia: ${item.company || "2ª Cia"}`,
      ...(launchTeamLabel(item) ? [`${item.vehicle?"Viatura":"Histórico"}: ${launchTeamLabel(item)}`] : []),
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
    $("lcDeletedLabel").textContent = `Mostrar lançamentos excluídos (${state.deletedCount}) · retenção de 30 dias`;
    $("lcCountTitle").textContent = `${state.launchTotal} lançamento(s) encontrado(s)`;
    $("lcMonthPill").textContent = formatMonthLabel(state.month);
    $("lcPageLabel").textContent = `Página ${state.launchPage + 1}`;
    $("lcPrev").disabled = state.launchPage === 0;
    $("lcNext").disabled = !state.launchCursors[state.launchPage + 1];
    renderLaunchTableRows($("lcTableBody"), state.launches, "Nenhum lançamento encontrado com esses filtros.", {selectable:true});
  }

  function openDetailModal(launchId) {
    const item = [...state.launches, ...(state.recent || [])].find(x => x.id === launchId);
    if (!item) return;

    const cfg = SCHEMA.ATIVIDADES[item.operation] || SCHEMA.ATIVIDADES["RDA"];
    const vals = item.values || {};

    $("detailTitle").textContent = `${launchActivity(item)} · ${formatDateBr(item.date)}`;
    $("detailSub").innerHTML = [launchTeamLabel(item),item.shift].filter(Boolean).map(esc)
      .concat(`Enviado por ${whatsappContact(item.responsavelTelefone,item.responsavelNome)} (${esc(item.responsavelRe)})`).join(" · ");

    let body = `
      <div class="form-grid-2" style="margin-bottom:14px;">
        <div><strong>Local:</strong> ${esc(item.location || "—")}</div>
        <div><strong>Área/CPA:</strong> ${esc(item.area || "—")}</div>
        <div><strong>Horário:</strong> ${esc(item.startTime && item.endTime ? `${item.startTime} às ${item.endTime}` : "—")}</div>
        <div><strong>Status:</strong> ${launchStatusHtml(item)}</div>
      </div>
    `;

    body += launchWarningsHtml(item);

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

    const canEdit = canDeleteLaunch(item);
    const canDelete = canEdit;

    const actions = [
      `<button class="btn btn-secondary" type="button" id="mdlCopyWa">Copiar texto</button>`,
      `<button class="btn btn-wa" type="button" id="mdlShareWa">WhatsApp</button>`
    ];
    if (canEdit) {
      actions.push(`<button class="btn btn-primary" type="button" id="mdlEdit">Editar</button>`);
    }
    if (item.deleted && isAdmin()) {
      actions.push('<button class="btn btn-primary" type="button" id="mdlRestore">Restaurar</button>');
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
      window.open("https://wa.me/?text=" + encodeURIComponent(waText), "_blank", "noopener,noreferrer");
    };
    if ($("mdlEdit")) {
      $("mdlEdit").onclick = () => {
        $("detailModal").classList.add("hidden");
        startEditLaunch(item);
      };
    }
    if ($("mdlRestore")) {
      $("mdlRestore").onclick = async () => {
        try {
          await apiCall("restoreLaunch", {id:item.id});
          $("detailModal").classList.add("hidden");
          await loadCurrentView();
          toast("Lançamento restaurado.");
        } catch (err) { toast(err.message); }
      };
    }
    if ($("mdlDelete")) {
      $("mdlDelete").onclick = async () => {
        if (!confirm("Excluir este lançamento? Os valores também serão estornados da planilha diária.")) return;
        try {
          await apiCall("deleteLaunch", { id: item.id });
          toast("Lançamento excluído.");
          $("detailModal").classList.add("hidden");
          await refreshAllData();
        } catch (err) { toast(err.message); }
      };
    }
  }

  // ===== VIEW 5: POLICIAIS (ADMIN) =====
  function showPending(approval,never=0){
    const n=approval+never;
    $("pendingBadge").hidden=$("pendingDot").hidden=!n;
    $("mobileMenuBtn").setAttribute("aria-label",n?"Abrir menu, há cadastros pendentes":"Abrir menu");
    $("pendingBadge").title=approval+" aguardando aprovação · "+never+" sem primeiro acesso";
    $("pendingBadge").textContent=n ? n+" pendente"+(n===1?"":"s") : "";
  }

  function renderOfficers() {
    const status=o=>o.active ? (o.lastAccess?"":"never") : o.pendingRegistration?"approval":"";
    const filter=$("pendingOnly").value;
    const rows=state.officers;
    const approval=rows.filter(o=>status(o)==="approval").length;
    const never=rows.filter(o=>status(o)==="never").length;
    const labels=["Todos os cadastros","Todas as pendências","Aguardando aprovação","Ativos que nunca acessaram"];
    const counts=[rows.length,approval+never,approval,never];
    Array.from($("pendingOnly").options).forEach((el,i)=>el.textContent=labels[i]+" ("+counts[i]+")");
    const filtered=rows.filter(o=>!filter||(filter==="both"?!!status(o):status(o)===filter));
    const priority={approval:0,never:1,"":2};
    filtered.sort((a,b)=>priority[status(a)]-priority[status(b)]);
    $("officerCountLabel").textContent=filtered.length+" exibido(s) · "+approval+" aguardando aprovação · "+never+" sem primeiro acesso";

    if (!filtered.length) {
      $("officersBody").innerHTML = `<tr><td colspan="6"><div class="empty-state">Nenhum policial encontrado.</div></td></tr>`;
      return;
    }

    $("officersBody").innerHTML = filtered.map(o => `
      <tr>
        <td>
          <div class="cell-main">${whatsappContact(o.phone,o.name)}</div>
          <div class="cell-sub">${esc(o.isOwner ? "Proprietário" : o.role)}${o.mustChangePassword ? " · Trocar senha no login" : ""}</div>
          ${o.rank ? `<div class="cell-sub">${esc(o.rank)}</div>` : ""}
        </td>
        <td>${esc(o.re)}</td>
        <td>
          <div class="cell-main">${esc(o.companhia || "A definir")}</div>
        </td>
        <td>
          ${esc(o.email || "—")}
          ${o.recoveryEmailConfirmed ? '<div class="cell-sub">Confirmado para recuperação</div>' : ''}
        </td>
        <td>
          <span class="pill-badge ${o.active ? "green" : "red"}">${o.active ? "Ativo" : o.pendingRegistration ? "Aguardando aprovação" : "Inativo"}</span>
          ${status(o)==="never"?'<div class="cell-sub" style="color:#935200;font-weight:700">Nunca acessou</div>':""}
        </td>
        <td>
          ${o.role !== "Administrador" || (state.user.isOwner && (!o.isOwner || o.id === state.user.id || state.user.isPrimaryOwner)) ? `<div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button class="link-action" type="button" data-edit-officer="${esc(o.id)}">Editar cadastro</button>
            ${!o.isOwner || o.id === state.user.id ? `<button class="link-action" type="button" data-reset-officer="${esc(o.id)}">Redefinir senha</button>` : ""}
            ${(!o.isOwner || o.id === state.user.id) && o.active && !o.recoveryEmailConfirmed && o.email ? `<button class="link-action" type="button" data-recovery-email="${esc(o.id)}">Confirmar e-mail</button>` : ''}
            ${!o.isOwner ? `<button class="link-action ${o.active ? "danger" : ""}" type="button" data-toggle-officer="${esc(o.id)}">
              ${o.active ? "Desativar" : o.pendingRegistration ? (state.user.isPrimaryOwner?"Aprovar sem código":"Aprovar") : "Reativar"}
            </button>` : ""}
            ${!o.isOwner && o.id !== state.user.id ? `<button class="link-action danger" type="button" data-delete-officer="${esc(o.id)}">Excluir cadastro</button>` : ""}
          </div>` : ""}
        </td>
      </tr>
    `).join("");
  }

  function openOfficerModal(officer = null) {
    $("ofId").value = officer ? officer.id : "";
    $("ofName").value = officer ? officer.name : "";
    $("ofWarName").value = officer?.warName || "";
    const ranks = ["",...SCHEMA.POSTOS_PM];
    if (officer?.rank && !ranks.includes(officer.rank)) ranks.push(officer.rank);
    $("ofRank").replaceChildren(...ranks.map(rank => new Option(rank || "Selecione",rank)));
    $("ofRank").value = officer?.rank || "";
    $("ofRank").disabled = !isAdmin() || (officer?.id === state.user.id && !state.user.isOwner);
    $("ofPhone").value = officer?.phone || "";
    $("ofCompany").disabled = !isAdmin();
    $("ofRe").disabled = !isAdmin() || Boolean(officer?.isOwner);
    const roleField = $("ofRole");
    roleField.querySelector('option[value="Proprietário"]')?.remove();
    let ownerHint = "";
    if (officer?.isOwner || state.user?.isPrimaryOwner) {
      const ownerOption = new Option("Proprietário","Proprietário");
      ownerOption.disabled = !officer?.isOwner && (!officer?.active || officer.mustChangePassword);
      roleField.add(ownerOption);
      if (ownerOption.disabled) {
        if (!officer) ownerHint = "Salve o cadastro. O perfil Proprietário fica disponível após o primeiro acesso com a senha pessoal.";
        else if (!officer.active) ownerHint = "Ative o cadastro para habilitar o perfil Proprietário.";
        else ownerHint = "O perfil Proprietário fica disponível depois que o policial trocar a senha temporária.";
      }
    }
    $("ofOwnerHint").textContent = ownerHint;
    $("ofOwnerHint").classList.toggle("hidden", !ownerHint);
    roleField.disabled = !state.user?.isOwner || Boolean(officer?.isPrimaryOwner) ||
      (Boolean(officer?.isOwner) && !state.user?.isPrimaryOwner);
    $("ofRe").value = officer ? officer.re : "";
    $("ofEmail").value = officer ? (officer.email || "") : "";
    if ($("ofCompany")) $("ofCompany").value = officer ? officer.companhia : "2ª Cia";
    roleField.value = officer?.isOwner ? "Proprietário" : officer?.role || "Policial";
    $("ofPass").value = "";

    if (officer) {
      $("officerModalTitle").textContent = "Editar policial";
      $("officerModalSub").textContent = "Atualize nome, identificação, e-mail, companhia ou perfil.";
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

  const importOfficerColumns = ["nome","re","email","companhia"];
  const optionalOfficerColumns = ["nome de guerra","posto ou graduação","telefone","perfil","equipe"];
  const importOfficerHeaders = ["nome","nome de guerra","posto ou graduação","re","telefone","email","companhia"];
  const importHeaderAliases = {"nome completo":"nome","nome_de_guerra":"nome de guerra","posto":"posto ou graduação",
    "posto ou graduacao":"posto ou graduação","e-mail":"email","e-mail para recuperação":"email",
    "identificação funcional":"re"};

  function readOfficerCsv(source) {
    const lines = source.replace(/^\uFEFF/,"").split(/\r\n|\n|\r/).filter(line => line.trim());
    const header = lines.shift() || "";
    const separator = header.includes(";") ? ";" : ",";
    const delimiter = new RegExp(separator + '(?=(?:[^"]*"[^"]*")*[^"]*$)');
    function cells(line) {
      return line.split(delimiter).map(raw => {
        const value = raw.trim();
        if (!value.includes('"')) return value;
        if (!/^"(?:[^"]|"")*"$/.test(value)) throw new Error("O CSV contém aspas inválidas.");
        return value.slice(1,-1).replaceAll('""','"').trim();
      });
    }
    const headers = cells(header).map(label => {
      const key = label.toLowerCase().replace(/\s+/g," ");
      return Object.hasOwn(importHeaderAliases,key) ? importHeaderAliases[key] : key;
    });
    if (new Set(headers).size !== headers.length || importOfficerColumns.some(column=>!headers.includes(column)) ||
        headers.some(column => ![...importOfficerColumns,...optionalOfficerColumns].includes(column))) {
      throw new Error("Use as colunas do modelo CSV disponível nesta tela.");
    }
    if (!lines.length || lines.length > 1000) throw new Error("O arquivo deve conter de 1 a 1.000 policiais.");
    const unique = new Set();
    return lines.map((line,index)=>{
      const values = cells(line);
      const row = Object.fromEntries(headers.map((key,i)=>[key,values[i] || ""]));
      const re = row.re.toUpperCase().replace(/^(\d{6})([A-Z0-9])$/,"$1-$2");
      const company = listaCompanhias().find(entry=>norm(entry.nome)===norm(row.companhia))?.nome;
      const rank = row["posto ou graduação"] && SCHEMA.POSTOS_PM.find(value=>norm(value)===norm(row["posto ou graduação"]));
      const phone = row.telefone || "";
      if (values.length !== headers.length || row.nome.length < 5 || !/^\d{6}-[0-9A-Z]$/.test(re) ||
          !/^[^\s@]+@policiamilitar\.sp\.gov\.br$/i.test(row.email) ||
          !company) {
        throw new Error(`Registro ${index+1} inválido. Confira o nome, o RE, o e-mail institucional e a companhia.`);
      }
      if (row["posto ou graduação"] && !rank) throw new Error(`Registro ${index+1}. Confira o posto ou a graduação.`);
      if (SCHEMA.normalizarTelefone(phone) === null) {
        throw new Error(`Registro ${index+1}. Informe um telefone com DDD e 8 ou 9 dígitos após o DDD.`);
      }
      if (unique.has(re)) throw new Error(`Registro ${index+1} com RE repetido no arquivo.`);
      unique.add(re);
      return {id:crypto.randomUUID(),name:row.nome.toUpperCase(),re,email:row.email.toLowerCase(),
        company,rank,warName:row["nome de guerra"],phone};
    });
  }

  function bindOfficerImport() {
    const csv = $("officerCsv"), button = $("btnImportOfficers"), status = $("officerImportStatus");
    const emails = $("officerImportConfirmEmails");
    let imported = 0, pending = [], ignored = [];
    const clear = () => {
      imported = 0;
      pending = [];
      ignored = [];
      $("officerImportForm").reset();
      button.disabled = csv.disabled = emails.disabled = false;
      status.textContent = "";
    };
    $("btnOpenOfficerImport").onclick = () => {
      clear();
      $("officerImportModal").classList.remove("hidden");
      csv.focus();
    };
    $("btnCloseOfficerImport").onclick = () => {
      if (pending.length && button.disabled) return;
      clear();
      $("officerImportModal").classList.add("hidden");
    };
    $("btnOfficerImportModel").onclick = () => triggerDownload(new Blob([
      "\uFEFF"+importOfficerHeaders.join(";")+"\r\n"
    ],{type:"text/csv;charset=utf-8"}),"modelo-policiais-rda.csv");
    $("officerImportForm").onsubmit = async event => {
      event.preventDefault();
      button.disabled = true;
      let complete = false;
      try {
        if (!pending.length) {
          if (csv.files[0].size > 262144) throw new Error("O CSV deve ter até 256 KB.");
          pending = readOfficerCsv(await csv.files[0].text());
          csv.disabled = emails.disabled = true;
        }
        while (pending.length) {
          const batch = pending.slice(0,15);
          status.textContent = `Processando. ${imported} cadastrados e ${ignored.length} ignorados até agora.`;
          const {issued} = await apiCall("importOfficers",{officers:batch,confirmEmails:emails.checked});
          const added = new Set(issued);
          imported += added.size;
          ignored.push(...batch.filter(person=>!added.has(person.id)).map(person=>person.re));
          pending.splice(0,batch.length);
        }
        complete = true;
        status.textContent = `${imported} cadastro(s) criado(s). ${ignored.length} registro(s) ignorado(s) por RE ou e-mail já utilizado.`+
          (ignored.length ? " REs ignorados: "+ignored.join(", ")+".":"");
        await refreshAllData();
      } catch (error) {
        status.textContent = error.message+(pending.length ? " Clique em Importar para continuar deste ponto." : "");
      } finally {
        button.disabled = complete;
      }
    };
  }

  // ===== VIEW 6: PLANILHAS DIÁRIAS =====
  function renderPlanilhas() {
    if ($("cfgMonthLabel")) $("cfgMonthLabel").textContent = formatMonthLabel(state.month);
    const mensalInfo = state.monthlyInfo;
    if ($("monthlyStatus")) {
      $("monthlyStatus").textContent = mensalInfo
        ? `${mensalInfo.totalCount} lançamentos ativos em ${mensalInfo.daysCount} dias.`
        : "Ao clicar em Baixar mensal, a planilha é montada com os últimos lançamentos.";
    }

    const tbody = $("dailySheetsBody");
    if (!state.dailySheets.length) {
      tbody.innerHTML = `<tr><td colspan="5"><div class="empty-state">Nenhum lançamento registrado neste mês ainda. Assim que o primeiro policial enviar um resultado, o dia aparecerá aqui para gerar a planilha.</div></td></tr>`;
      return;
    }

    tbody.innerHTML = state.dailySheets.map(d => {
      const status = `<span class="pill-badge green" title="Ao baixar, a planilha é refeita com os últimos lançamentos">Atualiza ao baixar</span>`;

      const btnBaixar = `<button class="btn btn-primary btn-sm" type="button" data-download-day="${esc(d.date)}" title="Atualiza com os últimos lançamentos e baixa o .xlsx do dia">Baixar (.xlsx)</button>`;
      const btnCsv = `<button class="btn btn-secondary btn-sm" type="button" data-download-day-csv="${esc(d.date)}" title="Baixa os dados do dia em CSV (abre no Excel)">Baixar (CSV)</button>`;

      return `
        <tr>
          <td><strong>${formatDateBr(d.date)}</strong></td>
          <td>A partir do modelo RDA</td>
          <td>${formatInt(d.totalCount)}</td>
          <td>${status}</td>
          <td>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${btnBaixar}
              ${btnCsv}
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }

  function openChangePasswordModal(forced) {
    $("cpCurrent").value = "";
    $("cpNew").value = "";
    $("cpConfirm").value = "";
    const imported = forced && state.user?.firstAccessPending;
    $("cpCurrentWrap").classList.toggle("hidden", Boolean(imported));
    $("cpCurrent").required = !imported;
    $("cpCloseBtn").classList.toggle("hidden", !!forced);
    $("cpTitle").textContent = forced ? "Defina sua senha pessoal" : "Alterar minha senha";
    $("cpSub").textContent = forced
      ? "Você entrou com uma senha temporária. Cadastre sua nova senha para continuar."
      : "Escolha uma nova senha com pelo menos 8 caracteres.";
    $("changePassModal").classList.remove("hidden");
  }

  function openDayExportModal() {
    const team = $("rmFilterTeam").value || "ALL";
    const activity = $("rmFilterActivity").value || "ALL";
    const date = $("rmFilterDate").value || "";
    const company = $("rmFilterCompany") ? ($("rmFilterCompany").value || "ALL") : "ALL";
    const filtered = state.monthly || [];

    const count = filtered.reduce((sum, group) => sum + group.count, 0);
    const title = date ? `Resumo do dia ${formatDateBr(date)}` : `Resumo de ${formatMonthLabel(state.month)}`;
    let aut = 0, fisc = 0, rem = 0, ocor = 0, ef = 0, vtr = 0;
    filtered.forEach(item => {
      const k = computeLaunchKpis(item);
      aut += k.autuacoes; fisc += k.veicFisc; rem += k.veicRem; ocor += k.ocorrencias; ef += k.efetivo; vtr += k.viaturas;
    });

    const summaryTxt = [
      `RDA · 1º BPTRAN — ${title.toUpperCase()}`,
      `Filtro companhia: ${company === "ALL" ? "Todas" : company} | Equipe: ${team === "ALL" ? "Todas" : team} | Atividade: ${activity === "ALL" ? "Todas" : activity}`,
      `Lançamentos: ${count}`,
      `Autuações: ${aut}`,
      `Veículos fiscalizados: ${fisc}`,
      `Veículos removidos: ${rem}`,
      `Ocorrências atendidas: ${ocor}`,
      `Efetivo empregado (soma): ${ef} | Viaturas: ${vtr}`
    ].join("\n");

    $("detailTitle").textContent = title;
    $("detailSub").textContent = `${count} lançamentos considerados no filtro atual`;
    $("detailBody").innerHTML = `<div class="pre-whatsapp">${esc(summaryTxt)}</div>`;
    $("detailActions").innerHTML = `
      <button class="btn btn-secondary" type="button" id="expCopyBtn">Copiar resumo</button>
      <button class="btn btn-wa" type="button" id="expWaBtn">WhatsApp</button>
      <button class="btn btn-primary" type="button" id="expCsvBtn">Baixar CSV</button>
    `;
    $("detailModal").classList.remove("hidden");

    $("expCopyBtn").onclick = async () => { await copyToClipboard(summaryTxt); toast("Resumo copiado."); };
    $("expWaBtn").onclick = () => { window.open("https://wa.me/?text=" + encodeURIComponent(summaryTxt), "_blank", "noopener,noreferrer"); };
    $("expCsvBtn").onclick = async () => {
      const button = $("expCsvBtn");
      button.disabled = true;
      try {
        await downloadReport("exportMonthCsv", filters("rm"));
      } catch (err) { toast(err.message); }
      finally { button.disabled = false; }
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

  async function collectPages(action,params,current = () => true) {
    let first = await apiCall(action,{...params,paged:true});
    for (let attempt=0; ; attempt++) {
      try {
        const items = first.items;
        let cursor = first.next;
        while (cursor) {
          if (!current()) return;
          const page = await apiCall(action,{...params,paged:true,cursor,revision:first.revision});
          items.push(...page.items);
          cursor = page.next;
        }
        return first;
      } catch (error) {
        if (error.code !== "export_changed" || attempt > 0) throw error;
        if (!current()) return;
        first = await apiCall(action,{...params,paged:true});
      }
    }
  }

  async function downloadReport(action,params) {
    const data = await collectPages(action,params);
    return downloadWorkbook(data,action.endsWith("Csv"));
  }

  async function downloadWorkbook(first,csv=false) {
    const worker = new Worker("/workbook.worker.js?v=d1-10",{type:"module"});
    try {
      const buffer = await new Promise((resolve,reject) => {
        worker.onmessage = ({data:response}) => response.error ? reject(new Error(response.error)) : resolve(response.workbook);
        worker.onerror = () => reject(new Error("Não foi possível usar o gerador de arquivos neste navegador."));
        worker.postMessage({...first,format:csv ? "csv" : "xlsx"});
      });
      const mime = csv ? "text/csv;charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      triggerDownload(new Blob([buffer],{type:mime}),first.filename);
    } finally {
      worker.terminate();
    }
  }

  async function downloadDayXlsx(date, btn, company = state.dailyCompany) {
    const label = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Preparando..."; }
    try {
      await downloadReport("exportDayXlsx",{date,company});
      toast("Planilha do dia baixada (.xlsx).");
      refreshAllData({ light: true }).catch(() => {}); // em segundo plano: não segura o botão
    } catch (err) {
      // A alternativa CSV consulta as mesmas fontes do D1.
      const querCsv = confirm("O download da planilha formatada (.xlsx) falhou:\n" + err.message + "\n\nBaixar os dados do dia em CSV (abre no Excel)?");
      if (querCsv) await downloadDayCsv(date, null, company);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = label; }
    }
  }

  async function downloadMonthCsv(btn) {
    const label = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Preparando..."; }
    try {
      await downloadReport("exportMonthCsv",{month:state.month});
      toast("Dados do mês baixados (CSV — abre no Excel).");
    } catch (err) {
      toast(err.message);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = label; }
    }
  }

  async function downloadDayCsv(date, btn, company = state.dailyCompany) {
    const label = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Preparando..."; }
    try {
      await downloadReport("exportDayCsv",{date,company});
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
    function resetToRequest() {
      $("resetRequest").classList.remove("hidden");
      $("resetConfirm").classList.add("hidden");
      $("resetConfirm").reset();
      showAuthAlert("");
    }
    $("btnShowReset").onclick = () => {
      resetToRequest();
      $("resetRe").value = $("loginRe").value;
      switchAuthMode("resetForm");
      $("resetRe").focus();
    };
    $("btnBackFromReset").onclick = () => {
      $("resetRequest").reset();
      resetToRequest();
      switchAuthMode("loginForm");
    };
    $("btnResetRestart").onclick = resetToRequest;
    $("resetRequest").onsubmit = async event => {
      event.preventDefault();
      const button = $("btnResetRequest");
      button.disabled = true;
      showAuthAlert("");
      try {
        const reply = await apiCall("requestPasswordReset",{re:$("resetRe").value},{skipAuth:true});
        showAuthAlert(reply.message,"info");
        $("resetRequest").classList.add("hidden");
        $("resetConfirm").classList.remove("hidden");
        $("resetCode").focus();
      } catch (error) {
        showAuthAlert(error.message,"error");
      } finally {
        button.disabled = false;
      }
    };
    $("resetConfirm").onsubmit = async event => {
      event.preventDefault();
      const button = $("btnResetConfirm");
      const newPassword = $("resetPassword").value;
      const confirmPassword = $("resetRepeat").value;
      if (newPassword !== confirmPassword) return showAuthAlert("As senhas não conferem.","error");
      button.disabled = true;
      showAuthAlert("");
      try {
        const re = $("resetRe").value;
        await apiCall("confirmPasswordReset",{re,code:$("resetCode").value,newPassword,confirmPassword},{skipAuth:true});
        $("btnBackFromReset").click();
        $("loginRe").value = re;
        showAuthAlert("Senha atualizada. Entre com a nova senha.","info");
      } catch (error) {
        showAuthAlert(error.message,"error");
      } finally {
        button.disabled = false;
      }
    };
    $("btnShowRegister").onclick = () => {
      switchAuthMode("registerForm");
      $("regName").focus();
    };
    $("btnBackFromRegister").onclick = () => {
      $("registerForm").reset();
      switchAuthMode("loginForm");
    };
    $("registerForm").onsubmit = async (event) => {
      event.preventDefault();
      showAuthAlert("");
      const email = $("regEmail").value.trim();
      const password = $("regPass").value;
      const confirmPassword = $("regConfirm").value;
      if (!isPmEmail(email)) return showAuthAlert("Utilize o e-mail institucional da Polícia Militar.", "error");
      if (password !== confirmPassword) return showAuthAlert("As senhas não conferem.", "error");
      const button = $("btnRegister");
      button.disabled = true;
      try {
        const re = $("regRe").value.trim();
        const {registrationCode} = await apiCall("register", {
          name: $("regName").value, re, email, phone:$("regPhone").value, password, confirmPassword
        }, {skipAuth:true});
        $("registerForm").reset();
        switchAuthMode("loginForm");
        $("loginRe").value = re;
        showAuthAlert(`Cadastro recebido. Guarde este código e informe-o à administração pelo canal institucional: ${registrationCode}`, "info");
      } catch (err) {
        showAuthAlert(err.message, "error");
      } finally {
        button.disabled = false;
      }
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
        $("loginPass").value = "";
        state.user = res.user;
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

    // Header / Sidebar / Nav
    $("mobileMenuBtn").onclick = () => $("sidebar").classList.toggle("open");
    $("btnLogout").onclick = () => signOut("Você saiu do sistema.");
    $("btnSwitchUser").onclick = () => signOut("Entre com o usuário desejado.");
    $("userProfileBtn").onclick = () => openOfficerModal(state.user);
    $("btnOwnPassword").onclick = () => openChangePasswordModal(false);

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
      $(id).onchange = () => loadCurrentView();
    });
    $("rmClearFilters").onclick = () => {
      $("rmFilterTeam").value = "ALL";
      $("rmFilterActivity").value = "ALL";
      $("rmFilterDate").value = "";
      if ($("rmFilterCompany")) $("rmFilterCompany").value = "ALL";
      loadCurrentView();
    };

    // Filtros Resumo Geral (v3.12: filtro de Companhia também re-renderiza a tela — correção)
    ["rgFilterTeam", "rgFilterDate", "rgFilterCompany", "rgFilterActivity"].forEach(id => {
      $(id).onchange = () => loadCurrentView();
    });
    $("rgClearFilters").onclick = () => {
      $("rgFilterTeam").value = "ALL";
      $("rgFilterDate").value = "";
      if ($("rgFilterCompany")) $("rgFilterCompany").value = "ALL";
      $("rgFilterActivity").value = "ALL";
      loadCurrentView();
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
    ["lcFilterTeam", "lcFilterActivity", "lcFilterDate", "lcShowDeleted", "lcFilterCompany"].forEach(id => {
      $(id).onchange = () => loadCurrentView();
    });
    let searchTimer;
    $("lcSearch").oninput = () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { if (state.view === "lancamentos") loadCurrentView(); }, 250);
    };
    $("lcPrev").onclick = () => { if (state.launchPage > 0) { state.launchPage--; loadCurrentView(false); } };
    $("lcNext").onclick = () => {
      if (state.launchCursors[state.launchPage + 1]) { state.launchPage++; loadCurrentView(false); }
    };
    $("lcClearFilters").onclick = () => {
      $("lcFilterTeam").value = "ALL";
      $("lcFilterActivity").value = "ALL";
      $("lcFilterDate").value = "";
      $("lcSearch").value = "";
      $("lcShowDeleted").checked = false;
      state.selectedLaunchIds.clear();
      $("lcFilterCompany").value = "ALL";
      loadCurrentView();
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
        updateBulkDeleteUI(state.launches);
      };
    }

    $("lcTableBody").addEventListener("change", (e) => {
      const cb = e.target.closest(".lc-row-check");
      if (!cb) return;
      const id = cb.dataset.selectLaunch;
      if (cb.checked) state.selectedLaunchIds.add(id);
      else state.selectedLaunchIds.delete(id);
      updateBulkDeleteUI(state.launches);
    });

    if ($("btnDeleteSelectedLaunches")) {
      $("btnDeleteSelectedLaunches").onclick = async () => {
        const ids = Array.from(state.selectedLaunchIds);
        if (!ids.length) return;
        if (!confirm(`Excluir ${ids.length} lançamento(s) selecionado(s)? Os valores também serão estornados da planilha diária.`)) return;
        const btn = $("btnDeleteSelectedLaunches");
        btn.disabled = true;
        try {
          const {count} = await apiCall("deleteLaunches", {ids});
          toast(`${count} lançamento(s) excluído(s).`);
          await loadCurrentView();
        } catch (err) { toast(err.message); }
        finally { btn.disabled = false; }
      };
    }

    // Ver detalhes (delegado para tabelas)
    document.addEventListener("click", (e) => {
      const edit = e.target.closest("[data-edit-launch]");
      if (edit && isAdmin()) {
        const item = state.launches.find(row => row.id === edit.dataset.editLaunch && !row.deleted);
        if (item) startEditLaunch(item);
      }
      const btn = e.target.closest("[data-detail-id]");
      if (btn) openDetailModal(btn.dataset.detailId);
      const closeTarget = e.target.closest("[data-close-modal]");
      if (closeTarget) $(closeTarget.dataset.closeModal).classList.add("hidden");
    });

    bindServiceOrders();
    bindSteps();
    // Formulário de lançamento
    if ($("fCompany")) {
      $("fCompany").onchange = () => {
        refreshAssignment();
        applyTeamShiftRules();
        renderLaunchFormView();
        saveDraft();
      };
    }
    $("fOperation").onchange = () => {
      if (!state.editingLaunch) {
        state.formValues = {};
        state.formBos = [];
        loadDraftForCurrentOp();
      }
      renderLaunchFormView();
    };
    $("fOsNumber").oninput = event => {
      const input = event.target;
      const number = SCHEMA.numeroOS(input.value);
      if (number && input.value !== number) input.value = number;
      else if (/^\d{4,6}$/.test(input.value) && input.selectionStart === input.value.length) {
        input.value = input.value.replace(/^(\d{3})(\d{1,2})(\d?)$/,(_,a,b,c) => a+"/"+b+(c ? "/"+c : ""));
      } else if (/^\d{3}\/\d{3}$/.test(input.value)) {
        input.value = input.value.slice(0,6)+"/"+input.value.slice(6);
      }
    };
    ["fVehicle", "fDate", "fShift", "fStartTime", "fEndTime", "fLocation", "fArea", "fOsNumber", "fNotes"].forEach(id => {
      $(id).addEventListener("input", saveDraft);
      $(id).addEventListener("change", saveDraft);
    });
    for (const id of ["fStartTime","fEndTime"]) {
      $(id).addEventListener("input",renderLaunchWarnings);
      $(id).addEventListener("change",renderLaunchWarnings);
    }

    $("metricSearch").oninput = renderMetricSections;

    $("metricSectionsWrap").addEventListener("input", (e) => {
      const inp = e.target.closest("[data-metric-id]");
      if (!inp) return;
      const id = inp.dataset.metricId;
      state.formValues[id] = inp.value;
      recalcFormTotals();
      updateServiceTotals();
      const op = $("fOperation").value;
      let filled = 0;
      sectionsFor(op, routingTeam()).forEach(s => s.fields.forEach(f => {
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
      if (state.formBos.length >= 50) return toast("Limite de 50 BOs / BOPMs por lançamento.");
      state.formBos.push({ vehicle: "", ticket: "", nature: "", station: "", bopc: "" });
      renderMetricSections();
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
        renderLaunchWarnings();
        saveDraft();
      }
    });

    $("boListWrap").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-remove-bo]");
      if (!btn) return;
      if (countReports() === 1) delete state.formValues.r8;
      state.formBos.splice(Number(btn.dataset.removeBo), 1);
      renderMetricSections();
      renderBoRows();
      renderLaunchWarnings();
      saveDraft();
    });

    $("btnClearDraft").onclick = () => {
      if ($("btnSubmitLaunch").disabled) return;
      if (!confirm("Limpar todos os valores preenchidos neste formulário?")) return;
      state.formValues = {};
      state.formBos = [];
      $("fNotes").value = "";
      $("fArea").value = "";
      serviceOrders = [];
      state.requestKey = null;
      clearDraftForCurrentOp();
      if(!state.editingLaunch&&!picked)return startNewLaunch();
      $("metricSearch").value = "";
      currentStep = "service";
      renderLaunchFormView();
      goStep("service");
      toast("Campos limpos.");
    };

    $("btnCancelEdit").onclick = () => {
      state.editingLaunch = null;
      setView(editingOrder ? "ordens" : "lancamentos");
      editingOrder = false;
    };

    $("launchForm").onsubmit = async (e) => {
      e.preventDefault();
      if ($("btnSubmitLaunch").disabled) return;
      if (currentStep !== "review") {
        nextStep();
        return;
      }
      if (!checkAllSteps()) return;

      const op = $("fOperation").value;
      const team = routingTeam();
      const company = $("fCompany") ? $("fCompany").value : (state.user && state.user.companhia) || "2ª Cia";
      const isDejemOrDelegadaRda = op === "RDA" && (/^DEJEM\b/i.test(team) || /^DELEGADA\b/i.test(team));

      const btn = $("btnSubmitLaunch");
      const osNumber = SCHEMA.ATIVIDADES[op].hasOsNumber ? SCHEMA.numeroOS($("fOsNumber").value) : "";
      const batch = canCombine() ? serviceOrders.map(o=>({...o,osNumber:SCHEMA.numeroOS(o.osNumber)})) : [];
      const numbers = batch.map(o=>o.osNumber);
      const unusual = [...numbers,osNumber].filter(n=>n && n.slice(-2)!==$("fDate").value.slice(2,4));
      const question = (unusual.length ? "Ano diferente do serviço em "+unusual.join(", ")+".\n" : "") +
        (batch.length ? "Salvar o RDA e as OS "+numbers.join(", ")+"?\n"+$("shiftTotal").textContent+
          "\nConfira se não repetiu os resultados das OS no RDA. Depois, edite cada registro separadamente em Lançamentos."
          : "Confirma o envio dos dados do serviço?");
      if (btn.disabled || !confirm(question)) return;
      btn.disabled = true;
      btn.textContent = "Enviando...";

      try {
        const cleanBo = state.formBos.filter(b => b.vehicle || b.ticket || b.nature || b.station || b.bopc);
        const payload = {
          id: state.editingLaunch ? state.editingLaunch.id : undefined,
          version: state.editingLaunch ? (state.editingLaunch.version + 1) : 1,
          date: $("fDate").value,
          team,
          assignmentId:assigned?.id,
          vehicle: $("fVehicle").value.trim().toUpperCase(),
          company,
          shift: $("fShift").value,
          operation: op,
          startTime: $("fStartTime").value,
          endTime: $("fEndTime").value,
          location: $("fLocation").value.trim(),
          area: $("fArea").value.trim(),
          osNumber,
          notes: $("fNotes").value.trim(),
          bo: cleanBo,
          routingVersion: isDejemOrDelegadaRda ? 1 : undefined,
          values: collectCleanValues(op, team)
        };

        state.requestKey ||= crypto.randomUUID();
        saveDraft();
        const res = await apiCall(batch.length ? "submitService" : "submitLaunch", {
          registro:payload, orders:batch.length ? batch : undefined, requestKey:state.requestKey,
          expectedVersion: state.editingLaunch ? Number(state.editingLaunch.version) || 1 : undefined });
        state.requestKey = null;
        if (!state.editingLaunch) clearDraftForCurrentOp();
        state.editingLaunch = null;
        if (editingOrder) {
          editingOrder = false;
          orders.select(osNumber);
          toast("Lançamento atualizado.");
          setView("ordens");
          return;
        }
        const mesEnviado = payload.date.slice(0, 7);
        if (mesEnviado !== state.month) state.launches = [];
        state.month = mesEnviado;
        $("globalMonthPicker").value = state.month;
        // Exibe a confirmação retornada pelo servidor enquanto carrega a primeira página.
        if (res.launch && res.launch.id) {
          state.launches = [res.launch, ...(state.launches || []).filter(l => l.id !== res.launch.id)];
        }

        toast(batch.length ? "RDA e "+batch.length+" OS salvos. Para corrigir, edite cada registro separadamente." : "Lançamento salvo no banco D1.");
        setView("lancamentos");
        if (!batch.length && res.launch && res.launch.id) openDetailModal(res.launch.id);
      } catch (err) {
        toast(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "Salvar lançamento";
      }
    };

    // Policiais (Admin)
    $("officerSearch").oninput = () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { if (state.view === "policiais") loadCurrentView(); }, 250);
    };
    $("officerCompany").onchange = () => loadCurrentView();
    $("pendingOnly").onchange = renderOfficers;
    $("btnOpenNewOfficer").onclick = () => openOfficerModal(null);
    bindOfficerImport();

    $("officersBody").onclick = async (e) => {
      const editId = e.target.closest("[data-edit-officer]")?.dataset.editOfficer;
      const resetId = e.target.closest("[data-reset-officer]")?.dataset.resetOfficer;
      const recoveryId = e.target.closest("[data-recovery-email]")?.dataset.recoveryEmail;
      const toggleId = e.target.closest("[data-toggle-officer]")?.dataset.toggleOfficer;
      const deleteButton = e.target.closest("[data-delete-officer]");

      if (deleteButton) {
        const off = state.officers.find(o => o.id === deleteButton.dataset.deleteOfficer);
        if (!off) return;
        const confirmationRe = prompt(`Para excluir o cadastro de ${off.name}, digite o RE ${off.re}. O acesso será encerrado e os lançamentos serão preservados.`)?.trim();
        if (!confirmationRe) return;
        deleteButton.disabled = true;
        try {
          await apiCall("deleteOfficer",{id:off.id,confirmationRe});
          toast("Cadastro excluído.");
          await refreshAllData();
        } catch (err) { toast(err.message); }
        finally { deleteButton.disabled = false; }
      } else if (editId) {
        const off = state.officers.find(o => o.id === editId);
        if (!off) return;
        if (!state.user.isPrimaryOwner) return openOfficerModal(off);
        const button = e.target.closest("[data-edit-officer]");
        button.disabled = true;
        try {
          const {officers} = await apiCall("listOfficers",{search:off.re});
          const updated = officers.find(officer=>officer.id === editId);
          if (!updated) return toast("O cadastro mudou. Atualize a lista e tente novamente.");
          if (state.view === "policiais") openOfficerModal(updated);
        } catch (err) {
          toast(err.message);
        } finally {
          button.disabled = false;
        }
      } else if (recoveryId) {
        const off = state.officers.find(o => o.id === recoveryId);
        if (!off || !confirm(`Você verificou por um canal institucional que ${off.email} pertence a ${off.name} e autoriza seu uso para recuperar a senha?`)) return;
        try {
          await apiCall("confirmRecoveryEmail",{id:off.id,email:off.email});
          toast("E-mail confirmado para recuperação.");
          await refreshAllData();
        } catch (err) { toast(err.message); }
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
        let registrationCode,approveWithoutCode=false;
        if (!off.active && off.pendingRegistration) {
          if (!off.companhia) return toast("Defina a companhia em Editar cadastro.");
          if(state.user.isPrimaryOwner){
            const identity=[off.name,off.re,off.companhia,off.email].join("\n");
            if(!confirm("Aprovar sem o código de cadastro?\n\n"+identity+"\n\nConfirme somente se já verificou a identidade do policial por um canal institucional."))return;
            approveWithoutCode=true;
          }else{
            registrationCode = prompt(`Confirme a identidade de ${off.name} por um canal institucional já conhecido. Digite o código que o policial recebeu no cadastro.`)?.trim();
            if (!registrationCode) return;
          }
        } else if (!confirm(`Deseja ${actionTxt} o acesso de ${off.name}?`)) return;
        try {
          await apiCall("toggleOfficerActive", { id: off.id, active: !off.active, registrationCode, approveWithoutCode, expectedUpdatedAt:off.updatedAt });
          toast(`Acesso ${off.active ? "desativado" : "ativado"}.`);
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
        warName: $("ofWarName").value,
        rank: $("ofRank").value,
        phone: $("ofPhone").value,
        re: $("ofRe").value.trim(),
        email: ofEmail,
        company: $("ofCompany") ? $("ofCompany").value : undefined,
        role: $("ofRole").value === "Proprietário" ? "Administrador" : $("ofRole").value,
        isOwner: $("ofRole").value === "Proprietário",
        password: id ? undefined : $("ofPass").value
      };
      try {
        const changedPermissions = isAdmin() && (payload.isOwner !== state.user.isOwner ||
          ["re","company","role","rank"].some(field =>
            payload[field] !== (field === "company" ? state.user.companhia : state.user[field])));
        if (id === state.user.id && !changedPermissions) {
          const res = await apiCall("saveProfile", payload);
          state.user = res.user;
          renderUserHeader();
        } else {
          await apiCall("saveOfficer", payload);
          if (id === state.user.id) {
            state.user = (await apiCall("me")).user;
            renderUserHeader();
            applyRoleVisibility();
          }
        }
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
          currentPassword: state.user.firstAccessPending ? state.user.re : $("cpCurrent").value,
          newPassword: np
        });
        const first = state.user.mustChangePassword;
        state.user.mustChangePassword = false;
        state.user.firstAccessPending = false;
        $("changePassModal").classList.add("hidden");
        toast("Senha atualizada com sucesso.");
        if (first) await enterApp();
      } catch (err) { toast(err.message); }
    };

    $("dailySheetsBody").onclick = async (e) => {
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
          $("dailySheetsBody").replaceChildren();
          await loadCurrentView();
        }
      };
    }

    if ($("btnDownloadMonthly")) {
      $("btnDownloadMonthly").onclick = async () => {
        const btn = $("btnDownloadMonthly");
        const label = btn.textContent;
        btn.disabled = true;
        btn.textContent = "Atualizando e baixando...";
        try {
          await downloadReport("exportMonthlyXlsx",{month:state.month});
          toast("Planilha mensal atualizada e baixada (.xlsx).");
          refreshAllData().catch(() => {});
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
    force = window.createForceView({apiCall,esc,toast,todayIso,SCHEMA});
    orders = window.createOrdersView({$,esc,num,formatDateBr,formatInt,whatsappContact,collectPages,
      downloadWorkbook,toast,editLaunch:startEditLaunch,refresh:refreshAllData,canRead:() => Boolean(state.user?.isOwner && state.view === "ordens")});
    bindEvents();
    clearSession();
    try {
      const {user} = await apiCall("me", {}, {skipAuth:true});
      state.user = user;
      await enterApp();
      return;
    } catch {}
  });
  let orders;
})();
