const base=globalThis.fetch;
const h=(s)=>new Response(s,{status:200,headers:{'content-type':'text/html'}});
const root='https://calendario.socialtrail.es/carreras/andalucia';
const event='https://calendario.socialtrail.es/evento/trail-desafio-la-capitana/TrailDesafioLaCapitana_2027';
const second='https://calendario.socialtrail.es/evento/trail-de-ronda/TrailRonda_2026';
const detail=`<html><h1>Trail Desafío La Capitana</h1><p>Rincón de la Victoria, Málaga</p><p>Fecha 17 ENE 2027</p><h2>Las 3 carreras</h2><p>Distancia 26 km Desnivel++1700 m</p><p>Distancia 17 km Desnivel++800 m</p><p>Distancia 11 km Desnivel++500 m</p><h2>Dónde es la salida</h2></html>`;
const detail2=`<html><h1>Trail de Ronda</h1><p>Ronda, Málaga</p><p>Fecha 15 MAR 2026</p><h2>Las 1 carreras</h2><p>Distancia 20 km Desnivel++900 m</p><h2>Dónde es la salida</h2></html>`;
globalThis.fetch=(url,options)=>{
 const s=String(url);
 if(s===event)return Promise.resolve(h(detail));
 if(s===second)return Promise.resolve(h(detail2));
 if(s===root)return Promise.resolve(h(`<p>Hay 2 eventos de trail en Andalucía</p><a href='/carreras/andalucia/malaga'>Málaga</a><a href='${event}'>Carrera</a>`));
 if(s===root+'/malaga')return Promise.resolve(h(`<a href='/carreras/andalucia/malaga/ronda'>Ronda</a><a href='${event}'>Carrera</a>`));
 if(s===root+'/malaga/ronda')return Promise.resolve(h(`<a href='${second}'>Ronda</a>`));
 if(s.startsWith(root+'/'))return Promise.resolve(new Response('not found',{status:404,headers:{'content-type':'text/html'}}));
 return base(url,options);
};
