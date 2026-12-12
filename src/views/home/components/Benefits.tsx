export default function Benefits() {
  const cases = [
    ['01 · Reserva', 'Fuera de horario', 'El paciente consulta los huecos configurados por la clínica y elige una hora desde WhatsApp.'],
    ['02 · Recuperación', 'Si alguien cancela', 'Puedes activar los adelantos por WhatsApp. Si un paciente acepta y el hueco sigue libre, su cita se mueve y recepción ve el cambio en la agenda.'],
    ['03 · Presupuesto', 'Después de la consulta', 'Con el plan Clínica, el equipo puede enviar una propuesta y distinguir los presupuestos vistos de los aceptados.'],
  ];
  return <section id="benefits" className="max-w-6xl mx-auto px-6 py-20">
    <h2 className="text-4xl font-semibold mb-10">Qué cambia en recepción</h2>
    <div className="grid md:grid-cols-3 gap-5">
      {cases.map(([tag,title,text]) => <article key={tag} className="p-7 rounded-3xl border border-white/15 bg-neutral-950">
        <p className="text-sky-300 text-sm">{tag}</p>
        <h3 className="text-2xl my-4">{title}</h3>
        <p className="text-neutral-300 leading-relaxed">{text}</p>
      </article>)}
    </div>
  </section>;
}
