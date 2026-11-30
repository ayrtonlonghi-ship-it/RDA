<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>RDA - 2ª CIA | 1º BPTran</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>

  <!-- TELA DE LOGIN / CADASTRO / RECUPERAÇÃO -->
  <section id="authScreen" class="auth-screen">
    <div class="auth-card">
      <div class="auth-brand">
        <div class="brand-icon brand-icon-dark" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="4" width="7" height="5" rx="1.5"/>
            <rect x="14" y="15" width="7" height="5" rx="1.5"/>
            <path d="M10 6.5h4a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H9a2 2 0 0 0-2 2v3h7"/>
          </svg>
        </div>
        <div>
          <h1 id="authUnitTitle">RDA · 2ª CIA</h1>
          <p id="authUnitSub">1º BPTRAN · TRÂNSITO</p>
        </div>
      </div>

      <div id="authAlert" class="auth-alert hidden"></div>

      <!-- FORMULÁRIO LOGIN -->
      <form id="loginForm">
        <p class="auth-subtitle">Acesse com sua identificação funcional (RE) e senha cadastrada.</p>
        <div class="field-group" style="margin-bottom: 12px;">
          <label class="field-label" for="loginRe">Identificação funcional (RE)</label>
          <input id="loginRe" class="input" type="text" autocomplete="username" placeholder="Ex.: 151117-3" required />
        </div>
        <div class="field-group" style="margin-bottom: 16px;">
          <label class="field-label" for="loginPass">Senha</label>
          <input id="loginPass" class="input" type="password" autocomplete="current-password" placeholder="Digite sua senha" required />
        </div>
        <button id="btnLogin" class="btn btn-primary" type="submit" style="width:100%;">Entrar no sistema</button>

        <div class="auth-footer-links">
          <button type="button" class="text-btn" id="btnShowReset">Esqueci minha senha</button>
          <button type="button" class="text-btn" id="btnShowConfig">Configurar conexão</button>
          <button type="button" class="text-btn" id="btnShowRegister">Cadastrar-se</button>
        </div>
      </form>

      <!-- FORMULÁRIO RECUPERAÇÃO DE SENHA -->
      <form id="resetForm" class="hidden">
        <p class="auth-subtitle">Informe sua identificação funcional e e-mail cadastrado para receber o código de recuperação. Se o código não chegar, verifique a caixa de spam ou procure o Administrador.</p>
        <div class="field-group" style="margin-bottom: 12px;">
          <label class="field-label" for="resetRe">Identificação funcional (RE)</label>
          <input id="resetRe" class="input" type="text" placeholder="Ex.: 151117-3" required />
        </div>
        <div class="field-group" style="margin-bottom: 12px;">
          <label class="field-label" for="resetEmail">E-mail cadastrado</label>
          <input id="resetEmail" class="input" type="email" placeholder="nome@policiamilitar.sp.gov.br" required />
        </div>
        <div id="resetStep2" class="hidden">
          <div class="field-group" style="margin-bottom: 12px;">
            <label class="field-label" for="resetCode">Código enviado por e-mail</label>
            <input id="resetCode" class="input" type="text" placeholder="Ex.: 482910" />
          </div>
          <div class="field-group" style="margin-bottom: 14px;">
            <label class="field-label" for="resetNewPass">Nova senha (mínimo 6 caracteres)</label>
            <input id="resetNewPass" class="input" type="password" minlength="6" placeholder="Nova senha" />
          </div>
        </div>
        <button id="btnResetSubmit" class="btn btn-primary" type="submit" style="width:100%;">Enviar código por e-mail</button>
        <div class="auth-footer-links">
          <button type="button" class="text-btn" id="btnBackFromReset">← Voltar ao login</button>
        </div>
      </form>

      <!-- FORMULÁRIO CADASTRO DE NOVO USUÁRIO -->
      <form id="registerForm" class="hidden">
        <p class="auth-subtitle">Cadastre-se com nome completo, RE com dígito e e-mail. Enviamos um código de verificação para o seu e-mail. Após o cadastro, o Administrador ativa o seu acesso.</p>
        <div class="field-group" style="margin-bottom: 10px;">
          <label class="field-label" for="regName">Nome completo</label>
          <input id="regName" class="input" type="text" placeholder="Ex.: João da Silva" required />
        </div>
        <div class="field-group" style="margin-bottom: 10px;">
          <label class="field-label" for="regRe">Identificação funcional (RE) com dígito</label>
          <input id="regRe" class="input" type="text" placeholder="Ex.: 151117-3" required />
        </div>
        <div class="field-group" style="margin-bottom: 12px;">
          <label class="field-label" for="regEmail">E-mail institucional</label>
          <input id="regEmail" class="input" type="email" placeholder="nome@policiamilitar.sp.gov.br" required />
        </div>
        <div id="registerStep2" class="hidden">
          <div class="field-group" style="margin-bottom: 12px;">
            <label class="field-label" for="regCode">Código enviado por e-mail</label>
            <input id="regCode" class="input" type="text" placeholder="Ex.: 482910" />
          </div>
          <div class="field-group" style="margin-bottom: 10px;">
            <label class="field-label" for="regPass">Senha (mínimo 6 caracteres)</label>
            <input id="regPass" class="input" type="password" minlength="6" placeholder="Crie uma senha" />
          </div>
          <div class="field-group" style="margin-bottom: 14px;">
            <label class="field-label" for="regPassConfirm">Confirme a senha</label>
            <input id="regPassConfirm" class="input" type="password" minlength="6" placeholder="Repita a senha" />
          </div>
        </div>
        <button id="btnRegSubmit" class="btn btn-primary" type="submit" style="width:100%;">Enviar código por e-mail</button>
        <div class="auth-footer-links">
          <button type="button" class="text-btn" id="btnBackFromRegister">← Voltar ao login</button>
        </div>
      </form>
    </div>
  </section>

  <!-- APLICAÇÃO LOGADA -->
  <div id="appShell" class="app-shell hidden">
    <!-- TOPBAR -->
    <header class="topbar">
      <div class="topbar-left">
        <button id="mobileMenuBtn" class="mobile-menu-btn" type="button" aria-label="Abrir menu">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
          </svg>
        </button>
        <div class="brand-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="4" width="7" height="5" rx="1.5"/>
            <rect x="14" y="15" width="7" height="5" rx="1.5"/>
            <path d="M10 6.5h4a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H9a2 2 0 0 0-2 2v3h7"/>
          </svg>
        </div>
        <div class="topbar-brand-text">
          <div class="topbar-title-row">
            <strong>RDA</strong>
            <span>RELATÓRIO DIÁRIO DE ATIVIDADES | 2ª CIA</span>
          </div>
          <div class="topbar-sub">TRÂNSITO · 1º BPTRAN</div>
        </div>
      </div>

      <div class="topbar-center">
        <div class="month-picker-box">
          <span class="month-picker-label">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
            </svg>
            Mês e ano
          </span>
          <input id="globalMonthPicker" class="month-picker-input" type="month" />
        </div>
      </div>

      <div class="topbar-right">
        <button id="userProfileBtn" class="user-pill" type="button" title="Alterar minha senha" style="background:transparent;border:none;">
          <div id="userAvatar" class="user-avatar">P</div>
          <div class="user-meta">
            <strong id="userDisplayName">Usuário</strong>
            <span id="userDisplaySub">—</span>
          </div>
        </button>
        <button id="btnLogout" class="icon-logout-btn" type="button" title="Sair">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
          </svg>
        </button>
      </div>
    </header>

    <div class="shell-body">
      <!-- SIDEBAR -->
      <aside id="sidebar" class="sidebar">
        <div class="sidebar-brand">
          <div class="brand-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="4" width="7" height="5" rx="1.5"/>
              <rect x="14" y="15" width="7" height="5" rx="1.5"/>
              <path d="M10 6.5h4a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H9a2 2 0 0 0-2 2v3h7"/>
            </svg>
          </div>
          <strong>RDA - 2ª CIA</strong>
          <span>TRÂNSITO</span>
        </div>

        <nav class="sidebar-nav" id="sidebarNav">
          <button class="nav-item admin-only active" data-view="resumo-mensal" type="button">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
            Resumo mensal
          </button>
          <button class="nav-item admin-only" data-view="resumo-geral" type="button">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><rect x="7" y="10" width="3" height="7"/><rect x="12" y="6" width="3" height="11"/><rect x="17" y="13" width="3" height="4"/></svg>
            Resumo geral
          </button>
          <button class="nav-item" data-view="novo-lancamento" type="button">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Novo lançamento
          </button>
          <button class="nav-item" data-view="lancamentos" type="button">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
            Lançamentos
          </button>
          <button class="nav-item admin-only" data-view="policiais" type="button">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            Policiais
          </button>
          <button class="nav-item admin-only" data-view="planilhas" type="button">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/></svg>
            Planilhas
          </button>
        </nav>

        <div class="sidebar-footer">
          <div><span id="connDot" class="status-dot warn"></span><span id="connLabel">Verificando...</span></div>
          <div style="margin-top:4px;">1º BPTran · 2ª Cia P3</div>
        </div>
      </aside>

      <!-- CONTEÚDO PRINCIPAL -->
      <main class="main-content">

        <!-- VIEW 1: RESUMO MENSAL -->
        <section id="view-resumo-mensal" class="view-panel">
          <div class="page-header">
            <div>
              <div class="page-eyebrow">ACOMPANHAMENTO DA COMPANHIA</div>
              <h2 class="page-title">Resumo mensal</h2>
              <p class="page-sub" id="rmSubtitle">—</p>
            </div>
            <div class="page-actions">
              <button id="btnExportDay" class="btn btn-secondary" type="button">Exportar resumo do dia</button>
              <button class="btn btn-primary" type="button" data-go-new>+ Novo lançamento</button>
            </div>
          </div>

          <div class="filter-bar">
            <div class="field-group">
              <label class="field-label" for="rmFilterTeam">Equipe</label>
              <select id="rmFilterTeam" class="select"></select>
            </div>
            <div class="field-group">
              <label class="field-label" for="rmFilterActivity">Atividade</label>
              <select id="rmFilterActivity" class="select"></select>
            </div>
            <div class="field-group">
              <label class="field-label" for="rmFilterDate">Data</label>
              <input id="rmFilterDate" class="input" type="date" />
            </div>
            <button id="rmClearFilters" class="btn btn-secondary" type="button">Limpar filtros</button>
          </div>

          <div class="kpi-grid">
            <div class="kpi-card">
              <div class="kpi-head"><span>Autuações</span></div>
              <div class="kpi-value" id="kpiAutuacoes">0</div>
              <div class="kpi-foot">DETRAN, DSV, AIIPPP e outras</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-head"><span>Veículos fiscalizados</span></div>
              <div class="kpi-value" id="kpiVeicFisc">0</div>
              <div class="kpi-foot">Todas as categorias</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-head"><span>Ocorrências atendidas</span></div>
              <div class="kpi-value" id="kpiOcorrencias">0</div>
              <div class="kpi-foot">Resultados informados pelas equipes</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-head"><span>Veículos removidos</span></div>
              <div class="kpi-value" id="kpiVeicRem">0</div>
              <div class="kpi-foot">Todas as categorias</div>
            </div>
          </div>

          <div class="dash-split">
            <div class="card" style="margin-bottom:0;">
              <div class="card-accent-title">
                <div class="card-accent-left">
                  <div class="accent-bar"></div>
                  <div>
                    <h3>Autuações por dia</h3>
                    <p>Totais registrados no filtro atual</p>
                  </div>
                </div>
                <span class="pill-badge" id="chartDaysPill">30 dias</span>
              </div>
              <div id="dailyChart" class="chart-wrap"></div>
            </div>

            <div class="card" style="margin-bottom:0;">
              <div class="card-accent-title">
                <div class="card-accent-left">
                  <div class="accent-bar"></div>
                  <div><h3>Emprego e participação</h3></div>
                </div>
              </div>
              <div class="stat-list">
                <div class="stat-row"><span>Lançamentos</span><strong id="statLancamentos">0</strong></div>
                <div class="stat-row"><span>Dias com registros</span><strong id="statDias">0 / 30</strong></div>
                <div class="stat-row"><span>Empregos de efetivo</span><strong id="statEfetivo">0</strong></div>
                <div class="stat-row"><span>Empregos de viaturas</span><strong id="statViaturas">0</strong></div>
              </div>
              <p class="stat-note">Efetivo e viaturas são somas de empregos informados. Uma pessoa ou viatura pode aparecer em mais de um serviço.</p>
            </div>
          </div>

          <div class="card" style="margin-top:18px;">
            <div class="card-accent-title">
              <div class="card-accent-left">
                <div class="accent-bar"></div>
                <div>
                  <h3>Últimos lançamentos</h3>
                  <p>Responsável identificado em cada envio</p>
                </div>
              </div>
              <button id="btnViewAllLancamentos" class="link-action" type="button">Ver todos &gt;</button>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Data / atividade</th>
                    <th>Equipe</th>
                    <th>Responsável</th>
                    <th>Autuações</th>
                    <th>Drive</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody id="rmRecentBody"></tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- VIEW 2: RESUMO GERAL -->
        <section id="view-resumo-geral" class="view-panel hidden">
          <div class="page-header">
            <div>
              <div class="page-eyebrow">2ª CIA · 1º BPTRAN</div>
              <h2 class="page-title">Resumo geral das atividades</h2>
              <p class="page-sub" id="rgSubtitle">—</p>
            </div>
            <div class="page-actions">
              <button class="btn btn-secondary btn-refresh-data" type="button">Atualizar</button>
            </div>
          </div>

          <div class="filter-bar two-col">
            <div class="field-group">
              <label class="field-label" for="rgFilterTeam">Equipe</label>
              <select id="rgFilterTeam" class="select"></select>
            </div>
            <div class="field-group">
              <label class="field-label" for="rgFilterDate">Data</label>
              <input id="rgFilterDate" class="input" type="date" />
            </div>
            <button id="rgClearFilters" class="btn btn-secondary" type="button">Limpar filtros</button>
          </div>

          <div class="card">
            <div class="card-accent-title">
              <div class="card-accent-left">
                <div class="accent-bar"></div>
                <div>
                  <h3>Todas as atividades</h3>
                  <p>Deixe a data vazia para consultar o mês inteiro. Clique em uma atividade abaixo para conferir seus indicadores.</p>
                </div>
              </div>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Atividade</th>
                    <th>Lançamentos</th>
                    <th>Autuações</th>
                    <th>Veículos fiscalizados</th>
                    <th>Ocorrências atendidas</th>
                    <th>Veículos removidos</th>
                  </tr>
                </thead>
                <tbody id="rgSummaryBody"></tbody>
              </table>
            </div>
          </div>

          <div id="rgActivityCards" class="activity-cards-list"></div>
        </section>

        <!-- VIEW 3: NOVO LANÇAMENTO / EDIÇÃO -->
        <section id="view-novo-lancamento" class="view-panel hidden">
          <div class="page-header">
            <div>
              <div class="page-eyebrow" id="nlEyebrow">REGISTRO DA EQUIPE</div>
              <h2 class="page-title" id="nlTitle">Novo lançamento</h2>
              <p class="page-sub" id="nlSub">Informe apenas os resultados deste serviço.</p>
            </div>
            <div class="page-actions">
              <button id="btnCancelEdit" class="btn btn-secondary hidden" type="button">Cancelar edição</button>
            </div>
          </div>

          <div class="identity-banner">
            <div class="identity-banner-left">
              <div class="identity-shield" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                  <polyline points="9 12 11 14 15 10"/>
                </svg>
              </div>
              <div>
                <strong id="bannerUserName">Você está lançando como —</strong>
                <span id="bannerUserSub">Identificação —</span>
              </div>
            </div>
            <button id="btnSwitchUser" class="link-action" type="button">Trocar usuário</button>
          </div>

          <form id="launchForm">
            <!-- 01 DADOS DO SERVIÇO -->
            <div class="card">
              <div class="step-header">
                <div class="step-title-wrap">
                  <span class="step-num">01</span>
                  <h3>Dados do serviço</h3>
                </div>
              </div>
              <p class="page-sub" style="margin-bottom:14px;">Informe a data em que o serviço começou, mesmo quando terminou no dia seguinte.</p>

              <div class="form-grid-4">
                <div class="field-group">
                  <label class="field-label" for="fDate">Data de início do serviço <span class="req-star">*</span></label>
                  <input id="fDate" class="input" type="date" required />
                </div>
                <div class="field-group">
                  <label class="field-label" for="fTeam">Equipe / pelotão do serviço <span class="req-star">*</span></label>
                  <select id="fTeam" class="select" required></select>
                </div>
                <div class="field-group">
                  <label class="field-label" for="fShift">Turno do serviço <span class="req-star">*</span></label>
                  <select id="fShift" class="select" required></select>
                </div>
                <div class="field-group">
                  <label class="field-label" for="fOperation">Tipo de atividade <span class="req-star">*</span></label>
                  <select id="fOperation" class="select" required></select>
                </div>
              </div>

              <div class="form-grid-3" style="margin-top:12px;">
                <div class="field-group">
                  <label class="field-label" for="fStartTime">Horário inicial <span class="req-star hidden" data-req-op>*</span></label>
                  <input id="fStartTime" class="input" type="time" />
                </div>
                <div class="field-group">
                  <label class="field-label" for="fEndTime">Horário final <span class="req-star hidden" data-req-op>*</span></label>
                  <input id="fEndTime" class="input" type="time" />
                </div>
                <div class="field-group">
                  <label class="field-label" for="fLocation">Local / endereço <span class="req-star hidden" data-req-loc>*</span></label>
                  <input id="fLocation" class="input" type="text" placeholder="Ex.: Rua / Av. (vai para o cabeçalho ENDEREÇO)" />
                </div>
              </div>

              <div class="form-grid-2" style="margin-top:12px;">
                <div class="field-group">
                  <label class="field-label" for="fArea">Batalhão de área / CPA <span class="req-star hidden" data-req-op>*</span></label>
                  <input id="fArea" class="input" type="text" placeholder="Ex.: 1º BPTran / 2ª Cia ou 4º BPM/M" />
                </div>
                <div id="osNumberWrap" class="field-group hidden">
                  <label class="field-label" for="fOsNumber">Número da Ordem de Serviço <span class="req-star">*</span></label>
                  <input id="fOsNumber" class="input" type="text" placeholder="Ex.: 615/03/26" />
                </div>
              </div>

              <div id="routingHint" class="auth-alert info hidden" style="margin-top:12px;margin-bottom:0;">
                Lançamento RDA para equipe DEJEM/DELEGADA: só os indicadores exibidos abaixo entram na planilha do dia. Os de trânsito (abordados, autuações, etilômetro, fiscalizações e remoções) vão para a aba da operação; os demais (efetivo, viaturas e ocorrências criminais/apreensões) vão para a aba RDA.
              </div>
            </div>

            <!-- 02 RESULTADOS DA ATIVIDADE -->
            <div class="card">
              <div class="step-header">
                <div class="step-title-wrap">
                  <span class="step-num">02</span>
                  <h3>Resultados da atividade</h3>
                </div>
                <span class="pill-badge" id="filledCountBadge">0 campos preenchidos</span>
              </div>

              <div class="search-box">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
                <input id="metricSearch" class="input" type="text" placeholder="Buscar indicador: autuação, veículo, etilômetro..." />
              </div>

              <p class="page-sub" id="metricHelperText" style="margin-bottom:10px;">
                Os campos com <span class="req-star">*</span> são obrigatórios: digite 0 quando não houver resultado. Campos opcionais vazios são considerados zero. Totais são calculados automaticamente.
              </p>

              <div id="metricSectionsWrap"></div>
            </div>

            <!-- 03 OCORRÊNCIAS E BOS -->
            <div class="card">
              <div class="step-header">
                <div class="step-title-wrap">
                  <span class="step-num">03</span>
                  <h3>Ocorrências, BOs / BOPMs e observações</h3>
                </div>
                <button id="btnAddBo" class="btn btn-secondary btn-sm hidden" type="button">+ Adicionar BO / BOPM</button>
              </div>

              <div id="boListWrap"></div>

              <div class="field-group" style="margin-top:10px;">
                <label class="field-label" for="fNotes">Observações e detalhes relevantes</label>
                <textarea id="fNotes" class="textarea" placeholder="Descreva observações, prefixo do guincho/pátio ou detalhes das ocorrências..."></textarea>
              </div>

              <div class="submit-bar">
                <div style="display:flex;gap:10px;flex-wrap:wrap;">
                  <button id="btnClearDraft" class="btn btn-secondary" type="button">Limpar campos</button>
                  <button id="btnCopyWhats" class="btn btn-secondary" type="button">Copiar texto (WhatsApp)</button>
                </div>
                <div style="display:flex;gap:10px;flex-wrap:wrap;">
                  <button id="btnSubmitLaunch" class="btn btn-primary" type="submit">Enviar e sincronizar planilha</button>
                </div>
              </div>
            </div>
          </form>
        </section>

        <!-- VIEW 4: LANÇAMENTOS -->
        <section id="view-lancamentos" class="view-panel hidden">
          <div class="page-header">
            <div>
              <div class="page-eyebrow">RASTREABILIDADE</div>
              <h2 class="page-title">Lançamentos</h2>
              <p class="page-sub">Consulte os resultados e quem realizou cada envio.</p>
            </div>
            <div class="page-actions">
              <button class="btn btn-secondary btn-refresh-data" type="button">Atualizar</button>
            </div>
          </div>

          <div class="filter-bar">
            <div class="field-group">
              <label class="field-label" for="lcFilterTeam">Equipe</label>
              <select id="lcFilterTeam" class="select"></select>
            </div>
            <div class="field-group">
              <label class="field-label" for="lcFilterActivity">Atividade</label>
              <select id="lcFilterActivity" class="select"></select>
            </div>
            <div class="field-group">
              <label class="field-label" for="lcFilterDate">Data</label>
              <input id="lcFilterDate" class="input" type="date" />
            </div>
            <button id="lcClearFilters" class="btn btn-secondary" type="button">Limpar filtros</button>
          </div>

          <div class="search-box">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
            </svg>
            <input id="lcSearch" class="input" type="text" placeholder="Buscar nome, identificação, equipe ou local" />
          </div>

          <label class="checkbox-inline">
            <input id="lcShowDeleted" type="checkbox" />
            <span id="lcDeletedLabel">Mostrar lançamentos excluídos (0)</span>
          </label>

          <div class="card">
            <div class="card-accent-title">
              <div class="card-accent-left">
                <div class="accent-bar"></div>
                <div><h3 id="lcCountTitle">0 lançamentos encontrados</h3></div>
              </div>
              <span class="pill-badge" id="lcMonthPill">—</span>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Data / atividade</th>
                    <th>Equipe</th>
                    <th>Responsável</th>
                    <th>Autuações</th>
                    <th>Drive</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody id="lcTableBody"></tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- VIEW 5: POLICIAIS (ADMIN) -->
        <section id="view-policiais" class="view-panel hidden">
          <div class="page-header">
            <div>
              <div class="page-eyebrow">ADMINISTRAÇÃO</div>
              <h2 class="page-title">Policiais cadastrados</h2>
              <p class="page-sub">Acesso individual, vinculado à equipe.</p>
            </div>
            <div class="page-actions">
              <button id="btnOpenNewOfficer" class="btn btn-primary" type="button">+ Cadastrar policial</button>
            </div>
          </div>

          <div class="card">
            <div class="search-box">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              <input id="officerSearch" class="input" type="text" placeholder="Digite o nome ou identificação do policial..." />
            </div>

            <div class="page-sub" id="officerCountLabel" style="margin-bottom:12px;">0 de 0 policiais</div>

            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Policial</th>
                    <th>Identificação</th>
                    <th>Equipe</th>
                    <th>E-mail</th>
                    <th>Acesso</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody id="officersBody"></tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- VIEW 6: PLANILHAS DIÁRIAS -->
        <section id="view-planilhas" class="view-panel hidden">
          <div class="page-header">
            <div>
              <div class="page-eyebrow">INTEGRAÇÃO GOOGLE SHEETS</div>
              <h2 class="page-title">Planilhas diárias</h2>
              <p class="page-sub">Cada lançamento organiza automaticamente o resultado na planilha do respectivo dia.</p>
            </div>
            <div class="page-actions">
              <button id="btnOpenConfigModal" class="btn btn-secondary" type="button">Configurar URL Web App</button>
              <button class="btn btn-secondary btn-refresh-data" type="button">Atualizar</button>
            </div>
          </div>

          <div id="adminSheetConfigCard" class="card admin-only">
            <div class="card-accent-title">
              <div class="card-accent-left">
                <div class="accent-bar"></div>
                <div>
                  <h3>Pasta mensal e modelo da 2ª Cia</h3>
                  <p>Configure o ID da pasta do Drive para o mês selecionado e o ID da planilha modelo limpa.</p>
                </div>
              </div>
            </div>
            <form id="sheetConfigForm" class="form-grid-3">
              <div class="field-group">
                <label class="field-label" for="cfgFolderId">ID da pasta do Google Drive (<span id="cfgMonthCode">—</span>)</label>
                <input id="cfgFolderId" class="input" type="text" placeholder="Cole o ID da pasta no Drive" />
              </div>
              <div class="field-group">
                <label class="field-label" for="cfgTemplateId">ID da planilha modelo da 2ª Cia</label>
                <input id="cfgTemplateId" class="input" type="text" placeholder="ID do modelo RDA DIARIO 2ª CIA" />
              </div>
              <div class="field-group" style="justify-content:flex-end;">
                <button class="btn btn-primary" type="submit">Salvar configuração do mês</button>
              </div>
            </form>
          </div>

          <div class="card">
            <div class="card-accent-title">
              <div class="card-accent-left">
                <div class="accent-bar"></div>
                <div>
                  <h3>Organização por dia no mês</h3>
                  <p>Planilhas geradas ou vinculadas automaticamente por data.</p>
                </div>
              </div>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Planilha diária</th>
                    <th>Lançamentos no dia</th>
                    <th>Sincronização</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody id="dailySheetsBody"></tbody>
              </table>
            </div>
          </div>
        </section>

      </main>
    </div>
  </div>

  <!-- MODAL: CADASTRAR / EDITAR POLICIAL -->
  <div id="officerModal" class="modal-backdrop hidden">
    <div class="modal-card">
      <div class="modal-head">
        <div>
          <h3 id="officerModalTitle">Cadastrar policial</h3>
          <p id="officerModalSub">Crie uma identificação individual e uma senha temporária.</p>
        </div>
        <button class="modal-close" type="button" data-close-modal="officerModal">&times;</button>
      </div>
      <form id="officerForm">
        <input id="ofId" type="hidden" />
        <div class="field-group" style="margin-bottom:12px;">
          <label class="field-label" for="ofName">Nome completo</label>
          <input id="ofName" class="input" type="text" required />
        </div>
        <div class="field-group" style="margin-bottom:12px;">
          <label class="field-label" for="ofRe">Identificação funcional</label>
          <input id="ofRe" class="input" type="text" placeholder="Ex.: 123456-7" required />
        </div>
        <div class="field-group" style="margin-bottom:12px;">
          <label class="field-label" for="ofEmail">E-mail para recuperação</label>
          <input id="ofEmail" class="input" type="email" placeholder="usuario@policiamilitar.sp.gov.br" />
        </div>
        <div class="form-grid-2" style="margin-bottom:12px;">
          <div class="field-group">
            <label class="field-label" for="ofTeam">Equipe</label>
            <select id="ofTeam" class="select" required></select>
          </div>
          <div class="field-group">
            <label class="field-label" for="ofRole">Perfil</label>
            <select id="ofRole" class="select">
              <option value="Policial">Policial</option>
              <option value="Administrador">Administrador</option>
            </select>
          </div>
        </div>
        <div id="ofPassWrap" class="field-group" style="margin-bottom:16px;">
          <label class="field-label" for="ofPass">Senha temporária (mínimo de 6 caracteres)</label>
          <input id="ofPass" class="input" type="password" minlength="6" />
        </div>
        <button id="ofSubmitBtn" class="btn btn-primary" type="submit" style="width:100%;">Cadastrar policial</button>
      </form>
    </div>
  </div>

  <!-- MODAL: REDEFINIR SENHA (ADMIN) -->
  <div id="resetAdminModal" class="modal-backdrop hidden">
    <div class="modal-card">
      <div class="modal-head">
        <div>
          <h3>Redefinir senha</h3>
          <p id="resetAdminSub">Defina uma nova senha temporária para o policial.</p>
        </div>
        <button class="modal-close" type="button" data-close-modal="resetAdminModal">&times;</button>
      </div>
      <form id="resetAdminForm">
        <input id="raUserId" type="hidden" />
        <div class="field-group" style="margin-bottom:14px;">
          <label class="field-label" for="raNewPass">Nova senha temporária (mínimo 6 caracteres)</label>
          <input id="raNewPass" class="input" type="password" minlength="6" required />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%;">Salvar senha temporária</button>
      </form>
    </div>
  </div>

  <!-- MODAL: TROCAR SENHA OBRIGATÓRIA / PERFIL -->
  <div id="changePassModal" class="modal-backdrop hidden">
    <div class="modal-card">
      <div class="modal-head">
        <div>
          <h3 id="cpTitle">Alterar minha senha</h3>
          <p id="cpSub">Escolha uma senha pessoal com pelo menos 6 caracteres.</p>
        </div>
        <button id="cpCloseBtn" class="modal-close" type="button" data-close-modal="changePassModal">&times;</button>
      </div>
      <form id="changePassForm">
        <div id="cpCurrentWrap" class="field-group" style="margin-bottom:12px;">
          <label class="field-label" for="cpCurrent">Senha atual</label>
          <input id="cpCurrent" class="input" type="password" />
        </div>
        <div class="field-group" style="margin-bottom:12px;">
          <label class="field-label" for="cpNew">Nova senha (mínimo 6 caracteres)</label>
          <input id="cpNew" class="input" type="password" minlength="6" required />
        </div>
        <div class="field-group" style="margin-bottom:16px;">
          <label class="field-label" for="cpConfirm">Confirmar nova senha</label>
          <input id="cpConfirm" class="input" type="password" minlength="6" required />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%;">Salvar nova senha</button>
      </form>
    </div>
  </div>

  <!-- MODAL: DETALHES DO LANÇAMENTO -->
  <div id="detailModal" class="modal-backdrop hidden">
    <div class="modal-card wide">
      <div class="modal-head">
        <div>
          <h3 id="detailTitle">Detalhes do lançamento</h3>
          <p id="detailSub">—</p>
        </div>
        <button class="modal-close" type="button" data-close-modal="detailModal">&times;</button>
      </div>
      <div id="detailBody"></div>
      <div class="modal-actions" id="detailActions"></div>
    </div>
  </div>

  <!-- MODAL: CONFIGURAR URL WEB APP -->
  <div id="configUrlModal" class="modal-backdrop hidden">
    <div class="modal-card">
      <div class="modal-head">
        <div>
          <h3>Conexão com o Google Apps Script</h3>
          <p>Informe a URL de implantação (/exec) do seu Web App.</p>
        </div>
        <button class="modal-close" type="button" data-close-modal="configUrlModal">&times;</button>
      </div>
      <form id="configUrlForm">
        <div class="field-group" style="margin-bottom:14px;">
          <label class="field-label" for="cfgWebappUrl">URL do Web App (Apps Script)</label>
          <input id="cfgWebappUrl" class="input" type="url" placeholder="https://script.google.com/macros/s/.../exec" required />
        </div>
        <div class="modal-actions">
          <button class="btn btn-secondary" type="button" data-close-modal="configUrlModal">Cancelar</button>
          <button class="btn btn-primary" type="submit">Salvar e testar</button>
        </div>
      </form>
    </div>
  </div>

  <div id="toast" class="toast hidden" role="status" aria-live="polite"></div>

  <script src="config.js"></script>
  <script src="schema.js"></script>
  <script src="app.js"></script>
</body>
</html>
