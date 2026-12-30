window.createForceView = ({apiCall,esc,toast,todayIso,SCHEMA}) => {

  const officer=u=>SCHEMA.POSTOS_PM.slice(0,6).includes(u?.rank);
  const allowed=u=>u?.isOwner||officer(u)||SCHEMA.POSTOS_PM.slice(7,10).includes(u?.rank);
  let active;
  const clear=()=>{active?.stop();active=null};
  const open=(view,user)=>{
    if(active?.view===view)return active.refresh();
    clear();
    active=panel(view,user);
    return active.refresh();
  };
  return {open,clear,allowed};

  function panel(view,user){
    const admin=view==='frota', host=document.getElementById('view-'+view);
    const root=host.shadowRoot||host.attachShadow({mode:'open'});
    const $=id=>root.getElementById(id);
    const options=(items,selected)=>items.map(v=>`<option ${v===selected?'selected':''}>${esc(v)}</option>`).join('');
    const norm=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
    const dateBR=d=>d.split('-').reverse().join('/');
    const clock=x=>x.from.replace(':','h')+' às '+x.to.replace(':','h');
    const who=m=>[m.rank,m.re,m.warName||m.name].filter(Boolean).join(' ').toUpperCase();
    const button=(id,label,css='')=>`<button type="button" class="${css}" id="${id}">${label}</button>`;
    const readOnly=!admin&&user.isOwner&&!user.isPrimaryOwner;
    const vehicleTypes=['Viatura','Motocicleta','Base móvel','Guincho'];
    const vehicles=t=>!t?.v||t.pop?[]:t.vehicles||[{code:t.v,info:t.tow?'Guincho':'Viatura'}];
    const unitLabel=t=>t.pop?t.v:vehicles(t).map(v=>(v.info==='Viatura'||v.info===t.role?'':v.info+' ')+v.code).join(' / ')||t.role;
    const restricted=!user.isOwner&&(admin||!officer(user));
    let company=user.companhia||SCHEMA.COMPANHIAS[0],day=todayIso(),tab=0,version=0,stamp='';
    let postponed=false;
    let catalog,teams=[],brief='',roster=[],sent=[],sequence=0,dead=false,busy=false,loading=false,timer,historySeq=0;
    root.innerHTML=`<link rel="stylesheet" href="force.css?v=1">
    <main class="${admin?'catalog':''}">
      <div class="row"><div><div class="kicker">${admin?'ADMINISTRAÇÃO':'SERVIÇO DIÁRIO'}</div>
      <h1>${admin?'Viaturas e CPPs':'Mapa Força'}</h1></div><div id="tools" class="actions"></div></div>
      <div class="card filters"><label>Companhia<select id="company" ${restricted?'disabled':''}>${options(restricted?[company]:SCHEMA.COMPANHIAS,company)}</select></label>
      ${admin?'':`<label>Data de início<input id="day" type="date" value="${day}"></label><label>Pelotão / equipe<select id="group"></select></label>`}
      </div><div class="row hint"><small id="status" role="status"></small>${button('update','Atualizar','mini')}</div>
      <div id="body"></div></main>
      <dialog id="dlg"><div class="row"><h2 id="heading"></h2>${button('close','Fechar','mini')}</div><div id="content"></div><p id="error" role="alert" class="error"></p></dialog>`;
    const dlg=$('dlg');
    function modal(title,html){
      $('heading').textContent=title;$('error').textContent='';$('content').innerHTML=html;
      if(!dlg.open)dlg.showModal();
      dlg.scrollTop=0;
    }
    $('close').onclick=()=>dlg.close();
    dlg.onclose=()=>{if(!dead&&postponed&&!busy){postponed=false;refresh(true)}};
    dlg.oncancel=e=>{if(busy)e.preventDefault()};
    function stop(){
      dead=true;sequence++;historySeq++;clearTimeout(timer);
      document.removeEventListener('visibilitychange',visibility);
      if(dlg.open)dlg.close();
      root.replaceChildren();
    }
    function schedule(){
      clearTimeout(timer);
      if(!admin&&!dead&&!document.hidden)timer=setTimeout(()=>refresh(true),300000);
    }
    function visibility(){
      if(document.hidden)clearTimeout(timer);
      else if(!dead)refresh(true);
    }
    document.addEventListener('visibilitychange',visibility);
    $('company').onchange=()=>{company=$('company').value;reset()};
    if(!admin){
      $('day').onchange=()=>{day=$('day').value||todayIso();$('day').value=day;reset()};
      $('group').onchange=()=>{tab=0;render()};
    }
    $('update').onclick=()=>refresh();
    function reset(){
      if(!admin)$('group').replaceChildren();
      $('body').replaceChildren();$('tools').replaceChildren();
      stamp='';tab=0;refresh();
    }
    async function refresh(auto=false){
      if(dlg.open)postponed=true;
      if(dead||busy||dlg.open||(auto&&(loading||document.hidden))){schedule();return}
      const id=++sequence;
      loading=true;
      $('status').textContent='Atualizando…';
      try{
        const res=await apiCall(admin?'forceCatalog':'forceDay',{company,day,stamp:auto?stamp:''});
        if(dead||id!==sequence)return;
        if(dlg.open){postponed=true;return}
        if(!res.same){
          version=res.version;
          if(admin)catalog=res.data;
          else{
            ({catalog,roster,sent,stamp}=res);
            ({teams,brief}=res.data);
            const last=$('group').value;
            $('group').innerHTML=options([...new Set(['Todos os pelotões',...SCHEMA.EQUIPES,...teams.map(t=>t.g)])],last);
          }
          render();
        }
        $('status').textContent='Atualizado às '+new Date().toLocaleTimeString('pt-BR')+(admin?'':' · Conferência a cada 5 min com o mapa aberto');
      }catch(e){
        if(!dead&&id===sequence){$('status').textContent=e.message+' Use Atualizar para tentar novamente.'; $('tools').replaceChildren();$('body').replaceChildren();stamp=''}
      }finally{if(id===sequence){loading=false;schedule()}}
    }
    async function save(data){
      if(readOnly||busy||dead)return;
      busy=true;sequence++;loading=false;
      const controls=[...dlg.querySelectorAll('button,input,select,textarea')].filter(b=>!b.disabled);
      controls.forEach(b=>b.disabled=true);
      try{
        await apiCall(admin?'forceCatalog':'forceSave',{company,day,version,...data});
        if(dead)return;
        dlg.close();toast('Salvo no D1.');
        busy=false;postponed=false;stamp='';$('body').replaceChildren();$('tools').replaceChildren();
        await refresh();
      }catch(e){if(!dead){$('error').textContent=e.message;dlg.scrollTop=dlg.scrollHeight}}
      finally{busy=false;controls.forEach(b=>b.disabled=false);schedule()}
    }
    function render(){
      historySeq++;
      if(admin)return renderCatalog();
      renderMap();
    }
    function tabs(labels){
      return '<div class="tabs">'+labels.map((l,i)=>button('tab'+i,l,i===tab?'on':'')).join('')+'</div>';
    }
    function bindTabs(n){
      for(let i=0;i<n;i++)$('tab'+i).onclick=()=>{tab=i;render()};
    }
    function renderCatalog(){
      const points=tab===0,kind=points?'points':'fleet',list=catalog[kind];
      $('body').innerHTML=tabs(['CPPs de visibilidade','Frota'])+`
      <div class="card"><div class="row"><h2 class="sect">${points?'Pontos de visibilidade':'Frota'} · ${esc(company)}</h2>
      <div class="actions">${button('bulk','Colar do Excel')}${button('add',points?'＋ Novo CPP':'＋ Novo veículo','yellow')}</div></div>
      <input id="query" type="search" aria-label="Pesquisa" placeholder="${points?'Buscar número ou endereço':'Buscar prefixo ou tipo'}"><div id="entries"></div></div>`;
      bindTabs(2);
      const store=next=>save({save:{...catalog,[kind]:next}});
      function entry(i=-1,batch=false){
        const x=list[i]||{};
        modal(batch?'Colar do Excel':(i<0?'Cadastrar':'Editar')+(points?' CPP':' veículo'),batch?
          `<p class="notice">Cole duas colunas sem cabeçalho, uma linha por item. ${points?'Número do CPP e endereço':'Prefixo e tipo (Viatura, Motocicleta, Base móvel ou Guincho)'}. Use tabulação ou ponto e vírgula.</p>
          <textarea id="batch" placeholder="${points?'01;Rua Exemplo, 123':'GCH-123;Guincho'}"></textarea>`+button('commit','Importar lista','yellow'):
          `<div class="grid"><label class="full">${points?'Número do CPP':'Prefixo'}<input maxlength="24" id="code" value="${esc(points?x.code?.slice(4)||'':x.code||'')}"></label>
          <label class="full">${points?`Local de visibilidade<input id="info" maxlength="200" value="${esc(x.info||'')}">`:`Tipo<select id="info">${options(vehicleTypes,x.info)}</select>`}</label></div>`+button('commit','Salvar cadastro','yellow'));
        $('commit').onclick=()=>{
          const items=batch?$('batch').value.trim().split(/\r?\n/).map(line=>line.split(/[;\t]/)): [[$('code').value,$('info').value]];
          const next=list.slice();
          for(const [j,[key,...fields]] of items.entries()){
            let code=key.trim().toUpperCase(),info=fields.join(' ').trim();
            if(points){
              const num=code.replace(/^CPP[ -]*/,'');
              code=/^\d{1,5}$/.test(num)&&+num?'CPP '+String(+num).padStart(2,'0'):'';
            }else info=norm(info)===norm('Moto')?'Motocicleta':vehicleTypes.find(v=>norm(v)===norm(info));
            if(!norm(code)||!info||next.some((v,n)=>n!==i&&norm(v.code)===norm(code))){
              $('error').textContent='Registro '+(j+1)+' inválido ou repetido. Confira os dois campos.';return;
            }
            next[i<0?next.length:i]={code,info,active:x.active??true};
          }
          store(next);
        };
      }
      $('add').onclick=()=>entry();$('bulk').onclick=()=>entry(-1,true);
      function draw(){
        $('entries').innerHTML=list.map((x,i)=>norm(x.code+x.info).includes(norm($('query').value))?`
          <div class="catrow"><strong>${esc(x.code)}</strong><div class="muted">${esc(x.info)}</div>
          <span class="pill ${x.active?'':'pending'}">${x.active?'Ativo':'Inativo'}</span>
          <div class="actions">${button('edit'+i,'Editar','mini')}${button('switch'+i,x.active?'Desativar':'Reativar','mini')}</div></div>`:'').join('')||'<p class="notice">Nenhum cadastro encontrado.</p>';
        list.forEach((x,i)=>{
          if(!$('edit'+i))return;
          $('edit'+i).onclick=()=>entry(i);
          $('switch'+i).onclick=()=>{
            modal(x.code,'<p class="hint">A alteração vale para novas escalas. O histórico será preservado.</p>'+button('commit',x.active?'Desativar':'Reativar','yellow'));
            $('commit').onclick=()=>store(list.map(v=>v===x?{...v,active:!x.active}:v));
          };
        });
      }
      $('query').oninput=draw;draw();
    }

    const selected=()=>teams.filter(t=>!$('group').selectedIndex||t.g===$('group').value);
    const pending=t=>t.v&&!sent.includes(t.id);
    function groups(list){
      const sections=new Map();
      for(const t of list){
        const key=JSON.stringify([t.g,t.from,t.to]);
        if(!sections.has(key))sections.set(key,[]);
        sections.get(key).push(t);
      }
      return [...sections.values()];
    }
    const pack=list=>list.map(({id,v,role,cpp,os,g,from,to,reg,members,refreshPoint,pop,vehicles})=>({
      id,v,role,cpp,os,g,from,to,reg,refreshPoint,pop,extra:vehicles?.slice(1).map(t=>t.code),members:members.map(m=>m.id)
    }));
    function prelection(){
      modal('Preleção obrigatória',`<p class="hint">${esc(company)} · ${dateBR(day)}</p>
        <label>Assuntos prelecionados · um por linha<textarea maxlength="4000" id="brief" required placeholder="Registre as orientações dadas ao efetivo.">${esc(brief)}</textarea></label>
        <p class="hint muted">A preleção vale para todas as equipes desta companhia na data selecionada.</p>`+button('commit','Salvar preleção','yellow'));
      $('commit').onclick=()=>{
        const text=$('brief').value.trim();
        if(!text){$('error').textContent='Preencha a preleção antes de continuar.';$('brief').focus();return}
        save({brief:text,teams:pack(teams)});
      };
    }
    function renderMap(){
      const list=selected(),cars=list.filter(t=>t.v),missing=cars.filter(pending);
      if(readOnly){
        $('tools').innerHTML='<span class="tag">Somente consulta</span>'+button('briefBtn','Ver preleção')+button('review','Ver resenha','dark');
        $('briefBtn').onclick=()=>modal('Preleção · '+dateBR(day),'<p class="entry hint">'+esc(brief||'Preleção ainda não registrada.')+'</p>');
        $('review').disabled=!brief||!list.length;
        $('review').onclick=review;
      }else{
      $('tools').innerHTML=button('briefBtn',brief?'Preleção ✓':'Preleção *',brief?'':'yellow')+button('review','Resenha para WhatsApp','dark')+button('add','＋ Equipe','yellow');
      $('briefBtn').onclick=prelection;$('add').onclick=()=>brief?edit():prelection();
      $('review').onclick=()=>brief?review():prelection();
      }
      $('body').innerHTML=(!brief&&readOnly?'<div class="notice">Ainda não há preleção registrada para esta companhia nesta data.</div>':!brief?'<div class="notice">Registre a preleção do dia para liberar a escala e a resenha.</div>':'')+
        '<div class="stats">'+['Equipes','Policiais','RDA enviados','Pendentes'].map((label,i)=>`<div class="stat">${label}<strong>${[cars.length,new Set(list.flatMap(t=>t.members.map(m=>m.id))).size,cars.length-missing.length,missing.length][i]}</strong></div>`).join('')+'</div>'+
        tabs(['Escala do dia','Pendentes ('+missing.length+')','Histórico'])+'<div id="list"></div>';
      bindTabs(3);
      if(tab===2)return historyList();
      $('list').innerHTML=(tab?`<div class="card"><label>Pesquisar por RE ou nome<input type="search" id="search"></label><p class="hint muted">Um RDA por equipe, mesmo com vários veículos. O envio por qualquer integrante conta. Em caso de mais de uma escala, confira o horário e a equipe.</p></div>`:'')+'<div id="cars"></div>'+(tab||readOnly?'':button('service','＋ Serviço de dia','hint'));
      function draw(){
        const q=tab?norm($('search').value):'';
        $('cars').innerHTML=groups((tab?missing:list).filter(t=>t.members.some(m=>norm(who(m)+m.name).includes(q)))).map(group=>`
          <section class="card"><div class="row"><h2 class="sect">${esc(group[0].g)} <small>${clock(group[0])}</small></h2>
          <span class="muted">${group.flatMap(t=>t.members).length} policiais</span></div>
          ${group.map(t=>{
            const i=teams.indexOf(t);
            return `<div class="car"><div class="unit"><div><b>${esc(unitLabel(t))}</b><div class="muted">${esc(t.v?t.role+' · '+t.reg:t.reg)}</div></div></div>
            <div class="crew">${t.members.map((m,j)=>esc(who(m))+(!j&&t.v?' <span class="tag">Responsável RDA</span>':'')).join('<br>')}
            ${t.cpp?`<div class="route">${esc(t.cpp+' · '+t.address)}</div>`:''}${t.os?`<div class="route">O.S. ${esc(t.os)}</div>`:''}</div>
            <div class="status">${!t.v?'<span class="tag">Sem RDA da equipe</span>':pending(t)?'<span class="pill pending">Pendente</span>':'<span class="pill">✓ RDA enviado</span>'}
            ${readOnly?'':tab?button('contact'+i,contactPhone(t)?'WhatsApp':'Sem telefone',contactPhone(t)?'mini green':'mini'):button('edit'+i,'Editar','mini')}</div></div>`
          }).join('')}</section>`).join('')||'<p class="notice">'+(tab?'Nenhuma pendência nesta seleção.':'Nenhuma equipe nesta seleção.')+'</p>';
        teams.forEach((t,i)=>{
          if($('edit'+i))$('edit'+i).onclick=()=>edit(t);
          if($('contact'+i))$('contact'+i).onclick=()=>contact(t);
        });
      }
      if(tab)$('search').oninput=draw;
      else if(!readOnly)$('service').onclick=()=>brief?edit(null,true):prelection();
      draw();
    }
    async function historyList(){
      const id=++historySeq;
      $('list').innerHTML=`<div class="card"><label>Histórico de ${day.slice(5,7)}/${day.slice(0,4)} · ${esc(company)}<input id="search" placeholder="Prefixo, RE ou nome"></label><p class="muted">Mude a data acima para consultar outro mês.</p><div id="hist">Carregando…</div></div>`;
      try{
        const {days}=await apiCall('forceHistory',{company,day});
        if(dead||id!==historySeq)return;
        function draw(){
          const q=norm($('search').value);
          $('hist').innerHTML=days.map((row,i)=>{
            const hits=row.teams.filter(t=>norm([unitLabel(t),t.g,t.role,...t.members.map(m=>who(m)+m.name)].join(' ')).includes(q));
            return hits.length?`<div class="car"><b>${dateBR(row.day)}</b><div class="crew">${hits.map(t=>esc([unitLabel(t),clock(t),...t.members.map(who)].join(' · '))).join('<br>')}</div>${button('day'+i,'Abrir mapa','mini')}</div>`:'';
          }).join('')||'<p class="hint">Nenhum registro encontrado.</p>';
          days.forEach((r,i)=>{if($('day'+i))$('day'+i).onclick=()=>{$('day').value=day=r.day;reset()}});
        }
        $('search').oninput=draw;draw();
      }catch(e){if(!dead&&id===historySeq)$('hist').textContent=e.message}
    }
    function message(title,text,phone){
      if(readOnly)return modal(title,'<div class="msg" id="msg">'+esc(text)+'</div>');
      modal(title,`<div class="msg" id="msg">${esc(text)}</div><div class="actions">${button('copy','Copiar para WhatsApp','green')}
        ${phone?`<a class="mini green" href="https://wa.me/${phone}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a>`:''}</div>`);
      $('copy').onclick=async()=>{
        try{await navigator.clipboard.writeText(text);if(!dead&&$('copy'))$('copy').textContent='Texto copiado'}
        catch{if(!dead)$('error').textContent='Selecione e copie o texto acima.'}
      };
    }
    const contactPhone=t=>{
      const n=roster.find(m=>m.id===t.members[0].id)?.phone||'';
      return /^55\d{10,11}$/.test(n)?n:'';
    };
    function contact(t){
      const m=t.members[0];
      message(contactPhone(t)?'Mensagem ao responsável':'Sem telefone · copie a mensagem',`*Pendência de preenchimento do RDA*

Olá, ${m.rank} ${m.warName||m.name}.
Consta pendente o RDA da equipe ${unitLabel(t)}, ${company}, dia ${dateBR(day)}, das ${clock(t)}.
Por favor, confira o lançamento em https://rda-6dx.pages.dev/
Se já enviou, desconsidere a mensagem.`,contactPhone(t));
    }
    function review(){
      const list=selected();
      if(!list.length)return toast('Selecione uma equipe escalada.');
      const [y,m,d]=day.split('-'),stamp=d+'JAN FEV MAR ABR MAI JUN JUL AGO SET OUT NOV DEZ'.split(' ')[+m-1]+y;
      const lines=['*CPTran*','*1º BPTran*','*'+company+(company.endsWith('Cia')?' PTran':'')+'*','','*'+stamp+'*'];
      for(const group of groups(list)){
        lines.push('','*'+group[0].g.toUpperCase()+'*','*'+clock(group[0])+'*');
        for(const x of group){
          lines.push('');
          const cppRole=x.role==='CPP';
          const title=cppRole?x.cpp:x.pop&&x.role!=='CGP'?'':x.role;
          if(x.v)lines.push('*'+unitLabel(x).toUpperCase()+(title?' - '+title.toUpperCase():'')+'*');
          if(x.cpp)lines.push(cppRole?x.address:x.cpp+' · '+x.address);
          for(const o of x.members)lines.push(who(o)+(x.v?' - '+x.reg:''));
          if(x.os)lines.push('> O.S. '+x.os);
        }
        lines.push('','_______________________________');
      }
      lines.push('','*_Assuntos Prelecionados_*','',...brief.split('\n').filter(s=>s.trim()).map(s=>'- '+s.trim()));
      message('Resenha · '+company,lines.join('\n'));
    }

    function edit(x=null,service=false){
      const members=x?[...x.members]:[];
      const group=x?.g||(service?'Sv Dia':$('group').selectedIndex?$('group').value:'2º Pelotão');
      const choices=(list,current)=>list.filter(t=>t.active).map(t=>`<option value="${esc(t.code)}" ${current===t.code?'selected':''}>${esc(t.code+' · '+t.info)}</option>`).join('')+
        (current&&!list.some(t=>t.active&&t.code===current)?`<option selected value="${esc(current)}">${esc(current)} · histórico</option>`:'');
      const extras=vehicles(x).slice(1);
      const available=catalog.fleet.filter(t=>t.active);
      for(const old of vehicles(x))if(!available.some(t=>t.code===old.code))available.push({...old,active:true});
      let number=1;
      while(teams.some(t=>t.pop&&t.v==='POP '+String(number).padStart(2,'0')))number++;
      const roles=['Apoio','Revezamento','Saturação','CPP'];
      modal(x?'Editar equipe':'Adicionar equipe',`<p class="muted">${esc(company)} · ${dateBR(day)}</p>
      <form id="assignment"><div class="grid">
      <label class="full">Pelotão / equipe<select id="g">${options([...new Set([...SCHEMA.EQUIPES,...teams.map(t=>t.g)])],group)}<option value="@other">Outra equipe…</option></select></label>
      <label class="full" id="other" hidden>Nome da equipe<input maxlength="48" id="custom"></label>
      <label class="full">Regime<select id="reg">${options(['12x36','5x2','Dejem','Delegada','Intermediário'],x?.reg)}</select></label>
      <label>Início<input id="from" type="time" required value="${x?.from||'05:00'}"></label>
      <label>Término<input id="to" type="time" required value="${x?.to||'17:00'}"></label>
      <label id="mode" class="full">Modalidade<select id="kind"><option value="fleet">Viatura – Policiamento Ostensivo de Trânsito</option><option value="pop" ${x?.pop?'selected':''}>POP</option></select></label>
      <label id="popField" class="full">Número do POP<input id="popNumber" type="text" inputmode="numeric" maxlength="3" value="${x?.pop?x.v.slice(4):String(number).padStart(2,'0')}"></label>
      <label id="prefix" class="full">Veículo principal<select id="v"><option value="">Selecione</option>${choices(available,x?.pop?'':x?.v)}</select></label>
      <div class="full" id="moreVehicles"><div id="extraList"></div><label>Adicionar outro veículo à equipe<select id="another"></select></label></div>
      <label id="func" class="full">Função da equipe<select id="role"></select></label>
      <label id="point" class="full">CPP de visibilidade<select id="cpp"><option value="">Sem CPP</option>${choices(catalog.points,x?.cpp)}</select></label>
      <div id="address" class="full previewLine"></div>
      <div class="full pick"><b>Efetivo · ${esc(company)}</b><div id="members"></div>
      <label>Adicionar policial por RE ou nome<input type="search" id="find" autocomplete="off" placeholder="RE ou nome de guerra"></label><div id="options"></div></div>
      <label class="full">OS e operação (opcional)<input id="os" maxlength="240" value="${esc(x?.os||'')}" placeholder="XXX/XX/XX – Nome da operação"></label></div>
      <div class="row formActions">${x?button('remove','Remover equipe','plain'):''}<button class="yellow">Salvar equipe</button></div></form>`);
      function refreshPointLabel(){
        const required=$('role').value==='CPP';
        $('cpp').required=required;
        $('cpp').options[0].textContent=required?'Selecione o CPP':'Sem CPP';
      }
      let role=roles.includes(x?.role)?x.role:'',pointChanged=false;
      function extraList(){
        $('extraList').innerHTML=extras.map((v,i)=>`<div class="member"><strong>${esc(v.info+' '+v.code)}</strong>${button('removeV'+i,'Remover')}</div>`).join('');
        extras.forEach((v,i)=>$('removeV'+i).onclick=()=>{extras.splice(i,1);extraList()});
        $('another').innerHTML='<option value="">＋ Selecionar veículo</option>'+choices(available.filter(v=>v.code!==$('v').value&&!extras.some(e=>e.code===v.code)));
      }
      $('another').onchange=()=>{
        const v=available.find(v=>v.code===$('another').value);
        if(v)extras.push(v);
        extraList();
      };
      function adapt(){
        const service=$('g').value==='Sv Dia';
        $('other').hidden=$('g').value!=='@other';
        for(const id of ['prefix','func','point','address'])$(id).hidden=service;
        const pop=$('kind').value==='pop';
        $('mode').hidden=service;
        $('popField').hidden=service||!pop;
        $('prefix').hidden=$('moreVehicles').hidden=service||pop;
        extraList();
        const sgt=/Sgt PM$/i.test(members[0]?.rank||'');
        const vehicle=catalog.fleet.find(t=>t.code===$('v').value);
        const tow=vehicle?vehicle.info==='Guincho':x?.tow;
        const auto=sgt?'CGP':pop?'Patrulhamento Ostensivo a Pé':tow?'Guincho':'';
        $('role').disabled=!!auto;
        $('role').innerHTML=auto?options([auto],auto):'<option value="">Selecione a função</option>'+options(roles,role);
        refreshPointLabel();
        const point=catalog.points.find(t=>t.code===$('cpp').value);
        const address=!pointChanged&&x?.cpp?x.address:point?.info;
        $('address').textContent=[sgt?'Sargento responsável · CGP automático':'',address||'Sem ponto de visibilidade',!pop&&!available.length?'Peça à administração que cadastre a frota.':''].filter(Boolean).join(' — ');
      }
      function candidates(){
        const q=norm($('find').value);
        const hits=roster.filter(m=>!members.some(o=>o.id===m.id)&&norm(who(m)+m.name).includes(q)).slice(0,40);
        $('options').innerHTML=hits.map((m,i)=>button('pick'+i,esc(who(m))+' ＋','choice')).join('')||'<small>Nenhum outro policial encontrado.</small>';
        hits.forEach((m,i)=>$('pick'+i).onclick=()=>{members.push(m);$('find').value='';crew()});
      }
      function crew(){
        $('members').innerHTML=members.map((m,j)=>`<div class="member"><strong>${esc(who(m))}</strong><div>
          ${$('g').value==='Sv Dia'?'':j?button('lead'+j,'Tornar responsável'):'<span class="tag">Responsável RDA</span>'}
          ${button('drop'+j,'Remover')}</div></div>`).join('')||'<p>Selecione os integrantes abaixo.</p>';
        members.forEach((m,j)=>{
          if($('lead'+j))$('lead'+j).onclick=()=>{members.unshift(...members.splice(j,1));crew()};
          $('drop'+j).onclick=()=>{members.splice(j,1);crew()};
        });
        candidates();adapt();
      }
      $('g').onchange=crew;$('kind').onchange=adapt;$('v').onchange=()=>{
        const i=extras.findIndex(v=>v.code===$('v').value);
        if(i>=0)extras.splice(i,1);
        adapt();
      };
      $('cpp').onchange=()=>{pointChanged=true;adapt()};
      $('role').onchange=()=>{role=$('role').value;refreshPointLabel()};
      $('find').oninput=candidates;
      $('find').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('pick0')?.click()}};
      crew();
      if(x)$('remove').onclick=()=>{
        if(confirm('Remover esta equipe do mapa? Os RDA enviados serão preservados.'))save({brief,teams:pack(teams.filter(t=>t!==x))});
      };
      $('assignment').onsubmit=e=>{
        e.preventDefault();
        const team=Object.fromEntries(['g','reg','from','to','os','v','cpp','role'].map(id=>[id,$(id).value.trim()]));
        if(team.g==='@other')team.g=$('custom').value.trim();
        if(team.g!=='Sv Dia'&&$('kind').value==='pop'){
          const n=$('popNumber').value.trim();
          if(!/^\d{1,3}$/.test(n)||!Number(n)){
            $('error').textContent='Use um número de POP entre 1 e 999.';$('popNumber').focus();return;
          }
          team.pop=true;team.v='POP '+String(Number(n)).padStart(2,'0');
        }else team.vehicles=[{code:team.v},...extras];
        if(team.g!=='Sv Dia'&&team.role==='CPP'&&!team.cpp){
          $('error').textContent='Selecione o número do CPP de visibilidade.';$('cpp').focus();return;
        }
        if(!team.g||team.g==='Todos os pelotões'||team.g==='@other'||!members.length||(team.g!=='Sv Dia'&&(!team.v||!team.role))){
          $('error').textContent='Confira a equipe, o veículo, a função e o efetivo.';dlg.scrollTop=dlg.scrollHeight;return;
        }
        team.id=x?.id;team.members=members;team.refreshPoint=pointChanged;
        const list=teams.slice();list[x?teams.indexOf(x):list.length]=team;
        $('group').selectedIndex=0;
        save({brief,teams:pack(list)});
      };
    }
    return {view,refresh,stop};
  }
};


