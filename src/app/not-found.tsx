export default function NotFound() {
  return <main className="min-h-screen bg-white text-slate-900 p-10 flex flex-col items-center justify-center gap-6 text-center">
    <strong className="text-teal-700">ClinicNova · 404</strong>
    <h1 className="text-4xl font-semibold">Esta página ya no está disponible</h1>
    <a className="underline" href="/">Volver a ClinicNova</a>
    <a className="underline" href="/blog">Consultar las guías para clínicas</a>
  </main>;
}
