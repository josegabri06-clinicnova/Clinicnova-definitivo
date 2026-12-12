# Recuperación automática de huecos

## Activación en una clínica

1. Comprueba que el proyecto de Supabase corresponde a la URL de servidor de ClinicNova. Ejecuta [la migración completa](../supabase/migrations/20261212115712_recuperacion_huecos.sql) en SQL Editor. Si hay un error de esquema, la transacción se revierte. No genera ofertas para cancelaciones pasadas.
2. En el servidor, comprueba `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `META_WA_ACCESS_TOKEN` y `META_APP_SECRET`. La clínica debe estar activa, tener un número de WhatsApp Business propio, el webhook firmado y la automatización habilitada. No copies secretos en el repositorio.
3. En WhatsApp Manager verifica que `adelanto_cita_prioritaria` está aprobada en español, con cinco variables en orden (paciente, clínica, profesional, fecha y hora) y los botones de respuesta rápida «Sí, adelantar cita» y «Mantener mi cita». También se admite la versión de siete variables que añade fecha y hora originales en las posiciones 6 y 7. Dentro de las 24 horas desde el último mensaje del paciente se intentan botones interactivos. Fuera de esa ventana o ante un rechazo explícito se usa la plantilla. Puede generar cargos.
4. Si utilizas Google Calendar, configura las credenciales y el calendario del profesional en `trabajadores_v2.id_calendario_google` o un `GOOGLE_CALENDAR_ID` explícito para un calendario compartido. El evento de la cita debe coincidir con su intervalo. Las citas sin evento real se gestionan en la agenda interna. Si hay calendario configurado se consulta su disponibilidad.
5. Con autorización para los envíos y sus costes, configura primero `ADELANTOS_CLINICAS` con el ID de la clínica piloto y después `ACTIVAR_ADELANTOS=true`. Vuelve a desplegar. Si omites el filtro, la activación abarca todas las clínicas habilitadas. Para pausar, establece `ACTIVAR_ADELANTOS=false` y vuelve a desplegar. La pausa también impide aceptar ofertas pendientes.
6. Abre **Citas → Recuperación de huecos**. El estado «Habilitada» refleja la configuración local. No acredita la aprobación de Meta ni comprueba en directo el acceso a Google. En «Revisar en recepción» se abre la ficha de la cita afectada. Si el adelanto consta como aceptado, revisa la hora en ClinicNova antes de corregir Google Calendar o confirmar al paciente. Las incidencias quedan en el historial durante el periodo mostrado.

## Cómo se asigna un hueco

Al cancelar desde WhatsApp, el panel o el portal, ClinicNova busca hasta tres teléfonos distintos con citas posteriores en los 14 días siguientes al hueco. Deben compartir clínica, profesional y gabinete si existe, tener duración conocida y caber completas. Se excluyen el teléfono de quien canceló y las bajas de comunicaciones opcionales. Comprueba los permisos de comunicación de la clínica antes de habilitar los envíos.

El enlace entre el botón y la oferta dura hasta el inicio de la cita o un máximo de 24 horas. La respuesta se valida de nuevo dentro de una transacción. Solo se mueve la primera cita compatible que acepte. No se genera otra ronda por el hueco que dejó la persona que adelantó la cita. Un adelanto confirmado mide un cambio en la agenda. No demuestra una visita realizada ni ingresos adicionales.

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
