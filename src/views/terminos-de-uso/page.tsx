import LegalPage, { S, Box, UL, L } from '../../components/legal/LegalPage';
import { LEGAL, datoLegal, titular } from '../../lib/legal-info';

export default function TerminosDeUso() {
  return (
    <LegalPage
      title="Condiciones de contratación y uso"
      path="/terminos-de-uso"
      description="Condiciones generales de contratación y uso de ClinicNova para clínicas y profesionales sanitarios: servicio, precios, duración, baja, responsabilidad y protección de datos."
    >
      <S n={1} title="Partes y ámbito">
        <Box>
          <p><strong>Prestador:</strong> {datoLegal(LEGAL.razonSocial)} ({LEGAL.marca}), NIF {datoLegal(LEGAL.nif)}, {LEGAL.domicilio}. Contacto: {LEGAL.email}.</p>
          <p><strong>Cliente:</strong> la clínica, centro o profesional sanitario que contrata el servicio, identificado en el pedido o en la propuesta aceptada.</p>
        </Box>
        <p>
          {LEGAL.marca} se dirige exclusivamente a <strong>empresas y profesionales</strong> que actúan dentro de su
          actividad. El cliente declara contratar con ese carácter, por lo que no le es aplicable la normativa de
          consumidores y usuarios (incluido el derecho de desistimiento de 14 días), sin perjuicio de la garantía de
          satisfacción de la cláusula 6.
        </p>
        <p>
          Estas condiciones, junto con la propuesta o el pedido aceptado y el{' '}
          <L to="/contrato-encargado-tratamiento">contrato de encargado del tratamiento</L>, forman el contrato completo.
          Si hay contradicción, prevalece lo pactado expresamente en la propuesta. El contrato se puede formalizar en
          castellano y queda archivado por el prestador; el cliente puede pedir una copia en cualquier momento.
        </p>
      </S>

      <S n={2} title="Servicio">
        <p>{LEGAL.marca} es un software en la nube (SaaS) que, según el plan contratado, incluye:</p>
        <UL>
          <li>Asistente de WhatsApp para pedir, cambiar y anular citas, recordatorios y aviso de huecos libres, mediante la API oficial de WhatsApp Business de Meta.</li>
          <li>Agenda sincronizada con Google Calendar y portal del paciente con enlaces firmados.</li>
          <li>Panel de gestión: pacientes, historia clínica, presupuestos, facturación e informes, equipo y perfiles con PIN, registro de accesos.</li>
          <li>Asistente de IA opcional para preguntas libres de los pacientes (desactivado por defecto).</li>
        </UL>
        <p>
          El módulo de facturación ayuda a la clínica a emitir y organizar sus facturas, pero en esta versión <strong>no es
          todavía un sistema VERI*FACTU</strong> ni envía registros a la Agencia Tributaria. El prestador adaptará el
          software al Reglamento de sistemas informáticos de facturación (Real Decreto 1007/2023) antes de la fecha en que
          sea obligatorio y lo comunicará a los clientes. Hasta entonces, la clínica es responsable de que su facturación
          cumpla la normativa fiscal.
        </p>
        <p>
          {LEGAL.marca} es una herramienta de gestión administrativa: no es un producto sanitario, no realiza diagnósticos
          y no sustituye el criterio de los profesionales. El contenido clínico que se registra es responsabilidad de la
          clínica.
        </p>
      </S>

      <S n={3} title="Alta y puesta en marcha">
        <p>
          Tras aceptar la propuesta y abonar la cuota de alta, el prestador configura la cuenta, el número de WhatsApp de
          la clínica (que debe ser de su titularidad y verificado en Meta Business), la agenda y los usuarios, y forma al
          equipo. El cliente debe facilitar la información necesaria y aceptar las condiciones de WhatsApp Business y de
          Google que le correspondan como titular de esas cuentas.
        </p>
      </S>

      <S n={4} title="Precios y pago">
        <UL>
          <li>Los precios son los de la propuesta o, en su defecto, los publicados en la web al contratar. <strong>No incluyen IVA</strong>, que se añadirá al tipo vigente.</li>
          <li>La cuota de alta se paga una vez, al contratar. La cuota del plan se paga por adelantado cada mes (o cada año, si así se pacta).</li>
          <li>Quién asume los cargos que Meta factura por los mensajes de plantilla de WhatsApp se indica en la propuesta.</li>
          <li>Si un pago se devuelve o no se abona, avisaremos al cliente y, pasados 15 días desde el aviso, podremos suspender el servicio hasta su regularización, sin borrar sus datos.</li>
          <li>Podemos actualizar los precios avisando con 30 días de antelación; si el cliente no está de acuerdo, puede darse de baja antes de que se apliquen.</li>
        </UL>
      </S>

      <S n={5} title="Duración y baja">
        <p>
          El contrato es mensual y se renueva automáticamente, <strong>sin permanencia</strong>. El cliente puede darse de
          baja en cualquier momento escribiendo a {LEGAL.email}; la baja surte efecto al final del periodo ya pagado y no se
          cobrarán más cuotas. El prestador puede resolver el contrato con 30 días de preaviso, o de inmediato si el
          cliente incumple gravemente estas condiciones (por ejemplo, uso ilícito o envío de spam por WhatsApp).
        </p>
        <p>
          Al terminar, el cliente dispone de 30 días para descargar sus datos. Después, el prestador los devuelve o los
          suprime según indique la clínica, como establece el contrato de encargado del tratamiento.
        </p>
      </S>

      <S n={6} title="Garantía de satisfacción de 14 días">
        <p>
          Si en los 14 días naturales siguientes a la activación del servicio el cliente no está satisfecho, puede darse de
          baja y le devolveremos la primera cuota mensual. La cuota de alta corresponde al trabajo de configuración y
          formación ya realizado y no es reembolsable, salvo que el servicio no haya podido ponerse en marcha por causa
          imputable al prestador.
        </p>
      </S>

      <S n={7} title="Obligaciones del cliente">
        <UL>
          <li>Custodiar las credenciales, PIN y segundo factor de sus usuarios, y dar de baja a quienes dejen la clínica.</li>
          <li>Tener base jurídica para tratar los datos de sus pacientes e informarles (ver la <L to="/privacidad-pacientes">información para pacientes</L>, que puede usar como modelo).</li>
          <li>Enviar mensajes de WhatsApp solo a pacientes que hayan facilitado su número a la clínica y aceptado recibir avisos por esa vía, y respetar las peticiones de baja. Las comunicaciones promocionales exigen consentimiento previo del paciente.</li>
          <li>Cumplir la Política de WhatsApp Business y las Políticas de Comercio de Meta.</li>
          <li>No usar la plataforma para fines ilícitos, no intentar acceder a datos de otras clínicas, no hacer ingeniería inversa ni revender el servicio.</li>
        </UL>
      </S>

      <S n={8} title="Disponibilidad y soporte">
        <p>
          Nos comprometemos a una disponibilidad mensual del 99 %, excluido el mantenimiento programado (avisado con 48 horas,
          en horario de baja actividad) y las caídas de servicios de terceros fuera de nuestro control (Meta, Google,
          proveedores de red). El soporte se presta por email y WhatsApp en días laborables. Si la disponibilidad baja del
          compromiso por causa nuestra, el cliente puede pedir un descuento proporcional en la cuota del mes afectado.
        </p>
      </S>

      <S n={9} title="Protección de datos">
        <p>
          El prestador trata los datos de los pacientes como encargado del tratamiento de la clínica, en los términos del{' '}
          <L to="/contrato-encargado-tratamiento">contrato de encargado del tratamiento</L>, que el cliente acepta al
          contratar y que forma parte de este contrato. Los datos del propio cliente se tratan según la{' '}
          <L to="/politica-de-privacidad">política de privacidad</L>.
        </p>
      </S>

      <S n={10} title="Propiedad intelectual">
        <p>
          El software es de {titular()}. El cliente recibe una licencia de uso no exclusiva e intransferible mientras el
          contrato esté vigente. Los datos que el cliente introduce son suyos.
        </p>
      </S>

      <S n={11} title="Responsabilidad">
        <p>
          Cada parte responde de los daños que cause por incumplir el contrato. Salvo dolo, culpa grave o daños a las
          personas, la responsabilidad total del prestador se limita a las cantidades pagadas por el cliente en los 12 meses
          anteriores al hecho que la origine, y no incluye el lucro cesante. Esta limitación no afecta a la responsabilidad
          que corresponda a cada parte frente a los interesados y a las autoridades según el RGPD.
        </p>
      </S>

      <S n={12} title="Confidencialidad">
        <p>
          Ambas partes guardarán secreto sobre la información confidencial de la otra durante el contrato y después de su
          terminación.
        </p>
      </S>

      <S n={13} title="Cambios en las condiciones">
        <p>
          Si modificamos estas condiciones, avisaremos a los clientes por email con 30 días de antelación. Si el cliente no
          está de acuerdo, puede darse de baja antes de la entrada en vigor sin coste.
        </p>
      </S>

      <S n={14} title="Ley y jurisdicción">
        <p>
          El contrato se rige por la ley española. Para cualquier controversia, las partes se someten a los juzgados y
          tribunales de {LEGAL.fuero}.
        </p>
      </S>
    </LegalPage>
  );
}
