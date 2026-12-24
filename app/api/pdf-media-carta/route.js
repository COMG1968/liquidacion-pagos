import {PDFDocument,StandardFonts,rgb} from 'pdf-lib'

// El diseño de la liquidación sigue horizontal (8.5 x 5.5), pero la HOJA final es media carta vertical (5.5 x 8.5).
const W=8.5*72,H=7.1*72,M=14
const orange=rgb(.96,.45,.08),pale=rgb(1,.91,.76),ink=rgb(.04,.06,.08),gray=rgb(.92,.92,.92),line=rgb(.48,.48,.48),red=rgb(.85,.03,.03),green=rgb(.03,.55,.10),white=rgb(1,1,1)
const clean=s=>String(s||'').replace(/[^\x20-\x7E\u00C0-\u00FF]/g,'-')
const fit=(text,font,size,max)=>{let t=clean(text);while(t.length&&font.widthOfTextAtSize(t,size)>max)t=t.slice(0,-1);return t}
const right=(p,t,xRight,y,size,font,color=ink)=>p.drawText(clean(t),{x:xRight-font.widthOfTextAtSize(clean(t),size),y,size,font,color})
const center=(p,t,x1,x2,y,size,font,color=ink)=>{const s=clean(t),w=font.widthOfTextAtSize(s,size);p.drawText(s,{x:x1+(x2-x1-w)/2,y,size,font,color})}
function parseAdjustment(a){const s=clean(a).trim(),isPayment=/^\s*(?:[+\-−]\s*)?Abono\s*:/i.test(s);if(isPayment){const vm=s.match(/Abono\s*:\s*(\$\s*[\d,.]+)/i),value=vm?.[1]||'',label=s.replace(/^\s*[+\-−]?\s*/,'').replace(/Abono\s*:\s*\$\s*[\d,.]+/i,'Abono').trim();return{sign:'-',label,value,negative:true,payment:true}}const neg=/^\s*(?:\(\s*-\s*\)|-|−)/.test(s),sign=neg?'-':'+',noSign=s.replace(/^\s*(?:\(\s*[+\-−]\s*\)|[+\-−])\s*/,'').trim(),m=noSign.match(/^(.*?)(?:\s*:\s*)?(\$\s*[\d,.]+)\s*$/);return{sign,label:(m?.[1]||noSign).replace(/:\s*$/,''),value:m?.[2]||'',negative:neg,payment:false}}
export async function POST(req){try{
 const d=await req.json();
 const source=await PDFDocument.create(),p=source.addPage([W,H]),bold=await source.embedFont(StandardFonts.HelveticaBold),reg=await source.embedFont(StandardFonts.Helvetica)
 p.drawRectangle({x:5,y:5,width:W-10,height:H-10,borderWidth:.8,borderColor:line});p.drawRectangle({x:M,y:H-70,width:W-2*M,height:55,color:orange})
 const lx=M+12,ly=H-59;p.drawLine({start:{x:lx,y:ly+15},end:{x:lx+31,y:ly+34},thickness:2.2,color:ink});p.drawLine({start:{x:lx+31,y:ly+34},end:{x:lx+62,y:ly+15},thickness:2.2,color:ink});p.drawLine({start:{x:lx,y:ly+15},end:{x:lx+62,y:ly+15},thickness:2.2,color:ink});p.drawLine({start:{x:lx+10,y:ly+15},end:{x:lx+31,y:ly+34},thickness:1,color:ink});p.drawLine({start:{x:lx+31,y:ly+34},end:{x:lx+52,y:ly+15},thickness:1,color:ink});p.drawLine({start:{x:lx+31,y:ly+34},end:{x:lx+31,y:ly+15},thickness:1,color:ink});p.drawText('SUNLAND TRUSS',{x:lx-1,y:ly+2,size:8.5,font:bold,color:ink});p.drawLine({start:{x:lx+76,y:H-64},end:{x:lx+76,y:H-21},thickness:1.2,color:ink});center(p,'LIQUIDACION DE PAGOS',150,500,H-43,22,bold,ink);center(p,'MIAMI, FLORIDA',150,500,H-59,8.5,bold,ink)
 const top=H-88;p.drawText('TRABAJADOR:',{x:M+6,y:top,size:8,font:bold,color:line});p.drawText(fit(clean(d.worker).toUpperCase(),bold,20,270),{x:M+6,y:top-24,size:20,font:bold,color:ink});let period=clean(d.period).replace(/^\s*Per[ií]odo\s*:\s*/i,'').trim();
 const infoText='PERIODO: '+period,infoWidth=W-M-8-302,infoSize=9.5,infoLines=[];let infoLine='';
 for(const word of infoText.split(/\s+/)){const candidate=infoLine?infoLine+' '+word:word;if(infoLine&&bold.widthOfTextAtSize(candidate,infoSize)>infoWidth){infoLines.push(infoLine);infoLine=word}else infoLine=candidate}
 if(infoLine)infoLines.push(infoLine);
 const infoTop=top+1;
 for(let i=0;i<infoLines.length;i++)p.drawText(infoLines[i],{x:302,y:infoTop-i*12,size:infoSize,font:bold,color:red});
 const rateLine=`VALOR HORA: ${clean(d.hourlyRate||'N/D')}  |  VALOR DIA: ${clean(d.dailyRate||'N/D')}`;p.drawText(fit(rateLine,bold,9.5,290),{x:302,y:infoTop-infoLines.length*12-2,size:9.5,font:bold,color:ink});const numberY=Math.min(top-44,infoTop-infoLines.length*12-28);
 if(d.liquidacionId){right(p,'LIQUIDACION #'+String(d.liquidacionId),W-M-14,numberY,22,bold,red)}
 const tableTop=Math.min(top-42,numberY-13);
 let y=tableTop;const x0=M+6,x2=300,x4=W-M-6;p.drawRectangle({x:x0,y:y-18,width:x4-x0,height:18,color:gray,borderWidth:.5,borderColor:line});p.drawText('Fecha',{x:x0+48,y:y-13,size:9,font:bold,color:ink});p.drawText('Horas',{x:x2+18,y:y-13,size:9,font:bold,color:ink});right(p,'Valor dia',x4-10,y-13,9,bold);y-=18
 for(const r of (d.rows||[]).slice(0,7)){p.drawRectangle({x:x0,y:y-18,width:x4-x0,height:18,borderWidth:.35,borderColor:line});p.drawText(fit(clean(r[0]),bold,11,240),{x:x0+8,y:y-13,size:11,font:bold,color:red});p.drawText(clean(r[1]),{x:x2+22,y:y-13,size:8,font:reg,color:ink});right(p,r[2],x4-8,y-13,8,reg);y-=18}
 p.drawRectangle({x:x0,y:y-22,width:x4-x0,height:22,color:gray,borderWidth:.6,borderColor:line});p.drawText(clean(d.totalHours||'Total horas:'),{x:x0+8,y:y-15,size:9.5,font:bold,color:ink});right(p,d.total||'TOTAL:',x4-8,y-16,12,bold);y-=29
 p.drawRectangle({x:x0,y:y-20,width:x4-x0,height:20,color:pale,borderWidth:.5,borderColor:line});p.drawText('Ajustes adicionales',{x:x0+8,y:y-15,size:12,font:bold,color:ink});y-=20
 for(const raw of (d.adjustments||[]).filter(Boolean).slice(0,3)){
  const a=parseAdjustment(raw),c=a.negative?red:ink,adjustSize=9,maxLabelWidth=x4-x0-135
  const words=a.label.split(/\s+/),lines=[];let current=''
  for(const word of words){
   const candidate=current?current+' '+word:word
   if(current&&reg.widthOfTextAtSize(candidate,adjustSize)>maxLabelWidth){lines.push(current);current=word}else current=candidate
  }
  if(current)lines.push(current)
  const wrapped=[]
  for(const lineText of lines){
   if(reg.widthOfTextAtSize(lineText,adjustSize)<=maxLabelWidth){wrapped.push(lineText);continue}
   let chunk=''
   for(const char of lineText){if(chunk&&reg.widthOfTextAtSize(chunk+char,adjustSize)>maxLabelWidth){wrapped.push(chunk);chunk=char}else chunk+=char}
   if(chunk)wrapped.push(chunk)
  }
  const rowHeight=Math.max(18,wrapped.length*12+7)
  p.drawRectangle({x:x0,y:y-rowHeight,width:x4-x0,height:rowHeight,color:white,borderWidth:.35,borderColor:line})
  wrapped.forEach((lineText,i)=>p.drawText(lineText,{x:x0+8,y:y-13-i*12,size:adjustSize,font:reg,color:ink}))
  const valueY=y-rowHeight/2-4
  p.drawText(a.sign,{x:x4-105,y:valueY,size:15,font:bold,color:a.negative?red:green})
  right(p,a.value,x4-8,valueY+1,10.5,bold,c)
  y-=rowHeight
 }
 p.drawRectangle({x:x0,y:y-34,width:x4-x0,height:34,color:pale,borderWidth:.7,borderColor:red});const totalText=clean(d.grandTotal||'GRAN TOTAL:');const totalSize=Math.min(23,((x4-x0)-18)/Math.max(bold.widthOfTextAtSize(totalText,1),1));const totalX=x4-10-bold.widthOfTextAtSize(totalText,totalSize),totalY=y-25;p.drawText(totalText,{x:totalX,y:totalY,size:totalSize,font:bold,color:red});p.drawLine({start:{x:totalX,y:totalY-3},end:{x:x4-10,y:totalY-3},thickness:1.8,color:red});y-=45
 const footerText=clean(d.footer||'Estado: Pendiente').replace(/\s*(Pagado desde:|Observaciones:|Firma quien paga:|Firma quien recibe:)/gi,'\n$1').trim()
 const footerSections=footerText.split('\n').map(t=>t.trim()).filter(Boolean).filter(t=>!/^Firma quien (paga|recibe):/i.test(t))
 const footerFontSize=9.5,footerLineHeight=13,footerWidth=x4-x0-12
 const footerRows=[]
 for(const section of footerSections){
  let current=''
  for(const word of section.split(/\s+/)){
   const candidate=current?current+' '+word:word
   if(current&&bold.widthOfTextAtSize(candidate,footerFontSize)>footerWidth){footerRows.push(current);current=word}else current=candidate
  }
  if(current)footerRows.push(current)
 }
 for(const item of footerRows){p.drawText(item,{x:x0+6,y,size:footerFontSize,font:bold,color:ink});y-=footerLineHeight}
 y-=10
 p.drawText('Firma quien paga',{x:x0+70,y:y-17,size:8,font:reg,color:ink});p.drawLine({start:{x:x0+8,y:y-7},end:{x:x0+175,y:y-7},thickness:.7,color:ink});p.drawText('Firma quien recibe',{x:x0+360,y:y-17,size:8,font:reg,color:ink});p.drawLine({start:{x:x0+300,y:y-7},end:{x:x4-8,y:y-7},thickness:.7,color:ink})
 const sourceBytes=await source.save(),out=await PDFDocument.create(),[embedded]=await out.embedPdf(sourceBytes,[0]);const pageW=5.5*72,pageH=8.5*72,margin=8,scale=(pageW-2*margin)/W,drawW=W*scale,drawH=H*scale,finalPage=out.addPage([pageW,pageH]);finalPage.drawPage(embedded,{x:(pageW-drawW)/2,y:pageH-margin-drawH,width:drawW,height:drawH})
 const bytes=await out.save();return new Response(bytes,{headers:{'content-type':'application/pdf','content-disposition':'inline; filename="liquidacion-media-carta-pagina-vertical.pdf"','cache-control':'no-store'}})
}catch(e){return Response.json({error:e.message},{status:500})}}
