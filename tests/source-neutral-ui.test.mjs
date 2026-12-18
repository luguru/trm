import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
test('la interfaz no expone nombres de proveedores de carreras',()=>{
 assert.doesNotMatch(html,/Social Trail/i);
 assert.doesNotMatch(js,/Social Trail/i);
 assert.doesNotMatch(js,/sourceLabel/);
 assert.match(html,/Sincronización automática de carreras/);
});
test('las fichas externas siguen accesibles y la importación mantiene los enlaces',()=>{
 assert.match(js,/safeHref\(r\.source_url\)/);
 assert.match(js,/safeHref\(c\.source_url\)/);
 assert.match(js,/\/api\/admin\/races\/sync/);
});
