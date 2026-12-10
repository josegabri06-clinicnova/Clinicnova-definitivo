import LegalPage, { S, L, Table } from '../../../components/legal/LegalPage';
import { LEGAL, SUBENCARGADOS } from '../../../lib/legal-info';

export default function Subencargados() {
  return (
    <LegalPage
      title="Subencargados del tratamiento"
      path="/subencargados"
      description="Proveedores que tratan datos por cuenta de ClinicNova y de sus clínicas clientes, con su ubicación y garantías."
    >
      <S title="Lista vigente">
        <p>
          Estos son los proveedores que {LEGAL.marca} utiliza para prestar el servicio y que pueden tratar datos de las
          clínicas y de sus pacientes, conforme a la cláusula 9 del{' '}
          <L to="/contrato-encargado-tratamiento">contrato de encargado del tratamiento</L>. Avisamos a las clínicas con
          30 días de antelación antes de cualquier cambio.
        </p>
        <Table
          head={['Proveedor', 'Servicio', 'Datos', 'Ubicación', 'Garantías']}
          rows={SUBENCARGADOS.map((s) => [
            <a key={s.nombre} href={s.url} target="_blank" rel="noopener noreferrer" className="text-[#2563EB] hover:underline">{s.nombre}</a>,
            s.servicio + (s.opcional ? ' (opcional)' : ''),
            s.datos,
            s.ubicacion,
            s.garantias,
          ])}
        />
        <p>
          Para recibir los avisos de cambios o pedir copia de las garantías, escriba a {LEGAL.emailPrivacidad}.
        </p>
      </S>
    </LegalPage>
  );
}
