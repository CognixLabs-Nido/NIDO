#!/usr/bin/env python3
"""¿Está LISTO el PR? Uso: scripts/listo.sh <número de PR>  (o --autotest).

Censo C, 2026-11-28 (decisión del usuario en docs/specs/fallos-leidos-c.md): «gh pr checks» contestó «All
checks were successful» con 2 checks de 9, porque el PR estaba en conflicto con main y GitHub no le creó las
ejecuciones de pull_request. «Ninguna roja» no es «todo verificado». Esto comprueba, e imprime, cada cosa:

  1. el estado: abierto (o mergeado) y no un borrador;
  2. que no está en conflicto con su base (mergeable = MERGEABLE; en uno mergeado no aplica);
  3. los checks ESPERADOS, leídos de los workflows de la propia rama en su commit de cabeza (los que se
     disparan con pull_request a esa base, con sus filtros de paths contra los ficheros del PR, la matriz
     expandida y los workflows reutilizados), no de una lista escrita a mano;
  4. en un PR abierto, que la rama no sea anterior a un check que su base ya exige (los workflows de la
     base, leídos igual): si lo es, hay que traer la base;
  5. que cada esperado está y está en verde (SUCCESS). Un job con un `if:` que no es `always()` puede
     salir saltado (SKIPPED), y se dice así; uno sin `if`, saltado, no vale;
  6. que cualquier otro check del commit (Vercel…) también está en verde;
  7. que cada check verde que corre tests los CORRIÓ (decisión del 2026-11-29, `docs/specs/fallos-leidos-c/
     decisiones/2026-11-29-listo-exige-el-recuento.md`): un verde dice que no falló nada, no que se midiera
     algo. Un shard muerto antes de llegar a un test, leído como verde, ya nos engañó dos veces. Cada check de
     los workflows está clasificado (corre tests, con su informe, o no los corre, con su motivo); de cada uno
     que los corre se lee el informe de vitest del MISMO intento que está en verde y se exige: más de cero
     tests, ninguno fallido, cada fichero con al menos un test pasado y solo ficheros de su proyecto; y entre
     los shards, exactamente los ficheros del proyecto `rls` en la cabeza (sin repetir), y en el unit,
     exactamente los del proyecto `unit`.

Si algún check esperado del PR no está clasificado en ESTE listo.py (un workflow nuevo que main aún no conoce),
juzga el PR con el listo.py de la rama del PR, diciéndolo y enseñando el diff entre los dos (decisión del
2026-12-20, `docs/specs/fallos-leidos-c/decisiones/2026-12-20-listo-sh-usa-el-listo-py-de-la-rama-si-el-de-main-no-
conoce-un-check.md`). El veredicto es entonces el del verificador del propio PR, y lo dice.

Termina en «LISTO» (exit 0) o en «NO LISTO: <motivos>» (exit 1). Si no puede comprobar algo (también un
recuento que no se puede leer, o un check sin clasificar), exit 2: «NO VERIFICADO», nunca LISTO.
"""
import io
import zipfile
import base64
import json
import os
import re
import subprocess
import sys
import time

try:
    import yaml
except ImportError:  # pragma: no cover
    print('NO LISTO: falta PyYAML (pip install pyyaml); sin él no se pueden leer los workflows')
    sys.exit(2)

CUENTA = 'CognixLabs-Nido'  # CLAUDE.md, regla 9


class NoSeSabe(Exception):
    """No se pudo comprobar algo: nunca se lee como «bien»."""


# ---------------------------------------------------------------- lógica pura (la prueba --autotest)

def glob_a_regex(patron):
    """Los globs de GitHub Actions: `**` cruza `/`, `*` y `?` no."""
    r, i = '', 0
    while i < len(patron):
        c = patron[i]
        if patron.startswith('**', i):
            r += '.*'
            i += 2
            if i < len(patron) and patron[i] == '/':
                i += 1
                r = r[:-2] + '(?:.*/)?'
            continue
        r += {'*': '[^/]*', '?': '[^/]'}.get(c, re.escape(c))
        i += 1
    return re.compile('^' + r + '$')


def paths_disparan(filtro, ficheros):
    """`paths` / `paths-ignore` de un evento contra los ficheros cambiados del PR."""
    if 'paths' in filtro:
        incl = [p for p in filtro['paths'] if not p.startswith('!')]
        excl = [p[1:] for p in filtro['paths'] if p.startswith('!')]
        for f in ficheros:
            # El último patrón que casa decide (GitHub evalúa en orden).
            dentro = False
            for p in filtro['paths']:
                neg = p.startswith('!')
                if glob_a_regex(p[1:] if neg else p).match(f):
                    dentro = not neg
            if dentro:
                return True
        return False if incl or excl else True
    if 'paths-ignore' in filtro:
        ign = [glob_a_regex(p) for p in filtro['paths-ignore']]
        return any(not any(g.match(f) for g in ign) for f in ficheros)
    return True


def rama_casa(lista, rama):
    return any(glob_a_regex(p).match(rama) for p in lista)


def dispara_en_pr(wf, base, ficheros):
    """¿Este workflow se dispara con un pull_request a `base` con estos ficheros? (razón, sí/no)"""
    on = wf.get('on', wf.get(True))  # PyYAML lee `on:` como True
    if isinstance(on, str):
        on = {on: None}
    elif isinstance(on, list):
        on = {e: None for e in on}
    if not isinstance(on, dict) or 'pull_request' not in on:
        return False, 'no se dispara con pull_request'
    pr = on['pull_request'] or {}
    if 'branches' in pr and not rama_casa(pr['branches'], base):
        return False, f'pull_request solo a {pr["branches"]}'
    if 'branches-ignore' in pr and rama_casa(pr['branches-ignore'], base):
        return False, f'pull_request ignora {pr["branches-ignore"]}'
    if not paths_disparan(pr, ficheros):
        return False, 'sus paths no casan con los ficheros del PR'
    tipos = pr.get('types')
    if tipos and not ({'opened', 'synchronize', 'reopened'} & set(tipos)):
        return False, f'solo con los tipos {tipos}'
    return True, 'se dispara con este PR'


def expandir_nombre(job_id, job):
    """Los nombres de check de un job: su `name` (o su id) con la matriz expandida."""
    nombre = job.get('name') or job_id
    matriz = (job.get('strategy') or {}).get('matrix')
    if not matriz or '${{' not in nombre:
        if '${{' in nombre:
            raise NoSeSabe(f'el nombre del job {job_id} tiene una expresión que no sé expandir: {nombre}')
        return [nombre]
    if not isinstance(matriz, dict) or any(k in matriz for k in ('include', 'exclude')) or any(
        not isinstance(v, list) for v in matriz.values()
    ):
        raise NoSeSabe(f'la matriz del job {job_id} no es una lista simple: {matriz}')
    combos = [{}]
    for k, vals in matriz.items():
        combos = [dict(c, **{k: v}) for c in combos for v in vals]
    nombres = []
    for c in combos:
        n = nombre
        for k, v in c.items():
            n = re.sub(r'\$\{\{\s*matrix\.' + re.escape(k) + r'\s*\}\}', str(v), n)
        if '${{' in n:
            raise NoSeSabe(f'el nombre del job {job_id} tiene una expresión que no sé expandir: {nombre}')
        nombres.append(n)
    return nombres


def es_incondicional(cond):
    if cond is None:
        return True
    c = str(cond).strip()
    c = re.sub(r'^\$\{\{\s*(.*?)\s*\}\}$', r'\1', c)
    return c in ('always()', 'success()', 'true')


def _needs(job):
    n = job.get('needs') or []
    return [n] if isinstance(n, str) else list(n)


def _nombres_de_jobs(jobs, prefijo=''):
    """{job_id: [nombres de check]} de un workflow (con el prefijo del que lo reutiliza)."""
    return {jid: [prefijo + n for n in expandir_nombre(jid, job)] for jid, job in (jobs or {}).items()
            if not job.get('uses')}


def checks_esperados(workflows, base, ficheros):
    """{nombre: {'condicional', 'origen', 'if', 'espera'}} y las notas de lo que no se espera y por qué.
    `espera`: los checks de los jobs de su `needs:` (GitHub no crea el check hasta que esos terminan)."""
    esperados, notas = {}, []
    for ruta, wf in sorted(workflows.items()):
        if ruta.startswith('_reutilizable:'):
            continue
        dispara, por_que = dispara_en_pr(wf, base, ficheros)
        notas.append(f'{ruta}: {por_que}')
        if not dispara:
            continue
        nombres_wf = _nombres_de_jobs(wf.get('jobs'))
        for jid, job in (wf.get('jobs') or {}).items():
            condicional = not es_incondicional(job.get('if'))
            espera = sorted({n for d in _needs(job) for n in nombres_wf.get(d, [])})
            uses = job.get('uses')
            if uses:
                if not uses.startswith('./'):
                    raise NoSeSabe(f'{ruta}: el job {jid} usa un workflow de fuera ({uses})')
                llamado = workflows.get(uses[2:])
                if llamado is None:
                    raise NoSeSabe(f'{ruta}: el job {jid} usa {uses}, que no está en la rama')
                prefijo = job.get('name') or jid
                nombres_ll = _nombres_de_jobs(llamado.get('jobs'), f'{prefijo} / ')
                for jid2, job2 in (llamado.get('jobs') or {}).items():
                    espera2 = sorted(set(espera) | {n for d in _needs(job2) for n in nombres_ll.get(d, [])})
                    for n in expandir_nombre(jid2, job2):
                        esperados[f'{prefijo} / {n}'] = {
                            'condicional': condicional or not es_incondicional(job2.get('if')),
                            'origen': f'{ruta} → {uses[2:]}',
                            'if': job.get('if') or job2.get('if'),
                            'espera': espera2,
                        }
                continue
            for n in expandir_nombre(jid, job):
                esperados[n] = {'condicional': condicional, 'origen': ruta, 'if': job.get('if'), 'espera': espera}
    return esperados, notas


def ultimo_por_nombre(rollup):
    """Un check por nombre: el más reciente (una re-ejecución sustituye a la anterior)."""
    por = {}
    for c in rollup:
        nombre = c.get('name') or c.get('context')
        if c.get('__typename') == 'StatusContext':
            estado = c.get('state')
            fin = 'COMPLETED' if estado in ('SUCCESS', 'FAILURE', 'ERROR') else 'PENDING'
            conclusion = estado
        else:
            fin = c.get('status')
            conclusion = c.get('conclusion')
        cuando = c.get('completedAt') or c.get('startedAt') or ''
        previo = por.get(nombre)
        if previo is None or cuando > previo['cuando']:
            por[nombre] = {'status': fin, 'conclusion': conclusion, 'cuando': cuando,
                           'inicio': c.get('startedAt') or '', 'fin': c.get('completedAt') or '',
                           'url': c.get('detailsUrl') or ''}
    return por


def veredicto(pr, workflows, ficheros, rollup, workflows_base=None, recuentos=None):
    """(motivos, líneas impresas). Sin motivos = LISTO. `workflows_base`: los de la base, para ver si la
    rama es anterior a un check que la base ya exige (en un PR abierto; en uno mergeado no aplica).
    `recuentos`: función (verdes, por) → (motivos, no verificados, líneas) del paso 7; los no verificados
    vuelven como motivos con el prefijo «NO VERIFICADO:», que `main` convierte en exit 2."""
    motivos, lineas = [], []
    estado = pr['state']
    lineas.append(f'estado: {estado}{" · BORRADOR" if pr.get("isDraft") else ""}')
    if estado == 'CLOSED':
        motivos.append('el PR está cerrado sin mergear')
    if pr.get('isDraft'):
        motivos.append('es un borrador (draft)')

    if estado == 'MERGED':
        lineas.append('conflicto con la base: no aplica (ya mergeado)')
    else:
        m = pr.get('mergeable')
        lineas.append(f'conflicto con la base ({pr["baseRefName"]}): mergeable = {m}')
        if m == 'CONFLICTING':
            motivos.append(f'en conflicto con {pr["baseRefName"]} (GitHub no le crea la CI de pull_request)')
        elif m != 'MERGEABLE':
            motivos.append(f'no se sabe si está en conflicto (mergeable = {m})')

    esperados, notas = checks_esperados(workflows, pr['baseRefName'], ficheros)
    lineas.append(f'workflows de la rama en {pr["headRefOid"][:8]}:')
    lineas += [f'  · {n}' for n in notas]
    lineas.append(f'checks esperados: {len(esperados)}')
    por = ultimo_por_nombre(rollup)
    # Un check que no existe porque un job de su `needs:` no ha terminado ESPERA: se resuelve solo. Si lo que
    # espera ya terminó, o tampoco existe sin esperar a nada, FALTA: eso es un problema de configuración (o
    # el conflicto). Las dos cosas son NO LISTO; solo cambia lo que hay que hacer.
    esperando = set()
    cambia = True
    while cambia:
        cambia = False
        for nombre, e in esperados.items():
            if nombre in esperando or por.get(nombre) is not None:
                continue
            if any((por.get(d) is not None and por[d]['status'] != 'COMPLETED') or d in esperando
                   for d in e.get('espera', [])):
                esperando.add(nombre)
                cambia = True
    faltan, no_verdes, pendientes, esperan, verdes = [], [], [], [], []
    for nombre, e in sorted(esperados.items()):
        c = por.get(nombre)
        if c is None and nombre in esperando:
            esperan.append(nombre)
            lineas.append(f'  … ESPERA    {nombre}  (aún no creado: espera a {", ".join(e["espera"])})')
        elif c is None:
            faltan.append(nombre)
            lineas.append(f'  ✗ FALTA     {nombre}  ({e["origen"]})')
        elif c['status'] != 'COMPLETED':
            pendientes.append(nombre)
            lineas.append(f'  … PENDIENTE {nombre}  ({c["status"]})')
        elif c['conclusion'] == 'SUCCESS':
            verdes.append(nombre)
            lineas.append(f'  ✓ verde     {nombre}')
        elif c['conclusion'] == 'SKIPPED' and e['condicional']:
            lineas.append(f'  ✓ saltado   {nombre}  (por su if: {e["if"]})')
        else:
            no_verdes.append(f'{nombre} ({c["conclusion"]})')
            lineas.append(f'  ✗ {c["conclusion"]:<9} {nombre}')
    otros = sorted(set(por) - set(esperados))
    lineas.append(f'otros checks del commit (no salen de los workflows): {len(otros)}')
    for nombre in otros:
        c = por[nombre]
        if c['status'] != 'COMPLETED':
            pendientes.append(nombre)
            lineas.append(f'  … PENDIENTE {nombre}')
        elif c['conclusion'] == 'SUCCESS':
            lineas.append(f'  ✓ verde     {nombre}')
        else:
            no_verdes.append(f'{nombre} ({c["conclusion"]})')
            lineas.append(f'  ✗ {c["conclusion"]:<9} {nombre}')
    if workflows_base is not None and estado != 'MERGED':
        esperados_base, _ = checks_esperados(workflows_base, pr['baseRefName'], ficheros)
        nuevos = sorted(set(esperados_base) - set(esperados))
        lineas.append(f'checks que {pr["baseRefName"]} exige y los workflows de la rama no: {len(nuevos)}')
        lineas += [f'  ✗ SOLO EN {pr["baseRefName"].upper()} {n}' for n in nuevos]
        if nuevos:
            motivos.append(
                f'la rama es anterior a {len(nuevos)} checks de {pr["baseRefName"]} (rebase): {", ".join(nuevos)}'
            )
    if faltan:
        motivos.append(f'faltan {len(faltan)} de {len(esperados)} checks: {", ".join(faltan)}')
    if pendientes:
        motivos.append(f'pendientes: {", ".join(pendientes)}')
    if esperan:
        motivos.append(f'esperan a que terminen otros (aún sin crear): {", ".join(esperan)}')
    if no_verdes:
        motivos.append(f'no están en verde: {", ".join(no_verdes)}')
    if recuentos is not None:
        m2, nv, l2 = recuentos(verdes, por)
        lineas += l2
        motivos += m2
        motivos += [f'NO VERIFICADO: {x}' for x in nv]
    return motivos, lineas


# ---------------------------------------------------------------- el recuento (paso 7)

# Qué check corre tests y con qué informe. Los proyectos son los de vitest.config.ts (REMOTE_GLOBS para `rls`;
# `src/**/*.test.{ts,tsx}` menos esos para `unit`) y el `testDir` de playwright.pantallas.config.ts (`pantallas`);
# `src/test/guards/listo-recuento.test.ts` se pone rojo si se separan. El nombre se mira sin el prefijo de un
# workflow reutilizado («Suite RLS (efímera) / …»). `fichero`: el JSON que se lee del artefacto, si trae más cosas.
RE_SHARD = re.compile(r'^RLS shard (\d+)/(\d+)$')
CHECKS_CON_TESTS = {
    'Typecheck, Lint, Test': {'artefacto': 'unit-tests', 'proyecto': 'unit'},
    # Playwright, no vitest (decisión del 2026-12-19: «declara Pantallas con su recuento de tests, como los demás»).
    'Pantallas (app real)': {'artefacto': 'pantallas-informe', 'proyecto': 'pantallas',
                             'fichero': 'pantallas-informe.json'},
    # La app móvil (decisión del 2026-12-27, «El check nuevo declarado en listo.py en su primer commit»): jest, cuyo
    # informe JSON tiene la forma del de vitest; sus tests son `apps/mobile/src/**` (GLOBS_APP, el testMatch de
    # apps/mobile/jest.config.js).
    'App móvil': {'artefacto': 'app-movil-tests', 'proyecto': 'app-movil'},
}
CHECKS_SIN_TESTS = {
    'Cadena — se guardó y te digo que no': 'escáner estático (scripts/ci/cadena-tras-escritura.cjs), no corre tests',
    'Fallo que se pierde — el aviso que nadie mira': 'escáner estático (scripts/ci/fallo-que-se-pierde.cjs), no corre tests',
    'RLS + audit (BD efímera)': 'suma los informes de los shards; los tests los corren los shards, que se verifican uno a uno',
    'Vigía de producción (solo lectura)': 'compara producción con la base efímera; no corre tests de vitest',
    'Aviso de rojo (issue)': 'abre un issue si algo sale rojo; no corre tests',
    # Decisión del 2026-12-20: el simulacro de Vercel se queda como check, declarado desde el primer commit.
    'Sentry — el error de servidor llega antes de congelar': 'simulacro de Vercel con un receptor falso (scripts/ci/sonda-vercel.mjs); no corre playwright ni vitest',
}
GLOBS_RLS = ['src/test/rls/**/*.test.ts', 'src/test/audit/**/*.test.ts']
GLOBS_UNIT = ['src/**/*.test.ts', 'src/**/*.test.tsx']
GLOBS_PANTALLAS = ['e2e/pantallas/**/*.spec.ts']
GLOBS_APP = ['apps/mobile/src/**/*.test.ts', 'apps/mobile/src/**/*.test.tsx']


def ficheros_de_proyecto(proyecto, rutas):
    if proyecto == 'pantallas':
        pw = [glob_a_regex(g) for g in GLOBS_PANTALLAS]
        return sorted(f for f in rutas if any(r.match(f) for r in pw))
    if proyecto == 'app-movil':
        app = [glob_a_regex(g) for g in GLOBS_APP]
        return sorted(f for f in rutas if any(r.match(f) for r in app))
    rls = [glob_a_regex(g) for g in GLOBS_RLS]
    es_rls = lambda f: any(r.match(f) for r in rls)  # noqa: E731
    if proyecto == 'rls':
        return sorted(f for f in rutas if es_rls(f))
    unit = [glob_a_regex(g) for g in GLOBS_UNIT]
    return sorted(f for f in rutas if any(r.match(f) for r in unit) and not es_rls(f))


def clase_de_check(nombre):
    """('tests', {artefacto, proyecto, shard}) | ('sin_tests', motivo) | (None, None): sin clasificar."""
    base = nombre.split(' / ')[-1]
    m = RE_SHARD.match(base)
    if m:
        return 'tests', {'artefacto': f'rls-shard-{m.group(1)}', 'proyecto': 'rls',
                         'shard': (int(m.group(1)), int(m.group(2)))}
    if base in CHECKS_CON_TESTS:
        return 'tests', dict(CHECKS_CON_TESTS[base], shard=None)
    if base in CHECKS_SIN_TESTS:
        return 'sin_tests', CHECKS_SIN_TESTS[base]
    return None, None


def _relativa(ruta):
    """El informe trae rutas absolutas del runner (…/NIDO/NIDO/src/…): desde `src/`. Las de la app móvil
    (…/NIDO/NIDO/apps/mobile/src/…), desde `apps/`: si no, se leerían como un `src/` de la web."""
    i = ruta.find('/apps/mobile/')
    if i >= 0:
        return ruta[i + 1:]
    i = ruta.find('/src/')
    return ruta[i + 1:] if i >= 0 else ruta


def _filas_vitest(inf):
    ficheros = [(_relativa(t['name']), [a['status'] for a in t['assertionResults']]) for t in inf['testResults']]
    saltados = inf.get('numPendingTests', 0) + inf.get('numTodoTests', 0)
    return ficheros, inf['numTotalTests'], inf['numPassedTests'], inf['numFailedTests'], saltados, None


def _filas_playwright(inf):
    """El informe JSON de Playwright en la forma del de vitest: (ficheros, total, ok, fallidos, saltados, y por qué
    no cuadra con su `stats`, o None). El estado de cada test es el de su ÚLTIMO intento; las rutas, desde la raíz
    del repo (`rootDir` es el `testDir`). Los totales salen de los tests y se cruzan con `stats`."""
    raiz = inf['config']['rootDir']
    i = raiz.find('/e2e/')
    if i < 0:
        raise KeyError(f'rootDir sin /e2e/: {raiz}')
    raiz = raiz[i + 1:]
    por = {}

    def recorrer(suite):
        for spec in suite.get('specs', []):
            for t in spec['tests']:
                ultimo = t['results'][-1]['status'] if t['results'] else 'sin_correr'
                por.setdefault(f'{raiz}/{spec["file"]}', []).append(ultimo)
        for x in suite.get('suites', []):
            recorrer(x)

    for s in inf['suites']:
        recorrer(s)
    estados = [e for a in por.values() for e in a]
    total, ok = len(estados), estados.count('passed')
    saltados = estados.count('skipped')
    fallidos = total - ok - saltados
    st = inf['stats']
    vistos, dice = (ok, fallidos, 0, saltados), (st['expected'], st['unexpected'], st['flaky'], st['skipped'])
    otra = None if vistos == dice else (f'stats dice {dice} (pasados, fallidos, inestables, saltados) y los tests '
                                        f'{vistos}')
    return list(por.items()), total, ok, fallidos, saltados, otra


def verificar_recuentos(verdes, informes, rutas_repo):
    """verdes: {nombre de check verde de los workflows}. informes: {nombre: dict del JSON de vitest, o str con
    por qué no se pudo leer}. rutas_repo: los ficheros del repo en la cabeza.
    Devuelve (motivos de NO LISTO, motivos de NO VERIFICADO, líneas)."""
    motivos, no_verif, lineas = [], [], []
    por_proyecto = {}
    lineas.append('recuento de tests de los checks verdes:')
    for nombre in sorted(verdes):
        clase, info = clase_de_check(nombre)
        if clase is None:
            no_verif.append(f'{nombre}: check sin clasificar (¿corre tests? decláralo en scripts/listo.py)')
            lineas.append(f'  ? SIN CLASIFICAR {nombre}')
            continue
        if clase == 'sin_tests':
            lineas.append(f'  · sin tests   {nombre}  ({info})')
            continue
        inf = informes.get(nombre)
        if not isinstance(inf, dict):
            no_verif.append(f'{nombre}: {inf or "sin informe de tests"}')
            lineas.append(f'  ? NO LEÍDO    {nombre}  ({inf or "sin informe"})')
            continue
        forma = ('Playwright' if info['proyecto'] == 'pantallas' else
                 'jest' if info['proyecto'] == 'app-movil' else 'vitest')
        try:
            ficheros, total, ok, fallidos, saltados, otra = (
                _filas_playwright(inf) if forma == 'Playwright' else _filas_vitest(inf))
        except (KeyError, TypeError, IndexError) as e:
            no_verif.append(f'{nombre}: el informe no tiene la forma de {forma} ({e})')
            lineas.append(f'  ? ILEGIBLE    {nombre}')
            continue
        malos = [otra] if otra else []
        if total <= 0 or not ficheros:
            malos.append(f'{total} tests en {len(ficheros)} ficheros: no corrió nada')
        if fallidos or ok + saltados != total or sum(len(a) for _, a in ficheros) != total:
            malos.append(f'el recuento no cuadra ({total} tests: {ok} ok, {fallidos} fallidos, {saltados} saltados)')
        vacios = [f for f, a in ficheros if 'passed' not in a]
        if vacios:
            malos.append(f'ficheros sin ningún test pasado: {", ".join(vacios)}')
        del_proyecto = set(ficheros_de_proyecto(info['proyecto'], [f for f, _ in ficheros]))
        ajenos = [f for f, _ in ficheros if f not in del_proyecto]
        if ajenos:
            malos.append(f'ficheros fuera del proyecto {info["proyecto"]}: {", ".join(ajenos)}')
        if malos:
            motivos.append(f'{nombre}: ' + '; '.join(malos))
            lineas.append(f'  ✗ RECUENTO    {nombre}  ({"; ".join(malos)})')
        else:
            lineas.append(f'  ✓ recuento    {nombre}  ({len(ficheros)} ficheros, {total} tests: {ok} ok, {saltados} saltados)')
        # Por proyecto Y por suite: los shards de «Suite RLS (efímera) / …» (la nocturna, reutilizada) son otra
        # tanda que también tiene que cubrir el proyecto entera, no la mitad de una tanda de seis.
        suite = nombre.rsplit(' / ', 1)[0] if ' / ' in nombre else ''
        por_proyecto.setdefault((info['proyecto'], suite), []).append((nombre, info, [f for f, _ in ficheros]))
    for (proyecto, suite), checks in sorted(por_proyecto.items()):
        etiqueta = f'{proyecto} ({suite})' if suite else proyecto
        esperados = ficheros_de_proyecto(proyecto, rutas_repo)
        vistos = [f for _, _, fs in checks for f in fs]
        shards = {i['shard'][1] for _, i, _ in checks if i['shard']}
        if len(shards) > 1:
            motivos.append(f'proyecto {etiqueta}: shards de tamaños distintos {sorted(shards)}')
            continue
        if shards and len(checks) > next(iter(shards)):
            # Más shards verdes que los que dice su nombre: no se sabe qué tanda es cuál. Nunca «sin juzgar».
            motivos.append(f'proyecto {etiqueta}: {len(checks)} shards verdes para «/{next(iter(shards))}»')
            lineas.append(f'  ✗ COBERTURA   {etiqueta}  ({len(checks)} shards verdes para «/{next(iter(shards))}»)')
            continue
        if shards and len(checks) < next(iter(shards)):
            # Los demás shards no están verdes: eso ya es NO LISTO por su lado; la cobertura no se puede juzgar.
            lineas.append(f'  · cobertura de {etiqueta}: {len(checks)} de {next(iter(shards))} shards verdes, sin juzgar')
            continue
        repetidos = sorted({f for f in vistos if vistos.count(f) > 1})
        faltan = sorted(set(esperados) - set(vistos))
        sobran = sorted(set(vistos) - set(esperados))
        if not esperados:
            no_verif.append(f'proyecto {etiqueta}: 0 ficheros esperados en la cabeza (¿el árbol se leyó?)')
        malos = ([f'repetidos: {", ".join(repetidos)}'] if repetidos else []) + (
            [f'sin correr: {", ".join(faltan)}'] if faltan else []) + ([f'inesperados: {", ".join(sobran)}'] if sobran else [])
        if malos:
            motivos.append(f'proyecto {etiqueta}: ' + '; '.join(malos))
            lineas.append(f'  ✗ COBERTURA   {etiqueta}  ({"; ".join(malos)})')
        else:
            lineas.append(f'  ✓ cobertura   {etiqueta}: los {len(esperados)} ficheros de la cabeza, cada uno una vez')
    return motivos, no_verif, lineas


# ---------------------------------------------------------------- GitHub

def gh(args, token):
    env = dict(os.environ, GH_TOKEN=token)
    r = subprocess.run(['gh', *args], capture_output=True, text=True, env=env)
    if r.returncode != 0:
        raise NoSeSabe(f'gh {" ".join(args[:3])}…: {r.stderr.strip()[:300]}')
    return r.stdout


def token():
    if os.environ.get('GH_TOKEN'):
        return os.environ['GH_TOKEN'], 'GH_TOKEN del entorno'
    r = subprocess.run(['gh', 'auth', 'token', '--user', CUENTA], capture_output=True, text=True)
    if r.returncode != 0 or not r.stdout.strip():
        raise NoSeSabe(f'sin GH_TOKEN y sin la cuenta {CUENTA} en gh')
    return r.stdout.strip(), f'cuenta {CUENTA}'


def leer_pr(num, repo, tk):
    campos = 'state,isDraft,mergeable,headRefOid,headRefName,baseRefName,title,statusCheckRollup'
    for intento in range(6):
        pr = json.loads(gh(['pr', 'view', str(num), '-R', repo, '--json', campos], tk))
        if pr['state'] != 'OPEN' or pr.get('mergeable') != 'UNKNOWN':
            return pr
        time.sleep(3)  # GitHub calcula mergeable al pedirlo
    return pr


def leer_workflows(repo, sha, tk):
    lista = json.loads(gh(['api', f'repos/{repo}/contents/.github/workflows?ref={sha}'], tk))
    wfs = {}
    for f in lista:
        if not f['name'].endswith(('.yml', '.yaml')):
            continue
        cont = json.loads(gh(['api', f'repos/{repo}/contents/{f["path"]}?ref={sha}'], tk))
        texto = base64.b64decode(cont['content']).decode()
        try:
            wfs[f['path']] = yaml.safe_load(texto)
        except yaml.YAMLError as e:
            raise NoSeSabe(f'{f["path"]} no se puede leer: {e}')
    if not wfs:
        raise NoSeSabe('la rama no tiene workflows: no hay nada que esperar, y eso no se lee como listo')
    return wfs


def gh_bytes(args, token):
    env = dict(os.environ, GH_TOKEN=token)
    r = subprocess.run(['gh', *args], capture_output=True, env=env)
    if r.returncode != 0:
        raise NoSeSabe(f'gh {" ".join(args[:3])}…: {r.stderr.decode(errors="replace").strip()[:300]}')
    return r.stdout


def leer_arbol(repo, sha, tk):
    t = json.loads(gh(['api', f'repos/{repo}/git/trees/{sha}?recursive=1'], tk))
    if t.get('truncated'):
        raise NoSeSabe('el árbol de la cabeza viene truncado: no se puede saber qué ficheros de test hay')
    return [e['path'] for e in t['tree'] if e['type'] == 'blob']


def _fecha(x):
    from datetime import datetime
    return datetime.fromisoformat(x.replace('Z', '+00:00'))


def leer_informes(repo, verdes, por, tk):
    """{nombre: JSON de vitest | str con por qué no}. El informe es el artefacto de la MISMA ejecución del check
    (su detailsUrl) y del intento que está en verde: creado entre el inicio y el fin de ese check (un artefacto
    de un intento anterior no cuenta)."""
    from datetime import timedelta
    informes, arts_de = {}, {}
    for nombre in verdes:
        clase, info = clase_de_check(nombre)
        if clase != 'tests':
            continue
        c = por[nombre]
        m = re.search(r'/actions/runs/(\d+)/job/\d+', c.get('url') or '')
        if not m or not c.get('inicio') or not c.get('fin'):
            informes[nombre] = f'no sé de qué ejecución es el check ({c.get("url") or "sin detailsUrl"})'
            continue
        run = m.group(1)
        try:
            if run not in arts_de:
                arts_de[run] = json.loads(gh(['api', f'repos/{repo}/actions/runs/{run}/artifacts?per_page=100'], tk))['artifacts']
            ini, fin = _fecha(c['inicio']), _fecha(c['fin']) + timedelta(seconds=120)
            cands = sorted((a for a in arts_de[run] if a['name'] == info['artefacto'] and not a.get('expired')
                            and ini <= _fecha(a['created_at']) <= fin), key=lambda a: a['created_at'])
            if not cands:
                informes[nombre] = (f'la ejecución {run} no tiene el informe «{info["artefacto"]}» de este intento '
                                    '(¿murió antes de escribirlo, o la rama es anterior al recuento?)')
                continue
            z = zipfile.ZipFile(io.BytesIO(gh_bytes(['api', f'repos/{repo}/actions/artifacts/{cands[-1]["id"]}/zip'], tk)))
            jsons = [n for n in z.namelist() if n.endswith('.json')
                     and (not info.get('fichero') or n == info['fichero'])]
            if len(jsons) != 1:
                informes[nombre] = f'el informe «{info["artefacto"]}» trae {len(jsons)} JSON, no 1'
                continue
            informes[nombre] = json.loads(z.read(jsons[0]))
        except (NoSeSabe, zipfile.BadZipFile, ValueError, KeyError) as e:
            informes[nombre] = f'no se pudo leer el informe: {e}'
    return informes


def leer_ficheros(num, repo, tk):
    salida = gh(['api', '--paginate', f'repos/{repo}/pulls/{num}/files', '--jq', '.[].filename'], tk)
    return [l for l in salida.splitlines() if l]


def checks_que_no_conoce(nombres):
    """Los checks que ESTE listo.py no tiene clasificados (ni con tests ni sin tests)."""
    return sorted(n for n in nombres if clase_de_check(n)[0] is None)


def diferencia_de_verificadores(local, rama, sha):
    """El diff unificado del listo.py de este checkout contra el de la rama, para enseñarlo entero."""
    import difflib
    return list(difflib.unified_diff(local.splitlines(), rama.splitlines(), 'listo.py de este checkout',
                                     f'listo.py de la rama ({sha[:8]})', lineterm=''))


ENV_DE_LA_RAMA = 'LISTO_VERIFICADOR_DE_LA_RAMA'


def juzgar_con_el_de_la_rama(num, repo, pr, desconocidos, tk):
    """Decisión del 2026-12-20: si el listo.py de este checkout no conoce algún check del PR (un workflow nuevo),
    el PR se juzga con el listo.py de su rama, diciéndolo en pantalla y enseñando en qué se diferencian. Devuelve
    el código de salida, o None si no hay otro que usar (la rama trae el mismo: sigue este, y dará NO VERIFICADO)."""
    sha = pr['headRefOid']
    cont = json.loads(gh(['api', f'repos/{repo}/contents/scripts/listo.py?ref={sha}'], tk))
    rama = base64.b64decode(cont['content']).decode()
    local = open(os.path.abspath(__file__), encoding='utf-8').read()
    if rama == local:
        return None
    print(f'El listo.py de este checkout no conoce {len(desconocidos)} check(s) del PR: {", ".join(desconocidos)}.')
    print(f'Juzgo el PR con el listo.py de SU RAMA (cabeza {sha[:8]}): el PR se juzga con su propio verificador.')
    print('En qué se diferencia del de este checkout:')
    print('\n'.join(f'  {l}' for l in diferencia_de_verificadores(local, rama, sha)))
    print(f'---- desde aquí habla el listo.py de la rama ({sha[:8]}) ----')
    sys.stdout.flush()
    import tempfile
    with tempfile.NamedTemporaryFile('w', suffix='-listo.py', delete=False, encoding='utf-8') as f:
        f.write(rama)
    try:
        r = subprocess.run([sys.executable, f.name, num], env=dict(os.environ, GH_TOKEN=tk, **{ENV_DE_LA_RAMA: sha}))
    finally:
        os.unlink(f.name)
    print(f'---- (veredicto de arriba: el del listo.py de la rama {sha[:8]}, no el de este checkout) ----')
    return r.returncode


def main(argv):
    if len(argv) != 1 or not argv[0].isdigit():
        if argv == ['--autotest']:
            return autotest()
        if argv == ['--censo']:
            return censo_local()
        if argv == ['--sin-tests']:
            return sin_tests_local()
        print('uso: scripts/listo.sh <número de PR>   |   scripts/listo.sh --autotest   |   --censo   |   --sin-tests')
        return 2
    num = argv[0]
    try:
        tk, de_donde = token()
        repo = os.environ.get('LISTO_REPO') or json.loads(
            gh(['repo', 'view', '--json', 'nameWithOwner'], tk)
        )['nameWithOwner']
        print(f'PR #{num} en {repo} ({de_donde})')
        pr = leer_pr(num, repo, tk)
        print(f'«{pr["title"]}» · {pr["headRefName"]} → {pr["baseRefName"]} · cabeza {pr["headRefOid"][:8]}')
        workflows = leer_workflows(repo, pr['headRefOid'], tk)
        base = None if pr['state'] == 'MERGED' else leer_workflows(repo, pr['baseRefName'], tk)
        ficheros = leer_ficheros(num, repo, tk)
        desconocidos = checks_que_no_conoce(checks_esperados(workflows, pr['baseRefName'], ficheros)[0])
        if desconocidos and not os.environ.get(ENV_DE_LA_RAMA):
            c = juzgar_con_el_de_la_rama(num, repo, pr, desconocidos, tk)
            if c is not None:
                return c
        print(f'ficheros del PR: {len(ficheros)}')
        def recuentos(verdes, por):
            arbol = leer_arbol(repo, pr['headRefOid'], tk)
            return verificar_recuentos(verdes, leer_informes(repo, verdes, por, tk), arbol)

        motivos, lineas = veredicto(pr, workflows, ficheros, pr.get('statusCheckRollup') or [], base, recuentos)
    except NoSeSabe as e:
        print(f'NO VERIFICADO: no se ha podido comprobar: {e}')
        return 2
    print('\n'.join(lineas))
    no_verif = [m for m in motivos if m.startswith('NO VERIFICADO: ')]
    if no_verif:
        # Un recuento que no se puede leer no es «0 tests» ni «bien»: no se sabe. Nunca LISTO.
        resto = [m for m in motivos if m not in no_verif]
        print('NO VERIFICADO: ' + '; '.join(m[len('NO VERIFICADO: '):] for m in no_verif)
              + (f' — y además NO LISTO: {"; ".join(resto)}' if resto else ''))
        return 2
    if motivos:
        print('NO LISTO: ' + '; '.join(motivos))
        return 1
    print('LISTO')
    return 0


# ---------------------------------------------------------------- --censo

def censo_local(raiz=None):
    """Cada job de los workflows de este checkout que se disparan con pull_request está clasificado (corre tests
    con su informe, o no, con su motivo). Lo corre `src/test/guards/listo-recuento.test.ts` en la CI: un job nuevo
    sin clasificar pone rojo su PR, en vez de dar NO VERIFICADO después en todos."""
    raiz = raiz or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    carpeta = os.path.join(raiz, '.github', 'workflows')
    sin, n = [], 0
    for f in sorted(os.listdir(carpeta)):
        if not f.endswith(('.yml', '.yaml')):
            continue
        wf = yaml.safe_load(open(os.path.join(carpeta, f), encoding='utf-8'))
        on = wf.get('on', wf.get(True))
        if not (isinstance(on, dict) and 'pull_request' in on) and on != 'pull_request':
            continue
        for nombres in _nombres_de_jobs(wf.get('jobs')).values():
            for nombre in nombres:
                n += 1
                clase, info = clase_de_check(nombre)
                print(f'  {clase or "SIN CLASIFICAR"}: {nombre}' + (f' → {info["artefacto"]}' if clase == 'tests' else ''))
                if clase is None:
                    sin.append(f'{f}: {nombre}')
    print(f'censo: {n} checks, {len(sin)} sin clasificar' + (f': {", ".join(sin)}' if sin else ''))
    return 1 if sin or n == 0 else 0


# ---------------------------------------------------------------- --sin-tests

RE_RUNNER = re.compile(r'\b(vitest|playwright|jest)\b(?!-)')
RE_NPM = re.compile(r'\bnpm\s+(?:(test|t)\b|run(?:-script)?\s+([\w:.-]+))')
RE_GUION = re.compile(r'(?:\b(?:node|bash|sh|python3?)\s+|(?<![\w/])\./)((?:scripts|e2e)/[\w./-]+)')


def _sin_comentarios(texto, ruta=''):
    """El texto sin comentarios: una mención en un comentario no arranca nada (y diría que sí)."""
    if ruta.endswith(('.js', '.mjs', '.cjs', '.ts')):
        texto = re.sub(r'/\*.*?\*/', '', texto, flags=re.S)
        return '\n'.join(re.sub(r'(^|\s)//.*$', r'\1', l) for l in texto.split('\n'))
    return '\n'.join(l for l in texto.split('\n') if not l.lstrip().startswith('#'))


def _arranca_runner(texto, raiz, paquete, vistos, ruta=''):
    """Por qué este texto (un `run:`, un script de npm o un guion del repo) arranca vitest o playwright, o None."""
    t = _sin_comentarios(texto, ruta)
    m = RE_RUNNER.search(t)
    if m:
        return f'«{m.group(1)}» en {ruta or "el run"}'
    for m in RE_NPM.finditer(t):
        script = 'test' if m.group(1) else m.group(2)
        clave = f'npm:{script}'
        if clave in vistos:
            continue
        vistos.add(clave)
        cuerpo = (paquete.get('scripts') or {}).get(script)
        if cuerpo is None:
            return f'npm run {script}: no está en package.json (no se sabe qué arranca)'
        por = _arranca_runner(cuerpo, raiz, paquete, vistos, f'el script «{script}» de package.json')
        if por:
            return por
    for m in RE_GUION.finditer(t):
        rel = m.group(1)
        if rel in vistos:
            continue
        vistos.add(rel)
        fichero = os.path.join(raiz, rel)
        if not os.path.isfile(fichero):
            return f'{rel}: no existe (no se sabe qué arranca)'
        por = _arranca_runner(open(fichero, encoding='utf-8').read(), raiz, paquete, vistos, rel)
        if por:
            return por
    return None


def sin_tests_que_corren_tests(workflows, raiz, paquete, declarados=None):
    """Decisión del 2026-12-19: un check cuyo job arranca un runner de tests (vitest, playwright) no puede estar en
    CHECKS_SIN_TESTS. Devuelve (problemas, mirados): cada nombre declarado tiene que ser un job de algún workflow
    (si no, la declaración no mira nada) y ninguno de sus pasos puede arrancar un runner, directamente, por un script
    de npm o por un guion del repo que lo nombre fuera de un comentario."""
    declarados = CHECKS_SIN_TESTS if declarados is None else declarados
    problemas, mirados = [], {}
    for ruta, wf in sorted(workflows.items()):
        for jid, job in ((wf or {}).get('jobs') or {}).items():
            if job.get('uses'):
                continue
            for nombre in expandir_nombre(jid, job):
                if nombre not in declarados:
                    continue
                mirados[nombre] = f'{ruta}: {jid}'
                vistos = set()
                for i, paso in enumerate(job.get('steps') or []):
                    donde = f'{ruta}: {jid}, paso {i + 1}' + (f' «{paso["name"]}»' if paso.get('name') else '')
                    usa = str(paso.get('uses') or '')
                    if RE_RUNNER.search(usa):
                        problemas.append(f'«{nombre}» está declarado sin tests y {donde} usa {usa}')
                        continue
                    por = _arranca_runner(str(paso.get('run') or ''), raiz, paquete, vistos)
                    if por:
                        problemas.append(f'«{nombre}» está declarado sin tests y {donde} arranca un runner: {por}')
    for nombre in declarados:
        if nombre not in mirados:
            problemas.append(f'«{nombre}» está declarado sin tests y no es el nombre de ningún job de los workflows')
    return problemas, mirados


def sin_tests_local(raiz=None):
    """Lo corre `src/test/guards/listo-recuento.test.ts`: lo declarado «sin tests» no arranca tests."""
    raiz = raiz or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    carpeta = os.path.join(raiz, '.github', 'workflows')
    workflows = {f'.github/workflows/{f}': yaml.safe_load(open(os.path.join(carpeta, f), encoding='utf-8'))
                 for f in sorted(os.listdir(carpeta)) if f.endswith(('.yml', '.yaml'))}
    paquete = json.load(open(os.path.join(raiz, 'package.json'), encoding='utf-8'))
    problemas, mirados = sin_tests_que_corren_tests(workflows, raiz, paquete)
    for nombre, donde in sorted(mirados.items()):
        print(f'  mirado: {nombre} ({donde})')
    for p in problemas:
        print(f'  ✗ {p}')
    print(f'sin tests: {len(mirados)} de {len(CHECKS_SIN_TESTS)} declarados mirados, {len(problemas)} problemas')
    return 1 if problemas or not mirados else 0


# ---------------------------------------------------------------- --autotest

def autotest():
    fallos = []

    def caso(nombre, obtenido, esperado):
        ok = obtenido == esperado
        print(f'  {"✓" if ok else "✗"} {nombre}' + ('' if ok else f'\n      obtenido {obtenido!r}\n      esperado {esperado!r}'))
        if not ok:
            fallos.append(nombre)

    print('autotest de scripts/listo.py')
    caso('glob **', bool(glob_a_regex('scripts/vigia/**').match('scripts/vigia/a/b.py')), True)
    caso('glob * no cruza /', bool(glob_a_regex('src/*.ts').match('src/a/b.ts')), False)
    caso('paths: casa uno', paths_disparan({'paths': ['.github/workflows/nocturna.yml']}, ['x', '.github/workflows/nocturna.yml']), True)
    caso('paths: no casa', paths_disparan({'paths': ['scripts/vigia/**']}, ['src/a.ts']), False)
    caso('paths: negado', paths_disparan({'paths': ['docs/**', '!docs/x.md']}, ['docs/x.md']), False)
    caso('paths-ignore: todo ignorado', paths_disparan({'paths-ignore': ['docs/**']}, ['docs/a.md']), False)
    caso('paths-ignore: algo fuera', paths_disparan({'paths-ignore': ['docs/**']}, ['docs/a.md', 'src/b.ts']), True)
    caso('on: leído como True por PyYAML', dispara_en_pr(yaml.safe_load('on:\n  pull_request:\n    branches: [main]\njobs: {}'), 'main', ['a'])[0], True)
    caso('pull_request a otra rama', dispara_en_pr({True: {'pull_request': {'branches': ['dev']}}}, 'main', ['a'])[0], False)
    caso('solo push', dispara_en_pr({True: {'push': {'branches': ['main']}}}, 'main', ['a'])[0], False)
    caso('matriz', expandir_nombre('shard', {'name': 'RLS shard ${{ matrix.shard }}/3', 'strategy': {'matrix': {'shard': [1, 2, 3]}}}), ['RLS shard 1/3', 'RLS shard 2/3', 'RLS shard 3/3'])
    caso('sin name: el id', expandir_nombre('lint', {}), ['lint'])
    try:
        expandir_nombre('x', {'name': 'X ${{ inputs.y }}'})
        caso('expresión desconocida: no se adivina', 'sin error', 'NoSeSabe')
    except NoSeSabe:
        caso('expresión desconocida: no se adivina', 'NoSeSabe', 'NoSeSabe')
    caso('if always() es incondicional', es_incondicional('always()'), True)
    caso('if con ${{ }} y needs: condicional', es_incondicional("${{ always() && needs.a.result == 'failure' }}"), False)

    wfs = {
        '.github/workflows/pr.yml': yaml.safe_load('on:\n  pull_request:\n    branches: [main]\njobs:\n  a: {name: A}\n  s: {name: "S ${{ matrix.n }}", strategy: {matrix: {n: [1, 2]}}}\n  r: {name: R, if: always()}'),
        '.github/workflows/noct.yml': yaml.safe_load('on:\n  pull_request:\n    branches: [main]\n    paths: [scripts/vigia/**]\njobs:\n  suite: {name: Suite, uses: ./.github/workflows/pr.yml}\n  aviso: {name: Aviso, if: "${{ failure() }}"}'),
        '.github/workflows/main.yml': yaml.safe_load('on:\n  push:\n    branches: [main]\njobs:\n  c: {name: C}'),
    }
    esp, _ = checks_esperados(wfs, 'main', ['src/x.ts'])
    caso('esperados sin tocar vigía', sorted(esp), ['A', 'R', 'S 1', 'S 2'])
    esp2, _ = checks_esperados(wfs, 'main', ['scripts/vigia/v.py'])
    caso('esperados tocando vigía (reutilizado con prefijo)', sorted(esp2), ['A', 'Aviso', 'R', 'S 1', 'S 2', 'Suite / A', 'Suite / R', 'Suite / S 1', 'Suite / S 2'])

    def run(name, conclusion='SUCCESS', status='COMPLETED', t='2026-11-28T10:00:00Z'):
        return {'__typename': 'CheckRun', 'name': name, 'status': status, 'conclusion': conclusion, 'completedAt': t}

    base_pr = {'state': 'OPEN', 'isDraft': False, 'mergeable': 'MERGEABLE', 'baseRefName': 'main', 'headRefOid': 'abcdef12'}
    verdes = [run('A'), run('S 1'), run('S 2'), run('R'), {'__typename': 'StatusContext', 'context': 'Vercel', 'state': 'SUCCESS'}]
    caso('control positivo: todo verde', veredicto(base_pr, wfs, ['src/x.ts'], verdes)[0], [])
    caso('falta un check', len(veredicto(base_pr, wfs, ['src/x.ts'], verdes[1:])[0]), 1)
    caso('el de los 2 de 9: «ninguna roja» con faltas', veredicto(base_pr, wfs, ['src/x.ts'], verdes[4:])[0], ['faltan 4 de 4 checks: A, R, S 1, S 2'])
    caso('conflicto', veredicto(dict(base_pr, mergeable='CONFLICTING'), wfs, ['src/x.ts'], verdes)[0], ['en conflicto con main (GitHub no le crea la CI de pull_request)'])
    caso('mergeable desconocido no es «sí»', len(veredicto(dict(base_pr, mergeable='UNKNOWN'), wfs, ['src/x.ts'], verdes)[0]), 1)
    caso('borrador', veredicto(dict(base_pr, isDraft=True), wfs, ['src/x.ts'], verdes)[0], ['es un borrador (draft)'])
    caso('pendiente', len(veredicto(base_pr, wfs, ['src/x.ts'], [run('A', None, 'IN_PROGRESS')] + verdes[1:])[0]), 1)
    caso('rojo', len(veredicto(base_pr, wfs, ['src/x.ts'], [run('A', 'FAILURE')] + verdes[1:])[0]), 1)
    caso('saltado sin if: no vale', len(veredicto(base_pr, wfs, ['src/x.ts'], [run('A', 'SKIPPED')] + verdes[1:])[0]), 1)
    caso('otro check (Vercel) en rojo', len(veredicto(base_pr, wfs, ['src/x.ts'], verdes[:4] + [{'__typename': 'StatusContext', 'context': 'Vercel', 'state': 'FAILURE'}])[0]), 1)
    caso('re-ejecución: manda la última', veredicto(base_pr, wfs, ['src/x.ts'], [run('A', 'FAILURE', t='2026-11-28T09:00:00Z'), run('A', t='2026-11-28T10:00:00Z')] + verdes[1:])[0], [])
    caso('mergeado: el conflicto no aplica', veredicto(dict(base_pr, state='MERGED', mergeable='UNKNOWN'), wfs, ['src/x.ts'], verdes)[0], [])
    wfs_base = dict(wfs)
    wfs_base['.github/workflows/pr.yml'] = yaml.safe_load('on:\n  pull_request:\n    branches: [main]\njobs:\n  a: {name: A}\n  s: {name: "S ${{ matrix.n }}", strategy: {matrix: {n: [1, 2]}}}\n  r: {name: R, if: always()}\n  nuevo: {name: Nuevo}')
    caso('rama anterior a un check de main', veredicto(base_pr, wfs, ['src/x.ts'], verdes, wfs_base)[0], ['la rama es anterior a 1 checks de main (rebase): Nuevo'])
    caso('misma versión que main: nada', veredicto(base_pr, wfs, ['src/x.ts'], verdes, wfs)[0], [])
    caso('mergeado: no se compara con main', veredicto(dict(base_pr, state='MERGED'), wfs, ['src/x.ts'], verdes, wfs_base)[0], [])
    caso('cerrado sin mergear', len(veredicto(dict(base_pr, state='CLOSED'), wfs, ['src/x.ts'], verdes)[0]), 1)

    # ESPERA frente a FALTA: «RLS + audit» (needs de los shards) no existe hasta que los shards terminan.
    wfs_n = {'.github/workflows/rls.yml': yaml.safe_load(
        'on:\n  pull_request:\n    branches: [main]\njobs:\n  s: {name: "S ${{ matrix.n }}", strategy: {matrix: {n: [1, 2]}}}\n'
        '  agg: {name: Agregado, needs: s, if: always()}')}
    esp_n, _ = checks_esperados(wfs_n, 'main', ['a'])
    caso('needs: el agregado espera a los shards', esp_n['Agregado']['espera'], ['S 1', 'S 2'])
    caso('shards en marcha y sin agregado: ESPERA, no FALTA',
         veredicto(base_pr, wfs_n, ['a'], [run('S 1'), run('S 2', None, 'IN_PROGRESS')])[0],
         ['pendientes: S 2', 'esperan a que terminen otros (aún sin crear): Agregado'])
    caso('shards terminados y sin agregado: FALTA (no se resuelve solo)',
         veredicto(base_pr, wfs_n, ['a'], [run('S 1'), run('S 2')])[0], ['faltan 1 de 3 checks: Agregado'])
    caso('nada creado (el conflicto): todo FALTA, nadie espera',
         veredicto(base_pr, wfs_n, ['a'], [])[0], ['faltan 3 de 3 checks: Agregado, S 1, S 2'])
    wfs_c = {'.github/workflows/c.yml': yaml.safe_load(
        'on:\n  pull_request:\n    branches: [main]\njobs:\n  a: {name: A}\n  b: {name: B, needs: a}\n  c: {name: C, needs: [b]}')}
    caso('en cadena: espera a uno que espera',
         veredicto(base_pr, wfs_c, ['a'], [run('A', None, 'IN_PROGRESS')])[0],
         ['pendientes: A', 'esperan a que terminen otros (aún sin crear): B, C'])

    # Paso 7: el recuento. Un verde dice que no falló nada, no que se midiera algo.
    raiz = '/home/runner/work/NIDO/NIDO/'
    repo = ['src/test/rls/a.rls.test.ts', 'src/test/rls/b.rls.test.ts', 'src/test/audit/c.test.ts',
            'src/x/__tests__/u.test.ts', 'src/y/v.test.tsx', 'src/x/nada.ts', 'docs/a.md']

    def informe(ficheros, estado='passed', n=2):
        tr = [{'name': raiz + f, 'assertionResults': [{'status': estado}] * n} for f in ficheros]
        tot = sum(len(t['assertionResults']) for t in tr)
        ok = tot if estado == 'passed' else 0
        return {'numTotalTests': tot, 'numPassedTests': ok, 'numFailedTests': tot if estado == 'failed' else 0,
                'numPendingTests': tot if estado == 'skipped' else 0, 'numTodoTests': 0, 'testResults': tr}

    s1, s2, un = 'RLS shard 1/2', 'RLS shard 2/2', 'Typecheck, Lint, Test'
    buenos = {s1: informe(['src/test/rls/a.rls.test.ts', 'src/test/audit/c.test.ts']),
              s2: informe(['src/test/rls/b.rls.test.ts']),
              un: informe(['src/x/__tests__/u.test.ts', 'src/y/v.test.tsx'])}
    verdes7 = [s1, s2, un, 'Cadena — se guardó y te digo que no']
    caso('proyectos: rls y unit salen de los globs de vitest.config',
         (ficheros_de_proyecto('rls', repo), ficheros_de_proyecto('unit', repo)),
         (['src/test/audit/c.test.ts', 'src/test/rls/a.rls.test.ts', 'src/test/rls/b.rls.test.ts'],
          ['src/x/__tests__/u.test.ts', 'src/y/v.test.tsx']))
    caso('recuento: control positivo', verificar_recuentos(verdes7, buenos, repo)[:2], ([], []))
    caso('el reutilizado se clasifica sin su prefijo', clase_de_check('Suite RLS (efímera) / RLS shard 2/3')[1]['artefacto'], 'rls-shard-2')
    vacio = dict(buenos, **{s2: informe([])})
    m, nv, _ = verificar_recuentos(verdes7, vacio, repo)
    caso('EL CONTROL: shard verde con 0 tests → NO LISTO, nombrándolo',
         (nv, any(x.startswith(f'{s2}: 0 tests en 0 ficheros: no corrió nada') for x in m)), ([], True))
    m, nv, _ = verificar_recuentos(verdes7, dict(buenos, **{s2: 'la ejecución 1 no tiene el informe'}), repo)
    caso('sin informe → NO VERIFICADO, no NO LISTO ni LISTO', (m, len(nv)), ([], 1))
    m, nv, _ = verificar_recuentos(verdes7, dict(buenos, **{un: {'numTotalTests': 3}}), repo)
    caso('informe sin la forma de vitest → NO VERIFICADO', (m, len(nv)), ([], 1))
    m, _, _ = verificar_recuentos(verdes7, dict(buenos, **{s2: informe(['src/test/rls/b.rls.test.ts'], 'skipped')}), repo)
    caso('fichero con todo saltado: no midió nada', any('sin ningún test pasado' in x for x in m), True)
    m, _, _ = verificar_recuentos(verdes7, dict(buenos, **{s2: informe(['src/test/rls/b.rls.test.ts'], 'failed')}), repo)
    caso('verde con tests fallidos en su informe: no cuadra', any('no cuadra' in x for x in m), True)
    m, _, _ = verificar_recuentos(verdes7, dict(buenos, **{s2: informe(['src/test/audit/c.test.ts'])}), repo)
    caso('un fichero en dos shards y otro sin correr', sorted(x.split(':')[0] for x in m), ['proyecto rls'])
    caso('… y nombra los dos', ('repetidos: src/test/audit/c.test.ts' in m[0], 'sin correr: src/test/rls/b.rls.test.ts' in m[0]), (True, True))
    m, _, _ = verificar_recuentos(verdes7, dict(buenos, **{un: informe(['src/x/__tests__/u.test.ts', 'src/test/rls/a.rls.test.ts'])}), repo)
    caso('el unit corriendo un fichero de rls', any('fuera del proyecto unit' in x for x in m), True)
    m, _, _ = verificar_recuentos(verdes7, dict(buenos, **{un: informe(['src/x/__tests__/u.test.ts'])}), repo)
    caso('el unit sin uno de sus ficheros', any('sin correr: src/y/v.test.tsx' in x for x in m), True)
    m, nv, _ = verificar_recuentos(verdes7 + ['Un job nuevo'], buenos, repo)
    caso('check nuevo sin clasificar → NO VERIFICADO', (m, [x.split(':')[0] for x in nv]), ([], ['Un job nuevo']))
    m, nv, _ = verificar_recuentos([s1, un], buenos, repo)
    caso('con un shard no verde la cobertura no se juzga (ya es NO LISTO por su lado)', (m, nv), ([], []))
    pre = 'Suite RLS (efímera) / '
    dos_tandas = dict(buenos, **{pre + s1: buenos[s1], pre + s2: buenos[s2]})
    m, nv, l = verificar_recuentos(verdes7 + [pre + s1, pre + s2], dos_tandas, repo)
    caso('dos tandas (la propia y la de la nocturna): cada una se juzga entera',
         (m, nv, sum('✓ cobertura   rls' in x for x in l)), ([], [], 2))
    m, _, _ = verificar_recuentos(verdes7 + [pre + s1, pre + s2], dict(dos_tandas, **{pre + s2: informe([])}), repo)
    caso('… y una tanda con un shard vacío no se tapa con la otra',
         any(x.startswith(f'proyecto rls ({pre[:-3]}): sin correr') for x in m), True)
    tres = dict(buenos, **{'RLS shard 3/2': informe(['src/test/rls/b.rls.test.ts'])})
    m, _, l = verificar_recuentos([s1, s2, 'RLS shard 3/2', un], tres, repo)
    caso('más shards verdes que su «/N»: motivo, nunca «sin juzgar»',
         (any('3 shards verdes para «/2»' in x for x in m), any('sin juzgar' in x for x in l)), (True, False))
    caso('veredicto: NO VERIFICADO sube como motivo con su prefijo',
         veredicto(base_pr, wfs, ['src/x.ts'], verdes, recuentos=lambda v, p: ([], ['x: sin informe'], []))[0],
         ['NO VERIFICADO: x: sin informe'])

    # El de Playwright (Pantallas): la misma vara que el de vitest, sobre su propia forma.
    pw = 'Pantallas (app real)'
    repo_pw = repo + ['e2e/pantallas/a.spec.ts', 'e2e/pantallas/b.spec.ts', 'e2e/pantallas/sembrar.ts']

    def informe_pw(por_fichero, stats=None):
        suites = [{'file': f, 'specs': [{'file': f, 'tests': [{'results': [{'status': e}] if e else []}]}
                                        for e in estados]} for f, estados in por_fichero.items()]
        todos = [e for es in por_fichero.values() for e in es]
        st = stats or {'expected': todos.count('passed'), 'skipped': todos.count('skipped'), 'flaky': 0,
                       'unexpected': len(todos) - todos.count('passed') - todos.count('skipped')}
        return {'config': {'rootDir': '/home/runner/work/NIDO/NIDO/e2e/pantallas'}, 'stats': st, 'suites': suites}

    bien_pw = informe_pw({'a.spec.ts': ['passed', 'passed'], 'b.spec.ts': ['passed']})
    v_pw = verdes7 + [pw]
    m, nv, l = verificar_recuentos(v_pw, dict(buenos, **{pw: bien_pw}), repo_pw)
    caso('Playwright: control positivo, con su recuento y su cobertura',
         (m, nv, any('✓ recuento    Pantallas (app real)  (2 ficheros, 3 tests: 3 ok' in x for x in l),
          any('✓ cobertura   pantallas: los 2 ficheros' in x for x in l)), ([], [], True, True))
    caso('Playwright: el proyecto son los spec de e2e/pantallas, no sembrar.ts',
         ficheros_de_proyecto('pantallas', repo_pw), ['e2e/pantallas/a.spec.ts', 'e2e/pantallas/b.spec.ts'])
    m, _, _ = verificar_recuentos(v_pw, dict(buenos, **{pw: informe_pw({})}), repo_pw)
    caso('Playwright: verde con 0 tests → NO LISTO', any(x.startswith(f'{pw}: 0 tests') for x in m), True)
    m, _, _ = verificar_recuentos(v_pw, dict(buenos, **{pw: informe_pw({'a.spec.ts': ['passed', 'failed'],
                                                                         'b.spec.ts': ['passed']})}), repo_pw)
    caso('Playwright: un test fallido en su informe → no cuadra', any('no cuadra' in x for x in m), True)
    m, _, _ = verificar_recuentos(v_pw, dict(buenos, **{pw: informe_pw({'a.spec.ts': ['passed'],
                                                                         'b.spec.ts': ['skipped']})}), repo_pw)
    caso('Playwright: un spec con todo saltado no midió nada',
         any('sin ningún test pasado: e2e/pantallas/b.spec.ts' in x for x in m), True)
    m, _, _ = verificar_recuentos(v_pw, dict(buenos, **{pw: informe_pw({'a.spec.ts': ['passed']})}), repo_pw)
    caso('Playwright: un spec del árbol sin correr', any('sin correr: e2e/pantallas/b.spec.ts' in x for x in m), True)
    m, _, _ = verificar_recuentos(v_pw, dict(buenos, **{pw: informe_pw({'a.spec.ts': ['passed'],
                                                                         'b.spec.ts': ['passed'],
                                                                         'c.test.ts': ['passed']})}), repo_pw)
    caso('Playwright: un spec que no es del proyecto', any('fuera del proyecto pantallas' in x for x in m), True)
    m, _, _ = verificar_recuentos(v_pw, dict(buenos, **{pw: informe_pw(
        {'a.spec.ts': ['passed'], 'b.spec.ts': ['passed']},
        {'expected': 9, 'unexpected': 0, 'flaky': 0, 'skipped': 0})}), repo_pw)
    caso('Playwright: stats y tests no cuadran → NO LISTO, diciéndolo', any('stats dice' in x for x in m), True)
    m, nv, _ = verificar_recuentos(v_pw, dict(buenos, **{pw: bien_pw | {'suites': None}}), repo_pw)
    caso('Playwright: informe sin la forma → NO VERIFICADO', (m, [x.split(':')[0] for x in nv]), ([], [pw]))

    # La app móvil (decisión del 2026-12-27): jest, con la forma del informe de vitest; sus rutas, desde `apps/`.
    app = 'App móvil'
    repo_app = repo + ['apps/mobile/src/navegacion/__tests__/menus.test.ts', 'apps/mobile/src/b.test.tsx',
                       'apps/mobile/src/navegacion/menus.ts', 'apps/mobile/node_modules/x/y.test.ts']
    caso('app: el proyecto son los test de apps/mobile/src, ni su código ni node_modules',
         ficheros_de_proyecto('app-movil', repo_app),
         ['apps/mobile/src/b.test.tsx', 'apps/mobile/src/navegacion/__tests__/menus.test.ts'])
    caso('app: sus tests no cuentan en el proyecto unit', ficheros_de_proyecto('unit', repo_app),
         ficheros_de_proyecto('unit', repo))
    caso('app: la ruta del informe, desde apps/ (no como un src/ de la web)',
         _relativa(raiz + 'apps/mobile/src/b.test.tsx'), 'apps/mobile/src/b.test.tsx')
    bien_app = informe(['apps/mobile/src/navegacion/__tests__/menus.test.ts', 'apps/mobile/src/b.test.tsx'])
    v_app = verdes7 + [app]
    m, nv, l = verificar_recuentos(v_app, dict(buenos, **{app: bien_app}), repo_app)
    caso('app: control positivo, con su recuento y su cobertura',
         (m, nv, any('✓ recuento    App móvil  (2 ficheros, 4 tests: 4 ok' in x for x in l),
          any('✓ cobertura   app-movil: los 2 ficheros' in x for x in l)), ([], [], True, True))
    m, nv, _ = verificar_recuentos(v_app, dict(buenos, **{app: informe([])}), repo_app)
    caso('app: verde con 0 tests → NO LISTO', any(x.startswith(f'{app}: 0 tests') for x in m), True)
    m, _, _ = verificar_recuentos(v_app, dict(buenos, **{app: informe(['apps/mobile/src/b.test.tsx'])}), repo_app)
    caso('app: un test del árbol sin correr',
         any('sin correr: apps/mobile/src/navegacion/__tests__/menus.test.ts' in x for x in m), True)
    m, _, _ = verificar_recuentos(v_app, dict(buenos, **{app: bien_app | {'testResults': bien_app['testResults'] + [
        {'name': raiz + 'src/x/__tests__/u.test.ts', 'assertionResults': [{'status': 'passed'}]}],
        'numTotalTests': 5, 'numPassedTests': 5}}), repo_app)
    caso('app: un test de la web en su informe', any('fuera del proyecto app-movil' in x for x in m), True)
    m, nv, _ = verificar_recuentos(v_app, dict(buenos, **{app: {'numTotalTests': 3}}), repo_app)
    caso('app: informe sin la forma → NO VERIFICADO, nombrando jest',
         (m, any('la forma de jest' in x for x in nv)), ([], True))

    # El verificador de la rama (decisión del 2026-12-20): qué checks no conoce este, y el diff que se enseña.
    caso('no conoce: solo los sin clasificar', checks_que_no_conoce(['Typecheck, Lint, Test', 'Un job nuevo',
                                                                     'Suite RLS (efímera) / RLS shard 1/3']),
         ['Un job nuevo'])
    caso('no conoce: todos clasificados → ninguno', checks_que_no_conoce(['Typecheck, Lint, Test']), [])
    d = diferencia_de_verificadores('a\nb\n', 'a\nc\n', 'abcdef0123')
    caso('el diff dice de dónde es cada lado y qué cambia',
         (d[0], d[1], '-b' in d, '+c' in d), ('--- listo.py de este checkout', '+++ listo.py de la rama (abcdef01)',
                                               True, True))
    caso('el diff de dos iguales está vacío', diferencia_de_verificadores('a\n', 'a\n', 'x' * 8), [])

    # Lo declarado «sin tests» no arranca un runner (decisión del 2026-12-19). Cada camino por el que un paso puede
    # arrancarlo, con su caso: el run, un script de npm, un guion del repo; y lo que NO cuenta: un comentario.
    import tempfile
    with tempfile.TemporaryDirectory() as raiz:
        os.makedirs(os.path.join(raiz, 'scripts', 'ci'))
        with open(os.path.join(raiz, 'scripts', 'ci', 'lanza.mjs'), 'w', encoding='utf-8') as f:
            f.write("import { spawnSync } from 'node:child_process'\nspawnSync('npx', ['vitest', 'run'])\n")
        with open(os.path.join(raiz, 'scripts', 'ci', 'escanea.mjs'), 'w', encoding='utf-8') as f:
            f.write("// no corre playwright ni vitest: lee ficheros\n/* vitest tampoco */\nconsole.log(1)\n")
        paquete = {'scripts': {'test:e2e': 'playwright test', 'medir': 'npm run test:e2e', 'build': 'next build'}}

        def sin_tests(pasos, declarados=('X',), nombre='X'):
            wfs = {'.github/workflows/w.yml': {'jobs': {'j': {'name': nombre, 'steps': pasos}}}}
            return sin_tests_que_corren_tests(wfs, raiz, paquete, {d: 'motivo' for d in declarados})[0]

        caso('sin tests: un escáner que no arranca nada → 0 problemas',
             sin_tests([{'run': 'npm run build'}, {'run': 'node scripts/ci/escanea.mjs'}]), [])
        caso('sin tests: «npx playwright test» en el run → rojo', len(sin_tests([{'run': 'npx playwright test'}])), 1)
        caso('sin tests: «npx jest» en el run → rojo', len(sin_tests([{'run': 'npx jest --ci'}])), 1)
        caso('sin tests: «jest-dom» no es arrancar jest', sin_tests([{'run': 'echo @testing-library/jest-dom'}]), [])
        caso('sin tests: un script de npm que llama a otro que arranca playwright → rojo',
             'el script «test:e2e» de package.json' in ''.join(sin_tests([{'run': 'npm run medir'}])), True)
        caso('sin tests: un guion del repo que lanza vitest → rojo',
             'scripts/ci/lanza.mjs' in ''.join(sin_tests([{'run': 'node scripts/ci/lanza.mjs'}])), True)
        caso('sin tests: un script de npm que no existe → rojo (no se sabe qué arranca)',
             len(sin_tests([{'run': 'npm run no-existe'}])), 1)
        caso('sin tests: un nombre declarado sin job → rojo', sin_tests([], declarados=('X', 'Huérfano')),
             ['«Huérfano» está declarado sin tests y no es el nombre de ningún job de los workflows'])
        caso('sin tests: un job que arranca playwright y NO está declarado → nada que decir',
             sin_tests([{'run': 'npx playwright test'}], nombre='Otro', declarados=()), [])

    print(f'autotest: {len(fallos)} rojos' if fallos else 'autotest: todo en verde')
    return 1 if fallos else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
