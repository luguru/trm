import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {makeMockMail} from './mock-email.mjs';

test('perfil editable, privacidad, foto, participaciones y persistencia',async()=>{
 const mail=await makeMockMail();const dir=await mkdtemp(path.join(os.tmpdir(),'trm-profile-'));
 const env={...process.env,...mail.env,PORT:'0',HOST:'127.0.0.1',TRM_LOCATIONS_FILE:new URL('./municipios-fixture.json',import.meta.url).pathname,TRM_DB_PATH:path.join(dir,'trm.sqlite'),TRM_MEDIA_DIR:path.join(dir,'media'),TRM_ADMIN_DNI:'00000000T',TRM_ADMIN_NAME:'Admin Club',TRM_ADMIN_PASSWORD:'Testing-Secret-123456'};
 const serverPath=new URL('../server.js',import.meta.url).pathname;
 let proc;const start=async()=>{
  const p=spawn(process.execPath,[serverPath],{env,stdio:['ignore','pipe','pipe']});proc=p;
  const origin=await new Promise((resolve,reject)=>{let buf='';const timer=setTimeout(()=>reject(Error('server timeout')),8000);p.stdout.on('data',d=>{buf+=d.toString();const m=buf.match(/TRM listo en (http:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1]);}});p.once('exit',c=>{clearTimeout(timer);reject(Error(`server exited ${c}`));});});return origin;
 };
 let origin;
 const call=async(u,{method='GET',cookie,body}={})=>{const r=await fetch(origin+u,{method,headers:{...(cookie?{cookie}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:r.headers.get('content-type')?.includes('application/json')?await r.json():null,cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 try{
 origin=await start();
 let r=await call('/api/auth/login',{method:'POST',body:{dni:'00000000T',password:'Testing-Secret-123456'}});const admin=r.cookie;assert.equal(r.status,200);
 r=await call('/api/admin/members',{method:'POST',cookie:admin,body:{name:'Lola Prueba',dni:'12345678Z',role:'default',email:'lola@example.com'}});assert.equal(r.status,201);
 const code=mail.code();r=await call('/api/auth/activate',{method:'POST',body:{dni:'12345678Z',code,password:'SuperSecret12345!'}});assert.equal(r.status,200);const lola=r.cookie;
 r=await call('/api/me/profile',{cookie:lola});assert.equal(r.data.profile.dni,'12345678Z');
 r=await call('/api/me/profile',{method:'PATCH',cookie:lola,body:{name:'Lola Corredora',city:'Málaga',bio:'Compartimos rutas y carreras',wikiloc_url:'https://www.wikiloc.com/user',strava_url:'https://www.strava.com/athletes/100',instagram_url:'',facebook_url:'',contact_url:'',carpool:true,share_email:false}});assert.equal(r.status,200);
 const memberId=(await call('/api/me/profile',{cookie:lola})).data.profile.id;
 r=await call(`/api/profiles/${memberId}`);assert.equal(r.status,401);
 r=await call(`/api/profiles/${memberId}`,{cookie:admin});assert.equal(r.status,200);assert.equal(r.data.profile.name,'Lola Corredora');assert.equal(r.data.profile.email,null);assert.equal(r.data.profile.carpool,undefined);assert.equal(r.data.profile.dni,undefined);
 r=await call('/api/me/profile',{method:'PATCH',cookie:lola,body:{name:'Lola Corredora',wikiloc_url:'javascript:alert(1)'}});assert.equal(r.status,400);
 const jpeg='data:image/jpeg;base64,'+Buffer.from([255,216,255,1,2,3]).toString('base64');
 r=await call('/api/me/profile',{method:'PATCH',cookie:lola,body:{name:'Lola Corredora',avatar_base64:jpeg,share_email:true,carpool:true}});assert.equal(r.status,200);
 r=await call(`/api/profiles/${memberId}`,{cookie:admin});assert.equal(r.data.profile.email,'lola@example.com');assert.ok(r.data.profile.avatar_url);
 let photo=await fetch(origin+r.data.profile.avatar_url,{headers:{cookie:admin}});assert.equal(photo.status,200);assert.equal(photo.headers.get('content-type'),'image/jpeg');
 photo=await fetch(origin+r.data.profile.avatar_url);assert.equal(photo.status,401);
 r=await call('/api/races',{method:'POST',cookie:admin,body:{title:'Carrera Social',date:'2027-06-11',location:'Málaga',province:'29',distance_km:'15',elevation_m:'700',source:'otro',source_url:'https://example.org/perfiles'}});const raceId=r.data.id;assert.equal(r.status,201);
 r=await call(`/api/races/${raceId}/join`,{method:'POST',cookie:lola});assert.equal(r.status,200);
 r=await call('/api/races',{cookie:admin});assert.equal(r.data.races.find(x=>x.id===raceId).participants[0].name,'Lola Corredora');
 r=await call('/api/me/profile',{method:'PATCH',cookie:lola,body:{name:'Lola Corredora',remove_avatar:true,share_email:false,carpool:false}});assert.equal(r.status,200);
 r=await call(`/api/profiles/${memberId}`,{cookie:admin});assert.equal(r.data.profile.avatar_url,null);
 proc.kill();await new Promise(resolve=>proc.once('exit',resolve));proc=null;
 origin=await start();r=await call(`/api/profiles/${memberId}`,{cookie:admin});assert.equal(r.status,200);assert.equal(r.data.profile.name,'Lola Corredora');assert.equal(r.data.profile.email,null);
 }finally{if(proc){proc.kill();await new Promise(resolve=>proc.once('exit',resolve));}await mail.close();await rm(dir,{recursive:true,force:true});}
});
