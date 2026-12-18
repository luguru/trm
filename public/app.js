import { passwordChecks, passwordError } from './password-policy.js';
const $ = (selector, root=document) => root.querySelector(selector);
const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
const esc = value => String(value??'').replace(/[&<>"']/g, ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const safeHref = url => {try {const u=new URL(String(url));return ['http:','https:'].includes(u.protocol)?esc(u.href):'#';}catch{return '#';}};
const fmtNum = n => new Intl.NumberFormat('es-ES').format(n);
const dateObj = date => new Date(`${date}T12:00:00`);
const fmtDate = date => new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'long',year:'numeric'}).format(dateObj(date));
const monthName = date => new Intl.DateTimeFormat('es-ES',{month:'long',year:'numeric'}).format(date);
const initials = name => String(name).trim().split(/\s+/).slice(0,2).map(s=>s[0]||'').join('').toUpperCase();
const state = {user:null, dashboard:null,races:[],peaks:[],month:new Date(2027,0,1),raceView:'calendar',raceQuery:'',config:null,unread:0,lastNotificationId:null,members:[],raceMonthInitialized:false,provinces:[]};
let toastTimer;
let memberRequestSerial=0;
function toast(message){const el=$('#toast');el.textContent=message;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,5500);}
async function request(path,{method='GET',body}={}){
 const res=await fetch(path,{method,headers:body!==undefined?{'Content-Type':'application/json'}:{},credentials:'same-origin',body:body!==undefined?JSON.stringify(body):undefined});
 let data;try{data=await res.json();}catch{data={error:'No se pudo interpretar la respuesta del servidor.'};}
 if(!res.ok){if(res.status===401&&state.user){state.user=null;showGate();toast('Tu sesión ha caducado.');}throw Error(data.error||`Error ${res.status}`);}
 return data;
}
function setAuthFeedback(message=''){const el=$('#auth-feedback');el.textContent=message;el.hidden=!message;}
function showGate(){
 $('#gate').hidden=false;$('#app-shell').hidden=true;
 setAuthFeedback();
}
function showApp(user){
 state.user=user;$('#gate').hidden=true;$('#app-shell').hidden=false;
 $('#welcome-name').textContent=user.name.split(' ')[0];
 $('#topbar-greeting').textContent=`¡Qué bien verte, ${user.name.split(' ')[0]}!`;
 $('#sidebar-name').textContent=user.name;
 $('#sidebar-role').textContent=user.role==='admin'?'Administrador':'Socio';
 $('#sidebar-avatar').textContent=initials(user.name);
 $('#admin-nav').hidden=user.role!=='admin';
 $('#today-label').textContent=new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date());
 navigate();refreshBadge();
}
function setGateMode(mode){
 const login=mode==='login';
 $('#login-form').hidden=!login;$('#activate-area').hidden=login;
 $('#gate-tab-login').classList.toggle('active',login);$('#gate-tab-activate').classList.toggle('active',!login);
 $('#gate-tab-login').setAttribute('aria-pressed',String(login));$('#gate-tab-activate').setAttribute('aria-pressed',String(!login));
 setAuthFeedback();
 (login?$('#login-dni'):$('#check-dni')).focus();
}
$('#gate-tab-login').addEventListener('click',()=>setGateMode('login'));
$('#gate-tab-activate').addEventListener('click',()=>setGateMode('activate'));
$('#login-form').addEventListener('submit',async e=>{
 e.preventDefault();const f=new FormData(e.currentTarget);
 try{const r=await request('/api/auth/login',{method:'POST',body:{dni:f.get('dni'),password:f.get('password')}});$('#login-form').reset();showApp(r.user);}
 catch(err){setAuthFeedback(err.message);}
});
$('#check-form').addEventListener('submit',async e=>{
 e.preventDefault();const dni=$('#check-dni').value;
 try{
   const r=await request('/api/auth/check',{method:'POST',body:{dni}});
   $('#member-not-found').hidden=r.exists;
   if(!r.exists){setAuthFeedback('Contacta con administración para dar de alta tu DNI.');return;}
   if(r.activated){setAuthFeedback('Este DNI ya está activado. Inicia sesión con tu contraseña.');return;}
   $('#activate-form').dataset.dni=dni;$('#activation-found').textContent='¡DNI localizado! Introduce el código privado de activación que has recibido por correo electrónico y crea una contraseña.';
   $('#check-form').hidden=true;$('#activate-form').hidden=false;updatePasswordUI();setAuthFeedback();$('#activation-code').focus();
 }catch(err){setAuthFeedback(err.message);}
});
$('#activation-back').addEventListener('click',()=>{$('#activate-form').hidden=true;$('#check-form').hidden=false;setAuthFeedback();$('#check-dni').focus();});
function updatePasswordUI(){
 const input=$('#activation-password'), confirm=$('#activation-confirm-password');
 const checks=passwordChecks(input.value,$('#activate-form').dataset.dni||'');
 checks.forEach(({id,passed})=>{const el=$(`[data-password-rule="${id}"]`);el.classList.toggle('is-valid',passed);el.classList.toggle('is-invalid',Boolean(input.value)&&!passed);});
 const match=Boolean(confirm.value)&&confirm.value===input.value;
 const result=$('#password-confirm-status');result.textContent=!confirm.value?'Repite exactamente la contraseña anterior.':match?'Las contraseñas coinciden.':'Las contraseñas no coinciden.';
 result.classList.toggle('is-invalid',Boolean(confirm.value)&&!match);result.classList.toggle('is-valid',match);
 input.setAttribute('aria-invalid',String(Boolean(input.value)&&checks.some(c=>!c.passed)));
 confirm.setAttribute('aria-invalid',String(Boolean(confirm.value)&&!match));
}
$('#activation-password').addEventListener('input',updatePasswordUI);
$('#activation-confirm-password').addEventListener('input',updatePasswordUI);
$('#activate-form').addEventListener('submit',async e=>{
 e.preventDefault();
 // currentTarget deja de estar disponible tras el primer await.
 const form=e.currentTarget,button=$('button[type="submit"]',form),f=new FormData(form);
 const payload={dni:form.dataset.dni,code:f.get('code'),password:f.get('password')};
 const invalid=passwordError(payload.password,payload.dni);
 if(invalid){setAuthFeedback(`La contraseña no cumple los requisitos: ${invalid}.`);$('#activation-password').focus();return;}
 if(payload.password!==f.get('confirmPassword')){setAuthFeedback('Las contraseñas no coinciden.');$('#activation-confirm-password').focus();return;}
 setAuthFeedback();button.disabled=true;
 try{
   const r=await request('/api/auth/activate',{method:'POST',body:payload});
   form.reset();updatePasswordUI();showApp(r.user);toast('¡Cuenta activada! Bienvenido al club.');
 }catch(err){setAuthFeedback(err.message);}
 finally{button.disabled=false;}
});
$('#logout').addEventListener('click',async()=>{try{await request('/api/auth/logout',{method:'POST'});}catch{}state.user=null;state.lastNotificationId=null;location.hash='#inicio';showGate();});

const views=['inicio','perfil','carreras','cimas','administracion'];
async function navigate(){
 if(!state.user)return;
 let page=location.hash.replace('#','').split('/')[0]||'inicio';
 if(!views.includes(page)||(page==='administracion'&&state.user.role!=='admin'))page='inicio';
 for(const v of views)$('#view-'+v).hidden=v!==page;
 for(const a of $$('[data-page]')){if(a.dataset.page===page)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
 try{
   if(page==='inicio')await loadDashboard();
   if(page==='perfil')await loadMyProfile();
   if(page==='carreras')await loadRaces();
   if(page==='cimas')await loadPeaks();
   if(page==='administracion')await loadAdmin();
   const heading=$('h1', $('#view-'+page));
   if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
 }catch(err){toast(err.message);}
}
window.addEventListener('hashchange',()=>{navigate();window.scrollTo({top:0,behavior:'auto'});});
document.addEventListener('click',e=>{
 const goto=e.target.closest('[data-goto]');if(goto){location.hash='#'+goto.dataset.goto;return;}
 const close=e.target.closest('[data-close-dialog]');if(close){close.closest('dialog').close();return;}
});

function rankFor(n){if(n>=12)return '¡Leyenda Espetera!';if(n>=9)return 'Biznaga';if(n>=6)return 'Espeto';if(n>=3)return 'Boquerón';return 'Sin rango todavía';}
function nextRank(n){if(n>=12)return 'Pasaporte completado';if(n>=9)return 'Leyenda Espetera (12)';if(n>=6)return 'Biznaga (9)';if(n>=3)return 'Espeto (6)';return 'Boquerón (3)';}
function dateTile(date){const d=dateObj(date);return `<div class="date-tile"><strong>${d.getDate()}</strong><span>${esc(new Intl.DateTimeFormat('es-ES',{month:'short'}).format(d))}</span></div>`;}
async function loadDashboard(){
 const d=await request('/api/dashboard');state.dashboard=d;
 const cards=[['△','Cimas validadas',`${d.approved} / 12`],['◷','Cimas en revisión',d.pending],['◫','Carreras disponibles',d.races],['↗','Carreras a las que voy',d.joined]];
 const statMarkup=([icon,name,value])=>`<div class="stat-card"><span class="stat-icon" aria-hidden="true">${icon}</span><strong>${esc(value)}</strong><span>${esc(name)}</span></div>`;
 $('#dashboard-race-stats').innerHTML=cards.slice(2).map(statMarkup).join('');
 $('#dashboard-peak-stats').innerHTML=cards.slice(0,2).map(statMarkup).join('');
 $('#upcoming-races').innerHTML=d.upcoming.length?d.upcoming.map(r=>`<div class="upcoming-race">${dateTile(r.date)}<div class="upcoming-info"><strong>${esc(r.title)}</strong><span>${esc(r.location)} · ${r.attendees} socio${r.attendees===1?'':'s'} ${r.attending?'· Tú vas':''}</span></div><button class="link-arrow" type="button" data-goto="carreras">Ver ↗</button></div>`).join(''):'<div class="empty-state"><strong>Pronto habrá carreras por aquí.</strong><p>En cuanto administración publique pruebas aparecerán en tu calendario.</p></div>';
 const signedUp=d.myUpcoming||[];
 $('#my-upcoming-races').innerHTML=signedUp.length?signedUp.map(r=>{
  const modality=r.distance_km!=null?`${fmtNum(r.distance_km)} km · ${fmtNum(r.elevation_m)} m+`:'Modalidad por confirmar';
  const car=r.offer_car?' · Ofreces coche':'';
  return `<div class="upcoming-race">${dateTile(r.date)}<div class="upcoming-info"><strong>${esc(r.title)}</strong><span>${esc(r.location)} · ${esc(modality)}${esc(car)}</span><span>${r.attendees} socio${r.attendees===1?'':'s'} inscrito${r.attendees===1?'':'s'}</span></div><button class="link-arrow" type="button" data-my-race="${Number(r.id)}" aria-label="Ver mi inscripción en ${esc(r.title)}">Ver ↗</button></div>`;
 }).join(''):'<div class="empty-state"><strong>Todavía no te has apuntado a ninguna carrera próxima.</strong><p>Explora el calendario y apúntate a la distancia que prefieras.</p><button class="link-arrow" type="button" data-goto="carreras">Explorar carreras ↗</button></div>';
 $('#passport-progress-label').textContent=`${d.approved} de 12 cimas`;
 $('#passport-rank').textContent=d.approved===0?`Próximo rango: ${nextRank(d.approved)}`:`${rankFor(d.approved)} · Próximo: ${nextRank(d.approved)}`;
 $('#progress-fill').style.width=`${Math.round(d.approved/12*100)}%`;
 $('#progress-bar').setAttribute('aria-valuenow',String(d.approved));
 $('#passport-progress-description').textContent=d.pending?`Tienes ${d.pending} cima${d.pending===1?'':'s'} pendiente${d.pending===1?'':'s'} de validación.`:'Cada sello aprobado suma en tu pasaporte digital.';
}

// Acceso directo desde Mi espacio a la inscripción concreta, sin alterar los eventos guardados.
$('#my-upcoming-races').addEventListener('click',e=>{
 const button=e.target.closest('[data-my-race]');if(!button)return;
 const id=Number(button.dataset.myRace);
 const race=(state.dashboard?.myUpcoming||[]).find(r=>r.id===id);
 if(!race)return;
 state.raceQuery=race.title;
 state.raceView='list';
 $('#race-search').value=race.title;
 location.hash='#carreras';
});

/* Catálogo de provincias y municipios. Las localidades solo se cargan para la provincia elegida. */
async function loadRaceProvinces(){
 if(!state.provinces.length){const d=await request('/api/locations');state.provinces=d.provinces;}
 for(const prefix of ['race','admin-race','correction']){
   const sel=$(`#${prefix}-province`),value=sel.value;
   sel.innerHTML='<option value="">Selecciona una provincia</option>'+state.provinces.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
   if(value && state.provinces.some(p=>p.id===value))sel.value=value;
 }
}
async function selectMunicipality(prefix,province,selected=''){
 const select=$(`#${prefix}-location`),info=$(`#${prefix}-locality-info`);
 const serial=String((Number(select.dataset.serial)||0)+1);select.dataset.serial=serial;
 select.disabled=true;select.innerHTML='<option value="">Cargando localidades…</option>';info.textContent='Cargando localidades de la provincia…';
 if(!province){select.innerHTML='<option value="">Primero elige una provincia</option>';info.textContent='Elige una provincia para cargar sus localidades.';return;}
 try{
   const d=await request(`/api/locations?province=${encodeURIComponent(province)}`);
   if(select.dataset.serial!==serial)return;
   const list=d.municipalities;
   select.innerHTML='<option value="">Selecciona una localidad</option>'+list.map(name=>`<option value="${esc(name)}">${esc(name)}</option>`).join('');
   if(selected && list.includes(selected))select.value=selected;
   select.disabled=false;info.textContent=`${list.length} localidades disponibles.`;
   if(selected && !list.includes(selected))info.textContent='La localidad anterior no coincide con esta provincia. Selecciona la localidad correcta.';
 }catch(err){if(select.dataset.serial!==serial)return;select.innerHTML='<option value="">No se pudieron cargar las localidades</option>';info.textContent=err.message;}
}
for(const prefix of ['race','admin-race','correction']){
 $(`#${prefix}-province`).addEventListener('change',e=>selectMunicipality(prefix,e.target.value));
}
/* Modalidades: una carrera, varias distancias. */
function distanceRow(d={},prefix='race'){
 const div=document.createElement('div');div.className='distance-row';
 if(d.id)div.dataset.distanceId=String(d.id);
 div.innerHTML=`<div><label>Distancia (km) *</label><input name="distance_km" type="number" min="0.1" max="999" step="0.1" required value="${esc(d.distance_km??'')}"></div><div><label>Desnivel + (m) *</label><input name="elevation_m" type="number" min="0" max="9999" step="1" required value="${esc(d.elevation_m??'')}"></div><button type="button" class="btn secondary distance-remove" aria-label="Quitar esta distancia">Quitar</button>`;
 return div;
}
function setDistanceRows(prefix,list){
 const holder=$(`#${prefix}-distance-rows`);holder.replaceChildren(...(list?.length?list:[{}]).map(d=>distanceRow(d,prefix)));
 refreshDistanceRemove(prefix);
}
function refreshDistanceRemove(prefix){
 const rows=[...$(`#${prefix}-distance-rows`).children];
 rows.forEach(row=>row.querySelector('.distance-remove').disabled=rows.length===1);
}
function readDistanceRows(prefix){
 return [...$(`#${prefix}-distance-rows`).children].map(row=>({
  ...(row.dataset.distanceId?{id:Number(row.dataset.distanceId)}:{}),
  distance_km:row.querySelector('[name="distance_km"]').value,
  elevation_m:row.querySelector('[name="elevation_m"]').value
 }));
}
for(const prefix of ['race','admin-race','correction']){
 $(`[data-add-distance="${prefix}"]`).addEventListener('click',()=>{
  const holder=$(`#${prefix}-distance-rows`);if(holder.children.length>=20){toast('Máximo 20 distancias por carrera.');return;}
  holder.append(distanceRow({},prefix));refreshDistanceRemove(prefix);
  holder.lastElementChild.querySelector('input').focus();
 });
 $(`#${prefix}-distance-rows`).addEventListener('click',e=>{
  const button=e.target.closest('.distance-remove');if(!button)return;
  const row=button.closest('.distance-row');row.remove();refreshDistanceRemove(prefix);
 });
}
function modeSummary(r){
 const modes=r.distances?.length?r.distances:[{distance_km:r.distance_km,elevation_m:r.elevation_m}];
 return modes.map(d=>`${fmtNum(d.distance_km)} km · ${fmtNum(d.elevation_m)} m+`).join(' / ');
}
/* CARRERAS */
async function loadRaces(){
 const d=await request('/api/races');state.races=d.races;
 if(!state.raceMonthInitialized){
   const next=state.races.filter(r=>r.status==='approved'&&r.date>=new Date().toISOString().slice(0,10)).sort((a,b)=>a.date.localeCompare(b.date))[0];
   const pick=next||state.races.filter(r=>r.status==='approved').sort((a,b)=>b.date.localeCompare(a.date))[0];
   if(pick)state.month=dateObj(pick.date);
   else state.month=new Date(new Date().getFullYear(),new Date().getMonth(),1);
   state.raceMonthInitialized=true;
 }
 renderRaces();
}
function filteredRaces(){const q=state.raceQuery.trim().toLocaleLowerCase('es');return state.races.filter(r=>!q||[r.title,r.location].some(t=>String(t||'').toLocaleLowerCase('es').includes(q)));}
function raceCard(r){
 const pending=r.status==='pending', rejected=r.status==='rejected';
 const stateLabel=pending?'Pendiente de revisión':rejected?'Rechazada':'';
 return `<article class="race-card${pending?' pending':''}${rejected?' rejected':''}">${dateTile(r.date)}<div>${stateLabel?`<div class="race-source">${esc(stateLabel)}</div>`:''}<h3>${esc(r.title)}</h3><p>${esc(r.location)} · ${esc(modeSummary(r))}</p>${r.status==='approved'?`<p>${r.attendees||0} socio${r.attendees===1?'':'s'} interesado${r.attendees===1?'':'s'}</p>${r.participants?.length?`<div class="participants" aria-label="Socios que van a la carrera">${r.participants.map(u=>participantButton({...u,carpool:Boolean(u.offer_car)})).join('')}</div>`:''}`:''}</div><div class="race-card-actions">${r.source_url?`<a href="${safeHref(r.source_url)}" target="_blank" rel="noopener noreferrer" class="link-arrow">Ficha ↗</a>`:''}${pending?'<span class="race-state is-pending">Pendiente de aprobación</span>':rejected?'<span class="race-state is-rejected">Rechazada por administración</span>':`<button class="btn ${r.attending?'secondary':'primary'}" type="button" data-join="${r.id}" data-attending="${r.attending?'1':'0'}">${r.attending?'Editar inscripción':'＋ Me apunto'}</button>`}${r.status==='approved'&&r.attending?`<button class="btn secondary" type="button" data-leave="${r.id}">− No voy</button>`:''}${state.user?.role==='admin'?`<button class="btn secondary" type="button" data-race-manage-edit="${r.id}" aria-label="Editar ${esc(r.title)}">Editar</button><button class="btn secondary" type="button" data-race-manage-delete="${r.id}" aria-label="Eliminar ${esc(r.title)}">Eliminar</button>`:''}</div></article>`;
}
function renderRaces(){
 $('#race-calendar-wrapper').hidden=state.raceView!=='calendar';$('#race-list-wrapper').hidden=state.raceView!=='list';
 $('#race-calendar-switch').classList.toggle('selected',state.raceView==='calendar');$('#race-list-switch').classList.toggle('selected',state.raceView==='list');
 $('#race-calendar-switch').setAttribute('aria-pressed',String(state.raceView==='calendar'));$('#race-list-switch').setAttribute('aria-pressed',String(state.raceView==='list'));
 const results=filteredRaces();
 const pending=results.filter(r=>r.status==='pending');
 const rejected=results.filter(r=>r.status==='rejected');
 $('#race-pending-info').hidden=!pending.length&&!rejected.length;
 const messages=[];
 if(pending.length)messages.push(`${pending.length} carrera${pending.length===1?'':'s'} pendiente${pending.length===1?'':'s'} de aprobación`);
 if(rejected.length)messages.push(`${rejected.length} carrera${rejected.length===1?'':'s'} rechazada${rejected.length===1?'':'s'}`);
 $('#race-pending-info').textContent=messages.length?`${messages.join(' · ')}. Las propuestas no aprobadas se muestran únicamente en el listado y no aparecen en el calendario.`:'';
 $('#race-list-wrapper').innerHTML=results.length?results.map(raceCard).join(''):'<div class="empty-state"><strong>No hay carreras que mostrar.</strong><p>Prueba otra búsqueda o propón una carrera para el calendario.</p></div>';
 const year=state.month.getFullYear(),month=state.month.getMonth();
 $('#calendar-month').textContent=monthName(state.month);
 const start=(new Date(year,month,1).getDay()+6)%7;
 const days=new Date(year,month+1,0).getDate();
 const nCells=Math.ceil((start+days)/7)*7;
 let cells=['L','M','X','J','V','S','D'].map(d=>`<div class="calendar-weekday" aria-hidden="true">${d}</div>`);
 const today=new Date();
 for(let i=0;i<nCells;i++){
   const d=new Date(year,month,i-start+1),local=d.getMonth()===month,dateStr=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
   const todayFlag=d.toDateString()===today.toDateString();
   const inDay=local?results.filter(r=>r.date===dateStr&&r.status==='approved'):[];
   cells.push(`<div class="calendar-cell${local?'':' outside'}${todayFlag?' today':''}"><div class="calendar-day">${d.getDate()}</div>${inDay.slice(0,3).map(r=>`<button type="button" title="${esc(r.title)}: ver en listado" class="calendar-event${r.attending?' attending':''}" data-race-open="${r.id}">${esc(r.title)}</button>`).join('')}${inDay.length>3?`<button type="button" class="calendar-event" data-day="${dateStr}">+${inDay.length-3} más</button>`:''}</div>`);
 }
 $('#calendar-grid').innerHTML=cells.join('');
}
function switchRaceView(view){state.raceView=view;renderRaces();}
$('#race-calendar-switch').addEventListener('click',()=>switchRaceView('calendar'));
$('#race-list-switch').addEventListener('click',()=>switchRaceView('list'));
$('#race-search').addEventListener('input',e=>{state.raceQuery=e.target.value;renderRaces();});
$('#month-prev').addEventListener('click',()=>{state.month=new Date(state.month.getFullYear(),state.month.getMonth()-1,1);renderRaces();});
$('#month-next').addEventListener('click',()=>{state.month=new Date(state.month.getFullYear(),state.month.getMonth()+1,1);renderRaces();});
$('#month-today').addEventListener('click',()=>{const d=new Date();state.month=new Date(d.getFullYear(),d.getMonth(),1);renderRaces();});
$('#calendar-grid').addEventListener('click',e=>{
 const button=e.target.closest('[data-race-open],[data-day]');if(!button)return;
 if(button.dataset.raceOpen){const r=state.races.find(x=>x.id===Number(button.dataset.raceOpen));if(r){state.raceQuery=r.title;$('#race-search').value=r.title;}}
 else{state.raceQuery='';$('#race-search').value='';}
 switchRaceView('list');
});
$('#race-list-wrapper').addEventListener('click',async e=>{
 const manageEdit=e.target.closest('[data-race-manage-edit]');
 if(manageEdit){const race=state.races.find(r=>r.id===Number(manageEdit.dataset.raceManageEdit));if(race)await openAdminRaceEditor(race);return;}
 const manageDelete=e.target.closest('[data-race-manage-delete]');
 if(manageDelete){const race=state.races.find(r=>r.id===Number(manageDelete.dataset.raceManageDelete));if(race)openAdminRaceDelete(race);return;}
 const leave=e.target.closest('[data-leave]');
 if(leave){
  const race=state.races.find(r=>r.id===Number(leave.dataset.leave));
  if(!race||!confirm(`¿Quieres cancelar tu inscripción en «${race.title}»?`))return;
  leave.disabled=true;
  try{await request(`/api/races/${race.id}/join`,{method:'DELETE'});await loadRaces();toast('Has cancelado tu inscripción.');}
  catch(err){toast(err.message);leave.disabled=false;}
  return;
 }
 const button=e.target.closest('[data-join]');if(!button)return;
 const race=state.races.find(r=>r.id===Number(button.dataset.join));if(!race)return;
 $('#race-join-form').dataset.raceId=String(race.id);
 $('#race-join-title').textContent=race.attending?'Editar mi inscripción':'Apuntarme a la carrera';
 $('#race-join-description').textContent=`${race.title} · ${fmtDate(race.date)} · ${race.location}`;
 $('#race-join-distance').innerHTML=(race.distances||[]).map(d=>`<option value="${d.id}">${esc(fmtNum(d.distance_km))} km · ${esc(fmtNum(d.elevation_m))} m+</option>`).join('');
 $('#race-join-distance').value=race.my_signup?.distance_id||race.distances?.[0]?.id||'';
 $('#race-join-car').checked=Boolean(race.my_signup?.offer_car);
 $('#race-join-feedback').hidden=true;
 $('#race-join-dialog').showModal();
});
$('#open-race-correction').addEventListener('click',async()=>{
 const race=state.races.find(r=>r.id===Number($('#race-join-form').dataset.raceId));
 if(!race)return;
 const feedback=$('#race-correction-feedback');feedback.hidden=true;feedback.textContent='';
 const btn=$('#open-race-correction');btn.disabled=true;
 try{
  await loadRaceProvinces();
  const form=$('#race-correction-form');form.reset();form.dataset.raceId=String(race.id);
  for(const name of ['title','date','source_url','description']) $(`#correction-${name.replace('source_url','url')}`).value=race[name]||'';
  $('#correction-province').value=race.province||'';
  await selectMunicipality('correction',race.province||'',race.location);
  setDistanceRows('correction',race.distances||[]);
  $('#race-join-dialog').close();$('#race-correction-dialog').showModal();
 }catch(err){$('#race-join-feedback').textContent=err.message;$('#race-join-feedback').hidden=false;}
 finally{btn.disabled=false;}
});
$('#race-correction-cancel').addEventListener('click',()=>{$('#race-correction-dialog').close();$('#race-join-dialog').showModal();});
$('#race-correction-form').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget,button=$('button[type="submit"]',form),feedback=$('#race-correction-feedback');
 button.disabled=true;feedback.hidden=true;
 try{
  const body=Object.fromEntries(new FormData(form));body.distances=readDistanceRows('correction');
  await request(`/api/races/${form.dataset.raceId}/corrections`,{method:'POST',body});
  $('#race-correction-dialog').close();toast('Corrección enviada. Administración revisará los cambios antes de publicarlos.');
 }catch(err){feedback.textContent=err.message;feedback.hidden=false;}
 finally{button.disabled=false;}
});
$('#race-join-form').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget,button=$('button[type="submit"]',form),feedback=$('#race-join-feedback');
 button.disabled=true;feedback.hidden=true;
 try{
  await request(`/api/races/${form.dataset.raceId}/join`,{method:'POST',body:{distance_id:Number($('#race-join-distance').value),offer_car:$('#race-join-car').checked}});
  $('#race-join-dialog').close();toast('Tu inscripción y preferencia de transporte se han guardado.');
  try{await loadRaces();}catch(err){toast(`Inscripción guardada, pero no se pudo actualizar el listado: ${err.message}`);}
 }catch(err){feedback.textContent=err.message;feedback.hidden=false;}
 finally{button.disabled=false;}
});
$('#open-race-form').addEventListener('click',async()=>{
 $('#race-form-feedback').hidden=true;
 try{await loadRaceProvinces();$('#race-form').reset();setDistanceRows('race',[{}]);await selectMunicipality('race','');$('#race-dialog').showModal();}
 catch(err){toast(`No se puede cargar el formulario de carrera: ${err.message}`);}
});
$('#race-form').addEventListener('submit',async e=>{
 e.preventDefault();
 // Conservamos la referencia: currentTarget deja de existir después del primer await.
 const form=e.currentTarget;
 const f=Object.fromEntries(new FormData(form));f.distances=readDistanceRows('race');
 const submit=$('button[type="submit"]',form),feedback=$('#race-form-feedback');
 submit.disabled=true;feedback.hidden=true;feedback.textContent='';
 let result;
 try{
   result=await request('/api/races',{method:'POST',body:f});
 }catch(err){
   feedback.textContent=err.message;feedback.hidden=false;feedback.scrollIntoView({block:'nearest'});
   submit.disabled=false;
   return;
 }
 // Si el servidor confirmó el alta, no se debe indicar error aunque falle la recarga.
 form.reset();$('#race-dialog').close();submit.disabled=false;
 state.raceQuery='';$('#race-search').value='';
 if(result.status!=='approved')state.raceView='list';
 state.month=dateObj(f.date);
 toast(result.status==='approved'?'Carrera guardada y publicada. Calendario situado en la fecha de la prueba.':'Carrera propuesta correctamente. Está pendiente de aprobación y puedes verla en el listado.');
 try{
   await loadRaces();
   renderRaces();
 }catch(err){
   toast(`La carrera se ha guardado, pero no se pudo actualizar el listado: ${err.message}. Recarga la sección para verla.`);
 }
});

/* LAS 12 CIMAS */
async function loadPeaks(){
 const [d,config]=await Promise.all([request('/api/peaks'),request('/api/config')]);
 state.peaks=d.peaks;state.config=config;renderPeaks();updateCountdown();
}
function statusText(status){return status==='approved'?'✓ Validada':status==='pending'?'◷ Pendiente de validar':status==='rejected'?'↻ Rechazada, reenviar':'○ Aún por conquistar';}
function renderPeaks(){
 const completed=state.peaks.filter(p=>p.my_status==='approved').length;
 $('#peaks-my-progress').textContent=`${completed} / 12 cimas validadas · ${rankFor(completed)}`;
 $('#peaks-grid').innerHTML=state.peaks.map(p=>`<button class="peak-card" type="button" data-peak="${p.id}" aria-label="Ver ficha de ${esc(p.name)}, ${p.altitude} metros"><div class="peak-visual"><span class="peak-number">N.º ${String(p.id).padStart(2,'0')}</span><span class="peak-alt">${fmtNum(p.altitude)} m</span></div><div class="peak-card-body"><h3>${esc(p.name)}</h3><p>${esc(p.region)}</p><p>${p.completed_count} socio${p.completed_count===1?'':'s'} ha${p.completed_count===1?'':'n'} completado</p><span class="peak-status ${esc(p.my_status||'')}">${statusText(p.my_status)}</span></div></button>`).join('');
}
function updateCountdown(){
 if(!state.config)return;
 const end=new Date(`${state.config.deadline}T23:59:59+01:00`);const ms=end.getTime()-Date.now();
 const el=$('#countdown-value');
 if(ms<=0){el.textContent='Reto cerrado';}else{const days=Math.ceil(ms/86400000);el.textContent=`${fmtNum(days)} días`;}
 $('#countdown-help').textContent=state.config.deadlineConfirmed?`Hasta el ${fmtDate(state.config.deadline)}`:'Fecha provisional: finales de noviembre';
}
setInterval(updateCountdown,60*1000);
$('#peaks-grid').addEventListener('click',e=>{const el=e.target.closest('[data-peak]');if(el)openPeak(Number(el.dataset.peak));});
function evidenceLinks(c){
 if(!c)return '';
 let links=[];
 if(c.photo_path)links.push(`<a href="/api/completions/${c.id}/photo" target="_blank" rel="noopener">Ver foto adjunta ↗</a>`);
 else if(c.photo_url)links.push(`<a href="${safeHref(c.photo_url)}" target="_blank" rel="noopener noreferrer">Ver foto ↗</a>`);
 if(c.track_path)links.push(`<a href="/api/completions/${c.id}/track">Descargar GPX ↗</a>`);
 else if(c.track_url)links.push(`<a href="${safeHref(c.track_url)}" target="_blank" rel="noopener noreferrer">Ver track ↗</a>`);
 if(c.social_url)links.push(`<a href="${safeHref(c.social_url)}" target="_blank" rel="noopener noreferrer">Publicación etiquetada ↗</a>`);
 return links.join(' · ');
}
async function openPeak(id){
 try{
  const d=await request(`/api/peaks/${id}`);const p=d.peak,c=d.myCompletion;
  $('#peak-dialog-title').textContent=p.name;
  const routes=d.routes.filter(r=>r.status==='approved'||r.proposed_by===state.user.id);
  const routeList=routes.length?routes.map(r=>`<div class="route-item"><div><strong>${esc(r.title)}</strong><small>${r.source==='wikiloc'?'Wikiloc':'Socio TRM'} · <button type="button" class="profile-link" data-profile="${r.proposer_id}">${esc(r.proposer)}</button>${r.distance_km?' · '+r.distance_km+' km':''}${r.elevation_m?' · '+r.elevation_m+' m+':''}${r.status==='pending'?' · Pendiente de revisión':''}</small></div><a href="${safeHref(r.url)}" rel="noopener noreferrer" target="_blank">Ver ↗</a></div>`).join(''):'<p>Sin rutas aprobadas todavía. Puedes proponer una para que la revise el club.</p>';
  const wikilocSearch=`https://www.wikiloc.com/wikiloc/find.do?q=${encodeURIComponent(p.name+' Malaga')}`;
  const statusArea=c?`<div class="status-note ${esc(c.status)}"><strong>${statusText(c.status)}</strong>${c.review_note?`<p>Observación: ${esc(c.review_note)}</p>`:''}${c.status==='approved'?'<p>¡Enhorabuena! El club ha validado esta cima.</p>':''}</div><p class="field-hint">${evidenceLinks(c)}</p>`:'';
  const challengeOpen=Date.now()<=new Date(`${state.config?.deadline||'2027-11-30'}T23:59:59+01:00`).getTime();
  const canSubmit=challengeOpen&&(!c||c.status==='rejected');
  const summitForm=canSubmit?`<form id="summit-form" class="stack-form" data-peak-id="${p.id}"><label for="summit-date">Fecha de ascensión *</label><input id="summit-date" name="completed_on" type="date" min="2027-01-01" max="${state.config?.deadline||'2027-11-30'}" required><label for="summit-photo">Foto en la cima (JPG, PNG o WebP; máx. 6 MB)</label><input id="summit-photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp"><label for="summit-photo-url">O enlace a la foto</label><input id="summit-photo-url" name="photo_url" type="url" placeholder="https://..."><label for="summit-track">Track de la ruta (GPX; máx. 2 MB)</label><input id="summit-track" name="track" type="file" accept=".gpx,application/gpx+xml"><label for="summit-track-url">O enlace al track</label><input id="summit-track-url" name="track_url" type="url" placeholder="https://..."><label for="summit-social">Enlace a la publicación etiquetando al club *</label><input id="summit-social" name="social_url" type="url" required placeholder="https://..."><label for="summit-notes">Observaciones (opcional)</label><textarea id="summit-notes" name="notes" rows="2" maxlength="900"></textarea><button type="submit" class="btn primary full">Solicitar validación de la cima ↗</button></form>`:'<p class="field-hint">Ya has registrado esta cima. Para rectificar una solicitud pendiente, contacta con administración.</p>';
  $('#peak-detail-content').innerHTML=`<div class="peak-detail-hero"><div><p class="eyebrow">CIMA ${String(p.id).padStart(2,'0')} DE 12 · ${esc(p.region)}</p><h3>${esc(p.name)}</h3><p>${esc(p.description)}</p><p><strong>${d.completed} socio${d.completed===1?'':'s'}</strong> ha${d.completed===1?'':'n'} obtenido la validación oficial.</p></div><div class="peak-detail-alt">${fmtNum(p.altitude)} m</div></div><div class="peak-climbers"><h3>Socios que han validado esta cima</h3>${d.climbers?.length?`<div class="participants">${d.climbers.map(participantButton).join('')}</div>`:'<p class="muted">Aún no hay cimas validadas.</p>'}</div><div class="peak-dialog-columns"><div><section class="peak-subsection"><h3>Rutas para conquistarla</h3>${routeList}<p class="field-hint"><a href="${safeHref(wikilocSearch)}" target="_blank" rel="noopener noreferrer" class="link-arrow">Buscar otras rutas en Wikiloc ↗</a></p></section><section class="peak-subsection"><h3>Comparte una ruta con el club</h3><form id="route-form" class="stack-form" data-peak-id="${p.id}"><label for="route-title">Nombre de la ruta</label><input id="route-title" name="title" required maxlength="120" placeholder="Ruta circular desde..."><label for="route-source">Origen</label><select id="route-source" name="source"><option value="wikiloc">Wikiloc</option><option value="socio">Ruta de un socio</option></select><label for="route-url">Enlace (Wikiloc, GPX público, etc.)</label><input id="route-url" name="url" type="url" required placeholder="https://..."><div class="form-grid"><div><label for="route-distance">Distancia km</label><input id="route-distance" name="distance_km" type="number" min="0.1" max="999" step="0.1"></div><div><label for="route-elevation">Desnivel + m</label><input id="route-elevation" name="elevation_m" type="number" min="0" max="29999"></div></div><button type="submit" class="btn secondary">Proponer ruta ↗</button></form></section></div><div><section class="peak-subsection"><h3>Tu sello del pasaporte</h3>${statusArea}${c?.status==='approved'?`<button type="button" id="share-peak" class="btn secondary share-btn" data-name="${esc(p.name)}">↗ Compartir reto completado</button>`:''}<p class="field-hint">Requisitos del dossier: ascensión a pie, foto de cima, track GPS y publicación etiquetando al club. El sello se concede tras revisión.</p></section><section class="peak-subsection"><h3>${canSubmit?'He completado esta cima':'Tu solicitud'}</h3>${summitForm}</section></div></div>`;
  $('#peak-dialog').showModal();
 }catch(err){toast(err.message);}
}
async function fileData(file,max){
 if(!file||!file.size)return null;
 if(file.size>max)throw Error(`El archivo «${file.name}» es demasiado grande.`);
 return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('No se pudo leer el archivo.'));reader.readAsDataURL(file);});
}
$('#peak-detail-content').addEventListener('submit',async e=>{
 if(e.target.id==='route-form'){
   e.preventDefault();const form=e.target,body=Object.fromEntries(new FormData(form));
   try{const r=await request(`/api/peaks/${form.dataset.peakId}/routes`,{method:'POST',body});toast(r.status==='pending'?'Ruta propuesta. Administración la revisará.':'Ruta añadida.');$('#peak-dialog').close();openPeak(Number(form.dataset.peakId));}
   catch(err){toast(err.message);}return;
 }
 if(e.target.id==='summit-form'){
   e.preventDefault();const form=e.target,button=$('button[type="submit"]',form),fd=new FormData(form);button.disabled=true;
   try{
     const photo=fd.get('photo'),track=fd.get('track');
     if(!(photo?.size>0||fd.get('photo_url')))throw Error('Adjunta la foto de cima o un enlace a ella.');
     if(!(track?.size>0||fd.get('track_url')))throw Error('Adjunta el track GPX o un enlace a él.');
     const body={completed_on:fd.get('completed_on'),photo_url:fd.get('photo_url'),track_url:fd.get('track_url'),social_url:fd.get('social_url'),notes:fd.get('notes'),photo_base64:await fileData(photo,6*1024*1024),track_base64:await fileData(track,2*1024*1024)};
     await request(`/api/peaks/${form.dataset.peakId}/completions`,{method:'POST',body});
     $('#peak-dialog').close();await loadPeaks();toast('Cima enviada. Administración revisará tu foto, track y publicación.');
   }catch(err){toast(err.message);}finally{button.disabled=false;}return;
 }
});
$('#peak-detail-content').addEventListener('click',async e=>{
 const btn=e.target.closest('#share-peak');if(!btn)return;
 const message=`¡He completado ${btn.dataset.name} en el reto Las 12 Cimas de Málaga 2027 con Trail Running Málaga! ⛰️ #Las12CimasDeMalaga #TrailRunningMalaga`;
 try{if(navigator.share){await navigator.share({title:'Las 12 Cimas de Málaga',text:message});}else if(navigator.clipboard){await navigator.clipboard.writeText(message);toast('Texto de la cima copiado para compartir.');}else toast(message);}catch(err){if(err.name!=='AbortError')toast('No se pudo compartir: '+err.message);}
});

/* NOTIFICACIONES */
async function refreshBadge(){
 if(!state.user)return;
 try{
   const d=await request('/api/me');const newCount=d.unread;
   if(state.lastNotificationId===null){
     const initial=await request('/api/notifications');
     state.lastNotificationId=Math.max(0,...initial.notifications.map(n=>n.id));
   }else if(newCount>state.unread){
     const incoming=await request('/api/notifications');const newest=incoming.notifications.find(n=>!n.is_read&&n.id>state.lastNotificationId);
     if(newest)toast(newest.text);
     state.lastNotificationId=Math.max(state.lastNotificationId,...incoming.notifications.map(n=>n.id),0);
   }
   state.unread=newCount;
   $('#notification-count').textContent=newCount>99?'99+':newCount;
   $('#notification-count').hidden=newCount===0;
 }catch{}
}
setInterval(()=>{if(state.user&&document.visibilityState==='visible')refreshBadge();},30000);
$('#notifications-btn').addEventListener('click',async()=>{
 try{
  const d=await request('/api/notifications');
  state.lastNotificationId=Math.max(state.lastNotificationId??0,...d.notifications.map(n=>n.id),0);
  $('#notifications-list').innerHTML=d.notifications.length?d.notifications.map(n=>`<a class="notification-item${n.is_read?'':' unread'}" href="${/^#[a-z]+$/.test(n.link)?n.link:'#inicio'}" data-notification-id="${n.id}"><p>${esc(n.text)}</p><small>${new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(n.created_at))}</small></a>`).join(''):'<div class="empty-state"><strong>Todo al día.</strong><p>No tienes notificaciones todavía.</p></div>';
  $('#notifications-dialog').showModal();
 }catch(err){toast(err.message);}
});
$('#notifications-list').addEventListener('click',async e=>{
 const el=e.target.closest('[data-notification-id]');if(!el)return;
 try{await request(`/api/notifications/${el.dataset.notificationId}/read`,{method:'POST'});}catch{}
 $('#notifications-dialog').close();refreshBadge();
});
$('#mark-all-read').addEventListener('click',async()=>{try{await request('/api/notifications/read-all',{method:'POST'});$('#notifications-dialog').close();await refreshBadge();toast('Notificaciones marcadas como leídas.');}catch(err){toast(err.message);}});

/* ADMIN */
let socialTrailPoll=null;
async function loadSocialTrailStatus(){
 const status=$('#socialtrail-sync-status'),details=$('#socialtrail-sync-details'),button=$('#socialtrail-sync-button');
 try{
  const d=await request('/api/admin/races/sync');
  const last=d.last;
  button.disabled=!!d.running;
  const finished=last?.finished_at?new Intl.DateTimeFormat('es-ES',{dateStyle:'short',timeStyle:'short'}).format(new Date(last.finished_at)):'todavía no se ha completado';
  const coverage=last?` Fichas encontradas: ${last.discovered??0}${last.expected!=null?` / ${last.expected} anunciadas`:''}. Municipios/listados consultados: ${last.directories_checked??0}. Fichas procesadas: ${last.checked??0}.`:'';
  status.textContent=d.running
    ?`Sincronizando Andalucía por municipios… ${coverage} ${last?.added??0} nuevas, ${last?.already_existing??0} ya existentes, ${last?.needs_review??0} por revisar, ${last?.past_events??0} pasadas descartadas, ${last?.failures??0} errores.`
    :`Automática: ${d.automatic?'activada':'desactivada'}. Última ejecución: ${finished}.${last?` ${last.added} nuevas, ${last.already_existing??0} ya existentes, ${last.needs_review??0} por revisar, ${last.past_events??0} pasadas descartadas, ${last.failures} errores.`:''}${coverage}`;
  let problems=[];
  try{problems=last?.details?JSON.parse(last.details):[];}catch{}
  if(last?.status==='completed' && last.expected!=null && last.discovered<last.expected)
    problems.unshift(`Cobertura incompleta: se descubrieron ${last.discovered} de ${last.expected} eventos anunciados. No se debe considerar una importación completa.`);
  // Las coincidencias externas se revisan en su propio apartado, no son errores de importación.
  problems=problems.filter(message=>!/posible duplicado de #\d+/i.test(String(message)));
  details.hidden=!problems.length;
  details.textContent=problems.length?`Incidencias de importación: ${problems.slice(0,5).join(' · ')}`:'';
  if(d.running && !socialTrailPoll){socialTrailPoll=setInterval(()=>loadSocialTrailStatus(),4000);}
  if(!d.running && socialTrailPoll){clearInterval(socialTrailPoll);socialTrailPoll=null;await loadRaces();await loadRaceConflicts();await loadRaceImportConflicts();}
 }catch(err){status.textContent=`No se puede consultar la sincronización: ${err.message}`;button.disabled=false;}
}
async function loadRaceImportConflicts(){
 const list=$('#race-import-conflicts-list');
 if(!list)return;
 list.textContent='Consultando carreras que necesitan revisión…';
 try{
  const {conflicts=[],legacy=[]}=await request('/api/admin/races/import-conflicts');
  const rows=[...conflicts,...legacy];
  if(!rows.length){list.textContent='No hay coincidencias externas pendientes de revisión. Las carreras idénticas se han reconocido sin generar avisos.';return;}
  list.innerHTML=`<p class="field-hint">${rows.length} coincidencias con diferencias por revisar. Ninguna se ha importado como segunda carrera.</p>`+rows.map(c=>`<div class="race-conflict-item"><strong>En el club:</strong> ${esc(c.existing_title||'Carrera eliminada')} · ${esc(c.existing_date||'—')} · ${esc(c.existing_location||'—')}${c.attendees!=null?` (${Number(c.attendees)} inscritos)`:''}<br><strong>Ficha externa pendiente:</strong> ${esc(c.external_title)} · ${esc(c.external_date)}${c.external_location?` · ${esc(c.external_location)}`:''}<br><small>${esc(c.reason)}</small><div class="review-actions">${c.existing_title?`<button type="button" class="btn secondary" data-race-manage-edit="${Number(c.existing_race_id)}">Editar carrera del club</button>`:''}${c.source_url?`<a class="btn secondary" href="${safeHref(c.source_url)}" target="_blank" rel="noopener noreferrer">Ver ficha de la carrera ↗</a>`:''}</div></div>`).join('');
 }catch(err){list.textContent=`No se pudieron consultar las coincidencias por revisar: ${err.message}`;}
}
$('#race-import-conflict-refresh').addEventListener('click',loadRaceImportConflicts);
$('#race-import-conflicts-list').addEventListener('click',e=>{
 const btn=e.target.closest('[data-race-manage-edit]');if(!btn)return;
 const race=state.races.find(r=>r.id===Number(btn.dataset.raceManageEdit));
 if(race)openAdminRaceEditor(race);else toast('Actualiza primero el listado de carreras.');
});
async function loadRaceConflicts(){
 const list=$('#race-conflicts-list');
 if(!list)return;
 list.textContent='Comprobando eventos similares…';
 try{
  const {conflicts,checked}=await request('/api/admin/races/conflicts');
  if(!conflicts.length){list.textContent=`No hay parejas duplicadas entre ${checked} carreras registradas. Las coincidencias externas corresponden a fichas omitidas y se muestran en el apartado anterior.`;return;}
  list.innerHTML=`<p class="field-hint">${conflicts.length} posibles duplicados. Comprueba los enlaces de origen y la fecha oficial antes de corregir.</p>`+conflicts.map(c=>`<div class="race-conflict-item"><strong>${esc(c.first.title)}</strong> · ${esc(fmtDate(c.first.date))} · ${esc(c.first.location)} · ${esc(c.first.status)} (${c.first.attendees} inscritos)<br><strong>${esc(c.second.title)}</strong> · ${esc(fmtDate(c.second.date))} · ${esc(c.second.location)} · ${esc(c.second.status)} (${c.second.attendees} inscritos)<br><small>${esc(c.reason)}. No se han modificado los registros.</small><div class="review-actions"><button type="button" class="btn secondary" data-race-manage-edit="${c.first.id}">Editar #${c.first.id}</button><button type="button" class="btn secondary" data-race-manage-edit="${c.second.id}">Editar #${c.second.id}</button></div></div>`).join('');
 }catch(err){list.textContent=`No se pudo analizar el calendario: ${err.message}`;}
}
$('#race-conflict-refresh').addEventListener('click',loadRaceConflicts);
$('#race-conflicts-list').addEventListener('click',e=>{
 const btn=e.target.closest('[data-race-manage-edit]');
 if(!btn)return;
 const race=state.races.find(r=>r.id===Number(btn.dataset.raceManageEdit));
 if(race)openAdminRaceEditor(race);
 else{toast('Actualiza primero el listado de carreras.');}
});
$('#socialtrail-sync-button').addEventListener('click',async()=>{
 const button=$('#socialtrail-sync-button'),details=$('#socialtrail-sync-details'),status=$('#socialtrail-sync-status');
 button.disabled=true;details.hidden=true;status.textContent='Iniciando exploración completa por provincias y municipios…';
 try{
  await request('/api/admin/races/sync',{method:'POST'});
  toast('Sincronización iniciada. Puedes consultar el progreso en este panel.');
  await loadSocialTrailStatus();
 }catch(err){button.disabled=false;details.textContent=err.message;details.hidden=false;await loadSocialTrailStatus();}
});
async function loadAdmin(){
 loadRaceConflicts();
 loadRaceImportConflicts();
 if(state.user?.role!=='admin')return;
 loadSocialTrailStatus();
 // Los bloques de administración son independientes: un fallo no deja otras secciones bloqueadas.
 const memberLoading=loadMembers().catch(()=>{});
 let p,config;
 try{[p,config]=await Promise.all([request('/api/admin/pending'),request('/api/config')]);}
 catch(err){$('#pending-list').innerHTML=`<div class="empty-state"><strong>No se pudieron cargar las solicitudes.</strong><p>${esc(err.message)}</p></div>`;await memberLoading;return;}
 await memberLoading;
 adminRaceDrafts=p.races;
 state.config=config;$('#deadline-input').value=config.deadline;
 $('#admin-summary').innerHTML=[['Cimas por validar',p.completions.length],['Carreras por aprobar',p.races.length],['Rutas por revisar',p.routes.length],['Correcciones de carreras',(p.corrections||[]).length]].map(([label,n])=>`<div class="admin-count"><strong>${n}</strong><span>${label}</span></div>`).join('');
 const blocks=[];
 for(const c of p.completions)blocks.push(`<article class="admin-review-card"><p class="eyebrow">CIMA · ${esc(c.peak_name)}</p><h3>${esc(c.proposer)} · Ascensión del ${esc(fmtDate(c.completed_on))}</h3><p>${esc(c.notes||'Sin observaciones.')}</p><p>${evidenceLinks(c)}</p><div class="review-actions"><input type="text" aria-label="Observación de revisión de ${esc(c.proposer)}" placeholder="Observación (opcional)" maxlength="500"><button type="button" class="btn primary" data-review="completions" data-id="${c.id}" data-action="approved">Validar cima</button><button type="button" class="btn secondary" data-review="completions" data-id="${c.id}" data-action="rejected">Rechazar</button></div></article>`);
 for(const r of p.races)blocks.push(`<article class="admin-review-card"><p class="eyebrow">CARRERA PROPUESTA</p><h3>${esc(r.title)} · ${esc(fmtDate(r.date))}</h3><p>${esc(r.location)} · ${esc(modeSummary(r))} · Propuesta por ${esc(r.proposer)}</p><p>${r.source_url?`<a class="link-arrow" href="${safeHref(r.source_url)}" target="_blank" rel="noopener noreferrer">Ver prueba ↗</a>`:''}</p><div class="review-actions"><button type="button" class="btn secondary" data-edit-race="${r.id}">Editar</button><button type="button" class="btn primary" data-review="races" data-id="${r.id}" data-action="approved">Aprobar carrera</button><button type="button" class="btn secondary" data-review="races" data-id="${r.id}" data-action="rejected">Rechazar</button></div></article>`);
 for(const c of p.corrections||[]){
  const proposed=c.proposal,old=c.existing;
  const changes=[['Nombre',old.title,proposed.title],['Fecha',old.date,proposed.date],['Provincia',old.province,proposed.province],['Localidad',old.location,proposed.location],['Modalidades',modeSummary({distances:old.distances}),modeSummary({distances:proposed.distances})],['Enlace',old.source_url,proposed.source_url],['Detalles',old.description,proposed.description]].filter(([,a,b])=>String(a||'')!==String(b||''));
  blocks.push(`<article class="admin-review-card"><p class="eyebrow">CORRECCIÓN PROPUESTA · ${esc(c.proposer)}</p><h3>${esc(old.title)}</h3><p><strong>Motivo:</strong> ${esc(c.reason)}</p>${c.stale?'<p class="form-feedback" role="status">La ficha se ha modificado desde esta propuesta: debe revisarse antes de aprobar.</p>':''}<div class="correction-changes">${changes.map(([name,from,to])=>`<div><strong>${esc(name)}</strong><span>${esc(from||'—')}</span><span>→ ${esc(to||'—')}</span></div>`).join('')}</div><div class="review-actions"><input type="text" aria-label="Observación de revisión de la corrección" placeholder="Motivo del rechazo (opcional)" maxlength="500"><button type="button" class="btn primary" data-correction-review="${c.id}" data-action="approved" ${c.stale?'disabled':''}>Aplicar corrección</button><button type="button" class="btn secondary" data-correction-review="${c.id}" data-action="rejected">Rechazar</button></div></article>`);
 }
 for(const r of p.routes)blocks.push(`<article class="admin-review-card"><p class="eyebrow">RUTA PROPUESTA · ${esc(r.peak_name)}</p><h3>${esc(r.title)}</h3><p>Propuesta por ${esc(r.proposer)} · ${esc(r.source)} · <a class="link-arrow" href="${safeHref(r.url)}" target="_blank" rel="noopener noreferrer">Ver ruta ↗</a></p><div class="review-actions"><button type="button" class="btn primary" data-review="routes" data-id="${r.id}" data-action="approved">Aprobar ruta</button><button type="button" class="btn secondary" data-review="routes" data-id="${r.id}" data-action="rejected">Rechazar</button></div></article>`);
 $('#pending-list').innerHTML=blocks.length?blocks.join(''):'<div class="empty-state"><strong>¡Todo revisado!</strong><p>No hay solicitudes pendientes en este momento.</p></div>';
}
function renderMembers(){
 const list=$('#members-list');
 const members=state.members;
 const active=members.filter(m=>Boolean(m.activated)).length;
 const admins=members.filter(m=>m.role==='admin').length;
 $('#members-total').textContent=`${fmtNum(members.length)} usuario${members.length===1?'':'s'}`;
 $('#members-metrics').hidden=false;
 $('#members-metrics').innerHTML=`<div><strong>${fmtNum(members.length)}</strong><span>Usuarios registrados</span></div><div><strong>${fmtNum(active)}</strong><span>Cuentas activas</span></div><div><strong>${fmtNum(members.length-active)}</strong><span>Sin activar</span></div><div><strong>${fmtNum(admins)}</strong><span>Administradores</span></div>`;
 list.setAttribute('aria-busy','false');
 if(!members.length){list.innerHTML='<div class="empty-state"><strong>No hay socios registrados.</strong><p>Utiliza el formulario de alta para incorporar el primer socio.</p></div>';return;}
 list.innerHTML=`<table class="members-table"><caption class="sr-only">Todos los usuarios registrados en la plataforma</caption><thead><tr><th scope="col">Socio</th><th scope="col">DNI / NIE</th><th scope="col">Email</th><th scope="col">Permisos</th><th scope="col">Estado de acceso</th><th scope="col">Fecha de alta</th><th scope="col">Acciones</th></tr></thead><tbody>${members.map(m=>`<tr><td data-label="Socio"><div class="member-identity"><span class="member-avatar" aria-hidden="true">${esc(initials(m.name))}</span><strong>${esc(m.name)}</strong></div></td><td data-label="DNI / NIE" class="member-dni">${esc(m.dni)}</td><td data-label="Email">${m.email?`<span class="member-email">${esc(m.email)}</span>`:'<span class="field-hint">Sin correo</span>'}</td><td data-label="Permisos"><span class="member-role">${m.role==='admin'?'Administrador':'Socio'}</span></td><td data-label="Estado"><span class="member-status ${m.activated?'is-active':'is-pending'}"><span aria-hidden="true" class="status-dot"></span>${m.activated?'Cuenta activa':'Pendiente de activación'}</span></td><td data-label="Fecha de alta">${esc(new Intl.DateTimeFormat('es-ES',{day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(m.created_at)))}</td><td data-label="Acciones"><div class="member-actions"><button type="button" class="member-action" data-edit-member="${m.id}">Editar</button>${m.activated?'':`<button type="button" class="member-action" data-reissue-id="${m.id}">Enviar código</button>`}${m.id===state.user.id?'':`<button type="button" class="member-action is-danger" data-delete-member="${m.id}">Eliminar</button>`}</div></td></tr>`).join('')}</tbody></table>`;
}
async function loadMembers(){
 const serial=++memberRequestSerial;
 const list=$('#members-list'),feedback=$('#members-feedback');
 feedback.hidden=true;
 list.setAttribute('aria-busy','true');
 list.innerHTML='<p class="members-placeholder">Cargando usuarios…</p>';
 try{
  const data=await request('/api/admin/members');
  if(!Array.isArray(data.members))throw Error('Respuesta inválida al obtener el listado de usuarios.');
  if(serial!==memberRequestSerial)return;
  state.members=data.members;renderMembers();
 }catch(err){
  if(serial!==memberRequestSerial)return;
  $('#members-total').textContent='No disponible';
  $('#members-metrics').hidden=true;
  feedback.textContent=`No se ha podido cargar el listado de socios: ${err.message}`;
  feedback.hidden=false;
  list.setAttribute('aria-busy','false');
  list.innerHTML='<div class="empty-state"><strong>Listado no disponible</strong><p>Comprueba la conexión e inténtalo con el botón Actualizar del panel.</p></div>';
  throw err;
 }
}
const memberDialog=$('#member-edit-dialog');
let editingMemberId=null;
$('#member-edit-cancel').addEventListener('click',()=>memberDialog.close());
$('#member-edit-form').addEventListener('submit',async e=>{
 e.preventDefault();const btn=$('button[type="submit"]',e.currentTarget),feedback=$('#member-edit-feedback');
 feedback.hidden=true;btn.disabled=true;
 try{await request(`/api/admin/members/${editingMemberId}`,{method:'PATCH',body:Object.fromEntries(new FormData(e.currentTarget))});memberDialog.close();await loadMembers();toast('Datos del socio guardados.');}
 catch(err){feedback.textContent=err.message;feedback.hidden=false;}finally{btn.disabled=false;}
});
$('#members-list').addEventListener('click',async e=>{
 const button=e.target.closest('[data-reissue-id],[data-edit-member],[data-delete-member]');if(!button)return;
 const id=Number(button.dataset.reissueId||button.dataset.editMember||button.dataset.deleteMember);
 const member=state.members.find(m=>m.id===id);if(!member)return;
 if(button.hasAttribute('data-edit-member')){
   editingMemberId=id;$('#member-edit-identity').textContent=`DNI / NIE: ${member.dni}`;
   $('#edit-member-name').value=member.name;$('#edit-member-email').value=member.email||'';
   $('#edit-member-role').value=member.role;$('#member-edit-feedback').hidden=true;memberDialog.showModal();return;
 }
 if(button.hasAttribute('data-delete-member')){
   if(!confirm(`¿Eliminar DEFINITIVAMENTE a ${member.name} (${member.dni})? Se borrarán sus inscripciones, logros, sesiones y rutas aportadas. Esta acción no se puede deshacer.`))return;
   const confirmDni=prompt(`Escribe el DNI ${member.dni} para confirmar la eliminación:`);
   if(confirmDni!==member.dni)return;
   button.disabled=true;
   try{await request(`/api/admin/members/${id}`,{method:'DELETE',body:{confirmDni}});await loadMembers();toast('Socio eliminado.');}
   catch(err){toast(err.message);button.disabled=false;}return;
 }
 if(member.activated)return;
 const result=$('#activation-reissue');
 if(!member.email){result.textContent=`${member.name} no tiene correo electrónico. Usa Editar para añadirlo antes de reenviar el código.`;result.hidden=false;return;}
 if(!confirm(`¿Enviar un nuevo código de activación a ${member.email}? El código anterior quedará invalidado tras la aceptación del mensaje por el proveedor.`))return;
 button.disabled=true;result.hidden=true;result.replaceChildren();
 try{const data=await request(`/api/admin/members/${id}/activation-code`,{method:'POST'});
  result.textContent=`Código de activación enviado a ${data.email}. El código anterior ha quedado invalidado.`;
  result.hidden=false;result.scrollIntoView({block:'nearest',behavior:'smooth'});
 }catch(err){result.textContent=`No se ha podido enviar el código: ${err.message}`;result.hidden=false;}
 finally{button.disabled=false;}
});
$('#admin-refresh').addEventListener('click',()=>loadAdmin().catch(err=>toast(err.message)));
// Editor de carreras pendientes: reutiliza los campos y el diseño del formulario de propuestas.
let adminRaceDrafts=[];
async function openAdminRaceEditor(race){
 const form=$('#admin-race-edit-form'),feedback=$('#admin-race-edit-feedback');
 feedback.hidden=true;feedback.textContent='';
 try{
   await loadRaceProvinces();
   form.dataset.id=String(race.id);
   form.dataset.status=race.status;
   for(const field of ['title','date','source_url','description']){
     form.elements.namedItem(field).value=race[field]??'';
   }
   setDistanceRows('admin-race',race.distances?.length?race.distances:[{distance_km:race.distance_km,elevation_m:race.elevation_m}]);
   // Carreras antiguas no contienen provincia: se intenta recuperar por su localidad.
   let province=race.province||'';
   if(!province && race.location){
     const found=await request(`/api/locations?lookup=${encodeURIComponent(race.location)}`);
     if(found.matches.length===1)province=found.matches[0].province;
   }
   form.elements.namedItem('province').value=province;
   await selectMunicipality('admin-race',province,race.location);
   $('#admin-race-edit-title').textContent=race.status==='approved'?'Editar carrera publicada':race.status==='pending'?'Editar carrera propuesta':'Editar carrera rechazada';
   $('#admin-race-edit-dialog').showModal();
 }catch(err){toast(`No se puede abrir el editor: ${err.message}`);}
}
$('#admin-race-edit-cancel').addEventListener('click',()=>$('#admin-race-edit-dialog').close());
$('#admin-race-edit-form').addEventListener('submit',async e=>{
 e.preventDefault();
 const form=e.currentTarget,button=$('button[type="submit"]',form),feedback=$('#admin-race-edit-feedback');
 const body=Object.fromEntries(new FormData(form));body.distances=readDistanceRows('admin-race');
 button.disabled=true;feedback.hidden=true;feedback.textContent='';
 try{
   await request(`/api/admin/races/${form.dataset.id}`,{method:'PUT',body});
   $('#admin-race-edit-dialog').close();
   toast(form.dataset.status==='pending'?'Cambios guardados. La propuesta sigue pendiente de aprobación.':'Cambios guardados. La carrera mantiene su estado.');
   try{await Promise.all([loadAdmin(),loadRaces()]);}catch(err){toast(`Cambios guardados, pero no se pudo actualizar el listado: ${err.message}`);}
 }catch(err){
   feedback.textContent=err.message==='Ruta no encontrada.'?'La API de edición no está disponible en el servidor que está ejecutándose. Reinicia Node desde la revisión actual y vuelve a intentarlo.':err.message;
   feedback.hidden=false;feedback.scrollIntoView({block:'nearest'});
 }
 finally{button.disabled=false;}
});
function openAdminRaceDelete(race){
 const form=$('#admin-race-delete-form');form.dataset.id=String(race.id);form.dataset.name=race.title;
 form.reset();$('#admin-race-delete-name').textContent=`Carrera: ${race.title}`;
 $('#admin-race-delete-feedback').hidden=true;$('#admin-race-delete-dialog').showModal();
}
$('#admin-race-delete-cancel').addEventListener('click',()=>$('#admin-race-delete-dialog').close());
$('#admin-race-delete-form').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget,feedback=$('#admin-race-delete-feedback'),button=$('button[type="submit"]',form);
 if($('#admin-race-delete-confirm').value.trim()!==form.dataset.name){feedback.textContent='El nombre no coincide con el de la carrera.';feedback.hidden=false;return;}
 button.disabled=true;feedback.hidden=true;
 try{
   const result=await request(`/api/admin/races/${form.dataset.id}`,{method:'DELETE'});
   $('#admin-race-delete-dialog').close();
   toast(`Carrera eliminada. ${result.attendeesCancelled} inscripción(es) cancelada(s).`);
   await Promise.all([loadRaces(),loadAdmin()]);
 }catch(err){feedback.textContent=err.message;feedback.hidden=false;}
 finally{button.disabled=false;}
});
$('#pending-list').addEventListener('click',async e=>{
 const edit=e.target.closest('[data-edit-race]');
 if(edit){
  const race=adminRaceDrafts.find(r=>r.id===Number(edit.dataset.editRace));
  if(!race){toast('No se encuentra la propuesta. Actualiza la bandeja de revisión.');return;}
  edit.disabled=true;
  try{
   const version=await request('/api/version');
   if(!version.features?.raceEdit)throw Error('El servidor no admite la edición de carreras. Detén el proceso Node antiguo y reinicia la aplicación desde la carpeta de la revisión actual.');
   await openAdminRaceEditor(race);
  }catch(err){toast(err.message.includes('Ruta no encontrada')?'El servidor sigue usando una versión antigua. Detén todos los procesos Node de esta web, actualiza server.js y reinicia npm start.':err.message);}
  finally{edit.disabled=false;}
  return;
 }
 const correction=e.target.closest('[data-correction-review]');
 if(correction){
  const note=correction.closest('.review-actions').querySelector('input')?.value||'';
  correction.disabled=true;
  try{await request(`/api/admin/race-corrections/${correction.dataset.correctionReview}/review`,{method:'POST',body:{action:correction.dataset.action,note}});await loadAdmin();await loadRaces();toast(correction.dataset.action==='approved'?'Corrección publicada.':'Corrección rechazada.');}
  catch(err){toast(err.message);correction.disabled=false;}
  return;
 }
 const btn=e.target.closest('[data-review]');if(!btn)return;
 const container=btn.closest('.review-actions'),note=$('input',container)?.value||'';
 btn.disabled=true;
 try{await request(`/api/admin/${btn.dataset.review}/${btn.dataset.id}/review`,{method:'POST',body:{action:btn.dataset.action,note}});await loadAdmin();toast(btn.dataset.action==='approved'?'Solicitud aprobada.':'Solicitud rechazada.');}
 catch(err){toast(err.message);btn.disabled=false;}
});
$('#member-form').addEventListener('submit',async e=>{
 e.preventDefault();
 const form=e.currentTarget,button=$('button[type="submit"]',form),body=Object.fromEntries(new FormData(form));
 const feedback=$('#member-form-feedback');
 feedback.hidden=true;feedback.textContent='';button.disabled=true;
 try{
  const d=await request('/api/admin/members',{method:'POST',body});
  $('#member-created').hidden=false;
  $('#member-created').innerHTML=`<strong>Socio añadido: ${esc(body.name)}</strong><p>Correo de activación aceptado para envío a <strong>${esc(d.email)}</strong>. No es necesario entregar códigos manualmente.</p>`;
  form.reset();
  try{await loadMembers();}catch{} // El alta ya se guardó; conservamos la confirmación aunque falle la carga del listado.
  toast('Socio registrado. Activación enviada por correo.');
 }catch(err){
  feedback.textContent=err.message;feedback.hidden=false;
  if(err.message.includes('ya está incluido')){
   feedback.textContent='El DNI ya está registrado en la plataforma. Revisa el listado de usuarios; no es necesario volver a darlo de alta.';
  }
  feedback.focus?.();
 }finally{button.disabled=false;}
});
$('#import-form').addEventListener('submit',async e=>{
 e.preventDefault();const csv=$('#import-csv').value;
 try{
  const d=await request('/api/admin/members/import',{method:'POST',body:{csv}});
  $('#import-result').hidden=false;
  $('#import-result').textContent=`${d.added.length} socio(s) creados y correo(s) de activación enviados al proveedor. ${d.errors.length?d.errors.join(' · '):'Sin incidencias.'}`;
  await loadAdmin();toast('Importación finalizada. Protege los códigos generados.');
 }catch(err){toast(err.message);}
});
$('#import-races-form').addEventListener('submit',async e=>{
 e.preventDefault();
 try{
  const d=await request('/api/admin/races/import',{method:'POST',body:{csv:$('#import-races-csv').value}});
  $('#races-import-result').hidden=false;
  $('#races-import-result').textContent=`${d.added.length} carrera(s) publicada(s). ${d.errors.length?d.errors.join(' · '):'Sin incidencias.'}`;
  await loadAdmin();toast('Importación de carreras completada.');
 }catch(err){toast(err.message);}
});
$('#deadline-form').addEventListener('submit',async e=>{
 e.preventDefault();
 try{await request('/api/admin/config',{method:'PUT',body:{deadline:$('#deadline-input').value}});toast('Fecha de cierre confirmada.');}
 catch(err){toast(err.message);}
});

(async()=>{try{const d=await request('/api/me');showApp(d.user);}catch{showGate();}})();


/* PERFIL DE SOCIO Y CONTACTO ENTRE COMPAÑEROS */
function participantButton(u){
 const face=u.has_avatar?`<img class="participant-avatar" src="/api/profiles/${u.id}/avatar" alt="">`:`<span class="participant-avatar initials">${esc(initials(u.name))}</span>`;
 return `<button type="button" class="participant-button" data-profile="${u.id}" aria-label="Ver perfil de ${esc(u.name)}">${face}<span>${esc(u.name)}</span>${u.distance_km!=null?` <small>${esc(fmtNum(u.distance_km))} km</small>`:''}${u.carpool?' <small>Ofrece coche</small>':''}</button>`;
}
function displayProfileAvatar(u){
 return u.avatar_url?`<img src="${esc(u.avatar_url)}?v=${Date.now()}" alt="Foto de ${esc(u.name)}">`:`<span>${esc(initials(u.name))}</span>`;
}
async function loadMyProfile(){
 const {profile:u}=await request('/api/me/profile');
 const form=$('#profile-form');
 for(const field of ['name','city','bio','wikiloc_url','strava_url','instagram_url','facebook_url','contact_url']){
   form.elements.namedItem(field).value=u[field]||'';
 }
 form.elements.namedItem('share_email').checked=Boolean(u.share_email);
 form.elements.namedItem('remove_avatar').checked=false;
 $('#profile-avatar').value='';
 $('#profile-photo-preview').innerHTML=displayProfileAvatar(u);
 $('#profile-feedback').hidden=true;
}
$('#profile-form').addEventListener('submit',async e=>{
 e.preventDefault(); const form=e.currentTarget,button=$('button[type="submit"]',form),fd=new FormData(form),feedback=$('#profile-feedback');
 const body={};
 for(const key of ['name','city','bio','wikiloc_url','strava_url','instagram_url','facebook_url','contact_url'])body[key]=fd.get(key)||'';
 body.share_email=fd.has('share_email');body.remove_avatar=fd.has('remove_avatar');
 feedback.hidden=true; button.disabled=true;
 try{
   const photo=$('#profile-avatar').files[0];
   if(photo){if(!['image/jpeg','image/png','image/webp'].includes(photo.type))throw Error('Selecciona una imagen JPG, PNG o WebP.');body.avatar_base64=await fileData(photo,1024*1024);}
   const d=await request('/api/me/profile',{method:'PATCH',body});
   state.user={...state.user,...d.user};showProfileName(d.user);
   await loadMyProfile();feedback.textContent='Tus cambios se han guardado correctamente.';feedback.hidden=false;
 }catch(err){feedback.textContent=err.message;feedback.hidden=false;feedback.scrollIntoView({block:'nearest'});}finally{button.disabled=false;}
});
function showProfileName(u){
 $('#sidebar-name').textContent=u.name;$('#sidebar-avatar').textContent=initials(u.name);
 $('#topbar-greeting').textContent=`¡Qué bien verte, ${u.name.split(' ')[0]}!`;
 $('#welcome-name').textContent=u.name.split(' ')[0];
}
async function openSocialProfile(id){
 const dialog=$('#social-profile-dialog'),body=$('#social-profile-content');
 body.innerHTML='<p class="members-placeholder">Cargando perfil…</p>';
 // Un modal encima de otro no es un patrón accesible: cerramos el detalle de la cima primero.
 if($('#peak-dialog').open)$('#peak-dialog').close();
 dialog.showModal();
 try{
   const {profile:u}=await request(`/api/profiles/${id}`);
   $('#social-profile-heading').textContent=u.name;
   const links=[['Wikiloc',u.wikiloc_url],['Strava',u.strava_url],['Instagram',u.instagram_url],['Facebook',u.facebook_url],['Contacto',u.contact_url]].filter(([,url])=>url);
   body.innerHTML=`<div class="social-profile-head"><div class="social-profile-avatar">${displayProfileAvatar(u)}</div><div><h3>${esc(u.name)}</h3>${u.city?`<p>${esc(u.city)}</p>`:''}</div></div>${u.bio?`<p class="social-bio">${esc(u.bio)}</p>`:''}<h3>Contactar y conectar</h3><div class="social-links">${links.map(([label,url])=>`<a class="btn secondary" href="${safeHref(url)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`).join('')}${u.email?`<a class="btn secondary" href="mailto:${esc(u.email)}">Escribir email ↗</a>`:''}</div>${!links.length&&!u.email?'<p class="field-hint">Este socio todavía no ha publicado un medio de contacto. Puedes pedirle que complete su perfil.</p>':''}<p class="field-hint">Datos visibles solo para miembros del club. No compartas datos de otros socios sin su consentimiento.</p>`;
 }catch(err){body.innerHTML=`<p class="warning-note" role="alert">${esc(err.message)}</p>`;}
}
document.addEventListener('click',e=>{
 const btn=e.target.closest('[data-profile]');if(!btn)return;
 e.preventDefault();openSocialProfile(Number(btn.dataset.profile));
});
