import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import os from 'node:os';

await test('el directorio devuelve TODOS los usuarios, también pendientes, y es exclusivo de administración',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'trm-members-'));
 const dbPath=path.join(dir,'members.sqlite');
 const env={...process.env,PORT:'0',HOST:'127.0.0.1',TRM_LOCATIONS_FILE:new URL('./municipios-fixture.json',import.meta.url).pathname,TRM_DB_PATH:dbPath,TRM_MEDIA_DIR:path.join(dir,'media'),TRM_ADMIN_DNI:'00000000T',TRM_ADMIN_NAME:'Admin Club',TRM_ADMIN_PASSWORD:'Testing-Secret-123456'};
 const p=spawn(process.execPath,[new URL('../server.js',import.meta.url).pathname],{env,stdio:['ignore','pipe','pipe']});
 try{
  const origin=await new Promise((resolve,reject)=>{
   const t=setTimeout(()=>reject(Error('No arrancó')),7000);
   p.stdout.on('data',x=>{const m=x.toString().match(/TRM listo en (http:\/\/[^\s]+)/);if(m){clearTimeout(t);resolve(m[1]);}});
   p.once('exit',code=>{clearTimeout(t);reject(Error(`Servidor terminó ${code}`));});
  });
  const db=new DatabaseSync(dbPath);
  try{
   const insert=db.prepare('INSERT INTO members(dni,name,role,created_at,password_hash) VALUES(?,?,?,?,?)');
   for(let i=1;i<=275;i++)insert.run(`TEST${i}`,`Socio ${String(i).padStart(3,'0')}`,'default','2026-12-01T10:00:00.000Z',null);
  }finally{db.close();}
  const auth=await fetch(origin+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({dni:'00000000T',password:'Testing-Secret-123456'})});
  assert.equal(auth.status,200);
  const cookie=auth.headers.get('set-cookie').split(';')[0];
  const res=await fetch(origin+'/api/admin/members',{headers:{cookie}});
  assert.equal(res.status,200);
  const {members}=await res.json();
  assert.equal(members.length,276);
  assert.equal(members.filter(m=>!m.activated).length,275);
  assert.equal(members.filter(m=>m.role==='admin').length,1);
  assert.ok(members.some(m=>m.dni==='TEST275'));
  assert.ok(members.every(m=>!('password_hash' in m)));
  const unauthorized=await fetch(origin+'/api/admin/members');
  assert.equal(unauthorized.status,401);
 }finally{p.kill();await new Promise(resolve=>p.once('exit',resolve));await rm(dir,{recursive:true,force:true});}
});
