import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {makeMockMail} from './mock-email.mjs';

const mail=await makeMockMail();
const dir=await mkdtemp(path.join(os.tmpdir(),'trm-race-edit-'));
const env={...process.env,...mail.env,PORT:'0',HOST:'127.0.0.1',TRM_LOCATIONS_FILE:new URL('./municipios-fixture.json',import.meta.url).pathname,TRM_DB_PATH:path.join(dir,'data.sqlite'),TRM_MEDIA_DIR:path.join(dir,'media'),TRM_ADMIN_DNI:'00000000T',TRM_ADMIN_NAME:'Admin Club',TRM_ADMIN_PASSWORD:'Testing-Secret-123456'};
let proc;
async function request(base,url,method='GET',body,cookie){const response=await fetch(base+url,{method,headers:{...(body?{'content-type':'application/json'}:{}),...(cookie?{cookie}:{})},body:body?JSON.stringify(body):undefined});return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
try{
 proc=spawn(process.execPath,[new URL('../server.js',import.meta.url).pathname],{env,stdio:['ignore','pipe','pipe']});
 const base=await new Promise((resolve,reject)=>{let buf='';const timer=setTimeout(()=>reject(Error('server timeout')),8000);proc.stdout.on('data',d=>{buf+=d.toString();const m=buf.match(/TRM listo en (http:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1]);}});proc.once('exit',code=>{clearTimeout(timer);reject(Error(`server exited ${code}`));});});
 await test('solo admin edita una carrera pendiente, persiste y luego aprueba',async()=>{
  let r=await request(base,'/api/auth/login','POST',{dni:'00000000T',password:'Testing-Secret-123456'});assert.equal(r.status,200);const admin=r.cookie;
  r=await request(base,'/api/admin/members','POST',{name:'Socio Test',dni:'12345678Z',role:'default',email:'socio@example.com'},admin);assert.equal(r.status,201);
  r=await request(base,'/api/auth/activate','POST',{dni:'12345678Z',code:mail.code(),password:'Test-pass-2027!!'});assert.equal(r.status,200);
  r=await request(base,'/api/auth/login','POST',{dni:'12345678Z',password:'Test-pass-2027!!'});assert.equal(r.status,200);const member=r.cookie;
  r=await request(base,'/api/races','POST',{title:'Original Carrera',date:'2027-01-17',location:'Málaga',province:'29',distance_km:'15',elevation_m:'700',source:'otro',source_url:'https://example.org/carrera'},member);assert.equal(r.status,201);const id=r.data.id;assert.equal(r.data.status,'pending');
  const edit={title:'Carrera Corregida',date:'2027-02-20',location:'Rincón de la Victoria',province:'29',distance_km:'27',elevation_m:'1500',source:'socialtrail',source_url:'https://example.com/carrera',description:'Revisada por administración'};
  r=await request(base,`/api/admin/races/${id}`,'PUT',edit,member);assert.equal(r.status,403);
  r=await request(base,`/api/admin/races/${id}`,'PUT',{...edit,date:'2027-02-31'},admin);assert.equal(r.status,400);
  r=await request(base,`/api/admin/races/${id}`,'PUT',edit,admin);assert.equal(r.status,200);
  r=await request(base,'/api/admin/pending','GET',undefined,admin);let race=r.data.races.find(x=>x.id===id);assert.equal(race.title,edit.title);assert.equal(race.date,edit.date);assert.equal(race.distance_km,27);assert.equal(race.elevation_m,1500);assert.equal(race.status,'pending');assert.equal(race.proposer,'Socio Test');
  r=await request(base,'/api/races','GET',undefined,member);assert.equal(r.data.races.find(x=>x.id===id).title,edit.title);
  r=await request(base,`/api/admin/races/${id}/review`,'POST',{action:'approved'},admin);assert.equal(r.status,200);
  r=await request(base,`/api/admin/races/${id}`,'PUT',edit,admin);assert.equal(r.status,200);assert.equal(r.data.status,'approved');
  r=await request(base,'/api/races','GET',undefined,member);race=r.data.races.find(x=>x.id===id);assert.equal(race.status,'approved');assert.equal(race.title,edit.title);
  r=await request(base,'/api/version','GET');assert.equal(r.status,200);assert.equal(r.data.version,25);assert.equal(r.data.features.raceEdit,true);
  r=await request(base,'/api/races','POST',{title:'Propuesta a rechazar',date:'2027-03-19',location:'Málaga',province:'29',distance_km:'15',elevation_m:'700',source:'otro',source_url:'https://example.org/carrera'},member);assert.equal(r.status,201);
  const rejectedId=r.data.id;
  r=await request(base,`/api/admin/races/${rejectedId}/review`,'POST',{action:'rejected'},admin);assert.equal(r.status,200);
  r=await request(base,'/api/admin/pending','GET',undefined,admin);assert.equal(r.data.races.some(x=>x.id===rejectedId),false);
  r=await request(base,'/api/races','GET',undefined,member);race=r.data.races.find(x=>x.id===rejectedId);assert.equal(race.status,'rejected');
  r=await request(base,'/api/races','GET',undefined,admin);race=r.data.races.find(x=>x.id===rejectedId);assert.equal(race.status,'rejected');
  // Una carrera publicada conserva el estado, notifica a los inscritos y puede eliminarse.
  const published={title:'Carrera aprobada TRM',date:'2027-04-04',province:'29',location:'Málaga',distance_km:999,elevation_m:9999,source:'otro',source_url:'https://example.org/carrera'};
  r=await request(base,'/api/races','POST',published,admin);assert.equal(r.status,201);const publishedId=r.data.id;assert.equal(r.data.status,'approved');
  r=await request(base,`/api/races/${publishedId}/join`,'POST',undefined,member);assert.equal(r.status,200);
  for(const [field,value] of [['distance_km',1000],['elevation_m',10000],['distance_km',''],['elevation_m',''],['province','41'],['location','Ronda (inventado)']]){
   r=await request(base,`/api/admin/races/${publishedId}`,'PUT',{...published,[field]:value},admin);assert.equal(r.status,400,`${field} debe rechazarse`);
  }
  r=await request(base,`/api/admin/races/${publishedId}`,'PUT',{...published,date:'2027-05-05',location:'Ronda'},member);assert.equal(r.status,403);
  r=await request(base,`/api/admin/races/${publishedId}`,'PUT',{...published,date:'2027-05-05',location:'Ronda'},admin);assert.equal(r.status,200);assert.equal(r.data.status,'approved');
  r=await request(base,'/api/races','GET',undefined,member);race=r.data.races.find(x=>x.id===publishedId);assert.equal(race.status,'approved');assert.equal(race.location,'Ronda');assert.equal(race.attendees,1);
  r=await request(base,'/api/notifications','GET',undefined,member);assert.ok(r.data.notifications.some(n=>n.text.includes('Se han actualizado')));
  r=await request(base,`/api/admin/races/${publishedId}`,'DELETE',undefined,member);assert.equal(r.status,403);
  r=await request(base,`/api/admin/races/${publishedId}`,'DELETE',undefined,admin);assert.equal(r.status,200);assert.equal(r.data.attendeesCancelled,1);
  r=await request(base,'/api/races','GET',undefined,member);assert.equal(r.data.races.some(x=>x.id===publishedId),false);
  r=await request(base,'/api/notifications','GET',undefined,member);assert.ok(r.data.notifications.some(n=>n.text.includes('ha eliminado')));
  r=await request(base,'/api/locations?province=29','GET',undefined,member);assert.equal(r.status,200);assert.ok(r.data.municipalities.includes('Málaga'));assert.ok(!r.data.municipalities.includes('Sevilla'));
  r=await request(base,'/api/locations?lookup=Málaga','GET',undefined,member);assert.deepEqual(r.data.matches,[{province:'29',name:'Málaga'}]);

 });
}finally{proc?.kill();await rm(dir,{recursive:true,force:true});await mail.close();}
