// Importador conservador de las fichas públicas de Social Trail.
// NO adivina modalidades a partir de rangos de distancia: una modalidad sin D+ verificable se omite.
const HOST='calendario.socialtrail.es';
export const SOCIALTRAIL_LIST='https://calendario.socialtrail.es/carreras/andalucia';
const months={enero:1,febrero:2,marzo:3,abril:4,mayo:5,junio:6,julio:7,agosto:8,septiembre:9,octubre:10,noviembre:11,diciembre:12,ene:1,feb:2,mar:3,abr:4,may:5,jun:6,jul:7,ago:8,sep:9,oct:10,nov:11,dic:12};
const provinceMap=new Map(Object.entries({'Almería':'04','Cádiz':'11','Córdoba':'14','Granada':'18','Huelva':'21','Jaén':'23','Málaga':'29','Sevilla':'41'}));
function decode(str){return String(str||'').replace(/&(?:amp|quot|apos|nbsp|lt|gt|#39|#x27|#(\d+));/gi,(v,num)=>({ '&amp;':'&','&quot;':'"','&apos;':"'",'&nbsp;':' ','&lt;':'<','&gt;':'>','&#39;':"'",'&#x27;':"'"}[v.toLowerCase()]??(num?String.fromCodePoint(Number(num)):v)));}
const clean = str=>decode(String(str||'').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();
const norm = str=>str.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function htmlText(html){return clean(html.replace(/<\/(?:h[1-6]|p|div|li|article|section|tr)>/gi,' $& '));}
function candidateDate(text){
 const m=text.match(/(?:\b)(\d{1,2})\s*(?:de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)(?:\s*de)?\s*(20\d{2})\b/i);
 if(!m)return null;
 const month=months[norm(m[2])];if(!month)return null;
 const val=`${m[3]}-${String(month).padStart(2,'0')}-${m[1].padStart(2,'0')}`;
 return new Date(`${val}T12:00:00Z`).toISOString().slice(0,10)===val?val:null;
}
function titleFromHtml(html){const h=html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);return h?clean(h[1]):null;}
export function discoverSocialTrailLinks(html,base=SOCIALTRAIL_LIST){
 const found=new Set();let match;
 const rx=/(?:href\s*=\s*["']|\\"href\\"\s*:\s*\\")([^"']*\/evento\/[^"'<>\s]+)["']/gi;
 while((match=rx.exec(html))){
   try{const u=new URL(decode(match[1].replace(/\\\//g,'/')),base);if(u.protocol==='https:'&&u.hostname===HOST&&/^\/evento\/[^/]+\/.+/.test(u.pathname))found.add(u.origin+u.pathname);}catch{}
 }
 return [...found];
}
// En los listados superiores Social Trail muestra una muestra; los enlaces
// de provincia y localidad son necesarios para descubrir fichas omitidas.
export function discoverSocialTrailTerritories(html,base=SOCIALTRAIL_LIST){
 const basePath='/carreras/andalucia';
 const current=new URL(base);
 if(current.hostname!==HOST||!current.pathname.startsWith(basePath))return [];
 const depth=current.pathname.split('/').filter(Boolean).length;
 const found=new Set();let m;
 const rx=/\bhref\s*=\s*["']([^"'<>]+)["']/gi;
 while((m=rx.exec(html))){
  try{
   const href=decode(m[1].replace(/\\\//g,'/'));
   const u=new URL(href,base);
   const segments=u.pathname.replace(/\/$/,'').split('/').filter(Boolean);
   if(u.protocol!=='https:'||u.hostname!==HOST||u.port||u.search||u.hash)continue;
   if(segments[0]!=='carreras'||segments[1]!=='andalucia')continue;
   if(segments.length!==depth+1||segments.length>4)continue;
   if(!/^[a-z0-9-]+$/.test(segments.at(-1)))continue;
   found.add(u.origin+'/'+segments.join('/'));
  }catch{}
 }
 return [...found];
}
export function socialTrailExpectedCount(html){
 const text=htmlText(html);
 const m=text.match(/Hay\s+([\d.]+)\s+eventos\s+de\s+trail/i);
 return m?Number(m[1].replace(/\./g,'')):null;
}
export function socialTrailSlug(name){
 return norm(String(name||'')).replace(/ñ/g,'n').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
}
function modeFromPair(kmRaw,elevRaw){const km=Number(String(kmRaw).replace(',','.')),elev=Number(elevRaw);return km>0&&km<=999&&Number.isInteger(elev)&&elev>=0&&elev<=9999?{distance_km:km,elevation_m:elev}:null;}
function extractModes(html){
 const text=htmlText(html),start=text.search(/Las\s+\d+\s+carreras/i),end=text.search(/D[oó]nde es la salida|Preguntas frecuentes/i);
 const section=start>=0?text.slice(start,end>start?end:undefined):text;
 const map=new Map();let m;
 // Solo se importan modalidades explícitas en la ficha; nunca los rangos del resumen.
 const rx=/\bDistancia\s+(\d{1,3}(?:[.,]\d+)?)\s*km\s+Desnivel\s*\+?\s*\+?\s*(\d{1,4})\s*m\b/gi;
 while((m=rx.exec(section))){const mode=modeFromPair(m[1],m[2]);if(mode)map.set(String(mode.distance_km),mode);}
 // Metadatos de ficha frecuentemente contienen FAQ con «11K (11 km, 500 m D+)».
 if(!map.size){const faq=/(\d{1,3}(?:[.,]\d+)?)\s*km\s*[,;]\s*(\d{1,4})\s*m\s*D\+/gi;
  while((m=faq.exec(text))){const mode=modeFromPair(m[1],m[2]);if(mode)map.set(String(mode.distance_km),mode);}
 }
 return [...map.values()].sort((a,b)=>a.distance_km-b.distance_km);
}
function extractCityAndProvince(text){
 // Busca la línea de ubicación de cabecera o el bloque de información «Dónde se celebra».
 const probes=[...text.matchAll(/([\p{L}][\p{L}\s'’.-]{1,75}),\s*(Almer[ií]a|C[aá]diz|C[oó]rdoba|Granada|Huelva|Ja[eé]n|M[aá]laga|Sevilla)\b/giu)];
 for(const m of probes){
  const province=[...provinceMap.entries()].find(([name])=>norm(name)===norm(m[2]));
  if(!province)continue;
  let city=m[1].trim().replace(/^(?:en\s+|es\s+|🇪🇸\s*)/i,'');
  // Extraer la última ciudad después de prefijos («se celebra en» etc.).
  city=city.replace(/^.*\b(?:en|de|desde)\s+(?=[\p{Lu}])/u,'');
  if(city.length>=2&&city.length<=75)return {province:province[1],location:city};
 }
 return null;
}
export function parseSocialTrailEvent(html,url){
 if(!url.startsWith(`https://${HOST}/evento/`))throw Error('URL de ficha no permitida.');
 const text=htmlText(html),name=titleFromHtml(html);
 if(!name||name.length<4||name.length>120)return {error:'Sin título válido'};
 // Prioridad al bloque de fecha visible, no a fechas secundarias del pie de página.
 const dateHead=text.match(/(?:\bFecha\b\s*)(\d{1,2}\s+[A-Za-zÁÉÍÓÚáéíóú]+\s+20\d{2})/i);
 const date=candidateDate(dateHead?.[1]||text);
 if(!date)return {error:'Fecha no verificable'};
 const afterTitle=text.includes(name)?text.slice(text.indexOf(name)+name.length):text;
 const place=extractCityAndProvince(afterTitle.slice(0,Math.min(afterTitle.length,2500)));
 if(!place)return {error:'Localidad o provincia no verificable'};
 const distances=extractModes(html);
 if(!distances.length)return {error:'Modalidades con kilómetros y desnivel no verificables'};
 return {title:name,date,...place,distances,source:'socialtrail',source_url:url,description:'Importada de la ficha pública de Social Trail. Comprueba los datos y la inscripción en el enlace de origen.'};
}
export async function fetchSocialTrailPage(url,{fetchImpl=fetch}={}){
 const u=new URL(url);
 if(u.protocol!=='https:'||u.hostname!==HOST||u.port)throw Error('Dominio no permitido');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{
  let res;
  try {res=await fetchImpl(url,{signal:controller.signal,redirect:'manual',headers:{'Accept':'text/html','User-Agent':'TrailRunningMalaga-Calendar/1.0 (club event sync; noncommercial)'}});}
  catch(err){
   const cause=err?.cause;
   const reason=err?.name==='AbortError'?'tiempo de espera agotado (12 s)':
    cause?.code==='UNABLE_TO_GET_ISSUER_CERT_LOCALLY'?'certificado TLS no confiable por Node.js (revisar Zscaler/NODE_USE_SYSTEM_CA)':
    [cause?.code,cause?.message,err?.message].filter(Boolean).join(' · ').slice(0,240);
   throw Error(`Error de conexión con Social Trail: ${reason||'causa desconocida'}`);
  }
  if([301,302,303,307,308].includes(res.status)){
    const location=res.headers?.get?.('location')||'';
    throw Error(`Redirección HTTP ${res.status} de Social Trail${location?' hacia '+location.slice(0,120):''}; comprobar URL de origen`);
  }
  if(!res.ok)throw Error(`Respuesta HTTP ${res.status} de Social Trail`);
  if(!String(res.headers.get('content-type')||'').includes('text/html'))throw Error('La fuente no ha devuelto HTML');
  if(Number(res.headers.get('content-length')||0)>2*1024*1024)throw Error('Respuesta demasiado grande');
  const text=await res.text();if(text.length>2*1024*1024)throw Error('Respuesta demasiado grande');
  return text;
 }finally{clearTimeout(timer);}
}
