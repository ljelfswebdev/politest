# Operaciones y recuperación

## Rutas de la aplicación

| URL | Uso |
| --- | --- |
| `/`, `/requisitos`, `/examenes-guardia-civil-pdf`, `/precios` | Portada, reglas, archivo de modelos y planes |
| `/blog`, `/blog/[slug]`, `/como-practicar` | Artículos publicados y guía de ejercicios |
| `/diagnostico`, `/gramatica`, `/gramatica/[slug]` | Diagnóstico y lecciones |
| `/practicar`, `/practicar/[id]`, `/simulacros`, `/simulacros/[slug]` | Inicio y recuperación de práctica |
| `/intentos/[id]`, `/resultados/[id]` | Reproductor y correcciones del titular |
| `/mi-cuenta` | Resumen, progreso, ejercicios, simulacros, errores, guardados, suscripción y perfil |
| `/login`, `/registro`, `/verificar`, `/recuperar`, `/restablecer` | Identidad y recuperación |
| `/ayuda`, `/preguntas-frecuentes`, `/condiciones`, `/privacidad`, `/cookies`, `/aviso-legal` | Información y asistencia |
| `/contacto`, `/formularios/[id]` | Contacto y formularios activos |
| `/admin/menus`, `/admin/formularios`, `/admin/envios`, `/admin/alumnos` | Navegación, formularios, consultas privadas y acceso de alumnos |
| `/admin/paginas`, `/admin/paginas/portada`, `/admin/blog`, `/admin/ajustes` | Banners, páginas, recursos, artículos y exportación |
| `/admin`, `/admin/login` | Panel y acceso por correo y contraseña. El prefijo se configura mediante `ADMIN_PATH` |

## Datos

Mongoose reutiliza la conexión y restablece las promesas fallidas. Se usa el controlador MongoDB de la conexión para las colecciones y el control de versiones. Los documentos usan claves de texto y un contador `v`. El catálogo cambia de una vez mediante una actualización condicional. Un fallo puede dejar revisiones huérfanas sin exposición pública.

| Colección | Datos y claves |
| --- | --- |
| users, sessions | Correo normalizado único, referencias de cliente y suscripción únicas cuando existen, hash de contraseña, versión de sesión, zona y objetivos. Las sesiones expiran mediante TTL. En alumnos, `tierOverride` permite fijar el acceso manual y `tierChange` identifica el último cambio, la fecha y el administrador. Los datos de facturación se mantienen por separado. |
| attempts | Índices por titular y fecha. Se congelan las preguntas, el orden, el criterio de evaluación, las respuestas y la revisión. Los invitados tienen una ventana de recuperación de 30 días. La selección gratuita nunca caduca. |
| site | El documento main contiene los grupos de campos, el diagnóstico privado y los destinatarios privados de cada formulario en `formRecipients`. La publicación comprueba la versión del documento. |
| submissions | Fecha, versión del formulario, aviso de privacidad, respuestas, consentimiento, lectura y estado del correo. El índice TTL sobre `expireAt` programa el borrado al cumplir doce meses. |
| posts | Artículos con claves de URL únicas, versiones y fecha de salida. El servidor filtra por estado y fecha. |
| catalogues, revisions | Punteros de borrador y publicación. Revisión por SHA-256, clave estable y fecha. |
| reports, imports, audit | Avisos por estado, cambios, usuario y revisión anterior. El puntero de auditoría del catálogo identifica la cadena confirmada. |
| media | Imágenes públicas de portada, artículos y preguntas, clave de Cloudinary, autor y fecha. Se crea con la primera subida. |
| events, notifications | Clave única del evento de Stripe y aviso de cobro fallido por factura. |
| ratelimits | Ventanas de solicitudes con TTL. No se utilizan para seleccionar el catálogo. |

Los resúmenes se calculan desde los intentos. Se cuentan blancos en el denominador y se separan las tareas abiertas. Las nuevas sesiones guiadas incluyen diez preguntas. Los intentos antiguos por mitades se agrupan por recorrido. Las pistas excluyen el intento de la tendencia sin ayuda. El repaso se programa por objetivo a 1, 3 y 7 días. El historial de cálculo está limitado a los últimos 10.000 intentos por alumno. La exportación incluye los datos del titular y las respuestas, sin claves de corrección. A escala mayor habrá que añadir paginación por cursor y resúmenes persistentes.

## Copia editorial

Descarga una exportación desde el panel de origen en **Settings → Export all content**. Valida el archivo privado con `npm run content:validate -- /ruta/Politest-Catalogue.json` y comprueba la base de destino con `npm run db:check`. En una base de preparación vacía utiliza `npm run db:restore -- /ruta/Politest-Catalogue.json`. El comando rechaza colecciones editoriales ocupadas y entornos de producción. No se ejecuta al arrancar el sitio. Si falla una escritura, verifica el estado y usa una nueva base vacía para repetir el procedimiento. Esta copia solo guarda las referencias a medios. Para una recuperación completa, utiliza las copias íntegras de la base y de los recursos en Cloudinary.

Usa una copia actual que incluya también los grupos de formularios, menús, contacto, cuenta y consentimiento. Los destinatarios y las consultas se excluyen de la exportación editorial. Tras restaurar, configura el destinatario de cada formulario en **Forms** antes de abrir la web. Mientras no haya un valor propio se usa `FORM_NOTIFICATION_EMAIL` y después `CONTACT_RECIPIENT_EMAIL`.

## Correo de formularios

El servidor valida los campos y guarda la consulta antes de intentar el envío. El aviso por Resend o SMTP contiene un enlace privado. Verifica que `NEXT_PUBLIC_SITE_URL` sea el dominio del sitio. Si hay un error, revisa la configuración y reintenta el aviso desde **Submissions**. Se permite reintentar un envío pendiente después de dos minutos. El destinatario se toma de la configuración vigente. Dos envíos de la misma solicitud con el mismo identificador y contenido se tratan como una única consulta.

## Lanzamiento sin cobros

El acceso Plus se asigna en Alumnos. El precio previsto es de 4,99 € al mes. Los endpoints de cobro, portal, eventos y conciliación están deshabilitados aunque existan claves de una instalación anterior. El formulario de interés recoge solicitudes con consentimiento. No se crea una suscripción.

En producción configura el dominio HTTPS, correo y Cloudinary. Usa `npm run check:launch` con el entorno que quieras comprobar. El comando no envía correos, no sube archivos y no modifica registros. Comprueba la entrega en un buzón controlado y una subida de prueba por separado. Confirma que el aviso legal contiene los datos del titular correcto antes de la apertura.

## Marketing

El marketing permanece apagado por defecto. Sin `POLITEST_MARKETING=enabled` se pueden preparar borradores y descargar piezas, pero no se ejecutan tareas, solicitudes de IA, medición ni envíos de marketing, incluidos los de prueba. La baja de recordatorios sigue disponible. Para una futura activación hacen falta también el entorno de producción, el cron configurado y las tareas habilitadas y sin pausa en el panel.

El calendario de trabajo se conserva en MongoDB. Los registros de producción y de pruebas usan colecciones distintas. Los cambios en las piezas se guardan como borradores. Las descargas de PNG y MP4 se realizan en el servidor con las fuentes del proyecto. La integración con Instagram no está configurada. Revisa las piezas y publícalas manualmente.

La tarea diaria usa `GET /api/marketing/daily` con `Authorization: Bearer` y el valor de `CRON_SECRET`. Vercel la programa a las 07:15 UTC. La fecha de trabajo se calcula en Madrid. Las tareas requieren entorno de producción y activación en Marketing. El calendario propone un tema y una pieza por día. Si se repite el disparo se conserva la primera ejecución. Revisa los estados de error antes de reanudar la tarea.

Los borradores opcionales con IA son manuales. Para solicitarlos se requiere una clave específica en `POLITEST_MARKETING_OPENAI_KEY` y presupuesto disponible. La reserva de cada petición es de dos céntimos de dólar. Las solicitudes sin respuesta conservan la reserva. Si el coste calculado la supera, se pausa el servicio. Comprueba la tarifa del proveedor antes de habilitarlo y limita el gasto también en la cuenta del proveedor.

Los recordatorios están desactivados. Para habilitarlos se necesitan `POLITEST_REMINDERS=enabled`, el servicio de correo, las tareas habilitadas y la plantilla aprobada. El correo se limita a cuentas de alumno activas y verificadas que han dado su consentimiento. La retirada del consentimiento invalida los enlaces anteriores. Ninguna de estas opciones activa pagos ni publica en redes.

Se requiere permiso opcional adicional para atribuir visitas, sesiones, altas y solicitudes de Plus. Los eventos caducan a los 90 días. Las solicitudes de contacto y los registros de campaña no incluyen las respuestas de los tests. El archivo editorial contiene las plantillas y las piezas editadas. Se restauran como borradores para una nueva revisión. Conserva las copias de Atlas por separado para recuperar el historial, los contactos y las preferencias privadas.

## Incidencias

- Si `db:check` indica que la consulta DNS fue rechazada, verifica que la red pueda resolver SRV y TXT de Atlas. Revisa el acceso de red y los permisos sobre la base seleccionada. No publiques la URI en registros.
- Un conflicto de revisión devuelve 409. Recupera la versión actual antes de aplicar el cambio de nuevo. Una entrega repetida devuelve el resultado almacenado.
- Conserva copias de seguridad de toda la base. Comprueba la restauración en una base con nombre independiente antes de modificar el origen. No elimines las revisiones de los intentos históricos.
- Rota `AUTH_SECRET` para invalidar sesiones y enlaces existentes. Sustituye credenciales de pago y firma de forma coordinada con el endpoint correspondiente.
- Para integrar nuevos medios privados usa identificadores de recurso y entrega firmada ligada al acceso del alumno. No guardes claves, soluciones ni archivos de evaluación privados en `public`.

