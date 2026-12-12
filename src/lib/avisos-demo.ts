// Destinos exclusivos de dirección. Nunca usar los datos del formulario para los avisos.
type Entorno = Record<string, string | undefined>;
const panel = "https://clinic-nova.com/admin/solicitudes";

export function canalesDemo(env: Entorno) {
  const activo = env.VERCEL_ENV === "production";
  const correo = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
  return {
    email: activo && env.DEMO_EMAIL_ENABLED === "true" && !!env.DEMO_RESEND_KEY &&
      correo.test(env.DEMO_EMAIL_FROM || "") && correo.test(env.DEMO_EMAIL_TO || ""),
    whatsapp: activo && env.DEMO_WA_ENABLED === "true" && !!env.DEMO_WA_TOKEN &&
      /^\d{6,25}$/.test(env.DEMO_WA_PHONE_ID || "") && /^[1-9]\d{8,14}$/.test(env.DEMO_WA_TO || ""),
  };
}

export async function avisarDemo(env: Entorno, enviar: typeof fetch = fetch) {
  const canales = canalesDemo(env);
  async function post(canal: string, url: string, token: string, payload: unknown) {
    try {
      const response = await enviar(url, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(6000),
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) console.error("[Avisos demo]", canal, response.status);
    } catch {
      console.error("[Avisos demo]", canal, "sin confirmación");
    }
  }
  await Promise.all([
    canales.email && post("email", "https://api.resend.com/emails", env.DEMO_RESEND_KEY!, {
      from: env.DEMO_EMAIL_FROM, to: [env.DEMO_EMAIL_TO],
      subject: "ClinicNova · Nueva solicitud de demo",
      text: "Tienes una nueva solicitud de demostración en ClinicNova. Revisa la bandeja de dirección en " + panel,
    }),
    canales.whatsapp && post("whatsapp", "https://graph.facebook.com/v23.0/" + env.DEMO_WA_PHONE_ID +
      "/messages", env.DEMO_WA_TOKEN!, {
      messaging_product: "whatsapp", type: "template", to: env.DEMO_WA_TO,
      template: { name: "clinicnova_aviso_demo", language: { code: "es" } },
    }),
  ]);
}
