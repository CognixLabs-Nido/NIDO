# 2026-12-27 · Las notificaciones push de la app van directas a FCM y APNs, no por el servicio de Expo

- **Fecha:** 2026-12-27
- **Quién decide:** el responsable.

Literal:

> «2 · Push directo a FCM y APNs, no por el servicio de Expo. Son datos de niños, y Apple y Google ya están en
> el camino sí o sí: Expo sería un tercero más que podemos evitar, y el ADR-0027 dice justo eso. Cuesta más y
> lo asumimos.»

## Lo que obliga

- El servidor manda a FCM (Android) y a APNs (iOS) con los tokens nativos del dispositivo; el servicio de push
  de Expo no se usa.
