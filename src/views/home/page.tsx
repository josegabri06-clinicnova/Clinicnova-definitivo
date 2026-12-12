import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Navigation from './components/Navigation';
import './nova.css';
import Calculadora from './components/Calculadora';
import Hero from './components/Hero';
import Benefits from './components/Benefits';

import Pricing from './components/Pricing';
import FAQ from './components/FAQ';
import FinalCTA from './components/FinalCTA';
import Footer from './components/Footer';
export default function HomePage({ specialty = '' }: { specialty?: '' | 'dentales' | 'estéticas' | 'médicas' }) {
  const [probado, marcar] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(items => {
      for (const entry of items) {
        if (entry.isIntersecting) {
          entry.target.classList.add('cn-in');
          observer.unobserve(entry.target);
        }
      }
    }, { rootMargin: '0px 0px -5% 0px' });
    document.querySelectorAll('.nova .cn-demo-copy, .nova .cn-phone, .nova main > section > div, .nova #pricing .grid > div')
      .forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  // Detectar tokens de Supabase en la URL (reset de contraseña / invitación)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash;
    if (['#funciona','#benefits','#calculo','#pricing','#faq','#contact'].includes(hash)) {
      document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
    }
    if (hash && (hash.includes('type=recovery') || hash.includes('type=invite'))) {
      navigate('/admin/nueva-contrasena' + hash, { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 40);
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <div className="nova">
      <Navigation scrolled={isScrolled} />
      <main>

      <Hero specialty={specialty} alProbar={() => marcar(true)} />

      <Benefits specialty={specialty} />

      <Calculadora alSolicitar={() => marcar(true)} />

      <Pricing />

      <FAQ />

      <FinalCTA huecos={specialty === 'dentales' || probado} />

      </main>
      <Footer light />
    </div>
  );
}