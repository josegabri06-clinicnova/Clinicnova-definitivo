import { useState } from 'react';

const faqs = [
  { question: '¿Sustituye a mi programa de gestión?', answer: 'Primero revisamos dónde se anotan las citas. Podemos consultar disponibilidad y gestionar eventos en Google Calendar. Otras conexiones requieren validación previa.' },
  { question: '¿Qué pasa si el paciente cancela?', answer: 'Con la recuperación automática activada, ClinicNova ofrece el hueco por WhatsApp a un máximo de tres pacientes del mismo profesional. Solo adelanta una cita si cabe completa y el hueco sigue libre al aceptar. Las demás conservan su hora.' },
  { question: '¿Qué hace la IA?', answer: 'El asistente opcional responde dudas administrativas y puede derivar la conversación a recepción. Las decisiones clínicas corresponden al equipo sanitario.' },
  { question: '¿Qué necesitamos para empezar?', answer: 'Validamos el número de WhatsApp Business, las plantillas, la agenda y los permisos. Acordamos el calendario de activación tras revisar estos requisitos y el contrato de tratamiento de datos.' },
  { question: '¿Hay permanencia?', answer: 'La suscripción es mensual sin permanencia. La garantía de 14 días desde la activación cubre la primera cuota mensual. El alta tiene condiciones específicas que puedes consultar en el apartado 6 de las condiciones.' },
];

export default function FAQ() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const toggle = (idx: number) => {
    setOpenIndex(openIndex === idx ? null : idx);
  };

  return (
    <section id="faq" className="py-28 md:py-36 bg-white text-[#0c2145] border-t border-slate-200">
      <div className="max-w-4xl mx-auto px-6">
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto mb-20">
          <span className="text-xs uppercase tracking-[0.2em] text-slate-600 font-medium mb-4 block">
            Antes de empezar
          </span>
          <h2 className="text-4xl sm:text-6xl font-semibold tracking-[-0.035em] text-[#0c2145] leading-[1.08] mb-6">
            Preguntas frecuentes
          </h2>
          <p className="text-lg text-slate-600 font-normal leading-relaxed">
            Resolvemos las dudas más habituales de recepción y dirección.
          </p>
        </div>

        {/* Minimalist Accordion */}
        <div className="divide-y divide-slate-200 border-y border-slate-200">
          {faqs.map((faq, index) => {
            const isOpen = openIndex === index;
            return (
              <div key={index} className="py-6">
                <button
                  onClick={() => toggle(index)}
                  className="w-full flex items-center justify-between text-left group cursor-pointer pr-2"
                  aria-expanded={isOpen}
                >
                  <span
                    className={`text-lg sm:text-xl font-normal transition-colors pr-6 ${
                      isOpen ? 'text-[#0c2145]' : 'text-slate-700 group-hover:text-[#0c2145]'
                    }`}
                  >
                    {faq.question}
                  </span>
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs text-slate-600 border border-blue-200 transition-transform duration-200 flex-shrink-0 ${
                      isOpen ? 'rotate-45 text-[#0c2145] border-blue-300' : 'group-hover:border-blue-400'
                    }`}
                  >
                    +
                  </span>
                </button>

                {isOpen && (
                  <div className="pt-4 pr-12 text-sm sm:text-base text-slate-600 font-normal leading-relaxed">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
