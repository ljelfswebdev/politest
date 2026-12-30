# Operaciones y recuperación

## Rutas de la aplicación

| URL                                                                                          | Uso                                                                                   |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `/`, `/requisitos`, `/examenes-guardia-civil-pdf`, `/precios`                                | Portada, reglas, archivo de modelos y planes                                          |
| `/blog`, `/blog/[slug]`, `/como-practicar`                                                   | Artículos publicados y guía de ejercicios                                             |
| `/diagnostico`, `/gramatica`, `/gramatica/[slug]`                                            | Diagnóstico y lecciones                                                               |
| `/practicar`, `/practicar/[id]`, `/simulacros`, `/simulacros/[slug]`                         | Inicio y recuperación de práctica                                                     |
| `/intentos/[id]`, `/resultados/[id]`                                                         | Reproductor y correcciones del titular                                                |
| `/mi-cuenta`                                                                                 | Resumen, progreso, ejercicios, simulacros, errores, guardados, suscripción y perfil   |
| `/login`, `/registro`, `/verificar`, `/recuperar`, `/restablecer`                            | Identidad y recuperación                                                              |
| `/ayuda`, `/preguntas-frecuentes`, `/condiciones`, `/privacidad`, `/cookies`, `/aviso-legal` | Información y asistencia                                                              |
| `/contacto`, `/formularios/[id]`                                                             | Contacto y formularios activos                                                        |
| `/admin/menus`, `/admin/formularios`, `/admin/envios`, `/admin/alumnos`                      | Navegación, formularios, consultas privadas y acceso de alumnos                       |
| `/admin/paginas`, `/admin/paginas/portada`, `/admin/blog`, `/admin/ajustes`                  | Banners, páginas, recursos, artículos y exportación                                   |
| `/admin`, `/admin/login`                                                                     | Panel y acceso por correo y contraseña. El prefijo se configura mediante `ADMIN_PATH` |

## Datos

Consulta [Seguridad y recuperación](SEGURIDAD.md) para revisar sesiones, secretos, alertas, copias cifradas y respuesta a incidentes.

Mongoose reutiliza la conexión y restablece las promesas fallidas. Se usa el controlador MongoDB de la conexión para las colecciones y el control de versiones. Los documentos usan claves de texto y un contador `v`. El catálogo cambia de una vez mediante una actualización condicional. Un fallo puede dejar revisiones huérfanas sin exposición pública.

| Colección               | Datos y claves                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| users, sessions         | Correo normalizado único, referencias de cliente y suscripción únicas cuando existen, hash de contraseña, versión de sesión, zona y objetivos. Las sesiones expiran mediante TTL. En alumnos, `tierOverride` permite fijar el acceso manual y `tierChange` identifica el último cambio, la fecha y el administrador. Los datos de facturación se mantienen por separado. |
| attempts                | Índices por titular y fecha. Se congelan las preguntas, el orden, el criterio de evaluación, las respuestas y la revisión. Las sesiones de invitado duran hasta cuatro horas y los datos caducan a los 30 días. La selección gratuita nunca caduca.                                                                                                                      |
| site                    | El documento main contiene los grupos de campos, el diagnóstico privado y los destinatarios privados de cada formulario en `formRecipients`. La publicación comprueba la versión del documento.                                                                                                                                                                          |
| submissions             | Fecha, versión del formulario, aviso de privacidad, respuestas, consentimiento, lectura y estado del correo. El índice TTL sobre `expireAt` programa el borrado al cumplir doce meses.                                                                                                                                                                                   |
| posts                   | Artículos con claves de URL únicas, versiones y fecha de salida. El servidor filtra por estado y fecha.                                                                                                                                                                                                                                                                  |
| catalogues, revisions   | Punteros de borrador y publicación. Revisión por SHA-256, clave estable y fecha.                                                                                                                                                                                                                                                                                         |
| reports, imports, audit | Avisos por estado, cambios, usuario y revisión anterior. El puntero de auditoría del catálogo identifica la cadena confirmada.                                                                                                                                                                                                                                           |
| media                   | Imágenes públicas de portada, artículos y preguntas, clave de Cloudinary, autor y fecha. Se crea con la primera subida.                                                                                                                                                                                                                                                  |
| events, notifications   | Clave única del evento de Stripe y aviso de cobro fallido por factura.                                                                                                                                                                                                                                                                                                   |
| ratelimits              | Ventanas de solicitudes con TTL. No se utilizan para seleccionar el catálogo.                                                                                                                                                                                                                                                                                            |

Los resúmenes se calculan desde los intentos. Se cuentan blancos en el denominador y se separan las tareas abiertas. Las nuevas sesiones guiadas incluyen diez preguntas. Los intentos antiguos por mitades se agrupan por recorrido. Las pistas excluyen el intento de la tendencia sin ayuda. El repaso se programa por objetivo a 1, 3 y 7 días. El historial de cálculo está limitado a los últimos 10.000 intentos por alumno. La exportación incluye los datos del titular y las respuestas, sin claves de corrección. A escala mayor habrá que añadir paginación por cursor y resúmenes persistentes.

## Copia editorial

Descarga una exportación desde el panel de origen en **Settings → Export all content**. Valida el archivo privado con `npm run content:validate -- /ruta/Politest-Catalogue.json` y comprueba la base de destino con `npm run db:check`. En una base de preparación vacía utiliza `npm run db:restore -- /ruta/Politest-Catalogue.json`. El comando rechaza colecciones editoriales ocupadas y entornos de producción. No se ejecuta al arrancar el sitio. Si falla una escritura, verifica el estado y usa una nueva base vacía para repetir el procedimiento. Esta copia solo guarda las referencias a medios. Para una recuperación completa, utiliza las copias íntegras de la base y de los recursos en Cloudinary.

Usa una copia actual que incluya también los grupos de formularios, menús, contacto, cuenta y consentimiento. Los destinatarios y las consultas se excluyen de la exportación editorial. Tras restaurar, configura el destinatario de cada formulario en **Forms** antes de abrir la web. Mientras no haya un valor propio se usa `FORM_NOTIFICATION_EMAIL` y después `CONTACT_RECIPIENT_EMAIL`.

## Correo de formularios

El servidor valida los campos y guarda la consulta antes de intentar el envío. El aviso por Resend o SMTP contiene un enlace privado. Verifica que `NEXT_PUBLIC_SITE_URL` sea el dominio del sitio. Si hay un error, revisa la configuración y reintenta el aviso desde **Submissions**. Se permite reintentar un envío pendiente después de dos minutos. El destinatario se toma de la configuración vigente. Dos envíos de la misma solicitud con el mismo identificador y contenido se tratan como una única consulta.

## Suscripciones y acceso manual

El acceso Plus se puede asignar en Alumnos. Sin credenciales de Stripe, el formulario de interés recoge solicitudes con consentimiento. Sigue la [guía de Stripe](STRIPE.md) para verificar las tarifas, crear el destino de eventos y ensayar el pago antes de activar las suscripciones.

En **Páginas → Planes y precios** se editan los importes totales y las etiquetas. El ahorro se calcula frente a la cuota mensual durante el mismo periodo. El año debe costar menos que cuatro trimestres y el trimestre menos que tres meses por separado. La comprobación de lanzamiento contrasta los tres importes con las tarifas del servidor.

Las claves de precio de Stripe son `STRIPE_PRICE_ID` para un mes, `STRIPE_QUARTERLY_PRICE_ID` para tres meses y `STRIPE_ANNUAL_PRICE_ID` para un año. Deben corresponder a tarifas distintas del mismo producto en euros. Con ambas claves y los tres precios configurados, la venta se habilita en producción HTTPS. Para pausar nuevas ventas sin interrumpir el portal ni la conciliación, usa `POLITEST_LIVE=no` y vuelve a desplegar.

En producción configura el dominio HTTPS, correo y Cloudinary. Usa `npm run check:launch` con el entorno que quieras comprobar. El comando no envía correos, no sube archivos y no modifica registros. Comprueba la entrega en un buzón controlado y una subida de prueba por separado. Confirma que el aviso legal contiene los datos del titular correcto antes de la apertura.

## Marketing

El marketing permanece apagado por defecto. Sin `POLITEST_MARKETING=enabled` se pueden preparar borradores y descargar piezas, pero no se ejecutan tareas, solicitudes de IA, medición ni envíos de marketing, incluidos los de prueba. La baja de recordatorios sigue disponible. Para una futura activación hacen falta también el entorno de producción, el cron configurado y las tareas habilitadas y sin pausa en el panel.

En producción, la variable anterior habilita la infraestructura. El interruptor del panel sigue apagado hasta que un administrador confirme el inicio. «Reanudar e iniciar» levanta la pausa y activa las tareas en una sola operación con control de revisión. Detener impide nuevas tareas. Revisa las peticiones ya iniciadas antes de reintentar un envío.

La tarea diaria usa `GET /api/marketing/daily` con `Authorization: Bearer` y el valor de `CRON_SECRET`. Vercel la programa a las 07:15 UTC. Se reserva una ejecución por fecha de Madrid, incluida la del inicio inmediato. Se reutilizan borradores con la misma fecha y tipo. Se preparan carruseles diarios salvo los miércoles y sábados, reservados para reels. Los miércoles y viernes se proponen artículos, con un máximo de dos por semana. El viernes se guarda un resumen. Revisa los estados de error en el historial.

Al inicio y los lunes se buscan hasta diez entidades por tanda con fuentes web. Los lunes y jueves se preparan hasta tres seguimientos pendientes con permiso. Comprueba la fuente y el perfil antes de usar cada ficha. Registrar una entidad no autoriza el contacto. Documenta el permiso y la fecha en Colaboraciones. Revisa cada mensaje en Mensajes y confirma el envío por separado. Los códigos de entidad permiten atribución. Las comisiones y el presupuesto orientativo solo son estimaciones. No se compran anuncios, aplican descuentos ni procesan pagos desde Marketing.

Utiliza una clave exclusiva con escritura en Responses en `POLITEST_MARKETING_OPENAI_KEY`. Las solicitudes incluyen el tema, los datos públicos de la entidad o el fragmento de comentario para la respuesta. Revisa los datos antes de activar el servicio. Se reservan 0,10 USD por búsqueda o 0,02 USD por otra petición, con máximos de 0,50 USD al día y 10 USD al mes. Las solicitudes sin respuesta conservan la reserva. Si el coste calculado la supera, se pausa el servicio. Comprueba las tarifas y el límite independiente del proveedor.

El calendario se conserva en MongoDB. Producción y pruebas usan colecciones distintas. Descarga PNG y MP4 desde Campañas. Para publicar desde el panel se requieren una cuenta profesional de Instagram, `POLITEST_INSTAGRAM_TOKEN`, `POLITEST_INSTAGRAM_USER_ID` y acceso público a las piezas mediante enlaces temporales. Con la cuenta conectada se sincronizan métricas y comentarios. Las respuestas se revisan y publican manualmente. Aprueba cada pieza y confirma la publicación por separado. Ante un estado incierto, verifica primero el resultado en Instagram. Los artículos aprobados pasan al blog como borradores.

Los recordatorios están desactivados. Para habilitarlos se necesitan `POLITEST_REMINDERS=enabled`, el servicio de correo, las tareas habilitadas y la plantilla aprobada. El correo se limita a cuentas de alumno activas y verificadas que han dado su consentimiento. La retirada del consentimiento invalida los enlaces anteriores. Ninguna de estas opciones activa pagos ni publica en redes.

Se requiere permiso opcional adicional para atribuir visitas, sesiones, altas y solicitudes de Plus. Los eventos caducan a los 90 días. Las solicitudes de contacto y los registros de campaña no incluyen las respuestas de los tests. El archivo editorial contiene las plantillas y las piezas editadas. Se restauran como borradores para una nueva revisión. Conserva las copias de Atlas por separado para recuperar el historial, los contactos y las preferencias privadas.

## Incidencias

- Si `db:check` indica que la consulta DNS fue rechazada, verifica que la red pueda resolver SRV y TXT de Atlas. Revisa el acceso de red y los permisos sobre la base seleccionada. No publiques la URI en registros.
- Un conflicto de revisión devuelve 409. Recupera la versión actual antes de aplicar el cambio de nuevo. Una entrega repetida devuelve el resultado almacenado.
- Conserva copias de seguridad de toda la base. Comprueba la restauración en una base con nombre independiente antes de modificar el origen. No elimines las revisiones de los intentos históricos.
- Rota `AUTH_SECRET` para invalidar sesiones y enlaces existentes. Sustituye credenciales de pago y firma de forma coordinada con el endpoint correspondiente.
- Para integrar nuevos medios privados usa identificadores de recurso y entrega firmada ligada al acceso del alumno. No guardes claves, soluciones ni archivos de evaluación privados en `public`.
