import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {makeMockMail} from './mock-email.mjs';

const mail=await makeMockMail();
const dir=await mkdtemp(path.join(os.tmpdir(),'trm-corrections-'));
const env={...process.env,...mail.env,PORT:'0',HOST:'127.0.0.1',TRM_LOCATIONS_FILE:new URL('./municipios-fixture.json',import.meta.url).pathname,TRM_DB_PATH:path.join(dir,'trm.sqlite'),TRM_MEDIA_DIR:path.join(dir,'media'),TRM_ADMIN_DNI:'00000000T',TRM_ADMIN_NAME:'Admin Club',TRM_ADMIN_PASSWORD:'Testing-Secret-123456'};
let proc;
async function request(base,url,method='GET',body,cookie){const response=await fetch(base+url,{method,headers:{...(body?{'content-type':'application/json'}:{}),...(cookie?{cookie}:{})},body:body?JSON.stringify(body):undefined});return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
try{
 proc=spawn(process.execPath,[new URL('../server.js',import.meta.url).pathname],{env,stdio:['ignore','pipe','pipe']});
 const base=await new Promise((resolve,reject)=>{let buf='';const timer=setTimeout(()=>reject(Error('server timeout')),10000);proc.stdout.on('data',d=>{buf+=d.toString();const m=buf.match(/TRM listo en (http:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1]);}});proc.once('exit',code=>{clearTimeout(timer);reject(Error(`server exited ${code}`));});});
 await test('corrección propuesta no altera carrera, admin aprueba o rechaza, preserva inscripciones y modalidades',async()=>{
  let r=await request(base,'/api/auth/login','POST',{dni:'00000000T',password:'Testing-Secret-123456'});assert.equal(r.status,200);const admin=r.cookie;
  r=await request(base,'/api/admin/members','POST',{name:'Socio Test',dni:'12345678Z',role:'default',email:'socio@example.com'},admin);assert.equal(r.status,201);
  r=await request(base,'/api/auth/activate','POST',{dni:'12345678Z',code:mail.code(),password:'Test-pass-2027!!'});assert.equal(r.status,200);
  r=await request(base,'/api/auth/login','POST',{dni:'12345678Z',password:'Test-pass-2027!!'});assert.equal(r.status,200);const member=r.cookie;
  const original={title:'Trail de Prueba',date:'2027-03-20',province:'29',location:'Málaga',source:'otro',source_url:'https://example.org/carrera-corregible',description:'Original',distances:[{distance_km:10,elevation_m:300},{distance_km:20,elevation_m:800}]};
  r=await request(base,'/api/races','POST',original,admin);assert.equal(r.status,201);const id=r.data.id;
  r=await request(base,'/api/races','GET',undefined,member);let race=r.data.races.find(x=>x.id===id);assert.equal(race.distances.length,2);
  const selected=race.distances[1].id;
  r=await request(base,`/api/races/${id}/join`,'POST',{distance_id:selected,offer_car:true},member);assert.equal(r.status,200);
  const proposed={...original,title:'Trail de Prueba 2027',date:'2027-03-21',distances:race.distances,reason:'El organizador ha modificado la fecha oficial'};
  r=await request(base,`/api/races/${id}/corrections`,'POST',proposed,member);assert.equal(r.status,201);const correctionId=r.data.id;
  r=await request(base,`/api/races/${id}/corrections`,'POST',proposed,member);assert.equal(r.status,409);
  r=await request(base,'/api/races','GET',undefined,member);race=r.data.races.find(x=>x.id===id);assert.equal(race.title,original.title);assert.equal(race.date,original.date);
  r=await request(base,'/api/admin/pending','GET',undefined,member);assert.equal(r.status,403);
  r=await request(base,'/api/admin/pending','GET',undefined,admin);assert.equal(r.status,200);assert.equal(r.data.corrections.length,1);assert.equal(r.data.corrections[0].proposal.date,proposed.date);
  r=await request(base,`/api/admin/race-corrections/${correctionId}/review`,'POST',{action:'approved'},member);assert.equal(r.status,403);
  r=await request(base,`/api/admin/race-corrections/${correctionId}/review`,'POST',{action:'approved'},admin);assert.equal(r.status,200);
  r=await request(base,'/api/races','GET',undefined,member);race=r.data.races.find(x=>x.id===id);assert.equal(race.title,proposed.title);assert.equal(race.date,proposed.date);assert.equal(race.attendees,1);assert.equal(race.my_signup.distance_id,selected);assert.equal(race.my_signup.offer_car,1);
  r=await request(base,`/api/admin/race-corrections/${correctionId}/review`,'POST',{action:'rejected'},admin);assert.equal(r.status,404);
  const cancel={...proposed,title:'Trail falso',reason:'El nombre del cartel del organizador no coincide'};
  r=await request(base,`/api/races/${id}/corrections`,'POST',cancel,member);assert.equal(r.status,201);
  r=await request(base,`/api/admin/race-corrections/${r.data.id}/review`,'POST',{action:'rejected',note:'No está acreditado'},admin);assert.equal(r.status,200);
  r=await request(base,'/api/races','GET',undefined,member);race=r.data.races.find(x=>x.id===id);assert.equal(race.title,proposed.title);
  const stale={...proposed,title:'Corrección ya desactualizada',reason:'El calendario oficial tiene otro título'};
  r=await request(base,`/api/races/${id}/corrections`,'POST',stale,member);assert.equal(r.status,201);const staleId=r.data.id;
  const administrative={...proposed,title:'Modificado por administración'};
  r=await request(base,`/api/admin/races/${id}`,'PUT',administrative,admin);assert.equal(r.status,200);
  r=await request(base,`/api/admin/race-corrections/${staleId}/review`,'POST',{action:'approved'},admin);assert.equal(r.status,409);
  r=await request(base,'/api/races','GET',undefined,member);race=r.data.races.find(x=>x.id===id);assert.equal(race.title,administrative.title);
  r=await request(base,`/api/admin/race-corrections/${staleId}/review`,'POST',{action:'rejected',note:'Ya actualizada'},admin);assert.equal(r.status,200);
  const withoutEnrolled={...administrative,reason:'Quiero eliminar una modalidad que tiene inscritos',distances:race.distances.filter(d=>d.id!==selected)};
  r=await request(base,`/api/races/${id}/corrections`,'POST',withoutEnrolled,member);assert.equal(r.status,400);
 });
}finally{proc?.kill();await rm(dir,{recursive:true,force:true});await mail.close();}
