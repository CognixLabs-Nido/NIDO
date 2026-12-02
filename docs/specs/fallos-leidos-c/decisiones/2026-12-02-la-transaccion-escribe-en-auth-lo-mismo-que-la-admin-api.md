# 2026-12-02 · La transacción escribe en Auth exactamente lo que la Admin API cambia (medido), también identities

Jose acotó el coste a «tres columnas» de auth.users (decisión del mismo día). Medido después (m23, run 46912339426):
la Admin API cambia en auth.users email, raw_user_meta_data, banned_until y updated_at, Y limpia el email de
auth.identities (identity_data y su columna email). Con solo tres columnas, la purga por SQL dejaría el email donde
hoy no queda. Se escribe lo medido: esas columnas de auth.users más identity_data de la identidad «email».
Comunicado a Jose el 2026-12-02 con la medida; si lo quiere de otra forma, se revisa.

## Hecho

(pendiente)
