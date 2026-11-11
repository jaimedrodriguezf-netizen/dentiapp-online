# Treatment Module Recreation Execution Plan

## 1. Context & Scope
- **Human Explicit Decision:** *"la base de dtos es antigua no siver puede eliminar los datos sin ningun problema"*
- **Selected Scope:** *"Recrear solo el módulo de tratamientos"* on target project `dentiapp-online` (ref: `hevqfjyimtjnxpxrxquy`, PostgreSQL 17).
- **Target Objects Recreated:**
  1. `public.dental_procedures` (with 16 deterministic global seed procedures)
  2. `public.treatment_plans` (composite key with tenant, financial totals, status checks)
  3. `public.treatment_plan_items` (composite FK to plan+tenant, area types, surfaces, financials)
  4. `public.clinical_evolutions` (coherence trigger, item IDs jsonb, date, doctor)
  5. RPC `public.evolve_treatment_items_atomic` (atomic completion, recalculated financials, `SECURITY INVOKER`, using `pg_catalog.btrim`)
- **Preserved Schema:** Auth (`auth.users`), `tenants`, `tenant_members`, `patients`, `dental_records`, files/storage, and other clinical modules. Shared storage trigger `trg_storage_treatment_plans` calling `public.update_storage_bytes()` is re-attached without modifying shared function bodies.

---

## 2. Canonical Source Branch Commits & SHAs

| Module | Source Branch | Commit SHA | Blob SHA |
| :--- | :--- | :--- | :--- |
| **Catalog (014)** | `feat/planes-tratamiento-catalogo` | `3b786a488d1fe8d365a6fa9dcad34fe49843f840` | `36fd4b59655b4c42f6c0f3a69037608158453573` |
| **Budgets (015)** | `feat/planes-tratamiento-presupuestos` | `81a2bdc19bcf746be24541f8a042adb415438849` | `7a3f0617e9becf3692c7e7d411520bd2f06e2751` |
| **Evolution (016)**| `feat/planes-tratamiento-evolucion` | `b3784237faf48cfd967c06da3c3d4a37a588a332` | `50ef65437ac8984e067635394ea958db9e22b468` |
| **Odontogram** | `feat/planes-tratamiento-odonto` | `a757168ce941916c459f12d79fbe8fb07ac3f71f` | (Component-only, no extra DDL) |

---

## 3. Tool Inventory & MCP Capabilities
- **Child Session:** No direct Supabase MCP tools or CLI access. Parent orchestrator holds the active Supabase connection (`list_projects` / `execute_sql`).
- **Relay Mechanism:** The child authored pure, self-contained SQL payloads that the parent orchestrator relays via MCP `execute_sql`.
- **Preflight Inspection:** Preflight query is completely read-only (`SELECT jsonb_pretty(...)`), using dynamic catalog reflection (`to_regclass`, `query_to_xml`) so it runs without syntax error regardless of whether target tables exist.

---

## 4. Execution Sequence & Guardrails

### Phase A: Preflight Inspection
- File: `odd/reports/treatment-module-recreation/preflight-query.sql`
- Parent runs preflight via MCP `execute_sql`.
- Verifies exact table existence, row counts (expected: 0 in test db), foreign keys, triggers, dependent views, and shared functions (`update_storage_bytes`).

### Phase B: Guarded Recreation DDL
- File: `odd/reports/treatment-module-recreation/recreation-ddl.sql`
- Wrapped in `BEGIN ... COMMIT`.
- Drops target tables with `RESTRICT` in reverse dependency order:
  `clinical_evolutions` -> `treatment_plan_items` -> `treatment_plans` -> `dental_procedures`.
  If any unforeseen view or foreign key from an external module points to these tables, `RESTRICT` causes an immediate abort, failing closed.
- Creates the 4 canonical tables with proper indexes, constraints, and RLS policies.
- Inserts the 16 deterministic seed procedures (`d0000000-0000-4000-8000-000000000001` through `...0016`).
- Creates `evolve_treatment_items_atomic` RPC with `SECURITY INVOKER` and `btrim`.
- Conditionally attaches `trg_storage_treatment_plans` to `treatment_plans`.

### Phase C: Acceptance Verification Suite
- File: `supabase/tests/treatment_module_recreation_acceptance.sql`
- Executed inside `BEGIN ... ROLLBACK` using authentic PostgreSQL `authenticated` role and JWT sub claims (`auth.uid()`).
- Covers 8 verification assertions:
  1. Global procedure visibility and write-protection (0 rows updated on global templates).
  2. Plan and item creation with financial calculation trigger.
  3. Multi-tenant isolation (User B cannot see or link to Tenant A records).
  4. RPC rejection on cross-tenant call.
  5. RPC rejection on tampered / foreign doctor ID.
  6. RPC rejection on empty clinical notes.
  7. Atomic evolution execution: item status -> completed, plan status -> in_progress, progress -> 50%, total_completed -> 31.50, evolution record created.
  8. RPC rejection on re-evolving already completed items.
- Transaction rollback guarantees zero test data left behind.

---

## 5. Artifact Status Summary
- Preflight Artifact: `odd/reports/treatment-module-recreation/preflight-query.sql` (Ready)
- Recreation DDL Artifact: `odd/reports/treatment-module-recreation/recreation-ddl.sql` (Ready)
- Acceptance Test Artifact: `supabase/tests/treatment_module_recreation_acceptance.sql` (Ready)
- Task/Log Record: `odd/tasks/planes-tratamiento.md` (Updated with L6 and T7)
