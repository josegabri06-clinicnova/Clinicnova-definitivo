import { useState } from 'react';
import { ArrowRight, ArrowDown, Play, RotateCcw, CheckCheck, CalendarDays } from 'lucide-react';
import { Link } from 'react-router-dom';
import Scene from './Scene';

const intro = {
  '': 'Si alguien cancela, ClinicNova ofrece el hueco por WhatsApp a pacientes con citas compatibles. En cuanto uno acepta, tu agenda se actualiza.',
  dentales: 'Si se libera un sillón, ofrece la hora por WhatsApp a pacientes del mismo dentista cuya cita encaje en el tiempo disponible.',
  estéticas: 'Una valoración de media hora y una sesión de una hora necesitan espacios distintos. Ofrece por WhatsApp solo las citas que caben en el hueco libre.',
  médicas: 'Coordina las agendas de tu centro médico. Si se cancela una consulta, ofrece adelantar otra cita compatible con el mismo especialista.',
};

export default function Hero({ specialty, alProbar }: { specialty: keyof typeof intro; alProbar: () => void }) {
  const [paso, elegir] = useState<'oferta' | 'acepta' | 'mantiene'>('oferta');
  const acepta = paso === 'acepta';
  function responder(valor: typeof paso) {
    elegir(valor);
    alProbar();
  }
  return <div className="cn-story" id="inicio">
    <Scene/>
    <header className="cn-width cn-lead">
      <div className="cn-intro">
        <p className="cn-eyebrow"><span/> Automatización para clínicas{specialty && ' ' + specialty}</p>
        <h1>Menos huecos.<br/><em>Más citas.</em></h1>
        <p className="cn-desc">{intro[specialty]}</p>
        <div className="cn-buttons">
          <a className="cn-btn" href="#contact" onClick={alProbar}>Solicitar demo <ArrowRight size={19}/></a>
          <a className="cn-btn cn-ghost" href="#funciona" onClick={alProbar}><Play size={15} fill="currentColor"/>Ver cómo funciona</a>
        </div>
        <div className="cn-tools">
          <Link to="/prueba-whatsapp"><i className="ri-whatsapp-fill"/> WhatsApp Business</Link>
          <span/>
          <div><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285f4" d="M5 2h14v4H6v12H2V5a3 3 0 0 1 3-3"/>
            <path fill="#1967d2" d="M2 18h4v4H5a3 3 0 0 1-3-3"/>
            <path fill="#34a853" d="M6 18h12v4H6"/>
            <path fill="#fbbc04" d="M18 6h4v12h-4"/>
            <path fill="#ea4335" d="M18 18h4l-4 4"/>
            <path fill="#188038" d="M18 2h1a3 3 0 0 1 3 3v1h-4"/>
            <text x="12" y="15.3" fontSize="9" fontWeight="700" fill="#1967d2" textAnchor="middle">31</text>
          </svg>Google Calendar</div>
        </div>
      </div>
      <a className="cn-down" href="#funciona" aria-label="Bajar a la demostración"><ArrowDown size={18}/></a>
    </header>
    <section className="cn-width cn-demo-stage" id="funciona" aria-label="Demostración interactiva">
      <div className="cn-demo-copy">
        <p className="cn-eyebrow"><span/> Prueba interactiva · sin envíos</p>
        <h2>Se libera el lunes.<br/><em>¿Adelantas tu cita?</em></h2>
        <p className="cn-desc">Tienes cita el jueves. Tu especialista dispone de 45 minutos el lunes. Elige una respuesta en el mensaje y mira qué cambia en recepción.</p>
        <div className="cn-slots" aria-live="polite">
          {['Lunes','Jueves'].map((dia,i) => {
            const reservada = i === 0 ? acepta : !acepta;
            return <div key={dia} className={reservada ? 'cn-reserved' : ''}>
              <CalendarDays size={20}/><b>{dia}</b> {i === 0 ? '11:30' : '16:00'}
              <span>{reservada ? 'Reservada' : 'Disponible'}</span>
            </div>;
          })}
        </div>
      </div>
      <div className="cn-phone">
        <div className="cn-chathead"><i className="ri-whatsapp-fill"/>WhatsApp del paciente</div>
        <div className="cn-chat" key={paso} aria-live="polite">
          <strong>{paso === 'oferta' ? '¿Te viene mejor el lunes?' : acepta ? 'Adelanto confirmado' : 'Conservas tu cita'}</strong>
          <p>{paso === 'oferta' ? 'Se ha liberado el lunes a las 11:30. ¿Quieres adelantar tu cita del jueves a las 16:00?' : acepta ? 'Te esperamos el lunes a las 11:30. El jueves queda libre para otra reserva.' : 'Te esperamos el jueves a las 16:00. El lunes sigue disponible para otro paciente.'}</p>
          <small>09:42 <CheckCheck size={16}/></small>
        </div>
        {paso === 'oferta' ? <>
          <button onClick={() => responder('acepta')}>Adelantar cita</button>
          <button onClick={() => responder('mantiene')}>Mantener mi cita</button>
        </> : <>
          <a href="#calculo">Calcular si me compensa <ArrowRight size={16}/></a>
          <button onClick={() => elegir('oferta')}><RotateCcw size={15}/> Repetir</button>
        </>}
        <p className="cn-explain">Solo se mueve una cita si el hueco sigue libre al aceptar. La simulación utiliza datos ficticios.</p>
      </div>
    </section>
  </div>;
}
