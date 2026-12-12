const {readFileSync} = require("node:fs");
const ts = require("typescript");
const test = require("node:test");
const assert = require("node:assert/strict");
const {createClient} = require("@supabase/supabase-js");
function cargar(path,mods){
  const js=ts.transpileModule(readFileSync(path,"utf8"),{
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
  }).outputText;
  const exports={};
  new Function("exports","require",js)(exports,key=>{
    if (!Object.hasOwn(mods,key)) throw Error("Falta simular "+key);
    return mods[key];
  });
  return exports;
}
const crypto = require('node:crypto');
const luxon = require('luxon');
const oferta = 'cf5deea2-26a6-4385-b489-cc0256f6a846';
const telefono = '34600000002';
const adelanto = cargar('src/lib/adelanto.ts', {});
const inicio = '2099-01-15T08:00:00Z';
const anterior = '2099-01-17T08:00:00Z';
const anterior_fin = '2099-01-17T08:45:00Z';
const cancelar = { clinicId: 7, cancelledAppointmentId: 30 };
process.env.ACTIVAR_ADELANTOS = 'true';
process.env.ADELANTOS_CLINICAS = '7';
process.env.META_APP_SECRET = 'prueba';
process.env.META_WA_ACCESS_TOKEN = 'prueba';

test('solo botones de esta versión, sin coincidencias de texto ni tokens truncados', () => {
  for (const id of ['no quiero adelantar', 'Sí, adelantar cita', 'rec_yes_2_slot_8', 'rec_no_'+oferta+'1']) {
    assert.equal(adelanto.respuestaAdelanto(id), null);
  }
  assert.deepEqual(adelanto.respuestaAdelanto('rec_no_'+oferta), { aceptar: false, oferta });
});

test('la petición HTTP de plantilla lleva cinco variables y dos payloads distintos', async t => {
  process.env.META_WA_ACCESS_TOKEN = 'prueba';
  process.env.META_WA_PHONE_NUMBER_ID = '999';
  const wa = cargar('src/lib/whatsapp.ts', {
    './enlaces-firmados': {}, './supabase': {}, './chat-store': { recordChatMessage: async () => {} },
  });
  let peticion;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    peticion = { url, body: JSON.parse(init.body) };
    return Response.json({ messages: [{ id: 'm1' }] });
  });
  await wa.sendOfficialSlotRecoveryTemplate({to: telefono, patientName:'Ana', clinicName:'Clínica',
    doctorName:'Doctor', newDate:'15/01/2099', newTime:'09:00', offerId:oferta, phoneNumberId:'123'});
  assert.match(peticion.url,/\/123\/messages$/);
  const {components, language, name} = peticion.body.template;
  assert.equal(name,'adelanto_cita_prioritaria');
  assert.equal(language.code,'es');
  assert.deepEqual(components[0].parameters.map(p=>p.text), ['Ana','Clínica','Doctor','15/01/2099','09:00']);
  assert.deepEqual(components.slice(1).map(c=>[c.sub_type,c.index,c.parameters[0].payload]),
    [['quick_reply','0','rec_yes_'+oferta],['quick_reply','1','rec_no_'+oferta]]);
});

function entorno({abierta=true, baja=false, ocupado=false, fallo=false, meta=true}={}) {
  const consultas=[], mensajes=[], parches=[], reservas=[];
  const db=createClient('https://prueba.invalid','prueba',{
    auth:{persistSession:false,autoRefreshToken:false},
    global:{fetch:async(url, init)=>{
      const u = new URL(url);
      const q=Object.fromEntries(u.searchParams);
      const body=init.body && JSON.parse(init.body);
      const ruta=u.pathname.split('/').pop();
      consultas.push({ruta,q,body});
      if(ruta==='preparar_adelantos')return Response.json([{oferta,telefono,inicio,anterior,anterior_fin,
        paciente:'Ana',profesional:2,evento:'event'}]);
      if(ruta==='responder_adelanto'){
        reservas.push(body);
        return Response.json(body.p_aceptar?'aceptada':'rechazada');
      }
      if(q.id_clinica!=='eq.7')return Response.json([]);
      if(init.method==='PATCH'){
        parches.push(body);
        return new Response(null,{status:204});
      }
      if(ruta==='clinicas')return Response.json([{phone_number_id:'123',nombre_clinica:'Pruebas'}]);
      if(ruta==='trabajadores_v2')return Response.json([{id_calendario_google:'agenda',nombre:'Especialista'}]);
      if(ruta==='citas_generadas_v2')return Response.json([{id_googlecalendar:'event',telefono}]);
      if(ruta==='ofertas_adelanto' && q.huella==='eq.\\x'+crypto.createHash('sha256').update(telefono).digest('hex'))
        return Response.json([{estado:'enviada',vence:inicio,destino:3,id_trabajador:2,inicio,anterior,anterior_fin}]);
      return Response.json([]);
    }}
  });
  const enviar=async (...args)=>{
    mensajes.push(args);
    return meta ? {messages:[{id:'m1'}]} : null;
  };
  const servicio=cargar('src/lib/slot-recovery.ts',{
    'node:crypto':crypto, luxon,'./adelanto':adelanto,
    './server-auth':{getServiceClient:()=>db},
    './privacidad-paciente':{normalizarTelefono:t=>t,puedeRecibirOpcionales:async()=>!baja,PIE_BAJA:' BAJA'},
    './google-calendar':{clearSlotsCache:()=>{},comprobarCalendarioAdelanto:async(id,event,a,b,i,f)=>{
      assert.deepEqual([id,event,a,b,i,f],['agenda','event',anterior,anterior_fin,inicio,'2099-01-15T08:45:00.000Z']);
      if(ocupado)throw Error('ocupado');
      return async()=>{if(fallo)throw Error('sin conexión')};
    }},
    './recordatorios-cita':{reservaHaceDeRecordatorio:()=>false},
    './whatsapp':{isCustomer24hWindowOpen:async()=>abierta,sendInteractiveButtons:enviar,
      sendOfficialSlotRecoveryTemplate:enviar,sendTextMessage:enviar},
  });
  return {servicio,consultas,mensajes,parches,reservas};
}
test('ventana abierta, hora peninsular y destino correctos', async()=>{
  const e=entorno();
  await e.servicio.triggerSlotRecovery(cancelar);
  assert.match(e.mensajes[0][1],/15\/01\/2099 a las 09:00/);
  assert.equal(e.mensajes[0][2][0].id,'rec_yes_'+oferta);
  assert.equal(e.mensajes[0][5],'123');
  assert.equal(e.parches[0].estado,'enviada');
});
test('fuera de la ventana usa plantilla y detecta un envío sin id',async()=>{
  const e=entorno({abierta:false,meta:false});
  await e.servicio.triggerSlotRecovery(cancelar);
  assert.equal(e.mensajes[0][0].offerId,oferta);
  assert.equal(e.parches[0].estado,'fallida');
});
test('BAJA o calendario ocupado impiden el envío',async()=>{
  for (const config of [{baja:true},{ocupado:true}]) {
    const e=entorno(config);
    await e.servicio.triggerSlotRecovery(cancelar);
    assert.equal(e.mensajes.length,0);
    assert.equal(e.parches[0].estado,'fallida');
  }
});
test('un remitente distinto, un canal incorrecto o un evento ocupado no mueven la cita',async()=>{
  for(const [tel,phoneId,ocupado] of [['34600000003','123',false],[telefono,'999',false],[telefono,'123',true]]){
    const e=entorno({ocupado});
    await e.servicio.responderAdelanto('rec_yes_'+oferta,tel,7,phoneId);
    assert.equal(e.reservas.length,0);
  }
});
test('si falla la sincronización tras el cambio se conserva el ganador y se avisa a recepción',async()=>{
  const e=entorno({fallo:true});
  await e.servicio.responderAdelanto('rec_yes_'+oferta,telefono,7,'123');
  assert.equal(e.reservas.length,1);
  assert.equal(e.reservas[0].p_evento,'event');
  assert.match(e.mensajes[0][1],/confirmado/);
  assert.equal(e.parches[0].calendario,'revisar');
  assert.equal(e.parches[0].aviso,'ok');
});
test('rechazar funciona aunque Google esté caído',async()=>{
  const e=entorno({ocupado:true});
  await e.servicio.responderAdelanto('rec_no_'+oferta,telefono,7,'123');
  assert.equal(e.reservas[0].p_aceptar,false);
  assert.match(e.mensajes[0][1],/rechazado/);
});
test('el piloto ignora las cancelaciones de otra clínica antes de preparar ofertas',async()=>{
  const e=entorno();
  await e.servicio.triggerSlotRecovery({ ...cancelar, clinicId:8 });
  assert.equal(e.consultas.length,0);
  assert.equal(e.mensajes.length,0);
});
test('Google comprueba el intervalo y actualiza solo el evento verificado con su versión', async()=>{
  const operaciones=[];
  process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL='prueba@example.invalid';
  process.env.GOOGLE_PRIVATE_KEY='prueba';
  const client={
    freebusy:{query: async args=>{
      operaciones.push(args.requestBody);
      return {data:{calendars:{a:{busy:[]}}}};
    }},
    events:{
      get: async()=>({data:{etag:'v1',start:{dateTime:anterior},end:{dateTime:anterior_fin}}}),
      patch: async (args,opts)=>operaciones.push([args,opts.headers]),
    },
  };
  const cal=cargar('src/lib/google-calendar.ts',{luxon,'./supabase':{},
    googleapis:{google:{calendar:()=>client,auth:{JWT:class {}}}}});
  const fin='2099-01-15T08:45:00.000Z';
  const mover=await cal.comprobarCalendarioAdelanto('a','evt',anterior,anterior_fin,inicio,fin);
  assert.deepEqual(operaciones,[{timeMin:inicio,timeMax:fin,items:[{id:'a'}]}]);
  await mover();
  assert.deepEqual(operaciones[1],[{calendarId:'a',eventId:'evt',requestBody:{start:{dateTime:inicio},end:{dateTime:fin}}},{'If-Match':'v1'}]);
  await assert.rejects(cal.comprobarCalendarioAdelanto('a','evt',inicio,anterior_fin,inicio,fin),/cambió/);
  client.freebusy.query=async()=>({data:{calendars:{a:{busy:[{start:inicio,end:fin}]}}}});
  await assert.rejects(cal.comprobarCalendarioAdelanto('a','evt',anterior,anterior_fin,inicio,fin),/ocupado/);
});
test('el webhook procesa varios botones y un fallo de entrega en un mismo lote firmado',async()=>{
  const recibidos=[], fallos=[];
  const firma=cargar('src/lib/meta-signature.ts',{crypto});
  const api=cargar('src/app/api/webhook/whatsapp/route.ts',{
    'next/server':{NextResponse:Response},'@/lib/meta-signature':firma,
    '@/lib/whatsapp':{markMessageAsRead:async()=>{}},
    '@/lib/slot-recovery':{falloEntregaAdelanto:async (...args)=>fallos.push(args)},
    '@/lib/bot-engine':{processIncomingMessage:async msg=>recibidos.push(msg.buttonId)},
    '@/lib/whatsapp-service':{getClientByPhoneNumberId:async()=>({id_clinica:7}),
      checkHumanTakeover:async()=>false,recordPatientMessage:async()=>{}},
    '@/lib/chat-store':{recordChatMessage:async()=>{}},'@/lib/supabase':{},
  });
  const button='rec_no_'+oferta, interactive='rec_yes_'+crypto.randomUUID();
  const body=JSON.stringify({entry:[{changes:[{value:{metadata:{phone_number_id:'123'},
    messages:[{from:telefono,type:'button',button:{payload:button}},
      {from:'34600000003',type:'interactive',interactive:{type:'button_reply',button_reply:{id:interactive}}}],
    statuses:[{id:'m1',status:'failed'}]}}]}]});
  const req=signature=>new Request('https://prueba.invalid/',{body,method:'POST',headers:{'x-hub-signature-256':signature}});
  const signature='sha256='+crypto.createHmac('sha256','prueba').update(body).digest('hex');
  assert.equal((await api.POST(req(signature))).status,200);
  assert.deepEqual(recibidos,[button,interactive]);
  assert.deepEqual(fallos,[[7,'m1']]);
});
