import LegalPage, { S, Box, UL, L } from '../../../components/legal/LegalPage';
import { LEGAL, datoLegal, titular } from '../../../lib/legal-info';

/**
 * Contrato de encargado del tratamiento (art. 28.3 RGPD y art. 33 LOPDGDD).
 * Basado en la estructura de las cláusulas de la Decisión de Ejecución (UE) 2021/915 y en la guía
 * de la AEPD «Directrices para la elaboración de contratos entre responsables y encargados».
 */
export default function ContratoEncargado() {
  return (
    <LegalPage
      title="Contrato de encargado del tratamiento"
      path="/contrato-encargado-tratamiento"
      description="Contrato de encargado del tratamiento (art. 28 RGPD) entre cada clínica cliente y ClinicNova para los datos de sus pacientes."
    >
      <S title="Partes">
        <Box>
          <p><strong>Responsable del tratamiento («la Clínica»):</strong> el cliente que contrata {LEGAL.marca}, identificado en la propuesta o pedido aceptado.</p>
          <p><strong>Encargado del tratamiento («el Encargado»):</strong> {datoLegal(LEGAL.razonSocial)} ({LEGAL.marca}), NIF {datoLegal(LEGAL.nif)}, {LEGAL.domicilio}, {LEGAL.emailPrivacidad}.</p>
        </Box>
        <p>
          Este contrato forma parte de las <L to="/terminos-de-uso">condiciones de contratación</L> y se acepta al
          contratar el servicio. Si la Clínica lo prefiere, puede solicitar una copia para firmar en {LEGAL.email}. Dura lo
          mismo que el contrato de servicio y, después, lo necesario para cumplir la cláusula 11.
        </p>
      </S>

      <S n={1} title="Objeto, naturaleza y finalidad">
        <p>
          El Encargado trata datos personales por cuenta de la Clínica solo para prestarle el servicio {LEGAL.marca}:
          alojar y gestionar su agenda, pacientes, historia clínica, presupuestos y facturación; enviar y recibir mensajes de
          WhatsApp con sus pacientes (citas, recordatorios, cambios, huecos libres y, si la Clínica lo activa, respuestas del
          asistente de IA); dar soporte técnico y mantener la seguridad de la plataforma.
        </p>
      </S>

      <S n={2} title="Datos y categorías de interesados">
        <UL>
          <li><strong>Interesados:</strong> pacientes y potenciales pacientes de la Clínica, sus representantes legales, y el personal de la Clínica que usa la plataforma.</li>
          <li><strong>Datos identificativos y de contacto:</strong> nombre, teléfono, email, DNI cuando la Clínica lo registre, dirección.</li>
          <li><strong>Datos de citas y comunicaciones:</strong> fechas, profesional, tratamiento o motivo, mensajes de WhatsApp.</li>
          <li><strong>Categorías especiales:</strong> datos de salud (historia clínica, alergias, odontograma, tratamientos, documentos clínicos).</li>
          <li><strong>Datos económicos:</strong> presupuestos, facturas y pagos.</li>
          <li><strong>Datos del personal:</strong> nombre, email, rol, registros de acceso.</li>
        </UL>
      </S>

      <S n={3} title="Instrucciones de la Clínica">
        <p>
          El Encargado tratará los datos únicamente siguiendo las instrucciones documentadas de la Clínica, que son este
          contrato, la configuración que la Clínica haga en el panel y las que comunique por escrito. Si una instrucción
          infringe, a su juicio, la normativa de protección de datos, lo comunicará de inmediato a la Clínica. No usará los
          datos para fines propios ni para entrenar modelos de inteligencia artificial.
        </p>
      </S>

      <S n={4} title="Confidencialidad">
        <p>
          Las personas autorizadas por el Encargado para tratar los datos se han comprometido por escrito a guardar
          confidencialidad, también después de su relación, y solo acceden a los datos cuando es necesario para prestar el
          servicio o atender una incidencia o petición de la Clínica.
        </p>
      </S>

      <S n={5} title="Seguridad (art. 32 RGPD)">
        <p>El Encargado aplica, como mínimo, estas medidas, que revisará periódicamente:</p>
        <UL>
          <li>Cifrado de las comunicaciones (TLS) y cifrado en reposo de la base de datos y los archivos.</li>
          <li>Separación lógica de los datos de cada clínica y control de acceso por usuario, rol y perfil con PIN.</li>
          <li>Verificación en dos pasos disponible para los usuarios de la Clínica.</li>
          <li>Registro de accesos de solo lectura: quién consulta cada ficha o historial, cuándo y desde qué IP.</li>
          <li>Enlaces de paciente firmados y con caducidad.</li>
          <li>Copias de seguridad automáticas y capacidad de restaurar los datos.</li>
          <li>Gestión de vulnerabilidades, mínimo privilegio en las claves de los proveedores y procedimiento de respuesta a incidentes.</li>
        </UL>
        <p>
          La Clínica es responsable de la seguridad de sus dispositivos y de gestionar correctamente las altas y bajas de
          sus usuarios.
        </p>
      </S>

      <S n={6} title="Brechas de seguridad">
        <p>
          El Encargado notificará a la Clínica cualquier brecha que afecte a sus datos sin dilación indebida y, en todo caso,
          en un máximo de 24 horas desde que tenga constancia, con la información disponible (naturaleza, categorías y número
          aproximado de afectados, consecuencias probables y medidas adoptadas), para que la Clínica pueda notificarla a la
          AEPD en 72 horas y, si procede, a los pacientes. Corresponde a la Clínica decidir y hacer esas notificaciones.
        </p>
      </S>

      <S n={7} title="Derechos de los interesados">
        <p>
          El Encargado ayudará a la Clínica a responder a los derechos de acceso, rectificación, supresión, oposición,
          limitación y portabilidad. El panel permite a la Clínica consultar, corregir y exportar los datos de un paciente.
          Si un paciente se dirige directamente al Encargado, este lo trasladará a la Clínica en un máximo de 5 días hábiles
          sin responder por su cuenta, salvo para indicarle que se dirija a la Clínica.
        </p>
      </S>

      <S n={8} title="Ayuda en otras obligaciones">
        <p>
          El Encargado facilitará a la Clínica la información razonable que necesite para sus evaluaciones de impacto,
          consultas previas a la AEPD y registro de actividades de tratamiento. El Encargado mantiene su propio registro de
          las categorías de tratamiento que realiza por cuenta de sus clientes (art. 30.2 RGPD).
        </p>
      </S>

      <S n={9} title="Subencargados">
        <p>
          La Clínica autoriza de forma general al Encargado a recurrir a los subencargados que figuran en la{' '}
          <L to="/subencargados">lista de subencargados</L>. El Encargado avisará por email a la Clínica con al menos 30 días
          de antelación antes de añadir o sustituir un subencargado. Si la Clínica se opone por motivos razonables
          relacionados con la protección de datos, las partes buscarán una solución y, si no la hay, la Clínica podrá
          resolver el contrato sin penalización. El Encargado impone a cada subencargado, por contrato, las mismas
          obligaciones de protección de datos y responde ante la Clínica de su cumplimiento.
        </p>
      </S>

      <S n={10} title="Transferencias internacionales">
        <p>
          Solo se transfieren datos fuera del Espacio Económico Europeo a los subencargados de la lista, con las garantías
          del capítulo V del RGPD indicadas en ella (decisión de adecuación del Marco de Privacidad UE-EE. UU. o cláusulas
          contractuales tipo, más medidas complementarias como el cifrado).
        </p>
      </S>

      <S n={11} title="Fin del servicio: devolución y supresión">
        <p>
          Al terminar el contrato, la Clínica puede descargar sus datos durante 30 días. Pasado ese plazo, el Encargado
          suprimirá los datos de la Clínica, incluidas las copias, en un máximo de 90 días adicionales (las copias de
          seguridad se sobrescriben en su ciclo normal), salvo que la Clínica pida por escrito la devolución en un formato
          estructurado o que una ley obligue al Encargado a conservarlos, en cuyo caso los mantendrá bloqueados. El
          Encargado certificará la supresión si la Clínica lo pide.
        </p>
        <p>
          Recuerde que la Clínica tiene obligación de conservar la historia clínica durante al menos 5 años desde el alta de
          cada proceso asistencial (art. 17 de la Ley 41/2002, ampliado en algunas comunidades autónomas). Debe descargarla
          antes de que se supriman los datos.
        </p>
      </S>

      <S n={12} title="Auditoría">
        <p>
          El Encargado pondrá a disposición de la Clínica la información necesaria para demostrar el cumplimiento de este
          contrato y permitirá auditorías, por la Clínica o un auditor independiente con deber de confidencialidad, con un
          preaviso razonable de al menos 30 días, en horario laboral y sin acceder a datos de otros clientes. Cada parte
          asume sus propios costes.
        </p>
      </S>

      <S n={13} title="Obligaciones de la Clínica">
        <UL>
          <li>Tener base jurídica para el tratamiento e informar a sus pacientes (art. 13 y 14 RGPD).</li>
          <li>Recabar, cuando sea necesario, el consentimiento de los pacientes para recibir mensajes de WhatsApp y, en especial, comunicaciones promocionales.</li>
          <li>Decidir si activa el asistente de IA y revisar su configuración.</li>
          <li>Velar, antes y durante el tratamiento, por que el Encargado cumpla el RGPD, y supervisar el tratamiento.</li>
        </UL>
      </S>

      <S n={14} title="Responsabilidad y ley aplicable">
        <p>
          Si el Encargado trata los datos para otra finalidad o incumple este contrato, será considerado responsable de
          ese tratamiento y responderá de las infracciones en que haya incurrido. Este contrato se rige por la ley española y
          el RGPD; para controversias, las partes se someten a los juzgados de {LEGAL.fuero}.
        </p>
        <p className="text-sm text-[#6B7280]">
          Encargado: {titular()}. Versión {LEGAL.version}.
        </p>
      </S>
    </LegalPage>
  );
}
