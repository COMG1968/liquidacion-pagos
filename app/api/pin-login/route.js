import {createClient} from '@supabase/supabase-js'
import {NextResponse} from 'next/server'
import {createHmac} from 'node:crypto'
const url=process.env.NEXT_PUBLIC_SUPABASE_URL
const secret=process.env.SUPABASE_SECRET_KEY
const pub=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const admin=()=>createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}})
export const runtime='nodejs'
export function pinPassword(id,pin){return createHmac('sha256',secret).update('sunland-pin-v1:'+id+':'+pin).digest('hex')}
export async function POST(req){
 try{
  if(!url||!secret||!pub)return NextResponse.json({error:'Configuración incompleta'},{status:500})
  const {identifier,pin}=await req.json()
  if(!/^\d{4}$/.test(String(pin||''))||!identifier||String(identifier).length>254)return NextResponse.json({error:'Ingresa tu correo o teléfono y PIN de 4 dígitos'},{status:400})
  const id=String(identifier).trim().toLowerCase(),a=admin()
  let user=null,page=1
  while(page<=10){const {data,error}=await a.auth.admin.listUsers({page,perPage:100});if(error)throw error;user=(data.users||[]).find(u=>u.email?.toLowerCase()===id||u.phone===id);if(user||data.users.length<100)break;page++}
  if(!user)return NextResponse.json({error:'Acceso inválido o PIN no habilitado'},{status:401})
  const {data:p,error:pe}=await a.from('usuarios_app').select('rol,activo').eq('user_id',user.id).maybeSingle();if(pe)throw pe
  if(!p?.activo||!['trabajador','pagador'].includes(p.rol))return NextResponse.json({error:'Acceso inválido o PIN no habilitado'},{status:401})
  const {data:lock}=await a.from('accesos_pin').select('pin_habilitado,bloqueado_hasta').eq('user_id',user.id).maybeSingle();const remaining=lock?.pin_habilitado?1:-1
  if(remaining===-1)return NextResponse.json({error:'Tu PIN aún no está habilitado. Ingresa con tu contraseña actual.'},{status:403})
  if(lock?.bloqueado_hasta&&new Date(lock.bloqueado_hasta)>new Date())return NextResponse.json({error:'Acceso bloqueado temporalmente. Intenta de nuevo en 15 minutos.'},{status:429})
  const client=createClient(url,pub,{auth:{persistSession:false,autoRefreshToken:false}})
  const credentials=user.email?{email:user.email,password:pinPassword(user.id,pin)}:{phone:user.phone,password:pinPassword(user.id,pin)}
  const {data,error}=await client.auth.signInWithPassword(credentials)
  if(error||!data?.session){const {data:n,error:re}=await a.rpc('registrar_intento_pin',{p_user_id:user.id});if(re)throw re;return NextResponse.json({error:n===0?'Bloqueado durante 15 minutos.':'PIN incorrecto. Intentos disponibles: '+n},{status:n===0?429:401})}
  await a.from('accesos_pin').update({intentos:0,bloqueado_hasta:null}).eq('user_id',user.id)
  return NextResponse.json({access_token:data.session.access_token,refresh_token:data.session.refresh_token})
 }catch(e){return NextResponse.json({error:'No fue posible validar el PIN'},{status:500})}
}
