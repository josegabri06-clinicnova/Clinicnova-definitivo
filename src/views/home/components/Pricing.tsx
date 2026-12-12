import { planesSede } from '@/lib/valor-huecos';

type Plan = {
  id: string;
  name: string;
  audience: string;
  price: string;
  priceUnit: string;
  setup: string;
  note?: string;
  highlighted?: boolean;
  features: string[];
};

const PLANS: Plan[] = [
  {
    id: 'esencial',
    name: 'Esencial',
    audience: '1 sede · hasta 2 profesionales',
    price: String(planesSede.esencial.cuota),
    priceUnit: '/ mes',
    setup: planesSede.esencial.alta + ' € de alta',
    features: [
      'WhatsApp Business con asistente de IA opcional',
      'Recordatorios con botones para confirmar, cambiar o anular',
      'Portal del paciente para reservar y gestionar sus citas',
      'Gestión de cancelaciones y cambios de cita',
      'Sincronización con Google Calendar',
    ],
  },
  {
    id: 'clinica',
    name: 'Clínica',
    audience: '1 sede · hasta 6 profesionales',
    price: String(planesSede.clinica.cuota),
    priceUnit: '/ mes',
    setup: planesSede.clinica.alta + ' € de alta',
    highlighted: true,
    features: [
      'Todo lo del plan Esencial',
      'Presupuestos por WhatsApp con seguimiento automático',
      'Facturación e informes fiscales',
      'Historia clínica con odontograma',
      'Perfiles con PIN para cada profesional',
    ],
  },
  {
    id: 'grupo',
    name: 'Grupo',
    audience: 'Grupos y franquicias desde 3 sedes',
    price: '220',
    priceUnit: '/ sede al mes',
    setup: '390 € de alta por sede',
    note: '190 €/sede a partir de 6 sedes',
    features: [
      'Todo lo del plan Clínica en cada sede',
      'Panel de dirección para cambiar de sede con un clic',
      'Agenda, equipo y datos separados por sede',
      'Puesta en marcha y formación en cada sede',
    ],
  },
];

export default function Pricing() {
  const scrollToContact = () => {
    const element = document.getElementById('contact');
    if (element) {
      element.scrollIntoView();
    }
  };

  return (
    <section id="pricing" className="py-28 md:py-36 bg-white text-[#0c2145] border-t border-slate-200">
      <div className="cn-width">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-14">
          <span className="text-xs uppercase tracking-[0.2em] text-slate-600 font-medium mb-4 block">
            Tarifas
          </span>
          <h2 className="text-4xl sm:text-6xl font-semibold tracking-[-0.035em] text-[#0c2145] leading-[1.08] mb-6">
            Un plan para cada equipo.
          </h2>
          <p className="text-lg sm:text-xl text-slate-600 font-normal leading-relaxed">
            Sin comisiones por cita y sin permanencia. Cada sede incluye 2.000 mensajes de WhatsApp al mes.
            Los mensajes adicionales se cobran a precio de coste de Meta.
          </p>
        </div>

        {/* Oferta de lanzamiento */}
        <div className="max-w-3xl mx-auto mb-12 flex flex-col sm:flex-row items-center justify-center gap-3 text-center rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] px-6 py-4">
          <span className="text-[11px] font-medium uppercase tracking-wider text-emerald-700 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full whitespace-nowrap">
            Primeras clínicas
          </span>
          <span className="text-sm text-slate-700">
            Consulta la promoción del 30 % sobre la cuota durante los primeros 6 meses. Documentaremos los resultados de forma agregada. Cualquier testimonio será voluntario.
          </span>
        </div>

        {/* Planes */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`relative flex flex-col rounded-[28px] p-6 xl:p-9 backdrop-blur-2xl ${
                plan.highlighted
                  ? 'bg-blue-50 border border-blue-300 shadow-[0_20px_60px_rgba(21,88,181,0.10)]'
                  : 'bg-white border border-slate-200 shadow-[0_20px_60px_rgba(21,88,181,0.06)]'
              }`}
            >
              {plan.highlighted && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 text-[11px] font-medium uppercase tracking-wider text-white bg-blue-600 px-3 py-1 rounded-full whitespace-nowrap">
                  Con presupuestos
                </span>
              )}

              <h3 className="text-2xl font-medium text-[#0c2145] tracking-[-0.02em]">{plan.name}</h3>
              <p className="text-xs text-slate-600 font-medium mt-2">{plan.audience}</p>

              <div className="flex items-baseline gap-1 mt-8">
                <span className="text-5xl sm:text-6xl font-semibold text-[#0c2145] tracking-tight">{plan.price}</span>
                <span className="text-2xl font-light text-slate-600">€</span>
                <span className="text-xs text-slate-600 ml-2 font-medium">{plan.priceUnit}</span>
              </div>
              <p className="text-sm text-slate-700 mt-3">+ {plan.setup}</p>
              <p className="text-xs text-slate-600 mt-1 min-h-[1rem]">{plan.note ?? ''}</p>

              <ul className="mt-8 pt-8 border-t border-slate-200 space-y-3 flex-1">
                {plan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-3">
                    <span className="text-emerald-700 text-sm mt-0.5 font-bold">✓</span>
                    <span className="text-sm text-slate-700 font-normal leading-relaxed">{feat}</span>
                  </li>
                ))}
              </ul>

              <button
                onClick={scrollToContact}
                className={`mt-10 w-full px-6 py-3.5 rounded-full font-medium text-xs transition-all shadow-sm cursor-pointer whitespace-nowrap ${
                  plan.highlighted
                    ? 'bg-blue-600 hover:bg-blue-700 text-white'
                    : 'bg-white hover:bg-blue-50 text-blue-700 border border-blue-200'
                }`}
              >
                Solicitar demo
              </button>
            </div>
          ))}
        </div>

        <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-3 text-center">
          <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
          <span className="text-xs text-slate-600">
            Precios sin IVA · Garantía de satisfacción de 14 días · Sin compromiso de permanencia
          </span>
        </div>
      </div>
    </section>
  );
}
