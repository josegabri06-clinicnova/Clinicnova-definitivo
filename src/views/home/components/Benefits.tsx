import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CalendarCheck2, ClipboardList, MessageCircle, Check } from 'lucide-react';

const cases = [
  { icon:MessageCircle, label:'Reservas', title:'Recepción, incluso fuera de horario.', text:'El paciente consulta la disponibilidad que configura tu equipo y elige una hora desde WhatsApp.', preview:'Reservar una cita', lines:[['Martes','10:00'],['Miércoles','17:30'],['Viernes','12:00']], action:'Hora seleccionada' },
  { icon:CalendarCheck2, label:'Adelantos', title:'La hora libre llega a quien puede ocuparla.', text:'ClinicNova ofrece el hueco a un máximo de tres pacientes del mismo profesional. Solo cambia la primera cita que acepte si cabe completa y el hueco sigue libre.', preview:'Agenda del lunes', lines:[['09:30','Confirmada'],['11:30','Recuperada'],['13:15','Confirmada']], action:'Agenda actualizada' },
  { icon:ClipboardList, label:'Presupuestos', title:'Después de la consulta, sigue el presupuesto.', text:'Con el plan Clínica puedes enviar el presupuesto por WhatsApp y distinguir los que se han visto de los que ya se han aceptado.', preview:'Seguimiento', lines:[['Presupuesto 01','Enviado'],['Presupuesto 02','Visto'],['Presupuesto 03','Aceptado']], action:'Estado registrado' },
];

export default function Benefits() {
  const [selected, setSelected] = useState(0);
  const item = cases[selected];
  return <section id="benefits" className="cn-width cn-benefits">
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
