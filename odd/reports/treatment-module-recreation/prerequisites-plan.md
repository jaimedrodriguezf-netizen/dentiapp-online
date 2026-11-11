# Treatment Module Recreation: Prerequisites Plan & Resolution Status

## 1. Prerequisites Metadata Query Execution & Results
- **Artifact:** `odd/reports/treatment-module-recreation/prerequisites-query.sql`
- **Executed By:** Parent orchestrator on live project `dentiapp-online` (`hevqfjyimtjnxpxrxquy`).
- **Decoded Evidence Path:** `/home/jaime/projects/dentiapp-online/odd/reports/treatment-recreation-metadata-decoded.json`
- **Key Findings from Evidence:**
  1. `public.tenants`: Authenticated role possesses full CRUD privileges and column-level `UPDATE` grants on `storage_bytes`. Trigger `protect_tenant_critical_fields` allows updating `storage_bytes` while guarding `plan`, `slug`, `id`, and `created_at`.
  2. `public.patients`: Schema consists of `id`, `tenant_id`, `first_name`, `last_name`, `cedula`, `birth_date`, `gender`, `phone`, `email`, `address`, `emergency_contact`, `emergency_phone`, `status`, and `observations`. No `document_type` or `document_number` columns exist.
  3. `public.tenant_members`: Confirmed role `'doctor'` is valid under check constraint `role = ANY(ARRAY['supervisor', 'admin', 'doctor', 'nurse', 'receptionist'])`.
  4. `public.profiles`: Schema is absent; no fixture writes to profiles.
  5. `fixture_collision_summary`: Confirmed `has_any_collision: false`. Planned fixture UUIDs, slugs, emails, and cedulas do not collide with any pre-existing records.
  6. Shared function `update_storage_bytes`: OID 18460, owned by `postgres`, `SECURITY INVOKER`, preserved without alteration and re-attached to `treatment_plans`.

---

## 2. Completed Resolution of All 6 Findings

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

## 3. Current Task & Delivery Status
- **Rehearsal Script:** Ready at `odd/reports/treatment-module-recreation/rehearsal.sql`.
- **Recreation DDL:** Ready at `odd/reports/treatment-module-recreation/recreation-ddl.sql`.
- **Acceptance Test:** Ready at `supabase/tests/treatment_module_recreation_acceptance.sql`.
- **Remote DB Status:** Zero remote SQL executed by subagent. Awaiting parent orchestrator relay of the rehearsal script.
- **Task Status:** Task `T7` remains `in_progress`.
