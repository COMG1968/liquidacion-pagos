import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {buildPeriodReport} from '../app/consolidated-period.mjs'

const component = readFileSync(new URL('../app/ConsolidatedAccounts.js', import.meta.url),'utf8')
const route = readFileSync(new URL('../app/api/pdf-cuenta-consolidada/route.js', import.meta.url),'utf8')

const base = '2026-12-19', end = '2026-12-26'
const row = (id,fecha_hasta,valor_original,estado='pendiente',trabajador_id=1) =>
  ({liquidacion_id:id,trabajador_id,fecha_desde:fecha_hasta,fecha_hasta,valor_original,estado})
const pay = (id,liquidacion_id,fecha,valor,pago_cuenta_id=null) => ({id,liquidacion_id,fecha,valor,pago_cuenta_id,concepto:'Pago'})
const cases = [
 {name:'Saldo histórico antes del pago posterior',rows:[row(1,base,500,'pagado')],payments:[pay(1,1,'2026-12-20',500)],cutoff:base,expected:[50000,0,0,50000]},
 {name:'Saldo al cierre después del pago posterior',rows:[row(1,base,500,'pagado')],payments:[pay(1,1,'2026-12-20',500)],expected:[50000,0,50000,0]},
 {name:'Liquidación nueva pagada dentro del período',rows:[row(1,'2026-12-20',500,'pagado')],payments:[pay(1,1,'2026-12-21',500)],expected:[0,50000,50000,0]},
 {name:'Pago exactamente al saldo inicial',rows:[row(1,base,500,'pagado')],payments:[pay(1,1,base,500)],expected:[0,0,0,0]},
 {name:'Pago parcial y pago posterior al corte',rows:[row(1,base,500,'pagado')],payments:[pay(1,1,'2026-12-18',150),pay(2,1,'2026-12-24',50),pay(3,1,'2026-12-27',300)],expected:[35000,0,5000,30000]},
 {name:'Sin pagos',rows:[row(1,base,500)],payments:[],expected:[50000,0,0,50000]},
 {name:'Abono general distribuido, solo asignaciones incluidas',rows:[row(1,base,300,'pagado'),row(2,'2026-12-21',200,'pagado',2)],payments:[pay(1,1,'2026-12-23',300,10),pay(2,2,'2026-12-23',200,11)],general:[{id:10,trabajador_id:1,fecha:'2026-12-23',valor:700,concepto:'Abono consolidado · Nota [CONSOLIDADO:abc]'},{id:11,trabajador_id:2,fecha:'2026-12-23',valor:200,concepto:'Abono consolidado · Nota [CONSOLIDADO:abc]'}],expected:[30000,20000,50000,0],groups:1},
 {name:'Abono de cuenta sin etiqueta consolidado',rows:[row(1,base,500)],payments:[pay(1,1,'2026-12-24',50,9)],general:[{id:9,trabajador_id:1,fecha:'2026-12-24',valor:50,concepto:'Abono global'}],expected:[50000,0,5000,45000]},
 {name:'Anticipo anterior a una liquidación del período',rows:[row(1,'2026-12-20',500)],payments:[pay(1,1,base,100)],expected:[0,40000,0,40000]},
 {name:'Centavos exactos y más de una página de pagos',rows:[row(1,base,5.01,'pagado')],payments:Array.from({length:501},(_,i)=>pay(i+1,1,'2026-12-20',0.01)),expected:[501,0,501,0]},
 {name:'Estado pagado pero sin fecha verificable',rows:[row(1,base,500,'pagado')],payments:[],error:/sin abonos fechados completos/},
 {name:'Cierre anterior a la fecha inicial inválido',rows:[],payments:[],cutoff:'2026-12-18',error:/fecha del saldo inicial/},
]
function mockDB(c) {
 const data = {v_cuenta_corriente_trabajador:c.rows, liquidaciones:c.rows.map(r=>({id:r.liquidacion_id,concepto:'Prueba'})),pagos_liquidacion:c.payments,pagos_cuenta_corriente:c.general||[]}
 return {from(table){let result=[...data[table]];return {
  select(){return this},in(key,values){result=result.filter(r=>values.map(String).includes(String(r[key])));return this},
  lte(key,val){result=result.filter(r=>r[key]<=val);return this},gt(key,val){result=result.filter(r=>r[key]>val);return this},
  order(){return this},range(from,to){return Promise.resolve({data:result.slice(from,to+1),error:null})}
 }}}
}
function pdfStub() {
 const drawn=[], font={widthOfTextAtSize:(s,n)=>s.length*n/2}
 const pdf={embedFont:async()=>font,addPage:()=>({drawText:t=>drawn.push(t),drawRectangle(){},drawLine(){}}),save:async()=>new Uint8Array([37,80,68,70])}
 return {drawn,PDFDocument:{create:async()=>pdf},StandardFonts:{Helvetica:'normal',HelveticaBold:'bold'},rgb:()=>({})}
}
const executePrint = async c => {
 let payload,preview,error,alerted,pdfUrl
 const pdf = pdfStub()
 const POST=new Function('PDFDocument','StandardFonts','rgb',route.replace(/^import .*\n/,'').replace('export async function POST','async function POST')+'\nreturn POST')(pdf.PDFDocument,pdf.StandardFonts,pdf.rgb)
 const fetch=async (url,opts)=>{assert.equal(url,'/api/pdf-cuenta-consolidada');payload=JSON.parse(opts.body);return POST({json:async()=>payload})}
 const snippet=component.slice(component.indexOf('async function print(){'),component.indexOf('\n if(!show||!admin)'))
 const print = new Function('ready','reportFrom','baseDate','setBusy','setError','sb','selected','workers','fetch','today','setPreview','pdfUrlRef','pdfOpenRef','setPdfUrl','window','URL','alert','buildPeriodReport',snippet+'\nreturn print')(
 true,c.cutoff||end,base,()=>{},v=>error=v,mockDB(c),['1','2'],[{id:1,nombre:'Uno'},{id:2,nombre:'Dos'}],fetch,()=>end,v=>preview=v,{current:null},{current:false},v=>pdfUrl=v,{history:{pushState(){}}},{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},v=>alerted=v,buildPeriodReport)
 await print()
 return {payload,preview,error,alerted,pdfUrl,drawn:pdf.drawn}
}
for(const c of cases) test(c.name,async()=>{
 const r=await executePrint(c)
 if(c.error){assert.match(r.error||r.alerted,c.error);assert.equal(r.payload,undefined);return}
 assert.equal(r.error,'')
 const {payload:p,preview:v}=r
 assert.deepEqual([p.opening,p.details.reduce((s,x)=>s+x.amount,0),p.paymentDetails.reduce((s,x)=>s+x.amount,0),p.total],c.expected)
 assert.deepEqual([v.opening,v.subtotal,v.general.reduce((s,x)=>s+x.amount,0),v.current],c.expected)
 if(c.groups)assert.equal(p.paymentDetails.length,c.groups)
 assert.equal(r.pdfUrl,'blob:test')
 const fmt=d=>d.slice(5,7)+'/'+d.slice(8,10)+'/'+d.slice(0,4)
 const money=n=>'$'+(n/100).toLocaleString('en-US',{minimumFractionDigits:0,maximumFractionDigits:0})
 assert.ok(r.drawn.includes('FECHA DE CORTE: '+fmt(c.cutoff||end)))
 const assertRow=(label,value)=>{const i=r.drawn.indexOf(label);assert.ok(i>=0,label);assert.equal(r.drawn[i+1],value)}
 assertRow('SALDO AL '+fmt(base),money(c.expected[0]))
 assertRow('SALDO TOTAL AL '+fmt(c.cutoff||end),money(c.expected[3]))
})
