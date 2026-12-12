export interface BlogArticle {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  categoryColor: string;
  readTime: number;
  publishedAt: string;
  modifiedAt: string;
  author: string;
  authorRole: string;
  authorAvatar: string;
  coverImage: string;
  featured: boolean;
  tags: string[];
  content: BlogSection[];
}

export interface BlogSection {
  type: 'paragraph' | 'h2' | 'h3' | 'list' | 'quote' | 'highlight';
  text?: string;
  items?: string[];
}

export const blogArticles: BlogArticle[] = [
  {
    id: 1,
    slug: 'como-reducir-ausencias-clinica-dental-whatsapp',
    title: "Cómo reducir las ausencias en una clínica dental con WhatsApp",
    excerpt: "Distingue ausencias de cancelaciones, facilita la respuesta del paciente y mide si los huecos libres terminan en visitas atendidas.",
    category: 'Automatización',
    categoryColor: 'bg-emerald-100 text-emerald-700',
    readTime: 1,
    publishedAt: '2026-04-08',
    modifiedAt: "2026-12-12",
    author: "Equipo de ClinicNova",
    authorRole: "Gestión de citas",
    authorAvatar: "/original-icon.png",
    coverImage: 'https://readdy.ai/api/search-image?query=modern%20dental%20clinic%20reception%20desk%20with%20smartphone%20showing%20WhatsApp%20conversation%20appointment%20reminder%20clean%20minimalist%20interior%20white%20walls%20green%20plants%20professional%20healthcare%20environment&width=1200&height=630&seq=blog001&orientation=landscape',
    featured: true,
    tags: ['WhatsApp', 'Clínica dental', 'Ausencias', 'Automatización'],
    content: [
      {"type": "paragraph", "text": "El lunes a primera hora hay dos sillones vacíos. Un paciente avisó el viernes y el otro no apareció. Para recepción, la diferencia son dos días en los que podría haber ofrecido el primer hueco a otra persona."},
      {"type": "h2", "text": "Qué anotar antes de cambiar los mensajes"},
      {"type": "paragraph", "text": "Durante cuatro semanas, separa en la agenda las visitas atendidas, las anuladas con aviso y las ausencias sin aviso. Anota cuándo se recibió cada cancelación. Si casi todas llegan al empezar la consulta, el primer objetivo es recibir el aviso antes."},
      {"type": "h2", "text": "Un recordatorio que permite actuar"},
      {"type": "paragraph", "text": "Prueba un texto breve con datos ficticios. «Te esperamos el miércoles a las 10:00. ¿Puedes venir? Puedes confirmar, cambiar la hora o cancelar». Comprueba que cada acción actualice el estado que ve recepción."},
      {"type": "list", "items": ["Si confirma, retira la cita de la lista de llamadas pendientes.", "Si pide un cambio, comprueba cuándo queda libre la hora original.", "Si no contesta, conserva la reserva y sigue el protocolo de la clínica."]},
      {"type": "h2", "text": "Cómo saber si el cambio ayudó"},
      {"type": "paragraph", "text": "Compara semanas con los mismos días de apertura. Cuenta por separado los avisos que llegaron con margen, las citas adelantadas y las visitas adicionales atendidas. Si un paciente pasó del miércoles al lunes y el miércoles quedó vacío, mejoró su espera pero el volumen de visitas fue el mismo."},
    ]
  },
  {
    id: 2,
    slug: 'ia-gestion-citas-clinica-estetica',
    title: "Cómo organizar citas de estética con un asistente de IA",
    excerpt: "Aprende a separar valoraciones y sesiones, configurar duraciones y decidir qué consultas debe revisar una persona.",
    category: 'Inteligencia Artificial',
    categoryColor: 'bg-violet-100 text-violet-700',
    readTime: 1,
    publishedAt: '2026-04-01',
    modifiedAt: "2026-12-12",
    author: "Equipo de ClinicNova",
    authorRole: "Gestión de citas",
    authorAvatar: "/original-icon.png",
    coverImage: 'https://readdy.ai/api/search-image?query=modern%20aesthetic%20clinic%20interior%20luxury%20white%20decor%20with%20tablet%20showing%20appointment%20scheduling%20software%20elegant%20minimalist%20design%20soft%20lighting%20professional%20beauty%20medical%20center&width=1200&height=630&seq=blog002&orientation=landscape',
    featured: true,
    tags: ['IA', 'Clínica estética', 'Gestión de citas', 'Automatización'],
    content: [
      {"type": "paragraph", "text": "Una petición como «quiero volver el jueves» no dice si la persona busca una valoración o una sesión ya acordada. Si ambas ocupan tiempos distintos, ofrecer la primera hora libre puede crear un problema en cabina."},
      {"type": "h2", "text": "Empieza por la agenda de una tarde"},
      {"type": "paragraph", "text": "Imagina que hay una valoración de 30 minutos, una sesión de 60 y otra de 45. Define qué profesional atiende cada servicio, cuánto tiempo debe reservar y qué sala necesita. Incluye la preparación de la cabina en el tiempo bloqueado."},
      {"type": "h2", "text": "Prueba tres conversaciones"},
      {"type": "list", "items": ["Pide una valoración sin elegir profesional. Comprueba qué horarios ofrece el sistema.", "Solicita una sesión de una hora cuando solo quedan 30 minutos. El asistente debe ofrecer otra franja.", "Pregunta si es adecuado adelantar un tratamiento. La clínica debe valorar esa decisión antes de ofrecer el cambio."]},
      {"type": "h2", "text": "Dónde interviene la recepción"},
      {"type": "paragraph", "text": "Recibir una solicitud de cita y evaluar si procede un tratamiento son tareas distintas. Acordad qué consultas debe recoger recepción, quién las revisa y en qué plazo responde. Si un servicio exige revisar intervalos entre sesiones, mantened el adelanto bajo supervisión del equipo."},
    ]
  },
  {
    id: 3,
    slug: 'whatsapp-business-clinicas-privadas-guia',
    title: "WhatsApp Business para clínicas privadas, de la consulta a la cita",
    excerpt: "Compara la atención manual y la gestión conectada a la agenda con tres pruebas que puedes hacer con tu equipo de recepción.",
    category: 'WhatsApp',
    categoryColor: 'bg-green-100 text-green-700',
    readTime: 1,
    publishedAt: '2026-03-25',
    modifiedAt: "2026-12-12",
    author: "Equipo de ClinicNova",
    authorRole: "Gestión de citas",
    authorAvatar: "/original-icon.png",
    coverImage: 'https://readdy.ai/api/search-image?query=smartphone%20showing%20WhatsApp%20conversation%20medical%20appointment%20confirmation%20green%20chat%20bubbles%20modern%20clean%20desk%20with%20stethoscope%20healthcare%20professional%20communication%20digital&width=1200&height=630&seq=blog003&orientation=landscape',
    featured: false,
    tags: ['WhatsApp Business', 'Comunicación', 'Pacientes', 'Clínicas privadas'],
    content: [
      {"type": "paragraph", "text": "Selecciona las últimas consultas de una jornada y clasifícalas sin copiar datos personales. ¿Cuántas eran preguntas de horario? ¿Cuántas acabaron en una reserva? ¿En cuántas tuvo alguien que abrir dos aplicaciones y pasar información de una a otra?"},
      {"type": "h2", "text": "Cuándo basta un chat atendido por recepción"},
      {"type": "paragraph", "text": "Si una persona puede resolver los mensajes pendientes al abrir y volver a revisar la bandeja durante el día, empieza por ordenar las respuestas frecuentes. Acuerda una frase breve para pedir fecha y franja horaria, y otra para confirmar que la reserva está registrada."},
      {"type": "h2", "text": "Cuándo probar una conexión con la agenda"},
      {"type": "paragraph", "text": "Si el equipo repite la misma consulta de disponibilidad en varios turnos, pide una demostración que incluya cambios de última hora. Usa únicamente identidades de prueba."},
      {"type": "list", "items": ["Reserva desde el chat y localiza la cita en la agenda.", "Ocupa el siguiente hueco desde recepción y comprueba que deja de ofrecerse.", "Cancela desde el chat y verifica que el equipo ve la nueva disponibilidad."]},
      {"type": "h2", "text": "Un responsable por turno"},
      {"type": "paragraph", "text": "Deja por escrito quién revisa fallos de entrega, mensajes ambiguos y conversaciones pendientes al cierre. Mide cuánto tarda la primera respuesta útil y cuántas reservas necesitan correcciones manuales."},
    ]
  },
  {
    id: 4,
    slug: 'software-gestion-clinica-dental-comparativa',
    title: "Software de gestión dental en 2026, comparativa para clínicas",
    excerpt: "Compara agenda, gabinetes, WhatsApp y coste del primer año en tres modelos de software dental. Incluye un guion de prueba para proveedores.",
    category: 'Software',
    categoryColor: 'bg-amber-100 text-amber-700',
    readTime: 2,
    publishedAt: '2026-03-18',
    modifiedAt: "2026-12-12",
    author: "Equipo de ClinicNova",
    authorRole: "Gestión de citas",
    authorAvatar: "/original-icon.png",
    coverImage: 'https://readdy.ai/api/search-image?query=dental%20clinic%20management%20software%20dashboard%20on%20computer%20screen%20modern%20office%20desk%20with%20dental%20tools%20stethoscope%20clean%20professional%20environment%20data%20analytics%20charts%20healthcare%20technology&width=1200&height=630&seq=blog004&orientation=landscape',
    featured: false,
    tags: ['Software dental', 'Gestión clínica', 'Comparativa', 'IA'],
    content: [
      {"type": "paragraph", "text": "Para elegir software dental, empieza por una cancelación. Pide a cada proveedor que libere una hora de sillón, adelante una cita compatible y enseñe dónde queda el hueco original. Esta prueba revela qué trabajo sigue haciendo recepción después de contratar."},
      {"type": "h2", "text": "Tres formas de gestionar una clínica dental"},
      {"type": "list", "items": ["Agenda y WhatsApp por separado. Recepción consulta el calendario, escribe al paciente y actualiza la reserva. Es fácil de probar si ya tienes ambas herramientas. Cronometra cada cambio y comprueba quién lo registra.", "Programa dental con un módulo de mensajería. Puede interesarte si ya trabajas con odontograma, imágenes y presupuestos. Pide que te enseñen qué respuestas modifican la agenda y cuáles se quedan en la bandeja de entrada.", "Agenda conectada con ofertas de adelanto. ClinicNova sigue este modelo. Cuando se libera una hora puede ofrecerla a un máximo de tres pacientes compatibles. Si necesitas mantener otro programa clínico, comprueba antes cómo compartirán los datos y cuál será la agenda de referencia."]},
      {"type": "h2", "text": "Guion para comparar dos demostraciones"},
      {"type": "paragraph", "text": "Prepara dos profesionales y dos gabinetes de prueba. Introduce una cita de una hora el lunes a las 09:00 y otra el miércoles a las 10:00 con el mismo profesional. Añade una de 90 minutos y otra con un profesional distinto. Usa teléfonos y pacientes de prueba."},
      {"type": "list", "items": ["Cancela la del lunes. Comprueba si se excluyen la visita demasiado larga y la del otro profesional.", "Acepta el adelanto del miércoles. Busca una única reserva el lunes y confirma que el miércoles ha quedado disponible.", "Repite el caso ocupando el lunes desde recepción antes de aceptar. La cita original debe seguir en pie.", "Pide a dos personas que intenten aceptar el mismo hueco. Revisa qué ve cada una y qué aviso recibe recepción."]},
      {"type": "h2", "text": "Cuánto cuesta el primer año"},
      {"type": "paragraph", "text": "Compara alta, doce cuotas, migración, formación, mensajes adicionales y tiempo de adaptación. En ClinicNova, para una sede de hasta dos profesionales, el plan Esencial suma 290 € de alta y doce cuotas de 190 €. Son 2.570 € sin IVA antes de posibles extras. Para hasta seis profesionales, el plan Clínica suma 490 € más doce cuotas de 290 €, en total 3.970 € sin IVA."},
      {"type": "h2", "text": "Una ficha de decisión que puedes reutilizar"},
      {"type": "paragraph", "text": "En cada prueba apunta si el resultado fue automático, manual o imposible de verificar. Añade los minutos invertidos y el coste anual comparable. Si es imprescindible conservar el historial o exportar presupuestos, prueba esa operación con datos ficticios antes de decidir. La opción con menos tareas solo compensa si cubre los requisitos de tu clínica."},
    ]
  },
  {
    id: 5,
    slug: 'recordatorios-automaticos-citas-medicas-aumentar-confirmaciones',
    title: "Recordatorios de citas médicas que facilitan la confirmación",
    excerpt: "Diseña un mensaje de confirmación, comprueba las respuestas y distingue una entrega de una asistencia real.",
    category: 'Estrategia',
    categoryColor: 'bg-rose-100 text-rose-700',
    readTime: 1,
    publishedAt: '2026-03-10',
    modifiedAt: "2026-12-12",
    author: "Equipo de ClinicNova",
    authorRole: "Gestión de citas",
    authorAvatar: "/original-icon.png",
    coverImage: 'https://readdy.ai/api/search-image?query=medical%20appointment%20reminder%20notification%20on%20smartphone%20screen%20calendar%20schedule%20healthcare%20professional%20clinic%20waiting%20room%20modern%20clean%20interior&width=1200&height=630&seq=blog005&orientation=landscape',
    featured: false,
    tags: ['Recordatorios', 'Confirmaciones', 'Clínica médica', 'Estrategia'],
    content: [
      {"type": "paragraph", "text": "Un recordatorio entregado solo indica que el mensaje llegó. Para preparar la agenda de mañana, recepción necesita saber qué pacientes confirmaron, cuáles pidieron cambios y a quién debe llamar."},
      {"type": "h2", "text": "Elige el momento según la capacidad de reacción"},
      {"type": "paragraph", "text": "Si el equipo cierra el viernes por la tarde, revisa qué ocurrirá con las respuestas del domingo para las citas del lunes. Si nadie puede resolver un cambio a esa hora, prueba un aviso anterior que deje margen de gestión."},
      {"type": "h2", "text": "Prueba cada salida del mensaje"},
      {"type": "list", "items": ["Confirmar debe actualizar una única cita y dejar visible la respuesta.", "Cambiar debe permitir encontrar otra hora sin perder la reserva por error.", "Cancelar debe liberar la franja y retirar los recordatorios pendientes de esa cita.", "Un fallo de entrega debe quedar visible para que alguien pueda revisarlo."]},
      {"type": "h2", "text": "Mide dos resultados distintos"},
      {"type": "paragraph", "text": "Si envías 40 avisos y 30 pacientes confirman, tienes 30 confirmaciones sobre 40 intentos. Para conocer la asistencia, vuelve a la agenda después de las consultas y cuenta las visitas realizadas. Registra las anulaciones por separado para medir cuánto tiempo dejaron para cubrir el hueco."},
    ]
  },
  {
    id: 7,
    slug: 'software-para-clinicas-privadas-guia-completa',
    title: "Cómo elegir software para una clínica privada",
    excerpt: "Una guía para comparar funciones, migración, soporte y coste con una jornada de prueba antes de cambiar de sistema.",
    category: 'Software',
    categoryColor: 'bg-amber-100 text-amber-700',
    readTime: 1,
    publishedAt: '2026-04-10',
    modifiedAt: "2026-12-12",
    author: "Equipo de ClinicNova",
    authorRole: "Gestión de citas",
    authorAvatar: "/original-icon.png",
    coverImage: 'https://readdy.ai/api/search-image?query=modern%20private%20clinic%20software%20dashboard%20laptop%20screen%20medical%20management%20system%20clean%20office%20desk%20professional%20healthcare%20technology%20analytics%20interface&width=1200&height=630&seq=blog007&orientation=landscape',
    featured: true,
    tags: ['Software clínica', 'Gestión clínica', 'Clínicas privadas', 'Automatización'],
    content: [
      {"type": "paragraph", "text": "Pide al equipo que describa el último día en que la agenda se complicó. Convertir ese día en una demostración permite comparar herramientas con el mismo nivel de exigencia."},
      {"type": "h2", "text": "Qué necesita cada persona"},
      {"type": "list", "items": ["Recepción debe poder cambiar una cita, resolver un conflicto y encontrar una conversación pendiente.", "El profesional necesita identificar su agenda y acceder a las herramientas clínicas que usa durante la consulta.", "Dirección necesita separar citas reservadas, atendidas y cobradas, además de conocer el coste de cada sede."]},
      {"type": "h2", "text": "Ensaya la migración"},
      {"type": "paragraph", "text": "Prepara un conjunto ficticio con un paciente duplicado, una cita futura y un presupuesto abierto. Pide al proveedor que explique qué se importa, qué requiere revisión y cómo recuperar una copia al terminar el contrato. Si un dato no viaja, asigna responsable y horas para trasladarlo."},
      {"type": "h2", "text": "Compara el primer año con el segundo"},
      {"type": "paragraph", "text": "En el primer año incluye alta, formación y adaptación. En el segundo, separa cuotas recurrentes, soporte y consumos. Repite el cálculo con una incorporación adicional al equipo para ver si el coste cambia de tramo."},
    ]
  },
  {
    id: 8,
    slug: 'automatizacion-clinicas-privadas-espana-2026',
    title: "Automatización de clínicas privadas en España en 2026",
    excerpt: "Un plan de cuatro semanas para probar la gestión de citas por WhatsApp en una sola agenda y decidir si ampliar el sistema.",
    category: 'Estrategia',
    categoryColor: 'bg-rose-100 text-rose-700',
    readTime: 1,
    publishedAt: '2026-04-05',
    modifiedAt: "2026-12-12",
    author: "Equipo de ClinicNova",
    authorRole: "Gestión de citas",
    authorAvatar: "/original-icon.png",
    coverImage: 'https://readdy.ai/api/search-image?query=Spain%20private%20healthcare%20clinic%20modern%20interior%20professional%20medical%20center%20reception%20desk%20digital%20technology%20automation%20concept%20clean%20minimalist%20design&width=1200&height=630&seq=blog008&orientation=landscape',
    featured: false,
    tags: ['Automatización', 'Clínicas privadas', 'España', 'Tendencias'],
    content: [
      {"type": "paragraph", "text": "Automatizar todas las agendas a la vez dificulta saber por qué un cambio funciona. Empieza por una sede, un profesional y un tipo de cita con duración conocida."},
      {"type": "h2", "text": "Semanas 1 y 2, medir y ensayar"},
      {"type": "paragraph", "text": "Durante la primera semana registra llamadas de confirmación, anulaciones con aviso y minutos de recepción. En la segunda, reproduce esos casos con datos ficticios. Incluye un día festivo, una franja bloqueada y una cita que termina al cierre."},
      {"type": "h2", "text": "Semana 3, poner a prueba las excepciones"},
      {"type": "list", "items": ["Cambia una cita mientras el paciente está respondiendo al aviso anterior.", "Comprueba qué hora muestra cada calendario cuando se utiliza la zona horaria de la sede.", "Simula un mensaje que queda sin respuesta y decide cuándo retomará la conversación recepción."]},
      {"type": "h2", "text": "Semana 4, decidir si ampliar"},
      {"type": "paragraph", "text": "Compara el tiempo dedicado a confirmar con el tiempo que ahora ocupa resolver excepciones. Pregunta al equipo qué incidencias dejaron una cita en un estado dudoso. Resuelve primero las que afectan a la agenda y repite la prueba antes de añadir otro profesional."},
    ]
  },
  {
    id: 9,
    slug: 'gestion-citas-clinica-privada-sin-llamadas',
    title: "Cómo gestionar citas por WhatsApp y reducir llamadas en recepción",
    excerpt: "Un procedimiento para organizar reservas, cambios y confirmaciones por WhatsApp y decidir cuándo conviene llamar.",
    category: 'Automatización',
    categoryColor: 'bg-emerald-100 text-emerald-700',
    readTime: 1,
    publishedAt: '2026-03-28',
    modifiedAt: "2026-12-12",
    author: "Equipo de ClinicNova",
    authorRole: "Gestión de citas",
    authorAvatar: "/original-icon.png",
    coverImage: 'https://readdy.ai/api/search-image?query=clinic%20receptionist%20relaxed%20no%20phone%20calls%20automated%20system%20smartphone%20WhatsApp%20notifications%20appointment%20management%20modern%20clean%20medical%20office%20desk&width=1200&height=630&seq=blog009&orientation=landscape',
    featured: false,
    tags: ['Gestión de citas', 'Clínicas privadas', 'Automatización', 'WhatsApp'],
    content: [
      {"type": "paragraph", "text": "La llamada más fácil de evitar es la que solo pregunta por una hora libre. La más útil suele ser la que resuelve una excepción. Para distinguirlas, organiza la bandeja de entrada según lo que falta para cerrar cada reserva."},
      {"type": "h2", "text": "Al abrir la clínica"},
      {"type": "paragraph", "text": "Separa solicitudes nuevas, cambios de hora y respuestas a recordatorios. Revisa primero las que afectan a la agenda de hoy. Si dos personas atienden la bandeja, asigna una responsable a cada conversación pendiente."},
      {"type": "h2", "text": "Una reserva de principio a fin"},
      {"type": "list", "items": ["El paciente indica qué tipo de cita busca y cuándo puede venir.", "Recepción o el asistente consulta la agenda correspondiente y propone horas disponibles.", "Al elegir una hora, el sistema vuelve a comprobarla. La confirmación llega después de registrar la reserva.", "Si hay un cambio, comprueba que la franja anterior vuelve a estar libre y que se actualizaron los recordatorios."]},
      {"type": "h2", "text": "Cuándo levantar el teléfono"},
      {"type": "paragraph", "text": "Si la persona prefiere llamar, no recibe los mensajes o lleva varios intentos sin encontrar una opción, ofrece atención humana. Anota el motivo de esas llamadas durante una semana. Las categorías más repetidas te indicarán dónde mejorar el recorrido."},
    ]
  },
  {
    id: 6,
    slug: 'automatizacion-clinica-privada-roi-calculo',
    title: "Cómo calcular la rentabilidad de automatizar la agenda",
    excerpt: "Calcula cuántas visitas adicionales cubren la cuota mensual, separa el coste de alta y evita contar dos veces una cita adelantada.",
    category: 'Negocio',
    categoryColor: 'bg-sky-100 text-sky-700',
    readTime: 1,
    publishedAt: '2026-03-03',
    modifiedAt: "2026-12-12",
    author: "Equipo de ClinicNova",
    authorRole: "Gestión de citas",
    authorAvatar: "/original-icon.png",
    coverImage: 'https://readdy.ai/api/search-image?query=business%20ROI%20calculation%20medical%20clinic%20financial%20growth%20chart%20upward%20trend%20clean%20modern%20office%20desk%20calculator%20documents%20professional%20healthcare%20business%20analytics&width=1200&height=630&seq=blog006&orientation=landscape',
    featured: false,
    tags: ['ROI', 'Negocio', 'Rentabilidad', 'Automatización'],
    content: [
      {"type": "paragraph", "text": "El lunes se cubre una cancelación con una cita del miércoles. Si nadie ocupa el miércoles, has atendido al mismo número de personas. El adelanto puede tener valor para el paciente, pero por sí solo no genera una visita adicional."},
      {"type": "h2", "text": "Trabaja con el margen por visita"},
      {"type": "paragraph", "text": "Resta del ingreso de una visita los gastos que aparecen al atenderla, como materiales y costes variables de personal. Divide la cuota mensual entre ese margen y redondea hacia arriba."},
      {"type": "h2", "text": "Ejemplo con cifras hipotéticas"},
      {"type": "list", "items": ["Con un margen de 50 € y una cuota de 190 €, necesitas cuatro visitas adicionales al mes para cubrir la cuota.", "Si añades 290 € de alta repartidos en doce meses, el coste mensual equivalente sube a 214,17 €. En ese escenario necesitas cinco visitas.", "Si solo consigues tres visitas adicionales, generan 150 € de margen. Quedan 40 € para cubrir la cuota ordinaria, antes del alta y otros gastos."]},
      {"type": "h2", "text": "Comprueba el resultado al cierre"},
      {"type": "paragraph", "text": "Cuenta visitas realizadas y cobradas. Si una cadena de adelantos acaba en una única reserva adicional, cuenta solo esa visita. Registra aparte las horas de recepción liberadas y comprueba a qué se dedicaron antes de asignarles un valor monetario."},
    ]
  }
];
