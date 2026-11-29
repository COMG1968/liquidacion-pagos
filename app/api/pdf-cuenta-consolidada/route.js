import {PDFDocument,StandardFonts,rgb} from 'pdf-lib'
const money=n=>'$'+Number(n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
const clean=s=>String(s??'').replace(/[^\x20-\x7E\u00C0-\u00FF]/g,'-')
const fmt=d=>{if(!d)return'';const [y,m,day]=String(d).slice(0,10).split('-');return m+'/'+day+'/'+y}
export async function POST(req){try{
 const d=await req.json(),groups=d.groups||[]
 if(!Array.isArray(groups)||groups.length<2||groups.length>100)throw Error('Selecciona de 2 a 100 trabajadores')
 const pdf=await PDFDocument.create(),normal=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold)
 const W=612,H=792,M=36,black=rgb(.08,.08,.08),gray=rgb(.92,.92,.92),red=rgb(.65,.08,.08)
 let page,y
 const text=(s,x,z,size=10,font=normal,color=black)=>page.drawText(clean(s),{x,y:z,size,font,color})
 const right=(s,x,z,size=10,font=normal,color=black)=>{const t=clean(s);text(t,x-font.widthOfTextAtSize(t,size),z,size,font,color)}
 function start(title,worker=''){page=pdf.addPage([W,H]);page.drawRectangle({x:0,y:H-83,width:W,height:83,color:gray});text('SUNLANDTRUSS',M,H-34,19,bold);text(title,M,H-58,13,bold);right(fmt(d.generated),W-M,H-32,9);y=H-110;if(worker){text(clean(worker).slice(0,70),M,y,13,bold);y-=30}}
 function ensure(h=45){if(y<h+55)start('ESTADO DE CUENTA CONSOLIDADO (CONT.)')}
 function line(label,value,b=false){ensure();const h=25;page.drawRectangle({x:M,y:y-7,width:W-2*M,height:h,borderColor:rgb(.58,.58,.58),borderWidth:.8,color:b?rgb(.92,.92,.92):rgb(1,1,1)});page.drawLine({start:{x:W-190,y:y-7},end:{x:W-190,y:y-7+h},thickness:.8,color:rgb(.58,.58,.58)});text(label,M+7,y+1,9,b?bold:normal);right(value,W-M-8,y+1,10,b?bold:normal);y-=h}
 start('ESTADO DE CUENTA CONSOLIDADO')
 for(const g of groups){if(y<180)start('ESTADO DE CUENTA CONSOLIDADO');y-=10;text('TRABAJADOR: '+clean(g.worker).slice(0,55),M,y,12,bold);y-=24;line('CONCEPTO','VALOR',true);line('Total liquidado',money(g.original));line('Abonos individuales ya aplicados',money(g.paid));line('SALDO PENDIENTE',money(g.pending),true);y-=12
 const rows=(g.rows||[]).filter(r=>Number(r.pendiente)>0)
 if(!rows.length){text('Sin liquidaciones pendientes',M+8,y,9);y-=22}
 for(const r of rows){ensure(75);line('#'+r.liquidacion_id+' | '+fmt(r.fecha_desde)+' - '+fmt(r.fecha_hasta),money(r.pendiente));const ps=r.payments||[];for(const p of ps){ensure(45);line(('Abono '+fmt(p.fecha)+' '+(p.metodos_pago?.nombre||'')).slice(0,60),'-'+money(p.valor))}y-=5}y-=12;ensure(70);page.drawLine({start:{x:M,y:y+8},end:{x:W-M,y:y+8},thickness:.6,color:gray})}
 if(y<130)start('RESUMEN CONSOLIDADO');else y-=12
 text('RESUMEN CONSOLIDADO',M,y,15,bold);y-=30;line('TRABAJADOR','SALDO',true)
 let total=0;for(const g of groups){const pending=Math.round(Number(g.pending||0)*100)/100;total+=pending;line(clean(g.worker).slice(0,65),money(pending))}
 y-=8;line('SUBTOTAL',money(total),true);line('ABONOS GENERALES (YA APLICADOS A CADA CUENTA)','INCLUIDOS');line('TOTAL PENDIENTE',money(total),true)
 y-=10;ensure(70);text('Los abonos generales registrados ya estan incluidos en los saldos individuales.',M,y,8)
 const bytes=await pdf.save();return new Response(bytes,{headers:{'content-type':'application/pdf','content-disposition':'inline; filename="estado-cuenta-consolidado.pdf"'}})
 }catch(e){return Response.json({error:e.message},{status:500})}}
