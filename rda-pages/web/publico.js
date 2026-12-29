// =====================================================================
// ACESSO SEM LOGIN — DELEGADA / DEJEM
// Página pública (index.html#dejem) para o policial lançar somente os
// resultados do serviço Delegada/Dejem, sem login.
// Identificação declarada: Nome + RE + ID da escala (o ID fica só no site).
// Backend: ações públicas publicSubmitDejemDelegada / publicFindDejemDelegada
// que reutilizam o roteamento do RDA das equipes
// DEJEM/DELEGADA (aba RDA + aba DEJEM/DELEGADA, coluna do turno).
// =====================================================================
(() => {
  "use strict";

  const CFG = window.RDA_CONFIG || {};
  const SCHEMA = window.RDA_SCHEMA || {};
  const METRICS = SCHEMA.METRICS || {};

  const LS_DRAFT = "rda2cia_pub_draft_v1";
  const HASH = "#dejem";

  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => "r" + (a + i));

  //   aba "RDA" -> aba RDA, coluna da equipe (DEJEM/DELEGADA + turno)
  //   aba "OP"  -> aba DEJEM ou DELEGADA, coluna do turno
  const PUB_SECTIONS = [
    { key: "prod", title: "Produtividade", aba: "OP", ids: ["r9"] },
    { key: "forca", title: "Mapa Força", aba: "RDA", ids: ["r15", "r16"] },
    { key: "remocao", title: "Remoção de veículos", aba: "OP", ids: range(30, 35), gate: "r48" },
    { key: "fiscveic", title: "Fiscalização de Veículos", aba: "OP", ids: range(38, 45), gate: "r48" },
    { key: "condutores", title: "Condutores", aba: "OP", ids: ["r48", "r49"] },
    { key: "autuacoes", title: "Autuações de Trânsito", aba: "OP", ids: ["r51", "r52", "r54"] },
    { key: "fisccond", title: "Fiscalização de condutores", aba: "OP", ids: ["r61"],
      sub: { title: "Demais campos", ids: range(62, 65), gate: "r61" } },
    { key: "ocorr", title: "Ocorrências criminais", aba: "RDA", ids: range(89, 91), gate: "r61" },
    { key: "crimes", title: "Crimes", aba: "RDA", ids: range(93, 104), gate: "r61" },
    { key: "itens", title: "Itens apreendidos", aba: "RDA",
      ids: ["r106", "r107", "r108", "r109", "r110", "r111", "r112", "r113", "r114kg", "r114un", "r115", "r116"], gate: "r61" }
  ];

  const GATE_MSG = {
    r48: "Informe primeiro os condutores fiscalizados",
    r61: "Informe primeiro a quantidade de pessoas abordadas"
  };

  const TOTALS = [
    { id: "r46", label: "Total de veículos fiscalizados", parts: range(38, 45) },
    { id: "r36", label: "Total de Veículos removidos", parts: range(30, 35) },
    { id: "r55", label: "Total de Autos de Infração confeccionados", parts: ["r51", "r52", "r54"] },
    { id: "r25", label: "Total de Sinistros de trânsito com vítima (exceto fatal)", parts: [] }
  ];

  // Nome da equipe gravado na planilha
  const EQUIPE_PLANILHA = {
    DEJEM: { Matutino: "DEJEM Matutina", Vespertino: "DEJEM Vespertina", Noturno: "DEJEM Noturna" },
    DELEGADA: { Matutino: "DELEGADA MATUTINA", Vespertino: "DELEGADA VESPERTINA", Noturno: "DELEGADA NOTURNA" }
  };
  const equipePlanilha = (a, t) => (EQUIPE_PLANILHA[a] && EQUIPE_PLANILHA[a][t]) || `${a} ${t}`;

  const ALL_IDS = [];
  PUB_SECTIONS.forEach(s => {
    s.ids.forEach(id => ALL_IDS.push(id));
    if (s.sub) s.sub.ids.forEach(id => ALL_IDS.push(id));
  });

  const COMPANHIAS = (SCHEMA.COMPANHIAS && SCHEMA.COMPANHIAS.length)
    ? SCHEMA.COMPANHIAS : ["1ª Cia", "2ª Cia", "3ª Cia", "4ª Cia", "PTT", "EM"];

  const st = {
    atividade: "",
    values: {},
    bos: [],
    editing: null,       // lançamento em correção (retorno do servidor)
    lastSent: null,      // { re, idEscala } do último envio, para "Corrigir este lançamento"
    sending: false,
    draftTimer: null
  };

  // ===== utilitários =====
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
  const label = id => (METRICS[id] && METRICS[id].label) || id;
  const stepOf = id => (METRICS[id] && METRICS[id].step) || "1";
  const isFilled = v => v !== undefined && v !== null && String(v).trim() !== "";
  const abaOpName = () => st.atividade === "DELEGADA" ? "DELEGADA" : "DEJEM";
  const titleCase = s => s.charAt(0) + s.slice(1).toLowerCase();

  function isoLocal(d) {
    const z = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  }
  const todayIso = () => isoLocal(new Date());
  function yesterdayIso() { const d = new Date(); d.setDate(d.getDate() - 1); return isoLocal(d); }
  function dateBr(iso) {
    const p = String(iso || "").split("-");
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : "—";
  }
  function fmtNum(n) {
    return Number(n || 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  }
  function formatRe(v) {
    const s = String(v || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
    return /^\d{6}[0-9A-Z]$/.test(s) ? `${s.slice(0, 6)}-${s.slice(6)}` : String(v || "").trim().toUpperCase();
  }
  const reValid = v => /^\d{6}[0-9A-Z]$/.test(String(v || "").toUpperCase().replace(/[^0-9A-Z]/g, ""));

  async function api(action, payload, retried = false) {
    const canRetry = !retried && action === "publicSubmitDejemDelegada" && !payload.correcao;
    const retry = async () => {
      await new Promise(resolve => setTimeout(resolve, 1200 + Math.random() * 1000));
      return api(action,payload,true);
    };
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 100000);
    let res;
    try {
      res = await fetch(CFG.API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.assign({ action }, payload || {})),
        signal: controller.signal
      });
    } catch (err) {
      if (canRetry) return retry();
      throw new Error(err && err.name === "AbortError"
        ? "O servidor demorou para responder. Mantenha esta página aberta e tente novamente."
        : "Não foi possível conectar ao servidor. Verifique a internet e tente novamente.");
    } finally {
      clearTimeout(t);
    }
    let data;
    try { data = await res.json(); } catch {
      if (canRetry && [502,503,504].includes(res.status)) return retry();
      throw new Error("Resposta inválida do servidor.");
    }
    if (!data || !data.ok) {
      if (canRetry && data?.code === "db_busy") return retry();
      const msg = (data && (data.erro || data.error || data.message)) || "Erro ao processar a solicitação.";
      throw Object.assign(new Error(msg), {code:data?.code});
    }
    return data;
  }

  function showAlert(msg, type = "error") {
    const box = $("pubAlert");
    if (!msg) { box.classList.add("hidden"); box.textContent = ""; return; }
    box.className = `auth-alert ${type}`;
    box.textContent = msg;
    box.classList.remove("hidden");
    box.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  // ===== entrada / saída da página pública =====
  let verifiedRe = "", gateVersion = 0;
  function displayPublic(stage) {
    const gate = stage === "check" || stage === "registered";
    $("pubGate").classList.toggle("hidden",!gate);
    $("pubTop").classList.toggle("hidden",gate);
    $("pubCheckForm").classList.toggle("hidden",stage !== "check");
    $("pubRegistered").classList.toggle("hidden",stage !== "registered");
    $("pubChecked").classList.toggle("hidden",stage !== "new");
    $("pubForm").classList.toggle("hidden",gate);
    $("pubForm").classList.toggle("only-correction",stage === "lookup");
    $("pubSuccess").classList.add("hidden");
    $("pubCheckError").textContent = "";
    showAlert("");
    window.scrollTo(0,0);
  }
  function startCheck(re = "") {
    gateVersion++;
    verifiedRe = "";
    clearDraft();
    resetForm();
    closeReview();
    st.lastSent = st.pendingCode = st.editCode = null;
    $("pubSuccessData").replaceChildren();
    $("pubCorrRe").value = $("pubCorrEscala").value = $("pubCorrCode").value = "";
    $("pubCheckRe").value = re;
    displayPublic("check");
  }
  function requireLogin(re) {
    startCheck(re);
    $("pubKnownRe").textContent = re;
    displayPublic("registered");
    $("pubGoLogin").focus({preventScroll:true});
  }
  function goLogin() {
    const re = formatRe($("pubCheckRe").value);
    $("pubBackToLogin").click();
    $("loginRe").value = reValid(re) ? re : "";
    $("loginPass").value = "";
    ($("loginRe").value ? $("loginPass") : $("loginRe")).focus();
  }
  async function checkRe(event) {
    event.preventDefault();
    const input = $("pubCheckRe"), btn = $("pubCheckBtn");
    if (btn.disabled) return;
    if (!/^\d{6}-?[0-9a-z]$/i.test(input.value.trim())) {
      $("pubCheckError").textContent = "Informe seis números e o dígito final, que pode ser uma letra.";
      input.focus();
      return;
    }
    const re = input.value = formatRe(input.value);
    const version = ++gateVersion;
    input.readOnly = btn.disabled = true;
    btn.textContent = "Verificando…";
    $("pubCheckError").textContent = "";
    try {
      const result = await api("publicCheckRe",{re});
      if (version !== gateVersion) return;
      if (result.loginRequired === true) return requireLogin(re);
      if (result.loginRequired !== false) throw new Error("Não foi possível verificar o RE. Tente novamente.");
      verifiedRe = $("pubRe").value = $("pubCheckedRe").textContent = re;
      displayPublic("new");
    } catch (err) {
      if (version === gateVersion) $("pubCheckError").textContent = err.message;
    } finally {
      input.readOnly = btn.disabled = false;
      btn.textContent = "Verificar RE e continuar →";
    }
  }
  function enterPublic() {
    startCheck();
    document.body.classList.add("pub-mode");
    document.title = "Delegada/Dejem — acesso sem login | RDA";
    window.scrollTo(0, 0);
  }
  function leavePublic() {
    gateVersion++;
    document.body.classList.remove("pub-mode");
    document.title = "RDA | 1º BPTran";
  }
  function syncWithHash() {
    if (location.hash.toLowerCase() === HASH) enterPublic();
    else leavePublic();
  }

  // ===== renderização =====
  function metricHtml(id) {
    const step = stepOf(id);
    const decimal = step !== "1";
    return `
      <div class="pub-metric">
        <label for="pm_${esc(id)}">${esc(label(id))}</label>
        <input class="metric-pub-input" id="pm_${esc(id)}" data-pub-metric="${esc(id)}"
          type="number" min="0" step="${esc(step)}" inputmode="${decimal ? "decimal" : "numeric"}" />
      </div>`;
  }

  function abaTag(sec) {
    return sec.aba === "RDA" ? "Aba RDA" : `<span data-aba-op>Aba ${esc(abaOpName())}</span>`;
  }

  function renderSections() {
    const html = PUB_SECTIONS.map(sec => {
      const subHtml = sec.sub ? `
        <div data-gate-wrap="${esc(sec.sub.gate)}">
          <div class="pub-locked" data-locked><span class="lock" aria-hidden="true">🔒</span>${esc(sec.sub.title)} — ${esc(GATE_MSG[sec.sub.gate])}</div>
          <div class="pub-sec-body" data-unlocked>${sec.sub.ids.map(metricHtml).join("")}</div>
        </div>` : "";
      const box = `
        <div class="pub-sec" ${sec.gate ? "data-unlocked" : ""}>
          <div class="pub-sec-head">${esc(sec.title)} · ${abaTag(sec)}</div>
          <div class="pub-sec-body">${sec.ids.map(metricHtml).join("")}</div>
          ${subHtml}
        </div>`;
      if (!sec.gate) return box;
      return `
        <div data-gate-wrap="${esc(sec.gate)}">
          <div class="pub-locked" data-locked><span class="lock" aria-hidden="true">🔒</span>${esc(sec.title)} — ${esc(GATE_MSG[sec.gate])}</div>
          ${box}
        </div>`;
    }).join("");
    $("pubSections").innerHTML = `
      <div class="pub-locked" id="pubNoActivity"><span class="lock" aria-hidden="true">🔒</span>Selecione a atividade (DEJEM ou DELEGADA) para preencher os resultados.</div>
      <div id="pubSectionsInner">${html}</div>`;
  }

  function fillMetricInputs() {
    document.querySelectorAll("[data-pub-metric]").forEach(inp => {
      const v = st.values[inp.dataset.pubMetric];
      inp.value = isFilled(v) ? v : "";
      inp.classList.remove("invalid");
    });
  }

  function updateGates() {
    document.querySelectorAll("[data-gate-wrap]").forEach(w => {
      const open = isFilled(st.values[w.dataset.gateWrap]);
      w.querySelectorAll(":scope > [data-locked]").forEach(el => el.classList.toggle("hidden", open));
      w.querySelectorAll(":scope > [data-unlocked]").forEach(el => el.classList.toggle("hidden", !open));
    });
  }

  function updateTotals() {
    $("pubTotals").innerHTML = TOTALS.map(t => {
      const sum = t.parts.reduce((acc, id) => acc + (Number(st.values[id]) || 0), 0);
      return `<div class="pub-total"><span>${esc(t.label)}</span><strong>${fmtNum(sum)}</strong></div>`;
    }).join("");
  }

  function updateActivityUi() {
    const a = st.atividade;
    document.querySelectorAll('input[name="pubAtividade"]').forEach(r => { r.checked = r.value === a; });
    const comp = $("pubCompany").value;
    $("pubActivityStatus").textContent = a
      ? `${a}${comp ? ` da ${comp}` : ""} selecionada. ${comp ? "Escolha o turno e preencha os dados deste serviço." : "Selecione também a companhia."}`
      : "Nenhuma atividade selecionada.";
    const nome = titleCase(abaOpName());
    $("pubResultsTitle").textContent = `Resultados do RDA da equipe ${a ? nome : "Delegada/Dejem"}`;
    $("pubRoutingText").textContent = "Os resultados ficam no banco D1 e entram no Excel quando o relatório for baixado.";
    document.querySelectorAll("[data-aba-op]").forEach(el => { el.textContent = `Aba ${abaOpName()}`; });
    $("pubNoActivity").classList.toggle("hidden", !!a);
    $("pubSectionsInner").classList.toggle("hidden", !a);
    $("pubTotals").classList.toggle("hidden", !a);
    document.querySelector(".pub-activity-toggle").classList.remove("invalid");
  }

  function updateDateInfo() {
    $("pubDateInfo").textContent = `DATA DO INÍCIO: ${dateBr($("pubDate").value)}`;
  }

  function renderBos() {
    const wrap = $("pubBoList");
    wrap.innerHTML = st.bos.map((b, i) => `
      <div class="pub-bo-row" data-bo-i="${i}">
        <div class="field-group"><label class="field-label" for="bo_v_${i}">Viatura</label>
          <input class="input" id="bo_v_${i}" data-bo-f="vehicle" maxlength="60" value="${esc(b.vehicle)}" /></div>
        <div class="field-group"><label class="field-label" for="bo_t_${i}">Talão</label>
          <input class="input" id="bo_t_${i}" data-bo-f="ticket" maxlength="60" value="${esc(b.ticket)}" /></div>
        <div class="field-group"><label class="field-label" for="bo_n_${i}">Natureza</label>
          <input class="input" id="bo_n_${i}" data-bo-f="nature" maxlength="120" value="${esc(b.nature)}" /></div>
        <div class="field-group"><label class="field-label" for="bo_d_${i}">DP</label>
          <input class="input" id="bo_d_${i}" data-bo-f="station" maxlength="120" value="${esc(b.station)}" /></div>
        <div class="field-group"><label class="field-label" for="bo_b_${i}">BOPC</label>
          <input class="input" id="bo_b_${i}" data-bo-f="bopc" maxlength="60" value="${esc(b.bopc)}" /></div>
        <button type="button" class="pub-bo-remove" data-bo-remove="${i}">Remover</button>
      </div>`).join("");
  }

  const emptyBo = () => ({ vehicle: "", ticket: "", nature: "", station: "", bopc: "" });
  const boHasData = b => ["vehicle", "ticket", "nature", "station", "bopc"].some(k => String(b[k] || "").trim());

  // ===== estado <-> formulário =====
  function headerFields() {
    return {
      company: $("pubCompany").value,
      nome: $("pubNome").value.replace(/\s+/g, " ").trim().toUpperCase(),
      re: formatRe($("pubRe").value),
      idEscala: $("pubEscala").value.replace(/\s+/g, " ").trim().toUpperCase(),
      date: $("pubDate").value,
      shift: $("pubShift").value,
      pelotao: $("pubPelotao").value.trim(),
      location: $("pubLocation").value.trim(),
      area: $("pubArea").value.trim(),
      startTime: $("pubStart").value,
      endTime: $("pubEnd").value,
      notes: $("pubNotes").value.trim()
    };
  }

  function setHeaderFields(h) {
    $("pubCompany").value = COMPANHIAS.includes(h.company) ? h.company : "";
    $("pubNome").value = h.nome || "";
    $("pubRe").value = h.re || "";
    $("pubEscala").value = h.idEscala || "";
    $("pubDate").value = h.date || todayIso();
    $("pubShift").value = h.shift || "";
    $("pubPelotao").value = h.pelotao || "";
    $("pubLocation").value = h.location || "";
    $("pubArea").value = h.area || "";
    $("pubStart").value = h.startTime || "";
    $("pubEnd").value = h.endTime || "";
    $("pubNotes").value = h.notes || "";
  }

  function applyDateLimits() {
    const inp = $("pubDate");
    inp.min = yesterdayIso();
    inp.max = todayIso();
    if (!inp.value) inp.value = todayIso();
    updateDateInfo();
  }

  function refreshAll() {
    fillMetricInputs();
    updateActivityUi();
    updateGates();
    updateTotals();
    renderBos();
    updateDateInfo();
  }

  function resetForm() {
    st.atividade = "";
    st.values = {};
    st.bos = [emptyBo()];
    st.editing = null;
    setHeaderFields({});
    applyDateLimits();
    setEditingUi();
    document.querySelectorAll("#pubForm .invalid").forEach(el => el.classList.remove("invalid"));
    refreshAll();
  }

  // ===== rascunho local (não usado durante correção) =====
  let localDraft;
  function scheduleDraft() {
    if (st.editing) return;
    clearTimeout(st.draftTimer);
    st.draftTimer = setTimeout(() => {
      try {
        localDraft = structuredClone({
          savedAt: Date.now(), atividade: st.atividade, values: st.values, bos: st.bos, header: headerFields()
        });
      } catch (e) {}
    }, 400);
  }
  function clearDraft() {
    clearTimeout(st.draftTimer);
    localDraft = null;
    try { localStorage.removeItem(LS_DRAFT); } catch {}
  }
  function loadDraft() {
    try {
      const d = localDraft;
      if (!d || !d.savedAt || Date.now() - d.savedAt > 3 * 24 * 3600 * 1000) return false;
      st.atividade = d.atividade || "";
      st.values = d.values || {};
      st.bos = Array.isArray(d.bos) && d.bos.length ? d.bos : [emptyBo()];
      setHeaderFields(d.header || {});
      return true;
    } catch (e) { return false; }
  }

  // ===== correção =====
  function setEditingUi() {
    const ed = st.editing;
    $("pubEditingBanner").classList.toggle("hidden", !ed);
    $("pubCorrectIdle").classList.toggle("hidden", !!ed);
    $("pubCorrectBox").classList.add("hidden");
    $("pubRe").readOnly = true;
    $("pubEscala").readOnly = !!ed;
    $("pubBtnReview").textContent = ed ? "Revisar e enviar correção" : "Revisar e enviar";
    if (ed) {
      $("pubEditingText").textContent =
        `Protocolo ${ed.protocolo} · ${ed.company || ""} · ${ed.atividade} · ${dateBr(ed.date)} · ${ed.shift}. Ao enviar, o lançamento anterior será atualizado no banco.`;
    }
  }

  function loadLaunchIntoForm(l) {
    st.editing = l;
    st.atividade = l.atividade || "";
    st.values = Object.assign({}, l.values || {});
    st.bos = (l.bo || []).map(b => Object.assign(emptyBo(), b));
    if (!st.bos.length) st.bos = [emptyBo()];
    setHeaderFields({
      company: l.company, nome: l.nome, re: l.re, idEscala: l.idEscala, date: l.date, shift: l.shift,
      pelotao: l.pelotao, location: l.location, area: l.area,
      startTime: l.startTime, endTime: l.endTime, notes: l.notes
    });
    // a data original pode ser "ontem" — mantém dentro do limite permitido
    applyDateLimits();
    setEditingUi();
    refreshAll();
  }

  async function findLaunch(re, idEscala, btn, correctionCode = $("pubCorrCode").value.trim()) {
    showAlert("");
    if (!reValid(re)) { showAlert("Informe o RE completo com dígito (ex.: 123456-7)."); return; }
    if (!String(idEscala || "").trim()) { showAlert("Informe o ID da escala."); return; }
    if (!/^[\w-]{43}$/.test(correctionCode)) { showAlert("Informe o código de correção recebido no envio."); return; }
    const label0 = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Buscando…"; }
    try {
      const version = gateVersion;
      const res = await api("publicFindDejemDelegada", { re: formatRe(re), idEscala: String(idEscala).trim(), correctionCode });
      if (version !== gateVersion) return;
      displayPublic("edit");
      st.editCode = correctionCode;
      $("pubCorrCode").value = "";
      loadLaunchIntoForm(res.launch);
      showAlert(`Lançamento encontrado (protocolo ${res.launch.protocolo}). Corrija o que for preciso e clique em "Revisar e enviar correção".`, "info");
    } catch (err) {
      showAlert(err.message);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = label0; }
    }
  }

  // ===== validação =====
  function markInvalid(el) { if (el) el.classList.add("invalid"); return el; }

  function validate() {
    document.querySelectorAll("#pubForm .invalid").forEach(el => el.classList.remove("invalid"));
    const h = headerFields();

    if (!h.company) return { msg: "Selecione a companhia.", el: markInvalid($("pubCompany")) };
    if (!st.atividade) {
      const t = document.querySelector(".pub-activity-toggle");
      t.classList.add("invalid");
      return { msg: "Selecione a atividade: DEJEM ou DELEGADA.", el: t };
    }
    if (h.nome.length < 5) return { msg: "Informe o nome completo do responsável.", el: markInvalid($("pubNome")) };
    if (!reValid(h.re)) return { msg: "Informe a identificação funcional (RE) completa com dígito. Ex.: 123456-7.", el: markInvalid($("pubRe")) };
    if (!h.idEscala) return { msg: "Informe o ID da escala.", el: markInvalid($("pubEscala")) };
    if (!/^[0-9A-Z.\-\/_ ]{1,40}$/.test(h.idEscala)) {
      return { msg: "ID da escala inválido. Use apenas letras, números, ponto, hífen ou barra.", el: markInvalid($("pubEscala")) };
    }
    if (!h.date) return { msg: "Informe a data de início do serviço.", el: markInvalid($("pubDate")) };
    if (h.date > todayIso()) return { msg: "Não é possível lançar uma data futura.", el: markInvalid($("pubDate")) };
    if (h.date < yesterdayIso()) {
      return { msg: "Informe a data em que o serviço começou: hoje ou ontem. Datas anteriores devem ser lançadas por uma administradora.", el: markInvalid($("pubDate")) };
    }
    if (!h.shift) return { msg: "Selecione o turno do serviço.", el: markInvalid($("pubShift")) };
    if (!h.area) return { msg: "Informe o batalhão de área / CPA.", el: markInvalid($("pubArea")) };
    if (!h.location) return { msg: "Informe o local / endereço.", el: markInvalid($("pubLocation")) };
    if (!h.startTime) return { msg: "Informe o horário inicial.", el: markInvalid($("pubStart")) };
    if (!h.endTime) return { msg: "Informe o horário final.", el: markInvalid($("pubEnd")) };

    // Resultados: percorre na ordem visual, liberando seções bloqueadas conforme o preenchimento
    const ordered = [];
    PUB_SECTIONS.forEach(sec => {
      sec.ids.forEach(id => ordered.push({ id, gate: sec.gate }));
      if (sec.sub) sec.sub.ids.forEach(id => ordered.push({ id, gate: sec.sub.gate }));
    });
    // os portões (r48 e r61) primeiro, pois liberam as demais seções
    const gateFirst = ["r48", "r61"].map(id => ({ id })).concat(ordered.filter(o => o.id !== "r48" && o.id !== "r61"));
    for (const o of gateFirst) {
      const v = st.values[o.id];
      const inp = document.querySelector(`[data-pub-metric="${o.id}"]`);
      // v3.11: resultados são OPCIONAIS — campo em branco vale 0; só valida o que foi digitado
      if (!isFilled(v)) continue;
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0) {
        return { msg: `Valor inválido em "${label(o.id)}".`, el: markInvalid(inp) };
      }
      if (stepOf(o.id) === "1" && !Number.isInteger(n)) {
        return { msg: `"${label(o.id)}" deve ser um número inteiro.`, el: markInvalid(inp) };
      }
    }
    return null;
  }

  function collectPayload() {
    const h = headerFields();
    const values = {};
    ALL_IDS.forEach(id => { values[id] = Number(st.values[id]) || 0; }); // v3.11: em branco = 0
    return {
      registro: {
        company: h.company,
        atividade: st.atividade,
        nome: h.nome, re: h.re, idEscala: h.idEscala,
        date: h.date, shift: h.shift, pelotao: h.pelotao,
        location: h.location, area: h.area, startTime: h.startTime, endTime: h.endTime,
        values,
        bo: st.bos.filter(boHasData).map(b => ({
          vehicle: String(b.vehicle || "").trim(), ticket: String(b.ticket || "").trim(),
          nature: String(b.nature || "").trim(), station: String(b.station || "").trim(),
          bopc: String(b.bopc || "").trim()
        })),
        notes: h.notes
      },
      correcao: st.editing ? { id: st.editing.id, re: h.re, idEscala: h.idEscala } : null
    };
  }

  // ===== revisão =====
  function openReview() {
    if (!st.editing && (!verifiedRe || verifiedRe !== $("pubRe").value)) {
      if (!$("pubForm").classList.contains("only-correction")) startCheck();
      return;
    }
    showAlert("");
    document.querySelectorAll(".pub-inline-err").forEach(el => el.remove());
    const err = validate();
    if (err) {
      showAlert(err.msg);
      // mensagem também junto ao campo, pois a tela rola até ele
      const host = err.el && (err.el.closest(".pub-metric, .field-group, .pub-activity-toggle") || err.el);
      if (host && host.insertAdjacentHTML) {
        host.insertAdjacentHTML("afterend", `<div class="pub-inline-err" role="alert">${esc(err.msg)}</div>`);
      }
      if (err.el && err.el.focus) setTimeout(() => { err.el.scrollIntoView({ behavior: "smooth", block: "center" }); err.el.focus({ preventScroll: true }); }, 50);
      return;
    }
    const p = collectPayload().registro;
    const row = (k, v) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`;
    const servico = `
      <div class="pub-review-group"><h3>Serviço</h3><table class="pub-review-table">
        ${row("Companhia", p.company)}
        ${row("Atividade", p.atividade)}
        ${row("Data de início", dateBr(p.date))}
        ${row("Turno", p.shift)}
        ${row("Equipe na planilha", equipePlanilha(p.atividade, p.shift))}
        ${p.pelotao ? row("Equipe / pelotão", p.pelotao) : ""}
        ${row("Local / endereço", p.location)}
        ${p.area ? row("Batalhão de área / CPA", p.area) : ""}
        ${row("Horário", `${p.startTime} às ${p.endTime}`)}
      </table></div>
      <div class="pub-review-group"><h3>Responsável</h3><table class="pub-review-table">
        ${row("Nome", p.nome)}${row("Identificação funcional", p.re)}${row("ID da escala", p.idEscala)}
      </table></div>`;

    const groups = PUB_SECTIONS.map(sec => {
      const ids = sec.ids.concat(sec.sub ? sec.sub.ids : []);
      const filled = ids.filter(id => Number(p.values[id]) > 0);
      if (!filled.length) return "";
      const aba = sec.aba === "RDA" ? "Aba RDA" : `Aba ${p.atividade}`;
      return `<div class="pub-review-group"><h3>${esc(sec.title)} · ${esc(aba)}</h3><table class="pub-review-table">
        ${filled.map(id => row(label(id), fmtNum(p.values[id]))).join("")}</table></div>`;
    }).join("");

    const totals = `<div class="pub-review-group"><h3>Totais</h3><table class="pub-review-table">
      ${TOTALS.map(t => row(t.label, fmtNum(t.parts.reduce((a, id) => a + (Number(p.values[id]) || 0), 0)))).join("")}
    </table></div>`;

    const bos = p.bo.length
      ? `<div class="pub-review-group"><h3>Registros de BO (${p.bo.length})</h3><table class="pub-review-table">
          ${p.bo.map(b => row(`VTR ${b.vehicle || "-"} · Talão ${b.ticket || "-"}`, `${b.nature || "-"} · ${b.station || "-"}${b.bopc ? " · BOPC " + b.bopc : ""}`)).join("")}
        </table></div>`
      : "";
    const notes = p.notes ? `<div class="pub-review-group"><h3>Observações</h3><p style="margin:0;white-space:pre-wrap;">${esc(p.notes)}</p></div>` : "";
    const warnings = SCHEMA.avisosLancamento(p);
    const notices = warnings.length ? `<div class="auth-alert info launch-warnings"><strong>Confira o preenchimento</strong>
      <ul>${warnings.map(warning => `<li>${esc(warning)}</li>`).join("")}</ul></div>` : "";

    $("pubReviewBody").innerHTML = notices + servico +
      (groups || `<div class="pub-review-group"><h3>Resultados</h3><p class="pub-review-empty">Todos os resultados foram informados como 0.</p></div>`) +
      (groups ? `<p class="pub-hint" style="margin:-4px 0 14px;">Os demais resultados foram informados como 0.</p>` : "") +
      totals + bos + notes;
    $("pubReviewConfirm").textContent = st.editing ? "Confirmar correção" : "Confirmar e enviar";
    $("pubReviewModal").classList.remove("hidden");
    $("pubReviewConfirm").focus();
  }

  function closeReview() { $("pubReviewModal").classList.add("hidden"); }

  async function confirmSend() {
    if (st.sending) return;
    st.sending = true;
    const btn = $("pubReviewConfirm");
    const label0 = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Enviando…";
    try {
      const payload = collectPayload();
      const identity = JSON.stringify([payload.registro.re,payload.registro.idEscala]);
      if (!st.editing && st.pendingIdentity !== identity) st.pendingCode = null;
      if (!st.editing && !st.pendingCode) {
        st.pendingIdentity = identity;
        const bytes = crypto.getRandomValues(new Uint8Array(32));
        st.pendingCode = btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
      }
      payload.correctionCode = st.editing ? st.editCode : st.pendingCode;
      if (st.editing) payload.expectedVersion = Number(st.editing.version) || 1;
      const res = await api("publicSubmitDejemDelegada", payload);
      st.pendingCode = null;
      closeReview();
      clearDraft();
      st.lastSent = { re: payload.registro.re, idEscala: payload.registro.idEscala, code:payload.correctionCode };
      showSuccess(res);
    } catch (err) {
      closeReview();
      if (err.code === "login_required") return requireLogin($("pubRe").value);
      showAlert(err.message);
    } finally {
      st.sending = false;
      btn.disabled = false;
      btn.textContent = label0;
    }
  }

  function showSuccess(res) {
    const l = res.launch || {};
    showAlert("");
    $("pubSuccessTitle").textContent = res.corrigido ? "Correção registrada" : "Lançamento registrado";
    $("pubSuccessText").textContent = res.corrigido
      ? "O lançamento anterior foi substituído pelos novos valores."
      : "Obrigado! Os resultados deste serviço foram salvos.";
    const dd = (k, v) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`;
    $("pubSuccessData").innerHTML =
      dd("Protocolo", l.protocolo || "—") +
      dd("Código de correção", st.lastSent.code) +
      dd("Companhia", l.company || "—") +
      dd("Atividade", `${l.atividade || ""} · ${l.shift || ""}`) +
      dd("Data de início", dateBr(l.date)) +
      dd("Responsável", `${l.nome || ""} (${l.re || ""})`) +
      dd("ID da escala", l.idEscala || "—") +
      dd("Status", "Salvo no banco D1");
    st.editing = null;
    $("pubForm").classList.add("hidden");
    $("pubSuccess").classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ===== eventos =====
  function bind() {
    window.addEventListener("hashchange", syncWithHash);
    $("pubCheckForm").onsubmit = checkRe;
    $("pubCheckRe").oninput = e => {
      $("pubCheckError").textContent = "";
      if (/^\d{6}[a-z0-9]$/i.test(e.target.value)) e.target.value = formatRe(e.target.value);
    };
    $("pubDirectLogin").onclick = $("pubGoLogin").onclick = goLogin;
    $("pubRetry").onclick = () => { startCheck($("pubCheckRe").value); $("pubCheckRe").select(); };
    $("pubChangeRe").onclick = () => {
      if (confirm("Corrigir o RE? Os dados deste formulário serão descartados.")) startCheck(verifiedRe);
    };
    $("pubPrevious").onclick = () => {
      gateVersion++;
      displayPublic("lookup");
      $("pubCorrRe").value = formatRe($("pubCheckRe").value);
      $("pubBtnOpenCorrect").click();
    };

    $("pubBackToLogin").addEventListener("click", e => {
      e.preventDefault();
      history.pushState("", document.title, location.pathname + location.search);
      leavePublic();
    });

    $("pubCompany").addEventListener("change", () => {
      $("pubCompany").classList.remove("invalid");
      document.querySelectorAll(".pub-inline-err").forEach(el => el.remove());
      updateActivityUi();
      scheduleDraft();
    });

    document.querySelectorAll('input[name="pubAtividade"]').forEach(r => {
      r.addEventListener("change", () => {
        st.atividade = r.value;
        updateActivityUi();
        scheduleDraft();
        document.querySelectorAll(".pub-inline-err").forEach(el => el.remove());
        if (!$("pubShift").value) $("pubShift").focus({ preventScroll: true });
      });
    });

    $("pubSections").addEventListener("input", e => {
      const inp = e.target.closest("[data-pub-metric]");
      if (!inp) return;
      const id = inp.dataset.pubMetric;
      inp.classList.remove("invalid");
      const before = isFilled(st.values[id]);
      if (inp.value === "") delete st.values[id];
      else st.values[id] = inp.value;
      if ((id === "r48" || id === "r61") && before !== isFilled(st.values[id])) updateGates();
      updateTotals();
      scheduleDraft();
    });
    // impede que a rolagem do mouse altere números sem querer
    $("pubSections").addEventListener("wheel", e => {
      if (e.target.matches("[data-pub-metric]") && document.activeElement === e.target) e.target.blur();
    }, { passive: true });

    $("pubForm").addEventListener("input", e => {
      if (e.target.matches(".input")) e.target.classList.remove("invalid");
      document.querySelectorAll(".pub-inline-err").forEach(el => el.remove());
      if (e.target.id === "pubDate") updateDateInfo();
      if (!e.target.closest("#pubSections") && !e.target.closest("#pubCorrectBox")) scheduleDraft();
    });
    $("pubForm").addEventListener("change", e => {
      if (e.target.id === "pubDate") updateDateInfo();
    });
    $("pubRe").addEventListener("blur", () => { $("pubRe").value = formatRe($("pubRe").value); });
    $("pubCorrRe").addEventListener("blur", () => { $("pubCorrRe").value = formatRe($("pubCorrRe").value); });
    $("pubNome").addEventListener("blur", () => { $("pubNome").value = $("pubNome").value.replace(/\s+/g, " ").trim().toUpperCase(); });

    $("pubForm").addEventListener("submit", e => { e.preventDefault(); openReview(); });

    // BO
    $("pubBtnAddBo").addEventListener("click", () => {
      st.bos.push(emptyBo());
      renderBos();
      const last = $("pubBoList").querySelector(".pub-bo-row:last-child input");
      if (last) last.focus();
      scheduleDraft();
    });
    $("pubBoList").addEventListener("input", e => {
      const row = e.target.closest("[data-bo-i]");
      if (!row || !e.target.dataset.boF) return;
      st.bos[Number(row.dataset.boI)][e.target.dataset.boF] = e.target.value;
    });
    $("pubBoList").addEventListener("click", e => {
      const b = e.target.closest("[data-bo-remove]");
      if (!b) return;
      st.bos.splice(Number(b.dataset.boRemove), 1);
      renderBos();
      scheduleDraft();
    });

    // Corrigir
    $("pubBtnOpenCorrect").addEventListener("click", () => {
      $("pubCorrectIdle").classList.add("hidden");
      $("pubCorrectBox").classList.remove("hidden");
      $("pubCorrRe").value = $("pubCorrRe").value || formatRe($("pubRe").value);
      $("pubCorrRe").focus();
    });
    $("pubBtnCloseCorrect").addEventListener("click", () => {
      if ($("pubForm").classList.contains("only-correction")) return startCheck();
      $("pubCorrectBox").classList.add("hidden");
      $("pubCorrectIdle").classList.remove("hidden");
    });
    $("pubBtnFind").addEventListener("click", () => findLaunch($("pubCorrRe").value, $("pubCorrEscala").value, $("pubBtnFind")));
    ["pubCorrRe", "pubCorrEscala", "pubCorrCode"].forEach(id => $(id).addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); $("pubBtnFind").click(); }
    }));
    $("pubBtnCancelEdit").addEventListener("click", () => {
      if (!confirm("Cancelar a correção? As alterações não enviadas serão descartadas.")) return;
      startCheck();
      showAlert("");
    });

    // Revisão
    $("pubReviewClose").addEventListener("click", closeReview);
    $("pubReviewBack").addEventListener("click", closeReview);
    $("pubReviewConfirm").addEventListener("click", confirmSend);
    $("pubReviewModal").addEventListener("click", e => { if (e.target.id === "pubReviewModal") closeReview(); });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && !$("pubReviewModal").classList.contains("hidden") && !st.sending) closeReview();
    });

    // Sucesso
    $("pubBtnNew").addEventListener("click", () => {
      startCheck();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    $("pubBtnCorrectThis").addEventListener("click", () => {
      if (st.lastSent) findLaunch(st.lastSent.re, st.lastSent.idEscala, $("pubBtnCorrectThis"), st.lastSent.code);
    });
  }

  window.addEventListener("DOMContentLoaded", () => {
    try { localStorage.removeItem(LS_DRAFT); } catch {}
    if (!$("publicScreen")) return;
    $("pubCompany").insertAdjacentHTML("beforeend",
      COMPANHIAS.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join(""));
    renderSections();
    bind();
    resetForm();
    if (loadDraft()) {
      applyDateLimits();
      refreshAll();
    }
    syncWithHash();
  });
})();
