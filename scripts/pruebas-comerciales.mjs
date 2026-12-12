import test from 'node:test'
import assert from 'node:assert/strict'
import { origenDemo } from '../src/lib/origen-demo.ts'
import { cabeEnHueco, duracionReal } from '../src/lib/adelanto.ts'
const start=Date.parse('2027-01-03T08:00:00Z')
const c={fecha:'2027-01-05T10:00:00+01:00',fecha_fin:'2027-01-05T10:45:00+01:00',id_trabajador:2}
test('conserva 45 minutos',()=>assert.equal(duracionReal(c),45))
test('encaja en 60',()=>assert.ok(cabeEnHueco(c,2,start,60)))
test('no comprime a 30',()=>assert.ok(!cabeEnHueco(c,2,start,30)))
test('mismo profesional',()=>assert.ok(!cabeEnHueco(c,1,start,60)))
test('fin desconocido',()=>assert.ok(!cabeEnHueco({...c,fecha_fin:''},2,start,60)))
test('cita anterior',()=>assert.ok(!cabeEnHueco(c,2,Date.parse(c.fecha)+1,60)))
test('atribución',()=>assert.equal(origenDemo('/clinicas-dentales','socio','taller'),'dental/socio/taller'))
test('descarta texto libre',()=>assert.equal(origenDemo('/','a@example.org',{}),'home/sin_fuente/general'))
