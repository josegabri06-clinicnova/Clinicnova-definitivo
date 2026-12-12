import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LEGAL } from '../../../lib/legal-info';

export default function FinalCTA({ huecos = false, dentalGuide = false }: { huecos?: boolean; dentalGuide?: boolean }) {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    website: '', // campo trampa anti-bots (oculto)
  });
  const [privacy, setPrivacy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || !privacy) return;
    setIsSubmitting(true);

    setError(null);

    try {
      const query = new URLSearchParams(window.location.search);
      // Guardamos únicamente el código de procedencia, nunca la URL de referencia.
      const source = query.get('utm_source') || (dentalGuide && /^https:\/\/(www\.)?google\.(es|com)\//i.test(document.referrer) ? 'google' : null);
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, privacy, page: window.location.pathname, source, campaign: query.get('utm_campaign') || (huecos ? 'huecos' : null) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setError(data?.error || `No hemos podido enviar tu solicitud. Escríbenos a ${LEGAL.email}.`);
        return;
      }
      setSubmitted(true);
      setFormData({ name: '', email: '', phone: '', website: '' });
      setPrivacy(false);
    } catch {
      setError(`No hemos podido enviar tu solicitud. Escríbenos a ${LEGAL.email}.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section id="contact" className="py-28 md:py-40 bg-[#000000] text-white border-t border-white/[0.08] relative overflow-hidden">
      {/* Subtle bottom ambient glow */}
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[700px] h-[350px] bg-gradient-to-t from-blue-600/10 via-sky-500/5 to-transparent blur-[140px] pointer-events-none" />

      <div className="max-w-4xl mx-auto px-6 relative z-10 text-center">
        <span className="text-xs uppercase tracking-[0.2em] text-neutral-500 font-mono mb-4 block">
          {dentalGuide ? 'Demo dental · 15 minutos' : 'Puesta en Marcha'}
        </span>
        <h2 className="text-4xl sm:text-6xl md:text-7xl font-semibold tracking-[-0.035em] text-white leading-[1.06] mb-6">
          {dentalGuide ? 'Probemos una cancelación en tu clínica' : '¿Encaja con tu agenda?'}
        </h2>
        <p className="text-lg sm:text-xl text-neutral-400 font-normal leading-relaxed max-w-2xl mx-auto mb-16">
          {dentalGuide
            ? 'Revisaremos qué agenda utilizas, simularemos un adelanto con dos gabinetes y calcularemos el coste para tu equipo. Solo necesitamos los datos de contacto de la clínica.'
            : 'En 15 minutos veremos cómo cubrir una cancelación y si encaja con tu programa de citas. Utilizaremos datos ficticios.'} No incluyas información de pacientes.
        </p>

        {submitted ? (
          <div role="status" className="max-w-xl mx-auto p-8 rounded-3xl bg-neutral-950/80 border border-emerald-500/30 backdrop-blur-2xl text-center">
            <span className="text-3xl block mb-2">✓</span>
            <h3 className="text-xl font-medium text-white mb-2">Solicitud recibida con éxito</h3>
            <p className="text-sm text-neutral-400">
              Te contactaremos para acordar día y hora. Tu solicitud aún no tiene una hora reservada.
            </p>
          </div>
        ) : (
          <div className="max-w-2xl mx-auto bg-neutral-950/70 border border-white/[0.08] rounded-[32px] p-8 sm:p-12 backdrop-blur-2xl shadow-[0_20px_60px_rgba(0,0,0,0.8)]">
            <form onSubmit={handleSubmit} className="space-y-4 text-left">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-mono text-neutral-400 uppercase tracking-wider mb-2">
                    Nombre de la clínica
                  </label>
                  <input
                    type="text" autoComplete="organization" maxLength={120}
                    required
                    aria-label="Nombre de la clínica" placeholder="Ej. Clínica Dental Sonrisa"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full bg-white/[0.03] border border-white/[0.08] focus:border-white/30 rounded-2xl px-4 py-3 text-sm text-white placeholder-neutral-600 focus:outline-none transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono text-neutral-400 uppercase tracking-wider mb-2">
                    Teléfono profesional
                  </label>
                  <input
                    aria-label="Teléfono profesional" type="tel" autoComplete="tel" maxLength={25}
                    required
                    placeholder="+34 600 000 000"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full bg-white/[0.03] border border-white/[0.08] focus:border-white/30 rounded-2xl px-4 py-3 text-sm text-white placeholder-neutral-600 focus:outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-mono text-neutral-400 uppercase tracking-wider mb-2">
                  Correo Electrónico
                </label>
                <input
                  aria-label="Correo electrónico" type="email" autoComplete="email" maxLength={160}
                  required
                  placeholder="contacto@clinicasonrisa.es"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full bg-white/[0.03] border border-white/[0.08] focus:border-white/30 rounded-2xl px-4 py-3 text-sm text-white placeholder-neutral-600 focus:outline-none transition-all"
                />
              </div>

              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                value={formData.website}
                onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                className="hidden"
              />

              <div className="text-[11px] leading-relaxed text-neutral-500 bg-white/[0.02] border border-white/[0.06] rounded-2xl p-4">
                <p>
                  <strong className="text-neutral-300">Información básica de protección de datos.</strong> Responsable: {LEGAL.razonSocial || LEGAL.marca}.
                  Finalidad: atender tu solicitud y organizar la demostración. Legitimación: tu petición (medidas precontractuales).
                  Destinatarios: nadie, salvo nuestros proveedores tecnológicos. Derechos: acceso, rectificación, supresión y demás, en {LEGAL.emailPrivacidad}.
                  Más información en la{' '}
                  <Link to="/politica-de-privacidad" className="underline hover:text-white">política de privacidad</Link>.
                </p>
                <label className="flex items-start gap-2 mt-3 cursor-pointer text-neutral-400">
                  <input
                    type="checkbox"
                    required
                    checked={privacy}
                    onChange={(e) => setPrivacy(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>He leído la información de protección de datos.</span>
                </label>
              </div>

              {error && (
                <p role="alert" className="text-sm text-rose-400 text-center">{error}</p>
              )}

              <div className="pt-4">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-4 rounded-full bg-white hover:bg-neutral-200 text-black font-medium text-sm transition-all shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Enviando solicitud...' : 'Solicitar demostración gratuita'}
                </button>
              </div>

              <p className="text-[11px] text-center text-neutral-500 pt-2">
                Sin compromiso.
              </p>
            </form>
          </div>
        )}
      </div>
    </section>
  );
}
