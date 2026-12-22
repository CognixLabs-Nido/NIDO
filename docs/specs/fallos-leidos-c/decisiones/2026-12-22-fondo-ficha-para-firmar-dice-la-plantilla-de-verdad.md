# 2026-12-22 · `ficha_para_firmar` dice la plantilla que de verdad se va a usar

- **Fecha:** 2026-12-22
- **Quién decide:** el responsable.

Literal:

> «`ficha_para_firmar` devolviendo plantilla 1 cuando hay fondo es un dato falso. Que hoy nadie lo use no lo
> arregla: el día que alguien lo lea, decidirá mal, y nada lo vigila. O lo corriges para que diga la que de
> verdad se va a usar, o lo quitas de la respuesta. Si lo dejas, que sea con un motivo medido escrito al lado y
> un test que lo sujete.»

## Lo que obliga

- Se corrige, no se quita. Motivo medido: la app de hoy exige el campo (`fichaSchema`,
  `plantilla_pdf_version: z.number().int()` en `src/features/alta/lib/ficha-firmada.ts`). Quitarlo deja cada
  firma de la ficha en «ficha con otra forma» si la migración se aplica antes del despliegue, y lo nuevo no puede
  convertir en error algo que hoy funciona.
- `ficha_para_firmar` calcula la plantilla con la misma regla que `privado.firmar_ficha_comun`: la del fondo de
  ficha vigente del centro, y sin él la de `privado.ficha_plantilla_pdf_version()`. Se reescribe desde su
  definición viva, con su md5 en la guarda previa.
- Un test de base lo sujeta: lo que dice `ficha_para_firmar` es lo que queda guardado en la firma, sin fondo y
  con fondo.
- Alcance: dice la plantilla con la que se firmaría en ese momento. Si entre ver y firmar se sube un fondo, la
  firma usa el nuevo; la plantilla no entra en el sello.
