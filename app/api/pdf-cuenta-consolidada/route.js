import {PDFDocument,StandardFonts,rgb} from 'pdf-lib'
const money=n=>'$'+(n/100).toLocaleString('en-US',{minimumFractionDigits:0,maximumFractionDigits:0})
const clean=s=>String(s??'').replace(/[^\x20-\x7E\u00C0-\u00FF]/g,'-')
const fmt=d=>{if(!d)return'';const [y,m,day]=String(d).slice(0,10).split('-');return m+'/'+day+'/'+y}
const cents=n=>Math.round(Number(n||0)*100)
const diaSemana=d=>{const [y,m,day]=String(d).slice(0,10).split('-').map(Number);return ['DOMINGO','LUNES','MARTES','MIERCOLES','JUEVES','VIERNES','SABADO'][new Date(Date.UTC(y,m-1,day)).getUTCDay()]}
const fechaConDia=d=>{if(!d)return '';const [y,m,day]=String(d).slice(0,10).split('-').map(Number);const fecha=new Date(Date.UTC(y,m-1,day));const nombre=['DOMINGO','LUNES','MARTES','MIERCOLES','JUEVES','VIERNES','SABADO'][fecha.getUTCDay()];return nombre+' '+fmt(d)}
export async function POST(req){try{
 const d=await req.json(),groups=d.groups||[],from=String(d.from||'').slice(0,10)
 if(!Array.isArray(groups)||groups.length<2||groups.length>100)throw Error('Selecciona de 2 a 100 trabajadores')
 if(!/^\d{4}-\d{2}-\d{2}$/.test(from))throw Error('Selecciona una fecha inicial válida')
 const pdf=await PDFDocument.create(),normal=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold)
 const W=612,H=792,M=36,black=rgb(.1,.1,.1),gray=rgb(.72,.72,.72),red=rgb(.75,.06,.06),blue=rgb(.06,.24,.58),light=rgb(.94,.94,.94),paleBlue=rgb(.89,.94,1)
 let page=pdf.addPage([W,H]),y=H-105
 const text=(s,x,z,size=11,font=normal,color=black)=>page.drawText(clean(s),{x,y:z,size,font,color})
 const right=(s,x,z,size=11,font=normal,color=black)=>{const t=clean(s);text(t,x-font.widthOfTextAtSize(t,size),z,size,font,color)}
 function header(){page.drawRectangle({x:0,y:H-80,width:W,height:80,color:rgb(.96,.47,.10)});text('SUNLAND TRUSS',M,H-35,20,bold);text('ESTADO DE CUENTA CONSOLIDADO',M,H-59,13,bold);right(fechaConDia(d.generated),W-M,H-35,10,bold)}
 function row(label,value,style='normal',weekday=''){
  if(y<80){page=pdf.addPage([W,H]);header();y=H-105}
  const h=style==='total'?42:34,fill=style==='total'?paleBlue:style==='subtotal'?light:rgb(1,1,1)
  page.drawRectangle({x:M,y:y-h+14,width:W-2*M,height:h,borderColor:gray,borderWidth:1,color:fill})
  page.drawLine({start:{x:W-184,y:y-h+14},end:{x:W-184,y:y+14},thickness:1,color:gray})
  const font=style==='normal'?normal:style==='payment'?bold:bold,size=style==='total'?15:12,color=style==='total'?blue:style==='payment'?red:black
  text(label,M+10,y-(style==='total'?8:5),size,font,color)
  if(weekday){const x=M+10+font.widthOfTextAtSize(clean(label),size)+8;text(weekday,x,y-5,12,bold,red)}
  right(value,W-M-10,y-(style==='total'?8:5),size,font,color)
  y-=h
 }
 header()
 text((d.asOf||d.periodReport?'FECHA DE CORTE: ':'ABONOS DESDE: ')+fmt(from),M,y,12,bold);y-=37
 row('TRABAJADOR / CONCEPTO','VALOR','subtotal')
 if(d.periodReport){
  const base=String(d.base||'').slice(0,10)
  if(!/^\d{4}-\d{2}-\d{2}$/.test(base)||base>from)throw Error('Fechas del período inválidas')
  const opening=Number(d.opening||0),items=d.details||[],payments=d.paymentDetails||[]
  row('SALDO AL '+fmt(base),money(opening),'subtotal')
  for(const item of items){row('LIQUIDACION #'+item.id+' - '+clean(item.name),money(Number(item.amount||0)));const concept=String(item.concept||'').trim();if(concept){const words=clean('CONCEPTO: '+concept).split(' ');let line='';for(const word of words){const next=line?line+' '+word:word;if(normal.widthOfTextAtSize(next,10)>W-2*M-30&&line){if(y<75){page=pdf.addPage([W,H]);header();y=H-105}text(line,M+12,y,10,normal);y-=15;line=word}else line=next}if(line){if(y<75){page=pdf.addPage([W,H]);header();y=H-105}text(line,M+12,y,10,normal);y-=20}}}
  row('SUBTOTAL ANTES DE ABONOS',money(opening+items.reduce((s,x)=>s+Number(x.amount||0),0)),'subtotal')
  if(payments.length)row('ABONOS DEL PERIODO','','subtotal')
  for(const p of payments){row('ABONO '+fmt(p.day),'-'+money(Number(p.amount||0)),'payment',diaSemana(p.day));if(p.note){const words=clean(p.note).split(' ');let line='';for(const word of words){const next=line?line+' '+word:word;if(bold.widthOfTextAtSize(next,11)>W-2*M-24&&line){if(y<70){page=pdf.addPage([W,H]);header();y=H-105}text(line,M+12,y,11,bold);y-=17;line=word}else line=next}if(line){if(y<70){page=pdf.addPage([W,H]);header();y=H-105}text(line,M+12,y,11,bold);y-=21}}}
  row('SALDO TOTAL AL '+fmt(from),money(Number(d.total||0)),'total')
  return new Response(await pdf.save(),{headers:{'content-type':'application/pdf','content-disposition':'inline; filename="estado-cuenta-consolidado.pdf"'}})
 }
 if(d.asOf){
  const total=groups.reduce((sum,g)=>sum+cents(g.pending),0)
  row('SALDO AL '+fmt(from),money(total),'subtotal')
  return new Response(await pdf.save(),{headers:{'content-type':'application/pdf','content-disposition':'inline; filename="estado-cuenta-consolidado.pdf"'}})
 }

 const selectedGroups=groups
 const paymentMap=new Map()
 for(const p of d.generalPayments||[]){
  const day=String(p.fecha||'').slice(0,10)
  if(day<from)continue
  const raw=String(p.concepto||'')
  if(!raw.startsWith('Abono consolidado'))continue
  const tagStart=raw.indexOf('[CONSOLIDADO:')
  const tagEnd=tagStart>=0?raw.indexOf(']',tagStart):-1
  const reference=tagStart>=0&&tagEnd>tagStart?raw.slice(tagStart+13,tagEnd):null
  const note=(tagStart>=0?raw.slice(0,tagStart):raw).replace('Abono consolidado','').replace('·','').trim()
  const key=reference?'ref:'+reference:'legacy:'+day+'|'+note
  const existing=paymentMap.get(key)||{day,note,amount:0}
  existing.amount+=cents(p.valor)
  paymentMap.set(key,existing)
 }
 const paymentDetails=[...paymentMap.values()].sort((a,b)=>a.day.localeCompare(b.day))
 const paidTotal=paymentDetails.reduce((sum,p)=>sum+p.amount,0)
 const currentTotal=selectedGroups.reduce((sum,g)=>sum+cents(g.pending),0)
 const cutoff=from
 const details=selectedGroups.flatMap(g=>(g.rows||[]).filter(r=>cents(r.pendiente)>0&&String(r.fecha_desde||'').slice(0,10)>=cutoff).map(r=>({worker:g.worker,id:r.liquidacion_id,amount:cents(r.valor_original)})))
 const original=details.reduce((sum,r)=>sum+r.amount,0)
 const postCutoffPayments=paymentDetails.filter(p=>p.day>cutoff)
 const effectivePaid=postCutoffPayments.reduce((sum,p)=>sum+p.amount,0)
 const opening=currentTotal-original+effectivePaid
 row('SALDO AL '+fmt(cutoff),money(opening),'subtotal')
 for(const item of details){row('LIQUIDACION #'+item.id+' - '+clean(item.worker),money(item.amount));const concept=String(d.concepts?.[String(item.id)]||'').trim();if(concept){const words=clean('CONCEPTO: '+concept).split(' ');let line='';for(const word of words){const next=line?line+' '+word:word;if(normal.widthOfTextAtSize(next,10)>W-2*M-30&&line){if(y<75){page=pdf.addPage([W,H]);header();y=H-105}text(line,M+12,y,10,normal);y-=15;line=word}else line=next}if(line){if(y<75){page=pdf.addPage([W,H]);header();y=H-105}text(line,M+12,y,10,normal);y-=20}}}
 row('SUBTOTAL NUEVO SALDO',money(opening+original),'subtotal')

 row('ABONOS POSTERIORES AL '+fmt(cutoff),'','subtotal')
 if(!postCutoffPayments.length)row('SIN ABONOS GENERALES EN EL PERIODO',money(0))
 for(const p of postCutoffPayments){
  row('ABONO GENERAL '+fmt(p.day),'-'+money(p.amount),'payment',diaSemana(p.day))
  if(p.note){
   const words=clean(p.note).split(' '),lines=[];let line=''
   for(const word of words){const next=line?line+' '+word:word;if(bold.widthOfTextAtSize(next,12)>W-2*M-24&&line){lines.push(line);line=word}else line=next}
   if(line)lines.push(line)
   for(const noteLine of lines){if(y<65){page=pdf.addPage([W,H]);header();y=H-105}text(noteLine,M+12,y-1,12,bold,rgb(.35,.35,.35));y-=19}
   y-=7
  }
 }
 row('SALDO TOTAL PENDIENTE',money(currentTotal),'total')
 const bytes=await pdf.save()
 return new Response(bytes,{headers:{'content-type':'application/pdf','content-disposition':'inline; filename="estado-cuenta-consolidado.pdf"'}})
 }catch(e){return Response.json({error:e.message},{status:500})}}
