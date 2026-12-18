import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
test('Social Trail: no duplica una carrera manual con fecha desplazada y detecta conflictos históricos',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'trm-source-'));
 const env={...process.env,PORT:'0',HOST:'127.0.0.1',TRM_SOCIALTRAIL_AUTO_SYNC:'0',TRM_SOCIALTRAIL_DELAY_MS:'0',TRM_LOCATIONS_FILE:new URL('./municipios-fixture.json',import.meta.url).pathname,TRM_DB_PATH:path.join(dir,'trm.sqlite'),TRM_MEDIA_DIR:path.join(dir,'media'),TRM_ADMIN_DNI:'00000000T',TRM_ADMIN_NAME:'Admin Club',TRM_ADMIN_PASSWORD:'Testing-Secret-123456'};
 let proc,base;
 async function start(){proc=spawn(process.execPath,['--import',new URL('./mock-socialtrail-fetch.mjs',import.meta.url).pathname,new URL('../server.js',import.meta.url).pathname],{env,stdio:['ignore','pipe','pipe']});base=await new Promise((resolve,reject)=>{let buf='';const timer=setTimeout(()=>reject(new Error('Startup timeout')),8000);proc.stdout.on('data',d=>{buf+=d.toString();const m=buf.match(/TRM listo en (http:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1]);}});proc.once('exit',code=>{clearTimeout(timer);reject(new Error(`Server exit ${code}: ${buf}`));});});}
 async function stop(){if(proc){const current=proc;proc=null;current.kill();await new Promise(r=>current.once('exit',r));}}
 async function call(url,method='GET',body,cookie){const response=await fetch(base+url,{method,headers:{...(cookie?{cookie}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});return{status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
 try{
  await start();let r=await call('/api/auth/login','POST',{dni:'00000000T',password:'Testing-Secret-123456'});assert.equal(r.status,200);const admin=r.cookie;
  // Una fecha 17/01 introducida por el administrador no debe duplicarse
  // si la fuente muestra 18/01 con prefijo CxM.
  r=await call('/api/races','POST',{title:'CxM Trail Desafío La Capitana',date:'2027-01-18',province:'29',location:'Rincón de la Victoria',source:'otro',source_url:'https://example.org/carrera-manual',distances:[{distance_km:26,elevation_m:1700}]},admin);
  assert.equal(r.status,201,JSON.stringify(r.data));
  r=await call('/api/races','POST',{title:'Trail Desafío La Capitana',date:'2027-01-17',province:'29',location:'Rincón de la Victoria',source:'otro',source_url:'https://example.org/carrera-manual',distances:[{distance_km:17,elevation_m:800}]},admin);
  assert.equal(r.status,201,JSON.stringify(r.data));
  r=await call('/api/admin/races/conflicts','GET',undefined,admin);assert.equal(r.status,200);assert.equal(r.data.count,1);assert.equal(r.data.conflicts[0].dayDifference,1);
  r=await call('/api/admin/races/sync','POST');assert.equal(r.status,401);
  r=await call('/api/admin/races/sync','POST',{},admin);assert.equal(r.status,202,JSON.stringify(r.data));
  let last;
  for(let i=0;i<100;i++){
   await new Promise(resolve=>setTimeout(resolve,80));
   const status=await call('/api/admin/races/sync','GET',undefined,admin);
   last=status.data.last;
   if(!status.data.running)break;
  }
  assert.equal(last.status,'completed',JSON.stringify(last));
  assert.equal(last.discovered,2,JSON.stringify(last));
  assert.equal(last.expected,2);
  assert.equal(last.added,0,JSON.stringify(last));assert.equal(last.past_events,1,JSON.stringify(last));
  assert.equal(last.checked,2);
  r=await call('/api/admin/races/import-conflicts','GET');assert.equal(r.status,401);
  r=await call('/api/admin/races/import-conflicts','GET',undefined,admin);
  assert.equal(r.status,200,JSON.stringify(r.data));
  assert.equal(r.data.count,0,JSON.stringify(r.data)); // El evento del 17 ya existe en el club, no necesita revisión.
  r=await call('/api/races','GET',undefined,admin);assert.equal(r.status,200);assert.equal(r.data.races.length,2);assert.ok(!r.data.races.some(x=>x.title==='Trail de Ronda'));const id=r.data.races[0].id;
  r=await call('/api/admin/races/sync','POST',{},admin);assert.equal(r.status,202);
  for(let i=0;i<100;i++){
   await new Promise(resolve=>setTimeout(resolve,80));
   const status=await call('/api/admin/races/sync','GET',undefined,admin);
   if(!status.data.running){assert.equal(status.data.last.added,0);break;}
  }
  r=await call('/api/races','GET',undefined,admin);assert.equal(r.data.races.length,2);assert.ok(r.data.races.some(x=>x.id===id));
  await stop();await start();r=await call('/api/auth/login','POST',{dni:'00000000T',password:'Testing-Secret-123456'});const again=r.cookie;
  r=await call('/api/races','GET',undefined,again);assert.equal(r.data.races.length,2);assert.ok(r.data.races.find(x=>x.id===id));
 }finally{await stop();await rm(dir,{recursive:true,force:true});}
});
