'use strict';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const relationshipStatuses=['Activo','Contactable más adelante','No contactar','Pendiente de valorar'];
const relationshipFits=['Sí','No','Pendiente'];
const relationshipAreas=['Policía / Seguridad','Compras / Contratación','Recursos Humanos','Modernización / Tecnología / IT','Servicios Generales','Brigada / Mantenimiento','Protección Civil / Emergencias','Medio Ambiente','Otros'];
const relationshipOpenings=['Abierto a recibir otras soluciones','Solo interesado en el proyecto actual','Contactar únicamente si hay una solución muy relevante','No desea recibir nuevas propuestas'];
const relationshipSpecs=[['generalStatus','Estado comercial general','select',relationshipStatuses],['otherTechFit','Apto para otras tecnologías','select',relationshipFits],['interestAreas','Áreas de interés','areas',relationshipAreas],['commercialOpenness','Tipo de apertura comercial','select',relationshipOpenings],['lastInteraction','Última interacción','date'],['nextContact','Próximo contacto recomendado','date'],['generalNotes','Notas comerciales generales','textarea'],['contactSource','Fuente del contacto','text'],['introducedBy','Quién hizo la introducción','text']];
const relationshipKeys=relationshipSpecs.map(f=>f[0]);
let directoryFilters={query:'',account:'',country:''},directoryEditing=null;
let prospectAge='all',directorySort='next',contactInteraction=null,directoryExportContext=null;
const selectedDirectoryContacts=new Set();
const prospectStatuses=['Sin contactar','Contactado · sin respuesta','En conversación','Retomar más adelante','No contactar','Por clasificar'];
const emailCampaignStatuses=['Pendiente de revisar','Apto para campaña','No enviar / Baja'];
let directoryState={accounts:[],contacts:[],links:[]},directoryReady=false;
let relationshipFilters={},relationshipSort='next',relationshipEdit=null;
const projects=['Zentynel','Flowity','Metadology','Winessense','FROAM','Sensoneo'];
const colors=['zentynel','flowity','metadology','winessense','froam','sensoneo'];
const stages=['Prospección','Contacto inicial','Cualificación','Reunión / demo','Propuesta','Negociación','Cierre ganado','Cierre perdido','Renovación','Seguimiento','En pausa'];
const channelTypes=['Venta directa','Partner / distribuidor'];
const accountRoles=['Cliente final','Partner / distribuidor','Proveedor','Por clasificar'];
const collaborationStageLabel=s=>s==='Cierre ganado'?'Colaboración acordada':s==='Cierre perdido'?'Descartada':s;
const isCollaboration=d=>d?.kind==='opportunity'&&d.opportunityPurpose==='collaboration';
const collaborationStates=['Por clasificar','Potencial','En conversaciones','Colaborador activo','En pausa','Finalizada'];
const isPartnerAccount=d=>d?.kind==='client'&&['Partner / distribuidor','Proveedor'].includes(accountRole(d));
const activitySectors=['Retail','Educación','Sanidad','Seguridad','Industria','Logística / transporte','Hostelería','Administración pública','Uniformidad','Otros'];
const marketSectors=['Público','Privado','Mixto','Por clasificar'];
const entityTypes=['Ayuntamiento','Diputación','Comunidad autónoma','Cabildo / Consell','Ministerio / Administración del Estado','Administración pública','Empresa pública','Empresa privada','Centro educativo','Universidad','Universidad / centro educativo','Centro sanitario','Asociación','Otro'];
const legacyCollectives=['Policía local','Policía nacional','Guardia Civil','Bomberos','Protección Civil','Emergencias','Agentes medioambientales','Transporte público','Sanidad','Universidad / educación','Empresa de uniformidad','Industria','Seguridad privada'];
function classification(d){
  const source=d.kind==='license'?(get(d.clientId)?.data||{}):d;
  const legacy=String(source.sector||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const marketSector=marketSectors.includes(source.marketSector)?source.marketSector:['publico','sector publico'].includes(legacy)?'Público':['privado','sector privado'].includes(legacy)?'Privado':'Por clasificar';
  return {marketSector,entityType:source.entityType||'',sector:source.sector||d.sector||''};
}
function knownEntityTypes(includeLegacy=true){return [...new Set([...entityTypes,...rows.filter(r=>['client','opportunity'].includes(r.data.kind)).map(r=>r.data.entityType).filter(v=>v&&(includeLegacy||!legacyCollectives.includes(v)))])].sort((a,b)=>a.localeCompare(b,'es'));}

function accountRole(d){
  if(d.kind==='license')return accountRole(get(d.clientId)?.data||{});
  if(['Partner','Distribuidor','Colaborador'].includes(d.accountRole))return 'Partner / distribuidor';
  if(accountRoles.includes(d.accountRole))return d.accountRole;
  if(d.type==='Partner')return 'Partner / distribuidor';
  if(d.type==='Proveedor')return 'Proveedor';
  if(d.type==='Cliente directo')return 'Cliente final';
  if(d.kind==='client'&&String(d.sourceUrl||'').includes('file_id=libfile_01fab3fd7c5c819181dff525e6a09787'))return 'Cliente final';
  return 'Por clasificar';
}

const roleOptions=[['Cliente final','Cliente final'],['Partner / distribuidor','Partner']];
const originOptions=[['Venta directa','Venta directa'],['Partner / distribuidor','A través de un partner']];
const customerStages=[['','Prospecto'],['En negociación','En negociación'],['Actual','Cliente actual'],['En pausa','En pausa'],['Baja','Antiguo cliente']];
const partnerStages=[['Potencial','Potencial partner'],['En conversaciones','En negociación'],['Acuerdo firmado','Acuerdo firmado'],['En proceso de onboarding','En proceso de onboarding'],['Colaborador activo','Partner activo'],['Finalizada','Inactivo']];
function roleValue(d){const v=accountRole(d);return v==='Proveedor'?'Partner / distribuidor':v;}
function roleLabel(d){return roleOptions.find(([k])=>k===roleValue(d))?.[1]||'Sin clasificar';}
function phaseCode(d){
 if(isPartnerAccount(d))return d.collaborationStatus||'Potencial';
 return d.clientStatus||(d.salesPhase==='En negociación'?d.salesPhase:'');
}
function situation(d){
 const code=phaseCode(d);
 return (isPartnerAccount(d)?partnerStages:customerStages).find(([k])=>k===code)?.[1]||code;
}
function readAccountFields(d,data,form){
 const changed=k=>form.elements[k]?.dataset.changed;
 if(!changed('accountRole')&&roleValue(data)===d.accountRole)d.accountRole=data.accountRole;
 if(!d.accountRole)d.accountRole=data.accountRole||'Por clasificar';
 const partner=isPartnerAccount(d);
 if(partner||!changed('clientStatus'))d.clientStatus=data.clientStatus;
 else{
  delete d.salesPhase;
  if(d.clientStatus==='En negociación'){d.salesPhase=d.clientStatus;d.clientStatus='';}
 }
 if(!partner||(!changed('collaborationStatus')&&isPartnerAccount(data)))d.collaborationStatus=data.collaborationStatus;
}
const channelFields=[['channelType','Canal comercial',channelTypes,true],['channelPartner','Partner / distribuidor','partner']];
const ownerFields=[
  ['commercialOwnerName','Responsable comercial — nombre'],
  ['commercialOwnerEmail','Responsable comercial — email','email'],
  ['commercialOwnerPhone','Responsable comercial — teléfono','tel']
];
const quoteFields=[
  ['quoteStatus','Presupuesto',['Por confirmar','Pendiente de enviar','Enviado','Aceptado','Rechazado']],
  ['quoteReference','Referencia del presupuesto'],
  ['quoteDate','Fecha de envío del presupuesto','date']
];
const responseFields=[['responseStatus','Respuesta',['Pendiente de respuesta','Respondido','No requiere respuesta']]];
let operation=null;
const expandedDashboardSections=new Set();
let weeklyContactWindow='week';
const priorities=['Alta','Media','Baja','Por revisar'];
const countries=['España','Portugal','México','Chile','Reino Unido','Colombia','Brasil','Perú','Paraguay','Países Bajos','Grecia','Austria','Bélgica','Alemania','Italia','Chequia','Irlanda','EE. UU.'];
const regions=['España','Portugal','Latinoamérica','Europa','Norteamérica'];
const types=['Cliente directo','Partner','Proveedor','Piloto','Licitación','Renovación','Ampliación','Por cualificar'];
const dateFormat=new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'short',timeZone:'Europe/Madrid'});
const dateLong=new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Madrid'});
const localDate=d=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'}).format(d);
const today=()=>localDate(new Date());
const addDays=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const week=()=>{const d=today();const w=new Date(d+'T12:00Z').getUTCDay();const start=addDays(d,-((w+6)%7));return [start,addDays(start,6)];};
const short=d=>d?dateFormat.format(new Date(d+'T12:00:00Z')):'Sin fecha';
const money=(n,c='EUR')=>new Intl.NumberFormat('es-ES',{style:'currency',currency:c||'EUR',maximumFractionDigits:2,minimumFractionDigits:0}).format(n);
const quarterFor=d=>d?d.slice(0,4)+'-T'+Math.ceil(Number(d.slice(5,7))/3):'';
const value=x=>x!==''&&x!=null;
const active=d=>!['Cierre ganado','Cierre perdido','En pausa'].includes(d.stage);
const hasAction=d=>!['Cierre perdido','En pausa'].includes(d.stage)&&d.next;
const filterFields=[['project','Proyecto'],['opportunityPurpose','Objetivo'],['forecastCategory','Previsión de cierre'],['accountRole','Tipo de cuenta'],['country','País'],['region','Región'],['marketSector','Sector público / privado'],['entityType','Tipo de organismo'],['department','Departamento / colectivo'],['collaborationStatus','Colaboración'],['municipality','Municipio'],['province','Provincia'],['sector','Sector / actividad'],['priority','Prioridad'],['stage','Estado comercial'],['type','Tipo'],['commercialMonth','Mes cierre / renovación'],['channelType','Canal comercial'],['channelPartner','Partner / distribuidor'],['commercialOwnerName','Responsable comercial']];
const navItems=[['home','▦','Inicio'],['pipeline','☷','Pipeline'],['clients','▤','Cuentas'],['directory','♙','Contactos'],['forecast','€','Previsión y ventas'],['project-management','⚙','Configuración']];
const secondaryViews=['sales','reviews','cross-selling','trash','mi-semana'];
const navigationGroup=v=>({reviews:'home','mi-semana':'home',sales:'forecast','cross-selling':'directory',trash:'project-management'})[v]||v;
let contactView='all';
let prospectDisplay='people',prospectTimingFilter='';
function sectionTabs(){const group=navigationGroup(view),sets={home:[['mi-semana','Mi semana'],['home','Seguimientos'],['reviews','Decisiones']],forecast:[['forecast','Previsión trimestral'],['sales','Ventas y cobros']],directory:[['directory','Todos'],['cross-selling','Para otras tecnologías']],'project-management':[['project-management','Proyectos'],['trash','Papelera']]};if(!sets[group])return '';return '<nav class="section-tabs" aria-label="Vistas de la sección">'+sets[group].map(([key,label])=>button('nav',label,'data-view="'+key+'" aria-current="'+(view===key?'page':'false')+'"',view===key?'selected':'')).join('')+(group==='project-management'?'<a href="./portal/?manage=1">Permisos del portal</a><button type="button" id="open-backups">Almacenamiento y copias</button>':'')+'</nav>';}

const subsets={
  Zentynel:[['','Todas'],['spain','España'],['portugal','Portugal'],['latam','Latinoamérica']],
  Flowity:[['','Todas'],['dip','Diputaciones'],['road','Carreteras']]
};
const retailScopeFields=[['beneficiaryCollective','Colectivo destinatario','collective'],['retailScope','Sucursales de la operación',['Por definir','Todas las sucursales','Algunas sucursales']],['retailBranches','Sucursales seleccionadas','textarea'],['retailBranchCount','Número de sucursales actuales','users'],['retailPotentialBranchCount','Sucursales potenciales totales','users']];
const isRetail=d=>String(d.sector||'').trim().toLowerCase()==='retail';
const departmentOptions=['Policía Local','Policía Nacional','Guardia Civil','Bomberos','Protección Civil','Emergencias','Agentes medioambientales','Servicios municipales','Administración','Compras','Todo el Ayuntamiento'];
const locationFields=[['municipalityCode','Municipio de España','municipality'],['municipality','Municipio'],['province','Provincia'],['autonomousCommunity','Comunidad autónoma']];
const paymentFields=[['paymentStatus','Estado de cobro',['Por confirmar','Pendiente de pago','Pagado']],['paymentDate','Fecha de cobro','date'],['invoiceReference','Referencia de factura'],['payer','Pagador']];
const offeringsByProject={Sensoneo:['Piloto','Implantación','Ampliación del servicio','Renovación','Otro servicio'],Zentynel:['Licencia inicial','Piloto','Ampliación de usuarios','Incorporación de otro departamento','Renovación','Servicio adicional'],Flowity:['Piloto','Monitorización de carreteras','Monitorización de redes de agua','Ampliación del servicio','Renovación','Otro servicio'],Metadology:['Diagnóstico inicial','Piloto','Proyecto de implantación','Ampliación del servicio','Renovación','Otro servicio']};
const growthFields=[['potentialCoveredUsers','Usuarios totales cubiertos tras esta venta','users'],['growthUsers','Usuarios adicionales posibles','calculated'],['growthAnnual','Ampliación potencial anual (€ sin IVA)','calculated']];
const potentialFields=[['potentialUsers','Usuarios potenciales','users'],['potentialAnnual','Potencial anual recurrente (€ sin IVA)','calculated'],['potentialFirstYear','Potencial del primer año (€ sin IVA)','calculated'],['potentialTariffVersion','Versión de tarifa aplicada','calculated'],['potentialBasis','Detalle del cálculo','calculatedText']];
const forecastLabels={'Probable':'Cierre previsto','Posible':'En evaluación','Fuera de previsión':'Sin fecha de decisión','Confirmada':'Venta confirmada'};
const forecastCategories=Object.entries(forecastLabels);
const forecastCategoryLabel=v=>forecastLabels[v]||v;
const operationFields=[['operationUsers','Usuarios de la operación actual','users'],['operationAnnual','Estimación anual del alcance actual (€ sin IVA)','calculated'],['operationFirstYear','Estimación del primer año (€ sin IVA)','calculated'],['operationBasis','Cálculo de la operación actual','calculatedText'],['operationTariffVersion','Tarifa aplicada a la operación','calculated'],['forecastBasis','Importe estimado a prever',[['annual','Anual recurrente'],['firstYear','Primer año con onboarding']]]];
const commercialValueFields=[['budgetAmount','Importe del presupuesto sin IVA','amount'],['confirmedAmount','Importe final acordado sin IVA','amount'],['amountOrigin','Origen del importe para forecast','calculated']];
const fields=[
  ['collaborationCompany','Nombre de la empresa'],['opportunityPurpose','Objetivo de la oportunidad',[['sale','Venta a cliente'],['collaboration','Colaboración con partner']]],['name','Cuenta / oportunidad','text',true],['project','Proyecto',projects,true],['accountRole','Tipo de cuenta',accountRoles],...channelFields,['stage','Estado comercial',stages,true],...ownerFields,...responseFields,
  ['accountId','Cuenta vinculada','client'],['sourcePartnerId','Partner / proveedor vinculado','partnerAccount'],['partnerCommission','Comisión del partner sin IVA','amount'],['projectNet','Ingreso del proyecto sin IVA','amount'],...paymentFields,['organisation','Organismo, empresa, proveedor o partner'],['type','Tipo de oportunidad',types],['marketSector','Sector público / privado',marketSectors],['entityType','Tipo de organismo','entity'],['department','Departamento / colectivo','department'],...locationFields,['sector','Actividad / sector específico'],
  ['country','País','country'],['region','Región','region'],['territory','Comunidad / territorio'],
  ...operationFields,...commercialValueFields,...potentialFields,...growthFields,['offering','Qué ofrecemos','offering'],['priority','Prioridad',priorities],['risk','Riesgo'],['contacts','Contactos','contacts'],
  ['source','Fuente','textarea'],['need','Necesidad detectada','textarea'],['proposal','Propuesta de valor','textarea'],
  ['meetings','Reuniones','textarea'],['demos','Demos','textarea'],['emails','Emails y comunicaciones','textarea'],
  ['objections','Objeciones','textarea'],...quoteFields,['amount','Valor de la oportunidad sin IVA','amount',true],['currency','Moneda',['EUR','USD','GBP','MXN','CLP','BRL','COP','PEN'],true],['forecastCategory','Previsión de cierre',forecastCategories,true],['probability','Probabilidad anterior (%)','historical'],
  ['relevantDate','Fecha relevante','date'],['closeDate','Fecha de cierre prevista / efectiva','date',true],['nextDate','Fecha de la próxima acción','date'],
  ['next','Próximo paso','textarea'],['notes','Notas','textarea']
];
let clientTab='clients',customerRole='',customerMarket='',customerActivity='',customerEntity='',customerQuery='',customerProject='',licenseFilter='all',renewalStateFilter='all',customerChannel='',customerPartner='';
let pipelineBucket='open',pipelineTask='all',pipelineSort='arrival';
let quickState=null,quickLinkVersion=null;
const pipelineMatches=(d,bucket=pipelineBucket)=>bucket==='all'||(bucket==='closed'?['Cierre ganado','Cierre perdido'].includes(d.stage):bucket==='paused'?d.stage==='En pausa':active(d));
let trashBatches=[],directoryContactTrash=[],directoryContactTrashError='',trashError='',trashBusy=false,trashGeneration=0;
let lifecycle={projects:[],history:[]},showArchivedProjects=false,loadWarnings=[];
const archivedProject=p=>lifecycle.projects.some(x=>x.name===p&&['Finalizado','No contratado'].includes(x.status));
const visibleProject=p=>showArchivedProjects||!archivedProject(p);
let arrivalDates=new Map();
let rows=[],error='',view='home',project='',subset='',filters={},query='',layout='list',fQuarter=quarterFor(today()),fProject='',fChannel='',fPartner='',editor=null,toastTimer;
const entries=kind=>rows.filter(x=>x.data.kind===kind&&visibleProject(x.data.project));
const opportunities=()=>[
  ...entries('opportunity').map(x=>({...x.data,forecastCategory:forecastCategoryFor(x.data),...publicLocation(x.data),...classification(x.data),accountRole:accountRole(x.data),...channelDetails(x.data),commercialMonth:(x.data.closeDate||'').slice(0,7)})),
  ...renewalOpportunities().map(d=>({...d,forecastCategory:forecastCategoryFor(d),...publicLocation(get(d.id)?.data||d)}))
];
// Las cargas sustituyen rows y directoryState. No se conservan índices entre sesiones.
const recordMaps=new WeakMap();
function get(id){
 if(!id)return;
 if(!recordMaps.has(rows))recordMaps.set(rows,new Map(rows.map(r=>[r.record_id,r])));
 return recordMaps.get(rows).get(id);
}
const searchTexts=new WeakMap();
function searchMatch(d,needle,build){
 if(!searchTexts.has(d))searchTexts.set(d,build());
 return searchTexts.get(d).includes(needle);
}

const openBtn=(d,label,meta='')=>'<button type="button" class="open" data-action="open" data-id="'+esc(d.id)+'">'+esc(label)+(meta?'<span class="meta">'+esc(meta)+'</span>':'')+'</button>';
const button=(a,label,extra='',cl='')=>'<button type="button" class="'+cl+'" data-action="'+a+'" '+extra+'>'+label+'</button>';
const dot=p=>'<span aria-hidden="true" class="dot '+colors[projects.indexOf(p)]+'"></span>';
const tag=(s,c='')=>'<span class="tag '+c+'">'+esc(s)+'</span>';
const priority=d=>tag(d.priority||'Por revisar',d.priority==='Alta'?'warm':d.priority==='Baja'?'neutral':'');
const blank=t=>'<div class="empty">'+esc(t)+'</div>';
const metric=(l,n,sub)=>'<div class="metric"><span class="label">'+esc(l)+'</span><b>'+esc(n)+'</b><small>'+esc(sub)+'</small></div>';
const head=(title,detail,action='')=>'<div class="heading"><div><h1>'+esc(title)+'</h1><p>'+esc(detail)+'</p></div>'+action+'</div>';
const cardHead=(title,detail='',action='')=>'<div class="card-head"><div><h2>'+esc(title)+'</h2>'+(detail?'<p class="sub">'+esc(detail)+'</p>':'')+'</div>'+action+'</div>';
function opts(list,current,placeholder='') {
  if(list===projects)list=list.filter(p=>visibleProject(p)||p===current);
  const options=list.map(x=>Array.isArray(x)?x:[x,x]);
  return (placeholder?'<option value="">'+esc(placeholder)+'</option>':'')+options.map(([v,l])=>'<option value="'+esc(v)+'"'+(v===current?' selected':'')+'>'+esc(l)+'</option>').join('');
}
const projectIds={Zentynel:'zentynel',Flowity:'flowity',Metadology:'metadology',Winessense:'winessense',FROAM:'froam',Sensoneo:'sensoneo'};
const froamRegistered=()=>lifecycle.projects.some(p=>p.id==='froam'&&p.name==='FROAM');
const contactProjectName=id=>projects.find(p=>projectIds[p]===id)||'';
function contactProjectOptions(current=''){
 return projects.filter(p=>projectIds[p]===current||(!archivedProject(p)&&(p!=='FROAM'||froamRegistered()))).map(p=>[projectIds[p],p]);
}
function contactProjectMatches(person,selection){
 return !selection||(selection==='__none__'?!person.projects.length:person.projects.includes(contactProjectName(selection)));
}
function fromDatabase(row) {
  const name=Object.keys(projectIds).find(key=>projectIds[key]===row.project_id)||'';
  return {...(!name&&row.project_id?{pendingProject:row.project_id}:{}),record_id:row.id,version:row.version,timestamp:row.updated_at,reason:row.change_reason,
    data:{...row.data,id:row.id,kind:row.kind,name:row.name,project:name,clientId:row.client_id||'',parentId:row.parent_id||row.data?.parentId||'',
      ...(['client','opportunity'].includes(row.kind)?{contacts:readStoredContacts(row.data)}:{}),
      ...(row.kind==='license'?{licenseStatus:renewalStatus(row.data)}:{})}};
}
async function api(path, options) {
  if (!options) {
    if (path) {
      const versions=await crmConnection.request('crm_versions?record_id=eq.'+encodeURIComponent(path.slice(1))+'&select=*&order=version.desc');
      return versions.map(row=>({...fromDatabase(row.snapshot),timestamp:row.changed_at,reason:row.change_reason}));
    }
    const records=[];
    let offset=0;
    while (true) {
      const page=await crmConnection.request('crm_records?select=*&order=id&limit=1000&offset='+offset);
      records.push(...page.map(fromDatabase));
      if (page.length<1000) return records;
      offset+=1000;
    }
  }
  const {data,version,reason}=JSON.parse(options.body);
  const payload={
    id:data.id,project_id:projectIds[data.project]||null,kind:data.kind,
    name:data.name,data,parent_id:data.kind==='activity'?data.parentId:null,client_id:data.kind==='license'?data.clientId:null,change_reason:reason.trim()||'Actualización'
  };
  const saved=await crmConnection.request('crm_records'+(version>=0?'?id=eq.'+data.id+'&version=eq.'+version:''),{
    method:version>=0?'PATCH':'POST',
    headers:{Prefer:'return=representation'},
    body:JSON.stringify(payload)
  });
  if(!saved?.length) throw Object.assign(Error('Hay una versión más reciente. Cierra la ficha y vuelve a abrirla antes de guardar.'),{status:409});
  return {ok:true};
}
let loadGeneration=0;
function invalidateDirectory(){
  directoryReady=false;
  directoryState={accounts:[],contacts:[],links:[]};
  selectedDirectoryContacts.clear();
  directoryExportContext=null;
  $('contact-export-dialog')?.remove();
}
async function load() {
  const requestId=++loadGeneration;
  const warnings=[];
  const optional=async(path,number)=>{try{return await crmConnection.request(path);}catch(e){if(!['PGRST202','42883'].includes(e.code))throw e;warnings.push('Falta ejecutar la consulta '+number+' en Supabase. '+(number===31?'La gestión de estados de proyectos está pendiente.':number===33?'La base de contactos independientes está pendiente.':'El orden por llegada está pendiente.'));return null;}};
  try {const [records,arrivals,state,directory]=await Promise.all([api(''),optional('rpc/crm_pipeline_arrivals',30),optional('rpc/crm_project_lifecycle',31),optional('rpc/crm_directory',33)]);
  if(requestId!==loadGeneration)return;
  for(const p of state?.projects||[]){
    if(p.id&&p.name&&!Object.hasOwn(projectIds,p.name)&&!Object.values(projectIds).includes(p.id)){
      Object.defineProperty(projectIds,p.name,{value:p.id,enumerable:true});projects.push(p.name);colors.push('project-'+encodeURIComponent(p.id));
    }
  }
  rows=records.map(r=>r.pendingProject?{...r,data:{...r.data,project:contactProjectName(r.pendingProject)}}:r);if(directory&&Array.isArray(directory.contacts)&&Array.isArray(directory.accounts)&&Array.isArray(directory.links)){directoryState=directory;directoryReady=true;}else invalidateDirectory();
  if(state&&Array.isArray(state.projects))lifecycle=state;if(Array.isArray(arrivals))arrivalDates=new Map(arrivals.map(r=>[r.id,r.arrivedAt]));loadWarnings=warnings;error='';}
  catch(e){if(requestId!==loadGeneration)return;error=e.message;invalidateDirectory();}
  if(editor?.data.kind==='client'&&$('editor')&&$('modal').open){syncPotential();syncGrowth();}
  if(view==='trash')await loadTrash();else render();
  const linkedId=new URL(location.href).searchParams.get('record');
  if(!error&&linkedId&&!load.openedLinkedRecord){const linked=get(linkedId);load.openedLinkedRecord=true;if(linked)showEditor(linked);else toast('La ficha no está disponible o está en la papelera.');}

}
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3500);}
function route(){
  const [next,p,v]=location.hash.slice(1).split('/');
  if(next==='quick'){quickLinkVersion=/^\d+$/.test(v||'')?Number(v):null;quickState=null;}
  view=navItems.some(x=>x[0]===next)||[...secondaryViews,'project','quick'].includes(next)?next:'mi-semana';
  project=projects.find((_,i)=>colors[i]===p)||'';
  filters={};query='';subset='';pipelineBucket='open';pipelineTask='all';render();if(view==='trash')loadTrash();
}
function jump(v,p=''){location.hash=v+(p?'/'+colors[projects.indexOf(p)]:'');}
function toggleMobileMenu(open){
 const shell=document.querySelector('.crm-shell'),trigger=$('crm-mobile-menu');
 if(!shell||!trigger)return;
 shell.classList.toggle('crm-mobile-menu-open',open);
 trigger.setAttribute('aria-expanded',String(open));
 if(open){$('crm-sidebar')?.scrollIntoView({block:'start'});$('nav')?.querySelector('button.active,button')?.focus({preventScroll:true});}
}
function render(){
  $('nav').innerHTML='<div class="nav-label">Seguimiento</div>'+navItems.map(([v,i,l])=>button('nav','<span class="nav-icon" aria-hidden="true">'+i+'</span>'+l,'data-view="'+(v==='home'?'mi-semana':v)+'"',navigationGroup(view)===v?'active':'')).join('')+button('client-report','<span class="nav-icon" aria-hidden="true">▥</span>Informes de clientes')+'<details class="nav-projects"'+(view==='project'?' open':'')+'><summary>Proyectos</summary>'+projects.filter(visibleProject).map(p=>button('project',dot(p)+p,'data-project="'+p+'"',view==='project'&&project===p?'active':'')).join('')+'<label class="archive-project-toggle"><input type="checkbox" id="show-archived-projects"'+(showArchivedProjects?' checked':'')+'> Mostrar archivados</label></details>';
  if(navigationGroup(view)==='home')$('crm-mobile-home')?.setAttribute('aria-current','page');else $('crm-mobile-home')?.removeAttribute('aria-current');
  $('breadcrumb').textContent=view==='quick'?'Actualización rápida':view==='project'?project:(navItems.find(x=>x[0]===navigationGroup(view))?.[2]||'Seguimiento comercial');
  $('page').innerHTML=error?'<div class="card"><p class="error">'+esc(error)+'</p>'+button('reload','Volver a cargar')+'</div>':({home,pipeline,project:pipeline,forecast,reviews,clients,sales,trash,directory:directoryView,'cross-selling':relationshipView,'project-management':projectManagement,quick:quickFollowup,'mi-semana':()=>KairuWeek.render()}[view]||home)();
  if(!error)$('page').insertAdjacentHTML('afterbegin',sectionTabs());
  if(!error&&view==='directory')updateDirectoryExportCount();
  if(!error&&loadWarnings.length)$('page').insertAdjacentHTML('afterbegin','<div class="card" role="status">'+loadWarnings.map(message=>'<p>'+esc(message)+'</p>').join('')+'</div>');
}
const lifecycleStatuses=['En evaluación','Activo','En pausa','Finalizado','No contratado'];
function projectManagement(){
 if(!lifecycle.projects.length)return head('Gestionar proyectos','Ejecuta la consulta 31 en Supabase y pulsa Actualizar. Tus fichas se conservan.');
 const notices='<aside class="crm-context-note project-rules"><div><strong>Los proyectos de representación empiezan al cerrar el contrato</strong><p class="sub">Usa Prospectos para las empresas con las que todavía estás negociando. FROAM es un proyecto propio de KairuTech y no necesita contrato de representación. Cambiar aquí el estado no crea proyectos nuevos.</p></div></aside>';
 const cards=lifecycle.projects.map(p=>{
  const pending=rows.filter(r=>r.data.project===p.name&&r.data.next&&r.data.nextDate&&!['Cierre ganado','Cierre perdido'].includes(r.data.stage)).length;
  return '<article class="card project-setting"><div class="project-setting-head"><h2>'+esc(p.name)+'</h2>'+tag(p.status)+'</div><p class="sub">'+pending+(pending===1?' seguimiento con fecha':' seguimientos con fecha')+'</p>'+
   '<details><summary>Cambiar estado</summary><form data-lifecycle-project="'+esc(p.id)+'" data-version="'+esc(p.version)+'"><div class="fields"><label>Estado<select name="status">'+opts(lifecycleStatuses,p.status)+'</select></label><label>Motivo del cambio<input name="reason"></label></div>'+
   '<p class="sub">Finalizado y No contratado: salen de las vistas habituales y del correo diario, y se retiran los accesos del portal. Las tareas y el historial se conservan. Reactivar no vuelve a compartir el acceso.</p><button class="primary" type="submit">Guardar estado</button><p class="error" role="alert"></p></form></details></article>';
 }).join('');
 const history=lifecycle.history.map(h=>'<p>'+esc((lifecycle.projects.find(p=>p.id===h.project_id)?.name||h.project_id)+' · '+h.previous_status+' → '+h.new_status+' · '+new Date(h.changed_at).toLocaleString('es-ES')+(h.reason?' · '+h.reason:''))+'</p>').join('');
 return head('Gestionar proyectos','Consulta el estado de cada proyecto y cambia solo lo que necesites.')+notices+'<div class="project-settings-grid">'+cards+'</div><details class="card"><summary>Historial de proyectos</summary>'+(history||blank('Todavía no hay cambios de estado registrados.'))+'</details>';
}
document.addEventListener('submit',async e=>{const f=e.target;if(!f.matches('[data-lifecycle-project]'))return;e.preventDefault();const button=f.querySelector('button');button.disabled=true;try{await crmConnection.request('rpc/crm_project_set_status',{method:'POST',body:JSON.stringify({p_project:f.dataset.lifecycleProject,p_status:f.elements.status.value,p_version:Number(f.dataset.version),p_reason:f.elements.reason.value})});await load();toast('Estado de proyecto guardado');}catch(error){f.querySelector('.error').textContent=error.message;button.disabled=false;}});
function dashboardSection(key,title,count,content,description=''){
  const opened=expandedDashboardSections.has(key)?' open':'';
  const badge=count==null?'':'<span class="dashboard-count">'+esc(count)+'</span>';
  return '<details class="card dashboard-section" data-dashboard-section="'+esc(key)+'"'+opened+'>'+
    '<summary><span>'+esc(title)+'</span>'+badge+'</summary>'+
    '<div class="dashboard-content">'+(description?'<p class="sub">'+esc(description)+'</p>':'')+content+'</div></details>';
}

function home(){
  return head('Seguimientos','Consulta y actualiza las próximas acciones de las fichas. Para ordenar tu tiempo, usa Mi semana.',button('nav','Abrir Mi semana','data-view="mi-semana"','primary'))+
    todayContactsPanel()+renewalAlertPanel()+relationshipDashboard();
}
function scoped(){
  const index=contactLinks(),day=today();
  if(index.pipelineDay!==day||index.pipelineLifecycle!==lifecycle){
   index.pipeline=opportunities();index.pipelineDay=day;index.pipelineLifecycle=lifecycle;
  }
  return index.pipeline.filter(d=>{
    if(view==='project'&&d.project!==project)return false;
    if(subset==='spain'&&d.country!=='España')return false;
    if(subset==='portugal'&&d.country!=='Portugal')return false;
    if(subset==='latam'&&d.region!=='Latinoamérica')return false;
    if(subset==='dip'&&!/diputaci/i.test([d.name,d.organisation,d.sector,d.tags].join(' ')))return false;
    if(subset==='road'&&!/carreter|infraestructura viaria/i.test([d.name,d.sector,d.need,d.tags].join(' ')))return false;
    return true;
  });
}
function filtered(includeTask=true,bucket=pipelineBucket){
  const normalize=s=>String(s??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
  const needle=normalize(query);
  return scoped().filter(d=>pipelineMatches(d,bucket)&&(!includeTask||pipelineTaskMatches(d))&&filterFields.every(([k])=>!filters[k]||d[k]===filters[k])&&(!query||searchMatch(d,needle,()=>normalize([d.name,d.organisation,d.contact,contactSummary(readContacts(d)),d.next,d.sector,d.entityType,d.department,d.municipality,d.marketSector,d.channelPartner,commercialOwner(d).commercialOwnerName].join(' ')))));
}
function pipelineTaskMatches(d,key=pipelineTask){return key==='all'||active(d)&&(key==='missing'?missingNextStep({...d,kind:'opportunity'}):Boolean(String(d.next||'').trim())&&Boolean(d.nextDate)&&(key==='today'?d.nextDate===today():d.nextDate<today()));}
function pipelineTaskViews(){const base=filtered(false,'open');return [['all','Todas abiertas'],['today','Hoy'],['overdue','Vencidas'],['missing','Sin próximo paso']].map(([key,label])=>button('pipeline-task',label+' ('+base.filter(d=>pipelineTaskMatches(d,key)).length+')','data-key="'+key+'" aria-pressed="'+(pipelineBucket==='open'&&pipelineTask===key)+'"',pipelineBucket==='open'&&pipelineTask===key?'selected':'')).join('');}
function pipelineAmountLabel(d){if(!value(d.amount))return '';if(d.stage==='Cierre ganado'||/confirmado|acordado|final/i.test(d.amountOrigin||''))return 'Confirmado';if(/presupuesto/i.test(d.amountOrigin||'')||['Enviado','Aceptado'].includes(d.quoteStatus))return 'Presupuestado';return 'Estimado';}
let pipelineFiltersOpen=false;
const mainPipelineFilters=['project','stage','forecastCategory'];
function pipelineFilterTags(){
 return filterFields.filter(([k])=>filters[k]).map(([k,l])=>button('remove-filter',esc(l)+': '+esc(k==='forecastCategory'?forecastCategoryLabel(filters[k]):k==='commercialMonth'?monthLabel(filters[k]):filters[k])+' ×','data-key="'+k+'" aria-label="'+esc('Quitar filtro '+l)+'"','filter-tag')).join('')+(query?button('remove-filter','Buscar: '+esc(query)+' ×','data-key="query"','filter-tag'):'');
}
function syncPipelineFilterControls(){
 if($('pipeline-task-views'))$('pipeline-task-views').innerHTML=pipelineTaskViews();
 if($('pipeline-filter-tags'))$('pipeline-filter-tags').innerHTML=pipelineFilterTags();
 const n=filterFields.filter(([k])=>!mainPipelineFilters.includes(k)&&filters[k]).length;
 if($('more-pipeline-filters'))$('more-pipeline-filters').textContent='Más filtros'+(n?' ('+n+')':'');
}
function froamContactsPanel(){
 const enabled=froamRegistered()&&!archivedProject('FROAM');
 if(!froamRegistered())return '<section class="card froam-contacts"><h2>Activar FROAM</h2><p>Ejecuta la consulta 37 incluida en el ZIP y vuelve a cargar el CRM antes de guardar fichas de FROAM.</p></section>';
 const people=directoryReady?directoryRelationships().filter(r=>r.kind==='contact'&&(r.assignedProject==='FROAM'||r.targets.some(t=>get(t.id)?.data.project==='FROAM'))).sort((a,b)=>(a.profile.nextContact||'9999').localeCompare(b.profile.nextContact||'9999')||a.name.localeCompare(b.name,'es')):[];
 const accounts=rows.filter(({data:d})=>d.kind==='client'&&d.project==='FROAM');
 return '<section class="card froam-contacts" aria-labelledby="froam-contacts-title"><div class="froam-contacts-heading"><div><h2 id="froam-contacts-title">Contactos de FROAM</h2><p class="sub">Asigna FROAM desde el directorio de Contactos o vincula personas desde una cuenta de FROAM.</p></div>'+
  (enabled?button('froam-new-account','＋ Cuenta en FROAM','','primary'):'')+'</div>'+
  (directoryReady?(people.length?'<ul class="froam-contact-list">'+people.map(person=>{
   const due=person.profile.nextContact||'';
   return '<li><div>'+button('directory-edit',esc(person.name),'data-id="'+esc(person.directoryContactId)+'"','record-open')+
   '<p class="sub">'+esc(person.account.name)+' · '+esc(due?'Próximo contacto: '+short(due):'Sin próximo contacto')+'</p></div>'+
   (outreachBlocked(person)?'<span class="sub">No contactar</span>':enabled?button('contact-interaction','Registrar contacto','data-id="'+esc(person.directoryContactId)+'" aria-label="'+esc('Registrar contacto con '+person.name)+'"'):'')+'</li>';
  }).join('')+'</ul>':blank('Todavía no hay contactos vinculados a FROAM.')):'<p class="sub">El directorio no está disponible. Puedes abrir las cuentas de FROAM para ver sus fichas.</p>')+
  (accounts.length?'<details><summary>Cuentas de FROAM ('+accounts.length+')</summary>'+accounts.map(({data:d})=>'<div class="record">'+openBtn(d,d.name)+'</div>').join('')+'</details>':'')+'</section>';
}
function pipeline(){
  const all=scoped(),scope=all.filter(d=>pipelineMatches(d)),title=view==='project'?project:'Pipeline comercial';
  const specialized=view==='project'&&subsets[project];
  const available=filterFields.filter(([k])=>view!=='project'||k!=='project');
  const field=([k,l])=>'<label>'+l+'<select data-filter="'+k+'">'+opts([...new Set([...(k==='sector'?activitySectors:[]),...scope.map(d=>d[k]).filter(Boolean)])].sort((a,b)=>a.localeCompare(b,'es')).map(v=>k==='commercialMonth'?[v,monthLabel(v)]:k==='forecastCategory'?[v,forecastCategoryLabel(v)]:k==='opportunityPurpose'?[v,v==='collaboration'?'Colaboración con partner':'Venta a cliente']:v),filters[k],'Todos')+'</select></label>';
  const basic=mainPipelineFilters.map(k=>available.find(f=>f[0]===k)).filter(Boolean).map(field).join(''),extra=available.filter(([k])=>!mainPipelineFilters.includes(k)).map(field).join(''),extraCount=available.filter(([k])=>!mainPipelineFilters.includes(k)&&filters[k]).length;
  const froam=view==='project'&&project==='FROAM';
  const projectContext=froam?'<div class="project-context"><span class="project-context-tag">'+dot(project)+' Proyecto propio · FROAM</span>'+(froamRegistered()&&!archivedProject('FROAM')?button('new','＋ Oportunidad en este proyecto','','primary'):'')+'</div>':view==='project'?'<div class="project-context"><span class="project-context-tag">'+dot(project)+' Proyecto activo · '+esc(project)+'</span>'+button('new','＋ Oportunidad en este proyecto','','primary')+'</div>':'';
  return projectContext+head(title,view==='project'?'Oportunidades y seguimiento del proyecto.':'Prospección, cierre, renovación y seguimiento en una sola vista.')+
    (froam?froamContactsPanel():'')+(view==='project'&&directoryReady?'<div class="chips">'+button('directory-project-open','Ver contactos de '+esc(project))+'</div>':'')+(specialized?'<div class="chips">'+specialized.map(([k,l])=>button('subset',l,'data-key="'+k+'"',k===subset?'selected':'')).join('')+'</div>':'')+
    '<div class="chips">'+[['open','Abiertas'],['closed','Cerradas'],['paused','En pausa'],['all','Todas']].map(([bucket,label])=>button('pipeline-bucket',label+' ('+all.filter(d=>pipelineMatches(d,bucket)).length+')','data-key="'+bucket+'"',pipelineBucket===bucket?'selected':'')).join('')+'</div>'+
    '<div class="card"><div id="pipeline-task-views" class="chips pipeline-task-views" aria-label="Seguimiento de oportunidades">'+pipelineTaskViews()+'</div><div class="filters pipeline-main-filters"><label class="filter-search">Buscar<input type="search" id="query" value="'+esc(query)+'" placeholder="Cuenta, contacto o próximo paso"></label>'+basic+button('more-pipeline-filters','Más filtros'+(extraCount?' ('+extraCount+')':''),'id="more-pipeline-filters" aria-controls="pipeline-extra-filters" aria-expanded="'+pipelineFiltersOpen+'"')+'</div><div id="pipeline-extra-filters" class="filters pipeline-extra-filters"'+(pipelineFiltersOpen?'':' hidden')+'>'+extra+'</div><div id="pipeline-filter-tags" class="chips filter-tags">'+pipelineFilterTags()+'</div>'+
    '<div class="chips">'+[['compact','Vista rápida'],['list','Lista completa'],['board','Por etapa']].map(([key,label])=>button('layout',label,'data-key="'+key+'" aria-pressed="'+(layout===key)+'"',layout===key?'selected':'')).join('')+button('clear','Limpiar filtros')+'<label class="pipeline-sort">Ordenar<select id="pipeline-sort">'+opts([['arrival','Llegada · recientes primero'],['next','Próxima acción'],['amount','Importe · por moneda']],pipelineSort)+'</select></label></div><div id="results">'+resultTable()+'</div></div>';
}
function missingNextStep(d){return d.kind==='opportunity'&&active(d)&&(!String(d.next||'').trim()||!d.nextDate);}
function pipelineNextStep(d){const open=active(d),action=String(d.next||'').trim(),date=d.nextDate;const state=!open?'inactive':!action||!date?'missing':date<today()?'overdue':date===today()?'today':'upcoming';const labels={inactive:'Seguimiento',missing:'Sin seguimiento completo',overdue:'Vencida',today:'Hoy',upcoming:'Próxima'};return button('quick-open','<span class="next-step-status">'+labels[state]+'</span><span class="next-step-action">'+esc(action||'Indicar próxima acción')+'</span>'+(date?'<time datetime="'+esc(date)+'">'+esc(short(date))+'</time>':''),'data-id="'+esc(d.id)+'" aria-label="'+esc('Actualizar seguimiento de '+d.name)+'"','pipeline-next-step '+state);}
function showPipelineProject(d){return view!=='project'?d.project:'';}
// Solo se pagina la presentación. CSV, totales y previsión usan el conjunto completo.
const listPages=new Map();
addEventListener('crm-locked',()=>listPages.clear());
function listWindow(id,items,criteria){
 const key=JSON.stringify(criteria),size=100;
 const state=listPages.get(id);
 const page=Math.min(state?.key===key?state.page:0,Math.max(0,Math.ceil(items.length/size)-1));
 listPages.set(id,{key,page});
 const start=page*size;
 const nav=items.length<=size?'':'<div class="contact-pages">'+
  '<button type="button" data-window="'+id+'" data-step="-1" '+(!page?'disabled':'')+'>Anterior</button>'+
  '<span>'+(start+1)+'–'+Math.min(start+size,items.length)+' de '+items.length+'</span>'+
  '<button type="button" data-window="'+id+'" data-step="1" '+(start+size>=items.length?'disabled':'')+'>Siguiente</button></div>';
 return {nav,items:items.slice(start,start+size)};
}
document.addEventListener('click',e=>{
 const button=e.target.closest('button[data-window]');
 if(!button)return;
 const id=button.dataset.window,state=listPages.get(id);
 if(!state||!$(id))return;
 state.page=Math.max(0,state.page+Number(button.dataset.step));
 $(id).innerHTML=id==='results'?resultTable():customerResults();
 $(id).scrollIntoView({block:'start'});
});
function resultTable(){
  const arrived=d=>{const time=Date.parse(arrivalDates.get(d.id)||get(d.id)?.data.createdAt||'');return Number.isFinite(time)?time:0;};
  const arrival=(a,b)=>arrived(b)-arrived(a)||String(b.id).localeCompare(String(a.id));
  const allRows=filtered().sort((a,b)=>pipelineSort==='next'?(a.nextDate||'9999').localeCompare(b.nextDate||'9999')||arrival(a,b):pipelineSort==='amount'?String(a.currency||'EUR').localeCompare(String(b.currency||'EUR'))||(Number.isFinite(Number(b.amount))&&value(b.amount)?Number(b.amount):-1)-(Number.isFinite(Number(a.amount))&&value(a.amount)?Number(a.amount):-1)||arrival(a,b):arrival(a,b));
  const page=layout==='board'?{items:allRows,nav:''}:listWindow('results',allRows,[view,project,subset,filters,query,layout,pipelineBucket,pipelineTask,pipelineSort]);
  const data=page.items;
  if(!allRows.length)return blank('No hay oportunidades en esta vista. Puedes crear una desde el botón superior.');
  const incomplete=allRows.filter(missingNextStep).length;const count='<p class="sub">'+allRows.length+' '+(allRows.length===1?'oportunidad':'oportunidades')+(incomplete?' · '+incomplete+' sin próximo paso o fecha':'')+'</p>'+page.nav;
  if(layout==='compact')return count+'<ul class="pipeline-compact-list">'+data.map(d=>{
    const projectLabel=showPipelineProject(d);
    return '<li><div class="compact-identity">'+openBtn(d,d.name)+pipelinePerson(d)+(projectLabel?'<p class="sub">'+esc(projectLabel)+'</p>':'')+'</div><div class="compact-stage">'+tag(d.stage||'Sin etapa')+(d.priority?priority(d):'')+'</div>'+pipelineNextStep(d)+'</li>';
  }).join('')+'</ul>';
  if(layout==='board')return count+'<div class="board">'+stages.filter(stage=>pipelineMatches({stage})).map(s=>'<section class="lane"><h3>'+esc(s)+' · '+data.filter(d=>d.stage===s).length+'</h3>'+data.filter(d=>d.stage===s).map(d=>'<div class="pipeline-board-record">'+openBtn(d,d.name)+pipelinePerson(d)+pipelineNextStep(d)+'</div>').join('')+'</section>').join('')+'</div>';
  const showProject=view!=='project';
  const origin=d=>{const channel=channelDetails(d);return channel.channelType==='Venta directa'?'Venta directa':channel.channelPartner||channel.channelType;};
  return count+'<div class="scroll pipeline-scroll"><table class="crm-list pipeline-table"><thead><tr><th>Cuenta</th>'+(showProject?'<th>Proyecto</th>':'')+'<th>Tipo</th><th>Sector</th><th>Departamento</th><th>Origen</th><th>Estado</th><th>Importe</th><th>Próximo paso</th></tr></thead><tbody>'+data.map(d=>'<tr><td><div class="pipeline-account">'+openBtn(d,d.name)+priority(d)+'</div>'+pipelinePerson(d)+'</td>'+(showProject?'<td>'+esc(d.project)+'</td>':'')+'<td>'+esc(isCollaboration(d)?'Colaboración con partner':accountRole(d))+'</td><td>'+esc(d.sector||'—')+'</td><td>'+esc(d.department||'—')+'</td><td>'+esc(origin(d))+'</td><td>'+tag(d.kind==='license'?renewalStatus(get(d.id).data):isCollaboration(d)?collaborationStageLabel(d.stage):d.stage||'Prospección',d.stage==='Cierre ganado'?'green':'neutral')+'<small class="amount-origin">'+esc(forecastCategoryLabel(forecastCategoryFor(d)))+'</small></td><td class="nobr">'+(value(d.amount)?esc(money(Number(d.amount),d.currency))+'<small class="amount-origin">'+esc(pipelineAmountLabel(d))+'</small>':'—')+'</td><td>'+pipelineNextStep(d)+'</td></tr>').join('')+'</tbody></table></div>';
}
const goalFields=[['name','Objetivo','text',true],['project','Proyecto',projects,true],['quarter','Trimestre (AAAA-T1 a AAAA-T4)','quarter',true],['currency','Moneda',['EUR','USD','GBP','MXN','CLP','BRL','COP','PEN'],true],['conservative','Conservador','amount'],['base','Base','amount'],['upside','Optimista','amount'],['linked','Sustituir por una oportunidad','link'],['notes','Notas y supuestos','textarea']];
const reviewFields=[['name','Título','text',true],['reviewDate','Fecha de revisión','date',true],['project','Proyecto',projects],['reviewNext','Próxima revisión','date'],['notes','Decisiones, cambios de prioridad y próximos pasos','textarea',true]];
function validForecastAmount(d){return Number.isFinite(Number(d.amount))&&Number(d.amount)>0;}
function forecast(){
 const all=opportunities().filter(d=>!isCollaboration(d)&&(!fChannel||channelDetails(d).channelType===fChannel)&&(!fPartner||channelDetails(d).channelPartner===fPartner)&&(!fProject||d.project===fProject));
 const candidates=all.filter(d=>quarterFor(d.closeDate)===fQuarter&&!['Cierre perdido','En pausa'].includes(d.stage)&&d.quoteStatus!=='Rechazado');
 const ready=candidates.filter(d=>validForecastAmount(d)&&['Confirmada','Probable','Posible'].includes(forecastCategoryFor(d)));
 const pending=all.filter(d=>(!d.closeDate||quarterFor(d.closeDate)===fQuarter)&&active(d)&&d.quoteStatus!=='Rechazado'&&forecastCategoryFor(d)!=='Fuera de previsión'&&(!d.closeDate||!validForecastAmount(d)||forecastCategoryFor(d)==='Por clasificar'));
 const totals=new Map();for(const d of ready){const c=d.currency||'EUR',a=Number(d.amount),cat=forecastCategoryFor(d),sum=totals.get(c)||[0,0,0];if(cat==='Confirmada')sum[0]+=a;if(['Confirmada','Probable'].includes(cat))sum[1]+=a;sum[2]+=a;totals.set(c,sum);}
 const format=i=>[...totals].sort().map(([c,a])=>money(a[i],c)).join(' · ')||'—';
 const year=Number(fQuarter.slice(0,4)),periods=[...new Set([year-1,year,year+1,Number(today().slice(0,4)),...all.map(d=>Number(d.closeDate?.slice(0,4))).filter(Boolean)])].sort((a,b)=>a-b).flatMap(y=>[1,2,3,4].map(q=>y+'-T'+q));
 const record=d=>'<div class="record">'+openBtn(d,d.name,d.project+' · '+(d.amountOrigin||'Importe de la ficha')+' · '+(value(d.amount)?money(Number(d.amount),d.currency):'Sin importe')+' · '+short(d.closeDate))+tag(forecastCategoryLabel(forecastCategoryFor(d)))+'</div>';
 const goals=entries('goal').map(r=>r.data).filter(d=>d.quarter===fQuarter&&(!fProject||d.project===fProject));
 return head('Previsión trimestral','Sin IVA · escenarios acumulados, no sumables.')+
 '<div class="forecast-controls"><label>Trimestre<select id="quarter">'+opts(periods,fQuarter)+'</select></label><label>Proyecto<select id="forecast-project">'+opts(projects,fProject,'Todos')+'</select></label><label>Canal<select id="forecast-channel">'+opts(channelTypes,fChannel,'Todos')+'</select></label><label>Partner / distribuidor<select id="forecast-partner">'+opts(knownPartners(),fPartner,'Todos')+'</select></label></div>'+
 '<section class="forecast-overview" aria-label="Escenarios de previsión"><div class="forecast-overview-head"><h2>Tres escenarios, no tres totales</h2><p class="sub">Cada escenario incluye al anterior. No los sumes. El potencial de crecimiento queda fuera.</p></div>'+
 '<div class="grid metrics forecast-metrics">'+[['Confirmado','Ya vendido','Ventas aceptadas formalmente'],['+ Previsto','Vendido + cierres previstos','Añade los cierres que esperas conseguir'],['+ En evaluación','Si se cierra lo que está en evaluación','Añade las operaciones que aún estás evaluando']].map(([badge,title,detail],i)=>'<div class="forecast-step forecast-step-'+i+'"><span class="forecast-step-badge">'+esc(badge)+'</span>'+metric(title,format(i),detail)+'</div>').join('')+'</div></section>'+
 '<section class="card">'+cardHead('Operaciones del trimestre',ready.length+' incluidas en los escenarios.')+(candidates.length?candidates.map(record).join(''):blank('Sin operaciones para este trimestre.'))+'</section>'+
 '<details class="card"'+(pending.length?' open':'')+'><summary>Trimestre seleccionado y operaciones sin fecha · Datos pendientes o previsión por clasificar · '+pending.length+'</summary><p class="sub">No se han convertido los porcentajes anteriores en categorías. Revisa valor, cierre y previsión antes de incluir cada operación.</p>'+pending.map(record).join('')+'</details>'+
 growthForecast(all)+
 (goals.length?'<details class="card"><summary>Objetivos anteriores · no incluidos en estos escenarios</summary>'+goals.map(d=>'<div class="record">'+openBtn(d,d.name,d.project)+'</div>').join('')+'</details>':'');
}

function reviews(){
  const history=entries('review').map(r=>r.data).sort((a,b)=>(b.reviewDate||'').localeCompare(a.reviewDate||''));
  const nextReview=history.find(d=>d.reviewNext)?.reviewNext;
  return head('Decisiones',nextReview?'Próxima revisión · '+short(nextReview):'Conserva las decisiones y fechas acordadas en cada revisión.',button('review','＋ Registrar decisión','','primary'))+
  '<section class="card">'+cardHead('Histórico de revisiones')+
  (history.length?history.map(d=>'<div class="record">'+openBtn(d,d.name,short(d.reviewDate)+' · '+(d.project||'Todos los proyectos')+(d.reviewNext?' · Próxima '+short(d.reviewNext):''))+'</div>').join(''):blank('Todavía no hay revisiones registradas.'))+'</section>';
}
function formField([key,label,typ='text',required=false],data){
  if(typ==='historical')return '<input type="hidden" name="'+key+'" value="'+esc(data[key]??'')+'">';
  if(typ==='calculated'||typ==='calculatedText')return '<label'+(typ==='calculatedText'?' class="wide"':'')+'>'+esc(label)+(typ==='calculatedText'?'<textarea readonly name="'+key+'">'+esc(data[key]||'')+'</textarea>':'<input readonly name="'+key+'" value="'+esc(data[key]??'')+'">')+'</label>';
  if(typ==='users')return '<label>'+esc(label)+'<input type="number" name="'+key+'" value="'+esc(data[key]??'')+'" min="'+(key==='operationUsers'?0:1)+'" step="1" placeholder="Ej. 200"></label>';
  if(typ==='partnerAccount')return '<label>'+esc(label)+'<select name="sourcePartnerId">'+opts(entries('client').map(r=>r.data).filter(a=>isPartnerAccount(a)&&a.project===data.project).map(a=>[a.id,a.name]),data.sourcePartnerId||'','Sin vincular')+'</select></label>';
  if(typ==='offering'){const values=[...new Set([...(offeringsByProject[data.project]||['Otro servicio']),...(data.offering?[data.offering]:[])])];return '<label>Qué ofrecemos<select name="offering">'+opts(values,data.offering||'','Seleccionar')+'</select></label>';}
  if(typ==='municipality')return municipalityEditor(data);
  if(['municipality','province','autonomousCommunity'].includes(key))return '<input type="hidden" name="'+key+'" value="'+esc(data[key]||'')+'">';
  if(typ==='department'){
    const current=data.department||'',custom=Boolean(current&&!departmentOptions.includes(current)),other=current==='Otros';
    return '<div class="department-field" data-custom-department="'+esc(custom&&!other?current:'')+'"><label>'+esc(label)+'<select data-department-choice>'+opts([...departmentOptions,'Otros'],custom?'Otros':current,'Seleccionar')+'</select></label><label data-department-detail'+(custom?'':' hidden')+'>Especificar departamento<input name="department" value="'+esc(other?'':current)+'" placeholder="Ej. Policía Portuaria"'+(custom?' required':'')+'></label></div>';
  }
  if(typ==='collective')return '<label>'+esc(label)+'<input name="beneficiaryCollective" list="collective-options" value="'+esc(data.beneficiaryCollective||'')+'" placeholder="Ej. Personal de tiendas"><datalist id="collective-options">'+['Personal de tiendas','Personal sanitario','Personal educativo','Personal de almacén / logística','Personal de oficina','Personal operativo'].map(v=>'<option value="'+esc(v)+'"></option>').join('')+'</datalist></label>';
  if(key==='sector')return '<label>Actividad / sector<input name="sector" list="activity-options" value="'+esc(data.sector||'')+'" placeholder="Retail, Educación, Sanidad…"><datalist id="activity-options">'+[...new Set([...activitySectors,...rows.map(r=>r.data.sector).filter(Boolean)])].map(v=>'<option value="'+esc(v)+'"></option>').join('')+'</datalist></label>';
  if(typ==='contacts')return contactsEditor(readContacts(data),data);
  if(key==='payerName')return '<label>Nombre de otra entidad<input name="payerName" value="'+esc(data.payerName||'')+'"'+(data.payerType==='Otra entidad'?'':' disabled')+'></label>';
  if(typ==='partner'){
    const direct=data.channelType==='Venta directa';
    return '<label'+(direct?' hidden':'')+'>Partner de origen<input name="channelPartner" list="channel-partners" value="'+esc(direct?'':data.channelPartner||'')+'"'+(direct?' disabled':' required')+'><datalist id="channel-partners">'+
      knownPartners().map(name=>'<option value="'+esc(name)+'"></option>').join('')+'</datalist></label>';
  }
  if(typ==='entity')return '<label>'+esc(label)+'<input name="'+key+'" list="entity-types" value="'+esc(data[key]||'')+'" placeholder="Selecciona o escribe otro"><datalist id="entity-types">'+knownEntityTypes(false).map(name=>'<option value="'+esc(name)+'"></option>').join('')+'</datalist></label>';
  const v=key==='accountRole'?accountRole(data):key==='marketSector'?classification(data).marketSector:key==='channelType'?channelDetails(data).channelType:data[key]??'', name=' name="'+key+'"'+(required?' required':'');
  if(key==='clientStatus'||key==='collaborationStatus'){
    const partner=key==='collaborationStatus', stages=partner?partnerStages:customerStages;
    const value=partner===isPartnerAccount(data)?phaseCode(data):(partner?'Potencial':'');
    const choices=stages.some(([k])=>k===value)?stages:[[value,value],...stages];
    return '<label>Situación comercial<select'+name+'>'+opts(choices,value)+'</select></label>';
  }
  if(key==='accountRole'||key==='channelType'){
    const role=key==='accountRole';
    return '<label>'+(role?'Tipo de cuenta':'Origen')+'<select'+name+'>'+opts(role?roleOptions:originOptions,role?roleValue(data):v,'Seleccionar')+'</select></label>';
  }
  const list=typ==='client'?entries('client').map(r=>r.data).filter(d=>d.project===data.project||d.id===v).map(d=>[d.id,[d.name,d.country,d.project].filter(Boolean).join(' · ')]):Array.isArray(typ)?(typ===projects?typ.filter(p=>visibleProject(p)||p===data.project):typ):typ==='country'?[...new Set([...countries,...opportunities().map(x=>x.country).filter(Boolean)])].sort((a,b)=>a.localeCompare(b,'es')):typ==='region'?[...new Set([...regions,...opportunities().map(x=>x.region).filter(Boolean)])]:typ==='link'?opportunities().filter(d=>(d.project===data.project||d.id===v)&&(quarterFor(d.closeDate)===data.quarter||d.id===v)).map(d=>[d.id,d.name]):null;
  let control;
  if(list)control='<select'+name+'>'+opts(list,v,'Seleccionar')+'</select>';
  else if(typ==='textarea')control='<textarea'+name+'>'+esc(v)+'</textarea>';
  else{
    const number=typ==='amount'||typ==='prob';
    const type=number?'number':['date','email','tel'].includes(typ)?typ:'text';
    control='<input'+name+' type="'+type+'" value="'+esc(v)+'"'+(number?' min="0" step="0.01"':'')+(typ==='prob'?' max="100"':'')+(typ==='quarter'?' pattern="[0-9]{4}-T[1-4]" placeholder="2026-T4"':'')+'>';
  }
  return '<label'+(typ==='textarea'?' class="wide"':'')+'>'+esc(label)+control+(key==='closeDate'?'<small class="sub">Opcional solo en Sin fecha de decisión.</small>':'')+(['forecastCategory','renewalForecastCategory'].includes(key)?'<small class="sub">Interés · cierre esperado · venta ganada.</small>':'')+'</label>'+(key==='name'&&['client','opportunity'].includes(data.kind)?'<div class="wide" id="municipality-name-suggestion"></div>':'');
}
const fieldsFor=d=>d.kind==='client'?[...clientFields,...retailScopeFields]:d.kind==='license'?licenseFields:d.kind==='opportunity'?[...fields,...retailScopeFields]:d.kind==='goal'?goalFields:reviewFields;
function recordBlock(title,content,id=''){
 return '<section class="editor-section editor-primary"><h3>'+esc(title)+'</h3><div class="fields"'+(id?' id="'+id+'"':'')+'>'+content+'</div></section>';
}
function accountFundingFields(d){
 const checked=d.currentFundingEnabled===true,model=['expand','municipal'].includes(d.potentialContractModel)?d.potentialContractModel:'';
 return '<div class="wide funding-settings"><label class="funding-checkbox"><input type="checkbox" name="currentFundingEnabled"'+(checked?' checked':'')+'> Licencia financiada por un partner / distribuidor</label><div id="account-funding-details"'+(checked?'':' hidden')+'><div class="fields"><label>Quién paga hoy<input name="currentFundingPartner" list="funding-partners" value="'+esc(d.currentFundingPartner||'')+'"><datalist id="funding-partners">'+knownPartners().map(v=>'<option value="'+esc(v)+'"></option>').join('')+'</datalist></label><label>Contratación actual<input readonly value="Licencia incluida por el partner"></label></div><fieldset class="funding-model"><legend>Contratación potencial</legend><label><input type="radio" name="potentialContractModel" value="expand"'+(model==='expand'?' checked':'')+'> Ampliar la licencia actual</label><label><input type="radio" name="potentialContractModel" value="municipal"'+(model==='municipal'?' checked':'')+'> Nueva licencia para todo el Ayuntamiento</label></fieldset><div id="municipal-value" hidden><div class="fields"><label>Contratación municipal · EUR/año sin IVA<input name="municipalPreviewAnnual" readonly></label><label>Primer año con onboarding, si procede · EUR<input name="municipalPreviewFirstYear" readonly></label></div><p class="sub">Licencia completa · usuarios actuales y nuevos · valor bruto de la operación.</p></div></div></div>';
}
function syncAccountFunding(){
 const f=$('editor');if(editor?.data.kind!=='client'||!f?.elements.currentFundingEnabled)return;
 const enabled=f.elements.project.value==='Zentynel'&&f.elements.currentFundingEnabled.checked;
 $('account-funding-details').hidden=!enabled;
 f.elements.currentFundingPartner.disabled=!enabled;f.elements.currentFundingPartner.required=enabled;
 for(const input of f.querySelectorAll('[name="potentialContractModel"]')){input.disabled=!enabled;input.required=enabled;}
 const municipal=enabled&&f.elements.potentialContractModel.value==='municipal';$('municipal-value').hidden=!municipal;
 for(const key of ['growthUsers','growthAnnual','potentialAnnual'])if(f.elements[key])f.elements[key].closest('label').hidden=municipal;
 const q=editor.potentialDraft||editor.data.potentialQuote;
 f.elements.municipalPreviewAnnual.value=q?.annual??'';f.elements.municipalPreviewFirstYear.value=q?.firstYear??'';
 f.elements.municipalPreviewAnnual.placeholder=q?.annual==null?'Por valorar':'';f.elements.municipalPreviewFirstYear.placeholder=q?.firstYear==null?'Por valorar':'';
}
function applyAccountFunding(d,form){
 if(d.kind!=='client'||d.project!=='Zentynel')return;
 d.currentFundingEnabled=form.has('currentFundingEnabled');
 if(d.currentFundingEnabled){d.currentFundingPartner=canonicalPartner(form.get('currentFundingPartner'));d.potentialContractModel=String(form.get('potentialContractModel')||'');if(!d.currentFundingPartner)throw Error('Indica quién financia la licencia.');if(!['expand','municipal'].includes(d.potentialContractModel))throw Error('Selecciona el modelo de contratación potencial.');}
}
function accountEditorFields(d,all){
 const used=new Set(),render=keys=>keys.map(k=>all.find(f=>f[0]===k)).filter(f=>f&&!used.has(f[0])).map(f=>{used.add(f[0]);const names={department:'Departamento interlocutor',potentialAnnual:'Potencial total anual · EUR sin IVA',potentialCoveredUsers:'Usuarios contratados',potentialUsers:'Usuarios potenciales totales',growthUsers:'Ampliación posible · usuarios',growthAnnual:'Ampliación anual estimada · EUR sin IVA'};return formField(names[f[0]]?[f[0],names[f[0]],...f.slice(2)]:f,d);}).join('');
 let html='<div id="opportunity-main"><div id="required-fields">';
 html+=recordBlock('Identificación',render(['project','country','marketSector','entityType','sector','municipalityCode','municipality','province','autonomousCommunity','name','accountRole','department','beneficiaryCollective','channelType','channelPartner']),'identity-fields');
 html+=recordBlock('Alcance de Retail',render(retailScopeFields.filter(f=>f[0]!=='beneficiaryCollective').map(f=>f[0])),'retail-scope-fields');
 html+='<section id="collaboration-fields" class="editor-section editor-primary"'+(isPartnerAccount(d)?'':' hidden')+'><h3>Colaboración</h3><div class="fields">'+render(['collaborationStatus','collaborationTerms'])+'</div>'+partnerAccountSummary(d)+'</section>';
 html+='<details class="editor-section account-relationship"><summary>Relación comercial general · otras tecnologías</summary>'+relationshipFields(relationshipAccountDefaults(d))+'</details>';
 html+=recordBlock('Contactos',render(['contacts']));
 html+='<section class="editor-section editor-primary" id="potential-area"'+(d.project==='Zentynel'?'':' hidden')+'><h3>Usuarios y potencial</h3>'+button('account-refresh-users','Actualizar usuarios')+'<div class="fields">'+render(['potentialCoveredUsers','potentialUsers','potentialAnnual','growthUsers','growthAnnual'])+accountFundingFields(d)+'</div><p id="potential-notice" class="sub" role="status"></p><p id="growth-notice" class="sub" role="status"></p></section>';
 html+=recordBlock('Seguimiento',render(['clientStatus','priority','next','nextDate','responseStatus']));
 html+=recordBlock('Historial comercial','<div class="wide account-commercial-history">'+(editor.row?accountPurchases(d,true):'<p class="sub">Disponible al guardar la cuenta.</p>')+'</div>');
 html+='</div></div><div id="opportunity-more" hidden><p class="sub">Guardar cambios guarda toda la ficha.</p>';
 html+=recordBlock('Detalle del potencial',render(potentialFields.filter(f=>f[0]!=='potentialUsers').map(f=>f[0]))+button('potential-recalculate','Recalcular tarifa'),'account-potential-detail');
 html+=recordBlock('Responsable y notas',all.filter(f=>!used.has(f[0])).map(f=>formField(f,d)).join(''));
 return html+'<label class="change-reason">Motivo del cambio (opcional)<input name="reason"></label></div>';
}
function licenseEditorFields(d,all){
 const used=new Set(),render=keys=>keys.map(k=>all.find(f=>f[0]===k)).filter(f=>f&&!used.has(f[0])).map(f=>{used.add(f[0]);const names={amount:'Importe actual sin IVA',renewalAmount:'Importe de renovación sin IVA'};return formField(names[f[0]]?[f[0],names[f[0]],...f.slice(2)]:f,d);}).join('');
 const person={...d,commercialOwnerFirstName:Object.hasOwn(d,'commercialOwnerFirstName')?d.commercialOwnerFirstName:d.commercialOwnerName||''};
 const ownerRender=keys=>keys.map(k=>all.find(f=>f[0]===k)).filter(Boolean).map(f=>{used.add(f[0]);return formField(f,person);}).join('');
 const linkSetup=!editor.row||!d.clientId?'<div class="wide license-link-setup"><div class="fields">'+render(['project','clientId','name'])+'</div></div>':'';
 let html='<div id="opportunity-main"><div id="required-fields">';
 html+=recordBlock('Licencia actual',linkSetup+render(['department','users','endDate','amount']));
 html+=recordBlock('Renovación',render(['licenseStatus','quoteStatus','renewalAmount','renewalForecastCategory','renewalCloseDate']));
 html+=recordBlock('Próxima acción',render(['next','nextDate'])+'<label>Responsable<input id="license-owner-summary" readonly value="'+esc(commercialOwner(d).commercialOwnerName||'De la cuenta')+'"></label><div class="wide license-quick-links">'+button('license-contact','Ver contacto de la cuenta','aria-expanded="false" aria-controls="license-classification"')+' '+button('opportunity-more','Cambiar responsable')+'</div><div class="wide">'+licenseClassification(d)+'</div>');
 html+='</div></div><div id="opportunity-more" hidden><p class="sub">Guardar cambios guarda toda la ficha.</p>';
 html+=recordBlock('Cuenta y condiciones',render(['licenseProduct','project','clientId','name','startDate','currency','renewalNotice','renewalTerms','payerType','payerName','priority','responseStatus','quoteReference','quoteDate']));
 html+=recordBlock('Responsable distinto',ownerRender(['commercialOwnerFirstName','commercialOwnerLastName','commercialOwnerRole','commercialOwnerEmail','commercialOwnerPhone']));
 html+=recordBlock('Cobros',render(['saleDate','paymentStatus','paymentDate','invoiceReference','payer','renewalPaymentStatus','renewalPaymentDate','renewalInvoiceReference','renewalPayer']));
 html+=recordBlock('Notas y datos anteriores',all.filter(f=>!used.has(f[0])).map(f=>f[0]==='commercialOwnerName'?'<input type="hidden" name="commercialOwnerName" value="'+esc(d.commercialOwnerName||'')+'">':formField(f,d)).join(''));
 return html+'<label class="change-reason">Motivo del cambio (opcional)<input name="reason"></label></div>';
}
function opportunityEditorFields(d,all){
 const used=new Set();
 const render=keys=>keys.map(k=>all.find(f=>f[0]===k)).filter(Boolean).map(f=>{used.add(f[0]);const labels={department:'Departamento interlocutor',operationUsers:'Usuarios a vender',amount:'Importe de la venta sin IVA',potentialUsers:'Usuarios potenciales totales',potentialFirstYear:'Potencial total · primer año sin IVA'};return formField(labels[f[0]]?[f[0],labels[f[0]],...f.slice(2)]:f,d);}).join('');
 const block=(title,content,id='')=>'<section class="editor-section editor-primary"><h3>'+esc(title)+'</h3><div class="fields"'+(id?' id="'+id+'"':'')+'>'+content+'</div></section>';
 const identity=render(['opportunityPurpose','collaborationCompany','accountId','project','country','marketSector','entityType','sector','municipalityCode','municipality','province','autonomousCommunity','name','accountRole','department','beneficiaryCollective','channelType','channelPartner','contacts']);
 const retail=render(retailScopeFields.filter(f=>f[0]!=='beneficiaryCollective').map(f=>f[0]));
 const current=render(['offering','forecastBasis','operationUsers','amount','currency']);
 const potential=render(['potentialUsers','potentialFirstYear','potentialCoveredUsers','growthUsers','growthAnnual']);
 let html='<div id="opportunity-main"><div id="required-fields">'+block('Cliente y contacto',identity,'identity-fields');
 html+=block('Alcance de Retail',retail,'retail-scope-fields');
 html+='<section class="editor-section editor-primary"><h3>Qué vamos a vender</h3><div id="operation-area"'+(d.project==='Zentynel'?'':' hidden')+'><div class="fields">'+current+'</div><p id="operation-value-notice" class="sub" role="status"></p>'+button('operation-estimate','Usar estimación por usuarios')+'</div><div id="non-zentynel-value" class="fields"></div><p id="offering-notice" class="sub"></p><div id="potential-area"'+(d.project==='Zentynel'?'':' hidden')+'><h4>Potencial total detectado</h4><div class="fields">'+potential+'</div><p class="sub">Ampliación anual adicional · fuera del forecast · sin onboarding.</p><p id="potential-notice" class="sub" role="status"></p><p id="growth-notice" class="sub" role="status"></p></div></section>';
 html+='<details class="editor-section account-relationship"><summary>Relación comercial general de la cuenta</summary>'+relationshipFields(relationshipAccountDefaults(d))+'</details>';
 html+=block('Estado y próximo paso',render(['stage','priority','next','nextDate']),'opportunity-followup-fields');
 html+=block('Previsión de cierre',render(['forecastCategory','closeDate']))+'</div></div>';
 html+='<div id="opportunity-more" hidden><p class="sub">Pulsa Guardar cambios para guardar todo.</p>';
 html+=block('Origen y responsable',render(['sourcePartnerId','partnerCommission','projectNet','source','type','commercialOwnerName','commercialOwnerEmail','commercialOwnerPhone','responseStatus','region','territory','organisation']));
 html+=block('Presupuesto y cálculo',render(['quoteStatus','quoteReference','quoteDate','budgetAmount','confirmedAmount','amountOrigin','operationAnnual','operationFirstYear','operationBasis','operationTariffVersion','potentialAnnual','potentialTariffVersion','potentialBasis'])+button('potential-recalculate','Recalcular potencial con tarifa actual'));
 html+=block('Cobro',render(['paymentStatus','paymentDate','invoiceReference','payer']));
 html+=block('Notas y documentos',render(['need','proposal','risk','relevantDate','objections','notes','meetings','demos','emails']));
 const rest=all.filter(f=>!used.has(f[0]));
 if(rest.length)html+=block('Información anterior',rest.map(f=>formField(f,d)).join(''));
 html+=(d.importOriginal?button('opportunity-origin','Consultar datos originales del Excel'):'');
 html+='<label class="change-reason">Motivo del cambio (opcional)<input name="reason" placeholder="Ej. Confirmación tras la demo"></label></div>';
 return html;
}
function opportunityPanel(panel){
 if(!$('opportunity-main'))return;
 $('opportunity-main').hidden=panel!=='main';$('opportunity-more').hidden=panel!=='more';
 if($('opportunity-history'))$('opportunity-history').hidden=panel!=='history';
 const close=$('sale-close');if(close)close.hidden=panel!=='main'||$('editor').elements.stage.value!=='Cierre ganado';
 document.querySelectorAll('[data-action="opportunity-back"]').forEach(el=>el.hidden=panel==='main');
 if(panel==='main'&&$('license-owner-summary')){const f=$('editor');$('license-owner-summary').value=[f.elements.commercialOwnerFirstName?.value,f.elements.commercialOwnerLastName?.value].filter(Boolean).join(' ')||commercialOwner({...editor.data,commercialOwnerName:'',commercialOwnerEmail:'',commercialOwnerPhone:'',clientId:f.elements.clientId.value}).commercialOwnerName||'De la cuenta';}
 editor.panel=panel;$('modal').scrollTop=0;
}
function editorFields(d){
  const all=fieldsFor(d);
  if(d.kind==='client')return accountEditorFields(d,all);
  if(d.kind==='license')return licenseEditorFields(d,all);
  if(d.kind==='opportunity')return opportunityEditorFields(d,all);
  if(!['license','opportunity','client'].includes(d.kind))return '<section class="editor-section"><h3>Datos obligatorios</h3><div id="required-fields" class="fields">'+all.filter(f=>f[3]).map(f=>formField(f,d)).join('')+'</div></section><div class="fields">'+all.filter(f=>!f[3]).map(f=>formField(f,d)).join('')+'</div>';
  const essential=d.kind==='license'
    ?['name','project','clientId','department','licenseStatus','priority','endDate','renewalAmount','currency','renewalCloseDate','next','nextDate']
    :d.kind==='client'
    ?['name','project','accountRole','department','country','clientStatus','contacts','priority','next','nextDate']
    :['name','project','accountRole','department','country','stage','priority','contacts','amount','currency','closeDate','next','nextDate'];
  const groups=[
    ['Alcance actual — Zentynel',operationFields.map(f=>f[0])],
    ['Presupuesto e importe final',[...commercialValueFields.map(f=>f[0]),'quoteStatus','quoteReference','quoteDate']],
    ['Potencial Zentynel',potentialFields.map(f=>f[0])],
    ['Compras y cobros',['accountId','saleDate','paymentStatus','paymentDate','invoiceReference','payer','renewalPaymentStatus','renewalPaymentDate','renewalInvoiceReference','renewalPayer']],
    ['Clasificación',['marketSector','entityType','sector']],
    ['Municipio y ubicación',['municipalityCode','municipality','province','autonomousCommunity']],
    ['Canal, responsable y respuesta',['channelType','channelPartner','commercialOwnerName','commercialOwnerEmail','commercialOwnerPhone','responseStatus','payerType','payerName']],
    ['Presupuesto y previsión',['quoteStatus','quoteReference','quoteDate','renewalForecastCategory','probability','renewalProbability']],
    ['Datos del contrato',['startDate','renewalNotice','users','amount','renewalTerms']],
    ['Contexto comercial',['organisation','type','sector','country','region','territory','need','proposal','risk','relevantDate']],
    ['Notas y comunicaciones',['meetings','demos','emails','objections','source','notes']]
  ];
  const required=all.filter(f=>f[3]||['channelPartner','country'].includes(f[0])||d.kind==='license'&&f[0]==='renewalForecastCategory');
  const used=new Set([...essential,...required.map(f=>f[0])]);
  const simple=['client','opportunity'].includes(d.kind);
  const valueKeys=['amount','currency','forecastCategory','closeDate'];
  const identity=required.filter(f=>!simple||!valueKeys.includes(f[0]));
  const economics=required.filter(f=>simple&&valueKeys.includes(f[0]));
  const optional=all.filter(f=>essential.includes(f[0])&&!required.includes(f));
  const block=(title,items,id='')=>items.length?'<section class="editor-section editor-primary"><h3>'+esc(title)+'</h3><div'+(id?' id="'+id+'"':'')+' class="fields">'+items.map(f=>formField(f,d)).join('')+'</div></section>':'';
  let html=(simple?'<div id="required-fields">':'')+block(simple?'Identificación':'Datos obligatorios',identity,simple?'identity-fields':'required-fields');
  if(simple){
    html+=block('Seguimiento',optional.filter(f=>['stage','clientStatus','priority','next','nextDate'].includes(f[0])));
    html+=block('Valor y previsión',economics)+'</div>';
    html+=block('Cuenta y contacto',optional.filter(f=>!['stage','clientStatus','priority','next','nextDate'].includes(f[0])));
  }else html+=block('Seguimiento y datos opcionales',optional);
  if(d.kind==='license')html+=licenseClassification(d);
  for(const [title,keys] of groups){
    const selected=all.filter(f=>keys.includes(f[0])&&!used.has(f[0]));
    selected.forEach(f=>used.add(f[0]));
    if(selected.length&&selected.every(f=>f[2]==='historical')){html+=selected.map(f=>formField(f,d)).join('');continue;}
    if(selected.length)html+='<details class="editor-section"'+(title==='Alcance actual — Zentynel'?' id="operation-area"'+(d.project==='Zentynel'?' open':' hidden'):'')+(title==='Potencial Zentynel'?' id="potential-area"'+(d.project==='Zentynel'?'':' hidden'):'')+(!simple&&title==='Clasificación'?' open':'')+'><summary>'+esc(title)+'</summary><div class="fields">'+selected.map(f=>formField(f,d)).join('')+'</div>'+(title==='Alcance actual — Zentynel'?'<p class="sub">Alcance de esta venta.</p><p id="operation-value-notice" role="status"></p>'+button('operation-copy-potential','Usar usuarios del potencial para esta operación')+' '+button('operation-estimate','Usar estimación por usuarios'):'')+(title==='Potencial Zentynel'?'<p class="sub">Tarifa por paquetes · sin IVA ni soporte adicional.</p><p id="potential-notice" role="status"></p>'+button('potential-recalculate','Recalcular con tarifa actual'):'')+'</details>';
  }
  const rest=all.filter(f=>!used.has(f[0]));
  if(rest.length)html+='<details class="editor-section"><summary>Otros detalles</summary><div class="fields">'+rest.map(f=>formField(f,d)).join('')+'</div></details>';
  return html+'<details class="editor-section"><summary>Motivo del cambio (opcional)</summary><div class="fields"><label class="wide">Motivo del cambio<input name="reason" placeholder="Ej. Confirmación tras la reunión"></label></div></details>';
}
document.addEventListener('invalid',e=>{
  if(e.target.closest('#opportunity-more'))opportunityPanel('more');
  else if(e.target.closest('#opportunity-main'))opportunityPanel('main');
  for(let section=e.target.closest('details');section;section=section.parentElement.closest('details'))section.open=true;
},true);
function licenseClassification(d){
 const account=get(d.clientId)?.data;
 if(!account)return '<div id="license-classification" class="license-account-context" hidden><p class="sub">Selecciona una cuenta existente.</p></div>';
 const c=classification({...d,kind:'license'}),contacts=readContacts(account);
 return '<div id="license-classification" class="license-account-context" hidden><div class="license-account-summary"><strong>'+esc(account.name)+'</strong>'+button('open','Abrir cuenta','data-id="'+esc(account.id)+'"')+'</div><p class="sub">'+esc([c.marketSector,c.entityType,account.country].filter(Boolean).join(' · '))+'</p>'+(contacts.length?'<div class="license-inherited-contacts">'+contacts.map(person=>'<p><strong>'+esc(person.name||'Contacto')+'</strong>'+esc([person.role,person.email,person.phone].filter(Boolean).map(v=>' · '+v).join(''))+'</p>').join('')+'</div>':'<p class="sub">Sin contactos en la cuenta.</p>')+'</div>';
}
function importOriginDetails(d){
  const source=d.importOriginal;
  if(!source)return '';
  return '<details class="editor-section"><summary>Datos originales importados</summary><p>'+esc(source.file)+' · '+esc(source.sheet)+' · Fila '+esc(source.row)+'</p><dl>'+source.headers.map((header,i)=>'<dt>'+esc(header)+'</dt><dd>'+esc(source.cells[i]??'')+'</dd>').join('')+'</dl></details>';
}
function initialLicenseFields(){
  return '<section class="initial-license editor-section"><label class="initial-license-check"><input type="checkbox" name="createInitialLicense" id="create-initial-license" checked> Crear licencia inicial vinculada</label><p class="sub">Crea la cuenta y su licencia juntas.</p><div id="initial-license-fields" class="fields"><label>Inicio (opcional)<input type="date" name="initialStart"></label><label>Vencimiento (opcional)<input type="date" name="initialEnd"></label><label>Importe del periodo sin IVA (opcional)<input type="number" name="initialAmount" min="0" step="0.01"></label><label>Moneda<select name="initialCurrency">'+opts(['EUR','USD','GBP','MXN','CLP','BRL','COP','PEN'],'EUR')+'</select></label></div><p class="sub">Completa después los datos pendientes.</p></section>';
}
async function persistAccountLicense(entry){
  if(entry.saving)return;
  entry.saving=true;
  const form=$('editor'),submit=form.querySelector('[type=submit]');
  form.querySelectorAll('input,select,textarea,button').forEach(el=>el.disabled=true);
  $('form-error').textContent='';
  try{
    await crmConnection.request('rpc/crm_create_account_license',{method:'POST',body:JSON.stringify(entry.creationPayload)});
    entry.creationComplete=true;
    if(editor!==entry)return;
    $('modal').close();await load();
    toast('Cuenta y licencia inicial creadas');await verifyPersonEdits(entry.personEdits);
    const license=get(entry.initialLicenseId);if(license)showEditor(license);
  }catch(error){
    if(editor!==entry||!$('form-error'))return;
    $('form-error').textContent=error.code==='PGRST202'?'Activa primero la consulta 12 en Supabase. Puedes cerrar esta ventana y reintentar después.':error.message+' Reintenta desde esta ventana para conservar los mismos identificadores.';
    submit.disabled=false;submit.textContent='Reintentar creación';
  }finally{entry.saving=false;}
}
function saleCloseFields(d){
 if(d.kind!=='opportunity'||d.closedAccountId||isCollaboration(d))return '';
 const accounts=entries('client').map(r=>r.data).filter(a=>a.project===d.project);
 return '<section id="sale-close" class="editor-section editor-primary"'+(d.stage==='Cierre ganado'?'':' hidden')+'><h3>Guardar venta y vincular cliente</h3><p class="sub">Vincula la venta a su cuenta y licencia.</p><div class="fields"><label>Cuenta existente<select name="closeAccount">'+opts(accounts.map(a=>[a.id,a.name]),d.accountId||'','Crear o buscar por nombre')+'</select></label><label>Nombre de cuenta nueva<input name="closeAccountName" value="'+esc(d.organisation||d.name)+'"></label><label>Licencia de esta venta<select name="closeLicenseMode">'+opts([['none','Sin licencia'],['create','Crear licencia'],['update','Actualizar licencia existente']],'none')+'</select></label><label>Licencia existente<select name="closeLicense">'+opts(entries('license').filter(r=>r.data.project===d.project).map(r=>[r.data.id,r.data.name]),'','Seleccionar')+'</select></label><label>Inicio de licencia<input name="closeStart" type="date"></label><label>Vencimiento de licencia<input name="closeEnd" type="date"></label><label>Usuarios totales tras la venta<input name="closeUsers" type="number" min="1" step="1" value="'+esc(d.operationUsers||'')+'"></label><label>Departamento contratado<input name="closeDepartment" value="'+esc(d.department||'')+'"></label></div><p class="sub">Ampliación: importe adicional y usuarios totales finales.</p></section>';
}
function syncSaleClose(){
 const f=$('editor'),area=$('sale-close');if(!f||!area)return;
 const active=f.elements.stage.value==='Cierre ganado'&&f.elements.opportunityPurpose?.value!=='collaboration';area.hidden=!active;if(active)$('required-fields')?.append(area);
 const selected=f.elements.closeLicense.value,account=f.elements.closeAccount.value||f.elements.accountId.value;
 f.elements.closeLicense.innerHTML=opts(entries('license').filter(r=>r.data.project===f.elements.project.value&&(!account||r.data.clientId===account)).map(r=>[r.data.id,r.data.name]),selected,'Seleccionar');
 const mode=f.elements.closeLicenseMode.value;
 for(const key of ['closeAccount','closeAccountName','closeLicenseMode','closeLicense','closeStart','closeEnd','closeUsers','closeDepartment']){
  const input=f.elements[key];const enabled=active&&(!['closeLicense','closeStart','closeEnd','closeUsers','closeDepartment'].includes(key)||mode!=='none')&&(key!=='closeLicense'||mode==='update');
  input.disabled=!enabled;input.closest('label').hidden=!enabled;input.required=enabled&&(['closeLicense','closeStart','closeEnd','closeUsers'].includes(key)||key==='closeAccountName'&&!f.elements.closeAccount.value);
 }
 if(f.elements.closeAccount.value)f.elements.closeAccountName.closest('label').hidden=true;
}
async function persistClosedSale(entry){
 if(entry.saving)return;entry.saving=true;const f=$('editor');f.querySelectorAll('input,select,textarea,button').forEach(el=>el.disabled=true);
 try{await crmConnection.request('rpc/crm_close_sale',{method:'POST',body:JSON.stringify(entry.salePayload)});$('modal').close();await load();toast('Venta guardada y cuenta vinculada');await verifyPersonEdits(entry.personEdits);}
 catch(error){if(editor===entry){$('form-error').textContent=(error.code==='PGRST202'?'Ejecuta primero la consulta 19 en Supabase.':error.message)+' Reintenta con la misma solicitud. Si necesitas corregir datos, cierra y revisa primero si la venta se guardó.';const submit=f.querySelector('[type=submit]');submit.disabled=false;submit.textContent='Reintentar guardado';}}
 finally{entry.saving=false;}
}
const opportunityProjectSections={
 Winessense:{
  id:'wine-pilot',key:'winePilot',title:'Wine Sense · Piloto vitícola',
  help:'Opcional. Sirve para acordar qué se probará en la parcela y cómo se decidirá si ha funcionado.',
  saved:'un piloto de Wine Sense guardado',
  fields:[['plot','Parcela piloto',140,false],['season','Campaña vitícola',80,false],['objective','Objetivo del piloto',600,true],['success','Criterio de éxito',600,true]]
 },
 Flowity:{
  id:'flowity-network',key:'flowityScope',title:'Flowity · Infraestructura y piloto',
  help:'Opcional. Identifica la infraestructura y concreta qué se evaluará en el piloto.',
  saved:'un alcance de Flowity guardado',
  fields:[['network','Carretera, tramo o red',180,false],['roadUnit','Servicio responsable',140,false],['pilotScope','Alcance del piloto',600,true],['success','Criterio de éxito',600,true]]
 },
 Metadology:{
  id:'metadology-asset',key:'metadologyScope',title:'Metadology · Activo y documentación',
  help:'Opcional. Resume el activo, el punto de partida y el entregable esperado.',
  saved:'un alcance de Metadology guardado',
  fields:[['asset','Activo o emplazamiento',180,false],['phase','Fase del proyecto',140,false],['sourceMaterial','Documentación disponible (planos, BIM, fotos…)',600,true],['deliverable','Entregable esperado',600,true]]
 }
};
function opportunityProjectSection(project,purpose){
 return purpose!=='collaboration'&&Object.hasOwn(opportunityProjectSections,project)?opportunityProjectSections[project]:null;
}
function syncOpportunityProjectSection(){
 const f=$('editor');
 if(!f||editor?.data.kind!=='opportunity')return;
 const section=opportunityProjectSection(f.elements.project?.value,f.elements.opportunityPurpose?.value);
 const visible=editor.visibleProjectSection;
 if(visible===section)return;
 const drafts=editor.projectSectionDrafts??=new Map();
 if(visible){
  drafts.set(visible.key,Object.fromEntries(visible.fields.map(([key])=>[key,f.elements[visible.key+'_'+key]?.value||''])));
  f.querySelector('#'+visible.id)?.remove();
 }
 editor.visibleProjectSection=null;
 if(!section)return;
 const target=f.querySelector('#opportunity-followup-fields')?.parentElement;
 if(!target)return;
 const values=drafts.get(section.key)||editor.data[section.key]||{};
 target.insertAdjacentHTML('beforebegin','<fieldset class="editor-section project-opportunity-scope" id="'+section.id+'"><legend>'+esc(section.title)+'</legend>'+
  '<p class="sub">'+esc(section.help)+'</p><div class="fields">'+
  section.fields.map(([key,label,limit,multiline])=>{
   const name=section.key+'_'+key;
   return '<label class="'+(multiline?'wide':'')+'">'+esc(label)+
    (multiline?'<textarea name="'+name+'" rows="2" maxlength="'+limit+'">'+esc(values[key]||'')+'</textarea>':
    '<input name="'+name+'" maxlength="'+limit+'" value="'+esc(values[key]||'')+'">')+'</label>';
  }).join('')+'</div></fieldset>');
 editor.visibleProjectSection=section;
}
function applyOpportunityProjectSection(d,previous,form){
 const before=opportunityProjectSection(previous.project,previous.opportunityPurpose);
 const section=opportunityProjectSection(d.project,d.opportunityPurpose);
 if(before&&before!==section&&before.fields.some(([key])=>String(previous[before.key]?.[key]||'').trim())){
  throw Error('Esta oportunidad tiene '+before.saved+'. Conserva su proyecto o crea una ficha aparte para el otro proyecto.');
 }
 if(!section)return;
 const current={};
 for(const [key,label,max] of section.fields){
  const value=String(form.get(section.key+'_'+key)??'').trim();
  if(value.length>max)throw Error(label+': máximo '+max+' caracteres.');
  if(value)current[key]=value;
 }
 if(Object.keys(current).length)d[section.key]=current;
 else delete d[section.key];
}
function opportunitySnapshot(d){
 const contacts=readContacts(d), person=contacts.find(c=>c.isPrimary&&(c.name||c.email||c.phone))||contacts.find(c=>c.name||c.email||c.phone);
 const info=[['Proyecto',d.project||'Sin proyecto'],['Etapa',d.stage||'Sin etapa'],['Contacto',person?(person.name||person.email||person.phone):'Sin contacto asignado'],['Próxima gestión',d.next||'Sin próxima acción'],['Fecha',d.nextDate||'Sin fecha']];
 return '<section class="record-snapshot" aria-label="Resumen de la oportunidad"><div class="record-snapshot-head"><h3>Resumen de la oportunidad</h3><span class="sub">Último guardado</span></div><dl>'+info.map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>'+button('record-jump-followup','Editar próximo paso','','primary')+'</section>';
}
function showEditor(row,kind='opportunity',seed={}){
  const d=row?.data||{licenseStatus:'Por renovar',id:crypto.randomUUID(),kind,project:view==='project'?project:kind==='goal'?fProject:'',stage:'Prospección',priority:'Por revisar',accountRole:'Por clasificar',currency:'EUR',quarter:fQuarter,reviewDate:today(),...seed};
  editor={row,data:d,...(!row&&kind==='client'?{initialLicenseId:crypto.randomUUID()}: {})};
  const title=d.kind==='license'?(get(d.clientId)?.data.name||d.name||'Nueva licencia'):row?d.name:kind==='client'?'Nueva cuenta':kind==='license'?'Nueva licencia':kind==='goal'?'Nuevo objetivo':kind==='review'?'Registrar revisión semanal':'Nueva oportunidad';
  $('modal-content').innerHTML='<header class="dialog-head"><div><span class="record-kind">'+esc(d.kind==='client'?'Cuenta':d.kind==='opportunity'?'Oportunidad':d.kind==='license'?'Licencia':'Ficha')+'</span><h2>'+esc(title)+'</h2></div>'+(['client','license','opportunity'].includes(d.kind)?'<div class="record-tools">'+(d.kind==='license'&&d.clientId?button('open','Abrir cuenta','id="license-account-open" data-id="'+esc(d.clientId)+'"'):'')+button('opportunity-more','Más datos')+(row?button('history','Historial','data-id="'+esc(d.id)+'"'):'')+'</div>':'')+button('close','✕','aria-label="Cerrar ficha"')+'</header>'+
  '<div class="dialog-body">'+(d.kind==='license'?'':['client','opportunity'].includes(d.kind)?'<p class="editor-intro">'+(d.kind==='client'?'Cuenta · contactos, seguimiento y compras':'Oportunidad · próximos pasos, valor y cierre')+'</p>':'')+(row&&d.kind==='opportunity'?opportunitySnapshot(d):'')+'<form id="editor">'+editorFields(d)+saleCloseFields(d)+(!row&&d.kind==='client'?initialLicenseFields():'')+
  (d.sourceUrl?'<p class="sub"><a target="_blank" rel="noopener" href="'+esc(d.sourceUrl)+'">Abrir archivo de origen ↗</a></p>':'')+
  '<p id="form-error" class="error" role="alert"></p><div class="dialog-foot">'+(['client','license','opportunity'].includes(d.kind)?button('opportunity-back','Volver a la ficha','hidden'):'')+(row&&!['client','license','opportunity'].includes(d.kind)?button('history','Ver historial','data-id="'+esc(d.id)+'"'):'')+
  (row&&['client','opportunity','license'].includes(d.kind)?button('activity','Actualizar','data-id="'+esc(d.id)+'"'):'')+
  (row&&['client','license','opportunity'].includes(d.kind)?button('trash-record','Papelera','data-id="'+esc(d.id)+'"','danger-text'):'')+(row&&d.kind==='license'?licensePeriodButton(d):'')+'<button type="submit" class="primary">'+(['client','license','opportunity'].includes(d.kind)?'Guardar cambios':'Guardar')+'</button></div></form>'+(['client','license','opportunity'].includes(d.kind)?'<div id="opportunity-history" hidden>':'')+importOriginDetails(d)+(row?'<details class="editor-section editor-activity"><summary>Actividad y comunicaciones</summary>'+activityTimeline(d)+'</details>':'')+'<div id="history"></div>'+(['client','license','opportunity'].includes(d.kind)?'</div>':'')+'</div>';
  const initial=$('editor').querySelector('.initial-license');if(initial&&$('opportunity-main'))$('opportunity-main').append(initial);
  syncMunicipalityVisibility();syncConditionalRequired();syncPotential();suggestOperationUsers();syncOperationValue();syncSaleClose();syncGrowth();syncAccountFunding();syncPartnerAccount();syncCollaborationForm();syncRetailScope();syncOpportunityProjectSection();
  initContactSearch();
  if(!$('modal').open)$('modal').showModal();
  $('modal').scrollTop=0;
}
async function save(d,version,reason){
  return api('/'+d.id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:d,version,reason})});
}
async function showRecordHistory(id){
  const target=$('history');target.textContent='Cargando historial…';
  try{
    const versions=await api('/'+id);
    if(!$('modal').open||$('history')!==target)return;
    target.innerHTML='<h3>Historial de versiones</h3>'+versions.map((r,i)=>{
      const d=r.data;
      const historyFields=fieldsFor(d).concat(d.kind==='client'?[['currentFundingEnabled','Licencia financiada por un partner'],['currentFundingPartner','Quién paga hoy'],['potentialContractModel','Contratación potencial']]:[]).concat(['client','opportunity'].includes(d.kind)?relationshipSpecs.map(([k,l])=>[k,l]):[]);
      const items=historyFields.filter(([k])=>value(d[k])).map(([k,l,type])=>'<dt>'+esc(l)+'</dt><dd>'+esc(type==='contacts'?contactSummary(readStoredContacts(d)):k==='currentFundingEnabled'?(d[k]?'Sí':'No'):k==='potentialContractModel'?({expand:'Ampliar licencia actual',municipal:'Nueva licencia municipal'}[d[k]]||d[k]):k==='linked'?(get(d[k])?.data.name||d[k]):['forecastCategory','renewalForecastCategory'].includes(k)?forecastCategoryLabel(d[k]):d[k])+'</dd>').join('');
      const contactRelations=readStoredContacts(d).filter(c=>relationshipKeys.some(k=>Object.hasOwn(c,k))).map(c=>'<h4>'+esc(c.name||c.email||'Contacto')+'</h4><dl>'+relationshipSpecs.filter(([k])=>value(c[k])).map(([k,l])=>'<dt>'+esc(l)+'</dt><dd>'+esc(Array.isArray(c[k])?c[k].join(' · '):c[k])+'</dd>').join('')+'</dl>').join('');
      const originalData=d.raw?'<details><summary>Fila de origen completa</summary><dl>'+Object.entries(d.raw).filter(([,v])=>value(v)).map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(Array.isArray(v)?v.join(' · '):v)+'</dd>').join('')+'</dl></details>':'';
      return '<details class="version"><summary>'+esc((r.version===0?'Versión original':'Versión '+r.version)+' · '+dateLong.format(new Date(r.timestamp))+' · '+r.reason)+'</summary><dl>'+items+'</dl>'+(contactRelations?'<details><summary>Relación general de contactos</summary>'+contactRelations+'</details>':'')+originalData+
        (i?button('restore','Restaurar como nueva versión','data-id="'+esc(id)+'" data-version="'+r.version+'"'):'')+'</details>';
    }).join('');
    target.scrollIntoView({block:'start'});
  }catch(e){target.textContent=e.message;}
}
document.addEventListener('submit',async e=>{
  if(e.target.id!=='editor')return;
  e.preventDefault();
  if(editor.salePayload){await persistClosedSale(editor);return;}
  if(editor.creationPayload){await persistAccountLicense(editor);return;}
  const savingEditor=editor;
  const {row,data}=editor, form=new FormData(e.target);
  const d={...data};
  for(const [k,,type] of fieldsFor(data)){
    if(type==='contacts')continue;
    d[k]=String(form.get(k)??'').trim();
  }
  if(['client','opportunity'].includes(d.kind)){
    d.contacts=Array.from(e.target.querySelectorAll('.contact-edit-row')).map(directoryReadContactEdit).filter(c=>['name','lastName','role','email','phone','mobile','department'].some(k=>c[k]));
    try{editor.personEdits=preparePersonEdits(d.contacts);}catch(err){$('form-error').textContent=err.message;return;}
    const chosen=d.contacts.findIndex(c=>c.isPrimary);d.contacts=d.contacts.map((c,i)=>({...c,isPrimary:i===(chosen<0?0:chosen)}));
    d.contact=contactSummary(d.contacts);
    const relation=relationshipRead(e.target);if(relationshipProfileChanged(JSON.parse(e.target.querySelector('.relationship-fields[data-profile-mode="account"]')?.dataset.originalProfile||JSON.stringify(data)),relation))Object.assign(d,relation,{profileUpdatedAt:new Date().toISOString()});
  }
  const submit=e.target.querySelector('[type=submit]');submit.disabled=true;
  try {
    if(d.project==='FROAM'&&!froamRegistered())throw Error('Activa FROAM con la consulta 37 del ZIP y vuelve a cargar el CRM.');
    if(directoryReady&&['client','opportunity'].includes(d.kind)){
      const company=contactAccountContext();
      const linked=d.contacts.filter(c=>c.directoryContactId);
      if(linked.some(c=>!company||contactLinks().people.get(c.directoryContactId)?.account_id!==company))
       throw Error('Hay contactos de otra cuenta o sin vínculo confirmado. Revisa la cuenta y desvincula los que no participan.');
      if(new Set(linked.map(c=>c.directoryContactId)).size!==linked.length)throw Error('Este contacto ya está en la ficha.');
      if(company)d.directoryAccountId=company;
      else if(d.kind==='opportunity'&&d.accountId)delete d.directoryAccountId;
    }
    validateContactEmails(d);
    validateRetailScope(d);
    if(d.kind==='opportunity')applyOpportunityProjectSection(d,data,form);
    if(d.kind==='client'){readAccountFields(d,data,e.target);applyAccountFunding(d,form);applyPotential(d);applyGrowth(d);}
    if(d.kind==='opportunity'&&data.accountRole==='Proveedor'&&d.accountRole===roleValue(data)&&!e.target.elements.accountRole?.dataset.changed)d.accountRole=data.accountRole;
    if(d.kind==='opportunity'){if(isCollaboration(d)){d.name=d.name||'Colaboración con '+d.collaborationCompany;d.channelType='Venta directa';d.channelPartner='';}if(isCollaboration(data)&&!isCollaboration(d))throw Error('Crea una nueva oportunidad de venta para conservar el seguimiento de esta colaboración.');if(isCollaboration(d)){const a=get(d.accountId)?.data;if(d.accountId&&(!isPartnerAccount(a)||a.project!==d.project))throw Error('Revisa la cuenta colaboradora vinculada.');if(!d.collaborationCompany||!d.country)throw Error('Indica el nombre de la empresa y el país.');d.municipalityNotApplicable=true;if(data.closedAccountId)throw Error('Una venta vinculada a licencia no se puede convertir en colaboración.');}if(!isCollaboration(d)&&d.sourcePartnerId){const partner=get(d.sourcePartnerId)?.data;if(!isPartnerAccount(partner)||partner.project!==d.project)throw Error('Selecciona un partner o proveedor del mismo proyecto.');if(isPartnerAccount(partner)){d.channelType='Partner / distribuidor';d.channelPartner=partner.name;}}for(const k of ['partnerCommission','projectNet'])if(!isCollaboration(d)&&d[k]&&(!Number.isFinite(Number(d[k]))||Number(d[k])<0))throw Error('Revisa los importes del partner.');applyPotential(d);applyOperationValue(d);applyGrowth(d);if(!isCollaboration(d)&&d.offering==='Renovación')throw Error('Gestiona la renovación desde la licencia existente de la cuenta.');validateOpportunityForecast(d);}
    if(['client','opportunity'].includes(d.kind)){
      d.municipalityNotApplicable=isCollaboration(d)||form.has('municipalityNotApplicable');
      if(d.country==='España'&&!d.municipalityNotApplicable&&!d.municipalityCode)throw Error('Selecciona el municipio o marca No corresponde si la cuenta no es municipal.');
      const typed=e.target.elements.municipalitySearch?.value.trim();
      if(!isCollaboration(d)&&typed&&!municipalityMatch(typed))throw Error('Selecciona un municipio de las sugerencias o deja el buscador vacío.');
      if(!isCollaboration(d)&&typed&&municipalityMatch(typed)?.[0]!==d.municipalityCode)throw Error('Selecciona el municipio para completar su ubicación.');
      if(d.municipalityCode){const m=municipalityByCode(d.municipalityCode);if(!m)throw Error('El municipio seleccionado no está en el catálogo.');[d.municipality,d.province,d.autonomousCommunity]=m.slice(1);}
      if(d.kind==='client'&&d.entityType==='Ayuntamiento'&&d.municipalityCode&&entries('client').some(r=>r.data.id!==d.id&&r.data.project===d.project&&r.data.entityType==='Ayuntamiento'&&r.data.municipalityCode===d.municipalityCode))throw Error('Este Ayuntamiento ya tiene una cuenta en el proyecto. Abre esa cuenta para añadir el departamento o la ampliación.');
      if(!channelTypes.includes(d.channelType))throw Error('Selecciona el canal comercial.');
      if(d.channelType==='Venta directa')d.channelPartner='';
      else{
        d.channelPartner=canonicalPartner(d.channelPartner);
        if(!d.channelPartner)throw Error('Indica el distribuidor o colaborador.');
      }
    }
    if(['opportunity','license'].includes(d.kind)&&!isCollaboration(d)){
      for(const [status,date] of [['paymentStatus','paymentDate'],...(d.kind==='license'?[['renewalPaymentStatus','renewalPaymentDate']]:[])]){
        if(d[status]==='Pagado'&&!d[date])throw Error('Indica la fecha de cobro para marcar Pagado.');
        if(d[status]!=='Pagado'&&d[date])throw Error('Marca Pagado o borra la fecha de cobro.');
      }
      if(d.kind==='opportunity'){
        if(d.accountId){const account=get(d.accountId)?.data;if(!account||account.kind!=='client'||account.project!==d.project)throw Error('Selecciona una cuenta del mismo proyecto.');}
        if(d.paymentStatus==='Pagado'&&(d.stage!=='Cierre ganado'||!d.closeDate||!value(d.amount)))throw Error('Para registrar un cobro, confirma la venta como Cierre ganado, con importe y fecha de cierre.');
      }else{
        if(d.paymentStatus==='Pagado'&&(!d.saleDate||!value(d.amount)||d.previousLicenseId))throw Error('Registra el cobro del periodo inicial con fecha de venta e importe. Si procede de una renovación, registra el cobro en la licencia anterior.');
        if(d.renewalPaymentStatus==='Pagado'&&(renewalStatus(d)!=='Renovado'||!d.renewalCloseDate||!value(d.renewalAmount)))throw Error('Confirma la renovación con importe y fecha de cierre antes de registrar su cobro.');
      }
    }
    if(d.kind==='license'){
      d.commercialOwnerName=[d.commercialOwnerFirstName,d.commercialOwnerLastName].filter(Boolean).join(' ');
      if(d.licenseStatus==='Renovado')d.renewalForecastCategory='Confirmada';else if(d.licenseStatus==='Finalizada')d.renewalForecastCategory='Fuera de previsión';else if(value(d.renewalAmount)&&!['Probable','Posible','Fuera de previsión'].includes(d.renewalForecastCategory))throw Error('Clasifica la renovación: Cierre previsto, En evaluación o Sin fecha de decisión.');
      if(d.payerType!=='Otra entidad')d.payerName='';
      if(d.payerType==='Otra entidad'&&!d.payerName)throw Error('Indica la entidad que paga la licencia.');
      if(d.licenseStatus==='Renovado'){
        d.renewalStage='Cierre ganado';
      }else if(d.licenseStatus==='Finalizada'){
        d.renewalStage='Cierre perdido';
      }else if(['Cierre ganado','Cierre perdido'].includes(d.renewalStage)){
        d.renewalStage='Renovación';
      }
      const client=get(d.clientId)?.data;
      if(!client||client.kind!=='client'||client.project!==d.project)throw Error('Elige un cliente del mismo proyecto.');
      if(d.startDate&&d.endDate&&d.endDate<d.startDate)throw Error('El vencimiento debe ser posterior o igual al inicio.');
    }
    if(d.kind==='goal'&&d.linked){
      const linked=opportunities().find(item=>item.id===d.linked);
      if(!linked||linked.project!==d.project||quarterFor(linked.closeDate)!==d.quarter||!value(linked.amount)||!(linked.stage==='Cierre ganado'||(active(linked)&&['Probable','Posible'].includes(forecastCategoryFor(linked)))))throw Error('La oportunidad vinculada debe tener importe, categoría de previsión (o estar ganada) y fecha de cierre en el mismo proyecto y trimestre.');
    }
    if(['opportunity','license','client'].includes(d.kind)&&data.next!==d.next&&data.actionDoneAt)delete d.actionDoneAt;
    if(!row&&d.kind==='client'&&d.project!=='FROAM'&&!isPartnerAccount(d)&&form.has('createInitialLicense')){
      const start=String(form.get('initialStart')||''),end=String(form.get('initialEnd')||''),amount=String(form.get('initialAmount')||'');
      if(start&&end&&end<start)throw Error('El vencimiento debe ser posterior o igual al inicio de la licencia');
      if(amount!==''&&(!Number.isFinite(Number(amount))||Number(amount)<0))throw Error('Revisa el importe de la licencia');
      editor.creationPayload={p_account_id:d.id,p_license_id:editor.initialLicenseId,p_project_id:projectIds[d.project],p_account_data:d,p_license_data:{startDate:start,endDate:end,amount,department:d.department||'',currency:String(form.get('initialCurrency')||'EUR')},p_reason:String(form.get('reason')||'')};
      await persistAccountLicense(editor);return;
    }
    if(d.kind==='opportunity'&&!isCollaboration(d)&&d.stage==='Cierre ganado'&&!data.closedAccountId&&e.target.elements.closeLicenseMode){
      if(d.type==='Renovación')throw Error('Gestiona la renovación desde su licencia existente.');
      const license=get(form.get('closeLicense'));
      editor.salePayload={p_request_id:crypto.randomUUID(),p_id:d.id,p_version:row?.version??-1,p_project:projectIds[d.project],p_data:d,p_account:form.get('closeAccount')||d.accountId||null,p_account_name:String(form.get('closeAccountName')||d.name),p_license_mode:form.get('closeLicenseMode'),p_license:license?.data.id||null,p_license_version:license?.version??-1,p_license_data:{startDate:form.get('closeStart')||'',endDate:form.get('closeEnd')||'',users:form.get('closeUsers')||'',department:form.get('closeDepartment')||d.department||''}};
      await persistClosedSale(editor);return;
    }
    if(isCollaboration(d)){await crmConnection.request('rpc/crm_save_collaboration',{method:'POST',body:JSON.stringify({p_id:d.id,p_version:row?.version??-1,p_project:projectIds[d.project],p_data:d,p_reason:String(form.get('reason')??'')})});}else await save(d,row?.version??-1,String(form.get('reason')??''));
    $('modal').close();await load();toast(missingNextStep(d)?'Guardado · falta indicar próximo paso y fecha':'Versión guardada');await verifyPersonEdits(savingEditor.personEdits);
  }catch(err){if(err.status===409)await load();$('form-error').textContent=err.message;submit.disabled=false;}
});
document.addEventListener('input',e=>{
 if(e.target.id==='directory-sort'){directorySort=e.target.value;directoryRefreshResults();return;}
 if(e.target.dataset.directoryFilter){directoryFilters[e.target.dataset.directoryFilter]=e.target.value;if(e.target.tagName==='INPUT')directoryRefreshResults();return;}

 if(e.target.dataset.crossFilter){relationshipFilters[e.target.dataset.crossFilter]=e.target.value;if($('cross-results'))$('cross-results').innerHTML=relationshipTable(relationshipSelection());return;}

  if(e.target.name==='collaborationCompany'&&e.target.form?.elements.opportunityPurpose?.value==='collaboration'){const name=e.target.form.elements.name;if(!name.value||name.dataset.autoCompanyName===name.value){name.value=e.target.value.trim()?'Colaboración con '+e.target.value.trim():'';name.dataset.autoCompanyName=name.value;}}

  if(e.target.name==='currentFundingPartner'&&e.target.closest('#editor'))syncGrowth();
  if(e.target.name==='renewalAmount'&&e.target.closest('#editor'))syncConditionalRequired();
  if(e.target.closest('#editor')&&e.target.name==='operationUsers')editor.usersManual=true;
  if(e.target.closest('#editor')&&['operationUsers','budgetAmount','confirmedAmount','amount'].includes(e.target.name)){if(e.target.name==='amount')editor.operationManual=true;syncOperationValue();}
  if(e.target.closest('#editor')&&['potentialUsers','potentialCoveredUsers','operationUsers'].includes(e.target.name)){if(e.target.name==='potentialCoveredUsers')editor.coveredManual=true;syncPotential();syncGrowth();}
  if(e.target.closest('#editor')&&['sector','retailBranchCount','retailPotentialBranchCount','operationUsers','potentialUsers'].includes(e.target.name))syncRetailScope();
  if(e.target.id==='municipality-search'){municipalitySuggestions(e.target.value);const f=e.target.form;if(f?.elements.municipalityCode)f.elements.municipalityCode.value='';if($('municipality-location'))$('municipality-location').textContent='Selecciona un resultado para confirmar la ubicación.';updateMunicipalAccountName();}

  if(e.target.name==='entityType'&&e.target.closest('#editor'))updateMunicipalAccountName();
  if(e.target.id==='customer-query'){customerQuery=e.target.value;$('customer-results').innerHTML=customerResults();}
  if(e.target.id==='query'){query=e.target.value;$('results').innerHTML=resultTable();syncPipelineFilterControls();}
});
document.addEventListener('change',e=>{
 if(e.target.dataset.directoryFilter){const field=e.target.dataset.directoryFilter;directoryFilters[field]=e.target.value;if(field==='query'&&e.target.tagName==='INPUT')return;
  if(['country','sector','department','campaign','account','status'].includes(field)&&$('directory-results')){
   directoryRefreshResults();return;
  }
  if(field==='project'&&e.target.value!=='froam'){delete directoryFilters.froamSport;delete directoryFilters.froamTeamCountry;}render();return;}
 if(e.target.name==='project'&&e.target.closest('#editor')&&editor?.data.directoryAccountId)queueMicrotask(()=>directoryChooseProjectAccount(e.target.form));
 if(e.target.id==='directory-account'){const f=e.target.form,exists=Boolean(e.target.value);$('directory-new-account').hidden=exists;f.elements.accountName.required=!exists;f.elements.accountCountry.required=!exists;return;}
 if(e.target.matches('[data-existing-contact]')){const c=directoryState.contacts.find(c=>c.id===e.target.value);if(!c)return;const a=directoryState.accounts.find(a=>a.id===c.account_id);const current=contactAccountContext();if(current&&current!==a.id){toast('Selecciona un contacto de la misma cuenta.');e.target.value='';return;}if([...$('contact-editor-list').querySelectorAll('[data-original-contact]')].some(el=>JSON.parse(el.dataset.originalContact||'{}').directoryContactId===c.id)){toast('Este contacto ya está en la ficha.');return;}const list=$('contact-editor-list');for(const el of list.querySelectorAll('.contact-edit-row'))if(![...el.querySelectorAll('[data-contact]')].some(input=>input.value.trim()))el.remove();const person={...sharedContactSnapshot(c.data),directoryContactId:c.id,directoryContactVersion:c.version,isPrimary:!list.querySelector('[data-primary-contact]:checked')};list.insertAdjacentHTML('beforeend',contactEditorRow(person,directoryRelationships().find(r=>r.directoryContactId===c.id)?.profile));editor.data={...editor.data,directoryAccountId:a.id};if(!current&&editor.data.kind==='opportunity'){const f=$('editor');if(!f.elements.name.value)f.elements.name.value=a.data.name;if(!f.elements.country.value)f.elements.country.value=a.data.country||'';if(f.elements.entityType&&!f.elements.entityType.value)f.elements.entityType.value=a.data.entityType||'';if(f.elements.organisation)f.elements.organisation.value=a.data.name;if(f.elements.municipalityNotApplicable)f.elements.municipalityNotApplicable.checked=a.data.entityType!=='Ayuntamiento'||a.data.municipalityNotApplicable===true;if(f.elements.collaborationCompany&&f.elements.opportunityPurpose.value==='collaboration'&&!f.elements.collaborationCompany.value){f.elements.collaborationCompany.value=a.data.name;f.elements.collaborationCompany.dispatchEvent(new Event('input',{bubbles:true}));}syncMunicipalityVisibility();directoryChooseProjectAccount(f);}e.target.value='';return;}

 if(e.target.dataset.crossFilter){relationshipFilters[e.target.dataset.crossFilter]=e.target.value;if(e.target.tagName==='SELECT')render();else if($('cross-results'))$('cross-results').innerHTML=relationshipTable(relationshipSelection());return;}
 if(e.target.id==='cross-sort'){relationshipSort=e.target.value;render();return;}

 if(e.target.id==='show-archived-projects'){showArchivedProjects=e.target.checked;if(view==='project'&&!visibleProject(project)){view='home';project='';}render();return;}

  if(e.target.closest('#editor')&&e.target.form?.elements.opportunityPurpose?.value==='collaboration')queueMicrotask(syncCollaborationForm);

  if(e.target.name==='opportunityPurpose'){syncCollaborationForm();if(e.target.value!=='collaboration')syncOperationValue();syncOpportunityProjectSection();}

  if(e.target.closest('#editor')&&['clientStatus','accountRole','collaborationStatus'].includes(e.target.name))e.target.dataset.changed='1';
  if(e.target.closest('#editor')&&['accountRole','project'].includes(e.target.name))queueMicrotask(syncPartnerAccount);
  if(e.target.closest('#editor')&&editor?.data.kind==='opportunity'&&['channelType','channelPartner','sourcePartnerId'].includes(e.target.name)){
    editor.originEdited=true;
    if(!e.originFromPartner&&e.target.name!=='sourcePartnerId'&&e.target.form.elements.sourcePartnerId)e.target.form.elements.sourcePartnerId.value='';
  }
  if(e.target.name==='sourcePartnerId'){const p=get(e.target.value)?.data;if(p&&isPartnerAccount(p)){e.target.form.elements.channelType.value='Partner / distribuidor';e.target.form.elements.channelType.dispatchEvent(Object.assign(new Event('change',{bubbles:true}),{originFromPartner:true}));e.target.form.elements.channelPartner.value=p.name;}}

  if(e.target.name==='entityType'&&e.target.value==='Centro sanitario'&&e.target.closest('#editor')){const activity=e.target.form.elements.sector;if(activity&&!activity.value.trim())activity.value='Sanidad';}
  if(e.target.name==='entityType'&&e.target.closest('#editor')&&['Centro educativo','Universidad','Universidad / centro educativo'].includes(e.target.value)){const activity=e.target.form.elements.sector;if(activity&&!activity.value.trim())activity.value='Educación';}

  if(e.target.matches('[data-department-choice]')){
    const box=e.target.closest('.department-field'),input=box.querySelector('[name="department"]'),other=e.target.value==='Otros';
    if(other){input.value=box.dataset.customDepartment||'';}else{if(!box.querySelector('[data-department-detail]').hidden)box.dataset.customDepartment=input.value;input.value=e.target.value;}
    box.querySelector('[data-department-detail]').hidden=!other;input.required=other;if(other)input.focus();
  }
  if(['clientId','accountId'].includes(e.target.name))queueMicrotask(()=>{for(const box of e.target.form?.querySelectorAll('.department-field')||[]){const input=box.querySelector('[name="department"]'),custom=Boolean(input.value&&!departmentOptions.includes(input.value));box.querySelector('[data-department-choice]').value=custom?'Otros':input.value;box.querySelector('[data-department-detail]').hidden=!custom;input.required=custom;}});

  const el=e.target;
  if(el.closest('#editor')&&['sector','retailScope','opportunityPurpose','retailBranchCount','retailPotentialBranchCount','operationUsers','potentialUsers'].includes(el.name))syncRetailScope();
  if(el.closest('#editor')&&['currentFundingEnabled','potentialContractModel'].includes(el.name)){syncAccountFunding();syncGrowth();}
  if(el.closest('#editor')&&['potentialUsers','potentialCoveredUsers'].includes(el.name)){if(el.name==='potentialCoveredUsers')editor.coveredManual=true;syncPotential();syncGrowth();}
  if(el.name==='offering'&&$('offering-notice')){const account=el.form.elements.accountId.value;$('offering-notice').innerHTML=el.value==='Renovación'?'Gestiona esta operación desde su licencia, para no duplicar la previsión. '+(account?button('open','Abrir cuenta y licencias','data-id="'+esc(account)+'"'):'Selecciona primero la cuenta existente.'):'';}
  if(el.closest('#editor')&&['stage','closeLicenseMode','closeAccount'].includes(el.name))syncSaleClose();
  if(el.closest('#editor')&&el.name==='closeLicense'){const l=get(el.value)?.data;if(l){for(const [key,value] of [['closeStart',l.startDate],['closeEnd',l.endDate],['closeUsers',l.users],['closeDepartment',l.department]])el.form.elements[key].value=value||'';}}
  if(el.closest('#editor')&&el.name==='accountId'){
    const f=el.form,a=get(el.value)?.data;
    if(a){
     el.closest('label').querySelector('.directory-binding')?.remove();
     if(!editor.row&&directoryReady)editor.data={...editor.data,directoryAccountId:sourceCompany(a)};
    }
    if(a&&a.project===f.elements.project.value&&!editor.row&&!editor.originEdited&&!f.elements.sourcePartnerId?.value){
      const origin=channelDetails(a);
      f.elements.channelType.value=origin.channelType;
      f.elements.channelPartner.value=origin.channelPartner;
    }
    if(a){for(const key of ['country','marketSector','entityType','sector','department','beneficiaryCollective','retailScope','retailBranches','retailBranchCount','retailPotentialBranchCount','municipalityCode','municipality','province','autonomousCommunity','region','accountRole'])if(f.elements[key])f.elements[key].value=key==='marketSector'?classification(a).marketSector:key==='accountRole'?roleValue(a):key==='channelType'||key==='channelPartner'?channelDetails(a)[key]:a[key]||'';
      f.elements.municipalityNotApplicable.checked=a.municipalityNotApplicable===true;
      if(f.elements.municipalitySearch)f.elements.municipalitySearch.value=municipalityByCode(a.municipalityCode)?municipalityLabel(municipalityByCode(a.municipalityCode)):'';
      if(![...f.querySelectorAll('[data-contact]')].some(i=>i.value)){
       const legacy=initialDealPeople(a);
       if(legacy.length)$('contact-editor-list').innerHTML=legacy.map(c=>contactEditorRow(c,relationshipContactDefaults(c,a))).join('');
      }
      syncMunicipalityVisibility();const partner=f.elements.channelPartner;partner.disabled=f.elements.channelType.value==='Venta directa';partner.required=!partner.disabled;partner.closest('label').hidden=partner.disabled;
    }
    if(f.elements.closeAccount){f.elements.closeAccount.value=el.value;syncSaleClose();}syncGrowth();syncRetailScope();
  }
  if(el.name==='project'&&el.closest('#editor')){const offer=el.form.elements.offering;if(offer)offer.closest('label').outerHTML=formField(['offering','Qué ofrecemos','offering'],{project:el.value});const area=$('sale-close');if(area)area.outerHTML=saleCloseFields({...editor.data,project:el.value,accountId:'',stage:el.closest('form').elements.stage.value});syncPotential();syncOperationValue();syncSaleClose();syncGrowth();}
  if(el.closest('#editor')&&['forecastBasis','stage','quoteStatus','forecastCategory'].includes(el.name))syncOperationValue();
  if(['paymentStatus','renewalPaymentStatus','payerType','licenseStatus'].includes(el.name)&&el.closest('#editor'))syncConditionalRequired();
  if(el.id==='municipality-search'){if(el.value.trim())selectMunicipality(el.value);else{for(const k of ['municipalityCode','municipality','province','autonomousCommunity'])if(el.form.elements[k])el.form.elements[k].value='';$('municipality-notice').textContent='';$('municipality-location').textContent='Sin municipio asignado';updateMunicipalAccountName();}}
  if(el.closest('#editor')&&['marketSector','country'].includes(el.name))syncMunicipalityVisibility();
  if(el.closest('#editor')&&el.name==='entityType')updateMunicipalAccountName();
  if(el.id==='municipality-not-applicable'){if(el.checked){for(const k of ['municipalityCode','municipality','province','autonomousCommunity','municipalitySearch'])el.form.elements[k].value='';$('municipality-notice').textContent='';$('municipality-location').textContent='Sin municipio asignado';} $('municipality-search-area').hidden=el.checked;syncMunicipalityVisibility();}
  if(el.closest('#editor')&&el.name==='accountId'){const a=get(el.value)?.data;const f=el.form;if(a&&f.elements.department&&!f.elements.department.value)f.elements.department.value=a.department||'';}
  if(el.closest('#editor')&&el.name==='clientId'){const a=get(el.value)?.data;if(a&&el.form.elements.department&&!el.form.elements.department.value)el.form.elements.department.value=a.department||'';}
  if(el.id==='sales-period'){salesPeriod=el.value;render();}
  if(el.id==='sales-project'){salesProject=el.value;render();}
  if(el.id==='sales-currency'){salesCurrency=el.value;render();}
  if(el.id==='create-initial-license'){$('initial-license-fields').hidden=!el.checked;$('initial-license-fields').querySelectorAll('input,select').forEach(input=>input.disabled=!el.checked);}
  if(el.id==='weekly-contact-window'){
    weeklyContactWindow=el.value;
    expandedDashboardSections.add('contact-list');
    render();
  }
  if(el.name==='payerType'&&el.closest('form')){
    const name=el.closest('form').elements.payerName;
    if(name){name.disabled=el.value!=='Otra entidad';if(name.disabled)name.value='';}
  }
  if(el.name==='channelType'&&el.closest('#editor')){
    const partner=el.closest('form').elements.channelPartner;
    if(partner){
      partner.disabled=el.value==='Venta directa';partner.required=!partner.disabled;partner.closest('label').hidden=partner.disabled;
      if(partner.disabled)partner.value='';
    }
  }
  if(el.id==='customer-activity'){customerActivity=el.value;render();}
  if(el.id==='customer-market'){customerMarket=el.value;render();}
  if(el.id==='customer-entity'){customerEntity=el.value;render();}
  if(editor?.data.kind==='license'&&el.closest('#editor')&&el.name==='clientId')syncLicenseAccount();
  if(el.id==='partner-country'){partnerCountry=el.value;render();}if(el.id==='partner-state'){customerSituation=el.value;render();}
  if(el.id==='customer-role'){customerRole=el.value;customerSituation='';if(clientTab==='partners')clientTab='clients';render();}
  if(el.id==='customer-channel'){customerChannel=el.value;customerPartner='';render();}
  if(el.id==='customer-partner'){customerPartner=el.value;render();}
  if(el.id==='forecast-channel'){fChannel=el.value;fPartner='';render();}
  if(el.id==='forecast-partner'){fPartner=el.value;render();}
  if(el.id==='customer-project'){customerProject=el.value;render();}
  if(el.id==='license-filter'){licenseFilter=el.value;render();}
  if(el.id==='renewal-state-filter'){renewalStateFilter=el.value;render();}
  if(editor?.data.kind==='opportunity'&&el.closest('#editor')&&el.name==='project'){
    const form=el.closest('form');form.elements.accountId.parentElement.outerHTML=formField(fields.find(([k])=>k==='accountId'),{project:el.value});syncOpportunityProjectSection();
  }
  if(editor?.data.kind==='opportunity'&&!editor.row&&el.closest('#editor')&&['project','accountId','offering','opportunityPurpose','type'].includes(el.name)){
    suggestOperationUsers();syncOperationValue();syncGrowth();syncRetailScope();
  }
  if(editor?.data.kind==='license'&&el.closest('#editor')&&el.name==='project'){
    const form=el.closest('form');
    form.elements.clientId.parentElement.outerHTML=formField(licenseFields.find(([k])=>k==='clientId'),{project:el.value});syncLicenseAccount();
  }
  if(el.id==='pipeline-sort'){pipelineSort=el.value;$('results').innerHTML=resultTable();}
  if(el.dataset.filter){filters[el.dataset.filter]=el.value;$('results').innerHTML=resultTable();syncPipelineFilterControls();}
  if(el.id==='quarter'){fQuarter=el.value;render();}
  if(el.id==='forecast-project'){fProject=el.value;render();}
  if(editor?.data.kind==='goal'&&el.closest('#editor')&&['project','quarter'].includes(el.name)){
    const form=el.closest('form'),current=new FormData(form);
    form.elements.linked.parentElement.outerHTML=formField(goalFields.find(([k])=>k==='linked'),Object.fromEntries(current));
  }
});
document.addEventListener('click',async e=>{
  const el=e.target.closest('[data-action]');
  if(!el)return;
  const {action,id,key,view:target,project:p,version}=el.dataset;
  const row=id?get(id):null;
  if(action==='mobile-agenda'&&['today','overdue','week'].includes(key)){
    weeklyContactWindow=key;render();document.querySelector('[data-action="mobile-agenda"][data-key="'+key+'"]')?.focus({preventScroll:true});return;
  }
  if(action==='client-report'){location.assign('./portal/?project=zentynel');return;}
  if(action==='mobile-menu'){const open=el.getAttribute('aria-expanded')!=='true';toggleMobileMenu(open);if(!open)el.focus();return;}
  if(['nav','project'].includes(action)){
    if(el.closest('#crm-mobile-dock')||document.querySelector('.crm-mobile-menu-open'))window.scrollTo(0,0);
    toggleMobileMenu(false);
  }
  if(action==='nav'){if(target==='directory')contactView='all';if(target===view)render();else jump(target);}
  if(action==='contact-view'){contactView=key;prospectAge='all';prospectTimingFilter='';selectedDirectoryContacts.clear();render();return;}
  if(action==='prospect-display'&&contactView==='prospects'&&['people','companies'].includes(key)){prospectDisplay=key;if(key==='people')prospectTimingFilter='';render();return;}
  if(action==='prospect-timing'&&contactView==='prospects'&&prospectDisplay==='companies'&&(key==='all'||Object.hasOwn(prospectTimingLabels,key))){
    const hadFocus=document.activeElement===el;
    prospectTimingFilter=key==='all'||key===prospectTimingFilter?'':key;directoryRefreshResults();
    if(hadFocus)document.querySelector('[data-action="prospect-timing"][data-key="'+(key==='all'?'overdue':key)+'"]')?.focus();
    return;
  }
  if(action==='create-toggle'){const menu=$('create-menu');menu.hidden=!menu.hidden;el.setAttribute('aria-expanded',String(!menu.hidden));return;}
  if(action==='global-find'){showGlobalFinder();return;}
  if(action==='global-close'){$('global-finder')?.close();return;}
  if(action==='global-open'){$('global-finder')?.close();if(row)showEditor(row);return;}
  if(action==='global-contact'){$('global-finder')?.close();showDirectoryContact(id);return;}
  if(action==='global-account'){$('global-finder')?.close();showDirectoryAccount(id);return;}
  if($('create-menu')){$('create-menu').hidden=true;$('create-toggle')?.setAttribute('aria-expanded','false');}
  if(action==='project')jump('project',p);
  if(action==='subset'){subset=key;filters={};query='';render();}
  if(action==='layout'){layout=key;render();}
  if(action==='sales-view'&&salesViews.some(([k])=>k===key)){
    const hadFocus=document.activeElement===el;salesView=key;render();
    if(hadFocus)document.querySelector('[data-action="sales-view"][data-key="'+key+'"]')?.focus();return;
  }
  if(action==='pipeline-task'&&['all','today','overdue','missing'].includes(key)){pipelineTask=key;pipelineBucket='open';delete filters.stage;render();return;}
  if(action==='pipeline-bucket'&&['open','closed','paused','all'].includes(key)){pipelineBucket=key;pipelineTask='all';delete filters.stage;render();}
  if(action==='more-pipeline-filters'){pipelineFiltersOpen=!pipelineFiltersOpen;$('pipeline-extra-filters').hidden=!pipelineFiltersOpen;el.setAttribute('aria-expanded',String(pipelineFiltersOpen));}
  if(action==='remove-filter'){if(key==='query'){query='';$('query').value='';}else{delete filters[key];const select=document.querySelector('[data-filter="'+key+'"]');if(select)select.value='';}$('results').innerHTML=resultTable();syncPipelineFilterControls();}
  if(action==='clear'){filters={};query='';pipelineTask='all';render();}
  if(action==='reload')await load();
  if(action==='account-refresh-users'){el.disabled=true;await load();if(el.isConnected)el.disabled=false;toast(error||'Usuarios actualizados desde las licencias');}
  if(action==='trash-reload')await loadTrash();
  if(action==='trash-record'&&row)await trashRecord(row,el);
  if(action==='trash-restore'){el.disabled=true;try{await crmConnection.request('rpc/crm_trash_restore',{method:'POST',body:JSON.stringify({p_batch:el.dataset.batch})});await load();toast('Restaurado con sus vínculos');}catch(error){el.disabled=false;toast(error.message);}}
  if(action==='logout')await crmConnection.logout();
  if(action==='export'){if(view==='directory')exportDirectoryContacts();else exportRecords();}
  if(action==='new')showEditor(null);
  if(action==='client-tab'){clientTab=key;customerSituation='';customerRole='';render();}
  if(action==='account-filters'){accountFiltersOpen=!accountFiltersOpen;render();$('account-filters-toggle')?.focus();return;}
  if(action==='representation-prospects'){contactView='prospects';prospectAge='all';prospectTimingFilter='';selectedDirectoryContacts.clear();jump('directory');return;}
  if(action==='account-view'){clientTab=key==='partners'?'partners':'clients';customerSituation='';customerRole=key==='partners'?'Partner / distribuidor':key;render();}
  if(action==='choose-people'){chooseAccountPeople();return;}
  if(action==='add-contact'){
    const list=$('contact-editor-list');
    list.insertAdjacentHTML('beforeend',contactEditorRow({},relationshipRead($('editor'))));
  }
  if(action==='remove-contact'){const list=el.closest('#contact-editor-list'),selected=el.closest('.contact-edit-row').querySelector('[data-primary-contact]')?.checked;el.closest('.contact-edit-row').remove();if(selected&&list?.querySelector('[data-primary-contact]'))list.querySelector('[data-primary-contact]').checked=true;}
  if(action==='new-account-opportunity'&&row){showExpansion(row,false);const f=$('editor');f.elements.department.value=row.data.department||'';f.elements.type.value='Por cualificar';f.elements.name.value=row.data.name;document.querySelector('.dialog-head h2').textContent='Nueva oportunidad · '+row.data.name;}
  if(action==='add-purchase'&&row){showEditor(null,'opportunity');editor.data={...editor.data,project:row.data.project,accountId:id,department:row.data.department||'',channelType:channelDetails(row.data).channelType,channelPartner:channelDetails(row.data).channelPartner,stage:'Cierre ganado',paymentStatus:'Por confirmar'};const d=editor.data;document.getElementById('editor').innerHTML=editorFields(d)+saleCloseFields(d)+'<p id="form-error" class="error" role="alert"></p><div class="dialog-foot"><button type="submit" class="primary">Guardar compra</button></div>';document.querySelector('.dialog-head h2').textContent='Añadir compra · '+row.data.name;syncMunicipalityVisibility();syncConditionalRequired();syncPotential();syncOperationValue();syncSaleClose();syncGrowth();}
  if(action==='municipal-name')updateMunicipalAccountName(true);
  if(action==='expansion'&&row)showExpansion(row);
  if(action==='operation-copy-potential'){const f=$('editor');if(f.elements.potentialUsers.value){editor.usersManual=true;f.elements.operationUsers.value=f.elements.potentialUsers.value;editor.useOperationEstimate=true;editor.operationManual=false;syncOperationValue();}}
  if(action==='operation-estimate'){editor.useOperationEstimate=true;editor.operationManual=false;syncOperationValue();}
  if(action==='potential-recalculate'){syncPotential(true);syncGrowth();}
  if(action==='quick-open'){location.hash='quick/'+id+'/'+(row?.version??0);}
  if(action==='quick-full'&&row&&!quickState?.saving)showEditor(row);
  if(action==='new-collaboration'&&row){const a=row.data;showEditor(null,'opportunity',{opportunityPurpose:'collaboration',accountId:a.id,name:'Colaboración con '+a.name,project:a.project,country:a.country,marketSector:a.marketSector,entityType:a.entityType,sector:a.sector,accountRole:accountRole(a),contacts:initialDealPeople(a),channelType:'Venta directa',municipalityNotApplicable:true,forecastCategory:'Fuera de previsión'});}
  if(action==='directory-account-new'){showDirectoryAccount();return;}
  if(action==='directory-account-edit'){showDirectoryAccount(id);return;}
  if(action==='directory-new'){showDirectoryContact();return;}
  if(action==='directory-project-open'){directoryFilters={project:projectIds[project]};contactView='all';selectedDirectoryContacts.clear();jump('directory');return;}
  if(action==='prospect-age'){prospectAge=key;selectedDirectoryContacts.clear();render();return;}
  if(action==='campaign-bulk-open'){openCampaignBulkReview();return;}
  if(action==='campaign-bulk-close'){closeCampaignBulkReview();return;}
  if(action==='directory-export'){exportDirectoryContacts();return;}
  if(action==='csv-campaigns'){showCsvCampaigns();return;}
  if(action==='contact-export-close'){if(!directoryExportContext?.saving){$('contact-export-dialog')?.close();directoryExportContext=null;}return;}
  if(action==='contact-interaction'){showContactInteraction(id);return;}
  if(action==='interaction-close'){if(contactInteraction?.saving)return;$('contact-interaction-dialog')?.close();contactInteraction=null;return;}
  if(action==='interaction-next-date'){const f=$('contact-interaction-form');if(!f||contactInteraction?.saving)return;f.elements.next.value=key==='none'?'':key==='month'?monthsBefore(-1):addDays(today(),Number(key));return;}
  if(action==='directory-contact-trash'){await trashDirectoryContact(id,el);return;}
  if(action==='directory-contact-restore'){el.disabled=true;try{await crmConnection.request('rpc/crm_directory_contact_trash_restore',{method:'POST',body:JSON.stringify({p_id:id,p_version:Number(version)})});await load();toast('Contacto restaurado');}catch(error){el.disabled=false;toast(error.message);}return;}
  if(action==='directory-edit'){showDirectoryContact(id);return;}
  if(action==='directory-new-opportunity'){
    const contact=directoryState.contacts.find(c=>c.id===id);
    if(!contact||!directoryState.accounts.some(a=>a.id===contact.account_id))return;
    $('directory-dialog').close();
    directoryEditing=null;
    const preferred=directoryFilters.project||contact.data.assignedProjectId;
    const projectName=contactProjectOptions().find(([key])=>key===preferred)?.[1]||'';
    showEditor(null,'opportunity',{project:projectName,stage:'Cualificación',channelType:'Venta directa',forecastCategory:'Fuera de previsión'});
    const picker=$('editor').querySelector('[data-existing-contact]');
    picker.value=contact.id;
    picker.dispatchEvent(new Event('change',{bubbles:true}));
    return;
  }
  if(action==='directory-close'){$('directory-dialog')?.close();directoryEditing=null;return;}
  if(action==='directory-open-source'){$('directory-dialog')?.close();if(row)showEditor(row);return;}
  if(action==='directory-history'){const panel=el.closest('dialog').querySelector('.directory-history');try{const history=await crmConnection.request('rpc/crm_directory_history',{method:'POST',body:JSON.stringify({p_id:id})});panel.innerHTML=history.map(h=>'<details><summary>Versión '+esc(h.new_snapshot.version)+' · '+esc(new Date(h.changed_at).toLocaleString('es-ES'))+'</summary><dl>'+[['name','Nombre'],['firstName','Nombre de contacto'],['lastName','Apellidos'],['email','Email'],['phone','Teléfono'],['emailCampaignStatus','Estado de email'],['prospectStatus','Estado del contacto'],['role','Cargo'],['department','Departamento'],['country','País'],['entityType','Tipo de organismo'],['province','Provincia'],['autonomousCommunity','Comunidad Autónoma'],...relationshipSpecs].filter(([key])=>value(h.new_snapshot.data[key])).map(([key,label])=>'<dt>'+esc(label)+'</dt><dd>'+esc(Array.isArray(h.new_snapshot.data[key])?h.new_snapshot.data[key].join(' · '):h.new_snapshot.data[key])+'</dd>').join('')+'</dl></details>').join('')||'Sin cambios';}catch(error){panel.textContent=error.message;}return;}
  if(action==='cross-edit'){showRelationshipEditor(key);return;}
  if(action==='cross-close'){$('relationship-dialog')?.close();relationshipEdit=null;return;}
  if(action==='cross-clear'){relationshipFilters={};render();return;}
  if(action==='cross-bucket'){relationshipFilters={bucket:key};jump('cross-selling');if(view==='cross-selling')render();return;}
  if(action==='new-partner'){showEditor(null,'client',{accountRole:'Partner / distribuidor',collaborationStatus:'Potencial',channelType:'Venta directa',municipalityNotApplicable:true});}
  if(action==='froam-new-account'&&froamRegistered()&&!archivedProject('FROAM'))showEditor(null,'client',{project:'FROAM',channelType:'Venta directa',municipalityNotApplicable:true});
  if(action==='new-client')showEditor(null,'client',{accountRole:'Cliente final'});
  if(action==='new-license')showEditor(null,'license');
  if(action==='new-account-license'&&row)showEditor(null,'license',{clientId:row.data.id,project:row.data.project,department:row.data.department||'',name:row.data.name+' · Licencia'});
  if(action==='goal'||action==='review')showEditor(null,action);
  if(action==='open'&&row)showEditor(row);
  if(action==='activity'&&row)showActivity(row);
  if(action==='renew-license'&&row)showRenewal(row);
  if(action==='close'){if((editor?.creationPayload||editor?.salePayload)&&$('editor')&&!editor.creationComplete){if(editor.saving)return;if(!confirm('La solicitud puede haberse guardado. Comprueba la cuenta antes de volver a crearla. ¿Cerrar?'))return;}$('modal').close();}
  if(action==='opportunity-origin'){opportunityPanel('history');const original=$('opportunity-history')?.querySelector('details');if(original)original.open=true;}
  if(action==='license-contact'){const context=$('license-classification');if(context){context.hidden=!context.hidden;el.setAttribute('aria-expanded',String(!context.hidden));}}
  if(action==='opportunity-more')opportunityPanel('more');
  if(action==='opportunity-back')opportunityPanel('main');
  if(action==='record-jump-followup'&&editor?.data.kind==='opportunity'){
    opportunityPanel('main');$('editor')?.querySelector('#opportunity-followup-fields [name="next"]')?.focus();return;
  }
  if(action==='history'){opportunityPanel('history');await showRecordHistory(id);}
  if(action==='done'&&row){
    el.disabled=true;
    try{
      const data={...row.data,next:'',nextDate:'',actionDoneAt:today(),responseStatus:row.data.responseStatus==='Pendiente de respuesta'?'Respondido':row.data.responseStatus};
      await save(data,row.version,'Acción completada: '+row.data.next);await load();toast('Acción completada y guardada en el historial');
    }catch(err){if(err.status===409)await load();el.disabled=false;toast(err.message);}
  }
  if(action==='restore'&&row&&confirm('¿Restaurar esta versión como una nueva revisión de la ficha?')){
    el.disabled=true;
    try{
      const versions=await api('/'+id);
      const selected=versions.find(v=>v.version===Number(version));
      if(!selected)throw Error('No se encontró la versión.');
      await save(selected.data,row.version,'Restauración de la versión '+version);
      await load();if(get(id))showEditor(get(id));toast('Versión restaurada');
    }catch(err){if(err.status===409)await load();el.disabled=false;toast(err.message);}
  }
});
addEventListener('hashchange',route);
addEventListener('crm-ready',()=>load());
addEventListener('crm-locked',()=>{
 loadGeneration++;contactPage=0;
 toggleMobileMenu(false);
  trashGeneration++;trashBatches=[];trashError='';trashBusy=false;
  rows=[];directoryContactTrash=[];directoryContactTrashError='';directoryState={accounts:[],contacts:[],links:[]};directoryReady=false;directoryEditing=null;selectedDirectoryContacts.clear();contactInteraction=null;directoryExportContext=null;$('contact-export-dialog')?.remove();$('csv-campaign-dialog')?.remove();campaignBulkReview=null;$('campaign-bulk-dialog')?.remove();$('contact-interaction-dialog')?.close();directoryFilters={query:'',account:'',country:''};contactView='all';prospectDisplay='people';prospectTimingFilter='';$('directory-dialog')?.close();relationshipEdit=null;relationshipFilters={};$('relationship-dialog')?.close();loadWarnings=[];lifecycle={projects:[],history:[]};arrivalDates.clear();showArchivedProjects=false;editor=null;operation=null;quickState=null;error='';
  $('page').textContent='Inicia sesión para consultar el CRM.';
  $('modal-content').textContent='';
});
setInterval(()=>{
  if(view!=='quick'&&crmConnection.isSignedIn()&&!document.hidden&&!$('modal').open&&!document.querySelector('#relationship-dialog[open],#directory-dialog[open],#contact-interaction-dialog[open],#contact-export-dialog[open],#csv-campaign-dialog[open],#campaign-bulk-dialog[open],#di-dialog[open]')&&!document.activeElement?.matches('input,select,textarea'))load();
},60000);


function exportRecords(){
  const data=view==='clients'?customerData():(view==='pipeline'||view==='project')?filtered():opportunities();
  const columns=(view==='clients'?(clientTab==='licenses'?licenseFields:clientFields):fields).flatMap(([key,label])=>key==='contacts'?
    [['_contactName','Nombre del contacto'],['_contactEmail','Email'],['_contactPhone','Teléfono'],['_contactRole','Cargo']]:[[key,label]]);
  if(view==='clients'&&clientTab==='licenses')columns.splice(2,0,['marketSector','Sector público / privado'],['entityType','Tipo de organismo'],['department','Departamento / colectivo'],['municipality','Municipio'],['province','Provincia'],['accountRole','Tipo de cuenta'],['channelType','Canal comercial'],['channelPartner','Partner / distribuidor']);
  if(view==='clients'&&clientTab!=='licenses')columns.push(['commercialSituation','Situación comercial']);
  const csvCell=value=>'"'+String(value??'').replace(/^[=+@\t\r-]/,"'$&").replace(/"/g,'""')+'"';
  const csv=[columns.map(([,label])=>csvCell(label)).join(';'),...data.map(row=>columns.map(([key])=>csvCell(exportValue(row,key))).join(';'))].join('\r\n');
  const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;link.download='KairuTech_seguimiento_'+today()+'.csv';
  link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

const clientFields=[
  ['name','Cuenta / entidad','text',true],['project','Proyecto',projects,true],['accountRole','Tipo de cuenta',accountRoles],...channelFields,
  ['collaborationStatus','Estado de colaboración',collaborationStates],['collaborationTerms','Acuerdo / condiciones','textarea'],['clientStatus','Situación',['Actual','En pausa','Baja']],...ownerFields,...responseFields,
  ['marketSector','Sector público / privado',marketSectors],['entityType','Tipo de organismo','entity'],['department','Departamento / colectivo','department'],...locationFields,['sector','Actividad / sector específico'],['country','País','country'],['region','Región','region'],
  ['contacts','Contactos','contacts'],...potentialFields,...growthFields,
  ['next','Próxima acción','textarea'],['nextDate','Fecha de seguimiento','date'],
  ['priority','Prioridad',priorities],['risk','Riesgo / datos por confirmar','textarea'],
  ['source','Fuente','textarea'],['notes','Notas de seguimiento','textarea']
];
const licenseFields=[
  ['name','Licencia / contrato','text',true],['project','Proyecto',projects,true],
  ['clientId','Cuenta titular de la licencia','client',true],['licenseProduct','Tipo de licencia',['Licencia','Licencia inicial','Renovación de licencia','Licencia piloto']],['department','Departamento / colectivo contratado','department'],
  ['licenseStatus','Estado de renovación',['Por renovar','Renovado','Finalizada'],true],
  ['priority','Prioridad',priorities],
  ['startDate','Fecha de inicio','date'],['endDate','Fecha de vencimiento','date'],
  ['renewalNotice','Fecha de aviso de renovación','date'],
  ['users','Usuarios contratados'],['amount','Importe del periodo','amount'],
  ['currency','Moneda',['EUR','USD','GBP','MXN','CLP']],
  ['renewalTerms','Condiciones de renovación','textarea'],
  ...ownerFields,['commercialOwnerFirstName','Nombre del responsable'],['commercialOwnerLastName','Apellidos'],['commercialOwnerRole','Cargo'],...responseFields,
  ['payerType','Quién paga',['Por confirmar','Cliente','Partner / distribuidor','Otra entidad']],
  ['payerName','Nombre del pagador (si difiere del cliente o partner)'],
  ...quoteFields,
  ['saleDate','Fecha de venta del periodo inicial','date'],...paymentFields,
  ['renewalPaymentStatus','Cobro de la renovación',['Por confirmar','Pendiente de pago','Pagado']],['renewalPaymentDate','Fecha de cobro de la renovación','date'],['renewalInvoiceReference','Factura de renovación'],['renewalPayer','Pagador de la renovación'],
  ['renewalAmount','Importe presupuesto de renovación sin IVA','amount'],
  ['renewalForecastCategory','Previsión de renovación',forecastCategories],['renewalProbability','Probabilidad anterior de renovación (%)','historical'],
  ['renewalCloseDate','Fecha prevista / efectiva de cierre de renovación','date'],
  ['next','Próxima acción','textarea'],['nextDate','Fecha de seguimiento','date'],
  ['risk','Datos por confirmar','textarea'],['source','Fuente','textarea'],
  ['notes','Notas','textarea']
];
function licenseTiming(d){
  if(['Renovado','Finalizada'].includes(renewalStatus(d)))return {key:'closed',label:renewalStatus(d),color:'neutral'};
  if(!d.endDate)return {key:'unknown',label:'Sin vencimiento',color:'neutral'};
  const days=Math.round((Date.parse(d.endDate+'T12:00Z')-Date.parse(today()+'T12:00Z'))/86400000);
  if(days<0)return {key:'past',label:'Periodo vencido · confirmar renovación',color:'warm'};
  if(days<=30)return {key:'30',label:'Vence en '+days+' días',color:'warm'};
  if(days<=60)return {key:'60',label:'Vence en '+days+' días',color:''};
  if(days<=90)return {key:'90',label:'Vence en '+days+' días',color:''};
  return {key:'later',label:'En plazo según fechas',color:'green'};
}
function syncCollaborationForm(){
 const f=$('editor');if(!f||editor?.data.kind!=='opportunity')return;
 const collaboration=f.elements.opportunityPurpose?.value==='collaboration',was=f.dataset.collaborationMode==='true';
 if(!collaboration&&f._collaborationChannel){for(const {label,hidden} of Object.values(f._collaborationChannel))if(hidden.isConnected)hidden.replaceWith(label);f._collaborationChannel=null;}
 const essential=new Set(['opportunityPurpose','collaborationCompany','project','country','stage','priority','next','nextDate','reason','notes','need','proposal','risk','relevantDate','objections','meetings','demos','emails','source','commercialOwnerName','commercialOwnerEmail','commercialOwnerPhone','responseStatus']);
 const required=new Set(['collaborationCompany','project','country','stage']);
 const company=f.elements.collaborationCompany;
 if(company){company.closest('label').hidden=!collaboration;if(collaboration&&f.elements.accountId.value){company.value=get(f.elements.accountId.value)?.data.name||editor.data.collaborationCompany||'';company.readOnly=true;}else company.readOnly=false;}
 for(const field of f.querySelectorAll('input,select,textarea')){
  const contact=Boolean(field.closest('.contact-edit-row'));
  if(collaboration){
   if(!Object.hasOwn(field.dataset,'collaborationRequired'))field.dataset.collaborationRequired=String(field.required);
   field.required=required.has(field.name);
   const label=field.closest('label');if(label&&!contact&&field.type!=='hidden'){
    if(!Object.hasOwn(label.dataset,'collaborationHidden'))label.dataset.collaborationHidden=String(label.hidden);
    label.hidden=!essential.has(field.name)&&!field.hasAttribute('data-relationship')&&!field.hasAttribute('data-contact-profile');
   }
  }else if(was){
   if(Object.hasOwn(field.dataset,'collaborationRequired')){field.required=field.dataset.collaborationRequired==='true';delete field.dataset.collaborationRequired;}
   const label=field.closest('label');if(label&&Object.hasOwn(label.dataset,'collaborationHidden')){label.hidden=label.dataset.collaborationHidden==='true';delete label.dataset.collaborationHidden;}
  }
 }
 for(const node of f.querySelectorAll('.department-field,#municipality-selector,#municipality-name-suggestion')){if(collaboration){if(!Object.hasOwn(node.dataset,'collaborationHidden'))node.dataset.collaborationHidden=String(node.hidden);node.hidden=true;}else if(was&&Object.hasOwn(node.dataset,'collaborationHidden')){node.hidden=node.dataset.collaborationHidden==='true';delete node.dataset.collaborationHidden;}}
 for(const section of f.querySelectorAll('#opportunity-main section,#opportunity-more>section')){
  if(collaboration){if(!Object.hasOwn(section.dataset,'collaborationHidden'))section.dataset.collaborationHidden=String(section.hidden);section.hidden=![...section.querySelectorAll('input,select,textarea')].some(field=>essential.has(field.name)||field.closest('.contact-edit-row'));}
  else if(was&&Object.hasOwn(section.dataset,'collaborationHidden')){section.hidden=section.dataset.collaborationHidden==='true';delete section.dataset.collaborationHidden;}
 }
 const identity=$('identity-fields')?.parentElement.querySelector('h3');if(identity)identity.textContent=collaboration?'Empresa y contactos':'Cliente y contacto';
 for(const option of f.elements.stage?.options||[])option.textContent=collaboration?collaborationStageLabel(option.value):option.value;
 if(collaboration&&f.elements.forecastCategory)f.elements.forecastCategory.value='Fuera de previsión';
 if(company){company.closest('label').hidden=!collaboration;company.required=collaboration;}
 if(collaboration){f._collaborationChannel||={};for(const name of ['channelType','channelPartner']){const field=f.elements[name],label=field?.closest('label');if(label){const hidden=document.createElement('input');hidden.type='hidden';hidden.name=name;hidden.value=field.value;f._collaborationChannel[name]={label,hidden};label.replaceWith(hidden);}if(f.elements[name])f.elements[name].required=false;}}
 f.dataset.collaborationMode=String(collaboration);syncSaleClose();
}

let partnerCountry='',customerSituation='',accountFiltersOpen=false;
function partnerMatches(d,a){
 const source=d.kind==='license'?(get(d.clientId)?.data||d):d;
 if(d.project!==a.project)return false;
 if(source.sourcePartnerId)return source.sourcePartnerId===a.id;
 const channel=channelDetails(d),role='Partner / distribuidor';
 if(channel.channelType!==role||roleValue(a)!==role)return false;
 const key=normalizePartnerName(canonicalPartner(channel.channelPartner));
 if(!key||key!==normalizePartnerName(canonicalPartner(a.name)))return false;
 // Never allocate an unlinked deal to several accounts with the same name.
 return !entries('client').some(({data:x})=>x.project===a.project&&x.id!==a.id&&roleValue(x)===role&&normalizePartnerName(canonicalPartner(x.name))===key);
}
function partnerDeals(a){return [...entries('opportunity').map(r=>r.data),...renewalOpportunities()].filter(d=>!isCollaboration(d)&&partnerMatches(d,a));}
function partnerLinkedAccounts(a){return entries('client').map(r=>r.data).filter(d=>d.id!==a.id&&!isPartnerAccount(d)&&partnerMatches(d,a));}
function partnerLicenseList(a){const licenses=entries('license').map(r=>r.data).filter(d=>partnerMatches(d,a));return '<details class="partner-linked-fold"><summary>Licencias vinculadas ('+licenses.length+' periodos)</summary>'+(licenses.length?'<div class="scroll"><table><thead><tr><th>Licencia</th><th>Cuenta</th><th>Periodo</th><th>Renovación</th></tr></thead><tbody>'+licenses.map(d=>'<tr><td>'+openBtn(d,d.name)+'</td><td>'+esc(get(d.clientId)?.data.name||'—')+'</td><td>'+esc(d.startDate||'Por confirmar')+' — '+esc(d.endDate||'Por confirmar')+'</td><td>'+tag(renewalStatus(d))+'</td></tr>').join('')+'</tbody></table></div>':'<p class="sub">Sin licencias vinculadas.</p>')+'</details>';}
function normalizePartnerName(v){return String(v||'').trim().normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();}
function partnerMoney(list,field='amount'){const sums=new Map();for(const d of list)if(value(d[field])&&Number.isFinite(Number(d[field])))sums.set(d.currency||'EUR',(sums.get(d.currency||'EUR')||0)+Number(d[field]));return [...sums].map(([c,n])=>money(n,c)).join(' · ')||'—';}
function partnerTable(data){return '<div class="scroll"><table class="crm-list"><thead><tr><th>Partner</th><th>Proyecto</th><th>País</th><th>Tipo</th><th>Situación comercial</th><th>Contacto principal</th><th>Ventas abiertas</th><th>Ventas ganadas</th><th>Próxima acción</th><th>Fecha</th></tr></thead><tbody>'+data.map(a=>{const deals=partnerDeals(a);return '<tr><td>'+openBtn(a,a.name)+'</td><td>'+esc(a.project)+'</td><td>'+esc(a.country||'—')+'</td><td>'+esc(roleLabel(a))+'</td><td>'+tag(situation(a))+'</td><td>'+esc(readContacts(a)[0]?.name||'—')+'</td><td>'+esc(partnerMoney(deals.filter(d=>active(d))))+'</td><td>'+esc(partnerMoney(deals.filter(d=>d.stage==='Cierre ganado')))+'</td><td>'+esc(a.next||'—')+'</td><td>'+esc(a.nextDate||'—')+'</td></tr>';}).join('')+'</tbody></table></div>';}
function partnerCollaborationList(a){const list=entries('opportunity').map(r=>r.data).filter(d=>isCollaboration(d)&&d.accountId===a.id&&d.project===a.project);return '<details class="partner-linked-fold"><summary>Colaboraciones en seguimiento ('+list.length+')</summary>'+list.map(d=>'<div class="record">'+openBtn(d,d.name)+tag(collaborationStageLabel(d.stage||'Prospección'))+'</div>').join('')+'</details>';}
function partnerAccountSummary(a){if(!isPartnerAccount(a))return '';const deals=partnerDeals(a),won=deals.filter(d=>d.stage==='Cierre ganado'),accounts=partnerLinkedAccounts(a);return (get(a.id)?button('new-collaboration','＋ Oportunidad de colaboración','data-id="'+esc(a.id)+'"'):'<p class="sub">Guarda la cuenta para crear una oportunidad de colaboración.</p>')+partnerCollaborationList(a)+'<h3>Resumen comercial</h3><p class="sub">Ventas y renovaciones al cliente final · monedas separadas · no se suman otra vez al forecast.</p><div class="source-grid"><article><span>Ventas abiertas</span><strong>'+esc(partnerMoney(deals.filter(d=>active(d))))+'</strong></article><article><span>Ventas ganadas</span><strong>'+esc(partnerMoney(won))+'</strong></article><article><span>Comisiones registradas · ganadas</span><strong>'+esc(partnerMoney(won,'partnerCommission'))+'</strong></article><article><span>Ingreso del proyecto registrado · ganadas</span><strong>'+esc(partnerMoney(won,'projectNet'))+'</strong></article></div><details class="partner-linked-fold"><summary>Clientes vinculados ('+accounts.length+')</summary>'+(accounts.length?accounts.map(d=>'<div class="record">'+openBtn(d,d.name)+'<span>'+esc(d.country||'—')+'</span></div>').join(''):'<p class="sub">Sin clientes vinculados.</p>')+'</details><details class="partner-linked-fold"><summary>Oportunidades y renovaciones ('+deals.length+')</summary>'+(deals.length?'<div class="scroll"><table><thead><tr><th>Oportunidad / renovación</th><th>País</th><th>Estado</th><th>Venta sin IVA</th></tr></thead><tbody>'+deals.map(d=>'<tr><td>'+openBtn(d,d.name)+'</td><td>'+esc(d.country||'—')+'</td><td>'+tag(d.stage)+'</td><td>'+esc(value(d.amount)?money(Number(d.amount),d.currency||'EUR'):'—')+'</td></tr>').join('')+'</tbody></table></div>':'<p class="sub">Sin operaciones vinculadas.</p>')+'</details>'+partnerLicenseList(a);}
function syncPartnerAccount(){const f=$('editor');if(!f||editor?.data.kind!=='client')return;const partner=['Partner / distribuidor','Proveedor'].includes(f.elements.accountRole?.value);const section=$('collaboration-fields');if(section){section.hidden=!partner;f.elements.collaborationStatus.required=partner;}
 const status=f.elements.clientStatus;if(status)status.closest('label').hidden=partner;
 const suggestions=f.querySelector('#channel-partners');
 if(suggestions)suggestions.innerHTML=knownPartners(f.elements.project.value).map(n=>'<option value="'+esc(n)+'"></option>').join('');
 if($('potential-area'))$('potential-area').hidden=partner||f.elements.project.value!=='Zentynel';const history=f.querySelector('.account-commercial-history')?.closest('section');if(history)history.hidden=partner;const initial=f.querySelector('.initial-license');if(initial){const skip=partner||f.elements.project.value==='FROAM';initial.hidden=skip;const checkbox=f.elements.createInitialLicense;if(skip&&checkbox){checkbox.checked=false;checkbox.disabled=true;f.querySelectorAll('#initial-license-fields input,#initial-license-fields select').forEach(el=>el.disabled=true);}else if(checkbox)checkbox.disabled=false;}}
function customerData(){
  const kind=clientTab==='licenses'?'license':'client';
  const normalize=s=>String(s??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
  const needle=normalize(customerQuery);
  return entries(kind).map(r=>r.data).filter(d=>
    (clientTab!=='partners'||isPartnerAccount(d))&&(!partnerCountry||clientTab!=='partners'||d.country===partnerCountry)&&(!customerSituation||kind==='license'||situation(d)===customerSituation)&&
    (!customerProject||d.project===customerProject)&&
    (!customerRole||roleValue(d)===customerRole)&&
    (!customerMarket||classification(d).marketSector===customerMarket)&&
    (!customerActivity||classification(d).sector===customerActivity)&&
    (!customerEntity||classification(d).entityType===customerEntity)&&
    (!customerChannel||channelDetails(d).channelType===customerChannel)&&
    (!customerPartner||channelDetails(d).channelPartner===customerPartner)&&
    (kind!=='license'||renewalStateFilter==='all'||renewalStatus(d)===renewalStateFilter)&&
    (!customerQuery||searchMatch(d,needle,()=>normalize([d.name,d.contact,contactSummary(readContacts(d)),d.next,classification(d).marketSector,classification(d).entityType,d.department,publicLocation(d).municipality,publicLocation(d).province,get(d.clientId)?.data.name,channelDetails(d).channelPartner,commercialOwner(d).commercialOwnerName].join(' '))))&&
    (kind!=='license'||licenseFilter==='all'||licenseTiming(d).key===licenseFilter)
  ).sort((a,b)=>kind==='license'?(a.endDate||'z').localeCompare(b.endDate||'z'):a.name.localeCompare(b.name,'es'));
}
function customerResults(){
  const page=listWindow('customer-results',customerData(),[clientTab,customerRole,customerSituation,customerMarket,customerActivity,customerEntity,customerQuery,customerProject,licenseFilter,renewalStateFilter,customerChannel,customerPartner,partnerCountry]);
  const data=page.items;if(clientTab==='partners')return page.nav+partnerTable(data);
  if(!data.length)return blank('No hay registros en esta vista.');
  const licenses=clientTab==='licenses',showProject=!customerProject;
  const date=d=>d?new Intl.DateTimeFormat('es-ES',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Europe/Madrid'}).format(new Date(d+'T12:00Z')):'—';
  const origin=d=>{const channel=channelDetails(d);return channel.channelType==='Venta directa'?'Venta directa':channel.channelPartner||channel.channelType;};
  const columns=licenses?'<th>Cuenta titular</th><th>Departamento</th><th>Origen</th><th>Estado</th><th>Vencimiento</th>':'<th>Tipo</th><th>Situación comercial</th><th>Departamento</th><th>Municipio</th><th>Origen</th><th>Contacto</th><th>Email</th><th>Teléfono</th>';
  const body=data.map(d=>{
    let details;
    if(licenses){
      const status=renewalStatus(d);
      details='<td>'+esc(get(d.clientId)?.data.name||'—')+'</td><td>'+esc(d.department||'—')+'</td><td>'+esc(origin(d))+'</td><td>'+tag(status,status==='Renovado'?'green':status==='Finalizada'?'neutral':'warm')+'</td><td class="nobr">'+esc(date(d.endDate))+'</td>';
    }else{
      const contacts=readContacts(d).slice(0,1),cell=key=>contacts.length?contacts.map(c=>'<div class="contact-line">'+esc(c[key]||'—')+'</div>').join(''):'—';
      details='<td>'+esc(roleLabel(d))+'</td><td>'+tag(situation(d))+'</td><td>'+esc(d.department||'—')+'</td><td>'+esc(publicLocation(d).municipality||'—')+'</td><td>'+esc(origin(d))+'</td><td>'+cell('name')+'</td><td>'+cell('email')+'</td><td>'+cell('phone')+'</td>';
    }
    return '<tr><td>'+openBtn(d,d.name)+'</td>'+(showProject?'<td>'+esc(d.project)+'</td>':'')+details+'<td>'+esc(d.next||'—')+'</td><td class="nobr">'+esc(date(d.nextDate))+'</td></tr>';
  }).join('');
  return page.nav+'<div class="scroll"><table class="crm-list"><thead><tr><th>'+(licenses?'Licencia':'Cuenta')+'</th>'+(showProject?'<th>Proyecto</th>':'')+columns+'<th>Próxima acción</th><th>Fecha</th></tr></thead><tbody>'+body+'</tbody></table></div>';
}

function clients(){
  const advanced=[customerSituation,customerRole,customerMarket,customerActivity,customerEntity,customerChannel,customerPartner,...(clientTab==='partners'?[partnerCountry]:[])].filter(Boolean).length;
  return head('Cuentas y licencias','El tipo indica el papel de la cuenta. La situación comercial indica cómo avanza la relación en el proyecto.',
    '<div class="top-actions">'+button('directory-import','Importar / exportar')+button('new-client','＋ Cuenta')+button('new-partner','＋ Partner')+button('new-license','＋ Licencia','','primary')+'</div>')+
    '<div class="chips">'+[['','Todas las cuentas'],['Cliente final','Clientes finales'],['partners','Partners']].map(([role,label])=>button('account-view',label,'data-key="'+role+'"',(role==='partners'?clientTab==='partners':clientTab==='clients'&&customerRole===role)?'selected':'')).join('')+
    button('client-tab','Licencias','data-key="licenses"',clientTab==='licenses'?'selected':'')+'</div>'+
    '<aside class="crm-context-note"><div><strong>Cuentas gestionadas en proyectos</strong><p class="sub">Aquí están los clientes, partners y licencias que gestionas. Si aún estás negociando representar a una empresa, mantenla en prospección hasta cerrar su contrato.</p></div>'+button('representation-prospects','Ir a Prospectos sin oportunidad')+'</aside>'+
    '<section class="card"><div class="filters"><label class="filter-search">Buscar<input id="customer-query" type="search" value="'+esc(customerQuery)+'" placeholder="Cliente, contacto o acción"></label>'+
    '<label>Proyecto<select id="customer-project">'+opts(projects,customerProject,'Todos')+'</select></label>'+
    button('account-filters','Más filtros'+(advanced?' ('+advanced+')':''),'id="account-filters-toggle" aria-controls="account-filters-extra" aria-expanded="'+accountFiltersOpen+'"')+'</div>'+
    '<div class="filters account-filters-extra" id="account-filters-extra"'+(accountFiltersOpen?'':' hidden')+'>'+
    (clientTab==='partners'?'<label>País<select id="partner-country">'+opts([...new Set(entries('client').map(r=>r.data).filter(isPartnerAccount).map(d=>d.country).filter(Boolean))].sort(),partnerCountry,'Todos')+'</select></label>':'')+
    '<label>Tipo de cuenta<select id="customer-role">'+opts(roleOptions,customerRole,'Todos')+'</select></label>'+
    (clientTab==='licenses'?'':'<label>Situación comercial<select id="partner-state">'+opts([...new Set(entries('client').map(r=>r.data).filter(d=>!customerRole||roleValue(d)===customerRole).map(situation))].sort(),customerSituation,'Todas')+'</select></label>')+
    '<label>Sector público / privado<select id="customer-market">'+opts(marketSectors,customerMarket,'Todos')+'</select></label>'+
    '<label>Sector / actividad<select id="customer-activity">'+opts([...new Set([...activitySectors,...entries('client').map(r=>r.data.sector).filter(Boolean)])],customerActivity,'Todos')+'</select></label>'+
    '<label>Tipo de organismo<select id="customer-entity">'+opts(knownEntityTypes(),customerEntity,'Todos')+'</select></label>'+
    '<label>Canal de origen<select id="customer-channel">'+opts(originOptions,customerChannel,'Todos')+'</select></label>'+
    '<label>Partner de origen<select id="customer-partner">'+opts(knownPartners(),customerPartner,'Todos')+'</select></label></div>'+
    (clientTab==='licenses'?'<div class="filters">'+'<label>Estado<select id="renewal-state-filter">'+opts([['all','Todos'],['Por renovar','Por renovar'],['Renovado','Renovado'],['Finalizada','Finalizada']],renewalStateFilter)+'</select></label><label>Vencimiento<select id="license-filter">'+opts([['all','Todos'],['past','Periodo vencido'],['30','Hasta 30 días'],['60','De 31 a 60 días'],['90','De 61 a 90 días'],['later','Más de 90 días'],['closed','Renovadas / finalizadas'],['unknown','Sin fecha']],licenseFilter)+'</select></label></div>':'')+
    '<div id="customer-results">'+customerResults()+'</div></section>';
}



function renewalStart(d){
  return d.renewalNotice || (d.endDate?addDays(d.endDate,-90):'');
}

function renewalOpportunities(){
  return entries('license').map(row=>row.data).filter(d=>{
    if(['Renovado','Finalizada'].includes(renewalStatus(d))){
      return true;
    }
    return Boolean(d.endDate||d.renewalNotice||d.renewalStage||d.renewalCloseDate);
  }).map(d=>{
    const client=get(d.clientId)?.data;
    const successor=successorLicense(d)?.data;
    const stage=renewalStatus(d)==='Renovado'?'Cierre ganado':renewalStatus(d)==='Finalizada'?'Cierre perdido':d.renewalStage||'Renovación';
    const closed=['Cierre ganado','Cierre perdido'].includes(stage);
    const manualAction=Boolean(d.next);
    const nextDate=d.nextDate||(!d.actionDoneAt?renewalStart(d):'');
    return {
      ...d,
      ...classification(d),
      accountRole:accountRole(d),
      name:'Renovación · '+(client?.name||d.name),
      organisation:client?.name||d.name,
      country:client?.country||d.country||'',
      region:client?.region||d.region||'',
      sector:client?.sector||d.sector||'',
      contact:client?.contact||'',
      ...channelDetails(d),
      ...commercialOwner(d),
      payerType:successor?(successor.payerType||'Por confirmar'):d.payerType,
      payerName:successor?(successor.payerName||''):d.payerName,
      stage,type:'Renovación',
      priority:d.priority||'Por revisar',
      amount:d.renewalAmount??'',probability:d.renewalProbability??'',
      closeDate:d.renewalCloseDate||(!closed&&d.endDate&&d.endDate>=today()?d.endDate:''),
      commercialMonth:(d.renewalCloseDate||d.endDate||'').slice(0,7),
      next:closed?'':manualAction?d.next:d.actionDoneAt?'Programar siguiente seguimiento':'Contactar al cliente para preparar la renovación',
      nextDate:closed?'':nextDate
    };
  });
}

function renewalAlert(d){
  if(licenseTiming(d).key==='closed'||['Cierre ganado','Cierre perdido'].includes(d.renewalStage))return null;
  const reviewDate=d.nextDate||(!d.actionDoneAt?renewalStart(d):'');
  if(reviewDate&&reviewDate<today())return {date:reviewDate,label:'Seguimiento pendiente desde '+short(reviewDate),color:'warm'};
  if(reviewDate&&reviewDate<=week()[1])return {date:reviewDate,label:'Contactar esta semana · '+short(reviewDate),color:'warm'};
  if(d.endDate&&d.endDate<today())return {date:reviewDate||d.endDate,label:'Periodo vencido · confirmar vigencia'+(reviewDate?' · Próximo seguimiento '+short(reviewDate):''),color:'warm'};
  if(reviewDate)return {date:reviewDate,label:'Próximo seguimiento · '+short(reviewDate),color:'neutral'};
  if(d.endDate&&d.endDate<=addDays(today(),90))return {date:d.endDate,label:'Programar seguimiento antes del '+short(d.endDate),color:''};
  return null;
}

function renewalAlertPanel(){
  const endOfWeek=week()[1],limit=addDays(today(),90);
  const alerts=entries('license').map(row=>({data:row.data,alert:renewalAlert(row.data)}))
    .filter(({data,alert})=>alert&&((data.endDate&&data.endDate<=limit)||alert.date<=endOfWeek))
    .sort((a,b)=>{
      const overdueA=Boolean(a.data.endDate&&a.data.endDate<today());
      const overdueB=Boolean(b.data.endDate&&b.data.endDate<today());
      return Number(overdueB)-Number(overdueA)||a.alert.date.localeCompare(b.alert.date);
    });
  const content=alerts.length?'<div class="scroll"><table><thead><tr><th>Cliente / licencia</th><th>Qué revisar</th><th>Vencimiento</th><th></th></tr></thead><tbody>'+
    alerts.map(({data,alert})=>'<tr><td>'+openBtn(data,get(data.clientId)?.data.name||data.name,data.project)+'</td>'+
      '<td>'+tag(alert.label,alert.color)+'</td>'+
      '<td>'+esc(data.endDate?dateLong.format(new Date(data.endDate+'T12:00Z')):'Sin fecha')+'</td><td>'+
      button('open','Abrir licencia','data-id="'+esc(data.id)+'"')+'</td></tr>').join('')+'</tbody></table></div>':
    blank('No hay renovaciones que requieran atención en este periodo.');
  return dashboardSection('renewal-attention','Renovaciones que requieren atención',alerts.length,content,
    'Periodos vencidos por confirmar, vencimientos en los próximos 90 días y seguimientos previstos para esta semana.');
}

function monthLabel(month){
  return new Intl.DateTimeFormat('es-ES',{month:'long',year:'numeric',timeZone:'Europe/Madrid'}).format(new Date(month+'-01T12:00:00Z'));
}



function renewalStatus(d){
  if(d.licenseStatus==='Finalizada'||d.renewalStage==='Cierre perdido')return 'Finalizada';
  if(['Renovado','Renovada'].includes(d.licenseStatus)||d.renewalStage==='Cierre ganado')return 'Renovado';
  return 'Por renovar';
}

function readContacts(d){return directoryOverlay(readStoredContacts(d),d);}
function readStoredContacts(d){
  if(Array.isArray(d.contacts))return d.contacts.map(c=>({...c,name:Object.hasOwn(c,'firstName')?[c.firstName,c.lastName].filter(Boolean).join(' '):c.name||''})).sort((a,b)=>Number(b.isPrimary===true)-Number(a.isPrimary===true));
  const sourceRows=d.raw?.filas;
  if(Array.isArray(sourceRows)){
    const contacts=sourceRows.map(row=>{
      const cells=row.celdas||{};
      return {
        name:[cells['4'],cells['5']].filter(Boolean).join(' '),firstName:String(cells['4']??''),lastName:String(cells['5']??''),
        role:String(cells['6']??''),
        email:String(cells['7']??''),
        phone:String(cells['8']??'')
      };
    }).filter(c=>Object.values(c).some(Boolean));
    if(contacts.length)return contacts;
  }
  if(!d.contact)return [];
  return String(d.contact).split('\n').filter(Boolean).map(line=>{
    const parts=line.split(' · ').map(x=>x.trim()).filter(Boolean);
    const email=parts.find(x=>/^[^\s@]+@[^\s@]+$/.test(x))||'';
    const phone=parts.find(x=>!x.includes('@')&&/^[+()\d .-]+$/.test(x)&&x.replace(/\D/g,'').length>=6)||'';
    const rest=parts.filter(x=>x!==email&&x!==phone);
    return {name:rest[0]||'',role:rest.slice(1).join(' · '),email,phone};
  });
}

function contactSummary(contacts){
  return [...contacts].sort((a,b)=>Number(b.isPrimary===true)-Number(a.isPrimary===true)).map(c=>[c.name,c.role,c.email,c.phone,c.mobile].filter(Boolean).join(' · ')).join('\n');
}

function contactEditorRow(contact,profileOverride){
 const shownProfile=profileOverride&&typeof profileOverride==='object'?profileOverride:contact;
  const controls=[['name','Nombre','text'],['lastName','Apellidos','text'],['role','Cargo','text'],['email','Email','email'],['phone','Teléfono','tel'],['mobile','Móvil','tel'],['department','Departamento','text']]
    .map(([key,label,type])=>'<label>'+label+'<input data-contact="'+key+'" type="'+type+'" value="'+esc((key==='name'?(Object.hasOwn(contact,'firstName')?contact.firstName:contact.name):contact[key])||'')+'"></label>').join('');
  return '<div class="contact-edit-row" data-original-contact="'+esc(JSON.stringify(contact))+'" data-original-profile="'+esc(JSON.stringify(relationshipProfile(shownProfile)))+'"><label class="primary-contact-choice"><input type="radio" name="contactPrimary" data-primary-contact'+(contact.isPrimary?' checked':'')+'> Contacto principal</label>'+(contact.directoryContactId?'<small class="shared-person-note">Contacto vinculado · Los cambios de datos personales y relación general se aplican a sus proyectos. La selección de principal solo afecta a esta ficha.</small>':'')+controls+'<details class="contact-relationship"><summary>Relación comercial general</summary>'+relationshipFields(shownProfile,'contact')+'</details>'+
    button('remove-contact',contact.directoryContactId?'Desvincular de esta ficha':'Quitar contacto','title="No elimina el contacto del directorio"','text-button')+'</div>';
}

function contactsEditor(contacts,data={}){
  return '<fieldset class="contacts-editor wide"><legend>Contactos</legend><div id="contact-editor-list">'+
    (contacts.length?contacts:[{}]).map((c,i)=>contactEditorRow({...c,isPrimary:c.isPrimary===true||(!contacts.some(p=>p.isPrimary===true)&&i===0)},relationshipContactDefaults(c,data))).join('')+'</div>'+
    button('add-contact','＋ Crear contacto')+directoryContactPicker()+'</fieldset>';
}

function exportValue(row,key){
  if(['forecastCategory','renewalForecastCategory'].includes(key))return forecastCategoryLabel(row[key]);
  if(['municipality','province','autonomousCommunity'].includes(key))return publicLocation(row)[key];
  if(['marketSector','entityType'].includes(key))return classification(row)[key];
  if(key==='accountRole')return roleLabel(row);
  if(key==='commercialSituation')return situation(row);
  if(key==='channelType'||key==='channelPartner')return channelDetails(row)[key];
  const fields={_contactName:'name',_contactEmail:'email',_contactPhone:'phone',_contactRole:'role'};
  if(fields[key])return readContacts(row).map(c=>c[fields[key]]||'').join('\n');
  if(key==='clientId')return get(row[key])?.data.name||row[key];
  return row[key];
}



function canonicalPartner(value){
  const name=String(value||'').trim();
  return /^satara(?: seguridad)?$/i.test(name)?'SATARA SEGURIDAD':name;
}

function channelDetails(record){
  const source=record.kind==='license'?get(record.clientId)?.data:record;
  const original=source?.channelType;
  const channelType=['Distribuidor','Colaborador','Partner'].includes(original)?'Partner / distribuidor':original||'Por clasificar';
  return {
    channelType,
    channelPartner:channelType==='Venta directa'?'':canonicalPartner(source?.channelPartner)
  };
}

function channelSummary(record){
  const channel=channelDetails(record);
  return channel.channelType+(channel.channelPartner?' · '+channel.channelPartner:'');
}

function knownPartners(projectName=''){
  const scope=rows.filter(r=>!projectName||r.data.project===projectName);
  return [...new Set(['SATARA SEGURIDAD',...scope.filter(r=>isPartnerAccount(r.data)).map(r=>canonicalPartner(r.data.name)),...scope.filter(r=>['client','opportunity'].includes(r.data.kind)).map(r=>channelDetails(r.data).channelPartner).filter(Boolean)])]
    .sort((a,b)=>a.localeCompare(b,'es'));
}


function commercialOwner(record){
  const hasOwnOwner=Boolean(record.commercialOwnerName||record.commercialOwnerEmail||record.commercialOwnerPhone);
  const source=record.kind==='license'&&!hasOwnOwner?get(record.clientId)?.data:record;
  return {
    commercialOwnerName:source?.commercialOwnerName||'',
    commercialOwnerEmail:source?.commercialOwnerEmail||'',
    commercialOwnerPhone:source?.commercialOwnerPhone||''
  };
}

function ownerMeta(record){
  const owner=commercialOwner(record);
  return owner.commercialOwnerName?'<div class="meta">Responsable · '+esc(owner.commercialOwnerName)+'</div>':'';
}

function payerDisplay(record){
  if(record.payerType==='Cliente')return get(record.clientId)?.data.name||record.organisation||record.name;
  if(record.payerType==='Partner / distribuidor')return channelDetails(record).channelPartner||'Partner por indicar';
  if(record.payerType==='Otra entidad')return record.payerName||'Entidad por indicar';
  return 'Por confirmar';
}

function followupItems(){
  const sales=opportunities();
  const projected=new Set(sales.filter(d=>d.kind==='license').map(d=>d.id));
  return [
    ...sales.filter(active),
    ...entries('client').map(r=>r.data).filter(d=>!['Baja','En pausa'].includes(d.clientStatus)),
    ...entries('license').map(r=>r.data).filter(d=>!projected.has(d.id)&&licenseTiming(d).key!=='closed')
  ].filter(d=>d.next||d.responseStatus==='Pendiente de respuesta');
}

function contactWindowMatches(record,window){
  const date=record.nextDate||'';
  switch(window){
    case 'overdue':return Boolean(date&&date<today());
    case 'today':return date===today();
    case 'future':return Boolean(date&&date>week()[1]);
    case 'undated':return !date;
    case 'all':return true;
    default:return Boolean(date&&date<=week()[1]);
  }
}

function todayContactsPanel(){
  const items=followupItems().sort((a,b)=>(a.nextDate||'9999').localeCompare(b.nextDate||'9999')||
    priorities.indexOf(a.priority||'Por revisar')-priorities.indexOf(b.priority||'Por revisar'));
  const data=items.filter(d=>contactWindowMatches(d,weeklyContactWindow));
  const mobileChips='<div class="crm-mobile-agenda-filters" role="group" aria-label="Filtros rápidos de agenda">'+[['today','Hoy'],['overdue','Vencidos'],['week','Semana']].map(([key,label])=>button('mobile-agenda',label+' · '+items.filter(d=>contactWindowMatches(d,key)).length,'data-key="'+key+'" aria-pressed="'+String(weeklyContactWindow===key)+'"')).join('')+'</div>';
  const windows=[
    ['week','Esta semana y vencidos'],
    ['overdue','Solo vencidos'],
    ['today','Solo hoy'],
    ['future','Semanas siguientes'],
    ['undated','Sin fecha'],
    ['all','Todos los seguimientos']
  ];
  const choices=windows.map(([key,label])=>[key,label+' ('+items.filter(d=>contactWindowMatches(d,key)).length+')']);
  const controls='<div class="weekly-controls"><label for="weekly-contact-window">Mostrar</label>'+
    '<select id="weekly-contact-window">'+opts(choices,weeklyContactWindow)+'</select></div>';
  const body=data.map(d=>{
    const client=d.kind==='license'?get(d.clientId)?.data:d;
    const person=readContacts(client||{}).find(c=>c.name||c.email||c.phone);
    const reason=d.responseStatus==='Pendiente de respuesta'?'Respuesta pendiente':d.kind==='license'?'Renovación':'Seguimiento';
    const timing=prospectTiming(d.nextDate), owner=commercialOwner(d).commercialOwnerName;
    return '<li class="home-task"><div class="home-task-heading"><span class="prospect-timing-badge prospect-timing-'+timing+'">'+prospectTimingLabels[timing]+'</span>'+
      '<span class="home-task-project">'+esc(d.project||'Sin proyecto')+'</span></div>'+
      '<div class="home-task-detail">'+openBtn(d,d.name)+(person?'<p class="sub">'+esc([person.name,person.email,person.phone].filter(Boolean).join(' · '))+'</p>':'')+
      '<p><strong>'+esc(d.next||'Solicitar respuesta')+'</strong></p><p class="sub">'+esc([reason,d.nextDate?dateLong.format(new Date(d.nextDate+'T12:00Z')):'Sin fecha',owner||'Por asignar'].filter(Boolean).join(' · '))+'</p></div>'+
      '<div class="home-task-actions">'+button('quick-open','Registrar seguimiento','data-id="'+esc(d.id)+'" aria-label="'+esc('Registrar seguimiento de '+d.name)+'"','primary')+
      button('activity','<span class="crm-desktop-label">Actualizar ficha</span><span class="crm-mobile-label">Registrar llamada</span><span class="crm-visually-hidden"> de '+esc(d.name)+'</span>','data-id="'+esc(d.id)+'"')+'</div></li>';
  }).join('');
  return '<section class="card home-agenda" aria-labelledby="home-agenda-title"><div class="home-agenda-head"><div><h2 id="home-agenda-title">Acciones y fechas</h2><p class="sub">A quién contactar y qué hacer después.</p></div>'+controls+'</div>'+mobileChips+
    (data.length?'<ul class="home-task-list">'+body+'</ul>':blank('No hay seguimientos en este periodo.'))+'</section>';
}

function forecastReadiness(data){
  const pending=data.filter(d=>active(d)||d.stage==='Cierre ganado').map(d=>{
    const missing=[];
    if(!validForecastAmount(d))missing.push('importe');
    if(forecastCategoryFor(d)==='Por clasificar')missing.push('previsión por clasificar');
    if(!d.closeDate)missing.push('fecha de cierre');
    if(d.stage!=='Cierre ganado'&&!['Enviado','Aceptado'].includes(d.quoteStatus))missing.push(d.quoteStatus==='Rechazado'?'presupuesto rechazado':'confirmar o enviar presupuesto');
    if(d.stage!=='Cierre ganado'&&['Enviado','Aceptado'].includes(d.quoteStatus)&&!d.quoteDate)missing.push('fecha de envío');
    if(d.kind==='license'&&(!d.payerType||d.payerType==='Por confirmar'))missing.push('quién paga');
    return {data:d,missing};
  }).filter(x=>x.missing.length);
  return '<section class="card license-summary">'+cardHead('Datos pendientes para completar el forecast',pending.length+' operaciones para revisar.')+
    (pending.length?pending.map(({data,missing})=>'<div class="record">'+openBtn(data,data.name,missing.join(' · '))+'</div>').join(''):blank('Las operaciones tienen los datos necesarios para la previsión.'))+'</section>';
}

function successorLicense(record){
  return entries('license').find(r=>r.data.previousLicenseId===record.id||r.record_id===record.nextLicenseId);
}

function licensePeriodButton(record){
  const next=successorLicense(record);
  return next?button('open','Ver periodo siguiente','data-id="'+esc(next.record_id)+'"'):
    button('renew-license','Renovar y crear periodo','data-id="'+esc(record.id)+'"');
}

function activityTimeline(record){
  if(!['client','license','opportunity'].includes(record.kind))return '';
  const linked=new Set([record.id]);
  if(record.kind==='client'){entries('license').filter(r=>r.data.clientId===record.id).forEach(r=>linked.add(r.record_id));entries('opportunity').filter(r=>r.data.accountId===record.id).forEach(r=>linked.add(r.record_id));}
  const activities=entries('activity').filter(r=>linked.has(r.data.parentId))
    .sort((a,b)=>String(b.data.date||b.timestamp).localeCompare(String(a.data.date||a.timestamp))||String(b.timestamp).localeCompare(String(a.timestamp)));
  return '<section class="activity-timeline"><h3>Actividad</h3>'+
    (activities.length?activities.map(row=>'<article class="version"><strong>'+esc(row.data.type)+' · '+esc(short(row.data.date))+'</strong>'+
      '<div class="meta">'+esc(get(row.data.parentId)?.data.name||'Ficha asociada')+'</div>'+
      '<p class="activity-detail">'+esc(row.data.description)+'</p>'+
      (row.data.responseStatus?tag(row.data.responseStatus,'neutral'):'')+'</article>').join(''):blank('Todavía no hay actividad registrada.'))+'</section>';
}

function showOperation(title,body){
  editor=null;
  $('modal-content').innerHTML='<header class="dialog-head"><h2>'+esc(title)+'</h2>'+
    button('close','✕','aria-label="Cerrar"')+'</header><div class="dialog-body">'+body+'</div>';
  if(!$('modal').open)$('modal').showModal();
}

function showActivity(row){
  operation={mode:'activity',row,requestId:crypto.randomUUID()};
  const d=row.data;
  const inputs=[
    ['type','Actividad',['Llamada','Email','Reunión','Demo','Nota'],true],
    ['date','Fecha','date',true],
    ['description','Qué ha ocurrido','textarea',true],
    ['responseStatus','Resultado',['Pendiente de respuesta','Respondido','No requiere respuesta']],
    ['next','Próximo paso','textarea'],
    ['nextDate','Fecha del siguiente seguimiento','date']
  ];
  showOperation('Actualizar seguimiento · '+d.name,'<form id="activity-form"><div class="fields">'+
    inputs.map(field=>formField(field,{type:'Llamada',date:today(),next:d.next||'',nextDate:d.nextDate||'',responseStatus:d.responseStatus||''})).join('')+
    '</div><p id="operation-error" class="error" role="alert"></p><div class="dialog-foot">'+
    '<button type="submit" class="primary">Guardar actualización</button></div></form>');
}

function showRenewal(row){
  const next=successorLicense(row.data);
  if(next){showEditor(next);return;}
  operation={mode:'renewal',row,requestId:crypto.randomUUID()};
  const d=row.data;
  const inputs=[
    ['startDate','Inicio del nuevo periodo','date',true],
    ['endDate','Vencimiento del nuevo periodo','date',true],
    ['amount','Importe acordado sin IVA','amount',true],
    ['currency','Moneda',['EUR','USD','GBP','MXN','CLP','BRL','COP','PEN'],true],
    ['closeDate','Fecha de cierre de la renovación','date',true],
    ['payerType','Quién paga',['Por confirmar','Cliente','Partner / distribuidor','Otra entidad'],true],
    ['payerName','Nombre del pagador (si es otra entidad)'],
    ['users','Usuarios contratados'],
    ['department','Departamento / colectivo del nuevo periodo','department'],
    ['renewalTerms','Condiciones del nuevo periodo','textarea'],
    ['notes','Notas del nuevo periodo','textarea']
  ];
  showOperation('Renovar licencia','<p>'+esc(get(d.clientId)?.data.name||d.name)+'</p>'+
    '<p class="sub">Confirma las fechas y el importe del nuevo periodo. El anterior quedará renovado y conservará su histórico. El aviso del siguiente periodo se programará 90 días antes de vencer.</p>'+
    '<form id="renewal-form"><div class="fields">'+inputs.map(field=>formField(field,{
      amount:d.renewalAmount||'',currency:d.currency||'EUR',closeDate:today(),
      department:d.department||'',payerType:d.payerType||'Por confirmar',payerName:d.payerName||'',users:d.users||'',renewalTerms:d.renewalTerms||''
    })).join('')+'</div><p id="operation-error" class="error" role="alert"></p>'+
    '<div class="dialog-foot"><button type="submit" class="primary">Confirmar renovación y crear periodo</button></div></form>');
}

async function operationRpc(name,payload){
  try{
    return await crmConnection.request('rpc/'+name,{method:'POST',body:JSON.stringify(payload)});
  }catch(error){
    if(['PGRST202','PGRST203'].includes(error.code))throw Error('Ejecuta primero la consulta 06 en Supabase y vuelve a intentarlo.');
    throw error;
  }
}

function renewalPayload(old,form,id){
  const startDate=String(form.get('startDate')||'');
  const endDate=String(form.get('endDate')||'');
  const amount=String(form.get('amount')||'').trim();
  if(!startDate||!endDate||endDate<startDate)throw Error('Revisa las fechas del nuevo periodo.');
  if(old.endDate&&startDate<old.endDate)throw Error('El nuevo periodo debe comenzar al terminar el anterior.');
  if(!amount||!Number.isFinite(Number(amount))||Number(amount)<0)throw Error('Indica el importe acordado.');
  const payerType=String(form.get('payerType')||'Por confirmar');
  const payerName=payerType==='Otra entidad'?String(form.get('payerName')||'').trim():'';
  if(payerType==='Otra entidad'&&!payerName)throw Error('Indica el nombre de la entidad que paga.');
  return {
    name:(get(old.clientId)?.data.name||old.name)+' · '+startDate+' — '+endDate,
    id,project:old.project,kind:'license',clientId:old.clientId,startDate,endDate,amount,department:String(form.get('department')??old.department??'').trim(),
    currency:String(form.get('currency')||old.currency||'EUR'),payerType,payerName,
    users:String(form.get('users')||'').trim(),
    renewalTerms:String(form.get('renewalTerms')||'').trim(),
    notes:String(form.get('notes')||'').trim(),
    commercialOwnerName:old.commercialOwnerName||'',
    commercialOwnerFirstName:Object.hasOwn(old,'commercialOwnerFirstName')?old.commercialOwnerFirstName:old.commercialOwnerName||'',
    commercialOwnerLastName:old.commercialOwnerLastName||'',
    commercialOwnerRole:old.commercialOwnerRole||'',
    commercialOwnerEmail:old.commercialOwnerEmail||'',
    commercialOwnerPhone:old.commercialOwnerPhone||''
  };
}

document.addEventListener('submit',async event=>{
  const form=event.target;
  if(!['activity-form','renewal-form'].includes(form.id))return;
  event.preventDefault();
  const current=operation;
  if(!current)return;
  const submit=form.querySelector('[type=submit]');
  submit.disabled=true;
  const errorNode=$('operation-error');
  errorNode.textContent='';
  try{
    const values=new FormData(form);
    let result;
    if(form.id==='activity-form'){
      const activity={type:String(values.get('type')||''),date:String(values.get('date')||''),description:String(values.get('description')||'').trim(),responseStatus:String(values.get('responseStatus')||'')};
      if(!activity.description)throw Error('Escribe qué ha ocurrido.');
      result=await operationRpc('crm_log_activity',{
        p_parent_id:current.row.record_id,p_expected_version:current.row.version,p_activity_id:current.requestId,
        p_activity:activity,p_next:String(values.get('next')||'').trim(),
        p_next_date:String(values.get('nextDate')||'')||null,p_response_status:activity.responseStatus
      });
    }else{
      const data=renewalPayload(current.row.data,values,current.requestId);
      result=await operationRpc('crm_renew_license',{
        p_license_id:current.row.record_id,p_expected_version:current.row.version,
        p_new_id:current.requestId,p_new_data:data,p_close_date:String(values.get('closeDate')||'')
      });
    }
    $('modal').close();
    await load();
    const target=get(result?.new_id||current.row.record_id);
    if(target)showEditor(target);
    toast(form.id==='activity-form'?'Actividad y seguimiento guardados':'Renovación guardada y nuevo periodo creado');
  }catch(error){
    errorNode.textContent=error.message;
    submit.disabled=false;
  }
});


function quoteMeta(record){
  return '<div class="meta">'+esc(record.quoteStatus||'Presupuesto por confirmar')+
    (record.quoteDate?' · '+esc(short(record.quoteDate)):'')+'</div>';
}


document.addEventListener('toggle',event=>{
  const section=event.target;
  if(!section.matches?.('details[data-dashboard-section]')||!section.isConnected)return;
  const key=section.dataset.dashboardSection;
  if(section.open)expandedDashboardSections.add(key);
  else expandedDashboardSections.delete(key);
},true);


$('modal').addEventListener('cancel',event=>{if((editor?.creationPayload||editor?.salePayload)&&$('editor')&&!editor.creationComplete){event.preventDefault();if(!editor.saving&&confirm('Comprueba la cuenta y sus licencias antes de crearla otra vez. ¿Cerrar?'))$('modal').close();}});


// One commercial operation per source record/period; payments use their own date.
let salesPeriod=quarterFor(today()),salesProject='',salesCurrency='EUR',salesView='all';
const salesViews=[['all','Todas'],['pending','Pendientes de cobro'],['paid','Cobradas'],['unconfirmed','Cobro por confirmar']];
function salesViewMatches(d,key){
 if(key==='all')return true;
 if(d.status!=='Confirmado')return false;
 if(key==='paid')return d.payment==='Pagado'&&(salesPeriod==='all'||inSalesPeriod(d.paidDate));
 if(salesPeriod!=='all'&&!inSalesPeriod(d.date))return false;
 return key==='pending'?d.payment==='Pendiente de pago':d.payment!=='Pendiente de pago'&&d.payment!=='Pagado';
}
function commercialLedger(){
  const list=[];
  for(const {data:d} of rows){
    if(!visibleProject(d.project)||isCollaboration(d))continue;
    if(d.kind==='opportunity')list.push({id:d.id,account:d.accountId||'',project:d.project,name:d.name,department:d.department||'',amount:d.amount,currency:d.currency||'EUR',status:d.stage==='Cierre ganado'?'Confirmado':['Cierre perdido','En pausa'].includes(d.stage)||d.quoteStatus==='Rechazado'?'Excluido':d.amountOrigin?.startsWith('Estimado')?'Estimado':'Presupuestado',date:d.closeDate||'',payment:d.paymentStatus||'Por confirmar',paidDate:d.paymentDate||'',invoice:d.invoiceReference||'',payer:d.payer||''});
    if(d.kind==='license'){
      // A period produced by renewal is already represented by the previous record's renewal.
      if(!d.previousLicenseId&&!d.sourceOpportunityId)list.push({id:d.id,account:d.clientId,project:d.project,name:d.name+' · Periodo contratado',department:d.department||'',amount:d.amount,currency:d.currency||'EUR',status:d.saleDate?'Confirmado':'Por confirmar',date:d.saleDate||'',payment:d.paymentStatus||'Por confirmar',paidDate:d.paymentDate||'',invoice:d.invoiceReference||'',payer:d.payer||''});
      if(value(d.renewalAmount)||d.renewalCloseDate||d.quoteReference)list.push({id:d.id,account:d.clientId,project:d.project,name:d.name+' · Renovación',department:d.department||'',amount:d.renewalAmount,currency:d.currency||'EUR',status:renewalStatus(d)==='Renovado'?'Confirmado':renewalStatus(d)==='Finalizada'||d.quoteStatus==='Rechazado'?'Excluido':'Presupuestado',date:d.renewalCloseDate||'',payment:d.renewalPaymentStatus||'Por confirmar',paidDate:d.renewalPaymentDate||'',invoice:d.renewalInvoiceReference||'',payer:d.renewalPayer||''});
    }
  }
  return list;
}
function inSalesPeriod(date,period=salesPeriod){return Boolean(date)&&(period==='all'||(period.includes('-T')?quarterFor(date)===period:date.slice(0,4)===period));}
function salesTotals(list,period=salesPeriod){
 const total={quoted:0,won:0,pending:0,paid:0,unconfirmed:0};
 for(const d of list){
  if(!value(d.amount)||!Number.isFinite(Number(d.amount))||Number(d.amount)<0)continue;
  const n=Number(d.amount);
  if(inSalesPeriod(d.date,period)){
   if(d.status==='Presupuestado')total.quoted+=n;
   if(d.status==='Confirmado'){total.won+=n;if(d.payment==='Pendiente de pago')total.pending+=n;else if(d.payment!=='Pagado')total.unconfirmed+=n;}
  }
  if(d.status==='Confirmado'&&d.payment==='Pagado'&&inSalesPeriod(d.paidDate,period))total.paid+=n;
 }
 return total;
}
function purchaseTable(list){
 return list.length?'<div class="scroll"><table><thead><tr><th>Compra / concepto</th><th>Cuenta</th><th>Departamento</th><th>Venta / cierre previsto</th><th>Importe sin IVA</th><th>Estado comercial</th><th>Cobro</th><th>Fecha de cobro</th><th>Factura / pagador</th></tr></thead><tbody>'+list.slice().sort((a,b)=>(b.date||'').localeCompare(a.date||'')).map(d=>'<tr><td>'+openBtn({id:d.id},d.name)+'</td><td>'+esc(get(d.account)?.data.name||'Sin vincular')+'</td><td>'+esc(d.department||'—')+'</td><td>'+esc(d.date||'Por confirmar')+'</td><td>'+esc(value(d.amount)?money(Number(d.amount),d.currency):'Por confirmar')+'</td><td>'+tag(d.status)+'</td><td>'+esc(d.status==='Confirmado'?d.payment:'—')+'</td><td>'+esc(d.status==='Confirmado'&&d.payment==='Pagado'?d.paidDate||'Por confirmar':'—')+'</td><td>'+esc([d.invoice,d.payer].filter(Boolean).join(' · ')||'—')+'</td></tr>').join('')+'</tbody></table></div>':blank('Todavía no hay operaciones en esta selección.');
}
function accountPeriodDate(v){return v&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v.slice(8,10)+'/'+v.slice(5,7)+'/'+v.slice(0,4):'Por confirmar';}
function accountPeriodNumbers(licenses){
 const groups=new Map(),numbers=new Map();
 for(const d of licenses){const key=d.project+'|'+String(d.department||'').trim().toLocaleLowerCase('es');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(d);}
 for(const group of groups.values())group.sort((a,b)=>(a.startDate||a.endDate||'9999-99-99').localeCompare(b.startDate||b.endDate||'9999-99-99')||a.id.localeCompare(b.id)).forEach((d,i)=>numbers.set(d.id,i+1));
 return numbers;
}
function accountProductLabel(d,account){
 if(d.kind==='opportunity'){
  const type=d.offering||{Ampliación:'Ampliación de usuarios',Renovación:'Renovación de licencia',Piloto:'Piloto'}[d.type];
  return type?type+(d.name&&d.name!==type&&d.name!==d.type&&!d.name.includes(account.name)?' · '+d.name:''):d.name;
 }
 if(d.previousLicenseId)return 'Renovación de licencia';
 if(['Licencia','Licencia inicial','Renovación de licencia','Licencia piloto'].includes(d.licenseProduct))return d.licenseProduct;
 const source=get(d.sourceOpportunityId)?.data;
 if(account.initialLicenseId===d.id||source?.offering==='Licencia inicial')return 'Licencia inicial';
 if(source?.offering==='Piloto')return 'Licencia piloto';
 return 'Licencia';
}
function accountCommercialTable(account){
 const licenses=entries('license').map(r=>r.data).filter(d=>d.clientId===account.id);
 const periodNumbers=accountPeriodNumbers(licenses);
 const representedSales=new Set(licenses.map(d=>d.sourceOpportunityId).filter(Boolean));
 const items=[...licenses.map(d=>({d,date:d.startDate||d.endDate||''})),...entries('opportunity').map(r=>r.data).filter(d=>d.accountId===account.id&&!representedSales.has(d.id)).map(d=>({d,date:d.closeDate||''}))].sort((a,b)=>b.date.localeCompare(a.date)||a.d.name.localeCompare(b.d.name,'es'));
 if(!items.length)return blank('Sin licencias ni operaciones.');
 return '<div class="scroll"><table class="account-period-table"><thead><tr><th>Producto / operación</th><th>Departamento</th><th>Periodo</th><th>Fechas / cierre</th><th>Importe sin IVA</th><th>Renovación / estado</th><th>Cobro</th></tr></thead><tbody>'+items.map(({d})=>{
  if(d.kind==='opportunity')return '<tr data-commercial-id="'+esc(d.id)+'"><td>'+openBtn(d,accountProductLabel(d,account))+'</td><td>'+esc(d.department||'—')+'</td><td>—</td><td>'+esc(accountPeriodDate(d.closeDate))+'</td><td>'+esc(value(d.amount)?money(Number(d.amount),d.currency):'Sin importe')+'</td><td>'+tag(d.stage||'Prospección')+'</td><td>'+esc(d.stage==='Cierre ganado'?d.paymentStatus||'Por confirmar':'—')+'</td></tr>';
  const renewal=renewalStatus(d),source=d.previousLicenseId?get(d.previousLicenseId)?.data:get(d.sourceOpportunityId)?.data;
  const payment=source?(d.previousLicenseId?source.renewalPaymentStatus:source.paymentStatus):d.paymentStatus;
  const timing=d.licenseStatus==='Finalizada'?'Finalizada':d.endDate&&d.endDate<today()?'Vencida':d.startDate&&d.startDate>today()?'Próximo periodo':d.startDate&&d.endDate?'En vigor':'Fechas por revisar';
  const pending=renewal==='Por renovar';
  const phase=timing==='Finalizada'?'Anterior':timing==='En vigor'?'Actual':timing==='Próximo periodo'?'Próximo':timing==='Vencida'?'Vencido':'Datos pendientes';
  const renewalLabel=pending?(timing==='Vencida'?'Renovación pendiente':'Próxima renovación pendiente'):renewal==='Finalizada'?'Cerrado':renewal;
  return '<tr data-commercial-id="'+esc(d.id)+'"><td>'+openBtn(d,accountProductLabel(d,account))+'<small class="amount-origin">'+esc(phase)+'</small></td><td>'+esc(d.department||'—')+'</td><td class="period-number">'+esc(periodNumbers.get(d.id))+'</td><td class="license-period-dates">'+esc(accountPeriodDate(d.startDate))+' — '+esc(accountPeriodDate(d.endDate))+'</td><td>'+esc(value(d.amount)?money(Number(d.amount),d.currency):'Sin importe')+'</td><td>'+tag(renewalLabel,pending?'warm':'neutral')+(pending&&value(d.renewalAmount)?'<small class="amount-origin">'+esc(money(Number(d.renewalAmount),d.currency))+'</small>':'')+(pending&&d.renewalCloseDate?'<small class="amount-origin">Cierre: '+esc(accountPeriodDate(d.renewalCloseDate))+'</small>':'')+'</td><td>'+esc(payment||'Por confirmar')+'</td></tr>';
 }).join('')+'</tbody></table></div>';
}
function accountPurchases(d,compact=false){
 return '<section class="editor-section account-purchases">'+(compact?'':'<h3>Historial comercial</h3>')+button('new-account-license','＋ Nueva licencia','data-id="'+esc(d.id)+'"')+' '+button('add-purchase','＋ Añadir compra','data-id="'+esc(d.id)+'"')+' '+button('new-account-opportunity','＋ Nueva oportunidad','data-id="'+esc(d.id)+'"')+' '+button('expansion','＋ Ampliación','data-id="'+esc(d.id)+'"')+accountCommercialTable(d)+'</section>';
}
function sales(){
 const all=commercialLedger(),years=[...new Set([today().slice(0,4),...all.flatMap(d=>[d.date,d.paidDate]).filter(Boolean).map(d=>d.slice(0,4))])].sort().reverse();
 const periods=[['all','Todo el histórico'],...years.flatMap(y=>[[y,'Año '+y],...[1,2,3,4].map(q=>[y+'-T'+q,'T'+q+' '+y])])];
 const currencies=[...new Set(['EUR',...all.map(d=>d.currency)])];
 const data=all.filter(d=>(!salesProject||d.project===salesProject)&&d.currency===salesCurrency),t=salesTotals(data);
 const selected=data.filter(d=>salesPeriod==='all'||inSalesPeriod(d.date)||d.status==='Confirmado'&&d.payment==='Pagado'&&inSalesPeriod(d.paidDate));
 const unknown=data.filter(d=>!d.date||!value(d.amount)||d.status==='Confirmado'&&d.payment==='Pagado'&&!d.paidDate);
 return head('Ventas y cobros','Presupuestos, ventas confirmadas y cobros. Cada operación conserva sus versiones.')+
 '<section class="card"><div class="filters"><label>Periodo<select id="sales-period">'+opts(periods,salesPeriod)+'</select></label><label>Proyecto<select id="sales-project">'+opts(projects,salesProject,'Todos')+'</select></label><label>Moneda<select id="sales-currency">'+opts(currencies,salesCurrency)+'</select></label></div></section>'+
 '<div class="grid metrics">'+metric('Presupuestado abierto',money(t.quoted,salesCurrency),'Sin ponderar · fecha de cierre prevista')+metric('Ventas confirmadas',money(t.won,salesCurrency),'Fecha de venta · sin IVA')+metric('Pendiente de cobro',money(t.pending,salesCurrency),'Ventas del periodo · pendiente confirmado')+metric('Cobrado',money(t.paid,salesCurrency),'Fecha de cobro · sin IVA')+'</div>'+
 '<p class="sub">Cobro por confirmar en ventas del periodo: '+esc(money(t.unconfirmed,salesCurrency))+'. Los contadores no se suman entre sí. Las monedas no se convierten. Pendiente de cobro refleja el estado actual de las ventas del periodo.</p>'+
 '<section class="card sales-history" aria-labelledby="sales-history-title"><h2 id="sales-history-title">Historial del periodo</h2><p class="sub">Filtra el historial sin cambiar los importes del resumen.</p>'+
 '<div class="chips" role="group" aria-label="Filtrar por cobro">'+salesViews.map(([key,label])=>button('sales-view',label+' ('+selected.filter(d=>salesViewMatches(d,key)).length+')','data-key="'+key+'" aria-pressed="'+(salesView===key)+'"',salesView===key?'selected':'')).join('')+'</div>'+
 purchaseTable(selected.filter(d=>salesViewMatches(d,salesView)))+'</section>'+
 '<details class="card"><summary>Datos pendientes de completar · '+unknown.length+'</summary><p class="sub">Sin importe o fecha no se incluye la cifra en los totales del periodo. No se presupone que una licencia esté cobrada.</p>'+purchaseTable(unknown)+'</details>';
}


function normalizeMunicipality(s){return String(s??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();}
function municipalityByCode(code){return (window.crmMunicipalities?.municipalities||[]).find(m=>m[0]===code);}
function municipalityLabel(m){return m[1]+' — '+m[2];}
function municipalityMatch(input){
 const list=window.crmMunicipalities?.municipalities||[],n=normalizeMunicipality(input);
 const exact=list.find(m=>municipalityLabel(m)===input||m[0]===input);if(exact)return exact;
 const matches=list.filter(m=>normalizeMunicipality(m[1])===n);return matches.length===1?matches[0]:null;
}
function municipalAccountName(m){return 'Ayuntamiento de '+m[1];}
function publicLocation(d){const a=get(d.kind==='license'?d.clientId:d.accountId)?.data||d;return Object.fromEntries(['municipalityCode','municipality','province','autonomousCommunity'].map(k=>[k,d[k]||a[k]||'']));}
function municipalityEditor(d){
 const m=municipalityByCode(d.municipalityCode),na=d.municipalityNotApplicable===true;
 return '<div class="wide" id="municipality-selector"><label class="initial-license-check"><input type="checkbox" name="municipalityNotApplicable" id="municipality-not-applicable"'+(na?' checked':'')+'> No corresponde · no es una cuenta municipal</label><div id="municipality-search-area"'+(na?' hidden':'')+'><label>Buscar municipio<input id="municipality-search" name="municipalitySearch" list="municipality-options" value="'+esc(m?municipalityLabel(m):'')+'" placeholder="Escribe, por ejemplo, Jumi" autocomplete="off"><datalist id="municipality-options"></datalist></label><p class="sub" id="municipality-location">'+esc(m?m.slice(1).join(' · '):'Selecciona un resultado para completar la ubicación.')+'</p></div><input type="hidden" name="municipalityCode" value="'+esc(d.municipalityCode||'')+'"><div id="municipality-notice" role="status"></div>'+'</div>';
}

function municipalitySuggestions(input){
 const n=normalizeMunicipality(input),list=window.crmMunicipalities?.municipalities||[];
 const matched=n.length>=2?list.filter(m=>normalizeMunicipality(municipalityLabel(m)).includes(n)).slice(0,40):[];
 if($('municipality-options'))$('municipality-options').innerHTML=matched.map(m=>'<option value="'+esc(municipalityLabel(m))+'"></option>').join('');
}
function syncMunicipalityVisibility(){
 const f=$('editor'),el=$('municipality-selector'),top=$('identity-fields')||$('required-fields');if(!f||!el||!top)return;
 if(f.elements.opportunityPurpose?.value==='collaboration'){el.hidden=true;f.elements.municipalitySearch.required=false;return;}
 const eligible=f.elements.country?.value==='España';
 if(!el._homeSection)el._homeSection=el.closest('details');
 if(el._homeSection)el._homeSection.hidden=true;
 // Geography and organisation are visible at the start as soon as Spain is chosen.
 for(const key of ['marketSector','entityType']){const input=f.elements[key];if(!input)continue;const label=input.closest('label');if(!label)continue;
  let marker=f.querySelector('[data-location-home="'+key+'"]');if(!marker){marker=document.createElement('span');marker.dataset.locationHome=key;marker.hidden=true;label.before(marker);}
  if(eligible)top.append(label);else marker.after(label);
 }
 top.append(el);el.hidden=!eligible;
 f.elements.municipalitySearch.required=eligible&&!f.elements.municipalityNotApplicable.checked;
 if(eligible)municipalitySuggestions(f.elements.municipalitySearch.value);
 updateMunicipalAccountName();
}

function selectMunicipality(input){
 const f=$('editor'),m=municipalityMatch(input);if(!f||!m)return;
 f.elements.municipalityCode.value=m[0];f.elements.municipalitySearch.value=municipalityLabel(m);
 for(const [k,v] of [['municipality',m[1]],['province',m[2]],['autonomousCommunity',m[3]],['territory',m[3]],['region','España']])if(f.elements[k])f.elements[k].value=v;
 updateMunicipalAccountName();
 if($('municipality-location'))$('municipality-location').textContent=m.slice(1).join(' · ');
 const duplicate=entries('client').find(r=>r.data.id!==editor.data.id&&r.data.project===f.elements.project.value&&r.data.entityType==='Ayuntamiento'&&r.data.municipalityCode===m[0]);
 $('municipality-notice').innerHTML=duplicate?'<p>Ya existe una cuenta para este Ayuntamiento. Añade la ampliación en ella.</p>'+button('open','Abrir cuenta existente','data-id="'+esc(duplicate.data.id)+'"'):editor.row?'<p class="sub">El nombre actual se conserva. Puedes cambiarlo expresamente con el botón siguiente.</p>':'';
}
function showExpansion(row,expansion=true){
 showEditor(null,'opportunity');const a=row.data;
 editor.data={...editor.data,project:a.project,accountId:a.id,name:'Ampliación · '+a.name,contacts:initialDealPeople(a),municipalityNotApplicable:a.municipalityNotApplicable===true,type:expansion?'Ampliación':'Por cualificar',stage:'Prospección',department:'Todo el Ayuntamiento',marketSector:classification(a).marketSector,entityType:classification(a).entityType,sector:classification(a).sector,country:a.country||'',...publicLocation(a),...channelDetails(a)};
 $('editor').innerHTML=editorFields(editor.data)+saleCloseFields(editor.data)+'<p class="sub">Se vincula a la misma cuenta. La licencia y compras anteriores conservan su alcance. Al ganar la ampliación, actualiza la licencia con motivo de cambio o añade una licencia adicional según el contrato.</p><p id="form-error" class="error" role="alert"></p><div class="dialog-foot"><button type="submit" class="primary">Guardar ampliación</button></div>';
 document.querySelector('.dialog-head h2').textContent='Ampliación · '+a.name;syncMunicipalityVisibility();syncPotential();suggestOperationUsers();syncOperationValue();syncSaleClose();syncGrowth();
}

function updateMunicipalAccountName(force=false){
 const f=$('editor');if(!f||!['client','opportunity'].includes(editor?.data.kind))return;
 const official=entityTypes.find(v=>normalizeMunicipality(v)===normalizeMunicipality(f.elements.entityType?.value));if(official)f.elements.entityType.value=official;
 const m=municipalityByCode(f.elements.municipalityCode?.value),eligible=normalizeMunicipality(f.elements.entityType?.value)==='ayuntamiento'&&f.elements.country?.value==='España'&&!f.elements.municipalityNotApplicable?.checked;
 const suggestion=eligible&&m?municipalAccountName(m):'';
 if(suggestion&&(force||!editor.row&&(!f.elements.name.value||f.elements.name.value===editor.autoMunicipalName))){f.elements.name.value=suggestion;editor.autoMunicipalName=suggestion;}
 else if(!suggestion&&!editor.row&&editor.autoMunicipalName&&f.elements.name.value===editor.autoMunicipalName){f.elements.name.value='';editor.autoMunicipalName='';}
 const box=$('municipality-name-suggestion');if(box){const hint=suggestion?'Nombre sugerido: '+suggestion:f.elements.country?.value!=='España'?'Nombre automático: España + Ayuntamiento + municipio.':normalizeMunicipality(f.elements.entityType?.value)!=='ayuntamiento'?'Elige Ayuntamiento para sugerir el nombre.':f.elements.municipalityNotApplicable?.checked?'Sin municipio: escribe el nombre del organismo.':'Elige municipio para sugerir el nombre.';box.innerHTML='<p class="sub" role="status">'+esc(hint)+'</p>'+button('municipal-name','Usar nombre sugerido',suggestion?'':'disabled');}
}

function prepareMunicipalName(){
 const f=$('editor');if(!f)return;
 const input=f.elements.municipalitySearch;if(input?.value&&municipalityMatch(input.value))selectMunicipality(input.value);
 updateMunicipalAccountName();
}
// Run before the browser checks required inputs, including Enter submission.
document.addEventListener('click',e=>{if(e.target.closest('#editor button[type="submit"]'))prepareMunicipalName();},true);
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.closest('#editor')&&!e.target.matches('textarea'))prepareMunicipalName();},true);
function syncConditionalRequired(){
 const f=$('editor'),top=$('required-fields');if(!f||!top)return;
 if(f.elements.renewalForecastCategory){const cat=f.elements.renewalForecastCategory,status=f.elements.licenseStatus.value;if(status==='Renovado')cat.value='Confirmada';else if(status==='Finalizada')cat.value='Fuera de previsión';else if(cat.value==='Confirmada')cat.value='';cat.required=status==='Por renovar'&&Number(f.elements.renewalAmount.value)>0;}
 const checks=[['payerName',f.elements.payerType?.value==='Otra entidad'],['paymentDate',f.elements.paymentStatus?.value==='Pagado'],['renewalPaymentDate',f.elements.renewalPaymentStatus?.value==='Pagado']];
 for(const [key,needed] of checks){const input=f.elements[key];if(!input)continue;const label=input.closest('label');if(!label)continue;input.required=needed;
  let marker=f.querySelector('[data-optional-home="'+key+'"]');
  if(needed&&!top.contains(label)&&!$('opportunity-more')){if(!marker){marker=document.createElement('span');marker.dataset.optionalHome=key;marker.hidden=true;label.before(marker);}top.append(label);}
  else if(!needed&&marker&&top.contains(label))marker.after(label);
 }
}

function potentialQuote(users,force=false){
 if(!window.zentynelPricing)throw Error('No se ha cargado la tarifa. Recarga la página y comprueba el archivo zentynel-pricing.js.');
 const stored=editor.potentialDraft||editor.data.potentialQuote;
 if(!force&&stored&&stored.users===Number(users)&&stored.version)return stored;
 return {...zentynelPricing.calculate(users),calculatedAt:new Date().toISOString()};
}
function potentialBasis(q){
 if(q.status==='outside-tariff')return 'Más de 5.000 usuarios: solicitar presupuesto personalizado. No se extrapola la tarifa.';
 return 'Paquete hasta '+q.packageUsers+' usuarios × '+money(q.rate,'EUR')+' = '+money(q.userFee,'EUR')+'; licencia base anual '+money(q.annualBase,'EUR')+'; onboarding '+money(q.onboarding,'EUR')+'. Soporte adicional no incluido.';
}
function syncPotential(force=false){
 const f=$('editor'),area=$('potential-area');if(!f||!area)return;
 area.hidden=f.elements.project.value!=='Zentynel';const detail=$('account-potential-detail');if(detail)detail.closest('section').hidden=area.hidden;
 if(area.hidden)return;
 const input=f.elements.potentialUsers,notice=$('potential-notice');
 const set=(key,v)=>{if(f.elements[key])f.elements[key].value=v??'';};
 if(!input.value){editor.potentialDraft=null;for(const key of ['potentialAnnual','potentialFirstYear','potentialTariffVersion','potentialBasis'])set(key,'');notice.textContent='Indica los usuarios potenciales para calcular el paquete correspondiente.';return;}
 try{const q=potentialQuote(input.value,force);editor.potentialDraft=q;set('potentialAnnual',q.annual);set('potentialFirstYear',q.firstYear);set('potentialTariffVersion',q.version);set('potentialBasis',potentialBasis(q));notice.textContent=q.status==='outside-tariff'?'Fuera de tarifa: solicita presupuesto.':'Paquete hasta '+q.packageUsers+' usuarios.';}
 catch(e){notice.textContent=e.message;for(const key of ['potentialAnnual','potentialFirstYear','potentialTariffVersion','potentialBasis'])set(key,'');}
}
function applyPotential(d){
 const f=$('editor');
 // Other projects keep their saved snapshot unchanged until explicitly used in Zentynel.
 if(d.project!=='Zentynel'){for(const key of potentialFields.map(f=>f[0])){if(Object.hasOwn(editor.data,key))d[key]=editor.data[key];else delete d[key];}return;}
 const users=f.elements.potentialUsers?.value.trim()||'';
 if(!users){d.potentialQuote=null;for(const key of potentialFields.map(f=>f[0]))d[key]='';return;}
 const q=potentialQuote(users);d.potentialQuote=q;d.potentialUsers=String(q.users);d.potentialAnnual=q.annual===null?'':String(q.annual);d.potentialFirstYear=q.firstYear===null?'':String(q.firstYear);d.potentialTariffVersion=q.version;d.potentialBasis=potentialBasis(q);
}

function readOperationValue(){
 const f=$('editor'),d={...editor.data,amountOrigin:editor.operationOrigin||editor.data.amountOrigin};for(const key of ['project','stage','quoteStatus','amount','currency','budgetAmount','confirmedAmount','operationUsers','forecastBasis'])if(f.elements[key])d[key]=f.elements[key].value;
 return d;
}
function resolveOperationValue(d){
 const has=n=>value(n)&&Number.isFinite(Number(n))&&Number(n)>=0;
 const manual=!['Estimado por usuarios','Presupuestado','Confirmado'].includes(d.amountOrigin)||editor.operationManual;
 if(d.stage==='Cierre ganado'){
  if(has(d.confirmedAmount))return {amount:d.confirmedAmount,currency:d.currency||'EUR',origin:'Confirmado'};
  if(has(d.budgetAmount))return {amount:d.budgetAmount,currency:d.currency||'EUR',origin:'Confirmado'};
  if(has(d.amount)&&manual&&!editor.useOperationEstimate)return {amount:d.amount,currency:d.currency||'EUR',origin:'Confirmado'};
  return {amount:'',origin:'Confirmado',error:'Indica el importe final acordado antes de cerrar como ganada una estimación por usuarios.'};
 }
 if(has(d.budgetAmount))return {amount:d.budgetAmount,currency:d.currency||'EUR',origin:'Presupuestado'};
 if(['Enviado','Aceptado'].includes(d.quoteStatus)){
  if(has(d.amount)&&manual&&!editor.useOperationEstimate)return {amount:d.amount,currency:d.currency||'EUR',origin:'Presupuestado'};
  return {amount:'',origin:'Presupuestado',error:'Introduce el importe del presupuesto enviado para sustituir la estimación por usuarios.'};
 }
 if(has(d.amount)&&manual&&!editor.useOperationEstimate)return {amount:d.amount,currency:d.currency||'EUR',origin:'Estimado manual'};
 if(d.project==='Zentynel'&&d.operationUsers&&String(d.operationUsers)!=='0'){
  if(!window.zentynelPricing)throw Error('Falta cargar zentynel-pricing.js.');
  const q=currentOperationQuote(d.operationUsers);
  return {amount:q.status==='calculated'?String(d.forecastBasis==='firstYear'?q.firstYear:q.annual):'',currency:'EUR',origin:'Estimado por usuarios',quote:q};
 }
 return {amount:'',currency:d.currency||'EUR',origin:'Sin importe'};
}
function currentOperationQuote(users){let q=editor.operationDraft||editor.data.operationQuote;if(!q||q.users!==Number(users))q={...zentynelPricing.calculate(users),calculatedAt:new Date().toISOString()};return q;}
function suggestOperationUsers(){
 const f=$('editor'),field=f?.elements.operationUsers;
 if(!field||editor.row||editor.data.kind!=='opportunity'||editor.usersManual||value(editor.data.operationUsers))return;
 const a=get(f.elements.accountId?.value)?.data,offer=f.elements.offering?.value||({
  'Cliente directo':'Licencia inicial','Ampliación':'Ampliación de usuarios','Renovación':'Renovación'
 })[f.elements.type?.value];
 field.value='';
 if(f.elements.project.value!=='Zentynel'||a?.kind!=='client'||a.project!=='Zentynel'||f.elements.opportunityPurpose?.value==='collaboration')return;
 const total=Number(a.potentialUsers),known=value(a.potentialUsers)&&String(a.potentialUsers).trim()&&Number.isSafeInteger(total)&&total>=0;
 if(offer==='Licencia inicial'){if(known)field.value=total;return;}
 const c=currentClientContract(a);
 if(!c.count||c.incomplete||c.expiredOrUnknown)return;
 if(offer==='Renovación')field.value=c.users;
 if(offer==='Ampliación de usuarios'&&known)field.value=Math.max(0,total-c.users);
}
function syncOperationValue(){
 const f=$('editor'),area=$('operation-area');if(!f||editor?.data.kind!=='opportunity'||!area)return;if(f.elements.opportunityPurpose?.value==='collaboration'){syncCollaborationForm();return;}
 area.hidden=f.elements.project.value!=='Zentynel';
 const alternative=$('non-zentynel-value');if(alternative){for(const key of ['offering','forecastBasis','amount','currency']){const label=f.elements[key]?.closest('label');if(label)(area.hidden?alternative:area.querySelector('.fields')).append(label);}if(f.elements.forecastBasis)f.elements.forecastBasis.closest('label').hidden=area.hidden;}
 const users=f.elements.operationUsers,top=$('required-fields');if(users&&top){const label=users.closest('label');if(!users._optionalHome){users._optionalHome=document.createElement('span');users._optionalHome.hidden=true;label.before(users._optionalHome);}if(!area.hidden)f.elements.amount.closest('label').parentElement.insertBefore(label,f.elements.amount.closest('label'));else if(!alternative)users._optionalHome.after(label);}
 if(f.elements.amount){f.elements.amount.required=!(f.elements.stage.value==='Cualificación'&&f.elements.forecastCategory.value==='Fuera de previsión');f.elements.amount.min='0.01';}
 if(f.elements.forecastCategory){if(f.elements.stage.value==='Cierre ganado')f.elements.forecastCategory.value='Confirmada';else if(['Cierre perdido','En pausa'].includes(f.elements.stage.value))f.elements.forecastCategory.value='Fuera de previsión';else if(f.elements.forecastCategory.value==='Confirmada')f.elements.forecastCategory.value='';if(f.elements.closeDate)f.elements.closeDate.required=f.elements.forecastCategory.value!=='Fuera de previsión';}
 if(!f.elements.forecastBasis.value)f.elements.forecastBasis.value=editor.row?'annual':'firstYear';
 const set=(k,v)=>{if(f.elements[k])f.elements[k].value=v??'';};
 try{
  const d=readOperationValue();
  if(d.project==='Zentynel'&&d.operationUsers&&String(d.operationUsers)!=='0'){const q=currentOperationQuote(d.operationUsers);editor.operationDraft=q;set('operationAnnual',q.annual);set('operationFirstYear',q.firstYear);set('operationBasis',potentialBasis(q));set('operationTariffVersion',q.version);}
  const result=resolveOperationValue(d);
  const useButton=f.querySelector('[data-action="operation-estimate"]');if(useButton)useButton.disabled=value(d.budgetAmount)||['Enviado','Aceptado'].includes(d.quoteStatus)||d.stage==='Cierre ganado';
  if(result.quote){editor.operationDraft=result.quote;set('operationAnnual',result.quote.annual);set('operationFirstYear',result.quote.firstYear);set('operationBasis',potentialBasis(result.quote));set('operationTariffVersion',result.quote.version);}
  else if(!d.operationUsers||String(d.operationUsers)==='0'){for(const k of ['operationAnnual','operationFirstYear','operationBasis','operationTariffVersion'])set(k,'');}
  set('amountOrigin',result.origin);
  // An invalid commercial transition must not erase an entered amount before validation.
  if(f.elements.amount){f.elements.amount.readOnly=['Estimado por usuarios','Presupuestado','Confirmado'].includes(result.origin);f.elements.amount.title=f.elements.amount.readOnly?'Modifica usuarios, presupuesto o importe final.':'';}
  if(result.error){const input=f.elements.confirmedAmount;const group=input?.closest('details');if(group)group.open=true;}
  if(!result.error){if(users)users.required=!area.hidden&&result.origin==='Estimado por usuarios';editor.operationOrigin=result.origin;set('amount',result.amount);if(result.origin==='Confirmado'&&value(result.amount))set('confirmedAmount',result.amount);if(result.origin==='Presupuestado'&&value(result.amount))set('budgetAmount',result.amount);if(result.amount!=='')set('currency',result.currency);}
  const note=$('operation-value-notice');if(note)note.textContent=result.error||(result.quote?.status==='outside-tariff'?'Fuera de tarifa. Más de 5.000 usuarios requiere presupuesto.':result.origin+' · '+(value(result.amount)?money(Number(result.amount),result.currency):'Sin importe'));
 }catch(e){if($('operation-value-notice'))$('operation-value-notice').textContent=e.message;}
}
function applyOperationValue(d){
 if(d.kind!=='opportunity')return;if(isCollaboration(d)){d.amount='';d.forecastCategory='Fuera de previsión';return;}
 // Resolve from saved provenance, not the read-only preview label.
 const source=d.amountOrigin;d.amountOrigin=editor.operationOrigin||editor.data.amountOrigin;
 if(editor.operationManual)d.amountOrigin='Estimado manual';
 const current=d.project==='Zentynel'&&d.operationUsers&&String(d.operationUsers)!=='0'?currentOperationQuote(d.operationUsers):null;
 const result=resolveOperationValue(d);if(current&&!result.quote)result.quote=current;if(result.error){d.amountOrigin=source;throw Error(result.error);}
 d.amount=result.amount;d.amountOrigin=result.origin;
 if(result.origin==='Presupuestado'&&value(result.amount))d.budgetAmount=result.amount;
 if(result.origin==='Confirmado'&&value(result.amount))d.confirmedAmount=result.amount;if(value(result.amount))d.currency=result.currency;
 if(result.quote)d.operationQuote=result.quote;
 else if(!d.operationUsers||String(d.operationUsers)==='0'){d.operationQuote=null;for(const k of ['operationAnnual','operationFirstYear','operationBasis','operationTariffVersion'])d[k]='';}
 if(result.quote){d.operationAnnual=result.quote.annual===null?'':String(result.quote.annual);d.operationFirstYear=result.quote.firstYear===null?'':String(result.quote.firstYear);d.operationBasis=potentialBasis(result.quote);d.operationTariffVersion=result.quote.version;}
}

function validateOpportunityForecast(d){
 if(isCollaboration(d)){d.forecastCategory='Fuera de previsión';return;}
 const pendingAmount=!value(d.amount)&&d.stage==='Cualificación'&&d.forecastCategory==='Fuera de previsión';
 if(!pendingAmount&&(!value(d.amount)||!Number.isFinite(Number(d.amount))||Number(d.amount)<=0))throw Error('Indica un valor de la oportunidad mayor que cero, calculado por usuarios o introducido manualmente.');
 if(!['EUR','USD','GBP','MXN','CLP','BRL','COP','PEN'].includes(d.currency))throw Error('Selecciona la moneda de la oportunidad.');
 if(d.stage==='Cierre ganado')d.forecastCategory='Confirmada';else if(['Cierre perdido','En pausa'].includes(d.stage))d.forecastCategory='Fuera de previsión';
 if((!d.closeDate&&d.forecastCategory!=='Fuera de previsión')||(d.closeDate&&(!/^\d{4}-\d{2}-\d{2}$/.test(d.closeDate)||Number.isNaN(Date.parse(d.closeDate+'T12:00:00Z'))||new Date(d.closeDate+'T12:00:00Z').toISOString().slice(0,10)!==d.closeDate)))throw Error('Indica una fecha de cierre válida; solo es opcional en Sin fecha de decisión.');
 if(!['Confirmada','Probable','Posible','Fuera de previsión'].includes(d.forecastCategory)||d.stage!=='Cierre ganado'&&d.forecastCategory==='Confirmada')throw Error('Selecciona Cierre previsto, En evaluación o Sin fecha de decisión. Venta confirmada requiere Cierre ganado.');
 d.amount=pendingAmount?'':String(Number(d.amount));
}

function forecastCategoryFor(d){
 if(isCollaboration(d))return 'Fuera de previsión';
 if(['Cierre perdido','En pausa'].includes(d.stage)||d.kind==='license'&&d.licenseStatus==='Finalizada')return 'Fuera de previsión';
 if(d.stage==='Cierre ganado'||d.kind==='license'&&(['Renovado','Renovada'].includes(d.licenseStatus)||d.renewalStage==='Cierre ganado'))return 'Confirmada';
 const cat=d.kind==='license'?d.renewalForecastCategory:d.forecastCategory;
 return ['Probable','Posible','Fuera de previsión'].includes(cat)?cat:'Por clasificar';
}

function quickFollowup(){
 const id=location.hash.split('/')[1]||'';
 if(!/^[0-9a-f-]{36}$/i.test(id))return head('Seguimiento no disponible','El enlace no identifica una ficha válida.');
 const row=get(id);if(!row)return head('Actualización rápida','Inicia sesión y espera a que se cargue la ficha. Si no está disponible, comprueba tus permisos.')+button('reload','Actualizar');
 if(!['client','license','opportunity'].includes(row.data.kind))return blank('Esta ficha no tiene seguimiento comercial.');
 if(!quickState||quickState.id!==id||(!quickState.payload&&quickState.version!==row.version))quickState={id,version:row.version,requestId:crypto.randomUUID(),row};
 const d=row.data,client=d.kind==='license'?get(d.clientId)?.data:d;
 if(quickState.saved)return '<section class="card quick-followup"><h1>Seguimiento guardado</h1><p>La misma ficha se ha actualizado y el cambio está en su historial.</p>'+button('quick-full','Ver ficha completa','data-id="'+esc(id)+'"')+' '+button('nav','Volver a Inicio','data-view="home"')+' '+button('nav','Volver al pipeline','data-view="pipeline"')+'</section>';
 return '<section class="card quick-followup"><p class="sub">KairuTech · Sesión privada</p><h1>Actualización rápida</h1><h2>'+esc(client?.name||d.name)+'</h2><p>'+esc([d.department,d.project].filter(Boolean).join(' · '))+'</p><p class="quick-task">Tarea actual: '+esc(d.next||'Revisar seguimiento de '+d.name)+'</p>'+(missingNextStep(d)?'<p class="followup-hint">Añade una próxima acción y su fecha.</p>':'')+(quickLinkVersion!==null&&quickLinkVersion!==row.version?'<p class="sub">La ficha ha cambiado desde el correo. Revisa la tarea actual antes de guardar.</p>':'')+
 '<form id="quick-form"><label>Resultado de la tarea<select name="status">'+opts(['Completada','Pendiente','Sin respuesta'],'Completada')+'</select></label><label>Qué ha pasado<textarea name="notes" rows="3" placeholder="Añade una nota breve (opcional)"></textarea></label><label>Próxima acción<input name="next" placeholder="Si no queda otra acción, déjalo vacío"></label><label>Fecha del próximo seguimiento<input type="date" name="nextDate"></label><p id="quick-error" class="error" role="alert"></p><button type="submit" class="primary">Guardar en el CRM</button></form><div class="quick-links">'+button('quick-full','Ver ficha completa','data-id="'+esc(id)+'"')+' '+button('nav','Volver a Inicio','data-view="home"')+' '+button('nav','Volver al pipeline','data-view="pipeline"')+'</div></section>';
}
document.addEventListener('change',e=>{if(e.target.name==='status'&&e.target.closest('#quick-form')&&quickState){const f=e.target.form,d=quickState.row.data;if(e.target.value!=='Completada'&&!f.elements.next.value){f.elements.next.value=d.next||'Revisar seguimiento';f.elements.nextDate.value=d.nextDate||today();}}});
document.addEventListener('submit',async e=>{
 if(e.target.id!=='quick-form')return;e.preventDefault();const state=quickState,form=e.target;if(!state||state.saving)return;
 if(!state.payload){const values=new FormData(form),next=String(values.get('next')||'').trim(),date=String(values.get('nextDate')||'');if(Boolean(next)!==Boolean(date)){ $('quick-error').textContent='Completa juntos próxima acción y fecha.';return; }if(values.get('status')!=='Completada'&&!next){$('quick-error').textContent='Indica el seguimiento pendiente y su fecha.';return;}
 state.payload={p_parent_id:state.id,p_expected_version:state.version,p_request_id:state.requestId,p_payload:{status:String(values.get('status')),notes:String(values.get('notes')||'').trim(),next,nextDate:date}};}
 state.saving=true;form.querySelectorAll('input,select,textarea,button').forEach(el=>el.disabled=true);$('quick-error').textContent='';
 try{await crmConnection.request('rpc/crm_quick_followup',{method:'POST',body:JSON.stringify(state.payload)});state.saved=true;if(quickState===state&&view==='quick')await load();}
 catch(err){if(quickState!==state||!$('quick-error'))return;$('quick-error').textContent=err.code==='PGRST202'?'Activa la consulta 15 en Supabase.':err.message+' Si la respuesta se perdió, reintenta desde esta ventana. Si la ficha cambió, vuelve a abrir el seguimiento.';const submit=form.querySelector('[type=submit]');submit.disabled=false;submit.textContent='Reintentar el mismo guardado';}
 finally{state.saving=false;}
});

route();

function contractedUsers(d){
 const account=d.kind==='client'?d.id:d.accountId;if(!account)return {users:0,hasLicense:false};
 const licenses=entries('license').map(r=>r.data).filter(l=>l.clientId===account&&l.project===d.project&&!['Finalizada','Renovado','Renovada'].includes(l.licenseStatus));
 const incomplete=licenses.some(l=>!Number.isSafeInteger(Number(l.users))||Number(l.users)<1||!l.endDate||l.endDate<today());
 return {users:licenses.reduce((n,l)=>n+(Number.isSafeInteger(Number(l.users))&&Number(l.users)>0?Number(l.users):0),0),hasLicense:licenses.length>0,count:licenses.length,incomplete};
}
function growthMetrics(d){
 if(d.kind==='client')return currentClientGrowth(d);
 if(d.project!=='Zentynel'||!value(d.potentialUsers))return {state:'empty'};
 const total=Number(d.potentialUsers),covered=Number(d.potentialCoveredUsers),contract=contractedUsers(d);
 if(!Number.isSafeInteger(total)||total<1||!value(d.potentialCoveredUsers)||!Number.isSafeInteger(covered)||covered<1)return {state:'pending',reason:'Completa los usuarios totales cubiertos.'};
 const floor=Math.max(contract.users,d.kind==='opportunity'?Number(d.operationUsers)||0:0);
 if(covered<floor)return {state:'pending',reason:'Incluye los usuarios ya contratados.'};
 if(contract.count>1)return {state:'pending',reason:'Varias licencias: revisa la ampliación.'};
 if(contract.incomplete)return {state:'pending',reason:'Revisa usuarios y vigencia de las licencias.'};
 const tariff=window.zentynelPricing;if(!tariff)return {state:'pending',reason:'Tarifa no disponible.'};
 const q=d.potentialQuote,baseline=tariff.calculate(covered);
 if(!q||q.version!==tariff.tariff.version||q.annual==null||baseline.annual==null)return {state:'pending',reason:'Revisa la tarifa o solicita presupuesto.'};
 return {state:'calculated',users:Math.max(0,total-covered),annual:Math.max(0,Math.round((q.annual-baseline.annual)*100)/100),covered,version:q.version};
}
function syncGrowth(){
 const f=$('editor');if(!f?.elements.potentialCoveredUsers)return;
 const field=f.elements.potentialCoveredUsers;
 if(editor.data.kind==='client'){const c=currentClientContract(editor.data);field.readOnly=true;field.required=false;field.min='0';field.value=c.incomplete||!c.count?'':String(c.users);field.placeholder=c.incomplete||!c.count?'Por revisar':'';const d={...editor.data,project:f.elements.project.value,potentialUsers:f.elements.potentialUsers.value,potentialQuote:editor.potentialDraft||editor.data.potentialQuote,currentFundingEnabled:f.elements.currentFundingEnabled?.checked===true,currentFundingPartner:f.elements.currentFundingPartner?.value||'',potentialContractModel:f.elements.potentialContractModel?.value||''};const g=currentClientGrowth(d);f.elements.growthUsers.value=g.state==='calculated'?g.users:'';f.elements.growthUsers.placeholder=g.state==='calculated'?'':'Por revisar';f.elements.growthAnnual.value=g.state==='calculated'?g.annual:'';f.elements.growthAnnual.placeholder=g.state==='calculated'?'':'Por revisar';syncAccountFunding();if($('growth-notice'))$('growth-notice').textContent=g.state==='calculated'?(g.model==='municipal'?'Nueva contratación municipal · fuera de previsión.'+(g.basisUnconfirmed?' Licencia actual vencida.':''):g.basisUnconfirmed?'Licencia vencida · base pendiente de confirmar.':'Clientes actuales · fuera de previsión.'):g.reason||'';return;}
 const contract=contractedUsers({...editor.data,project:f.elements.project.value,accountId:f.elements.accountId?.value??editor.data.accountId});
 if(!editor.coveredManual&&!value(editor.data.potentialCoveredUsers)&&!contract.hasLicense)field.value=f.elements.operationUsers?.value||'';
 const d={...editor.data,project:f.elements.project.value,potentialUsers:f.elements.potentialUsers.value,potentialCoveredUsers:field.value,operationUsers:f.elements.operationUsers?.value||'',potentialQuote:editor.potentialDraft||editor.data.potentialQuote,accountId:f.elements.accountId?.value??editor.data.accountId};
 const g=growthMetrics(d);f.elements.growthUsers.value=g.state==='calculated'?g.users:'';f.elements.growthAnnual.value=g.state==='calculated'?g.annual:'';
 if($('growth-notice'))$('growth-notice').textContent=g.state==='calculated'?'Negocio adicional orientativo: '+money(g.annual,'EUR')+'/año · '+g.users+' usuarios adicionales. Fuera de previsión.':g.reason||'';
}
function applyGrowth(d){
 if(d.project!=='Zentynel'){for(const key of [...growthFields.map(f=>f[0]),'growthState','growthTariffVersion']){if(Object.hasOwn(editor.data,key))d[key]=editor.data[key];else delete d[key];}return;}
 const g=growthMetrics(d);d.growthState=g.state;d.growthUsers=g.state==='calculated'?String(g.users):'';d.growthAnnual=g.state==='calculated'?String(g.annual):'';d.growthTariffVersion=g.state==='calculated'?g.version:'';d.growthBasisUnconfirmed=Boolean(g.basisUnconfirmed);d.growthModel=g.model||'expand';d.municipalPotentialAnnual=g.model==='municipal'?String(g.annual):'';d.municipalPotentialFirstYear=g.model==='municipal'?String(g.firstYear):'';
}
function growthCell(d){
 if(['license','partner-lead'].includes(d.kind))return '—';const g=growthMetrics(d);
 return g.state==='calculated'?'<span class="potential-amount">'+esc(money(g.annual,'EUR'))+'</span><small class="amount-origin">+'+esc(g.users)+' usuarios · fuera de previsión</small>':g.state==='empty'?'—':'<span class="sub">Por revisar</span>';
}
function growthForecast(all){
 const choices=new Map();const data=[...entries('client').map(r=>r.data).filter(d=>(!fProject||d.project===fProject)&&(!fChannel||channelDetails(d).channelType===fChannel)&&(!fPartner||channelDetails(d).channelPartner===fPartner)),...all.filter(d=>d.kind==='opportunity'&&!['Cierre perdido','En pausa'].includes(d.stage))];
 for(const d of data){if(d.project!=='Zentynel'||!value(d.potentialUsers))continue;const key=d.project+'|'+(d.kind==='client'?d.id:d.accountId||d.id),old=choices.get(key);if(!old||d.kind==='client'||old.kind!=='client'&&Number(d.potentialUsers)>Number(old.potentialUsers))choices.set(key,d);}
 const values=[...choices.values()].map(growthMetrics),ready=values.filter(g=>g.state==='calculated'),total=ready.reduce((n,g)=>n+g.annual,0),users=ready.reduce((n,g)=>n+g.users,0);
 const expansion=ready.filter(g=>g.model!=='municipal'),municipal=ready.filter(g=>g.model==='municipal');
 const card=(title,list)=>'<article><span>'+title+'</span><strong>'+esc(list.length?money(list.reduce((n,g)=>n+g.annual,0),'EUR')+'/año':'—')+'</strong><small>'+list.length+' cuentas</small></article>';
 return '<section class="card growth-summary"><h3>Crecimiento por desarrollar · fuera de previsión</h3><div class="source-grid">'+card('Ampliar licencias actuales · ingreso adicional',expansion)+card('Pasar a contratación municipal · contrato completo',municipal)+'</div><p class="sub">'+esc(values.length-ready.length)+' cuentas sin cálculo completo · potencial sin confirmar. Contrato municipal: valor completo, no incremento neto.</p></section>';
}

function currentClientContract(d){
 const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&!Number.isNaN(Date.parse(s))&&new Date(s+'T12:00Z').toISOString().slice(0,10)===s;
 const linked=entries('license').map(r=>r.data).filter(l=>l.clientId===d.id&&l.project===d.project);
 const licenses=linked.filter(l=>l.licenseStatus!=='Finalizada'&&validDate(l.startDate)&&l.startDate<=today()&&(!['Renovado','Renovada'].includes(l.licenseStatus)||validDate(l.endDate)&&l.endDate>=today()));
 const missingStart=entries('license').some(r=>r.data.clientId===d.id&&r.data.project===d.project&&!['Finalizada','Renovado','Renovada'].includes(r.data.licenseStatus)&&!validDate(r.data.startDate));
 const missingUsers=licenses.some(l=>!Number.isSafeInteger(Number(l.users))||Number(l.users)<1),unknownUsers=missingUsers||missingStart;
 const future=linked.find(l=>l.licenseStatus!=='Finalizada'&&validDate(l.startDate)&&l.startDate>today());
 const renewed=linked.some(l=>['Renovado','Renovada'].includes(l.licenseStatus));
 const excludedReason=!linked.length?'No hay licencia vinculada: revisa Cuenta titular en la licencia.':future?'La licencia empieza el '+accountPeriodDate(future.startDate)+'; es un periodo futuro.':renewed?'El periodo figura Renovado. Revisa si falta crear o vincular el periodo siguiente.':linked.every(l=>l.licenseStatus==='Finalizada')?'Las licencias de esta cuenta figuran Finalizadas.':'Revisa el vínculo, las fechas y el estado de la licencia.';
 return {linkedCount:linked.length,excludedReason,users:licenses.reduce((n,l)=>n+(Number.isSafeInteger(Number(l.users))&&Number(l.users)>0?Number(l.users):0),0),count:licenses.length,incomplete:unknownUsers,missingStart,missingUsers,missingEnd:licenses.some(l=>!validDate(l.endDate)),expiredOrUnknown:licenses.some(l=>!validDate(l.endDate)||l.endDate<today())};
}
function currentClientGrowth(d){
 if(d.project!=='Zentynel'||!value(d.potentialUsers))return {state:'empty'};
 const c=currentClientContract(d),n=Number(d.potentialUsers),q=d.potentialQuote;
 if(['Baja','En pausa'].includes(d.clientStatus))return {state:'pending',reason:'Cuenta en baja o en pausa.'};
 if(c.missingStart)return {state:'pending',reason:'Completa la fecha de inicio de la licencia.'};
 if(!c.count)return {state:'pending',reason:c.excludedReason};
 if(c.count>1)return {state:'pending',reason:'Hay varias licencias: revisa el alcance conjunto.'};
 if(c.missingUsers)return {state:'pending',reason:'Completa los usuarios contratados en la licencia.'};
 if(c.missingEnd)return {state:'pending',reason:'Completa el vencimiento de la licencia.'};

 if(!Number.isSafeInteger(n)||n<1||n>5000||c.users>5000||!q||q.version!==zentynelPricing.tariff.version)return {state:'pending',reason:'Revisa el potencial y la tarifa.'};
 const potential=zentynelPricing.calculate(n),base=zentynelPricing.calculate(c.users);
 if(d.currentFundingEnabled===true&&!['expand','municipal'].includes(d.potentialContractModel))return {state:'pending',reason:'Selecciona el modelo de contratación potencial.'};
 if(d.currentFundingEnabled===true&&d.potentialContractModel==='municipal'){if(!String(d.currentFundingPartner||'').trim())return {state:'pending',reason:'Indica quién financia la licencia.'};if(n<c.users)return {state:'pending',reason:'El total debe incluir los usuarios actuales.'};return {state:'calculated',model:'municipal',users:n,annual:potential.annual,firstYear:potential.firstYear,covered:c.users,version:q.version,basisUnconfirmed:c.expiredOrUnknown};}
 return {state:'calculated',model:'expand',users:Math.max(0,n-c.users),annual:Math.max(0,Math.round((potential.annual-base.annual)*100)/100),covered:c.users,version:q.version,basisUnconfirmed:c.expiredOrUnknown};
}
function syncLicenseAccount(){
 const f=$('editor');if(!f||editor?.data.kind!=='license')return;
 const id=f.elements.clientId.value,a=get(id)?.data;
 if($('license-classification'))$('license-classification').outerHTML=licenseClassification({...editor.data,clientId:id});
 const title=document.querySelector('.dialog-head h2');if(title)title.textContent=a?.name||editor.data.name||'Nueva licencia';
 let open=$('license-account-open');if(a&&!open){document.querySelector('.record-tools')?.insertAdjacentHTML('afterbegin',button('open','Abrir cuenta','id="license-account-open" data-id="'+esc(id)+'"'));open=$('license-account-open');}if(open){open.hidden=!a;open.dataset.id=id;}
 if($('license-owner-summary'))$('license-owner-summary').value=commercialOwner({...editor.data,clientId:id}).commercialOwnerName||'De la cuenta';
 const toggle=f.querySelector('[data-action="license-contact"]');if(toggle)toggle.setAttribute('aria-expanded','false');
}

async function loadTrash(){
 if(trashBusy)return;const ticket=trashGeneration;trashBusy=true;
 try{const results=await Promise.allSettled([crmConnection.request('rpc/crm_trash_list',{method:'POST',body:'{}'}),crmConnection.request('rpc/crm_directory_contact_trash_list',{method:'POST',body:'{}'})]);if(ticket!==trashGeneration)return;
 const [records,contacts]=results;trashBatches=records.status==='fulfilled'&&Array.isArray(records.value)?records.value:[];trashError=records.status==='rejected'?(records.reason.code==='PGRST202'?'Activa la consulta 23 en Supabase.':records.reason.message):'';directoryContactTrash=contacts.status==='fulfilled'&&Array.isArray(contacts.value)?contacts.value:[];directoryContactTrashError=contacts.status==='rejected'?(['PGRST202','42883'].includes(contacts.reason.code)?'Activa la consulta 36 para la papelera de contactos.':contacts.reason.message):'';
 }finally{if(ticket===trashGeneration){trashBusy=false;if(view==='trash')render();}}
}

function trash(){
 return head('Papelera','Recuperable durante 30 días. Después se borra automáticamente.')+'<section class="card">'+button('trash-reload','Actualizar')+(trashError?'<p class="error" role="alert">'+esc(trashError)+'</p>':trashBatches.length?'<div class="scroll"><table><thead><tr><th>Ficha</th><th>Registros vinculados</th><th>Recuperable hasta</th><th></th></tr></thead><tbody>'+trashBatches.map(b=>'<tr><td>'+esc(b.name)+'<small class="amount-origin">'+esc({client:'Cuenta',license:'Licencia',opportunity:'Oportunidad'}[b.kind]||b.kind)+'</small></td><td>'+esc(b.count)+'</td><td>'+esc(dateLong.format(new Date(b.deleteAfter)))+'</td><td>'+button('trash-restore','Restaurar','data-batch="'+esc(b.batch)+'"'+(b.restorable?'':' disabled'))+'</td></tr>').join('')+'</tbody></table></div>':blank(trashBusy?'Cargando…':'Papelera vacía.'))+'</section>'+directoryContactTrashSection();
}
async function trashRecord(row,buttonEl){
 if(editor?.saving||editor?.salePayload||editor?.creationPayload){toast('Termina primero el guardado pendiente.');return;}
 buttonEl.disabled=true;
 try{
  const preview=await crmConnection.request('rpc/crm_trash_preview',{method:'POST',body:JSON.stringify({p_id:row.data.id})});
  const names={client:'Cuenta',license:'Licencia',opportunity:'Oportunidad',activity:'Actividad',goal:'Objetivo',review:'Revisión'};
  const message='Se moverá la última versión guardada a la papelera durante 30 días. Después se borrará definitivamente.\n\n'+preview.items.map(r=>(names[r.kind]||r.kind)+': '+r.name).join('\n')+'\n\nTotal: '+preview.count+' registros. ¿Continuar?';
  if(!confirm(message))return;
  await crmConnection.request('rpc/crm_trash_move',{method:'POST',body:JSON.stringify({p_id:row.data.id,p_version:row.version,p_related_ids:preview.items.map(r=>r.id)})});
  $('modal').close();await load();toast('Enviado a la papelera · 30 días para restaurar');
 }catch(error){toast(error.code==='PGRST202'?'Activa primero la consulta 23 en Supabase.':error.message);}
 finally{if(buttonEl.isConnected)buttonEl.disabled=false;}
}

function relationshipProfile(d={}){return {generalStatus:d.generalStatus||'Pendiente de valorar',otherTechFit:d.otherTechFit||'Pendiente',interestAreas:Array.isArray(d.interestAreas)?relationshipAreas.filter(a=>d.interestAreas.includes(a)):[],commercialOpenness:d.commercialOpenness||'',lastInteraction:d.lastInteraction||'',nextContact:d.nextContact||'',generalNotes:d.generalNotes||'',contactSource:d.contactSource||'',introducedBy:d.introducedBy||''};}
function relationshipProfileChanged(a,b){return JSON.stringify(relationshipProfile(a))!==JSON.stringify(relationshipProfile(b));}
function relationshipNormalize(s){return String(s||'').trim().normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/\s+/g,' ');}
function relationshipBlocked(p){return p.generalStatus==='No contactar'||p.otherTechFit==='No'||p.commercialOpenness==='No desea recibir nuevas propuestas'||p.commercialOpenness==='Solo interesado en el proyecto actual';}
function relationshipEligible(p){return !relationshipBlocked(p)&&(p.otherTechFit==='Sí'||p.generalStatus==='Contactable más adelante'||['Abierto a recibir otras soluciones','Contactar únicamente si hay una solución muy relevante'].includes(p.commercialOpenness));}
function relationshipBuild(sourceRows){
 const records=sourceRows.filter(r=>['client','opportunity'].includes(r.data.kind)),byId=new Map(records.map(r=>[r.data.id,r.data])),accounts=new Map();
 const rank=r=>Date.parse(r.profileUpdatedAt||'')||0;
 function choose(candidates){return [...candidates].sort((a,b)=>rank(b.data)-rank(a.data)||Number(b.row.data.kind==='client')-Number(a.row.data.kind==='client')||String(a.row.data.id).localeCompare(String(b.row.data.id)))[0]?.data||{};}
 for(const row of records){const d=row.data,anchor=byId.get(d.accountId)||d,name=anchor.kind==='client'?anchor.name:anchor.organisation||anchor.collaborationCompany||anchor.name;if(!name)continue;const key=relationshipNormalize(name)+'|'+relationshipNormalize(anchor.country||d.country),account=accounts.get(key)||{key,kind:'account',name,entityType:anchor.entityType||d.entityType||'',department:anchor.department||d.department||'',country:anchor.country||d.country||'',province:anchor.province||d.province||'',autonomousCommunity:anchor.autonomousCommunity||d.autonomousCommunity||'',candidates:[],targets:[],projects:new Set(),contacts:new Map()};accounts.set(key,account);account.candidates.push({data:d,row});account.targets.push({id:d.id,version:row.version,contactIndex:-1});account.projects.add(d.project);
  const contacts=readContacts(d);
  contacts.forEach((c,index)=>{if(![c.name,c.email,c.phone].some(Boolean))return;const identity=c.email?relationshipNormalize(c.email)+'|'+relationshipNormalize(c.name):relationshipNormalize(c.name)+'|'+String(c.phone||'').replace(/\D/g,'');const contactKey=key+'|'+identity;const person=account.contacts.get(contactKey)||{key:contactKey,kind:'contact',name:c.name||c.email||'Contacto',email:c.email||'',phone:c.phone||'',department:c.department||anchor.department||d.department||'',candidates:[],targets:[],projects:new Set()};person.candidates.push({data:c,row});person.targets.push({id:d.id,version:row.version,contactIndex:index,contacts});person.projects.add(d.project);account.contacts.set(contactKey,person);});
 }
 const result=[];
 for(const account of accounts.values()){
  const selected=choose(account.candidates);account.profile=relationshipProfile(selected);account.projects=[...account.projects].filter(Boolean);account.source=account.profile.contactSource||selected.source||'';const children=[];
  for(const person of account.contacts.values()){
   const selectedContact=choose(person.candidates),merged={...account.profile};for(const k of relationshipKeys)if(Object.hasOwn(selectedContact,k))merged[k]=selectedContact[k];person.profile=relationshipProfile(merged);person.account=account;person.projects=[...person.projects].filter(Boolean);person.source=person.profile.contactSource||account.source;person.blockedByAccount=relationshipBlocked(account.profile);person.eligible=relationshipEligible(person.profile)&&!person.blockedByAccount;children.push(person);result.push(person);
  }
  account.contacts=children;account.eligible=relationshipEligible(account.profile);result.push(account);
 }
 return result;
}
function relationshipAccountDefaults(d){const account=relationshipEntities().find(r=>r.kind==='account'&&(Boolean(d.directoryAccountId)&&r.directoryAccountId===d.directoryAccountId||r.targets.some(t=>t.id===(d.accountId||d.id))));return account?.profile||relationshipProfile(d);}
function relationshipContactDefaults(c,d){const person=relationshipEntities().find(r=>r.kind==='contact'&&((Boolean(c.directoryContactId)&&r.directoryContactId===c.directoryContactId)||(r.targets.some(t=>t.id===(d.accountId||d.id))&&relationshipNormalize(r.email)===relationshipNormalize(c.email)&&relationshipNormalize(r.name)===relationshipNormalize(c.name))));if(person)return person.profile;const merged={...relationshipAccountDefaults(d)};for(const k of relationshipKeys)if(Object.hasOwn(c,k))merged[k]=c[k];return merged;}
function relationshipFields(data={},mode='account'){
 const p=relationshipProfile(data),attr=key=>mode==='contact'?'data-contact-profile="'+key+'"':'data-relationship="'+key+'"';
 return '<div class="relationship-fields" data-profile-mode="'+mode+'" data-original-profile="'+esc(JSON.stringify(p))+'">'+relationshipSpecs.map(([key,label,type,values])=>{
  if(type==='areas')return '<fieldset class="relationship-areas"><legend>'+esc(label)+'</legend>'+values.map(v=>'<label><input type="checkbox" '+attr(key)+' value="'+esc(v)+'"'+(p.interestAreas.includes(v)?' checked':'')+'> '+esc(v)+'</label>').join('')+'</fieldset>';
  const control=type==='select'?'<select '+attr(key)+'>'+opts(values,p[key],key==='commercialOpenness'?'Pendiente de valorar':'')+'</select>':type==='textarea'?'<textarea '+attr(key)+'>'+esc(p[key])+'</textarea>':'<input '+attr(key)+' type="'+type+'" value="'+esc(p[key])+'">';
  return '<label>'+esc(label)+control+'</label>';
 }).join('')+'</div>';
}
function relationshipRead(container,selector='data-relationship'){
 const p={};for(const [key,,type] of relationshipSpecs){const inputs=[...container.querySelectorAll('['+selector+'="'+key+'"]')];p[key]=type==='areas'?inputs.filter(i=>i.checked).map(i=>i.value):(inputs[0]?.value||'').trim();}const wrapper=container.matches?.('.relationship-fields')?container:container.querySelector('.relationship-fields'+(selector==='data-contact-profile'?'[data-profile-mode="contact"]':'[data-profile-mode="account"]'));const original=JSON.parse(wrapper?.dataset.originalProfile||'{}');if(p.nextContact&&p.nextContact!==String(original.nextContact||'')){p.lastInteraction=today();const last=container.querySelector('['+selector+'="lastInteraction"]');if(last)last.value=p.lastInteraction;}return relationshipProfile(p);
}
function relationshipSixMonthsAgo(day=today()){const d=new Date(day+'T12:00Z'),n=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-6);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(n,last));return d.toISOString().slice(0,10);}
function relationshipEntities(){return directoryReady?directoryRelationships():relationshipBuild(rows);}
function relationshipSelection(){const all=relationshipEntities().filter(r=>r.eligible),f=relationshipFilters;return all.filter(r=>{const a=r.kind==='account'?r:r.account,p=r.profile;return (!f.account||relationshipNormalize(a.name).includes(relationshipNormalize(f.account)))&&(!f.contact||r.kind==='contact'&&relationshipNormalize([r.name,r.email].join(' ')).includes(relationshipNormalize(f.contact)))&&(!f.entityType||a.entityType===f.entityType)&&(!f.department||relationshipNormalize(r.department).includes(relationshipNormalize(f.department)))&&(!f.country||a.country===f.country)&&(!f.province||a.province===f.province)&&(!f.community||a.autonomousCommunity===f.community)&&(!f.area||p.interestAreas.includes(f.area))&&(!f.fit||p.otherTechFit===f.fit)&&(!f.openness||p.commercialOpenness===f.openness)&&(!f.project||(f.project==='__none__'?r.projects.length===0:r.projects.includes(f.project)))&&(!f.source||relationshipNormalize(r.source).includes(relationshipNormalize(f.source)))&&(!f.lastFrom||p.lastInteraction&&p.lastInteraction>=f.lastFrom)&&(!f.lastTo||p.lastInteraction&&p.lastInteraction<=f.lastTo)&&(!f.nextFrom||p.nextContact&&p.nextContact>=f.nextFrom)&&(!f.nextTo||p.nextContact&&p.nextContact<=f.nextTo)&&(!f.bucket||r.kind==='contact'&&(f.bucket==='fit'?p.otherTechFit==='Sí':f.bucket==='week'?p.nextContact&&p.nextContact<=week()[1]:f.bucket==='old'?p.lastInteraction&&p.lastInteraction<relationshipSixMonthsAgo():p.commercialOpenness==='Abierto a recibir otras soluciones'));}).sort((a,b)=>relationshipSort==='last'?(a.profile.lastInteraction||'9999').localeCompare(b.profile.lastInteraction||'9999'):(a.profile.nextContact||'9999').localeCompare(b.profile.nextContact||'9999')||a.name.localeCompare(b.name,'es'));}
function relationshipDashboard(){const contacts=relationshipEntities().filter(r=>r.kind==='contact'&&r.eligible),counts=[['fit','Contactos aptos',contacts.filter(r=>r.profile.otherTechFit==='Sí').length],['week','Revisar esta semana',contacts.filter(r=>r.profile.nextContact&&r.profile.nextContact<=week()[1]).length],['old','Sin contacto en 6 meses',contacts.filter(r=>r.profile.lastInteraction&&r.profile.lastInteraction<relationshipSixMonthsAgo()).length],['open','Abiertos a nuevas soluciones',contacts.filter(r=>r.profile.commercialOpenness==='Abierto a recibir otras soluciones').length]];return '<section class="card cross-dashboard"><h2>Oportunidades de cross-selling</h2><div class="cross-kpis">'+counts.map(([key,label,n])=>button('cross-bucket','<strong>'+n+'</strong><span>'+label+'</span>','data-key="'+key+'"')).join('')+'</div></section>';}
function relationshipView(){const data=relationshipSelection(),all=relationshipEntities(),f=relationshipFilters;const distinct=key=>[...new Set(all.map(r=>(r.kind==='account'?r:r.account)[key]).filter(Boolean))].sort();const select=(key,label,values)=>'<label>'+label+'<select data-cross-filter="'+key+'">'+opts(values,f[key],'Todos')+'</select></label>';const input=(key,label,type='search')=>'<label>'+label+'<input data-cross-filter="'+key+'" type="'+type+'" value="'+esc(f[key]||'')+'"></label>';return head('Contactos','Para otras tecnologías · ordenados por próximo contacto.')+'<section class="card"><div class="filters">'+input('account','Cuenta / entidad')+input('contact','Contacto')+select('entityType','Tipo de organismo',distinct('entityType'))+select('fit','Apto para otras tecnologías',relationshipFits)+button('cross-clear','Limpiar filtros')+'</div><details><summary>Más filtros</summary><div class="filters">'+input('department','Departamento')+select('country','País',distinct('country'))+select('province','Provincia',distinct('province'))+select('community','Comunidad Autónoma',distinct('autonomousCommunity'))+select('area','Área de interés',relationshipAreas)+select('openness','Apertura comercial',relationshipOpenings)+select('project','Proyecto de origen',[['__none__','Sin proyecto'],...[...new Set(all.flatMap(r=>r.projects))].sort()])+input('source','Fuente')+input('lastFrom','Última interacción desde','date')+input('lastTo','Última interacción hasta','date')+input('nextFrom','Próximo contacto desde','date')+input('nextTo','Próximo contacto hasta','date')+'</div></details><div class="chips"><label>Ordenar<select id="cross-sort">'+opts([['next','Próximo contacto primero'],['last','Última interacción más antigua']],relationshipSort)+'</select></label>'+(f.bucket?button('cross-clear','Quitar selección del dashboard'):'')+'</div><p class="sub">Solo relaciones reutilizables. «No contactar» y las exclusiones comerciales prevalecen. Fechas sin completar quedan al final.</p><div id="cross-results">'+relationshipTable(data)+'</div><details><summary>Revisar relaciones excluidas o pendientes</summary><p class="sub">Puedes cambiar sus criterios sin modificar el pipeline.</p>'+relationshipTable(all.filter(r=>!r.eligible))+'</details></section>';}
function relationshipTable(data){if(!data.length)return blank('No hay relaciones en esta selección. Marca su aptitud desde la cuenta o el contacto.');return '<p class="sub">'+data.length+' relaciones</p><div class="scroll"><table><thead><tr><th>Cuenta / contacto</th><th>Departamento</th><th>Ubicación</th><th>Áreas de interés</th><th>Aptitud / estado / apertura</th><th>Última interacción</th><th>Próximo contacto</th><th>Origen / fuente</th><th></th></tr></thead><tbody>'+data.map(r=>{const a=r.kind==='account'?r:r.account;return '<tr><td><strong>'+esc(a.name)+'</strong><div>'+esc(r.kind==='contact'?r.name:'Cuenta')+'</div><small>'+esc(r.email||'')+'</small></td><td>'+esc(r.department||'—')+'</td><td>'+esc([a.province,a.autonomousCommunity,a.country].filter(Boolean).join(' · ')||'—')+'</td><td>'+esc(r.profile.interestAreas.join(' · ')||'—')+'</td><td>'+esc(r.profile.otherTechFit)+'<small class="amount-origin">'+esc(r.profile.commercialOpenness||r.profile.generalStatus)+'</small></td><td>'+esc(r.profile.lastInteraction||'—')+'</td><td>'+esc(r.profile.nextContact||'Sin fecha')+'</td><td>'+esc(r.projects.length?r.projects.join(' · '):'Sin proyecto')+'<small class="amount-origin">'+esc(r.source||'—')+'</small></td><td>'+button('cross-edit','Editar relación','data-key="'+esc(r.key)+'"')+'</td></tr>';}).join('')+'</tbody></table></div>';}
function showRelationshipEditor(key){const r=relationshipEntities().find(r=>r.key===key);if(!r)return;relationshipEdit=r;let dialog=$('relationship-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='relationship-dialog';document.body.append(dialog);}dialog.innerHTML='<h2>'+esc(r.kind==='contact'?r.name:r.name)+'</h2><p class="sub">Relación comercial general · '+esc((r.kind==='contact'?r.account:r).name)+'</p><form id="relationship-form">'+relationshipFields(r.profile)+'<p class="error" role="alert"></p><div class="chips"><button type="submit" class="primary">Guardar relación</button><button type="button" data-action="cross-close">Cerrar</button></div></form>';dialog.showModal();}
document.addEventListener('submit',async e=>{if(e.target.id!=='relationship-form')return;e.preventDefault();const f=e.target,save=f.querySelector('[type=submit]');save.disabled=true;try{const profile=relationshipRead(f);if(relationshipEdit.directoryAccountId||relationshipEdit.directoryContactId){await crmConnection.request('rpc/crm_directory_profile',{method:'POST',body:JSON.stringify({p_kind:relationshipEdit.kind,p_id:relationshipEdit.directoryContactId||relationshipEdit.directoryAccountId,p_version:relationshipEdit.directoryVersion,p_profile:profile})});}else await crmConnection.request('rpc/crm_relationship_update',{method:'POST',body:JSON.stringify({p_targets:relationshipEdit.targets,p_profile:profile})});$('relationship-dialog').close();relationshipEdit=null;await load();toast('Relación comercial actualizada');}catch(error){f.querySelector('.error').textContent=error.message;save.disabled=false;}});

function directoryPersonKey(c){const name=Object.hasOwn(c,'firstName')?[c.firstName,c.lastName].filter(Boolean).join(' '):c.name||'';return (c.email?String(c.email).trim().toLowerCase()+'|':'')+relationshipNormalize(name)+(!c.email?'|'+String(c.phone||'').replace(/\D/g,''):'');}
// Rebuild when either data source is refreshed. Never infer personal links by company name.
let contactIndex=null;
function contactLinks(){
 if(contactIndex?.rows===rows&&contactIndex.directory===directoryState)return contactIndex;
 const people=new Map(directoryState.contacts.map(c=>[c.id,c]));
 const accounts=new Map(directoryState.accounts.map(a=>[a.id,a]));
 const records=new Map(rows.map(r=>[r.record_id,r.data]));
 const linked=new Map(),bySource=new Map(),byCompany=new Map();
 const accountLinks=new Map(),personLinks=new Map(),sectors=new Map();
 const append=(map,k,v)=>{if(!map.has(k))map.set(k,[]);map.get(k).push(v);};
 for(const link of directoryState.links){
  if(link.active){
   append(accountLinks,link.accountId,link);
   if(link.contactId)append(personLinks,link.contactId,link);
   const sector=records.get(link.recordId)?.sector;
   if(sector&&!sectors.has(link.accountId))sectors.set(link.accountId,sector);
  }
  if(!bySource.has(link.recordId))bySource.set(link.recordId,[]);
  bySource.get(link.recordId).push(link);
  const d=records.get(link.recordId);
  if(!link.active||!['client','opportunity'].includes(d?.kind))continue;
  if(!byCompany.has(link.accountId))byCompany.set(link.accountId,new Map());
  byCompany.get(link.accountId).set(d.id,d);
  if(!link.contactId||people.get(link.contactId)?.account_id!==link.accountId)continue;
  if(!linked.has(link.contactId))linked.set(link.contactId,new Map());
  linked.get(link.contactId).set(d.id,d);
 }
 contactIndex={rows,directory:directoryState,people,accounts,linked,bySource,byCompany,accountLinks,personLinks,sectors};
 return contactIndex;
}
addEventListener('crm-locked',()=>{contactIndex=null;});
function linkedRecords(id,projectFilter=''){
 const values=contactLinks().linked.get(id)?.values()||[];
 return [...values].filter(d=>!projectFilter||d.project===contactProjectName(projectFilter));
}
function inContactScope(r,d){
 if(directoryFilters.project)return directoryFilters.project!=='__none__'&&d.project===contactProjectName(directoryFilters.project);
 return !r.projects.length||r.projects.includes(d.project);
}
function contactBusiness(r){
 const deals=linkedRecords(r.directoryContactId,directoryFilters.project).filter(d=>d.kind==='opportunity');
 const accounts=[...(contactLinks().byCompany.get(r.account.directoryAccountId)?.values()||[])].filter(d=>d.kind==='client'&&(directoryFilters.project||r.projects.length)&&inContactScope(r,d));
 const multiple=new Set([...accounts,...deals].map(d=>d.project)).size>1;
 const parts=[...new Set(accounts.map(d=>(multiple?d.project+' · ':'')+situation(d)))];
 for(const [bucket,label] of [['open','abierta'],['closed','cerrada'],['paused','en pausa']]){
  const n=deals.filter(d=>pipelineMatches(d,bucket)).length;
  if(n)parts.push(n+' '+(n===1?'oportunidad':'oportunidades')+' '+label+(n>1&&bucket!=='paused'?'s':''));
 }
 if(!deals.length)parts.push('Sin oportunidad');
 return '<small class="linked-business">'+esc(parts.join(' · '))+'</small>';
}
function pipelinePerson(d){
 if(d.kind!=='opportunity')return '';
 const c=readContacts(d).find(x=>x.name||x.email||x.phone||x.mobile);
 if(!c)return '';
 const index=directoryReady?contactLinks():null;
 const master=index?.people.get(c.directoryContactId);
 const linked=master&&index.linked.get(master.id)?.has(d.id);
 const title=esc(c.name||c.email||'Contacto');
 const name=linked?button('directory-edit',title,'data-id="'+esc(master.id)+'"','contact-name-link'):title;
 const blocked=!linked||[master.data,index.accounts.get(master.account_id)?.data||{}].some(x=>
   x.generalStatus==='No contactar'||x.prospectStatus==='No contactar'||x.commercialOpenness==='No desea recibir nuevas propuestas'||x.emailCampaignStatus==='No enviar / Baja');
 const phone=String(c.mobile||c.phone||'').replace(/[\s().-]/g,'');
 const mail=String(c.email||'').trim();
 const shortcuts=blocked?(linked?'Contacto restringido':'Sin vínculo confirmado'):[
  /^\+?\d{6,15}$/.test(phone)?'<a href="tel:'+phone+'">Llamar</a>':'',
  /^[^\s@?&#]+@[^\s@?&#]+$/.test(mail)?'<a href="mailto:'+encodeURIComponent(mail).replace('%40','@')+'">Correo</a>':''
 ].filter(Boolean).join(' · ');
 return '<div class="pipeline-person">'+name+(c.role?' · '+esc(c.role):'')+(shortcuts?'<div>'+shortcuts+'</div>':'')+'</div>';
}
function contactJourney(row){
 const linked=linkedRecords(row.id),parents=new Map(linked.map(d=>[d.id,d]));
 const deals=linked.filter(d=>d.kind==='opportunity');
 const cards=deals.map(d=>'<div class="record">'+button('directory-open-source',esc(d.name),'data-id="'+esc(d.id)+'"')+' '+esc(d.project)+' '+tag(d.stage||'Sin etapa')+'</div>').join('');
 const events=(Array.isArray(row.data.contactInteractions)?row.data.contactInteractions:[]).map(x=>({
  date:x.date,type:x.type,detail:x.note,status:x.status,origin:'Contacto · '+(contactProjectName(x.projectId)||'Sin proyecto indicado')
 }));
 for(const {data:d} of rows){
  const source=parents.get(d.parentId);
  if(d.kind!=='activity'||!source)continue;
  events.push({date:d.date,type:d.type,detail:d.description,status:d.responseStatus,
   origin:[source.project,source.kind==='client'?'Cuenta':'Oportunidad',source.name].filter(Boolean).join(' · ')});
 }
 events.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
 return '<section class="contact-journey"><h3>Oportunidades vinculadas ('+deals.length+')</h3>'+(cards||'<p>Sin oportunidades vinculadas.</p>')+
 '<details open><summary>Historial unificado ('+events.length+')</summary><p class="sub">Las actividades de una ficha pueden corresponder a otros interlocutores.</p>'+
 events.map(x=>'<article><small>'+esc(x.origin)+'</small><div><b>'+esc([x.date,x.type].filter(Boolean).join(' · '))+'</b> '+esc(x.status)+'</div><p>'+esc(x.detail||'Sin nota')+'</p></article>').join('')+'</details></section>';
}
function sharedContactSnapshot(data){
 const keys=['name',...sharedPersonFields,...relationshipKeys,'profileUpdatedAt','prospectStatus','emailCampaignStatus'];
 return Object.fromEntries(keys.filter(k=>Object.hasOwn(data,k)).map(k=>[k,data[k]]));
}
function directoryOverlay(contacts,d){
 if(!directoryReady)return contacts;
 const {bySource,people}=contactLinks(),links=bySource.get(d.id)||[];
 return contacts.map(c=>{
  const exact=links.filter(l=>l.active&&l.contactId&&l.snapshot&&directoryPersonKey(l.snapshot)===directoryPersonKey(c));
  const id=c.directoryContactId||(exact.length===1?exact[0].contactId:null);
  const master=people.get(id);
  const expected=d.directoryAccountId||links.find(l=>l.active&&!l.contactId)?.accountId;
  if(!master||(expected&&master.account_id!==expected)||links.some(l=>l.contactId===id&&!l.active)&&!links.some(l=>l.contactId===id&&l.active))return c;
  const merged={...c,...sharedContactSnapshot(master.data),directoryContactId:id,directoryContactVersion:master.version,directorySourceSnapshot:c};
  // A cleared directory field must not resurrect the old value saved in a project.
  for(const key of sharedPersonFields)if(!Object.hasOwn(master.data,key))delete merged[key];
  if(!Object.hasOwn(master.data,'firstName'))merged.name=master.data.name||'';
  delete merged.assignedProjectId;
  if(Object.hasOwn(c,'isPrimary'))merged.isPrimary=c.isPrimary;else delete merged.isPrimary;
  merged.name=Object.hasOwn(merged,'firstName')?[merged.firstName,merged.lastName].filter(Boolean).join(' '):merged.name||'';
  return merged;
 });
}
const sharedPersonFields=['firstName','lastName','role','department','email','phone','mobile'];
function directoryReadContactEdit(el){
 const shown=JSON.parse(el.dataset.originalContact||'{}');
 const result={...(shown.directorySourceSnapshot||shown)};
 delete result.directorySourceSnapshot;
 const change={},linked=Boolean(shown.directoryContactId);
 for(const key of sharedPersonFields){
  const first=key==='firstName';
  const value=el.querySelector('[data-contact="'+(first?'name':key)+'"]').value.trim();
  const original=first&&!Object.hasOwn(shown,key)?shown.name:shown[key];
  if(value!==String(original||''))change[key]=value;
  if(!linked||change[key]!==undefined)result[key]=value;
 }
 const profile=relationshipRead(el,'data-contact-profile');
 const before=relationshipProfile(JSON.parse(el.dataset.originalProfile||'{}'));
 for(const key of relationshipKeys){
  if(JSON.stringify(profile[key])!==JSON.stringify(before[key]))change[key]=profile[key];
 }
 if(relationshipProfileChanged(before,profile)){
  Object.assign(result,linked?change:profile,{profileUpdatedAt:new Date().toISOString()});
 }
 if(linked){
  result.directoryContactId=shown.directoryContactId;
  result.directoryContactVersion=shown.directoryContactVersion;
  result.directoryHasEdits=Object.keys(change).length>0;
  if(result.directoryHasEdits){
   for(const k of sharedPersonFields)if(!Object.hasOwn(shown,k))delete result[k];
   // Use current shared values rather than replaying stale project snapshots.
   for(const k of [...sharedPersonFields,...relationshipKeys,'prospectStatus','emailCampaignStatus']){
    if(Object.hasOwn(shown,k))result[k]=shown[k];
   }
   if(!Object.hasOwn(shown,'firstName'))result.firstName=shown.name||'';
   Object.assign(result,change);
   pendingPersonEdits.set(result,change);
  }
 }
 if(!linked||result.directoryHasEdits)result.name=[result.firstName,result.lastName].filter(Boolean).join(' ');
 result.isPrimary=el.querySelector('[data-primary-contact]')?.checked===true;
 return result;
}
const pendingPersonEdits=new WeakMap();
function preparePersonEdits(contacts){
 const edits=[];
 for(const person of contacts){
  const changes=pendingPersonEdits.get(person);
  if(!changes)continue;
  const master=directoryState.contacts.find(x=>x.id===person.directoryContactId);
  if(!directoryReady||!master||master.version==null||master.version!==person.directoryContactVersion)
   throw Error('El contacto ha cambiado o no está disponible. Actualiza antes de guardar.');
  if(master.data.generalStatus==='No contactar'&&changes.generalStatus&&changes.generalStatus!=='No contactar')
   throw Error('Para retirar «No contactar», revisa primero la ficha central en Contactos.');
  if(changes.generalStatus==='No contactar'){
   changes.prospectStatus=person.prospectStatus='No contactar';
   changes.nextContact=person.nextContact='';
  }
  edits.push({id:master.id,account:master.account_id,version:master.version,changes});
 }
 return edits;
}
async function verifyPersonEdits(edits){
 if(!edits?.length||!crmConnection.isSignedIn())return;
 const check=({id,account,changes})=>{
  const c=directoryState.contacts.find(x=>x.id===id&&x.account_id===account);
  return directoryReady&&c&&Object.keys(changes).every(k=>
   JSON.stringify(c.data[k]??'')===JSON.stringify(changes[k]));
 };
 for(const edit of edits){
  if(!crmConnection.isSignedIn())return;
  if(check(edit))continue;
  const c=directoryState.contacts.find(x=>x.id===edit.id&&x.account_id===edit.account);
  const a=directoryState.accounts.find(x=>x.id===edit.account);
  const warning='La ficha comercial se guardó, pero no se pudo confirmar la actualización del contacto. Revisa Contactos antes de continuar.';
  if(!directoryReady||!c||!a||a.version==null||c.version!==edit.version){alert(warning);continue;}
  // Older directory triggers may leave the master unchanged. Never replay a second record save.
  if(!confirm('La ficha comercial se guardó. El directorio aún no refleja la edición de '+(c.data.name||c.data.email||'este contacto')+'. ¿Aplicar los cambios al contacto central en todos sus proyectos?'))continue;
  const data={...c.data,...edit.changes};
  if('firstName' in edit.changes||'lastName' in edit.changes){
   if(!Object.hasOwn(data,'firstName'))data.firstName=data.name||'';
   data.name=[data.firstName,data.lastName].filter(Boolean).join(' ');
  }
  if(relationshipKeys.some(k=>k in edit.changes))data.profileUpdatedAt=new Date().toISOString();
  try{
   await crmConnection.request('rpc/crm_directory_save',{method:'POST',body:JSON.stringify({
    p_account_id:a.id,p_account_version:a.version,p_account:null,p_contact_id:c.id,p_contact_version:c.version,p_contact:data
   })});
   await load();
   if(!check(edit)&&crmConnection.isSignedIn())alert(warning);
  }catch(e){if(crmConnection.isSignedIn())alert(warning+' '+e.message);}
 }
}

function directoryRelationships(){
 const cache=contactLinks();
 if(cache.relationships)return cache.relationships;
 const accounts=new Map(),output=[],byAccount=new Map(),byContact=new Map();
 for(const link of directoryState.links){
  if(link.active===false)continue;
  for(const [index,id] of [[byAccount,link.accountId],[byContact,link.contactId]]){
   if(!index.has(id))index.set(id,[]);
   index.get(id).push(link);
  }
 }
 for(const row of directoryState.accounts){const d=row.data,links=byAccount.get(row.id)||[],account={kind:'account',key:'directory-account:'+row.id,directoryAccountId:row.id,directoryVersion:row.version,name:d.name||'Cuenta',entityType:d.entityType||'',department:d.department||'',country:d.country||'',province:d.province||'',autonomousCommunity:d.autonomousCommunity||'',profile:relationshipProfile(d),projects:[...new Set(links.map(l=>l.project).filter(Boolean))],source:d.contactSource||'',contacts:[],targets:links.filter(l=>!l.contactId&&l.recordId).map(l=>({id:l.recordId}))};account.eligible=relationshipEligible(account.profile);accounts.set(row.id,account);output.push(account);}
 for(const row of directoryState.contacts){const a=accounts.get(row.account_id);if(!a)continue;const d=row.data,merged={...a.profile};for(const k of relationshipKeys)if(Object.hasOwn(d,k))merged[k]=d[k];const links=byContact.get(row.id)||[],assignedProject=contactProjectName(d.assignedProjectId),person={kind:'contact',key:'directory-contact:'+row.id,directoryContactId:row.id,directoryVersion:row.version,account:a,name:(Object.hasOwn(d,'firstName')?[d.firstName,d.lastName].filter(Boolean).join(' '):d.name)||d.email||d.phone||'Contacto',email:d.email||'',phone:d.phone||'',department:d.department||a.department,profile:relationshipProfile({...merged,lastInteraction:d.lastInteraction||'',nextContact:d.nextContact||''}),assignedProject,projects:[...new Set([assignedProject,...links.map(l=>l.project)].filter(Boolean))],source:d.contactSource||a.source,targets:links.filter(l=>l.active&&l.recordId).map(l=>({id:l.recordId}))};person.blockedByAccount=relationshipBlocked(a.profile);person.eligible=relationshipEligible(person.profile)&&!person.blockedByAccount;a.contacts.push(person);output.push(person);}
 cache.relationships=output;
 return output;
}
function directoryContactPicker(){
 return directoryReady?'<input type="hidden" data-existing-contact>'+button('choose-people','Vincular contactos existentes'):'';
}
function sourceCompany(record){
 if(!record||!directoryReady)return '';
 const ids=new Set(directoryState.links.filter(l=>l.active&&l.recordId===record.id&&l.accountId).map(l=>l.accountId));
 if(record.directoryAccountId)ids.add(record.directoryAccountId);
 return ids.size===1?[...ids][0]:'';
}
function contactAccountContext(){
 const form=$('editor'),id=form?.elements.accountId?.value||form?.elements.clientId?.value;
 return sourceCompany(id?get(id)?.data:editor?.data);
}
function initialDealPeople(account){
 // Keep legacy contacts that have no entry in the central directory.
 return readContacts(account).filter(c=>!c.directoryContactId||!sourceCompany(account));
}
function availablePeople(company){
 const ids=new Set(),emails=new Set();
 for(const row of $('contact-editor-list').querySelectorAll('[data-original-contact]')){
  const original=JSON.parse(row.dataset.originalContact);
  if(original.directoryContactId)ids.add(original.directoryContactId);
  const email=normalizeContactEmail(row.querySelector('[data-contact="email"]').value);
  if(email)emails.add(email);
 }
 return directoryState.contacts.filter(c=>c.account_id===company&&!ids.has(c.id)&&!emails.has(normalizeContactEmail(c.data.email)));
}
function chooseAccountPeople(){
 const company=contactAccountContext(),account=directoryState.accounts.find(a=>a.id===company);
 if(!account){toast('Selecciona una cuenta vinculada al directorio o guarda la cuenta nueva primero.');return;}
 const form=$('editor'),people=availablePeople(company);
 const dialog=document.createElement('dialog');
 dialog.id='choose-people-dialog';
 dialog.setAttribute('aria-labelledby','choose-people-heading');
 dialog.innerHTML='<h2 id="choose-people-heading">Vincular contactos existentes</h2><p></p>'+
  '<label>Buscar por nombre, cargo, departamento o correo<input type="search" autocomplete="off"></label>'+
  '<div class="people-results"></div><p role="status"></p><div class="chips"><button type="button">Cancelar</button><button type="button" class="primary" disabled>Vincular seleccionados</button></div>';
 dialog.querySelector('p').textContent=account.data.name+' · Todos los proyectos de esta cuenta. Guarda la ficha para confirmar los vínculos.';
 const search=dialog.querySelector('input'),list=dialog.querySelector('.people-results'),[cancel,apply]=dialog.querySelectorAll('button');
 const profiles=new Map(directoryRelationships().filter(r=>r.kind==='contact'&&r.account.directoryAccountId===company).map(r=>[r.directoryContactId,r]));
 const selected=new Set();
 const update=()=>{
  apply.disabled=!selected.size;
  apply.textContent='Vincular seleccionados ('+selected.size+')';
  dialog.querySelector('[role=status]').textContent=!people.length?'No quedan contactos disponibles en esta cuenta.':list.childElementCount+' resultados · '+selected.size+' seleccionados en total';
 };
 const draw=()=>{
  const words=contactSearchText(search.value).split(' ');
  list.innerHTML=people.map(({id,data:d})=>{
   const profile=profiles.get(id);
   const name=[d.firstName,d.lastName].filter(Boolean).join(' ')||d.name||d.email||d.phone||d.mobile||'Sin nombre';
   const details=[d.role,d.department,d.email,d.phone,d.mobile].filter(Boolean).join(' · ');
   if(!words.every(w=>contactSearchText(name+' '+details).includes(w)))return '';
   return '<label><input type="checkbox" value="'+esc(id)+'" '+(selected.has(id)?'checked':'')+'><span><b>'+esc(name)+'</b><small>'+esc(details)+'</small><small>'+esc(profile?.projects.join(' · ')||'Sin proyecto')+(profile&&outreachBlocked(profile)?' · Contacto restringido':'')+'</small></span></label>';
  }).join('');
  update();
 };
 search.oninput=draw;
 list.onchange=e=>{const box=e.target;if(box.checked)selected.add(box.value);else selected.delete(box.value);update();};
 cancel.onclick=()=>dialog.close();
 apply.onclick=()=>{
  if(form!==$('editor')||!directoryReady||contactAccountContext()!==company){dialog.close();toast('La cuenta ha cambiado. Vuelve a seleccionar los contactos.');return;}
  const available=new Map(availablePeople(company).map(c=>[c.id,c]));
  const chosen=[...selected].map(id=>available.get(id));
  if(chosen.some(c=>!c)){dialog.close();toast('La selección ha cambiado. Vuelve a revisarla.');return;}
  const emails=chosen.map(c=>normalizeContactEmail(c.data.email)).filter(Boolean);
  if(new Set(emails).size!==emails.length){dialog.querySelector('[role=status]').textContent='Hay correos repetidos. Selecciona solo una ficha de cada persona.';return;}
  const picker=form.querySelector('[data-existing-contact]');
  for(const person of chosen){
   picker.value=person.id;
   picker.dispatchEvent(new Event('change',{bubbles:true}));
  }
  dialog.close();
  $('contact-editor-list').lastElementChild?.scrollIntoView({block:'nearest'});
  toast('Contactos añadidos a la ficha. Guarda los cambios para confirmar.');
 };
 document.body.append(dialog);
 dialog.onclose=()=>dialog.remove();
 draw();dialog.showModal();search.focus();
}
addEventListener('crm-locked',()=>$('choose-people-dialog')?.remove());

function outreachBlocked(r){const contact=contactLinks().people.get(r.directoryContactId)?.data||{},account=directoryState.accounts.find(a=>a.id===r.account.directoryAccountId)?.data||{};return [r.profile,r.account.profile].some(p=>p.generalStatus==='No contactar'||p.commercialOpenness==='No desea recibir nuevas propuestas')||contact.prospectStatus==='No contactar'||account.prospectStatus==='No contactar'||contact.emailCampaignStatus==='No enviar / Baja'||account.emailCampaignStatus==='No enviar / Baja';}
function prospectIndex(){
 const index=contactLinks();
 if(index.prospect)return index.prospect;
 const attached=new Set(),excluded=new Set(),emails=new Map();
 for(const {data:d} of rows){
  if(d.kind==='license')attached.add(d.clientId);
  if(d.kind==='opportunity')attached.add(d.accountId);
 }
 for(const {data:d} of rows){
  if(d.kind!=='opportunity'&&!(d.kind==='client'&&((d.stage&&d.stage!=='Prospección')||situation(d)!=='Prospecto'||isPartnerAccount(d)||attached.has(d.id))))continue;
  excluded.add(d.id);
  for(const person of readStoredContacts(d)){
   const email=normalizeContactEmail(person.email);
   if(!email)continue;
   if(!emails.has(email))emails.set(email,[]);
   emails.get(email).push(d);
  }
 }
 return index.prospect={excluded,emails};
}
function directoryIsProspect(r){
 if(r.kind!=='contact'||outreachBlocked(r))return false;
 const index=contactLinks(),{excluded,emails}=prospectIndex();
 const a=index.accounts.get(r.account.directoryAccountId),email=normalizeContactEmail(r.email);
 if(!directoryFilters.project&&!r.projects.length&&(['Partner / distribuidor','Partner','Proveedor'].includes(a?.data.accountRole)||a?.data.clientStatus==='Actual'||a?.data.customerRelationship==='Cliente actual'))return false;
 if(index.accountLinks.get(a?.id)?.some(l=>{const d=get(l.recordId)?.data;return d?inContactScope(r,d)&&excluded.has(d.id):!l.contactId&&inContactScope(r,l);}))return false;
 if(index.personLinks.get(r.directoryContactId)?.some(l=>{const d=get(l.recordId)?.data;return inContactScope(r,d||l)&&(!d||d.kind==='opportunity');}))return false;
 return !emails.get(email)?.some(d=>inContactScope(r,d));
}
function monthsBefore(n){const date=new Date(today()+'T12:00Z'),day=date.getUTCDate();date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()-n);const last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();date.setUTCDate(Math.min(day,last));return date.toISOString().slice(0,10);}
function prospectAgeMatches(r,key=prospectAge){const last=r.profile.lastInteraction;return key==='all'||(key==='none'?!last:key==='week'?r.profile.nextContact&&r.profile.nextContact<=week()[1]:Boolean(last)&&last<=monthsBefore(key==='six'?6:3));}
function directoryContactMatches(r){const p=r.profile;
 if(['open','closed'].includes(contactView))return linkedRecords(r.directoryContactId,directoryFilters.project).some(d=>d.kind==='opportunity'&&pipelineMatches(d,contactView));
 return contactView==='prospects'?directoryIsProspect(r)&&prospectAgeMatches(r):contactView==='week'?!outreachBlocked(r)&&p.nextContact&&p.nextContact<=week()[1]:contactView==='missing'?!p.nextContact:contactView==='blocked'?outreachBlocked(r):true;}
function directoryQuickViews(){
 const cache=contactLinks(),keyForCounts=JSON.stringify([directoryFilters.project,today()]);
 if(cache.quickKey!==keyForCounts){cache.quickKey=keyForCounts;cache.quickCounts={};}
 const people=directoryRelationships().filter(r=>r.kind==='contact');return '<div class="chips contact-views" aria-label="Vistas de contactos">'+[['all','Todos'],['open','Con oportunidades abiertas'],['closed','Con oportunidades cerradas'],['prospects','Prospectos sin oportunidad'],['week','Contactar esta semana'],['missing','Sin próximo contacto'],['blocked','No contactar']].map(([key,label])=>{const before=contactView;contactView=key;const n=cache.quickCounts[key]??=(key==='prospects'?people.filter(directoryIsProspect).length:people.filter(directoryContactMatches).length);contactView=before;return button('contact-view',label+' <span class="view-count">'+n+'</span>','data-key="'+key+'" aria-pressed="'+(contactView===key)+'"',contactView===key?'selected':'');}).join('')+'</div>';}
const froamFields=[
 ['froamTeam','Equipo al que anima','text',150],
 ['froamTeamCountry','País del equipo','text',80],
 ['froamSport','Deporte','text',100],
 ['froamDirectForm','Formulario de la peña','url',400]
];
function froamSportValues(v){return String(v||'').split(' · ').map(x=>x.trim()).filter(Boolean);}
function froamDirectoryField(r,k){return contactLinks().people.get(r.directoryContactId)?.data[k]||'';}
function froamDirectoryMatch(r){
 if(directoryFilters.project!=='froam')return true;
 return (!directoryFilters.froamSport||froamSportValues(froamDirectoryField(r,'froamSport')).includes(directoryFilters.froamSport))
  &&(!directoryFilters.froamTeamCountry||froamDirectoryField(r,'froamTeamCountry')===directoryFilters.froamTeamCountry);
}
function froamDirectoryFilters(entities,select){
 if(directoryFilters.project!=='froam')return '';
 const people=entities.filter(r=>r.kind==='contact'&&r.projects.includes('FROAM'));
 const values=(key)=>[...new Set(people.flatMap(r=>key==='froamSport'?froamSportValues(froamDirectoryField(r,key)):[froamDirectoryField(r,key)]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'));
 return select('froamTeamCountry','País del equipo',values('froamTeamCountry'))+select('froamSport','Deporte',values('froamSport'));
}
function froamContactFields(data){
 return '<fieldset class="wide froam-contact-fields" id="froam-contact-fields" hidden disabled><legend>Datos de la peña</legend>'+
  '<p class="sub" id="froam-supporter-country"></p><div class="fields">'+froamFields.map(([k,label,type,len])=>'<label>'+label+'<input name="'+k+'" type="'+type+'" maxlength="'+len+'" value="'+esc(data[k]||'')+'"'+(k==='froamSport'?' list="froam-sports"':'')+'></label>').join('')+
  '</div><datalist id="froam-sports"><option value="Fútbol"><option value="Baloncesto"><option value="Rugby"></datalist><a id="froam-direct-link" target="_blank" rel="noopener noreferrer" hidden>Abrir formulario de la peña</a></fieldset>';
}
function froamContactURL(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}
}
function syncFroamContactForm(f,initial=false){
 const project=f.elements.assignedProjectId.value,
       active=project==='froam'||(!project&&f.dataset.froamLink==='true'),
       previously=f.dataset.froam==='true';
 f.dataset.froam=String(active);
 const group=f.querySelector('#froam-contact-fields');group.hidden=!active;group.disabled=!active;
 const linked=directoryState.accounts.find(a=>a.id===f.elements.account.value)?.data;
 f.querySelector('#froam-supporter-country').textContent='País de la peña: '+(linked?.country||f.elements.accountCountry.value.trim()||'Sin indicar');
 const fieldLabels={firstName:active?'Peña o nombre del contacto':'Nombre',lastName:active?'Apellidos (si es una persona)':'Apellidos',account:active?'Peña / cuenta':'Cuenta',accountCountry:active?'País de la peña':'País'};
 for(const [key,label] of Object.entries(fieldLabels))f.querySelector('[data-froam-label="'+key+'"]').textContent=label;
 for(const el of f.querySelectorAll('[data-froam-commercial]'))el.hidden=active;
 const heading=f.previousElementSibling;
 heading.textContent=active?(directoryEditing?'Ficha de peña · FROAM':'Nueva peña · FROAM'):(directoryEditing?'Contacto independiente':'Nuevo contacto');
 const details=f.querySelector('#directory-contact-rel');
 details.querySelector('summary').textContent=active?'Notas y seguimiento':'Relación comercial general';
 if(initial||previously!==active)details.open=!active;
 const link=f.querySelector('#froam-direct-link'),url=froamContactURL(f.elements.froamDirectForm.value.trim());
 link.hidden=!url;link.removeAttribute('href');if(url)link.href=url;
}
document.addEventListener('change',e=>{
 if(e.target.matches('#directory-form [name=assignedProjectId],#directory-form [name=account]'))syncFroamContactForm(e.target.form);
});
document.addEventListener('input',e=>{
 if(e.target.matches('#directory-form [name=accountCountry],#directory-form [name=froamDirectForm]'))syncFroamContactForm(e.target.form);
});

function directoryBaseSelection(ignoreStatus=false){const needle=relationshipNormalize(directoryFilters.query);return directoryRelationships().filter(r=>r.kind==='contact'&&directoryContactMatches(r)&&contactProjectMatches(r,directoryFilters.project)&&froamDirectoryMatch(r)&&(ignoreStatus||!directoryFilters.status||directoryProspectStatus(r)===directoryFilters.status)&&(!directoryFilters.query||searchMatch(r,needle,()=>relationshipNormalize([r.name,r.email,r.phone,contactLinks().people.get(r.directoryContactId)?.data.mobile,r.department,r.account.name].join(' '))))&&(!directoryFilters.account||contactLinks().people.get(r.directoryContactId)?.account_id===directoryFilters.account)&&(!directoryFilters.country||r.account.country===directoryFilters.country)&&(!directoryFilters.sector||directoryAccountSector(r)===directoryFilters.sector)&&(!directoryFilters.department||r.department===directoryFilters.department)&&(!directoryFilters.campaign||directoryCampaignStatus(r)===directoryFilters.campaign)).sort((a,b)=>directorySort==='name'?a.name.localeCompare(b.name,'es'):directorySort==='last'?(a.profile.lastInteraction||'9999').localeCompare(b.profile.lastInteraction||'9999')||a.name.localeCompare(b.name,'es'):(a.profile.nextContact||'9999').localeCompare(b.profile.nextContact||'9999')||a.name.localeCompare(b.name,'es'));}
function directorySelection(ignoreStatus=false){
 const people=directoryBaseSelection(ignoreStatus);
 if(contactView!=='prospects'||prospectDisplay!=='companies'||!prospectTimingFilter)return people;
 const accounts=new Set(prospectCompanyGroups(people).filter(g=>prospectGroupMatchesTiming(g,today())).map(g=>g.account.directoryAccountId));
 return people.filter(r=>accounts.has(r.account.directoryAccountId));
}
function directoryAccountSector(r){const id=r.account.directoryAccountId,index=contactLinks();return index.accounts.get(id)?.data.sector||index.sectors.get(id)||'';}
function directoryCampaignStatus(r){return contactLinks().people.get(r.directoryContactId)?.data.emailCampaignStatus||'Pendiente de revisar';}
function directoryProspectViews(){if(contactView!=='prospects')return '';const people=directoryRelationships().filter(directoryIsProspect);return '<div class="chips prospect-age-views">'+[['all','Todos los prospectos'],['three','Sin contactar en 3 meses'],['six','Sin contactar en 6 meses'],['none','Sin interacción registrada'],['week','Esta semana y vencidos']].map(([key,label])=>button('prospect-age',label+' ('+people.filter(r=>prospectAgeMatches(r,key)).length+')','data-key="'+key+'"',prospectAge===key?'selected':'')).join('')+'</div>';}
function directoryStatusOptions(){
 const counts=new Map();
 for(const r of directorySelection(true)){const status=directoryProspectStatus(r);counts.set(status,(counts.get(status)||0)+1);}
 return prospectStatuses.map(status=>[status,status+' ('+(counts.get(status)||0)+')']);
}
function directoryView(){if(!directoryReady)return head('Contactos','Directorio no disponible. Pulsa Actualizar y revisa el aviso de carga.');const entities=directoryRelationships(),people=directoryBaseSelection(),select=(key,label,values)=>'<label>'+label+'<select data-directory-filter="'+key+'">'+opts(values,directoryFilters[key]||'','Todos')+'</select></label>';return head('Contactos','Directorio común. En «Prospectos sin oportunidad» puedes hacer seguimiento antes de vincular una ficha a un proyecto.','<div class="top-actions">'+button('directory-import','Importar / exportar')+button('csv-campaigns','Campañas guardadas')+button('directory-account-new','＋ Nueva cuenta')+button('directory-new','＋ Nuevo contacto','','primary')+'</div>')+directoryQuickViews()+directoryProspectViews()+prospectDisplayControls()+'<section class="card"><div class="filters"><label class="filter-search">Buscar<input type="search" data-directory-filter="query" value="'+esc(directoryFilters.query)+'" placeholder="Nombre, email, cuenta o departamento"></label>'+select('account','Cuenta',directoryState.accounts.map(a=>[a.id,a.data.name]))+select('project','Proyecto',[['__none__','Sin proyecto'],...projects.filter(p=>p!=='FROAM'||froamRegistered()||entities.some(r=>r.projects.includes(p))).map(p=>[projectIds[p],p])])+select('country',directoryFilters.project==='froam'?'País de la peña':'País',[...new Set(directoryState.accounts.map(a=>a.data.country).filter(Boolean))].sort())+froamDirectoryFilters(entities,select)+select('sector','Sector',[...new Set(entities.filter(r=>r.kind==='contact').map(directoryAccountSector).filter(Boolean))].sort())+select('department','Departamento',[...new Set(entities.filter(r=>r.kind==='contact').map(r=>r.department).filter(Boolean))].sort())+select('status','Estado del contacto',directoryStatusOptions())+select('campaign','Estado de email',emailCampaignStatuses)+'</div><div class="chips"><label>Ordenar<select id="directory-sort">'+opts([['next','Próximo contacto'],['last','Última interacción más antigua'],['name','Nombre']],directorySort)+'</select></label>'+button('directory-export','Exportar contactos')+button('campaign-bulk-open','Marcar seleccionados como aptos','id="campaign-bulk-open" disabled')+'<span id="directory-export-count" class="sub"></span></div><p class="sub">Selecciona contactos o exporta los resultados filtrados. Elige los campos antes de descargar.</p><div id="directory-results">'+directoryResults(people)+'</div><details><summary>Cuentas independientes ('+directoryState.accounts.length+')</summary>'+entities.filter(a=>a.kind==='account').map(a=>'<div class="record"><div><strong>'+esc(a.name)+'</strong><p class="sub">'+esc(a.country||'Sin país')+' · '+a.contacts.length+' contactos</p></div>'+button('directory-account-edit','Abrir cuenta','data-id="'+esc(a.directoryAccountId)+'"')+'</div>').join('')+'</details></section>';}
function prospectDisplayControls(){
 if(contactView!=='prospects')return '';
 return '<div class="chips prospect-display" role="group" aria-label="Agrupar prospectos">'+
  [['people','Por contacto'],['companies','Por empresa']].map(([key,label])=>button('prospect-display',label,'data-key="'+key+'" aria-pressed="'+(prospectDisplay===key)+'"',prospectDisplay===key?'selected':'')).join('')+'</div>';
}
const prospectValidDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&!Number.isNaN(Date.parse(s))&&new Date(s+'T12:00Z').toISOString().slice(0,10)===s;
const prospectSortDate=s=>prospectValidDate(s)?s:'9999';
function prospectCompanyGroups(people){
 const groups=new Map();
 for(const person of people){
  const key=person.account.directoryAccountId;
  if(!groups.has(key))groups.set(key,{account:person.account,people:[]});
  groups.get(key).people.push(person);
 }
 return [...groups.values()].map(group=>{
  const byNext=(a,b)=>prospectSortDate(a.profile.nextContact).localeCompare(prospectSortDate(b.profile.nextContact))||a.name.localeCompare(b.name,'es');
  const next=group.people.slice().sort(byNext)[0];
  const byLast=group.people.map(p=>p.profile.lastInteraction).filter(Boolean).sort().at(-1)||'';
  return {...group,nextPerson:next,last:byLast};
 }).sort((a,b)=>{
  const byName=a.account.name.localeCompare(b.account.name,'es');
  if(directorySort==='name')return byName;
  if(directorySort==='last')return (a.last||'9999').localeCompare(b.last||'9999')||byName;
  return prospectSortDate(a.nextPerson.profile.nextContact).localeCompare(prospectSortDate(b.nextPerson.profile.nextContact))||byName;
 });
}
const prospectTimingLabels={overdue:'Vencido',today:'Hoy',scheduled:'Programado',undated:'Sin fecha'};
function prospectTiming(date,reference=today()){
 if(!prospectValidDate(date))return 'undated';
 return date<reference?'overdue':date===reference?'today':'scheduled';
}
function prospectGroupMatchesTiming(group,reference){
 return !prospectTimingFilter||prospectTiming(group.nextPerson.profile.nextContact,reference)===prospectTimingFilter;
}
function prospectTimingOverview(groups,reference){
 const counts={overdue:0,today:0,scheduled:0,undated:0};
 for(const group of groups)counts[prospectTiming(group.nextPerson.profile.nextContact,reference)]++;
 return '<section class="prospect-overview" aria-label="Filtrar seguimientos por urgencia">'+Object.entries(counts).map(([key,count])=>
  button('prospect-timing','<span>'+prospectTimingLabels[key]+'</span><strong>'+count+'</strong>',
   'data-key="'+key+'" aria-pressed="'+(prospectTimingFilter===key)+'"','prospect-metric prospect-timing-'+key)).join('')+'</section>';
}
function prospectCompanyView(people){
 const allGroups=prospectCompanyGroups(people), reference=today();
 const groups=allGroups.filter(g=>prospectGroupMatchesTiming(g,reference));
 const visibleCount=groups.reduce((n,g)=>n+g.people.length,0);
 const action=(key,label,id,cls='')=>button(key,label,'data-id="'+esc(id)+'"',cls);
 const overview=prospectTimingOverview(allGroups,reference);
 const reset=prospectTimingFilter?button('prospect-timing','Quitar filtro de urgencia','data-key="all"','prospect-reset'):'';
 const summary='<div class="prospect-filter-summary"><p class="sub">'+groups.length+(groups.length===1?' empresa':' empresas')+' · '+visibleCount+(visibleCount===1?' contacto':' contactos')+' visibles'+(prospectTimingFilter?' · '+prospectTimingLabels[prospectTimingFilter]:'')+'</p>'+reset+'</div>';
 if(!groups.length)return overview+summary+blank('No hay empresas en esta selección.');
 return overview+summary+'<div class="prospect-companies">'+groups.map(({account,people,nextPerson,last})=>{
  const count=people.length+(people.length===1?' contacto visible':' contactos visibles');
  const due=nextPerson.profile.nextContact, timing=prospectTiming(due,reference);
  return '<article class="prospect-company"><div class="prospect-company-head"><div><h3>'+esc(account.name)+'</h3><p class="sub">'+esc(account.country||'Sin país')+' · '+count+'</p></div>'+
   '<span class="prospect-timing-badge prospect-timing-'+timing+'">'+prospectTimingLabels[timing]+'</span></div><div class="prospect-company-dates"><span><strong>Último contacto</strong> '+esc(last||'Sin registro')+'</span><span><strong>Próximo contacto</strong> '+esc(timing==='undated'?'Sin fecha':due)+'</span></div>'+
   '<div class="prospect-company-actions"><div><span class="sub">'+esc(timing==='undated'?'Contacto visible':'Próxima gestión con')+'</span> '+action('directory-edit',esc(nextPerson.name),nextPerson.directoryContactId,'contact-name-link')+' '+prospectStatusBadge(directoryProspectStatus(nextPerson))+'</div><div class="chips">'+
   action('directory-account-edit','Abrir cuenta',account.directoryAccountId)+action('contact-interaction','Registrar contacto',nextPerson.directoryContactId,'primary')+'</div></div>'+
   (people.length>1?'<details><summary>Ver '+esc(count)+'</summary><ul class="prospect-company-people">'+people.map(person=>'<li><span>'+action('directory-edit',esc(person.name),person.directoryContactId,'contact-name-link')+' '+prospectStatusBadge(directoryProspectStatus(person))+'</span><span class="sub">'+esc(person.profile.nextContact||'Sin fecha')+'</span>'+action('contact-interaction','Registrar contacto',person.directoryContactId)+'</li>').join('')+'</ul></details>':'')+'</article>';
 }).join('')+'</div>';
}
function directoryResults(people){
 return contactView==='prospects'&&prospectDisplay==='companies'?prospectCompanyView(people):directoryTable(people);
}
function daysWithoutContact(r){const last=r.profile.lastInteraction;if(!last)return 'Sin registro';const days=Math.floor((Date.parse(today()+'T12:00Z')-Date.parse(last+'T12:00Z'))/86400000);return Number.isFinite(days)&&days>=0?(days===0?'Hoy':days+' días'):'Fecha por revisar';}
let contactPage=0,previousContactFilter='';
document.addEventListener('click',e=>{
 const pageButton=e.target.closest('[data-contact-page]');
 if(!pageButton)return;
 contactPage=Number(pageButton.dataset.contactPage);
 directoryRefreshResults();
 $('directory-results')?.scrollIntoView({block:'start'});
});
function directoryTable(people){
 const key=JSON.stringify([directoryFilters,directorySort,contactView]);
 if(previousContactFilter!==key){contactPage=0;previousContactFilter=key;}
 const size=100,pages=Math.ceil(people.length/size);
 contactPage=Math.max(0,Math.min(contactPage,pages-1));
 const controls=pages>1?'<div class="contact-pages"><button type="button" data-contact-page="'+(contactPage-1)+'" '+(!contactPage?'disabled':'')+'>Anterior</button> Página '+(contactPage+1)+' de '+pages+' <button type="button" data-contact-page="'+(contactPage+1)+'" '+(contactPage+1>=pages?'disabled':'')+'>Siguiente</button><small>La selección general y los filtros incluyen todas las páginas.</small></div>':'';
 return people.length?controls+'<p class="sub">'+people.length+' contactos</p><div class="scroll"><table class="directory-compact-table"><thead><tr><th><input type="checkbox" id="directory-select-all" aria-label="Seleccionar todos los contactos filtrados" title="Seleccionar todos los filtrados"'+(people.every(r=>selectedDirectoryContacts.has(r.directoryContactId))?' checked':'')+'></th><th>Contacto</th><th>Cuenta</th><th>Email</th><th>Estado</th><th>Último contacto</th><th>Próximo contacto</th><th></th></tr></thead><tbody>'+people.slice(contactPage*size,(contactPage+1)*size).map(r=>'<tr><td><input type="checkbox" data-contact-select="'+esc(r.directoryContactId)+'" aria-label="'+esc('Seleccionar '+r.name)+'"'+(selectedDirectoryContacts.has(r.directoryContactId)?' checked':'')+'></td><td>'+button('directory-edit',esc(r.name),'data-id="'+esc(r.directoryContactId)+'"','contact-name-link')+(r.projects.length?'<small class="contact-age">'+esc(r.projects.join(' · '))+'</small>':'')+(directoryFilters.project==='froam'&&froamDirectoryField(r,'froamTeam')?'<small class="contact-age">'+esc([froamDirectoryField(r,'froamTeam'),froamDirectoryField(r,'froamTeamCountry'),froamDirectoryField(r,'froamSport')].filter(Boolean).join(' · '))+'</small>':'')+'</td><td>'+esc(r.account.name)+'</td><td>'+esc(r.email||'—')+'</td><td>'+prospectStatusBadge(directoryProspectStatus(r))+contactBusiness(r)+'</td><td>'+esc(r.profile.lastInteraction||'Sin registro')+(r.profile.lastInteraction?'<small class="contact-age">'+esc(daysWithoutContact(r))+'</small>':'')+'</td><td>'+esc(r.profile.nextContact||'—')+'</td><td>'+button('contact-interaction','Registrar contacto','data-id="'+esc(r.directoryContactId)+'"')+'</td></tr>').join('')+'</tbody></table></div>':blank('No hay contactos en esta selección.');}

function showDirectoryContact(id){if(!directoryReady)return;const row=directoryState.contacts.find(c=>c.id===id),account=directoryState.accounts.find(a=>a.id===row?.account_id);directoryEditing=row||null;const data=row?.data||{},effective=directoryRelationships().find(r=>r.directoryContactId===id)?.profile||relationshipProfile(account?.data||{});const assigned=data.assignedProjectId||(!row&&directoryFilters.project==='froam'&&contactProjectOptions().some(([key])=>key==='froam')?'froam':'');const froamLink=Boolean(row&&directoryState.links.some(l=>l.active&&l.contactId===row.id&&l.project==='FROAM'));let dialog=$('directory-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='directory-dialog';document.body.append(dialog);}const physical=[['firstName','Nombre'],['lastName','Apellidos'],['role','Cargo'],['department','Departamento'],['email','Email','email'],['phone','Teléfono','tel'],['mobile','Móvil','tel']];dialog.innerHTML='<h2>'+(row?'Contacto independiente':'Nuevo contacto')+'</h2><form id="directory-form" data-froam-link="'+froamLink+'"><div class="fields"><label><span data-froam-label="account">Cuenta</span><select name="account" id="directory-account">'+opts(directoryState.accounts.map(a=>[a.id,a.data.name]),account?.id||'','Crear cuenta nueva')+'</select></label><div class="wide" id="directory-new-account"'+(account?' hidden':'')+'><div class="fields"><label>Nombre de la cuenta<input name="accountName"'+(!account?' required':'')+'></label><label><span data-froam-label="accountCountry">País</span><input name="accountCountry"'+(!account?' required':'')+'></label><label data-froam-commercial>Tipo de organismo<select name="accountEntity">'+opts(entityTypes,'','Seleccionar')+'</select></label><label data-froam-commercial>Provincia<input name="accountProvince"></label><label data-froam-commercial>Comunidad Autónoma<input name="accountCommunity"></label>'+directoryMunicipalityField()+'</div></div>'+'<label>Proyecto asignado (opcional)<select name="assignedProjectId">'+opts(contactProjectOptions(data.assignedProjectId),assigned,'Sin proyecto')+'</select></label>'+froamContactFields(data)+physical.map(([k,label,type])=>'<label'+(['role','department'].includes(k)?' data-froam-commercial':'')+'><span data-froam-label="'+k+'">'+label+'</span><input name="'+k+'" type="'+(type||'text')+'" value="'+esc(k==='firstName'?(Object.hasOwn(data,'firstName')?data.firstName:data.name||''):data[k]||'')+'"></label>').join('')+'</div><label>Estado del contacto<select name="prospectStatus">'+opts(prospectStatuses,contactProspectStatus(data))+'</select></label><label>Estado de email<select name="emailCampaignStatus">'+opts(emailCampaignStatuses,data.emailCampaignStatus||'Pendiente de revisar')+'</select></label><details id="directory-contact-rel" open><summary>Relación comercial general</summary>'+relationshipFields(effective)+'</details><p class="sub">Puedes cambiar la asignación más adelante. Tus vínculos con otras fichas no cambian.</p><p class="error" role="alert"></p><div class="chips"><button type="submit" class="primary">Guardar contacto</button>'+button('directory-close','Cerrar')+(row?button('directory-new-opportunity','Crear oportunidad','data-id="'+esc(row.id)+'" data-froam-commercial')+button('directory-history','Ver historial','data-id="'+row.id+'"')+button('directory-contact-trash','Enviar a la papelera','data-id="'+esc(row.id)+'"','danger'):'')+'</div><div class="directory-history"></div></form>'+(row?'<details><summary>Cuentas vinculadas</summary>'+linkedRecords(row.id).filter(d=>d.kind==='client').map(d=>'<div class="record">'+button('directory-open-source',esc(d.name),'data-id="'+esc(d.id)+'"')+' '+esc(d.project)+'</div>').join('')+'</details>':'');if(row){dialog.querySelector('[name=account]').disabled=true;dialog.insertAdjacentHTML('beforeend',(data.lastCampaignExportAt?'<p class="sub">Última exportación a campaña: <strong>'+esc(csvExportDate(data.lastCampaignExportAt))+'</strong></p>':'')+contactJourney(row));}syncFroamContactForm(dialog.querySelector('#directory-form'),true);initContactSearch();dialog.showModal();}
document.addEventListener('submit',async e=>{if(e.target.id!=='directory-form')return;e.preventDefault();const f=e.target,save=f.querySelector('[type=submit]');save.disabled=true;try{const account=directoryState.accounts.find(a=>a.id===f.elements.account.value),original=directoryEditing?.data||{},data={...original};for(const k of ['firstName','lastName','role','department','email','phone','mobile'])data[k]=f.elements[k].value.trim();data.name=[data.firstName,data.lastName].filter(Boolean).join(' ');const assigned=f.elements.assignedProjectId.value;if(assigned&&!contactProjectOptions(original.assignedProjectId).some(([id])=>id===assigned))throw Error('Selecciona un proyecto disponible.');if(assigned)data.assignedProjectId=assigned;else delete data.assignedProjectId;if(f.dataset.froam==='true'){for(const [k,,type,len] of froamFields){const value=f.elements[k].value.trim();if(value.length>len)throw Error('El dato supera la longitud admitida.');if(type==='url'&&value&&!froamContactURL(value))throw Error('El formulario debe usar una dirección HTTPS válida.');if(value)data[k]=value;else delete data[k];}}data.emailCampaignStatus=f.elements.emailCampaignStatus.value;const duplicate=directoryEditing&&normalizeContactEmail(data.email)===normalizeContactEmail(directoryEditing.data.email)?[]:contactEmailMatches(data.email,directoryEditing?.id);if(duplicate.length){showContactSuggestions(f,duplicate,true);throw Error('Ese email ya existe. Abre el contacto existente; no se ha creado otro.');}const initial=JSON.parse(f.querySelector('.relationship-fields').dataset.originalProfile),profile=relationshipRead(f);if(relationshipProfileChanged(initial,profile))Object.assign(data,profile,{profileUpdatedAt:new Date().toISOString()});applyProspectStatus(data,f.elements.prospectStatus.value,original);await crmConnection.request('rpc/crm_directory_save',{method:'POST',body:JSON.stringify({p_account_id:account?.id||null,p_contact_id:directoryEditing?.id||null,p_account_version:account?.version??-1,p_contact_version:directoryEditing?.version??-1,p_account:account?null:{name:f.elements.accountName.value.trim(),country:f.elements.accountCountry.value.trim(),entityType:f.elements.accountEntity.value||(f.dataset.froam==='true'?'Asociación':''),province:f.elements.accountProvince.value.trim(),autonomousCommunity:f.elements.accountCommunity.value.trim(),...(f.dataset.froam==="true"?{}:directoryLocation(f))},p_contact:data})});$('directory-dialog').close();directoryEditing=null;await load();toast('Contacto guardado'+(assigned?' · '+contactProjectName(assigned):''));}catch(error){f.querySelector('.error').textContent=error.message;save.disabled=false;}});

function directoryRefreshResults(){
 const status=document.querySelector('[data-directory-filter="status"]');
 if(status)status.innerHTML=opts(directoryStatusOptions(),directoryFilters.status||'','Todos');
 if($('directory-results'))$('directory-results').innerHTML=directoryResults(directoryBaseSelection());updateDirectoryExportCount();}

function showDirectoryAccount(id){const a=directoryState.accounts.find(a=>a.id===id)||(!id?{id:null,version:-1,data:{}}:null);if(!a)return;directoryEditing={account:a};let dialog=$('directory-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='directory-dialog';document.body.append(dialog);}dialog.innerHTML='<h2>Cuenta independiente</h2><form id="directory-account-form"><div class="fields">'+[['name','Cuenta'],['country','País'],['sector','Sector / actividad'],['province','Provincia'],['autonomousCommunity','Comunidad Autónoma'],['entityType','Tipo de organismo'],['department','Departamento']].map(([key,label])=>'<label>'+label+'<input name="'+key+'" value="'+esc(a.data[key]||'')+'"'+(['name','country'].includes(key)?' required':'')+'></label>').join('')+directoryMunicipalityField(a.data)+'</div>'+relationshipFields(a.data)+'<p class="error" role="alert"></p><div class="chips"><button class="primary" type="submit">Guardar cuenta</button>'+button('directory-close','Cerrar')+(a.id?button('directory-history','Ver historial','data-id="'+a.id+'"'):'')+'</div><div class="directory-history"></div></form>';dialog.showModal();}
document.addEventListener('submit',async e=>{if(e.target.id!=='directory-account-form')return;e.preventDefault();const f=e.target,save=f.querySelector('[type=submit]');save.disabled=true;try{const a=directoryEditing.account,data={...a.data};for(const key of ['name','country','sector','province','autonomousCommunity','entityType','department'])data[key]=f.elements[key].value.trim();
 if(f.elements.directoryMunicipality.value.trim())Object.assign(data,directoryLocation(f));
 else if(municipalityByCode(a.data.municipalityCode)){delete data.municipality;delete data.municipalityCode;}
 const profile=relationshipRead(f);if(relationshipProfileChanged(a.data,profile))Object.assign(data,profile,{profileUpdatedAt:new Date().toISOString()});await crmConnection.request('rpc/crm_directory_save',{method:'POST',body:JSON.stringify({p_account_id:a.id,p_account_version:a.version,p_contact_id:null,p_contact_version:-1,p_account:data,p_contact:null})});$('directory-dialog').close();directoryEditing=null;await load();toast('Cuenta independiente guardada');}catch(error){f.querySelector('.error').textContent=error.message;save.disabled=false;}});

function directoryChooseProjectAccount(f){
 const select=f?.elements.accountId,a=directoryState.accounts.find(x=>x.id===editor?.data.directoryAccountId);
 if(!select||!a||select.value)return;
 const ids=new Set(directoryState.links.filter(l=>l.active&&l.accountId===a.id).map(l=>l.recordId));
 const candidates=entries('client').map(r=>r.data).filter(d=>(ids.has(d.id)||d.directoryAccountId===a.id)&&sourceCompany(d)===a.id&&d.project===f.elements.project.value&&(f.elements.opportunityPurpose.value!=='collaboration'||isPartnerAccount(d)));
 if(candidates.length===1&&Array.from(select.options).some(o=>o.value===candidates[0].id)){
  select.value=candidates[0].id;select.dispatchEvent(new Event('change',{bubbles:true}));return;
 }
 const m=municipalityByCode(a.data.municipalityCode)|| (a.data.country==='España'&&a.data.municipality&&municipalityMatch(a.data.municipality));
 if(m&&f.elements.municipalitySearch&&!f.elements.municipalityCode.value){
  f.elements.municipalityNotApplicable.checked=false;
  selectMunicipality(m[0]);syncMunicipalityVisibility();
 }
 showDirectoryBinding(select,a,candidates.length);
}
function showDirectoryBinding(select,a,count){
 const label=select.closest('label');
 let hint=label.querySelector('.directory-binding');
 if(!hint){hint=document.createElement('small');hint.className='directory-binding';label.append(hint);}
 hint.textContent='Directorio · '+a.data.name+(count>1?' · Hay varias fichas. Elige la del proyecto.':' · Cuenta vinculada. No hace falta crear otra.');
 const input=label.querySelector('.smart-query');
 if(input){input.value='';input.placeholder='Ficha del proyecto (opcional)';input.setCustomValidity('');}
}
function directoryMunicipalityField(data={}){
 const m=municipalityByCode(data.municipalityCode)||(data.country==='España'&&data.municipality&&municipalityMatch(data.municipality));
 return '<label data-froam-commercial>Buscar municipio en España<input name="directoryMunicipality" list="directory-towns" autocomplete="off" placeholder="Escribe el municipio" value="'+esc(m?municipalityLabel(m):'')+'"><datalist id="directory-towns"></datalist></label>';
}
function directoryLocation(f){
 const value=f.elements.directoryMunicipality.value.trim();
 if(!value)return {};
 const m=municipalityMatch(value);
 if(!m)throw Error('Selecciona un municipio de la lista o deja el campo vacío.');
 const country=(f.elements.accountCountry||f.elements.country).value.trim();
 if(normalizeMunicipality(country)!=='espana')throw Error('Comprueba el país del municipio seleccionado.');
 return {municipalityCode:m[0],municipality:m[1],province:m[2],autonomousCommunity:m[3],municipalityNotApplicable:false};
}
document.addEventListener('input',e=>{
 const input=e.target;if(input.name!=='directoryMunicipality')return;
 const q=normalizeMunicipality(input.value),list=$('directory-towns');
 list.replaceChildren(...(q.length<2?[]:(window.crmMunicipalities?.municipalities||[]).filter(m=>normalizeMunicipality(municipalityLabel(m)).includes(q)).slice(0,40).map(m=>new Option(municipalityLabel(m),municipalityLabel(m)))));
 const m=q&&municipalityMatch(input.value);if(!m)return;
 const f=input.form.elements;
 (f.accountProvince||f.province).value=m[2];(f.accountCommunity||f.autonomousCommunity).value=m[3];
 (f.accountCountry||f.country).value||='España';
 if((f.accountEntity||f.entityType).value==='Ayuntamiento')(f.accountName||f.name).value||=municipalAccountName(m);
});




function showGlobalFinder(){let dialog=$('global-finder');if(!dialog){dialog=document.createElement('dialog');dialog.id='global-finder';document.body.append(dialog);}dialog.innerHTML='<div class="dialog-head"><h2>Buscar en el CRM</h2>'+button('global-close','Cerrar')+'</div><label>Cuenta, contacto u oportunidad<input id="global-query" type="search" placeholder="Escribe al menos dos letras"></label><div id="global-results"></div>';dialog.showModal();$('global-query').focus();}
document.addEventListener('input',e=>{if(e.target.id!=='global-query')return;const q=relationshipNormalize(e.target.value);if(q.length<2){$('global-results').textContent='Escribe al menos dos letras';return;}const matches=[];for(const r of rows){const d=r.data;if(!['client','opportunity','license'].includes(d.kind))continue;if(relationshipNormalize([d.name,d.project,...readContacts(d).map(c=>[c.name,c.email,c.phone].join(' '))].join(' ')).includes(q))matches.push(button('global-open',esc(d.name)+' <small>'+esc(d.project||'')+'</small>','data-id="'+esc(d.id)+'"'));}if(directoryReady)for(const r of directoryRelationships()){if(relationshipNormalize([r.name,r.email,r.phone,r.kind==='contact'?r.account.name:''].join(' ')).includes(q))matches.push(button(r.kind==='contact'?'global-contact':'global-account',esc(r.name)+' <small>'+esc(r.kind==='contact'?'Contacto':'Cuenta independiente')+'</small>','data-id="'+esc(r.directoryContactId||r.directoryAccountId)+'"'));}$('global-results').innerHTML=matches.slice(0,40).join('')||'<p>Sin resultados</p>';});

function syncRetailScope(){
 const f=$('editor'),box=$('retail-scope-fields');if(!f||!box)return;
 const enabled=isRetail({sector:f.elements.sector?.value})&&f.elements.opportunityPurpose?.value!=='collaboration';
 box.closest('section').hidden=!enabled;
 if(enabled&&!f.elements.retailScope.value)f.elements.retailScope.value='Por definir';
 const some=enabled&&f.elements.retailScope?.value==='Algunas sucursales';
 const branches=f.elements.retailBranches;if(branches){branches.closest('label').hidden=!some;branches.required=some;branches.placeholder='Ej. Sucursal Centro, Norte y Sur';}
 if(enabled&&!f.elements.beneficiaryCollective.value.trim())f.elements.beneficiaryCollective.value='Personal de tiendas';
 const total=f.elements.retailPotentialBranchCount,current=f.elements.retailBranchCount;if(total)total.min=current?.value||'1';
 let note=$('retail-scope-note');if(!note){note=document.createElement('p');note.id='retail-scope-note';note.className='sub retail-scope-note';box.after(note);}note.hidden=!enabled;
 const n=Number(current?.value)||0,p=Number(total?.value)||0,users=f.elements.operationUsers?.value,potential=f.elements.potentialUsers?.value;
 note.textContent=[n?n+' sucursales actuales':'',p?p+' sucursales potenciales en total':'',users?users+' usuarios de la operación':'',potential?potential+' usuarios potenciales en total':''].filter(Boolean).join(' · ')||'Los totales potenciales incluyen el alcance actual.';
 if(enabled&&f.elements.operationUsers)f.elements.operationUsers.closest('label').childNodes[0].textContent='Usuarios de las sucursales de esta operación';
 else if(f.elements.operationUsers)f.elements.operationUsers.closest('label').childNodes[0].textContent='Usuarios a vender';
}
function validateRetailScope(d){
 if(!['client','opportunity'].includes(d.kind)||!isRetail(d)||isCollaboration(d))return;
 if(!['Por definir','Todas las sucursales','Algunas sucursales'].includes(d.retailScope))d.retailScope='Por definir';
 if(d.retailScope==='Algunas sucursales'&&!String(d.retailBranches||'').trim())throw Error('Indica las sucursales seleccionadas.');
 for(const k of ['retailBranchCount','retailPotentialBranchCount'])if(value(d[k])&&(!Number.isSafeInteger(Number(d[k]))||Number(d[k])<1))throw Error('El número de sucursales debe ser un entero positivo.');
 if(value(d.retailBranchCount)&&value(d.retailPotentialBranchCount)&&Number(d.retailPotentialBranchCount)<Number(d.retailBranchCount))throw Error('Las sucursales potenciales totales deben incluir las actuales.');
 if(value(d.potentialUsers)&&value(d.operationUsers)&&Number(d.potentialUsers)<Number(d.operationUsers))throw Error('Los usuarios potenciales totales deben incluir los de esta operación.');
}

const normalizeContactEmail=v=>String(v||'').trim().toLowerCase();
function contactEmailMatches(email,except){const key=normalizeContactEmail(email);return key?directoryState.contacts.filter(c=>c.id!==except&&normalizeContactEmail(c.data.email)===key):[];}
function validateContactEmails(d){
 if(!['client','opportunity'].includes(d.kind)||!directoryReady)return;
 const seen=new Set();for(const c of d.contacts||[]){const email=normalizeContactEmail(c.email);if(!email)continue;
 const stored=directoryState.contacts.find(r=>r.id===c.directoryContactId),unchanged=stored&&normalizeContactEmail(stored.data.email)===email;
 if(seen.has(email))throw Error('Hay dos contactos con el mismo email en esta ficha. Reutiliza uno solo.');seen.add(email);if(unchanged)continue;
 const matches=contactEmailMatches(email,c.directoryContactId);if(matches.length)throw Error('Ese email ya existe. Pulsa «Usar en esta ficha» en la sugerencia del contacto.');}
}
function contactSearchText(v){return relationshipNormalize(v).replace(/\s+/g,' ').trim();}
let contactSearchSequence=0;
function initContactSearch(){
 for(const select of document.querySelectorAll('select[data-existing-contact],select[name="accountId"],select[name="clientId"],select[name="sourcePartnerId"],#directory-account,select[data-directory-filter="account"]')){
  if(select.dataset.smartReady||select.disabled)continue;select.dataset.smartReady='true';
  const box=document.createElement('div');box.className='smart-combo';box._select=select;
  const input=document.createElement('input');input.type='search';input.autocomplete='off';input.className='smart-query';input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-expanded','false');
  input.setAttribute('aria-label',select.closest('label')?.firstChild?.textContent?.trim()||'Buscar');input.placeholder=select.matches('[data-existing-contact]')?'Buscar nombre, email, teléfono o cuenta…':'Escribe el nombre de la cuenta…';
  const results=document.createElement('div');results.className='smart-results';results.id='smart-results-'+(++contactSearchSequence);results.setAttribute('role','listbox');results.hidden=true;input.setAttribute('aria-controls',results.id);
  box.append(input,results);select.before(box);select.classList.add('smart-select-native');select.tabIndex=-1;
  if(select.name==='accountId'&&!select.value&&editor?.data.directoryAccountId){
   const linked=directoryState.accounts.find(a=>a.id===editor.data.directoryAccountId);
   if(linked)showDirectoryBinding(select,linked,0);
  }
  if(select.value)input.value=select.selectedOptions[0]?.textContent||'';
  select.addEventListener('change',()=>{input.value=select.value?select.selectedOptions[0]?.textContent||'':'';input.setCustomValidity('');});
 }
}
function smartResults(input){
 const box=input.closest('.smart-combo'),select=box?._select;if(!select||select.disabled)return;
 const query=contactSearchText(input.value),list=box.querySelector('.smart-results');
 const options=[],terms=query.split(' ');
 for(const option of select.options){
  if(!option.value||option.disabled)continue;
  const label=option.textContent;
  if(option._label!==label){option._label=label;option._normalized=contactSearchText(label);}
  if(query&&!terms.every(t=>option._normalized.includes(t)))continue;
  options.push(option);
  if(options.length>20)break;
 }
 list.innerHTML=options.slice(0,20).map((o,i)=>'<button type="button" role="option" id="'+list.id+'-'+i+'" data-smart-option="'+esc(o.value)+'">'+esc(o.textContent)+'</button>').join('');
 if(options.length>20)list.insertAdjacentHTML('beforeend','<p>Hay más resultados; concreta la búsqueda.</p>');
 if(!options.length)list.innerHTML='<p>Sin coincidencias.</p>';
 if(select.name==='accountId'&&directoryReady&&!editor.row&&query.length>=2){
  const company=editor.data.directoryAccountId;
  const matches=directoryState.accounts.filter(a=>(!company||company===a.id)&&terms.every(t=>contactSearchText(a.data.name).includes(t))).slice(0,8);
  if(matches.length&&!options.length)list.replaceChildren();
  for(const a of matches)list.insertAdjacentHTML('beforeend','<button type="button" role="option" data-use-directory="'+esc(a.id)+'">'+esc(a.data.name)+' · Directorio</button>');
 }
 const canCreate=select.id==='directory-account'||select.name==='accountId'||select.matches('[data-existing-contact]');
 if(canCreate&&!(select.name==='accountId'&&editor?.data.directoryAccountId))list.insertAdjacentHTML('beforeend','<button type="button" role="option" data-smart-create>'+esc(select.matches('[data-existing-contact]')?'Crear nuevo contacto':select.name==='accountId'?'Usar como cuenta nueva':'Crear cuenta nueva')+'</button>');
 else list.insertAdjacentHTML('afterbegin','<button type="button" role="option" data-smart-option="">'+esc(select.options[0]?.textContent||'Sin seleccionar')+'</button>');
 list.hidden=false;input.setAttribute('aria-expanded','true');box.dataset.activeIndex='-1';
}
function closeSmartSearch(){for(const box of document.querySelectorAll('.smart-combo')){box.querySelector('.smart-results').hidden=true;box.querySelector('.smart-query').setAttribute('aria-expanded','false');box.querySelector('.smart-query').removeAttribute('aria-activedescendant');}}
function showContactSuggestions(container,matches,duplicate=false){
 let panel=container.querySelector(':scope > .contact-suggestions');if(!panel){panel=document.createElement('div');panel.className='contact-suggestions wide';panel.setAttribute('aria-live','polite');const fields=container.querySelector(':scope > .fields');if(fields)fields.after(panel);else container.append(panel);}
 panel.innerHTML=matches.length?'<strong>'+esc(duplicate?'Este email ya existe':'Contactos existentes')+'</strong>'+matches.slice(0,8).map(c=>{const a=directoryState.accounts.find(a=>a.id===c.account_id);return '<div class="contact-suggestion"><span>'+esc(c.data.name||c.data.email)+'<small>'+esc((a?.data.name||'Cuenta')+' · '+(c.data.email||'Sin email'))+'</small></span><button type="button" data-contact-open="'+esc(c.id)+'">Abrir existente</button>'+(container.classList.contains('contact-edit-row')&&(!contactAccountContext()||contactAccountContext()===c.account_id)?'<button type="button" data-contact-use="'+esc(c.id)+'">Usar en esta ficha</button>':'')+'</div>';}).join(''):'';panel.hidden=!matches.length;
}
function suggestContacts(input){
 if(!directoryReady)return;const row=input.closest('.contact-edit-row'),f=input.closest('#directory-form');if(!row&&!f)return;
 const container=row||f,original=row?JSON.parse(row.dataset.originalContact||'{}'):directoryEditing||{},except=row?original.directoryContactId:original.id;
 const first=row?row.querySelector('[data-contact="name"]').value:f.elements.firstName.value,last=row?row.querySelector('[data-contact="lastName"]').value:f.elements.lastName.value,email=row?row.querySelector('[data-contact="email"]').value:f.elements.email.value;
 const duplicate=contactEmailMatches(email,except),q=contactSearchText((input.name==='email'||input.dataset.contact==='email')?email:first+' '+last);
 const scope=row&&contactAccountContext();
 const candidates=scope?availablePeople(scope):directoryState.contacts;
 const matches=duplicate.length?duplicate:q.length>=2?candidates.filter(c=>c.id!==except&&q.split(' ').every(t=>contactSearchText((c.data.name||'')+' '+(c.data.email||'')+' '+(directoryState.accounts.find(a=>a.id===c.account_id)?.data.name||'')).includes(t))):[];
 showContactSuggestions(container,matches,Boolean(duplicate.length));
}
document.addEventListener('focusin',e=>{if(e.target.matches('.smart-query'))smartResults(e.target);});
document.addEventListener('input',e=>{
 if(e.target.matches('.smart-query')){const select=e.target.closest('.smart-combo')._select;select.value='';e.target.setCustomValidity(e.target.value.trim()?'Selecciona una sugerencia o crea una cuenta/contacto.':'');smartResults(e.target);return;}
 if(e.target.matches('.contact-edit-row [data-contact="name"],.contact-edit-row [data-contact="lastName"],.contact-edit-row [data-contact="email"],#directory-form [name="firstName"],#directory-form [name="lastName"],#directory-form [name="email"]'))suggestContacts(e.target);
 if(e.target.matches('#directory-form [name="accountName"]')){const select=$('directory-account'),box=select.previousElementSibling;if(box?.classList.contains('smart-combo')){const input=box.querySelector('.smart-query');input.value=e.target.value;smartResults(input);}}
});
document.addEventListener('keydown',e=>{
 if(!e.target.matches('.smart-query'))return;const input=e.target,box=input.closest('.smart-combo'),list=box.querySelector('.smart-results');
 if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeSmartSearch();return;}
 if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();if(list.hidden)smartResults(input);const buttons=[...list.querySelectorAll('button')];if(!buttons.length)return;let n=Number(box.dataset.activeIndex||-1);n=(n+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;box.dataset.activeIndex=String(n);buttons.forEach((b,i)=>b.setAttribute('aria-selected',String(i===n)));if(!buttons[n].id)buttons[n].id=list.id+'-choice-'+n;input.setAttribute('aria-activedescendant',buttons[n].id);buttons[n].scrollIntoView?.({block:'nearest'});}
 if(e.key==='Enter'&&!list.hidden){e.preventDefault();const buttons=[...list.querySelectorAll('button')],n=Number(box.dataset.activeIndex||-1);if(n>=0)buttons[n]?.click();}
});
document.addEventListener('click',e=>{
 const directoryButton=e.target.closest('[data-use-directory]');
 if(directoryButton){
  const f=$('editor'),a=directoryState.accounts.find(x=>x.id===directoryButton.dataset.useDirectory);
  if(!a||editor.row)return;
  editor.data={...editor.data,directoryAccountId:a.id};
  for(const k of ['name','country','entityType','sector'])if(f.elements[k]&&!f.elements[k].value)f.elements[k].value=a.data[k]||'';
  if(f.elements.organisation&&!f.elements.organisation.value)f.elements.organisation.value=a.data.name;
  directoryChooseProjectAccount(f);closeSmartSearch();return;
 }
 const option=e.target.closest('[data-smart-option],[data-smart-create]');if(option){const box=option.closest('.smart-combo'),select=box._select,input=box.querySelector('.smart-query'),typed=input.value.trim();
  if(option.hasAttribute('data-smart-option')){select.value=option.dataset.smartOption;select.dispatchEvent(new Event('change',{bubbles:true}));}
  else{select.value='';select.dispatchEvent(new Event('change',{bubbles:true}));if(select.id==='directory-account'){select.form.elements.accountName.value=typed;select.form.elements.accountName.focus();}else if(select.name==='accountId'){if(typed)select.form.elements.name.value=typed;select.form.elements.name.focus();}else{const list=$('contact-editor-list');list.insertAdjacentHTML('beforeend',contactEditorRow({firstName:typed.includes('@')?'':typed,email:typed.includes('@')?typed:''}));list.lastElementChild.querySelector('[data-contact="name"]').focus();}}
  input.setCustomValidity('');closeSmartSearch();return;
 }
 const open=e.target.closest('[data-contact-open]');if(open){showDirectoryContact(open.dataset.contactOpen);return;}
 const use=e.target.closest('[data-contact-use]');if(use){const row=use.closest('.contact-edit-row'),picker=$('editor')?.querySelector('[data-existing-contact]'),c=directoryState.contacts.find(c=>c.id===use.dataset.contactUse),current=contactAccountContext();
  if(!picker||!c)return;if(current&&current!==c.account_id){toast('Este contacto pertenece a otra cuenta. Ábrelo para revisar su cuenta.');return;}
  const primary=row.querySelector('[data-primary-contact]')?.checked;const count=$('contact-editor-list').children.length;picker.value=c.id;picker.dispatchEvent(new Event('change',{bubbles:true}));
  const selected=[...$('contact-editor-list').querySelectorAll('[data-original-contact]')].find(el=>JSON.parse(el.dataset.originalContact||'{}').directoryContactId===c.id);
  if(selected){if(primary)selected.querySelector('[data-primary-contact]').checked=true;if(row!==selected)row.remove();}return;
 }
 if(!e.target.closest('.smart-combo')&&!e.target.matches('#directory-form [name="accountName"]'))closeSmartSearch();
});
document.addEventListener('invalid',e=>{if(e.target.classList?.contains('smart-select-native'))e.target.previousElementSibling?.querySelector('.smart-query')?.focus();},true);
const contactSearchObserver=new MutationObserver(()=>initContactSearch());contactSearchObserver.observe(document.body,{childList:true,subtree:true});initContactSearch();

function suggestAccountName(input){
 if(!directoryReady)return;const form=input.form,isSource=form?.id==='editor',isDirectory=form?.id==='directory-account-form';if(!isDirectory&&(!isSource||editor?.row||!['client','opportunity'].includes(editor?.data.kind)))return;
 let panel=input.closest('label').querySelector('.account-name-suggestions');if(!panel){panel=document.createElement('div');panel.className='account-name-suggestions';input.after(panel);}
 const q=contactSearchText(input.value),except=isDirectory?directoryEditing?.account?.id:editor?.data.directoryAccountId;
 const accounts=q.length>=2?directoryState.accounts.filter(a=>a.id!==except&&q.split(' ').every(t=>contactSearchText(a.data.name).includes(t))).slice(0,8):[];
 panel.innerHTML=accounts.map(a=>'<button type="button" data-account-name-choice="'+esc(a.id)+'">'+esc(a.data.name)+'<small>'+esc(a.data.country||'Sin país')+'</small></button>').join('');panel.hidden=!accounts.length;
}
document.addEventListener('input',e=>{if(e.target.matches('#editor input[name="name"],#directory-account-form input[name="name"]'))suggestAccountName(e.target);});
document.addEventListener('click',e=>{const button=e.target.closest('[data-account-name-choice]');if(!button)return;const a=directoryState.accounts.find(a=>a.id===button.dataset.accountNameChoice);if(!a)return;if(button.closest('#directory-account-form')){showDirectoryAccount(a.id);return;}const f=$('editor');if(!f)return;
 const source=directoryState.links.map(l=>get(l.recordId)?.data).find(d=>d?.kind==='client'&&d.project===f.elements.project.value&&directoryState.links.some(l=>l.recordId===d.id&&!l.contactId&&l.accountId===a.id));
 if(editor.data.kind==='client'&&source){showEditor(get(source.id));return;}
 editor.data={...editor.data,directoryAccountId:a.id};f.elements.name.value=a.data.name;for(const key of ['country','entityType','province','autonomousCommunity','marketSector'])if(f.elements[key]&&a.data[key])f.elements[key].value=a.data[key];if(f.elements.organisation)f.elements.organisation.value=a.data.name;if(f.elements.municipalityNotApplicable)f.elements.municipalityNotApplicable.checked=a.data.entityType!=='Ayuntamiento';if(editor.data.kind==='opportunity')directoryChooseProjectAccount(f);syncMunicipalityVisibility();button.closest('.account-name-suggestions').hidden=true;toast('Cuenta existente seleccionada. Puedes elegir su contacto.');});

function directoryExportRows(){const seen=new Set(),result=[];for(const r of directorySelection()){if(!selectedDirectoryContacts.has(r.directoryContactId)||outreachBlocked(r)||directoryCampaignStatus(r)!=='Apto para campaña')continue;const email=normalizeContactEmail(r.email);if(!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||seen.has(email))continue;seen.add(email);const d=contactLinks().people.get(r.directoryContactId).data;result.push([d.firstName||(!d.lastName?d.name:'' )||'',d.lastName||'',email,r.account.name,d.role||'',r.department||'',r.account.country,r.account.province,r.account.autonomousCommunity,directoryAccountSector(r),r.profile.lastInteraction,r.profile.nextContact,r.source]);}return result;}
function directoryExportCSV(){const cell=v=>'"'+String(v??'').replace(/^(\s*)([=+@\t\r-])/,'$1\'$2').replace(/"/g,'""')+'"';return [['Nombre','Apellidos','Email','Cuenta','Cargo','Departamento','País','Provincia','Comunidad Autónoma','Sector','Última interacción','Próximo contacto','Fuente'],...directoryExportRows()].map(row=>row.map(cell).join(';')).join('\r\n');}
function updateDirectoryExportCount(){const el=$('directory-export-count'),bulk=$('campaign-bulk-open');if(!el&&!bulk)return;const n=directorySelection().filter(r=>selectedDirectoryContacts.has(r.directoryContactId)).length;if(el)el.textContent=n+' contactos seleccionados';if(bulk)bulk.disabled=!n;}
let campaignBulkReview=null;
const campaignBulkStatus={ready:'Se marcará como apto',already:'Ya apto',blocked:'Baja o No contactar',invalid:'Sin email válido',duplicate:'Email duplicado',unavailable:'No disponible'};
const campaignBulkExcluded={already:'ya aptos',blocked:'bajas o No contactar',invalid:'sin email válido',duplicate:'duplicados',unavailable:'no disponibles'};
function campaignBulkRequest(action,ids,reviewed){
 return crmConnection.request('rpc/crm_csv_campaign_eligibility',{method:'POST',
  body:JSON.stringify({p_action:action,p_ids:ids,...(reviewed?{p_reviewed:reviewed}:{})})})
  .catch(e=>{if(['PGRST202','42883'].includes(e.code))throw Error('Activa esta función ejecutando la consulta 40 en el Supabase del CRM.');throw e;});
}
function closeCampaignBulkReview(){
 if(campaignBulkReview?.saving)return;
 $('campaign-bulk-dialog')?.close();campaignBulkReview=null;
}
async function openCampaignBulkReview(){
 if(!directoryReady||!crmConnection.isSignedIn?.())return;
 const ids=directorySelection().filter(r=>selectedDirectoryContacts.has(r.directoryContactId)).map(r=>r.directoryContactId);
 if(!ids.length){toast('Selecciona al menos un contacto visible de la lista.');return;}
 if(ids.length>2000){toast('Selecciona como máximo 2000 contactos en cada lote.');return;}
 let dialog=$('campaign-bulk-dialog');
 if(!dialog){
  dialog=document.createElement('dialog');dialog.id='campaign-bulk-dialog';
  dialog.setAttribute('aria-labelledby','campaign-bulk-title');
  dialog.addEventListener('cancel',e=>{if(campaignBulkReview?.saving)e.preventDefault();else campaignBulkReview=null;});
  document.body.append(dialog);
 }
 const state={saving:false,ready:[]};campaignBulkReview=state;
 const heading='<h2 id="campaign-bulk-title">Marcar seleccionados como aptos</h2>';
 dialog.innerHTML=heading+'<p role="status">Comprobando '+ids.length+' contactos…</p>'+button('campaign-bulk-close','Cancelar');
 if(!dialog.open)dialog.showModal();
 try{
  const review=await campaignBulkRequest('preview',ids);
  if(campaignBulkReview!==state||!dialog.open)return;
  state.ready=review.filter(r=>r.status==='ready');
  const excluded=Object.entries(campaignBulkExcluded).map(([k,label])=>[review.filter(r=>r.status===k).length,label]).filter(([n])=>n)
    .map(([n,label])=>n+' '+label).join(' · ');
  const sorted=[...review].sort((a,b)=>Number(b.status==='ready')-Number(a.status==='ready')||a.account.localeCompare(b.account,'es')||a.name.localeCompare(b.name,'es'));
  dialog.innerHTML=heading+'<form id="campaign-bulk-form"><p><strong>'+state.ready.length+' de '+review.length+' seleccionados</strong> se marcarán como aptos.</p>'+
    (excluded?'<p class="sub">Sin cambios: '+esc(excluded)+'.</p>':'')+
    '<p class="sub">Esto solo cambia el estado de email. No envía correos ni registra interacciones.</p>'+
    '<ul class="csv-campaign-list campaign-bulk-list" aria-label="Detalle de los contactos">'+sorted.map(r=>'<li class="record"><div><strong>'+esc(r.name)+'</strong><p class="sub">'+esc([r.account,r.email].filter(Boolean).join(' · '))+'</p></div><small>'+esc(campaignBulkStatus[r.status]||'No disponible')+'</small></li>').join('')+'</ul>'+
    (state.ready.length?'<label class="campaign-bulk-check"><input type="checkbox" name="reviewed" required> He revisado el lote y confirmo que estos destinatarios pueden recibir la campaña.</label>':'')+
    '<p class="error" role="alert"></p><div class="chips">'+button('campaign-bulk-close',state.ready.length?'Cancelar':'Cerrar')+
    (state.ready.length?'<button class="primary" type="submit" disabled>Marcar '+state.ready.length+' como aptos</button>':'')+'</div></form>';
 }catch(e){if(campaignBulkReview===state&&dialog.open)dialog.innerHTML=heading+'<p class="error" role="alert">'+esc(e.message)+'</p>'+button('campaign-bulk-close','Cerrar');}
}
document.addEventListener('change',e=>{
 if(e.target.matches('#campaign-bulk-form [name=reviewed]')){
  e.target.form.querySelector('[type=submit]').disabled=!e.target.checked||campaignBulkReview?.saving===true;
 }
});
document.addEventListener('submit',async e=>{
 if(e.target.id!=='campaign-bulk-form')return;
 e.preventDefault();
 const f=e.target,state=campaignBulkReview;
 if(!state||state.saving||!state.ready.length||!f.elements.reviewed?.checked||!crmConnection.isSignedIn?.())return;
 state.saving=true;
 const error=f.querySelector('.error');error.textContent='';
 f.querySelectorAll('input,button').forEach(el=>el.disabled=true);
 const reviewed=state.ready.map(r=>({id:r.id,version:r.version,account_version:r.account_version,email:r.email}));
 try{
  const result=await campaignBulkRequest('apply',reviewed.map(r=>r.id),reviewed);
  if(campaignBulkReview!==state||!crmConnection.isSignedIn?.())return;
  state.saving=false;closeCampaignBulkReview();await load();toast(result.updated+' contactos marcados como aptos. No se ha enviado nada.');
 }catch(err){
  if(campaignBulkReview!==state||!f.isConnected)return;
  error.textContent=err.message;
  f.querySelectorAll('input,button').forEach(el=>el.disabled=false);
  f.elements.reviewed.checked=false;f.querySelector('[type=submit]').disabled=true;
 }finally{state.saving=false;}
});

function exportDirectoryContacts(){
 if(!directoryReady)return;const visible=directorySelection(),selected=visible.filter(r=>selectedDirectoryContacts.has(r.directoryContactId));if(!visible.length){toast('No hay contactos en esta vista.');return;}
 directoryExportContext={visible:visible.map(r=>r.directoryContactId),selected:selected.map(r=>r.directoryContactId),saving:false,pauses:null,project:null};
 let dialog=$('contact-export-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='contact-export-dialog';dialog.addEventListener('cancel',e=>{if(directoryExportContext?.saving)e.preventDefault();else directoryExportContext=null;});document.body.append(dialog);}
 dialog.innerHTML='<h2>Exportar contactos</h2><form id="contact-export-form"><div class="fields"><label>Qué contactos<select name="scope"><option value="selected"'+(!selected.length?' disabled':' selected')+'>Seleccionados ('+selected.length+')</option><option value="filtered"'+(!selected.length?' selected':'')+'>Todos los resultados filtrados ('+visible.length+')</option></select></label><label>Finalidad<select name="purpose"><option value="work">Listado de trabajo</option><option value="campaign">Campaña de email</option></select></label></div><fieldset class="contact-export-fields"><legend>Qué datos incluir</legend>'+contactExportFields.map(([key,label])=>'<label><input type="checkbox" name="columns" value="'+key+'"'+(['firstName','lastName','email','account','country',...(directoryFilters.project==='froam'?['froamTeam','froamTeamCountry','froamSport']:[])].includes(key)?' checked':'')+'> '+esc(key==='country'&&directoryFilters.project==='froam'?'País de la peña':label)+'</label>').join('')+'</fieldset><div class="export-work-options"><label><input type="checkbox" name="deduplicate"> Un registro por email</label><label><input type="checkbox" name="includeBlocked"> Incluir «No contactar» y bajas · solo listado interno</label></div><div class="csv-campaign-options" hidden><label>Proyecto de la campaña<select name="campaignProject">'+opts(contactProjectOptions(),directoryFilters.project||'', 'Elegir proyecto')+'</select></label><label class="csv-campaign-name">Nombre de la campaña<input name="campaignName" maxlength="120" placeholder="Ej. FROAM · Peñas de España"></label><label>Tipo de campaña<select name="strategy59">'+opts(campaignKinds59,'','Sin clasificar')+'</select></label><p class="sub">Se guarda la fecha de exportación. El envío se registra después, en Campañas guardadas.</p></div><p id="contact-export-rules" class="sub"></p><p id="contact-export-summary" role="status"></p><p id="contact-export-error" class="error" role="alert"></p><div class="chips"><button type="submit" class="primary">Descargar CSV</button>'+button('contact-export-close','Cancelar')+'</div></form>';
 updateContactExportDialog();dialog.showModal();
}

document.addEventListener('change',e=>{if(e.target.dataset.contactSelect){if(e.target.checked)selectedDirectoryContacts.add(e.target.dataset.contactSelect);else selectedDirectoryContacts.delete(e.target.dataset.contactSelect);updateDirectoryExportCount();}if(e.target.id==='directory-select-all'){for(const r of directorySelection()){if(e.target.checked)selectedDirectoryContacts.add(r.directoryContactId);else selectedDirectoryContacts.delete(r.directoryContactId);}directoryRefreshResults();}});
function showContactInteraction(id){
 const c=directoryState.contacts.find(c=>c.id===id),a=directoryState.accounts.find(a=>a.id===c?.account_id);if(!c||!a)return;contactInteraction={contact:c,account:a,saving:false};
 let dialog=$('contact-interaction-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='contact-interaction-dialog';document.body.append(dialog);}
 const previous=contactProspectStatus(c.data),status=['Sin contactar','Por clasificar'].includes(previous)?'Contactado · sin respuesta':previous,initials=(c.data.name||c.data.email||'C').split(' ').filter(Boolean).slice(0,2).map(p=>p[0]).join('').toUpperCase();
 dialog.innerHTML='<header class="interaction-dialog-head"><div><span class="interaction-eyebrow">Seguimiento</span><h2>Registrar contacto</h2></div>'+button('interaction-close','×','aria-label="Cerrar registro"','interaction-close')+'</header><div class="interaction-person"><span class="interaction-avatar">'+esc(initials)+'</span><div><strong>'+esc(c.data.name||c.data.email)+'</strong><span>'+esc(a.data.name)+'</span><small>'+esc(c.data.email||'Sin email')+'</small></div></div><form id="contact-interaction-form"><fieldset class="interaction-type-options"><legend>Qué has hecho</legend>'+[['Email enviado','✉'],['Llamada realizada','☎'],['Reunión','◷'],['Respuesta recibida','✓']].map(([type,icon],i)=>'<label><input type="radio" name="type" value="'+esc(type)+'"'+(!i?' checked':'')+'><span><b aria-hidden="true">'+icon+'</b>'+esc(type)+'</span></label>').join('')+'</fieldset><div class="interaction-fields"><label>Fecha de la gestión<input type="date" name="date" required max="'+today()+'" value="'+today()+'"></label><label>Resultado<select name="prospectStatus">'+opts(prospectStatuses.filter(v=>!['Sin contactar','Por clasificar'].includes(v)),status)+'</select></label></div><label>Proyecto de esta interacción<select name="interactionProject">'+opts(contactProjectOptions(),directoryFilters.project||'','Sin proyecto indicado')+'</select></label><label class="interaction-note">Nota · opcional<textarea name="note" rows="3" placeholder="Qué has enviado, hablado o acordado…"></textarea></label><section class="interaction-next"><h3>Próximo contacto</h3><div class="interaction-next-controls"><label>Fecha<input type="date" name="next" value="'+esc(c.data.nextContact||'')+'"></label><div class="chips">'+[['3','En 3 días'],['7','En 1 semana'],['month','En 1 mes'],['none','Sin fecha']].map(([key,label])=>button('interaction-next-date',label,'data-key="'+key+'"')).join('')+'</div></div></section><p class="error" role="alert"></p><footer class="interaction-footer">'+button('interaction-close','Cancelar')+'<button class="primary" type="submit">Guardar seguimiento</button></footer></form>';
 syncInteractionStatus();dialog.showModal();
}
function syncInteractionStatus(){const f=$('contact-interaction-form');if(!f)return;const blocked=f.elements.prospectStatus.value==='No contactar';f.querySelector('.interaction-next').hidden=blocked;if(blocked)f.elements.next.value='';}
document.addEventListener('change',e=>{const f=e.target.closest('#contact-interaction-form');if(!f)return;if(e.target.name==='prospectStatus'){f.dataset.resultChosen='true';syncInteractionStatus();}if(e.target.name==='type'&&!f.dataset.resultChosen&&['Reunión','Respuesta recibida'].includes(e.target.value)&&f.elements.prospectStatus.value!=='No contactar')f.elements.prospectStatus.value='En conversación';});
document.addEventListener('submit',async e=>{
 if(e.target.id!=='contact-interaction-form')return;e.preventDefault();const f=e.target,state=contactInteraction;if(!state||state.saving||!crmConnection.isSignedIn?.())return;
 const date=f.elements.date.value;if(!date||date>today()){f.querySelector('.error').textContent='Indica una fecha válida que no sea futura.';return;}
 const c=state.contact,a=state.account,status=f.elements.prospectStatus.value;if(!prospectStatuses.includes(status)){f.querySelector('.error').textContent='Selecciona un resultado.';return;}
 state.saving=true;f.querySelectorAll('input,select,textarea,button').forEach(el=>el.disabled=true);f.querySelector('.error').textContent='';
 const data={...c.data,contactInteractions:[...(Array.isArray(c.data.contactInteractions)?c.data.contactInteractions:[]),{id:crypto.randomUUID(),projectId:f.elements.interactionProject.value,date,type:f.elements.type.value,status,note:f.elements.note.value.trim(),recordedAt:new Date().toISOString()}],lastInteraction:date>(c.data.lastInteraction||'')?date:c.data.lastInteraction,nextContact:status==='No contactar'?'':f.elements.next.value,profileUpdatedAt:new Date().toISOString()};applyProspectStatus(data,status,c.data);
 try{await crmConnection.request('rpc/crm_directory_save',{method:'POST',body:JSON.stringify({p_account_id:a.id,p_account_version:a.version,p_account:null,p_contact_id:c.id,p_contact_version:c.version,p_contact:data})});$('contact-interaction-dialog').close();contactInteraction=null;await load();toast('Seguimiento guardado');}
 catch(error){f.querySelector('.error').textContent=error.message;f.querySelectorAll('input,select,textarea,button').forEach(el=>el.disabled=false);}
 finally{state.saving=false;}
});




const contactExportFields=[['firstName','Nombre'],['lastName','Apellidos'],['email','Email'],['account','Cuenta'],['phone','Teléfono'],['role','Cargo'],['department','Departamento'],['country','País'],['province','Provincia'],['community','Comunidad Autónoma'],['sector','Sector'],['last','Última interacción'],['lastCampaignExport','Última exportación a campaña'],['days','Días sin contacto'],['next','Próximo contacto'],['source','Fuente'],['campaign','Estado de email'],['status','Estado del contacto'],['froamTeam','Equipo'],['froamTeamCountry','País del equipo'],['froamSport','Deporte'],['froamDirectForm','Formulario de la peña']];
function contactExportValue(r,key){const d=contactLinks().people.get(r.directoryContactId)?.data||{};return ({firstName:d.firstName||(!d.lastName?d.name:'')||'',lastName:d.lastName||'',email:normalizeContactEmail(r.email),account:r.account.name,phone:r.phone,role:d.role||'',department:r.department||'',country:r.account.country,province:r.account.province,community:r.account.autonomousCommunity,sector:directoryAccountSector(r),last:r.profile.lastInteraction,lastCampaignExport:csvExportDate(d.lastCampaignExportAt,true),days:r.profile.lastInteraction?daysWithoutContact(r):'',next:r.profile.nextContact,source:r.source,froamTeam:d.froamTeam,froamTeamCountry:d.froamTeamCountry,froamSport:d.froamSport,froamDirectForm:d.froamDirectForm,campaign:directoryCampaignStatus(r),status:directoryProspectStatus(r)})[key]||'';}
function campaignScopeWarning(people,project){
 const target=contactProjectName(project);
 let other=0,unassigned=0;
 for(const person of people){
  if(!person.projects?.length)unassigned++;
  else if(!person.projects.includes(target))other++;
 }
 return other||unassigned?'Contactos de otros proyectos: '+other+' · Sin proyecto: '+unassigned+'.':'';
}
function buildContactExport(options,context=directoryExportContext){
 if(!context)return {people:[],columns:[],total:0,excluded:0,csv:''};
 const ids=new Set(options.scope==='selected'?context.selected:context.visible),candidates=directorySelection().filter(r=>ids.has(r.directoryContactId)),seen=new Set();let held=0;
 const people=candidates.filter(r=>{const email=normalizeContactEmail(r.email),campaign=options.purpose==='campaign';if((campaign||!options.includeBlocked)&&outreachBlocked(r))return false;if(campaign&&(directoryCampaignStatus(r)!=='Apto para campaña'||!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return false;if(campaign&&context.pauses?.[r.directoryContactId]){held++;return false;}if(campaign&&csvContactNeedsPersonalFollowup(r))return false;if((campaign||options.deduplicate)&&email){if(seen.has(email))return false;seen.add(email);}return true;});
 const columns=contactExportFields.filter(([key])=>options.fields.includes(key)||options.purpose==='campaign'&&key==='email').map(([key,label])=>[key,key==='country'&&directoryFilters.project==='froam'?'País de la peña':label]);
 const csv=[columns.map(([,label])=>csvSafeCell(label)).join(';'),...people.map(r=>columns.map(([key])=>csvSafeCell(contactExportValue(r,key))).join(';'))].join('\r\n');
 return {people,columns,total:candidates.length,excluded:candidates.length-people.length,csv,held};
}
function readContactExportOptions(){const f=$('contact-export-form');return {scope:f.elements.scope.value,purpose:f.elements.purpose.value,fields:[...f.querySelectorAll('[name="columns"]:checked')].map(i=>i.value),includeBlocked:f.elements.includeBlocked.checked,deduplicate:f.elements.deduplicate.checked};}
function csvSafeCell(v){return '"'+String(v??'').replace(/^(\s*)([=+@\t\r-])/,'$1\'$2').replace(/"/g,'""')+'"';}
function csvContactNeedsPersonalFollowup(r){
 const d=contactLinks().people.get(r.directoryContactId)?.data||{};
 return !['','Sin contactar','Por clasificar','Contactado · sin respuesta'].includes(d.prospectStatus||'')||d.generalStatus==='Contactable más adelante'||
 (Array.isArray(d.contactInteractions)&&d.contactInteractions.some(a=>['Respuesta recibida','Reunión'].includes(a?.type)));
}
function downloadContactsCsv(csv,filename){
 const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');
 link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1200);
}
function updateContactExportDialog(){
 const f=$('contact-export-form'),state=directoryExportContext;if(!f||!state)return;
 const campaign=f.elements.purpose.value==='campaign',project=f.elements.campaignProject.value;
 f.querySelector('.export-work-options').hidden=campaign;f.querySelector('.csv-campaign-options').hidden=!campaign;
 f.elements.campaignName.required=campaign;f.elements.campaignProject.required=campaign;
 const email=f.querySelector('[name="columns"][value="email"]');if(campaign)email.checked=true;email.disabled=campaign;
 const plan=buildContactExport(readContactExportOptions(),state);
 const checking=campaign&&project&&(state.project!==project||!state.pauses);
 $('contact-export-rules').textContent=campaign?'Excluye bajas, duplicados, contactos en pausa o en seguimiento personal.':'Listado interno. Incluye contactos sin email y pendientes de revisar.';
 $('contact-export-summary').textContent=campaign&&!project?'Elige el proyecto para comprobar la selección.':
  checking?(state.pauseError||'Comprobando pausas para este proyecto…'):
  plan.people.length+' de '+plan.total+' contactos · '+plan.columns.length+' campos'+(plan.excluded?' · '+plan.excluded+' excluidos':'')+(plan.held?' ('+plan.held+' en pausa)':'');
 if(campaign&&project&&!checking)$('contact-export-summary').textContent+=' '+campaignScopeWarning(plan.people,project);
 const submit=f.querySelector('[type=submit]');submit.textContent=(campaign?'Guardar y exportar CSV · ':'Descargar CSV · ')+(checking||campaign&&!project?'':plan.people.length+' contactos');
 submit.disabled=state.saving||!plan.people.length||!plan.columns.length||Boolean(campaign&&(!project||checking));
}
async function refreshExportCampaignPauses(){
 const state=directoryExportContext,f=$('contact-export-form');if(!state||!f)return;
 const project=f.elements.campaignProject.value;
 if(f.elements.purpose.value!=='campaign'||!project){updateContactExportDialog();return;}

 const token={};state.token=token;state.project=project;state.pauses=null;state.pauseError='';
 updateContactExportDialog();
 try{
  const r=await csvCampaignRequest({p_action:'pauses',p_project:project});
  if(directoryExportContext!==state||state.token!==token)return;
  state.pauses=r;
 }catch(e){if(directoryExportContext!==state||state.token!==token)return;state.pauseError=e.message;}
 updateContactExportDialog();
}
document.addEventListener('change',e=>{if(e.target.closest('#contact-export-form')){if(['campaignProject','purpose'].includes(e.target.name))refreshExportCampaignPauses();else updateContactExportDialog();}});
function csvExportDate(value,iso=false){
 if(!value)return '';const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';
 const parts=Object.fromEntries(new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).map(p=>[p.type,p.value]));
 return iso?parts.year+'-'+parts.month+'-'+parts.day:parts.day+'/'+parts.month+'/'+parts.year;
}
function csvCampaignExportLabel(c){return c.exported_at?'CSV exportado el '+esc(csvExportDate(c.exported_at)):'Sin fecha de exportación registrada';}
async function csvCampaignRequest(args){
 try{return await crmConnection.request('rpc/crm_csv_campaigns_v2',{method:'POST',body:JSON.stringify(args)});}
 catch(error){
  if(error.status===403)throw Error('Acceso denegado en campañas v2 ('+args.p_action+' · 403). Comprueba la sesión y MFA. Si persiste, revisa los permisos de la función con el administrador.');
  if(error.code==='PGRST202'||String(error.message).includes('Could not find the function'))throw Error('No se encuentra la función de campañas v2. Comprueba la versión publicada y la consulta 42.');
  throw error;
 }
}
document.addEventListener('submit',async e=>{
 if(e.target.id!=='contact-export-form')return;e.preventDefault();
 const state=directoryExportContext,f=e.target;if(!state||state.saving||!crmConnection.isSignedIn?.())return;
 const opts=readContactExportOptions(),plan=buildContactExport(opts),error=$('contact-export-error');
 if(!plan.people.length||!plan.columns.length){error.textContent='Selecciona al menos un campo y contactos exportables.';return;}
 let kindFailed=false;const save=opts.purpose==='campaign',project=f.elements.campaignProject.value;
 if(save&&plan.people.length>2000){error.textContent='Selecciona como máximo 2000 contactos por campaña.';return;}
 if(save&&(!project||state.project!==project||!state.pauses)){error.textContent='Elige el proyecto y espera a que se comprueben las pausas.';return;}
 state.saving=true;error.textContent='';const submit=f.querySelector('[type=submit]');submit.disabled=true;
 try{
  if(save){
   const name=f.elements.campaignName.value.trim();if(!name)throw Error('Pon un nombre a la campaña.');
   const warning=campaignScopeWarning(plan.people,project);
   if(warning&&!confirm(warning+' ¿Incluirlos en la campaña de '+contactProjectName(project)+'?'))return;
   const recipients=plan.people.map(r=>({id:r.directoryContactId,email:normalizeContactEmail(r.email)}));
   const signature=JSON.stringify([name,project,recipients]);
   if(state.signature!==signature){state.signature=signature;state.campaignId=crypto.randomUUID();}
   const exportRecord=await csvCampaignRequest({p_action:'save_export',p_id:state.campaignId,p_name:name,p_recipients:recipients,p_project:project});
   if(!exportRecord?.exported_at)throw Error('No se pudo confirmar la fecha de exportación.');
   if(f.elements.strategy59.value)try{await replyRequest59({p_action:'kind',p_id:state.campaignId,p_value:f.elements.strategy59.value});}catch{kindFailed=true;}
  }
  if(directoryExportContext!==state||!crmConnection.isSignedIn?.())return;
  downloadContactsCsv(plan.csv,'KairuTech_contactos_'+today()+'.csv');
  $('contact-export-dialog').close();directoryExportContext=null;
  toast(kindFailed?'CSV guardado. Revisa el tipo en Campañas guardadas y la consulta 59.':save?'Exportación registrada · envío pendiente':plan.people.length+' contactos exportados.');
  if(save)try{await load();}catch{toast('Exportación registrada. Actualiza el CRM para ver la fecha en las fichas.');}
 }catch(err){if(error.isConnected)error.textContent=err.message;}
 finally{state.saving=false;if(f.isConnected&&directoryExportContext===state)updateContactExportDialog();}
});
const campaignKinds59=[['free','Promoción de licencia gratuita'],['new','Captación de nuevos clientes'],['expand','Ampliación de usuarios'],['partner','Captación de distribuidores'],['other','Otras acciones comerciales']];
const replyStates59=[['pending','Sin respuesta'],['positive','Interesada'],['active','Activada'],['negative','Rechazada']];
const response60=state=>state==='accepted'?'positive':state==='paid'?'active':state||'pending';
function replyRequest59(args){
 return crmConnection.request('rpc/kt_campaign59',{method:'POST',body:JSON.stringify(args)});
}
addEventListener('crm-locked',()=>$('csv-campaign-dialog')?.remove());
async function mountReplies59(box,c){
 const request=args=>replyRequest59({...args,p_id:c.id});
 let data;
 try{data=await request({p_action:'detail'});if(!data?.replies)throw Error('Datos no disponibles');}
 catch(e){box.textContent='Respuestas no disponibles. Revisa la consulta 59. '+e.message;return;}
 if(!box.isConnected||!crmConnection.isSignedIn())return;
 const config=data.config||{},replies=data.replies;
 const people=c.people.filter(r=>r.emails>0);
 box.innerHTML='<form class="kind59"><label>Tipo de campaña<select name="kind">'+opts(campaignKinds59,config.kind,'Sin clasificar')+'</select></label>'+
 '<label class="publish59"><input name="share" type="checkbox" '+(config.shared?'checked':'')+'> Compartir cifras agrupadas de esta campaña con todos los destinatarios del resumen de Zentynel, incluidas las próximas respuestas. Sin nombres ni correos.</label>'+
 '<button type="submit">Guardar tipo y visibilidad</button><small role="status"></small></form>'+
 '<details><summary>Respuestas · '+people.length+' contactos con envío confirmado</summary>'+
 (people.length?'<form class="reply59"><label>Buscar contacto<input type="search" name="query" placeholder="Nombre, cuenta o email"></label><label>Contacto<select name="person" required></select></label>'+
 '<label>Respuesta<select name="answer">'+opts(replyStates59,'pending')+'</select></label><label>Usuarios ofrecidos a la cuenta<input name="seats" type="number" min="1" max="10000000" step="1" placeholder="Sin dato"></label><small class="estimate59"></small>'+
 '<button type="submit" class="primary">Guardar respuesta</button><small role="status"></small></form><p class="sub">Interesada incluye la aceptación. Activada indica que la licencia ya está habilitada. No registra envíos ni cambia la pausa o el permiso de contacto. Si la persona solicita la baja, marca también «No contactar» en su ficha.</p>':'<p>Sin envíos confirmados por contacto. Descargar el CSV no confirma el envío.</p>')+'</details>';
 const kind=box.querySelector('.kind59'),form=box.querySelector('.reply59');
 function syncShare(){kind.querySelector('.publish59').hidden=c.project_id!=='zentynel'||kind.elements.kind.value!=='free';}
 kind.onchange=syncShare;syncShare();
 function save(f,build){
  f.onsubmit=async e=>{
   e.preventDefault();
   const msg=f.querySelector('[role=status]'),params=build();
   if(!params||f.hasAttribute('aria-busy'))return;
   if(params.p_shared&&!config.shared&&!confirm('¿Compartir las cifras de esta campaña con todos los destinatarios del resumen de Zentynel?'))return;
   f.setAttribute('aria-busy','true');msg.textContent='Guardando…';
   const controls=[...f.elements];controls.forEach(x=>x.disabled=true);
   try{
    const out=await request(params);
    if(!out?.revision)throw Error('No se pudo verificar el cambio.');
    if(params.p_action==='kind'){
     Object.assign(config,{revision:out.revision,shared:params.p_shared});kind.elements.share.checked=config.shared;
     msg.textContent='Tipo y visibilidad guardados.';
    }else{
     replies[params.p_contact]={state:params.p_value,seats:params.p_seats,revision:out.revision};
     fill(params.p_contact);msg.textContent='Respuesta guardada.';
    }
   }catch(err){msg.textContent=err.message;}
   finally{f.removeAttribute('aria-busy');controls.forEach(x=>x.disabled=false);}
  };
 }
 save(kind,()=>({p_action:'kind',p_value:kind.elements.kind.value,p_shared:!kind.querySelector('.publish59').hidden&&kind.elements.share.checked,p_revision:config.revision||0}));
 if(!form)return;
 const {person,query,answer,seats}=form.elements;
 function fill(selected=''){
  const q=normalizeMunicipality(query.value);
  const items=people.map(r=>[r.id,[r.name,r.account,r.email].filter(Boolean).join(' · ')+' · '+(replyStates59.find(([v])=>v===response60(replies[r.id]?.state))?.[1]||'')]).filter(([,label])=>normalizeMunicipality(label).includes(q));
  person.innerHTML=opts(items,selected,items.length?'Selecciona un contacto':'Sin coincidencias');refresh();
 }
 function refresh(){
  const item=replies[person.value];answer.value=response60(item?.state);seats.value=item?.seats??'';
  form.querySelector('[role=status]').textContent='';
  const aid=directoryState.contacts.find(r=>r.id===person.value)?.account_id;
  const matches=aid?entries('client').map(x=>x.data).filter(d=>projectIds[d.project]===c.project_id&&sourceCompany(d)===aid&&Number(d.potentialUsers)>0):[];
  form.querySelector('.estimate59').textContent=matches.length===1?'Potencial de la cuenta en este proyecto · '+matches[0].potentialUsers+' usuarios. Indica solo los ofrecidos.':'Si no conoces el número, déjalo vacío.';
 }
 query.oninput=()=>fill();person.onchange=refresh;fill();
 save(form,()=>({p_action:'reply',p_contact:person.value,p_value:replies[person.value]&&response60(replies[person.value].state)===answer.value?replies[person.value].state:answer.value,p_seats:seats.value?Number(seats.value):null,p_revision:replies[person.value]?.revision||0}));
}
function csvCampaignDialog(){
 let dialog=$('csv-campaign-dialog');
 if(!dialog){
  dialog=document.createElement('dialog');dialog.id='csv-campaign-dialog';dialog.setAttribute('aria-label','Campañas de email');document.body.append(dialog);
  dialog.addEventListener('click',e=>{
   const b=e.target.closest('button[data-csv]');if(!b||dialog.querySelector('[aria-busy=true]'))return;
   if(b.dataset.csv==='close')dialog.close();
   if(b.dataset.csv==='list')showCsvCampaigns();
   if(b.dataset.csv==='detail')showCsvCampaign(b.dataset.id);
   if(b.dataset.csv==='csv')exportCsvFollowup(dialog);
   if(b.dataset.csv==='all'||b.dataset.csv==='none'){
    dialog.querySelectorAll('input[name=recipient]:not(:disabled)').forEach(i=>i.checked=b.dataset.csv==='all');refreshCsvCampaignCount(dialog);
   }
  });
  dialog.addEventListener('cancel',e=>{if(dialog.querySelector('[aria-busy=true]'))e.preventDefault();});
  dialog.addEventListener('change',e=>{if(e.target.name==='recipient')refreshCsvCampaignCount(dialog);});
  dialog.addEventListener('submit',async e=>{
   if(e.target.id==='csv-campaign-confirm')await registerCsvCampaign(e);
   if(e.target.id==='csv-campaign-project')await assignCsvCampaignProject(e);
  });
 }
 if(!dialog.open)dialog.showModal();return dialog;
}
function csvCampaignHead(title,back=false){return '<header class="dialog-head"><h2>'+esc(title)+'</h2><button type="button" data-csv="'+(back?'list':'close')+'">'+(back?'Volver':'Cerrar')+'</button></header>';}
async function showCsvCampaigns(){
 if(!directoryReady||!crmConnection.isSignedIn?.())return;
 const d=csvCampaignDialog();d.innerHTML=csvCampaignHead('Campañas guardadas')+'<p class="sub">Cargando campañas…</p>';
 const initial=d.firstElementChild;
 try{
  const campaigns=await csvCampaignRequest({p_action:'list'});
  if(!d.open||d.firstElementChild!==initial)return;
  d.innerHTML=csvCampaignHead('Campañas guardadas')+'<p class="sub">Solo cuentan los emails enviados fuera del CRM y registrados después.</p>'+
    (campaigns.length?'<div class="csv-campaign-list">'+campaigns.map(c=>'<div class="record"><div><strong>'+esc(c.name)+'</strong><p class="sub">'+esc(c.project_name||'Falta asignar proyecto')+' · '+csvCampaignExportLabel(c)+'</p><p class="sub">'+esc(c.emails)+' emails · '+esc(c.reached)+' de '+esc(c.total)+' contactos · '+esc(c.batches)+' tandas</p></div><button type="button" data-csv="detail" data-id="'+esc(c.id)+'">Abrir campaña</button></div>').join('')+'</div>':'<p>Aún no hay campañas. En «Exportar contactos», elige «Campaña de email».</p>');
 }catch(e){if(d.open&&d.firstElementChild===initial)d.innerHTML=csvCampaignHead('Campañas guardadas')+'<p class="error" role="alert">'+esc(e.message)+'</p>';}
}
const csvCampaignReason={
 ineligible:'No disponible o ya no apto para esta campaña.',
 manual:'Seguimiento personal. Fuera de la campaña.',
 pause:'En pausa para este proyecto',
 today:'Ya tiene un envío registrado hoy.',
 limit:'Máximo de cuatro correos en esta campaña.'
};
async function showCsvCampaign(id,notice=''){
 const d=csvCampaignDialog();d.innerHTML=csvCampaignHead('Campañas guardadas',true)+'<p class="sub">Cargando selección…</p>';
 const initial=d.firstElementChild;
 try{
  const c=await csvCampaignRequest({p_action:'detail',p_id:id});if(!d.open||d.firstElementChild!==initial)return;
  d.csvCampaign=c;
  const title='<h3>'+esc(c.name)+'</h3><p class="sub">'+esc(c.project_name||'Sin proyecto')+' · '+csvCampaignExportLabel(c)+'</p>';
  const reached=c.people.filter(r=>r.emails>0).length,emails=c.people.reduce((sum,r)=>sum+r.emails,0);
  const stats='<p><strong>'+esc(emails+(c.legacy_total||0))+' emails</strong> · '+esc(reached)+' de '+esc(c.people.length)+' contactos · '+esc(c.batches.length)+' tandas</p>'+
   (c.legacy_total?'<p class="sub">Había '+esc(c.legacy_total)+' envíos registrados antes de esta actualización, sin detalle por contacto disponible.</p>':'')+
   (c.batches.length?'<details><summary>Historial de tandas</summary><ul>'+c.batches.map(b=>'<li>'+esc(csvExportDate(b.sent_on))+' · '+esc(b.emails)+' emails</li>').join('')+'</ul></details>':'');
  if(!c.project_id){
   d.innerHTML=csvCampaignHead('Campaña',true)+title+stats+'<form id="csv-campaign-project" data-id="'+esc(c.id)+'"><p class="sub">Esta campaña se creó antes de registrar el proyecto. Asígnalo para aplicar las pausas sin afectar a los demás.</p><label>Proyecto<select name="campaignProject" required>'+opts(contactProjectOptions(),'', 'Elegir proyecto')+'</select></label><p class="error" role="alert"></p><button class="primary" type="submit">Guardar proyecto</button></form>';
   return;
  }
  const eligible=c.people.filter(r=>!r.reason).length;
  d.innerHTML=csvCampaignHead('Campaña',true)+title+stats+
   (notice?'<p role="status">'+esc(notice)+'</p>':'')+
   '<section id="replies59">Cargando respuestas…</section>'+
   '<form id="csv-campaign-confirm" data-id="'+esc(c.id)+'"><p class="sub">Elige a quién vas a escribir para preparar otro CSV, o a quién ya escribiste para registrar una tanda. El CRM no envía correos.</p>'+
   '<div class="chips"><button type="button" data-csv="all"'+(eligible?'':' disabled')+'>Seleccionar aptos</button><button type="button" data-csv="none"'+(eligible?'':' disabled')+'>Quitar selección</button></div>'+
   '<div class="csv-campaign-list" role="group" aria-label="Destinatarios">'+
   c.people.map(r=>{
    const log=r.sent_dates?.map(x=>csvExportDate(x)).join(', ')||'Sin envíos';
    const reason=r.reason==='pause'?'En pausa hasta el '+csvExportDate(r.pause_until)+' para este proyecto.':csvCampaignReason[r.reason]||'';
    return '<label class="csv-campaign-person"><input type="checkbox" name="recipient" value="'+esc(r.id)+'"'+(r.reason?' disabled':'')+'><span><strong>'+esc(r.name)+'</strong><small>'+esc([r.account,r.email].filter(Boolean).join(' · '))+'</small><small>'+esc(r.emails)+' de 4 correos · '+esc(log)+'</small>'+(reason?'<small>'+esc(reason)+'</small>':'')+'</span></label>';
   }).join('')+'</div>'+
   '<p id="csv-campaign-count" role="status"></p><div class="chips"><button type="button" data-csv="csv" disabled>Descargar CSV de la selección</button></div>'+
   '<div class="fields"><label>Fecha real del envío<input required type="date" name="date" max="'+today()+'" value="'+today()+'"></label><label>Próximo contacto · opcional<input type="date" name="followUp" min="'+today()+'"></label></div>'+
   '<p class="sub">Tras cuatro correos en esta campaña, la persona queda en pausa durante tres meses para todo este proyecto.</p><p class="error" role="alert"></p>'+
   '<button type="submit" class="primary" disabled>Registrar tanda</button></form>';
  refreshCsvCampaignCount(d);mountReplies59(d.querySelector("#replies59"),c);
 }catch(e){if(d.open&&d.firstElementChild===initial)d.innerHTML=csvCampaignHead('Campaña',true)+'<p class="error" role="alert">'+esc(e.message)+'</p>';}
}
function csvCampaignSelected(f){return [...f.querySelectorAll('input[name=recipient]:checked:not(:disabled)')].map(i=>i.value);}
function refreshCsvCampaignCount(d){
 const f=d.querySelector('#csv-campaign-confirm');if(!f)return;
 const count=csvCampaignSelected(f).length;
 $('csv-campaign-count').textContent=count+(count===1?' contacto seleccionado':' contactos seleccionados');
 const b=f.querySelector('[type=submit]');b.textContent='Registrar '+count+(count===1?' envío':' envíos');b.disabled=!count;
 f.querySelector('[data-csv=csv]').disabled=!count;
}
function lockCsvCampaignForm(f){
 const controls=[...f.querySelectorAll('input:not(:disabled),button:not(:disabled),select:not(:disabled)')];
 controls.forEach(i=>i.disabled=true);f.setAttribute('aria-busy','true');
 return ()=>{controls.forEach(i=>i.disabled=false);f.removeAttribute('aria-busy');};
}
async function assignCsvCampaignProject(e){
 e.preventDefault();const f=e.target;
 if(f.getAttribute('aria-busy')==='true'||!crmConnection.isSignedIn?.())return;
 const project=f.elements.campaignProject.value;
 const err=f.querySelector('.error');err.textContent='';
 const unlock=lockCsvCampaignForm(f);
 try{await csvCampaignRequest({p_action:'assign_project',p_id:f.dataset.id,p_project:project});await showCsvCampaign(f.dataset.id);}
 catch(e){err.textContent=e.message;}finally{unlock();}
}
async function exportCsvFollowup(d){
 const f=d.querySelector('#csv-campaign-confirm');if(!f||!crmConnection.isSignedIn?.())return;
 const ids=csvCampaignSelected(f);if(!ids.length)return;
 const set=new Set(ids),rows=d.csvCampaign.people.filter(p=>set.has(p.id));
 const csv=[['Nombre','Email','Cuenta'],...rows.map(r=>[r.name,r.email,r.account])].map(line=>line.map(csvSafeCell).join(';')).join('\r\n');
 const err=f.querySelector('.error');err.textContent='';const unlock=lockCsvCampaignForm(f);
 try{
  const record=await csvCampaignRequest({p_action:'export_followup',p_id:f.dataset.id,p_contact_ids:ids});
  if(!d.open||!crmConnection.isSignedIn?.())return;
  downloadContactsCsv(csv,'KairuTech_campana_'+today()+'.csv');
  // Mantiene la selección a mano para registrar la misma tanda tras el envío externo.
  d.csvCampaign.exported_at=record.exported_at;
  const sub=d.querySelector('h3 + .sub');if(sub)sub.textContent=(d.csvCampaign.project_name||'')+' · CSV exportado el '+csvExportDate(d.csvCampaign.exported_at);
  toast('CSV de campaña exportado. No se ha registrado ningún envío.');
  await load();
 }catch(e){err.textContent=e.message;}finally{unlock();}
}
async function registerCsvCampaign(e){
 const f=e.target;e.preventDefault();
 if(f.getAttribute('aria-busy')==='true'||!crmConnection.isSignedIn?.())return;
 const ids=csvCampaignSelected(f);if(!ids.length)return;
 const err=f.querySelector('.error');err.textContent='';
 const date=f.elements.date.value,followUp=f.elements.followUp.value||null;
 if(!window.confirm('¿Confirmas que ya enviaste el correo a los '+ids.length+' contactos seleccionados el '+date+'? Se actualizará su historial.'))return;
 const signature=JSON.stringify([ids,date,followUp]);if(f.batchSignature!==signature){f.batchSignature=signature;f.batchId=crypto.randomUUID();}
 const unlock=lockCsvCampaignForm(f);
 try{
  const r=await csvCampaignRequest({p_action:'register',p_id:f.dataset.id,p_contact_ids:ids,p_date:date,p_follow_up:followUp,p_batch:f.batchId});
  if(!$('csv-campaign-dialog')?.open||!crmConnection.isSignedIn?.())return;
  await showCsvCampaign(f.dataset.id,r.registered+(r.registered===1?' envío registrado.':' envíos registrados.')+(r.paused?' '+r.paused+' en pausa para este proyecto.':''));
  await load();
 }catch(e){err.textContent=e.message;}finally{unlock();}
}

document.addEventListener('change',e=>{const key=e.target.dataset.relationship||e.target.dataset.contactProfile;if(key==='nextContact'){const wrapper=e.target.closest('.relationship-fields'),selector=e.target.hasAttribute('data-contact-profile')?'data-contact-profile':'data-relationship',last=wrapper?.querySelector('['+selector+'="lastInteraction"]'),original=JSON.parse(wrapper?.dataset.originalProfile||'{}');if(!last)return;if(e.target.value&&e.target.value!==String(original.nextContact||'')){last.value=today();wrapper.dataset.autoInteraction=today();}else if(wrapper.dataset.autoInteraction&&last.value===wrapper.dataset.autoInteraction){last.value=original.lastInteraction||'';delete wrapper.dataset.autoInteraction;}}});

function directoryContactTrashSection(){return '<section class="card"><h2>Contactos independientes</h2>'+(directoryContactTrashError?'<p class="error">'+esc(directoryContactTrashError)+'</p>':directoryContactTrash.length?'<div class="scroll"><table><thead><tr><th>Contacto</th><th>Cuenta</th><th>Recuperable hasta</th><th></th></tr></thead><tbody>'+directoryContactTrash.map(c=>'<tr><td>'+esc(c.name)+'</td><td>'+esc(c.account||'—')+'</td><td>'+esc(new Date(c.deleteAfter).toLocaleDateString('es-ES'))+'</td><td>'+button('directory-contact-restore',c.restorable?'Restaurar':'Plazo terminado','data-id="'+esc(c.id)+'" data-version="'+esc(c.version)+'"'+(c.restorable?'':' disabled'))+'</td></tr>').join('')+'</tbody></table></div>':blank('No hay contactos en la papelera.'))+'</section>';}
async function trashDirectoryContact(id,control){const c=directoryState.contacts.find(c=>c.id===id);if(!c)return;control.disabled=true;try{const preview=await crmConnection.request('rpc/crm_directory_contact_trash_preview',{method:'POST',body:JSON.stringify({p_id:id})});if(preview.version!==c.version)throw Error('El contacto ha cambiado. Actualiza la base antes de archivarlo.');const links=preview.links||[],names=links.slice(0,8).map(l=>'• '+l.name+(l.project?' · '+l.project:'')).join('\n');if(!confirm('Enviar a la papelera: '+preview.name+'\nCuenta: '+(preview.account||'—')+'\n'+(links.length?'\nVínculos ('+links.length+'):\n'+names+'\n':'')+'\nSe conservan las fichas vinculadas y su historial. Puedes restaurar este contacto durante 30 días.'))return;await crmConnection.request('rpc/crm_directory_contact_trash_move',{method:'POST',body:JSON.stringify({p_id:id,p_version:c.version})});$('directory-dialog')?.close();directoryEditing=null;selectedDirectoryContacts.delete(id);await load();toast('Contacto en la papelera · recuperable durante 30 días');}catch(error){toast(error.code==='PGRST202'?'Ejecuta la consulta 36 en Supabase.':error.message);}finally{if(control.isConnected)control.disabled=false;}}

function contactProspectStatus(data={}){if(data.generalStatus==='No contactar')return 'No contactar';if(prospectStatuses.includes(data.prospectStatus))return data.prospectStatus;if(data.generalStatus==='Contactable más adelante')return 'Retomar más adelante';return data.lastInteraction?'Por clasificar':'Sin contactar';}
function directoryProspectStatus(r){return r.account.profile.generalStatus==='No contactar'?'No contactar':contactProspectStatus(contactLinks().people.get(r.directoryContactId)?.data||{});}
function prospectStatusBadge(status){const style=status==='No contactar'?'blocked':status==='En conversación'?'conversation':status==='Contactado · sin respuesta'?'waiting':status==='Retomar más adelante'?'later':'neutral';return '<span class="prospect-status '+style+'">'+esc(status)+'</span>';}
function applyProspectStatus(data,status,previous={}){if(!prospectStatuses.includes(status))return;data.prospectStatus=status;if(status==='No contactar')data.generalStatus='No contactar';else if(status==='Retomar más adelante')data.generalStatus='Contactable más adelante';else if(previous.generalStatus==='No contactar'||previous.generalStatus==='Contactable más adelante')data.generalStatus='Activo';if(status!==previous.prospectStatus)data.profileUpdatedAt=new Date().toISOString();}
