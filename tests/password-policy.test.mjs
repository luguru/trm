import {test} from 'node:test';
import assert from 'node:assert/strict';
import {passwordChecks,passwordError} from '../public/password-policy.js';

test('la contraseña exige 8 caracteres y mezcla de tipos',()=>{
  assert.equal(passwordError('Rio!2027','12345678Z'),'');
  assert.equal(passwordError('Ana-pass-2027!!','12345678Z'),'');
  for(const pw of ['abc','1234567890','123456789012345','Password1','PASSWORD1!','password1!','Password!','Password1','11111111A!a','Qwerty123!','Clave!12345678Z']) {
    assert.notEqual(passwordError(pw,'12345678Z'),'',`Debería rechazar ${pw}`);
  }
  assert.deepEqual(passwordChecks('Rio!2027').filter(x=>!x.passed),[]);
  assert.match(passwordError('Clave!12345678Z','12345678Z'),/DNI/);
  assert.ok(passwordChecks('rio2027').some(c=>c.id==='uppercase'&&!c.passed));
  assert.ok(passwordChecks('Rio!aaaa').some(c=>c.id==='number'&&!c.passed));
});
