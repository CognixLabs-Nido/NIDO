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
  6. que cualquier otro check del commit (Vercel…) también está en verde.

Termina en «LISTO» (exit 0) o en «NO LISTO: <motivos>» (exit 1). Si no puede comprobar algo, exit 2.
"""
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
            por[nombre] = {'status': fin, 'conclusion': conclusion, 'cuando': cuando}
    return por


def veredicto(pr, workflows, ficheros, rollup, workflows_base=None):
    """(motivos, líneas impresas). Sin motivos = LISTO. `workflows_base`: los de la base, para ver si la
    rama es anterior a un check que la base ya exige (en un PR abierto; en uno mergeado no aplica)."""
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
    faltan, no_verdes, pendientes, esperan = [], [], [], []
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
    return motivos, lineas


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


def leer_ficheros(num, repo, tk):
    salida = gh(['api', '--paginate', f'repos/{repo}/pulls/{num}/files', '--jq', '.[].filename'], tk)
    return [l for l in salida.splitlines() if l]


def main(argv):
    if len(argv) != 1 or not argv[0].isdigit():
        if argv == ['--autotest']:
            return autotest()
        print('uso: scripts/listo.sh <número de PR>   |   scripts/listo.sh --autotest')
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
        print(f'ficheros del PR: {len(ficheros)}')
        motivos, lineas = veredicto(pr, workflows, ficheros, pr.get('statusCheckRollup') or [], base)
    except NoSeSabe as e:
        print(f'NO LISTO: no se ha podido comprobar: {e}')
        return 2
    print('\n'.join(lineas))
    if motivos:
        print('NO LISTO: ' + '; '.join(motivos))
        return 1
    print('LISTO')
    return 0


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

    print(f'autotest: {len(fallos)} rojos' if fallos else 'autotest: todo en verde')
    return 1 if fallos else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
