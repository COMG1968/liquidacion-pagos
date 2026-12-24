import {createHmac} from 'node:crypto'
import {createClient} from '@supabase/supabase-js'
import {NextResponse} from 'next/server'
const url=process.env.NEXT_PUBLIC_SUPABASE_URL,secret=process.env.SUPABASE_SECRET_KEY,publishable=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
function adminClient(){return createClient(url,secret,{auth:{autoRefreshToken:false,persistSession:false}})}
async function authorize(req){
 const token=(req.headers.get('authorization')||'').replace(/^Bearer\s+/i,'');if(!token)return null
 if(!url||!secret||!publishable)throw new Error('Configuración de Supabase incompleta en el servidor')
 // Validar la sesión exactamente contra el mismo proyecto/clave pública que usa el navegador.
 // Esto evita que el cliente administrativo intente interpretar la sesión del usuario.
 const vr=await fetch(`${url}/auth/v1/user`,{headers:{apikey:publishable,authorization:`Bearer ${token}`},cache:'no-store'})
 if(!vr.ok)return null
 const user=await vr.json();if(!user?.id)return null
 const a=adminClient()
 const {data:p,error:pe}=await a.from('usuarios_app').select('rol,activo').eq('user_id',user.id).maybeSingle();if(pe)throw pe
 return p?.rol==='administrador'&&p?.activo?{a,user}:null
}
async function removeLegacyCollision(a,email,phone,adminId){
 let page=1
 while(page<=10){const {data,error}=await a.auth.admin.listUsers({page,perPage:100});if(error)throw error;const users=data?.users||[]
  for(const u of users){const sameEmail=email&&u.email?.toLowerCase()===email;const samePhone=phone&&u.phone===phone;if(!sameEmail&&!samePhone)continue;if(u.id===adminId)throw new Error('Ese correo o teléfono pertenece al administrador y no puede utilizarse para un trabajador')
   const {data:p}=await a.from('usuarios_app').select('rol,activo,trabajador_id').eq('user_id',u.id).maybeSingle();
   if(p?.rol==='administrador')throw new Error('Ese correo o teléfono pertenece a un administrador')
   if(p?.activo&&p?.trabajador_id)throw new Error('Ese correo o teléfono ya pertenece a otro trabajador activo')
   await a.from('usuarios_app').delete().eq('user_id',u.id);const {error:de}=await a.auth.admin.deleteUser(u.id);if(de)throw de
  }
  if(users.length<100)break;page++
 }
}
export async function POST(req){
 try{const auth=await authorize(req);if(!auth)return NextResponse.json({error:'No autorizado'},{status:401});const b=await req.json();
  if(b.action==='list'){
   // Fuente robusta: combina perfiles de la app con usuarios reales de Supabase Auth.
   // Así un acceso ya creado nunca desaparece del panel aunque su perfil haya quedado incompleto.
   const {data:profiles,error}=await auth.a.from('usuarios_app').select('*').order('created_at',{ascending:false});if(error)throw error
   const byId=new Map((profiles||[]).map(p=>[p.user_id,p]))
   let page=1,authUsers=[]
   while(page<=10){const {data,error:ae}=await auth.a.auth.admin.listUsers({page,perPage:100});if(ae)throw ae;const batch=data?.users||[];authUsers.push(...batch);if(batch.length<100)break;page++}
   const merged=authUsers.filter(u=>u.id!==auth.user.id).map(u=>{const p=byId.get(u.id)||{};return {...p,user_id:u.id,email:p.email||u.email||null,telefono:p.telefono||u.phone||null,rol:p.rol||'trabajador',activo:p.activo??false,trabajador_id:p.trabajador_id||null,orphan:!byId.has(u.id)}})
   // Incluye también perfiles no presentes en Auth para que el administrador pueda diagnosticarlos/desactivarlos.
   for(const p of (profiles||[])){if(p.rol!=='administrador'&&!merged.some(u=>u.user_id===p.user_id))merged.push({...p,auth_missing:true})}
   return NextResponse.json({ok:true,users:merged})
  }
  if(b.action==='link'){
   if(!b.user_id||!b.trabajador_id)return NextResponse.json({error:'Usuario y trabajador son obligatorios'},{status:400})
   const wid=Number(b.trabajador_id)
   const {data:other}=await auth.a.from('usuarios_app').select('user_id').eq('trabajador_id',wid).eq('activo',true).neq('user_id',b.user_id)
   for(const x of (other||[]))await auth.a.from('usuarios_app').update({trabajador_id:null,activo:false}).eq('user_id',x.user_id)
   const {data:au,error:gue}=await auth.a.auth.admin.getUserById(b.user_id);if(gue)throw gue
   const {error:le}=await auth.a.from('usuarios_app').upsert({user_id:b.user_id,email:au?.user?.email||null,telefono:au?.user?.phone||null,trabajador_id:wid,rol:'trabajador',activo:true},{onConflict:'user_id'});if(le)throw le
   return NextResponse.json({ok:true})
  }
  if(b.action==='create'){
   const email=b.email?String(b.email).trim().toLowerCase():null,phone=b.phone?String(b.phone).replace(/[^0-9+]/g,''):null
   if((!email&&!phone)||!b.password||b.password.length<8||!b.trabajador_id)return NextResponse.json({error:'Correo y/o teléfono, trabajador y contraseña de mínimo 8 caracteres son obligatorios'},{status:400})
   if(phone&&!/^\+1\d{10}$/.test(phone))return NextResponse.json({error:'Teléfono inválido. Usa +1 seguido de 10 dígitos'},{status:400})
   const {data:existing}=await auth.a.from('usuarios_app').select('user_id').eq('trabajador_id',Number(b.trabajador_id)).eq('activo',true).maybeSingle();if(existing?.user_id)return NextResponse.json({error:'Este trabajador ya tiene un acceso activo. Edítalo en lugar de crear otro.'},{status:409})
   await removeLegacyCollision(auth.a,email,phone,auth.user.id)
   const attrs={password:b.password};if(email){attrs.email=email;attrs.email_confirm=true}if(phone){attrs.phone=phone;attrs.phone_confirm=true}
   const {data,error}=await auth.a.auth.admin.createUser(attrs);if(error)throw error
   const {error:pe}=await auth.a.from('usuarios_app').upsert({user_id:data.user.id,email:data.user.email||email,telefono:data.user.phone||phone,trabajador_id:Number(b.trabajador_id),rol:'trabajador',activo:true,requiere_cambio_clave:true});if(pe){await auth.a.auth.admin.deleteUser(data.user.id);throw pe}
   return NextResponse.json({ok:true,user_id:data.user.id,email:data.user.email||email,phone:data.user.phone||phone,requiere_cambio_clave:true})
  }
  if(b.action==='create_payer'){
   const email=String(b.email||'').trim().toLowerCase(),password=String(b.password||'')
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<8)return NextResponse.json({error:'Correo válido y contraseña de mínimo 8 caracteres requeridos'},{status:400})
   const {data:existing}=await auth.a.from('usuarios_app').select('user_id').eq('email',email).maybeSingle()
   if(existing)return NextResponse.json({error:'Ese correo ya tiene una cuenta. Usa otro correo para el pagador.'},{status:409})
   const {data:created,error}=await auth.a.auth.admin.createUser({email,password,email_confirm:true})
   if(error)throw error
   const {error:pe}=await auth.a.from('usuarios_app').upsert({user_id:created.user.id,email,trabajador_id:null,rol:'pagador',activo:true,requiere_cambio_clave:true},{onConflict:'user_id'})
   if(pe){await auth.a.auth.admin.deleteUser(created.user.id);throw pe}
   return NextResponse.json({ok:true})
  }
  if(b.action==='toggle_payer'){
   const {data:p}=await auth.a.from('usuarios_app').select('rol').eq('user_id',b.user_id).maybeSingle()
   if(p?.rol!=='pagador')return NextResponse.json({error:'Solo se pueden activar o desactivar pagadores'},{status:403})
   const {error}=await auth.a.from('usuarios_app').update({activo:!!b.activo}).eq('user_id',b.user_id);if(error)throw error
   return NextResponse.json({ok:true})
  }
  if(b.action==='set_pin'){
   if(!b.user_id||!/^[0-9]{4}$/.test(String(b.pin||'')))return NextResponse.json({error:'El PIN debe tener exactamente 4 dígitos'},{status:400})
   const {data:p,error:pe}=await auth.a.from('usuarios_app').select('rol,activo').eq('user_id',b.user_id).maybeSingle();if(pe)throw pe
   if(!p?.activo||!['trabajador','pagador'].includes(p.rol))return NextResponse.json({error:'Solo se permite PIN a trabajadores y pagadores activos'},{status:403})
   const derived=createHmac('sha256',secret).update('sunland-pin-v1:'+b.user_id+':'+b.pin).digest('hex')
   const {error:ue}=await auth.a.auth.admin.updateUserById(b.user_id,{password:derived});if(ue)throw ue
   const {error:se}=await auth.a.from('accesos_pin').upsert({user_id:b.user_id,pin_habilitado:true,intentos:0,bloqueado_hasta:null,actualizado_en:new Date().toISOString()},{onConflict:'user_id'});if(se)throw se
   const {error:ce}=await auth.a.from('usuarios_app').update({requiere_cambio_clave:false}).eq('user_id',b.user_id);if(ce)throw ce
   return NextResponse.json({ok:true})
  }
  if(b.action==='password'){if(!b.user_id||!b.password||b.password.length<8)return NextResponse.json({error:'Contraseña de mínimo 8 caracteres requerida'},{status:400});const {data:p}=await auth.a.from('usuarios_app').select('rol').eq('user_id',b.user_id).single();if(p?.rol==='administrador'&&b.user_id!==auth.user.id)return NextResponse.json({error:'No puedes cambiar la contraseña de otro administrador'},{status:403});const {error}=await auth.a.auth.admin.updateUserById(b.user_id,{password:b.password});if(error)throw error;if(['trabajador','pagador'].includes(p?.rol)){const {error:pe}=await auth.a.from('usuarios_app').update({requiere_cambio_clave:true}).eq('user_id',b.user_id);if(pe)throw pe}return NextResponse.json({ok:true})}
  return NextResponse.json({error:'Acción no válida'},{status:400})
 }catch(e){return NextResponse.json({error:e.message||'Error del servidor'},{status:500})}
}
