import { useState } from "react";
import { Link } from "react-router-dom";

const escenas = {
  oferta: {
    lunes: "Disponible", jueves: "Reservada", titulo: "¿Te viene mejor el lunes?",
    mensaje: "Hay un hueco el lunes a las 11:30 con tu especialista. ¿Quieres adelantar tu cita del jueves a las 16:00?",
  },
  acepta: {
    lunes: "Reservada", jueves: "Disponible", titulo: "Adelanto confirmado",
    mensaje: "Tu cita pasa al lunes a las 11:30. La hora del jueves queda libre para otra reserva.",
  },
  mantiene: {
    lunes: "Disponible", jueves: "Reservada", titulo: "Conservas tu cita",
    mensaje: "Te esperamos el jueves a las 16:00. El lunes sigue disponible para otro paciente.",
  },
};

export default function Hero({ dental = false, alProbar }: { dental?: boolean; alProbar: () => void }) {
  const [paso, elegir] = useState<keyof typeof escenas>("oferta");
  const escena = escenas[paso];
  function responder(valor: keyof typeof escenas) {
    elegir(valor);
    alProbar();
  }
  return <header className="relative overflow-hidden bg-black text-white">
    <div aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_at_77%_47%,#0a2737,transparent_54%)]"/>
    <div className="relative mx-auto max-w-6xl px-5 sm:px-6 pt-28 pb-14 md:pt-36 md:pb-24 grid lg:grid-cols-2 gap-10 lg:gap-14 items-center">
      <div>
        <p className="text-sm font-medium text-sky-300 mb-5">ClinicNova para {dental ? "clínicas dentales" : "clínicas privadas"}</p>
        <h1 className="text-[2.9rem] sm:text-6xl xl:text-7xl font-semibold leading-[1.04] tracking-[-0.05em]">
          ¿Te cancelan una cita? <span className="text-sky-200">Ofrece el hueco por WhatsApp.</span>
        </h1>
        <p className="mt-6 text-neutral-300 text-lg leading-relaxed max-w-lg">ClinicNova busca automáticamente pacientes del mismo profesional cuya cita quepa en el hueco. Si uno acepta y la hora sigue libre, actualiza la agenda.</p>
        <div className="flex flex-wrap gap-3 mt-7 items-center">
          <a href="#contact" onClick={alProbar} className="rounded-full bg-white text-black py-3 px-5 font-semibold hover:bg-sky-100 text-sm">Pedir demo de 15 minutos</a>
          <a href="#calculo" onClick={alProbar} className="text-sm py-3 px-4 font-medium rounded-full border border-white/25 hover:bg-white/10">Calcular si me compensa ↓</a>
        </div>
        <p className="text-sm text-neutral-400 mt-4">Desde 190 €/mes y 290 € de alta · Sin IVA ni permanencia</p>
      </div>
      <section aria-label="Simulación del adelanto" className="rounded-[28px] bg-[#0d1721] border border-white/15 p-4 sm:p-6 shadow-2xl min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
          <h2 className="text-lg font-semibold">Prueba un adelanto</h2>
          <span className="text-xs text-sky-200">Simulación sin envíos</span>
        </div>
        <div aria-live="polite">
          <div className="flex justify-between items-center mb-3 gap-3 text-sm text-slate-300">
            <span>Agenda · Un especialista</span>
            <span className={paso === "acepta" ? "text-emerald-300" : "text-amber-200"}>{paso === "acepta" ? "45 min recuperados" : "Una cancelación"}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[[ "Lunes", "11:30", escena.lunes ], [ "Jueves", "16:00", escena.jueves ]].map(([dia, hora, estado]) =>
              <div key={dia} className={"rounded-2xl border px-3 py-3 sm:p-4 " + (estado === "Reservada" ? "bg-sky-400/10 border-sky-300/35 text-sky-200" : "border-dashed border-slate-500 text-slate-300")}>
                <p className="text-xs font-medium">{dia} · 45 min</p>
                <p className="text-2xl font-semibold my-1 text-white tabular-nums">{hora}</p>
                <p className="text-sm">{estado}</p>
              </div>)}
          </div>
          <div className="mt-5 bg-[#f0f7f5] text-slate-950 rounded-2xl p-4 sm:p-5">
            <p className="text-xs text-emerald-800 flex items-center gap-1.5 font-semibold mb-3"><i className="ri-whatsapp-line text-lg"/> WhatsApp del paciente</p>
            <h3 className="font-semibold">{escena.titulo}</h3>
            <p className="text-sm leading-relaxed mt-1 text-slate-700">{escena.mensaje}</p>
            {paso === "oferta" ? <div className="grid sm:grid-cols-2 gap-2 mt-4">
              <button onClick={() => responder("acepta")} className="py-3 rounded-xl font-semibold text-sm text-white bg-emerald-800 hover:bg-emerald-900 cursor-pointer">Adelantar cita</button>
              <button onClick={() => responder("mantiene")} className="py-3 rounded-xl font-semibold text-sm text-emerald-900 bg-white border border-emerald-900/20 cursor-pointer">Mantener mi cita</button>
            </div> : <div className="flex flex-wrap gap-3 items-center mt-4">
              <a className="px-4 py-3 rounded-xl font-semibold text-sm text-white bg-emerald-800" href="#calculo" onClick={alProbar}>Ver cuánto cuesta</a>
              <button className="text-sm underline cursor-pointer py-2" onClick={() => elegir("oferta")}>Repetir</button>
            </div>}
          </div>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-slate-300">Con la función activa, se puede ofrecer el hueco a un máximo de tres pacientes. Solo el primero que acepte a tiempo y cumpla los requisitos cambia de hora.</p>
      </section>
      {!dental && <Link className="text-sm text-sky-200 underline underline-offset-4 lg:col-span-2" to="/prueba-whatsapp">Probar también el asistente en WhatsApp →</Link>}
    </div>
  </header>;
}
