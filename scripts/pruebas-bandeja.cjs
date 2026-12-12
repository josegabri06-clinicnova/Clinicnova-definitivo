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
const avisos={"@/lib/avisos-demo":{canalesDemo:()=>({email:false,whatsapp:false})}};
const core=cargar("src/lib/solicitudes-demo.ts",{luxon:require("luxon")});
function entorno(superadmin=true){
  const llamadas=[];
  let fila;
  const db=createClient("https://prueba.invalid","simulado",{
    auth:{persistSession:false,autoRefreshToken:false},
    global:{fetch:async(url,init)=>{
      const u=new URL(url);
      assert.equal(u.pathname,"/rest/v1/leads_web");
      const q=Object.fromEntries(u.searchParams);
      const body=init.body && JSON.parse(init.body);
      llamadas.push({method:init.method,q,body});
      if(init.method==="HEAD"){
        const coincide=fila && (q.fase==="eq.pendiente" ? fila.fase==="pendiente" :
          q.fase==="in.(seguimiento,reservada,realizada)" && q.proxima_at?.startsWith("lte.") &&
          fila.proxima_at && fila.proxima_at<=q.proxima_at.slice(4));
        return new Response(null,{headers:{"Content-Range":coincide?"0-0/1":"*/0"}});
      }
      if(init.method==="POST"){
        fila={...body,id:1,fase:"pendiente",proxima_at:null,revision:0,creado_at:new Date().toISOString()};
        return new Response(null,{status:201});
      }
      const responde=(data)=>Response.json(data,{headers:{"Content-Range":"0-0/1"}});
      if(!fila || q.id && q.id!=="eq."+fila.id)return responde([]);
      if(init.method==="PATCH"){
        if(q.revision!=="eq."+fila.revision || q.fase==="neq."+fila.fase)return responde([]);
        Object.assign(fila,body);
        return responde({id:1});
      }
      if(q.origen==="like.comparativa/%" && !fila.origen.startsWith("comparativa/"))return responde([]);
      if(q.origen==="like.%/google\\_ads/%" && !fila.origen.includes("/google_ads/"))return responde([]);
      if(q.fase==="not.in.(cerrada,excluida,ganada,perdida)"&&core.finalizada(fila.fase))return responde([]);
      return responde([Object.fromEntries(q.select.split(",").map(k=>[k,fila[k]]))]);
    }}
  });
  class AuthError extends Error{constructor(m,status){super(m);this.status=status}}
  const auth={requireClinicUser:async()=>({isSuperAdmin:superadmin,userId:"responsable-test"}),AuthError,
    authErrorResponse:e=>Response.json({error:e.message},{status:e.status||500}),getServiceClient:()=>db};
  const api=cargar("src/app/api/admin/solicitudes/route.ts",{
    ...avisos,"@/lib/solicitudes-demo":core,"@/lib/server-auth":auth});
  const entrada=cargar("src/app/api/leads/route.ts",{
    ...avisos,"next/server":{NextResponse:Response},"@/lib/server-auth":auth,
    "@/lib/legal-info":{LEGAL:{email:"demo@example.invalid",version:"prueba"}},
    "@/lib/rate-limit":{limitarPorIp:async()=>null},
    "@/lib/origen-demo":cargar("src/lib/origen-demo.ts",{})
  });
  const peticion=(method,datos)=>new Request("https://prueba.invalid",{method,body:JSON.stringify(datos)});
  return {llamadas,vencer:()=>{fila.proxima_at="2025-01-01T10:00:00Z"},
    get:(qs="")=>api.GET(new Request("https://prueba.invalid/?"+qs)),
    patch:body=>api.PATCH(peticion("PATCH",body)),
    web:(changes={})=>entrada.POST(peticion("POST",{name:"Empresa ficticia",email:"a@example.invalid",phone:"000000000",
      page:"/clinicas-dentales",source:"socio",campaign:"taller",privacy:true,...changes}))};
}
const cambio={id:1,revision:0,fase:"reservada",hora:"2037-01-19T10:00"};
test("usuario de clínica sin acceso a la bandeja, datos o cambios",async()=>{
  const e=entorno(false);
  for(const res of [await e.get(),await e.get("id=1"),await e.patch(cambio)])assert.equal(res.status,403);
  assert.equal(e.llamadas.length,0);
});
test("formulario → tarea con origen y sin teléfono ni correo → consulta individual",async()=>{
  const e=entorno();assert.equal((await e.web()).status,200);
  const res=await e.get();assert.equal(res.headers.get("Cache-Control"),"private, no-store");
  const {filas,total}=await res.json();assert.equal(total,1);
  assert.equal(filas[0].fase,"pendiente");assert.equal(filas[0].origen,"dental/socio/taller");
  assert.ok(!("email" in filas[0])&&!("telefono" in filas[0]));
  assert.deepEqual(await (await e.get("id=1")).json(),{email:"a@example.invalid",telefono:"000000000"});
});
test("hora peninsular, sin sobreescribir email ni actualizaciones simultáneas",async()=>{
  const e=entorno();await e.web();
  assert.equal((await e.patch({...cambio,email:"otro@example.invalid"})).status,200);
  const u=e.llamadas.at(-1);
  assert.equal(u.body.proxima_at,"2037-01-19T09:00:00.000Z");assert.equal(u.body.revision,1);
  assert.ok(!("email" in u.body));assert.equal((await e.patch(cambio)).status,409);
});
test("excluir oculta el contacto e impide reabrir la ficha",async()=>{
  const e=entorno();await e.web();
  assert.equal((await e.patch({...cambio,fase:"excluida",hora:""})).status,200);
  assert.equal((await e.get("id=1")).status,404);
  assert.equal((await e.patch({...cambio,revision:1})).status,409);
});
test("rechaza datos sin validar antes de consultar la base",async()=>{
  const e=entorno();
  for(const invalido of [{id:0},{hora:""},{fase:"pagado"},{hora:"2020-01-01T10:00"},{revision:-1}]){
    assert.equal((await e.patch({...cambio,...invalido})).status,400);
  }
  assert.equal((await e.get("pagina=-1")).status,400);
  assert.equal(e.llamadas.length,0);
});
test("rechaza horas ambiguas o inexistentes en Madrid",()=>{
  for(const hora of ["2026-03-29T02:30","2026-10-25T02:30"])assert.equal(core.validarCambio({...cambio,hora},0),null);
  assert.equal(core.validarCambio({...cambio,hora:"2026-07-14T10:00"},0).proxima_at,"2026-07-14T08:00:00.000Z");
});
test("comparativa dental en la bandeja de dirección, con o sin campaña",async()=>{
  const e=entorno();
  const filtro="filtro=comparativa";
  await e.web();
  assert.equal((await (await e.get(filtro)).json()).filas.length,0);
  for(const [source,campaign,tag] of [["google","huecos","google/huecos"],[null,null,"sin_fuente/general"],["socio","taller","socio/taller"]]){
    const res=await e.web({page:"/blog/software-gestion-clinica-dental-comparativa",source,campaign});
    assert.equal(res.status,200);
    const {filas}=await (await e.get(filtro)).json();
    assert.equal(filas[0].origen,"comparativa/"+tag);
    assert.ok(!("email" in filas[0]) && !("telefono" in filas[0]));
  }
  assert.equal((await entorno(false).get(filtro)).status,403);
});
test("resumen privado, sin datos de contacto y con horas vencidas",async()=>{
  assert.equal((await entorno(false).get("resumen=1")).status,403);
  const e=entorno();await e.web();
  const resumen=async()=>(await e.get("resumen=1")).json();
  assert.deepEqual(await resumen(),{pendientes:1,vencidas:0,canales:{email:false,whatsapp:false}});
  await e.patch(cambio);
  assert.equal((await resumen()).vencidas,0);
  e.vencer();
  assert.equal((await resumen()).vencidas,1);
  await e.get("filtro=revisar");
  assert.match(e.llamadas.at(-1).q.proxima_at,/^lte\./);
});
test("la bandeja reconoce Ads sin confundirlo con Google sin etiqueta",async()=>{
  const e=entorno();await e.web({source:"google"});
  assert.equal((await (await e.get("filtro=ads")).json()).filas.length,0);
  await e.web({source:"google_ads",campaign:"huecos"});
  const data=await (await e.get("filtro=ads")).json();
  assert.equal(data.filas[0].origen,"dental/google_ads/huecos");
});
for(const fase of ["ganada","perdida","cerrada"]){
  test("cierra sin exponer contacto ni aceptar hora en "+fase,async()=>{
    const e=entorno();await e.web();
    assert.equal((await e.patch({...cambio,fase})).status,400);
    assert.equal((await e.patch({...cambio,fase,hora:""})).status,200);
    assert.equal((await e.get("id=1")).status,404);
  });
}
