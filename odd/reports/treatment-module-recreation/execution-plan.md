# Treatment Module Clean Recreation: Execution Plan & Corrected Artifacts

## 1. Context & Scope
- **Human Explicit Decision:** *"la base de dtos es antigua no siver puede eliminar los datos sin ningun problema"*
- **Selected Scope:** *"Recrear solo el módulo de tratamientos"* on target project `dentiapp-online` (ref: `hevqfjyimtjnxpxrxquy`, PostgreSQL 17).
- **Target Objects Recreated:**
  1. `public.dental_procedures` (16 global seed procedures with deterministic UUIDs)
  2. `public.treatment_plans` (composite key with tenant, patient coherence trigger, modern financials + consumer columns: `total_cost`, `items`, `description`, `dentist_id`)
  3. `public.treatment_plan_items` (composite FK to plan+tenant, area types, surfaces, strict financial trigger)
  4. `public.clinical_evolutions` (composite FK to plan+tenant, relational coherence trigger, doctor identity check)
  5. RPC `public.evolve_treatment_items_atomic` (enforces `p_doctor_id = auth.uid()`, locks rows, uses `pg_catalog.btrim`, and returns structured `{evolution, updated_item_ids, plan_financials}`)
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

## 3. Findings Resolved in this Correction Cycle

1. **Syntactically Valid Hex UUIDs & Authentic Patient Schema:**
   - Fixture UUID literals now use strictly valid hex characters `[0-9a-fA-F]`.
   - Distinct UUIDs for Auth Users (`a000...`, `b000...`), Tenant Members (`c000...`), Tenants (`1000...`, `2000...`), and Patients (`e000...`).
   - Patient fixtures match actual database schema (`first_name`, `last_name`, `cedula`, `tenant_id`, `status`), omitting nonexistent `document_type`/`document_number`.

2. **Consumer-Aligned RPC Signature & Structured Response:**
   - RPC `evolve_treatment_items_atomic` returns the exact structured payload expected by `evolution` consumer `actions.ts` (lines 164–166):
     ```json
     {
       "success": true,
       "evolution": { ... },
       "updated_item_ids": [ ... ],
       "plan_financials": { "total_completed": ..., "progress_percent": ..., "status": ... }
     }
     ```
   - Enforces `auth.uid() IS NOT NULL` and `p_doctor_id = auth.uid()` to prevent doctor impersonation.
   - Locks both plan and item rows (`FOR UPDATE`) before evaluating counts or status.
   - Uses schema-qualified `pg_catalog.btrim`.
   - Permissions revoked from `PUBLIC` and `anon`; granted to `authenticated`.

3. **Database-Level Integrity Enforced via Triggers & Composite Foreign Keys:**
   - Trigger `trg_check_treatment_plan_coherence` on `treatment_plans`: blocks any insert/update if the patient belongs to another tenant.
   - Composite FK `(plan_id, tenant_id) REFERENCES treatment_plans(id, tenant_id)` on both `treatment_plan_items` and `clinical_evolutions`.
   - Trigger `trg_check_clinical_evolutions_coherence` on `clinical_evolutions`: validates patient, plan, tenant, and doctor tenant membership.

4. **Shared Storage Trigger Preservation:**
   - Conditionally re-attaches `trg_storage_treatment_plans` on `treatment_plans` if `public.update_storage_bytes` exists, without modifying the shared function body.

5. **Budgets Consumer Query Compatibility:**
   - `treatment_plans` incorporates the columns selected and written by `budgets` actions (`actions.ts` lines 77, 148, 330–341):
     `total_cost`, `items`, `description`, and `dentist_id` (foreign key to `public.tenant_members(id)`).
   - Preserves modern financials (`subtotal`, `total_discount`, `total`, `total_completed`, `total_paid`, `balance`, `progress_percent`) and avoids legacy bidirectional triggers.

6. **Rigorous Rehearsal & Acceptance Suite:**
   - No `WHEN OTHERS` masks; exact error messages verified.
   - Out-of-bounds discount percentages (`< 0` or `> 100`) and discount amounts exceeding item price are rejected with explicit exceptions.
   - Standalone `rehearsal.sql` allows the parent to run a complete rehearsal of the candidate DDL + fixtures + assertions with an unconditional `ROLLBACK` (zero permanent changes).

7. **Preflight Metadata Decoder Corrections:**
   - Fixed trigger timing decoder bitmask (`BEFORE` when `(tgtype & 2) != 0`, `INSTEAD_OF` when `(tgtype & 64) != 0`, else `AFTER`).
   - Fixed `PUBLIC` role representation: when `polroles = '{0}'::oid[]`, correctly labels role as `'PUBLIC'` instead of resolving to null.

---

## 4. Artifact Manifest

| Artifact | Repository Path | Purpose |
| :--- | :--- | :--- |
| **Preflight Query** | `odd/reports/treatment-module-recreation/preflight-query.sql` | Read-only dynamic metadata query |
| **Rehearsal Script** | `odd/reports/treatment-module-recreation/rehearsal.sql` | Real DDL + Fixtures + 11 Tests + `ROLLBACK` |
| **Recreation DDL** | `odd/reports/treatment-module-recreation/recreation-ddl.sql` | Guarded DDL (`BEGIN ... COMMIT`) |
| **Acceptance Suite** | `supabase/tests/treatment_module_recreation_acceptance.sql` | Transactional acceptance test suite |
| **Feature Document** | `odd/tasks/planes-tratamiento.md` | Task & Log tracking (`L6`, `T7`) |

---

## 5. Execution Instructions for Parent Orchestrator
1. **Step 1 (Preflight):** Run `odd/reports/treatment-module-recreation/preflight-query.sql` via Supabase MCP `execute_sql`.
2. **Step 2 (Rehearsal):** Run `odd/reports/treatment-module-recreation/rehearsal.sql` via Supabase MCP `execute_sql`.
   - Confirms that the candidate DDL, fixtures, triggers, RLS policies, and RPC pass all 11 assertions against live Postgres 17 without altering any table permanently (ends in `ROLLBACK;`).
3. **Step 3 (Guarded DDL):** After successful rehearsal, run `odd/reports/treatment-module-recreation/recreation-ddl.sql` via Supabase MCP `execute_sql` to apply the permanent clean recreation.
4. **Step 4 (Final Acceptance):** Run `supabase/tests/treatment_module_recreation_acceptance.sql` via Supabase MCP `execute_sql` to confirm post-DDL operational integrity.
