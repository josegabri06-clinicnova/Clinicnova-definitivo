// Adaptador de prueba local de la ruta Next. Sin credenciales ni conexiones externas.
const { readFileSync } = require('node:fs')
const ts = require('typescript')
const test = require('node:test')
const assert = require('node:assert/strict')
const transpile = (path, imports) => {
  const result = ts.transpileModule(readFileSync(path,'utf8'), {
    compilerOptions:{ target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS }
  })
  const exports = {}
  new Function('exports','require',result.outputText)(exports,name=>{
    if (!Object.hasOwn(imports,name)) throw Error('Dependencia sin simular: '+name)
    return imports[name]
  })
  return exports
}
function simulate({blocked=false,error=null,avisos=false}={}) {
  const rows=[], entregas=[]
  const api=transpile('src/app/api/leads/route.ts',{
    'next/server': { NextResponse: Response,after:fn=>fn() },
    '@/lib/avisos-demo':{canalesDemo:()=>({email:avisos,whatsapp:false}),avisarDemo:()=>entregas.push(rows.length)},
    '@/lib/origen-demo':transpile('src/lib/origen-demo.ts',{}),
    '@/lib/legal-info':{LEGAL:{email:'demo@example.invalid',version:'prueba'}},
    '@/lib/rate-limit':{limitarPorIp:async()=>blocked?Response.json({},{status:429}):null},
    '@/lib/server-auth':{getServiceClient:()=>({from:name=>{
      assert.equal(name,'leads_web')
      return { insert: async row=>{if (!error)rows.push(row);return {error}} }
    }})}
  })
  const body={name:'Clínica de ejemplo',email:'  DEMO@example.invalid ',phone:'000000000',privacy:true,page:'/clinicas-dentales',source:'socio',campaign:'taller'}
  return {rows,entregas,post:changes=>api.POST(new Request('https://example.invalid/api/leads',{method:'POST',body:JSON.stringify({...body,...changes})}))}
}
test('inserta una solicitud normalizada y con versión', async()=>{
  const {rows,post}=simulate()
  assert.equal((await (await post({})).json()).success,true)
  assert.deepEqual(rows,[{nombre:'Clínica de ejemplo',telefono:'000000000',email:'demo@example.invalid',origen:'dental/socio/taller',version_privacidad:'prueba'}])
})
for (const changes of [{privacy:false},{email:'incorrecto'},{phone:'123'},{name:' '}]) {
  test('rechaza '+Object.keys(changes)[0],async()=>{
    const {rows,post}=simulate()
    assert.equal((await post(changes)).status,400)
    assert.equal(rows.length,0)
  })
}
test('campo trampa evita inserción',async()=>{
  const {rows,post}=simulate()
  await post({website:'robot'})
  assert.equal(rows.length,0)
})
test('límite de frecuencia',async()=>{
  const {rows,post}=simulate({blocked:true})
  assert.equal((await post({})).status,429)
  assert.equal(rows.length,0)
})
test('fallo de persistencia no devuelve éxito',async()=>{
  const {post}=simulate({error:{message:'simulado'}})
  const res=await post({})
  assert.equal(res.status,500)
  assert.equal((await res.json()).success,false)
})
test('campaña de huecos guarda la fuente sin cifras económicas',async()=>{
  const {rows,post}=simulate()
  assert.equal((await post({source:'referido',campaign:'huecos',visitas:9,ticket:90})).status,200)
  assert.equal(rows[0].origen,'dental/referido/huecos')
  assert.equal(rows[0].ticket,undefined)
  assert.equal(rows[0].visitas,undefined)
})
test('la guía descarta datos libres del presupuesto y de la procedencia', async()=>{
  const {rows,post}=simulate()
  const res=await post({page:'/blog/software-gestion-clinica-dental-comparativa',source:'dato@example.invalid',campaign:'123456789',margin:99})
  assert.equal(res.status,200)
  assert.equal(rows[0].origen,'comparativa/sin_fuente/general')
  assert.ok(!('margin' in rows[0]))
})
test('solo avisa al guardar, nunca ante spam, datos incompletos o errores',async()=>{
  const e=simulate({avisos:true})
  await e.post({privacy:false});await e.post({website:'spam'})
  assert.deepEqual(e.entregas,[])
  await e.post({})
  assert.deepEqual(e.entregas,[1])
  const fallo=simulate({avisos:true,error:{message:'simulado'}})
  await fallo.post({})
  assert.deepEqual(fallo.entregas,[])
})
