const ADMIN_VIEWS = new Set(["resumo-mensal", "resumo-geral", "policiais", "planilhas"]);

  async function enterApp() {
    $("authScreen").classList.add("hidden");
    $("appShell").classList.remove("hidden");
    renderUserHeader();
    applyRoleVisibility();
    populateFilterSelects();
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

  function applyRoleVisibility() {
    const admin = isAdmin();
    document.querySelectorAll(".admin-only").forEach(el => {
      el.classList.toggle("hidden", !admin);
    });
    if (!admin && ADMIN_VIEWS.has(state.view)) {
      startNewLaunch();
    }
  }

  async function refreshAllData() {
    try {
      const promises = [
        apiCall("listLaunches", { month: state.month })
      ];
      if (isAdmin()) {
        promises.push(apiCall("listDailySheets", { month: state.month }));
        promises.push(apiCall("listOfficers"));
      }
      const [launchRes, sheetRes, offRes] = await Promise.all(promises);
      state.launches = launchRes.launches || [];
      if (sheetRes) {
        state.dailySheets = sheetRes.days || [];
        if (sheetRes.config) state.monthConfig = sheetRes.config;
      }
      if (offRes && offRes.officers) state.officers = offRes.officers;

      renderCurrentView();
    } catch (err) {
      toast(err.message);
    }
  }

  function setView(viewName) {
    if (ADMIN_VIEWS.has(viewName) && !isAdmin()) {
      toast("Acesso restrito ao Administrador.");
      return;
    }
    state.view = viewName;
    document.querySelectorAll(".view-panel").forEach(el => {
      el.classList.toggle("hidden", el.id !== `view-${viewName}`);
    });
    document.querySelectorAll(".nav-item").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });
    $("sidebar").classList.remove("open");
    renderCurrentView();
  }
