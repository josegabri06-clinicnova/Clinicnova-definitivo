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
    <section id="faq" className="py-28 md:py-36 bg-[#000000] text-white border-t border-white/[0.08]">
      <div className="max-w-4xl mx-auto px-6">
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto mb-20">
          <span className="text-xs uppercase tracking-[0.2em] text-neutral-500 font-mono mb-4 block">
            Preguntas Frecuentes
          </span>
          <h2 className="text-4xl sm:text-6xl font-semibold tracking-[-0.035em] text-white leading-[1.08] mb-6">
            Claridad en cada detalle.
          </h2>
          <p className="text-lg text-neutral-400 font-normal leading-relaxed">
            Todo lo que necesitas saber antes de implementar la automatización en tu consulta.
          </p>
        </div>

        {/* Minimalist Accordion */}
        <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
          {faqs.map((faq, index) => {
            const isOpen = openIndex === index;
            return (
              <div key={index} className="py-6">
                <button
                  onClick={() => toggle(index)}
                  className="w-full flex items-center justify-between text-left group cursor-pointer focus:outline-none"
                  aria-expanded={isOpen}
                >
                  <span
                    className={`text-lg sm:text-xl font-normal transition-colors pr-6 ${
                      isOpen ? 'text-white' : 'text-neutral-300 group-hover:text-white'
                    }`}
                  >
                    {faq.question}
                  </span>
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs text-neutral-400 border border-white/10 transition-transform duration-200 flex-shrink-0 ${
                      isOpen ? 'rotate-45 text-white border-white/30' : 'group-hover:border-white/20'
                    }`}
                  >
                    +
                  </span>
                </button>

                {isOpen && (
                  <div className="pt-4 pr-12 text-sm sm:text-base text-neutral-400 font-normal leading-relaxed">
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
