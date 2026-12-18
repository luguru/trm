import {test} from 'node:test';
import assert from 'node:assert/strict';
import {raceConflict,findRaceConflicts} from '../race-identity.js';
const manual={id:10,title:'Trail Desafío La Capitana',date:'2027-01-17',province:'29',location:'Rincón de la Victoria'};
const imported={id:20,title:'CxM Trail Desafío La Capitana',date:'2027-01-18',province:'29',location:'Rincon de la Victoria'};
test('la fecha distinta de la misma carrera se detecta como conflicto, no se autocorrige',()=>{
 const collision=raceConflict(manual,imported);assert.equal(collision.dayDifference,1);
 assert.equal(findRaceConflicts([manual,imported]).length,1);
});
test('prefijos trail y cxm no ocultan un duplicado',()=>{
 const a={...manual,title:'Trail Alhaurín de la Torre',location:'Alhaurín de la Torre',date:'2027-01-10'};
 const b={...imported,title:'CxM Trail Alhaurin de la Torre',location:'Alhaurín de la Torre',date:'2027-01-11'};
 assert.ok(raceConflict(a,b));
});
test('evita falsos positivos por distintas localidades, provincia, nombre o fecha lejana',()=>{
 assert.equal(raceConflict(manual,{...imported,location:'Málaga'}),null);
 assert.equal(raceConflict(manual,{...imported,province:'41'}),null);
 assert.equal(raceConflict(manual,{...imported,title:'La Sonrisa de Rafa'}),null);
 assert.equal(raceConflict(manual,{...imported,date:'2027-02-18'}),null);
});

test('provincia como codigo o nombre con tilde, fechas contiguas y estados existentes',()=>{
 const a={...manual,province:'Málaga',status:'pending'};
 const b={...imported,province:'29',status:'approved'};
 assert.ok(raceConflict(a,b));
 assert.equal(findRaceConflicts([a,b]).length,1);
});
test('municipio abreviado en la misma provincia es una coincidencia para revision',()=>{
 const a={...manual,location:'Alhaurín',title:'Trail Alhaurín de la Torre',province:'Málaga'};
 const b={...imported,location:'Alhaurín de la Torre',title:'CxM Trail Alhaurín de la Torre',province:'29'};
 assert.ok(raceConflict(a,b));
});
