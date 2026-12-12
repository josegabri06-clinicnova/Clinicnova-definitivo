import { useState } from 'react';
import { ArrowRight, ArrowUpRight, Check, ChevronRight, CalendarDays, Printer, RotateCcw } from 'lucide-react';
import Image from 'next/image';
import { Link } from 'react-router-dom';
import type { BlogArticle } from '@/mocks/blog';
import { annualCost, planesSede } from '@/lib/valor-huecos';
import ClinicNovaLogo from '@/components/ClinicNovaLogo';
import FinalCTA from '@/views/home/components/FinalCTA';
import Footer from '@/views/home/components/Footer';
import '@/views/home/nova.css';
import './dental.css';

function Appointment() {
  const [answer, setAnswer] = useState<'offer' | 'yes' | 'no'>('offer');
  const moved = answer === 'yes';
  return <section className="dc-preview" aria-label="Simulación de un adelanto">
    <div className="dc-panel">
      <Image unoptimized src="/escena/mensaje.webp" width={512} height={512} alt="" className="dc-bubble"/>
      <div className="dc-label"><span/> Simulación de WhatsApp</div>
      <h2>Se ha liberado el lunes.</h2>
      <p>¿Quieres adelantar tu cita del miércoles?</p>
      <div aria-live="polite">
        {['Lunes · 09:00', 'Miércoles · 10:00'].map((day, i) => {
          const busy = i === (moved ? 0 : 1);
          return <div key={day} className={'dc-slot' + (busy ? ' dc-busy' : '')}>
            <CalendarDays size={18}/>{day}<span>{busy ? 'Tu cita' : 'Libre'}</span>
          </div>;
        })}
        {answer !== 'offer' && <p className="dc-outcome"><Check size={18}/>{moved
          ? 'Cita adelantada. El miércoles vuelve a estar libre.'
          : 'Mantienes tu cita. El lunes sigue disponible.'}</p>}
      </div>
      {answer === 'offer' ? <div className="dc-options">
        <button type="button" onClick={() => setAnswer('yes')}>Adelantar cita</button>
        <button type="button" onClick={() => setAnswer('no')}>Mantener cita</button>
      </div> : <button className="dc-reset" type="button" onClick={() => setAnswer('offer')}><RotateCcw size={15}/> Repetir</button>}
      <small>Ejemplo de 60 minutos. No se envían mensajes.</small>
    </div>
  </section>;
}

const providers = [
  {
    name: 'Clinic Cloud', url: 'https://clinic-cloud.com/asistente-inteligente-noa',
    task: 'Documentar la consulta',
    feature: <>Noa Notes genera notas a partir de la consulta. Su <a href="https://clinic-cloud.com/software-clinica-dental-programa-odontologico">software dental</a> incluye agenda, odontograma y presupuestos.</>,
    check: 'Abre una consulta ficticia y revisa cómo se corrige el resumen antes de incorporarlo a la historia.',
  },
  {
    name: 'Dentalink', url: 'https://www.softwaredentalink.com/es',
    task: 'Atender llamadas y WhatsApp',
    feature: 'Contact Center IA responde consultas y agenda citas. Dentalink también anuncia reprogramación inteligente para cubrir cancelaciones.',
    check: 'Simula una cancelación y comprueba a quién ofrece la hora, por qué canal y qué módulo necesitas contratar.',
  },
  {
    name: 'ClinicNova', url: '/clinicas-dentales',
    task: 'Adelantar citas compatibles',
    feature: 'La IA opcional atiende dudas administrativas. La recuperación de huecos usa reglas de agenda y ofrece la hora por WhatsApp a un máximo de tres pacientes.',
    check: 'Prueba dos aceptaciones para el mismo hueco. Solo debe cambiar una cita si la hora sigue libre. Revisa la agenda original y Google Calendar si está conectado.',
  },
];

const checks = [
  'Queda fuera la cita de 90 minutos y la del otro profesional.',
  'La propuesta respeta el gabinete y los bloqueos de agenda.',
  'Si dos pacientes aceptan, solo uno ocupa el lunes.',
  'El miércoles queda libre y se actualizan los recordatorios.',
  'Si recepción ya ocupó el lunes, la cita original se conserva.',
];

function Worksheet() {
  const [plan, setPlan] = useState<keyof typeof planesSede>('esencial');
  const selected = planesSede[plan];
  const [margin, setMargin] = useState('50');
  const result = annualCost(selected.cuota, selected.alta, margin);
  return <section className="dc-wrap dc-sheet" id="coste">
    <div>
      <span className="dc-label">02 / Presupuesto</span>
      <h2>¿Cuánto cuesta el primer año?</h2>
      <p>Suma el alta y doce cuotas. Pide a cada proveedor que añada migración, formación, módulos y consumo de mensajes a su oferta.</p>
      <p>Calcula el margen restando materiales y otros costes variables al ingreso por visita. Un adelanto deja libre otra hora. Cuenta una visita adicional solo si al final atiendes a alguien más.</p>
      <a className="dc-link" href="#contact">Revisar el cálculo con ClinicNova <ArrowRight size={17}/></a>
    </div>
    <div className="dc-calc">
      <label>Plan de ClinicNova para una sede
        <select value={plan} onChange={event => setPlan(event.target.value as keyof typeof planesSede)}>
          <option value="esencial">Esencial · hasta 2 profesionales</option>
          <option value="clinica">Clínica · hasta 6 profesionales</option>
        </select>
      </label>
      <label>Margen por visita adicional (€)
        <input inputMode="decimal" value={margin} onChange={event => setMargin(event.target.value)} maxLength={9}
          placeholder="Ingreso menos costes variables"/>
      </label>
      <div aria-live="polite">
        <p>{selected.cuota} €/mes × 12 + {selected.alta} € de alta</p>
        <strong>{result.total.toLocaleString('es-ES')} €</strong>
        <p>{result.visits === null ? 'Escribe un margen positivo con hasta dos decimales.' :
          'Para cubrirlo necesitas ' + result.visits + (result.visits === 1 ? ' visita adicional' : ' visitas adicionales') + ' en el primer año.'}</p>
      </div>
      <small>Ejemplo sin IVA ni extras. El cálculo se hace en tu dispositivo. El margen no se envía al pedir la demo.</small>
    </div>
  </section>;
}

function TestSheet() {
  return <section className="dc-wrap dc-tests" id="pruebas">
    <div>
      <span className="dc-label">03 / Prueba con recepción</span>
      <h2>El mismo lunes en cada demo</h2>
      <p>Con datos ficticios, cancela una cita de una hora el lunes a las 09:00. El mismo dentista tiene otra el miércoles a las 10:00. Añade una de 90 minutos y una con otro profesional.</p>
      <p>Repite el caso con cada proveedor y marca lo que hayas comprobado. Puedes imprimir la guía con el cálculo y tus marcas antes de salir.</p>
      <button type="button" className="dc-link" onClick={() => window.print()}><Printer size={18}/> Imprimir o guardar como PDF</button>
    </div>
    <fieldset>
      <legend>Qué comprobar en la agenda</legend>
      {checks.map(item => <label key={item}><input type="checkbox"/><span>{item}</span></label>)}
    </fieldset>
  </section>;
}

export default function DentalComparison({ article }: { article: BlogArticle }) {
  return <div className="nova dc">
    <header className="dc-top">
      <nav className="dc-wrap" aria-label="Navegación de la comparativa">
        <Link to="/" aria-label="Inicio de ClinicNova"><ClinicNovaLogo size="lg"/></Link>
        <div>
          <a href="#comparativa">Comparativa</a>
          <a href="#coste">Coste anual</a>
          <a href="#pruebas">Guion de prueba</a>
        </div>
        <a href="#contact" className="dc-cta">Pedir demo <ArrowUpRight size={17}/></a>
      </nav>
    </header>
    <main>
      <article>
        <header className="dc-hero">
          <div className="dc-wrap">
            <div className="dc-copy">
              <div className="dc-label"><Link to="/blog">Guías</Link><ChevronRight size={14}/>Gestión dental</div>
              <h1>{article.title}</h1>
              <p>{article.excerpt}</p>
              <div className="dc-actions">
                <a className="dc-cta" href="#comparativa">Comparar programas <ArrowRight size={18}/></a>
                <a className="dc-link" href="#contact">Pedir demo de 15 min</a>
              </div>
              <small>Por {article.author} · <time dateTime={article.modifiedAt}>{new Date(article.modifiedAt).toLocaleDateString('es-ES', { dateStyle: 'long', timeZone: 'Europe/Madrid' })}</time></small>
            </div>
            <Appointment/>
          </div>
        </header>
        <section className="dc-wrap dc-compare" id="comparativa">
          <span className="dc-label">01 / Comparativa</span>
          <h2>¿Qué tarea quieres resolver con IA?</h2>
          <p>Si el problema son los huecos en la agenda, pide ver una cancelación completa. Si el equipo dedica la tarde a redactar notas, empieza por una consulta simulada.</p>
          <div className="dc-table">
            <div className="dc-head" aria-hidden="true"><span>Programa y prioridad</span><span>Funciones publicadas</span><span>Qué pedir en la demo</span></div>
            {providers.map(provider => <div key={provider.name} className="dc-row">
              <div><h3><a href={provider.url}>{provider.name} <ArrowUpRight size={16}/></a></h3><small>{provider.task}</small></div>
              <p>{provider.feature}</p>
              <p><b>En la demo</b>{provider.check}</p>
            </div>)}
          </div>
          <small>Comparativa elaborada por ClinicNova, uno de los proveedores. Los enlaces llevan a las fichas oficiales. Seleccionamos un caso de uso por producto. Verifica qué incluye cada plan y su disponibilidad en España.</small>
          <aside><p><strong>¿Ya usas otro programa dental?</strong> Antes de contratar, identifica dónde se guarda la cita definitiva. ClinicNova trabaja con Google Calendar. Cualquier otra conexión se debe comprobar por separado.</p>
            <a className="dc-cta" href="#contact">Revisar mi agenda <ArrowRight size={17}/></a></aside>
        </section>
        <Worksheet/>
        <TestSheet/>
      </article>
      <FinalCTA huecos dentalGuide/>
      <nav className="dc-wrap dc-related" aria-label="Más recursos para clínicas">
        <Link to="/clinicas-dentales">Agenda dental <ArrowUpRight size={17}/></Link>
        <Link to="/blog/como-reducir-ausencias-clinica-dental-whatsapp">Ausencias y WhatsApp <ArrowUpRight size={17}/></Link>
        <Link to="/blog/automatizacion-clinica-privada-roi-calculo">Rentabilidad de la agenda <ArrowUpRight size={17}/></Link>
      </nav>
    </main>
    <Footer light/>
  </div>;
}
