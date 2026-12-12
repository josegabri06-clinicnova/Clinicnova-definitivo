import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Navbar from './components/Navbar';
import Calculadora from './components/Calculadora';
import Hero from './components/Hero';
import Benefits from './components/Benefits';

import Pricing from './components/Pricing';
import FAQ from './components/FAQ';
import FinalCTA from './components/FinalCTA';
import Footer from './components/Footer';
export default function HomePage({ dental = false }: { dental?: boolean }) {
  const [probado, marcar] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const navigate = useNavigate();

  // Detectar tokens de Supabase en la URL (reset de contraseña / invitación)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash;
    if (hash && (hash.includes('type=recovery') || hash.includes('type=invite'))) {
      navigate('/admin/nueva-contrasena' + hash, { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 40);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <div className="min-h-screen bg-[#000000] text-neutral-100 font-sans selection:bg-blue-600 selection:text-white antialiased">
      <Navbar isScrolled={isScrolled} />

      <Hero dental={dental} alProbar={() => marcar(true)} />

      <Calculadora alSolicitar={() => marcar(true)} />

      <Benefits />

      <Pricing />

      <FAQ />

      <FinalCTA huecos={dental || probado} />

      <Footer />
    </div>
  );
}