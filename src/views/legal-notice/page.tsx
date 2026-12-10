import LegalPage, { S, Box, UL, L } from '../../components/legal/LegalPage';
import { LEGAL, datoLegal, titular } from '../../lib/legal-info';

export default function LegalNotice() {
  return (
    <LegalPage
      title="Aviso legal"
      path="/aviso-legal"
      description="Aviso legal de ClinicNova: datos identificativos del titular, condiciones de uso del sitio web, propiedad intelectual y legislación aplicable."
    >
      <S n={1} title="Datos identificativos del titular">
        <p>
          En cumplimiento del artículo 10 de la Ley 34/2002, de 11 de julio, de Servicios de la Sociedad de la
          Información y de Comercio Electrónico (LSSI-CE), se informa de los datos del titular de {LEGAL.dominio}:
        </p>
        <Box>
          <p><strong>Titular:</strong> {datoLegal(LEGAL.razonSocial)}</p>
          <p><strong>Nombre comercial:</strong> {LEGAL.marca}</p>
          <p><strong>NIF:</strong> {datoLegal(LEGAL.nif)}</p>
          <p><strong>Domicilio:</strong> {LEGAL.domicilio}</p>
          {LEGAL.registroMercantil && <p><strong>Datos registrales:</strong> {LEGAL.registroMercantil}</p>}
          <p><strong>Correo electrónico:</strong> {LEGAL.email}</p>
          <p><strong>Teléfono:</strong> {LEGAL.telefono}</p>
        </Box>
        <p>
          {LEGAL.marca} es un software en la nube (SaaS) para clínicas privadas. No es un centro sanitario ni presta
          asistencia sanitaria: las decisiones clínicas corresponden siempre a los profesionales de cada clínica.
        </p>
      </S>

      <S n={2} title="Objeto y aceptación">
        <p>
          Este aviso regula el uso del sitio web {LEGAL.dominio}. Navegar por él atribuye la condición de usuario.
          La contratación del servicio por parte de las clínicas se rige además por las{' '}
          <L to="/terminos-de-uso">condiciones de contratación y uso</L> y por el{' '}
          <L to="/contrato-encargado-tratamiento">contrato de encargado del tratamiento</L>.
        </p>
      </S>

      <S n={3} title="Uso del sitio web">
        <p>El usuario se compromete a usar el sitio de forma lícita y, en particular, a no:</p>
        <UL>
          <li>Reproducir, distribuir o transformar sus contenidos sin autorización.</li>
          <li>Intentar acceder a áreas restringidas, sistemas o datos de terceros, ni eludir medidas de seguridad.</li>
          <li>Introducir programas maliciosos o realizar acciones que dañen o sobrecarguen el sitio.</li>
          <li>Usar el sitio para enviar comunicaciones no solicitadas o con fines fraudulentos.</li>
        </UL>
      </S>

      <S n={4} title="Propiedad intelectual e industrial">
        <p>
          El software, el diseño, los textos, los logotipos y la marca {LEGAL.marca} pertenecen a {titular()} o a sus
          licenciantes. El acceso al sitio no concede ninguna licencia sobre ellos, salvo la estrictamente necesaria
          para navegar. Las marcas de terceros que se citan (WhatsApp, Meta, Google y otras) pertenecen a sus
          titulares y se mencionan solo para describir integraciones técnicas, sin implicar patrocinio.
        </p>
      </S>

      <S n={5} title="Responsabilidad">
        <p>
          {titular()} procura que la información del sitio sea exacta y esté actualizada, pero no garantiza la ausencia
          de errores ni la disponibilidad ininterrumpida del sitio. La información publicada es comercial y divulgativa:
          no constituye asesoramiento médico, legal ni fiscal. No respondemos del contenido de sitios de terceros
          enlazados, aunque retiraremos cualquier enlace en cuanto tengamos conocimiento efectivo de que es ilícito.
        </p>
        <p>
          Las cifras de resultados que se muestran en el sitio (por ejemplo, reducción de ausencias) son estimaciones o
          ejemplos basados en casos de uso y no constituyen una garantía de resultado.
        </p>
      </S>

      <S n={6} title="Protección de datos y cookies">
        <p>
          El tratamiento de datos personales se explica en la <L to="/politica-de-privacidad">política de privacidad</L> y
          el uso de cookies en la <L to="/politica-de-cookies">política de cookies</L>. Si es paciente de una clínica que
          usa {LEGAL.marca}, consulte la <L to="/privacidad-pacientes">información para pacientes</L>.
        </p>
      </S>

      <S n={7} title="Legislación aplicable y jurisdicción">
        <p>
          Este aviso se rige por la legislación española. Si el usuario es consumidor, serán competentes los juzgados de
          su domicilio. En los demás casos, las partes se someten a los juzgados y tribunales de {LEGAL.fuero}.
        </p>
      </S>

      <S n={8} title="Contacto">
        <p>
          Para cualquier consulta o reclamación: {LEGAL.email} · {LEGAL.telefono}.
        </p>
      </S>
    </LegalPage>
  );
}
