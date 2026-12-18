import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {makeMockMail} from './mock-email.mjs';

const mail=await makeMockMail();
const tmp=await mkdtemp(path.join(os.tmpdir(),'trm-persist-'));
const env={...process.env,...mail.env,PORT:'0',HOST:'127.0.0.1',TRM_LOCATIONS_FILE:new URL('./municipios-fixture.json',import.meta.url).pathname,TRM_DB_PATH:path.join(tmp,'persist.sqlite'),TRM_MEDIA_DIR:path.join(tmp,'media'),TRM_ADMIN_DNI:'00000000T',TRM_ADMIN_NAME:'Admin Club',TRM_ADMIN_PASSWORD:'Testing-Secret-123456'};
async function start(){
 const p=spawn(process.execPath,[new URL('../server.js',import.meta.url).pathname],{env,stdio:['ignore','pipe','pipe']});
 const origin=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('No arrancó')),6000);
  p.stdout.on('data',buf=>{const match=buf.toString().match(/TRM listo en (http:\/\/[^\s]+)/);if(match){clearTimeout(timer);resolve(match[1]);}});
  p.once('exit',code=>{clearTimeout(timer);reject(Error(`Servidor terminó: ${code}`));});
 });
 return {p,origin};
}
async function stop(p){p.kill();await new Promise(resolve=>p.once('exit',resolve));}
async function api(origin,url,cookie,method='GET',body){
 const r=await fetch(origin+url,{method,headers:{...(cookie?{cookie}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
try{
 await test('socios y carreras persisten tras reiniciar el servidor',async()=>{
  let server=await start();
  let login=await api(server.origin,'/api/auth/login',null,'POST',{dni:'00000000T',password:'Testing-Secret-123456'});
  assert.equal(login.status,200);
  const auth=login.cookie;
  let created=await api(server.origin,'/api/admin/members',auth,'POST',{name:'Marina Sierra',dni:'12345678Z',role:'default',email:'marina@example.com'});
  assert.equal(created.status,201);
  const code=mail.code();
  created=await api(server.origin,'/api/races',auth,'POST',{title:'Carrera Test Marzo',date:'2027-03-20',location:'Málaga',province:'29',distance_km:'15',elevation_m:'700',source:'otro',source_url:'https://example.org/persistencia'});
  assert.equal(created.status,201);const raceId=created.data.id;
  await stop(server.p);
  server=await start();
  try{
   login=await api(server.origin,'/api/auth/login',null,'POST',{dni:'00000000T',password:'Testing-Secret-123456'});
   assert.equal(login.status,200);
   const members=await api(server.origin,'/api/admin/members',login.cookie);
   assert.equal(members.data.members.filter(x=>x.dni==='12345678Z').length,1);
   const races=await api(server.origin,'/api/races',login.cookie);
   assert.equal(races.data.races.find(x=>x.id===raceId)?.title,'Carrera Test Marzo');
   const duplicated=await api(server.origin,'/api/admin/members',login.cookie,'POST',{name:'Marina Sierra',dni:'12345678Z',role:'default',email:'marina@example.com'});
   assert.equal(duplicated.status,409);
   const activated=await api(server.origin,'/api/auth/activate',null,'POST',{dni:'12345678Z',code,password:'Strong-pass-2027!!'});
   assert.equal(activated.status,200);
  }finally{await stop(server.p);}
 });
}finally{await rm(tmp,{recursive:true,force:true});await mail.close();}
