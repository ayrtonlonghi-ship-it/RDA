// Schema oficial do 1º BPTran (todas as companhias) sincronizado com a planilha diária
// OBRIGATORIEDADE: NENHUM indicador numérico é obrigatório no RDA (decisão da unidade).
// Campo vazio é tratado como zero — preencha apenas o que tiver resultado.
window.RDA_SCHEMA = (() => {
  const EQUIPES = [
    "ADM", "Sv Dia",
    "1º Pelotão", "1º Intermediário", "2º Pelotão", "2º Intermediário",
    "3º Pelotão", "4º Pelotão",
    "5x2 Matutino", "5x2 Vespertino"
  ];
  const POSTOS_PM = ["Cel PM", "Ten Cel PM", "Maj PM", "Cap PM", "1º Ten PM", "2º Ten PM",
    "Subten PM", "1º Sgt PM", "2º Sgt PM", "3º Sgt PM", "Cb PM", "Sd PM"];

  // Companhias do batalhão
  const COMPANHIAS = ["1ª Cia", "2ª Cia", "3ª Cia", "4ª Cia", "PTT", "EM"];

  // Equipes por companhia: TODAS as companhias usam a lista completa (v3.9).
  // Para dar uma lista diferente a uma companhia, troque o valor dela aqui.
  const EQUIPES_POR_COMPANHIA = {
    "1ª Cia": EQUIPES,
    "2ª Cia": EQUIPES,
    "3ª Cia": EQUIPES,
    "4ª Cia": EQUIPES,
    "PTT": EQUIPES,
    "EM": EQUIPES
  };
  function equipesDaCompanhia(companhia) {
    return EQUIPES_POR_COMPANHIA[companhia] || EQUIPES;
  }

  function normalizarTelefone(value) {
    if (typeof value !== "string" || value.length > 36) return null;
    const text = value.trim();
    if (!text) return "";
    if (!/^\+?[\d() .-]+$/.test(text)) return null;
    const digits = text.replace(/\D/g,"");
    const hasCountryCode = /^55\d{10,11}$/.test(digits);
    if (text.startsWith("+") && !hasCountryCode) return null;
    const local = hasCountryCode ? digits.slice(2) : digits;
    return /^[1-9]\d(?:[2-9]\d{7}|9\d{8})$/.test(local) ? "55"+local : null;
  }

  const TURNOS = ["Matutino", "Vespertino", "Noturno"];

  const ATIVIDADE_CORES = {
    "RDA": "#111827",
    "DEJEM": "#9ca3af",
    "FIM DA LINHA": "#d97706",
    "MECS": "#9333ea",
    "ODS": "#2563eb",
    "CAVALO DE AÇO": "#a3b859",
    "CAMINHÃO": "#16a34a",
    "PRÓ-CARGA (VUC)": "#b94a48",
    "PP - PRODUTOS PERIGOSOS": "#f59e0b",
    "Event. Esportivos-Futebol, etc": "#0891b2",
    "Show": "#dc2626",
    "Manifestações": "#eab308",
    "OS - Ordens de Serviço": "#d98982",
    "DELEGADA": "#7c2d12",
    "OPERAÇÃO DIVERSA": "#1e3a8a"
  };

  const TOTAIS = {
    r25: ["r21", "r22", "r23", "r24"],
    r36: ["r30", "r31", "r32", "r33", "r34", "r35"],
    r46: ["r38", "r39", "r40", "r41", "r42", "r43", "r44", "r45"],
    r55: ["r51", "r52", "r53", "r54"],
    r87: ["r82", "r84", "r86"]
  };

  const DEJEM_DELEGADA_RDA_ALLOWED = new Set([
    "r9", "r15", "r16",
    "r30", "r31", "r32", "r33", "r34", "r35",
    "r38", "r39", "r40", "r41", "r42", "r43", "r44", "r45",
    "r48", "r49", "r51", "r52", "r53", "r54",
    "r61", "r62", "r63", "r64", "r65",
    "r89", "r90", "r91",
    "r93", "r94", "r95", "r96", "r97", "r98", "r99", "r100", "r101", "r102", "r103", "r104",
    "r106", "r107", "r108", "r109", "r110", "r111", "r112", "r113", "r114kg", "r114un", "r115", "r116"
  ]);

  const M = {
    op_quantidade: { id: "op_quantidade", label: "Quantidade de Operação", type: "number" },
    op_presos_alcoolemia: { id: "op_presos_alcoolemia", label: "Quantidade de pessoas presas em flagrante (Alcoolemia)", type: "number" },
    r7: { id: "r7", label: "Bloqueio", sheetLabel: "Total de Bloqueios", type: "number", lockedInRda: true },
    r8: { id: "r8", label: "Quantidade de ocorrências atendidas", type: "number" },
    r9: { id: "r9", label: "Quantidade de pontos de estacionamentos (Visibilidade)", type: "number" },
    r10: { id: "r10", label: "APOIO AO CPC", type: "number" },
    r11: { id: "r11", label: "APOIO AO CPM", type: "number" },
    r12: { id: "r12", label: "APOIO AO CPI", type: "number" },
    r13: { id: "r13", label: "APOIO AO CPRv", type: "number" },
    r15: { id: "r15", label: "Efetivo Empregado (incluindo todos eventos da Cia.)", type: "number" },
    r16: { id: "r16", label: "Viaturas (04 Rodas) Empregadas (inclusive Guinchos e BCM)", type: "number" },
    r17: { id: "r17", label: "Viaturas (02 Rodas) Empregadas", type: "number" },
    r19: { id: "r19", label: "Atendimentos sociais (Parto, mau súbito, condução P.S)", type: "number" },
    r20: { id: "r20", label: "Total de Sinistro Sem Vítima (L09)", type: "number" },
    r21: { id: "r21", label: "Total de Sinistro Com Atropelamento (L07)", type: "number" },
    r22: { id: "r22", label: "Total de Sinistro Com Vítima (L08)", type: "number" },
    r23: { id: "r23", label: "Total de Sinistro Envolvendo Motocicleta (L12) (não incluir atropelamento)", type: "number" },
    r24: { id: "r24", label: "Total de Sinistro de Queda de Pessoa (M15)", type: "number" },
    r25: { id: "r25", label: "Total de Sinistros de trânsito com vítima (exceto fatal)", type: "number", autoTotal: true },
    r26: { id: "r26", label: "Quantidade de Vítimas (exceto fatal)", type: "number" },
    r27: { id: "r27", label: "Total de Sinistro de trânsito com vítima Fatal", type: "number" },
    r28: { id: "r28", label: "Quantidade de Vítima Fatal", type: "number" },
    r30: { id: "r30", label: "Motocicleta Removida", type: "number" },
    r31: { id: "r31", label: "Automóvel Removido (Caminhonete, caminhoneta e utilitários)", type: "number" },
    r32: { id: "r32", label: "Caminhão Removido", type: "number" },
    r33: { id: "r33", label: "Ônibus Removido", type: "number" },
    r34: { id: "r34", label: "Ciclomotor Removido", type: "number" },
    r35: { id: "r35", label: "Outros Veículos Removidos", type: "number" },
    r36: { id: "r36", label: "Total de Veículos removidos", type: "number", autoTotal: true },
    r38: { id: "r38", label: "Motocicleta fiscalizada", type: "number" },
    r39: { id: "r39", label: "Automóvel fiscalizado (Caminhonete, caminhoneta e utilitários)", type: "number" },
    r40: { id: "r40", label: "Caminhão fiscalizado", type: "number" },
    r41: { id: "r41", label: "Ônibus fiscalizado", type: "number" },
    r42: { id: "r42", label: "Ciclomotor fiscalizado", type: "number" },
    r43: { id: "r43", label: "Autopropelido fiscalizado", type: "number" },
    r44: { id: "r44", label: "Bicicleta Elétrica fiscalizada", type: "number" },
    r45: { id: "r45", label: "Outros veículos fiscalizados", type: "number" },
    r46: { id: "r46", label: "Total de veículos fiscalizados", type: "number", autoTotal: true },
    r48: { id: "r48", label: "Condutores Fiscalizados", type: "number" },
    r49: { id: "r49", label: "Condutores Autuados", type: "number" },
    r51: { id: "r51", label: "Auto de Infração Confeccionado DETRAN (ESTADO)", type: "number" },
    r52: { id: "r52", label: "Auto de Infração DSV Confeccionados (MUNICÍPIO)", type: "number" },
    r53: { id: "r53", label: "Auto de Infração e Imposição de Penalidade - Produtos Perigosos (AIIPPP)", type: "number" },
    r54: { id: "r54", label: "Outras Autuações", type: "number" },
    r55: { id: "r55", label: "Total de Autos de Infração confeccionados", type: "number", autoTotal: true },
    r57: { id: "r57", label: "Teste de qualidade do ARLA 32 (análise da ureia)", type: "number" },
    r58: { id: "r58", label: "Adulteração do ARLA 32 - infração de trânsito", type: "number" },
    r59: { id: "r59", label: "Modificação do sistema do ARLA 32 (chip, fusível, etc)", type: "number" },
    r61: { id: "r61", label: "Quantidade de Pessoas Abordadas", type: "number" },
    r62: { id: "r62", label: "Quantidade de condutores submetidos ao teste do etilômetro", type: "number" },
    r63: { id: "r63", label: "Quantidade de condutores que se recusaram ao teste do etilômetro (art.165-A do CTB)", type: "number" },
    r64: { id: "r64", label: "Quantidade de condutores dirigindo sob a influência de álcool ou outra substância psicoativa (art. 165 do CTB)", type: "number" },
    r65: { id: "r65", label: "Quantidade de condutores embriagados autuados em flagrante (art. 306 do CTB)", type: "number" },
    r66: { id: "r66", label: "Quantidade de condutores alcoolizados envolvidos em Sinistro de trânsito sem vítima", type: "number" },
    r67: { id: "r67", label: "Quantidade de condutores alcoolizados envolvidos em Sinistro de trânsito com vítimas (exceto fatais)", type: "number" },
    r68: { id: "r68", label: "Quantidade de condutores alcoolizados envolvidos em Sinistro de trânsito com vítimas fatais", type: "number" },
    r70: { id: "r70", label: "Quantidade de ODS-E", type: "number" },
    r71: { id: "r71", label: "Quantidade de Pessoas conscientizadas na ODS-E", type: "number" },
    r72: { id: "r72", label: "Quantidade de Palestras à Idosos", type: "number" },
    r73: { id: "r73", label: "Quantidade de Idosos conscientizados", type: "number" },
    r74: { id: "r74", label: "Quantidade de Palestras à Motoristas de ônibus", type: "number" },
    r75: { id: "r75", label: "Quantidade de Motoristas de ônibus conscientizados", type: "number" },
    r76: { id: "r76", label: "Quantidade de campanhas com motociclistas", type: "number" },
    r77: { id: "r77", label: "Quantidade de motociclistas conscientizados", type: "number" },
    r78: { id: "r78", label: "Quantidade de Operação Travessia Segura (escolar)", type: "number" },
    r79: { id: "r79", label: "Quantidade de Operação de Conscientização de Pedestres", type: "number" },
    r81: { id: "r81", label: "Quantidade Show/ similares", type: "number" },
    r82: { id: "r82", label: "Total de Público (Show/similares)", type: "number" },
    r83: { id: "r83", label: "Quantidade Futebol", type: "number" },
    r84: { id: "r84", label: "Total de Público Futebol", type: "number" },
    r85: { id: "r85", label: "Quantidade de Manifestações", type: "number" },
    r86: { id: "r86", label: "Total de Manifestantes", type: "number" },
    r87: { id: "r87", label: "Total de Público (Show/Futebol e similares)", type: "number", autoTotal: true },
    r89: { id: "r89", label: "Nº de pessoas presas em flagrante (somente à disposição da justiça / incl. Alcoolemia)", type: "number" },
    r90: { id: "r90", label: "Nº de menor sindicado", type: "number" },
    r91: { id: "r91", label: "Nº de procurados da justiça recapturados", type: "number" },
    r93: { id: "r93", label: "Furto", type: "number" },
    r94: { id: "r94", label: "Roubo", type: "number" },
    r95: { id: "r95", label: "Receptação", type: "number" },
    r96: { id: "r96", label: "Porte de Drogas", type: "number" },
    r97: { id: "r97", label: "Tráfico de Entorpecentes", type: "number" },
    r98: { id: "r98", label: "Adulteração de Sinais", type: "number" },
    r99: { id: "r99", label: "Apropriação Indébita", type: "number" },
    r100: { id: "r100", label: "Estelionato", type: "number" },
    r101: { id: "r101", label: "Descaminho", type: "number" },
    r102: { id: "r102", label: "Contrabando", type: "number" },
    r103: { id: "r103", label: "Crime ambiental", type: "number" },
    r104: { id: "r104", label: "Outros (crimes)", type: "number" },
    r106: { id: "r106", label: "Quantidade de equipamentos eletrônicos apreendidos", type: "number" },
    r107: { id: "r107", label: "Quantidade de medicamentos apreendidos/similares", type: "number" },
    r108: { id: "r108", label: "Quantidade de cigarros", type: "number" },
    r109: { id: "r109", label: "Quantidade de armas de fogo apreendidas", type: "number" },
    r110: { id: "r110", label: "Quantidade de veículos recuperados (furto, roubo, receptação, etc.)", type: "number" },
    r111: { id: "r111", label: "Quantidade de cocaína apreendida (em Kg)", type: "number", step: "0.001" },
    r112: { id: "r112", label: "Quantidade de crack apreendido (em Kg)", type: "number", step: "0.001" },
    r113: { id: "r113", label: "Quantidade de maconha apreendida (em Kg)", type: "number", step: "0.001" },
    r114kg: { id: "r114kg", label: "Quantidade de outros entorpecentes (em Kg)", type: "number", step: "0.001" },
    r114un: { id: "r114un", label: "Quantidade de outros entorpecentes (em UN)", type: "number", step: "1" },
    r115: { id: "r115", label: "Animais apreendidos", type: "number" },
    r116: { id: "r116", label: "Nº de BOPC´s Confeccionados (criminal e acidente de trânsito)", type: "number" }
  };

  function pick(ids) { return ids.map(id => M[id]).filter(Boolean); }

  const STD_OP_SECTIONS = (includeQty, includeAiippp, extraIds) => {
    const prod = includeQty ? ["op_quantidade", "r61"] : ["r61"];
    const auts = includeAiippp
      ? ["r48", "r49", "r51", "r52", "r53", "r54", "r55"]
      : ["r48", "r49", "r51", "r52", "r54", "r55"];
    return [
      { title: "Abordagem e Condutores", fields: pick([...prod, ...auts]) },
      { title: "Etilômetro e Alcoolemia", fields: pick(["r62", "r63", "r64", "r65", ...(extraIds || [])]) },
      { title: "Fiscalização de Veículos", fields: pick(["r38", "r39", "r40", "r41", "r42", "r43", "r44", "r45", "r46"]) },
      { title: "Remoção de Veículos", fields: pick(["r30", "r31", "r32", "r33", "r34", "r35", "r36"]) }
    ];
  };

  const ATIVIDADES = {
    "RDA": { name: "RDA", color: ATIVIDADE_CORES["RDA"], isOperation: false, supportsBo: true, sections: [
      { title: "Produtividade", fields: pick(["r7", "r8", "r9", "r10", "r11", "r12", "r13"]) },
      { title: "Mapa Força", fields: pick(["r15", "r16", "r17"]) },
      { title: "Ocorrências atendidas", fields: pick(["r19", "r20", "r21", "r22", "r23", "r24", "r25", "r26", "r27", "r28"]) },
      { title: "Remoção de veículos", fields: pick(["r30", "r31", "r32", "r33", "r34", "r35", "r36"]) },
      { title: "Fiscalização de Veículos", fields: pick(["r38", "r39", "r40", "r41", "r42", "r43", "r44", "r45", "r46"]) },
      { title: "Condutores", fields: pick(["r48", "r49"]) },
      { title: "Autuações de Trânsito", fields: pick(["r51", "r52", "r53", "r54", "r55"]) },
      { title: "Arla 32", fields: pick(["r57", "r58", "r59"]) },
      { title: "Fiscalização de condutores", fields: pick(["r61", "r62", "r63", "r64", "r65", "r66", "r67", "r68"]) },
      { title: "Campanhas Educativas", fields: pick(["r70", "r71", "r72", "r73", "r74", "r75", "r76", "r77", "r78", "r79"]) },
      { title: "Eventos", fields: pick(["r81", "r82", "r83", "r84", "r85", "r86", "r87"]) },
      { title: "Ocorrências criminais", fields: pick(["r89", "r90", "r91"]) },
      { title: "Crimes", fields: pick(["r93", "r94", "r95", "r96", "r97", "r98", "r99", "r100", "r101", "r102", "r103", "r104"]) },
      { title: "Itens apreendidos", fields: pick(["r106", "r107", "r108", "r109", "r110", "r111", "r112", "r113", "r114kg", "r114un", "r115", "r116"]) }
    ]},
    "DEJEM": { name: "DEJEM", color: ATIVIDADE_CORES["DEJEM"], isOperation: true, requiresShift3: true, sections: [...STD_OP_SECTIONS(false, false), { title: "Produtividade", fields: pick(["r9"]) }] },
    "FIM DA LINHA": { name: "FIM DA LINHA", color: ATIVIDADE_CORES["FIM DA LINHA"], isOperation: true, hasGuincho: true, sections: [
      { title: "Operação e Ocorrências", fields: pick(["op_quantidade", "r8", "r61", "r48", "r49", "r51", "r52", "r54", "r55"]) },
      { title: "Etilômetro e Ônibus", fields: pick(["r62", "r63", "r64", "r65", "r41", "r33"]) },
      { title: "Ocorrências Criminais e Apreensões", fields: pick(["r91", "r89", "r106", "r107", "r108", "r109", "r111", "r112", "r113", "r114kg", "r114un"]) },
      { title: "Crimes", fields: pick(["r93", "r94", "r95", "r96", "r97", "r98", "r99", "r100", "r101", "r102", "r103", "r104"]) }
    ]},
    "MECS": { name: "MECS", color: ATIVIDADE_CORES["MECS"], isOperation: true, hasGuincho: true, sections: STD_OP_SECTIONS(true, false) },
    "ODS": { name: "ODS", color: ATIVIDADE_CORES["ODS"], isOperation: true, hasGuincho: true, sections: STD_OP_SECTIONS(true, false, ["op_presos_alcoolemia"]) },
    "CAVALO DE AÇO": { name: "CAVALO DE AÇO", color: ATIVIDADE_CORES["CAVALO DE AÇO"], isOperation: true, hasGuincho: true, sections: STD_OP_SECTIONS(true, false) },
    "CAMINHÃO": { name: "CAMINHÃO", color: ATIVIDADE_CORES["CAMINHÃO"], isOperation: true, hasGuincho: true, sections: [...STD_OP_SECTIONS(true, true), { title: "Arla 32", fields: pick(["r57", "r58", "r59"]) }] },
    "PRÓ-CARGA (VUC)": { name: "PRÓ-CARGA (VUC)", color: ATIVIDADE_CORES["PRÓ-CARGA (VUC)"], isOperation: true, hasGuincho: true, sections: STD_OP_SECTIONS(true, false) },
    "PP - PRODUTOS PERIGOSOS": { name: "PP - PRODUTOS PERIGOSOS", color: ATIVIDADE_CORES["PP - PRODUTOS PERIGOSOS"], isOperation: true, hasGuincho: true, sections: STD_OP_SECTIONS(true, true) },
    "Event. Esportivos-Futebol, etc": { name: "Event. Esportivos-Futebol, etc", color: ATIVIDADE_CORES["Event. Esportivos-Futebol, etc"], isOperation: true, sections: STD_OP_SECTIONS(false, false) },
    "Show": { name: "Show", color: ATIVIDADE_CORES["Show"], isOperation: true, sections: STD_OP_SECTIONS(false, false) },
    "Manifestações": { name: "Manifestações", color: ATIVIDADE_CORES["Manifestações"], isOperation: true, sections: STD_OP_SECTIONS(false, false) },
    "OS - Ordens de Serviço": { name: "OS - Ordens de Serviço", color: ATIVIDADE_CORES["OS - Ordens de Serviço"], isOperation: true, hasOsNumber: true, sections: STD_OP_SECTIONS(false, false) },
    "DELEGADA": { name: "DELEGADA", color: ATIVIDADE_CORES["DELEGADA"], isOperation: true, requiresShift3: true, sections: [...STD_OP_SECTIONS(false, false), { title: "Produtividade", fields: pick(["r9"]) }] },
    "OPERAÇÃO DIVERSA": { name: "OPERAÇÃO DIVERSA", color: ATIVIDADE_CORES["OPERAÇÃO DIVERSA"], isOperation: true, sections: STD_OP_SECTIONS(false, false) }
  };

  // BO / BOPM em TODAS as atividades (v3.9): os registros vão para o quadro
  // "Cód da natureza do BO e BOPM" da aba RDA da planilha da companhia.
  Object.values(ATIVIDADES).forEach(a => { a.supportsBo = true; });

  function avisosLancamento({startTime,endTime,bo}) {
    const avisos = [];
    if (Boolean(startTime) !== Boolean(endTime)) avisos.push("Confira o horário. Só um dos dois campos foi preenchido.");
    if (startTime && startTime === endTime) avisos.push("Confira o horário. Início e fim são iguais.");
    if (Array.isArray(bo) && bo.some(registro => registro && !String(registro.nature || "").trim() &&
        [registro.vehicle,registro.ticket,registro.station,registro.bopc].some(valor => String(valor || "").trim()))) {
      avisos.push("Confira o BO/BOPM. Há ocorrência sem natureza informada.");
    }
    return avisos;
  }

  function numeroOS(value) {
    const text = String(value ?? "").trim().replace(/\s*\/\s*/g,"/");
    if (/^\d{7}$/.test(text)) return text.slice(0,3)+"/"+text.slice(3,5)+"/"+text.slice(5);
    return /^\d{3}\/\d{2}\/\d{2}$/.test(text) ? text : "";
  }

  function numeroOSAnterior(value) {
    const exact = numeroOS(value);
    if (exact) return exact;
    const text = String(value ?? "").replace(/\s*\/\s*/g,"/");
    const matches = text.match(/(?<![\d/])\d{3}\/\d{2}\/\d{2}(?![\d/])/g);
    return matches?.length === 1 ? matches[0] : "";
  }

  function indicadoresEditaveis(operation, team) {
    const fields = (ATIVIDADES[operation] || ATIVIDADES.RDA).sections.flatMap(section => section.fields);
    const routed = operation === "RDA" && /^(DEJEM|DELEGADA)\b/i.test(team);
    return new Set(fields.filter(field => !field.lockedInRda && !field.autoTotal &&
      (!routed || DEJEM_DELEGADA_RDA_ALLOWED.has(field.id))).map(field => field.id));
  }

  return {
    EQUIPES, POSTOS_PM, TURNOS, ATIVIDADE_CORES, TOTAIS, COMPANHIAS, EQUIPES_POR_COMPANHIA, equipesDaCompanhia,
    DEJEM_DELEGADA_RDA_ALLOWED, METRICS: M, ATIVIDADES,
    ACTIVITY_ORDER: Object.keys(ATIVIDADES), avisosLancamento, normalizarTelefone, indicadoresEditaveis, numeroOS, numeroOSAnterior
  };
})();
