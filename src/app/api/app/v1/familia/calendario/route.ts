import { hoyMadrid } from '@/features/agenda-diaria/lib/fecha'
import { calendarioFamilia, diasDelMes } from '@/features/eventos/lib/lectura-familia-calendario'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * El calendario de un mes, como `/family/calendario`: el mismo cierre (`calendarioFamilia`). `?anio=AAAA&mes=M`; sin
 * ellos, o mal formados, el mes de hoy en Madrid (como la página). Los días van con su tipo ya resuelto
 * (`diasDelMes`, la regla de la web) y con el año y el mes leídos: la app no pinta un mes con los datos de otro.
 */
export async function GET(request: Request): Promise<Response> {
  const q = new URL(request.url).searchParams
  const [anioHoy, mesHoy] = hoyMadrid().split('-').map(Number)
  const anioQ = q.get('anio')
  const mesQ = q.get('mes')
  const anio = anioQ && /^\d{4}$/.test(anioQ) ? Number(anioQ) : anioHoy
  const mes =
    mesQ && /^\d{1,2}$/.test(mesQ) && Number(mesQ) >= 1 && Number(mesQ) <= 12
      ? Number(mesQ)
      : mesHoy
  return rutaDeFamilia(request, async ({ centroId }) => {
    const { overrides, eventos } = await calendarioFamilia(centroId, anio, mes)
    return contestar({
      success: true,
      data: { anio, mes, dias: diasDelMes(anio, mes, overrides), eventos },
    })
  })
}
