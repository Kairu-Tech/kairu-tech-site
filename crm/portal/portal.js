'use strict';
(() => {
 const $=id=>document.getElementById(id);
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const labels={stage:'Estado comercial',licenseStatus:'Estado de renovación',endDate:'Vencimiento',renewalNotice:'Aviso de renovación',renewalAmount:'Importe de renovación sin IVA',renewalCloseDate:'Cierre de renovación',amount:'Importe sin IVA',currency:'Moneda',closeDate:'Fecha de cierre',quoteStatus:'Estado del presupuesto',quoteReference:'Referencia del presupuesto',quoteDate:'Envío del presupuesto',next:'Próxima acción',nextDate:'Fecha de seguimiento',need:'Necesidad detectada',proposal:'Propuesta de valor',country:'País',sector:'Sector',users:'Usuarios contratados'};
 const projects={zentynel:'Zentynel',flowity:'Flowity',metadology:'Metadology',winessense:'Winessense'};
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
  return '<section class="portal-growth" aria-label="Potencial comercial"><div class="source-heading"><h3>Potencial de clientes actuales</h3>'+reportHelp(panel.project+(preview?'-preview':'')+'-growth','Modelos de crecimiento','Cada cuenta cuenta una vez: ampliación por diferencia de paquetes o nueva licencia municipal íntegra. Esta última no es crecimiento neto si cesa el ingreso de SATARA. Fuera del forecast.')+'</div><div class="portal-finance"><article class="finance-card"><span>Ampliar licencias actuales · EUR/año</span><strong>'+esc(priced?'+'+money(p.growthAnnual,'EUR'):'—')+'</strong><small>'+esc(priced)+' cuentas · '+esc(p?.growthUsers||0)+' usuarios adicionales</small></article><article class="finance-card growth-primary"><span>Pasar a contratación municipal · EUR/año</span><strong>'+esc(municipal?money(p.municipalAnnual,'EUR'):'—')+'</strong><small>'+esc(municipal)+' cuentas · contrato completo, no incremento neto</small></article></div><div class="funded-counters"><span><strong>'+esc(p?.sataraCount??'—')+'</strong> cuentas financiadas por SATARA</span><span><strong>'+esc(p?.sataraUnvalued??'—')+'</strong> por valorar</span></div>'+(pending?issueNotice(panel.project,'pending',pending+' cuentas sin cálculo completo',preview):'')+(unconfirmed?issueNotice(panel.project,'expired',unconfirmed+' licencias vencidas · base por confirmar',preview):'')+'</section>';
 }
 function dashboard(panel,financial=panel.financial,preview=false){
  const key=panel.project+(preview?'-preview':'');
  return '<section class="portal-dashboard"><div class="portal-project-heading"><h2>'+esc(projects[panel.project]||panel.project)+'</h2><span class="sub">'+esc(new Date(panel.asOf).toLocaleString('es-ES',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Madrid'}))+'</span></div>'+(financial?financialPanel(panel,preview)+potentialPanel(panel,preview):'')+'<h3 class="report-activity-heading">Actividad comercial</h3><div class="portal-kpis">'+metric('Oportunidades abiertas',panel.opportunities)+metric('Acciones pendientes',panel.actionsWeek)+metric('Cuentas',panel.clients)+metric('Por renovar',panel.renewals)+'</div><div class="portal-details"><details class="portal-fold" data-portal-detail="'+esc(key+'-stages')+'"'+(expanded.has(key+'-stages')?' open':'')+'><summary><span>Pipeline por estado</span><small>'+esc(panel.stages?.length||0)+' estados</small></summary>'+(panel.stages?.length?'<div class="scroll"><table><thead><tr><th>Estado</th><th>Oportunidades</th></tr></thead><tbody>'+panel.stages.map(r=>'<tr><td>'+esc(r.stage)+'</td><td>'+esc(r.count)+'</td></tr>').join('')+'</tbody></table></div>':'<p>Sin oportunidades registradas.</p>')+'</details><details class="portal-fold" data-portal-detail="'+esc(key+'-renewals')+'"'+(expanded.has(key+'-renewals')?' open':'')+'><summary><span>Renovaciones y seguimiento</span><small class="'+(panel.expiredUnconfirmed?'warm-badge':'')+'">'+esc(panel.expiredUnconfirmed)+' vencidas por confirmar</small></summary><div class="renewal-summary">'+[['Renovadas',panel.renewed],['Finalizadas',panel.ended],['Vencen en 90 días',panel.due90],['Acciones vencidas',panel.overdueActions]].map(([label,count])=>'<div><span>'+label+'</span><strong>'+esc(count)+'</strong></div>').join('')+'</div><p class="sub">Periodos de licencia; no clientes únicos.</p></details></div>'+(financial?financialDetails(panel,preview):'')+'</section>';
 }
 function quarterOptions(){
  const year=Number(localToday.slice(0,4)),options=[];
  for(let y=year-1;y<=year+2;y++)for(let q=1;q<=4;q++)options.push(y+'-T'+q);
  return options.map(q=>'<option value="'+q+'"'+(q===selectedQuarter?' selected':'')+'>'+esc(quarterLabel(q))+'</option>').join('');
 }
 function renderClient(){
  const visible=records.filter(r=>filter?r.project===filter:!archivedProjects.has(r.project)),panels=dashboards.filter(p=>filter?p.project===filter:!archivedProjects.has(p.project));
  const available=[...new Set([...dashboards.map(p=>p.project),...records.map(r=>r.project)])];
  applyReportBrand((panels.length>0||visible.length>0)&&[...panels,...visible].every(p=>p.project==='zentynel')||filter==='zentynel');
  const financial=panels.some(p=>p.financial);
  const currencies=[...new Set(panels.filter(p=>p.financial).flatMap(p=>[...(p.amounts||[]).map(a=>a.currency),...(forecasts.find(f=>f.project===p.project)?.currencies||[]).map(a=>a.currency)]))].filter(c=>/^[A-Z]{3}$/.test(c));
  if(currencies.length&&!currencies.includes(selectedCurrency))selectedCurrency=currencies.includes('EUR')?'EUR':currencies[0];
  const choices=currencies.length?currencies:['EUR'];
  $('page').innerHTML='<div class="portal-toolbar"><div><h1>Resumen comercial</h1><p>Información compartida · solo lectura</p></div><div class="portal-selectors"><label>Proyecto<select id="portal-project"><option value="">Todos</option>'+available.map(p=>'<option value="'+esc(p)+'"'+(p===filter?' selected':'')+'>'+esc((projects[p]||p)+(archivedProjects.has(p)?' · Archivado':''))+'</option>').join('')+'</select></label>'+(financial?'<label>Trimestre<select id="portal-quarter">'+quarterOptions()+'</select></label><label>Moneda<select id="portal-currency">'+choices.map(c=>'<option value="'+esc(c)+'"'+(c===selectedCurrency?' selected':'')+'>'+esc(c)+'</option>').join('')+'</select></label>':'')+'</div></div><p id="portal-status" role="status"></p>'+panels.map(p=>dashboard(p)).join('')+(visible.length?'<details class="portal-fold"><summary>Fichas compartidas individualmente ('+visible.length+')</summary><div class="portal-records">'+visible.map(card).join('')+'</div></details>':'')+(!panels.length&&!visible.length?'<div class="card"><h2>Todavía no tienes proyectos compartidos</h2><p>La información aparecerá cuando tengas acceso.</p></div>':'')+'<p class="portal-footer">'+(financial?'Sin IVA · Escenarios acumulados · Potencial fuera de previsión · ':'')+'Monedas sin conversión</p>';
 }
 function projectAccessForm(){
  return '<div class="card"><h2>Compartir el resumen de un proyecto</h2><p>Autoriza a varias personas de una vez. Verán los contadores y el resumen de todas las fichas actuales y futuras de ese proyecto. No recibirán las fichas, contactos ni notas internas.</p><form id="project-access-form"><div class="fields"><label class="wide">Emails del equipo<textarea name="emails" required placeholder="persona1@empresa.com&#10;persona2@empresa.com"></textarea><small>Un email por línea, separados por coma o punto y coma. Las cuentas deben existir en Supabase Authentication.</small></label><label>Proyecto<select name="project" id="summary-project" required>'+projectAdmin.projects.map(p=>'<option value="'+esc(p.id)+'"'+(p.id==='zentynel'?' selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select></label></div><div class="share-fields"><label><input type="checkbox" name="financial" id="summary-financial">Incluir importes agregados</label></div><h3>Vista previa del resumen compartido</h3><div id="project-preview"></div><p id="project-access-error" class="error" role="alert"></p><button class="primary" type="submit">Compartir resumen con el equipo</button></form></div><section class="card"><h2>Personas con acceso al resumen</h2><div class="scroll"><table><thead><tr><th>Email</th><th>Proyecto</th><th>Importes</th><th>Estado</th><th>Acción</th></tr></thead><tbody>'+projectAdmin.access.map((a,i)=>'<tr><td>'+esc(a.email)+'</td><td>'+esc(projects[a.project]||a.project)+'</td><td>'+esc(a.financial?'Incluidos':'Ocultos')+'</td><td>'+esc(a.enabled?'Activo':'Retirado')+'</td><td><button type="button" data-edit-project="'+i+'">Modificar</button> '+(a.enabled?'<button type="button" data-revoke-project="'+i+'">Retirar</button>':'')+'</td></tr>').join('')+'</tbody></table></div><details class="editor-section"><summary>Historial de permisos del resumen</summary><ul>'+projectAdmin.history.map(h=>'<li>'+esc(new Date(h.changedAt).toLocaleString('es-ES')+' · '+h.email+' · '+(projects[h.project]||h.project)+' · '+(h.enabled?'Activo':'Retirado')+' · Importes '+(h.financial?'incluidos':'ocultos'))+'</li>').join('')+'</ul></details></section>';
 }
 function summaryPreview(){
  const panel=dashboards.find(p=>p.project===$('summary-project')?.value);
  if($('project-preview'))$('project-preview').innerHTML=panel?dashboard(panel,$('summary-financial').checked,true):'Selecciona un proyecto.';
 }
 function renderAdmin(){
  $('page').innerHTML='<section class="hero"><div><h1>Accesos de clientes</h1><p>Comparte contadores y un resumen por proyecto con tu equipo.</p></div></section><p><a href="../">Volver a mi CRM</a></p>'+(admin.shares.some(s=>s.enabled)?'<p class="card">Hay permisos individuales anteriores activos. Puedes retirarlos en el desplegable inferior si quieres compartir únicamente el resumen.</p>':'')+projectAccessForm()+'<details class="card"><summary>Permisos individuales anteriores (opcional)</summary><div><h2>Compartir una ficha</h2><p>La cuenta debe existir en Supabase Authentication. El nombre de la ficha, proyecto, tipo y fecha de actualización siempre serán visibles. El resto se selecciona aquí. Las fichas vinculadas y los nuevos periodos requieren su propio permiso.</p><form id="share-form"><div class="fields"><label>Email del usuario<input type="email" name="email" required autocomplete="off"></label><label>Ficha<select name="record" id="share-record" required><option value="">Seleccionar ficha</option>'+admin.records.map(r=>'<option value="'+esc(r.id)+'">'+esc((projects[r.project]||r.project)+' · '+kinds[r.kind]+' · '+r.name)+'</option>').join('')+'</select></label></div><details class="editor-section" open><summary>Campos visibles para este usuario</summary><div id="share-fields" class="share-fields">Selecciona una ficha.</div></details><p class="sub">Los campos de texto que compartas mostrarán todo su contenido. Revísalos en la vista previa.</p><h3>Vista previa de la ficha compartida</h3><div id="share-preview">Selecciona una ficha para revisar la vista previa.</div><p id="share-error" class="error" role="alert"></p><button class="primary" type="submit">Guardar acceso</button></form></div><section class="card"><h2>Accesos concedidos</h2><p>Modificar carga el permiso en el formulario. Retirar corta las próximas consultas del usuario.</p><div class="scroll"><table><thead><tr><th>Usuario</th><th>Ficha</th><th>Campos compartidos</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>'+admin.shares.map(s=>'<tr><td>'+esc(s.email)+'</td><td>'+esc(s.name)+'</td><td>'+esc(s.fields.map(f=>labels[f]||f).join(', ')||'Solo nombre y proyecto')+'</td><td>'+esc(s.enabled?'Activo':'Retirado')+'</td><td><button type="button" data-edit-share="'+esc(s.id)+'">Modificar</button> '+(s.enabled?'<button type="button" data-revoke-share="'+esc(s.id)+'">Retirar</button>':'')+'</td></tr>').join('')+'</tbody></table></div><details class="editor-section"><summary>Historial de accesos (últimos 50 cambios)</summary><ul>'+(admin.history||[]).map(h=>'<li>'+esc(new Date(h.changedAt).toLocaleString('es-ES')+' · '+(h.email||'Cuenta eliminada')+' · '+(h.name||'Ficha eliminada')+' · '+(h.enabled?'Activo':'Retirado')+' · '+(h.fields||[]).map(f=>labels[f]||f).join(', '))+'</li>').join('')+'</ul></details></section></details>';
  summaryPreview();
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
  $('share-fields').innerHTML=record?Object.entries(labels).filter(([k])=>record.kind==='license'?!['stage','closeDate','need','proposal','country','sector'].includes(k):record.kind==='client'?['next','nextDate','country','sector'].includes(k):!['licenseStatus','endDate','renewalNotice','renewalAmount','renewalCloseDate','users'].includes(k)).map(([key,label])=>'<label><input type="checkbox" name="fields" value="'+esc(key)+'"'+(selected.includes(key)?' checked':'')+'>'+esc(label)+'</label>').join(''):'Selecciona una ficha.';
  preview();
 }
 async function load(initial=false){
  if(busy||!crmConnection.isSignedIn())return;
  busy=true;const ticket=generation,requestedQuarter=selectedQuarter;
  try{
   const nextContext=await rpc('crm_portal_context');
   const managing=nextContext.owner&&new URLSearchParams(location.search).has('manage');
   const [data,summary,access,forecastResult,potentialResult,projectState]=await Promise.all([
    rpc(managing?'crm_portal_admin':'crm_portal_read'),rpc('crm_portal_dashboard'),
    managing?rpc('crm_portal_project_admin'):Promise.resolve(null),
    rpc('crm_portal_forecast',{p_quarter:requestedQuarter}).then(data=>({data,error:''})).catch(error=>({data:[],error:error.message})),
    rpc('crm_portal_potential').catch(()=>[]),
    nextContext.owner?rpc('crm_project_lifecycle').catch(e=>{if(['PGRST202','42883'].includes(e.code))return null;throw e;}):Promise.resolve(null)
   ]);
   if(ticket!==generation||!crmConnection.isSignedIn())return;
   if(requestedQuarter!==selectedQuarter)return;
   context=nextContext;archivedProjects=new Set((projectState?.projects||[]).filter(p=>['Finalizado','No contratado'].includes(p.status)).map(p=>p.id));potentials=Array.isArray(potentialResult)?potentialResult:[];dashboards=summary;projectAdmin=access;forecasts=forecastResult.data;forecastError=forecastResult.error;
   $('portal-nav').innerHTML='<a href="./">Resumen</a>'+(context.owner?'<a href="?manage=1">Gestionar accesos</a><a href="../">Mi CRM</a>':'');
   if(managing){admin=data;renderAdmin();}else{records=data;renderClient();}
  }catch(error){
   if(ticket!==generation||!crmConnection.isSignedIn())return;
   if(initial)$('page').innerHTML='<div class="card"><h1>No se pudo cargar el portal</h1><p>'+esc(error.message)+'</p><p>Si estás preparando el portal, comprueba que has ejecutado la consultas 07 y 08 en Supabase. Pulsa Actualizar para reintentar.</p></div>';
   else {const status=$('portal-status');if(status)status.textContent='No se ha podido actualizar. Los datos mostrados pueden estar desactualizados.';else $('page').insertAdjacentHTML('afterbegin','<p role="alert" class="error">'+esc(error.message)+'</p>');}
  }finally{busy=false;if(ticket===generation&&requestedQuarter!==selectedQuarter&&crmConnection.isSignedIn())load();}
 }
 addEventListener('crm-ready',()=>load(true));
 addEventListener('crm-locked',()=>{generation++;archivedProjects.clear();records=[];dashboards=[];forecasts=[];potentials=[];forecastError='';expanded.clear();projectAdmin=null;admin=null;context=null;$('page').textContent='';$('portal-nav').textContent='';applyReportBrand(filter==='zentynel');});
 $('portal-refresh').addEventListener('click',()=>load(true));
 $('portal-logout').addEventListener('click',()=>crmConnection.logout());
 document.addEventListener('change',e=>{
  if(['summary-project','summary-financial'].includes(e.target.id))summaryPreview();
  if(e.target.id==='portal-quarter'){selectedQuarter=e.target.value;load(true);}
  if(e.target.id==='portal-currency'){selectedCurrency=e.target.value;renderClient();}
  if(e.target.id==='portal-project'){filter=e.target.value;renderClient();}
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
   try{await rpc('crm_portal_project_grant',{p_emails:[access.email],p_project:access.project,p_financial:access.financial,p_enabled:false});await load(true);}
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
