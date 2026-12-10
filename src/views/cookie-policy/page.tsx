import LegalPage, { S, UL, L, Table } from '../../components/legal/LegalPage';
import { LEGAL } from '../../lib/legal-info';
import { openCookieSettings } from '../../utils/cookie-consent';

export default function CookiePolicy() {
  return (
    <LegalPage
      title="Política de cookies"
      path="/politica-de-cookies"
      description="Qué cookies y almacenamiento local usa ClinicNova, para qué, cuánto duran y cómo cambiar su configuración."
    >
      <S n={1} title="Qué son">
        <p>
          Las cookies y tecnologías similares (como el almacenamiento local del navegador) guardan información en su
          dispositivo. El artículo 22.2 de la LSSI-CE exige su consentimiento, salvo para las estrictamente necesarias
          para prestar un servicio que usted ha pedido.
        </p>
      </S>

      <S n={2} title="Qué usamos">
        <p>
          <strong>Hoy {LEGAL.dominio} solo usa almacenamiento técnico, exento de consentimiento.</strong> No usamos
          cookies de análisis, de publicidad ni de seguimiento, y la web no carga píxeles de redes sociales. Las fuentes
          e iconos se sirven desde nuestro propio dominio, sin conexiones a Google Fonts ni a otros CDN.
        </p>
        <Table
          head={['Nombre', 'Titular', 'Finalidad', 'Duración', 'Tipo']}
          rows={[
            ['cookie-consent, cookie-consent-date, cookie-consent-prefs, cookie-consent-version', LEGAL.marca, 'Recordar su decisión sobre cookies', '12 meses', 'Técnica (almacenamiento local)'],
            ['sb-…-auth-token', `${LEGAL.marca} (Supabase)`, 'Mantener la sesión de los usuarios del panel de la clínica', 'Hasta cerrar sesión', 'Técnica (almacenamiento local)'],
            ['clinicnova_* (preferencias, perfil activo, vista de agenda, avisos leídos)', LEGAL.marca, 'Recordar ajustes del panel elegidos por el usuario', 'Hasta borrarlos o cerrar sesión', 'Técnica / personalización solicitada'],
          ]}
        />
        <p>
          <strong>Conexión de WhatsApp (solo en el panel).</strong> Cuando una clínica pulsa «Conectar WhatsApp» en la
          configuración, se carga el SDK oficial de Meta para completar el alta en WhatsApp Business. Meta puede instalar
          sus propias cookies en ese momento; son necesarias para el servicio que la clínica ha pedido y se rigen por la{' '}
          <a href="https://www.facebook.com/privacy/policies/cookies/" target="_blank" rel="noopener noreferrer" className="text-[#2563EB] hover:underline">política de cookies de Meta</a>.
          No se carga en ninguna otra página.
        </p>
      </S>

      <S n={3} title="Si en el futuro añadimos cookies opcionales">
        <p>
          Antes de activar cualquier cookie de análisis o publicidad, actualizaremos esta tabla y le mostraremos un aviso
          con las opciones «Aceptar», «Rechazar» y «Configurar» al mismo nivel. No se instalará nada opcional hasta que lo
          acepte, y seguir navegando no se considerará aceptación.
        </p>
      </S>

      <S n={4} title="Cómo cambiar su configuración">
        <p>Puede revisar o cambiar su decisión en cualquier momento:</p>
        <button
          type="button"
          onClick={openCookieSettings}
          className="px-5 py-2.5 rounded-lg bg-[#0A0F1A] text-white text-sm font-semibold hover:bg-[#1F2937] cursor-pointer"
        >
          Configurar cookies
        </button>
        <p>También puede borrar las cookies y el almacenamiento local desde su navegador:</p>
        <UL>
          <li><a className="text-[#2563EB] hover:underline" href="https://support.google.com/chrome/answer/95647" target="_blank" rel="noopener noreferrer">Chrome</a></li>
          <li><a className="text-[#2563EB] hover:underline" href="https://support.mozilla.org/es/kb/Borrar%20cookies" target="_blank" rel="noopener noreferrer">Firefox</a></li>
          <li><a className="text-[#2563EB] hover:underline" href="https://support.apple.com/es-es/guide/safari/sfri11471/mac" target="_blank" rel="noopener noreferrer">Safari</a></li>
          <li><a className="text-[#2563EB] hover:underline" href="https://support.microsoft.com/es-es/microsoft-edge" target="_blank" rel="noopener noreferrer">Edge</a></li>
        </UL>
        <p>
          Si borra el almacenamiento técnico del panel, tendrá que volver a iniciar sesión.
        </p>
      </S>

      <S n={5} title="Más información">
        <p>
          Sobre el tratamiento de sus datos, consulte la <L to="/politica-de-privacidad">política de privacidad</L>.
          Contacto: {LEGAL.emailPrivacidad}.
        </p>
      </S>
    </LegalPage>
  );
}
