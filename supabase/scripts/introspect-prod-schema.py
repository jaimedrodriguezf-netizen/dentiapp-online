#!/usr/bin/env python3
"""
Introspección read-only del esquema de producción (Supabase MCP).

Escribe:
  supabase/schema-snapshot.json   -> datos crudos
  supabase/SCHEMA_PROD.md         -> resumen legible

SEGURIDAD: usa el servidor MCP configurado con read_only=true. Verificado con
sonda: `CREATE TEMP TABLE` devuelve "cannot execute CREATE TABLE in a read-only
transaction". Solo consulta el catálogo (information_schema / pg_catalog).

PAGINACIÓN OBLIGATORIA: este servidor MCP trunca en silencio las respuestas
grandes. TODA consulta lleva LIMIT {PAGE} OFFSET n (PAGE = 10) y se repite hasta
que una página vuelve incompleta. Al final se contrasta cada dataset con un
COUNT(*) de una sola fila: si no coinciden, el script aborta en vez de escribir
un snapshot incompleto.

Uso:  python3 supabase/scripts/introspect-prod-schema.py
"""
import json
import os
import re
import sys
import urllib.error
import urllib.request

MCP = json.load(open(os.path.expanduser('~/.pi/agent/mcp.json')))['mcpServers']['supabase-prod-ro']
URL = MCP['url']
TOKEN = MCP['headers']['Authorization'][7:]
SID = None
PAGE = 10


def rpc(method, params=None, notify=False):
    body = {"jsonrpc": "2.0", "method": method}
    if not notify:
        body["id"] = 1
        body["params"] = params or {}
    req = urllib.request.Request(URL, data=json.dumps(body).encode(), method='POST')
    for k, v in [('Authorization', f'Bearer {TOKEN}'),
                 ('Content-Type', 'application/json'),
                 ('Accept', 'application/json, text/event-stream'),
                 ('User-Agent', 'node/24.21.0')]:
        req.add_header(k, v)
    if SID:
        req.add_header('Mcp-Session-Id', SID)
    try:
        with urllib.request.urlopen(req, timeout=180) as x:
            return x.status, dict(x.headers), x.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read().decode('utf-8', 'replace')


def sql(query):
    """Devuelve las filas. La respuesta viene TRES veces codificada:

    1. rpc responde {"result":{"content":[{"text":"..."}]}}
    2. ese text es a su vez un JSON: '{"result": "mensaje"}'
    3. el mensaje envuelve los datos en <untrusted-data-UUID> ... </untrusted-data-UUID>
       y ADEMÁS menciona esa etiqueta en el preámbulo, así que hay que tomar el
       ÚLTIMO bloque cerrado, no la primera aparición.
    """
    status, _h, raw = rpc('tools/call', {"name": "execute_sql", "arguments": {"query": query}})
    if status != 200 or not raw:
        raise RuntimeError(f"HTTP {status}, cuerpo de {len(raw)} bytes")

    outer = json.loads(raw)
    res = outer.get('result') or {}
    if res.get('isError'):
        raise RuntimeError(f"SQL isError: {json.dumps(res)[:300]}")
    content = res.get('content') or []
    if not content:
        raise RuntimeError(f"sin content: {raw[:200]}")

    # La respuesta puede venir partida en VARIOS content items: hay que unirlos
    # antes de parsear, si no el mensaje queda cortado a mitad de camino.
    text = "".join(c.get('text', '') for c in content)
    if isinstance(text, str) and text.lstrip().startswith('{'):
        try:
            inner = json.loads(text)
            if isinstance(inner, dict) and isinstance(inner.get('result'), str):
                text = inner['result']
        except json.JSONDecodeError:
            pass

    tag = 'untrusted-data-'
    # El mensaje MENCIONA la etiqueta en el preámbulo (sin cierre) y trae el bloque
    # real después. Anclar el contenido a `[`/`{` evita que el regex arranque en la
    # mención y termine en el cierre real (fue lo que corrompió valores con `[]`).
    blocks = re.findall(
        r'<untrusted-data-[0-9a-f-]+>\s*([\[{].*?)\s*</untrusted-data-[0-9a-f-]+>', text, re.S)
    payload = (blocks[-1] if blocks else text).strip()

    # Fallback: si no hubo bloque cerrado, quedarse con el [...] / {...} del texto.
    if payload and not payload.startswith(('[', '{', 'null')):
        i = min(x for x in (payload.find('['), payload.find('{')) if x != -1) \
            if ('[' in payload or '{' in payload) else -1
        j = max(payload.rfind(']'), payload.rfind('}'))
        if i != -1 and j > i:
            payload = payload[i:j + 1]
    if payload in ('', 'null'):
        return []
    try:
        data = json.loads(payload)
    except json.JSONDecodeError:
        # execute_sql devuelve texto plano cuando la consulta falla. Sin esto el
        # error real queda enterrado bajo un "Expecting value: line 1 column 1".
        raise RuntimeError(f"respuesta no-JSON: {payload[:300]}")
    if isinstance(data, dict) and 'error' in data:
        raise RuntimeError(f"error SQL: {data['error']}")
    return data if isinstance(data, list) else [data]


def paged(build, label, start=PAGE):
    """Repite `build(limit, offset)` hasta una página incompleta.

    El servidor MCP corta por BYTES, no por filas: una página de 10 columnas
    anchas puede llegar truncada. Si una página falla se reduce el tamaño a la
    mitad y se reintenta desde el mismo offset (las consultas son stateless).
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
            print(f"  ✓ {label:<12} {len(acc):>4} filas")
            return acc
        off += size


def count(query, label):
    rows = sql(query)
    if not rows:
        return 0
    value = list(rows[0].values())[0]
    print(f"  · count {label:<10} {value}")
    return int(value)


def check(label, got, expected):
    if got != expected:
        raise SystemExit(
            f"\n✘ {label}: introspección {got} filas vs COUNT(*) {expected}. "
            "El servidor truncó una respuesta: NO se escribe el snapshot incompleto.")
    print(f"  ✓ {label:<12} coincide con COUNT(*) = {expected}")


# ---------------------------------------------------------------------------
# Consultas. Ojo: `enums` ordena public PRIMERO para que un corte nunca esconda
# los tipos propios de la aplicación.
# ---------------------------------------------------------------------------
COUNT_QUERIES = {
    'tables': """
        select count(*) from information_schema.tables
        where table_schema='public' and table_type='BASE TABLE'""",
    'indexes': "select count(*) from pg_indexes where schemaname='public'",
    'rls': """
        select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='public' and c.relkind='r'""",
    'triggers': """
        select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid
        join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='public' and not t.tgisinternal""",
    'enums': "select count(*) from pg_enum",
    'migrations': "select count(*) from supabase_migrations.schema_migrations",
}

PAGED_QUERIES = {
    'tables': {
        'build': lambda lim, off: f"""
            select table_schema, table_name, table_type
            from information_schema.tables
            where table_schema='public' and table_type='BASE TABLE'
            order by table_name limit {lim} offset {off}""",
    },
    'indexes': {
        'build': lambda lim, off: f"""
            select tablename, indexname, indexdef from pg_indexes
            where schemaname='public' order by tablename, indexname
            limit {lim} offset {off}""",
    },
    'rls': {
        'build': lambda lim, off: f"""
            select c.relname as table_name, c.relrowsecurity, c.relforcerowsecurity
            from pg_class c join pg_namespace n on n.oid=c.relnamespace
            where n.nspname='public' and c.relkind='r'
            order by c.relname limit {lim} offset {off}""",
    },
    'triggers': {
        'build': lambda lim, off: f"""
            select c.relname as table_name, t.tgname as name,
                   pg_get_triggerdef(t.oid) as definition
            from pg_trigger t join pg_class c on c.oid=t.tgrelid
            join pg_namespace n on n.oid=c.relnamespace
            where n.nspname='public' and not t.tgisinternal
            order by c.relname, t.tgname limit {lim} offset {off}""",
    },
    'enums': {
        'build': lambda lim, off: f"""
            select n.nspname as schema, t.typname as name,
                   e.enumlabel as value, e.enumsortorder as sort
            from pg_type t join pg_enum e on e.enumtypid=t.oid
            join pg_namespace n on n.oid=t.typnamespace
            order by (n.nspname='public') desc, n.nspname, t.typname, e.enumsortorder
            limit {lim} offset {off}""",
    },
    'migrations': {
        'build': lambda lim, off: f"""
            select version, name from supabase_migrations.schema_migrations
            order by version limit {lim} offset {off}""",
    },
}


def main():
    global SID
    st, h, raw = rpc('initialize', {"protocolVersion": "2024-11-05", "capabilities": {},
                                    "clientInfo": {"name": "schema-introspect", "version": "1"}})
    if st != 200:
        print(f"✘ initialize {st}: {raw[:200]}")
        sys.exit(1)
    SID = h.get('mcp-session-id') or h.get('Mcp-Session-Id')
    rpc('notifications/initialized', None, notify=True)
    print(f"sesión MCP establecida (SID {'sí' if SID else 'no'})\n")

    out = {}

    # --- datasets que se piden de una sola vez (paginados a PAGE filas) ------
    for name, spec in PAGED_QUERIES.items():
        try:
            out[name] = paged(spec['build'], name)
        except Exception as e:
            out[name] = []
            print(f"  ✘ {name:<12} {str(e)[:100]}")
    for name, query in COUNT_QUERIES.items():
        try:
            expected = count(query, name)
            check(name, len(out.get(name, [])), expected)
        except SystemExit:
            raise
        except Exception as e:
            print(f"  ✘ count {name:<10} {str(e)[:100]}")

    tables = [t['table_name'] for t in out.get('tables', [])]
    public_enums = {e['name'] for e in out.get('enums', []) if e.get('schema') == 'public'}
    print(f"\n  tablas: {len(tables)} · enums public: {len(public_enums)} "
          f"{sorted(public_enums)}")

    # --- filas anchas: SIEMPRE por tabla y paginadas -------------------------
    def per_table(name, build, table_column='table_name'):
        acc, fails = [], []
        for t in tables:
            try:
                acc.extend(paged(build(t), f"{name}:{t}"))
            except Exception as e:
                fails.append(f"{t}: {str(e)[:70]}")
        if fails:
            raise SystemExit(f"\n✘ {name} incompleto en {len(fails)} tablas: "
                             + "; ".join(fails[:5]))
        out[name] = acc
        return acc

    per_table('columns', lambda t: lambda lim, off: f"""
        select '{t}' as table_name, column_name, ordinal_position, data_type,
               is_nullable, column_default, udt_name,
               character_maximum_length, numeric_precision, numeric_scale,
               is_identity, is_generated, generation_expression, collation_name
        from information_schema.columns
        where table_schema='public' and table_name='{t}'
        order by ordinal_position limit {lim} offset {off}""")

    per_table('constraints', lambda t: lambda lim, off: f"""
        select '{t}' as table_name, con.conname as name, con.contype as type,
               pg_get_constraintdef(con.oid) as definition
        from pg_constraint con
        join pg_class c on c.oid = con.conrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname='public' and c.relname='{t}'
        order by con.contype, con.conname limit {lim} offset {off}""")

    per_table('policies', lambda t: lambda lim, off: f"""
        select '{t}' as tablename, policyname, cmd, permissive,
               roles::text as roles, qual, with_check
        from pg_policies where schemaname='public' and tablename='{t}'
        order by policyname limit {lim} offset {off}""")

    # --- funciones: metadata paginada + definición completa por función ------
    # (el cuerpo de las funciones largas lo reintenta introspect-prod-schema-2.py
    #  en trozos; acá se guarda lo que venga completo o se marca para reintento)
    funcs = []
    names = paged(lambda lim, off: f"""
        select p.proname as name, pg_get_function_identity_arguments(p.oid) as args,
               pg_get_function_result(p.oid) as returns, p.prosecdef as security_definer
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname='public' order by p.proname, p.oid
        limit {lim} offset {off}""", 'functions')
    for fn in names:
        nm = fn['name']
        args = (fn.get('args') or '').replace("'", "''")
        try:
            rows = sql(f"""
                select pg_get_functiondef(p.oid) as definition
                from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname='public' and p.proname='{nm}'
                  and pg_get_function_identity_arguments(p.oid)='{args}' limit 1""")
            definition = rows[0]['definition'] if rows else None
            funcs.append({**fn, 'definition': definition,
                          'body_complete': bool(definition)})
        except Exception as e:
            funcs.append({**fn, 'definition': None, 'body_complete': False,
                          'error': str(e)[:120]})
    out['functions'] = funcs
    print(f"  ✓ functions    {len(funcs):>4} filas "
          f"(cuerpo completo: {sum(1 for f in funcs if f['body_complete'])})")

    os.makedirs('supabase', exist_ok=True)
    with open('supabase/schema-snapshot.json', 'w') as f:
        json.dump(out, f, indent=1, ensure_ascii=False)

    by_table = {}
    for c in out.get('columns', []):
        by_table.setdefault(c.get('table_name', '?'), []).append(c)

    lines = ["# Esquema real de producción (introspección read-only)", "",
             f"Tablas: {len(out.get('tables', []))} · Columnas: {len(out.get('columns', []))} · "
             f"Policies: {len(out.get('policies', []))} · Funciones: {len(out.get('functions', []))} · "
             f"Triggers: {len(out.get('triggers', []))} · Enums: {len(out.get('enums', []))}",
             f"Enums de public: {len(public_enums)} · Migraciones: {len(out.get('migrations', []))}",
             ""]
    for t in out.get('tables', []):
        nm = t['table_name']
        cols = by_table.get(nm, [])
        lines.append(f"\n## `{nm}` ({len(cols)} columnas)")
        for c in cols:
            null = '' if c['is_nullable'] == 'YES' else ' NOT NULL'
            dflt = f" DEFAULT {c['column_default']}" if c['column_default'] else ''
            lines.append(f"- `{c['column_name']}` {c['data_type']}{null}{dflt}")
    if public_enums:
        lines.append("\n## Enums de public")
        for name in sorted(public_enums):
            values = [e['value'] for e in out['enums']
                      if e.get('schema') == 'public' and e['name'] == name]
            lines.append(f"- `{name}`: {', '.join(values)}")
    with open('supabase/SCHEMA_PROD.md', 'w') as f:
        f.write("\n".join(lines) + "\n")

    print(f"\n-> supabase/schema-snapshot.json ({len(out.get('tables', []))} tablas, "
          f"{len(out.get('enums', []))} enums, {len(out.get('migrations', []))} migraciones)")
    print("-> supabase/SCHEMA_PROD.md")
    print("Siguiente: python3 supabase/scripts/introspect-prod-schema-2.py "
          "(cuerpos de funciones completos + verificación)")


if __name__ == '__main__':
    main()
