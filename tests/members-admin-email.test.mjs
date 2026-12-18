import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';

test('Email activation, resend, edit, deletion, restrictions and persistence',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'trm-mail-'));
 const messages=[];let shouldFail=false;
 const email=http.createServer(async(req,res)=>{let buf='';for await(const c of req)buf+=c;if(shouldFail){res.writeHead(500).end('bad');return;}messages.push(JSON.parse(buf));res.writeHead(200,{'Content-Type':'application/json'}).end('{"id":"mock"}');});
 await new Promise(resolve=>email.listen(0,'127.0.0.1',resolve));
 const env={...process.env,PORT:'0',HOST:'127.0.0.1',TRM_LOCATIONS_FILE:new URL('./municipios-fixture.json',import.meta.url).pathname,TRM_DB_PATH:path.join(dir,'trm.sqlite'),TRM_MEDIA_DIR:path.join(dir,'media'),TRM_ADMIN_DNI:'00000000T',TRM_ADMIN_NAME:'Admin Club',TRM_ADMIN_PASSWORD:'Testing-Secret-123456',TRM_MAIL_API_KEY:'testing',TRM_MAIL_FROM:'Club <club@example.com>',TRM_MAIL_API_URL:`http://127.0.0.1:${email.address().port}/emails`,APP_ORIGIN:'http://localhost:3000'};
 const proc=spawn(process.execPath,[new URL('../server.js',import.meta.url).pathname],{env,stdio:['ignore','pipe','pipe']});
 try{
 const origin=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Server timeout')),8000);proc.stdout.on('data',d=>{const m=d.toString().match(/TRM listo en (http:\/\/[^\s]+)/);if(m){clearTimeout(timeout);resolve(m[1]);}});proc.once('exit',code=>{clearTimeout(timeout);reject(Error(`server exited ${code}`));});});
 const call=async(p,{method='GET',body,cookie}={})=>{const r=await fetch(origin+p,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(cookie?{cookie}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 let r=await call('/api/auth/login',{method:'POST',body:{dni:'00000000T',password:'Testing-Secret-123456'}});assert.equal(r.status,200);const admin=r.cookie;
 r=await call('/api/admin/members',{method:'POST',cookie:admin,body:{name:'Lola Prueba',dni:'12345678Z',role:'default',email:'lola@example.com'}});assert.equal(r.status,201);assert.equal(r.data.activationCode,undefined);assert.equal(messages.length,1);const oldCode=messages[0].text.match(/es: ([^\n]+)/)[1];
 r=await call('/api/admin/members',{cookie:admin});const member=r.data.members.find(m=>m.dni==='12345678Z');assert.equal(member.email,'lola@example.com');
 r=await call(`/api/admin/members/${member.id}`,{method:'PATCH',cookie:admin,body:{name:'Lola Dos',email:'lola2@example.com',role:'default'}});assert.equal(r.status,200);assert.equal(messages.length,2);const editedCode=messages[1].text.match(/es: ([^\n]+)/)[1];
 shouldFail=true;r=await call(`/api/admin/members/${member.id}/activation-code`,{method:'POST',cookie:admin});assert.equal(r.status,502);shouldFail=false;
 r=await call('/api/auth/activate',{method:'POST',body:{dni:'12345678Z',code:editedCode,password:'SuperSecret12345!'}});assert.equal(r.status,200);const lola=r.cookie;
 r=await call(`/api/admin/members/${member.id}`,{method:'DELETE',cookie:lola,body:{confirmDni:'12345678Z'}});assert.equal(r.status,403);
 r=await call(`/api/admin/members/${member.id}`,{method:'DELETE',cookie:admin,body:{confirmDni:'invalid'}});assert.equal(r.status,400);
 r=await call(`/api/admin/members/${member.id}`,{method:'DELETE',cookie:admin,body:{confirmDni:'12345678Z'}});assert.equal(r.status,200);
 r=await call('/api/me',{cookie:lola});assert.equal(r.status,401);
 r=await call('/api/admin/members',{cookie:admin});assert.equal(r.data.members.some(m=>m.id===member.id),false);
 r=await call('/api/admin/members',{method:'POST',cookie:admin,body:{name:'Lola Nueva',dni:'12345678Z',role:'default',email:'lola@example.com'}});assert.equal(r.status,201);
 const id=(await call('/api/admin/members',{cookie:admin})).data.members.find(m=>m.dni==='12345678Z').id;
 r=await call(`/api/admin/members/${id}/activation-code`,{method:'POST',cookie:admin});assert.equal(r.status,200);assert.equal(r.data.activationCode,undefined);assert.equal(messages.length,4);
 const code=messages[3].text.match(/es: ([^\n]+)/)[1];assert.notEqual(code,oldCode);
 r=await call('/api/auth/activate',{method:'POST',body:{dni:'12345678Z',code,password:'SuperSecret12345!'}});assert.equal(r.status,200);
 r=await call('/api/admin/members/1',{method:'DELETE',cookie:admin,body:{confirmDni:'00000000T'}});assert.equal(r.status,409);
 }finally{proc.kill();await new Promise(resolve=>proc.once('exit',resolve));await new Promise(resolve=>email.close(resolve));await rm(dir,{recursive:true,force:true});}
});
