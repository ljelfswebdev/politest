# Politest

Aplicación independiente para entrenar la prueba de inglés de acceso a la Escala de Cabos y Guardias de la Guardia Civil. Incluye simulacros puntuados, un archivo de exámenes, un itinerario acumulativo y ejercicios de refuerzo.

## Arranque

Usa Node 22.13 o posterior de la rama 22 para cubrir también el motor de ESLint. El mínimo de la aplicación es Node 22.12. El proyecto utiliza JavaScript, Next 16 App Router, React 19, Tailwind 4 y Mongoose.

1. Ejecuta `npm ci` desde una red con acceso al registro npm. En una copia nueva, parte de `.env.example` y crea `.env.local`. Conserva un archivo local existente.
2. Configura `MONGODB_URI`, `POLITEST_DATABASE=politest`, `NEXT_PUBLIC_SITE_URL=http://localhost:3000` y un `AUTH_SECRET` aleatorio de al menos 32 caracteres. Para generar uno usa `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`. No incluyas secretos en Git.
3. Ejecuta `npm run db:check` para verificar la conexión. Si ya existe el catálogo de Politest, usa esa base sin importar nada. Para una base nueva, descarga una copia privada desde **Settings → Export all content** en el panel de origen. Ejecuta `npm run db:restore -- /ruta/Politest-Catalogue.json` en preparación con las colecciones editoriales vacías. El comando verifica el formato y las revisiones antes de insertar.
4. Ejecuta `npm run dev` y abre [Politest](http://localhost:3000). El sitio necesita MongoDB para leer y publicar. No crea material en la primera visita. El sitio de alumnos utiliza el mismo control de acceso en desarrollo y producción. Para probar Plus, asigna el plan a una cuenta de alumno desde **Students** y usa otra ventana para iniciar sesión con ella. Las cuentas de equipo pueden revisar el material en **Lessons → Preview**.
5. Para probar sin red tras instalar las dependencias, `npm run dev:demo` sirve la aplicación en [127.0.0.1:3011](http://127.0.0.1:3011). La consola muestra credenciales aleatorias de equipo. La demostración utiliza registros sintéticos. Con la variable de entorno `POLITEST_TEST_SNAPSHOT` puedes indicar la ruta absoluta de una copia privada de contenido. Las sesiones, los intentos y las ediciones se eliminan al cerrar el proceso. El correo y los pagos permanecen desactivados. Detén otros procesos de Next que usen el mismo directorio de compilación.

## Publicación de la edición Guardia Civil

Conserva el JSON privado fuera del repositorio. Contiene las soluciones. El despliegue del código no importa contenido ni inicia las migraciones. Para una instalación vacía usa el procedimiento de restauración. Para actualizar la instalación del 14 de diciembre, el comando de administración verifica la huella de origen antes de publicar la edición.

```sh
export POLITEST_TEST_SNAPSHOT=/ruta/privada/Politest-Guardia-Civil.json
npm run content:validate
npm run db:publish -- "$POLITEST_TEST_SNAPSHOT"
npm run db:publish -- "$POLITEST_TEST_SNAPSHOT" --apply
```

La primera ejecución de `db:publish` solo consulta MongoDB. Con `--apply` usa una transacción y requiere un clúster con soporte de transacciones. Conserva las revisiones anteriores, archiva los artículos retirados, guarda las referencias de la edición anterior en auditoría y no toca usuarios, intentos, cobros, formularios ni destinatarios. Si se detectan cambios editoriales desde la copia de origen, la publicación se interrumpe sin sustituirlos. Revisa las diferencias antes de preparar otra edición. El catálogo completo no se carga en el importador de lecciones.

## Administración

Para crear el primer administrador en desarrollo, configura `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL` y `SEED_ADMIN_PASSWORD`. Ejecuta `npm run admin:bootstrap` una vez. Las variables solo se utilizan para crear la cuenta. Cambiar el archivo después no modifica la contraseña en MongoDB.

Entra por `/admin` o `/admin/login` con correo y contraseña. Si cambias `ADMIN_PATH`, ambos enlaces utilizarán ese nuevo prefijo. Consulta [la guía editorial](docs/ADMIN.md) y [la cobertura de contenido](docs/CONTENIDO.md). El panel permite editar el contenido sin recompilar. Los cambios de portada y páginas se publican directamente. Las lecciones, los simulacros y los perfiles de examen tienen revisión editorial.

| Ruta del panel | Qué se edita |
| --- | --- |
| [Pages](http://localhost:3000/admin/paginas) | Portada con banners independientes para invitados y alumnos, contacto, acceso, pie, listados, planes, requisitos, textos legales, consentimiento, ayuda, guía y diagnóstico |
| [Menus](http://localhost:3000/admin/menus) | Crear y ordenar menús y asignarlos a la cabecera, el móvil y el pie |
| [Forms](http://localhost:3000/admin/formularios) | Campos, orden, destinatario privado por formulario, consentimiento y mensaje de confirmación |
| [Submissions](http://localhost:3000/admin/envios) | Consultas recibidas, estado de lectura y reintento de avisos fallidos |
| [Students](http://localhost:3000/admin/alumnos) | Acceso manual a Plus o al plan gratuito y vuelta al modo automático |
| [Lessons](http://localhost:3000/admin/temario) | Explicaciones, bloques, contenidos bilingües, preguntas y banco de práctica |
| [Mock exams](http://localhost:3000/admin/simulacros) y [Exams](http://localhost:3000/admin/certificados) | Simulacros, reserva, motivos de las respuestas y formato del examen |
| [Blog](http://localhost:3000/admin/blog) | Artículos, portadas y fechas de publicación en hora de Madrid |
| [Settings](http://localhost:3000/admin/ajustes) | Estado de servicios y exportación editorial |

Conserva el JSON fuera del proyecto. Contiene las soluciones. No incluye las cuentas, los intentos, las consultas, los buzones de notificación, las claves de los servicios ni los archivos binarios de Cloudinary. El repositorio contiene los componentes, los controles de interfaz, los recursos gráficos predeterminados y las reglas de la aplicación. Las pruebas aisladas crean registros sintéticos en memoria.

## Configuración de servicios

| Servicio | Configuración |
| --- | --- |
| MongoDB | Una base por entorno. El nombre debe ser `politest` o empezar por `politest_` o `politest-`. Evita compartir el usuario de base de datos entre entornos. |
| Correo | Resend usa `RESEND_API_KEY` y `RESEND_FROM_EMAIL`. Utiliza un remitente verificado. Si faltan, se admite Nodemailer con `SMTP_URL` y `SMTP_FROM`. En **Forms → Notification email** elige un buzón privado por formulario y publica los cambios. Si aún no se ha configurado, se usa `FORM_NOTIFICATION_EMAIL` y, en su defecto, `CONTACT_RECIPIENT_EMAIL`. Solo configura `SUPPORT_EMAIL` si quieres publicar una dirección de contacto. La demostración y la verificación automática no envían mensajes. |
| Imágenes | Se incluyen la portada y la secuencia ilustrada en WebP. En Portada y en Blog se pueden subir imágenes a `politest/portada` con las credenciales de Cloudinary. El preset es opcional. No utilices esta función para audio privado ni para contenido restringido. |
| Previsualización | `SITE_ACCESS_REQUIRED=1` y `SITE_ACCESS_SHA256` con el SHA-256 hexadecimal de usuario, dos puntos y contraseña. La vista previa de Vercel requiere ese control. El webhook lleva su propia firma y la tarea de conciliación exige un token. |
| Suscripciones | Consulta [configuración y recuperación](docs/OPERACIONES.md). Mantén `POLITEST_LIVE=no` durante las pruebas. |

## Comprobaciones

Por defecto, la integración continua utiliza datos sintéticos sin conectar con Atlas. Para revisar la copia de una instalación, ejecuta `npm run content:validate -- /ruta/Politest-Catalogue.json`. Antes de la batería completa o de generar el informe visual, define `export POLITEST_TEST_SNAPSHOT=/ruta/Politest-Catalogue.json` en la misma terminal. Las pruebas del inventario completo comprueban los recuentos y las rutas de la edición documentada. Actualiza las expectativas si cambia el catálogo.

- `npm run verify` ejecuta lint, formato, comprobación de JavaScript con JSDoc, validación del banco, pruebas con cobertura y compilación de producción.
- `npm run verify:integration` también recorre las rutas compiladas con almacenamiento aislado y solicitudes HTTP en memoria.
- `npm run qa:visual` crea `reports/Politest-QA.html` a partir de la compilación actual. Incluye estados de invitado, alumno gratuito, Plus, cancelación y administración. Las vistas son estáticas y los controles se prueban en la aplicación.
- `npm run check:launch` muestra qué falta antes de una apertura comercial. Quedan pendientes la revisión editorial y la legal.
- `npm run build` y `npm start` ejecutan la versión compilada.

Para el mapa de rutas, los datos y las pruebas consulta [Operaciones](docs/OPERACIONES.md) y [QA](docs/QA.md).
