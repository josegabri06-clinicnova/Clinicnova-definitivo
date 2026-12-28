# Recuperación automática de huecos

## Activación en una clínica

1. Comprueba que el proyecto de Supabase corresponde a la URL de servidor de ClinicNova. Ejecuta [la migración completa](../supabase/migrations/20261212115712_recuperacion_huecos.sql) en SQL Editor. Si hay un error de esquema, la transacción se revierte. No genera ofertas para cancelaciones pasadas.
2. En el servidor, comprueba `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `META_WA_ACCESS_TOKEN` y `META_APP_SECRET`. La clínica debe estar activa, tener un número de WhatsApp Business propio, el webhook firmado y la automatización habilitada. No copies secretos en el repositorio.
3. En WhatsApp Manager verifica que `adelanto_cita_prioritaria` está aprobada en español, con cinco variables en orden (paciente, clínica, profesional, fecha y hora) y los botones de respuesta rápida «Sí, adelantar cita» y «Mantener mi cita». También se admite la versión de siete variables que añade fecha y hora originales en las posiciones 6 y 7. Dentro de las 24 horas desde el último mensaje del paciente se intentan botones interactivos. Fuera de esa ventana o ante un rechazo explícito se usa la plantilla. Puede generar cargos.
4. Si utilizas Google Calendar, configura las credenciales y el calendario del profesional en `trabajadores_v2.id_calendario_google` o un `GOOGLE_CALENDAR_ID` explícito para un calendario compartido. El evento de la cita debe coincidir con su intervalo. Las citas sin evento real se gestionan en la agenda interna. Si hay calendario configurado se consulta su disponibilidad.
5. En **Configuración → Motor Anti-Huecos Automático**, cada clínica puede activar o pausar sus propios envíos en 1 clic sin necesidad de redesplegar. Como cortafuegos global opcional en servidor se mantiene `ACTIVAR_ADELANTOS=false` (para pausar toda la plataforma) y `ADELANTOS_CLINICAS` (si se desea restringir a IDs concretos).

## Cómo se asigna un hueco

Al **cancelar o cambiar de fecha (reagendar)** una cita futura desde WhatsApp, el panel o el portal, ClinicNova busca hasta tres teléfonos distintos con citas posteriores en los 14 días siguientes al hueco. Deben compartir clínica, profesional y gabinete si existe, tener duración conocida y caber completas. Se excluyen el teléfono de quien liberó el hueco y las bajas de comunicaciones opcionales.

Si alguno de los tres primeros destinatarios pulsa **«Mantener mi cita»** (rechazo) o falla antes del envío, el motor ejecuta **relevo automático** hacia el siguiente paciente elegible (4º, 5º, etc., hasta un máximo de 9 ofertas por hueco) mientras la plaza siga libre.

El enlace entre el botón y la oferta dura hasta el inicio de la cita o un máximo de 24 horas. La respuesta se valida de nuevo dentro de una transacción. Solo se mueve la primera cita compatible que acepte, estampando el sello de recuperación en la ficha para reception. Además, el hueco liberado por el paciente que adelantó su cita lanza una **única ronda adicional en cascada (máximo 1 salto)** para maximizar la ocupación sin generar cadenas infinitas.

En Google Calendar, el motor detecta automáticamente si cada especialista usa un calendario propio o si varios especialistas de la clínica comparten un mismo Google Calendar: en calendarios compartidos no bloquea a un doctor por citas pertenecientes a otro compañero, manteniendo el bloqueo ante cierres generales o citas del propio doctor.

Si la agenda de Google no puede comprobarse antes del cambio, el adelanto se detiene. Si Google o WhatsApp fallan después, se mantiene el cambio en ClinicNova y se indica la incidencia en el panel. Las integraciones externas y PostgreSQL se actualizan por separado.

## Revisar una oferta bloqueada

En **Citas → Recuperación de huecos → Revisar en recepción**, comprueba el identificador de la cancelación y el de la cita destinataria. Pulsa **Verificar sin enviar**. Esta consulta vuelve a comprobar las citas, el estado del hueco y el evento posterior en Google. También consulta el estado y la estructura de la plantilla en la cuenta de Meta de la clínica. No modifica la plantilla ni envía mensajes.

Si Meta deniega la consulta, el resultado es desconocido. La comprobación de formato identifica parámetros numéricos y botones. Confirma el significado de cada posición en la plantilla si usas una versión personalizada. Cuando no puede consultarse la cuenta se mantiene el formato predeterminado de cinco variables en español.

Solo una oferta vigente que quedó bloqueada antes del envío por la comprobación de calendario admite reintento. Dirección puede pulsar **Enviar oferta** y confirmar el número de cita. Se intenta un único destinatario. No hace falta reactivar o volver a cancelar la cita. Un resultado incierto o un mensaje que ya tenga identificador en Meta bloquea el reintento.

## Pruebas sin envíos

Con las dependencias del repositorio instaladas y PostgreSQL local disponible, ejecuta desde la raíz

```sh
node --experimental-strip-types --test scripts/pruebas-adelantos.cjs
bash scripts/pruebas-adelantos-sql.sh
```

El primer comando simula Supabase, Meta y Google. El segundo crea una base desechable con datos ficticios y dos conexiones concurrentes. Solo escucha en un socket privado. No usa la base de producción.

## Informe mensual de Dirección

Con el perfil de Dirección, abre **Citas → Recuperación de huecos → Ver rentabilidad mensual**. La consulta de solo lectura usa la migración existente. Los totales cubren la sede completa, aunque el calendario esté filtrado por profesional. Cambia de mes o pulsa Actualizar informe para volver a consultar. Al cerrar o actualizar se descartan los supuestos.

- El mes corresponde al inicio del hueco en la zona de la clínica. La actividad operativa de 14 días tiene un criterio distinto.
- El denominador suma horas de inicio distintas por profesional con una cancelación, incluidas las que no generaron oferta. Una cancelación sin profesional cuenta por separado. Sin cancelaciones no se presenta porcentaje.
- El numerador exige una aceptación y que la cita siga en ese hueco, con el mismo profesional y duración, confirmada o completada. Incluye horas futuras y recuperaciones desde recepción. Un hueco de una hora ocupado por una revisión de 45 minutos suma 45 minutos. La agenda puede cambiar posteriormente. Un mes anterior a la activación puede tener cancelaciones sin seguimiento.
- La estimación económica usa las visitas adicionales que la dirección atribuya a los horarios liberados, con un máximo de una por adelanto. Introduce cero cuando solo haya cambios de fecha. Contrasta al cierre con asistencia, cobros y el volumen habitual de la sede. Las citas pueden completarse automáticamente.
- La facturación adicional potencial multiplica esas visitas por el ingreso medio. El margen unitario resta los costes variables. El ROI mensual divide el margen total menos el coste del mes entre dicho coste. El umbral es el primer número entero de visitas que cubre el coste con margen positivo. Usa importes en la misma base fiscal. El cálculo no incluye ahorros de recepción.
- Descargar resumen genera un archivo local con agregados y, si están completos, los supuestos económicos. No contiene identificadores de pacientes.

## Recorrido comercial

La simulación pública funciona sin conexión a la agenda. Para distinguir solicitudes usa /clinicas-dentales?utm_source=referido&utm_campaign=huecos. También se aceptan socio, linkedin, qr y google como fuentes. En /admin/solicitudes se muestra el origen de la petición. La etiqueta identifica la campaña, no demuestra que la persona haya usado el simulador ni que haya contratado.

Las peticiones de esta campaña permiten copiar una respuesta o, tras marcar la demostración realizada, una propuesta orientativa. No hay envío automático. Las cifras de la calculadora no se incluyen en el formulario. La bandeja requiere la tabla leads_web y su migración de solicitudes de demo.
