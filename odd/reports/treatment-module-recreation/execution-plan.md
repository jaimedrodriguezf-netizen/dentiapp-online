# Treatment Module Clean Recreation: Execution Plan & Verified Artifacts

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

## 3. Live Metadata Evidence Analysis (`treatment-recreation-metadata-decoded.json`)

1. **`public.tenants`:**
   - Authenticated role has CRUD privileges (`select: true, insert: true, update: true, delete: true`).
   - Column `storage_bytes` has update privilege for authenticated users.
   - RLS enabled (`relrowsecurity = true`), not forced.
   - Trigger `protect_tenant_critical_fields` allows updating `storage_bytes` while guarding `plan`, `slug`, `id`, and `created_at`.
   - Result: `update_storage_bytes()` execution succeeds under authentic `authenticated` role.
2. **`public.patients`:**
   - Real schema has: `id`, `tenant_id`, `first_name`, `last_name`, `cedula`, `birth_date`, `gender`, `phone`, `email`, `address`, `status`, `observations`.
   - No `document_type` or `document_number` columns exist.
   - Trigger `enforce_patient_limit` checks plan limits. Fictional tenant with count 0 is below limit.
3. **`auth.users` & `public.tenant_members`:**
   - Valid role `doctor` confirmed by constraint `CHECK (role = ANY (ARRAY['supervisor', 'admin', 'doctor', 'nurse', 'receptionist']))`.
   - `public.profiles` table is absent in database; no writes to profiles.
4. **Collision Probes:**
   - `has_any_collision: false`. Planned fixture UUIDs (`1000...`, `2000...`, `a000...`, `b000...`, `c000...`, `e000...`, `f000...`), slugs, emails, and cedulas do not collide with any pre-existing records.
5. **Shared Function `update_storage_bytes`:**
   - OID 18460, owned by `postgres`, `SECURITY INVOKER`.
   - Attached to `dental_records`, `odontogram_teeth`, `periodontograms`, and `treatment_plans`.
   - Preserved without modification; re-attached via `trg_storage_treatment_plans`.

---

## 4. Completed Resolution of All 6 Findings

1. **Direct Evolution INSERT / UPDATE Integrity:**
   - Enforced by trigger `trg_check_clinical_evolutions_coherence`:
     - Checks `NEW.doctor_id = auth.uid()` in interactive sessions.
     - Checks `pg_catalog.btrim(NEW.notes) != ''`.
     - Validates that every ID in `NEW.item_ids` belongs to `NEW.plan_id` and `NEW.tenant_id`.
     - Validates tenant and patient relational coherence.
2. **Item Discount Precedence & Recomputation:**
   - Explicit `discount_amount` is respected and derives percentage; explicit `discount_percent` calculates amount.
   - Out-of-bounds percentage (`< 0` or `> 100`) and amount exceeding price throw `check_violation` with exact error messages.
3. **Candidate DDL Body Alignment:**
   - `rehearsal.sql` and `recreation-ddl.sql` share the exact identical candidate DDL body. Both update `total_cost = total` keeping the consumer-consumed column in sync with `total`.
4. **Elimination of False Passes:**
   - Negative assertions catch specific SQLSTATEs (`check_violation`, `insufficient_privilege`, `foreign_key_violation`) and assert exact error messages.
   - Assert exact 16 seed rows (`COUNT(*) = 16`).
   - Assert persisted clinical evolution row count (1) and `item_ids` contents.
5. **Safe Plain Fixtures Setup:**
   - Asserts zero pre-existing collisions before setup.
   - Plain `INSERT` statements without `ON CONFLICT DO NOTHING`.
   - Asserts storage counter delta on fixture tenant and verifies unrelated tenant storage counter stability.
6. **Consumer Contract Adherence:**
   - `treatment_plans` retains `total_cost`, `items`, `description`, and `dentist_id` required by budgets `actions.ts`.
   - `evolve_treatment_items_atomic` returns `{ evolution, updated_item_ids, plan_financials }` required by evolution `actions.ts`.

---

## 5. Artifact Manifest

| Artifact | Repository Path | Purpose |
| :--- | :--- | :--- |
| **Prerequisites Query** | `odd/reports/treatment-module-recreation/prerequisites-query.sql` | Executed live query gathering catalog metadata |
| **Standalone Rehearsal Script** | `odd/reports/treatment-module-recreation/rehearsal.sql` | Candidate DDL + Fixtures + 13 Tests + `ROLLBACK;` |
| **Guarded Recreation DDL** | `odd/reports/treatment-module-recreation/recreation-ddl.sql` | Guarded DDL (`BEGIN ... COMMIT;`) |
| **Acceptance Suite** | `supabase/tests/treatment_module_recreation_acceptance.sql` | Post-apply transactional test suite |
| **Prerequisites Plan** | `odd/reports/treatment-module-recreation/prerequisites-plan.md` | Preflight analysis and defect log |
| **Feature Document** | `odd/tasks/planes-tratamiento.md` | Task & Log tracking (`L6`, `T7`) |

---

## 6. Execution Instructions for Parent Orchestrator
1. **Relay Rehearsal (`odd/reports/treatment-module-recreation/rehearsal.sql`):**
   - Run via Supabase MCP `execute_sql` on project `hevqfjyimtjnxpxrxquy`.
   - Runs candidate DDL, tests all 13 assertions, and rolls back cleanly (zero permanent mutations).
2. **Relay Guarded DDL (`odd/reports/treatment-module-recreation/recreation-ddl.sql`):**
   - Once rehearsal returns 100% success, run via Supabase MCP `execute_sql` to execute the permanent clean recreation.
3. **Relay Post-Apply Acceptance (`supabase/tests/treatment_module_recreation_acceptance.sql`):**
   - Run via Supabase MCP `execute_sql` to verify ongoing post-recreation operational integrity.
