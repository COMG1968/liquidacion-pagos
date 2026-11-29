'use client'
import {useEffect} from 'react'
export default function PwaRegister(){useEffect(()=>{if('serviceWorker' in navigator){navigator.serviceWorker.register('/sw.js').catch(e=>console.warn('No se pudo registrar la app:',e))}},[]);return null}
