'use client'
import {useEffect,useRef,useState} from 'react'
export default function PdfMobileViewer({url}){
 const host=useRef(null)
 const [error,setError]=useState('')
 const [loading,setLoading]=useState(true)
 useEffect(()=>{
  let cancelled=false,doc=null
  const canvases=[]
  async function render(){
   try{
    setLoading(true);setError('')
    const pdfjs=await import('pdfjs-dist/build/pdf')
    pdfjs.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
    const response=await fetch(url)
    if(!response.ok)throw new Error('No se pudo leer el archivo')
    const data=new Uint8Array(await response.arrayBuffer())
    const task=pdfjs.getDocument({data})
    doc=await task.promise
    if(cancelled)return
    const container=host.current
    if(!container)return
    container.replaceChildren()
    for(let n=1;n<=doc.numPages;n++){
     if(cancelled)break
     const page=await doc.getPage(n)
     const original=page.getViewport({scale:1})
     const width=Math.min(window.innerWidth-20,820)
     const scale=Math.max(.6,Math.min(2.2,width/original.width))
     const viewport=page.getViewport({scale})
     const canvas=document.createElement('canvas')
     canvas.width=Math.ceil(viewport.width*window.devicePixelRatio)
     canvas.height=Math.ceil(viewport.height*window.devicePixelRatio)
     canvas.style.width=Math.ceil(viewport.width)+'px'
     canvas.style.height=Math.ceil(viewport.height)+'px'
     canvas.style.maxWidth='100%'
     canvas.style.display='block'
     canvas.style.margin='0 auto 12px'
     canvas.style.background='#fff'
     container.appendChild(canvas);canvases.push(canvas)
     const ctx=canvas.getContext('2d')
     await page.render({canvasContext:ctx,viewport,transform:window.devicePixelRatio===1?null:[window.devicePixelRatio,0,0,window.devicePixelRatio,0,0]}).promise
    }
    if(!cancelled)setLoading(false)
   }catch(e){if(!cancelled){setError('No se pudo mostrar la vista previa. Utiliza Descargar PDF.');setLoading(false);console.error('PDF preview',e)}}
  }
  render()
  return()=>{cancelled=true;for(const canvas of canvases){canvas.width=0;canvas.height=0}if(doc)doc.destroy().catch(()=>{})}
 },[url])
 return <div style={{flex:1,overflowY:'auto',background:'#e9edf2',padding:'10px 4px',minHeight:0}}>{loading&&<p style={{textAlign:'center',padding:20}}>Cargando vista previa del PDF…</p>}{error&&<p role="alert" style={{textAlign:'center',color:'#a00',padding:20}}>{error}</p>}<div ref={host}/></div>
}
