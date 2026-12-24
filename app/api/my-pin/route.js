import {createClient} from '@supabase/supabase-js'
import {createHmac} from 'node:crypto'
import {NextResponse} from 'next/server'
export const runtime='nodejs'
const url=process.env.NEXT_PUBLIC_SUPABASE_URL,secret=process.env.SUPABASE_SECRET_KEY,pub=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
export async function POST(req){
 try{
  if(!url||!secret||!pub)return NextResponse.json({error:'Configuración incompleta'},{status:500})
  const token=(req.headers.get('authorization')||'').replace(/^Bearer\s+/i,'')
  const {current,newPin}=await req.json()
  if(!/^\d{4}$/.test(String(newPin||''))||!current)return NextResponse.json({error:'Confirma tu clave actual y escribe cuatro dígitos'},{status:400})
  const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}})
  const {data:identity,error:ie}=await admin.auth.getUser(token)
  if(ie||!identity?.user)return NextResponse.json({error:'Sesión vencida'},{status:401})
  const user=identity.user
  const {data:profile}=await admin.from('usuarios_app').select('rol,activo').eq('user_id',user.id).maybeSingle()
  if(!profile?.activo||!['trabajador','pagador'].includes(profile.rol))return NextResponse.json({error:'Acceso no autorizado'},{status:403})
  const {data:state}=await admin.from('accesos_pin').select('pin_habilitado,bloqueado_hasta').eq('user_id',user.id).maybeSingle()
  if(state?.bloqueado_hasta&&new Date(state.bloqueado_hasta)>new Date())return NextResponse.json({error:'Cuenta bloqueada temporalmente'},{status:429})
  const publicClient=createClient(url,pub,{auth:{persistSession:false,autoRefreshToken:false}})
  const currentPassword=state?.pin_habilitado?createHmac('sha256',secret).update('sunland-pin-v1:'+user.id+':'+current).digest('hex'):String(current)
  const credentials=user.email?{email:user.email,password:currentPassword}:{phone:user.phone,password:currentPassword}
  const {error:verifyError}=await publicClient.auth.signInWithPassword(credentials)
  if(verifyError){
   if(state?.pin_habilitado){const {data:n}=await admin.rpc('registrar_intento_pin',{p_user_id:user.id});return NextResponse.json({error:n===0?'Cuenta bloqueada durante 15 minutos':'Clave actual incorrecta. Intentos restantes: '+n},{status:n===0?429:401})}
   return NextResponse.json({error:'Contraseña actual incorrecta'},{status:401})
  }
  const derived=createHmac('sha256',secret).update('sunland-pin-v1:'+user.id+':'+newPin).digest('hex')
  const {error:ue}=await admin.auth.admin.updateUserById(user.id,{password:derived});if(ue)throw ue
  const {error:pe}=await admin.from('accesos_pin').upsert({user_id:user.id,pin_habilitado:true,intentos:0,bloqueado_hasta:null,actualizado_en:new Date().toISOString()},{onConflict:'user_id'});if(pe)throw pe
  await admin.from('usuarios_app').update({requiere_cambio_clave:false}).eq('user_id',user.id)
  return NextResponse.json({ok:true})
 }catch(e){return NextResponse.json({error:'No fue posible actualizar el PIN'},{status:500})}
}
