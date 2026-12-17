'use strict';
(() => {
 const $=id=>document.getElementById(id);
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const labels={channelPartner:'Distribuidor',forecastCategory:'Categoría de previsión',stage:'Estado comercial',licenseStatus:'Estado de renovación',endDate:'Vencimiento',renewalNotice:'Aviso de renovación',renewalAmount:'Importe de renovación sin IVA',renewalCloseDate:'Cierre de renovación',amount:'Importe sin IVA',currency:'Moneda',closeDate:'Fecha de cierre',quoteStatus:'Estado del presupuesto',quoteReference:'Referencia del presupuesto',quoteDate:'Envío del presupuesto',next:'Próxima acción',nextDate:'Fecha de seguimiento',need:'Necesidad detectada',proposal:'Propuesta de valor',country:'País',sector:'Sector',users:'Usuarios contratados'};
 const projects={zentynel:'Zentynel',flowity:'Flowity',metadology:'Metadology',winessense:'Winessense',sensoneo:'Sensoneo'};
 const kinds={opportunity:'Oportunidad',client:'Cliente',license:'Licencia'};
 const dateNow=new Date(),localToday=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'}).format(dateNow);
 let selectedQuarter=localToday.slice(0,4)+'-T'+Math.ceil(Number(localToday.slice(5,7))/3),selectedCurrency='EUR';
 let archivedProjects=new Set();
 let context=null,admin=null,projectAdmin=null,dashboards=[],forecasts=[],potentials=[],forecastError='',records=[],filter=new URLSearchParams(location.search).get('project')==='zentynel'?'zentynel':'',busy=false,generation=0;
 const expanded=new Set();
 const rpc=(name,args={})=>crmConnection.request('rpc/'+name,{method:'POST',body:JSON.stringify(args)});
 const originalBrands=[...document.querySelectorAll('.brand')].map(el=>({el,html:el.innerHTML}));
 function applyReportBrand(zentynel){
  document.body.dataset.reportBrand=zentynel?'zentynel':'kairutech';
  for(const {el,html} of originalBrands)el.innerHTML=zentynel?'<div class="zentynel-wordmark"><img src="./assets/zentynel-logo.png" width="1184" height="150" alt="Zentynel"><small>Informe comercial privado</small></div>':html;
  document.title=zentynel?'Zentynel · Informe comercial':'KairuTech · Portal privado';
  const intro=document.querySelector('#login-form>p');if(intro)intro.textContent=zentynel?'Acceso privado de Zentynel.':'Accede a la información compartida.';
 }
 applyReportBrand(filter==='zentynel');
 function display(key,value){
  if(value==null||value==='')return 'Sin completar';
  if(['amount','renewalAmount'].includes(key))return new Intl.NumberFormat('es-ES',{maximumFractionDigits:2}).format(Number(value));
  if(/Date$/.test(key)||['endDate','renewalNotice'].includes(key)){
   const date=new Date(value+'T12:00:00Z');
   if(!isNaN(date))return new Intl.DateTimeFormat('es-ES',{dateStyle:'long'}).format(date);
  }
  return String(value);
 }
 function card(record){
  const items=Object.entries(record.data||{}).filter(([key])=>labels[key]);
  return '<article class="card portal-record"><h2>'+esc(record.name)+'</h2><p class="sub">'+esc(projects[record.project]||record.project)+' · '+esc(kinds[record.kind]||record.kind)+'</p><dl class="portal-data">'+items.map(([key,val])=>'<div><dt>'+esc(labels[key])+'</dt><dd>'+esc(display(key,val))+'</dd></div>').join('')+'</dl>'+(record.updatedAt?'<p class="sub">Último cambio de la ficha: '+esc(new Date(record.updatedAt).toLocaleString('es-ES'))+'</p>':'')+'</article>';
 }
 const metric=(label,count,sub='')=>'<div class="metric"><span class="label">'+esc(label)+'</span><b>'+esc(count)+'</b><small>'+esc(sub)+'</small></div>';
 const money=(amount,currency)=>new Intl.NumberFormat('es-ES',{style:'currency',currency,useGrouping:'always',minimumFractionDigits:Number(amount)%1?2:0,maximumFractionDigits:2}).format(Number(amount));
 const quarterLabel=q=>q.slice(5)+' '+q.slice(0,4);
 function reportHelp(id,label,text){return '<button type="button" class="report-info" data-report-help="'+esc(id)+'" aria-label="'+esc(label)+'" aria-controls="'+esc(id)+'" aria-expanded="false">ⓘ</button><p id="'+esc(id)+'" class="report-help" hidden>'+esc(text)+'</p>';}
 function financialPanel(panel,preview){
  const fc=forecasts.find(f=>f.project===panel.project&&f.quarter===selectedQuarter);
  const choices=[...new Set([...(panel.amounts||[]).map(a=>a.currency),...(fc?.currencies||[]).map(a=>a.currency)])];
  const currency=preview&&!choices.includes(selectedCurrency)?choices[0]||selectedCurrency:selectedCurrency;
  const numbers=fc?.model==='categorical-v1'?fc.currencies?.find(a=>a.currency===currency):null;
  const id=panel.project+(preview?'-preview':'');
  const cards=[['won','Vendido','Ventas ganadas. No indica cobros.'],['base','Cierre previsto','Vendido + cierres previstos. Incluye la venta confirmada.'],['optimistic','En evaluación','Vendido + cierres previstos + operaciones en evaluación.']];
  const pending=Number(fc?.missingCount||0)+Number(fc?.undatedCount||0);
  return '<div class="report-section-heading"><h3>Resultado del trimestre</h3><span class="portal-period">'+esc(quarterLabel(selectedQuarter))+' · '+esc(currency)+'</span></div><div class="portal-finance report-results">'+cards.map(([key,label,hint])=>'<article class="finance-card scenario '+(key==='base'?'finance-primary':'')+'"><div class="report-card-title"><span>'+label+'</span>'+reportHelp(id+'-'+key,label,hint)+'</div><strong>'+esc(numbers?money(numbers[key],currency):'—')+'</strong></article>').join('')+'</div>'+(pending?issueNotice(panel.project,'forecast',pending+' operaciones con datos pendientes',preview):'')+(!fc||fc.model!=='categorical-v1'?'<p class="report-alert">Previsión pendiente</p>':'');
 }
 function financialDetails(panel,preview){
  const fc=forecasts.find(f=>f.project===panel.project&&f.quarter===selectedQuarter);
  const choices=[...new Set([...(panel.amounts||[]).map(a=>a.currency),...(fc?.currencies||[]).map(a=>a.currency)])];
  const currency=preview&&!choices.includes(selectedCurrency)?choices[0]||selectedCurrency:selectedCurrency;
  const numbers=fc?.model==='categorical-v1'?fc.currencies?.find(a=>a.currency===currency):null;
  const detailKey=panel.project+(preview?'-preview':'')+'-breakdown';
  return '<details class="portal-fold report-breakdown" data-portal-detail="'+esc(detailKey)+'"'+(expanded.has(detailKey)?' open':'')+'><summary>Desglose de importes</summary>'+sourceBreakdown(numbers,currency)+'</details>';
 }
 function sourceBreakdown(numbers,currency){
  if(!numbers)return '<section class="portal-source-breakdown"><h3>Composición del cierre previsto</h3><p class="sub">Sin datos completos.</p></section>';
  const sources=numbers.sourceBreakdown;
  if(!sources)return '<section class="portal-source-breakdown"><h3>Composición del cierre previsto</h3><p class="sub">'+esc(context?.owner?'Ejecuta la consulta 14 en Supabase para activar la previsión por categorías.':'Desglose por origen pendiente de actualización.')+'</p></section>';
  const estimateHint=sources.usersCount+' por usuarios · '+sources.manualCount+' manuales o de renovación';
  return '<section class="portal-source-breakdown"><div class="source-heading"><h3>Composición del cierre previsto</h3><span>'+esc(money(numbers.base,currency))+' en total</span></div><div class="source-grid">'+[
    ['Estimado',sources.estimated,estimateHint],['Presupuestado',sources.budgeted,'Presupuestos registrados'],['Venta confirmada',sources.confirmed,'Ventas ganadas']
   ].map(([title,amount,hint])=>'<article><span>'+esc(title)+'</span><strong>'+esc(money(amount,currency))+'</strong><small>'+esc(hint)+'</small></article>').join('')+'</div><p class="sub">Un importe por operación. En evaluación: '+esc(money(numbers.possible||0,currency))+' en el último escenario. Renovaciones incluidas: '+esc(money(numbers.renewals,currency))+'.</p></section>';
 }
 function issueNotice(project,type,label,preview){
  return context?.owner&&!preview?'<p><button type="button" class="report-alert" data-potential-issues="'+type+'" data-project="'+esc(project)+'">'+esc(label)+' ↗</button></p>':'<p class="report-alert">'+esc(label)+'</p>';
 }
 function potentialPanel(panel,preview=false){
  if(panel.project!=='zentynel')return '';
  const p=potentials.find(v=>v.project===panel.project&&v.scope==='current-clients'&&v.model==='funding-model-v1'),priced=Number(p?.growthPriced||0),municipal=Number(p?.municipalCount||0),pending=Number(p?.growthPending||0)+Number(p?.municipalPending||0)+Number(p?.modelPending||0),unconfirmed=Number(p?.growthUnconfirmed||0)+Number(p?.municipalUnconfirmed||0);
  if(!p)return '<p class="report-alert" role="status">Potencial de clientes actuales no disponible. Actualiza el informe antes de interpretar las cifras.</p>';
  return '<section class="portal-growth" aria-label="Potencial comercial"><div class="source-heading"><h3>Potencial de clientes actuales</h3>'+reportHelp(panel.project+(preview?'-preview':'')+'-growth','Modelos de crecimiento','Cada cuenta cuenta una vez: ampliación por diferencia de paquetes o nueva licencia municipal íntegra. Esta última no es crecimiento neto si cesa el ingreso de SATARA. Fuera del forecast.')+'</div><div class="portal-finance"><article class="finance-card"><span>Ampliar licencias actuales · EUR/año</span><strong>'+esc(priced?'+'+money(p.growthAnnual,'EUR'):'—')+'</strong><small>'+esc(priced)+' cuentas · '+esc(p?.growthUsers||0)+' usuarios adicionales</small></article><article class="finance-card growth-primary"><span>Pasar a contratación municipal · EUR/año</span><strong>'+esc(municipal?money(p.municipalAnnual,'EUR'):'—')+'</strong><small>'+esc(municipal)+' cuentas · contrato completo, no incremento neto</small></article></div><div class="funded-counters"><span><strong>'+esc(p?.sataraCount??'—')+'</strong> cuentas financiadas por SATARA</span><span><strong>'+esc(p?.sataraUnvalued??'—')+'</strong> por valorar</span></div>'+(pending?issueNotice(panel.project,'pending',pending+' cuentas sin cálculo completo',preview):'')+(unconfirmed?issueNotice(panel.project,'expired',unconfirmed+' licencias vencidas · base por confirmar',preview):'')+'</section>';
 }
 function dashboard(panel,financial=panel.financial,preview=false,compact=false){
  const key=panel.project+(preview?'-preview':'');
  return '<section class="portal-dashboard"><div class="portal-project-heading"><h2>'+esc(projects[panel.project]||panel.project)+'</h2><span class="sub">'+(!panel.asOf||!Number.isFinite(Date.parse(panel.asOf))?'Fecha no disponible':esc(new Date(panel.asOf).toLocaleString('es-ES',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Madrid'})))+'</span></div>'+(financial?(compact?'':financialPanel(panel,preview))+potentialPanel(panel,preview):'')+'<h3 class="report-activity-heading">Actividad comercial</h3><div class="portal-kpis">'+metric('Oportunidades abiertas',panel.opportunities)+metric('Acciones pendientes',panel.actionsWeek)+metric('Cuentas',panel.clients)+metric('Por renovar',panel.renewals)+'</div><div class="portal-details"><details class="portal-fold" data-portal-detail="'+esc(key+'-stages')+'"'+(expanded.has(key+'-stages')?' open':'')+'><summary><span>Pipeline por estado</span><small>'+esc(panel.stages?.length||0)+' estados</small></summary>'+(panel.stages?.length?'<div class="scroll"><table><thead><tr><th>Estado</th><th>Oportunidades</th></tr></thead><tbody>'+panel.stages.map(r=>'<tr><td>'+esc(r.stage)+'</td><td>'+esc(r.count)+'</td></tr>').join('')+'</tbody></table></div>':'<p>Sin oportunidades registradas.</p>')+'</details><details class="portal-fold" data-portal-detail="'+esc(key+'-renewals')+'"'+(expanded.has(key+'-renewals')?' open':'')+'><summary><span>Renovaciones y seguimiento</span><small class="'+(panel.expiredUnconfirmed?'warm-badge':'')+'">'+esc(panel.expiredUnconfirmed)+' vencidas por confirmar</small></summary><div class="renewal-summary">'+[['Renovadas',panel.renewed],['Finalizadas',panel.ended],['Vencen en 90 días',panel.due90],['Acciones vencidas',panel.overdueActions]].map(([label,count])=>'<div><span>'+label+'</span><strong>'+esc(count)+'</strong></div>').join('')+'</div><p class="sub">Periodos de licencia; no clientes únicos.</p></details></div>'+(financial?financialDetails(panel,preview):'')+'</section>';
 }
 function afterQuarter(q){
  const n=Number(q.at(-1)),year=Number(q.slice(0,4));
  return n===4?(year+1)+'-T1':year+'-T'+(n+1);
 }
 function quarterOptions(){
  const year=Number(localToday.slice(0,4)),options=[];
  for(let y=year-1;y<=year+2;y++)for(let q=1;q<=4;q++)options.push(y+'-T'+q);
  return options.map(q=>'<option value="'+q+'"'+(q===selectedQuarter?' selected':'')+'>'+esc(quarterLabel(q))+'</option>').join('');
 }
 // The portal only groups fields returned by the existing sharing RPCs.
 let nextForecast=null,zTab='Resumen',historyRows=null,historyError='',historyTicket=0;
 const zTabs=['Resumen','Oportunidades','Clientes','Distribuidores','Crecimiento'];
 function zCounts(rows,key,title){
  const counts=new Map();
  for(const {data} of rows){
   const label=String(data?.[key]||'Sin clasificar');
   counts.set(label,1+(counts.get(label)||0));
  }
  return '<h3>'+title+'</h3>'+[...counts].sort((a,b)=>b[1]-a[1]).map(([label,n])=>
   '<div class="zt-bar"><span>'+esc(label)+'</span><meter min="0" max="'+rows.length+'" value="'+n+'"></meter><b>'+n+'</b></div>').join('');
 }
 let partnerAccess=null,portfolio=null;
 function partnerName(n){
  const key=String(n||'').trim().replace(/\s+/g,' ').toUpperCase();
  return key==='SATARA'?'SATARA SEGURIDAD':key;
 }
 // Solo el propietario solicita esta comparación. Nunca se mezcla con la respuesta del cliente.
 async function ownerRecords(auth=context){
  if(!auth?.owner)throw Error('Solo propietario');
  const result=[],session=generation;
  const keys=['country','sector','licenseStatus','users','endDate','renewalCloseDate','renewalAmount','accountRole','type','channelType','channelPartner','clientStatus','collaborationStatus','directoryAccountId','contacts','lastInteraction','stage','quoteStatus','closeDate','forecastCategory','sourcePartnerId','opportunityPurpose','amount','currency'];
  const projection=['id','name','project_id','kind',...keys.map(k=>k+':data->'+k)].join(',');
  for(let offset=0;;offset+=250){
   const page=await crmConnection.request('crm_records?project_id=eq.zentynel&kind=in.(client,opportunity,license)&select='+encodeURIComponent(projection)+'&order=id&limit=250&offset='+offset);
   if(session!==generation||!auth?.owner||!Array.isArray(page))throw Error('Sesión o respuesta no válida');
   for(const {id,name,kind,project_id,...data} of page){
    if(project_id==='zentynel'&&id)result.push({id,name,kind,project:project_id,data});
   }
   if(page.length<250)return result;
  }
 }
 function ownerBook(records,visible=null){
  const authorized=visible&&new Map(visible.map(r=>[r.id,r.data]));
  const groups=new Map();
  for(const {kind,id,name,data:d} of records){
   if(kind!=='client')continue;
   const partner=['Partner','Partner / distribuidor','Colaborador','Distribuidor','Proveedor'].includes(d.accountRole??d.type);
   const label=partnerName(partner?name:['Partner','Partner / distribuidor','Distribuidor','Colaborador'].includes(d.channelType)?d.channelPartner:'');
   if(!label)continue;
   const g=groups.get(label)||{name:label,active:false,accounts:new Set(),customers:new Set(),contacts:new Set(),contacted:new Set()};
   groups.set(label,g);
   if(partner){g.active ||= d.collaborationStatus==='Colaborador activo';continue;}
   const account=d.directoryAccountId||id;
   g.accounts.add(account);
   const fields=authorized?authorized.get(id):d;
   for(const k of ['country','sector']){
    const label=String(fields?.[k]||'').trim();
    if(!label)continue;
    const counts=g[k]??=new Map();
    if(!counts.has(label))counts.set(label,new Set());
    counts.get(label).add(account);
   }
   if(d.clientStatus==='Actual')g.customers.add(account);
   if(/^\d{4}-\d{2}-\d{2}/.test(d.lastInteraction))g.contacted.add(account);
   if(Array.isArray(d.contacts))d.contacts.forEach((c,i)=>{
    if(c&&(c.directoryContactId||c.email||c.firstName||c.name||c.mobile||c.phone))
     g.contacts.add(c.directoryContactId||String(c.email||'').trim().toLowerCase()||id+':'+i);
   });
  }
  const split=m=>Array.from(m||[],([label,set])=>({label,n:set.size}));
  return [...groups.values()].map(g=>({country:split(g.country),sector:split(g.sector),name:g.name,active:g.active,accounts:g.accounts.size,customers:g.customers.size,contacts:g.contacts.size,contacted:g.contacted.size}));
 }
 let privateReport=null,simulation=null,recipient='',privateError=false;
 const isSelf=a=>a.email.toLowerCase()===crmConnection.currentEmail?.()?.toLowerCase();
 function renderSimulation(){
  const {access,shares,docs,tools,emails,source}=simulation;
  const person=access.find(a=>a.email===recipient);
  applyReportBrand(true);
  const selector='<section class="card"><h1>Ver como cliente · Zentynel</h1><label>Destinatario<select id="simulate-person"><option value="">Selecciona un correo</option>'+access.map(a=>'<option '+(a===person?'selected ':'')+'value="'+esc(a.email)+'">'+esc(a.email)+'</option>').join('')+'</select></label><p>Simulación de permisos guardados. No incluye borradores ni histórico personal.</p></section>';
  if(!person){
   portfolio=null;plan27=null;recipient='';$('page').innerHTML=selector+(access.length?'':'<p>No hay otros destinatarios activos en Zentynel. Tu cuenta ya dispone de Mi informe.</p>');return;
  }
  const same=x=>x.email?.toLowerCase()===recipient.toLowerCase();
  const grants=new Map(shares.filter(x=>same(x)&&x.enabled===true).map(x=>[x.recordId,x.fields]));
  const visible=docs.filter(d=>d.project==='zentynel'&&grants.has(d.id)).map(d=>{
   const fields=grants.get(d.id).filter(k=>Object.hasOwn(labels,k)&&(person.financial===true||!['amount','currency','renewalAmount'].includes(k)));
   return {...d,data:Object.fromEntries(fields.filter(k=>d.data?.[k]!=null).map(k=>[k,d.data[k]]))};
  });
  const ids=new Set(visible.filter(r=>r.kind==='client').map(r=>r.id));
  portfolio=emails?.includes(recipient.toLowerCase())&&source?ownerBook(source.filter(r=>ids.has(r.id)),visible):null;
  plan27=tools?.rules?.some(r=>same(r)&&r.project==='zentynel'&&r.strategy===true)?tools.plan:null;
  const panel=dashboards.find(x=>x.project==='zentynel');
  const finance=person.financial===true&&panel?.financial===true;
  const currencies=[...new Set(['EUR',...annualCurrencies(),...(panel?.amounts||[]).map(x=>x.currency),...visible.map(r=>r.data.currency)].filter(c=>/^[A-Z]{3}$/.test(c)))];
  if(!currencies.includes(selectedCurrency))selectedCurrency='EUR';
  const options='<div class="portal-selectors"><label>Trimestre<select id="portal-quarter">'+quarterOptions()+'</select></label>'+(finance?'<label>Moneda<select id="portal-currency">'+currencies.map(c=>'<option '+(c===selectedCurrency?'selected':'')+'>'+c+'</option>').join('')+'</select></label>':'')+'</div>';
  $('page').innerHTML=selector+options+(panel?zReport({...panel,financial:finance},visible):'<p>Resumen no disponible.</p>');
 }
 function zPartners(deals,financial,book=null,internal=false){
  const base=new Map((book||[]).map(b=>[partnerName(b.name),b]));
  const year=selectedQuarter.slice(0,4),quarter=selectedQuarter.slice(-2);
  const groups=new Map(),seen=new Set();
  let unlinked=0,undated=0,unnamed=0;
  for(const record of deals){
   const d=record.data;
   if(!d||d.opportunityPurpose==='collaboration'||['Cierre perdido','En pausa'].includes(d.stage)||d.quoteStatus==='Rechazado'||d.channelType==='Venta directa')continue;
   if(record.id&&seen.has(record.id))continue;
   if(record.id)seen.add(record.id);
   const name=partnerName(d.channelPartner);
   if(!name){unnamed++;continue;}
   const date=String(d.closeDate||'');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date){undated++;continue;}
   const won=d.stage==='Cierre ganado',current='T'+Math.ceil(Number(date.slice(5,7))/3)===quarter;
   if(date.slice(0,4)!==year||(!current&&!won))continue;
   if(!d.sourcePartnerId)unlinked++;
   const key=d.sourcePartnerId?'id:'+d.sourcePartnerId:'name:'+name;
   const row=groups.get(key)||{name,n:0,annual:0,sold:0,probable:0,possible:0};
   groups.set(key,row);
   const value=Number(d.amount),priced=financial&&value>0&&Number.isFinite(value)&&d.currency===selectedCurrency;
   if(won){
    if(!priced){row.missingAnnual=true;if(current)row.missingSold=true;}
    else{row.annual+=value;if(current)row.sold+=value;}
    continue;
   }
   row.n++;
   if(!d.stage||!priced||!['Probable','Posible','Fuera de previsión'].includes(d.forecastCategory))row.partial=true;
   else if(d.forecastCategory==='Probable')row.probable+=value;
   else if(d.forecastCategory==='Posible')row.possible+=value;
  }
  const names=new Set([...groups.values()].map(g=>g.name));
  for(const [name,b] of base)if(!names.has(name)&&(b.accounts||b.contacts||b.customers||b.contacted))groups.set(name,{name,n:0});
  const amount=v=>v==null?'—':esc(money(v,selectedCurrency));
  const rows=[...groups.values()].sort((a,b)=>(b.annual||0)-(a.annual||0)||b.n-a.n).map(g=>{
   const b=base.get(g.name);
   const ratio=b?.accounts?(100*b.customers/b.accounts).toLocaleString('es-ES',{maximumFractionDigits:1})+' %':'';
   const conversion=ratio?'<b>'+esc(b.customers)+' de '+esc(b.accounts)+'</b> · '+ratio+'<meter aria-label="Conversión" max="'+Number(b.accounts)+'" value="'+Number(b.customers)+'"></meter>':'—';
   const cell=(title,v)=>'<td data-label="'+title+'">'+v+'</td>';
   const breakdown=(title,items)=>items?.length?'<div class="split57"><b>'+title+'</b>'+[...items].sort((a,b)=>b.n-a.n).map(v=>'<span>'+esc(v.label)+' · '+esc(v.n)+'</span>').join('')+'</div>':'';
   const geo=breakdown('País',b?.country)+breakdown('Sector',b?.sector);
   const details=b?'<details><summary>'+(geo?'Desglose de cuentas':'Contactos')+'</summary>'+geo+esc(b.contacts)+' identificados · '+esc(b.contacted)+' cuentas contactadas</details>':'';
   return '<tr class="card"><th scope="row"><h4>'+esc(g.name)+'</h4>'+details+'</th>'+
    cell('Abiertas',g.n)+cell('Clientes / cuentas',conversion)+(financial?
    cell('Vendido '+year,amount(g.missingAnnual?null:g.annual))+cell('Vendido '+quarter,amount(g.missingSold?null:g.sold))+
    cell('Probable '+quarter,amount(g.partial?null:g.probable))+cell('En evaluación',amount(g.partial?null:g.possible)):'')+'</tr>';
  });
  return '<section class="channel57"><h3>Distribuidores · '+esc(quarterLabel(selectedQuarter))+'</h3>'+
   (rows.length?'<div class="scroll"><table><thead><tr><th>Distribuidor</th><th>Abiertas</th><th>Clientes / cuentas</th>'+(financial?'<th>Vendido '+year+'</th><th>Vendido '+quarter+'</th><th>Probable '+quarter+'</th><th>En evaluación</th>':'')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>':'<p>Sin actividad visible para este periodo.</p>')+
   '<details class="criteria57"><summary>Cómo se calcula'+(unlinked||unnamed||undated?' · Revisar atribución':'')+'</summary><p>Cartera actual sin filtro de fechas. Ventas por fecha de cierre de las fichas visibles. Probables y en evaluación solo incluyen abiertas del trimestre. El guion indica datos insuficientes o sin desglose en la moneda elegida.</p>'+
   (unlinked?'<p>Agrupadas por nombre sin identificador · '+unlinked+'</p>':'')+
   (unnamed||undated?'<p>Sin distribuidor visible · '+unnamed+' · Sin fecha válida · '+undated+'</p>':'')+'</details></section>';
 }
 let annualPeriods=[];
 function annualCurrencies(){
  return annualPeriods.flatMap(f=>Array.isArray(f?.currencies)?f.currencies.map(c=>c?.currency):[]);
 }
 function periodStrip(){
  const year=selectedQuarter.slice(0,4),q=selectedQuarter.slice(-2);
  const valid=n=>(typeof n==='number'||typeof n==='string'&&n.trim()!=='')&&Number.isFinite(Number(n));
  const pending=f=>Number(f?.missingCount)>0||Number(f?.undatedCount)>0;
  const values=annualPeriods.map(f=>{
   if(!Array.isArray(f?.currencies))return null;
   const entry=f.currencies.find(c=>c?.currency===selectedCurrency);
   if(entry)return entry;
   // Una respuesta válida sin movimientos en esta moneda es distinta de un fallo de lectura.
   if(!pending(f)&&f.currencies.every(c=>/^[A-Z]{3}$/.test(c?.currency)))return {won:0,base:0,optimistic:0};
   return null;
  });
  const current=values[Number(q[1])-1];
  const known=values.filter(v=>valid(v?.won));
  const complete=known.length===4&&!annualPeriods.some(pending);
  const annual=known.length?known.reduce((sum,v)=>sum+Math.round(Number(v.won)*100),0)/100:null;
  const amount=n=>valid(n)?esc(money(n,selectedCurrency)):'—';
  const item=(label,n)=>'<div><small>'+label+'</small><strong>'+amount(n)+'</strong></div>';
  const breakdown=values.map((v,i)=>'T'+(i+1)+' · '+amount(v?.won)+(pending(annualPeriods[i])?' (datos pendientes)':'')).join(' &nbsp; / &nbsp; ');
  const title=complete?'Total vendido ':known.length?'Vendido parcial ':'Sin datos ';
  return '<aside class="period57" aria-label="Total Zentynel">'+item('Zentynel · '+title+year,annual)+item('Vendido '+q,current?.won)+item('Previsión '+q,current?.base)+(zTab==='Resumen'?item('Previsión '+quarterLabel(afterQuarter(selectedQuarter)),nextForecast?.currencies?.find(c=>c.currency===selectedCurrency)?.base):item('Escenario optimista '+q,current?.optimistic))+'</aside>'+
   '<details class="criteria57"><summary>Ver ventas por trimestre · '+esc(selectedCurrency)+(complete?'':' · Año incompleto · '+known.length+' de 4 trimestres con importe')+'</summary><p>'+breakdown+'</p><p>Ventas ganadas sin IVA, incluidas las directas. No indica cobros. La previsión incluye lo vendido y lo probable. El escenario optimista añade lo que está en evaluación. Un guion indica que falta información.</p></details>';
 }
 let published=null,previewCut=null,publicationMessage='',publicationTicket=0;
 function clearPublications(){
  publicationTicket++;published=null;previewCut=null;publicationMessage='';
 }
 function publishedSection(financial){
  const owner=context?.owner===true&&financial;
  const notice='<p role="status">'+esc(publicationMessage)+'</p>';
  if(!published)return '<h3>Informes publicados</h3>'+notice;
  const done=published.some(r=>r.month===localToday.slice(0,7));
  const controls=!owner||done||publicationMessage==='Consultando…'?'':previewCut?
   '<div class="card"><h3>Vista previa · '+esc(previewCut.month)+'</h3>'+
   '<p>'+esc(previewCut.metrics.clients)+' cuentas · '+esc(previewCut.metrics.opportunities)+' oportunidades · '+esc(previewCut.metrics.renewals)+' renovaciones</p>'+
   previewCut.currencies.map(c=>'<p>'+esc(c.currency)+' · Vendido '+esc(money(c.won,c.currency))+' · Previsto '+esc(money(c.base,c.currency))+' · En evaluación '+esc(money(c.optimistic,c.currency))+'</p>').join('')+
   '<p>Todos los usuarios con acceso al resumen de Zentynel podrán ver los indicadores. Solo quienes tengan permiso financiero verán importes. Este resumen no incluye fichas ni distribuidores.</p><button class="primary" data-publish="publish">Publicar informe</button> <button data-publish="cancel">Cancelar</button></div>':
   '<button class="primary" data-publish="preview">Revisar cierre del mes actual</button>';
  return '<h3>Informes publicados · Zentynel</h3><p>Los importes representan el trimestre en la fecha de cada cierre. No se suman los meses.</p>'+notice+controls+
   (published.length?historyTable(published,financial):'<p>Aún no hay cierres publicados.</p>');
 }
 async function publication(action){
  const ticket=++publicationTicket,session=generation;
  const expected=previewCut;
  if(action==='cancel'){previewCut=null;publicationMessage='';renderClient();return;}
  if(action==='publish'&&(!expected||!confirm('¿Publicar el resumen de '+expected.month+' para Zentynel? El cierre será definitivo.')))return;
  publicationMessage='Consultando…';
  previewCut=null;
  renderClient();
  try{
   const data=await rpc('zt_published_v1',{p_action:action,p_expected:action==='publish'?expected:null});
   if(ticket!==publicationTicket||session!==generation)return;
   if(action==='preview'){
    if(!data?.month||!data?.metrics||!Array.isArray(data.currencies))throw Error();
    previewCut=data;
   }else{
    if(!Array.isArray(data))throw Error();
    published=data;
   }
   publicationMessage=action==='publish'?'Informe publicado.':'';
  }catch{
   if(ticket!==publicationTicket||session!==generation)return;
   published=null;
   publicationMessage=action==='list'?'Cierres compartidos no disponibles.':'No se pudo confirmar la operación. Vuelve a abrir Histórico y comprueba el mes antes de continuar.';
  }
  if(!admin&&zTab==='Histórico')renderClient();
 }
 function historyTable(historyRows,financial){
  const periods=new Map();
  const lines=historyRows.map(r=>{
   const q=r.month.slice(0,4)+'-T'+Math.ceil(Number(r.month.slice(5))/3);
   if(!periods.has(q))periods.set(q,[]);
   periods.get(q).push(r);
   const c=financial?r.currencies?.find(a=>a.currency===selectedCurrency):null;
   return '<tr><th>'+esc(r.month)+'</th><td>'+esc(new Date(r.captured).toLocaleDateString('es-ES',{timeZone:'Europe/Madrid'}))+'</td>'+
    [r.metrics.opportunities,r.metrics.clients,r.metrics.renewals].map(x=>'<td>'+esc(x??'—')+'</td>').join('')+
    (financial?['won','base','optimistic'].map(k=>'<td>'+(c?.[k]!=null?esc(money(c[k],selectedCurrency)):'—')+'</td>').join(''):'')+'</tr>';
  });
  const table=body=>'<div class="scroll"><table><thead><tr><th>Mes</th><th>Guardado</th><th>Oportunidades</th><th>Cuentas</th><th>Renovaciones</th>'+(financial?'<th>Vendido</th><th>Previsto</th><th>En evaluación</th>':'')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
  const quarterly=[...periods].filter(([,rs])=>rs.length===3).map(([q,rs])=>'<details class="portal-fold"><summary>'+esc(quarterLabel(q))+'</summary>'+table(rs.map(r=>lines[historyRows.indexOf(r)]).reverse().join(''))+'</details>').join('');
  return table(lines.join(''))+'<h3>Trimestres con tres cortes</h3>'+(quarterly||'<p>Se mostrarán al guardar los tres meses del trimestre.</p>');
 }
 function zHistory(financial){
  return publishedSection(financial)+'<hr><h3>Histórico personal</h3>'+
   (historyRows===null?'<p role="status">'+esc(historyError||'Consultando histórico personal…')+'</p>':
   '<p>Estos cortes solo son visibles para ti.</p>'+
   (historyRows.some(r=>r.month===localToday.slice(0,7))?'<p>Ya tienes un corte de este mes.</p>':'<button type="button" id="zt-save">Guardar corte del mes actual</button>')+
   (historyRows.length?historyTable(historyRows,financial):'<p>Aún no hay cortes personales.</p>'));
 }
 let promo59=null,promoScope='quarter',promoIds=null,promoVersion=0;
 function promoChart59(){
  if(!promo59||!Array.isArray(promo59.rows))return '';
  const choices=promo59.campaigns||[];
  const order=[['pending','Sin respuesta'],['positive','Interesadas'],['active','Activadas'],['negative','Rechazadas']];
  // La consulta 59 ya agrupa por cuenta antes de devolver los estados históricos.
  const groups=new Map();
  for(const entry of promo59.rows){
   const state=entry.state==='accepted'?'positive':entry.state==='paid'?'active':entry.state;
   const row=groups.get(state)||{state,accounts:0,seats:null,unknown:0};
   row.accounts+=Number(entry.accounts);
   row.unknown+=Number(entry.unknown??(entry.seats==null?entry.accounts:0));
   if(entry.seats!=null)row.seats=(row.seats??0)+Number(entry.seats);
   groups.set(state,row);
  }
  const rows=[...groups.values()];
  if(!rows.length&&!choices.length&&!promo59.available)return '';
  const sales=context?.owner&&!simulation&&rows.length?'<div class="paid60"><b>Primera venta posterior al envío · '+(Number.isInteger(promo59.sales)?promo59.sales+' cuentas':'No disponible')+'</b><br><small>Solo para ti. Cuentas activadas con una primera venta registrada de importe positivo. No indica cobro ni demuestra que la campaña causara la venta.</small></div>':'';
  const max=Math.max(1,...rows.map(r=>Number(r.accounts)));
  const options=[['quarter',quarterLabel(selectedQuarter)],['year',selectedQuarter.slice(0,4)],['all','Acumulado']];
  const pick=choices.length?'<details><summary>Filtrar campañas · solo para ti</summary>'+choices.map(c=>'<label><input type="checkbox" name="promo59" value="'+esc(c.id)+'" '+(!promoIds||promoIds.includes(c.id)?'checked':'')+'> '+esc(c.name)+'</label>').join('')+'<button type="button" id="apply59">Aplicar selección</button></details>':'';
  return '<section class="promo59"><header><h3>Estrategia 2027 · Licencias gratuitas</h3><select id="promo-period" aria-label="Periodo de campañas">'+options.map(([k,label])=>'<option value="'+k+'" '+(promoScope===k?'selected':'')+'>'+esc(label)+'</option>').join('')+'</select></header>'+pick+
   (rows.length?'<div class="grid59"><span>Estado actual</span><span></span><small>Cuentas</small><small>Usuarios ofrecidos</small></div>'+order.map(([state,title])=>{
    const r=rows.find(x=>x.state===state);

    return '<div class="grid59 '+state+'"><span>'+title+'</span><meter aria-label="'+title+'" max="'+max+'" value="'+Number(r?.accounts||0)+'"></meter><b>'+Number(r?.accounts||0)+'</b><b>'+(!r?'0':r.seats==null?'—':Number(r.seats).toLocaleString('es-ES')+(r.unknown?'*':''))+'</b></div>';
   }).join(''):'<p>Sin envíos confirmados en esta selección.</p>')+
   sales+'<small>Una cuenta por su fase más avanzada entre los envíos del periodo. Usuarios ofrecidos por cuenta, sin sumar contactos. — Sin dato. * Parcial.</small></section>';
 }
 async function refreshPromo59(){
  const version=++promoVersion,session=generation;
  const period=promoScope==='all'?'all':promoScope==='year'?selectedQuarter.slice(0,4):selectedQuarter;
  try{
   const result=await rpc('kt_campaign59',{p_action:'report',p_period:period,p_shared:Boolean(simulation),p_ids:promoIds});
   if(version!==promoVersion||session!==generation||!crmConnection.isSignedIn())return;
   if(context?.owner&&!simulation&&result?.rows?.length){
    result.sales=await rpc('kt_promo_sales60',{p_period:period,p_ids:promoIds}).catch(()=>null);
    if(version!==promoVersion||session!==generation||!crmConnection.isSignedIn())return;
   }
   promo59=result;
   if(zTab==='Resumen'){
    const target=$('page').querySelector('.compact59');
    if(target){$('page').querySelector('.promo59')?.remove();target.insertAdjacentHTML('afterend',promoChart59());}
   }
  }catch{
   if(version===promoVersion&&session===generation){
    promo59=null;
    const panel=$('page').querySelector('.promo59');
    if(panel)panel.textContent='No se pudieron consultar las campañas. Pulsa Actualizar.';
   }
  }
 }
 document.addEventListener('change',e=>{
  if(e.target.id==='promo-period'){promoScope=e.target.value;refreshPromo59();}
 });
 document.addEventListener('click',e=>{
  if(e.target.id!=='apply59'||!context?.owner||simulation)return;
  const boxes=[...$('page').querySelectorAll('input[name=promo59]')];
  const checked=boxes.filter(b=>b.checked).map(b=>b.value);
  promoIds=checked.length===boxes.length?null:checked;
  refreshPromo59();
 });
 function compact59(panel,finance){
  const quarterly=annualPeriods.map(f=>f?.currencies?.find(x=>x.currency===selectedCurrency));
  const top=Math.max(1,...quarterly.flatMap(c=>[Number(c?.won)||0,Number(c?.base)||0]));
  const graph=finance?'<article><h3>Ventas por trimestre</h3><small>■ Vendido　<span>■ Cierre probable</span>　· Total previsto</small>'+quarterly.map((c,i)=>{
   const won=Number(c?.won),base=Number(c?.base);
   const ok=c?.won!=null&&c?.base!=null&&Number.isFinite(won)&&Number.isFinite(base)&&base>=won&&won>=0;
   return '<div class="q59"><b>T'+(i+1)+'</b><svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true">'+(ok?'<rect width="'+(100*won/top)+'" height="8" fill="#08796f"/><rect x="'+(100*won/top)+'" width="'+(100*(base-won)/top)+'" height="8" fill="#94d5c1"/>':'')+'</svg><b>'+ (ok?esc(money(base,selectedCurrency)):'—')+'</b></div>';
  }).join('')+'</article>':'';
  const stats=[['Cuentas',panel.clients,'Clientes'],['Oportunidades abiertas',panel.opportunities,'Oportunidades'],['Vencen en 90 días',panel.due90,'Clientes'],['Acciones esta semana',panel.actionsWeek,'']];
  return '<div class="compact59">'+graph+'<article><h3>Actividad comercial</h3>'+stats.map(([name,value,tab])=>{
   const tag=tab?'button':'div';
   return '<'+tag+' class="stat59"'+(tab?' type="button" data-jump59="'+tab+'"':'')+'>'+name+'<b>'+esc(value??'—')+(tab?'　›':'')+'</b></'+tag+'>';
  }).join('')+'</article></div>';
 }
 function zReport(panel,visible){
  const internal=context?.owner&&!simulation&&privateReport!==null&&['Clientes','Oportunidades','Distribuidores'].includes(zTab);
  const own=internal?privateReport.map(r=>({...r,data:Object.fromEntries(Object.entries(r.data).filter(([k,v])=> (labels[k]||['channelType','opportunityPurpose','sourcePartnerId'].includes(k))&&v!=null&&(panel.financial||!['amount','currency','renewalAmount'].includes(k))))})):visible.filter(r=>r.project==='zentynel');
  const clients=own.filter(r=>r.kind==='client'),deals=own.filter(r=>r.kind==='opportunity');
  const finance=panel.financial===true;
  const tabs=[...zTabs.filter(t=>finance||t!=='Crecimiento'),...(plan27?['Estrategia 2027']:[]),...(simulation?[]:['Histórico'])];
  if(!tabs.includes(zTab))zTab='Resumen';
  const list=rows=>'<div class="portal-records">'+rows.map(card).join('')+'</div>';
  let body='';
  if(zTab==='Resumen'){
   body=compact59(panel,finance)+promoChart59()+'<details class="criteria57"><summary>Ver indicadores y detalle comercial</summary>'+dashboard(panel,finance,Boolean(simulation),true)+'</details>';
  }
  if(zTab==='Oportunidades')body='<h3>Oportunidades compartidas</h3>'+(deals.length?zCounts(deals,'stage','Estado comercial')+list(deals):'<p>Sin fichas compartidas.</p>');
  if(zTab==='Clientes')body='<h3>Cuentas compartidas</h3>'+(clients.length?zCounts(clients,'country','País')+zCounts(clients,'sector','Sector')+list(clients):'<p>Sin fichas compartidas.</p>')+'<h3>Renovaciones compartidas</h3>'+list(own.filter(r=>r.kind==='license'));
  if(zTab==='Distribuidores')body=zPartners(deals,finance,internal?ownerBook(privateReport):portfolio,internal);
  if(zTab==='Crecimiento')body=potentialPanel(panel,Boolean(simulation));
  if(zTab==='Estrategia 2027')body=strategyView(plan27,partnerCount);
  if(zTab==='Histórico')body=zHistory(finance);
  if(['Clientes','Oportunidades','Distribuidores'].includes(zTab)){
   if(internal)body=body.replaceAll(' compartidas</h3>',' del CRM</h3>').replaceAll('Sin fichas compartidas.','Sin fichas en el CRM.');
   if(privateError&&!simulation)body='<p role="alert">No se pudo leer el CRM. Pulsa Actualizar para reintentar.</p>';
  }
  return '<section class="zt-report"><div class="zt-tabs">'+tabs.map(t=>'<button type="button" data-zt="'+t+'" aria-pressed="'+(t===zTab)+'">'+t+'</button>').join('')+'<button type="button" id="zt-print">Imprimir / PDF</button></div>'+(finance?periodStrip():'')+'<div class="zt-content">'+body+'</div></section>';
 }
 async function readHistory(save){
  const ticket=++historyTicket,session=generation;
  try{
   const data=await rpc('zt_history_v1',{p_save:save});
   if(ticket!==historyTicket||session!==generation)return;
   if(!Array.isArray(data))throw Error();
   historyRows=data;historyError='';
  }catch{
   if(ticket!==historyTicket||session!==generation)return;
   historyRows=null;historyError='Histórico no disponible. Comprueba el acceso y la instalación del módulo de histórico.';
  }
  if(!admin&&zTab==='Histórico')renderClient();
 }
 document.addEventListener('click',e=>{
  const command=e.target.closest('[data-publish]');
  if(command){publication(command.dataset.publish);return;}
  if(e.target.closest('#zt-print'))return window.print();
  if(e.target.closest('#zt-save')){
   if(confirm('¿Guardar los indicadores actuales de Zentynel como corte personal de este mes? No podrá sustituirse.')){
    e.target.disabled=true;readHistory(true);
   }
   return;
  }
  const button=e.target.closest('[data-zt],[data-jump59]');
  if(!button)return;
  clearPublications();
  historyTicket++;historyRows=null;historyError='';
  zTab=button.dataset.zt||button.dataset.jump59;
  renderClient();
  if(zTab==='Histórico'){readHistory(false);publication('list');}
 });
 function renderClient(){
  if(simulation)return renderSimulation();
  const visible=records.filter(r=>filter?r.project===filter:!archivedProjects.has(r.project)),panels=dashboards.filter(p=>filter?p.project===filter:!archivedProjects.has(p.project));
  const available=[...new Set([...dashboards.map(p=>p.project),...records.map(r=>r.project)])];
  applyReportBrand((panels.length>0||visible.length>0)&&[...panels,...visible].every(p=>p.project==='zentynel')||filter==='zentynel');
  const zOnly=panels.length===1&&panels[0].project==='zentynel'&&visible.every(r=>r.project==='zentynel');
  if(!zOnly&&zTab!=='Resumen'){
   clearPublications();historyTicket++;historyRows=null;historyError='';zTab='Resumen';
  }
  const financial=panels.some(p=>p.financial);
  const currencies=[...new Set(panels.filter(p=>p.financial).flatMap(p=>[...(p.project==='zentynel'?annualCurrencies():[]),...(p.amounts||[]).map(a=>a.currency),...(forecasts.find(f=>f.project===p.project)?.currencies||[]).map(a=>a.currency)]))].filter(c=>/^[A-Z]{3}$/.test(c));
  if(currencies.length&&!currencies.includes(selectedCurrency))selectedCurrency=currencies.includes('EUR')?'EUR':currencies[0];
  const choices=currencies.length?currencies:['EUR'];
  $('page').innerHTML='<div class="portal-toolbar"><div><h1>'+(context.owner&&zOnly?'Mi informe · Zentynel':'Resumen comercial')+'</h1><p>'+(context.owner&&zOnly?'Vista privada del CRM · Solo para ti':'Información compartida · solo lectura')+'</p></div><div class="portal-selectors"><label>Proyecto<select id="portal-project"><option value="">Todos</option>'+available.map(p=>'<option value="'+esc(p)+'"'+(p===filter?' selected':'')+'>'+esc((projects[p]||p)+(archivedProjects.has(p)?' · Archivado':''))+'</option>').join('')+'</select></label>'+(financial?'<label>Trimestre<select id="portal-quarter">'+quarterOptions()+'</select></label><label>Moneda<select id="portal-currency">'+choices.map(c=>'<option value="'+esc(c)+'"'+(c===selectedCurrency?' selected':'')+'>'+esc(c)+'</option>').join('')+'</select></label>':'')+'</div></div><p id="portal-status" role="status"></p>'+panels.map(p=>zOnly?zReport(p,visible):dashboard(p)).join('')+(visible.length&&!(zOnly&&zTab!=='Resumen')?'<details class="portal-fold"><summary>Fichas compartidas individualmente ('+visible.length+')</summary><div class="portal-records">'+visible.map(card).join('')+'</div></details>':'')+(!panels.length&&!visible.length?'<div class="card"><h2>Todavía no tienes proyectos compartidos</h2><p>La información aparecerá cuando tengas acceso.</p></div>':'')+'<p class="portal-footer">'+(financial?'Sin IVA · Escenarios acumulados · Potencial fuera de previsión · ':'')+'Monedas sin conversión</p>';
 }
 function projectAccessForm(){
  return '<div class="card"><h2>Compartir el resumen de un proyecto</h2><p>Autoriza a varias personas de una vez. Verán los contadores y el resumen de todas las fichas actuales y futuras de ese proyecto. No recibirán las fichas, contactos ni notas internas.</p><form id="project-access-form"><div class="fields"><label class="wide">Emails del equipo<textarea name="emails" required placeholder="persona1@empresa.com&#10;persona2@empresa.com"></textarea><small>Un email por línea, separados por coma o punto y coma. Las cuentas deben existir en Supabase Authentication.</small></label><label>Proyecto<select name="project" id="summary-project" required>'+projectAdmin.projects.map(p=>'<option value="'+esc(p.id)+'"'+(p.id==='zentynel'?' selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select></label></div><div class="share-fields"><label><input type="checkbox" name="financial" id="summary-financial">Incluir importes agregados</label></div><h3>Vista previa del resumen compartido</h3><div id="project-preview"></div><p id="project-access-error" class="error" role="alert"></p><button class="primary" type="submit">Compartir resumen con el equipo</button></form></div><section class="card"><h2>Personas con acceso al resumen</h2><div class="scroll"><table><thead><tr><th>Email</th><th>Proyecto</th><th>Importes</th><th>Estado</th><th>Acción</th></tr></thead><tbody>'+projectAdmin.access.map((a,i)=>'<tr><td>'+esc(a.email)+'</td><td>'+esc(projects[a.project]||a.project)+'</td><td>'+esc(a.financial?'Incluidos':'Ocultos')+'</td><td>'+esc(a.enabled?'Activo':'Retirado')+'</td><td><button type="button" data-edit-project="'+i+'">Modificar</button> '+(a.enabled?'<button type="button" data-revoke-project="'+i+'">Retirar</button>':'')+'</td></tr>').join('')+'</tbody></table></div><details class="editor-section"><summary>Historial de permisos del resumen</summary><ul>'+projectAdmin.history.map(h=>'<li>'+esc(new Date(h.changedAt).toLocaleString('es-ES')+' · '+h.email+' · '+(projects[h.project]||h.project)+' · '+(h.enabled?'Activo':'Retirado')+' · Importes '+(h.financial?'incluidos':'ocultos'))+'</li>').join('')+'</ul></details></section>';
 }
 function summaryPreview(){
  const panel=dashboards.find(p=>p.project===$('summary-project')?.value);
  if($('project-preview'))$('project-preview').innerHTML=panel?dashboard(panel,$('summary-financial').checked,true):'Selecciona un proyecto.';
 }
 let setup=null,plan27=null,partnerCount=0;
 const accessKey=a=>JSON.stringify([a.project,a.email.toLowerCase().trim()]);
 const pendingRules=new Map();
 let activeAccess='',verifiedRule=null;
 const draftKey='kt-portal-drafts-51';
 function sessionDrafts(){
  try{return new Map(JSON.parse(sessionStorage.getItem(draftKey)||'[]'));}catch{return new Map();}
 }
 function storeDraft(key,value){
  try{
   const drafts=sessionDrafts();
   if(value)drafts.set(key,value);else drafts.delete(key);
   sessionStorage.setItem(draftKey,JSON.stringify([...drafts]));
   return true;
  }catch{return false;}
 }
 function installReportTools(){
  const recipients=projectAdmin.access.filter(x=>x.enabled&&!isSelf(x));
  const area=document.createElement('section');area.className='card';
  $('page').prepend(area);
  const add=document.createElement('button');
  add.type='button';add.id='add-emails';add.className='primary';add.textContent='＋ Añadir correos al informe';
  add.onclick=()=>{
   const form=$('project-access-form');
   if(!form.elements.emails.value.trim()){
    const current=recipients[Number($('rule-person')?.value)];
    if(current)form.elements.project.value=current.project;
    form.elements.financial.checked=false;
    summaryPreview();
   }
   form.scrollIntoView({block:'start'});
   form.elements.emails.focus({preventScroll:true});
  };
  if($('project-access-form'))area.before(add);
  area.innerHTML='<h2>Preparar el informe del cliente</h2>'+(!setup?'<p>La automatización requiere la consulta 47. Los permisos actuales se mantienen.</p>':'')+
    (recipients.length?'<label>Acceso activo<select id="rule-person">'+recipients.map((x,i)=>'<option value="'+i+'">'+esc(x.email+' · '+x.project)+'</option>').join('')+'</select></label><div id="rule-config"></div><div id="rule-preview"></div>':'Añade el correo del cliente. Para ver tus datos entra en Mi informe sin darte permisos.');
  if(!recipients.length)return;
  const person=$('rule-person');
  const previous=recipients.findIndex(x=>accessKey(x)===activeAccess);
  if(previous>=0)person.value=String(previous);
  function refresh(){
   const a=recipients[Number($('rule-person').value)];
   const key=activeAccess=accessKey(a);
   const same=x=>x.email?.toLowerCase()===a.email.toLowerCase();
   const rule=setup?.rules?.find(x=>same(x)&&x.project===a.project);
   const config=$('rule-config');
   const keys=['country','sector','stage','closeDate','quoteStatus','licenseStatus','users','endDate','renewalCloseDate',...(a.project==='zentynel'?['channelPartner','forecastCategory']:[]),...(a.financial?['amount','currency','renewalAmount']:[])];
   const input=k=>'<label><input type="checkbox" value="'+k+'" '+(rule?.fields.includes(k)?'checked':'')+'> '+esc(labels[k])+'</label>';
   config.innerHTML='<h3>Fichas actuales y futuras</h3><p>Revisa las excepciones antes de guardar. Los campos seleccionados se compartirán al guardar y al actualizar el portal como propietario. Incluye nombres, proyectos, tipos y fechas de actualización. Las excepciones individuales tienen prioridad. Comprueba los nombres antes de autorizar.</p><div class="fields">'+keys.map(input).join('')+'</div>'+
    (a.project==='zentynel'?'<label><input id="allow-plan" type="checkbox" '+(rule?.strategy?'checked':'')+'> Mostrar plan estratégico 2027 (incluye el caso de México)</label>':'')+
    (setup?'<button type="button" id="rule-draft">Guardar borrador</button> <button type="button" id="rule-reset">Descartar borrador</button> <button type="button" id="rule-save">Autorizar y compartir</button> '+(rule?'<button id="rule-stop">Retirar automatización y sus accesos</button>':''):'');
   config.insertAdjacentHTML('beforeend','<p class="sub">El borrador solo se guarda en esta pestaña hasta cerrar la sesión. Autorizar y compartir cambia los permisos del destinatario.</p><p id="rule-status" role="status"></p>');
   const status=$('rule-status');
   const chosen=()=>[...config.querySelectorAll('input:checked:not(#allow-plan)')].map(x=>x.value);
   let previewRecords=null;
   const allowedBook=a.project==='zentynel'&&partnerAccess?.includes(a.email.toLowerCase());
   if(allowedBook)ownerRecords().then(rows=>{
    if(status.isConnected){previewRecords=rows;show();}
   }).catch(()=>{if(status.isConnected){previewRecords=false;show();}});
   function show(){
    const visible=[],issues=[];
    for(const doc of admin.records.filter(d=>d.project===a.project&&kinds[d.kind])){
     const grant=admin.shares.find(x=>same(x)&&x.recordId===doc.id);
     const d=doc.data||{};
     const manual=grant&&(!rule?.managed[doc.id]||!grant.enabled||JSON.stringify(grant.fields)!==JSON.stringify(rule.managed[doc.id]));
     const fields=manual?grant.fields:chosen().filter(k=>(doc.kind==='client'?['country','sector']:doc.kind==='license'?['licenseStatus','users','endDate','renewalCloseDate','renewalAmount','currency']:['stage','closeDate','quoteStatus','amount','currency','forecastCategory','channelPartner']).includes(k)&&(!['forecastCategory','channelPartner'].includes(k)||Object.hasOwn(d,k)));
     const required=doc.kind==='client'?['country','sector']:doc.kind==='license'?['users','endDate','licenseStatus']:['stage','closeDate',...(a.project==='zentynel'?['forecastCategory']:[]),...(a.financial?['amount','currency']:[])];
     const missing=required.filter(k=>!String(d[k]??'').trim()||(['amount','users'].includes(k)&&!(Number(d[k])>0)));
     if(missing.length)issues.push('<li><a href="../?record='+encodeURIComponent(doc.id)+'">'+esc(doc.name)+'</a> · '+missing.map(k=>labels[k]).join(', ')+'</li>');
     if(manual?!grant.enabled:!fields.length)continue;
     visible.push({...doc,data:Object.fromEntries(fields.filter(k=>labels[k]).map(k=>[k,d[k]]))});
    }
    const proposed=new Set(visible.filter(r=>r.kind==='client').map(r=>r.id));
    const clientIds=new Set(admin.records.filter(r=>r.kind==='client'&&r.project===a.project).map(r=>r.id));
    const actual=admin.shares.filter(x=>same(x)&&x.enabled&&clientIds.has(x.recordId)).length;
    const book=Array.isArray(previewRecords)?ownerBook(previewRecords.filter(r=>proposed.has(r.id)),visible):null;
    const sharedIds=new Set(admin.shares.filter(x=>same(x)&&x.enabled).map(x=>x.recordId));
    const details=['opportunity','license'].map(kind=>{
     const count=admin.records.filter(d=>d.project===a.project&&d.kind===kind&&sharedIds.has(d.id)).length;
     const proposedCount=visible.filter(d=>d.kind===kind).length;
     return (kind==='license'?'Licencias':'Oportunidades')+' · '+count+' compartidas · '+proposedCount+' en la propuesta';
    });
    const diagnostic='<p>'+details.join('<br>')+'</p><p><strong>Cuentas ya compartidas · '+actual+' · Cuentas en la propuesta · '+proposed.size+'</strong></p><p>'+
     (!partnerAccess?'No se pudo comprobar el permiso de cartera.':!allowedBook?'Cartera sin autorizar para este destinatario.':!proposed.size?'La cartera está autorizada pero faltan cuentas en la propuesta. Revisa País o Sector y las excepciones individuales antes de compartir.':previewRecords===false?'No se pudo comprobar la cartera del CRM.':!book?'Calculando cartera…':'Cartera estimada según las cuentas de la propuesta.')+'</p>';
    const panel=dashboards.find(x=>x.project===a.project);
    $('rule-preview').innerHTML='<details><summary>Solo para ti · '+issues.length+' fichas con datos por revisar</summary><ul>'+issues.join('')+'</ul></details><h3>Vista previa de la selección para '+esc(a.email)+'</h3><p>Selección propuesta y permisos individuales existentes. Verifica los datos visibles antes de guardar. El histórico personal queda fuera.</p>'+
      (panel?dashboard(panel,a.financial,true):'')+($('allow-plan')?.checked&&setup?.plan?strategyView(setup.plan,partnerCount):'')+
      (a.project==='zentynel'?diagnostic+zPartners(visible.filter(x=>x.kind==='opportunity'),a.financial,book):'')+
      '<h3>'+visible.length+' fichas visibles</h3>'+visible.map(card).join('');
   }
   if(a.project==='zentynel'){
    const allowed=partnerAccess?.includes(a.email.toLowerCase());
    config.insertAdjacentHTML('beforeend','<h3>Cartera de distribuidores</h3><p>Permiso independiente para ver nombres de partners y cifras agrupadas de las cuentas compartidas actuales y futuras, sin datos personales ni importes. Retíralo antes de desactivar el acceso al proyecto.</p>'+(partnerAccess?'<button type="button" id="book-access">'+(allowed?'Retirar cartera':'Autorizar cartera')+'</button>':'Consulta 50 no disponible.'));
    if($('book-access'))$('book-access').onclick=async()=>{
     if(!confirm((allowed?'¿Retirar':'¿Autorizar')+' la cartera de Zentynel para '+a.email+'?'))return;
     try{await rpc('zt_partners50',{p_action:allowed?'stop':'allow',p_email:a.email});await load(true);}catch(e){alert(e.message);}
    };
   }
   const selection=()=>({fields:chosen(),strategy:Boolean($('allow-plan')?.checked)});
   const draft=pendingRules.get(key)||sessionDrafts().get(key);
   if(draft&&setup){
    for(const input of config.querySelectorAll('input[type=checkbox]'))
     input.checked=input.id==='allow-plan'?draft.strategy===true:draft.fields.includes(input.value);
    status.textContent='Borrador recuperado. Estos cambios están pendientes de autorización.';
   }
   if(verifiedRule?.key===key&&setup){
    const expected=verifiedRule.value;
    const matches=expected?rule&&rule.strategy===expected.strategy&&JSON.stringify([...rule.fields].sort())===JSON.stringify([...expected.fields].sort()):!rule;
    if(matches){
     pendingRules.delete(key);storeDraft(key,null);
     for(const input of config.querySelectorAll('input[type=checkbox]'))
      input.checked=input.id==='allow-plan'?rule?.strategy===true:Boolean(rule?.fields.includes(input.value));
     status.textContent=expected?'Selección guardada y verificada para '+a.email+' · '+a.project+'.':'Automatización retirada.';
    }else status.textContent='No se pudo verificar el cambio en el servidor. Revisa los permisos antes de volver a intentarlo.';
    verifiedRule=null;
   }
   config.onchange=e=>{
    if(e.target.type!=='checkbox')return;
    pendingRules.set(key,selection());
    status.textContent='Cambios pendientes. Aún no se han compartido.';
    show();
   };
   show();
   if($('rule-draft'))$('rule-draft').onclick=()=>{
    pendingRules.set(key,selection());
    status.textContent=storeDraft(key,selection())?'Borrador guardado en esta pestaña. Permisos sin cambios.':'El navegador bloqueó el almacenamiento. No cierres esta página.';
   };
   if($('rule-reset'))$('rule-reset').onclick=()=>{
    pendingRules.delete(key);storeDraft(key,null);refresh();
   };
   async function save(action){
    if(busy)return status.textContent='Actualización en curso. Espera un momento y vuelve a pulsar.';
    const value=selection(),ticket=generation;
    if(!confirm((action==='stop'?'¿Retirar los permisos automáticos de ':'¿Actualizar los permisos de las fichas actuales y futuras de ')+a.email+' en '+a.project+'?'))return;
    const controls=[person,...config.querySelectorAll('input,button')];
    controls.forEach(x=>x.disabled=true);
    status.textContent='Guardando y comprobando permisos…';
    try{
     await rpc('kt_portal_rules',{p_action:action,p_email:a.email,p_project:a.project,p_fields:value.fields,p_strategy:value.strategy});
     if(ticket!==generation)return;
     verifiedRule={key,value:action==='stop'?null:value};
     if(action==='stop'){pendingRules.delete(key);storeDraft(key,null);}
     await load(true);
     if(status.isConnected)status.textContent='Actualiza para verificar si el servidor guardó los permisos.';
    }catch(e){status.textContent='No se pudo confirmar el guardado. '+e.message;}
    finally{controls.forEach(x=>x.disabled=false);}
   }
   if($('rule-save'))$('rule-save').onclick=()=>save('save');
   if($('rule-stop'))$('rule-stop').onclick=()=>save('stop');
  }
  $('rule-person').onchange=refresh;refresh();
 }
 function renderAdmin(){
  $('page').innerHTML='<section class="hero"><div><h1>Accesos de clientes</h1><p>Comparte contadores y un resumen por proyecto con tu equipo.</p></div></section><p><a href="../">Volver a mi CRM</a></p>'+(admin.shares.some(s=>s.enabled)?'<p class="card">Hay permisos individuales anteriores activos. Puedes retirarlos en el desplegable inferior si quieres compartir únicamente el resumen.</p>':'')+projectAccessForm()+'<details class="card"><summary>Permisos individuales anteriores (opcional)</summary><div><h2>Compartir una ficha</h2><p>La cuenta debe existir en Supabase Authentication. El nombre de la ficha, proyecto, tipo y fecha de actualización siempre serán visibles. El resto se selecciona aquí. Las fichas vinculadas y los nuevos periodos requieren su propio permiso.</p><form id="share-form"><div class="fields"><label>Email del usuario<input type="email" name="email" required autocomplete="off"></label><label>Ficha<select name="record" id="share-record" required><option value="">Seleccionar ficha</option>'+admin.records.map(r=>'<option value="'+esc(r.id)+'">'+esc((projects[r.project]||r.project)+' · '+kinds[r.kind]+' · '+r.name)+'</option>').join('')+'</select></label></div><details class="editor-section" open><summary>Campos visibles para este usuario</summary><div id="share-fields" class="share-fields">Selecciona una ficha.</div></details><p class="sub">Los campos de texto que compartas mostrarán todo su contenido. Revísalos en la vista previa.</p><h3>Vista previa de la ficha compartida</h3><div id="share-preview">Selecciona una ficha para revisar la vista previa.</div><p id="share-error" class="error" role="alert"></p><button class="primary" type="submit">Guardar acceso</button></form></div><section class="card"><h2>Accesos concedidos</h2><p>Modificar carga el permiso en el formulario. Retirar corta las próximas consultas del usuario.</p><div class="scroll"><table><thead><tr><th>Usuario</th><th>Ficha</th><th>Campos compartidos</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>'+admin.shares.map(s=>'<tr><td>'+esc(s.email)+'</td><td>'+esc(s.name)+'</td><td>'+esc(s.fields.map(f=>labels[f]||f).join(', ')||'Solo nombre y proyecto')+'</td><td>'+esc(s.enabled?'Activo':'Retirado')+'</td><td><button type="button" data-edit-share="'+esc(s.id)+'">Modificar</button> '+(s.enabled?'<button type="button" data-revoke-share="'+esc(s.id)+'">Retirar</button>':'')+'</td></tr>').join('')+'</tbody></table></div><details class="editor-section"><summary>Historial de accesos (últimos 50 cambios)</summary><ul>'+(admin.history||[]).map(h=>'<li>'+esc(new Date(h.changedAt).toLocaleString('es-ES')+' · '+(h.email||'Cuenta eliminada')+' · '+(h.name||'Ficha eliminada')+' · '+(h.enabled?'Activo':'Retirado')+' · '+(h.fields||[]).map(f=>labels[f]||f).join(', '))+'</li>').join('')+'</ul></details></section></details>';
  summaryPreview();installReportTools();
 }
 function selectedRecord(){return admin?.records.find(r=>r.id===$('share-record')?.value);}
 function preview(){
  const record=selectedRecord();
  if(!record)return;
  const keys=[...$('share-form').querySelectorAll('input[name="fields"]:checked')].map(el=>el.value);
  $('share-preview').innerHTML=card({...record,data:Object.fromEntries(keys.map(k=>[k,record.data[k]]))});
 }
 function fields(selected=[]){
  const record=selectedRecord();
  $('share-fields').innerHTML=record?Object.entries(labels)
   .filter(([k])=>!['channelPartner','forecastCategory'].includes(k)||
    (record.kind==='opportunity'&&record.project==='zentynel'&&Object.hasOwn(record.data||{},k)))
   .filter(([k])=>record.kind==='license'?!['stage','closeDate','need','proposal','country','sector'].includes(k):record.kind==='client'?['next','nextDate','country','sector'].includes(k):!['licenseStatus','endDate','renewalNotice','renewalAmount','renewalCloseDate','users'].includes(k)).map(([key,label])=>'<label><input type="checkbox" name="fields" value="'+esc(key)+'"'+(selected.includes(key)?' checked':'')+'>'+esc(label)+'</label>').join(''):'Selecciona una ficha.';
  preview();
 }
 async function load(initial=false){
  if(busy||!crmConnection.isSignedIn())return;
  busy=true;const ticket=generation,requestedQuarter=selectedQuarter;
  try{
   const nextContext=await rpc('crm_portal_context');
   const managing=nextContext.owner&&new URLSearchParams(location.search).has('manage');
   const simulate=nextContext.owner&&!managing&&new URLSearchParams(location.search).has('preview');
   const configuring=managing||simulate;
   let tools=null,warning='';
   try{
    if(nextContext.owner&&!simulate)await rpc('kt_portal_rules',{p_action:'sync'});
    tools=await rpc('kt_portal_rules',{p_action:nextContext.owner?'list':'read'});
   }catch(e){warning=e.message;}
   if(ticket!==generation||!crmConnection.isSignedIn())return;
   setup=managing&&tools?.rules?tools:null;
   plan27=!managing?(nextContext.owner?tools?.plan:tools?.rate?tools:null):null;
   const [data,summary,access,forecastResult,potentialResult,partnerResult,projectState]=await Promise.all([
    rpc(configuring?'crm_portal_admin':'crm_portal_read'),rpc('crm_portal_dashboard'),
    configuring?rpc('crm_portal_project_admin'):Promise.resolve(null),
    rpc('crm_portal_forecast',{p_quarter:requestedQuarter}).then(data=>({data,error:''})).catch(error=>({data:[],error:error.message})),
    rpc('crm_portal_potential').catch(()=>[]),
    rpc('zt_partners50',{p_action:configuring?'list':'read'}).catch(()=>null),
    nextContext.owner?rpc('crm_project_lifecycle').catch(e=>{if(['PGRST202','42883'].includes(e.code))return null;throw e;}):Promise.resolve(null)
   ]);
   if(ticket!==generation||!crmConnection.isSignedIn())return;
   if(requestedQuarter!==selectedQuarter)return;
   const next=afterQuarter(requestedQuarter);
   let upcoming=null,periods=[];
   if(!managing&&summary.some(p=>p.project==='zentynel'&&p.financial===true)){
    const quarters=[1,2,3,4].map(t=>requestedQuarter.slice(0,4)+'-T'+t);
    const results=await Promise.all([...new Set([...quarters,next])].map(async q=>{
     const list=q===requestedQuarter?forecastResult.data:await rpc('crm_portal_forecast',{p_quarter:q}).catch(()=>[]);
     return Array.isArray(list)?list.find(r=>r.project==='zentynel'&&r.quarter===q&&r.model==='categorical-v1'):null;
    }));
    if(ticket!==generation||!crmConnection.isSignedIn()||requestedQuarter!==selectedQuarter)return;
    periods=results.slice(0,4);upcoming=results.find(f=>f?.quarter===next);
   }
   let source=null;
   if(nextContext.owner&&!managing&&summary.some(p=>p.project==='zentynel')){
    try{source=await ownerRecords(nextContext);}catch{source=null;}
    if(ticket!==generation||!crmConnection.isSignedIn()||requestedQuarter!==selectedQuarter)return;
   }
   // La actualización de datos no cambia de pestaña. Invalidar el histórico si cambia el acceso.
   const hasFinance=panels=>panels.some(p=>p.project==='zentynel'&&p.financial===true);
   const accessChanged=context?.owner!==nextContext.owner||hasFinance(dashboards)!==hasFinance(summary);
   const reloadHistory=zTab==='Histórico'&&(initial||accessChanged);
   if(accessChanged||reloadHistory||managing){
    clearPublications();historyTicket++;historyRows=null;historyError='';
   }
   partnerAccess=managing&&Array.isArray(partnerResult?.emails)?partnerResult.emails:null;
   portfolio=!managing&&Array.isArray(partnerResult?.portfolio)?partnerResult.portfolio:null;
   nextForecast=upcoming;annualPeriods=periods;

   context=nextContext;archivedProjects=new Set((projectState?.projects||[]).filter(p=>['Finalizado','No contratado'].includes(p.status)).map(p=>p.id));potentials=Array.isArray(potentialResult)?potentialResult:[];dashboards=summary;projectAdmin=access;forecasts=forecastResult.data;forecastError=forecastResult.error;
   simulation=null;privateReport=null;privateError=false;
   if(nextContext.owner&&!managing&&summary.some(p=>p.project==='zentynel')){
    privateError=source===null;
    if(simulate)simulation={access:access.access.filter(x=>x.enabled===true&&x.project==='zentynel'&&!isSelf(x)),shares:data.shares,docs:data.records,tools,emails:partnerResult?.emails,source};
    else privateReport=source;
   }
   if(simulate&&!simulation)throw Error('Zentynel no está disponible para la simulación.');
   $('portal-nav').innerHTML=context.owner?'<a href="?project=zentynel">Mi informe</a> · <a href="?preview=1">Ver como cliente</a> · <a href="?manage=1">Gestionar accesos</a> · <a href="../">Mi CRM</a>':'<a href="./">Resumen</a>';
   if(managing){admin=data;renderAdmin();if(warning)$('page').insertAdjacentHTML('afterbegin','<p role="alert">Sin sincronización automática. '+esc(warning)+'</p>');}
   else{
    records=simulate?[]:data;
    promo59=null;promoVersion++;
    if(summary.some(p=>p.project==='zentynel'))refreshPromo59();
    renderClient();
    if(reloadHistory&&zTab==='Histórico'){readHistory(false);publication('list');}
   }
  }catch(error){
   if(ticket!==generation||!crmConnection.isSignedIn())return;
   if(initial||simulation)$('page').innerHTML='<div class="card"><h1>No se pudo cargar el portal</h1><p>'+esc(error.message)+'</p><p>Si estás preparando el portal, comprueba que has ejecutado la consultas 07 y 08 en Supabase. Pulsa Actualizar para reintentar.</p></div>';
   else {const status=$('portal-status');if(status)status.textContent='No se ha podido actualizar. Los datos mostrados pueden estar desactualizados.';else $('page').insertAdjacentHTML('afterbegin','<p role="alert" class="error">'+esc(error.message)+'</p>');}
  }finally{busy=false;if(ticket===generation&&requestedQuarter!==selectedQuarter&&crmConnection.isSignedIn())load();}
 }
 addEventListener('crm-ready',()=>load(true));
 addEventListener('crm-locked',()=>{generation++;promoVersion++;promo59=null;promoScope='quarter';promoIds=null;annualPeriods=[];simulation=null;recipient='';privateReport=null;privateError=false;activeAccess='';verifiedRule=null;pendingRules.clear();try{sessionStorage.removeItem(draftKey);}catch{}portfolio=partnerAccess=null;partnerCount=0;plan27=null;setup=null;nextForecast=null;clearPublications();historyTicket++;historyRows=null;historyError='';zTab='Resumen';archivedProjects.clear();records=[];dashboards=[];forecasts=[];potentials=[];forecastError='';expanded.clear();projectAdmin=null;admin=null;context=null;$('page').textContent='';$('portal-nav').textContent='';applyReportBrand(filter==='zentynel');});
 $('portal-refresh').addEventListener('click',()=>load(true));
 $('portal-logout').addEventListener('click',()=>crmConnection.logout());
 document.addEventListener('change',e=>{
  if(['summary-project','summary-financial'].includes(e.target.id))summaryPreview();
  if(e.target.id==='p27count'){
   partnerCount=Number(e.target.value);
   e.target.closest('.plan27').outerHTML=strategyView(setup?.plan||plan27,partnerCount);
   $('p27count').focus({preventScroll:true});return;
  }
  if(e.target.id==='simulate-person'&&simulation){recipient=e.target.value;zTab='Resumen';partnerCount=0;expanded.clear();renderClient();return;}
  if(e.target.id==='portal-quarter'){selectedQuarter=e.target.value;load(true);}
  if(e.target.id==='portal-currency'){selectedCurrency=e.target.value;renderClient();}
  if(e.target.id==='portal-project'){clearPublications();historyTicket++;historyRows=null;historyError='';zTab='Resumen';filter=e.target.value;renderClient();}
  if(e.target.id==='share-record')fields();
  if(e.target.name==='fields')preview();
 });
 document.addEventListener('submit',async e=>{
  if(e.target.id==='project-access-form'){
   e.preventDefault();const form=e.target,button=form.querySelector('[type="submit"]');button.disabled=true;
   const data=new FormData(form),emails=[...new Set(String(data.get('emails')).split(/[\s,;]+/).filter(Boolean).map(x=>x.toLowerCase()))];
   try{await rpc('crm_portal_project_grant',{p_emails:emails,p_project:data.get('project'),p_financial:data.has('financial'),p_enabled:true});await load(true);}
   catch(error){$('project-access-error').textContent=error.message;}finally{button.disabled=false;}
   return;
  }
  if(e.target.id!=='share-form')return;
  e.preventDefault();const form=e.target,submit=form.querySelector('[type="submit"]');submit.disabled=true;
  const data=new FormData(form);
  try{
   await rpc('crm_portal_share',{p_email:data.get('email'),p_record_id:data.get('record'),p_fields:data.getAll('fields'),p_enabled:true});
   await load(true);
  }catch(error){$('share-error').textContent=error.message;}finally{submit.disabled=false;}
 });
 document.addEventListener('click',async e=>{
  const issue=e.target.closest('[data-potential-issues]');
  if(issue&&context?.owner){
   issue.disabled=true;
   try{
    const isForecast=issue.dataset.potentialIssues==='forecast';
    const items=await rpc(isForecast?'crm_portal_forecast_issues':'crm_portal_potential_issues',isForecast?{p_project:issue.dataset.project,p_quarter:selectedQuarter}:{p_project:issue.dataset.project,p_type:issue.dataset.potentialIssues});
    let dialog=document.getElementById('potential-issues-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='potential-issues-dialog';dialog.className='card';document.body.append(dialog);}
    dialog.innerHTML='<h2>'+esc(isForecast?'Operaciones con datos pendientes · '+quarterLabel(selectedQuarter):issue.dataset.potentialIssues==='pending'?'Cuentas sin cálculo completo':'Licencias vencidas')+'</h2><div class="scroll"><table><thead><tr><th>Ficha</th><th>Revisar</th><th></th></tr></thead><tbody>'+items.map(r=>'<tr><td>'+esc(r.name)+(r.operation?'<small class="sub"> · '+esc(r.operation)+'</small>':'')+(r.account?'<small class="sub"> · '+esc(r.account)+'</small>':'')+'</td><td>'+esc(r.reason)+'</td><td><a href="../?record='+encodeURIComponent(r.id)+'">Abrir ficha ↗</a></td></tr>').join('')+'</tbody></table></div>'+(!items.length?'<p>Sin incidencias actuales. Actualiza el informe.</p>':'')+'<form method="dialog"><button>Cerrar</button></form>';dialog.showModal();
   }catch(error){alert('No se pudo abrir el detalle. Comprueba que has ejecutado la consulta '+(issue.dataset.potentialIssues==='forecast'?'27':'26')+'. '+error.message);}finally{issue.disabled=false;}return;
  }

  const help=e.target.closest('[data-report-help]');if(help){const target=$(help.dataset.reportHelp);if(target){target.hidden=!target.hidden;help.setAttribute('aria-expanded',String(!target.hidden));}return;}
  const projectEdit=e.target.closest('[data-edit-project]'),projectRevoke=e.target.closest('[data-revoke-project]');
  if(projectEdit){
   const access=projectAdmin.access[Number(projectEdit.dataset.editProject)];if(!access)return;
   const form=$('project-access-form');form.elements.emails.value=access.email;form.elements.project.value=access.project;form.elements.financial.checked=access.financial;summaryPreview();form.scrollIntoView({block:'start'});return;
  }
  if(projectRevoke){
   const access=projectAdmin.access[Number(projectRevoke.dataset.revokeProject)];if(!access)return;
   projectRevoke.disabled=true;
   try{if(setup?.rules.some(x=>x.email.toLowerCase()===access.email.toLowerCase()&&x.project===access.project))await rpc('kt_portal_rules',{p_action:'stop',p_email:access.email,p_project:access.project});
    await rpc('crm_portal_project_grant',{p_emails:[access.email],p_project:access.project,p_financial:access.financial,p_enabled:false});await load(true);}
   catch(error){projectRevoke.disabled=false;alert(error.message);}return;
  }
  const edit=e.target.closest('[data-edit-share]'),revoke=e.target.closest('[data-revoke-share]');
  if(edit){
   const share=admin.shares.find(s=>s.id===edit.dataset.editShare);if(!share)return;
   const form=$('share-form');form.elements.email.value=share.email;form.elements.record.value=share.recordId;fields(share.fields);form.scrollIntoView({block:'start'});
  }
  if(revoke){
   const share=admin.shares.find(s=>s.id===revoke.dataset.revokeShare);if(!share)return;
   revoke.disabled=true;
   try{await rpc('crm_portal_share',{p_email:share.email,p_record_id:share.recordId,p_fields:share.fields,p_enabled:false});await load(true);}catch(error){revoke.disabled=false;alert(error.message);}
  }
 });
 document.addEventListener('toggle',e=>{const key=e.target.dataset?.portalDetail;if(!key||!e.target.isConnected)return;if(e.target.open)expanded.add(key);else expanded.delete(key);},true);
 setInterval(()=>{if(!document.hidden&&context&&!new URLSearchParams(location.search).has('manage'))load();},30000);
})();
