import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const server=readFileSync(new URL('../server.js',import.meta.url),'utf8');
test('la activacion conserva la referencia al formulario antes de esperar la API',()=>{
 const listener=app.slice(app.indexOf("$('#activate-form').addEventListener"),app.indexOf("$('#logout').addEventListener"));
 assert.match(listener,/const form=e\.currentTarget/);
 assert.match(listener,/form\.reset\(\)/);
 assert.doesNotMatch(listener,/e\.currentTarget\.reset\(/);
 assert.match(listener,/finally\{button\.disabled=false;\}/);
});
test('el listado de socios tiene estados de exito y error, y evita resultados obsoletos',()=>{
 assert.match(app,/if\(serial!==memberRequestSerial\)return/);
 assert.match(app,/state\.members=data\.members;renderMembers\(\)/);
 assert.match(app,/No se ha podido cargar el listado de socios/);
});
test('se sirven versiones nuevas de JS y CSS sin cache persistente',()=>{
 assert.match(html,/app\.js\?v=27/);
 assert.match(html,/styles\.css\?v=27/);
 assert.match(server,/\['\.html','\.js','\.css'\]/);
 assert.match(server,/\?'no-store'/);
});

test('la propuesta de carrera conserva el formulario y distingue guardar de refrescar el listado',()=>{
 const listener=app.slice(app.indexOf("$('#race-form').addEventListener"),app.indexOf('/* LAS 12 CIMAS */'));
 assert.match(listener,/const form=e\.currentTarget/);
 assert.match(listener,/new FormData\(form\)/);
 assert.match(listener,/form\.reset\(\)/);
 assert.doesNotMatch(listener,/e\.currentTarget\.reset\(/);
 assert.match(listener,/result=await request\('\/api\/races'/);
 assert.match(listener,/form\.reset\(\);\$\('#race-dialog'\)\.close\(\)/);
 assert.match(listener,/Está pendiente de aprobación/);
 assert.match(listener,/se ha guardado, pero no se pudo actualizar el listado/);
});

test('una carrera rechazada tiene etiqueta independiente de pendiente',()=>{
 assert.match(app,/r.status==='rejected'/);
 assert.match(app,/Rechazada por administración/);
 assert.match(app,/r.status==='pending'/);
 assert.match(app,/\/api\/version/);
});
