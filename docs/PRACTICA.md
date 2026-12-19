# Repaso guiado y reto semanal

## Edición

En **Páginas → Diagnóstico** y **Páginas → Variantes de diagnóstico**, abre cada pregunta y elige **Objetivo del repaso**. El selector muestra las reglas publicadas de la unidad. Comprueba que una nueva frase pida tomar la misma decisión gramatical. Dos preguntas sobre el mismo tiempo verbal pueden necesitar objetivos distintos. Los intentos anteriores conservan las preguntas y las correcciones originales.

En **Páginas → Plan de estudio y práctica** se editan las etiquetas del repaso y del reto. Para activar los controles en una edición anterior que ya tenga plan de estudio, añade el grupo completo desde el editor y publica sus campos juntos. La muestra de portada reutiliza el ejemplo de ordenar una frase. Los dos banners se editan por separado.

## Funcionamiento

- La recomendación prioriza los errores sin pista, después los fallos totales y su proporción entre las respuestas dadas. Las preguntas en blanco reciben una propuesta de práctica guiada si no hay fallos. Con pleno se ofrece otro reto.
- El repaso de cinco preguntas usa el objetivo elegido y prioriza preguntas nuevas. Puede comenzar con una frase para ordenar cuando hay patrones de la misma regla. Si no hay cinco preguntas válidas, el resultado ofrece la lección. El descarte es reversible e independiente de la respuesta marcada.
- Tras corregir un error, la cola programa repasos a intervalos de uno, tres y siete días. El contador de recuerdo exige acertar una pregunta nueva sin pista una vez vencido el intervalo. Volver a fallar reactiva el repaso. No hay penalización por dejar pasar un día.
- La semana del alumno empieza el lunes de su zona horaria. Por defecto se proponen dos sesiones completas de práctica con corrección inmediata de al menos cinco preguntas y un simulacro nuevo. El objetivo de repasos admite de una a cinco sesiones.
- El reto opcional cambia los lunes a medianoche en Madrid. Elige un simulacro gratuito, mantiene un límite de veinte minutos y permite repetirlo. La marca es privada. Los reintentos no se mezclan con el historial de primeros intentos. El tiempo del reto es un objetivo de práctica.

## Verificación

Usa una copia editorial privada fuera del repositorio en la variable POLITEST_TEST_SNAPSHOT. Ejecuta npm run content:validate, npm test, npm run build y npm run test:routes. Las pruebas de integración de tests/coaching.test.js se activan cuando la copia incluye los controles de repaso guiado.

Para comprobar el significado de cada enlace, contesta una sola pregunta de forma incorrecta, entrega y abre el repaso. Revisa las cinco preguntas, la explicación y la práctica al volver. Repite con la opción de ordenar una frase. Comprueba que una cuenta gratuita conserve acceso a un refuerzo cuando el tema sea de Plus.
