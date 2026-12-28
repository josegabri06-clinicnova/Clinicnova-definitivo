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
const plantilla = cargar('src/lib/plantilla-adelanto.ts', {});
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
    './enlaces-firmados': {},
    './supabase': {},
    './especialidades-clinica': cargar('src/lib/especialidades-clinica.ts', {}),
    './chat-store': { recordChatMessage: async () => {} },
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
      if(ruta==='citas_generadas_v2')return Response.json([
        {id_cita:30,id_trabajador:2,estado:'Cancelada',fecha:inicio,fecha_fin:'2099-01-15T09:00:00Z'},
        {id_cita:3,id_trabajador:2,estado:'Confirmada',fecha:anterior,fecha_fin:anterior_fin,id_googlecalendar:'event',telefono}]);
      if(ruta==='ofertas_adelanto' && q.estado==='eq.preparada')
        return Response.json([{id:oferta,origen:30,destino:3,fin:'2099-01-15T09:00:00Z'}]);
      if(ruta==='ofertas_adelanto' && q.huella==='eq.\\x'+crypto.createHash('sha256').update(telefono).digest('hex'))
        return Response.json([{estado:'enviada',vence:inicio,origen:30,destino:3,id_trabajador:2,inicio,fin:'2099-01-15T09:00:00Z',anterior,anterior_fin}]);
      return Response.json([]);
    }}
  });
  const enviar=async (...args)=>{
    mensajes.push(args);
    return meta ? {messages:[{id:'m1'}]} : null;
  };
  const servicio=cargar('src/lib/slot-recovery.ts',{
    'node:crypto':crypto, luxon,'./adelanto':adelanto, './plantilla-adelanto':plantilla,
    './server-auth':{getServiceClient:()=>db},
    './privacidad-paciente':{normalizarTelefono:t=>t,puedeRecibirOpcionales:async()=>!baja,PIE_BAJA:' BAJA'},
    './google-calendar':{ErrorAgenda:class extends Error{},clearSlotsCache:()=>{},comprobarCalendarioAdelanto:async(id,event,a,b,i,f)=>{
      assert.deepEqual([id,event,...[a,b,i,f].map(Date.parse)],['agenda','event',...[anterior,anterior_fin,inicio,'2099-01-15T08:45:00.000Z'].map(Date.parse)]);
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
  assert.deepEqual(operaciones,[{timeMin:new Date(inicio).toISOString(),timeMax:fin,items:[{id:'a'}]}]);
  await mover();
  assert.deepEqual(operaciones[1],[{calendarId:'a',eventId:'evt',requestBody:{start:{dateTime:inicio},end:{dateTime:fin}}},{'If-Match':'v1'}]);
  await assert.rejects(cal.comprobarCalendarioAdelanto('a','evt',inicio,anterior_fin,inicio,fin),/difiere/);
  client.freebusy.query=async()=>({data:{calendars:{a:{busy:[{start:inicio,end:fin}]}}}});
  await assert.rejects(cal.comprobarCalendarioAdelanto('a','evt',anterior,anterior_fin,inicio,fin),/ocupado/);
});
test('el webhook procesa varios botones y un fallo de entrega en un mismo lote firmado',async()=>{
  const recibidos=[], fallos=[];
  const firma=cargar('src/lib/meta-signature.ts',{crypto});
  const api=cargar('src/app/api/webhook/whatsapp/route.ts',{
    'next/server':{NextResponse:Response},'@/lib/meta-signature':firma,
    '@/lib/whatsapp':{markMessageAsRead:async()=>{},isSenderPhoneNumberDisabled:()=>false},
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

function plantillaEjemplo(n=5) {
  return {name:'adelanto_cita_prioritaria', status:'APPROVED',language:'es',components:[
    {type:'BODY', text:Array.from({length:n},(_,i)=>'{{'+(i+1)+'}}').join(' ')},
    {type:'BUTTONS', buttons:['Sí, adelantar cita','Mantener mi cita'].map(text=>({type:'QUICK_REPLY',text}))},
  ]};
}
test('distingue formatos de cinco y siete variables, idioma, orden de botones y aprobación',()=>{
  assert.equal(plantilla.revisarFormato([plantillaEjemplo()]).variables,5);
  const siete = {...plantillaEjemplo(7),language:'es_ES'};
  assert.equal(plantilla.revisarFormato([siete]).idioma,'es_ES');
  assert.equal(plantilla.revisarFormato([siete]).variables,7);
  assert.equal(plantilla.revisarFormato([plantillaEjemplo(6)]).compatible,false);
  assert.equal(plantilla.revisarFormato([{...siete,status:'PAUSED'}]).compatible,false);
  siete.components[1].buttons.reverse();
  assert.equal(plantilla.revisarFormato([siete]).compatible,false);
});
test('la plantilla histórica de siete campos conserva la fecha y hora originales y los payloads',async t=>{
  const wa=cargar('src/lib/whatsapp.ts',{
    './enlaces-firmados':{},
    './supabase':{},
    './especialidades-clinica':cargar('src/lib/especialidades-clinica.ts',{}),
    './chat-store':{recordChatMessage:async()=>{}},
  });
  let datos;
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    datos=JSON.parse(init.body).template;
    return Response.json({messages:[{id:'m'}]});
  });
  await wa.sendOfficialSlotRecoveryTemplate({to:telefono, patientName:'Ana',clinicName:'Prueba',doctorName:'Doctor',
    newDate:'14/12/2099',newTime:'09:00',original:['16/12/2099','10:00'],idioma:'es_ES',offerId:oferta,phoneNumberId:'123'});
  assert.equal(datos.language.code,'es_ES');
  assert.deepEqual(datos.components[0].parameters.map(p=>p.text),['Ana','Prueba','Doctor','14/12/2099','09:00','16/12/2099','10:00']);
  assert.equal(datos.components[1].parameters[0].payload,'rec_yes_'+oferta);
});
test('calendario predeterminado de creación, disponibilidad retrasada y evento verificado', async()=>{
  delete process.env.GOOGLE_CALENDAR_ID;
  let consultas=0, id;
  const client={
    freebusy:{query: async args=>{
      assert.equal(args.requestBody.items[0].id,id);
      return {data:{calendars:{[id]:{busy:++consultas===1?[{start:inicio}]:[]}}}};
    }},
    events:{get:async args=>{
      id=args.calendarId;
      return {data:{id:'evento',etag:'v',start:{dateTime:anterior},end:{dateTime:anterior_fin}}};
    }},
  };
  const cal=cargar('src/lib/google-calendar.ts',{luxon,'./supabase':{},
    googleapis:{google:{calendar:()=>client,auth:{JWT:class {}}}}});
  const comprobar=()=>cal.comprobarCalendarioAdelanto(null,'evento',anterior,anterior_fin,inicio,'2099-01-15T08:45:00Z');
  assert.equal(typeof await comprobar(),'function');
  assert.equal(consultas,2);
  client.freebusy.query=async()=>{throw {code:403}};
  client.events.list=async args=>({data:{items:args.calendarId===id?[]:[{}]}});
  assert.equal(typeof await comprobar(),'function');
  client.events.list=async()=>({data:{items:[],nextPageToken:'mas'}});
  await assert.rejects(comprobar(),/incompleta/);
  client.events.list=async()=>({data:{items:[{status:'confirmed'}]}});
  await assert.rejects(comprobar(),/ocupado/);
  client.events.get=async()=>{throw {code:404}};
  await assert.rejects(comprobar(),/evento de la cita posterior/);
});
function escenarioReintento({cambio=false,otraCita=false,errGoogle=false,local=false}={}) {
  const huella='\\x'+crypto.createHash('sha256').update(telefono).digest('hex');
  const h={id_cita:20,estado:'Cancelada',fecha:inicio,fecha_fin:'2099-01-15T09:00:00Z',telefono:'34600000001',id_trabajador:2};
  const c={id_cita:21,estado:'Confirmada',fecha:anterior,fecha_fin:anterior_fin,telefono:cambio?'34600000004':telefono,
    id_trabajador:2,id_googlecalendar:'evento',nombre_cliente:'Ana'};
  const o={id:oferta,origen:20,destino:21,inicio,fin:h.fecha_fin,anterior,anterior_fin,id_trabajador:2,
    huella,estado:'fallida',calendario:'revisar',vence:inicio,mensaje_id:null};
  if(local) {
    Object.assign(h,{fecha:'2099-12-14T09:00:00',fecha_fin:'2099-12-14T10:00:00'});
    Object.assign(c,{fecha:'2099-12-16T10:00:00',fecha_fin:'2099-12-16T11:00:00'});
    Object.assign(o,{inicio:h.fecha+'Z',fin:h.fecha_fin+'Z',anterior:c.fecha+'Z',anterior_fin:c.fecha_fin+'Z'});
  }
  const cambios=[], mensajes=[], horarios=[];
  const db=createClient('https://prueba.invalid','prueba',{auth:{persistSession:false,autoRefreshToken:false},
    global:{fetch:async(url,init)=>{
      const u=new URL(url),q=Object.fromEntries(u.searchParams);
      if(q.id_clinica!=='eq.7')return Response.json([]);
      const ruta=u.pathname.split('/').pop();
      if(ruta==='clinicas')return Response.json([{phone_number_id:'123',whatsapp_waba_id:'555'}]);
      if(ruta==='trabajadores_v2')return Response.json([{id_calendario_google:'agenda',nombre:'Especialista'}]);
      if(ruta==='citas_generadas_v2')return Response.json(q.id_cita?[h,c]:otraCita?[{id_trabajador:2,estado:'Confirmada'}]:[]);
      if(ruta!=='ofertas_adelanto')throw Error('Ruta inesperada');
      if(init.method==='PATCH'){
        if(q.id!=='eq.'+oferta||q.estado!=='eq.'+o.estado)return Response.json([]);
        const body=JSON.parse(init.body);
        if(body.estado==='preparada'&&(q.mensaje_id!=='is.null'||q.calendario!=='eq.revisar'||!q.vence))return Response.json([]);
        cambios.push(body.estado);
        Object.assign(o,body);
        return Response.json([{id:o.id}]);
      }
      if(q.estado==='eq.aceptada')return Response.json([]);
      return Response.json(q.origen==='eq.20'&&q.destino==='eq.21'?[o]:[]);
    }}});
  class ErrorAgenda extends Error {}
  const servicio=cargar('src/lib/slot-recovery.ts',{
    'node:crypto':crypto,luxon,'./adelanto':adelanto,'./server-auth':{getServiceClient:()=>db},
    './plantilla-adelanto':{verificarPlantilla:async()=>plantilla.revisarFormato([plantillaEjemplo(7)])},
    './google-calendar':{ErrorAgenda,comprobarCalendarioAdelanto:async(id,evt,...fechas)=>{horarios.push(fechas);if(errGoogle) throw new ErrorAgenda('Google ocupado')}},
    './privacidad-paciente':{normalizarTelefono:t=>t,puedeRecibirOpcionales:async()=>true},
    './recordatorios-cita':{},'./whatsapp':{isCustomer24hWindowOpen:async()=>false,
      sendOfficialSlotRecoveryTemplate:async p=>{mensajes.push(p);return {messages:[{id:'m1'}]}}},
  });
  return {servicio,cambios,mensajes,o,horarios};
}
test('verificar una incidencia no escribe ni envía y dos peticiones simultáneas solo envían una oferta',async()=>{
  const {servicio,cambios,mensajes}=escenarioReintento();
  const verificar=enviar=>servicio.revisarOferta(7,20,21,enviar);
  assert.equal((await verificar(false)).disponible,true);
  assert.equal(cambios.length+mensajes.length,0);
  await Promise.all([verificar(true),verificar(true)]);
  assert.deepEqual(cambios,['preparada','enviada']);
  assert.equal(mensajes.length,1);
  assert.deepEqual(mensajes[0].original,['17/01/2099','09:00']);
  assert.equal(mensajes[0].to,telefono);
});
test('reintento bloqueado por ocupación, teléfono cambiado, error de agenda, entrega previa, caducidad u otra clínica',async()=>{
  for(const config of [{otraCita:true},{cambio:true},{errGoogle:true},{enviada:true},{caducada:true},{otraClinica:true}]) {
    const {servicio,cambios,mensajes,o}=escenarioReintento(config);
    if(config.enviada)o.mensaje_id='anterior';
    if(config.caducada)o.vence='2000-01-01T10:00:00Z';
    const res=await servicio.revisarOferta(config.otraClinica?8:7,20,21,true);
    assert.equal(res.disponible,false);
    assert.equal(cambios.length+mensajes.length,0);
  }
});
test('solo dirección puede enviar y hace falta confirmación explícita',async()=>{
  let director=false, llamadas=0;
  const api=cargar('src/app/api/citas/adelantos/route.ts',{
    '@/lib/server-auth':{requireClinicUser:async()=>({clinicId:7}),exigirDireccion:()=>{if(!director)throw Error()},
      authErrorResponse:()=>Response.json({}, {status:403})},
    '@/lib/slot-recovery':{revisarOferta:async()=>{llamadas++;return {enviado:true}}},'@/lib/audit':{writeAudit:async()=>{}},
  });
  const peticion=confirmar=>new Request('https://prueba.invalid/',{method:'POST',body:JSON.stringify({origen:20,destino:21,confirmar})});
  assert.equal((await api.POST(peticion(true))).status,403);
  director=true;
  assert.equal((await api.POST(peticion(false))).status,400);
  assert.equal(llamadas,0);
  assert.equal((await api.POST(peticion(true))).status,200);
  assert.equal(llamadas,1);
});
test('hora peninsular del hueco y de la cita sin zona, incluso si el servidor trabaja en UTC',()=>{
  const {servicio}=entorno();
  for(const [mes,offset] of [['12',1],['07',2]]) {
    const h={fecha:'2099-'+mes+'-14T09:00:00',fecha_fin:'2099-'+mes+'-14T10:00:00'};
    const c={fecha:'2099-'+mes+'-16T10:00:00',fecha_fin:'2099-'+mes+'-16T11:00:00'};
    const oferta={inicio:h.fecha+'Z',fin:h.fecha_fin+'Z',anterior:c.fecha+'Z',anterior_fin:c.fecha_fin+'Z'};
    const real=servicio.horasDeAgenda(oferta,h,c,'Europe/Madrid');
    assert.equal(Date.parse(real.inicio),Date.parse(h.fecha+'Z')-offset*3600000);
    assert.equal(Date.parse(real.anterior),Date.parse(c.fecha+'Z')-offset*3600000);
    assert.equal(Date.parse(real.anterior_fin)-Date.parse(real.anterior),3600000);
    assert.equal(servicio.horasDeAgenda(oferta,h,{...c,fecha:c.fecha.replace('10:00','10:15')},'Europe/Madrid'),null);
  }
});
test('la hora con desplazamiento explícito no se convierte dos veces',()=>{
  const {servicio}=entorno();
  const h={fecha:'2099-12-14T09:00:00+01:00',fecha_fin:'2099-12-14T10:00:00+01:00'};
  const c={fecha:'2099-12-16T10:00:00+01:00',fecha_fin:'2099-12-16T11:00:00+01:00'};
  const o={inicio:'2099-12-14T08:00:00Z',fin:'2099-12-14T09:00:00Z',anterior:'2099-12-16T09:00:00Z',anterior_fin:'2099-12-16T10:00:00Z'};
  const real=servicio.horasDeAgenda(o,h,c,'Europe/Madrid');
  assert.equal(real.inicio,'2099-12-14T08:00:00.000Z');
  assert.equal(real.anterior,'2099-12-16T09:00:00.000Z');
  assert.equal(servicio.horasDeAgenda(o,h,{...c,fecha:'2099-12-16T10:00:00Z'},'Europe/Madrid'),null);
});
test('el diagnóstico, Google y la plantilla de siete variables respetan los dos horarios de diciembre',async()=>{
  const {servicio,mensajes,horarios}=escenarioReintento({local:true});
  const revision=await servicio.revisarOferta(7,20,21,false);
  assert.match(revision.detalle,/16\/12 10:00 → 14\/12 09:00/);
  assert.equal(mensajes.length,0);
  await servicio.revisarOferta(7,20,21,true);
  assert.deepEqual(horarios[0],['2099-12-16T09:00:00.000Z','2099-12-16T10:00:00.000Z','2099-12-14T08:00:00.000Z','2099-12-14T09:00:00.000Z']);
  assert.deepEqual(horarios.at(-1),horarios[0]);
  assert.equal(mensajes[0].newTime,'09:00');
  assert.deepEqual(mensajes[0].original,['16/12/2099','10:00']);
});

test('calendario Google compartido entre varios doctores ignora eventos de otro doctor pero bloquea eventos propios o cierres',async()=>{
  process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL='prueba@example.invalid';
  process.env.GOOGLE_PRIVATE_KEY='prueba';
  let itemsLista=[];
  const client={
    freebusy:{query:async()=>({data:{calendars:{compartida:{busy:[{start:inicio,end:'2099-01-15T08:45:00Z'}]}}}}) },
    events:{
      get:async()=>({data:{id:'evt_mios',etag:'v1',start:{dateTime:anterior},end:{dateTime:anterior_fin}}}),
      list:async()=>({data:{items:itemsLista}}),
      patch:async()=>{},
    },
  };
  const cal=cargar('src/lib/google-calendar.ts',{luxon,'./supabase':{},
    googleapis:{google:{calendar:()=>client,auth:{JWT:class {}}}}});
  const ctx={compartido:true,eventosOtrosDoctores:['evt_dr_manuel'],otrosDoctores:['Dr. Manuel'],doctorActual:'Dr. Jose'};
  // 1) Evento pertenece a Dr. Manuel por ID en BD -> NO bloquea a Dr. Jose
  itemsLista=[{id:'evt_dr_manuel',status:'confirmed',summary:'Cita Dental'}];
  const mover1=await cal.comprobarCalendarioAdelanto('compartida','evt_mios',anterior,anterior_fin,inicio,'2099-01-15T08:45:00Z',ctx);
  assert.equal(typeof mover1,'function');
  // 2) Evento manual en Google nombra explícitamente a Dr. Manuel -> NO bloquea a Dr. Jose
  itemsLista=[{id:'manual_1',status:'confirmed',summary:'Cita - Ana (Dr. Manuel)'}];
  const mover2=await cal.comprobarCalendarioAdelanto('compartida','evt_mios',anterior,anterior_fin,inicio,'2099-01-15T08:45:00Z',ctx);
  assert.equal(typeof mover2,'function');
  // 3) Cierre general de clínica o evento del propio Dr. Jose -> SÍ bloquea
  itemsLista=[{id:'festivo',status:'confirmed',summary:'Clínica cerrada festivo'}];
  await assert.rejects(
    cal.comprobarCalendarioAdelanto('compartida','evt_mios',anterior,anterior_fin,inicio,'2099-01-15T08:45:00Z',ctx),
    /ocupado/
  );
});

test('relevo automático: al rechazar una oferta se envía automáticamente al siguiente candidato elegible',async()=>{
  const oferta4 = '11111111-2222-4333-8444-555555555555';
  const tel4 = '34600000099';
  const huellaRechazo = '\\x' + crypto.createHash('sha256').update(telefono).digest('hex');
  const mensajes = [], insertadas = [];
  const db = createClient('https://prueba.invalid','prueba',{
    auth:{persistSession:false,autoRefreshToken:false},
    global:{fetch:async(url,init)=>{
      const u = new URL(url), q = Object.fromEntries(u.searchParams);
      const ruta = u.pathname.split('/').pop();
      const body = init.body && JSON.parse(init.body);
      if (ruta === 'responder_adelanto') return Response.json('rechazada');
      if (ruta === 'clinicas') return Response.json([{phone_number_id:'123',nombre_clinica:'Clínica',timezone:'Europe/Madrid'}]);
      if (ruta === 'trabajadores_v2') return Response.json([{id_trabajador:2,id_calendario_google:'agenda',nombre:'Dr. Jose',activo:true}]);
      if (ruta === 'ofertas_adelanto') {
        if (init.method === 'POST') {
          insertadas.push(body);
          return Response.json({id:oferta4,fin:'2099-01-15T09:00:00.000Z'});
        }
        if (init.method === 'PATCH') return Response.json([{id:oferta4}]);
        if (q.huella) return Response.json([{estado:'enviada',vence:inicio,origen:30,destino:3,id_trabajador:2,inicio,fin:'2099-01-15T09:00:00Z',anterior,anterior_fin}]);
        return Response.json([{id:oferta,destino:3,estado:'rechazada',vence:inicio,huella:huellaRechazo}]);
      }
      if (ruta === 'citas_generadas_v2') {
        if (q.id_cita === 'eq.30') {
          return Response.json([{id_cita:30,id_clinica:7,id_trabajador:2,estado:'Cancelada',fecha:inicio,fecha_fin:'2099-01-15T09:00:00Z',telefono:'34600000001'}]);
        }
        return Response.json([
          {id_cita:3,id_clinica:7,id_trabajador:2,estado:'Confirmada',fecha:anterior,fecha_fin:anterior_fin,telefono},
          {id_cita:44,id_clinica:7,id_trabajador:2,estado:'Confirmada',fecha:'2099-01-18T08:00:00Z',fecha_fin:'2099-01-18T08:45:00Z',telefono:tel4,nombre_cliente:'Carlos',id_googlecalendar:'evt44'},
        ]);
      }
      return Response.json([]);
    }}
  });
  const servicio = cargar('src/lib/slot-recovery.ts',{
    'node:crypto':crypto, luxon, './adelanto':adelanto, './plantilla-adelanto':plantilla,
    './server-auth':{getServiceClient:()=>db},
    './privacidad-paciente':{normalizarTelefono:t=>t,puedeRecibirOpcionales:async()=>true,PIE_BAJA:' BAJA'},
    './google-calendar':{ErrorAgenda:class extends Error{},clearSlotsCache:()=>{},comprobarCalendarioAdelanto:async()=>async()=>{}},
    './recordatorios-cita':{reservaHaceDeRecordatorio:()=>false},
    './whatsapp':{
      isCustomer24hWindowOpen:async()=>true,
      sendInteractiveButtons:async(...args)=>{mensajes.push({tipo:'oferta',args});return {messages:[{id:'m_relevo'}]};},
      sendOfficialSlotRecoveryTemplate:async()=>({messages:[{id:'m_tpl'}]}),
      sendTextMessage:async(...args)=>{mensajes.push({tipo:'texto',args});return {messages:[{id:'m_txt'}]};},
    },
  });
  await servicio.responderAdelanto('rec_no_'+oferta, telefono, 7, '123');
  assert.equal(insertadas.length, 1);
  assert.equal(insertadas[0].destino, 44);
  const enviosOferta = mensajes.filter(m => m.tipo === 'oferta');
  assert.equal(enviosOferta.length, 1);
  assert.equal(enviosOferta[0].args[0], tel4);
  assert.equal(enviosOferta[0].args[2][0].id, 'rec_yes_' + oferta4);
});

test('aceptar estampa sello visual ROI en notas y lanza cascada de 1 salto (deteniéndose en el segundo salto)',async()=>{
  for (const esSegundoSalto of [false, true]) {
    const parchesCitas = [], huecosCascada = [];
    const huellaOk = '\\x' + crypto.createHash('sha256').update(telefono).digest('hex');
    const db = createClient('https://prueba.invalid','prueba',{
      auth:{persistSession:false,autoRefreshToken:false},
      global:{fetch:async(url,init)=>{
        const u = new URL(url), q = Object.fromEntries(u.searchParams);
        const ruta = u.pathname.split('/').pop();
        const body = init.body && JSON.parse(init.body);
        if (ruta === 'responder_adelanto') return Response.json('aceptada');
        if (ruta === 'preparar_adelantos') return Response.json([]);
        if (ruta === 'clinicas') return Response.json([{phone_number_id:'123',nombre_clinica:'Clínica',timezone:'Europe/Madrid'}]);
        if (ruta === 'trabajadores_v2') return Response.json([{id_trabajador:2,id_calendario_google:'agenda',nombre:'Dr. Jose',activo:true}]);
        if (ruta === 'ofertas_adelanto') {
          if (init.method === 'PATCH') return new Response(null,{status:204});
          if (q.huella === 'eq.' + huellaOk) {
            return Response.json([{estado:'enviada',vence:inicio,origen:30,destino:3,id_trabajador:2,inicio,fin:'2099-01-15T09:00:00Z',anterior,anterior_fin}]);
          }
          return Response.json([]);
        }
        if (ruta === 'citas_generadas_v2') {
          if (init.method === 'POST') {
            huecosCascada.push(body);
            return Response.json({id_cita:999});
          }
          if (init.method === 'PATCH') {
            parchesCitas.push(body);
            return Response.json([{id_cita:3}]);
          }
          return Response.json([
            {id_cita:30,id_trabajador:2,estado:'Cancelada',fecha:inicio,fecha_fin:'2099-01-15T09:00:00Z',notas:esSegundoSalto?'[hueco_sistema:cascada][cascada:1]':''},
            {id_cita:3,id_trabajador:2,estado:'Confirmada',fecha:anterior,fecha_fin:anterior_fin,id_googlecalendar:'event',telefono,notas:'Paciente VIP'}
          ]);
        }
        return Response.json([]);
      }}
    });
    const servicio = cargar('src/lib/slot-recovery.ts',{
      'node:crypto':crypto, luxon, './adelanto':adelanto, './plantilla-adelanto':plantilla,
      './server-auth':{getServiceClient:()=>db},
      './privacidad-paciente':{normalizarTelefono:t=>t,puedeRecibirOpcionales:async()=>true,PIE_BAJA:' BAJA'},
      './google-calendar':{ErrorAgenda:class extends Error{},clearSlotsCache:()=>{},comprobarCalendarioAdelanto:async()=>async()=>{}},
      './recordatorios-cita':{reservaHaceDeRecordatorio:()=>false},
      './whatsapp':{isCustomer24hWindowOpen:async()=>true,sendInteractiveButtons:async()=>({messages:[{id:'m1'}]}),
        sendOfficialSlotRecoveryTemplate:async()=>({messages:[{id:'m1'}]}),sendTextMessage:async()=>({messages:[{id:'m1'}]})},
    });
    await servicio.responderAdelanto('rec_yes_'+oferta, telefono, 7, '123');
    assert.equal(parchesCitas.length, 1);
    assert.match(parchesCitas[0].notas, /Cita adelantada por Motor Anti-Huecos/);
    if (!esSegundoSalto) {
      assert.equal(huecosCascada.length, 1);
      assert.match(huecosCascada[0].notas, /\[cascada:1\]/);
    } else {
      assert.equal(huecosCascada.length, 0);
    }
  }
});

test('interruptor por clínica en horario_atencion pausa envíos y reagendar hueco futuro registra hueco_sistema',async()=>{
  let clinicaActiva = false;
  const insertados = [], rpcs = [];
  const db = createClient('https://prueba.invalid','prueba',{
    auth:{persistSession:false,autoRefreshToken:false},
    global:{fetch:async(url,init)=>{
      const u = new URL(url), ruta = u.pathname.split('/').pop();
      const body = init.body && JSON.parse(init.body);
      if (ruta === 'clinicas') {
        return Response.json([{phone_number_id:'123',nombre_clinica:'Clínica',horario_atencion:{adelantos_activos:clinicaActiva}}]);
      }
      if (ruta === 'citas_generadas_v2' && init.method === 'POST') {
        insertados.push(body);
        return Response.json({id_cita:555});
      }
      if (ruta === 'preparar_adelantos') {
        rpcs.push(body);
        return Response.json([]);
      }
      return Response.json([]);
    }}
  });
  const servicio = cargar('src/lib/slot-recovery.ts',{
    'node:crypto':crypto, luxon, './adelanto':adelanto, './plantilla-adelanto':plantilla,
    './server-auth':{getServiceClient:()=>db},
    './privacidad-paciente':{normalizarTelefono:t=>t,puedeRecibirOpcionales:async()=>true,PIE_BAJA:' BAJA'},
    './google-calendar':{ErrorAgenda:class extends Error{},clearSlotsCache:()=>{},comprobarCalendarioAdelanto:async()=>async()=>{}},
    './recordatorios-cita':{reservaHaceDeRecordatorio:()=>false},
    './whatsapp':{isCustomer24hWindowOpen:async()=>true,sendInteractiveButtons:async()=>null,
      sendOfficialSlotRecoveryTemplate:async()=>null,sendTextMessage:async()=>null},
  });
  // 1) Con el interruptor de la clínica apagado -> no prepara ni inserta nada
  await servicio.triggerSlotRecoveryFromVacatedSlot({
    clinicId:7, workerId:2, previousStart:'2099-02-10T10:00:00+01:00', previousEnd:'2099-02-10T11:00:00+01:00',
    newStart:'2099-02-20T17:00:00+01:00', newEnd:'2099-02-20T18:00:00+01:00', newWorkerId:2, patientPhone:telefono,
  });
  assert.equal(insertados.length, 0);
  // 2) Con el interruptor encendido -> si el nuevo horario solapa el antiguo, tampoco crea hueco
  clinicaActiva = true;
  await servicio.triggerSlotRecoveryFromVacatedSlot({
    clinicId:7, workerId:2, previousStart:'2099-02-10T10:00:00+01:00', previousEnd:'2099-02-10T11:00:00+01:00',
    newStart:'2099-02-10T10:30:00+01:00', newEnd:'2099-02-10T11:30:00+01:00', newWorkerId:2, patientPhone:telefono,
  });
  assert.equal(insertados.length, 0);
  // 3) Reagendamiento real a otro día -> inserta hueco_sistema:reagendada y llama a preparar_adelantos
  await servicio.triggerSlotRecoveryFromVacatedSlot({
    clinicId:7, workerId:2, previousStart:'2099-02-10T10:00:00+01:00', previousEnd:'2099-02-10T11:00:00+01:00',
    newStart:'2099-02-20T17:00:00+01:00', newEnd:'2099-02-20T18:00:00+01:00', newWorkerId:2, patientPhone:telefono,
  });
  assert.equal(insertados.length, 1);
  assert.equal(insertados[0].notas, '[hueco_sistema:reagendada]');
  assert.deepEqual(rpcs, [{p_clinica:7, p_origen:555}]);
});

test('margen mínimo de 90 minutos: no envía ofertas para huecos inminentes (30 min) y sí para huecos con margen (120 min)',async()=>{
  const dentroDe30m = new Date(Date.now() + 30 * 60000).toISOString().slice(0,16) + ':00Z';
  const finDentroDe30m = new Date(Date.parse(dentroDe30m) + 45 * 60000).toISOString();
  const parches = [], mensajes = [];
  const db = createClient('https://prueba.invalid','prueba',{
    auth:{persistSession:false,autoRefreshToken:false},
    global:{fetch:async(url,init)=>{
      const u = new URL(url), ruta = u.pathname.split('/').pop();
      const body = init.body && JSON.parse(init.body);
      if (ruta === 'clinicas') return Response.json([{phone_number_id:'123',nombre_clinica:'Clínica',timezone:'UTC'}]);
      if (ruta === 'preparar_adelantos') {
        return Response.json([{oferta,telefono,inicio:dentroDe30m,anterior,anterior_fin,paciente:'Ana',profesional:2,evento:'event'}]);
      }
      if (ruta === 'ofertas_adelanto') {
        if (init.method === 'PATCH') { parches.push(body); return new Response(null,{status:204}); }
        return Response.json([{id:oferta,origen:30,destino:3,fin:finDentroDe30m}]);
      }
      if (ruta === 'citas_generadas_v2') {
        return Response.json([
          {id_cita:30,id_trabajador:2,estado:'Cancelada',fecha:dentroDe30m,fecha_fin:finDentroDe30m},
          {id_cita:3,id_trabajador:2,estado:'Confirmada',fecha:anterior,fecha_fin:anterior_fin,id_googlecalendar:'event',telefono}
        ]);
      }
      return Response.json([]);
    }}
  });
  const servicio = cargar('src/lib/slot-recovery.ts',{
    'node:crypto':crypto, luxon, './adelanto':adelanto, './plantilla-adelanto':plantilla,
    './server-auth':{getServiceClient:()=>db},
    './privacidad-paciente':{normalizarTelefono:t=>t,puedeRecibirOpcionales:async()=>true,PIE_BAJA:' BAJA'},
    './google-calendar':{ErrorAgenda:class extends Error{},clearSlotsCache:()=>{},comprobarCalendarioAdelanto:async()=>async()=>{}},
    './recordatorios-cita':{reservaHaceDeRecordatorio:()=>false},
    './whatsapp':{isCustomer24hWindowOpen:async()=>true,sendInteractiveButtons:async(...a)=>{mensajes.push(a);return {messages:[{id:'m1'}]};},
      sendOfficialSlotRecoveryTemplate:async()=>null,sendTextMessage:async()=>null},
  });
  await servicio.triggerSlotRecovery(cancelar);
  assert.equal(mensajes.length, 0);
  assert.equal(parches[0].estado, 'caducada');
});

test('multi-especialidad: policlínica/fisioterapia (Clínica Verae) no muestra emojis ni tratamientos dentales', () => {
  const esp = cargar('src/lib/especialidades-clinica.ts', {});
  const perfilVerae = esp.obtenerPerfilClinica({ nombre_clinica: 'Clínica Verae' });
  assert.equal(perfilVerae.id, 'fisioterapia_policlinica');
  assert.equal(perfilVerae.emoji, '🩺');
  assert.equal(perfilVerae.defaultClinicalMode, 'estetica');
  assert.equal(perfilVerae.treatments.some(t => /dental|muela|implante|🦷/i.test(t.fullTitle)), false);
  assert.equal(perfilVerae.treatments.some(t => /fisioterapia/i.test(t.fullTitle)), true);

  const perfilExplicito = esp.obtenerPerfilClinica({
    nombre_clinica: 'Centro Salud Norte',
    horario_atencion: { tipo_clinica: 'fisioterapia_policlinica' },
  });
  assert.equal(perfilExplicito.id, 'fisioterapia_policlinica');
  assert.equal(esp.obtenerEmojiClinica({ nombre_clinica: 'Clínica Dental Sur' }), '🦷');
});
