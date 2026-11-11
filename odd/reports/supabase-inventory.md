# Supabase Database Steward: Read-Only Prerequisite Inventory & Execution Plan

## 1. Tool Inventory & MCP Capabilities
- **Available MCP Tools in Child Session:**
  - `mcp__codegraph` (`mcp__codegraph__codegraph_explore`)
  - `mcp__context7` (`mcp__context7__query_docs`, `mcp__context7__resolve_library_id`)
- **Direct Supabase MCP Server Status:**
  - Supabase MCP server tools (`mcp__supabase_*`, `execute_sql`, `list_tables`, etc.) are mounted exclusively in the parent orchestrator session and were not delegated into this subagent harness.
  - No direct remote MCP database query was executed from this child session; database inventory was derived from local repository schema analysis and git commit tracking.
  - Supabase CLI (`supabase`) is not in system PATH and external package installation is prohibited by guardrails (`no installs/downloads`).
- **Target Project Identity (Parent MCP Confirmed):**
  - Project Name: `dentiapp-online`
  - Project Ref: `hevqfjyimtjnxpxrxquy`
  - Engine: PostgreSQL 17 (ACTIVE_HEALTHY)
  - Scope: Test environment only (`si es de pruebas`).

---

## 2. Committed Migration Files & Exact Source SHAs

| Migration | Target Table / Object | Source Branch | Commit SHA | Blob SHA |
| :--- | :--- | :--- | :--- | :--- |
| **014** | `dental_procedures` (16 global seed procedures) | `feat/planes-tratamiento-catalogo` | `3b786a488d1fe8d365a6fa9dcad34fe49843f840` | `36fd4b59655b4c42f6c0f3a69037608158453573` |
| **015** | `treatment_plans`, `treatment_plan_items` | `feat/planes-tratamiento-presupuestos` | `a8d607926824815670cb19fcc86ee4d48243b775` | `7a3f0617e9becf3692c7e7d411520bd2f06e2751` |
| **016** | `clinical_evolutions`, `evolve_treatment_items_atomic` RPC | `feat/planes-tratamiento-evolucion` | `bd5151dac75173a27f194ad1392469b663c6c6f8` | `50ef65437ac8984e067635394ea958db9e22b468` |

---

## 3. Schema Definitions, Dependencies & Non-Destructive Assessment

1. **Migration 014 (`dental_procedures`):**
   - **Dependencies:** References `public.tenants(id) ON DELETE CASCADE`.
   - **Nullability & Global Templates:** Column `tenant_id` is nullable. Universal base procedures have `tenant_id = NULL`.
   - **Deterministic Seed:** 16 standard clinical procedures with fixed UUIDs (`d0000000-0000-4000-8000-000000000001` through `...0016`).
   - **Idempotency:** Uses `CREATE TABLE IF NOT EXISTS` and `ON CONFLICT (id) DO UPDATE SET ...`.
   - **RLS Policies:**
     - `SELECT`: `tenant_id IS NULL OR tenant_id IN (SELECT tenant_id FROM tenant_members WHERE user_id = auth.uid())`
     - `INSERT / UPDATE / DELETE`: `tenant_id IS NOT NULL AND tenant_id IN (...)`. Global templates cannot be deleted or modified by tenant members.

2. **Migration 015 (`treatment_plans`, `treatment_plan_items`):**
   - **Dependencies:** References `public.tenants(id)`, `public.patients(id)`.
   - **Composite FK Integrity:** `treatment_plans` enforces `UNIQUE (id, tenant_id)`. `treatment_plan_items` enforces composite FK `(plan_id, tenant_id) REFERENCES treatment_plans(id, tenant_id)` preventing cross-tenant leakage.
   - **Idempotency:** Uses `CREATE TABLE IF NOT EXISTS public.treatment_plans` and `CREATE TABLE IF NOT EXISTS public.treatment_plan_items`.
   - **RLS Policies:** Tenant-isolated for all operations.

3. **Migration 016 (`clinical_evolutions`, `evolve_treatment_items_atomic`):**
   - **Dependencies:** References `public.tenants(id)`, `public.patients(id)`, and plans from 015.
   - **Atomic RPC:** `evolve_treatment_items_atomic` defined with `SECURITY INVOKER`, running strictly under the authenticated caller's identity so Postgres evaluates RLS on underlying tables during the transaction.
   - **Idempotency:** Uses `CREATE TABLE IF NOT EXISTS public.clinical_evolutions` and `CREATE OR REPLACE FUNCTION public.evolve_treatment_items_atomic`.

*Conclusion on Schema Changes:* **No destructive changes (DROP TABLE, column truncations, or type rewrites) exist in 014, 015, or 016.** The migration chain is strictly additive and safe to apply in topological order: `014` -> `015` -> `016`.

---

## 4. Test Payload Prerequisites & Transaction Rollback Strategy

To establish valid functional and RLS proof on the active test project (`hevqfjyimtjnxpxrxquy`) without residual corruption:

1. **Two Fictional Tenants Fixture:**
   - `Tenant Alpha` (`id: t0000000-0000-4000-8000-000000000001`, `slug: test-alpha`)
   - `Tenant Beta` (`id: t0000000-0000-4000-8000-000000000002`, `slug: test-beta`)
   - Fictional authenticated users linked via `tenant_members`: `User Alpha` (member of Alpha only) and `User Beta` (member of Beta only).

2. **Atomic Test Execution Matrix:**
   - **Global Visibility:** `User Alpha` can query global procedures (`tenant_id IS NULL`, IDs `d0000000-0000-4000-8000-000000000001..16`).
   - **Global Write Guard:** `User Alpha` attempting `UPDATE dental_procedures SET base_price = 999 WHERE id = 'd0000000-0000-4000-8000-000000000001'` returns 0 rows / fails RLS.
   - **Cross-Tenant Isolation:** `User Beta` attempting to query or link `treatment_plans` or `treatment_plan_items` from `Tenant Alpha` receives 0 rows / permission denied.
   - **Clinical RPC Execution:** `User Alpha` executes `evolve_treatment_items_atomic` on `Tenant Alpha`'s items -> succeeds, records evolution, updates item statuses to `completed`, and recalculates totals.
   - **RPC Cross-Tenant Rejection:** `User Beta` executing `evolve_treatment_items_atomic` on `Tenant Alpha`'s plan -> raises exception / RLS blocked.

3. **Rollback Guarantee:**
   - All fixture assertions run within a single SQL transaction block (`BEGIN ... ROLLBACK`) or an isolated test teardown function, ensuring zero test artifacts linger in the database.
   - **Service-role bypass is strictly prohibited** for RLS evaluation; queries run under impersonated/authenticated session roles (`SET LOCAL ROLE authenticated; SET LOCAL "request.jwt.claim.sub" = '<user_id>'`).

---

## 5. Limitations & Execution Proposal
- **Limitations:** Live remote execution requires the parent orchestrator's mounted Supabase MCP tools (`execute_sql`).
- **Next Step:** Awaiting parent orchestrator frozen commit authorization to apply the additive migrations `014` -> `015` -> `016` and run the rollback-guaranteed RLS verification matrix.
