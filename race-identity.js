// Conservador: esta deteccion solo identifica conflictos que necesitan revision.
// Nunca fusiona eventos ni cambia fechas obtenidas de fuentes externas.
const provinceAliases = new Map([['04','almeria'],['11','cadiz'],['14','cordoba'],['18','granada'],['21','huelva'],['23','jaen'],['29','malaga'],['41','sevilla']]);
const ignore = new Set(['trail','cxm','carrera','carreras','por','de','del','la','el','los','las','en','montana','montanas','mountain','running','race','circuito']);
export function normalizedProvince(value){
 const normalized=String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 return provinceAliases.get(normalized)||normalized;
}
export function normalizedTown(value){
 return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\b(?:municipio|localidad)\b/g,'').replace(/[^a-z0-9]+/g,' ').trim();
}
export function eventTokens(value){
 return [...new Set(String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').split(' ').filter(x=>x.length>1&&!ignore.has(x)))];
}
function daysApart(a,b){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(a||'')||!/^\d{4}-\d{2}-\d{2}$/.test(b||''))return Infinity;
 return Math.abs((Date.parse(a+'T12:00:00Z')-Date.parse(b+'T12:00:00Z'))/86400000);
}
export function raceConflict(a,b){
 if(a.id!=null&&b.id!=null&&Number(a.id)===Number(b.id))return null;
 if(a.province&&b.province&&normalizedProvince(a.province)!==normalizedProvince(b.province))return null;
 const townA=normalizedTown(a.location), townB=normalizedTown(b.location);
 // A veces la ficha importada incluye solo una pedania o un nombre abreviado.
 // No basta con el municipio; exigimos igualmente un titulo muy similar.
 const sameTown=Boolean(townA&&townB&&townA===townB);
 const gap=daysApart(a.date,b.date);
 if(gap>2)return null;
 const t1=eventTokens(a.title),t2=eventTokens(b.title);
 if(!t1.length||!t2.length)return null;
 const overlap=t1.filter(x=>t2.includes(x)).length;
 const similarity=overlap/Math.max(t1.length,t2.length);
 // No unir por palabras sueltas como «desafio» o «carrera».
 if(similarity<0.8)return null;
 // Para localidades distintas solo alertar cuando el nombre del evento sea
 // practicamente identico y ambas provincias coincidan; nunca fusionar.
 const abbreviatesTown=Boolean(townA&&townB&&(townA.startsWith(townB+' ')||townB.startsWith(townA+' ')));
 const sameTitle=abbreviatesTown && similarity===1 && t1.length>=2 && t2.length>=2;
 if(!sameTown&&!sameTitle)return null;
 return {dayDifference:gap,reason:!sameTown?'nombre de evento coincidente; verificar diferencias de localidad':gap===0?'mismo nombre normalizado, localidad y fecha':'nombre y localidad coincidentes, pero fechas distintas',similarity};
}
export function findRaceConflicts(races){
 const result=[];
 for(let i=0;i<races.length;i++)for(let j=i+1;j<races.length;j++){
  const match=raceConflict(races[i],races[j]);
  if(match)result.push({a:races[i],b:races[j],...match});
 }
 return result;
}

// Solo la coincidencia exacta se omite sin revisión: mismo municipio,
// mismo día y mismos tokens significativos (sin prefijos genéricos).
// Todas las coincidencias parciales requieren evaluación humana.
export function classifyImportedRace(existing, incoming){
 const conflict=raceConflict(existing,incoming);
 if(!conflict)return null;
 const first=eventTokens(existing.title).sort().join('|');
 const second=eventTokens(incoming.title).sort().join('|');
 const sameProvince=!existing.province||!incoming.province||normalizedProvince(existing.province)===normalizedProvince(incoming.province);
 const exact=conflict.dayDifference===0 && normalizedTown(existing.location)===normalizedTown(incoming.location) && first===second && sameProvince;
 return {kind:exact?'existing':'review',...conflict};
}
