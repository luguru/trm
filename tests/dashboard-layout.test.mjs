import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
test('Mi espacio separa carreras y reto en secciones accesibles y ordenadas',()=>{
 const home=html.split('<section id="view-inicio"')[1].split('<section id="view-perfil"')[0];
 const races=home.indexOf('class="home-section home-section-races"');
 const peaks=home.indexOf('class="home-section home-section-peaks"');
 assert.ok(races>=0 && peaks>races);
 assert.ok(home.indexOf('id="upcoming-races"')>races && home.indexOf('id="upcoming-races"')<peaks);
 assert.ok(home.indexOf('id="my-upcoming-races"')>races && home.indexOf('id="my-upcoming-races"')<peaks);
 assert.ok(home.indexOf('id="passport-progress-label"')>peaks);
 assert.ok(home.indexOf('hero-panel-compact')>peaks);
});
test('Los indicadores se distribuyen por categoría sin cambiar el contrato de la API',()=>{
 assert.match(app, /#dashboard-race-stats'\)\.innerHTML=cards\.slice\(2\)/);
 assert.match(app, /#dashboard-peak-stats'\)\.innerHTML=cards\.slice\(0,2\)/);
 assert.match(css, /\.home-races-grid\{display:grid/);
 assert.match(css, /\.hero-panel-compact\{min-height:0/);
});
