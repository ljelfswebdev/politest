# Seguridad y recuperación de ClaveGC

## Antes de desplegar

- El cambio de formato de sesión invalida las cookies anteriores, incluidas las de invitado. Avisa a los alumnos para que terminen sus ejercicios. Los intentos asociados a una cuenta siguen en MongoDB. Los intentos de invitado anteriores no se podrán reclamar.
- Verifica el envío desde Resend o SMTP. El registro y la recuperación devuelven el mismo mensaje exista o no la cuenta. Tras el registro se inicia sesión desde el enlace de acceso. El correo verificado permite cambiar la contraseña desde el perfil, descargar datos, contactar con soporte y acceder al panel si el rol lo permite. La recuperación por correo sigue disponible.
- Las contraseñas nuevas admiten de 15 a 256 caracteres y se guardan con scrypt. Se conservan los hashes bcrypt anteriores. En producción, el servidor consulta [Pwned Passwords](https://haveibeenpwned.com/API/v3#SearchingPwnedPasswordsByRange) con los primeros cinco caracteres del resumen hexadecimal y solicita respuestas con relleno. Si falla la consulta, se rechaza el cambio o el alta y se puede seguir iniciando sesión.
- Las claves de acceso opcionales del equipo se registran en Perfil o Ajustes. Usa siempre el mismo dominio HTTPS que en `NEXT_PUBLIC_SITE_URL`. El cambio de contraseña o de rol elimina las claves registradas. Las operaciones sensibles del panel siguen requiriendo confirmar la contraseña. No hay segundo factor.
- Revisa en el panel los textos de registro, privacidad y cookies. Comprueba el procedimiento con una cuenta de prueba y el flujo de baja antes del lanzamiento.

## Entornos y secretos

Configura credenciales diferentes por entorno. No copies los secretos de producción en las vistas previas. Una vista previa requiere `SITE_ACCESS_SHA256` y una base con prefijo `politest_preview` o `politest-preview`. Usa datos sintéticos. En Atlas limita el acceso de red a la salida del alojamiento, verifica el cifrado de disco y TLS, y usa una cuenta de aplicación exclusiva para esta base con permisos de lectura, escritura e índices. Utiliza otro usuario de solo lectura para las copias. Revisa los permisos y los registros de acceso trimestralmente.

El inventario de nombres está en [.env.example](../.env.example). Genera valores independientes aleatorios de al menos 32 bytes para `AUTH_SECRET` y `CRON_SECRET`. Elimina `SEED_ADMIN_*` tras crear el administrador y mantén `TEST_*` fuera de producción. Limita las claves de Cloudinary a los recursos del proyecto y las de correo al dominio de envío. Mantén las credenciales de marketing y cobros ausentes si no se usan. Comprueba que los proveedores registren las rotaciones y revoca las credenciales antiguas tras validar las nuevas.

Vercel proporciona la dirección de cliente. En otro alojamiento solo activa `TRUST_PROXY=1` si el proxy sobrescribe las cabeceras de dirección y el origen directo está cerrado. Sin ese proxy, el servidor de producción comparte un único límite por operación. Ante un fallo de MongoDB, las rutas limitadas dejan de admitir solicitudes.

## Sesiones y conservación

- El invitado puede cerrar sesión desde el pie. Su sesión caduca al cerrar el navegador o en un máximo de cuatro horas. MongoDB elimina los intentos y avisos de invitado al cabo de 30 días. Al entrar como alumno se asocian los ejercicios de la sesión de invitado activa.
- Las sesiones de alumno duran 30 días y las de equipo ocho horas, con un máximo de 30 minutos sin solicitudes autenticadas. El servidor comprueba la caducidad y los permisos en cada petición. El perfil permite revocar una sesión o todas. Cambiar el rol o la contraseña invalida las sesiones anteriores.
- Los avisos nuevos de usuarios registrados y las consultas tienen una retención de un año. Las señales de campaña y los registros de seguridad caducan a los 90 días. Los índices TTL se aplican a documentos con fecha de caducidad. Revisa por separado la eliminación de registros anteriores que carezcan de fecha.
- La baja elimina el perfil, sesiones, intentos, avisos, retos y registros vinculados de recordatorios. Las consultas anónimas, las copias históricas y los datos de terceros requieren revisar el caso por separado. Antes de admitir menores, revisa los plazos, consentimiento y procedimiento de supresión con el responsable de privacidad.

## Copias cifradas

Activa copias automáticas y recuperación a un instante en Atlas si el plan lo permite. El recurso adicional [security-backup.sh](../scripts/security-backup.sh) ejecuta [mongodump](https://www.mongodb.com/docs/database-tools/mongodump/) y envía el archivo directamente a [restic](https://restic.readthedocs.io/en/stable/040_backup.html). No escribe un volcado en claro. Excluye sesiones, retos y contadores temporales. Un volcado lógico mientras hay escrituras puede reflejar distintos instantes. Para recuperar un punto consistente usa las instantáneas de Atlas o una ventana sin escrituras.

1. En un equipo privado instala MongoDB Database Tools y restic con soporte para `--stdin-from-command`. Define `POLITEST_DATABASE`, `POLITEST_DUMP_CONFIG` (ruta absoluta al YAML privado con la opción `uri`), `RESTIC_REPOSITORY` y `RESTIC_PASSWORD_FILE`. Usa un destino dedicado fuera del repositorio y custodia la clave por separado. Restringe ambos ficheros al usuario del proceso. Inicializa el destino vacío una sola vez con `restic init`.
2. Programa el comando de copia cada día en el equipo de respaldo. Por ejemplo, en el crontab privado que carga esas variables, usa `30 2 * * * /bin/bash /ruta/politest/scripts/security-backup.sh backup`. Alerta si devuelve error o si la última copia tiene más de 26 horas. Define la retención en el destino y protege las versiones frente al borrado.
3. Cada trimestre ejecuta `restic check --read-data` y arranca una instancia de prueba de MongoDB aislada, accesible únicamente por la interfaz local. Con `POLITEST_DRILL_PORT` apuntando a esa instancia ejecuta `bash scripts/security-backup.sh drill`. El script restaura en una base de nombre nuevo. Comprueba cuentas, recuentos, índices, publicaciones, revisiones y ausencia de sesiones. No conectes esa restauración a servicios de correo ni pagos. Destruye el entorno de prueba al terminar. Documenta la duración, fecha y responsable.
4. Guarda los recursos de Cloudinary aparte. La copia editorial del panel contiene respuestas y debe permanecer fuera del repositorio. Nunca uses una exportación editorial como copia completa de cuentas.

## Seguimiento e incidentes

Configura `SECURITY_ALERT_EMAIL` como buzón privado vigilado. En su ausencia se usa `CONTACT_RECIPIENT_EMAIL`. El contacto público en `/.well-known/security.txt` usa `SECURITY_CONTACT_EMAIL`, después `SUPPORT_EMAIL` y finalmente el formulario de contacto. Mantén separados los buzones públicos y privados.

El registro `securityEvents` incluye hora UTC en milisegundos, operación, resultado, identificadores internos y rol. No exportes las consultas ni los datos de autenticación a analítica. Configura alertas de gasto, tráfico, denegaciones, errores 5xx y actividad inusual en Atlas y Vercel. Revisa los resultados de Bot Protection en modo Log antes de activar desafíos que puedan afectar a webhooks o tareas. Mantén las vistas previas privadas. Restringe las publicaciones de producción a responsables autorizados.

El flujo de GitHub comprueba la portada cada 15 minutos y admite cambiar el dominio con la variable `POLITEST_MONITOR_URL`. Activa las notificaciones de fallo y la función de análisis de código para CodeQL. Protege `main` con revisión, verificaciones obligatorias y sin envíos forzados. Revisa Dependabot y las integraciones trimestralmente. Encarga una prueba independiente antes de ampliar significativamente el servicio.

Los pagos siguen desactivados. La conciliación diaria a las 05:20 UTC solo informa de ese estado. Antes de habilitar pagos verifica el secreto y la entrega del webhook, el producto, el precio, la configuración del portal y los resultados del cron. Las devoluciones y disputas se marcan para revisión humana y generan alerta. Comprueba en Stripe la factura y el periodo afectado antes de modificar el acceso.

1. Ante un incidente, registra hora y alcance, conserva evidencias mínimas con acceso restringido y avisa al responsable. Si es necesario, activa `POLITEST_MAINTENANCE=1` y vuelve a desplegar. Se devolverá 503 salvo al webhook firmado de Stripe.
2. Revoca primero la credencial afectada en su proveedor si hay explotación activa. Rota los secretos, revisa privilegios, accesos y descargas. Rotar `AUTH_SECRET` invalida cookies y enlaces pendientes. Para una cuenta concreta revoca sus sesiones y revisa sus claves de acceso.
3. Determina qué personas, sistemas y datos se vieron afectados. Documenta riesgos, posibles consecuencias y medidas tomadas. Solicita al responsable de privacidad que evalúe las comunicaciones a afectados y autoridades, sus plazos y la decisión adoptada.
4. Corrige la causa, prueba en aislamiento, ejecuta `npm run verify:integration`, devuelve el modo de mantenimiento a cero y despliega. Confirma los registros, la entrega de avisos y los accesos. Anota acciones pendientes y responsables.
