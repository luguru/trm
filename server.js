import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { passwordError } from './public/password-policy.js';
import { provinces, loadMunicipalities, validatePlace, validRaceNumbers } from './locations.js';
import { raceConflict, classifyImportedRace, findRaceConflicts } from './race-identity.js';
import { SOCIALTRAIL_LIST, discoverSocialTrailLinks, discoverSocialTrailTerritories, socialTrailExpectedCount, socialTrailSlug, parseSocialTrailEvent, fetchSocialTrailPage } from './socialtrail.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const MEDIA = process.env.TRM_MEDIA_DIR || path.join(DATA, 'media');
const DB_PATH = process.env.TRM_DB_PATH || path.join(DATA, 'trm.sqlite');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(MEDIA, { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
const H = (sql) => db.prepare(sql);
const now = () => new Date().toISOString();
// Las fechas de carreras son fechas civiles, no instantes UTC.
// Evita desplazamientos de un día al comparar o mostrar ediciones.
function todayInSpain(){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
 return `${parts.year}-${parts.month}-${parts.day}`;
}

const sha = (s) => createHash('sha256').update(s).digest('hex');
const token = (bytes=24) => randomBytes(bytes).toString('base64url');
const hashPassword = (p) => {const salt=randomBytes(16).toString('hex'); return `${salt}:${scryptSync(p,salt,64).toString('hex')}`;};
const verifyPassword = (p, stored) => {try {const [s,h]=stored.split(':'); const a=Buffer.from(h,'hex'); const b=scryptSync(p,s,a.length); return a.length===b.length && timingSafeEqual(a,b);}catch{return false;}};
const normDni = (s) => String(s||'').trim().toUpperCase().replace(/[-\s]/g,'');
function validDni(s){
  const dni=normDni(s); const m=dni.match(/^([0-9]{8}|[XYZ][0-9]{7})([A-Z])$/);
  if(!m) return false;
  const nums=m[1].replace(/^X/,'0').replace(/^Y/,'1').replace(/^Z/,'2');
  return 'TRWAGMYFPDXBNJZSQVHLCKE'[Number(nums)%23]===m[2];
}
function limitText(value, max=200){return String(value??'').trim().slice(0,max);}
function validDate(value){return typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0,10)===value;}
function validUrl(url){try {const u=new URL(String(url));return ['http:','https:'].includes(u.protocol) && u.hostname.length>2 && !u.username && !u.password;}catch{return false;}}
function sourceFromUrl(url){const host=new URL(url).hostname.toLowerCase();return host==='calendario.socialtrail.es'||host==='socialtrail.es'||host.endsWith('.socialtrail.es')?'socialtrail':host==='dorsalchip.es'||host.endsWith('.dorsalchip.es')?'dorsalchip':'otro';}
function makeError(message, status=400){const e=new Error(message);e.status=status;return e;}
function requireField(condition, message){if(!condition) throw makeError(message);}
function validEmail(value){return typeof value==='string' && value.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);}
function emailSettings(){return Boolean(process.env.TRM_MAIL_API_KEY && process.env.TRM_MAIL_FROM && process.env.APP_ORIGIN);}
async function sendActivationMail({email,name,code}){
 if(!emailSettings())throw makeError('El envío por correo no está configurado. Configura TRM_MAIL_API_KEY, TRM_MAIL_FROM y APP_ORIGIN antes de dar altas o reenviar códigos.',503);
 const origin=process.env.APP_ORIGIN;
 if(!/^https:\/\//.test(origin) && process.env.NODE_ENV==='production')throw makeError('APP_ORIGIN debe utilizar HTTPS.',503);
 const endpoint=process.env.TRM_MAIL_API_URL || 'https://api.resend.com/emails';
 const ac=new AbortController();const timeout=setTimeout(()=>ac.abort(),10000);
 try{
  const response=await fetch(endpoint,{method:'POST',signal:ac.signal,headers:{Authorization:`Bearer ${process.env.TRM_MAIL_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({from:process.env.TRM_MAIL_FROM,to:[email],subject:'Activa tu cuenta · Trail Running Málaga',text:`Hola ${name},\n\nTu código de activación para Trail Running Málaga es: ${code}\n\nAccede a ${origin}, elige «Primer acceso», introduce tu DNI y este código, y crea tu contraseña.\n\nSi no esperabas este mensaje, contacta con el club.\n\nClub Trail Running Málaga`})});
  if(!response.ok){console.error('Proveedor de email rechazó el envío:',response.status);throw makeError('El proveedor no ha aceptado el mensaje. No se ha modificado el código; comprueba la configuración y vuelve a intentarlo.',502);}
  return true;
 }catch(err){if(err.status)throw err;console.error('Error de entrega al proveedor:',err.message);throw makeError('No se pudo contactar con el proveedor de correo. No se ha modificado el código.',502);}finally{clearTimeout(timeout);}
}


const peakSeed = [
[1,'El Santo','Pizarra',425,'Roca y sendero histórico dominando el corazón del Guadalhorce.'],
[2,'Pico San Antón','Málaga',508,'El balcón natural de la capital; terreno técnico y vistas al mar.'],
[3,'Pico Alcuza','Málaga',543,'Cumbre exigente en el entorno de los Montes de Málaga.'],
[4,'Monte Jabalcuza','Alhaurín de la Torre',679,'Atalaya clásica sobre el Valle del Guadalhorce y la bahía.'],
[5,'Monte Calamorro','Benalmádena',771,'Ascensión explosiva con panorámica abierta de toda la Costa del Sol.'],
[6,'Pico Matanza','Montes de Málaga',774,'Corazón forestal malagueño entre pinares y pistas corredoras.'],
[7,'Pico de Mijas - La Bola','Mijas',1150,'Cresterío mediterráneo emblemático de la Sierra de Mijas.'],
[8,'Pico La Concha','Marbella',1215,'Cresta aérea icónica de Sierra Blanca con vistas hasta Gibraltar.'],
[9,'Pico El Grajo','Carratraca',1293,'Senderos puros de montaña en la Sierra de Aguas.'],
[10,'Pico Cielo','Nerja',1508,'Mirador privilegiado sobre los acantilados de Maro y el Mediterráneo.'],
[11,'El Torrecilla','Sierra de las Nieves',1919,'Gigante calizo de nuestro Parque Nacional entre pinsapos.'],
[12,'La Maroma','Sierra de Tejeda',2066,'El techo de la provincia de Málaga; alta montaña en estado puro.']
];

db.exec(`
CREATE TABLE IF NOT EXISTS members (
 id INTEGER PRIMARY KEY, dni TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'default' CHECK(role IN ('admin','default')),
 password_hash TEXT, activation_hash TEXT, created_at TEXT NOT NULL, activated_at TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 expires_at TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS races (
 id INTEGER PRIMARY KEY, title TEXT NOT NULL, date TEXT NOT NULL, location TEXT NOT NULL,
 distance_km REAL, elevation_m INTEGER, source TEXT NOT NULL DEFAULT 'otro',
 source_url TEXT, description TEXT, status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')),
 proposed_by INTEGER REFERENCES members(id), created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS race_attendees (
 race_id INTEGER NOT NULL REFERENCES races(id) ON DELETE CASCADE,
 member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL, PRIMARY KEY(race_id,member_id)
);
CREATE TABLE IF NOT EXISTS peaks (
 id INTEGER PRIMARY KEY, name TEXT NOT NULL, region TEXT NOT NULL,
 altitude INTEGER NOT NULL, description TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS peak_routes (
 id INTEGER PRIMARY KEY, peak_id INTEGER NOT NULL REFERENCES peaks(id),
 title TEXT NOT NULL, source TEXT NOT NULL CHECK(source IN ('wikiloc','socio')),
 url TEXT NOT NULL, distance_km REAL, elevation_m INTEGER,
 proposed_by INTEGER NOT NULL REFERENCES members(id),
 status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')),
 created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS completions (
 id INTEGER PRIMARY KEY, peak_id INTEGER NOT NULL REFERENCES peaks(id),
 member_id INTEGER NOT NULL REFERENCES members(id),
 completed_on TEXT NOT NULL, photo_path TEXT, photo_url TEXT,
 track_path TEXT, track_url TEXT, social_url TEXT NOT NULL, notes TEXT,
 status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')),
 review_note TEXT, created_at TEXT NOT NULL, reviewed_at TEXT,
 UNIQUE(peak_id,member_id)
);
CREATE TABLE IF NOT EXISTS notifications (
 id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 type TEXT NOT NULL, text TEXT NOT NULL, link TEXT NOT NULL DEFAULT '#inicio',
 is_read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_notification_member ON notifications(member_id,is_read);
CREATE INDEX IF NOT EXISTS idx_races_date ON races(status,date);
CREATE INDEX IF NOT EXISTS idx_completions_status ON completions(status);
`);
// Añade provincia sin modificar carreras anteriores ni las inscripciones.
const raceColumns = H('PRAGMA table_info(races)').all().map(row => row.name);
if (!raceColumns.includes('province')) db.exec('ALTER TABLE races ADD COLUMN province TEXT');
if (!raceColumns.includes('imported_at')) db.exec('ALTER TABLE races ADD COLUMN imported_at TEXT');
if (!raceColumns.includes('import_provider')) db.exec('ALTER TABLE races ADD COLUMN import_provider TEXT');
db.exec(`CREATE TABLE IF NOT EXISTS race_sync_runs (id INTEGER PRIMARY KEY, source TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT, checked INTEGER NOT NULL DEFAULT 0, added INTEGER NOT NULL DEFAULT 0, skipped INTEGER NOT NULL DEFAULT 0, failures INTEGER NOT NULL DEFAULT 0, details TEXT, status TEXT NOT NULL);`);
db.exec('CREATE INDEX IF NOT EXISTS idx_races_import_provider ON races(import_provider,source_url)');

// Conflictos detectados contra fichas EXTERNAS: no son parejas duplicadas en la BD.
// La ficha importada NO se guarda como carrera; solo almacenamos los datos de revisión.
db.exec(`CREATE TABLE IF NOT EXISTS race_import_conflicts (
 id INTEGER PRIMARY KEY,
 provider TEXT NOT NULL, source_url TEXT NOT NULL,
 external_title TEXT NOT NULL, external_date TEXT NOT NULL,
 external_location TEXT NOT NULL, external_province TEXT,
 existing_race_id INTEGER REFERENCES races(id) ON DELETE SET NULL,
 reason TEXT NOT NULL, first_seen_at TEXT NOT NULL, last_seen_at TEXT NOT NULL,
 UNIQUE(provider, source_url)
);
CREATE INDEX IF NOT EXISTS idx_race_import_conflicts_existing ON race_import_conflicts(existing_race_id);`);

// Correcciones propuestas: no alteran una carrera hasta la aprobación.
db.exec(`CREATE TABLE IF NOT EXISTS race_corrections (
 id INTEGER PRIMARY KEY, race_id INTEGER NOT NULL REFERENCES races(id) ON DELETE CASCADE,
 member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 proposal_json TEXT NOT NULL, base_hash TEXT NOT NULL, reason TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')) DEFAULT 'pending',
 submitted_at TEXT NOT NULL, reviewed_at TEXT, reviewed_by INTEGER REFERENCES members(id) ON DELETE SET NULL,
 review_note TEXT
);
CREATE INDEX IF NOT EXISTS idx_race_corrections_status ON race_corrections(status,submitted_at);
CREATE INDEX IF NOT EXISTS idx_race_corrections_race ON race_corrections(race_id,status);`);

// Métricas que permiten auditar cobertura real frente al catálogo de origen.
const syncCols=H('PRAGMA table_info(race_sync_runs)').all().map(row=>row.name);
for(const [column,type] of [['discovered','INTEGER NOT NULL DEFAULT 0'],['expected','INTEGER'],['directories_checked','INTEGER NOT NULL DEFAULT 0'],['already_existing','INTEGER NOT NULL DEFAULT 0'],['needs_review','INTEGER NOT NULL DEFAULT 0'],['past_events','INTEGER NOT NULL DEFAULT 0']]){
 if(!syncCols.includes(column))db.exec(`ALTER TABLE race_sync_runs ADD COLUMN ${column} ${type}`);
}


// Modalidades de cada carrera y preferencias de desplazamiento por inscripción.
db.exec(`CREATE TABLE IF NOT EXISTS race_distances (
 id INTEGER PRIMARY KEY, race_id INTEGER NOT NULL REFERENCES races(id) ON DELETE CASCADE,
 distance_km REAL NOT NULL CHECK(distance_km > 0 AND distance_km <= 999),
 elevation_m INTEGER NOT NULL CHECK(elevation_m >= 0 AND elevation_m <= 9999)
);
CREATE INDEX IF NOT EXISTS idx_race_distances_race ON race_distances(race_id);`);
const attendeeColumns=H('PRAGMA table_info(race_attendees)').all().map(row=>row.name);
if(!attendeeColumns.includes('distance_id')) db.exec('ALTER TABLE race_attendees ADD COLUMN distance_id INTEGER REFERENCES race_distances(id)');
if(!attendeeColumns.includes('offer_car')) db.exec('ALTER TABLE race_attendees ADD COLUMN offer_car INTEGER NOT NULL DEFAULT 0');
// Migración no destructiva: cada carrera histórica conserva su modalidad e inscripciones.
const oldRaces=H('SELECT id,distance_km,elevation_m FROM races WHERE NOT EXISTS (SELECT 1 FROM race_distances rd WHERE rd.race_id=races.id)').all();
db.exec('BEGIN');
try {
 for(const r of oldRaces){
  const km=Number(r.distance_km), elev=Number(r.elevation_m);
  if(Number.isFinite(km)&&km>0&&km<=999&&Number.isInteger(elev)&&elev>=0&&elev<=9999){
   const d=H('INSERT INTO race_distances(race_id,distance_km,elevation_m) VALUES(?,?,?)').run(r.id,km,elev);
   H('UPDATE race_attendees SET distance_id=? WHERE race_id=? AND distance_id IS NULL').run(Number(d.lastInsertRowid),r.id);
  }
 }
 db.exec('COMMIT');
}catch(e){db.exec('ROLLBACK');throw e;}
function parseDistances(body){
 const raw=Array.isArray(body.distances)?body.distances:[{distance_km:body.distance_km,elevation_m:body.elevation_m}];
 requireField(raw.length>=1&&raw.length<=20,'Añade entre 1 y 20 distancias a la carrera.');
 const seen=new Set();
 return raw.map((item,index)=>{
  const {km,elev}=validRaceNumbers(item||{});
  const key=String(km);
  requireField(!seen.has(key),`La distancia ${km} km está repetida.`);
  seen.add(key);
  const id=item.id===undefined||item.id===null||item.id===''?null:Number(item.id);
  requireField(id===null||(Number.isInteger(id)&&id>0),'Identificador de modalidad incorrecto.');
  return {id,distance_km:km,elevation_m:elev};
 });
}
function replaceDistances(raceId,items){
 const old=H('SELECT id FROM race_distances WHERE race_id=?').all(raceId).map(d=>d.id);
 const retained=new Set();
 for(const d of items){
  if(d.id){
   requireField(old.includes(d.id)&&!retained.has(d.id),'La modalidad indicada no pertenece a esta carrera.');
   H('UPDATE race_distances SET distance_km=?,elevation_m=? WHERE id=? AND race_id=?').run(d.distance_km,d.elevation_m,d.id,raceId);
   retained.add(d.id);
  }else{
   const result=H('INSERT INTO race_distances(race_id,distance_km,elevation_m) VALUES(?,?,?)').run(raceId,d.distance_km,d.elevation_m);
   retained.add(Number(result.lastInsertRowid));
  }
 }
 for(const id of old){
  if(retained.has(id))continue;
  requireField(!H('SELECT 1 FROM race_attendees WHERE distance_id=?').get(id),'No se puede quitar una distancia con socios inscritos. Puedes editarla o pedirles que cambien su inscripción.');
  H('DELETE FROM race_distances WHERE id=?').run(id);
 }
}
function raceDistances(id){return H('SELECT id,distance_km,elevation_m FROM race_distances WHERE race_id=? ORDER BY distance_km,id').all(id);}
function raceSnapshot(race){
 return {title:race.title,date:race.date,province:race.province,location:race.location,
  distances:raceDistances(race.id),source:race.source,source_url:race.source_url||'',description:race.description||''};
}
function snapshotHash(data){return sha(JSON.stringify(data));}
async function validateCorrection(body,race){
 const title=limitText(body.title,120),date=limitText(body.date,10),province=limitText(body.province,2),location=limitText(body.location,120);
 const urlText=limitText(body.source_url,500),description=limitText(body.description,1000);
 requireField(title.length>=4&&validDate(date),'Introduce un nombre y una fecha válidos.');
 requireField(validUrl(urlText),'El enlace oficial de la carrera es obligatorio y debe ser una URL http(s) válida.');
 const source=sourceFromUrl(urlText);
 requireField(await validatePlace(DATA,province,location),'Selecciona una provincia y localidad válidas.');
 const distances=parseDistances(body);
 const existingIds=new Set(raceDistances(race.id).map(d=>d.id));
 requireField(distances.every(d=>!d.id||existingIds.has(d.id)),'Hay una modalidad que no pertenece a esta carrera.');
 const included=new Set(distances.filter(d=>d.id).map(d=>d.id));
 requireField(distances.length===included.size+distances.filter(d=>!d.id).length,'Hay modalidades repetidas.');
 for(const row of raceDistances(race.id)) if(!included.has(row.id))
  requireField(!H('SELECT 1 FROM race_attendees WHERE distance_id=?').get(row.id),'No puedes retirar una distancia con socios inscritos.');
 return {title,date,province,location,distances,source,source_url:urlText,description};
}

// Importación periódica por lotes: fuente pública de Social Trail, conservando propuestas e inscripciones.
const SOCIALTRAIL_PROVINCE_PATHS = ['malaga','cadiz','granada','cordoba','almeria','huelva','sevilla','jaen'];
let syncRunning=false;

function latestRaceSync(){return H('SELECT * FROM race_sync_runs ORDER BY id DESC LIMIT 1').get()||null;}
// Sincronización completa en segundo plano: no bloquea la petición HTTP del panel.
const SOCIALTRAIL_DIRECTORY_ROOT=SOCIALTRAIL_LIST;
const SOCIALTRAIL_DELAY_MS=Number(process.env.TRM_SOCIALTRAIL_DELAY_MS||180);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function isNotFound(err){return /Respuesta HTTP 404/.test(String(err.message));}
async function syncSocialTrail(){
 if(syncRunning)throw makeError('Ya hay una sincronización de carreras en curso.',409);
 syncRunning=true;
 const started=H("INSERT INTO race_sync_runs(source,started_at,status) VALUES('socialtrail',?,'running')").run(now());
 const syncId=Number(started.lastInsertRowid);
 let checked=0,added=0,skipped=0,failures=0,alreadyExisting=0,needsReview=0,pastEvents=0,expected=null,directoriesChecked=0;
 const cutoff=todayInSpain();
 let discovered=0;
 const issues=[];
 const recordIssue=text=>{if(issues.length<40)issues.push(String(text).slice(0,240));};
 const saveProgress=()=>H('UPDATE race_sync_runs SET checked=?,added=?,skipped=?,failures=?,discovered=?,expected=?,directories_checked=?,details=?,already_existing=?,needs_review=?,past_events=? WHERE id=?').run(checked,added,skipped,failures,discovered,expected,directoriesChecked,JSON.stringify(issues),alreadyExisting,needsReview,pastEvents,syncId);
 try{
  const urls=new Set();
  const provinces=SOCIALTRAIL_PROVINCE_PATHS.map(x=>`${SOCIALTRAIL_DIRECTORY_ROOT}/${x}`);
  const towns=new Set();
  const directory=async url=>{
   await pause(SOCIALTRAIL_DELAY_MS);
   try{
    const html=await fetchSocialTrailPage(url);directoriesChecked++;
    for(const link of discoverSocialTrailLinks(html,url))urls.add(link);
    for(const link of discoverSocialTrailTerritories(html,url))towns.add(link);
    if(url===SOCIALTRAIL_DIRECTORY_ROOT)expected=socialTrailExpectedCount(html);
    return true;
   }catch(err){
    // Los municipios sin ficha tienen legítimamente HTTP 404.
    if(!isNotFound(err)){failures++;recordIssue(`Listado ${url}: ${err.message}`);}
    return false;
   }
  };
  if(!await directory(SOCIALTRAIL_DIRECTORY_ROOT))throw makeError('No se pudo consultar el catálogo externo de carreras.',502);
  for(const province of provinces)await directory(province);
  // Las páginas provinciales sólo enlazan ciertos municipios. Para cubrir
  // localidades con un único evento se prueban los municipios del INE.
  const municipalities=await loadMunicipalities(DATA);
  const provinceCodes={'almeria':'04','cadiz':'11','cordoba':'14','granada':'18','huelva':'21','jaen':'23','malaga':'29','sevilla':'41'};
  const directoryCandidates=new Set(towns);
  const cachedMunicipalities=H("SELECT value FROM settings WHERE key='socialtrail_active_towns'").get()?.value;
  const lastFullScan=H("SELECT value FROM settings WHERE key='socialtrail_full_scan_at'").get()?.value;
  const fullScanNeeded=!lastFullScan||Date.now()-Date.parse(lastFullScan)>7*86400000;
  if(cachedMunicipalities){
   try{for(const t of JSON.parse(cachedMunicipalities))directoryCandidates.add(t);}catch{}
  }
  if(fullScanNeeded)for(const [province,code] of Object.entries(provinceCodes)){
   for(const place of municipalities.filter(x=>x.province===code)){
    const slug=socialTrailSlug(place.name);
    if(slug)directoryCandidates.add(`${SOCIALTRAIL_DIRECTORY_ROOT}/${province}/${slug}`);
   }
  }
  // Revalidar cada localidad, no dar por existentes URL calculadas.
  let scanned=0;
  const activeTowns=new Set();
  for(const town of directoryCandidates){
   if(await directory(town))activeTowns.add(town);
   scanned++;
   if(scanned%20===0){discovered=urls.size;saveProgress();}
  }
  discovered=urls.size;saveProgress();
  H("INSERT INTO settings(key,value) VALUES('socialtrail_active_towns',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify([...activeTowns]));
  if(fullScanNeeded)H("INSERT INTO settings(key,value) VALUES('socialtrail_full_scan_at',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(new Date().toISOString());
  if(discovered===0)throw makeError('No se descubrieron fichas en los listados externos.',502);
  // URLs estables; las carreras existentes y sus inscripciones nunca se sobrescriben.
  for(const url of [...urls].sort()){
   checked++;
   const known=H('SELECT id,date FROM races WHERE source_url=? AND import_provider=?').get(url,'socialtrail');
   if(known){skipped++;if(known.date<cutoff)pastEvents++;else alreadyExisting++;if(checked%10===0)saveProgress();continue;}
   try{
    await pause(SOCIALTRAIL_DELAY_MS);
    const html=await fetchSocialTrailPage(url),candidate=parseSocialTrailEvent(html,url);
    if(candidate.error){skipped++;recordIssue(`${url}: ${candidate.error}`);continue;}
    // Importar únicamente ediciones que se celebran hoy o más adelante.
    // La fecha se interpreta en Europe/Madrid; una carrera del año anterior
    // nunca se transforma artificialmente en la edición de este año.
    if(candidate.date<cutoff){skipped++;pastEvents++;continue;}
    // Las pruebas verificadas pueden salir de pedanías, estaciones de esquí o enclaves
    // que no son municipios INE; se conserva la localidad declarada por Social Trail.
    // Coincidencias en el mismo municipio hasta dos dias de diferencia: una
    // fuente externa puede usar fechas erróneas o adelantar una edicion.
    // No fusionamos ni sobrescribimos los registros ya aprobados o inscritos.
    const possible=H("SELECT id,title,date,location,province,status,import_provider,source_url FROM races WHERE status!='rejected' AND date BETWEEN date(?, '-2 days') AND date(?, '+2 days')").all(candidate.date,candidate.date);
    const conflict=possible.map(r=>({race:r,similarity:classifyImportedRace(r,candidate)})).filter(x=>x.similarity).sort((a,b)=>(a.similarity.kind==='existing'?-1:1)-(b.similarity.kind==='existing'?-1:1))[0];
    if(conflict){
     skipped++;
     if(conflict.similarity.kind==='existing'){
      alreadyExisting++;
      H("DELETE FROM race_import_conflicts WHERE provider='socialtrail' AND source_url=?").run(url);
      continue;
     }
     needsReview++;
     // Persistir el aviso con sus dos partes: carrera del club y ficha externa omitida.
     // Nunca modificar la carrera existente ni sus inscripciones.
     H(`INSERT INTO race_import_conflicts(provider,source_url,external_title,external_date,external_location,external_province,existing_race_id,reason,first_seen_at,last_seen_at)
        VALUES('socialtrail',?,?,?,?,?,?,?,?,?)
        ON CONFLICT(provider,source_url) DO UPDATE SET
          external_title=excluded.external_title,external_date=excluded.external_date,
          external_location=excluded.external_location,external_province=excluded.external_province,
          existing_race_id=excluded.existing_race_id,reason=excluded.reason,last_seen_at=excluded.last_seen_at`)
      .run(url,candidate.title,candidate.date,candidate.location,candidate.province,conflict.race.id,conflict.similarity.reason,now(),now());
     // Las fechas discrepantes son incidencias de conciliacion, no errores de red.
     continue;
    }
    db.exec('BEGIN');
    try{
     const first=candidate.distances[0];
     const result=H(`INSERT INTO races(title,date,province,location,distance_km,elevation_m,source,source_url,description,status,created_at,imported_at,import_provider) VALUES(?,?,?,?,?,?,?,?,?,'approved',?,?,?)`).run(candidate.title,candidate.date,candidate.province,candidate.location,first.distance_km,first.elevation_m,'socialtrail',candidate.source_url,candidate.description,now(),now(),'socialtrail');
     const id=Number(result.lastInsertRowid);
     for(const mode of candidate.distances)H('INSERT INTO race_distances(race_id,distance_km,elevation_m) VALUES(?,?,?)').run(id,mode.distance_km,mode.elevation_m);
     db.exec('COMMIT');added++;
    }catch(error){db.exec('ROLLBACK');throw error;}
   }catch(error){failures++;recordIssue(`${url}: ${error.message}`);}
   finally{if(checked%10===0)saveProgress();}
  }
  if(expected!==null&&discovered<expected)recordIssue(`Cobertura incompleta: ${discovered} fichas localizadas frente a ${expected} eventos anunciados por la fuente externa.`);
  if(failures===0)H("DELETE FROM race_import_conflicts WHERE provider='socialtrail' AND last_seen_at < ?").run(H('SELECT started_at FROM race_sync_runs WHERE id=?').get(syncId).started_at);
  H('UPDATE race_sync_runs SET finished_at=?,checked=?,added=?,skipped=?,failures=?,discovered=?,expected=?,directories_checked=?,details=?,status=?,already_existing=?,needs_review=?,past_events=? WHERE id=?').run(now(),checked,added,skipped,failures,discovered,expected,directoriesChecked,JSON.stringify(issues),'completed',alreadyExisting,needsReview,pastEvents,syncId);
  return {checked,added,skipped,failures,alreadyExisting,needsReview,pastEvents,discovered,expected,directoriesChecked,issues,status:'completed',finished_at:now()};
 }catch(error){
  H('UPDATE race_sync_runs SET finished_at=?,checked=?,added=?,skipped=?,failures=?,discovered=?,expected=?,directories_checked=?,details=?,status=?,past_events=? WHERE id=?').run(now(),checked,added,skipped,failures,discovered,expected,directoriesChecked,JSON.stringify([...issues,error.message]),'failed',pastEvents,syncId);
  throw error;
 }finally{syncRunning=false;}
}
function startSocialTrailSync(){
 if(syncRunning)throw makeError('Ya hay una sincronización de carreras en curso.',409);
 // El servidor registra errores; el navegador consulta el resultado sin mantener una petición abierta.
 void syncSocialTrail().then(r=>console.log('Social Trail:',r.discovered,'encontradas,',r.added,'nuevas')).catch(err=>console.error('Social Trail:',err.message));
 return {started:true};
}

// Safe schema evolution for installations already using revision 4.
const columns = db.prepare('PRAGMA table_info(members)').all().map(row => row.name);
if (!columns.includes('email')) db.exec('ALTER TABLE members ADD COLUMN email TEXT');

// Datos del perfil: no se incluyen DNI ni correo privado en la ficha social.
for (const [col,typ] of Object.entries({bio:'TEXT',city:'TEXT',wikiloc_url:'TEXT',strava_url:'TEXT',instagram_url:'TEXT',facebook_url:'TEXT',contact_url:'TEXT',share_email:'INTEGER NOT NULL DEFAULT 0',carpool:'INTEGER NOT NULL DEFAULT 0',avatar_file:'TEXT'})) {
 if (!columns.includes(col)) db.exec(`ALTER TABLE members ADD COLUMN ${col} ${typ}`);
}

for(const p of peakSeed) H('INSERT OR IGNORE INTO peaks(id,name,region,altitude,description) VALUES(?,?,?,?,?)').run(...p);
H("INSERT OR IGNORE INTO settings(key,value) VALUES('deadline','2027-11-30')").run();
H("INSERT OR IGNORE INTO settings(key,value) VALUES('deadline_confirmed','0')").run();
if(process.env.TRM_ADMIN_DNI && process.env.TRM_ADMIN_PASSWORD){
  const dni=normDni(process.env.TRM_ADMIN_DNI);
  if(!validDni(dni)) throw Error('TRM_ADMIN_DNI no tiene formato/checksum DNI/NIE válido');
  if(process.env.TRM_ADMIN_PASSWORD.length < 10) throw Error('TRM_ADMIN_PASSWORD debe tener al menos 10 caracteres');
  if(!H('SELECT id FROM members WHERE dni=?').get(dni)){
    H('INSERT INTO members(dni,name,role,password_hash,created_at,activated_at) VALUES(?,?,?,?,?,?)')
      .run(dni, limitText(process.env.TRM_ADMIN_NAME||'Administración',100),'admin',hashPassword(process.env.TRM_ADMIN_PASSWORD),now(),now());
    console.log('Cuenta de administración inicial creada.');
  }
}

const mime = new Map([['.html','text/html; charset=utf-8'],['.js','text/javascript; charset=utf-8'],['.css','text/css; charset=utf-8'],['.svg','image/svg+xml'],['.jpg','image/jpeg'],['.jpeg','image/jpeg'],['.png','image/png'],['.ico','image/x-icon']]);
function headers(res){
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data:; connect-src 'self'; script-src 'self'; style-src 'self'");
}
function json(res, body, status=200){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(body));}
async function readJson(req){
  let size=0;const bufs=[];
  for await (const chunk of req){size+=chunk.length;if(size>11*1024*1024) throw makeError('Solicitud demasiado grande (máximo 11 MB).',413);bufs.push(chunk);}
  try {return JSON.parse(Buffer.concat(bufs).toString('utf8')||'{}');}catch{throw makeError('JSON inválido.');}
}
function parseCookie(cookie=''){return Object.fromEntries(cookie.split(';').map(c=>{const i=c.indexOf('=');return i<0?['','']:[c.slice(0,i).trim(),c.slice(i+1).trim()]}));}
function member(req){
 const value=parseCookie(req.headers.cookie).trm_session;
 if(!value) return null;
 const row=H(`SELECT m.id,m.name,m.dni,m.role FROM sessions s JOIN members m ON m.id=s.member_id
 WHERE s.token_hash=? AND s.expires_at>?`).get(sha(value),now());
 return row||null;
}
const publicProfile = u => u&&({id:u.id,name:u.name,role:u.role});
function authed(req){const m=member(req);if(!m) throw makeError('Accede con tu cuenta de socio.',401);return m;}
function admin(req){const m=authed(req);if(m.role!=='admin') throw makeError('Solo disponible para administración.',403);return m;}
function newSession(res, memberId){
 const raw=token(32),expiry=new Date(Date.now()+7*86400e3).toISOString();
 H('INSERT INTO sessions(token_hash,member_id,expires_at,created_at) VALUES(?,?,?,?)').run(sha(raw),memberId,expiry,now());
 res.setHeader('Set-Cookie',`trm_session=${raw}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${process.env.NODE_ENV==='production'?'; Secure':''}`);
}
function notify(memberId,type,text,link){H('INSERT INTO notifications(member_id,type,text,link,created_at) VALUES(?,?,?,?,?)').run(memberId,type,text,link,now());}
function notifyAdmins(type,text,link){for(const m of H("SELECT id FROM members WHERE role='admin'").all()) notify(m.id,type,text,link);}
function getInt(s){const n=Number(s);return Number.isSafeInteger(n)&&n>0?n:null;}
const attempts=new Map();
function rateLimit(req){
 const ip=req.socket.remoteAddress || 'local', current=Date.now(); let obj=attempts.get(ip);
 if(!obj||current>obj.expires){obj={hits:0,expires:current+15*60*1000};attempts.set(ip,obj);}
 obj.hits++;
 if(obj.hits>40) throw makeError('Demasiados intentos. Prueba dentro de 15 minutos.',429);
 if(attempts.size>4000) for(const [key,val] of attempts) if(current>val.expires) attempts.delete(key);
}
function authOrigin(req){
 if(!['POST','PATCH','PUT','DELETE'].includes(req.method)) return;
 const origin=req.headers.origin;
 if(!origin) return; // Compatible con CLI; las sesiones usan cookie SameSite=Lax
 const expected=process.env.APP_ORIGIN || `http://${req.headers.host}`;
 if(origin!==expected) throw makeError('Origen de solicitud no permitido.',403);
}
function saveEvidence(data,kind){
 if(!data) return null;
 const m=String(data).match(/^data:([^;]+);base64,([A-Za-z0-9+/=\r\n]+)$/);
 if(!m) throw makeError('Formato de archivo incorrecto.');
 const bytes=Buffer.from(m[2].replace(/\s/g,''),'base64');
 const max=kind==='photo'?6*1024*1024:2*1024*1024;
 if(!bytes.length||bytes.length>max) throw makeError(`Archivo ${kind==='photo'?'foto':'track'} inválido o demasiado grande.`);
 let ext;
 if(kind==='photo'){
   if(bytes.subarray(0,3).toString('hex')==='ffd8ff')ext='.jpg';
   else if(bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a')ext='.png';
   else if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')ext='.webp';
   else throw makeError('La foto debe ser JPEG, PNG o WebP.');
 }else{
   const start=bytes.subarray(0,600).toString('utf8');
   if(!/<gpx(?:\s|>)/i.test(start) || /<!DOCTYPE|<!ENTITY/i.test(start)) throw makeError('El track debe ser un GPX válido.');
   ext='.gpx';
 }
 const fname=`${token(18)}${ext}`;
 fs.writeFileSync(path.join(MEDIA,fname),bytes,{flag:'wx',mode:0o600});
 return fname;
}
function deleteMedia(filename){if(filename) try{fs.unlinkSync(path.join(MEDIA, path.basename(filename)));}catch{}}

async function api(req,res,url){
 const p=url.pathname,method=req.method;
 if(p==='/api/version'&&method==='GET')return json(res,{version:25,features:{raceEdit:true,raceRejectionStatus:true,racePublishedManagement:true,raceGeography:true,multiDistance:true,raceCarpool:true,socialTrailSync:true}});
 if(p==='/api/locations'&&method==='GET'){
   authed(req);
   const provinceCode=url.searchParams.get('province');
   const lookup=url.searchParams.get('lookup');
   if(lookup){
     const cities=await loadMunicipalities(DATA);
     return json(res,{matches:cities.filter(i=>i.name===lookup).map(i=>({province:i.province,name:i.name}))});
   }
   if(!provinceCode)return json(res,{provinces});
   requireField(provinces.some(i=>i.id===provinceCode),'Provincia incorrecta.');
   const cities=await loadMunicipalities(DATA);
   return json(res,{municipalities:cities.filter(i=>i.province===provinceCode).map(i=>i.name)});
 }
 if(p==='/api/auth/check'&&method==='POST'){
   rateLimit(req);const b=await readJson(req),dni=normDni(b.dni);
   requireField(validDni(dni),'Introduce un DNI o NIE válido.');
   const m=H('SELECT id,password_hash FROM members WHERE dni=?').get(dni);
   return json(res,{exists:!!m,activated:!!m?.password_hash});
 }
 if(p==='/api/auth/activate'&&method==='POST'){
   rateLimit(req);const b=await readJson(req),dni=normDni(b.dni),code=limitText(b.code,100),pw=String(b.password||'');
   requireField(validDni(dni),'DNI/NIE inválido.');
   requireField(!passwordError(pw,dni),`La contraseña no cumple los requisitos: ${passwordError(pw,dni)}.`);
   const m=H('SELECT * FROM members WHERE dni=?').get(dni);
   if(!m||m.password_hash||!m.activation_hash||sha(code)!==m.activation_hash) throw makeError('DNI o código de activación no válidos.',403);
   H('UPDATE members SET password_hash=?,activation_hash=NULL,activated_at=? WHERE id=?').run(hashPassword(pw),now(),m.id);
   newSession(res,m.id);return json(res,{user:publicProfile(m)});
 }
 if(p==='/api/auth/login'&&method==='POST'){
   rateLimit(req);const b=await readJson(req),dni=normDni(b.dni),pw=String(b.password||'');
   const m=validDni(dni)?H('SELECT * FROM members WHERE dni=?').get(dni):null;
   if(!m||!m.password_hash||!verifyPassword(pw,m.password_hash)) throw makeError('DNI o contraseña incorrectos.',401);
   newSession(res,m.id);return json(res,{user:publicProfile(m)});
 }
 if(p==='/api/auth/logout'&&method==='POST'){
   const raw=parseCookie(req.headers.cookie).trm_session;
   if(raw) H('DELETE FROM sessions WHERE token_hash=?').run(sha(raw));
   res.setHeader('Set-Cookie','trm_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
   return json(res,{ok:true});
 }
 if(p==='/api/me'&&method==='GET'){
   const m=authed(req), unread=H('SELECT count(*) n FROM notifications WHERE member_id=? AND is_read=0').get(m.id).n;
   return json(res,{user:publicProfile(m),unread});
 }
 // Perfil privado del socio autenticado.
 if(p==='/api/me/profile'&&method==='GET'){
   const m=authed(req);
   const profile=H('SELECT id,name,dni,email,bio,city,wikiloc_url,strava_url,instagram_url,facebook_url,contact_url,share_email,avatar_file FROM members WHERE id=?').get(m.id);
   return json(res,{profile:{...profile,avatar_url:profile.avatar_file?`/api/profiles/${m.id}/avatar`:null}});
 }
 if(p==='/api/me/profile'&&method==='PATCH'){
   const m=authed(req), b=await readJson(req);
   const name=limitText(b.name,100),bio=limitText(b.bio,500),city=limitText(b.city,90);
   requireField(name.length>=2,'Introduce tu nombre y apellidos.');
   const links={};
   for(const key of ['wikiloc_url','strava_url','instagram_url','facebook_url','contact_url']){
      const val=limitText(b[key],500);
      requireField(!val||validUrl(val),`El enlace ${key.replace('_url','')} debe ser una URL HTTPS válida.`);
      requireField(!val||val.startsWith('https://'),'Los enlaces del perfil deben empezar por https://.');
      links[key]=val;
   }
   const shareEmail=b.share_email===true?1:0;
   let avatarFile=null,uploaded=false;
   if(b.avatar_base64){
     requireField(typeof b.avatar_base64==='string'&&b.avatar_base64.length<1600000,'La foto debe ocupar como máximo 1 MB.');
     avatarFile=saveEvidence(b.avatar_base64,'photo');uploaded=true;
   }
   const old=H('SELECT avatar_file FROM members WHERE id=?').get(m.id);
   const avatar=b.remove_avatar?null:uploaded?avatarFile:old.avatar_file;
   try{
     H('UPDATE members SET name=?,bio=?,city=?,wikiloc_url=?,strava_url=?,instagram_url=?,facebook_url=?,contact_url=?,share_email=?,avatar_file=? WHERE id=?')
     .run(name,bio,city,links.wikiloc_url,links.strava_url,links.instagram_url,links.facebook_url,links.contact_url,shareEmail,avatar,m.id);
   }catch(e){if(uploaded)deleteMedia(avatarFile);throw e;}
   if(old.avatar_file&&old.avatar_file!==avatar) deleteMedia(old.avatar_file);
   return json(res,{ok:true,user:{id:m.id,name,role:m.role}});
 }
 // Las fichas sociales solo se muestran a socios que han iniciado sesión.
 let profileMatch=p.match(/^\/api\/profiles\/(\d+)$/);
 if(profileMatch&&method==='GET'){
   authed(req); const id=getInt(profileMatch[1]);
   const u=H('SELECT id,name,bio,city,wikiloc_url,strava_url,instagram_url,facebook_url,contact_url,share_email,avatar_file,email,password_hash FROM members WHERE id=?').get(id);
   if(!u||!u.password_hash)throw makeError('Perfil no disponible.',404);
   const {email,password_hash,avatar_file,...rest}=u;
   return json(res,{profile:{...rest,email:u.share_email?email:null,avatar_url:avatar_file?`/api/profiles/${id}/avatar`:null}});
 }
 profileMatch=p.match(/^\/api\/profiles\/(\d+)\/avatar$/);
 if(profileMatch&&method==='GET'){
   authed(req);
   const u=H('SELECT avatar_file FROM members WHERE id=?').get(getInt(profileMatch[1]));
   if(!u?.avatar_file)throw makeError('Imagen no encontrada.',404);
   const filename=path.basename(u.avatar_file),extension=path.extname(filename).toLowerCase();
   const file=path.join(MEDIA,filename);
   if(!['.png','.jpg','.webp'].includes(extension)||!fs.existsSync(file))throw makeError('Imagen no disponible.',404);
   res.writeHead(200,{'Content-Type':extension==='.png'?'image/png':extension==='.webp'?'image/webp':'image/jpeg','Cache-Control':'private, max-age=60','X-Content-Type-Options':'nosniff'});
   return fs.createReadStream(file).pipe(res);
 }
 if(p==='/api/config'&&method==='GET'){
   authed(req);
   return json(res,{deadline:H("SELECT value FROM settings WHERE key='deadline'").get().value, deadlineConfirmed:H("SELECT value FROM settings WHERE key='deadline_confirmed'").get().value==='1'});
 }
 if(p==='/api/dashboard'&&method==='GET'){
   const m=authed(req);
   const races=H("SELECT count(*) n FROM races WHERE status='approved' AND date>=?").get(todayInSpain()).n;
   const joined=H('SELECT count(*) n FROM race_attendees WHERE member_id=?').get(m.id).n;
   const approved=H("SELECT count(*) n FROM completions WHERE member_id=? AND status='approved'").get(m.id).n;
   const pending=H("SELECT count(*) n FROM completions WHERE member_id=? AND status='pending'").get(m.id).n;
   const upcoming=H("SELECT r.id,r.title,r.date,r.location,(SELECT count(*) FROM race_attendees a WHERE a.race_id=r.id) attendees,(SELECT count(*) FROM race_attendees a WHERE a.race_id=r.id AND a.member_id=?) attending FROM races r WHERE r.status='approved' AND r.date>=? ORDER BY r.date LIMIT 3").all(m.id,todayInSpain());
   const myUpcoming=H(`SELECT r.id,r.title,r.date,r.location,a.offer_car,rd.distance_km,rd.elevation_m,
     (SELECT count(*) FROM race_attendees x WHERE x.race_id=r.id) attendees
     FROM race_attendees a JOIN races r ON r.id=a.race_id
     LEFT JOIN race_distances rd ON rd.id=a.distance_id AND rd.race_id=r.id
     WHERE a.member_id=? AND r.status='approved' AND r.date>=?
     ORDER BY r.date,r.title,r.id`).all(m.id,todayInSpain());
   return json(res,{races,joined,approved,pending,upcoming,myUpcoming});
 }
 if(p==='/api/races'&&method==='GET'){
   const m=authed(req);
   const races=H(`SELECT r.*,
     (SELECT count(*) FROM race_attendees a WHERE a.race_id=r.id) attendees,
     (SELECT count(*) FROM race_attendees a WHERE a.race_id=r.id AND a.member_id=?) attending,
     (SELECT group_concat(m.name,' · ') FROM race_attendees a JOIN members m ON m.id=a.member_id WHERE a.race_id=r.id) attendee_names
     FROM races r WHERE (r.status='approved' AND r.date>=?) OR (r.status!='approved' AND (r.proposed_by=? OR ?='admin')) ORDER BY r.date,r.title`).all(m.id,todayInSpain(),m.id,m.role);
   for(const race of races){
     race.distances=raceDistances(race.id);
     race.my_signup=H('SELECT distance_id,offer_car FROM race_attendees WHERE race_id=? AND member_id=?').get(race.id,m.id)||null;
     race.participants=H('SELECT m.id,m.name,m.avatar_file IS NOT NULL has_avatar,a.distance_id,a.offer_car,rd.distance_km FROM race_attendees a JOIN members m ON m.id=a.member_id LEFT JOIN race_distances rd ON rd.id=a.distance_id WHERE a.race_id=? AND m.password_hash IS NOT NULL ORDER BY m.name').all(race.id);
   }
   return json(res,{races});
 }
 if(p==='/api/races'&&method==='POST'){
   const m=authed(req),b=await readJson(req);
   const title=limitText(b.title,120),date=limitText(b.date,10),location=limitText(b.location,120),province=limitText(b.province,2),urlText=limitText(b.source_url,500);
   requireField(title.length>=4&&validDate(date),'Indica el nombre y la fecha de la carrera.');
   requireField(validUrl(urlText),'El enlace de la carrera es obligatorio y debe ser una URL http(s) válida.');
   const source=sourceFromUrl(urlText);
   const distances=parseDistances(b);
   const {distance_km:km,elevation_m:elev}=distances[0];
   requireField((await validatePlace(DATA,province,location)),'Selecciona una provincia y una localidad válida de su lista.');
   const status=m.role==='admin'?'approved':'pending';
   let out;
   db.exec('BEGIN');
   try{
     out=H('INSERT INTO races(title,date,province,location,distance_km,elevation_m,source,source_url,description,status,proposed_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(title,date,province,location,km,elev,source,urlText,limitText(b.description,1000),status,m.id,now());
     replaceDistances(Number(out.lastInsertRowid),distances);
     db.exec('COMMIT');
   }catch(error){db.exec('ROLLBACK');throw error;}
   if(status==='pending') notifyAdmins('carrera',`${m.name} ha propuesto la carrera «${title}».`,'#administracion');
   return json(res,{ok:true,id:Number(out.lastInsertRowid),status},201);
 }
 let match=p.match(/^\/api\/races\/(\d+)\/corrections$/);
 if(match&&method==='POST'){
   const member=authed(req),id=getInt(match[1]),race=H("SELECT * FROM races WHERE id=? AND status='approved'").get(id);
   if(!race)throw makeError('Carrera no disponible para corrección.',404);
   const input=await readJson(req);
   const reason=limitText(input.reason,800);
   requireField(reason.length>=10,'Explica en al menos 10 caracteres qué hay que corregir.');
   if(H("SELECT 1 FROM race_corrections WHERE race_id=? AND member_id=? AND status='pending'").get(id,member.id))throw makeError('Ya tienes una corrección pendiente para esta carrera.',409);
   const proposal=await validateCorrection(input,race),old=raceSnapshot(race);
   requireField(JSON.stringify(proposal)!==JSON.stringify({...old,distances:old.distances.map(x=>({...x}))}), 'La ficha propuesta no incluye cambios.');
   const r=H('INSERT INTO race_corrections(race_id,member_id,proposal_json,base_hash,reason,submitted_at) VALUES(?,?,?,?,?,?)')
    .run(id,member.id,JSON.stringify(proposal),snapshotHash(old),reason,now());
   notifyAdmins('carrera',`${member.name} ha solicitado corregir «${race.title}».`,'#administracion');
   return json(res,{ok:true,id:Number(r.lastInsertRowid),status:'pending'},201);
 }
 let matchPlaceholder=p.match(/^\/api\/races\/(\d+)\/join$/);
 match=matchPlaceholder;
 if(match&&['POST','DELETE'].includes(method)){
   const m=authed(req),raceId=getInt(match[1]);
   const race=H("SELECT id,title,status FROM races WHERE id=? AND status='approved'").get(raceId);
   if(!race) throw makeError('Carrera no disponible.',404);
   if(method==='POST'){
     const b=await readJson(req);
     const modes=raceDistances(raceId);
     const selected=b.distance_id==null && modes.length===1 ? modes[0].id : Number(b.distance_id);
     requireField(modes.some(x=>x.id===selected),'Selecciona una distancia válida para esta carrera.');
     requireField(b.offer_car===undefined||typeof b.offer_car==='boolean','La preferencia para compartir coche no es válida.');
     const offered=b.offer_car===true?1:0;
     const exists=H('SELECT 1 FROM race_attendees WHERE race_id=? AND member_id=?').get(raceId,m.id);
     if(!exists){
       const members=H('SELECT member_id FROM race_attendees WHERE race_id=?').all(raceId);
       H('INSERT INTO race_attendees(race_id,member_id,created_at,distance_id,offer_car) VALUES(?,?,?,?,?)').run(raceId,m.id,now(),selected,offered);
       for(const other of members) notify(other.member_id,'inscripcion',`${m.name} también acudirá a «${race.title}».`,'#carreras');
     }else H('UPDATE race_attendees SET distance_id=?,offer_car=? WHERE race_id=? AND member_id=?').run(selected,offered,raceId,m.id);
   }else H('DELETE FROM race_attendees WHERE race_id=? AND member_id=?').run(raceId,m.id);
   return json(res,{ok:true});
 }
 if(p==='/api/peaks'&&method==='GET'){
   const m=authed(req);
   const peaks=H(`SELECT p.*,
     (SELECT count(*) FROM completions c WHERE c.peak_id=p.id AND c.status='approved') completed_count,
     (SELECT c.status FROM completions c WHERE c.peak_id=p.id AND c.member_id=?) my_status,
     (SELECT c.review_note FROM completions c WHERE c.peak_id=p.id AND c.member_id=?) review_note
     FROM peaks p ORDER BY id`).all(m.id,m.id);
   return json(res,{peaks});
 }
 match=p.match(/^\/api\/peaks\/(\d+)$/);
 if(match&&method==='GET'){
   const m=authed(req),id=getInt(match[1]);
   const peak=H('SELECT * FROM peaks WHERE id=?').get(id);
   if(!peak) throw makeError('Cima no encontrada.',404);
   const routes=H("SELECT r.*,m.name proposer,m.id proposer_id FROM peak_routes r JOIN members m ON m.id=r.proposed_by WHERE r.peak_id=? AND (r.status='approved' OR r.proposed_by=? OR ?='admin') ORDER BY r.status,r.id DESC").all(id,m.id,m.role);
   const myCompletion=H('SELECT id,completed_on,photo_path,photo_url,track_path,track_url,social_url,notes,status,review_note FROM completions WHERE peak_id=? AND member_id=?').get(id,m.id)||null;
   const completed=H("SELECT count(*) n FROM completions WHERE peak_id=? AND status='approved'").get(id).n;
   const climbers=H("SELECT m.id,m.name,m.avatar_file IS NOT NULL has_avatar FROM completions c JOIN members m ON m.id=c.member_id WHERE c.peak_id=? AND c.status='approved' AND m.password_hash IS NOT NULL ORDER BY m.name").all(id);
   return json(res,{peak,routes,myCompletion,completed,climbers});
 }
 match=p.match(/^\/api\/peaks\/(\d+)\/routes$/);
 if(match&&method==='POST'){
   const m=authed(req),id=getInt(match[1]),b=await readJson(req),title=limitText(b.title,120),urlText=limitText(b.url,500),source=limitText(b.source,20);
   requireField(!!H('SELECT id FROM peaks WHERE id=?').get(id),'Cima no encontrada.');
   requireField(title.length>=3&&validUrl(urlText)&&['wikiloc','socio'].includes(source),'Indica título, fuente y URL de la ruta.');
   const km=b.distance_km===''||b.distance_km==null?null:Number(b.distance_km), elev=b.elevation_m===''||b.elevation_m==null?null:Number(b.elevation_m);
   requireField((km===null||(Number.isFinite(km)&&km>0&&km<1000))&&(elev===null||(Number.isInteger(elev)&&elev>=0&&elev<30000)),'Distancia o desnivel no válidos.');
   const status=m.role==='admin'?'approved':'pending';
   H('INSERT INTO peak_routes(peak_id,title,source,url,distance_km,elevation_m,proposed_by,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(id,title,source,urlText,km,elev,m.id,status,now());
   if(status==='pending') notifyAdmins('ruta',`${m.name} ha propuesto una ruta para la cima ${id}.`,'#administracion');
   return json(res,{ok:true,status},201);
 }
 match=p.match(/^\/api\/peaks\/(\d+)\/completions$/);
 if(match&&method==='POST'){
   const m=authed(req),id=getInt(match[1]),b=await readJson(req);
   requireField(!!H('SELECT id FROM peaks WHERE id=?').get(id),'Cima no encontrada.');
   const existing=H('SELECT id,status,photo_path,track_path FROM completions WHERE peak_id=? AND member_id=?').get(id,m.id);
   if(existing&&existing.status!=='rejected') throw makeError('Esta cima ya está enviada o validada.',409);
   const completed=limitText(b.completed_on,10),photoUrl=limitText(b.photo_url,600),trackUrl=limitText(b.track_url,600),socialUrl=limitText(b.social_url,600);
   const deadline=H("SELECT value FROM settings WHERE key='deadline'").get().value;
   requireField(validDate(completed)&&completed>='2027-01-01'&&completed<=deadline,`La ascensión debe estar fechada entre enero de 2027 y el cierre (${deadline}).`);
   requireField(Date.now()<=new Date(`${deadline}T23:59:59+01:00`).getTime(),'El plazo oficial de presentación del reto ha finalizado.');
   requireField(!!b.photo_base64||validUrl(photoUrl),'Aporta una fotografía o su enlace.');
   requireField(!!b.track_base64||validUrl(trackUrl),'Aporta un track GPX o su enlace.');
   requireField(validUrl(socialUrl),'Aporta el enlace a la publicación etiquetando al club.');
   let savedPhoto=null,savedTrack=null;
   try{
     savedPhoto=saveEvidence(b.photo_base64,'photo');
     savedTrack=saveEvidence(b.track_base64,'track');
     if(existing){
       H(`UPDATE completions SET completed_on=?,photo_path=?,photo_url=?,track_path=?,track_url=?,social_url=?,notes=?,status='pending',review_note=NULL,reviewed_at=NULL,created_at=? WHERE id=?`)
        .run(completed,savedPhoto,photoUrl||null,savedTrack,trackUrl||null,socialUrl,limitText(b.notes,900),now(),existing.id);
       deleteMedia(existing.photo_path); deleteMedia(existing.track_path);
     }else{
       H("INSERT INTO completions(peak_id,member_id,completed_on,photo_path,photo_url,track_path,track_url,social_url,notes,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,'pending',?)")
        .run(id,m.id,completed,savedPhoto,photoUrl||null,savedTrack,trackUrl||null,socialUrl,limitText(b.notes,900),now());
     }
   }catch(e){deleteMedia(savedPhoto);deleteMedia(savedTrack);throw e;}
   notifyAdmins('cima',`${m.name} ha enviado la cima ${id} para validación.`,'#administracion');
   return json(res,{ok:true,status:'pending'},201);
 }
 match=p.match(/^\/api\/completions\/(\d+)\/(photo|track)$/);
 if(match&&method==='GET'){
   const m=authed(req),id=getInt(match[1]),kind=match[2];
   const completion=H('SELECT * FROM completions WHERE id=?').get(id);
   if(!completion||completion.member_id!==m.id&&m.role!=='admin') throw makeError('Archivo no disponible.',404);
   const fname=kind==='photo'?completion.photo_path:completion.track_path;
   if(!fname) throw makeError('Archivo no disponible.',404);
   const filepath=path.join(MEDIA,path.basename(fname));
   if(!fs.existsSync(filepath)) throw makeError('Archivo no encontrado.',404);
   const ext=path.extname(fname).toLowerCase(), type=ext==='.jpg'?'image/jpeg':ext==='.png'?'image/png':ext==='.webp'?'image/webp':'application/gpx+xml';
   res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','Content-Disposition':kind==='track'?`attachment; filename="track-${id}.gpx"`:'inline'});
   return fs.createReadStream(filepath).pipe(res);
 }
 if(p==='/api/notifications'&&method==='GET'){
   const m=authed(req),notifications=H('SELECT id,type,text,link,is_read,created_at FROM notifications WHERE member_id=? ORDER BY id DESC LIMIT 50').all(m.id);
   return json(res,{notifications});
 }
 if(p==='/api/notifications/read-all'&&method==='POST'){
   const m=authed(req);H('UPDATE notifications SET is_read=1 WHERE member_id=?').run(m.id);return json(res,{ok:true});
 }
 match=p.match(/^\/api\/notifications\/(\d+)\/read$/);
 if(match&&method==='POST'){
   const m=authed(req);H('UPDATE notifications SET is_read=1 WHERE id=? AND member_id=?').run(getInt(match[1]),m.id);return json(res,{ok:true});
 }
 if(p==='/api/admin/members'&&method==='GET'){
   admin(req);
   const members=H('SELECT id,dni,name,email,role,(password_hash IS NOT NULL) activated,created_at FROM members ORDER BY name COLLATE NOCASE ASC, id ASC').all();
   return json(res,{members});
 }
 if(p==='/api/admin/members'&&method==='POST'){
   admin(req);const b=await readJson(req),dni=normDni(b.dni),name=limitText(b.name,100),role=limitText(b.role||'default',20),email=String(b.email||'').trim().toLowerCase();
   requireField(validDni(dni)&&name.length>=2,'DNI/NIE válido y nombre son obligatorios.');
   requireField(validEmail(email),'Es obligatorio indicar un email válido para el envío de la activación.');
   requireField(['admin','default'].includes(role),'Rol no válido.');
   if(H('SELECT id FROM members WHERE dni=?').get(dni)) throw makeError('Este socio ya está incluido.',409);
   if(H('SELECT id FROM members WHERE email=? COLLATE NOCASE').get(email))throw makeError('El correo ya está asociado a otro socio.',409);
   const code=token(18);
   // Send first: a failed provider call must never create a member who cannot activate.
   await sendActivationMail({email,name,code});
   H('INSERT INTO members(dni,name,email,role,activation_hash,created_at) VALUES(?,?,?,?,?,?)').run(dni,name,email,role,sha(code),now());
   return json(res,{ok:true,emailSent:true,email},201);
 }
 const memberMatch=p.match(/^\/api\/admin\/members\/(\d+)$/);
 if(memberMatch&&method==='PATCH'){
   const actor=admin(req),id=getInt(memberMatch[1]),b=await readJson(req);
   const target=H('SELECT * FROM members WHERE id=?').get(id);
   if(!target)throw makeError('El socio no existe.',404);
   const name=limitText(b.name,100),email=String(b.email||'').trim().toLowerCase(),role=limitText(b.role,20);
   requireField(name.length>=2 && validEmail(email) && ['admin','default'].includes(role),'Revisa el nombre, el email y los permisos.');
   if(actor.id===id&&role!=='admin')throw makeError('No puedes retirar tus propios permisos de administrador.',409);
   if(role!=='admin'&&target.role==='admin'&&H("SELECT count(*) n FROM members WHERE role='admin'").get().n<=1)throw makeError('Debe quedar al menos un administrador.',409);
   if(H('SELECT id FROM members WHERE email=? COLLATE NOCASE AND id<>?').get(email,id))throw makeError('El correo ya está asociado a otro socio.',409);
   if(email!==String(target.email||'').toLowerCase() && !target.password_hash){
     const code=token(18);
     await sendActivationMail({email,name,code});
     H('UPDATE members SET name=?,email=?,role=?,activation_hash=? WHERE id=?').run(name,email,role,sha(code),id);
     return json(res,{ok:true,emailSent:true});
   }
   H('UPDATE members SET name=?,email=?,role=? WHERE id=?').run(name,email,role,id);
   return json(res,{ok:true});
 }
 if(memberMatch&&method==='DELETE'){
   const actor=admin(req),id=getInt(memberMatch[1]),b=await readJson(req);
   const target=H('SELECT * FROM members WHERE id=?').get(id);
   if(!target)throw makeError('El socio no existe.',404);
   if(actor.id===id)throw makeError('No puedes eliminar tu propia cuenta.',409);
   if(target.role==='admin'&&H("SELECT count(*) n FROM members WHERE role='admin'").get().n<=1)throw makeError('No puedes eliminar el último administrador.',409);
   if(b.confirmDni!==target.dni)throw makeError('Debes confirmar el DNI del socio para eliminarlo.',400);
   // Preserve races already published, detaching their author; remove personal progress.
   const media=H('SELECT photo_path,track_path FROM completions WHERE member_id=?').all(id);
   const avatarToDelete=target.avatar_file;
   db.exec('BEGIN IMMEDIATE');
   try{
    H('UPDATE races SET proposed_by=NULL WHERE proposed_by=?').run(id);
    H('DELETE FROM peak_routes WHERE proposed_by=?').run(id);
    H('DELETE FROM completions WHERE member_id=?').run(id);
    H('DELETE FROM race_attendees WHERE member_id=?').run(id);
    H('DELETE FROM members WHERE id=?').run(id);
    db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e;}
   for(const f of media){deleteMedia(f.photo_path);deleteMedia(f.track_path);}
   deleteMedia(avatarToDelete);
   console.info(`Administrador ${actor.id} eliminó socio ${id}.`);
   return json(res,{ok:true});
 }
 const reissueMatch=p.match(/^\/api\/admin\/members\/(\d+)\/activation-code$/);
 if(reissueMatch&&method==='POST'){
   const actor=admin(req),targetId=getInt(reissueMatch[1]);
   const target=H('SELECT id,name,dni,email,password_hash,activation_hash FROM members WHERE id=?').get(targetId);
   if(!target)throw makeError('El socio no existe.',404);
   if(target.password_hash)throw makeError('La cuenta ya está activada. No se puede regenerar el código.',409);
   if(!validEmail(target.email))throw makeError('Este socio no tiene email. Añade uno con la acción Editar antes de reenviar el código.',409);
   const code=token(18);
   await sendActivationMail({email:target.email,name:target.name,code});
   const updated=H('UPDATE members SET activation_hash=? WHERE id=? AND password_hash IS NULL AND activation_hash IS ?').run(sha(code),targetId,target.activation_hash);
   if(!updated.changes)throw makeError('La cuenta ha cambiado durante el envío. Revisa su estado.',409);
   console.info(`Administrador ${actor.id} reenvió activación al socio ${targetId}.`);
   return json(res,{ok:true,emailSent:true,email:target.email});
 }
 if(p==='/api/admin/members/import'&&method==='POST'){
   admin(req);const b=await readJson(req),source=String(b.csv||'');
   requireField(source.length>0&&source.length<100000,'Pega un CSV de hasta 100 KB.');
   const rows=source.replace(/^\uFEFF/,'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
   requireField(rows.length<=300,'Máximo 300 socios por importación.');
   const added=[], errors=[];
   for(let i=0;i<rows.length;i++){
     const cells=rows[i].split(';').map(x=>x.trim().replace(/^"|"$/g,''));
     if(i===0&&/^(dni|nif)$/i.test(cells[0])) continue;
     const [d,n,r='default',e='']=cells, dni=normDni(d),name=limitText(n,100),role=limitText(r||'default',20),email=String(e).trim().toLowerCase();
     if(!validDni(dni)||name.length<2||!['admin','default'].includes(role)||!validEmail(email)){errors.push(`Línea ${i+1}: DNI, nombre, rol o email no válidos`);continue;}
     if(H('SELECT id FROM members WHERE dni=? OR email=? COLLATE NOCASE').get(dni,email)){errors.push(`Línea ${i+1}: DNI o correo ya registrado`);continue;}
     const code=token(18);
     try{await sendActivationMail({email,name,code});
       H('INSERT INTO members(dni,name,email,role,activation_hash,created_at) VALUES(?,?,?,?,?,?)').run(dni,name,email,role,sha(code),now());
       added.push({dni,name,role,email,emailSent:true});
     }catch(err){errors.push(`Línea ${i+1}: ${err.message}`);}
   }
   return json(res,{added,errors});
 }
 if(p==='/api/admin/races/import-conflicts'&&method==='GET'){
   admin(req);
   // Listado completo de coincidencias que necesitan una decisión.
   // Se filtran también los registros históricos exactos de revisiones anteriores.
   const records=H(`SELECT c.id,c.provider,c.source_url,c.external_title,c.external_date,
      c.external_location,c.external_province,c.reason,c.last_seen_at,c.existing_race_id,
      r.title AS existing_title,r.date AS existing_date,r.location AS existing_location,
      r.province AS existing_province,r.status AS existing_status,
      (SELECT COUNT(*) FROM race_attendees a WHERE a.race_id=r.id) AS attendees
      FROM race_import_conflicts c LEFT JOIN races r ON r.id=c.existing_race_id
      ORDER BY c.last_seen_at DESC,c.id DESC`).all();
   const conflicts=records.filter(c=>c.external_date>=todayInSpain() && (!c.existing_title || classifyImportedRace(
     {title:c.existing_title,date:c.existing_date,location:c.existing_location,province:c.existing_province},
     {title:c.external_title,date:c.external_date,location:c.external_location,province:c.external_province}
   )?.kind!=='existing'));
   return json(res,{conflicts,legacy:[],count:conflicts.length,alreadyExisting:records.length-conflicts.length});
 }
 if(p==='/api/admin/races/conflicts'&&method==='GET'){
   admin(req);
   const races=H("SELECT id,title,date,location,province,status,source,source_url,import_provider,(SELECT COUNT(*) FROM race_attendees a WHERE a.race_id=r.id) AS attendees FROM races r WHERE status IN ('approved','pending') ORDER BY date,id").all();
   const conflicts=findRaceConflicts(races).map(({a,b,dayDifference,reason})=>({
    first:a,second:b,dayDifference,reason
   }));
   return json(res,{conflicts,count:conflicts.length,checked:races.length});
 }
 if(p==='/api/admin/races/sync'&&method==='GET'){
   admin(req);return json(res,{running:syncRunning,automatic:process.env.TRM_SOCIALTRAIL_AUTO_SYNC!=='0',last:latestRaceSync()});
 }
 if(p==='/api/admin/races/sync'&&method==='POST'){
   admin(req);const result=startSocialTrailSync();return json(res,result,202);
 }
 if(p==='/api/admin/races/import'&&method==='POST'){
   admin(req);const b=await readJson(req),source=String(b.csv||'');
   requireField(source.length>0&&source.length<100000,'Pega un CSV de carreras de hasta 100 KB.');
   const rows=source.replace(/^\uFEFF/,'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
   requireField(rows.length<=300,'Máximo 300 carreras por importación.');
   const added=[],errors=[];
   const cities=await loadMunicipalities(DATA);
   for(let i=0;i<rows.length;i++){
     try{
       const cells=rows[i].split(';').map(x=>x.trim().replace(/^"|"$/g,''));
       if(i===0&&/^(titulo|título|nombre)$/i.test(cells[0]))continue;
       // Formato actual: titulo;fecha;provincia_ine;localidad;distancia_km;desnivel_m;fuente;url
       // Compatibilidad: en CSV antiguos sin provincia, se deduce solo si el municipio es inequívoco.
       let t,d,province,l,kmRaw,elevRaw,sourceRaw,urlRaw;
       if(cells.length>=8){[t,d,province,l,kmRaw,elevRaw,sourceRaw,urlRaw]=cells;}
       else{
         [t,d,l,kmRaw,elevRaw,sourceRaw='otro',urlRaw='']=cells;
         const matches=cities.filter(c=>c.name===l);
         province=matches.length===1?matches[0].province:'';
       }
       const title=limitText(t,120),date=limitText(d,10),location=limitText(l,120),from=limitText(sourceRaw||'otro',20).toLowerCase(),link=limitText(urlRaw,500);
       requireField(title.length>=4&&validDate(date),'Nombre o fecha inválidos.');
       requireField(cities.some(c=>c.province===province&&c.name===location),'Provincia o localidad no reconocidas; utiliza el código INE de provincia y la denominación oficial.');
       requireField(['socialtrail','dorsalchip','otro'].includes(from)&&(!link||validUrl(link)),'Fuente o enlace no válidos.');
       const {km,elev}=validRaceNumbers({distance_km:String(kmRaw??'').replace(',','.'),elevation_m:elevRaw});
       requireField(!H('SELECT id FROM races WHERE title=? AND date=?').get(title,date),'Carrera duplicada.');
       const r=H("INSERT INTO races(title,date,province,location,distance_km,elevation_m,source,source_url,description,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,'approved',?)")
        .run(title,date,province,location,km,elev,from,link,'Importada desde CSV por administración',now());
       replaceDistances(Number(r.lastInsertRowid),[{distance_km:km,elevation_m:elev}]);
       added.push({id:Number(r.lastInsertRowid),title,date});
     }catch(err){errors.push(`Línea ${i+1}: ${err.message}`);}
   }
   return json(res,{added,errors});
 }
 if(p==='/api/admin/pending'&&method==='GET'){
   admin(req);
   const races=H("SELECT r.*,COALESCE(m.name,'Socio eliminado') proposer FROM races r LEFT JOIN members m ON m.id=r.proposed_by WHERE r.status='pending' ORDER BY r.id DESC").all();
   for(const race of races)race.distances=raceDistances(race.id);
   const routes=H("SELECT r.*,p.name peak_name,m.name proposer FROM peak_routes r JOIN peaks p ON p.id=r.peak_id JOIN members m ON m.id=r.proposed_by WHERE r.status='pending' ORDER BY r.id DESC").all();
   const completions=H("SELECT c.id,c.peak_id,p.name peak_name,c.member_id,m.name proposer,c.completed_on,c.photo_path,c.photo_url,c.track_path,c.track_url,c.social_url,c.notes,c.created_at FROM completions c JOIN members m ON m.id=c.member_id JOIN peaks p ON p.id=c.peak_id WHERE c.status='pending' ORDER BY c.id DESC").all();
   const corrections=H("SELECT c.id,c.race_id,c.member_id,c.proposal_json,c.reason,c.base_hash,c.submitted_at,r.title,r.date,r.location,r.province, m.name proposer FROM race_corrections c JOIN races r ON r.id=c.race_id JOIN members m ON m.id=c.member_id WHERE c.status='pending' ORDER BY c.id DESC").all();
   for(const c of corrections){c.proposal=JSON.parse(c.proposal_json);delete c.proposal_json;c.existing=raceSnapshot(H('SELECT * FROM races WHERE id=?').get(c.race_id));c.stale=snapshotHash(c.existing)!==c.base_hash;delete c.base_hash;}
   return json(res,{races,routes,completions,corrections});
 }
 // Revisión y aplicación atómica de correcciones planteadas por socios.
 match=p.match(/^\/api\/admin\/race-corrections\/(\d+)\/review$/);
 if(match&&method==='POST'){
   const actor=admin(req),id=getInt(match[1]),body=await readJson(req),action=limitText(body.action,20),note=limitText(body.note,500);
   requireField(['approved','rejected'].includes(action),'Decisión incorrecta.');
   const correction=H("SELECT * FROM race_corrections WHERE id=? AND status='pending'").get(id);
   if(!correction)throw makeError('La corrección ya ha sido revisada o no existe.',404);
   const race=H('SELECT * FROM races WHERE id=?').get(correction.race_id);
   if(!race)throw makeError('La carrera ya no existe.',404);
   if(action==='approved'){
    requireField(race.status==='approved','La carrera ya no está publicada. Revisa su situación.');
    if(snapshotHash(raceSnapshot(race))!==correction.base_hash)throw makeError('La carrera ha cambiado desde que se envió esta corrección. Revísala antes de aprobar.',409);
    const proposal=await validateCorrection(JSON.parse(correction.proposal_json),race);
    db.exec('BEGIN IMMEDIATE');
    try{
     replaceDistances(race.id,proposal.distances);
     const first=proposal.distances[0];
     H('UPDATE races SET title=?,date=?,province=?,location=?,distance_km=?,elevation_m=?,source=?,source_url=?,description=? WHERE id=?')
      .run(proposal.title,proposal.date,proposal.province,proposal.location,first.distance_km,first.elevation_m,proposal.source,proposal.source_url,proposal.description,race.id);
     H("UPDATE race_corrections SET status='approved',reviewed_at=?,reviewed_by=?,review_note=? WHERE id=?").run(now(),actor.id,note,id);
     // Las demás propuestas sobre una ficha ahora desactualizada no se aceptan automáticamente.
     db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
    for(const a of H('SELECT member_id FROM race_attendees WHERE race_id=?').all(race.id)) notify(a.member_id,'carrera',`Se han corregido los datos de «${proposal.title}». Comprueba fecha y modalidad.`,'#carreras');
   }else H("UPDATE race_corrections SET status='rejected',reviewed_at=?,reviewed_by=?,review_note=? WHERE id=?").run(now(),actor.id,note,id);
   notify(correction.member_id,'revision',action==='approved'?`Se ha aprobado tu corrección de «${race.title}».`:`No se ha aprobado tu corrección de «${race.title}».${note?' Motivo: '+note:''}`,'#carreras');
   return json(res,{ok:true,status:action});
 }
 // Gestión de todas las carreras: pendientes, aprobadas y rechazadas.
 match=p.match(/^\/api\/admin\/races\/(\d+)$/);
 if(match&&method==='PUT'){
   admin(req);const id=getInt(match[1]), b=await readJson(req);
   const existing=H('SELECT * FROM races WHERE id=?').get(id);
   if(!existing)throw makeError('Carrera no encontrada.',404);
   const title=limitText(b.title,120),date=limitText(b.date,10),location=limitText(b.location,120),province=limitText(b.province,2),urlText=limitText(b.source_url,500);
   requireField(title.length>=4&&validDate(date),'Indica nombre y fecha válidos.');
   requireField(validUrl(urlText),'El enlace de la carrera es obligatorio y debe ser una URL http(s) válida.');
   const source=sourceFromUrl(urlText);
   const distances=parseDistances(b);
   // Compatibilidad con clientes anteriores que editaban una única distancia.
   if(!Array.isArray(b.distances)){
     const previous=raceDistances(id);
     if(previous.length===1)distances[0].id=previous[0].id;
   }
   const {distance_km:km,elevation_m:elev}=distances[0];
   requireField((await validatePlace(DATA,province,location)),'Selecciona una provincia y una localidad válida de su lista.');
   db.exec('BEGIN');
   try{
    replaceDistances(id,distances);
    H('UPDATE races SET title=?,date=?,province=?,location=?,distance_km=?,elevation_m=?,source=?,source_url=?,description=? WHERE id=?')
     .run(title,date,province,location,km,elev,source,urlText,limitText(b.description,1000),id);
    db.exec('COMMIT');
   }catch(err){db.exec('ROLLBACK');throw err;}
   if(existing.proposed_by && existing.status==='pending')notify(existing.proposed_by,'revision',`Administración ha actualizado los datos de tu propuesta «${title}».`,'#carreras');
   if(existing.status==='approved'){
     for(const a of H('SELECT member_id FROM race_attendees WHERE race_id=?').all(id))notify(a.member_id,'carrera',`Se han actualizado los datos de «${title}». Consulta la fecha y localidad de la prueba.`,'#carreras');
   }
   return json(res,{ok:true,id,status:existing.status});
 }
 if(match&&method==='DELETE'){
   admin(req);const id=getInt(match[1]);
   const existing=H('SELECT * FROM races WHERE id=?').get(id);
   if(!existing)throw makeError('Carrera no encontrada.',404);
   // Mantener un aviso legible aunque desaparezca la prueba del calendario.
   const attendeeIds=H('SELECT member_id FROM race_attendees WHERE race_id=?').all(id);
   db.exec('BEGIN');
   try{
     H('DELETE FROM races WHERE id=?').run(id);
     for(const a of attendeeIds)notify(a.member_id,'carrera',`Administración ha eliminado «${existing.title}» del calendario. La inscripción ha sido cancelada.`,'#carreras');
     if(existing.proposed_by)notify(existing.proposed_by,'revision',`Administración ha eliminado la carrera «${existing.title}».`,'#carreras');
     db.exec('COMMIT');
   }catch(error){db.exec('ROLLBACK');throw error;}
   return json(res,{ok:true,id,deleted:true,attendeesCancelled:attendeeIds.length});
 }
 match=p.match(/^\/api\/admin\/(races|routes|completions)\/(\d+)\/review$/);
 if(match&&method==='POST'){
   admin(req);const kind=match[1],id=getInt(match[2]),b=await readJson(req),action=limitText(b.action,20),note=limitText(b.note,500);
   requireField(['approved','rejected'].includes(action),'Decisión incorrecta.');
   if(kind==='races'){
     const r=H("SELECT * FROM races WHERE id=? AND status='pending'").get(id);
     if(!r) throw makeError('Propuesta ya revisada o inexistente.',404);
     H('UPDATE races SET status=? WHERE id=?').run(action,id);
     notify(r.proposed_by,'revision',`Tu carrera «${r.title}» ha sido ${action==='approved'?'aprobada':'rechazada'}.`,'#carreras');
   }else if(kind==='routes'){
     const r=H("SELECT * FROM peak_routes WHERE id=? AND status='pending'").get(id);
     if(!r) throw makeError('Ruta ya revisada o inexistente.',404);
     H('UPDATE peak_routes SET status=? WHERE id=?').run(action,id);
     notify(r.proposed_by,'revision',`Tu ruta «${r.title}» ha sido ${action==='approved'?'aprobada':'rechazada'}.`,'#cimas');
   }else{
     const c=H("SELECT c.*,p.name peak_name FROM completions c JOIN peaks p ON p.id=c.peak_id WHERE c.id=? AND c.status='pending'").get(id);
     if(!c) throw makeError('Cima ya revisada o inexistente.',404);
     H('UPDATE completions SET status=?,review_note=?,reviewed_at=? WHERE id=?').run(action,note||null,now(),id);
     notify(c.member_id,'revision',`Tu cima «${c.peak_name}» ha sido ${action==='approved'?'validada':'rechazada'}${note?`. Nota: ${note}`:''}.`,'#cimas');
   }
   return json(res,{ok:true});
 }
 if(p==='/api/admin/config'&&method==='PUT'){
   admin(req);const b=await readJson(req),deadline=limitText(b.deadline,10);
   requireField(validDate(deadline)&&deadline>='2027-11-01'&&deadline<='2027-11-30','El cierre debe ser en noviembre de 2027, según el dossier.');
   H("UPDATE settings SET value=? WHERE key='deadline'").run(deadline);
   H("UPDATE settings SET value='1' WHERE key='deadline_confirmed'").run();
   return json(res,{ok:true});
 }
 throw makeError('Ruta no encontrada.',404);
}

const server=http.createServer(async(req,res)=>{
 try{
   headers(res);
   authOrigin(req);
   const url=new URL(req.url||'/', 'http://localhost');
   if(url.pathname.startsWith('/api/')) return await api(req,res,url);
   if(req.method!=='GET'&&req.method!=='HEAD') throw makeError('Método no permitido.',405);
   const raw=url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname);
   const filepath=path.resolve(PUBLIC,'.'+raw);
   if(!filepath.startsWith(PUBLIC+path.sep)||!fs.existsSync(filepath)||!fs.statSync(filepath).isFile()) throw makeError('Página no encontrada.',404);
   const type=mime.get(path.extname(filepath).toLowerCase());
   if(!type) throw makeError('Archivo no permitido.',404);
   res.writeHead(200,{'Content-Type':type,'Cache-Control':['.html','.js','.css'].includes(path.extname(filepath).toLowerCase())?'no-store':'public, max-age=3600'});
   if(req.method==='HEAD')return res.end();
   return fs.createReadStream(filepath).pipe(res);
 }catch(e){
   if(res.headersSent){res.end();return;}
   const status=e.status||500;
   if(status>=500) console.error(e);
   json(res,{error:status>=500?'Error interno del servidor.':e.message},status);
 }
});
const port=Number(process.env.PORT||3000), host=process.env.HOST||'127.0.0.1';
server.listen(port,host,()=>console.log(`TRM listo en http://${host}:${server.address().port}`));

// Sincronización automática diaria en el servidor (opcionalmente desactivable con
// TRM_SOCIALTRAIL_AUTO_SYNC=0). Solo se ejecuta mientras el proceso Node está activo.
if(process.env.TRM_SOCIALTRAIL_AUTO_SYNC!=='0'){
 const run=()=>{if(!syncRunning)startSocialTrailSync();};
 setTimeout(()=>{run();const interval=setInterval(run,24*60*60*1000);interval.unref();},90*1000).unref();
}
