// Reporte histórico: el cierre incluye movimientos fechados hasta ese día.
const day = value => String(value ?? '').slice(0, 10)
const validDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value+'T12:00:00Z')) &&
  new Date(value+'T12:00:00Z').toISOString().slice(0,10) === value
const cents = value => {
  const n = Number(value ?? 0)
  if (!Number.isFinite(n)) throw Error('Hay un valor inválido en el historial.')
  return Math.round(n * 100)
}

export function buildPeriodReport({rows, payments, generalPayments, workers, concepts, base, cutoff}) {
  if (!validDay(base) || !validDay(cutoff) || base > cutoff) throw Error('Fechas del período inválidas.')
  const included = new Map()
  for (const r of rows) {
    const end = day(r.fecha_hasta)
    if (!validDay(end)) throw Error('Fecha de liquidación inválida (#'+r.liquidacion_id+').')
    if (end > cutoff) continue
    const id = String(r.liquidacion_id)
    if (included.has(id)) throw Error('Liquidación duplicada en el historial (#'+id+').')
    included.set(id, {row:r, end, payments:[]})
  }
  for (const p of payments) {
    const entry = included.get(String(p.liquidacion_id))
    if (!entry) continue
    const date = day(p.fecha), amount = cents(p.valor)
    if (!amount) continue
    if (!validDay(date)) throw Error('Hay un abono sin fecha válida para la liquidación #'+p.liquidacion_id+'.')
    entry.payments.push({...p,date,amount})
  }
  const parentById = new Map(generalPayments.map(p => [String(p.id),p]))
  const grouped = new Map()
  let opening = 0, closing = 0
  const details = [], ambiguous = []
  for (const [id,entry] of included) {
    const {row:r,end,payments:ps} = entry
    const original = cents(r.valor_original)
    const paidAll = ps.reduce((s,p)=>s+p.amount,0)
    // Algunas liquidaciones antiguas se marcaron pagadas sin registrar un abono fechado.
    // No es posible reconstruir un saldo histórico con ese estado actual.
    if (r.estado === 'pagado' && paidAll < original) {ambiguous.push(id);continue}
    const paidBefore = ps.filter(p=>p.date<=base).reduce((s,p)=>s+p.amount,0)
    const paidAtCutoff = ps.filter(p=>p.date<=cutoff).reduce((s,p)=>s+p.amount,0)
    if (end <= base) opening += original - paidBefore
    else details.push({name:workers.find(w=>String(w.id)===String(r.trabajador_id))?.nombre||r.trabajador||String(r.trabajador_id),
      id:r.liquidacion_id,concept:[concepts[id]||'',paidBefore?'Neto de abonos registrados hasta el saldo inicial':''].filter(Boolean).join(' · '),amount:original-paidBefore})
    closing += original - paidAtCutoff
    for (const p of ps) {
      if (p.date <= base || p.date > cutoff) continue
      // Un pago de cuenta puede distribuirse a varias liquidaciones: mostrar solamente
      // las asignaciones de este informe, una sola vez, no el total del pago padre.
      const parent = p.pago_cuenta_id == null ? null : parentById.get(String(p.pago_cuenta_id))
      const raw = String(parent?.concepto||'')
      const s = raw.indexOf('[CONSOLIDADO:'), e = s>=0 ? raw.indexOf(']',s) : -1
      const ref = s>=0 && e>s ? raw.slice(s+13,e) : null
      const note = parent ? (s>=0?raw.slice(0,s):raw).replace('Abono consolidado','').replace('·','').trim()
        : 'Abono liquidación #'+id+(p.concepto?' · '+p.concepto:'')
      const key = parent ? (ref?'ref:'+ref:'pago:'+parent.id)+'|'+p.date : 'individual:'+String(p.id??id+'|'+p.date+'|'+note)
      const item = grouped.get(key)||{day:p.date,note,amount:0}
      item.amount += p.amount
      grouped.set(key,item)
    }
  }
  if (ambiguous.length) throw Error('No se puede reconstruir el saldo por fecha: liquidaciones marcadas pagadas sin abonos fechados completos (#'+ambiguous.join(', #')+'). Verifica el historial antes de generar el informe.')
  const visiblePayments = [...grouped.values()].sort((a,b)=>a.day.localeCompare(b.day))
  const subtotal = details.reduce((s,r)=>s+r.amount,0)
  const total = opening + subtotal - visiblePayments.reduce((s,p)=>s+p.amount,0)
  if (total !== closing) throw Error('El saldo de corte no concilia con los movimientos del período.')
  return {opening,details,visiblePayments,subtotal,total}
}
