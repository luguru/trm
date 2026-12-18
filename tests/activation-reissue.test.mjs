import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {makeMockMail} from './mock-email.mjs';

await test('regeneración segura: permiso, invalidación del anterior, activación y no reemisión',async()=>{
 const mail=await makeMockMail();
 const dir=await mkdtemp(path.join(os.tmpdir(),'trm-reissue-'));
 const env={...process.env,...mail.env,PORT:'0',HOST:'127.0.0.1',TRM_LOCATIONS_FILE:new URL('./municipios-fixture.json',import.meta.url).pathname,TRM_DB_PATH:path.join(dir,'trm.sqlite'),TRM_MEDIA_DIR:path.join(dir,'media'),TRM_ADMIN_DNI:'00000000T',TRM_ADMIN_NAME:'Admin Club',TRM_ADMIN_PASSWORD:'Testing-Secret-123456'};
 const proc=spawn(process.execPath,[new URL('../server.js',import.meta.url).pathname],{env,stdio:['ignore','pipe','pipe']});
 try{
  const origin=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('No inició')),7000);proc.stdout.on('data',data=>{const match=data.toString().match(/TRM listo en (http:\/\/[^\s]+)/);if(match){clearTimeout(timeout);resolve(match[1]);}});proc.once('exit',code=>{clearTimeout(timeout);reject(Error(`Terminó ${code}`));});});
  const call=async(p,{method='GET',body,cookie}={})=>{const r=await fetch(origin+p,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(cookie?{cookie}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};};
  let r=await call('/api/auth/login',{method:'POST',body:{dni:'00000000T',password:'Testing-Secret-123456'}});assert.equal(r.status,200);const admin=r.cookie;
  r=await call('/api/admin/members',{method:'POST',cookie:admin,body:{name:'Socio Pendiente',dni:'12345678Z',role:'default',email:'pendiente@example.com'}});assert.equal(r.status,201);const oldCode=mail.code();
  r=await call('/api/admin/members',{cookie:admin});const id=r.data.members.find(m=>m.dni==='12345678Z').id;
  assert.equal((await call(`/api/admin/members/${id}/activation-code`,{method:'POST'})).status,401);
  r=await call(`/api/admin/members/${id}/activation-code`,{method:'POST',cookie:admin});assert.equal(r.status,200);const newCode=mail.code();assert.notEqual(newCode,oldCode);
  r=await call('/api/auth/activate',{method:'POST',body:{dni:'12345678Z',code:oldCode,password:'SuperSecret12345!'}});assert.equal(r.status,403);
  r=await call('/api/auth/activate',{method:'POST',body:{dni:'12345678Z',code:newCode,password:'SuperSecret12345!'}});assert.equal(r.status,200);
  r=await call(`/api/admin/members/${id}/activation-code`,{method:'POST',cookie:admin});assert.equal(r.status,409);
  r=await call('/api/admin/members',{cookie:admin});assert.equal(r.data.members.find(m=>m.id===id).activated,1);
  const js=await readFile(new URL('../public/app.js',import.meta.url),'utf8');const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
  assert.match(html,/id="auth-feedback"[^>]+hidden/);assert.match(js,/function setAuthFeedback\(/);assert.match(js,/data-reissue-id/);
 }finally{proc.kill();await new Promise(resolve=>proc.once('exit',resolve));await rm(dir,{recursive:true,force:true});await mail.close();}
});
