#!/usr/bin/env python3
"""
Segundo pase de introspección: completa los datasets de filas anchas y los
cuerpos de funciones que el primer pase no puede garantizar.

- Filas: se piden POR TABLA y paginadas de a PAGE (10) filas por llamada.
- Cuerpos largos: se piden en trozos de CHUNK caracteres con substr(), porque
  una definición de 7 KB también puede llegar truncada.
- Antes de escribir el snapshot se contrasta cada dataset con su COUNT(*) de una
  sola fila. Si no coincide, aborta.

Lee y actualiza supabase/schema-snapshot.json. Read-only contra producción.
Uso:  python3 supabase/scripts/introspect-prod-schema-2.py
"""
import json
import os
import re
import urllib.error
import urllib.request

MCP = json.load(open(os.path.expanduser('~/.pi/agent/mcp.json')))['mcpServers']['supabase-prod-ro']
URL, TOKEN = MCP['url'], MCP['headers']['Authorization'][7:]
SID = None
PAGE = 10
CHUNK = 900   # caracteres por trozo de cuerpo de función


def rpc(method, params=None, notify=False):
    body = {"jsonrpc": "2.0", "method": method}
    if not notify:
        body["id"] = 1
        body["params"] = params or {}
    req = urllib.request.Request(URL, data=json.dumps(body).encode(), method='POST')
    for k, v in [('Authorization', f'Bearer {TOKEN}'), ('Content-Type', 'application/json'),
                 ('Accept', 'application/json, text/event-stream'), ('User-Agent', 'node/24.21.0')]:
        req.add_header(k, v)
    if SID:
        req.add_header('Mcp-Session-Id', SID)
    try:
        with urllib.request.urlopen(req, timeout=180) as x:
            return x.status, dict(x.headers), x.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read().decode('utf-8', 'replace')


def sql(q):
    st, _h, raw = rpc('tools/call', {"name": "execute_sql", "arguments": {"query": q}})
    if st != 200 or not raw:
        raise RuntimeError(f"HTTP {st} len {len(raw)}")
    res = json.loads(raw).get('result') or {}
    if res.get('isError'):
        raise RuntimeError(f"isError {json.dumps(res)[:150]}")
    content = res.get('content') or []
    text = "".join(c.get('text', '') for c in content)
    if text.lstrip().startswith('{'):
        try:
            inner = json.loads(text)
            if isinstance(inner, dict) and isinstance(inner.get('result'), str):
                text = inner['result']
        except json.JSONDecodeError:
            pass
    # Los datos vienen en un bloque <untrusted-data-U>…</untrusted-data-U> y el
    # preámbulo MENCIONA la misma etiqueta. Anclar el contenido a `[`/`{` evita
    # que el regex arranque en la mención y termine en el cierre real (eso
    # corrompía cualquier valor con `[]`, p. ej. un DEFAULT '[]'::jsonb).
    blocks = re.findall(
        r'<untrusted-data-[0-9a-f-]+>\s*([\[{].*?)\s*</untrusted-data-[0-9a-f-]+>', text, re.S)
    if blocks:
        payload = blocks[-1].strip()
    else:
        # último recurso: el fragmento entre el primer '[' y el último ']'
        i, j = text.find('['), text.rfind(']')
        payload = text[i:j + 1] if i != -1 and j > i else text.strip()
    if payload in ('', 'null'):
        return []
    try:
        data = json.loads(payload)
    except json.JSONDecodeError:
        raise RuntimeError(f"truncado ({len(payload)}b): {payload[:100]}")
    return data if isinstance(data, list) else [data]


def paged(build, label, start=PAGE):
    """Paginación adaptativa: el MCP corta por bytes, no por filas.

    Si una página de `size` filas llega truncada, se reduce a la mitad y se
    reintenta desde el mismo offset.
    """
    acc, off, size, calls = [], 0, start, 0
    while True:
        calls += 1
        if calls > 2000:
            raise RuntimeError(f"{label}: más de 2000 llamadas; abortando")
        try:
            rows = sql(build(size, off))
        except Exception:
            if size == 1:
                raise
            size = max(1, size // 2)
            print(f"    · {label}: página truncada a offset {off}; bajo a {size} filas")
            continue
        acc.extend(rows)
        if len(rows) < size:
            return acc
        off += size


def count(query, label):
    rows = sql(query)
    value = int(list(rows[0].values())[0]) if rows else 0
    print(f"  · count {label:<10} {value}")
    return value


def check(label, got, expected):
    if got != expected:
        raise SystemExit(
            f"\n✘ {label}: introspección {got} filas vs COUNT(*) {expected}. "
            "Respuesta truncada: NO se escribe el snapshot incompleto.")
    print(f"  ✓ {label:<10} = COUNT(*) {expected}")


def main():
    global SID
    st, h, raw = rpc('initialize', {"protocolVersion": "2024-11-05", "capabilities": {},
                                    "clientInfo": {"name": "introspect-2", "version": "1"}})
    if st != 200:
        print(f"✘ initialize {st}: {raw[:200]}")
        return
    SID = h.get('mcp-session-id') or h.get('Mcp-Session-Id')
    rpc('notifications/initialized', None, notify=True)

    snap = json.load(open('supabase/schema-snapshot.json'))
    tables = [t['table_name'] for t in snap.get('tables', []) if isinstance(t, dict)]
    print(f"{len(tables)} tablas\n")

    # --- columnas, por tabla y paginadas -------------------------------------
    cols = []
    for t in tables:
        cols += paged(lambda lim, off, t=t: f"""
            select '{t}' as table_name, column_name, ordinal_position, data_type,
                   is_nullable, column_default, udt_name,
                   character_maximum_length, numeric_precision, numeric_scale,
                   is_identity, is_generated, generation_expression, collation_name
            from information_schema.columns
            where table_schema='public' and table_name='{t}'
            order by ordinal_position limit {lim} offset {off}""", f"cols:{t}")
    check('columns', len(cols), count(
        "select count(*) from information_schema.columns where table_schema='public'", 'columns'))

    # --- constraints, por tabla y paginadas ----------------------------------
    cons = []
    for t in tables:
        cons += paged(lambda lim, off, t=t: f"""
            select '{t}' as table_name, con.conname as name, con.contype as type,
                   pg_get_constraintdef(con.oid) as definition
            from pg_constraint con
            join pg_class c on c.oid = con.conrelid
            join pg_namespace n on n.oid = c.relnamespace
            where n.nspname='public' and c.relname='{t}'
            order by con.contype, con.conname limit {lim} offset {off}""", f"cons:{t}")
    check('constraints', len(cons), count("""
        select count(*) from pg_constraint con
        join pg_class c on c.oid = con.conrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname='public'""", 'constraints'))

    # --- policies, por tabla y paginadas -------------------------------------
    pols = []
    for t in tables:
        pols += paged(lambda lim, off, t=t: f"""
            select '{t}' as tablename, policyname, cmd, permissive,
                   roles::text as roles, qual, with_check
            from pg_policies where schemaname='public' and tablename='{t}'
            order by policyname limit {lim} offset {off}""", f"pol:{t}")
    check('policies', len(pols), count(
        "select count(*) from pg_policies where schemaname='public'", 'policies'))

    # --- funciones: metadata paginada + cuerpo por trozos --------------------
    meta = paged(lambda lim, off: f"""
        select p.proname as name,
               pg_get_function_identity_arguments(p.oid) as args,
               pg_get_function_result(p.oid) as returns,
               p.prosecdef as security_definer,
               length(pg_get_functiondef(p.oid)) as deflen
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname='public' order by p.proname, p.oid
        limit {lim} offset {off}""", 'funcs')
    check('functions', len(meta), count("""
        select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where n.nspname='public'""", 'functions'))

    funcs = []
    for m in meta:
        nm = m['name']
        args = (m.get('args') or '').replace("'", "''")
        total = m.get('deflen') or 0
        body, p, ok = '', 0, True
        while p < total:
            try:
                part = sql(f"""
                    select substr(pg_get_functiondef(p.oid), {p + 1}, {CHUNK}) as part
                    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname='public' and p.proname='{nm}'
                      and pg_get_function_identity_arguments(p.oid)='{args}'
                    limit 1""")
            except Exception as e:
                print(f"  ✘ body {nm}@{p}: {str(e)[:60]}")
                ok = False
                break
            if not part:
                break
            body += part[0]['part'] or ''
            p += CHUNK
        if ok and len(body) != total:
            print(f"  ✘ body {nm}: {len(body)} de {total} caracteres")
            ok = False
        funcs.append({**{k: m[k] for k in ('name', 'args', 'returns', 'security_definer')},
                      'definition': body if ok else None,
                      'body_complete': ok})
    incomplete = [f['name'] for f in funcs if not f['body_complete']]
    if incomplete:
        raise SystemExit(f"\n✘ cuerpos de función incompletos: {incomplete}. "
                         "No se escribe el snapshot.")
    print(f"  ✓ functions  {len(funcs)} cuerpos completos")

    snap['columns'] = cols
    snap['constraints'] = cons
    snap['policies'] = pols
    snap['functions'] = funcs
    json.dump(snap, open('supabase/schema-snapshot.json', 'w'), indent=1, ensure_ascii=False)

    print(f"\ncolumnas {len(cols)} · constraints {len(cons)} · policies {len(pols)} · "
          f"funciones {len(funcs)} (con cuerpo completo: {sum(1 for f in funcs if f['body_complete'])})")


if __name__ == '__main__':
    main()
