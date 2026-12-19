# 2026-12-19 · `menu_del_dia_con_motivo`, con su migración; Dirección se mide antes de decidir

Decisión del responsable, literal:

> «2 · Sí, menu_del_dia_con_motivo con su migración. Es el patrón de todo el censo: una sola respuesta que
> distingue «no puedo leerlo» de «no hay», en vez de dos lecturas que coinciden por casualidad. Lleva
> su test RLS y Jose la aplica antes del despliegue.
> Sobre Dirección: no lo decido a ciegas. Mide si sus pantallas de menús tienen el mismo punto débil
> —que la RLS les niegue la plantilla y lo vean como «no hay menú»— y dímelo con el número de sitios.
> Si es el mismo defecto y el mismo arreglo, entra aquí; si es otra cosa, se queda fuera con su razón
> escrita.»

## Lo que obliga

- Una migración con `menu_del_dia_con_motivo`: una sola función que autoriza (42501 a quien no es del
  centro) y devuelve el motivo y el menú. La app deja de leer la plantilla por su cuenta para decidir
  «no publicado». La usan la pantalla «Menú» (y el widget de la familia, que es el mismo) y el pase
  rápido. Con su test RLS. La aplica Jose antes del despliegue de la app.
- Las pantallas de menús de la Dirección: se miden, se cuentan los sitios y se le dice al responsable.
  Mismo defecto y mismo arreglo → entran en este PR. Otra cosa → fuera, con su razón escrita aquí.
