# Bandeja de demos

La dirección accede a /admin/solicitudes. La barra del panel consulta cada 60 segundos, mientras la pestaña está visible, dos recuentos sin datos de contacto. Pendientes incluye las solicitudes nuevas. Por revisar incluye seguimientos, demos y revisiones con hora cumplida. Al abrir una ficha se suspende la recarga de la lista para conservar la edición.

## Resultado de la venta

Con la bandeja original ya instalada, el propietario debe ejecutar scripts/sql/resultado-comercial.sql en el editor de SQL de ClinicNova. La consulta amplía los estados aceptados sin reclasificar las filas previas. En instalaciones nuevas se aplica después de 20261212_solicitudes_demo.sql. Volver a ejecutar la instalación antigua por separado puede restablecer la restricción anterior.

Usa Ganada tras verificar el primer cobro. Perdida indica que la oportunidad no avanzó. Cerrada sin clasificar conserva los cierres antiguos. No contactar mantiene el bloqueo de la ficha. Las nuevas clasificaciones se registran manualmente y no generan cargos.

## Avisos externos opcionales

Desactivados de fábrica. Requieren autorización del propietario, destinos de dirección verificados y comprobación previa de costes y condiciones del proveedor. Configura únicamente los canales autorizados en Vercel para Production y vuelve a desplegar. Las credenciales son privadas, nunca deben llevar prefijo NEXT_PUBLIC ni compartirse en el chat.

| Canal | Variables de servidor |
| --- | --- |
| Correo por Resend | DEMO_RESEND_KEY, DEMO_EMAIL_FROM (dirección en dominio verificado), DEMO_EMAIL_TO (un solo buzón profesional) y DEMO_EMAIL_ENABLED |
| WhatsApp por Meta | DEMO_WA_PHONE_ID (ID del emisor comercial), DEMO_WA_TOKEN, DEMO_WA_TO (móvil de dirección con prefijo y solo dígitos) y DEMO_WA_ENABLED |

Usa un emisor comercial de ClinicNova, independiente de las clínicas clientes. Para WhatsApp, crea una plantilla en español con código es, nombre clinicnova_aviso_demo, solo cuerpo, sin variables ni botones. Texto propuesto para revisión de Meta

> Tienes una nueva solicitud de demostración en ClinicNova. Revisa la bandeja de dirección en https://clinic-nova.com/admin/solicitudes

Confirma la aprobación de la plantilla y que el destinatario acepta estos avisos. Deja cada interruptor en false hasta autorizar el canal. Para habilitar un canal autorizado, cambia únicamente su interruptor a true y redespliega. Para detenerlo vuelve a false y redespliega.

La etiqueta «configurado» comprueba las variables presentes, sin probar entrega. Solo se solicita el aviso al guardar un formulario válido. El aviso omite el nombre, correo y teléfono del solicitante. El envío posterior a la respuesta es de mejor esfuerzo. No hay reintentos automáticos. Si un proveedor falla, revisa los registros de Vercel buscando [Avisos demo] y consulta la bandeja. Los seguimientos vencidos se avisan únicamente en el panel.

Documentación de [Resend](https://resend.com/docs/api-reference/emails/send-email), [plantillas de Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview) y [Next.js after](https://nextjs.org/docs/app/api-reference/functions/after).
