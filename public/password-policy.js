// Política de contraseñas compartida por el navegador y el servidor.
const blocked = new Set([
  '1234567890','123456789012345','0123456789','0123456789012345',
  'password','password123','password123456','password123456789',
  'contrasena','contraseña','contrasena123','contraseña123',
  'admin123456','qwerty123456','qwertyuiop','qwertyuiop12345',
  'abc123456789','bienvenido123','trailrunningmalaga','trailrunningmalaga2027',
  'malaga123456789','000000000000000','111111111111111'
]);
const normalize = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g, '');

export function passwordChecks(password, dni='') {
  const value = String(password ?? '');
  const compact = normalize(value);
  const digits = String(dni ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const personal = Boolean(digits && (compact.includes(digits.toLowerCase()) || compact.includes(digits.slice(0,8).toLowerCase())));
  const sequences = ['0123456789','9876543210','abcdefghijklmnopqrstuvwxyz','zyxwvutsrqponmlkjihgfedcba','qwertyuiop','poiuytrewq'];
  const sequenceOnly = sequences.some(seq => seq.includes(compact) || (compact.length>=8 && compact.includes(seq.slice(0,8))));
  const weak = blocked.has(compact) || /(.)\1{5,}/u.test(value) || /^(.{1,4})\1{3,}$/u.test(value) || sequenceOnly ||
    /^(?:1234|abcd|qwer|qwerty|password|contrasena|contraseña|admin|malaga)[a-z0-9]*$/i.test(compact);
  return [
    {id:'length',passed:value.length>=8 && value.length<=128,label:'Entre 8 y 128 caracteres'},
    {id:'uppercase',passed:/\p{Lu}/u.test(value),label:'Al menos una letra mayúscula (A-Z)'},
    {id:'lowercase',passed:/\p{Ll}/u.test(value),label:'Al menos una letra minúscula (a-z)'},
    {id:'number',passed:/[0-9]/u.test(value),label:'Al menos un número (0-9)'},
    {id:'symbol',passed:/[^\p{L}\p{N}\s]/u.test(value),label:'Al menos un carácter especial (por ejemplo, !, @, # o ?)'},
    {id:'common',passed:!weak && Boolean(value),label:'Evitar contraseñas comunes, secuencias y repeticiones'},
    {id:'personal',passed:!personal,label:'No incluir tu DNI o NIE'}
  ];
}
export function passwordError(password,dni='') {
  return passwordChecks(password,dni).filter(check=>!check.passed).map(check=>check.label).join('. ');
}
