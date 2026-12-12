import test from 'node:test'
import assert from 'node:assert/strict'
import {avisarDemo,canalesDemo} from '../src/lib/avisos-demo.ts'

const env={VERCEL_ENV:'production',DEMO_EMAIL_ENABLED:'true',DEMO_RESEND_KEY:'simulada',
  DEMO_EMAIL_FROM:'avisos@example.invalid',DEMO_EMAIL_TO:'direccion@example.invalid',
  DEMO_WA_ENABLED:'true',DEMO_WA_TOKEN:'simulado',DEMO_WA_PHONE_ID:'123456789',DEMO_WA_TO:'34999999999'}
test('avisos inactivos por defecto y fuera de producción',async()=>{
  for (const config of [{},{...env,VERCEL_ENV:'preview'},{...env,DEMO_EMAIL_ENABLED:'false',DEMO_WA_ENABLED:'false'}]) {
    assert.deepEqual(canalesDemo(config),{email:false,whatsapp:false})
    let intentos=0
    await avisarDemo(config,async()=>{intentos++;return new Response()})
    assert.equal(intentos,0)
  }
})
test('un fallo del proveedor no interrumpe el otro canal ni usa contactos del formulario',async()=>{
  const destinos=[]
  await avisarDemo(env,async(url,init)=>{
    destinos.push(JSON.parse(init.body))
    if(url.includes('resend'))throw Error('simulado')
    return new Response()
  })
  assert.deepEqual(destinos[0].to,[env.DEMO_EMAIL_TO])
  assert.equal(destinos[1].to,env.DEMO_WA_TO)
  assert.equal(destinos[1].template.name,'clinicnova_aviso_demo')
  assert.equal(canalesDemo({...env,DEMO_EMAIL_TO:'a@example.org,b@example.org'}).email,false)
  assert.equal(canalesDemo({...env,DEMO_WA_TO:'+invalid'}).whatsapp,false)
})
