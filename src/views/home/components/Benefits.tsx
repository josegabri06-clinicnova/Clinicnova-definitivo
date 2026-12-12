import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CalendarCheck2, ClipboardList, MessageCircle, Check } from 'lucide-react';

const cases = [
  { icon:MessageCircle, label:'Reservas', title:'Recepción, incluso fuera de horario.', text:'El paciente consulta la disponibilidad que configura tu equipo y elige una hora desde WhatsApp.', preview:'Reservar una cita', lines:[['Martes','10:00'],['Miércoles','17:30'],['Viernes','12:00']], action:'Hora seleccionada' },
  { icon:CalendarCheck2, label:'Adelantos', title:'La hora libre llega a quien puede ocuparla.', text:'ClinicNova ofrece el hueco a un máximo de tres pacientes del mismo profesional. Solo cambia la primera cita que acepte si cabe completa y el hueco sigue libre.', preview:'Agenda del lunes', lines:[['09:30','Confirmada'],['11:30','Recuperada'],['13:15','Confirmada']], action:'Agenda actualizada' },
  { icon:ClipboardList, label:'Presupuestos', title:'Después de la consulta, sigue el presupuesto.', text:'Con el plan Clínica puedes enviar el presupuesto por WhatsApp y distinguir los que se han visto de los que ya se han aceptado.', preview:'Seguimiento', lines:[['Presupuesto 01','Enviado'],['Presupuesto 02','Visto'],['Presupuesto 03','Aceptado']], action:'Estado registrado' },
];

const examples = {
  dentales: {
    title: '¿Qué pasa si se libera un gabinete a las nueve?',
    text: 'Una cita de una hora puede ocupar el hueco de 09:00 a 10:00. Una de 90 minutos queda fuera. Cuando hay un gabinete asignado, también se comprueba su disponibilidad.',
    href: '/blog/software-gestion-clinica-dental-comparativa', label: 'Comparar software dental',
  },
  estéticas: {
    title: '¿Una valoración o una sesión completa?',
    text: 'Si se liberan 30 minutos, una sesión de 60 no cabe. Define la duración de cada servicio y pide a recepción que revise las citas con requisitos especiales de equipo o preparación antes de ofrecer un cambio.',
    href: '/blog/ia-gestion-citas-clinica-estetica', label: 'Organizar citas de estética',
  },
  médicas: {
    title: 'Dos consultas a la misma hora, dos agendas distintas.',
    text: 'Si un especialista cancela una revisión, las citas de sus compañeros se mantienen. El paciente recibe una propuesta de adelanto con su profesional y conserva la hora original si prefiere esperar.',
    href: '/blog/gestion-citas-clinica-privada-sin-llamadas', label: 'Organizar la recepción del centro',
  },
};

export default function Benefits({ specialty = '' }: { specialty?: '' | keyof typeof examples }) {
  const example = specialty && examples[specialty];
  const [selected, setSelected] = useState(0);
  const item = cases[selected];
  return <section id="benefits" className="cn-width cn-benefits">
    {example && <div className="max-w-3xl mb-12">
      <h2>{example.title}</h2>
      <p className="cn-desc">{example.text}</p>
      <a className="underline" href={example.href}>{example.label}</a>
    </div>}
    <div className="cn-tabs">{cases.map(({ label, icon: Icon },i) =>
      <button key={label} aria-pressed={i===selected} onClick={() => setSelected(i)}><Icon size={18}/>{label}</button>)}
    </div>
    <div className="cn-showcase" key={selected} aria-live="polite">
      <div>
        <h2>{item.title}</h2>
        <p className="cn-desc">{item.text}</p>
        <Link to="/prueba-whatsapp">Probar el asistente en WhatsApp <ArrowUpRight size={18}/></Link>
      </div>
      <div className="cn-preview">
        <div>
          <div className="cn-preview-title"><item.icon size={22}/>{item.preview}<small>Ejemplo</small></div>
          {item.lines.map(([a,b], i) => <div key={a} className={i === (selected === 2 ? 2 : 1) ? 'cn-active' : ''}><b>{a}</b><span>{b}</span></div>)}
        </div>
        <strong><Check size={18}/> {item.action}</strong>
      </div>
    </div>
  </section>;
}
