import ValorHuecos from "@/components/ValorHuecos";

export default function Calculadora({ alSolicitar }: { alSolicitar: () => void }) {
  return <section id="calculo" className="bg-[#ebf4f6] text-slate-950 scroll-mt-16">
    <div className="mx-auto max-w-6xl px-5 sm:px-6 py-14 md:py-20 grid lg:grid-cols-5 gap-9 items-start">
      <div className="lg:col-span-2">
        <p className="text-teal-800 font-semibold text-sm mb-5">Calculadora de rentabilidad</p>
        <h2 className="text-4xl sm:text-5xl font-semibold tracking-tight">¿Cuántas visitas cubrirían el coste?</h2>
        <p className="mt-5 text-lg text-slate-700 leading-relaxed">Adelantar una cita cubre el lunes y libera el jueves. El beneficio depende de si ese jueves te permite atender a alguien más.</p>
        <p className="mt-4 text-slate-700">Prueba primero con cero visitas adicionales. Después compara con las que crees que podrías atender en un mes.</p>
        <p className="mt-5 text-sm text-slate-700">Una sede · Esencial hasta 2 profesionales · Clínica hasta 6</p>
      </div>
      <div className="lg:col-span-3 rounded-3xl p-5 sm:p-7 bg-white shadow-sm border border-slate-200 min-w-0">
        <ValorHuecos/>
        <a href="#contact" onClick={alSolicitar} className="inline-block text-center rounded-full bg-teal-800 hover:bg-teal-900 px-6 py-3 mt-5 font-semibold text-white">Revisar mi caso en 15 minutos →</a>
      </div>
    </div>
  </section>;
}
