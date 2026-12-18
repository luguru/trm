# Trail Running Málaga · Portal de socios

Aplicación web privada del Club Trail Running Málaga para gestionar socios, carreras y el reto **Las 12 Cimas de Málaga: Del Mar a la Maroma**. Incluye interfaz responsive en HTML, CSS moderno y JavaScript, servidor Node.js y base de datos SQLite.

> **Estado del proyecto:** aplicación en desarrollo. No se considera auditada para producción ni certificada para almacenar datos personales sensibles. La sincronización externa depende de la estructura y disponibilidad del sitio de origen, y debe utilizarse de acuerdo con sus condiciones.

## Requisitos y puesta en marcha

- **Node.js 24 LTS o posterior recomendado** (el proyecto declara compatibilidad con Node.js >=22.13; la utilización de certificados del sistema requiere una versión de Node compatible).
- No requiere `npm install`: utiliza módulos nativos de Node.js.
- Para enviar correos de activación, una cuenta y credenciales de **Resend**, con remitente autorizado.

```bash
cp .env.example .env
# Edita .env con tus datos de administración, URL del sitio y configuración de correo.
npm start
```

Abre `http://127.0.0.1:3000` (o el `HOST` y `PORT` configurados). El servidor crea la base de datos en `data/` al iniciarse. Para ejecutar las pruebas automatizadas:

```bash
npm test
```

### Variables de configuración

Se documentan en `.env.example`. Las principales son:

| Variable | Uso |
| --- | --- |
| `HOST`, `PORT` | Dirección y puerto del servidor local. |
| `APP_ORIGIN` | Origen de la web; debe coincidir con la URL utilizada, incluido esquema y puerto. En producción, HTTPS. |
| `TRM_ADMIN_DNI`, `TRM_ADMIN_NAME`, `TRM_ADMIN_PASSWORD` | Datos del primer administrador. Se aplican solo al crear esa cuenta; cambiarlos después **no restablece** la contraseña existente. |
| `TRM_MAIL_API_KEY`, `TRM_MAIL_FROM` | Credenciales y remitente del correo transaccional de activación. |
| `TRM_MAIL_API_URL` | Endpoint alternativo para pruebas de integración de correo. |
| `TRM_SOCIALTRAIL_AUTO_SYNC` | `1` para activar sincronización periódica con el servidor en ejecución; `0` para desactivarla. |
| `TRM_SOCIALTRAIL_DELAY_MS` | Pausa entre consultas del importador. |
| `TRM_DB_PATH`, `TRM_MEDIA_DIR` | Rutas opcionales para base de datos y evidencias. |

**Certificados corporativos:** `npm start` incluye `NODE_USE_SYSTEM_CA=1` en `package.json` para equipos macOS con inspección TLS corporativa (p. ej., Zscaler). Requiere una versión compatible de Node.js. No uses `NODE_TLS_REJECT_UNAUTHORIZED=0`. En otros sistemas o despliegues revisa esa configuración antes de publicar.

**Nunca subas `.env`, claves de API, contraseñas, bases de datos reales, adjuntos privados, copias de seguridad ni certificados privados a GitHub.** `.env.example` solo contiene ejemplos: reemplaza siempre los valores de administración al configurar una instalación.

## Funcionalidades

### Acceso, socios y perfiles

- Acceso con DNI/NIE y contraseña; roles `admin` y socio.
- El administrador registra socios, gestiona roles, edita y elimina cuentas y puede reenviar códigos de activación al correo del socio. Los códigos de un solo uso no se muestran como texto recuperable.
- Primer acceso mediante DNI y código recibido por correo; creación de contraseña con verificación de longitud mínima, mayúsculas, minúsculas, número, símbolo, bloqueo de contraseñas frecuentes y comprobación del DNI.
- Directorio de socios para administración; fichas sociales visibles solo con sesión, con foto, localidad, biografía y enlaces voluntarios a Wikiloc, Strava y redes sociales. El email solo se comparte con autorización; el DNI no es público.
- La preferencia para ofrecer coche **pertenece a cada inscripción en una carrera**, no al perfil general.

### Carreras

- Vista calendario y lista; próximas carreras aprobadas, fichas individuales y enlace a la ficha original sin mostrar etiquetas comerciales de origen en las tarjetas.
- Una carrera puede tener múltiples modalidades, cada una con su distancia y desnivel. Se presenta una única entrada por carrera.
- Los socios eligen modalidad al apuntarse, pueden ofrecer coche, modificar su inscripción, ver a otros asistentes y consultar sus perfiles.
- Formularios de propuesta y edición: nombre, fecha, provincia, localidad del catálogo, modalidades (distancia hasta 999 km, desnivel hasta 9999 m) y **enlace a la carrera obligatorio**. La fuente técnica se deduce de la URL.
- Las propuestas de socios pasan por aprobación. Administración puede revisar, modificar, aprobar, rechazar y eliminar carreras; los cambios y las bajas se controlan para preservar o avisar a los inscritos según corresponda.
- Desde «Me apunto» un socio puede proponer una **corrección** de una carrera publicada, sin apuntarse; administración la aprueba o rechaza. Los cambios no afectan al calendario hasta su aprobación.
- Importación manual CSV y sincronización automatizada de carreras desde el catálogo público de Social Trail en Andalucía: exploración territorial y municipal, exclusión de eventos pasados, control de duplicados, coincidencias que necesitan revisión y monitorización de progreso. Las fichas externas no sustituyen automáticamente los datos editados por administradores.
- Carreras celebradas antes de hoy no se muestran en el calendario habitual, aunque se conservan en la base de datos.

### Mi espacio

- Panel organizado en **Calendario de carreras** (carreras en el horizonte, mis próximas carreras, inscripciones y coche) y **Las 12 Cimas** (indicadores de progreso y pasaporte).
- El acceso al reto utiliza una tarjeta compacta para no ocupar excesivo espacio.

### Las 12 Cimas de Málaga

Basado en el dossier oficial para la temporada **enero–finales de noviembre de 2027**. El orden es libre y no hay obligación de completar todas las cimas.

Cumbres incluidas: El Santo (425 m), Pico San Antón (508 m), Pico Alcuza (543 m), Monte Jabalcuza (679 m), Monte Calamorro (771 m), Pico Matanza (774 m), Pico de Mijas–La Bola (1.150 m), Pico La Concha (1.215 m), Pico El Grajo (1.293 m), Pico Cielo (1.508 m), El Torrecilla (1.919 m) y La Maroma (2.066 m).

- Cada socio presenta foto, track GPS, publicación etiquetada y fecha para solicitar validación; un administrador aprueba o rechaza las evidencias.
- Ficha por cima, número de participantes validados, rutas de Wikiloc y de socios, cuenta atrás y opción de compartir logros.
- Rangos del pasaporte: **Boquerón (3), Espeto (6), Biznaga (9), Leyenda Espetera (12)**.
- El dossier no fija un día exacto de cierre; la aplicación propone inicialmente **30/11/2027**, sujeto a confirmación o ajuste por administración.
- No genera el diseño interior reservado del pasaporte oficial ni sustituye su emisión por el club.

## Operación y mantenimiento

- **Actualizar el código sin perder registros:** detén el servidor, respalda `.env` y `data/`, actualiza los archivos del código y reinicia. La inicialización realiza las migraciones previstas en SQLite. Nunca sustituyas la base de datos real por una de prueba.
- **Pruebas:** `npm test` comprueba rutas API, permisos, socios, carreras, modalidades, importación, correcciones, persistencia y algunas regresiones de interfaz. No reemplaza pruebas de navegador real, accesibilidad y seguridad.
- **Sincronización externa:** ejecuta desde Administración y revisa los contadores de importados, existentes, coincidencias por revisar y fallos. El total de fichas descubiertas puede incluir referencias repetidas y no equivale a carreras publicables. Las solicitudes dependen del sitio externo; verifica permisos de reutilización y sus cambios de estructura.
- **Catálogo municipal:** `sh scripts/update-municipios.sh` permite refrescar la copia local si la descarga automática no funciona.
- **Copias de seguridad:** conserva fuera del repositorio la base de datos, evidencias y la configuración secreta. Ensaya la restauración antes de usar el sistema con usuarios reales.

## Estructura del proyecto

```text
public/                 HTML, CSS, JS y recursos gráficos públicos
server.js               Servidor HTTP, API, autenticación y almacenamiento
socialtrail.js          Descubrimiento y análisis de páginas de carreras
locations.js            Provincia/municipio y validación geográfica
race-identity.js        Normalización y comparación de carreras
scripts/                 Herramientas operativas
tests/                  Pruebas automáticas y fixtures
.env.example            Plantilla de configuración sin credenciales reales
.gitignore              Exclusión de datos locales y secretos
README.md               Guía única de proyecto
CHANGELOG.md            Historial funcional consolidado
```

## Seguridad y publicación

Antes de desplegar para socios reales: configurar HTTPS, remitente de correo verificado, copias de seguridad, registros y monitorización, política de privacidad y protección de datos, gestión segura de sesiones, recuperación de contraseñas y auditoría de permisos/dependencias. Revisar además accesibilidad y pruebas en dispositivos. La sincronización externa no tiene garantía de cobertura total ni sustituye la verificación de cada evento.

El archivo `CHANGELOG.md` recoge de forma unificada los cambios ya incorporados, sin fechas ni documentos de revisión separados.
