# 2026-12-03 · Si firman los dos tutores lo marca la directora en la ficha del niño, y vale para toda su documentación

Literal (Jose):

«que la directora lo marque en la ficha de los niños, a priori es un tutor, pero puede marcar
los dos y que en toda la docuemntacion exiga a los dos. No en cada documento deba solicitar la
firma de los dos»

Lectura (del usuario, literal): «Es por NIÑO y vale para toda su documentación. No es una
casilla por documento.»

Caso: `ninos.requiere_ambos_firmantes` (defecto false). Hoy no lo escribe nadie y decide
`autorizaciones.firmantes_requeridos`.

## Medición (2026-12-03)

- El «en toda su documentación» ya lo hace el motor, por niño: las dos lecturas del estado de firma
  (`get-autorizacion-detalle.ts` y `estado-firma-instancias.ts`) ponen `todos_los_principales` si el niño
  lo pide, por encima de la política de la autorización; y en la base `privado.medicacion_administrable_hoy`
  y `tiene_consentimiento_imagen` lo miran también. La recogida y tres caminos de `gestionar-autorizacion`
  escriben `uno_principal` en la instancia, pero el override por niño se aplica igual al leer.
- Lo que falta: que alguien pueda MARCARLO. Nadie escribe `ninos.requiere_ambos_firmantes` (ni pantalla ni
  función); `crear_o_anadir_a_familia` (el único INSERT de `ninos` en la base) no lo manda. Producción: 4 de 4
  en false.
- Diseño: el alta lo escribe a la vista como false («a priori es un tutor», regla de Jose, no un defecto
  mudo); la directora lo cambia en la ficha del niño; la columna pierde su DEFAULT.

## Hecho

En `20270226120000_fix_lo_que_queda_censo_c` (PR #572): `ninos.requiere_ambos_firmantes` sin DEFAULT; `crear_o_anadir_a_familia` escribe `false` («a priori es un tutor»), a la vista. Dirección lo marca en la ficha del niño (`FirmantesNinoFicha`, `fijarFirmantesNino`) y vale para toda su documentación.
