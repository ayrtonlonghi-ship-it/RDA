"use strict";
window.createOrdersView = function createOrdersView({
  $,esc,num,formatDateBr,formatInt,whatsappContact,collectPages,downloadWorkbook,toast,editLaunch,refresh,canRead
}) {
  const schema = window.RDA_SCHEMA;
  const sections = schema.ATIVIDADES["OS - Ordens de Serviço"].sections;
  const indicators = sections.flatMap(section => section.fields);
  const main = ["r61","r48","r46","r55","r36"];
  const headings = ["Pessoas abordadas","Condutores fiscalizados","Veículos fiscalizados","Autuações","Veículos removidos"];
  const tabs = [...$("osTabs").children];
  let month = "";
  let records = [];
  let selected = "";
  let mode = 0;
  let groups = new Map();

  function resetDates() {
    const [year,number] = month.split("-").map(Number);
    $("osStart").value = month+"-01";
    $("osEnd").value = month+"-"+new Date(year,number,0).getDate();
  }

  function clearResults(message) {
    groups.clear();
    records = [];
    $("osSummary").textContent = message;
    $("osCount").textContent = "";
    $("osRows").replaceChildren();
    $("osDetails").classList.add("hidden");
    $("osTitle").textContent = $("osDates").textContent = "";
  }

  function clear() {
    month = selected = "";
    mode = 0;
    $("osCompany").value = "ALL";
    $("osSearch").value = "";
    clearResults("");
  }

  function orderNumber(value) {
    return schema.numeroOSAnterior(value) || String(value || "").trim().toUpperCase().replace(/\s*\/\s*/g,"/").replace(/\s+/g," ");
  }

  async function load(newMonth,current) {
    if (month !== newMonth) {
      month = newMonth;
      resetDates();
    }
    const start = $("osStart").value;
    const end = $("osEnd").value;
    if (!start || !end || start > end) return clearResults("Confira as datas de início e fim.");
    clearResults("Carregando ordens de serviço…");
    try {
      const result = await collectPages("listServiceOrders",{start,end},current);
      if (!current() || !canRead()) return;
      records = result.items;
      render();
    } catch (error) {
      if (current()) clearResults(error.message);
    }
  }

  function groupBy(items,key) {
    const result = new Map();
    for (const item of items) {
      const keyValue = key(item);
      if (!result.has(keyValue)) result.set(keyValue,[]);
      result.get(keyValue).push(item);
    }
    return result;
  }

  function value(item,id) {
    const parts = schema.TOTAIS[id] || [id];
    return parts.reduce((sum,key) => sum+num(item.values?.[key]),0);
  }

  function totals(items) {
    return Object.fromEntries(indicators.map(({id}) =>
      [id,items.reduce((sum,item) => sum+value(item,id),0)]));
  }

  function measures(items) {
    return main.map(id => items.reduce((sum,item) => sum+value(item,id),0));
  }

  function breakdown(items,key) {
    return [...groupBy(items,item => item[key])].sort(([a],[b]) => a.localeCompare(b,"pt-BR"))
      .map(([name,rows]) => [key === "date" ? formatDateBr(name) : name,rows.length,...measures(rows)]);
  }

  function table(headers,body,footer="") {
    return '<table class="data-table"><thead><tr>'+headers.map(label => "<th>"+esc(label)+"</th>").join("")+
      "</tr></thead><tbody>"+body+"</tbody>"+(footer ? "<tfoot>"+footer+"</tfoot>" : "")+"</table>";
  }

  function cells(values) {
    return values.map(v => "<td>"+(typeof v === "number" ? formatInt(v) : esc(v))+"</td>").join("");
  }

  const orderLabel = key => schema.numeroOS(key) ? "OS "+key : "Conferir · "+(key || "Sem número de OS");
  const countLabel = n => n+(n === 1 ? " lançamento" : " lançamentos");

  function render() {
    if (!canRead()) return;
    const company = $("osCompany").value;
    const search = orderNumber($("osSearch").value);
    const items = records.filter(item => (company === "ALL" || item.company === company) &&
      orderNumber(item.osNumber).includes(search));
    groups = groupBy(items,item => orderNumber(item.osNumber));
    $("osCount").textContent = groups.size+" OS · "+countLabel(items.length);
    $("osDetails").classList.toggle("hidden",!items.length);
    if (!items.length) {
      $("osSummary").textContent = "Nenhuma ordem de serviço encontrada para os filtros selecionados.";
      $("osRows").replaceChildren();
      return;
    }
    if (!groups.has(selected)) selected = groups.keys().next().value;
    const rows = [...groups].map(([key,entries]) => {
      const active = key === selected;
      const checkYear = schema.numeroOS(key) && entries.some(item => item.date.slice(2,4) !== key.slice(-2));
      const label = orderLabel(key)+(checkYear ? " · Conferir ano" : "");
      return '<tr data-order="'+esc(key)+'" class="'+(active ? "os-selected" : "")+'">'+
        cells([label,entries.length,...measures(entries)])+
        '<td><button type="button" class="link-action">'+(active ? "Em detalhe ↓" : "Ver detalhes ›")+"</button></td></tr>";
    });
    $("osSummary").innerHTML = table(["Ordem de serviço","Lançamentos",...headings,"Ação"],rows.join(""));
    renderDetails();
  }

  function renderDetails() {
    const items = groups.get(selected);
    if (!items || !canRead()) return;
    tabs.forEach((tab,i) => tab.setAttribute("aria-pressed",String(i === mode)));
    $("osTitle").textContent = orderLabel(selected);
    $("osDates").textContent = formatDateBr(items[0].date)+" a "+formatDateBr(items.at(-1).date)+" · "+countLabel(items.length);
    if (mode === 3) {
      const sums = totals(items);
      const rows = sections.map(section => '<tr class="os-section"><td colspan="2">'+esc(section.title)+"</td></tr>"+
        section.fields.map(field => "<tr>"+cells([field.label,sums[field.id]])+"</tr>").join("")).join("");
      $("osRows").innerHTML = table(["Indicador","Total da OS"],rows);
      return;
    }
    const single = mode === 2;
    const headers = single ? ["Responsável","Ação",...headings] : [mode === 0 ? "Companhia" : "Data","Lançamentos",...headings];
    const body = single ? items.map(item =>
      "<tr><td>"+whatsappContact(item.responsavelTelefone,item.responsavelNome || item.responsavelRe)+
      '<div class="cell-sub">'+esc([formatDateBr(item.date),item.company,item.vehicle || item.team,item.shift].filter(Boolean).join(" · "))+
      '</div><div class="cell-sub">'+esc(item.osNumber || "Sem número")+'</div></td>'+
      '<td><button type="button" class="link-action" data-os-edit="'+esc(item.id)+'">Editar</button></td>'+
      cells(measures([item]))+"</tr>").join("") :
      breakdown(items,mode === 0 ? "company" : "date").map(row => "<tr>"+cells(row)+"</tr>").join("");
    const footer = "<tr>"+cells(["Total da OS",...(single ? [""] : [items.length]),...measures(items)])+"</tr>";
    $("osRows").innerHTML = table(headers,body,footer);
  }

  $("osRows").onclick = event => {
    const button = event.target.closest("[data-os-edit]");
    if (!button || !canRead()) return;
    const item = groups.get(selected)?.find(row => row.id === button.dataset.osEdit);
    if (item) editLaunch(item);
  };

  $("osExcel").onclick = async () => {
    const items = groups.get(selected);
    if (!canRead() || !items) return;
    const button = $("osExcel");
    button.disabled = true;
    button.textContent = "Preparando…";
    try {
      const sums = totals(items);
      const columns = ["Lançamentos",...headings];
      const orderSheets = [
        ["Indicadores", [["Ordem de serviço",orderLabel(selected)],["Data inicial",formatDateBr($("osStart").value)],
          ["Data final",formatDateBr($("osEnd").value)],["Companhia",$("osCompany").selectedOptions[0].text],
          ["Lançamentos",items.length],...indicators.map(field => [field.label,sums[field.id]])]],
        ["Por companhia",[["Companhia",...columns],...breakdown(items,"company"),["Total da OS",items.length,...measures(items)]]],
        ["Por dia",[["Data",...columns],...breakdown(items,"date"),["Total da OS",items.length,...measures(items)]]],
        ["Lançamentos",[["Data","Companhia","Responsável","RE","Viatura / equipe anterior","Turno","Área","Início","Fim",...indicators.map(f => f.label)],
          ...items.map(item => [formatDateBr(item.date),item.company,item.responsavelNome,item.responsavelRe,item.vehicle || item.team,item.shift,
            item.area,item.startTime,item.endTime,...indicators.map(f => value(item,f.id))])]]
      ];
      const safe = (selected || "sem-numero").replace(/[^A-Z0-9_-]+/g,"-").slice(0,80);
      await downloadWorkbook({orderSheets,filename:"OS_"+safe+"_"+$("osStart").value+"_"+$("osEnd").value+".xlsx"});
    } catch (error) {
      toast(error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Baixar Excel da OS";
    }
  };

  $("osSummary").onclick = event => {
    const row = event.target.closest("[data-order]");
    if (!row) return;
    selected = row.dataset.order;
    render();
    $("osDetails").scrollIntoView({block:"nearest"});
  };
  tabs.forEach((tab,index) => tab.onclick = () => {
    mode = index;
    renderDetails();
  });
  $("osStart").onchange = $("osEnd").onchange = refresh;
  $("osCompany").onchange = $("osSearch").oninput = render;
  $("osClear").onclick = () => {
    $("osSearch").value = "";
    $("osCompany").value = "ALL";
    resetDates();
    refresh();
  };
  function select(number) {
    selected = number;
    $("osSearch").value = "";
  }
  return {clear,load,select};
};
