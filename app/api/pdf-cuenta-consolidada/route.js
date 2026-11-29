import {PDFDocument,StandardFonts,rgb} from 'pdf-lib'
const money=n=>'$'+(n/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
const clean=s=>String(s??'').replace(/[^\x20-\x7E\u00C0-\u00FF]/g,'-')
const fmt=d=>{if(!d)return'';const [y,m,day]=String(d).slice(0,10).split('-');return m+'/'+day+'/'+y}
const cents=n=>Math.round(Number(n||0)*100)
export async function POST(req){try{
 const d=await req.json(),groups=d.groups||[],from=String(d.from||'').slice(0,10)
 if(!Array.isArray(groups)||groups.length<2||groups.length>100)throw Error('Selecciona de 2 a 100 trabajadores')
 if(!/^\d{4}-\d{2}-\d{2}$/.test(from))throw Error('Selecciona una fecha inicial válida')
 const pdf=await PDFDocument.create(),normal=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold)
 const W=612,H=792,M=36,black=rgb(.1,.1,.1),gray=rgb(.72,.72,.72),red=rgb(.75,.06,.06),light=rgb(.94,.94,.94),paleRed=rgb(1,.91,.91)
 let page=pdf.addPage([W,H]),y=H-105
 const text=(s,x,z,size=11,font=normal,color=black)=>page.drawText(clean(s),{x,y:z,size,font,color})
 const right=(s,x,z,size=11,font=normal,color=black)=>{const t=clean(s);text(t,x-font.widthOfTextAtSize(t,size),z,size,font,color)}
 function header(){page.drawRectangle({x:0,y:H-80,width:W,height:80,color:rgb(.96,.47,.10)});text('SUNLAND TRUSS',M,H-35,20,bold);text('ESTADO DE CUENTA CONSOLIDADO',M,H-59,13,bold);right(fmt(d.generated),W-M,H-35,10,bold)}
 function row(label,value,style='normal'){
  if(y<80){page=pdf.addPage([W,H]);header();y=H-105}
  const h=style==='total'?42:34,fill=style==='total'?paleRed:style==='subtotal'?light:rgb(1,1,1)
  page.drawRectangle({x:M,y:y-h+14,width:W-2*M,height:h,borderColor:gray,borderWidth:1,color:fill})
  page.drawLine({start:{x:W-184,y:y-h+14},end:{x:W-184,y:y+14},thickness:1,color:gray})
  const font=style==='normal'?normal:bold,size=style==='total'?15:12,color=style==='total'?red:black
  text(label,M+10,y-(style==='total'?8:5),size,font,color)
  right(value,W-M-10,y-(style==='total'?8:5),size,font,color)
  y-=h
 }
 header()
 text('ABONOS DESDE: '+fmt(from),M,y,12,bold);y-=37
 row('TRABAJADOR / CONCEPTO','VALOR','subtotal')
 let subtotal=0,abonos=0,currentTotal=0
 const paymentDetails=[]
 for(const g of groups){
  const current=cents(g.pending)
  let paid=0
  for(const r of g.rows||[])for(const p of r.payments||[]){const day=String(p.fecha||'').slice(0,10);if(day>=from){const amount=cents(p.valor);paid+=amount;paymentDetails.push({day,worker:clean(g.worker),amount,concept:clean(p.concepto||'')})}}
  const before=current+paid
  subtotal+=before;abonos+=paid;currentTotal+=current
  row(('SALDO DE '+clean(g.worker)).slice(0,44),money(before))
 }
 row('SUBTOTAL DE SALDOS',money(subtotal),'subtotal')
 row('DETALLE DE ABONOS DESDE '+fmt(from),'','subtotal')
 paymentDetails.sort((a,b)=>a.day.localeCompare(b.day)||a.worker.localeCompare(b.worker))
 if(!paymentDetails.length)row('SIN ABONOS EN EL PERIODO',money(0))
 for(const p of paymentDetails)row((fmt(p.day)+'  '+p.worker).slice(0,47),'-'+money(p.amount))
 row('TOTAL ABONOS DEL PERIODO','-'+money(abonos),'subtotal')
 row('SALDO TOTAL PENDIENTE',money(currentTotal),'total')
 y-=22
 if(y<60){page=pdf.addPage([W,H]);header();y=H-105}
 text('Cada abono se descuenta una sola vez del subtotal.',M,y,9)
 const bytes=await pdf.save()
 return new Response(bytes,{headers:{'content-type':'application/pdf','content-disposition':'inline; filename="estado-cuenta-consolidado.pdf"'}})
 }catch(e){return Response.json({error:e.message},{status:500})}}
