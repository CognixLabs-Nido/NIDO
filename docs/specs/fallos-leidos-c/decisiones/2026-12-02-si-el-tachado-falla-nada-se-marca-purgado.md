# 2026-12-02 · Si el tachado falla, nada se marca como purgado y la solicitud se queda en la cola

Medido (m20, I2): con el UPDATE de invitaciones fallando, la purga termina, marca purgado_en, la solicitud sale
de la cola y el email y el nombre se quedan en invitaciones y en audit_log para siempre. Jose, literal:

«- La defensa que no se puede caer: si el tachado falla, NADA se marca como purgado y la
solicitud se queda en la cola. Hoy la solicitud sale de la cola dada por cumplida y los
datos quedan para siempre, que es lo peor de los dos defectos. Control negativo con el
UPDATE roto: la solicitud sigue pendiente y audit_log no conserva el email.»

## Hecho

(pendiente)
