import test from 'node:test';
import assert from 'node:assert/strict';
import {discoverSocialTrailLinks,discoverSocialTrailTerritories,socialTrailExpectedCount,parseSocialTrailEvent,fetchSocialTrailPage} from '../socialtrail.js';
const url='https://calendario.socialtrail.es/evento/trail-desafio-la-capitana/TrailDesafioLaCapitana_2027';
const html=`<html><h1>Trail Desafío La Capitana</h1><p>🇪🇸Rincón de la Victoria, Málaga</p><p>Fecha 17 ENE 2027</p><h2>Las 3 carreras</h2><h3>26K</h3><div>Distancia 26 km</div><div>Desnivel++1700 m</div><h3>17K</h3><div>Distancia 17 km Desnivel++800 m</div><h3>11K</h3><p>Distancia 11 km Desnivel++500 m</p><h2>Dónde es la salida</h2></html>`;
test('Social Trail: descubre fichas del dominio permitido y elimina repetidos',()=>{
 const links=discoverSocialTrailLinks(`<a href="${url}">Carrera</a><a href="/evento/trail-desafio-la-capitana/TrailDesafioLaCapitana_2027">Duplicada</a><a href="https://evil.example/evento/foo/bar">No</a>`);
 assert.deepEqual(links,[url]);
});
test('Social Trail: descubre enlaces relativos aunque la página no tenga URL absolutas',()=>{
 const markup=`<article><h2>CXM Trail Alhaurín</h2><a href="/evento/cxm-alhaurin/CxmAlhaurin_2027">Ver evento</a></article>
 <article><a class="card" href='/evento/trail-desafio-la-capitana/TrailDesafioLaCapitana_2027'>Ver evento</a></article>`;
 assert.deepEqual(discoverSocialTrailLinks(markup),[
  'https://calendario.socialtrail.es/evento/cxm-alhaurin/CxmAlhaurin_2027',
  url
 ]);
});
test('Social Trail: un evento con tres distancias se interpreta como una sola carrera',()=>{
 const e=parseSocialTrailEvent(html,url);
 assert.equal(e.title,'Trail Desafío La Capitana');assert.equal(e.date,'2027-01-17');assert.equal(e.province,'29');assert.equal(e.location,'Rincón de la Victoria');
 assert.deepEqual(e.distances,[{distance_km:11,elevation_m:500},{distance_km:17,elevation_m:800},{distance_km:26,elevation_m:1700}]);
});
test('Social Trail: no infiere modalidades de un simple rango',()=>{
 const x=parseSocialTrailEvent(`<h1>Trail de Manilva</h1><p>Manilva, Málaga</p><p>Fecha 16 ENE 2027</p><p>Distancia 12–21 km Desnivel++600–850 m</p>`,url);
 assert.match(x.error,/Modalidades/);
});
test('Social Trail: rechaza el acceso a otros dominios y las redirecciones',async()=>{
 await assert.rejects(()=>fetchSocialTrailPage('https://elsewhere.test/'),/Dominio no permitido/);
 await assert.rejects(()=>fetchSocialTrailPage(url,{fetchImpl:async()=>({ok:false,status:302})}),/HTTP 302/);
});

test('Social Trail: expone causa TLS cuando Node rechaza la CA corporativa',async()=>{
 const err=Object.assign(new Error('fetch failed'),{cause:Object.assign(new Error('unable to get local issuer certificate'),{code:'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'})});
 await assert.rejects(()=>fetchSocialTrailPage(url,{fetchImpl:async()=>{throw err;}}),/Zscaler\/NODE_USE_SYSTEM_CA/);
});
test('Social Trail: expone un HTTP de bloqueo y falta de enlaces',async()=>{
 await assert.rejects(()=>fetchSocialTrailPage(url,{fetchImpl:async()=>({ok:false,status:403,headers:new Headers()})}),/HTTP 403/);
});

test('Social Trail: descubre provincias y municipios pero no abandona Andalucía',()=>{
 const root='https://calendario.socialtrail.es/carreras/andalucia';
 assert.deepEqual(discoverSocialTrailTerritories(`<a href='/carreras/andalucia/malaga'>Málaga</a><a href='https://evil.example/carreras/andalucia/cadiz'>Malicioso</a><a href='/carreras/andalucia/malaga/ronda'>Más profundo</a>`,root),[root+'/malaga']);
 assert.deepEqual(discoverSocialTrailTerritories(`<a href='/carreras/andalucia/malaga/ronda'>Ronda</a><a href='/carreras/andalucia/malaga/marbella'>Marbella</a>`,root+'/malaga'),[root+'/malaga/ronda',root+'/malaga/marbella']);
 assert.equal(socialTrailExpectedCount('<p>Hay 294 eventos de trail en Andalucía</p>'),294);
});
test('Social Trail: un listado municipal permite descubrir más de 48 eventos sin limitar resultados',()=>{
 const links=Array.from({length:65},(_,i)=>`<a href="/evento/carrera-${i}/C${i}_2027">Ver evento</a>`).join('');
 const result=discoverSocialTrailLinks(links,'https://calendario.socialtrail.es/carreras/andalucia/malaga/ronda');
 assert.equal(result.length,65);
 assert.equal(new Set(result).size,65);
});
