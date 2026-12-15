'use strict';
(()=>{
 const dlg=document.createElement('dialog');
 dlg.id='backup-dialog';
 dlg.setAttribute('aria-labelledby','backup-title');
 dlg.innerHTML=`
 <div class="dialog-head"><h2 id="backup-title">Almacenamiento y copias</h2><button id="backup-close">Cerrar</button></div>
 <div class="backup-body">
 <p id="backup-usage"></p>
 <label>Capacidad contratada de la base en MB (opcional) <input type="number" min="1" id="backup-cap"></label>
 <p id="backup-level"></p>
 <h3>Copia cifrada de datos comerciales</h3>
 <p>Incluye fichas visibles de todos los proyectos y el directorio. La consulta 45 añade campañas y envíos propios. Quedan fuera usuarios, permisos, versiones, papelera, informes históricos, archivos y configuración del servidor.</p>
 <label><input id="backup-partial" type="checkbox"> Acepto crear una copia sin campañas si falta la consulta 45.</label>
 <fieldset><legend>Carpetas en este ordenador</legend>
 <p>Selecciona carpetas dedicadas. Para la copia local, usa una carpeta fuera de las sincronizadas. La sincronización depende de las aplicaciones de Windows.</p>
 <div id="backup-dirs"></div>
 <p id="backup-mode"></p></fieldset>
 <form id="backup-create">
 <label>Frase de cifrado <input required minlength="14" type="password" autocomplete="new-password" name="pass"></label>
 <label>Confirmar frase <input required type="password" autocomplete="new-password" name="repeat"></label>
 <p>Guarda la frase por separado. Sin ella no podremos recuperar los datos.</p>
 <label><input type="checkbox" name="daily"> Repetir cada 24 horas mientras esta pestaña y la sesión sigan abiertas. Requiere carpetas. La frase permanece en memoria hasta detener la tarea.</label>
 <button class="primary" type="submit">Crear copia cifrada</button> <button type="button" id="backup-stop" hidden>Detener copias diarias</button>
 </form>
 <p role="status" id="backup-result"></p>
 <h3>Verificar una copia</h3>
 <form id="backup-check">
 <input aria-label="Copia para verificar" type="file" accept=".ktb" name="copy" required>
 <label>Frase de cifrado <input type="password" autocomplete="off" name="secret" required></label>
 <button>Verificar sin modificar el CRM</button></form>
 <p role="status" id="backup-checked"></p>
 <details><summary>Historial de esta sesión</summary><ol id="backup-log"></ol></details>
 </div>`;
 document.body.append(dlg);
 const el=id=>dlg.querySelector('#backup-'+id);
 const say=(id,msg)=>{el(id).textContent=msg;};
 const vault=window.KairuVault,dirs=new Map();
 let epoch=0,busy=false,timer=null,usage=null;
 const valid=t=>t===epoch&&crmConnection.isSignedIn();
 function ensure(t){if(!valid(t))throw Error('Sesión cerrada.');}
 const rpc=(name,body={})=>crmConnection.request('rpc/'+name,{method:'POST',body:JSON.stringify(body)});
 async function owner(t){
  const access=await rpc('crm_portal_context');
  ensure(t);
  if(access?.owner!==true)throw Error('Solo el propietario puede crear copias.');
 }
 async function stats(t){
  try{
   const info=await rpc('kt_backup_v1');
   ensure(t);
   if(!Number.isSafeInteger(info?.databaseBytes)||!Number.isSafeInteger(info.campaignCount)||!Number.isSafeInteger(info.sendCount))throw Error('Respuesta no válida de la consulta 45.');
   return info;
  }catch(e){if(['PGRST202','42883'].includes(e.code))return null;throw e;}
 }
 function levels(){
  const cap=Number(el('cap').value);
  if(!usage||!Number.isFinite(cap)||cap<1)return say('level','');
  const percent=100*usage.databaseBytes/(cap*1000000);
  say('level',percent.toFixed(1)+' % · '+(percent>=95?'Crítico':percent>=85?'Uso alto':percent>=70?'Revisar capacidad':'Dentro del margen indicado'));
 }
 el('cap').oninput=levels;
 async function show(){
  if(!dlg.open)dlg.showModal();
  const t=epoch;
  usage=null;levels();say('usage','Consultando permisos y almacenamiento…');
  try{
   await owner(t);
   const info=await stats(t);ensure(t);usage=info;
   say('usage',info?'Base completa · '+(info.databaseBytes/1e6).toFixed(2)+' MB · '+info.campaignCount+' campañas · '+info.sendCount+' envíos individuales. No incluye almacenamiento de objetos.':'Uso de la base no disponible. Falta la consulta opcional 45.');
   levels();
  }catch(e){if(valid(t))say('usage',e.message);}
 }
 document.addEventListener('click',e=>{if(e.target.closest('#open-backups'))show();});
 el('close').onclick=()=>dlg.close();
 dlg.onclose=()=>{el('create').reset();el('check').reset();el('partial').checked=false;};
 function stop(){
  clearInterval(timer);timer=null;el('stop').hidden=true;
  el('dirs').disabled=false;
 }
 el('stop').onclick=()=>{stop();say('result','Repetición desactivada.');};
 function mode(){
  say('mode',dirs.size?'Se escribirán '+dirs.size+' copias. Verifica la sincronización en cada aplicación.':'Sin carpetas elegidas se solicitará una descarga local.'+(!window.showDirectoryPicker?' Para elegir carpetas usa Chrome o Edge en Windows.':''));
 }
 for(const label of ['Local','iCloud Drive','Dropbox']){
  const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=!window.showDirectoryPicker;
  b.onclick=async()=>{
   if(busy||timer)return;
   if(dirs.delete(label)){b.textContent=label;mode();return;}
   const t=epoch;
   try{
    const handle=await window.showDirectoryPicker({mode:'readwrite'});
    for(const dir of dirs.values())if(await dir.isSameEntry(handle))throw Error('Elige carpetas diferentes.');
    ensure(t);
    dirs.set(label,handle);b.textContent='Quitar '+label+' · '+handle.name;mode();
   }catch(e){if(valid(t)&&e.name!=='AbortError')say('result',e.message);}
  };
  b.dataset.label=label;el('dirs').append(b);
 }
 mode();
 async function snapshot(t,partial){
  await owner(t);
  const info=await stats(t);
  if(!info&&!partial)throw Error('Falta la consulta 45. Marca la opción de copia sin campañas si quieres continuar.');
  ensure(t);
  const projects=await crmConnection.request('crm_projects?select=id,name&order=id');
  if(!Array.isArray(projects)||!projects.length)throw Error('No se pudieron comprobar los proyectos.');
  const records=[];
  let last='';
  for(;;){
   ensure(t);
   const page=await crmConnection.request('crm_records?select=*&order=id&limit=500'+(last?'&id=gt.'+encodeURIComponent(last):''));
   if(!Array.isArray(page))throw Error('Error al leer las fichas.');
   if(!page.length)break;
   for(const r of page){
    if(!r.id||r.id<=last)throw Error('Paginación inconsistente. Repite la copia.');
    last=r.id;records.push(r);
   }
  }
  ensure(t);
  const directory=await rpc('crm_directory');
  if(!['accounts','contacts','links'].every(k=>Array.isArray(directory?.[k])))throw Error('Directorio incompleto.');
  const campaigns=info?[]:null;
  if(info){
   let count=0;
   while(campaigns.length<info.campaignCount){
    ensure(t);
    const page=await rpc('kt_backup_v1',{p_action:'campaigns',p_after:campaigns.at(-1)?.id||null});
    if(!Array.isArray(page)||!page.length)throw Error('Campañas incompletas.');
    for(const row of page){
     if(!row.id||row.id<=(campaigns.at(-1)?.id||'')||!Array.isArray(row.sends))throw Error('Campaña incompleta.');
     count+=row.sends.length;campaigns.push(row);
    }
   }
   if(campaigns.length!==info.campaignCount||count!==info.sendCount)throw Error('Los envíos han cambiado. Repite la copia.');
  }
  ensure(t);
  return {format:'kairu-export-1',created:new Date().toISOString(),projects,records,directory,campaigns};
 }
 async function write(dir,name,blob,t){
  if(await dir.queryPermission({mode:'readwrite'})!=='granted')throw Error('Permiso caducado');
  ensure(t);
  const file=await dir.getFileHandle(name,{create:true});
  const stream=await file.createWritable();
  try{ensure(t);await stream.write(blob);ensure(t);await stream.close();}
  catch(e){await stream.abort().catch(()=>{});throw e;}
  const stored=await file.getFile();
  const digest=async f=>new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer()));
  const a=await digest(blob),b=await digest(stored);
  if(!a.every((v,i)=>v===b[i]))throw Error('La verificación del archivo ha fallado');
 }
 function log(message){
  say('result',message);
  const row=document.createElement('li');row.textContent=new Date().toLocaleString('es-ES')+' · '+message;
  el('log').prepend(row);
 }
 async function create(pass,partial,targets,repeat){
  if(busy)return;
  busy=true;const t=epoch;
  const submit=el('create').querySelector('[type=submit]');submit.disabled=true;
  try{
   say('result','Leyendo datos autorizados y cifrando…');
   const data=await snapshot(t,partial);
   const blob=await vault.seal(data,pass);
   await vault.open(blob,pass);ensure(t);
   const name='KairuTech-'+data.created.replace(/[:.]/g,'-')+'-'+crypto.randomUUID()+'.ktb';
   const outcomes=[];let failed=false;
   for(const [label,dir] of targets){
    ensure(t);
    try{await write(dir,name,blob,t);outcomes.push(label+' verificada');}
    catch(e){failed=true;outcomes.push(label+' falló · '+e.message);}
   }
   ensure(t);
   if(!targets.size){
    const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=name;
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    outcomes.push('Descarga solicitada. Verifica el archivo guardado.');
   }
   log(vault.summary(data)+' · '+(blob.size/1e6).toFixed(2)+' MB · '+outcomes.join(' · '));
   if(repeat&&!failed&&!timer){
    timer=setInterval(()=>create(pass,partial,targets,false),86400000);
    el('stop').hidden=false;
   }
   if(failed)stop();
  }catch(e){if(valid(t)){stop();log('Copia interrumpida · '+e.message);}}
  finally{busy=false;submit.disabled=false;}
 }
 el('create').onsubmit=e=>{
  e.preventDefault();
  const form=e.target,pass=form.elements.pass.value,repeat=form.elements.daily.checked;
  if(pass!==form.elements.repeat.value)return say('result','Las frases no coinciden.');
  if(repeat&&!dirs.size)return say('result','Elige al menos una carpeta para repetir.');
  if(timer)return say('result','Detén la programación actual antes de iniciar otra.');
  form.reset();create(pass,el('partial').checked,new Map(dirs),repeat);
 };
 el('check').onsubmit=async e=>{
  e.preventDefault();const f=e.target,t=epoch;
  const file=f.elements.copy.files[0],pass=f.elements.secret.value;f.reset();
  try{const data=await vault.open(file,pass);ensure(t);say('checked','Copia verificada · '+vault.summary(data));}
  catch(err){if(valid(t))say('checked',err.message);}
 };
 window.addEventListener('crm-locked',()=>{
  epoch++;stop();dirs.clear();usage=null;
  for(const b of el('dirs').children)b.textContent=b.dataset.label;
  for(const k of ['result','checked','usage','log','level'])say(k,'');
  el('cap').value='';mode();dlg.close();
 });
})();
