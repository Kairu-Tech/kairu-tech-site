'use strict';
// KTB1 | salt (16) | nonce (12) | AES-GCM ciphertext including 128-bit tag.
// This codec is also used by the standalone recovery utility.
window.KairuVault=(()=>{
 const utf8=new TextEncoder(), magic=utf8.encode('KTB1');
 const limit=128*1024*1024;
 async function key(password,salt){
  const base=await crypto.subtle.importKey('raw',utf8.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,hash:'SHA-256',iterations:600000},
   base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 }
 async function seal(data,password){
  if(password.trim().length<14)throw Error('Usa una frase de al menos 14 caracteres.');
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const body=utf8.encode(JSON.stringify(data));
  if(body.length>limit)throw Error('La copia supera el límite local de 128 MiB. No se ha generado un archivo parcial.');
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:magic},await key(password,salt),body);
  return new Blob([magic,salt,iv,encrypted],{type:'application/octet-stream'});
 }
 async function open(file,password){
  if(!file||file.size<49||file.size>limit+48)throw Error('Tamaño de copia no válido.');
  const b=new Uint8Array(await file.arrayBuffer());
  if(!magic.every((x,i)=>x===b[i]))throw Error('Selecciona una copia KTB1.');
  let data;
  try{
   const body=await crypto.subtle.decrypt({name:'AES-GCM',iv:b.subarray(20,32),additionalData:magic},
    await key(password,b.subarray(4,20)),b.subarray(32));
   data=JSON.parse(new TextDecoder().decode(body));
  }catch{throw Error('Contraseña incorrecta o copia dañada.');}
  if(data?.format!=='kairu-export-1'||!Array.isArray(data.records)||!Array.isArray(data.directory?.contacts)||
    !Array.isArray(data.directory.accounts)||!Array.isArray(data.directory.links)||!Array.isArray(data.projects)||
    !(data.campaigns===null||Array.isArray(data.campaigns)))throw Error('Contenido no compatible.');
  return data;
 }
 function summary(d){
  return [new Date(d.created).toLocaleString('es-ES'),d.records.length+' fichas',d.directory.contacts.length+' contactos',
   d.directory.accounts.length+' cuentas de directorio',d.campaigns===null?'sin campañas':d.campaigns.length+' campañas'].join(' · ');
 }
 return {open,seal,summary};
})();
