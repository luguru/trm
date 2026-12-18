// Catálogo de municipios (INE, relación 01/01/2026, datos normalizados por CodeForSpain).
// Se descarga una sola vez, se valida y se conserva en data/ para uso posterior sin conexión.
import fs from 'node:fs';
import path from 'node:path';

const provinceRows = [
 ['01','Araba/Álava'],['02','Albacete'],['03','Alicante/Alacant'],['04','Almería'],['05','Ávila'],['06','Badajoz'],
 ['07','Illes Balears'],['08','Barcelona'],['09','Burgos'],['10','Cáceres'],['11','Cádiz'],['12','Castellón/Castelló'],
 ['13','Ciudad Real'],['14','Córdoba'],['15','A Coruña'],['16','Cuenca'],['17','Girona'],['18','Granada'],
 ['19','Guadalajara'],['20','Gipuzkoa'],['21','Huelva'],['22','Huesca'],['23','Jaén'],['24','León'],
 ['25','Lleida'],['26','La Rioja'],['27','Lugo'],['28','Madrid'],['29','Málaga'],['30','Murcia'],
 ['31','Navarra'],['32','Ourense'],['33','Asturias'],['34','Palencia'],['35','Las Palmas'],['36','Pontevedra'],
 ['37','Salamanca'],['38','Santa Cruz de Tenerife'],['39','Cantabria'],['40','Segovia'],['41','Sevilla'],
 ['42','Soria'],['43','Tarragona'],['44','Teruel'],['45','Toledo'],['46','Valencia/València'],
 ['47','Valladolid'],['48','Bizkaia'],['49','Zamora'],['50','Zaragoza'],['51','Ceuta'],['52','Melilla']
];
export const provinces = provinceRows.map(([id,name])=>({id,name})).sort((a,b)=>a.name.localeCompare(b.name,'es'));
const source = 'https://raw.githubusercontent.com/codeforspain/ds-organizacion-administrativa/master/data/municipios.json';
let cache, inFlight;
function httpError(message,status=400){const e=new Error(message);e.status=status;return e;}
function normalize(raw){
 if(!Array.isArray(raw)||raw.length<1)throw Error('Datos de municipios vacíos');
 const result = raw.map(item => ({province:String(item.provincia_id||item.province||''),name:String(item.nombre||item.name||'').trim()}));
 if(result.some(i=>!/^\d{2}$/.test(i.province)||!i.name))throw Error('Datos de municipios inválidos');
 return result;
}
export async function loadMunicipalities(dataDir){
 if(cache)return cache;
 if(inFlight)return inFlight;
 inFlight=(async()=>{
   const file=process.env.TRM_LOCATIONS_FILE || path.join(dataDir,'municipios-ine-2026.json');
   try{
     if(fs.existsSync(file))return cache=normalize(JSON.parse(fs.readFileSync(file,'utf8')));
     const ac=new AbortController();const timeout=setTimeout(()=>ac.abort(),12000);
     let response;
     try{response=await fetch(source,{signal:ac.signal,headers:{'accept':'application/json'}});}finally{clearTimeout(timeout);}
     if(!response.ok)throw Error(`HTTP ${response.status}`);
     const raw=await response.json();
     const entries=normalize(raw);
     if(entries.length<8000)throw Error('Catálogo incompleto: faltan municipios');
     fs.mkdirSync(path.dirname(file),{recursive:true});
     fs.writeFileSync(file,JSON.stringify(raw),{mode:0o600});
     return cache=entries;
   }catch(error){throw httpError('No se pudo cargar el catálogo de municipios. Comprueba la conexión HTTPS del servidor o instala el archivo de municipios INE en data/. Detalle: '+error.message,503);}
 })();
 try{return await inFlight;}finally{inFlight=null;}
}
export async function validatePlace(dataDir,province,municipality){
 if(!provinces.some(p=>p.id===province))return false;
 const list=await loadMunicipalities(dataDir);
 return list.some(m=>m.province===province && m.name===municipality);
}
export function validRaceNumbers(b){
 const km=Number(b.distance_km), elev=Number(b.elevation_m);
 if(b.distance_km==null||String(b.distance_km).trim()===''||!Number.isFinite(km)||km<=0||km>999)
   throw httpError('La distancia es obligatoria y debe estar entre 0,1 y 999 km.');
 if(b.elevation_m==null||String(b.elevation_m).trim()===''||!Number.isInteger(elev)||elev<0||elev>9999)
   throw httpError('El desnivel es obligatorio y debe estar entre 0 y 9999 m.');
 return {km,elev};
}
