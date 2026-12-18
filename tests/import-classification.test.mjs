import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyImportedRace} from '../race-identity.js';
const base={title:'CxM Trail Desafío La Capitana',date:'2027-01-17',location:'Rincón de la Victoria',province:'29'};
test('la coincidencia exacta con prefijos genéricos se descarta sin revisión',()=>{
 const result=classifyImportedRace(base,{title:'Trail Desafío La Capitana',date:'2027-01-17',location:'Rincón de la Victoria',province:'Málaga'});
 assert.equal(result?.kind,'existing');
});
test('una fecha distinta sigue requiriendo decisión del administrador',()=>{
 const result=classifyImportedRace(base,{title:'Trail Desafío La Capitana',date:'2027-01-18',location:'Rincón de la Victoria',province:'Málaga'});
 assert.equal(result?.kind,'review');
});
test('otra localidad o nombre distinto no se descarta como coincidencia exacta',()=>{
 assert.equal(classifyImportedRace(base,{...base,title:'Trail de Sierra Nevada'}),null);
 const result=classifyImportedRace(base,{...base,location:'Rincón de la Victoria Centro'});
 assert.equal(result?.kind,'review');
});
