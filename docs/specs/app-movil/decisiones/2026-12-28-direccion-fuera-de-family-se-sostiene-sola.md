# 2026-12-28 · Dirección sigue fuera de /family, y ahora se sostiene sola

- **Fecha:** 2026-12-28
- **Quién decide:** el responsable.
- **Cambia el motivo de:** `docs/specs/fallos-leidos-c/decisiones/2026-12-21-direccion-fuera-de-family-se-barre-su-rama.md`
  («las áreas y los centros no se cruzan»): desde la entrada de la profesora-madre, las áreas sí se cruzan. La
  decisión sigue; el motivo es este.

Literal:

> «Y lo de Dirección: tienes razón en que su exclusión ya no se sostiene en «las áreas no se cruzan», porque
> desde ahora sí se cruzan. Que se sostenga sola, con su propio test —directora con tutor_legal → null— y con la
> razón escrita en la decisión: una directora lee ya todo lo de su centro, así que entrar como familia no le
> añadiría pantallas sino confusión sobre con qué sombrero está actuando.»

## Lo que obliga

- `rolDeFamilia` deja fuera, de forma expresa, a quien es Dirección en el centro (rol más alto `admin`: la admin, la
  directora y el superusuario), aunque tenga `tutor_legal` o `autorizado` en él.
- Su propio test: directora con `tutor_legal` en su centro → `null`; y la admin con `tutor_legal`, igual.
- El motivo: una directora ya lee todo lo de su centro; entrar como familia no le añade pantallas, solo confusión
  sobre con qué sombrero actúa.
