import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {makeMockMail} from './mock-email.mjs';

test('una carrera agrupa modalidades y permite inscripción y coche por carrera con persistencia',async()=>{
 const mail=await makeMockMail();const dir=await mkdtemp(path.join(os.tmpdir(),'trm-distances-'));
 const env={...process.env,...mail.env,PORT:'0',HOST:'127.0.0.1',TRM_LOCATIONS_FILE:new URL('./municipios-fixture.json',import.meta.url).pathname,TRM_DB_PATH:path.join(dir,'trm.sqlite'),TRM_MEDIA_DIR:path.join(dir,'media'),TRM_ADMIN_DNI:'00000000T',TRM_ADMIN_NAME:'Admin Club',TRM_ADMIN_PASSWORD:'Testing-Secret-123456'};
 let proc,base;
 async function start(){proc=spawn(process.execPath,[new URL('../server.js',import.meta.url).pathname],{env,stdio:['ignore','pipe','pipe']});base=await new Promise((resolve,reject)=>{let buf='';const timer=setTimeout(()=>reject(new Error('Timeout')),8000);proc.stdout.on('data',d=>{buf+=d.toString();const m=buf.match(/TRM listo en (http:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1]);}});proc.once('exit',code=>{clearTimeout(timer);reject(Error(`server exited ${code}: ${buf}`));});});}
 async function stop(){if(proc){const current=proc;proc=null;current.kill();await new Promise(r=>current.once('exit',r));}}
 async function call(url,method='GET',body,cookie){const response=await fetch(base+url,{method,headers:{...(cookie?{cookie}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
 try{
  await start();
  let r=await call('/api/auth/login','POST',{dni:'00000000T',password:'Testing-Secret-123456'});const admin=r.cookie;assert.equal(r.status,200);
  r=await call('/api/admin/members','POST',{dni:'12345678Z',name:'Socio Uno',email:'uno@example.com',role:'default'},admin);assert.equal(r.status,201);
  r=await call('/api/auth/activate','POST',{dni:'12345678Z',code:mail.code(),password:'Test-pass-2027!!'});assert.equal(r.status,200);
  r=await call('/api/auth/login','POST',{dni:'12345678Z',password:'Test-pass-2027!!'});const member=r.cookie;assert.equal(r.status,200);
  const baseRace={title:'Trail Multimodal TRM',date:'2027-05-01',province:'29',location:'Málaga',source:'otro',source_url:'https://example.org/multidistancia'};
  const distances=[{distance_km:27,elevation_m:1500},{distance_km:17,elevation_m:700},{distance_km:11,elevation_m:400}];
  r=await call('/api/races','POST',{...baseRace,distances},member);assert.equal(r.status,201);const id=r.data.id;assert.equal(r.data.status,'pending');
  r=await call('/api/admin/pending','GET',undefined,admin);assert.equal(r.data.races.find(x=>x.id===id).distances.length,3);
  r=await call(`/api/admin/races/${id}/review`,'POST',{action:'approved'},admin);assert.equal(r.status,200);
  r=await call('/api/races','GET',undefined,member);let race=r.data.races.find(x=>x.id===id);assert.equal(race.distances.length,3);assert.equal(race.attendees,0);
  const mode11=race.distances.find(x=>x.distance_km===11);const mode27=race.distances.find(x=>x.distance_km===27);
  r=await call(`/api/races/${id}/join`,'POST',{distance_id:999999,offer_car:false},member);assert.equal(r.status,400);
  r=await call(`/api/races/${id}/join`,'POST',{distance_id:mode11.id,offer_car:true},member);assert.equal(r.status,200);
  r=await call('/api/races','GET',undefined,member);race=r.data.races.find(x=>x.id===id);assert.equal(race.attendees,1);assert.equal(race.my_signup.distance_id,mode11.id);assert.equal(race.participants[0].offer_car,1);
  r=await call(`/api/admin/races/${id}`,'PUT',{...baseRace,distances:race.distances.filter(d=>d.id!==mode11.id)},admin);assert.equal(r.status,400,'no se puede eliminar modalidad inscrita');
  r=await call('/api/races','GET',undefined,member);race=r.data.races.find(x=>x.id===id);assert.equal(race.distances.length,3,'la edición fallida debe revertirse');
  r=await call(`/api/races/${id}/join`,'POST',{distance_id:mode27.id,offer_car:false},member);assert.equal(r.status,200);
  r=await call('/api/races','GET',undefined,member);race=r.data.races.find(x=>x.id===id);assert.equal(race.attendees,1);assert.equal(race.my_signup.offer_car,0);assert.equal(race.my_signup.distance_id,mode27.id);
  r=await call(`/api/admin/races/${id}`,'PUT',{...baseRace,distances:race.distances.map(x=>({...x,elevation_m:x.elevation_m+10}))},admin);assert.equal(r.status,200);
  r=await call('/api/races','POST',{...baseRace,title:'Otra carrera',date:'2027-06-01',distances:[{distance_km:10,elevation_m:300}]},admin);assert.equal(r.status,201);const otherId=r.data.id;
  r=await call(`/api/races/${otherId}/join`,'POST',{distance_id:(await call('/api/races','GET',undefined,member)).data.races.find(x=>x.id===otherId).distances[0].id,offer_car:true},member);assert.equal(r.status,200);
  r=await call('/api/races','GET',undefined,member);assert.equal(r.data.races.find(x=>x.id===id).my_signup.offer_car,0);assert.equal(r.data.races.find(x=>x.id===otherId).my_signup.offer_car,1);
  await stop();await start();r=await call('/api/races','GET',undefined,member);race=r.data.races.find(x=>x.id===id);assert.equal(race.distances.length,3);assert.equal(race.my_signup.distance_id,mode27.id);assert.equal(race.my_signup.offer_car,0);
  r=await call(`/api/races/${id}/join`,'DELETE',undefined,member);assert.equal(r.status,200);
  r=await call('/api/races','GET',undefined,member);assert.equal(r.data.races.find(x=>x.id===id).attendees,0);
 }finally{await stop();await mail.close();await rm(dir,{recursive:true,force:true});}
});
