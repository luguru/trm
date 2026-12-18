import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const server=readFileSync(new URL('../server.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
for(const prefix of ['race','admin-race','correction']){
 test(`formulario ${prefix} sin selector de fuente y con enlace obligatorio`,()=>{
  assert.doesNotMatch(html,new RegExp(`id="${prefix}-source"`));
  assert.match(html,new RegExp(`id="${prefix}-url"[^>]*required`));
  const province=html.indexOf(`id="${prefix}-location"`);
  const help=html.indexOf(`id="${prefix}-locality-info"`);
  const distances=html.indexOf(`id="${prefix}-distance-label"`);
  assert.ok(province>=0 && province<help && help<distances);
  const rows=html.indexOf(`id="${prefix}-distance-rows"`);
  const add=html.indexOf(`data-add-distance="${prefix}"`);
  assert.ok(distances<rows && rows<add);
 });
}
test('enlace obligatorio verificado en el servidor e inferencia por host',()=>{
 assert.match(server,/function sourceFromUrl/);
 assert.match(server,/requireField\(validUrl\(urlText\)/);
 assert.match(css,/\.add-distance-actions/);
});
