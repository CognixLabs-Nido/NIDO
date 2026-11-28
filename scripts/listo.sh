#!/usr/bin/env bash
# ¿Está LISTO el PR? Uso: scripts/listo.sh <número de PR>   |   scripts/listo.sh --autotest
# Termina en «LISTO» (exit 0) o en «NO LISTO: <motivos>» (exit 1; 2 si no ha podido comprobarlo).
# Qué comprueba y por qué: cabecera de scripts/listo.py.
exec python3 "$(dirname "$0")/listo.py" "$@"
