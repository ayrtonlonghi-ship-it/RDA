/**
 * ============================================================================
 * SISTEMA RDA ONLINE — 2ª CIA · 1º BPTRAN
 * Backend completo Google Apps Script (Autenticação, Lançamentos e Planilhas)
 * Versão 3.8 — MODELO E PASTA POR COMPANHIA:
 *  - Aba Companhias_RDA: ID do modelo diário e ID da pasta do Drive de cada companhia
 *    (em branco = usa o padrão do mês / ID_MODELO_DIARIO_PADRAO)
 *  - Cada companhia tem a sua planilha diária (RDA_1CIA_..., RDA_2CIA_..., RDA_PTT_...)
 *  - Ações listCompanies / saveCompanyConfig; lançamento guarda a companhia
 *  - Config do mês guarda também o ID do MODELO MENSAL (compilada)
 * Versão 3.7 — ACESSO SEM LOGIN Delegada/Dejem:
 *  - Novas ações públicas publicSubmitDejemDelegada / publicFindDejemDelegada
 *  - O policial identifica-se por Nome + RE + ID da escala (ID da escala fica só no site)
 *  - Mesmo roteamento do RDA das equipes DEJEM/DELEGADA (aba RDA + aba DEJEM/DELEGADA)
 *  - Campo BOPC nos registros de BO
 * Versão 3.4 — correções:
 *  - Proteção contra células mescladas ao criar/preencher novas colunas e limpar campos
 *  - Planilha diária nova e ação "rebuild" limpam TODAS as colunas de equipe e BOs na aba RDA
 *  - Cópia de fórmulas ao acrescentar colunas ajusta referências relativas automaticamente
 *  - Formatação de texto (@) aplicada após garantir a criação das abas (evita datas/meses virarem Date)
 *  - Normalização consistente de RE, datas, meses e IDs/URLs do Drive
 *  - Validação de duplicidade de e-mail, permissão em syncLaunchToSheet e correção do quadro de BOs
 * ============================================================================
 */

const CONFIG_RDA = {
  // Deixe vazio ('') se este script estiver vinculado diretamente à Planilha Mestra:
  ID_PLANILHA_MESTRA: '',
  // ID padrão da planilha modelo diário (pode ser alterado na aba "Planilhas diárias" do site):
  ID_MODELO_DIARIO_PADRAO: '1TeltI1S-7JUGmFtQR5RzHhokz6a_yMB5KlYe1lQKizc',
  NOME_PASTA_RAIZ: 'RDA_2CIA_ARQUIVOS_DIARIOS',
  COMPANHIA_PADRAO: '2ª Cia',
  // Deve espelhar COMPANHIAS do schema.js
  COMPANHIAS_PADRAO: ['1ª Cia', '2ª Cia', '3ª Cia', '4ª Cia', 'PTT'],
  TIMEZONE: 'America/Sao_Paulo',
  SESSION_TTL_DAYS: 30,

  ABAS: {
    USUARIOS: 'Usuarios_RDA',
    SESSOES: 'Sessoes_RDA',
    LANCAMENTOS: 'Lancamentos_Sistema',
    CONFIG_MENSAL: 'Config_Mensal_RDA',
    BD: 'Banco_de_Dados_RDA',
    ARQUIVOS: 'Controle_Arquivos_Diarios',
    ENVIOS: 'Envios_Codigos',
    HISTORICO: 'Historico_Edicoes',
    ERROS: 'Log_Erros',
    CADASTROS_PENDENTES: 'Cadastros_Pendentes',
    COMPANHIAS: 'Companhias_RDA'
  },

  ALIASES_ABAS: {
    'OPERAÇÃO DIVERSAS': 'OPERAÇÃO DIVERSA',
    'OPERACAO DIVERSAS': 'OPERAÇÃO DIVERSA',
    'OPERACAO DIVERSA': 'OPERAÇÃO DIVERSA',
    'CAVALO DE ACO': 'CAVALO DE AÇO',
    'CAMINHAO': 'CAMINHÃO',
    'PRO-CARGA (VUC)': 'PRÓ-CARGA (VUC)',
    'MANIFESTACOES': 'Manifestações',
    'EVENT. ESPORTIVOS-FUTEBOL, ETC': 'Event. Esportivos-Futebol, etc',
    'SHOW': 'Show'
  }
};

const MESES_RDA = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];

const INDICADORES_SERVICO_RDA = [
  'r30', 'r31', 'r32', 'r33', 'r34', 'r35',
  'r38', 'r39', 'r40', 'r41', 'r42', 'r43', 'r44', 'r45',
  'r48', 'r49', 'r51', 'r52', 'r54',
  'r61', 'r62', 'r63', 'r64', 'r65'
];

const INDICADORES_COLUNA_RDA_DEJEM_DELEGADA = [
  'r9', 'r15', 'r16',
  'r89', 'r90', 'r91', 'r93', 'r94', 'r95', 'r96', 'r97', 'r98', 'r99',
  'r100', 'r101', 'r102', 'r103', 'r104', 'r106', 'r107', 'r108', 'r109',
  'r110', 'r111', 'r112', 'r113', 'r114kg', 'r114un', 'r115', 'r116'
];

// Cabeçalho das colunas de lançamento nas abas de operação (linhas 3, 4 e 5 do modelo)
const CABECALHO_PADRAO = { 3: 'ENDEREÇO', 4: 'BATALHÃO E CPA', 5: 'HORÁRIO' };
// Nota gravada na célula do cabeçalho (linha 3) para identificar a quem pertence cada coluna
const PREFIXO_NOTA_LANC = 'RDA-ID:';
const TURNOS_VALIDOS = ['Matutino', 'Vespertino', 'Noturno'];

// Rótulos dos campos que não existem na aba RDA
const ROTULOS_EXTRA = {
  op_quantidade: 'Quantidade de Operação',
  op_presos_alcoolemia: 'Quantidade de pessoas presas em flagrante (Alcoolemia)'
};

// Layouts de linhas repetidos em várias abas
const LAYOUT_SERVICO_TURNO = {
  r61: { row: 6 }, r48: { row: 7 }, r49: { row: 8 }, r51: { row: 9 }, r52: { row: 10 }, r54: { row: 11 },
  r62: { row: 13 }, r63: { row: 14 }, r64: { row: 15 }, r65: { row: 16 },
  r38: { row: 17 }, r39: { row: 18 }, r40: { row: 19 }, r41: { row: 20 }, r42: { row: 21 }, r43: { row: 22 }, r44: { row: 23 }, r45: { row: 24 },
  r30: { row: 26 }, r31: { row: 27 }, r32: { row: 28 }, r33: { row: 29 }, r34: { row: 30 }, r35: { row: 31 }
};

const LAYOUT_OP_COM_QTD = {
  op_quantidade: { row: 7 }, r61: { row: 8 }, r48: { row: 9 }, r49: { row: 10 }, r51: { row: 11 }, r52: { row: 12 }, r54: { row: 13 },
  r62: { row: 15 }, r63: { row: 16 }, r64: { row: 17 }, r65: { row: 18 },
  r38: { row: 19 }, r39: { row: 20 }, r40: { row: 21 }, r41: { row: 22 }, r42: { row: 23 }, r43: { row: 24 }, r44: { row: 25 }, r45: { row: 26 },
  r30: { row: 28 }, r31: { row: 29 }, r32: { row: 30 }, r33: { row: 31 }, r34: { row: 32 }, r35: { row: 33 }
};

const LAYOUT_OP_COM_QTD_AIIPPP = {
  op_quantidade: { row: 7 }, r61: { row: 8 }, r48: { row: 9 }, r49: { row: 10 }, r51: { row: 11 }, r52: { row: 12 }, r53: { row: 13 }, r54: { row: 14 },
  r62: { row: 16 }, r63: { row: 17 }, r64: { row: 18 }, r65: { row: 19 },
  r38: { row: 20 }, r39: { row: 21 }, r40: { row: 22 }, r41: { row: 23 }, r42: { row: 24 }, r43: { row: 25 }, r44: { row: 26 }, r45: { row: 27 },
  r30: { row: 29 }, r31: { row: 30 }, r32: { row: 31 }, r33: { row: 32 }, r34: { row: 33 }, r35: { row: 34 }
};

const LAYOUT_OP_SEM_QTD = {
  r61: { row: 7 }, r48: { row: 8 }, r49: { row: 9 }, r51: { row: 10 }, r52: { row: 11 }, r54: { row: 12 },
  r62: { row: 14 }, r63: { row: 15 }, r64: { row: 16 }, r65: { row: 17 },
  r38: { row: 18 }, r39: { row: 19 }, r40: { row: 20 }, r41: { row: 21 }, r42: { row: 22 }, r43: { row: 23 }, r44: { row: 24 }, r45: { row: 25 },
  r30: { row: 27 }, r31: { row: 28 }, r32: { row: 29 }, r33: { row: 30 }, r34: { row: 31 }, r35: { row: 32 }
};

const MAPA_RDA = {
  'RDA': {
    r7: { row: 7, label: 'Total de Bloqueios' },
    r8: { row: 8, label: 'Quantidade de ocorrências atendidas' },
    r9: { row: 9, label: 'Quantidade de pontos de estacionamentos (Visibilidade)' },
    r10: { row: 10, label: 'APOIO AO CPC' },
    r11: { row: 11, label: 'APOIO AO CPM' },
    r12: { row: 12, label: 'APOIO AO CPI' },
    r13: { row: 13, label: 'APOIO AO CPRv' },
    r15: { row: 15, label: 'Efetivo Empregado (incluindo todos eventos da Cia.)' },
    r16: { row: 16, label: 'Viaturas (04 Rodas) Empregadas (inclusive Guinchos e BCM)' },
    r17: { row: 17, label: 'Viaturas (02 Rodas) Empregadas' },
    r19: { row: 19, label: 'Atendimentos sociais (Parto, mau súbito, condução P.S)' },
    r20: { row: 20, label: 'Total de Sinistro Sem Vítima (L09)' },
    r21: { row: 21, label: 'Total de Sinistro Com Atropelamento (L07)' },
    r22: { row: 22, label: 'Total de Sinistro  Com Vítima (L08)' },
    r23: { row: 23, label: 'Total de Sinistro  Envolvendo Motocicleta (L12) (não incluir atropelamento)' },
    r24: { row: 24, label: 'Total de Sinistro  de Queda de Pessoa (M15)' },
    r26: { row: 26, label: 'Quantidade de Vítimas (exceto fatal)' },
    r27: { row: 27, label: 'Total de Sinistro  de trânsito com vitima Fatal' },
    r28: { row: 28, label: 'Quantidade de Vítima de Fatal' },
    r30: { row: 30, label: 'Motocicleta Removida' },
    r31: { row: 31, label: 'Automóvel Removido (Caminhonete, caminhoneta e utilitários)' },
    r32: { row: 32, label: 'Caminhão Removido' },
    r33: { row: 33, label: 'Ônibus Removido' },
    r34: { row: 34, label: 'Ciclomotor Removido' },
    r35: { row: 35, label: 'Outros Veículos Removidos' },
    r38: { row: 38, label: 'Motocicleta fiscalizada' },
    r39: { row: 39, label: 'Automóvel fiscalizado (Caminhonete, caminhoneta e utilitários)' },
    r40: { row: 40, label: 'Caminhão fiscalizado' },
    r41: { row: 41, label: 'Ônibus fiscalizado' },
    r42: { row: 42, label: 'Ciclomotor fiscalizado' },
    r43: { row: 43, label: 'Autopropelido fiscalizado' },
    r44: { row: 44, label: 'Bicicleta Elétrica  fiscalizada' },
    r45: { row: 45, label: 'Outros veículos fiscalizados' },
    r48: { row: 48, label: 'Condutores Fiscalizados' },
    r49: { row: 49, label: 'Condutores Autuados' },
    r51: { row: 51, label: 'Auto de Infração Confeccionado DETRAN (ESTADO)' },
    r52: { row: 52, label: 'Auto de Infração DSV Confeccionados (MUNICÍPIO)' },
    r53: { row: 53, label: 'Auto de Infração e Imposição de Penalidade - Produtos Perigosos (AIIPPP)' },
    r54: { row: 54, label: 'Outras Autuações' },
    r57: { row: 57, label: 'Teste de qualidade do ARLA 32 (análise da ureia)' },
    r58: { row: 58, label: 'Adulteração do ARLA 32 - infração de trânsito' },
    r59: { row: 59, label: 'Modificação do sistema do ARLA 32 (chip, fusível, etc)' },
    r61: { row: 61, label: 'Quantidade de Pessoas Abordadas' },
    r62: { row: 62, label: 'Quantidade de condutores submetidos ao teste do etilômetro' },
    r63: { row: 63, label: 'Quantidade de condutores que se recusaram ao teste do etilômetro (art.165-A do CTB)' },
    r64: { row: 64, label: 'Quantidade de condutores dirigindo sob a influência de álcool ou de qualquer outra substância psicoativa que determine dependência (art. 165 do CTB)' },
    r65: { row: 65, label: 'Quantidade de condutores embriagados autuados em flagrante - (art. 306 do CTB)' },
    r66: { row: 66, label: 'Quantidade de condutores alcoolizados envolvidos em Sinistro de trânsito sem vitima' },
    r67: { row: 67, label: 'Quantidade de condutores alcoolizados envolvidos em Sinistro de trânsito com vítimas exceto vítimas fatais' },
    r68: { row: 68, label: 'Quantidade de condutores alcoolizados envolvidos em Sinistro de trânsito com vítimas fatais' },
    r70: { row: 70, label: 'Quantidade de ODS-E' },
    r71: { row: 71, label: 'Quantidade de Pessoas conscientizadas na ODS-E' },
    r72: { row: 72, label: 'Quantidade de Palestras à Idosos' },
    r73: { row: 73, label: 'Quantidade de Idosos conscientizados' },
    r74: { row: 74, label: 'Quantidade de Palestras à Motoristas de ônibus' },
    r75: { row: 75, label: 'Quantidade de Motoristas de ônibus conscientizados' },
    r76: { row: 76, label: 'Quantidade de campanhas com motociclistas' },
    r77: { row: 77, label: 'Quantidade de motociclistas conscientizados' },
    r78: { row: 78, label: 'Quantidade de Operação Travessia Segura (escolar)' },
    r79: { row: 79, label: 'Quantidade de Operação de Conscientização de Pedestres' },
    r81: { row: 81, label: 'Quantidade Show/ similares' },
    r82: { row: 82, label: 'Total de Público (Show/similares)' },
    r83: { row: 83, label: 'Quantidade Futebol' },
    r84: { row: 84, label: 'Total de Público Futebol' },
    r85: { row: 85, label: 'Quantidade de Manifestações' },
    r86: { row: 86, label: 'Total de Manifestantes' },
    r89: { row: 89, label: 'Nº de pessoas presas em flagrante (somente os que ficaram a disposição da justiça/ Inclusive Alcoolemia)' },
    r90: { row: 90, label: 'Nº de menor sindicado' },
    r91: { row: 91, label: 'Nº de procurados da justiça recapturados' },
    r93: { row: 93, label: 'Furto' },
    r94: { row: 94, label: 'Roubo' },
    r95: { row: 95, label: 'Receptação' },
    r96: { row: 96, label: 'Porte de Drogas' },
    r97: { row: 97, label: 'Tráfico de Entorpecentes' },
    r98: { row: 98, label: 'Adulteração de Sinais' },
    r99: { row: 99, label: 'Apropriação Indébita' },
    r100: { row: 100, label: 'Estelionato' },
    r101: { row: 101, label: 'Descaminho ' },
    r102: { row: 102, label: 'Contrabando' },
    r103: { row: 103, label: 'Crime ambiental ' },
    r104: { row: 104, label: 'Outros' },
    r106: { row: 106, label: 'Quantidade de equipamentos eletrônicos apreendidos' },
    r107: { row: 107, label: 'Quantidade de medicamentos apreendidos/similares' },
    r108: { row: 108, label: 'Quantidade de cigarros' },
    r109: { row: 109, label: 'Quantidade de armas de fogo apreendidas' },
    r110: { row: 110, label: 'Quantidade de veículos recuperados (furto, roubo, receptação, estelionato, apropriação indébita, auto localizado)' },
    r111: { row: 111, label: 'Quantidade de cocaína apreendida (em Kg)' },
    r112: { row: 112, label: 'Quantidade de crack apreendido (em Kg)' },
    r113: { row: 113, label: 'Quantidade de maconha apreendida (em Kg)' },
    r114kg: { row: 114, label: 'Quantidade de outros entorpecentes (em Kg)' },
    r114un: { row: 114, label: 'Quantidade de outros entorpecentes (em UN)' },
    r115: { row: 115, label: 'Animais apreendidos' },
    r116: { row: 116, label: 'Nº de BOPC´s Confeccionados (criminal e acidente de trânsito)' }
  },
  'DEJEM': LAYOUT_SERVICO_TURNO,
  'DELEGADA': LAYOUT_SERVICO_TURNO,
  'FIM DA LINHA': {
    op_quantidade: { row: 7 }, r8: { row: 8 }, r61: { row: 9 }, r48: { row: 10 }, r49: { row: 11 }, r51: { row: 12 }, r52: { row: 13 }, r54: { row: 14 },
    r62: { row: 16 }, r63: { row: 17 }, r64: { row: 18 }, r65: { row: 19 }, r41: { row: 20 }, r33: { row: 21 }, r91: { row: 22 }, r89: { row: 23 },
    r106: { row: 24 }, r107: { row: 25 }, r108: { row: 26 }, r109: { row: 27 }, r111: { row: 28 }, r112: { row: 29 }, r113: { row: 30 }, r114kg: { row: 31 }, r114un: { row: 31 },
    r93: { row: 32 }, r94: { row: 33 }, r95: { row: 34 }, r96: { row: 35 }, r97: { row: 36 }, r98: { row: 37 }, r99: { row: 38 }, r100: { row: 39 }, r101: { row: 40 }, r102: { row: 41 }, r103: { row: 42 }, r104: { row: 43 }
  },
  'MECS': LAYOUT_OP_COM_QTD,
  'ODS': Object.assign({}, LAYOUT_OP_COM_QTD, { op_presos_alcoolemia: { row: 35 } }),
  'CAVALO DE AÇO': LAYOUT_OP_COM_QTD,
  'CAMINHÃO': LAYOUT_OP_COM_QTD_AIIPPP,
  'PRÓ-CARGA (VUC)': LAYOUT_OP_COM_QTD,
  'PP - PRODUTOS PERIGOSOS': LAYOUT_OP_COM_QTD_AIIPPP,
  'Event. Esportivos-Futebol, etc': LAYOUT_OP_SEM_QTD,
  'Show': LAYOUT_OP_SEM_QTD,
  'Manifestações': LAYOUT_OP_SEM_QTD,
  'OS - Ordens de Serviço': LAYOUT_OP_SEM_QTD,
  'OPERAÇÃO DIVERSA': LAYOUT_OP_SEM_QTD
};

function doGet(e) {
  try {
    const ss = abrirPlanilhaMestra_();
    garantirEstrutura_(ss);
    const shUsers = ss.getSheetByName(CONFIG_RDA.ABAS.USUARIOS);
    const usersCount = Math.max(0, shUsers.getLastRow() - 1);
    return jsonOut_({
      ok: true,
      status: 'ONLINE',
      sistema: 'RDA - 2ª CIA · 1º BPTran',
      versao: '3.8',
      usersCount: usersCount
    });
  } catch (err) {
    return jsonOut_({ ok: false, erro: err.message });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const payload = JSON.parse(raw);
    const action = String(payload.action || '').trim();

    const ss = abrirPlanilhaMestra_();
    garantirEstrutura_(ss);

    const acoesPublicas = {
      health: function(s, p) {
        const shUsers = s.getSheetByName(CONFIG_RDA.ABAS.USUARIOS);
        return { ok: true, status: 'ONLINE', usersCount: Math.max(0, shUsers.getLastRow() - 1) };
      },
      login: handleLogin_,
      requestPasswordReset: handleRequestPasswordReset_,
      confirmPasswordReset: handleConfirmPasswordReset_,
      register: handleDirectRegistration_,
      requestRegistrationCode: handleRequestRegistrationCode_,
      confirmRegistration: handleConfirmRegistration_,
      // Acesso sem login — somente resultados da Delegada/Dejem (v3.7)
      publicSubmitDejemDelegada: handlePublicSubmitDejemDelegada_,
      publicFindDejemDelegada: handlePublicFindDejemDelegada_
    };

    if (Object.prototype.hasOwnProperty.call(acoesPublicas, action)) {
      return jsonOut_(acoesPublicas[action](ss, payload));
    }

    // Rotas autenticadas
    const user = exigirSessao_(ss, payload.token);
    const acoesAutenticadas = {
      me: function(s, u) { return { ok: true, user: sanitizeUser_(u) }; },
      logout: function(s, u, p) { return handleLogout_(s, p); },
      changePassword: function(s, u, p) { return handleChangePassword_(s, u, p); },
      listOfficers: function(s, u) {
        exigirAdmin_(u);
        return { ok: true, officers: listarUsuarios_(s).map(sanitizeUser_) };
      },
      saveOfficer: function(s, u, p) {
        exigirAdmin_(u);
        return handleSaveOfficer_(s, p);
      },
      toggleOfficerActive: function(s, u, p) {
        exigirAdmin_(u);
        return handleToggleOfficer_(s, u, p);
      },
      adminResetPassword: function(s, u, p) {
        exigirAdmin_(u);
        return handleAdminResetPassword_(s, p);
      },
      listLaunches: function(s, u, p) { return handleListLaunches_(s, u, p); },
      submitLaunch: function(s, u, p) { return handleSubmitLaunch_(s, u, p); },
      deleteLaunch: function(s, u, p) { return handleDeleteLaunch_(s, u, p); },
      listDailySheets: function(s, u, p) {
        exigirAdmin_(u);
        return handleListDailySheets_(s, p);
      },
      saveMonthConfig: function(s, u, p) {
        exigirAdmin_(u);
        return handleSaveMonthConfig_(s, p);
      },
      syncDayToSheet: function(s, u, p) {
        if (p.rebuild === true) exigirAdmin_(u);
        return handleSyncDay_(s, p);
      },
      syncLaunchToSheet: function(s, u, p) { return handleSyncSingleLaunch_(s, u, p); },
      listCompanies: function(s, u) { return handleListCompanies_(s, u); },
      saveCompanyConfig: function(s, u, p) {
        exigirAdmin_(u);
        return handleSaveCompanyConfig_(s, p);
      }
    };

    if (Object.prototype.hasOwnProperty.call(acoesAutenticadas, action)) {
      return jsonOut_(acoesAutenticadas[action](ss, user, payload));
    }

    return jsonOut_({ ok: false, erro: 'Ação não reconhecida pelo servidor: ' + action });
  } catch (err) {
    registrarErro_('doPost', err, e && e.postData && e.postData.contents);
    return jsonOut_({
      ok: false,
      code: err.code || 'error',
      erro: err.message || String(err)
    });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

/* ============================================================================
 * AUTENTICAÇÃO E GESTÃO DE POLICIAIS
 * ========================================================================== */

function criarPrimeiroAdminManual_() {
  const ss = abrirPlanilhaMestra_();
  if (listarUsuarios_(ss).length > 0) {
    throw new Error('Já existem usuários cadastrados. Use a tela Policiais.');
  }
  const name = String(Browser.inputBox('Primeiro Administrador — Nome completo')).trim().toUpperCase();
  const re = validarReComDigito_(Browser.inputBox('Primeiro Administrador — RE com dígito (ex.: 151117-3)'));
  const email = String(Browser.inputBox('Primeiro Administrador — E-mail institucional')).trim().toLowerCase();
  const password = String(Browser.inputBox('Primeiro Administrador — Senha (mínimo 6 caracteres)'));
  if (!name || !validarEmail_(email) || password.length < 6) {
    throw new Error('Preencha nome, e-mail institucional (@policiamilitar.sp.gov.br) e senha com pelo menos 6 caracteres.');
  }
  const id = Utilities.getUuid();
  const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.USUARIOS);
  sh.appendRow([id, name, re, email, 'ADM', 'Administrador', hashSenha_(password, salt), salt, true, true, '', '', nowIso_()]);
}

function validarEmail_(email) {
  return /^[^\s@]+@policiamilitar\.sp\.gov\.br$/i.test(String(email || '').trim());
}

function validarReComDigito_(re) {
  const limpo = String(re || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  const m = limpo.match(/^(\d{6})([0-9A-Z])$/);
  if (!m) {
    throw new Error('Informe o RE completo com dígito (ex.: 151117-3 ou 961082-A).');
  }
  return m[1] + '-' + m[2];
}

function gerarCodigo6_() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

const EMAIL_RDA = {
  NOME_REMETENTE: 'RDA 2ª Cia · 1º BPTran',
  VALIDADE_MINUTOS: 15,
  // Opcional: e-mail que recebe os testes. Vazio = e-mail da conta dona do script.
  DESTINO_TESTE: ''
};

/**
 * Envia o código por e-mail usando SOMENTE o MailApp.
 * Escopo exigido: https://www.googleapis.com/auth/script.send_mail  ("enviar e-mail em seu nome").
 */
function enviarCodigoPorEmail_(to, nome, codigo, assunto, frase) {
  const destino = String(to || '').trim();
  const corpo =
    'Olá, ' + nome + '.\n\n' +
    frase + '\n\n' +
    'Código: ' + codigo + '\n\n' +
    'Válido por ' + EMAIL_RDA.VALIDADE_MINUTOS + ' minutos.\n' +
    'Se você não solicitou este código, ignore esta mensagem.\n\n' +
    '— ' + EMAIL_RDA.NOME_REMETENTE;

  try {
    if (MailApp.getRemainingDailyQuota() < 1) {
      throw new Error('QUOTA_ZERO');
    }
    MailApp.sendEmail({
      to: destino,
      subject: assunto,
      body: corpo,
      name: EMAIL_RDA.NOME_REMETENTE
    });
  } catch (err) {
    const causa = classificarErroEmail_(err);
    registrarErro_('enviarCodigoPorEmail_ [' + causa.tipo + ']', err, 'para=' + destino);
    throw new Error(causa.mensagem);
  }
}

/** Traduz a exceção do Google (PT ou EN) em um tipo e numa mensagem para o usuário. */
function classificarErroEmail_(err) {
  const msg = String((err && err.message) || err || '');

  if (msg === 'QUOTA_ZERO' || /too many times|quota|cota|limit exceeded|excedid/i.test(msg)) {
    return {
      tipo: 'cota',
      mensagem: 'o limite diário de e-mails do sistema foi atingido. Tente novamente amanhã ou procure o Administrador.'
    };
  }
  if (/permission|permiss|authori[sz]|autoriz|script\.send_mail|gmail\.send/i.test(msg)) {
    return {
      tipo: 'autorizacao',
      mensagem: 'o envio de e-mails do sistema ainda não foi autorizado no servidor. Avise o Administrador — os detalhes ficam na aba Log_Erros.'
    };
  }
  if (/invalid email|invalid argument|endere[çc]o|recipient|destinat/i.test(msg)) {
    return {
      tipo: 'endereco',
      mensagem: 'o endereço de e-mail parece inválido. Confira e tente novamente.'
    };
  }
  return {
    tipo: 'desconhecido',
    mensagem: 'falha temporária no envio. Tente novamente em instantes ou procure o Administrador.'
  };
}

/* ----------------------------------------------------------------------------
 * FUNÇÕES PARA EXECUTAR PELO EDITOR (botão ▶ Executar) — não são chamadas pelo site
 * -------------------------------------------------------------------------- */

function destinoTesteEmail_() {
  return EMAIL_RDA.DESTINO_TESTE || Session.getEffectiveUser().getEmail();
}

/** PASSO 2: abre a janela de permissões do Google e manda um e-mail de teste. */
function autorizarEnvioEmail() {
  const destino = destinoTesteEmail_();
  MailApp.sendEmail({
    to: destino,
    subject: 'Teste RDA 2ª Cia — envio de e-mail autorizado',
    body: 'Se você recebeu esta mensagem, o script tem permissão para enviar e-mails.',
    name: EMAIL_RDA.NOME_REMETENTE
  });
  Logger.log('OK! E-mail de teste enviado para ' + destino +
             '. Cota restante hoje: ' + MailApp.getRemainingDailyQuota() +
             '. Agora faça o PASSO 3 (Nova versão da implantação).');
}

/** Relatório completo: quem executa, cota, envio de teste pelo caminho real e últimos erros. */
function diagnosticarEmail() {
  const linhas = [];
  let destino = EMAIL_RDA.DESTINO_TESTE;

  try {
    const dono = Session.getEffectiveUser().getEmail();
    linhas.push('Conta que executa o script: ' + dono);
    destino = destino || dono;
  } catch (e) {
    linhas.push('Conta que executa o script: (não foi possível ler: ' + e.message + ')');
  }

  try {
    linhas.push('Cota diária restante: ' + MailApp.getRemainingDailyQuota());
  } catch (e) {
    linhas.push('Cota diária: FALHOU [' + classificarErroEmail_(e).tipo + '] ' + e.message);
  }

  if (destino) {
    try {
      enviarCodigoPorEmail_(destino, 'TESTE', '123456', 'Diagnóstico RDA 2ª Cia', 'Este é um e-mail de diagnóstico do sistema.');
      linhas.push('Envio de teste para ' + destino + ': OK');
    } catch (e) {
      linhas.push('Envio de teste para ' + destino + ': FALHOU → ' + e.message);
    }
  } else {
    linhas.push('Defina EMAIL_RDA.DESTINO_TESTE para testar o envio.');
  }

  try {
    const sh = abrirPlanilhaMestra_().getSheetByName(CONFIG_RDA.ABAS.ERROS);
    if (sh && sh.getLastRow() > 1) {
      const n = Math.min(5, sh.getLastRow() - 1);
      const ult = sh.getRange(sh.getLastRow() - n + 1, 1, n, 4).getValues();
      linhas.push('--- Últimos erros em Log_Erros ---');
      ult.forEach(function(r) { linhas.push(r[0] + ' | ' + r[1] + ' | ' + r[2]); });
    }
  } catch (_) {}

  Logger.log(linhas.join('\n'));
}

function obterOuCriarAba_(ss, nome, cabecalho) {
  let sh = ss.getSheetByName(nome);
  if (!sh) {
    sh = ss.insertSheet(nome);
    sh.getRange(1, 1, 1, cabecalho.length).setValues([cabecalho]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function obterOuCriarAbaCadastrosPendentes_(ss) {
  return obterOuCriarAba_(ss, CONFIG_RDA.ABAS.CADASTROS_PENDENTES, ['id', 'name', 're', 'email', 'code', 'expires', 'createdAt']);
}

function lerCadastrosPendentes_(ss) {
  const sh = obterOuCriarAbaCadastrosPendentes_(ss);
  if (sh.getLastRow() < 2) return [];
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues();
  return rows.map(function(r, idx) {
    return {
      rowIndex: idx + 2,
      id: String(r[0] || '').trim(),
      name: String(r[1] || '').trim(),
      re: String(r[2] || '').trim(),
      email: String(r[3] || '').trim(),
      code: String(r[4] || '').trim(),
      expires: r[5] ? (Object.prototype.toString.call(r[5]) === '[object Date]' ? r[5].toISOString() : String(r[5])) : '',
      createdAt: r[6] ? (Object.prototype.toString.call(r[6]) === '[object Date]' ? r[6].toISOString() : String(r[6])) : ''
    };
  });
}

function removerPendentesIguais_(ss, re, email) {
  const sh = obterOuCriarAbaCadastrosPendentes_(ss);
  const alvos = lerCadastrosPendentes_(ss).filter(function(p) {
    return normalizarRe_(p.re) === re || String(p.email || '').toLowerCase() === email;
  }).map(function(p) { return p.rowIndex; }).sort(function(a, b) { return b - a; });
  alvos.forEach(function(row) { sh.deleteRow(row); });
}

function handleDirectRegistration_(ss, payload) {
  const name = String(payload.name || '').trim().toUpperCase();
  const re = validarReComDigito_(payload.re);
  const email = String(payload.email || '').trim().toLowerCase();
  const password = String(payload.password || '');

  if (name.split(/\s+/).filter(Boolean).length < 2) {
    throw new Error('Informe o nome completo (nome e sobrenome).');
  }
  if (!validarEmail_(email)) {
    throw new Error('Informe um e-mail institucional válido (@policiamilitar.sp.gov.br).');
  }
  if (password.length < 6) {
    throw new Error('A senha deve ter pelo menos 6 caracteres.');
  }

  const usuarios = listarUsuarios_(ss);
  if (usuarios.some(function(u) { return normalizarRe_(u.re) === re; })) {
    throw new Error('Este RE já possui cadastro. Use "Esqueci minha senha" ou procure o Administrador.');
  }
  if (usuarios.some(function(u) { return String(u.email || '').toLowerCase() === email; })) {
    throw new Error('Este e-mail já está cadastrado para outro RE.');
  }

  removerPendentesIguais_(ss, re, email);

  const id = Utilities.getUuid();
  const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.USUARIOS);
  sh.appendRow([id, name, re, email, 'A DEFINIR', 'Policial', hashSenha_(password, salt), salt, false, false, '', '', nowIso_()]);

  return { ok: true };
}

function handleRequestRegistrationCode_(ss, payload) {
  const name = String(payload.name || '').trim().toUpperCase();
  const re = validarReComDigito_(payload.re);
  const email = String(payload.email || '').trim().toLowerCase();

  if (name.split(/\s+/).filter(Boolean).length < 2) {
    throw new Error('Informe o nome completo (nome e sobrenome).');
  }
  if (!validarEmail_(email)) {
    throw new Error('Informe um e-mail institucional válido (@policiamilitar.sp.gov.br).');
  }

  const usuarios = listarUsuarios_(ss);
  if (usuarios.some(function(u) { return normalizarRe_(u.re) === re; })) {
    throw new Error('Este RE já possui cadastro. Use "Esqueci minha senha" ou procure o Administrador.');
  }
  if (usuarios.some(function(u) { return String(u.email || '').toLowerCase() === email; })) {
    throw new Error('Este e-mail já está cadastrado para outro RE.');
  }

  removerPendentesIguais_(ss, re, email);

  const code = gerarCodigo6_();
  const expires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const sh = obterOuCriarAbaCadastrosPendentes_(ss);
  sh.appendRow([Utilities.getUuid(), name, re, email, code, expires, nowIso_()]);
  try {
    enviarCodigoPorEmail_(email, name, code, 'Código de cadastro — RDA 2ª Cia', 'Para concluir seu cadastro no sistema RDA 2ª Cia, use o código abaixo.');
  } catch (err) {
    removerPendentesIguais_(ss, re, email);
    registrarErro_('handleRequestRegistrationCode', err, 're=' + re + ' | email=' + email);
    const detalhe = err && err.message ? ' (' + err.message + ')' : '';
    throw new Error('Não foi possível enviar o código para este e-mail.' + detalhe);
  }
  return { ok: true };
}

function handleConfirmRegistration_(ss, payload) {
  const re = validarReComDigito_(payload.re);
  const email = String(payload.email || '').trim().toLowerCase();
  const code = String(payload.code || '').trim();
  const password = String(payload.password || '');
  if (password.length < 6) {
    throw new Error('A senha deve ter pelo menos 6 caracteres.');
  }

  const pendentes = lerCadastrosPendentes_(ss);
  const pendente = pendentes.find(function(p) {
    return normalizarRe_(p.re) === re && String(p.email || '').toLowerCase() === email;
  });
  if (!pendente || !pendente.code || pendente.code !== code) {
    throw new Error('Código de verificação inválido.');
  }
  const expMs = parseTimestampMs_(pendente.expires);
  if (pendente.expires && (!Number.isFinite(expMs) || expMs < Date.now())) {
    throw new Error('O código expirou. Solicite um novo código.');
  }

  const usuarios = listarUsuarios_(ss);
  if (usuarios.some(function(u) { return normalizarRe_(u.re) === re; })) {
    throw new Error('Este RE já possui cadastro.');
  }
  if (usuarios.some(function(u) { return String(u.email || '').toLowerCase() === email; })) {
    throw new Error('Este e-mail já está cadastrado para outro RE.');
  }

  const id = Utilities.getUuid();
  const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.USUARIOS);
  sh.appendRow([id, pendente.name, re, email, 'A DEFINIR', 'Policial', hashSenha_(password, salt), salt, false, false, '', '', nowIso_()]);

  const shPend = obterOuCriarAbaCadastrosPendentes_(ss);
  shPend.deleteRow(pendente.rowIndex);
  return { ok: true };
}

function handleLogin_(ss, payload) {
  const re = normalizarRe_(payload.re);
  const password = String(payload.password || '');
  if (!re || !password) {
    throw new Error('Informe a identificação funcional (RE) e a senha.');
  }

  const usuarios = listarUsuarios_(ss);
  const user = usuarios.find(function(u) { return normalizarRe_(u.re) === re; });
  if (!user) {
    throw new Error('RE ou senha inválidos.');
  }
  if (!user.active) {
    throw new Error('Seu acesso está desativado. Procure o Administrador da 2ª Cia.');
  }
  if (hashSenha_(password, user.salt) !== user.passwordHash) {
    throw new Error('RE ou senha inválidos.');
  }

  const token = criarSessao_(ss, user.id);
  return { ok: true, token: token, user: sanitizeUser_(user) };
}

function handleRequestPasswordReset_(ss, payload) {
  const re = normalizarRe_(payload.re);
  const email = String(payload.email || '').trim().toLowerCase();
  if (!validarEmail_(email)) {
    throw new Error('Informe um e-mail institucional válido (@policiamilitar.sp.gov.br).');
  }
  const usuarios = listarUsuarios_(ss);
  const user = usuarios.find(function(u) {
    return u.active && normalizarRe_(u.re) === re && String(u.email || '').toLowerCase() === email;
  });

  if (!user) {
    registrarErro_('handleRequestPasswordReset', new Error('RE ou e-mail não conferem (re=' + re + ')'), '');
    return { ok: true };
  }

  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.USUARIOS);
  let code = user.resetCode;
  let expires = user.resetExpires;
  const expMs = parseTimestampMs_(expires);
  if (!code || !expires || !Number.isFinite(expMs) || expMs < Date.now()) {
    code = gerarCodigo6_();
    expires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    sh.getRange(user.rowIndex, 11, 1, 2).setValues([[code, expires]]);
  }
  try {
    enviarCodigoPorEmail_(user.email, user.name, code, 'Código de redefinição de senha — RDA 2ª Cia', 'Você pediu para redefinir sua senha no sistema RDA 2ª Cia. Use o código abaixo.');
  } catch (err) {
    registrarErro_('handleRequestPasswordReset', err, 're=' + re + ' | email=' + email);
    const detalhe = err && err.message ? ' (' + err.message + ')' : '';
    throw new Error('Não foi possível enviar o código para o seu e-mail cadastrado.' + detalhe);
  }

  return { ok: true };
}

function handleConfirmPasswordReset_(ss, payload) {
  const re = normalizarRe_(payload.re);
  const email = String(payload.email || '').trim().toLowerCase();
  const code = String(payload.code || '').trim();
  const newPassword = String(payload.newPassword || '');

  if (newPassword.length < 6) {
    throw new Error('A nova senha deve ter pelo menos 6 caracteres.');
  }

  const usuarios = listarUsuarios_(ss);
  const user = usuarios.find(function(u) {
    return u.active && normalizarRe_(u.re) === re && String(u.email || '').toLowerCase() === email;
  });

  if (!user || !user.resetCode || user.resetCode !== code) {
    throw new Error('Código de verificação inválido.');
  }
  const expMs = parseTimestampMs_(user.resetExpires);
  if (user.resetExpires && (!Number.isFinite(expMs) || expMs < Date.now())) {
    throw new Error('O código expirou. Solicite um novo código.');
  }

  const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  const hash = hashSenha_(newPassword, salt);
  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.USUARIOS);
  sh.getRange(user.rowIndex, 7, 1, 6).setValues([[hash, salt, user.active, false, '', '']]);

  return { ok: true };
}

function handleChangePassword_(ss, user, payload) {
  const newPassword = String(payload.newPassword || '');
  if (newPassword.length < 6) {
    throw new Error('A nova senha deve ter pelo menos 6 caracteres.');
  }
  if (!user.mustChangePassword) {
    const current = String(payload.currentPassword || '');
    if (hashSenha_(current, user.salt) !== user.passwordHash) {
      throw new Error('A senha atual está incorreta.');
    }
  }

  const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  const hash = hashSenha_(newPassword, salt);
  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.USUARIOS);
  sh.getRange(user.rowIndex, 7, 1, 4).setValues([[hash, salt, user.active, false]]);
  return { ok: true };
}

function handleSaveOfficer_(ss, payload) {
  const id = String(payload.id || '').trim();
  const name = String(payload.name || '').trim().toUpperCase();
  const re = validarReComDigito_(payload.re);
  const email = String(payload.email || '').trim().toLowerCase();
  const team = String(payload.team || 'ADM').trim();
  const role = payload.role === 'Administrador' ? 'Administrador' : 'Policial';

  if (!name || !re) {
    throw new Error('Nome e identificação funcional (RE) são obrigatórios.');
  }
  if (!validarEmail_(email)) {
    throw new Error('Informe um e-mail institucional válido (@policiamilitar.sp.gov.br).');
  }

  const usuarios = listarUsuarios_(ss);
  const duplicado = usuarios.find(function(u) { return normalizarRe_(u.re) === re && u.id !== id; });
  if (duplicado) {
    throw new Error('Já existe outro policial cadastrado com o RE ' + re + '.');
  }
  const duplicadoEmail = usuarios.find(function(u) { return String(u.email || '').toLowerCase() === email && u.id !== id; });
  if (duplicadoEmail) {
    throw new Error('Já existe outro policial cadastrado com o e-mail ' + email + '.');
  }

  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.USUARIOS);
  if (id) {
    const existente = usuarios.find(function(u) { return u.id === id; });
    if (!existente) throw new Error('Policial não encontrado.');
    sh.getRange(existente.rowIndex, 2, 1, 5).setValues([[name, re, email, team, role]]);
    return { ok: true };
  }

  const password = String(payload.password || '');
  if (password.length < 6) {
    throw new Error('Informe uma senha temporária com pelo menos 6 caracteres.');
  }

  const newId = Utilities.getUuid();
  const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  const hash = hashSenha_(password, salt);
  sh.appendRow([newId, name, re, email, team, role, hash, salt, true, true, '', '', nowIso_()]);
  return { ok: true };
}

function handleToggleOfficer_(ss, currentUser, payload) {
  const id = String(payload.id || '').trim();
  if (id === currentUser.id) {
    throw new Error('Você não pode desativar o seu próprio usuário.');
  }
  const usuarios = listarUsuarios_(ss);
  const target = usuarios.find(function(u) { return u.id === id; });
  if (!target) throw new Error('Policial não encontrado.');

  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.USUARIOS);
  const activeVal = payload.active === true || String(payload.active).toLowerCase() === 'true';
  sh.getRange(target.rowIndex, 9).setValue(activeVal);
  return { ok: true };
}

function handleAdminResetPassword_(ss, payload) {
  const id = String(payload.id || '').trim();
  const newPassword = String(payload.newPassword || '');
  if (newPassword.length < 6) {
    throw new Error('A senha temporária deve ter pelo menos 6 caracteres.');
  }
  const usuarios = listarUsuarios_(ss);
  const target = usuarios.find(function(u) { return u.id === id; });
  if (!target) throw new Error('Policial não encontrado.');

  const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  const hash = hashSenha_(newPassword, salt);
  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.USUARIOS);
  sh.getRange(target.rowIndex, 7, 1, 4).setValues([[hash, salt, target.active, true]]);
  return { ok: true };
}

function criarSessao_(ss, userId) {
  const token = Utilities.getUuid() + '-' + Utilities.getUuid();
  const exp = new Date(Date.now() + CONFIG_RDA.SESSION_TTL_DAYS * 86400 * 1000).toISOString();
  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.SESSOES);
  if (sh.getLastRow() > 150) {
    limparSessoesExpiradas_(sh);
  }
  sh.appendRow([token, userId, exp, nowIso_()]);
  return token;
}

function limparSessoesExpiradas_(sh) {
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return;
  const rows = sh.getRange(2, 1, lastRow - 1, 4).getValues();
  const agora = Date.now();
  const validas = rows.filter(function(r) {
    const tok = String(r[0] || '').trim();
    const expMs = parseTimestampMs_(r[2]);
    return tok !== '' && Number.isFinite(expMs) && expMs > agora;
  });
  if (validas.length === rows.length) return;
  sh.getRange(2, 1, lastRow - 1, 4).clearContent();
  if (validas.length > 0) {
    sh.getRange(2, 1, validas.length, 4).setValues(validas);
  }
}

function exigirSessao_(ss, token) {
  const tok = String(token || '').trim();
  if (!tok) {
    const err = new Error('Sessão inválida ou expirada.');
    err.code = 'unauthorized';
    throw err;
  }

  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.SESSOES);
  if (sh.getLastRow() < 2) {
    const err = new Error('Sessão expirada.');
    err.code = 'unauthorized';
    throw err;
  }

  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues();
  let userId = null;
  for (let i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][0]).trim() === tok) {
      const expMs = parseTimestampMs_(rows[i][2]);
      if (Number.isFinite(expMs) && expMs > Date.now()) {
        userId = String(rows[i][1]).trim();
      }
      break;
    }
  }

  if (!userId) {
    const err = new Error('Sessão expirada. Faça login novamente.');
    err.code = 'unauthorized';
    throw err;
  }

  const user = listarUsuarios_(ss).find(function(u) { return u.id === userId && u.active; });
  if (!user) {
    const err = new Error('Usuário inativo ou não encontrado.');
    err.code = 'unauthorized';
    throw err;
  }
  return user;
}

function handleLogout_(ss, payload) {
  const tok = String((payload && payload.token) || '').trim();
  if (tok) {
    const sh = ss.getSheetByName(CONFIG_RDA.ABAS.SESSOES);
    if (sh && sh.getLastRow() >= 2) {
      const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
      for (let i = rows.length - 1; i >= 0; i--) {
        if (String(rows[i][0]).trim() === tok) {
          sh.deleteRow(i + 2);
        }
      }
    }
  }
  return { ok: true };
}

function exigirAdmin_(user) {
  if (!user || user.role !== 'Administrador') {
    throw new Error('Acesso restrito ao Administrador.');
  }
}

function listarUsuarios_(ss) {
  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.USUARIOS);
  if (!sh || sh.getLastRow() < 2) return [];
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 13).getValues();
  return rows.map(function(r, idx) {
    return {
      rowIndex: idx + 2,
      id: String(r[0] || '').trim(),
      name: String(r[1] || '').trim(),
      re: String(r[2] || '').trim(),
      email: String(r[3] || '').trim(),
      team: String(r[4] || 'ADM').trim(),
      role: String(r[5] || 'Policial').trim(),
      passwordHash: String(r[6] || '').trim(),
      salt: String(r[7] || '').trim(),
      active: r[8] === true || String(r[8]).toUpperCase() === 'TRUE',
      mustChangePassword: r[9] === true || String(r[9]).toUpperCase() === 'TRUE',
      resetCode: String(r[10] || '').trim(),
      resetExpires: r[11] ? (Object.prototype.toString.call(r[11]) === '[object Date]' ? r[11].toISOString() : String(r[11])) : '',
      createdAt: r[12] ? (Object.prototype.toString.call(r[12]) === '[object Date]' ? r[12].toISOString() : String(r[12])) : ''
    };
  }).filter(function(u) { return u.id !== ''; });
}

function sanitizeUser_(u) {
  return {
    id: u.id,
    name: u.name,
    re: u.re,
    email: u.email,
    team: u.team,
    role: u.role,
    active: u.active,
    mustChangePassword: u.mustChangePassword
  };
}

function hashSenha_(password, salt) {
  const raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '::' + password, Utilities.Charset.UTF_8);
  return raw.map(function(b) {
    const v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function normalizarRe_(re) {
  const limpo = String(re || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  const m = limpo.match(/^(\d{6})([0-9A-Z])$/);
  if (m) {
    return m[1] + '-' + m[2];
  }
  return String(re || '').trim().toUpperCase();
}

/* ============================================================================
 * LANÇAMENTOS E SINCRONIZAÇÃO COM PLANILHA DIÁRIA
 * ========================================================================== */

function handleListLaunches_(ss, user, payload) {
  const month = String(payload.month || '').trim();
  const isAdm = user && user.role === 'Administrador';
  const userRe = normalizarRe_(user && user.re);

  const all = lerTodosLancamentos_(ss);
  const filtered = all.filter(function(x) {
    if (month && x.month !== month) return false;
    if (!isAdm && normalizarRe_(x.responsavelRe) !== userRe) return false;
    return true;
  });
  filtered.sort(function(a, b) {
    return String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt));
  });
  return { ok: true, launches: filtered };
}

const TOTAIS_CALCULADOS_RDA = ['r25', 'r36', 'r46', 'r55', 'r87'];

function sanitizarValoresLancamento_(values, operation, team) {
  const out = {};
  const src = (values && typeof values === 'object') ? values : {};
  const isDejemTeam = /^DEJEM(?:\s|$)/i.test(String(team || ''));
  const isDelegadaTeam = /^DELEGADA(?:\s|$)/i.test(String(team || ''));
  const allowed = (operation === 'RDA' && (isDejemTeam || isDelegadaTeam))
    ? INDICADORES_COLUNA_RDA_DEJEM_DELEGADA.concat(INDICADORES_SERVICO_RDA)
    : null;
  Object.keys(src).forEach(function(k) {
    if (TOTAIS_CALCULADOS_RDA.indexOf(k) !== -1) return;
    if (allowed && allowed.indexOf(k) === -1) return;
    const n = Number(src[k]);
    if (!Number.isFinite(n) || n < 0) return;
    out[k] = n;
  });
  return out;
}

function sanitizarBos_(bo) {
  if (!Array.isArray(bo)) return [];
  return bo.slice(0, 50).map(function(b) {
    const o = b || {};
    return {
      vehicle: String(o.vehicle || '').trim().slice(0, 60),
      ticket: String(o.ticket || '').trim().slice(0, 60),
      nature: String(o.nature || '').trim().slice(0, 120),
      station: String(o.station || '').trim().slice(0, 120),
      bopc: String(o.bopc || '').trim().slice(0, 60)
    };
  });
}

function handleSubmitLaunch_(ss, user, payload) {
  const reg = payload.registro || {};
  const tz = ss.getSpreadsheetTimeZone();
  const date = normalizarDataISO_(reg.date, tz);
  const team = String(reg.team || '').trim();
  const shift = String(reg.shift || '').trim();
  const opRaw = String(reg.operation || 'RDA').trim();

  if (!date || !team || !shift || !opRaw) {
    throw new Error('Preencha data, equipe, turno e atividade.');
  }
  if (TURNOS_VALIDOS.indexOf(shift) === -1) {
    throw new Error('Turno inválido. Use Matutino, Vespertino ou Noturno.');
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !validarDataRealISO_(date)) {
    throw new Error('Data inválida. Use o formato AAAA-MM-DD.');
  }
  if (!MAPA_RDA[opRaw] && !CONFIG_RDA.ALIASES_ABAS[opRaw.toUpperCase()]) {
    throw new Error('Atividade inválida.');
  }
  const operation = MAPA_RDA[opRaw] ? opRaw : resolverNomeAba_(opRaw);
  const month = date.slice(0, 7);
  // Companhia: administrador escolhe; policial usa a companhia do cadastro (padrão 2ª Cia)
  const company = (user.role === 'Administrador')
    ? resolverCompanhia_(ss, reg.company)
    : resolverCompanhia_(ss, user.companhia);

  const hoje = Utilities.formatDate(new Date(), CONFIG_RDA.TIMEZONE, 'yyyy-MM-dd');
  if (user.role !== 'Administrador' && date > hoje) {
    throw new Error('Somente administradores podem lançar datas futuras.');
  }

  const all = lerTodosLancamentos_(ss);
  const existing = reg.id ? all.find(function(x) { return x.id === reg.id; }) : null;
  const now = nowIso_();

  if (existing) {
    if (existing.deleted) {
      throw new Error('Lançamento excluído não pode ser editado.');
    }
    const isCreator = normalizarRe_(existing.responsavelRe) === normalizarRe_(user.re);
    const createdMs = parseTimestampMs_(existing.createdAt);
    const within24h = Number.isFinite(createdMs) && (Date.now() - createdMs) < 24 * 3600 * 1000;
    if (user.role !== 'Administrador' && (!isCreator || !within24h)) {
      throw new Error('Você não tem permissão para editar este lançamento.');
    }
    if (existing.driveStatus === 'CONCLUIDO') {
      aplicarLancamentoNaPlanilhaDiaria_(ss, existing, -1);
    }
  }

  const launch = {
    id: existing ? existing.id : Utilities.getUuid(),
    version: existing ? (existing.version + 1) : 1,
    date: date,
    month: month,
    team: team,
    shift: shift,
    operation: operation,
    startTime: String(reg.startTime || '').trim().slice(0, 10),
    endTime: String(reg.endTime || '').trim().slice(0, 10),
    location: String(reg.location || '').trim().slice(0, 200),
    area: String(reg.area || '').trim().slice(0, 200),
    osNumber: String(reg.osNumber || '').trim().slice(0, 100),
    notes: String(reg.notes || '').trim().slice(0, 2000),
    bo: sanitizarBos_(reg.bo),
    routingVersion: reg.routingVersion || 0,
    values: sanitizarValoresLancamento_(reg.values, operation, team),
    responsavelNome: existing ? existing.responsavelNome : user.name,
    responsavelRe: existing ? existing.responsavelRe : user.re,
    // Campos do acesso sem login são preservados quando um administrador edita o lançamento
    company: company,
    idEscala: existing ? (existing.idEscala || '') : '',
    pelotao: existing ? (existing.pelotao || '') : '',
    origem: existing ? (existing.origem || '') : '',
    driveStatus: 'PENDENTE',
    driveUrl: (existing && existing.date === date) ? existing.driveUrl : '',
    driveError: '',
    deleted: false,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now
  };

  let driveError = '';
  try {
    const resSync = aplicarLancamentoNaPlanilhaDiaria_(ss, launch, 1);
    launch.driveStatus = 'CONCLUIDO';
    launch.driveUrl = resSync.url || '';
    launch.driveError = '';
  } catch (errSync) {
    launch.driveStatus = 'ERRO';
    launch.driveUrl = '';
    launch.driveError = errSync.message || String(errSync);
    driveError = launch.driveError;
  }

  salvarLancamentoRegistro_(ss, launch, existing ? existing.rowIndex : null);
  espelharBancoDadosMestra_(ss, launch);

  if (existing) {
    const shHist = ss.getSheetByName(CONFIG_RDA.ABAS.HISTORICO);
    if (shHist) {
      shHist.appendRow([
        now, launch.id, launch.date, launch.operation,
        'EDIÇÃO', 'v' + existing.version, 'v' + launch.version,
        user.name + ' (' + user.re + ')'
      ]);
    }
  }

  return { ok: true, launch: launch, driveError: driveError };
}

/* ============================================================================
 * ACESSO SEM LOGIN — DELEGADA / DEJEM (v3.7)
 * O policial informa Nome + RE + ID da escala e os resultados do serviço.
 * O lançamento é gravado como RDA da equipe "DEJEM <turno>" / "DELEGADA <TURNO>",
 * usando exatamente o mesmo roteamento do RDA logado:
 *   INDICADORES_COLUNA_RDA_DEJEM_DELEGADA -> aba RDA (coluna da equipe)
 *   INDICADORES_SERVICO_RDA              -> aba DEJEM/DELEGADA (coluna do turno)
 * O ID da escala fica guardado somente no site (Lancamentos_Sistema, coluna JSON).
 * ========================================================================== */

// Todos obrigatórios no acesso sem login (o policial informa 0 quando não houver resultado).
// Deve espelhar PUB_SECTIONS do publico.js.
const INDICADORES_PUBLICO_DEJEM_DELEGADA = INDICADORES_COLUNA_RDA_DEJEM_DELEGADA.concat(INDICADORES_SERVICO_RDA);

const EQUIPE_PUBLICA_POR_ATIVIDADE = {
  DEJEM: { Matutino: 'DEJEM Matutina', Vespertino: 'DEJEM Vespertina', Noturno: 'DEJEM Noturna' },
  DELEGADA: { Matutino: 'DELEGADA MATUTINA', Vespertino: 'DELEGADA VESPERTINA', Noturno: 'DELEGADA NOTURNA' }
};

function limitarTentativasPublicas_(chave, max, janelaSeg) {
  const cache = CacheService.getScriptCache();
  const k = ('rda_pub_' + chave).slice(0, 240);
  const n = Number(cache.get(k) || 0);
  if (n >= max) {
    throw new Error('Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.');
  }
  cache.put(k, String(n + 1), janelaSeg);
}

function janelaDatasPublicas_() {
  const hoje = Utilities.formatDate(new Date(), CONFIG_RDA.TIMEZONE, 'yyyy-MM-dd');
  const p = hoje.split('-').map(Number);
  const ontem = Utilities.formatDate(new Date(Date.UTC(p[0], p[1] - 1, p[2] - 1, 12)), 'UTC', 'yyyy-MM-dd');
  return { hoje: hoje, ontem: ontem };
}

function normalizarIdEscala_(v) {
  const s = String(v || '').replace(/\s+/g, ' ').trim().toUpperCase();
  if (!s) throw new Error('Informe o ID da escala.');
  if (s.length > 40 || !/^[0-9A-Z.\-\/_ ]+$/.test(s)) {
    throw new Error('ID da escala inválido. Use apenas letras, números, ponto, hífen ou barra (até 40 caracteres).');
  }
  return s;
}

function chaveIdEscala_(v) {
  return String(v || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
}

function formatarDataBr_(iso) {
  const p = String(iso || '').split('-');
  return p.length === 3 ? (p[2] + '/' + p[1] + '/' + p[0]) : String(iso || '');
}

function atividadeDaEquipePublica_(team) {
  return /^DELEGADA(?:\s|$)/i.test(String(team || '')) ? 'DELEGADA' : 'DEJEM';
}

function encontrarLancamentoPublico_(all, re, idEscala) {
  const chave = chaveIdEscala_(idEscala);
  const achados = all.filter(function(x) {
    return !x.deleted && x.idEscala &&
      normalizarRe_(x.responsavelRe) === re &&
      chaveIdEscala_(x.idEscala) === chave;
  });
  achados.sort(function(a, b) {
    return String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt));
  });
  return achados[0] || null;
}

function lancamentoPublicoParaCliente_(x) {
  return {
    id: x.id,
    protocolo: String(x.id || '').slice(0, 8).toUpperCase(),
    version: x.version,
    atividade: atividadeDaEquipePublica_(x.team),
    team: x.team,
    date: x.date,
    shift: x.shift,
    nome: x.responsavelNome,
    re: x.responsavelRe,
    idEscala: x.idEscala,
    pelotao: x.pelotao || '',
    location: x.location || '',
    area: x.area || '',
    startTime: x.startTime || '',
    endTime: x.endTime || '',
    values: x.values || {},
    bo: Array.isArray(x.bo) ? x.bo : [],
    notes: x.notes || '',
    driveStatus: x.driveStatus,
    updatedAt: x.updatedAt
  };
}

function handlePublicFindDejemDelegada_(ss, payload) {
  const re = validarReComDigito_(payload.re);
  const idEscala = normalizarIdEscala_(payload.idEscala);
  limitarTentativasPublicas_('find_' + re, 15, 600);

  const alvo = encontrarLancamentoPublico_(lerTodosLancamentos_(ss), re, idEscala);
  if (!alvo) {
    throw new Error('Nenhum lançamento encontrado para este RE e ID da escala. Confira os dados informados no envio.');
  }
  const jan = janelaDatasPublicas_();
  if (alvo.date < jan.ontem) {
    throw new Error('O lançamento de ' + formatarDataBr_(alvo.date) + ' já saiu do prazo de correção sem login. Procure uma administradora.');
  }
  return { ok: true, launch: lancamentoPublicoParaCliente_(alvo) };
}

function handlePublicSubmitDejemDelegada_(ss, payload) {
  const reg = payload.registro || {};

  const atividade = String(reg.atividade || '').trim().toUpperCase();
  if (!EQUIPE_PUBLICA_POR_ATIVIDADE[atividade]) {
    throw new Error('Selecione a atividade: DEJEM ou DELEGADA.');
  }
  const nome = String(reg.nome || '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 120);
  if (nome.length < 5) throw new Error('Informe o nome completo do responsável.');
  const re = validarReComDigito_(reg.re);
  const idEscala = normalizarIdEscala_(reg.idEscala);

  const shift = String(reg.shift || '').trim();
  if (TURNOS_VALIDOS.indexOf(shift) === -1) {
    throw new Error('Selecione o turno do serviço: Matutino, Vespertino ou Noturno.');
  }

  const date = normalizarDataISO_(reg.date, CONFIG_RDA.TIMEZONE);
  if (!validarDataRealISO_(date)) throw new Error('Data de início do serviço inválida.');
  const jan = janelaDatasPublicas_();
  if (date > jan.hoje) throw new Error('Não é possível lançar uma data futura.');
  if (date < jan.ontem) {
    throw new Error('Informe a data em que o serviço começou: hoje ou ontem. Datas anteriores devem ser lançadas por uma administradora.');
  }

  const location = String(reg.location || '').trim().slice(0, 200);
  if (!location) throw new Error('Informe o local / endereço.');
  const area = String(reg.area || '').trim().slice(0, 200);
  const pelotao = String(reg.pelotao || '').trim().slice(0, 80);
  const reHora = /^([01]\d|2[0-3]):[0-5]\d$/;
  const startTime = String(reg.startTime || '').trim().slice(0, 5);
  const endTime = String(reg.endTime || '').trim().slice(0, 5);
  if (!reHora.test(startTime) || !reHora.test(endTime)) {
    throw new Error('Informe o horário inicial e o horário final do serviço.');
  }

  // Resultados: todos obrigatórios (0 quando não houver)
  const src = (reg.values && typeof reg.values === 'object') ? reg.values : {};
  const values = {};
  const faltando = [];
  INDICADORES_PUBLICO_DEJEM_DELEGADA.forEach(function(id) {
    const raw = src[id];
    if (raw === undefined || raw === null || String(raw).trim() === '') { faltando.push(id); return; }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) { faltando.push(id); return; }
    values[id] = n;
  });
  if (faltando.length) {
    throw new Error('Preencha todos os resultados (informe 0 quando não houver). Pendentes: ' +
      faltando.slice(0, 4).map(rotuloIndicador_).join('; ') + (faltando.length > 4 ? ' e outros.' : '.'));
  }

  const bo = sanitizarBos_(reg.bo).filter(function(b) {
    return b.vehicle || b.ticket || b.nature || b.station || b.bopc;
  });
  const team = EQUIPE_PUBLICA_POR_ATIVIDADE[atividade][shift];

  limitarTentativasPublicas_('submit_' + re, 10, 600);

  const all = lerTodosLancamentos_(ss);
  const corr = (payload.correcao && typeof payload.correcao === 'object') ? payload.correcao : null;
  let existing = null;
  if (corr && corr.id) {
    existing = all.find(function(x) { return x.id === String(corr.id); }) || null;
    if (!existing || existing.deleted) {
      throw new Error('Lançamento para correção não encontrado. Ele pode ter sido excluído por uma administradora.');
    }
    if (normalizarRe_(existing.responsavelRe) !== re || !existing.idEscala ||
        chaveIdEscala_(existing.idEscala) !== chaveIdEscala_(idEscala)) {
      throw new Error('RE ou ID da escala não conferem com o lançamento original.');
    }
    if (existing.date < jan.ontem) {
      throw new Error('Este lançamento já saiu do prazo de correção sem login. Procure uma administradora.');
    }
  }

  // Registre o serviço uma única vez: mesmo RE + mesmo ID da escala, ou mesmo RE + data + equipe
  const teamKey = normalizarEquipeGenero_(team);
  const dup = all.find(function(x) {
    if (x.deleted || (existing && x.id === existing.id)) return false;
    if (normalizarRe_(x.responsavelRe) !== re) return false;
    if (x.idEscala && chaveIdEscala_(x.idEscala) === chaveIdEscala_(idEscala)) return true;
    return x.operation === 'RDA' && x.date === date && normalizarEquipeGenero_(x.team) === teamKey;
  });
  if (dup) {
    throw new Error('Já existe um lançamento deste RE (' + formatarDataBr_(dup.date) + ' · ' + dup.team +
      '). Registre o serviço uma única vez — use "Corrigir meu lançamento" para alterar.');
  }

  if (existing && existing.driveStatus === 'CONCLUIDO') {
    aplicarLancamentoNaPlanilhaDiaria_(ss, existing, -1);
  }

  const now = nowIso_();
  const launch = {
    id: existing ? existing.id : Utilities.getUuid(),
    version: existing ? (existing.version + 1) : 1,
    date: date,
    month: date.slice(0, 7),
    team: team,
    shift: shift,
    operation: 'RDA',
    startTime: startTime,
    endTime: endTime,
    location: location,
    area: area,
    osNumber: '',
    notes: String(reg.notes || '').trim().slice(0, 2000),
    bo: bo,
    routingVersion: 2,
    values: values,
    responsavelNome: nome,
    responsavelRe: re,
    idEscala: idEscala,
    pelotao: pelotao,
    origem: 'SEM_LOGIN',
    company: existing ? (existing.company || CONFIG_RDA.COMPANHIA_PADRAO) : CONFIG_RDA.COMPANHIA_PADRAO,
    driveStatus: 'PENDENTE',
    driveUrl: '',
    driveError: '',
    deleted: false,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now
  };

  let driveError = '';
  try {
    const resSync = aplicarLancamentoNaPlanilhaDiaria_(ss, launch, 1);
    launch.driveStatus = 'CONCLUIDO';
    launch.driveUrl = resSync.url || '';
  } catch (errSync) {
    launch.driveStatus = 'ERRO';
    launch.driveError = errSync.message || String(errSync);
    driveError = launch.driveError;
  }

  salvarLancamentoRegistro_(ss, launch, existing ? existing.rowIndex : null);
  espelharBancoDadosMestra_(ss, launch);

  if (existing) {
    const shHist = ss.getSheetByName(CONFIG_RDA.ABAS.HISTORICO);
    if (shHist) {
      shHist.appendRow([
        now, launch.id, launch.date, launch.operation,
        'CORREÇÃO SEM LOGIN', 'v' + existing.version, 'v' + launch.version,
        nome + ' (' + re + ')'
      ]);
    }
  }

  return {
    ok: true,
    corrigido: !!existing,
    launch: lancamentoPublicoParaCliente_(launch),
    driveError: driveError
  };
}

/* ============================================================================
 * COMPANHIAS — MODELO DIÁRIO E PASTA DO DRIVE POR COMPANHIA (v3.8)
 * Aba Companhias_RDA: nome | templateId | folderId | updatedAt
 * Em branco = usa o padrão (config do mês / ID_MODELO_DIARIO_PADRAO).
 * ========================================================================== */

function garantirColunasExtras_(ss) {
  // Planilhas criadas por versões antigas não têm estas colunas no cabeçalho
  const extras = [
    [CONFIG_RDA.ABAS.CONFIG_MENSAL, 5, 'monthlyTemplateId'],
    [CONFIG_RDA.ABAS.ARQUIVOS, 8, 'companhia']
  ];
  extras.forEach(function(e) {
    const sh = ss.getSheetByName(e[0]);
    if (!sh) return;
    if (sh.getMaxColumns() < e[1]) sh.insertColumnsAfter(sh.getMaxColumns(), e[1] - sh.getMaxColumns());
    const cell = sh.getRange(1, e[1]);
    if (String(cell.getValue() || '').trim() === '') cell.setValue(e[2]);
  });
}

function garantirCompanhiasPadrao_(ss) {
  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.COMPANHIAS);
  if (!sh) return;
  const existentes = sh.getLastRow() > 1
    ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function(r) { return normalizeText_(r[0]); })
    : [];
  const novas = CONFIG_RDA.COMPANHIAS_PADRAO
    .filter(function(nome) { return existentes.indexOf(normalizeText_(nome)) === -1; })
    .map(function(nome) { return [nome, '', '', nowIso_()]; });
  if (novas.length) {
    sh.getRange(sh.getLastRow() + 1, 1, novas.length, 4).setValues(novas);
  }
}

function lerCompanhias_(ss) {
  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.COMPANHIAS);
  const lista = [];
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(function(r, idx) {
      const nome = String(r[0] || '').trim();
      if (!nome) return;
      lista.push({
        rowIndex: idx + 2,
        nome: nome,
        templateId: extrairIdDrive_(r[1]),
        folderId: extrairIdDrive_(r[2]),
        updatedAt: String(r[3] || '')
      });
    });
  }
  if (!lista.length) {
    return CONFIG_RDA.COMPANHIAS_PADRAO.map(function(nome) {
      return { rowIndex: 0, nome: nome, templateId: '', folderId: '', updatedAt: '' };
    });
  }
  return lista;
}

// Devolve o nome oficial da companhia (aceita "2a cia", "2ª CIA"...). Vazio/desconhecida = padrão.
function resolverCompanhia_(ss, nome) {
  const alvo = normalizeText_(nome);
  if (!alvo) return CONFIG_RDA.COMPANHIA_PADRAO;
  const achada = lerCompanhias_(ss).find(function(c) { return normalizeText_(c.nome) === alvo; });
  return achada ? achada.nome : CONFIG_RDA.COMPANHIA_PADRAO;
}

function obterConfigCompanhia_(ss, nome) {
  const alvo = normalizeText_(nome);
  const achada = lerCompanhias_(ss).find(function(c) { return normalizeText_(c.nome) === alvo; });
  return achada || { nome: nome, templateId: '', folderId: '' };
}

// "2ª Cia" -> "2CIA" · "PTT" -> "PTT" (usado no nome do arquivo diário)
function slugCompanhia_(nome) {
  return String(nome || CONFIG_RDA.COMPANHIA_PADRAO)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[ªº°]/g, '')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '') || 'CIA';
}

function handleListCompanies_(ss, user) {
  const isAdm = user && user.role === 'Administrador';
  const companies = lerCompanhias_(ss).map(function(c) {
    return isAdm
      ? { nome: c.nome, templateId: c.templateId, folderId: c.folderId, updatedAt: c.updatedAt }
      : { nome: c.nome };
  });
  return { ok: true, companies: companies, padrao: CONFIG_RDA.COMPANHIA_PADRAO };
}

function handleSaveCompanyConfig_(ss, payload) {
  const alvo = normalizeText_(payload.nome);
  const comp = lerCompanhias_(ss).find(function(c) { return normalizeText_(c.nome) === alvo; });
  if (!comp || !comp.rowIndex) throw new Error('Companhia não encontrada.');

  const templateId = extrairIdDrive_(payload.templateId);
  const folderId = extrairIdDrive_(payload.folderId);

  if (templateId) {
    try {
      validarModeloDiario_(templateId);
    } catch (errModelo) {
      const msg = String((errModelo && errModelo.message) || errModelo);
      if (/modelo diário/i.test(msg)) throw new Error(comp.nome + ': ' + msg);
      throw new Error(comp.nome + ': não foi possível abrir a planilha modelo. Confira o ID e se a conta do Apps Script tem acesso a ela.');
    }
  }
  let folderName = '';
  if (folderId) {
    try {
      folderName = DriveApp.getFolderById(folderId).getName();
    } catch (errPasta) {
      throw new Error(comp.nome + ': não foi possível abrir a pasta do Drive. Confira o ID e se a conta do Apps Script tem acesso a ela.');
    }
  }

  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.COMPANHIAS);
  sh.getRange(comp.rowIndex, 1, 1, 4).setValues([[comp.nome, templateId, folderId, nowIso_()]]);
  return {
    ok: true,
    company: { nome: comp.nome, templateId: templateId, folderId: folderId },
    folderName: folderName
  };
}

function handleDeleteLaunch_(ss, user, payload) {
  const id = String(payload.id || '').trim();
  const all = lerTodosLancamentos_(ss);
  const target = all.find(function(x) { return x.id === id; });
  if (!target) throw new Error('Lançamento não encontrado.');
  if (target.deleted) return { ok: true };

  if (user.role !== 'Administrador' && normalizarRe_(target.responsavelRe) !== normalizarRe_(user.re)) {
    throw new Error('Você não tem permissão para excluir este lançamento.');
  }

  if (target.driveStatus === 'CONCLUIDO') {
    aplicarLancamentoNaPlanilhaDiaria_(ss, target, -1);
  }

  target.deleted = true;
  target.driveStatus = 'EXCLUIDO';
  target.updatedAt = nowIso_();
  salvarLancamentoRegistro_(ss, target, target.rowIndex);
  removerLinhasPorCodigo_(ss.getSheetByName(CONFIG_RDA.ABAS.BD), 10, target.id);
  removerLinhasPorCodigo_(ss.getSheetByName(CONFIG_RDA.ABAS.ENVIOS), 1, target.id);

  const shHist = ss.getSheetByName(CONFIG_RDA.ABAS.HISTORICO);
  if (shHist) {
    shHist.appendRow([nowIso_(), target.id, target.date, target.operation, 'EXCLUSÃO', 'ATIVO', 'EXCLUÍDO', user.name + ' (' + user.re + ')']);
  }

  return { ok: true };
}

function handleListDailySheets_(ss, payload) {
  const month = String(payload.month || '').trim();
  const cfg = obterConfigMensal_(ss, month);
  const company = resolverCompanhia_(ss, payload.company);
  const compKey = normalizeText_(company);
  const launches = lerTodosLancamentos_(ss).filter(function(x) {
    return x.month === month && !x.deleted && normalizeText_(x.company) === compKey;
  });

  const byDate = {};
  launches.forEach(function(item) {
    if (!byDate[item.date]) {
      byDate[item.date] = {
        date: item.date,
        totalCount: 0,
        pendingCount: 0,
        errorCount: 0,
        spreadsheetName: '',
        spreadsheetUrl: ''
      };
    }
    const d = byDate[item.date];
    d.totalCount++;
    if (item.driveStatus === 'PENDENTE') d.pendingCount++;
    if (item.driveStatus === 'ERRO') d.errorCount++;
    if (item.driveUrl) d.spreadsheetUrl = item.driveUrl;
  });

  const tz = ss.getSpreadsheetTimeZone();
  const shArq = ss.getSheetByName(CONFIG_RDA.ABAS.ARQUIVOS);
  if (shArq && shArq.getLastRow() > 1) {
    const arqRows = shArq.getRange(2, 1, shArq.getLastRow() - 1, 8).getValues();
    arqRows.forEach(function(r) {
      const dt = normalizarDataISO_(r[0], tz);
      const compArq = String(r[7] || '').trim() || CONFIG_RDA.COMPANHIA_PADRAO;
      if (normalizeText_(compArq) !== compKey) return;
      if (dt && byDate[dt]) {
        byDate[dt].spreadsheetName = String(r[2] || '');
        if (r[4]) byDate[dt].spreadsheetUrl = String(r[4]);
      }
    });
  }

  const days = Object.values(byDate).sort(function(a, b) {
    return b.date.localeCompare(a.date);
  });
  days.forEach(function(d) {
    d.notGenerated = !d.spreadsheetUrl;
    d.stale = !d.notGenerated && (d.pendingCount + d.errorCount) > 0;
  });

  return { ok: true, config: cfg, company: company, days: days };
}

function handleSaveMonthConfig_(ss, payload) {
  const month = String(payload.month || '').trim();
  const folderId = extrairIdDrive_(payload.folderId);
  const templateId = extrairIdDrive_(payload.templateId);
  const monthlyTemplateId = extrairIdDrive_(payload.monthlyTemplateId);
  if (!/^\d{4}-\d{2}$/.test(month)) {
    throw new Error('Mês inválido.');
  }

  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.CONFIG_MENSAL);
  if (sh.getMaxRows() >= 1) {
    sh.getRange(1, 1, sh.getMaxRows(), 1).setNumberFormat('@');
  }
  const tz = ss.getSpreadsheetTimeZone();
  const rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues() : [];
  let foundRow = -1;
  for (let i = 0; i < rows.length; i++) {
    if (normalizarMes_(rows[i][0], tz) === month) {
      foundRow = i + 2;
      break;
    }
  }

  if (foundRow > 0) {
    sh.getRange(foundRow, 1, 1, 5).setValues([[month, folderId, templateId, nowIso_(), monthlyTemplateId]]);
  } else {
    sh.appendRow([month, folderId, templateId, nowIso_(), monthlyTemplateId]);
  }

  const props = PropertiesService.getScriptProperties();
  const propKey = 'PASTA_' + month.replace('-', '_');
  if (folderId) props.setProperty(propKey, folderId);
  else props.deleteProperty(propKey);
  return { ok: true };
}

function handleSyncDay_(ss, payload) {
  const tz = ss.getSpreadsheetTimeZone();
  const date = normalizarDataISO_(payload.date, tz);
  if (!payload.date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !validarDataRealISO_(date)) {
    throw new Error('Data inválida para sincronização.');
  }
  const rebuild = payload.rebuild === true;
  const company = resolverCompanhia_(ss, payload.company);
  const compKey = normalizeText_(company);

  const todos = lerTodosLancamentos_(ss).filter(function(x) {
    return x.date === date && !x.deleted && normalizeText_(x.company) === compKey;
  });

  if (rebuild) {
    if (!todos.length) return { ok: true, synced: 0 };
    todos.sort(function(a, b) { return String(a.createdAt).localeCompare(String(b.createdAt)); });

    const info = obterOuCriarPlanilhaDiaria_(ss, date, company);
    corrigirFormulasExternas_(info.spreadsheet);
    limparCamposEntrada_(info.spreadsheet);
    SpreadsheetApp.flush();

    let refeitos = 0;
    todos.forEach(function(item) {
      try {
        const res = aplicarLancamentoNaPlanilhaDiaria_(ss, item, 1);
        item.driveStatus = 'CONCLUIDO';
        item.driveUrl = res.url || '';
        item.driveError = '';
        refeitos++;
      } catch (e) {
        item.driveStatus = 'ERRO';
        item.driveUrl = '';
        item.driveError = e.message || String(e);
      }
      salvarLancamentoRegistro_(ss, item, item.rowIndex);
      espelharBancoDadosMestra_(ss, item);
    });
    return { ok: true, synced: refeitos };
  }

  const pendentes = todos.filter(function(x) { return x.driveStatus !== 'CONCLUIDO'; });
  let synced = 0;
  pendentes.forEach(function(item) {
    try {
      const res = aplicarLancamentoNaPlanilhaDiaria_(ss, item, 1);
      item.driveStatus = 'CONCLUIDO';
      item.driveUrl = res.url || '';
      item.driveError = '';
      synced++;
    } catch (e) {
      item.driveStatus = 'ERRO';
      item.driveUrl = '';
      item.driveError = e.message || String(e);
    }
    salvarLancamentoRegistro_(ss, item, item.rowIndex);
    espelharBancoDadosMestra_(ss, item);
  });

  return { ok: true, synced: synced };
}

function handleSyncSingleLaunch_(ss, user, payload) {
  const id = String(payload.id || '').trim();
  const item = lerTodosLancamentos_(ss).find(function(x) { return x.id === id; });
  if (!item || item.deleted) throw new Error('Lançamento não encontrado.');
  if (user.role !== 'Administrador' && normalizarRe_(item.responsavelRe) !== normalizarRe_(user.re)) {
    throw new Error('Você não tem permissão para sincronizar este lançamento.');
  }

  try {
    if (item.driveStatus === 'CONCLUIDO') {
      aplicarLancamentoNaPlanilhaDiaria_(ss, item, -1);
    }
    const res = aplicarLancamentoNaPlanilhaDiaria_(ss, item, 1);
    item.driveStatus = 'CONCLUIDO';
    item.driveUrl = res.url || '';
    item.driveError = '';
  } catch (err) {
    item.driveStatus = 'ERRO';
    item.driveUrl = '';
    item.driveError = err.message || String(err);
    salvarLancamentoRegistro_(ss, item, item.rowIndex);
    espelharBancoDadosMestra_(ss, item);
    throw err;
  }
  salvarLancamentoRegistro_(ss, item, item.rowIndex);
  espelharBancoDadosMestra_(ss, item);
  return { ok: true };
}

/* ============================================================================
 * GRAVAÇÃO NA PLANILHA DIÁRIA DO GOOGLE DRIVE
 * ========================================================================== */

function aplicarLancamentoNaPlanilhaDiaria_(ssMestra, launch, sign) {
  const info = obterOuCriarPlanilhaDiaria_(ssMestra, launch.date, launch.company);
  const book = info.spreadsheet;

  const isDejemTeam = /^DEJEM(?:\s|$)/i.test(launch.team);
  const isDelegadaTeam = /^DELEGADA(?:\s|$)/i.test(launch.team);

  if (launch.operation === 'RDA' && (isDejemTeam || isDelegadaTeam)) {
    const abaExtra = isDejemTeam ? 'DEJEM' : 'DELEGADA';
    const valsRda = filtrarValores_(launch.values, INDICADORES_COLUNA_RDA_DEJEM_DELEGADA);
    const valsOp = filtrarValores_(launch.values, INDICADORES_SERVICO_RDA);

    gravarEmAbaRda_(book, launch, valsRda, sign);
    try {
      gravarEmAbaTurno_(book, abaExtra, launch, valsOp, sign);
    } catch (errTurno) {
      try { gravarEmAbaRda_(book, launch, valsRda, -sign); } catch (_) {}
      throw errTurno;
    }
  } else if (launch.operation === 'RDA') {
    gravarEmAbaRda_(book, launch, launch.values, sign);
  } else if (launch.operation === 'DEJEM' || launch.operation === 'DELEGADA') {
    gravarEmAbaTurno_(book, launch.operation, launch, launch.values, sign);
  } else {
    const abaDestino = resolverNomeAba_(launch.operation);
    gravarEmAbaOperacaoEspecifica_(book, abaDestino, launch, launch.values, sign);
  }

  SpreadsheetApp.flush();
  return info;
}

function somarValoresNaColuna_(sheet, mapa, valuesMap, col, sign) {
  const keys = Object.keys(valuesMap || {}).filter(function(metricId) {
    return (Number(valuesMap[metricId]) || 0) * sign !== 0 && mapa[metricId];
  });
  if (!keys.length) return;

  const rows = keys.map(function(k) { return mapa[k].row; });
  const minRow = Math.min.apply(null, rows);
  const maxRow = Math.min(Math.max.apply(null, rows), sheet.getMaxRows());
  if (maxRow < minRow) return;

  const targetRowSet = {};
  rows.forEach(function(r) { targetRowSet[r] = true; });

  const numRows = maxRow - minRow + 1;
  const range = sheet.getRange(minRow, col, numRows, 1);
  const blocked = {};
  range.getMergedRanges().forEach(function(m) {
    if (m.getNumColumns() === 1) {
      let touchesTarget = false;
      for (let mr = m.getRow(); mr < m.getRow() + m.getNumRows(); mr++) {
        if (targetRowSet[mr]) { touchesTarget = true; break; }
      }
      if (touchesTarget) m.breakApart();
    } else {
      for (let mr = m.getRow(); mr < m.getRow() + m.getNumRows(); mr++) {
        blocked[mr] = true;
      }
    }
  });

  const vals = range.getValues();
  const forms = range.getFormulas();

  keys.forEach(function(metricId) {
    const row = mapa[metricId].row;
    if (row < minRow || row > maxRow || blocked[row]) return;
    const delta = (Number(valuesMap[metricId]) || 0) * sign;
    const idx = row - minRow;
    if (!forms[idx][0]) {
      const atual = Number(vals[idx][0]) || 0;
      const novo = Math.max(0, Math.round((atual + delta) * 1e6) / 1e6);
      vals[idx][0] = novo === 0 ? '' : novo;
    }
  });

  range.setValues(vals);
}

function gravarEmAbaRda_(book, launch, valuesMap, sign) {
  const sheet = obterAba_(book, 'RDA');
  if (!sheet) throw new Error('Aba "RDA" não encontrada na planilha diária.');

  const col = resolverColunaEquipeRda_(sheet, launch.team);

  somarValoresNaColuna_(sheet, MAPA_RDA['RDA'], valuesMap, col, sign);

  if (Array.isArray(launch.bo) && launch.bo.length > 0) {
    anexarBosAbaRda_(sheet, launch, sign);
  }
}

function normalizarEquipeGenero_(s) {
  return normalizeText_(s)
    .replace(/\bmatutin[oa]\b/g, 'matutin')
    .replace(/\bvespertin[oa]\b/g, 'vespertin')
    .replace(/\bnoturn[oa]\b/g, 'noturn');
}

function resolverColunaEquipeRda_(sheet, teamName) {
  const lastCol = sheet.getLastColumn();
  if (lastCol < 3 || sheet.getMaxRows() < 3) return colunaOcorrenciasRda_(sheet);
  const headers = sheet.getRange(3, 1, 1, lastCol).getValues()[0];
  const targetNorm = normalizeText_(teamName);
  const targetGenero = normalizarEquipeGenero_(teamName);

  for (let c = 2; c < headers.length; c++) {
    if (normalizeText_(headers[c]) === targetNorm) return c + 1;
  }
  for (let c = 2; c < headers.length; c++) {
    if (normalizarEquipeGenero_(headers[c]) === targetGenero) return c + 1;
  }
  for (let c = 2; c < headers.length; c++) {
    const hNorm = normalizeText_(headers[c]);
    if (!hNorm || hNorm === 'total' || hNorm === 'total geral' || hNorm === 'operacoes') continue;
    if (hNorm.indexOf(targetNorm) !== -1 || targetNorm.indexOf(hNorm) !== -1) return c + 1;
  }
  return colunaOcorrenciasRda_(sheet);
}

function colunaOcorrenciasRda_(sheet) {
  const lastCol = Math.max(sheet.getLastColumn(), 3);
  const numRows = Math.min(5, sheet.getMaxRows());
  if (numRows < 1) return 3;
  const topo = sheet.getRange(1, 1, numRows, lastCol).getValues();
  for (let c = 2; c < lastCol; c++) {
    for (let r = 0; r < topo.length; r++) {
      if (normalizeText_(topo[r][c]).indexOf('ocorrencias') !== -1) return c + 1;
    }
  }
  return 3;
}

function gravarEmAbaTurno_(book, abaNome, launch, valuesMap, sign) {
  const sheet = obterAba_(book, abaNome);
  if (!sheet) throw new Error('Aba "' + abaNome + '" não encontrada na planilha diária.');

  const turnos = ['Matutino', 'Vespertino', 'Noturno'];
  const idx = turnos.indexOf(launch.shift);
  if (idx < 0) {
    throw new Error('Para ' + abaNome + ', selecione o turno Matutino, Vespertino ou Noturno.');
  }
  const col = idx + 3; // C=3, D=4, E=5
  somarValoresNaColuna_(sheet, mapaAjustado_(sheet, MAPA_RDA[abaNome] || {}), valuesMap, col, sign);
}

function gravarEmAbaOperacaoEspecifica_(book, abaNome, launch, valuesMap, sign) {
  const sheet = obterAba_(book, abaNome);
  if (!sheet) throw new Error('Aba "' + abaNome + '" não encontrada na planilha diária.');

  const mapa = mapaAjustado_(sheet, MAPA_RDA[abaNome] || {});
  const faixa = faixaColunasOperacao_(sheet);
  let col = colunaDoLancamento_(sheet, faixa, launch.id);

  // Estorno: a coluna pertence só a este lançamento, então é esvaziada e liberada
  if (sign < 0) {
    if (col >= 3) limparColunaOperacao_(sheet, mapa, col);
    return;
  }

  // Cada lançamento ocupa a sua própria coluna: reaproveita a dele (reenvio) ou pega a próxima livre
  if (col < 3) {
    for (let c = faixa.first; c <= faixa.last; c++) {
      if (colunaLivre_(sheet, mapa, c)) {
        col = c;
        break;
      }
    }
  }
  // Acabaram as colunas do modelo: acrescenta uma nova
  if (col < 3) {
    col = acrescentarColunaOperacao_(sheet, mapa, faixa);
  }

  limparColunaOperacao_(sheet, mapa, col);

  // Cabeçalho: Endereço (ou nº da OS), Batalhão e CPA, Horário
  const ehOs = normalizeText_(abaNome).indexOf('os - ordens') === 0;
  let linha3 = launch.location || '';
  if (ehOs && launch.osNumber) {
    linha3 = 'OS N° ' + String(launch.osNumber).replace(/^\s*OS\s*N?[°º]?\s*/i, '').trim();
  }
  const horario = formatarHorarioCabecalho_(launch.startTime, launch.endTime);
  if (linha3) setValueSeguro_(sheet, 3, col, linha3);
  if (launch.area) setValueSeguro_(sheet, 4, col, launch.area);
  if (horario) setValueSeguro_(sheet, 5, col, horario);
  const cNote = sheet.getRange(3, col);
  if (!cNote.isPartOfMerge() || cNote.getMergedRanges()[0].getNumColumns() === 1) {
    cNote.setNote(PREFIXO_NOTA_LANC + launch.id);
  }

  // Valores (se dois indicadores caírem na mesma linha, somam)
  const porLinha = {};
  Object.keys(valuesMap || {}).forEach(function(metricId) {
    const n = Number(valuesMap[metricId]) || 0;
    if (!n || !mapa[metricId]) return;
    const row = mapa[metricId].row;
    porLinha[row] = (porLinha[row] || 0) + n;
  });
  Object.keys(porLinha).forEach(function(row) {
    setValueSeguro_(sheet, Number(row), col, Math.round(porLinha[row] * 1e6) / 1e6);
  });
}

// Escreve na célula ignorando fórmulas e evitando erro de interseção parcial com células mescladas
function setValueSeguro_(sheet, row, col, value) {
  if (row < 1 || row > sheet.getMaxRows() || col < 1 || col > sheet.getMaxColumns()) return;
  const cell = sheet.getRange(row, col);
  if (cell.getFormula()) return;
  if (cell.isPartOfMerge()) {
    const merges = cell.getMergedRanges();
    const m = merges && merges[0];
    if (m && m.getNumColumns() === 1) {
      m.breakApart();
      cell.setValue(value);
    }
    return;
  }
  cell.setValue(value);
}

// Colunas de lançamento de uma aba de operação: da C até a anterior a "TOTAL" (padrão: C..L)
function faixaColunasOperacao_(sheet) {
  const lastCol = Math.max(sheet.getLastColumn(), 3);
  const topo = sheet.getRange(1, 1, Math.min(6, sheet.getMaxRows()), lastCol).getValues();
  for (let c = 3; c <= lastCol; c++) {
    for (let r = 0; r < topo.length; r++) {
      if (normalizeText_(topo[r][c - 1]).indexOf('total') === 0) {
        return { first: 3, last: Math.max(3, c - 1) };
      }
    }
  }
  return { first: 3, last: Math.max(3, lastCol) };
}

function colunaDoLancamento_(sheet, faixa, id) {
  const n = faixa.last - faixa.first + 1;
  const notas = sheet.getRange(3, faixa.first, 1, n).getNotes()[0];
  for (let i = 0; i < n; i++) {
    if (String(notas[i] || '').trim() === PREFIXO_NOTA_LANC + id) return faixa.first + i;
  }
  return -1;
}

// Coluna livre = sem dono (nota) e sem nenhum número nos campos preenchidos pelo sistema
function colunaLivre_(sheet, mapa, col) {
  const nota = String(sheet.getRange(3, col).getNote() || '');
  if (nota.indexOf(PREFIXO_NOTA_LANC) === 0) return false;
  return colunaSemDados_(sheet, mapa, col);
}

// Esvazia os campos de entrada da coluna e devolve o cabeçalho ao padrão do modelo
function limparColunaOperacao_(sheet, mapa, col) {
  Object.keys(mapa).forEach(function(k) {
    setValueSeguro_(sheet, mapa[k].row, col, '');
  });
  [3, 4, 5].forEach(function(r) {
    setValueSeguro_(sheet, r, col, CABECALHO_PADRAO[r]);
  });
  const noteCell = sheet.getRange(3, col);
  if (!noteCell.isPartOfMerge() || noteCell.getMergedRanges()[0].getNumColumns() === 1) {
    noteCell.clearNote();
  }
}

/**
 * Insere uma coluna nova ANTES da última coluna de lançamento. Assim as somas do modelo
 * (ex.: =SOMA(C6:L6)) passam a incluir a nova coluna, sem quebrar por células mescladas.
 */
function acrescentarColunaOperacao_(sheet, mapa, faixa) {
  const ref = Math.max(faixa.first, faixa.last);
  sheet.insertColumnBefore(ref);
  const srcCol = (ref - 1 >= faixa.first) ? (ref - 1) : ((ref + 1 <= sheet.getMaxColumns()) ? ref + 1 : -1);
  const linhas = Math.min(sheet.getMaxRows(), Math.max(sheet.getLastRow(), 50));
  if (srcCol >= faixa.first && linhas >= 1) {
    try {
      sheet.setColumnWidth(ref, sheet.getColumnWidth(srcCol));
    } catch (_) {}
    const srcFormulas = sheet.getRange(1, srcCol, linhas, 1).getFormulas();
    for (let r = 1; r <= linhas; r++) {
      const srcCell = sheet.getRange(r, srcCol);
      const dstCell = sheet.getRange(r, ref);
      if (dstCell.isPartOfMerge()) {
        const mDst = dstCell.getMergedRanges()[0];
        if (mDst && mDst.getNumColumns() > 1) continue;
        if (mDst && mDst.getNumColumns() === 1) mDst.breakApart();
      }
      if (srcCell.isPartOfMerge()) {
        const mSrc = srcCell.getMergedRanges()[0];
        if (mSrc && mSrc.getNumColumns() > 1) continue;
      }
      try {
        srcCell.copyTo(dstCell, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
        if (srcFormulas[r - 1][0]) {
          srcCell.copyTo(dstCell, SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
        }
      } catch (_) {}
    }
  }
  limparColunaOperacao_(sheet, mapa, ref);
  return ref;
}

function formatarHorarioCabecalho_(ini, fim) {
  const f = function(h) {
    const m = String(h || '').match(/^(\d{1,2})[:hH](\d{2})/);
    return m ? ('0' + m[1]).slice(-2) + 'H' + m[2] : '';
  };
  const a = f(ini);
  const b = f(fim);
  return a && b ? a + '/' + b : (a || b);
}

function colunaSemDados_(sheet, mapa, col) {
  const rows = Object.keys(mapa).map(function(k) { return mapa[k].row; });
  if (!rows.length) return true;
  const maxRow = Math.min(Math.max.apply(null, rows), sheet.getMaxRows());
  if (maxRow < 1) return true;
  const rng = sheet.getRange(1, col, maxRow, 1);
  const vals = rng.getValues();
  const forms = rng.getFormulas();
  return rows.every(function(r) {
    if (r > maxRow) return true;
    return forms[r - 1][0] || !(Number(vals[r - 1][0]) > 0);
  });
}

function deslocamentoLinhas_(sheet, mapa) {
  const ancoras = [
    ['op_quantidade', 'quantidade de operacao'],
    ['r61', 'pessoas abordadas'],
    ['r48', 'condutores fiscalizados']
  ];
  const n = Math.min(sheet.getLastRow(), 60);
  if (n < 5) return 0;
  const colB = sheet.getRange(1, 2, n, 1).getValues();
  for (let a = 0; a < ancoras.length; a++) {
    const id = ancoras[a][0];
    if (!mapa[id]) continue;
    for (let i = 4; i < colB.length; i++) {
      if (normalizeText_(colB[i][0]).indexOf(ancoras[a][1]) !== -1) {
        return (i + 1) - mapa[id].row;
      }
    }
  }
  return 0;
}

function mapaAjustado_(sheet, mapa) {
  const d = deslocamentoLinhas_(sheet, mapa);
  if (!d) return mapa;
  const out = {};
  Object.keys(mapa).forEach(function(k) {
    out[k] = Object.assign({}, mapa[k], { row: mapa[k].row + d });
  });
  return out;
}

function encontrarInicioQuadroBosRda_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 1) return -1;
  const colB = sheet.getRange(1, 2, lastRow, 1).getValues().flat();
  for (let i = 0; i < colB.length; i++) {
    const t = normalizeText_(colB[i]);
    if (t.indexOf('2a cia') !== -1 && t.indexOf('bo') !== -1) {
      return i;
    }
  }
  return -1;
}

function limparBosAbaRda_(sheet) {
  const startIdx = encontrarInicioQuadroBosRda_(sheet);
  if (startIdx < 0) return;
  const ini = startIdx + 2;
  const fim = Math.min(sheet.getMaxRows(), startIdx + 13);
  if (fim < ini) return;
  for (let r = ini; r <= fim; r++) {
    const cell = sheet.getRange(r, 2);
    if (!cell.getFormula()) {
      const val = String(cell.getValue() || '').trim();
      if (val && /(?:vtr:|tal[aã]o:|natureza:|dp:|bopc)/i.test(val)) {
        cell.setValue('');
      }
    }
  }
}

function anexarBosAbaRda_(sheet, launch, sign) {
  const startIdx = encontrarInicioQuadroBosRda_(sheet);
  if (startIdx < 0) return;

  const textos = launch.bo.map(function(b) {
    // BOPC só entra no texto quando informado: BOs antigos mantêm exatamente o mesmo texto (estorno)
    return 'VTR: ' + (b.vehicle || '-') + '   TALÃO: ' + (b.ticket || '-') + '   NATUREZA: ' + (b.nature || '-') + '   DP: ' + (b.station || '-') +
      (b.bopc ? '   BOPC: ' + b.bopc : '');
  });

  const ini = startIdx + 2;
  const fim = Math.min(sheet.getMaxRows(), startIdx + 13);
  if (fim < ini) return;

  if (sign < 0) {
    textos.forEach(function(t) {
      for (let r = ini; r <= fim; r++) {
        const cell = sheet.getRange(r, 2);
        if (!cell.getFormula() && String(cell.getValue() || '').trim() === t.trim()) {
          cell.setValue('');
          break;
        }
      }
    });
    return;
  }

  const existentes = {};
  for (let r = ini; r <= fim; r++) {
    const v = String(sheet.getRange(r, 2).getValue() || '').trim();
    if (v) existentes[v] = true;
  }

  let ptr = 0;
  for (let r = ini; r <= fim && ptr < textos.length; r++) {
    while (ptr < textos.length && existentes[textos[ptr].trim()]) ptr++;
    if (ptr >= textos.length) break;
    const cell = sheet.getRange(r, 2);
    if (!cell.getFormula() && String(cell.getValue() || '').trim() === '') {
      cell.setValue(textos[ptr++]);
    }
  }
}

function corrigirFormulasExternas_(book) {
  const sheetNames = book.getSheets().map(function(s) { return s.getName(); })
    .filter(function(n) { return !/^[A-Za-z0-9_]+$/.test(n); })
    .sort(function(a, b) { return b.length - a.length; });

  book.getSheets().forEach(function(sheet) {
    if (sheet.isSheetHidden()) return;
    const lastRow = sheet.getLastRow();
    const lastCol = sheet.getLastColumn();
    if (lastRow < 1 || lastCol < 1) return;
    const range = sheet.getRange(1, 1, lastRow, lastCol);
    const formulas = range.getFormulas();
    for (let r = 0; r < formulas.length; r++) {
      for (let c = 0; c < formulas[r].length; c++) {
        const f = formulas[r][c];
        if (f && /\[\d+\]/.test(f)) {
          let corrigida = f.replace(/\[\d+\]/g, '');
          sheetNames.forEach(function(sName) {
            const escName = sName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const reSheet = new RegExp('(^|[=+\\-*\\/(,;\\s])' + escName + '!', 'g');
            corrigida = corrigida.replace(reSheet, function(_, p1) {
              return p1 + "'" + sName.replace(/'/g, "''") + "'!";
            });
          });
          corrigida = corrigida.replace(/(^|[=+\-*\/(,;\s])([A-Za-z0-9_]*[\u00C0-\u00FF][A-Za-z0-9_\u00C0-\u00FF]*)!/g, "$1'$2'!");
          sheet.getRange(r + 1, c + 1).setFormula(corrigida);
        }
      }
    }
  });
}

function ehCabecalhoTotalRda_(sheet, col) {
  const numRows = Math.min(5, sheet.getMaxRows());
  if (numRows < 1) return false;
  const vals = sheet.getRange(1, col, numRows, 1).getValues();
  for (let r = 0; r < vals.length; r++) {
    const t = normalizeText_(vals[r][0]);
    if (t === 'total' || t === 'total geral' || t === 'subtotal') return true;
  }
  return false;
}

function limparCamposEntrada_(book) {
  Object.keys(MAPA_RDA).forEach(function(nomeMapa) {
    const sheet = obterAba_(book, nomeMapa);
    if (!sheet) return;

    const ehRda = nomeMapa === 'RDA';
    const mapa = ehRda ? MAPA_RDA[nomeMapa] : mapaAjustado_(sheet, MAPA_RDA[nomeMapa]);
    const ehTurno = nomeMapa === 'DEJEM' || nomeMapa === 'DELEGADA';
    const ehOperacao = !ehRda && !ehTurno;

    const linhas = {};
    Object.keys(mapa).forEach(function(k) { linhas[mapa[k].row] = true; });
    if (ehOperacao) {
      [3, 4, 5].forEach(function(r) { linhas[r] = true; });
    }

    const nums = Object.keys(linhas).map(Number);
    if (!nums.length) return;
    const minRow = Math.min.apply(null, nums);
    const maxRow = Math.min(Math.max.apply(null, nums), sheet.getMaxRows());

    const firstCol = 3;
    const rawLastCol = ehRda
      ? Math.max(sheet.getLastColumn(), 3)
      : (ehTurno ? 5 : faixaColunasOperacao_(sheet).last);
    const lastCol = Math.min(rawLastCol, sheet.getMaxColumns());
    if (lastCol < firstCol || maxRow < minRow) return;

    const skipCols = {};
    if (ehRda) {
      for (let c = firstCol; c <= lastCol; c++) {
        if (ehCabecalhoTotalRda_(sheet, c)) skipCols[c] = true;
      }
    }

    const range = sheet.getRange(minRow, firstCol, maxRow - minRow + 1, lastCol - firstCol + 1);
    const blocked = {};
    range.getMergedRanges().forEach(function(m) {
      if (m.getNumColumns() === 1) {
        let hasInputRow = false;
        for (let mr = m.getRow(); mr < m.getRow() + m.getNumRows(); mr++) {
          if (linhas[mr]) { hasInputRow = true; break; }
        }
        if (hasInputRow) m.breakApart();
      } else {
        for (let mr = m.getRow(); mr < m.getRow() + m.getNumRows(); mr++) {
          for (let mc = m.getColumn(); mc < m.getColumn() + m.getNumColumns(); mc++) {
            blocked[mr + ':' + mc] = true;
          }
        }
      }
    });

    const formulas = range.getFormulas();
    const values = range.getValues();

    const saida = formulas.map(function(linha, i) {
      const rowNum = minRow + i;
      return linha.map(function(f, j) {
        const colNum = firstCol + j;
        if (f) return f;
        if (skipCols[colNum] || blocked[rowNum + ':' + colNum] || !linhas[rowNum]) return values[i][j];
        if (ehOperacao && CABECALHO_PADRAO[rowNum]) return CABECALHO_PADRAO[rowNum];
        return '';
      });
    });

    range.setValues(saida);
    if (ehOperacao && sheet.getMaxRows() >= 3) {
      sheet.getRange(3, firstCol, 1, lastCol - firstCol + 1).clearNote();
    }
    if (ehRda) {
      limparBosAbaRda_(sheet);
    }
  });
}

function validarModeloDiario_(templateId) {
  const modelo = SpreadsheetApp.openById(templateId);
  const rda = obterAba_(modelo, 'RDA');
  if (!rda) throw new Error('O modelo diário não tem a aba "RDA". Confira o ID do modelo.');
  if (rda.getMaxRows() < 7 || rda.getMaxColumns() < 4) {
    throw new Error('O modelo diário está incompleto na aba "RDA". Confira o ID do modelo.');
  }
  const numRows = Math.min(110, rda.getMaxRows() - 6);
  const formulas = rda.getRange(7, 4, numRows, 1).getFormulas();
  const total = formulas.filter(function(r) { return r[0]; }).length;
  if (total < 10) {
    throw new Error('O modelo diário está sem as fórmulas da coluna "Operações" (aba RDA, coluna D). ' +
      'Use o modelo novo (RDA_MODELO_2CIA_LIMPO) e atualize o ID do modelo.');
  }
}

function obterOuCriarPlanilhaDiaria_(ssMestra, dataISO, companhia) {
  const partes = dataISO.split('-');
  const month = partes[0] + '-' + partes[1];
  const pastaMensalNome = partes[0] + '_' + partes[1];
  const comp = resolverCompanhia_(ssMestra, companhia);
  const compKey = normalizeText_(comp);
  const ehPadrao = compKey === normalizeText_(CONFIG_RDA.COMPANHIA_PADRAO);
  const nomeArquivo = 'RDA_' + slugCompanhia_(comp) + '_' + partes[0] + '_' + partes[1] + '_' + partes[2];
  const codigoBR = partes[2] + MESES_RDA[Number(partes[1]) - 1] + partes[0].slice(-2);

  const tz = ssMestra.getSpreadsheetTimeZone();
  const shControle = ssMestra.getSheetByName(CONFIG_RDA.ABAS.ARQUIVOS);
  const rowsControle = shControle.getLastRow() > 1 ? shControle.getRange(2, 1, shControle.getLastRow() - 1, 8).getValues() : [];

  for (let i = rowsControle.length - 1; i >= 0; i--) {
    const compLinha = String(rowsControle[i][7] || '').trim() || CONFIG_RDA.COMPANHIA_PADRAO;
    if (normalizeText_(compLinha) !== compKey) continue;
    if (normalizarDataISO_(rowsControle[i][0], tz) === dataISO && String(rowsControle[i][3] || '').trim() !== '') {
      const idExist = String(rowsControle[i][3]).trim();
      try {
        if (DriveApp.getFileById(idExist).isTrashed()) continue;
        const ssExist = SpreadsheetApp.openById(idExist);
        shControle.getRange(i + 2, 7).setValue(nowIso_());
        return { id: idExist, nome: rowsControle[i][2], url: rowsControle[i][4], spreadsheet: ssExist };
      } catch (_) {}
    }
  }

  const cfgMensal = obterConfigMensal_(ssMestra, month);
  const cfgComp = obterConfigCompanhia_(ssMestra, comp);
  let pastaMensal;
  if (cfgComp.folderId) {
    // Pasta própria da companhia: os arquivos ficam na subpasta do mês (AAAA_MM)
    let pastaComp;
    try {
      pastaComp = DriveApp.getFolderById(cfgComp.folderId);
    } catch (errPasta) {
      throw new Error('Não foi possível abrir a pasta do Drive da ' + comp + '. Confira o ID na aba "Planilhas".');
    }
    pastaMensal = obterOuCriarPasta_(pastaComp, pastaMensalNome);
  } else if (cfgMensal.folderId) {
    pastaMensal = DriveApp.getFolderById(cfgMensal.folderId);
  } else {
    const pastaRaiz = obterOuCriarPasta_(DriveApp.getRootFolder(), CONFIG_RDA.NOME_PASTA_RAIZ);
    pastaMensal = obterOuCriarPasta_(pastaRaiz, pastaMensalNome);
  }

  let fileDiario = null;
  let criouAgora = false;
  const arquivos = pastaMensal.getFilesByType(MimeType.GOOGLE_SHEETS);
  while (arquivos.hasNext()) {
    const f = arquivos.next();
    const nomeUpper = f.getName().toUpperCase();
    // A busca "solta" pelo código do dia (ex.: 02DEZ26) vale só para a companhia padrão (arquivos antigos)
    if (f.getName() === nomeArquivo || (ehPadrao && nomeUpper.indexOf('RDA') !== -1 && nomeUpper.indexOf(codigoBR) !== -1)) {
      fileDiario = f;
      break;
    }
  }

  if (!fileDiario) {
    const templateId = cfgComp.templateId || cfgMensal.templateId || CONFIG_RDA.ID_MODELO_DIARIO_PADRAO;
    if (!templateId) {
      throw new Error('Configure o ID da planilha modelo na aba "Planilhas diárias".');
    }
    validarModeloDiario_(templateId);
    const modeloFile = DriveApp.getFileById(templateId);
    fileDiario = modeloFile.makeCopy(nomeArquivo, pastaMensal);
    criouAgora = true;
  }

  const idNovo = fileDiario.getId();
  const urlNova = fileDiario.getUrl();
  const ssDiaria = SpreadsheetApp.openById(idNovo);

  if (criouAgora) {
    corrigirFormulasExternas_(ssDiaria);
    limparCamposEntrada_(ssDiaria);
    SpreadsheetApp.flush();
  }

  const abaRda = obterAba_(ssDiaria, 'RDA');
  if (abaRda) {
    const dataBR = partes[2] + '/' + partes[1] + '/' + partes[0];
    const b1Cell = abaRda.getRange('B1');
    const b1 = String(b1Cell.getValue() || '');
    if (!b1Cell.getFormula() && (!b1 || b1.toUpperCase().indexOf('DATA') !== -1)) {
      b1Cell.setValue('DATA: ' + dataBR);
    }
  }

  shControle.appendRow([dataISO, pastaMensalNome, fileDiario.getName(), idNovo, urlNova, nowIso_(), nowIso_(), comp]);
  return { id: idNovo, nome: fileDiario.getName(), url: urlNova, spreadsheet: ssDiaria };
}

/* ============================================================================
 * PERSISTÊNCIA NA PLANILHA MESTRA E UTILITÁRIOS
 * ========================================================================== */

function abrirPlanilhaMestra_() {
  if (CONFIG_RDA.ID_PLANILHA_MESTRA) {
    return SpreadsheetApp.openById(CONFIG_RDA.ID_PLANILHA_MESTRA);
  }
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) {
    throw new Error('Vincule o script à Planilha Mestra ou preencha ID_PLANILHA_MESTRA no Código.gs.');
  }
  return active;
}

function garantirEstrutura_(ss) {
  const cache = CacheService.getScriptCache();
  if (cache.get('rda_estrutura_ok_v38') === '1') return;

  const schemas = {};
  schemas[CONFIG_RDA.ABAS.USUARIOS] = ['id', 'name', 're', 'email', 'team', 'role', 'passwordHash', 'salt', 'active', 'mustChangePassword', 'resetCode', 'resetExpires', 'createdAt'];
  schemas[CONFIG_RDA.ABAS.CADASTROS_PENDENTES] = ['id', 'name', 're', 'email', 'code', 'expires', 'createdAt'];
  schemas[CONFIG_RDA.ABAS.SESSOES] = ['token', 'userId', 'expiresAt', 'createdAt'];
  schemas[CONFIG_RDA.ABAS.LANCAMENTOS] = ['id', 'version', 'date', 'month', 'team', 'shift', 'operation', 'responsavelNome', 'responsavelRe', 'driveStatus', 'driveUrl', 'driveError', 'deleted', 'createdAt', 'updatedAt', 'payloadJson'];
  schemas[CONFIG_RDA.ABAS.CONFIG_MENSAL] = ['month', 'folderId', 'templateId', 'updatedAt', 'monthlyTemplateId'];
  schemas[CONFIG_RDA.ABAS.COMPANHIAS] = ['nome', 'templateId', 'folderId', 'updatedAt'];
  schemas[CONFIG_RDA.ABAS.BD] = ['data', 'aba', 'campo', 'valor', 'responsavel', 'pelotao', 'contato', 'timestamp_envio', 'companhia', 'codigo', 'observacoes', 'planilha_diaria_id'];
  schemas[CONFIG_RDA.ABAS.ARQUIVOS] = ['data_servico', 'pasta_mensal', 'nome_planilha', 'spreadsheet_id', 'url_planilha', 'criado_em', 'ultimo_envio', 'companhia'];
  schemas[CONFIG_RDA.ABAS.ENVIOS] = ['codigo', 'timestamp_envio', 'data', 'aba', 'responsavel', 'pelotao', 'status', 'planilha_diaria_url'];
  schemas[CONFIG_RDA.ABAS.HISTORICO] = ['timestamp', 'codigo', 'data', 'aba', 'campo', 'valor_anterior', 'valor_novo', 'responsavel'];
  schemas[CONFIG_RDA.ABAS.ERROS] = ['timestamp', 'funcao', 'mensagem_erro', 'detalhes_payload'];

  Object.keys(schemas).forEach(function(nome) {
    let sh = ss.getSheetByName(nome);
    if (!sh) {
      sh = ss.insertSheet(nome);
      sh.getRange(1, 1, 1, schemas[nome].length).setValues([schemas[nome]]);
      sh.setFrozenRows(1);
    } else if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, schemas[nome].length).setValues([schemas[nome]]);
      sh.setFrozenRows(1);
    }
  });

  const formatosTexto = [
    [CONFIG_RDA.ABAS.LANCAMENTOS, 3, 2],
    [CONFIG_RDA.ABAS.CONFIG_MENSAL, 1, 1],
    [CONFIG_RDA.ABAS.ARQUIVOS, 1, 1],
    [CONFIG_RDA.ABAS.BD, 1, 1],
    [CONFIG_RDA.ABAS.ENVIOS, 3, 1],
    [CONFIG_RDA.ABAS.HISTORICO, 3, 1],
    [CONFIG_RDA.ABAS.USUARIOS, 11, 1],
    [CONFIG_RDA.ABAS.CADASTROS_PENDENTES, 5, 1],
    [CONFIG_RDA.ABAS.COMPANHIAS, 1, 3]
  ];
  formatosTexto.forEach(function(spec) {
    const sh = ss.getSheetByName(spec[0]);
    if (sh && sh.getMaxRows() >= 1 && sh.getMaxColumns() >= spec[1] + spec[2] - 1) {
      const checkRow = Math.min(2, sh.getMaxRows());
      if (sh.getRange(checkRow, spec[1]).getNumberFormat() !== '@') {
        sh.getRange(1, spec[1], sh.getMaxRows(), spec[2]).setNumberFormat('@');
      }
    }
  });

  garantirColunasExtras_(ss);
  garantirCompanhiasPadrao_(ss);
  cache.put('rda_estrutura_ok_v38', '1', 21600);
}

function lerTodosLancamentos_(ss) {
  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.LANCAMENTOS);
  if (!sh || sh.getLastRow() < 2) return [];
  const tz = ss.getSpreadsheetTimeZone();
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 16).getValues();
  return rows.map(function(r, idx) {
    let extra = {};
    try { extra = JSON.parse(r[15] || '{}'); } catch (_) {}
    const dtIso = normalizarDataISO_(r[2], tz);
    return {
      rowIndex: idx + 2,
      id: String(r[0] || '').trim(),
      version: Number(r[1] || 1),
      date: dtIso,
      month: dtIso ? dtIso.slice(0, 7) : normalizarMes_(r[3], tz),
      team: String(r[4] || '').trim(),
      shift: String(r[5] || '').trim(),
      operation: String(r[6] || '').trim(),
      responsavelNome: String(r[7] || '').trim(),
      responsavelRe: String(r[8] || '').trim(),
      driveStatus: String(r[9] || 'PENDENTE').trim(),
      driveUrl: String(r[10] || '').trim(),
      driveError: String(r[11] || '').trim(),
      deleted: r[12] === true || String(r[12]).toUpperCase() === 'TRUE',
      createdAt: String(r[13] || '').trim(),
      updatedAt: String(r[14] || '').trim(),
      startTime: extra.startTime || '',
      endTime: extra.endTime || '',
      location: extra.location || '',
      area: extra.area || '',
      osNumber: extra.osNumber || '',
      notes: extra.notes || '',
      bo: Array.isArray(extra.bo) ? extra.bo : [],
      routingVersion: extra.routingVersion || 0,
      values: extra.values || {},
      idEscala: extra.idEscala || '',
      pelotao: extra.pelotao || '',
      origem: extra.origem || '',
      company: extra.company || CONFIG_RDA.COMPANHIA_PADRAO
    };
  }).filter(function(x) { return x.id !== ''; });
}

function salvarLancamentoRegistro_(ss, item, rowIndex) {
  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.LANCAMENTOS);
  const extraJson = JSON.stringify({
    startTime: item.startTime,
    endTime: item.endTime,
    location: item.location,
    area: item.area,
    osNumber: item.osNumber,
    notes: item.notes,
    bo: item.bo,
    routingVersion: item.routingVersion,
    values: item.values,
    idEscala: item.idEscala || '',
    pelotao: item.pelotao || '',
    origem: item.origem || '',
    company: item.company || CONFIG_RDA.COMPANHIA_PADRAO
  });
  const rowValues = [
    item.id, item.version, item.date, item.month, item.team, item.shift, item.operation,
    item.responsavelNome, item.responsavelRe, item.driveStatus, item.driveUrl, item.driveError,
    Boolean(item.deleted), item.createdAt, item.updatedAt, extraJson
  ];
  if (rowIndex && rowIndex >= 2) {
    sh.getRange(rowIndex, 1, 1, 16).setValues([rowValues]);
  } else {
    sh.appendRow(rowValues);
  }
}

function removerLinhasPorCodigo_(sh, colIndex1Based, codigo) {
  if (!sh || !codigo || sh.getLastRow() < 2) return;
  const lastRow = sh.getLastRow();
  const lastCol = sh.getLastColumn();
  if (lastCol < colIndex1Based) return;
  const alvo = String(codigo).trim();
  const data = sh.getRange(2, 1, lastRow - 1, lastCol).getValues();

  const filtrados = data.filter(function(r) {
    const naoVazio = r.some(function(c) { return c !== '' && c !== null; });
    return naoVazio && String(r[colIndex1Based - 1] || '').trim() !== alvo;
  });

  if (filtrados.length === data.length) return;

  sh.getRange(2, 1, lastRow - 1, lastCol).clearContent();
  if (filtrados.length > 0) {
    sh.getRange(2, 1, filtrados.length, lastCol).setValues(filtrados);
  }
}

function rotuloIndicador_(id) {
  if (ROTULOS_EXTRA[id]) return ROTULOS_EXTRA[id];
  const m = MAPA_RDA['RDA'][id];
  if (m && m.label) return String(m.label).replace(/\s+/g, ' ').trim();
  return id;
}

function idDaUrlPlanilha_(url) {
  const m = String(url || '').match(/\/d\/([a-zA-Z0-9_-]+)/);
  return m ? m[1] : '';
}

function extrairIdDrive_(valor) {
  const s = String(valor || '').trim();
  if (!s) return '';
  const mDoc = s.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (mDoc) return mDoc[1];
  const mFolder = s.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (mFolder) return mFolder[1];
  const mQuery = s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (mQuery) return mQuery[1];
  return s;
}

function espelharBancoDadosMestra_(ss, launch) {
  const shBD = ss.getSheetByName(CONFIG_RDA.ABAS.BD);
  const shEnvios = ss.getSheetByName(CONFIG_RDA.ABAS.ENVIOS);

  removerLinhasPorCodigo_(shBD, 10, launch.id);
  removerLinhasPorCodigo_(shEnvios, 1, launch.id);

  if (launch.deleted) return;

  const planilhaId = idDaUrlPlanilha_(launch.driveUrl);
  const linhas = [];

  Object.keys(launch.values || {}).forEach(function(k) {
    const val = Number(launch.values[k]);
    if (!val) return;
    linhas.push([
      launch.date, launch.operation, rotuloIndicador_(k), val,
      launch.responsavelNome, launch.team, launch.responsavelRe,
      launch.updatedAt, launch.company || CONFIG_RDA.COMPANHIA_PADRAO, launch.id, launch.notes, planilhaId
    ]);
  });

  if (linhas.length > 0 && shBD) {
    shBD.getRange(shBD.getLastRow() + 1, 1, linhas.length, 12).setValues(linhas);
  }
  if (shEnvios) {
    shEnvios.appendRow([
      launch.id, launch.updatedAt, launch.date, launch.operation,
      launch.responsavelNome, launch.team, launch.driveStatus, launch.driveUrl
    ]);
  }
}

function repararBancoDadosMestra() {
  const ss = abrirPlanilhaMestra_();
  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.BD);
  if (!sh || sh.getLastRow() < 2) return;

  const n = sh.getLastRow() - 1;
  const rows = sh.getRange(2, 1, n, 12).getValues();
  const porId = {};
  lerTodosLancamentos_(ss).forEach(function(l) { porId[l.id] = l; });

  const campos = [];
  const planilhas = [];
  rows.forEach(function(r) {
    const campo = String(r[2] || '').trim();
    const ehCodigo = /^(r\d+(kg|un)?|op_[a-z_]+)$/.test(campo);
    campos.push([ehCodigo ? rotuloIndicador_(campo) : r[2]]);

    let pid = String(r[11] || '').trim();
    if (!pid) {
      const l = porId[String(r[9] || '').trim()];
      pid = l ? idDaUrlPlanilha_(l.driveUrl) : '';
    }
    planilhas.push([pid]);
  });

  sh.getRange(2, 3, n, 1).setValues(campos);
  sh.getRange(2, 12, n, 1).setValues(planilhas);
}

function obterConfigMensal_(ss, month) {
  const props = PropertiesService.getScriptProperties();
  const fallbackFolder = props.getProperty('PASTA_' + month.replace('-', '_')) || '';
  const sh = ss.getSheetByName(CONFIG_RDA.ABAS.CONFIG_MENSAL);
  const tz = ss.getSpreadsheetTimeZone();
  if (sh && sh.getLastRow() > 1) {
    const nCols = Math.min(5, Math.max(3, sh.getLastColumn()));
    const rows = sh.getRange(2, 1, sh.getLastRow() - 1, nCols).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (normalizarMes_(rows[i][0], tz) === month) {
        return {
          folderId: extrairIdDrive_(rows[i][1]) || fallbackFolder,
          templateId: extrairIdDrive_(rows[i][2]) || CONFIG_RDA.ID_MODELO_DIARIO_PADRAO,
          monthlyTemplateId: extrairIdDrive_(rows[i][4] || '')
        };
      }
    }
  }
  return { folderId: fallbackFolder, templateId: CONFIG_RDA.ID_MODELO_DIARIO_PADRAO, monthlyTemplateId: '' };
}

function obterOuCriarPasta_(pai, nome) {
  const targetNorm = normalizeText_(nome);
  const it = pai.getFolders();
  while (it.hasNext()) {
    const f = it.next();
    if (normalizeText_(f.getName()) === targetNorm) {
      return f;
    }
  }
  return pai.createFolder(nome);
}

function obterAba_(book, nome) {
  const direta = book.getSheetByName(nome);
  if (direta) return direta;
  const alvo = normalizeText_(nome);
  const alvoCompacto = alvo.replace(/\s*-\s*/g, '-');
  const abas = book.getSheets();
  for (let i = 0; i < abas.length; i++) {
    const n = normalizeText_(abas[i].getName());
    const nCompacto = n.replace(/\s*-\s*/g, '-');
    if (n === alvo || n === alvo + 's' || n + 's' === alvo || nCompacto === alvoCompacto) return abas[i];
  }
  return null;
}

function resolverNomeAba_(aba) {
  const upper = String(aba || 'RDA').trim().toUpperCase();
  return CONFIG_RDA.ALIASES_ABAS[upper] || String(aba || 'RDA').trim();
}

function filtrarValores_(values, allowedIds) {
  const out = {};
  Object.keys(values || {}).forEach(function(k) {
    if (allowedIds.indexOf(k) !== -1) out[k] = values[k];
  });
  return out;
}

function normalizarDataISO_(v, tz) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (isNaN(v.getTime())) return '';
    return Utilities.formatDate(v, tz || CONFIG_RDA.TIMEZONE, 'yyyy-MM-dd');
  }
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) {
    const p = s.split('/');
    return p[2] + '-' + p[1] + '-' + p[0];
  }
  return s;
}

function normalizarMes_(v, tz) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (isNaN(v.getTime())) return '';
    return Utilities.formatDate(v, tz || CONFIG_RDA.TIMEZONE, 'yyyy-MM');
  }
  const s = String(v).trim();
  if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
  return s;
}

function validarDataRealISO_(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const p = iso.split('-').map(Number);
  const d = new Date(p[0], p[1] - 1, p[2]);
  return d.getFullYear() === p[0] && (d.getMonth() + 1) === p[1] && d.getDate() === p[2];
}

function parseTimestampMs_(v) {
  if (!v) return NaN;
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return v.getTime();
  }
  return new Date(String(v)).getTime();
}

function normalizeText_(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[°º]/g, 'o')
    .replace(/ª/g, 'a')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function nowIso_() {
  return new Date().toISOString();
}

function registrarErro_(fn, err, payload) {
  try {
    const ss = abrirPlanilhaMestra_();
    const sh = ss.getSheetByName(CONFIG_RDA.ABAS.ERROS);
    if (sh) {
      sh.appendRow([
        Utilities.formatDate(new Date(), CONFIG_RDA.TIMEZONE, 'yyyy-MM-dd HH:mm:ss'),
        fn,
        err && err.message ? err.message : String(err),
        String(payload || '').slice(0, 500)
      ]);
    }
  } catch (_) {}
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
