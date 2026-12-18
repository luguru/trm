# Historial de cambios · Trail Running Málaga

Resumen consolidado y **sin fechas** de las mejoras incluidas en el estado actual del proyecto. Los apartados están agrupados por funcionalidad, en lugar de dividirse en documentos de revisión independientes.

## Base de la plataforma

- Portal responsive con HTML, CSS moderno, JavaScript modular, Node.js y SQLite persistente.
- Separación entre permisos de administradores y socios, sesiones autenticadas y endpoints protegidos.
- Correcciones de persistencia, refresco de vistas, gestión de mensajes y formularios modales; reducción de errores por referencias a formularios tras peticiones asíncronas.
- Mejoras de coherencia visual, caché de recursos y validaciones en cliente y servidor.

## Usuarios, acceso y perfiles

- Directorio completo de socios en Administración con estados de activación y gestión de altas.
- Activación por DNI/NIE autorizado, código de un solo uso y correo transaccional; reemisión de códigos y controles para impedir cambios sobre cuentas no autorizadas.
- Integración de envío con Resend, manejo de fallos del proveedor y configuración de certificados corporativos para el entorno de desarrollo.
- Edición de nombre, email y rol; eliminación con confirmación, revocación del acceso y tratamiento de datos dependientes.
- Política de contraseña: mínimo 8 caracteres, mayúscula, minúscula, número y carácter especial; bloqueo de patrones triviales y datos personales, con ayuda visual inmediata.
- «Mi perfil» editable con avatar, localidad, descripción, redes sociales y enlaces Wikiloc/Strava; contacto opcional con otros socios y control de visibilidad del email.
- Retirada de la preferencia global de coche del perfil: ahora se guarda por carrera.

## Calendario y participación

- Calendario y listado de carreras, con estados aprobada, pendiente y rechazada correctamente diferenciados.
- Propuestas de carreras por socios con revisión, edición, aprobación y rechazo en Administración; edición y eliminación de carreras ya existentes.
- Provincia y localidad dependientes de un catálogo de municipios; límites de distancia (999 km) y desnivel (9999 m), validación de datos y enlace obligatorio a la carrera.
- Formulario de propuesta y edición unificado visualmente: ayuda geográfica bajo selectores, modalidades agrupadas y acción de añadir distancia más discreta.
- Una sola carrera con varias modalidades y sus distancias/desniveles; selección de modalidad al apuntarse y protección de modalidades con inscritos.
- Inscripciones modificables, listado de compañeros y oferta de coche definida individualmente para cada carrera.
- Propuesta de corrección de datos de una carrera por socios, revisión y decisión administrativa, protección frente a cambios desactualizados y conservación de inscripciones.
- Carreras celebradas antes de la fecha actual ocultas del calendario habitual; los registros históricos no se eliminan automáticamente.
- Etiquetas comerciales de fuentes eliminadas de la interfaz, conservando enlaces a fichas externas.

## Importación y control de calidad

- Importación de carreras desde CSV y sincronización de eventos de Andalucía a partir de listados públicos externos.
- Extracción de enlaces absolutos y relativos, exploración por provincias y municipios, seguimiento de progreso y ejecución sin bloquear una sola petición HTTP.
- Control de sincronización, detección de problemas de conexión y estructura del sitio externo, recuentos de fichas encontradas/procesadas e incidencias.
- Detección de ediciones diferentes por año y exclusión de carreras cuya fecha ya pasó; comparación en zona horaria española.
- Normalización de títulos, localidades, provincias y variantes de nombres para evitar duplicados al combinar carreras importadas y propuestas manualmente.
- Separación entre carreras existentes, coincidencias externas para revisión y duplicados internos; coincidencias exactas omitidas sin generar avisos repetidos.
- Conservación de carreras, cambios administrativos e inscripciones ante sincronizaciones y casos de conflicto; no se fusionan registros automáticamente.

## Mi espacio

- Agenda «Mis próximas carreras» con próximas inscripciones, modalidad, número de asistentes y disponibilidad de coche.
- Portada reorganizada en dos áreas independientes: Calendario de carreras y Las 12 Cimas, cada una con sus estadísticas y enlaces.
- Secciones de carreras próximas y carreras inscritas coordinadas en escritorio y adaptadas al móvil.
- Tarjeta del reto más compacta y progreso del pasaporte junto a las estadísticas de cimas.

## Reto Las 12 Cimas

- Incorporación de las 12 cumbres, sus fichas y la información del dossier oficial.
- Subida de evidencias, tracks y publicaciones etiquetadas; moderación por administradores y seguimiento de estados.
- Rutas de Wikiloc y aportaciones de socios, conteo de cimas completadas y reconocimiento por rangos.
- Cuenta atrás hasta la clausura de noviembre y funciones para compartir cimas validadas.

## Calidad y mantenimiento

- Ampliación progresiva de pruebas automatizadas de API, permisos, formularios, importación, socios, perfiles, inscripciones, correcciones y persistencia.
- Migraciones no destructivas previstas para perfiles, email, modalidades y correcciones de carreras.
- Unificación documental en `README.md` y `CHANGELOG.md`; retirada de notas históricas de revisiones individuales.
- Refuerzo de exclusiones de Git para secretos, datos persistentes, medios privados, certificados, copias de seguridad y artefactos temporales.

## Límites actuales

- La sincronización de sitios externos puede quedar incompleta si sus listados o HTML cambian; hay que verificar datos y permisos de reutilización.
- La entrega de correos requiere un proveedor correctamente configurado y no equivale a recepción garantizada.
- No hay una auditoría de seguridad, accesibilidad y despliegue de producción concluida.
- El pasaporte oficial personalizado sigue siendo gestionado por el club.
