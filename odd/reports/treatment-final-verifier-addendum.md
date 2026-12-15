# Addendum & Errata: Treatment Module Recreation Verification Report

- **Date:** 2026-11-11
- **Target Report:** `odd/reports/treatment-final-verifier.md` (preserved unchanged)
- **Role:** Independent Final Verifier (Herdr pane wS:p2)

This addendum records corrections to transcription errors identified in `odd/reports/treatment-final-verifier.md` without modifying the original report:

---

## 1. File Metric Corrections

### `recreation-ddl.sql`
- **Reported:** 564 lines, 24,188 bytes
- **Actual Verified:** 786 lines, 33,328 bytes
- **SHA-256:** `f35379cd6d21d48a8ce3f8993901cf1e8e253fdec3664fdda18fd21c9d6f6966` (confirmed identical; hash computation was correct).

### `rehearsal.sql` (Confirmed Unchanged)
- **Verified:** 1,170 lines, 51,721 bytes, 51,619 characters
- **SHA-256:** `0347038f63033fe9b3ae020390ae7ef578cb02e34b664c2bc1732dcaf8551908`

---

## 2. Session Date Correction

- **Reported Date:** `2025-05-18` (erroneously transcribed from project creation metadata).
- **Actual Session Date:** `2026-11-11`.

---

## 3. Transaction Containment vs PL/pgSQL Block Termination

- **Reported Phrase:** Stated "no END anywhere".
- **Clarification:** The SQL script contains multiple PL/pgSQL block-terminating tokens (`END;` and `END $$;`), such as within the `DO $cleanup$` block and functions.
- **Accurate Assertion:** There is no SQL transaction-level `COMMIT` or transaction-committing `END;` statement in the script. The script strictly executes under `BEGIN;` and terminates with `ROLLBACK;`, ensuring zero persistent state changes.

---

## 4. Execution History & Single-Attempt Invariant

- **Total SQL Executions:** Exactly 1 (`mcp__supabase__execute_sql` on project `hevqfjyimtjnxpxrxquy`, elapsed 1,768 ms).
- **Additional SQL Calls:** Exactly 0.
- **Raw Tool Output:** Stored in `odd/reports/treatment-final-verifier-raw.json`.
- **Status:** The single authorized bounded attempt is completed. No further SQL execution, retries, or subagents are permitted or executed.
