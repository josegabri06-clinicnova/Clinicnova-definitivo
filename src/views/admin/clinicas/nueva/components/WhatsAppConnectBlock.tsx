import { WHATSAPP_DIRECT_ONBOARD_URL } from '@/utils/whatsappEmbeddedSignup';

interface WhatsAppConnectBlockProps {
  phoneNumberId: string;
  wabaId?: string;
  displayPhoneNumber?: string;
  verifiedName?: string;
  onChangePhoneNumberId: (value: string) => void;
  onChangeWabaId: (value: string) => void;
  onConnect: () => void;
  connecting: boolean;
  linked: boolean;
  error?: string;
}

const inputClass =
  'w-full px-3.5 py-2.5 border border-gray-300 rounded-lg text-sm text-gray-900 bg-white focus:ring-2 focus:ring-green-500 focus:border-transparent min-h-[44px]';

function StatusRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-gray-500">{label}</span>
      <span className="font-mono text-gray-900 text-right break-all">{value || '—'}</span>
    </div>
  );
}

export default function WhatsAppConnectBlock({
  phoneNumberId,
  wabaId,
  displayPhoneNumber,
  verifiedName,
  onChangePhoneNumberId,
  onChangeWabaId,
  onConnect,
  connecting,
  linked,
  error,
}: WhatsAppConnectBlockProps) {
  const connected = Boolean(phoneNumberId || wabaId);

  return (
    <section className="bg-white rounded-xl border-2 border-green-200 overflow-hidden">
      <header className="flex items-start gap-3 px-5 md:px-6 py-5 border-b border-green-100 bg-green-50/70">
        <span className="w-9 h-9 rounded-full bg-green-100 text-green-700 flex items-center justify-center flex-shrink-0">
          <i className="ri-whatsapp-fill text-lg"></i>
        </span>
        <div>
          <h2 className="text-base font-semibold text-gray-900">
            📱 Conexión de WhatsApp Business
          </h2>
          <p className="text-sm text-gray-600 mt-0.5">
            Vincula el número de WhatsApp de la clínica con Meta en un clic. El número y los IDs se rellenan automáticamente.
          </p>
        </div>
      </header>

      <div className="px-5 md:px-6 py-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <button
            type="button"
            onClick={onConnect}
            disabled={connecting}
            className={`inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-white text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer min-h-[44px] ${
              linked || connected ? 'bg-green-600 hover:bg-green-700' : 'bg-[#25D366] hover:bg-[#1DA851]'
            }`}
          >
            {connecting ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                Abriendo Meta...
              </>
            ) : linked || connected ? (
              <>
                <i className="ri-checkbox-circle-fill text-lg"></i>
                ✓ Meta Conectado
              </>
            ) : (
              <>
                <i className="ri-whatsapp-fill text-lg"></i>
                📲 Conectar WhatsApp Business con Meta
              </>
            )}
          </button>

          <a
            href={WHATSAPP_DIRECT_ONBOARD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 text-xs font-medium text-green-700 hover:text-green-800 hover:underline whitespace-nowrap cursor-pointer min-h-[44px]"
          >
            <i className="ri-external-link-line"></i>
            ¿No se abre el popup? Onboarding directo de Meta
          </a>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-200 rounded-lg">
            <i className="ri-error-warning-line text-red-600 text-lg mt-0.5 flex-shrink-0"></i>
            <p className="text-sm text-red-700">{error}</p>
          </div>
        )}

        {connected && (
          <div className="rounded-lg border border-green-200 bg-green-50/60 p-4">
            <div className="flex items-center gap-2 mb-3">
              <i className="ri-checkbox-circle-fill text-green-600 text-lg"></i>
              <span className="text-sm font-semibold text-green-800">WhatsApp: Conectado</span>
            </div>
            <div className="space-y-2">
              <StatusRow label="Número" value={displayPhoneNumber || ''} />
              {verifiedName && <StatusRow label="Nombre verificado" value={verifiedName} />}
              <StatusRow label="WABA ID" value={wabaId || ''} />
              <StatusRow label="Phone Number ID" value={phoneNumberId || ''} />
            </div>
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            Meta Phone Number ID <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            name="phone_number_id"
            inputMode="numeric"
            value={phoneNumberId}
            onChange={(e) => onChangePhoneNumberId(e.target.value.replace(/\D/g, ''))}
            placeholder="Ej: 123456789012345"
            className={inputClass}
          />
          <p className="text-xs text-gray-400 mt-1.5">
            Se rellena solo desde el servidor (Meta Graph API) tras conectar. Puedes escribirlo o editarlo manualmente.
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            WhatsApp ID (WABA)
          </label>
          <input
            type="text"
            name="waba_id"
            inputMode="numeric"
            value={wabaId || ''}
            onChange={(e) => onChangeWabaId(e.target.value.replace(/\D/g, ''))}
            placeholder="Se rellena solo tras conectar con Meta"
            className={inputClass}
          />
          <p className="text-xs text-gray-400 mt-1.5">
            Identificador de tu cuenta de WhatsApp Business (WABA). Se captura de Meta y se guarda en la ficha de la clínica.
          </p>
        </div>

        {(displayPhoneNumber || verifiedName) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Número (display)</label>
              <input
                type="text"
                value={displayPhoneNumber || ''}
                readOnly
                className={`${inputClass} bg-gray-50 text-gray-700 cursor-not-allowed`}
                placeholder="—"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Nombre verificado</label>
              <input
                type="text"
                value={verifiedName || ''}
                readOnly
                className={`${inputClass} bg-gray-50 text-gray-700 cursor-not-allowed`}
                placeholder="—"
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}