import LegalPage, { S, UL, L } from '../../../components/legal/LegalPage';
import { LEGAL } from '../../../lib/legal-info';

/**
 * Información de privacidad para los pacientes de las clínicas que usan ClinicNova.
 * El bot de WhatsApp enlaza aquí en su primer mensaje. La clínica es la responsable y
 * puede usar este texto como base de su propia política.
 */
export default function PrivacidadPacientes() {
  return (
    <LegalPage
      title="Información de privacidad para pacientes"
      path="/privacidad-pacientes"
      description="Si su clínica usa ClinicNova para gestionar sus citas por WhatsApp, aquí le explicamos quién trata sus datos, para qué y cómo ejercer sus derechos."
    >
      <S n={1} title="¿Quién es el responsable de sus datos?">
        <p>
          <strong>Su clínica.</strong> La clínica con la que pide cita es la responsable del tratamiento de sus datos.
          Sus datos de contacto aparecen en los mensajes que recibe y en su web. {LEGAL.marca} es el programa que la clínica
          utiliza para gestionar citas y mensajes, y trata sus datos solo por cuenta de la clínica y siguiendo sus
          instrucciones (encargado del tratamiento).
        </p>
      </S>

      <S n={2} title="¿Para qué se usan sus datos?">
        <UL>
          <li>Darle, cambiar o anular citas y enviarle recordatorios y confirmaciones por WhatsApp.</li>
          <li>Avisarle si queda libre un hueco antes de su cita, por si quiere adelantarla.</li>
          <li>Gestionar su historia clínica, presupuestos y facturas en la clínica.</li>
          <li>Solo si usted lo ha aceptado: enviarle recordatorios de revisión, solicitudes de opinión u otras comunicaciones de la clínica.</li>
        </UL>
      </S>

      <S n={3} title="¿Con qué base legal?">
        <UL>
          <li>Prestarle la asistencia sanitaria que ha solicitado y gestionar sus citas (art. 6.1.b y 9.2.h RGPD, Ley 41/2002 de autonomía del paciente).</li>
          <li>Cumplir obligaciones legales de conservación de la historia clínica y de facturación (art. 6.1.c RGPD).</li>
          <li>Su consentimiento para comunicaciones que no sean necesarias para su cita (art. 6.1.a RGPD), que puede retirar en cualquier momento.</li>
        </UL>
      </S>

      <S n={4} title="¿Habla con una persona o con una máquina?">
        <p>
          Los mensajes de WhatsApp los gestiona un <strong>asistente automático</strong>. Si la clínica tiene activado el
          asistente de inteligencia artificial, algunas respuestas las genera una IA. El asistente no da consejos médicos
          ni diagnósticos. Si prefiere hablar con una persona, escriba <strong>«RECEPCIÓN»</strong> o llame a la clínica.
        </p>
      </S>

      <S n={5} title="¿Quién más ve sus datos?">
        <p>
          Nadie fuera de la clínica, salvo obligación legal. Para funcionar, el servicio se apoya en proveedores técnicos
          (WhatsApp de Meta, Google Calendar, alojamiento en la nube y, solo si la clínica lo activa, un proveedor de IA),
          con contrato y garantías adecuadas, incluso cuando están fuera de la UE. Puede ver la{' '}
          <L to="/subencargados">lista de proveedores</L>.
        </p>
      </S>

      <S n={6} title="¿Cuánto tiempo se guardan?">
        <p>
          Los datos de sus citas, mientras sea paciente de la clínica. La historia clínica, como mínimo 5 años desde el alta
          de cada proceso asistencial, o más si lo exige la normativa de su comunidad autónoma. Las facturas, el tiempo que
          exige la normativa fiscal.
        </p>
      </S>

      <S n={7} title="¿Cómo dejar de recibir mensajes?">
        <p>
          Escriba <strong>«BAJA»</strong> en el chat de WhatsApp de la clínica y dejará de recibir recordatorios de revisión,
          solicitudes de opinión y cualquier otro mensaje que no sea imprescindible para una cita que usted haya pedido.
          También puede bloquear el número en WhatsApp.
        </p>
      </S>

      <S n={8} title="Sus derechos">
        <p>
          Puede pedir a su clínica el acceso, la rectificación, la supresión, la oposición, la limitación y la portabilidad
          de sus datos. Diríjase directamente a la clínica. Si nos escribe a nosotros ({LEGAL.emailPrivacidad}), le
          trasladaremos su petición a la clínica. Si no le atienden correctamente, puede reclamar ante la Agencia Española de
          Protección de Datos (<a href="https://www.aepd.es" target="_blank" rel="noopener noreferrer" className="text-[#2563EB] hover:underline">www.aepd.es</a>).
        </p>
      </S>
    </LegalPage>
  );
}
