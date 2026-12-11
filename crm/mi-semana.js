'use strict';
const KairuWeek=(()=>{
  const defaults={
    Winessense:{maturity:'pilot',metric:'qualified',target:12,window:90,hours:3,minimum:0},
    Zentynel:{maturity:'portfolio',trialEnabled:false,metric:'milestone',target:2,window:30,hours:5,minimum:0},
    Flowity:{maturity:'market',metric:'qualified',target:6,window:90,hours:3,minimum:0},
    FROAM:{maturity:'validation',metric:'tester',target:15,window:90,hours:2,minimum:0}
  };
  const labels={qualified:'Reuniones cualificadas celebradas',milestone:'Oportunidades con hito confirmado',tester:'Personas que completan el recorrido',intro:'Presentaciones realizadas',demo:'Demos celebradas',sale:'Ventas cerradas',renewal:'Renovaciones o ampliaciones cerradas',custom:'Otro resultado confirmado'};
  const statuses={more:'Puede merecer más tiempo',maintain:'Mantener el ritmo',tune:'Ajustar antes de dedicar más tiempo',reduce:'Reducir o renegociar',unknown:'Aún no sabemos'};
  const empty=()=>({startedAt:'',limit:12,remind:false,goals:{},goalHistory:{},tasks:[],logs:[],finance:{},dailyMoney:{},timer:null});
  const endp='crm_workbench';
  let data=empty(),version=null,phase='idle',fault='',epoch=0,saving=false,tab='plan',day='',planProject='',month='',editProject='',reportMode='week',reportProject='',reportWeeks=4,reportMetric='hours';
  const reportMetrics={hours:'Horas',results:'Resultados',money:'Dinero',return:'Rentabilidad'};
  const isOn=()=>typeof view!=='undefined'&&view==='mi-semana';
  const displayProject=p=>p==='Winessense'?'WineSense':p;
  const listProjects=()=>projects.filter(p=>!archivedProject(p)&&(p!=='FROAM'||froamRegistered()));
  const goodProject=p=>listProjects().includes(p);
  const baseGoal=p=>({maturity:'validation',metric:'milestone',target:3,window:90,hours:2,minimum:0,measure:'',validateMonths:3,trialEnabled:true,...defaults[p]});
  const goal=p=>resolveGoal(p,data.goals[p]);
  function resolveGoal(p,value){
    const g={...baseGoal(p),...value};
    const start=g.startedAt||data.startedAt||today();
    return {...g,validationStart:g.validationStart||(g.trialEnabled?start:''),
      reviewDate:g.reviewDate||(g.trialEnabled?plusMonths(g.validationStart||start,g.validateMonths||3):'')};
  }
  function goalAt(p,date){
    const cur=data.goals[p];
    if(cur&&(!cur.effectiveAt||cur.effectiveAt<=date))return resolveGoal(p,cur);
    const saved=(data.goalHistory[p]||[]).filter(g=>g.effectiveAt<=date).sort((a,b)=>a.effectiveAt.localeCompare(b.effectiveAt)).at(-1);
    return resolveGoal(p,saved);
  }
  const validationPending=(g,now=today())=>g.trialEnabled&&dateOK(g.validationStart)&&dateOK(g.reviewDate)&&now<g.reviewDate;
  const number=(v,min,max)=>Math.max(min,Math.min(max,Number.isFinite(Number(v))?Number(v):min));
  const duration=m=>m<60?Math.round(m)+' min':Math.floor(m/60)+' h'+(Math.round(m%60)?' '+Math.round(m%60)+' min':'');
  const dateOK=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&!isNaN(Date.parse(s+'T12:00Z'));
  const join=(...xx)=>xx.map(x=>String(x||'').trim()).filter(Boolean).join(' · ');
  function sync(force=false){
    if(!crmConnection.isSignedIn()||phase==='loading'||saving||(!force&&phase!=='idle'))return;
    phase='loading';fault='';const ticket=epoch;
    crmConnection.request(endp+'?select=version,state&limit=1').then(rr=>{
      if(ticket!==epoch||!crmConnection.isSignedIn())return;
      const r=rr?.[0];version=r?.version??null;
      data={...empty(),...(r?.state||{})};phase='ready';
      if(isOn()){refresh();notifyToday();}
    }).catch(e=>{
      if(ticket!==epoch)return;
      phase='failed';fault=['42P01','PGRST205','PGRST204'].includes(e.code)?'Falta instalar la consulta 38 de «Mi semana» en el Supabase del CRM.':e.message;
      if(isOn())refresh();
    });
  }
  async function save(change){
    if(phase!=='ready'||saving||!crmConnection.isSignedIn())return false;
    const candidate=structuredClone(data); if(!candidate.startedAt)candidate.startedAt=today();
    change(candidate);
    const ticket=epoch, existing=version!==null;
    const payload={state:candidate,version:existing?version+1:0};
    saving=true;
    try{
      const result=await crmConnection.request(endp+(existing?'?version=eq.'+version:''),{
        method:existing?'PATCH':'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(payload)
      });
      if(ticket!==epoch)return false;
      if(!result?.length){toast('Otra sesión guardó cambios. Actualiza «Mi semana» y vuelve a intentarlo.');return false;}
      data={...empty(),...result[0].state};version=result[0].version;return true;
    }catch(e){if(ticket===epoch)toast(e.message||'No se guardó el cambio.');return false;}
    finally{if(ticket===epoch)saving=false;}
  }
  const keyPart=s=>String(s||'').trim().normalize('NFD').replace(/\p{M}/gu,'').replace(/\s+/g,' ').toLowerCase();
  const tagMeeting=s=>/\b(reunion|demo|videollamada)\s+(confirmada|agendada|concertada)\b/.test(keyPart(s));
  function candidates(){ 
    const [mon,end]=week(), now=today(), all=[], unique=new Set(), entered=new Set(), valid=new Set(listProjects());
    const include=x=>{if(entered.has(x.key)||(!x.date||x.date>end)||!valid.has(x.project))return;entered.add(x.key);all.push(x);};
    const has=(p,s)=>p+'|'+s;
    const db=followupItems().filter(d=>valid.has(d.project)).sort((a,b)=>Number(b.kind==='opportunity')-Number(a.kind==='opportunity')||(a.nextDate||'9999').localeCompare(b.nextDate||'9999'));
    for(const d of db){
      if(d.kind==='opportunity'&&!active(d))continue;
      if(d.kind==='client'&&['No contactar','Baja','En pausa'].includes(d.generalStatus||d.clientStatus))continue;
      if(!dateOK(d.nextDate)||!d.nextDate||d.nextDate>end)continue;
      const action=String(d.next||'Revisar respuesta pendiente').trim(), base=d.accountId||d.clientId||d.id;
      const dedup=has(d.project,base)+'|'+keyPart(action);
      if(unique.has(dedup))continue;unique.add(dedup);unique.add(has(d.project,base)+'|'+d.nextDate);
      const fixed=tagMeeting(action)&&d.nextDate>=now;
      const advance=['Negociación','Propuesta','Renovación'].includes(d.stage);
      include({key:JSON.stringify(['crm',d.id,d.nextDate,keyPart(action)]),project:d.project,title:join(action,d.name),date:d.nextDate,minutes:fixed?45:advance?30:15,
        reason:fixed?'Reunión confirmada':d.nextDate<now?'Vencido en el CRM':advance?'Oportunidad avanzada':d.kind==='client'?'Seguimiento de cuenta':'Próximo paso del CRM',
        priority:fixed?0:d.nextDate<=now?1:advance||d.priority==='Alta'?2:3,fixed,record:d.id});
    }
    const contactGroups=new Map(),undated=new Map();
    if(directoryReady){
      const linked=new Map(directoryState.links.filter(l=>l.active&&l.recordId&&l.accountId).map(l=>[l.accountId,l.recordId]));
      for(const r of directoryRelationships()){
        if(r.kind!=='contact'||outreachBlocked(r))continue;
        const assigned=contactProjectName(directoryState.contacts.find(c=>c.id===r.directoryContactId)?.data?.assignedProjectId);
        const members=assigned?[assigned]:r.projects.length===1?r.projects:[];
        for(const p of members.filter(x=>valid.has(x))){
          const status=directoryProspectStatus(r),date=r.profile.nextContact||'';
          if(!date&&status==='Sin contactar'){undated.set(p,(undated.get(p)||0)+1);continue;}
          if(!dateOK(date)||date>end||status==='No contactar')continue;
          const root=linked.get(r.account.directoryAccountId);
          if(root&&unique.has(has(p,root)+'|'+date))continue;
          const k=JSON.stringify(['contactos',p,r.account.directoryAccountId,date]);
          const old=contactGroups.get(k);
          if(old){old.count++;continue;}
          contactGroups.set(k,{key:k,project:p,title:'Revisar contactos · '+r.account.name,date,minutes:15,reason:'Contacto con seguimiento fechado',priority:date<=now?2:4,count:1,contact:r.directoryContactId});
        }
      }
    }
    for(const item of contactGroups.values())include({...item,title:item.title+(item.count>1?' ('+item.count+')':'')});
    for(const [p,n] of undated)include({key:JSON.stringify(['lote',p,mon]),project:p,title:'Revisar tanda de prospectos',date:mon,minutes:25,priority:6,reason:n+(n===1?' contacto asignado sin fecha':' contactos asignados sin fecha')+' · un solo bloque'});
    for(const b of data.tasks)include({...b,reason:'Bloque añadido por ti',priority:2});
    const done=new Set(data.logs.filter(l=>l.key).map(l=>l.key));
    return all.filter(x=>!done.has(x.key)).sort((a,b)=>a.priority-b.priority||a.date.localeCompare(b.date)||a.title.localeCompare(b.title,'es'));
  }
  function planner(){
    const [mon,sun]=week(), now=today(), days=Array.from({length:5},(_,i)=>addDays(mon,i)); 
    const usable=days.filter(d=>d>=now);
    if(!usable.length)usable.push(now);
    const demand=candidates(), spent=data.logs.filter(l=>l.date>=mon&&l.date<=sun);
    const used=spent.reduce((n,x)=>n+(x.minutes||0),0), lim=Math.round(data.limit*60);
    const per={}; for(const l of spent)per[l.project]=(per[l.project]||0)+(l.minutes||0);
    const byDay=Object.fromEntries([...new Set([...days,...usable])].map(d=>[d,[]]));
    const move=[], planned={};let remaining=lim-used;
    const dailyCap=Math.max(30,Math.ceil(lim/5));
    const load=d=>byDay[d].reduce((n,x)=>n+x.minutes,0)+spent.filter(l=>l.date===d).reduce((n,x)=>n+(x.minutes||0),0);
    for(const a of demand){
      if(dueOnWeekend(a,days))byDay[a.date]??=[];
      let targetDay=a.fixed?a.date:'';
      const allowed=usable.filter(d=>d<=a.date);
      if(!targetDay){
        const choices=allowed.length?allowed:usable;
        targetDay=choices.find(d=>load(d)+a.minutes<=dailyCap)||choices.at(-1);
      }
      const projectCap=Math.round(goal(a.project).hours*60);
      if(!a.fixed&&(remaining<a.minutes||(a.priority>=3&&projectCap>0&&(per[a.project]||0)+(planned[a.project]||0)+a.minutes>projectCap))){move.push(a);continue;}
      byDay[targetDay]??=[];byDay[targetDay].push(a);remaining-=a.minutes;planned[a.project]=(planned[a.project]||0)+a.minutes;
    }
    return {days:Object.keys(byDay).sort(),byDay,move,demand,planned,used,over:Math.max(0,-remaining)};
  }
  const dueOnWeekend=(a,days)=>a.fixed&&!days.includes(a.date);
  function rangeStats(p,from,to,metric=goal(p).metric){
    const rr=data.logs.filter(x=>x.project===p&&x.date>=from&&x.date<=to);
    const minutes=rr.reduce((n,x)=>n+(x.minutes||0),0);
    const seen=new Set();
    const results=rr.reduce((n,x)=>{
      if(x.metric!==metric)return n;
      if(x.source&&seen.has(x.source+'|'+metric))return n;
      if(x.source)seen.add(x.source+'|'+metric);
      return n+(x.count||0);
    },0);
    return {minutes,results,missing:rr.filter(x=>x.minutes==null&&!x.completionOnly).length,logged:rr.length};
  }
  function signal(p,next,asOf=today()){
    const g=goalAt(p,asOf), now=asOf, baseFrom=addDays(now,1-g.window), loaded=g.startedAt||data.startedAt;
    const trial=g.trialEnabled&&dateOK(g.validationStart)&&dateOK(g.reviewDate)&&g.reviewDate>g.validationStart;
    const through=trial&&now>=g.reviewDate?addDays(g.reviewDate,-1):now;
    const from=trial?g.validationStart:baseFrom, s=rangeStats(p,from,through,g.metric);
    const roll=closedPeriods(p,4,asOf===today()?lastClosed():asOf);
    const rate=roll.every(w=>w.rate!==null)?roll.reduce((n,w)=>n+w.f.invoiced-(w.f.cost??0),0)/roll.reduce((n,w)=>n+w.hours,0):null;
    const days=trial?Math.max(1,Math.round((Date.parse(g.reviewDate+'T12:00Z')-Date.parse(g.validationStart+'T12:00Z'))/86400000)):g.window;
    const meta={s,g,from,rate,days,trial,asOf};
    if(validationPending(g,now))return {...meta,key:'unknown',why:'Validación en curso hasta el '+short(g.reviewDate)+'. El cierre semanal no decide si continuar.'};
    const floorMissing=g.minimum>0&&rate===null;
    if(!dateOK(loaded)||(!trial&&loaded>baseFrom)||!s.logged||s.missing||floorMissing)return {...meta,key:'unknown',why:s.missing?'Hay bloques sin tiempo confirmado.':floorMissing?'Faltan horas o facturación en alguna de las cuatro semanas cerradas.':'Aún no hay un periodo completo con el baremo vigente.'};
    const ratio=s.results/g.target, spentCap=g.hours*60*days/7;
    const within=spentCap===0||s.minutes<=spentCap;
    if(ratio>=1&&within&&(rate===null||rate>=g.minimum))return {...meta,key:next?'more':'maintain',why:next?'Objetivo cumplido dentro del tiempo previsto; hay un siguiente paso concreto.':'Objetivo cumplido; no reservaría más horas sin un siguiente paso claro.'};
    if((!within&&ratio<0.5)||(rate!==null&&g.minimum>0&&rate<g.minimum&&ratio<0.5))return {...meta,key:'reduce',why:'Resultado por debajo de la mitad del objetivo y tiempo o retorno fuera de tu límite. Revisa alcance o tarifa.'};
    return {...meta,key:'tune',why:!within?'Se superó el tiempo previsto; ajusta el alcance antes de añadir horas.':rate!==null&&rate<g.minimum?'El retorno facturado está por debajo de tu mínimo.':'Resultado por debajo del objetivo; cambia el siguiente paso antes de aumentar horas.'};
  }
  const escv=v=>esc(v??'');
  const btn=(name,label,attrs='',cls='')=>'<button type="button" class="'+cls+'" data-kw="'+name+'" '+attrs+'>'+esc(label)+'</button>';
  const dataKey=k=>'data-key="'+esc(k)+'"';
  const optsProject=(p)=>listProjects().map(q=>'<option value="'+esc(q)+'"'+(q===p?' selected':'')+'>'+esc(displayProject(q))+'</option>').join('');
  const timeMS=t=>(t?.seconds||0)+(t?.since?Math.max(0,Math.floor((Date.now()-t.since)/1000)):0);
  const minsTimer=t=>Math.min(1440,Math.max(1,Math.round(timeMS(t)/60)));
  const clockLabel=seconds=>String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
  const hasClockLog=key=>Boolean(key)&&data.logs.some(x=>x.clockKey===key&&x.minutes!=null);
  const savedClockMinutes=key=>data.logs.reduce((n,x)=>n+(x.clockKey===key?x.minutes||0:0),0);
  function stopClock(s){
    const t=s.timer;
    if(!t)return 0;
    const seconds=timeMS(t), date=today(), item=t.item;
    s.timer=null;
    if(seconds<=0)return 0;
    const previous=s.logs.find(x=>x.clockKey===item.key&&x.date===date);
    const total=(previous?.clockSeconds??((previous?.minutes||0)*60))+seconds;
    const minutes=Math.min(1440,Math.max(1,Math.round(total/60)));
    if(previous){previous.clockSeconds=total;previous.minutes=minutes;}
    else s.logs.push({id:crypto.randomUUID(),key:'',clockKey:item.key,clockSeconds:total,source:item.record||'',project:item.project,date,title:item.title,minutes,metric:'',count:0,note:'',created:Date.now()});
    return seconds;
  }
  function line(a){
    const running=data.timer?.item.key===a.key;
    const saved=savedClockMinutes(a.key);
    return '<article class="kw-task"><div><strong>'+esc(a.title)+'</strong><p>'+esc(join(displayProject(a.project),a.reason,short(a.date),saved?duration(saved)+' registrados':''))+'</p></div><b>'+esc(duration(a.minutes))+' previstos</b><div class="kw-actions">'+
      (a.record?button('open','Ver ficha','data-id="'+esc(a.record)+'"'):(a.contact?button('directory-edit','Ver contacto','data-id="'+esc(a.contact)+'"'):''))+
      (running?btn('stop','Parar y guardar',dataKey(a.key),'primary kw-clock-stop'):
        btn('start',data.timer?'Cambiar a este bloque':saved?'Continuar':'Empezar',dataKey(a.key),'kw-clock-start'))+
      btn('complete','Hecho',dataKey(a.key))+'</div></article>';
  }
  function planHTML(){
    const p=planner(),now=today();
    if(planProject&&!goodProject(planProject))planProject='';
    if(!day||(day==='week'&&!planProject)||(day!=='week'&&!Object.hasOwn(p.byDay,day)))day=Object.hasOwn(p.byDay,now)?now:p.days[0];
    const visible=x=>!planProject||x.project===planProject;
    const pending=p.move.filter(visible), weeks=p.days.map(d=>[d,p.byDay[d].filter(visible)]);
    const all=day==='week'?weeks.flatMap(([,xs])=>xs):p.byDay[day].filter(visible);
    const totals=listProjects().map(q=>{
      const selected=planProject===q, n=p.demand.filter(x=>x.project===q).length;
      return '<button type="button" class="kw-total kw-project-filter" data-kw="plan-project" '+dataKey(q)+' aria-controls="kw-plan-list" aria-pressed="'+selected+'"><strong>'+esc(displayProject(q))+'</strong><span>'+esc(duration(p.planned[q]||0))+' en el plan · '+n+(n===1?' bloque':' bloques')+'</span></button>';
    }).join('');
    const focus='<div class="kw-top kw-filter-title"><h3 id="kw-plan-results-heading" tabindex="-1">'+esc(planProject?'Tareas de '+displayProject(planProject):'Todos los proyectos')+'</h3>'+
      (planProject?btn('clear-project','Ver todos los proyectos','aria-controls="kw-plan-list"'):'')+'</div>';
    const dates='<div class="kw-days" aria-label="Días de la semana">'+(planProject?btn('day','Toda la semana',dataKey('week')+' aria-pressed="'+(day==='week')+'"',day==='week'?'primary':''):'')+
      weeks.map(([d,xs])=>btn('day',short(d)+' · '+duration(xs.reduce((n,x)=>n+x.minutes,0)),dataKey(d)+' aria-pressed="'+(day===d)+'"',day===d?'primary':'')).join('')+'</div>';
    const title=(day==='week'?'Esta semana':day===now?'Hoy':short(day))+' · '+all.length+(all.length===1?' bloque':' bloques');
    const tasks=all.length?(day==='week'?weeks.filter(([,xs])=>xs.length).map(([d,xs])=>'<section aria-label="'+esc(short(d))+'"><h4>'+esc(d===now?'Hoy · '+short(d):short(d))+'</h4>'+xs.map(line).join('')+'</section>').join(''):all.map(line).join('')):'<p class="sub">'+(pending.length&&day==='week'?'Los bloques pendientes de este proyecto no caben en el tiempo disponible.':day==='week'?'No hay bloques pendientes de este proyecto para esta semana.':'No hay bloques pendientes para este día.')+'</p>';
    return '<section class="card kw-card"><div class="kw-top"><div><h2>Plan sugerido</h2><p class="sub">Disponible: '+esc(duration(data.limit*60))+' · Ya registrado: '+esc(duration(p.used))+'</p></div>'+btn('task','Añadir bloque')+'</div>'+
      (p.over?'<p role="status" class="kw-warning">Tus horas registradas y las reuniones confirmadas superan la disponibilidad en '+esc(duration(p.over))+'. Revisa el plan.</p>':'')+
      '<div class="kw-totals" role="group" aria-label="Filtrar tareas por proyecto">'+totals+'</div><div id="kw-plan-list">'+focus+dates+'<h4>'+esc(title)+'</h4>'+tasks+
      (pending.length?'<details'+(planProject&&!all.length?' open':'')+'><summary>Fuera del tiempo disponible ('+pending.length+')</summary>'+pending.map(line).join('')+'</details>':'')+
      '</div><p class="sub">Se agrupan prospectos sin fecha. Los bloques estimados no cuentan como horas trabajadas.</p></section>'+weeklyAdvice(p);
  }
  function recommendation(p,sg,next,monthly,finance,current=true){
    const {g,s}=sg, outcome=g.measure||labels[g.metric], missing=current?s.missing:monthly.missing;
    const count='Dato: '+s.results+' de '+g.target+' · '+outcome+(sg.trial?' · periodo de validación':' en '+sg.days+' días')+' · '+duration(s.minutes)+' registradas.';
    const audit=current?s:monthly;
    if(!current){
      if(!monthly.logged)return ['Sin bloques registrados para valorar ese mes.','No lo interpretes como falta de avance. Cambia al mes actual para ver una recomendación vigente.'];
      if(missing)return ['Completa los minutos de los bloques del mes que puedas recuperar.','Dato: '+missing+(missing===1?' bloque sin tiempo confirmado.':' bloques sin tiempo confirmado.')];
      return ['Vuelve al mes actual para decidir dónde dedicar el próximo bloque.','Mes cerrado: '+duration(monthly.minutes)+' y '+monthly.results+' resultados de la métrica actual. No se aplica el termómetro de hoy al pasado.'];
    }
    if(missing)return ['Confirma el tiempo de los bloques pendientes antes de cambiar el reparto.','Dato: '+missing+(missing===1?' bloque sin tiempo confirmado.':' bloques sin tiempo confirmado.')];
    if(!audit.logged)return ['Registra el primer bloque con minutos reales y, si lo hay, un resultado confirmado.','No hay bloques registrados en este periodo. No significa que el proyecto no avance.'];
    if(sg.key==='unknown'){
      if(validationPending(g,sg.asOf||today()))return ['Mantén el tope de horas y registra resultados hasta la revisión del '+short(g.reviewDate)+'.',count+' La validación sigue abierta; una semana no decide su continuidad.'];
      if(g.minimum>0&&sg.rate===null)return ['Completa los importes fechados y confirma las horas antes de valorar el retorno.','Has fijado un mínimo de '+money(g.minimum)+'/h y faltan datos en las últimas cuatro semanas cerradas.'];
      return ['Mantén el reparto y registra el próximo resultado antes de aumentar o recortar horas.',count+' Falta completar el periodo de evaluación.'];
    }
    if(sg.key==='more'&&next)return ['Si te cabe esta semana, reserva un bloque de '+duration(next.minutes)+' para: '+next.title+'.',count+' El objetivo está cumplido y hay un paso concreto pendiente.'];
    if(sg.key==='maintain')return ['Mantén las horas y define el siguiente paso con fecha antes de reservar otro bloque.',count+' El objetivo está cumplido, pero no hay una acción de prioridad alta pendiente esta semana.'];
    if(sg.key==='reduce'){
      if(p==='FROAM')return ['Reduce el próximo bloque y prueba una sola mejora con usuarios antes de ampliar el desarrollo.',count+' No se alcanzó la mitad del objetivo y se superó el tiempo previsto.'];
      return [p==='Winessense'?'Reduce el próximo bloque de prospección y acota el seguimiento de demos. Si te piden llevarlo, acuerda el alcance y el precio aparte.':'Reduce el próximo bloque a las oportunidades que tengan interlocutor y siguiente paso. Si el resto consume demasiadas horas, revisa el alcance.',count+' No se alcanzó la mitad del objetivo y se superó el límite de tiempo o no se llegó al mínimo facturado.'];
    }
    const cap=g.hours*60*sg.days/7;
    const rate=sg.rate;
    if(cap&&s.minutes>cap)return ['Elige un único bloque prioritario y aplaza lo que no tenga fecha antes de añadir horas.',count+' El tiempo superó tu referencia ('+duration(Math.round(cap))+').'];
    if(g.minimum>0&&rate!==null&&rate<g.minimum)return ['Revisa qué tareas podrías agrupar o cobrar aparte antes de añadir horas.','Dato: '+money(rate)+'/h en las cuatro semanas cerradas, por debajo de tu mínimo de '+money(g.minimum)+'/h.'];
    const action=p==='Winessense'?'En el próximo bloque, prueba una petición de reunión con dos huecos. Mide cuántas se celebran antes de ampliar el mailing.'
      :p==='Zentynel'?'Elige la oportunidad más avanzada y pide confirmar un hito concreto, con responsable y fecha.'
      :p==='Flowity'?'Prioriza un interlocutor con una necesidad concreta y pídele una reunión de exploración, antes de abrir otra zona.'
      :p==='FROAM'?'Observa a los próximos testers, localiza dónde se atascan en el recorrido y corrige ese paso antes de añadir funciones.'
      :'Cambia una sola cosa en el próximo bloque y registra si te acerca al objetivo antes de dedicar más horas.';
    return [action,count+' Aún no se alcanza el objetivo.'];
  }
  function adviceHTML(advice,next){
    const link=next?.record?button('open','Abrir ficha','data-id="'+esc(next.record)+'"'):(next?.contact?button('directory-edit','Abrir contacto','data-id="'+esc(next.contact)+'"'):'');
    return '<aside class="kw-advice"><h4>Qué haría ahora</h4><p>'+esc(advice[0])+'</p><p class="sub">'+esc(advice[1])+'</p>'+link+'</aside>';
  }
  function weeklyAdvice(plan){
    const now=today(), cards=listProjects().map(q=>{
      const next=plan.demand.find(x=>x.project===q&&x.priority<=3), s=signal(q,Boolean(next));
      const m=rangeStats(q,now.slice(0,7)+'-01',now), f=data.finance[now.slice(0,7)]?.[q]||{};
      return '<div class="kw-review-item"><strong>'+esc(displayProject(q))+'</strong>'+adviceHTML(recommendation(q,s,next,m,f),s.key==='more'?next:null)+'</div>';
    }).join('');
    return '<details class="card kw-card"><summary>Revisión de la semana</summary><p class="sub">Orientación basada en tus objetivos; tú decides si cambias la próxima semana.</p>'+cards+'</details>';
  }
  function timerHTML(){
    const t=data.timer;if(!t)return '';
    return '<section class="card kw-card kw-timer" aria-label="Cronómetro del bloque"><div class="kw-top"><div><p class="sub">Cronómetro '+(t.since?'en marcha':'en pausa')+'</p><h2>'+esc(t.item.title)+'</h2><p>'+esc(displayProject(t.item.project))+' · <strong id="kw-elapsed">'+esc(clockLabel(timeMS(t)))+'</strong></p></div><div class="kw-actions">'+btn('stop','Parar y guardar',dataKey(t.item.key),'primary kw-clock-stop')+'</div></div><p class="sub">Parar guarda el tiempo; no marca el bloque como hecho.</p></section>';
  }
  const selectMetrics=g=>Object.entries(labels).map(([v,n])=>'<option value="'+v+'"'+(v===g.metric?' selected':'')+'>'+n+'</option>').join('');
  function goalsHTML(){
    const q=goodProject(editProject)?editProject:listProjects()[0];if(!q)return '<p>No hay proyectos activos.</p>';const g=goal(q);
    return '<section class="card kw-card"><h2>Objetivos por proyecto</h2><p class="sub">Elige un resultado verificable. Al cambiar el objetivo, el periodo de evaluación vuelve a empezar.</p>'+
      '<label>Proyecto<select id="kw-goal-project">'+optsProject(q)+'</select></label><form id="kw-goal-form" data-project="'+esc(q)+'"><div class="kw-fields">'+
      '<label>Fase del proyecto<select name="maturity">'+Object.entries(phases).map(([v,l])=>'<option value="'+v+'"'+(v===g.maturity?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
      '<label class="kw-check"><input type="checkbox" name="trialEnabled"'+(g.trialEnabled?' checked':'')+'> Evaluar un periodo de validación</label>'+
      '<label>Inicio de la validación<input type="date" name="validationStart" value="'+escv(g.validationStart)+'"></label>'+
      '<label>Meses de validación<input type="number" name="validateMonths" min="1" max="12" value="'+(g.validateMonths||3)+'"></label>'+
      '<label>Fecha de revisión<input type="date" name="reviewDate" value="'+escv(g.reviewDate)+'"></label>'+
      '<label>Qué resultado cuenta<select name="metric">'+selectMetrics(g)+'</select></label>'+
      '<label>Definición o etiqueta propia<input name="measure" maxlength="160" placeholder="Ej. responsable técnico y necesidad concreta" value="'+escv(g.measure)+'"></label>'+
      '<label>Cantidad objetivo<input name="target" type="number" min="1" max="10000" required value="'+g.target+'"></label>'+
      '<label>Plazo de evaluación (días)<input name="window" type="number" min="7" max="180" required value="'+g.window+'"></label>'+
      '<label>Horas orientativas por semana<input name="hours" type="number" min="0" max="80" step="0.25" required value="'+g.hours+'"></label>'+
      '<label>Mínimo por hora (€, opcional)<input name="minimum" type="number" min="0" max="10000" step="1" value="'+(g.minimum||'')+'"></label>'+
      '</div><p class="sub">Los proyectos nuevos parten de 3 meses de validación. Puedes elegir otro plazo o fecha. Si aún no hay ingresos, deja el mínimo por hora vacío.</p><button class="primary" type="submit">Guardar objetivo</button></form></section>'+
      '<section class="card kw-card"><h2>Disponibilidad semanal</h2><form id="kw-capacity"><div class="kw-fields"><label>Horas disponibles<input required name="hours" type="number" min="0" max="80" step="0.25" value="'+data.limit+'"></label>'+
      '<label class="kw-check"><input type="checkbox" name="remind"'+(data.remind?' checked':'')+'> Un aviso al abrir «Mi semana» con trabajo para hoy</label></div>'+
      '<button class="primary" type="submit">Guardar disponibilidad</button><p class="sub">El aviso es dentro del CRM; no envía correo ni alertas con la página cerrada.</p></form></section>';
  }
  function monthlyReport(){
    month||=today().slice(0,7);
    const last=addDays((Number(month.slice(5))===12?Number(month.slice(0,4))+1+'-01':month.slice(0,5)+String(Number(month.slice(5))+1).padStart(2,'0'))+'-01',-1);
    const curr=month===today().slice(0,7), p=planner(), from=month+'-01', to=curr?today():last;
    const rr=data.logs.filter(x=>x.date>=from&&x.date<=to).slice().sort((a,b)=>b.date.localeCompare(a.date)||b.created-a.created);
    const total=rr.reduce((sum,x)=>sum+(x.minutes||0),0);
    const summaries=[...new Set([...listProjects(),...rr.map(x=>x.project)])].map(q=>{
      const g=goalAt(q,to), m=rangeStats(q,from,to,g.metric), next=p.demand.find(x=>x.project===q&&x.priority<=3), sg=signal(q,Boolean(next));
      const reference=Math.round(g.hours*60*(Number(to.slice(-2)))/7), dated=datedMoney(q,from,to), manual=data.finance[month]?.[q]||{}, f={invoiced:manual.invoiced??dated.invoiced,paid:manual.paid??dated.paid};
      const fmt=k=>f[k]==null?'Sin registrar':money(f[k]);
      const ratio=m.minutes&&f.invoiced!=null?money(f.invoiced/(m.minutes/60))+'/h':'—';
      return '<article class="kw-report"><div class="kw-top"><h3>'+esc(displayProject(q))+'</h3>'+(curr&&goodProject(q)?'<span class="kw-signal kw-'+sg.key+'">'+esc(statuses[sg.key])+'</span>':'')+'</div><p><strong>'+esc(duration(m.minutes))+'</strong> reales · '+esc(duration(reference))+' de referencia según tu objetivo semanal al cierre</p>'+
        '<p>'+m.results+' · '+esc(g.measure||labels[g.metric])+(m.missing?' · '+m.missing+' sin horas':'')+'</p>'+
        (curr&&goodProject(q)?'<p class="sub">'+sg.s.results+' / '+g.target+(sg.trial?' en la validación':' en '+sg.days+' días')+' · '+esc(sg.why)+'</p>':'')+
        (q!=='FROAM'?'<p class="sub">Facturado: '+esc(fmt('invoiced'))+' · Cobrado: '+esc(fmt('paid'))+' · '+esc(ratio)+' facturados</p>'+(manual.invoiced!=null||manual.paid!=null?'<p class="sub">Totales mensuales manuales: sustituyen a los importes fechados del mismo tipo en esta vista; nunca se suman.</p>':'')+(goodProject(q)?btn('finance','Registrar total mensual',dataKey(q)):''):'')+
        (goodProject(q)?adviceHTML(recommendation(q,sg,next,m,f,curr),curr&&sg.key==='more'?next:null):'')+'</article>';
    }).join('');
    return '<section class="card kw-card"><div class="kw-top"><div><h2>Informe por proyecto</h2><p class="sub">El mes muestra lo registrado; el termómetro usa el plazo móvil de tu objetivo vigente.</p><strong>'+esc(duration(total))+' reales en total</strong></div><label>Mes<input id="kw-report-month" type="month" value="'+esc(month)+'" max="'+today().slice(0,7)+'"></label></div><div class="kw-reports">'+summaries+'</div></section>'+
      '<section class="card kw-card"><div class="kw-top"><h2>Bloques registrados</h2>'+btn('complete','Registrar tiempo suelto')+'</div>'+
      (rr.length?rr.map(x=>'<article class="kw-task"><div><strong>'+esc(x.title)+'</strong><p>'+esc(join(displayProject(x.project),short(x.date),x.clockKey?'Cronómetro':'',x.note))+'</p></div><b>'+esc(x.completionOnly?'Sin minutos adicionales':x.minutes==null?'Sin registrar':duration(x.minutes))+'</b><div class="kw-actions">'+btn('edit','Editar',dataKey(x.id))+'</div></article>').join(''):'<p class="sub">Todavía no hay bloques en este mes.</p>')+'</section>';
  }
  const phases={validation:'Validación',pilot:'Validación remunerada',market:'Desarrollo comercial',paid:'Servicio de pago',portfolio:'Cartera activa'};
  function plusMonths(d,n){
    const x=new Date(d+'T12:00Z'), dom=x.getUTCDate();
    x.setUTCDate(1);x.setUTCMonth(x.getUTCMonth()+n);
    const last=new Date(Date.UTC(x.getUTCFullYear(),x.getUTCMonth()+1,0)).getUTCDate();
    x.setUTCDate(Math.min(dom,last));return x.toISOString().slice(0,10);
  }
  const lastClosed=()=>addDays(week()[0],-1);
  function datedMoney(p,from,to){
    const result={invoiced:null,paid:null,cost:null};
    for(const [d,byProject] of Object.entries(data.dailyMoney)){
      if(d<from||d>to)continue;
      for(const key of Object.keys(result)){
        const val=byProject[p]?.[key];
        if(typeof val==='number'&&Number.isFinite(val))result[key]=Math.round(((result[key]??0)+val)*100)/100;
      }
    }
    return result;
  }
  function period(p,end){
    const from=addDays(end,-6), g=goalAt(p,end), first=goalAt(p,from), compatible=first.metric===g.metric&&first.startedAt===g.startedAt, s=rangeStats(p,from,end,g.metric), f=datedMoney(p,from,end);
    const hours=s.logged===0||s.missing||!s.minutes?null:s.minutes/60;
    const rate=hours!==null&&f.invoiced!==null?(f.invoiced-(f.cost??0))/hours:null;
    return {from,end,g,s,f,hours,rate,compatible};
  }
  const closedPeriods=(p,n,end=lastClosed())=>Array.from({length:n},(_,i)=>period(p,addDays(end,-7*(n-1-i))));
  function rollingReturn(p){
    const spans=closedPeriods(p,4);
    if(spans.some(w=>w.rate===null))return null;
    return spans.reduce((s,w)=>s+w.f.invoiced-(w.f.cost??0),0)/spans.reduce((s,w)=>s+w.hours,0);
  }
  const cashText=v=>v==null?'Sin datos':money(v);
  const medianLabel=(v,n)=>v==null?'Sin datos':cashText(v)+' / semana · '+n+' con datos';
  function avg(spans,key){
    const usable=spans.map(w=>w.f[key]).filter(k=>k!==null);
    return [usable.length?usable.reduce((s,v)=>s+v,0)/usable.length:null,usable.length];
  }
  const resultLabel=(x,g)=>x.g.metric!==g.metric?'Métrica distinta':!x.compatible?'Cambio de objetivo':x.s.logged?String(x.s.results):'Sin datos';
  function chart(p,spans,curr){
    const kind=reportMetric, t=curr.g;
    const vals=spans.map(w=>{
      if(kind==='money')return [w.f.invoiced,w.f.paid];
      if(kind==='return')return [w.rate];
      if(kind==='results')return [w.g.metric===t.metric&&w.compatible&&w.s.logged?w.s.results:null];
      return [w.hours];
    });
    const target=kind==='hours'?t.hours:kind==='results'?t.target*7/t.window:kind==='return'?t.minimum:0;
    const nums=vals.flat().filter(x=>x!==null), fmt=(x,k=kind)=>x==null?'Sin datos':k==='money'?money(x):k==='return'?money(x)+'/h':k==='hours'?duration(x*60):String(x);
    const lo=Math.min(0,...nums), hi=Math.max(1,target,...nums), dx=480/spans.length, Y=v=>170-(v-lo)/(hi-lo)*140;
    const guides=[lo,(lo+hi)/2,hi];
    const formatTick=x=>new Intl.NumberFormat('es-ES',{maximumFractionDigits:1}).format(x)+(kind==='hours'?' h':kind==='return'?' €/h':kind==='money'?' €':'');
    const begin='<svg class="kw-chart" role="img" aria-label="'+esc('Gráfica semanal de '+reportMetrics[kind])+'" viewBox="0 0 562 212"><title>'+esc(reportMetrics[kind]+' por semana cerrada')+'</title>';
    const grid=guides.map(v=>'<line x1="67" y1="'+Y(v)+'" x2="551" y2="'+Y(v)+'" class="kw-gridline"/><text x="61" y="'+(Y(v)+4)+'" text-anchor="end">'+esc(formatTick(v))+'</text>').join('');
    const ref=target>0?'<line x1="67" y1="'+Y(target)+'" x2="551" y2="'+Y(target)+'" class="kw-reference"/>':'';
    const bars=vals.map((series,i)=>{
      const x=70+(i+.5)*dx, w=Math.min(series.length===2?34:52,dx/(series.length+1)), baseline=Y(0);
      return series.map((v,j)=>{
        const bx=x+(j-(series.length-1)/2)*(w+5);
        if(v===null)return '<text x="'+bx+'" y="'+(baseline-7)+'" text-anchor="middle" class="kw-gap">–</text>';
        const h=Math.abs(Y(v)-baseline);
        if(v===0)return '<circle class="kw-bar kw-bar-'+j+'" cx="'+bx+'" cy="'+baseline+'" r="3"><title>'+esc(fmt(v))+'</title></circle>';
        return '<rect class="kw-bar kw-bar-'+j+(kind==='return'&&target>0&&v<target?' kw-below':'')+'" x="'+(bx-w/2)+'" y="'+Math.min(Y(v),baseline)+'" width="'+w+'" height="'+h+'" rx="3"><title>'+esc(fmt(v))+'</title></rect>';
      }).join('')+((spans.length<=4||i%2===0||i===spans.length-1)?'<text x="'+x+'" y="196" text-anchor="middle">'+esc(short(spans[i].from))+'</text>':'');
    }).join('');
    const [meanI,ci]=avg(spans,'invoiced'),[meanP,cp]=avg(spans,'paid');
    const refText=target>0?'<p class="sub">Línea discontinua: '+esc((kind==='return'?'tu mínimo · ':'referencia del objetivo al cierre · ')+formatTick(target))+'</p>':'';
    const highlights=kind==='money'?'<div class="kw-totals"><div class="kw-total"><strong>Media facturada</strong><span>'+esc(medianLabel(meanI,ci))+'</span></div><div class="kw-total"><strong>Media cobrada</strong><span>'+esc(medianLabel(meanP,cp))+'</span></div></div><p class="sub"><span class="kw-legend-a">■</span> Facturado &nbsp; <span class="kw-legend-b">■</span> Cobrado · Sin IVA</p>'
      :kind==='return'?'<p class="sub">Facturado menos gastos directos registrados, dividido por horas reales. Sin gastos anotados, es un rendimiento antes de gastos. No equivale al beneficio neto.</p>':'';
    const details='<details><summary>Ver cifras por semana</summary>'+spans.map((w,i)=>'<div class="kw-chart-row"><strong>'+esc(short(w.from)+' – '+short(w.end))+'</strong><span>'+esc(kind==='results'?resultLabel(w,t):vals[i].map((v,j)=>(kind==='money'?(j?'Cobrado: ':'Facturado: '):'')+fmt(v)).join(' · '))+'</span></div>').join('')+'</details>';
    return highlights+(nums.length?begin+grid+ref+bars+'</svg>'+refText: '<p class="sub">Aún no hay datos completos para esta gráfica.</p>')+details+'<p class="sub">El guion significa sin datos. Un cero registrado sí cuenta.</p>';
  }
  function weeklyReport(){
    const valid=[...new Set([...listProjects(),...data.logs.map(x=>x.project)])];
    const p=valid.includes(reportProject)?reportProject:valid.includes('Winessense')?'Winessense':valid[0];
    reportProject=p||'';
    if(!p)return '<section class="card kw-card"><p>No hay proyectos para mostrar.</p></section>';
    const selector='<select id="kw-report-project">'+valid.map(q=>'<option value="'+esc(q)+'"'+(q===p?' selected':'')+'>'+esc(displayProject(q))+'</option>').join('')+'</select>';
    const spans=closedPeriods(p,reportWeeks), w=spans.at(-1), allowed=goodProject(p);
    const next=allowed?planner().demand.find(x=>x.project===p&&x.priority<=3):null;
    const sg={...signal(p,Boolean(next),w.end),asOf:w.end}, four=closedPeriods(p,4,w.end), rate=rollingReturn(p), min=w.g.minimum;
    const profitState=min>0&&rate!==null?(rate>=min?'Por encima del mínimo':'Por debajo del mínimo'):min===0?'Sin mínimo fijado':'Aún no hay cuatro semanas completas';
    const pct=min>0&&rate!==null?Math.max(0,Math.min(150,rate/min*100)):0;
    const profitability=p==='FROAM'&&w.g.minimum===0&&w.f.invoiced===null?'':'<div class="kw-profit"><strong>Rendimiento por hora · 4 semanas</strong><p>'+esc(rate==null?'Sin datos suficientes':money(rate)+'/h')+' · '+esc(profitState)+'</p>'+
      (min>0&&rate!==null?'<meter min="0" max="150" low="100" optimum="124" value="'+pct+'" aria-label="Rendimiento frente a tu mínimo"></meter>':'')+
      '<small>'+esc(min>0?'Tu mínimo: '+money(min)+'/h · ':'')+four.filter(x=>x.rate!==null).length+'/4 semanas con horas y facturación confirmadas · '+(four.some(x=>x.f.invoiced!==null&&x.f.cost===null)?'gastos no registrados en alguna semana':'sin IVA')+'</small></div>';
    const fNow=datedMoney(p,addDays(w.end,1-w.g.window),w.end);
    const summary='<section class="card kw-card"><div class="kw-top"><div><p class="sub">Última semana cerrada</p><h2>'+esc(short(w.from)+' – '+short(w.end))+'</h2></div><label>Proyecto'+selector+'</label></div>'+
      '<p class="sub">'+esc(phases[w.g.maturity]||'Validación')+(w.g.trialEnabled&&w.g.reviewDate?' · Revisión: '+esc(dateLong.format(new Date(w.g.reviewDate+'T12:00Z'))):' · Configura la fecha de revisión en Objetivos')+'</p>'+
      '<p class="sub">Avance del objetivo '+(sg.trial?'de validación':esc('en '+sg.days+' días'))+': <strong>'+sg.s.results+' de '+sg.g.target+'</strong></p>'+
      '<div class="kw-totals"><div class="kw-total"><strong>'+esc(w.hours==null?'Sin datos':duration(w.s.minutes))+'</strong><span>Horas reales · referencia '+esc(duration(w.g.hours*60))+'</span></div>'+
      '<div class="kw-total"><strong>'+esc(w.compatible&&w.s.logged?String(w.s.results):w.compatible?'Sin datos':'Cambio de objetivo')+'</strong><span>'+esc(w.g.measure||labels[w.g.metric])+'</span></div>'+
      '<div class="kw-total"><strong>'+esc(cashText(w.f.invoiced))+'</strong><span>Facturado · '+esc(cashText(w.f.paid))+' cobrado</span></div></div>'+
      (w.s.missing?'<p class="sub">'+w.s.missing+' bloques sin minutos confirmados.</p>':'')+
      (allowed?adviceHTML(recommendation(p,sg,next,w.s,fNow),sg.key==='more'?next:null):'')+profitability+'</section>';
    const tabs=Object.entries(reportMetrics).map(([k,l])=>btn('report-metric',l,dataKey(k)+' aria-pressed="'+(k===reportMetric)+'"',k===reportMetric?'primary':'')).join('');
    return summary+'<section class="card kw-card"><div class="kw-top"><div><h2>Evolución por semanas</h2><p class="sub">No incluye la semana en curso.</p></div><label>Histórico<select id="kw-report-weeks"><option value="4"'+(reportWeeks===4?' selected':'')+'>Últimas 4</option><option value="8"'+(reportWeeks===8?' selected':'')+'>Últimas 8</option></select></label></div><div class="kw-tabs" aria-label="Qué mostrar">'+tabs+'</div>'+chart(p,spans,w)+'</section>'+
      (allowed?'<section class="card kw-card"><div class="kw-top"><div><h3>Registrar importes por fecha</h3><p class="sub">Usa la fecha de cada factura, cobro o gasto. No reparte totales mensuales.</p></div>'+btn('ledger','Registrar importes por fecha',dataKey(p))+'</div></section>':'');
  }
  function reportHTML(){
    return '<nav class="kw-tabs" aria-label="Periodo del informe">'+btn('report-mode','Semana',dataKey('week')+' aria-pressed="'+(reportMode==='week')+'"',reportMode==='week'?'primary':'')+btn('report-mode','Mes',dataKey('month')+' aria-pressed="'+(reportMode==='month')+'"',reportMode==='month'?'primary':'')+'</nav>'+(reportMode==='week'?weeklyReport():monthlyReport());
  }
  function ledgerFields(p,date){
    const row=data.dailyMoney[date]?.[p]||{};
    return [['invoiced','Facturado (€)'],['paid','Cobrado (€)'],['cost','Gastos directos (€)']].map(([key,title])=>'<label>'+title+'<input name="'+key+'" type="number" min="0" max="10000000" step="0.01" value="'+escv(row[key])+'"></label>').join('');
  }
  function renderWeek(){
    if(!crmConnection.isSignedIn())return '<p>Accede al CRM para ver tu plan.</p>';
    if(phase==='idle')queueMicrotask(()=>sync());
    const top=head('Mi semana','Prioridades, horas reales y resultados por proyecto.',phase==='ready'?btn('reload','Actualizar datos'):'');
    if(phase==='failed')return top+'<section class="card"><p class="error" role="alert">'+esc(fault)+'</p>'+btn('reload','Reintentar')+' '+button('nav','Ir a Seguimientos','data-view="home"')+'</section>';
    if(phase!=='ready')return top+'<p class="sub" role="status">Cargando «Mi semana»…</p>';
    const pills=[['plan','Plan'],['goals','Objetivos'],['report','Informe']].map(([k,l])=>btn('tab',l,dataKey(k)+' aria-pressed="'+(tab===k)+'"',tab===k?'primary':'')).join('');
    return '<section class="kw">'+top+'<nav class="kw-tabs" aria-label="Mi semana">'+pills+'</nav>'+timerHTML()+({plan:planHTML,goals:goalsHTML,report:reportHTML}[tab])()+'</section>';
  }
  function refresh(){if(isOn())render();}
  function notifyToday(){
    if(!data.remind||tab!=='plan'||document.hidden)return;
    const count=planner().byDay[today()]?.length||0;
    try{const key='kairu-week-today-notified';if(count&&sessionStorage.getItem(key)!==today()){sessionStorage.setItem(key,today());toast('Hoy tienes '+count+' bloques sugeridos en Mi semana.');}}catch{}
  }
  const findItem=k=>data.timer?.item.key===k?data.timer.item:candidates().find(x=>x.key===k);
  function dialog(title,content){
    let el=$('kw-dialog');
    if(!el){el=document.createElement('dialog');el.id='kw-dialog';el.className='kw-dialog';document.body.appendChild(el);}
    el.innerHTML='<h2>'+esc(title)+'</h2>'+content;if(!el.open)el.showModal();
  }
  const endRow=label=>'<div class="kw-actions"><button type="submit" class="primary">'+esc(label)+'</button>'+btn('close','Cancelar')+'</div>';
  function confirmForm(a,existing){
    const timer=a&&data.timer?.item.key===a.key?data.timer:null;
    const previous=savedClockMinutes(a?.key||existing?.key);
    const m=existing?(existing.minutes??''):timer&&timeMS(timer)>0?minsTimer(timer):previous?'':a?.minutes??'';
    const p=existing?.project||a?.project||listProjects()[0];const g=goal(p);
    dialog(existing?'Editar bloque':'Cerrar bloque','<form id="kw-log" data-key="'+escv(a?.key||existing?.key)+'" data-log="'+escv(existing?.id)+'"><div class="kw-fields">'+
      '<label>Proyecto<select name="project"'+((a||existing)?' disabled':'')+'>'+(goodProject(p)?optsProject(p):'<option>'+escv(displayProject(p))+'</option>')+'</select></label>'+
      '<label>Trabajo realizado<input name="title" maxlength="250" required value="'+escv(existing?.title||a?.title)+'"></label>'+
      '<label>Día<input name="date" type="date" required max="'+today()+'" value="'+esc(existing?.date||today())+'"></label>'+
      '<label>'+esc(previous?'Minutos adicionales':'Minutos reales')+'<input name="minutes" type="number" min="1" max="1440" placeholder="Sin registrar" value="'+m+'"></label></div>'+
      '<div class="kw-actions" aria-label="Minutos rápidos">'+[15,30,45,60].map(n=>btn('minutes',n+' min',dataKey(n))).join('')+btn('minutes','Sin registrar',dataKey(''))+'</div>'+
      '<p class="sub">'+esc(previous?duration(previous)+' ya registrados. Añade solo minutos que aún no estén guardados.':timer?'Minutos medidos con el cronómetro; corrígelos si hace falta.':a?'Estimación de '+duration(a.minutes)+'. Confirma o cambia el tiempo real.':'Si no lo sabes, deja el tiempo en blanco; no sumará al informe.')+'</p>'+
      '<div class="kw-fields"><label>Resultado confirmado<select name="metric"><option value="">No contar para el objetivo</option>'+selectMetrics({...g,metric:existing?.metric||''})+'</select></label>'+
      '<label>Cantidad de resultados<input name="count" type="number" min="0" max="1000" value="'+(existing?.count||0)+'"></label></div>'+
      (a?'<p class="sub">Para cambiar el próximo paso en el pipeline, abre la ficha del CRM. Cerrar este bloque solo registra tu trabajo.</p>':'')+'<label>Nota del resultado (opcional)<input name="note" maxlength="500" placeholder="Ej. una reunión propuesta, aún sin confirmar" value="'+escv(existing?.note)+'"></label>'+
      endRow(existing?'Guardar cambios':'Completar y registrar')+'</form>');
  }
  async function handleClick(e){
    const el=e.target.closest('[data-kw]');if(!el||!crmConnection.isSignedIn())return;const k=el.dataset.key;
    switch(el.dataset.kw){
      case 'report-mode':if(k==='week'||k==='month'){reportMode=k;refresh();}break;
      case 'report-metric':if(Object.hasOwn(reportMetrics,k)){reportMetric=k;refresh();}break;
      case 'ledger':if(goodProject(k)){
        const d=lastClosed();
        dialog('Importes por fecha · '+displayProject(k),'<form id="kw-ledger" data-project="'+esc(k)+'"><p class="sub">Totales de ese día sin IVA. Deja en blanco lo que desconozcas; escribe 0 si confirmas que no hubo importe. Registra facturación el día de la factura, cobros el de entrada y gastos el del cargo.</p><label>Fecha<input name="date" type="date" required max="'+today()+'" value="'+d+'"></label><div id="kw-ledger-fields">'+ledgerFields(k,d)+'</div>'+endRow('Guardar importes por fecha')+'</form>');
      }break;
      case 'tab':tab=k;refresh();if(k==='plan')notifyToday();break;
      case 'plan-project':
        if(goodProject(k)){
          planProject=k;day='week';refresh();
          const title=$('kw-plan-results-heading');title?.focus({preventScroll:true});title?.scrollIntoView?.({block:'nearest'});
        }break;
      case 'clear-project':
        planProject='';day='';refresh();$('kw-plan-results-heading')?.focus({preventScroll:true});break;
      case 'day':day=k;refresh();document.querySelector('.kw-days [aria-pressed="true"]')?.focus({preventScroll:true});break;
      case 'close':$('kw-dialog')?.close();break;
      case 'reload':sync(true);break;
      case 'minutes':el.form.elements.minutes.value=k;break;
      case 'edit':{const x=data.logs.find(l=>l.id===k);if(x)confirmForm(null,x);break;}
      case 'complete':{const x=k?findItem(k):null;if(k&&!x){toast('Este bloque ya no está pendiente.');refresh();break;}confirmForm(x,null);break;}
      case 'start':{
        const x=findItem(k), before=data.timer;
        if(!x||before?.item.key===k)break;
        if(await save(s=>{stopClock(s);s.timer={item:x,seconds:0,since:Date.now()};})){
          refresh();
          toast(before?'Cronómetro cambiado de bloque':'Cronómetro iniciado');
        }break;
      }
      case 'stop':{
        if(!data.timer||data.timer.item.key!==k)break;
        let seconds=0;
        if(await save(s=>{seconds=stopClock(s);})){
          refresh();
          toast(seconds?'Tiempo guardado · el bloque sigue pendiente':'Cronómetro parado · sin tiempo transcurrido');
        }break;
      }
      case 'task':dialog('Añadir bloque','<form id="kw-task-form"><label>Proyecto<select required name="project">'+optsProject(planProject)+'</select></label><label>Acción<input name="title" maxlength="250" required></label><div class="kw-fields"><label>Fecha objetivo<input name="date" type="date" required value="'+today()+'"></label><label>Minutos previstos<input name="minutes" type="number" min="5" max="480" required value="30"></label></div>'+endRow('Añadir al plan')+'</form>');break;
      case 'finance':if(goodProject(k)){
        const f=data.finance[month]?.[k]||{};
        dialog('Importes de '+displayProject(k),'<form id="kw-finance" data-project="'+esc(k)+'" data-month="'+esc(month)+'"><p class="sub">Totales manuales del mes '+esc(month)+', sin IVA. No crea facturas ni modifica Ventas y cobros.</p><label>Facturado (€)<input name="invoiced" type="number" min="0" max="10000000" step="0.01" value="'+escv(f.invoiced)+'"></label><label>Cobrado (€)<input name="paid" type="number" min="0" max="10000000" step="0.01" value="'+escv(f.paid)+'"></label>'+endRow('Guardar importes')+'</form>');
      }break;
    }
  }
  async function submit(e){
    const f=e.target;if(!['kw-goal-form','kw-capacity','kw-log','kw-task-form','kw-finance','kw-ledger'].includes(f.id))return;
    e.preventDefault();if(saving||phase!=='ready'||!crmConnection.isSignedIn())return;
    const v=n=>f.elements[n]?.value?.trim()||'', n=(k,a,b)=>number(v(k),a,b);
    let change, finish='Guardado';
    if(f.id==='kw-goal-form'){
      const p=f.dataset.project;if(!goodProject(p)||!Object.hasOwn(labels,v('metric')))return;
      const old=goal(p), maturity=Object.hasOwn(phases,v('maturity'))?v('maturity'):old.maturity;
      const trialEnabled=f.elements.trialEnabled.checked, validationStart=dateOK(v('validationStart'))?v('validationStart'):(trialEnabled?today():''), validateMonths=n('validateMonths',1,12);
      const automatic=validationStart?plusMonths(validationStart,validateMonths):'';
      const reviewDate=dateOK(v('reviewDate'))?v('reviewDate'):automatic;
      if(validationStart&&reviewDate&&reviewDate<validationStart){toast('La revisión no puede ser anterior al inicio.');return;}
      change=s=>{
        const fresh={maturity,trialEnabled,validationStart,validateMonths,reviewDate,metric:v('metric'),target:n('target',1,10000),window:n('window',7,180),hours:n('hours',0,80),minimum:n('minimum',0,10000),measure:v('measure')};
        const changed=Object.keys(fresh).some(k=>fresh[k]!==old[k]);
        if(changed){
          const history=s.goalHistory[p]||[], previous=s.goals[p];
          const effective=previous?.effectiveAt||previous?.startedAt||s.startedAt||today();
          if(effective<today()&&!history.some(h=>h.effectiveAt===effective))history.push({...old,effectiveAt:effective});
          s.goalHistory[p]=history;
        }
        s.goals[p]={...fresh,effectiveAt:changed?today():(s.goals[p]?.effectiveAt||s.startedAt),startedAt:changed?today():(old.startedAt||s.startedAt)};
      };
    }else if(f.id==='kw-ledger'){
      const d=v('date'), p=f.dataset.project;
      if(!goodProject(p)||!dateOK(d)||d>today())return;
      change=s=>{
        s.dailyMoney[d]??={};
        const row=Object.fromEntries(['invoiced','paid','cost'].map(k=>[k,v(k)===''?null:n(k,0,1e7)]));
        if(Object.values(row).every(x=>x===null))delete s.dailyMoney[d][p];else s.dailyMoney[d][p]=row;
        if(!Object.keys(s.dailyMoney[d]).length)delete s.dailyMoney[d];
      };finish='Importes por fecha guardados';
    }else if(f.id==='kw-capacity'){change=s=>{s.limit=n('hours',0,80);s.remind=f.elements.remind.checked;};}
    else if(f.id==='kw-task-form'){const p=v('project'),date=v('date');if(!goodProject(p)||!dateOK(date)||!v('title'))return;
      change=s=>{s.tasks.push({key:'manual:'+crypto.randomUUID(),project:p,title:v('title'),date,minutes:n('minutes',5,480)});};finish='Bloque añadido al plan';
    }else if(f.id==='kw-finance'){const p=f.dataset.project,m=f.dataset.month;if(!goodProject(p)||!/^\d{4}-\d{2}$/.test(m))return;
      change=s=>{s.finance[m]??={};s.finance[m][p]={invoiced:v('invoiced')===''?null:n('invoiced',0,1e7),paid:v('paid')===''?null:n('paid',0,1e7)};};
    }else{
      const old=data.logs.find(l=>l.id===f.dataset.log), x=f.dataset.key?findItem(f.dataset.key):null;
      if(f.dataset.log&&!old||f.dataset.key&&!x&&!old)return;
      const date=v('date'), p=old?.project||x?.project||v('project'), metric=Object.hasOwn(labels,v('metric'))?v('metric'):'';
      if((!goodProject(p)&&!old)||!dateOK(date)||date>today()||!v('title'))return;
      const count=metric?n('count',0,1000):0;
      if(metric&&!count){toast('Indica cuántos resultados se confirmaron, o elige no contar.');return;}
      const minutes=v('minutes')===''?null:n('minutes',1,1440);
      const completionOnly=minutes===null&&hasClockLog(old?.key||x?.key);
      change=s=>{const log={id:old?.id||crypto.randomUUID(),key:old?.key||x?.key||'',source:old?.source||x?.record||'',project:p,date,title:v('title'),minutes,metric,count,note:v('note'),created:old?.created??Date.now(),completionOnly,
        ...(old?.clockKey?{clockKey:old.clockKey,clockSeconds:old.minutes===minutes?(old.clockSeconds??((minutes||0)*60)):((minutes||0)*60)}:{})};
        if(old)s.logs=s.logs.map(l=>l.id===old.id?log:l);else s.logs.push(log);
        if(log.key&&s.timer?.item.key===log.key)s.timer=null;};
      finish=completionOnly?'Bloque completado · el tiempo ya estaba registrado':minutes===null?'Bloque completado sin sumar horas':'Bloque guardado · '+duration(minutes);
    }
    const b=f.querySelector('[type=submit]');b.disabled=true;const ok=await save(change);b.disabled=false;
    if(ok){if(f.closest('dialog'))$('kw-dialog')?.close();refresh();toast(finish);}
  }
  document.addEventListener('click',handleClick);
  document.addEventListener('submit',submit);
  document.addEventListener('change',e=>{
    if(e.target.id==='kw-report-project'&&projects.includes(e.target.value)){reportProject=e.target.value;refresh();}
    if(e.target.id==='kw-report-weeks'&&['4','8'].includes(e.target.value)){reportWeeks=Number(e.target.value);refresh();}
    if(e.target.form?.id==='kw-ledger'&&e.target.name==='date'&&dateOK(e.target.value))$('kw-ledger-fields').innerHTML=ledgerFields(e.target.form.dataset.project,e.target.value);
    if(e.target.form?.id==='kw-goal-form'&&['validationStart','validateMonths'].includes(e.target.name)){
      const f=e.target.form,d=f.elements.validationStart.value;
      if(dateOK(d))f.elements.reviewDate.value=plusMonths(d,number(f.elements.validateMonths.value,1,12));
    }
    if(e.target.id==='kw-goal-project'){editProject=e.target.value;refresh();}
    if(e.target.id==='kw-report-month'&&/^\d{4}-\d{2}$/.test(e.target.value)&&e.target.value<=today().slice(0,7)){month=e.target.value;refresh();}
  });
  addEventListener('crm-locked',()=>{epoch++;data=empty();version=null;phase='idle';tab='plan';day='';planProject='';month='';editProject='';reportMode='week';reportProject='';reportWeeks=4;reportMetric='hours';saving=false;$('kw-dialog')?.close();$('kw-dialog')?.replaceChildren();});
  addEventListener('crm-ready',()=>{if(isOn())sync();});
  setInterval(()=>{const el=$('kw-elapsed');if(el&&data.timer)el.textContent=clockLabel(timeMS(data.timer));},1000);
  return {render:renderWeek};
})();
