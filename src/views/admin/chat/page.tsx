import { useState, useEffect, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';

interface ChatMessage {
  id: string;
  phone: string;
  sender: 'patient' | 'bot' | 'human_agent';
  text: string;
  created_at: string;
  metadata?: any;
}

interface ChatConversation {
  id: string;
  phone: string;
  patient_name: string;
  last_message: string;
  last_sender: 'patient' | 'bot' | 'human_agent';
  last_message_at: string;
  human_takeover: boolean;
  human_takeover_until: string | null;
  unread_count: number;
  next_appointment?: {
    id_cita: number;
    fecha: string;
    hora: string;
    motivo: string;
    doctor: string;
    estado: string;
  } | null;
}

export default function ChatPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const phoneParam = searchParams.get('phone') || '';

  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [selectedPhone, setSelectedPhone] = useState<string>(phoneParam);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [inputText, setInputText] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'human' | 'bot'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showPatientDrawer, setShowPatientDrawer] = useState(true);

  // Modal para fianza rápida
  const [showFianzaModal, setShowFianzaModal] = useState(false);
  const [fianzaAmount, setFianzaAmount] = useState('30');
  const [fianzaConcepto, setFianzaConcepto] = useState('Fianza de Reserva de Consulta');
  const [sendingFianza, setSendingFianza] = useState(false);
  const [fianzaSuccessToast, setFianzaSuccessToast] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Cargar lista de conversaciones
  const fetchConversations = async (silent = false) => {
    if (!silent) setLoadingConvs(true);
    try {
      const res = await fetch('/api/chat/conversations');
      const data = await res.json();
      if (data.success && data.conversations) {
        setConversations(data.conversations);
        if (!selectedPhone && data.conversations.length > 0) {
          setSelectedPhone(data.conversations[0].phone);
        }
      }
    } catch (err) {
      console.error('Error cargando conversaciones:', err);
    } finally {
      if (!silent) setLoadingConvs(false);
    }
  };

  // Cargar mensajes de la conversación seleccionada
  const fetchMessages = async (phone: string, silent = false) => {
    if (!phone) return;
    if (!silent) setLoadingMessages(true);
    try {
      const res = await fetch(`/api/chat/messages?phone=${encodeURIComponent(phone)}`);
      const data = await res.json();
      if (data.success && data.messages) {
        setMessages(data.messages);
      }
    } catch (err) {
      console.error('Error cargando mensajes:', err);
    } finally {
      if (!silent) setLoadingMessages(false);
    }
  };

  useEffect(() => {
    fetchConversations();
  }, []);

  useEffect(() => {
    if (selectedPhone) {
      fetchMessages(selectedPhone);
      setSearchParams({ phone: selectedPhone }, { replace: true });
    }
  }, [selectedPhone]);

  // Polling automático cada 4 segundos para emular WhatsApp Web en tiempo real
  useEffect(() => {
    const timer = setInterval(() => {
      fetchConversations(true);
      if (selectedPhone) {
        fetchMessages(selectedPhone, true);
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [selectedPhone]);

  // Auto-scroll al final de mensajes
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const currentConv = conversations.find(
    (c) => c.phone === selectedPhone || c.phone.replace(/\D/g, '') === selectedPhone.replace(/\D/g, '')
  );

  // Enviar mensaje
  const handleSendMessage = async (textToSend?: string) => {
    const text = textToSend || inputText;
    if (!text.trim() || !selectedPhone || sending) return;

    setSending(true);
    const tempText = text.trim();
    if (!textToSend) setInputText('');

    try {
      const res = await fetch('/api/chat/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: selectedPhone,
          text: tempText,
          pauseBotMinutes: 60,
        }),
      });
      const data = await res.json();
      if (data.success) {
        // Añadir a mensajes locales
        setMessages((prev) => [...prev, data.message]);
        // Actualizar conversación
        setConversations((prev) =>
          prev.map((c) =>
            c.phone === selectedPhone
              ? {
                  ...c,
                  last_message: tempText,
                  last_sender: 'human_agent',
                  last_message_at: new Date().toISOString(),
                  human_takeover: true,
                }
              : c
          )
        );
      }
    } catch (err) {
      console.error('Error enviando mensaje:', err);
    } finally {
      setSending(false);
    }
  };

  // Alternar Takeover del Bot
  const handleToggleTakeover = async () => {
    if (!selectedPhone || !currentConv) return;
    const newActive = !currentConv.human_takeover;

    try {
      const res = await fetch('/api/chat/takeover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: selectedPhone,
          active: newActive,
          pauseMinutes: 60,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setConversations((prev) =>
          prev.map((c) =>
            c.phone === selectedPhone
              ? {
                  ...c,
                  human_takeover: data.human_takeover,
                  human_takeover_until: data.takeover_until,
                }
              : c
          )
        );
      }
    } catch (err) {
      console.error('Error alternando takeover:', err);
    }
  };

  // Enviar fianza Stripe
  const handleSendFianzaStripe = async () => {
    if (!selectedPhone || sendingFianza) return;
    setSendingFianza(true);

    try {
      const res = await fetch('/api/citas/payment-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_cita: currentConv?.next_appointment?.id_cita,
          monto: Number(fianzaAmount),
          concepto: fianzaConcepto,
          pacienteNombre: currentConv?.patient_name || 'Paciente',
          telefono: selectedPhone,
          sendWhatsAppNow: true,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setShowFianzaModal(false);
        setFianzaSuccessToast(`✅ Solicitud de fianza de ${fianzaAmount}€ enviada por WhatsApp.`);
        setTimeout(() => setFianzaSuccessToast(null), 5000);
        // Refrescar mensajes
        fetchMessages(selectedPhone, true);
      } else {
        alert(data.error || 'Error generando enlace de pago');
      }
    } catch (err) {
      console.error('Error enviando fianza:', err);
      alert('Error de conexión al enviar fianza');
    } finally {
      setSendingFianza(false);
    }
  };

  // Filtrado de conversaciones
  const filteredConversations = conversations.filter((c) => {
    const matchesSearch =
      c.patient_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.phone.includes(searchQuery);

    if (!matchesSearch) return false;
    if (filterType === 'human') return c.human_takeover;
    if (filterType === 'bot') return !c.human_takeover;
    return true;
  });

  const cannedResponses = [
    {
      title: '💳 Pedir Fianza Stripe',
      action: () => setShowFianzaModal(true),
    },
    {
      title: '📍 Ubicación & Parking',
      text: '📍 Estamos ubicados en la clínica central. Dispones de parking público a 50 metros. ¿Necesitas indicaciones sobre cómo llegar?',
    },
    {
      title: '⏰ Horario Consulta',
      text: '⏰ Nuestro horario de atención es de Lunes a Viernes de 09:00 a 14:00 y de 16:00 a 20:30. ¿En qué podemos ayudarte?',
    },
    {
      title: '📅 Confirmar Asistencia',
      text: '¡Hola! Te escribimos para confirmar tu asistencia a la cita programada en la clínica. ¿Nos confirmas que vendrás?',
    },
    {
      title: '👋 Saludo Inicial',
      text: '¡Hola! Gracias por escribirnos a ClinicNova. ¿Cómo podemos ayudarte hoy?',
    },
  ];

  const formatMessageTime = (isoString?: string) => {
    if (!isoString) return '';
    try {
      const dt = new Date(isoString);
      return dt.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  return (
    <div className="h-[calc(100vh-80px)] flex flex-col -m-4 md:-m-6 bg-slate-50 overflow-hidden">
      {/* Toast de confirmación de fianza */}
      {fianzaSuccessToast && (
        <div className="absolute top-4 right-4 z-50 bg-emerald-600 text-white px-5 py-3 rounded-xl shadow-xl flex items-center gap-3 animate-in fade-in slide-in-from-top-2">
          <i className="ri-checkbox-circle-fill text-xl"></i>
          <span className="text-sm font-semibold">{fianzaSuccessToast}</span>
        </div>
      )}

      {/* Main Container */}
      <div className="flex-1 flex overflow-hidden">
        {/* ========================================================= */}
        {/* COLUMNA 1: LISTA DE CHATS */}
        {/* ========================================================= */}
        <div className="w-full sm:w-80 md:w-96 bg-white border-r border-slate-200 flex flex-col flex-shrink-0">
          {/* Header de la Bandeja */}
          <div className="p-4 border-b border-slate-100 space-y-3 bg-white">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                  <i className="ri-whatsapp-fill text-xl"></i>
                </div>
                <div>
                  <h1 className="text-base font-bold text-slate-900 leading-none">Bandeja WhatsApp</h1>
                  <span className="text-[11px] text-emerald-600 font-medium flex items-center gap-1 mt-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    Sincronización en vivo
                  </span>
                </div>
              </div>
              <button
                onClick={() => fetchConversations()}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                title="Actualizar chats"
              >
                <i className={`ri-refresh-line text-base ${loadingConvs ? 'animate-spin' : ''}`}></i>
              </button>
            </div>

            {/* Buscador */}
            <div className="relative">
              <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm"></i>
              <input
                type="text"
                placeholder="Buscar por paciente o teléfono..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all placeholder:text-slate-400"
              />
            </div>

            {/* Píldoras de Filtro */}
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              <button
                onClick={() => setFilterType('all')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  filterType === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Todos ({conversations.length})
              </button>
              <button
                onClick={() => setFilterType('human')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  filterType === 'human'
                    ? 'bg-amber-600 text-white'
                    : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                }`}
              >
                👤 Humano ({conversations.filter((c) => c.human_takeover).length})
              </button>
              <button
                onClick={() => setFilterType('bot')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  filterType === 'bot'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                }`}
              >
                🤖 Bot Activo ({conversations.filter((c) => !c.human_takeover).length})
              </button>
            </div>
          </div>

          {/* Lista scrolleable de chats */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loadingConvs && conversations.length === 0 ? (
              <div className="p-8 text-center text-slate-400 space-y-2">
                <i className="ri-loader-4-line text-2xl animate-spin inline-block"></i>
                <p className="text-xs">Cargando chats de WhatsApp...</p>
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="p-8 text-center text-slate-400 space-y-2">
                <i className="ri-chat-voice-line text-3xl"></i>
                <p className="text-xs">No se encontraron conversaciones con este filtro.</p>
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const isSelected = conv.phone === selectedPhone;
                return (
                  <button
                    key={conv.phone}
                    onClick={() => setSelectedPhone(conv.phone)}
                    className={`w-full p-3.5 text-left flex items-start gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-50/70 border-r-4 border-emerald-500'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    {/* Avatar */}
                    <div className="relative flex-shrink-0">
                      <div className="w-11 h-11 rounded-full bg-gradient-to-tr from-slate-200 to-slate-100 border border-slate-200 flex items-center justify-center font-bold text-slate-700 text-sm shadow-xs">
                        {conv.patient_name.slice(0, 2).toUpperCase()}
                      </div>
                      {conv.human_takeover ? (
                        <span
                          className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-amber-500 text-white flex items-center justify-center text-[10px] border-2 border-white shadow-xs"
                          title="Atención humana activa (Bot pausado)"
                        >
                          <i className="ri-user-fill"></i>
                        </span>
                      ) : (
                        <span
                          className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] border-2 border-white shadow-xs"
                          title="Bot IA respondiendo"
                        >
                          <i className="ri-robot-fill"></i>
                        </span>
                      )}
                    </div>

                    {/* Metadata */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {conv.patient_name}
                        </span>
                        <span className="text-[10px] text-slate-400 whitespace-nowrap">
                          {formatMessageTime(conv.last_message_at)}
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-500 truncate mt-0.5 flex items-center gap-1">
                        {conv.last_sender === 'bot' && (
                          <span className="text-sky-600 font-semibold">[Bot]</span>
                        )}
                        {conv.last_sender === 'human_agent' && (
                          <span className="text-amber-600 font-semibold">[Tú]</span>
                        )}
                        {conv.last_message}
                      </p>

                      {conv.next_appointment && (
                        <div className="mt-1.5 flex items-center gap-1 text-[10px] text-emerald-700 bg-emerald-50/80 px-2 py-0.5 rounded-md font-medium w-fit truncate">
                          <i className="ri-calendar-event-line"></i>
                          <span>
                            {conv.next_appointment.fecha} · {conv.next_appointment.hora}h
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* ========================================================= */}
        {/* COLUMNA 2: CHAT ACTIVO & TIMELINE */}
        {/* ========================================================= */}
        <div className="flex-1 flex flex-col bg-[#F0F2F5] min-w-0">
          {currentConv ? (
            <>
              {/* Header de Conversación Activa */}
              <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center font-bold text-slate-700 text-sm">
                    {currentConv.patient_name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-bold text-slate-900 truncate">
                        {currentConv.patient_name}
                      </h2>
                      <span className="text-xs text-slate-400 font-mono">
                        +{currentConv.phone}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      {currentConv.human_takeover ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                          Modo Humano (Bot en Pausa)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                          Bot IA Activo
                        </span>
                      )}

                      {currentConv.next_appointment && (
                        <span className="text-[11px] text-slate-500 hidden md:inline truncate">
                          · Próx: {currentConv.next_appointment.motivo} ({currentConv.next_appointment.fecha})
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Acciones de Cabecera */}
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={handleToggleTakeover}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer ${
                      currentConv.human_takeover
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : 'bg-amber-500 hover:bg-amber-600 text-white'
                    }`}
                    title={
                      currentConv.human_takeover
                        ? 'Reactivar respuestas automáticas del bot'
                        : 'Pausar el bot para que no responda automáticamente'
                    }
                  >
                    {currentConv.human_takeover ? (
                      <>
                        <i className="ri-play-fill"></i>
                        <span>Reactivar Bot IA</span>
                      </>
                    ) : (
                      <>
                        <i className="ri-pause-fill"></i>
                        <span>Pausar Bot (Tomar Control)</span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => setShowFianzaModal(true)}
                    className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 transition-all cursor-pointer shadow-xs"
                    title="Enviar enlace de depósito/fianza con Stripe"
                  >
                    <i className="ri-secure-payment-line text-emerald-600"></i>
                    <span>Pedir Fianza</span>
                  </button>

                  <button
                    onClick={() => setShowPatientDrawer(!showPatientDrawer)}
                    className={`p-2 rounded-xl text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors ${
                      showPatientDrawer ? 'bg-slate-100 text-slate-900' : ''
                    }`}
                    title="Ver ficha del paciente"
                  >
                    <i className="ri-layout-right-line text-lg"></i>
                  </button>
                </div>
              </div>

              {/* Mensajes Timeline */}
              <div
                className="flex-1 overflow-y-auto p-4 md:p-6 space-y-3"
                style={{
                  backgroundImage:
                    'radial-gradient(rgba(0, 0, 0, 0.04) 1px, transparent 0)',
                  backgroundSize: '24px 24px',
                }}
              >
                {/* Banner de inicio de chat */}
                <div className="flex justify-center my-2">
                  <span className="text-[11px] font-medium text-slate-500 bg-white/80 backdrop-blur-xs px-3 py-1 rounded-full border border-slate-200/60 shadow-2xs">
                    🔒 Conversación oficial cifrada a través de Meta WhatsApp Cloud API
                  </span>
                </div>

                {loadingMessages && messages.length === 0 ? (
                  <div className="text-center py-10 text-slate-400 space-y-2">
                    <i className="ri-loader-4-line text-2xl animate-spin inline-block"></i>
                    <p className="text-xs">Cargando mensajes del paciente...</p>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="text-center py-12 text-slate-400 space-y-2 bg-white/50 backdrop-blur-xs rounded-2xl max-w-md mx-auto p-6 border border-slate-200/50">
                    <i className="ri-chat-smile-2-line text-4xl text-slate-300"></i>
                    <p className="text-xs font-medium text-slate-600">
                      Aún no hay mensajes sincronizados para este paciente.
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Escribe abajo para iniciar una conversación manual o utilizar las respuestas rápidas.
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isFromPatient = msg.sender === 'patient';
                    const isBot = msg.sender === 'bot';
                    const isHumanAgent = msg.sender === 'human_agent';

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          isFromPatient ? 'items-start' : 'items-end'
                        }`}
                      >
                        <div
                          className={`max-w-[85%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 shadow-xs text-xs md:text-sm leading-relaxed ${
                            isFromPatient
                              ? 'bg-white text-slate-900 rounded-tl-xs border border-slate-200/80'
                              : isHumanAgent
                              ? 'bg-amber-500 text-white rounded-tr-xs font-medium'
                              : 'bg-emerald-600 text-white rounded-tr-xs font-medium'
                          }`}
                        >
                          {/* Badge de Remitente */}
                          {!isFromPatient && (
                            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider mb-1 opacity-90">
                              {isHumanAgent ? (
                                <>
                                  <i className="ri-user-star-fill"></i> Recepción (Tú)
                                </>
                              ) : (
                                <>
                                  <i className="ri-robot-fill"></i> ClinicNova IA
                                </>
                              )}
                            </div>
                          )}

                          <p className="whitespace-pre-wrap">{msg.text}</p>

                          <div
                            className={`flex items-center justify-end gap-1 text-[10px] mt-1 ${
                              isFromPatient ? 'text-slate-400' : 'text-white/80'
                            }`}
                          >
                            <span>{formatMessageTime(msg.created_at)}</span>
                            {!isFromPatient && (
                              <i className="ri-check-double-line text-xs"></i>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Barra de Respuestas Rápidas (Snippets) */}
              <div className="px-4 py-2 bg-white/90 border-t border-slate-200/80 flex items-center gap-2 overflow-x-auto">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex-shrink-0">
                  <i className="ri-flashlight-line text-amber-500 mr-1"></i>Respuestas rápidas:
                </span>
                {cannedResponses.map((item, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      if (item.action) {
                        item.action();
                      } else if (item.text) {
                        setInputText(item.text);
                      }
                    }}
                    className="px-3 py-1 rounded-lg text-xs font-medium bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 border border-slate-200 text-slate-700 whitespace-nowrap transition-all cursor-pointer shadow-2xs"
                  >
                    {item.title}
                  </button>
                ))}
              </div>

              {/* Message Composer */}
              <div className="p-3 md:p-4 bg-white border-t border-slate-200">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendMessage();
                  }}
                  className="flex items-end gap-2"
                >
                  <div className="flex-1 bg-slate-50 border border-slate-200 rounded-2xl p-2 focus-within:bg-white focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20 transition-all">
                    <textarea
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendMessage();
                        }
                      }}
                      placeholder={`Escribe a ${currentConv.patient_name} por WhatsApp... (Shift+Enter para nueva línea)`}
                      rows={2}
                      className="w-full bg-transparent text-xs md:text-sm text-slate-900 focus:outline-none resize-none placeholder:text-slate-400"
                    />
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[10px] text-slate-400">
                      <span className="flex items-center gap-1">
                        <i className="ri-information-line text-amber-500"></i>
                        Al enviar, se pausará el bot por 60 minutos para control humano directo.
                      </span>
                      <span>Enter para enviar</span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={!inputText.trim() || sending}
                    className="h-12 w-12 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white flex items-center justify-center transition-all shadow-md flex-shrink-0 cursor-pointer"
                    title="Enviar mensaje de WhatsApp"
                  >
                    {sending ? (
                      <i className="ri-loader-4-line text-xl animate-spin"></i>
                    ) : (
                      <i className="ri-send-plane-2-fill text-xl"></i>
                    )}
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 space-y-3">
              <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center text-slate-300">
                <i className="ri-whatsapp-line text-3xl"></i>
              </div>
              <h3 className="text-base font-bold text-slate-700">Bandeja de Entrada Multi-Agente WhatsApp</h3>
              <p className="text-xs text-slate-400 max-w-sm">
                Selecciona una conversación de la columna izquierda para atender al paciente, silenciar el bot o solicitar fianzas.
              </p>
            </div>
          )}
        </div>

        {/* ========================================================= */}
        {/* COLUMNA 3: FICHA LATERAL DEL PACIENTE (DRAWER) */}
        {/* ========================================================= */}
        {showPatientDrawer && currentConv && (
          <div className="w-80 bg-white border-l border-slate-200 hidden lg:flex flex-col flex-shrink-0 overflow-y-auto">
            {/* Header del drawer */}
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Ficha del Paciente
              </span>
              <button
                onClick={() => setShowPatientDrawer(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <i className="ri-close-line text-lg"></i>
              </button>
            </div>

            <div className="p-5 space-y-6">
              {/* Perfil */}
              <div className="text-center space-y-2">
                <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-emerald-600 to-teal-500 text-white font-bold text-xl flex items-center justify-center mx-auto shadow-md">
                  {currentConv.patient_name.slice(0, 2).toUpperCase()}
                </div>
                <h3 className="text-base font-bold text-slate-900">{currentConv.patient_name}</h3>
                <p className="text-xs text-slate-500 font-mono">+{currentConv.phone}</p>
              </div>

              {/* Botones de acción rápida */}
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={`tel:${currentConv.phone}`}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <i className="ri-phone-line text-emerald-600"></i>
                  <span>Llamar</span>
                </a>
                <button
                  onClick={() => setShowFianzaModal(true)}
                  className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <i className="ri-secure-payment-line text-emerald-600"></i>
                  <span>Pedir Fianza</span>
                </button>
              </div>

              {/* Próxima Cita */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-50 to-slate-100/60 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                    <i className="ri-calendar-check-line text-emerald-600"></i> Próxima Cita
                  </span>
                  {currentConv.next_appointment && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      {currentConv.next_appointment.estado}
                    </span>
                  )}
                </div>

                {currentConv.next_appointment ? (
                  <div className="space-y-1.5 text-xs">
                    <p className="font-bold text-slate-900">
                      {currentConv.next_appointment.motivo}
                    </p>
                    <p className="text-slate-600">
                      📅 {currentConv.next_appointment.fecha} a las {currentConv.next_appointment.hora}h
                    </p>
                    <p className="text-slate-500">
                      👨‍⚕️ {currentConv.next_appointment.doctor}
                    </p>
                    <div className="pt-2">
                      <button
                        onClick={() =>
                          navigate(`/admin/citas?citaId=${currentConv.next_appointment?.id_cita}`)
                        }
                        className="w-full py-1.5 px-3 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold text-xs hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer flex items-center justify-center gap-1"
                      >
                        <i className="ri-external-link-line"></i>
                        <span>Abrir Cita en Agenda</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-3 text-slate-400 space-y-2">
                    <p className="text-xs">No tiene citas programadas actualmente.</p>
                    <button
                      onClick={() => navigate('/admin/citas')}
                      className="text-xs font-bold text-emerald-600 hover:text-emerald-700 underline"
                    >
                      + Agendar Cita
                    </button>
                  </div>
                )}
              </div>

              {/* Motor Anti-Huecos & Estado Bot */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                  <i className="ri-shield-flash-line text-sky-600"></i> Automatizaciones Activas
                </span>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Recordatorio 48h WhatsApp</span>
                  <span className="text-emerald-600 font-bold">Activo</span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Motor Anti-Huecos</span>
                  <span className="text-emerald-600 font-bold">Activo</span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Encuesta Google Reviews</span>
                  <span className="text-emerald-600 font-bold">Activo</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ========================================================= */}
      {/* MODAL DE FIANZA RÁPIDA STRIPE */}
      {/* ========================================================= */}
      {showFianzaModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95">
            <div className="p-6 bg-gradient-to-tr from-slate-900 to-slate-800 text-white space-y-1">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">
                    <i className="ri-secure-payment-fill text-lg"></i>
                  </div>
                  <h3 className="text-base font-bold">Solicitar Fianza por WhatsApp</h3>
                </div>
                <button
                  onClick={() => setShowFianzaModal(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <i className="ri-close-line text-xl"></i>
                </button>
              </div>
              <p className="text-xs text-slate-300">
                Genera un enlace de pago seguro en Stripe y lo envía directamente al chat de WhatsApp del paciente.
              </p>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Importe de la Fianza (€)
                </label>
                <div className="grid grid-cols-3 gap-2 mb-2">
                  {['30', '50', '100'].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setFianzaAmount(amt)}
                      className={`py-2 rounded-xl text-xs font-bold transition-all border ${
                        fianzaAmount === amt
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {amt} €
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  value={fianzaAmount}
                  onChange={(e) => setFianzaAmount(e.target.value)}
                  placeholder="Otro importe..."
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Concepto del Tratamiento
                </label>
                <input
                  type="text"
                  value={fianzaConcepto}
                  onChange={(e) => setFianzaConcepto(e.target.value)}
                  placeholder="Ej: Fianza Consulta Primera Vez / Implante"
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>

              <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-[11px] text-emerald-800 space-y-1">
                <p className="font-bold flex items-center gap-1">
                  <i className="ri-shield-check-line text-sm"></i> Blindaje Anti-NoShow:
                </p>
                <p>
                  El paciente recibirá el link oficial de pago en su WhatsApp. Cuando pague, la cita se marcará automáticamente como <strong>Confirmada</strong>.
                </p>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowFianzaModal(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSendFianzaStripe}
                  disabled={sendingFianza || !fianzaAmount}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {sendingFianza ? (
                    <>
                      <i className="ri-loader-4-line animate-spin"></i>
                      <span>Generando Enlace...</span>
                    </>
                  ) : (
                    <>
                      <i className="ri-whatsapp-line text-base"></i>
                      <span>Enviar Enlace por WhatsApp</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
