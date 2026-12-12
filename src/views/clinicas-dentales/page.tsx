import { useState, useEffect } from 'react';
import Navbar from '../home/components/Navbar';
import Footer from '../home/components/Footer';
import FinalCTA from '../home/components/FinalCTA';
import Benefits from '../home/components/Benefits';
import FAQ from '../home/components/FAQ';

export default function DentalPage() {
  const [scrolled,setScrolled] = useState(false);
  useEffect(() => {
    const scroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener('scroll',scroll);
    return () => window.removeEventListener('scroll',scroll);
  },[]);
  return <div className="min-h-screen bg-black text-white">
    <Navbar isScrolled={scrolled} />
    <main>
      <section className="max-w-5xl mx-auto px-6 pt-40 pb-14">
        <p className="text-sky-300 uppercase tracking-widest text-sm">ClinicNova para clínicas dentales</p>
        <h1 className="text-5xl md:text-7xl font-semibold tracking-tight my-7">Una revisión cambia de hora. ¿Qué tiene que hacer recepción?</h1>
        <p className="max-w-2xl text-lg text-neutral-300">En 15 minutos seguimos una cita ficticia desde WhatsApp hasta la agenda y comprobamos si tu equipo tendría que registrar algo dos veces.</p>
        <a href="#contact" className="inline-block bg-white text-black px-6 py-4 rounded-full my-7 font-semibold">Solicitar la demostración</a>
        <p className="text-neutral-300">Una sede · Hasta 2 profesionales por 190 €/mes y 290 € de alta. Hasta 6 con presupuestos por 290 €/mes y 490 € de alta. Sin IVA.</p>
      </section>
      <Benefits />
      <FAQ />
      <FinalCTA />
    </main>
    <Footer />
  </div>;
}
