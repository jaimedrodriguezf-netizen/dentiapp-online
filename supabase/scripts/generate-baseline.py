#!/usr/bin/env python3
"""
Genera la migración baseline desde la introspección de producción.

Fuente única de verdad: supabase/schema-snapshot.json (introspección read-only
del esquema real). No consulta la base: solo transforma ese JSON en DDL.

Uso:
    python3 supabase/scripts/generate-baseline.py
    python3 supabase/scripts/generate-baseline.py --snapshot X.json --output Y.sql

Orden de emisión (respeta dependencias):
    1. enums de public
    2. tablas (columnas, defaults, NOT NULL, PK, UNIQUE, CHECK)
    3. índices que no respaldan una constraint
    4. funciones (cuerpo tal cual lo devuelve pg_get_functiondef)
    5. triggers (definición tal cual la devuelve pg_get_triggerdef)
    6. ENABLE ROW LEVEL SECURITY
    7. policies (DROP + CREATE para poder reaplicar)
    8. FOREIGN KEY al final (tolera dependencias circulares)

Idempotente: CREATE ... IF NOT EXISTS, CREATE OR REPLACE, DROP IF EXISTS.
Nada se inventa: si el snapshot no trae un dato, el bloque se omite y se deja
un comentario en el SQL. Lo que falta se reporta en el runbook/README.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DEFAULT_SNAPSHOT = os.path.join(REPO, "supabase", "schema-snapshot.json")
DEFAULT_OUTPUT = os.path.join(REPO, "supabase", "migrations", "000_baseline.sql")

IDENT_RE = re.compile(r"^[a-z_][a-z0-9_]*$")


def q(name: str) -> str:
    """Cita un identificador. Siempre con comillas dobles: es seguro y explícito."""
    return '"' + name.replace('"', '""') + '"'


def table_ref(schema: str, name: str) -> str:
    return f"{q(schema)}.{q(name)}"


def col_type(column: dict) -> str:
    """Tipo SQL de la columna a partir de data_type/udt_name/typmod del snapshot."""
    dtype = column.get("data_type") or ""
    udt = column.get("udt_name") or ""
    collation = column.get("collation_name")
    if dtype == "ARRAY":
        # udt_name viene con el prefijo interno de array (`_text` -> text[]).
        base = udt[1:] if udt.startswith("_") else udt
        typ = f"{base}[]"
    elif dtype in ("character varying", "character"):
        length = column.get("character_maximum_length")
        typ = f"{dtype}({length})" if length else dtype
    elif dtype == "numeric":
        precision = column.get("numeric_precision")
        scale = column.get("numeric_scale")
        typ = f"numeric({precision},{scale if scale is not None else 0})" \
            if precision else "numeric"
    elif dtype in ("USER-DEFINED", "DOMAIN") and udt:
        typ = udt
    else:
        typ = dtype
    if collation:
        typ += f" COLLATE {q(collation)}"
    return typ


def col_definition(column: dict) -> str:
    """Columna completa: tipo, GENERATED/IDENTITY, NOT NULL y DEFAULT."""
    name = q(column["column_name"])
    typ = col_type(column)
    if (column.get("is_generated") or "NEVER") != "NEVER":
        expr = column.get("generation_expression")
        if not expr:
            raise SystemExit(
                f"{column['table_name']}.{column['column_name']}: generated sin expresión; "
                "no se genera DDL aproximado.")
        return f"  {name} {typ} GENERATED ALWAYS AS ({expr}) STORED"
    if (column.get("is_identity") or "NO") == "YES":
        # information_schema no trae las opciones de secuencia de la identity.
        raise SystemExit(
            f"{column['table_name']}.{column['column_name']}: columna IDENTITY; el snapshot "
            "no trae las opciones de secuencia. Parando para no aproximar.")
    piece = f"  {name} {typ}"
    if column.get("is_nullable") == "NO":
        piece += " NOT NULL"
    if column.get("column_default") is not None:
        piece += f" DEFAULT {column['column_default']}"
    return piece


def parse_roles(roles: str) -> list[str]:
    """`{authenticated,service_role}` -> ['authenticated', 'service_role']."""
    inner = (roles or "").strip()
    if inner.startswith("{") and inner.endswith("}"):
        inner = inner[1:-1]
    if not inner:
        return ["public"]
    out = []
    for raw in inner.split(","):
        raw = raw.strip().strip('"')
        if raw:
            out.append(raw)
    return out or ["public"]


def role_list(roles: list[str]) -> str:
    # PUBLIC es una pseudo-rol: citarlo cambiaría el significado.
    return ", ".join(r if r.lower() == "public" else q(r) for r in roles)


def emit(snapshot: dict) -> str:
    tables = snapshot.get("tables") or []
    columns = snapshot.get("columns") or []
    constraints = snapshot.get("constraints") or []
    indexes = snapshot.get("indexes") or []
    functions = snapshot.get("functions") or []
    triggers = snapshot.get("triggers") or []
    rls = snapshot.get("rls") or []
    policies = snapshot.get("policies") or []
    enums = snapshot.get("enums") or []

    table_names = [t["table_name"] for t in tables]
    table_set = set(table_names)

    cols_by_table: dict[str, list[dict]] = {t: [] for t in table_names}
    for c in columns:
        if c.get("table_name") in table_set:
            cols_by_table[c["table_name"]].append(c)

    # Constraints agrupadas por tabla y tipo. p=PKey, u=UNIQUE, c=CHECK, f=FK.
    by_table = {t: {"p": [], "u": [], "c": [], "f": []} for t in table_names}
    for con in constraints:
        t = con.get("table_name")
        if t in by_table and con.get("type") in by_table[t]:
            by_table[t][con["type"]].append(con)

    # Índices que respaldan una PK/UNIQUE se omiten: la constraint ya los crea.
    constraint_index_names = {
        con["name"] for con in constraints if con.get("type") in ("p", "u")
    }

    out: list[str] = []
    w = out.append

    w("-- ============================================================================")
    w("-- 000_baseline.sql — esquema public de DentiApp, generado desde el snapshot")
    w("-- ============================================================================")
    w("-- GENERADO. No editar a mano: regenerar con")
    w("--   python3 supabase/scripts/generate-baseline.py")
    w("--")
    w("-- Fuente: supabase/schema-snapshot.json (introspección read-only de producción).")
    w("-- Sustituye a supabase/scripts/initialize-dentiapp-schema.sql y es el punto de")
    w("-- partida de las migraciones 001–014 (ver supabase/README.md, adopción).")
    w("--")
    w(f"-- Contenido del snapshot: {len(tables)} tablas · {len(columns)} columnas · "
      f"{len(constraints)} constraints · {len(indexes)} índices ·")
    w(f"--   {len(policies)} policies · {len(functions)} funciones · "
      f"{len(triggers)} triggers · {len(enums)} enums.")
    w("--")
    w("-- LIMITACIONES DEL SNAPSHOT (no hay de dónde sacarlo en el JSON; ver README):")
    w("--   · No hay enums en public en el snapshot: no se emite ningún CREATE TYPE.")
    w("--   · No vienen grants, COMMENT ON ni el estado de las extensiones.")
    w("--   · Si apareciera una columna identity/generated sin datos suficientes, el")
    w("--     generador aborta en vez de aproximar.")
    w("-- ============================================================================")
    w("")
    w("SET search_path TO public, pg_catalog;")
    w("")
    w("CREATE SCHEMA IF NOT EXISTS public;")
    w("")

    # --- 1. enums de public ---------------------------------------------------
    w("-- ----------------------------------------------------------------------------")
    w("-- 1. Enums de public")
    w("-- ----------------------------------------------------------------------------")
    public_enums: dict[tuple[str, str], list[dict]] = {}
    for e in enums:
        if e.get("schema") == "public":
            public_enums.setdefault((e["schema"], e["name"]), []).append(e)
    if not public_enums:
        w("-- El snapshot no contiene enums en el esquema public: no hay CREATE TYPE que emitir.")
        w("-- (Los 47 enums introspeccionados pertenecen a auth/storage/realtime, que gestiona")
        w("--  Supabase; ver supabase/README.md, limitaciones conocidas.)")
    for (schema, name), values in sorted(public_enums.items()):
        labels = ", ".join("'" + v["value"].replace("'", "''") + "'"
                           for v in sorted(values, key=lambda x: x["sort"]))
        w("DO $$")
        w("BEGIN")
        w(f"  CREATE TYPE {table_ref(schema, name)} AS ENUM ({labels});")
        w("EXCEPTION WHEN duplicate_object THEN NULL;")
        w("END $$;")
    w("")

    # --- 2. tablas ------------------------------------------------------------
    w("-- ----------------------------------------------------------------------------")
    w("-- 2. Tablas (columnas, defaults, NOT NULL, PK, UNIQUE, CHECK)")
    w("-- ----------------------------------------------------------------------------")
    w("-- Las FOREIGN KEY se agregan en el bloque 8 para tolerar ciclos.")
    for t in sorted(table_names):
        w("")
        w(f"CREATE TABLE IF NOT EXISTS {table_ref('public', t)} (")
        parts: list[str] = []
        for c in sorted(cols_by_table[t], key=lambda x: x["ordinal_position"]):
            parts.append(col_definition(c))
        for con in sorted(by_table[t]["p"] + by_table[t]["u"] + by_table[t]["c"],
                          key=lambda x: (x["type"], x["name"])):
            parts.append(f"  CONSTRAINT {q(con['name'])} {con['definition']}")
        w(",\n".join(parts))
        w(");")
    w("")

    # --- 3. índices -----------------------------------------------------------
    w("-- ----------------------------------------------------------------------------")
    w("-- 3. Índices (los que respaldan PK/UNIQUE ya los creó la constraint)")
    w("-- ----------------------------------------------------------------------------")
    emitted = 0
    for idx in indexes:
        name = idx["indexname"]
        if name in constraint_index_names:
            continue
        definition = idx["indexdef"]
        definition = re.sub(r"^CREATE UNIQUE INDEX (?!IF NOT EXISTS)", 
                            "CREATE UNIQUE INDEX IF NOT EXISTS ", definition)
        definition = re.sub(r"^CREATE INDEX (?!IF NOT EXISTS)",
                            "CREATE INDEX IF NOT EXISTS ", definition)
        w(definition + ";")
        emitted += 1
    w(f"-- {emitted} índices emitidos; {len(indexes) - emitted} respaldan constraints.")
    w("")

    # --- 4. funciones ---------------------------------------------------------
    w("-- ----------------------------------------------------------------------------")
    w("-- 4. Funciones (cuerpo verbatim de pg_get_functiondef)")
    w("-- ----------------------------------------------------------------------------")
    for f in sorted(functions, key=lambda x: (x["name"], x.get("args") or "")):
        definition = (f.get("definition") or "").rstrip()
        if not f.get("body_complete") or not definition:
            w(f"-- ⚠ {f['name']}({f.get('args') or ''}): el snapshot no trae el cuerpo completo;"
              " se omite (no se inventa DDL).")
            continue
        w("")
        w(f"-- {f['name']}({f.get('args') or ''}) RETURNS {f.get('returns')}"
          f"{' SECURITY DEFINER' if f.get('security_definer') else ''}")
        w(definition + ";")
    w("")

    # --- 5. triggers ----------------------------------------------------------
    w("-- ----------------------------------------------------------------------------")
    w("-- 5. Triggers (definición verbatim de pg_get_triggerdef)")
    w("-- ----------------------------------------------------------------------------")
    for trg in sorted(triggers, key=lambda x: (x["table_name"], x["name"])):
        definition = (trg.get("definition") or "").rstrip()
        if not definition:
            w(f"-- ⚠ trigger {trg['name']} en {trg['table_name']}: sin definición en el snapshot.")
            continue
        w(f"DROP TRIGGER IF EXISTS {q(trg['name'])} ON {table_ref('public', trg['table_name'])};")
        w(definition + ";")
    w("")

    # --- 6. RLS ---------------------------------------------------------------
    w("-- ----------------------------------------------------------------------------")
    w("-- 6. Row Level Security")
    w("-- ----------------------------------------------------------------------------")
    rls_by_table = {r["table_name"]: r for r in rls}
    enabled = 0
    for t in sorted(table_names):
        row = rls_by_table.get(t)
        if row and row.get("relrowsecurity"):
            w(f"ALTER TABLE {table_ref('public', t)} ENABLE ROW LEVEL SECURITY;")
            enabled += 1
        if row and row.get("relforcerowsecurity"):
            w(f"ALTER TABLE {table_ref('public', t)} FORCE ROW LEVEL SECURITY;")
    w(f"-- {enabled} tablas con RLS activado.")
    w("")

    # --- 7. policies ----------------------------------------------------------
    w("-- ----------------------------------------------------------------------------")
    w("-- 7. Policies (DROP + CREATE: reaplicable)")
    w("-- ----------------------------------------------------------------------------")
    for pol in sorted(policies, key=lambda x: (x["tablename"], x["policyname"])):
        t = pol["tablename"]
        name = pol["policyname"]
        permissive = "AS RESTRICTIVE" if str(pol.get("permissive", "")).upper() == "RESTRICTIVE" \
            else "AS PERMISSIVE"
        cmd = (pol.get("cmd") or "ALL").upper()
        w(f"DROP POLICY IF EXISTS {q(name)} ON {table_ref('public', t)};")
        line = (f"CREATE POLICY {q(name)} ON {table_ref('public', t)} {permissive} "
                f"FOR {cmd} TO {role_list(parse_roles(pol.get('roles')))}")
        # pg_policies devuelve la expresión sin paréntesis externos (a veces `true`).
        if pol.get("qual"):
            line += f" USING ({pol['qual']})"
        if pol.get("with_check"):
            line += f" WITH CHECK ({pol['with_check']})"
        w(line + ";")
    w("")

    # --- 8. foreign keys ------------------------------------------------------
    w("-- ----------------------------------------------------------------------------")
    w("-- 8. Foreign keys (al final: tolera dependencias circulares)")
    w("-- ----------------------------------------------------------------------------")
    fk_count = 0
    for t in sorted(table_names):
        for con in sorted(by_table[t]["f"], key=lambda x: x["name"]):
            w(f"ALTER TABLE {table_ref('public', t)} DROP CONSTRAINT IF EXISTS {q(con['name'])};")
            w(f"ALTER TABLE {table_ref('public', t)} ADD CONSTRAINT {q(con['name'])} "
              f"{con['definition']};")
            fk_count += 1
    w(f"-- {fk_count} foreign keys agregadas.")
    w("")

    return "\n".join(out)


def main() -> int:
    parser = argparse.ArgumentParser(description="Genera 000_baseline.sql desde el snapshot.")
    parser.add_argument("--snapshot", default=DEFAULT_SNAPSHOT)
    parser.add_argument("--output", default=DEFAULT_OUTPUT)
    args = parser.parse_args()

    with open(args.snapshot, encoding="utf-8") as fh:
        snapshot = json.load(fh)

    sql = emit(snapshot)
    with open(args.output, "w", encoding="utf-8") as fh:
        fh.write(sql)

    print(f"✓ {os.path.relpath(args.output, REPO)} ({len(sql.splitlines())} líneas)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
