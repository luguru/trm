import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
test('Social Trail: importación, modalidades, permisos, idempotencia y persistencia',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'trm-source-'));
 const env={...process.env,PORT:'0',HOST:'127.0.0.1',TRM_SOCIALTRAIL_AUTO_SYNC:'0',TRM_SOCIALTRAIL_DELAY_MS:'0',TRM_LOCATIONS_FILE:new URL('./municipios-fixture.json',import.meta.url).pathname,TRM_DB_PATH:path.join(dir,'trm.sqlite'),TRM_MEDIA_DIR:path.join(dir,'media'),TRM_ADMIN_DNI:'00000000T',TRM_ADMIN_NAME:'Admin Club',TRM_ADMIN_PASSWORD:'Testing-Secret-123456'};
 let proc,base;
 async function start(){proc=spawn(process.execPath,['--import',new URL('./mock-socialtrail-fetch.mjs',import.meta.url).pathname,new URL('../server.js',import.meta.url).pathname],{env,stdio:['ignore','pipe','pipe']});base=await new Promise((resolve,reject)=>{let buf='';const timer=setTimeout(()=>reject(new Error('Startup timeout')),8000);proc.stdout.on('data',d=>{buf+=d.toString();const m=buf.match(/TRM listo en (http:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1]);}});proc.once('exit',code=>{clearTimeout(timer);reject(new Error(`Server exit ${code}: ${buf}`));});});}
 async function stop(){if(proc){const current=proc;proc=null;current.kill();await new Promise(r=>current.once('exit',r));}}
 async function call(url,method='GET',body,cookie){const response=await fetch(base+url,{method,headers:{...(cookie?{cookie}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});return{status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
 try{
  await start();let r=await call('/api/auth/login','POST',{dni:'00000000T',password:'Testing-Secret-123456'});assert.equal(r.status,200);const admin=r.cookie;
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
  assert.equal(last.added,1,JSON.stringify(last));assert.equal(last.past_events,1,JSON.stringify(last));
  assert.equal(last.checked,2);
  r=await call('/api/races','GET',undefined,admin);assert.equal(r.status,200);assert.equal(r.data.races.length,1);const imported=r.data.races.find(x=>x.title==='Trail Desafío La Capitana');assert.ok(imported);assert.deepEqual(imported.distances.map(m=>m.distance_km),[11,17,26]);const id=imported.id;
  // Simula un registro histórico procedente de revisiones anteriores.
  // Debe permanecer en la BD, pero no mostrarse en el calendario activo.
  const auditDb=new DatabaseSync(env.TRM_DB_PATH);
  auditDb.prepare("INSERT INTO races(title,date,province,location,distance_km,elevation_m,source,source_url,description,status,created_at,import_provider) VALUES(?,?,?,?,?,?,?,?,?,'approved',?,?)")
    .run('Carrera antigua archivada','2025-01-18','29','Ronda',11,500,'socialtrail','https://calendario.socialtrail.es/evento/antigua/Antigua_2025','Archivo','2025-01-01T00:00:00.000Z','socialtrail');
  auditDb.close();
  r=await call('/api/races','GET',undefined,admin);
  assert.equal(r.data.races.length,1);
  assert.ok(!r.data.races.some(x=>x.title==='Carrera antigua archivada'));
  r=await call('/api/admin/races/sync','POST',{},admin);assert.equal(r.status,202);
  for(let i=0;i<100;i++){
   await new Promise(resolve=>setTimeout(resolve,80));
   const status=await call('/api/admin/races/sync','GET',undefined,admin);
   if(!status.data.running){assert.equal(status.data.last.added,0);break;}
  }
  r=await call('/api/races','GET',undefined,admin);assert.equal(r.data.races.length,1);assert.ok(r.data.races.some(x=>x.id===id));
  await stop();await start();r=await call('/api/auth/login','POST',{dni:'00000000T',password:'Testing-Secret-123456'});const again=r.cookie;
  r=await call('/api/races','GET',undefined,again);assert.equal(r.data.races.length,1);assert.equal(r.data.races.find(x=>x.id===id).distances.length,3);
 }finally{await stop();await rm(dir,{recursive:true,force:true});}
});
