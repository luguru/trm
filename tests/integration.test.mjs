import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {makeMockMail} from './mock-email.mjs';

const mail=await makeMockMail();
const tmp = await mkdtemp(path.join(os.tmpdir(),'trm-test-'));
let proc,origin;
async function call(endpoint,{method='GET',body,cookie}={}){
 const res=await fetch(origin+endpoint,{method,headers:{...(body?{'content-type':'application/json'}:{}),...(cookie?{cookie}:{})},body:body?JSON.stringify(body):undefined});
 const data=await res.json();return {status:res.status,data,cookie:res.headers.get('set-cookie')?.split(';')[0]};
}
try{
 const serverPath=new URL('../server.js',import.meta.url).pathname;
 proc=spawn(process.execPath,[serverPath],{env:{...process.env,...mail.env,PORT:'0',HOST:'127.0.0.1',TRM_LOCATIONS_FILE:new URL('./municipios-fixture.json',import.meta.url).pathname,TRM_DB_PATH:path.join(tmp,'test.sqlite'),TRM_MEDIA_DIR:path.join(tmp,'media'),TRM_ADMIN_DNI:'00000000T',TRM_ADMIN_NAME:'Admin Club',TRM_ADMIN_PASSWORD:'Testing-Secret-123456'},stdio:['ignore','pipe','pipe']});
 origin=await new Promise((resolve,reject)=>{
  const t=setTimeout(()=>reject(new Error('El servidor no inició')),7000);
  let out='';proc.stdout.on('data',x=>{out+=x.toString();const m=out.match(/TRM listo en (http:\/\/[^\s]+)/);if(m){clearTimeout(t);resolve(m[1]);}});
  proc.stderr.on('data',x=>{if(x.toString().includes('Error:')){clearTimeout(t);reject(Error(x.toString()));}});
 });
 await test('flujo completo: alta, activación, carrera, notificaciones y cima',async()=>{
   let r=await call('/api/auth/login',{method:'POST',body:{dni:'00000000T',password:'Testing-Secret-123456'}});
   assert.equal(r.status,200);const admin=r.cookie;assert.ok(admin);
   r=await call('/api/admin/members',{method:'POST',cookie:admin,body:{dni:'12345678Z',name:'Ana Senderos',role:'default',email:'ana@example.com'}});
   assert.equal(r.status,201);const code=mail.code();
   r=await call('/api/auth/check',{method:'POST',body:{dni:'12345678Z'}});assert.deepEqual(r.data,{exists:true,activated:false});
   r=await call('/api/auth/check',{method:'POST',body:{dni:'11111111H'}});assert.equal(r.data.exists,false);
   // Una clave débil debe rechazarse sin consumir el código de activación.
   r=await call('/api/auth/activate',{method:'POST',body:{dni:'12345678Z',code,password:'123456789012345'}});
   assert.equal(r.status,400);
   assert.match(r.data.error,/contraseña/i);
   r=await call('/api/auth/activate',{method:'POST',body:{dni:'12345678Z',code,password:'Ana-pass-2027!!'}});
   assert.equal(r.status,200);const ana=r.cookie;
   r=await call('/api/races',{method:'POST',cookie:ana,body:{title:'Carrera de prueba',date:'2027-03-21',location:'Málaga',province:'29',distance_km:'15',elevation_m:'700',source:'dorsalchip',source_url:'https://example.com/race',distance_km:'15',elevation_m:'700'}});
   assert.equal(r.data.status,'pending');const raceId=r.data.id;
   r=await call('/api/races',{cookie:ana});assert.equal(r.data.races.length,1);
   r=await call('/api/admin/pending',{cookie:admin});assert.equal(r.data.races.length,1);
   r=await call(`/api/admin/races/${raceId}/review`,{method:'POST',cookie:admin,body:{action:'approved'}});assert.equal(r.status,200);
   r=await call(`/api/races/${raceId}/join`,{method:'POST',cookie:ana});assert.equal(r.status,200);
   r=await call(`/api/races/${raceId}/join`,{method:'POST',cookie:admin});assert.equal(r.status,200);
   r=await call('/api/dashboard',{cookie:ana});
   assert.equal(r.status,200);
   assert.equal(r.data.myUpcoming.length,1);
   assert.equal(r.data.myUpcoming[0].id,raceId);
   assert.equal(r.data.myUpcoming[0].attendees,2);
   assert.equal(r.data.myUpcoming[0].offer_car,0);
   r=await call('/api/dashboard',{cookie:admin});
   assert.equal(r.status,200);
   assert.equal(r.data.myUpcoming.length,1);
   r=await call('/api/notifications',{cookie:ana});assert.ok(r.data.notifications.some(n=>n.text.includes('también acudirá')));
   r=await call('/api/peaks',{cookie:ana});assert.equal(r.data.peaks.length,12);assert.equal(r.data.peaks[11].altitude,2066);
   const gpx='data:application/gpx+xml;base64,'+Buffer.from('<?xml version="1.0"?><gpx version="1.1"><trk></trk></gpx>').toString('base64');
   const jpg='data:image/jpeg;base64,'+Buffer.from([0xff,0xd8,0xff,0x10,0x11]).toString('base64');
   r=await call('/api/peaks/1/completions',{method:'POST',cookie:ana,body:{completed_on:'2027-02-02',photo_base64:jpg,track_base64:gpx,social_url:'https://example.com/post',notes:'Cima realizada'}});
   assert.equal(r.status,201);
   r=await call('/api/admin/pending',{cookie:admin});assert.equal(r.data.completions.length,1);
   const submissionId=r.data.completions[0].id;
   const proof=await fetch(`${origin}/api/completions/${submissionId}/photo`,{headers:{cookie:admin}});
   assert.equal(proof.status,200);assert.equal(proof.headers.get('content-type'),'image/jpeg');
   const noAuth=await fetch(`${origin}/api/completions/${submissionId}/photo`);assert.equal(noAuth.status,401);
   r=await call(`/api/admin/completions/${submissionId}/review`,{method:'POST',cookie:admin,body:{action:'approved'}});assert.equal(r.status,200);
   r=await call('/api/peaks',{cookie:ana});assert.equal(r.data.peaks[0].my_status,'approved');assert.equal(r.data.peaks[0].completed_count,1);
   r=await call('/api/dashboard',{cookie:ana});assert.equal(r.data.approved,1);
   r=await call('/api/admin/config',{method:'PUT',cookie:admin,body:{deadline:'2027-11-25'}});assert.equal(r.status,200);
   r=await call('/api/config',{cookie:ana});assert.deepEqual(r.data,{deadline:'2027-11-25',deadlineConfirmed:true});
   r=await call('/api/admin/members',{cookie:ana});assert.equal(r.status,403);
   r=await call('/api/peaks/2/routes',{method:'POST',cookie:ana,body:{title:'Ruta propuesta por una socia',source:'wikiloc',url:'https://www.wikiloc.com/trails',distance_km:12,elevation_m:650}});
   assert.equal(r.data.status,'pending');
   r=await call('/api/admin/pending',{cookie:admin});assert.equal(r.data.routes.length,1);
   r=await call(`/api/admin/routes/${r.data.routes[0].id}/review`,{method:'POST',cookie:admin,body:{action:'approved'}});
   assert.equal(r.status,200);
   r=await call('/api/peaks/2',{cookie:ana});assert.equal(r.data.routes[0].status,'approved');
   r=await call('/api/admin/races/import',{method:'POST',cookie:admin,body:{csv:'titulo;fecha;provincia_ine;localidad;distancia_km;desnivel_m;fuente;url\nMaratón trail importado;2027-10-10;29;Ronda;42;1800;socialtrail;https://example.com/trail'}});
   assert.equal(r.status,200);assert.equal(r.data.added.length,1);
 });
} finally {if(proc){proc.kill();await new Promise(r=>proc.once('exit',r));}await rm(tmp,{recursive:true,force:true});await mail.close();}
