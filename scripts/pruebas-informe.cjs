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
process.env.SUPABASE_SERVICE_ROLE_KEY = "local-simulada";
const luxon = require("luxon");
const impacto = cargar("src/lib/impacto-agenda.ts",{luxon});
function entorno({direccion=true, fallo=false}={}) {
  const consultas=[];
  const db=createClient("https://prueba.invalid","simulado", {
    auth:{persistSession:false,autoRefreshToken:false},
    global:{fetch:async(url, init)=>{
      const u=new URL(url);
      const q=Object.fromEntries(u.searchParams);
      consultas.push({q,metodo:init.method});
      if (u.pathname.endsWith("/clinicas")) return Response.json({timezone:"Europe/Madrid"});
      const citas = u.pathname.endsWith("/citas_generadas_v2");
      if (fallo && !citas) return Response.json({message:"error simulado"},{status:400});
      const offset=Number(q.offset);
      const filas=citas ? [{id_cita:offset+1,id_trabajador:offset+1,estado:"Cancelada",fecha:"2027-06-02T10:00:00"}] : [];
      return Response.json(filas,{headers:{"Content-Range":citas ? offset+"-"+offset+"/2" : "*/0"}});
    }}
  });
  class AuthError extends Error{constructor(m,status){super(m);this.status=status}}
  const api=cargar("src/app/api/citas/rentabilidad/route.ts",{
    luxon,"@/lib/impacto-agenda":impacto,"@/lib/server-auth":{
      requireClinicUser:async()=>({clinicId:7}), exigirDireccion:()=>{if(!direccion)throw new AuthError("Solo dirección",403)},
      AuthError, authErrorResponse:e=>Response.json({error:e.message},{status:e.status}), getServiceClient:()=>db
    }
  });
  return {consultas,get:(mes="2027-06")=>api.GET({nextUrl:new URL("https://prueba.invalid/?clinicId=9&mes="+mes)})};
}
test("requiere dirección antes de leer",async()=>{
  const e=entorno({direccion:false});
  assert.equal((await e.get()).status,403);
  assert.equal(e.consultas.length,0);
});
test("rechaza mes inválido",async()=>{
  const e=entorno();
  assert.equal((await e.get("2027-13")).status,400);
  assert.equal(e.consultas.length,0);
});
test("página corta, clínica autenticada, solo agregado y sin caché",async()=>{
  const e=entorno(), res=await e.get();
  assert.equal(res.status,200);
  assert.match(res.headers.get("cache-control"),/no-store/);
  assert.deepEqual(await res.json(),{mes:"2027-06",zona:"Europe/Madrid",cancelados:2,recuperados:0,minutos:0,porcentaje:0});
  assert.equal(e.consultas.length,4);
  for(const {q,metodo} of e.consultas){
    assert.equal(q.id_clinica,"eq.7");
    assert.equal(metodo,"GET");
    assert.doesNotMatch(q.select,/\*|telefono|nombre|motivo|notas/);
  }
});
test("una lectura fallida no se confunde con un mes sin recuperaciones",async()=>{
  const e=entorno({fallo:true});
  assert.equal((await e.get()).status,503);
});
