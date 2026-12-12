import LegalPage, { S, Box, UL, L, Table } from '../../components/legal/LegalPage';
import { LEGAL, SUBENCARGADOS, datoLegal, titular } from '../../lib/legal-info';

export default function PrivacyPolicy() {
  return (
    <LegalPage
      title="Política de privacidad"
      path="/politica-de-privacidad"
      description="Cómo trata ClinicNova los datos personales de visitantes, clínicas clientes y sus usuarios, y cómo trata por cuenta de las clínicas los datos de sus pacientes."
    >
      <S n={1} title="Quién trata sus datos">
        <Box>
          <p><strong>Responsable:</strong> {datoLegal(LEGAL.razonSocial)} ({LEGAL.marca})</p>
          <p><strong>NIF:</strong> {datoLegal(LEGAL.nif)}</p>
          <p><strong>Domicilio:</strong> {LEGAL.domicilio}</p>
          <p><strong>Contacto de privacidad:</strong> {LEGAL.emailPrivacidad}</p>
          {LEGAL.dpd && <p><strong>Delegado de Protección de Datos:</strong> {LEGAL.dpd}</p>}
        </Box>
        <p>
          {LEGAL.marca} actúa con dos papeles distintos, y esta política explica los dos:
        </p>
        <UL>
          <li>
            <strong>Como responsable</strong> de los datos de quienes visitan esta web, solicitan información o una demo,
            y de las clínicas clientes y sus usuarios (personal que accede al panel).
          </li>
          <li>
            <strong>Como encargado del tratamiento</strong> de los datos de los pacientes de cada clínica. En ese caso la
            responsable es la clínica, y {LEGAL.marca} solo trata los datos siguiendo sus instrucciones, según el{' '}
            <L to="/contrato-encargado-tratamiento">contrato de encargado del tratamiento</L>. Si es usted paciente, lea
            la <L to="/privacidad-pacientes">información para pacientes</L>.
          </li>
        </UL>
      </S>

      <S n={2} title="Datos que tratamos como responsables, para qué y con qué base legal">
        <Table
          head={['Tratamiento', 'Datos', 'Finalidad', 'Base jurídica', 'Conservación']}
          rows={[
            [
              'Solicitudes de información o demo',
              'Nombre o clínica, teléfono, email y lo que nos cuente',
              'Responder y, si lo pide, organizar la demo y enviarle una propuesta',
              'Aplicación de medidas precontractuales a petición del interesado (art. 6.1.b RGPD)',
              'Hasta 12 meses desde el último contacto si no llega a contratar',
            ],
            [
              'Clientes (clínicas)',
              'Datos del firmante y de facturación: nombre, NIF/CIF, dirección, email, teléfono, datos de pago',
              'Prestar el servicio, facturar, dar soporte y avisar de cambios en el servicio',
              'Ejecución del contrato (art. 6.1.b) y obligaciones legales fiscales y mercantiles (art. 6.1.c)',
              'Mientras dure el contrato y después 6 años (Código de Comercio) o 4 años (normativa tributaria), bloqueados',
            ],
            [
              'Usuarios del panel',
              'Nombre, email, rol, PIN cifrado, segundo factor, registros de acceso (fecha, IP, acción)',
              'Dar acceso seguro al panel y registrar quién consulta datos de pacientes',
              'Ejecución del contrato con la clínica (art. 6.1.b) y obligación de seguridad (art. 32 RGPD)',
              'Mientras el usuario esté activo; registros de acceso, al menos 2 años',
            ],
            [
              'Comunicaciones comerciales a clientes',
              'Email y teléfono',
              'Informar de novedades y productos similares a los contratados',
              'Art. 21.2 LSSI-CE (cliente previo), con posibilidad de oponerse en cada envío',
              'Hasta que se oponga',
            ],
            [
              'Seguridad de la web',
              'IP, navegador, fecha y ruta solicitada (registros técnicos)',
              'Prevenir abusos y ataques y resolver incidencias',
              'Interés legítimo en la seguridad de la red (art. 6.1.f y considerando 49 RGPD)',
              'Máximo 12 meses',
            ],
          ]}
        />
        <p>
          No tomamos decisiones basadas únicamente en tratamientos automatizados que produzcan efectos jurídicos sobre usted,
          ni elaboramos perfiles comerciales. No vendemos ni cedemos datos a terceros con fines comerciales.
        </p>
      </S>

      <S n={3} title="Datos de pacientes (como encargados)">
        <p>
          Las clínicas usan {LEGAL.marca} para gestionar citas, recordatorios por WhatsApp, historia clínica, presupuestos y
          facturación de sus pacientes. Estos datos incluyen datos de salud, que son categoría especial (art. 9 RGPD).
          La clínica decide qué datos introduce y para qué; {titular()} los trata solo para prestarle el servicio y nunca
          para fines propios. Las garantías concretas (confidencialidad, seguridad, subencargados, devolución y borrado de
          datos al terminar, ayuda con los derechos y con las brechas de seguridad) están en el{' '}
          <L to="/contrato-encargado-tratamiento">contrato de encargado del tratamiento</L>.
        </p>
      </S>

      <S n={4} title="Destinatarios y proveedores">
        <p>
          No comunicamos datos a terceros salvo obligación legal (por ejemplo, a la Agencia Tributaria o a jueces y
          tribunales). Para prestar el servicio nos apoyamos en proveedores que tratan datos por nuestra cuenta, con
          contrato de encargado firmado:
        </p>
        <Table
          head={['Proveedor', 'Servicio', 'Ubicación y garantías']}
          rows={SUBENCARGADOS.map((s) => [
            s.nombre,
            s.servicio,
            `${s.ubicacion}. ${s.garantias}.`,
          ])}
        />
        <p>
          La lista completa y actualizada está en <L to="/subencargados">subencargados</L>.
        </p>
      </S>

      <S n={5} title="Transferencias internacionales">
        <p>
          Algunos proveedores son empresas de Estados Unidos. Las transferencias se amparan en la decisión de adecuación
          del Marco de Privacidad de Datos UE-EE. UU. cuando el proveedor está certificado y, en todo caso, en las cláusulas
          contractuales tipo aprobadas por la Comisión Europea (art. 46 RGPD), junto con medidas adicionales como el
          cifrado en tránsito y en reposo. Puede pedirnos una copia de estas garantías en {LEGAL.emailPrivacidad}.
        </p>
      </S>

      <S n={6} title="Sus derechos">
        <p>Puede ejercer en cualquier momento, de forma gratuita, los derechos de:</p>
        <UL>
          <li><strong>Acceso</strong> a sus datos y a la información sobre su tratamiento.</li>
          <li><strong>Rectificación</strong> de datos inexactos o incompletos.</li>
          <li><strong>Supresión</strong>, cuando los datos ya no sean necesarios, salvo obligación legal de conservarlos.</li>
          <li><strong>Oposición</strong> al tratamiento basado en interés legítimo y a las comunicaciones comerciales.</li>
          <li><strong>Limitación</strong> del tratamiento.</li>
          <li><strong>Portabilidad</strong> de los datos que nos facilitó, en un formato estructurado.</li>
          <li><strong>Retirar el consentimiento</strong> dado, sin que afecte a lo tratado antes.</li>
        </UL>
        <p>
          Escríbanos a {LEGAL.emailPrivacidad} indicando qué derecho ejerce. Si tenemos dudas razonables sobre su identidad,
          podremos pedirle información adicional para confirmarla. Responderemos en el plazo de un mes, ampliable dos meses
          más en casos complejos (avisándole dentro del primer mes).
        </p>
        <p>
          Si es paciente de una clínica, dirija su solicitud a la clínica, que es la responsable. Si nos llega a nosotros,
          se la trasladaremos sin demora y la ayudaremos a responder.
        </p>
        <p>
          Si considera que no hemos atendido bien sus derechos, puede reclamar ante la Agencia Española de Protección de
          Datos (<a href="https://www.aepd.es" target="_blank" rel="noopener noreferrer" className="text-[#2563EB] hover:underline">www.aepd.es</a>).
        </p>
      </S>

      <S n={7} title="Seguridad">
        <p>
          Aplicamos medidas técnicas y organizativas adecuadas al riesgo de los datos de salud: cifrado en tránsito (TLS) y
          en reposo, separación de los datos de cada clínica, acceso por perfiles con PIN, verificación en dos pasos, registro
          de quién consulta cada ficha o historial, enlaces firmados y con caducidad para los pacientes, copias de seguridad y
          un procedimiento de gestión de brechas. Si se produce una brecha que afecte a datos de pacientes, avisaremos a la
          clínica sin dilación indebida para que pueda notificarla a la AEPD en 72 horas cuando proceda.
        </p>
      </S>

      <S n={8} title="Inteligencia artificial">
        <p>
          El asistente de WhatsApp funciona principalmente con menús y botones. Si la clínica activa el asistente de IA
          (desactivado por defecto), las preguntas libres de los pacientes se envían a Anthropic para generar la respuesta,
          sin historial clínico. El paciente es informado de que habla con un asistente automático y puede pedir hablar con
          una persona de la clínica. El asistente no da diagnósticos ni consejos médicos.
        </p>
      </S>

      <S n={9} title="Cookies">
        <p>
          Esta web solo usa almacenamiento técnico imprescindible. Los detalles están en la{' '}
          <L to="/politica-de-cookies">política de cookies</L>.
        </p>
      </S>

      <S n={10} title="Cambios en esta política">
        <p>
          Si cambiamos esta política de forma relevante, lo indicaremos en esta página con la nueva fecha de versión y, si
          afecta a clientes, se lo comunicaremos por email con antelación.
        </p>
      </S>
    </LegalPage>
  );
}
