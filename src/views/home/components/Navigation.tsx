import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import ClinicNovaLogo from '@/components/ClinicNovaLogo';

export default function Navigation({ scrolled }: { scrolled: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);
  return <nav className={'cn-nav' + (scrolled || open ? ' cn-glass' : '')} aria-label="Navegación principal">
    <div className="cn-width cn-nav-row">
      <a href="#inicio" aria-label="ClinicNova, inicio" onClick={() => setOpen(false)}><ClinicNovaLogo size="lg"/></a>
      <div id="cn-menu" className={'cn-links' + (open ? ' cn-open' : '')} onClick={() => setOpen(false)}>
        <a href="#funciona">Cómo funciona</a>
        <a href="#benefits">Funciones</a>
        <a href="#calculo">Rentabilidad</a>
        <a href="#pricing">Precios</a>
        <a href="#faq">Preguntas</a>
        <Link className="cn-mobile" to="/admin/login">Acceso clínicas</Link>
        <Link className="cn-mobile" to="/prueba-whatsapp">Probar WhatsApp</Link>
      </div>
      <div className="cn-actions">
        <Link to="/admin/login">Acceso clínicas</Link>
        <a className="cn-btn" href="#contact" onClick={() => setOpen(false)}>Pedir demo <ArrowUpRight size={17}/></a>
        <button className="cn-mobile" aria-expanded={open} aria-label={open ? "Cerrar menú" : "Menú"} aria-controls="cn-menu" onClick={() => setOpen(!open)}>{open ? <X/> : <Menu/>}</button>
      </div>
    </div>
  </nav>;
}
