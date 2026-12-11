-- ============================================================================
-- 000_baseline.sql — esquema public de DentiApp, generado desde el snapshot
-- ============================================================================
-- GENERADO. No editar a mano: regenerar con
--   python3 supabase/scripts/generate-baseline.py
--
-- Fuente: supabase/schema-snapshot.json (introspección read-only de producción).
-- Sustituye a supabase/scripts/initialize-dentiapp-schema.sql y es el punto de
-- partida de las migraciones 001–014 (ver supabase/README.md, adopción).
--
-- Contenido del snapshot: 24 tablas · 268 columnas · 102 constraints · 65 índices ·
--   56 policies · 11 funciones · 11 triggers · 47 enums.
--
-- LIMITACIONES DEL SNAPSHOT (no hay de dónde sacarlo en el JSON; ver README):
--   · No hay enums en public en el snapshot: no se emite ningún CREATE TYPE.
--   · No vienen grants, COMMENT ON ni el estado de las extensiones.
--   · Si apareciera una columna identity/generated sin datos suficientes, el
--     generador aborta en vez de aproximar.
-- ============================================================================

SET search_path TO public, pg_catalog;

CREATE SCHEMA IF NOT EXISTS public;

-- ----------------------------------------------------------------------------
-- 1. Enums de public
-- ----------------------------------------------------------------------------
-- El snapshot no contiene enums en el esquema public: no hay CREATE TYPE que emitir.
-- (Los 47 enums introspeccionados pertenecen a auth/storage/realtime, que gestiona
--  Supabase; ver supabase/README.md, limitaciones conocidas.)

-- ----------------------------------------------------------------------------
-- 2. Tablas (columnas, defaults, NOT NULL, PK, UNIQUE, CHECK)
-- ----------------------------------------------------------------------------
-- Las FOREIGN KEY se agregan en el bloque 8 para tolerar ciclos.

CREATE TABLE IF NOT EXISTS "public"."appointments" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL,
  "patient_id" uuid NOT NULL,
  "dentist_id" uuid,
  "date" date NOT NULL,
  "time" time without time zone NOT NULL,
  "status" text NOT NULL DEFAULT 'scheduled'::text,
  "reason" text,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "appointments_status_check" CHECK ((status = ANY (ARRAY['scheduled'::text, 'confirmed'::text, 'in_progress'::text, 'completed'::text, 'cancelled'::text, 'no_show'::text]))),
  CONSTRAINT "appointments_pkey" PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS "public"."audit_logs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL,
  "user_id" uuid,
  "user_email" text NOT NULL,
  "action" text NOT NULL,
  "resource_type" text NOT NULL,
  "resource_id" text,
  "details" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS "public"."clinical_evolutions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL,
  "plan_id" uuid NOT NULL,
  "patient_id" uuid NOT NULL,
  "item_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "date" date NOT NULL DEFAULT CURRENT_DATE,
  "doctor_id" uuid NOT NULL,
  "doctor_name" text NOT NULL,
  "notes" text NOT NULL,
  "complications" text,
  "materials" text,
  "signature" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "clinical_evolutions_pkey" PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS "public"."consents" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL,
  "patient_id" uuid,
  "type" character varying(50) NOT NULL DEFAULT 'data_treatment'::character varying,
  "ip_address" character varying(45),
  "user_agent" text,
  "consented_at" timestamp with time zone NOT NULL DEFAULT now(),
  "metadata" jsonb DEFAULT '{}'::jsonb,
  CONSTRAINT "consents_pkey" PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS "public"."dental_procedures" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" uuid,
  "code" character varying(50) NOT NULL,
  "name" character varying(255) NOT NULL,
  "category" character varying(50) NOT NULL,
  "base_price" numeric(10,2) NOT NULL DEFAULT 0.00,
  "estimated_duration_min" integer DEFAULT 30,
  "requires_tooth" boolean NOT NULL DEFAULT false,
  "requires_surfaces" boolean NOT NULL DEFAULT false,
  "applies_to_sextant" boolean NOT NULL DEFAULT false,
  "applies_to_arch" boolean NOT NULL DEFAULT false,
  "description" text,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "dental_procedures_base_price_check" CHECK ((base_price >= (0)::numeric)),
  CONSTRAINT "dental_procedures_estimated_duration_min_check" CHECK ((estimated_duration_min > 0)),
  CONSTRAINT "dental_procedures_pkey" PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS "public"."dental_records" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL,
  "patient_id" uuid NOT NULL,
  "dentist_id" uuid,
  "consultation_reason" text,
  "current_problem" jsonb,
  "personal_family_history" text,
  "vital_signs" jsonb,
  "stomatognathic_exam_old" text,
  "oral_hygiene" jsonb,
  "periodontal_disease" text,
  "malocclusion" text,
  "fluorosis" text,
  "cpod_index" jsonb,
  "ceod_index" jsonb,
  "diagnostic_plan" text,
  "therapeutic_plan" text,
  "educational_plan" text,
  "diagnosis" jsonb,
  "treatment" jsonb,
  "professional_code" text,
  "opening_date" date NOT NULL DEFAULT CURRENT_DATE,
  "control_date" date,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "pregnant" boolean,
  "personal_history" jsonb,
  "family_history" jsonb,
  "complementary_exams" jsonb,
  "stomatognathic_exam" jsonb,
  CONSTRAINT "dental_records_pkey" PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS "public"."icd10_codes" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "code" text NOT NULL,
  "description" text NOT NULL,
  "category" text,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "icd10_codes_pkey" PRIMARY KEY (id),
  CONSTRAINT "icd10_codes_code_key" UNIQUE (code)
);

CREATE TABLE IF NOT EXISTS "public"."nursing_notes" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL,
  "patient_id" uuid NOT NULL,
  "content" text NOT NULL,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "nursing_notes_pkey" PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS "public"."odontogram_teeth" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "dental_record_id" uuid NOT NULL,
  "tenant_id" uuid NOT NULL,
  "tooth_number" integer NOT NULL,
  "is_temporary" boolean NOT NULL DEFAULT false,
  "status" text,
  "surfaces" jsonb,
  "mobility_grade" integer,
  "recession_grade" integer,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "odontogram_teeth_mobility_grade_check" CHECK ((mobility_grade = ANY (ARRAY[1, 2, 3]))),
  CONSTRAINT "odontogram_teeth_recession_grade_check" CHECK ((recession_grade = ANY (ARRAY[1, 2, 3, 4]))),
  CONSTRAINT "odontogram_teeth_status_check" CHECK ((status = ANY (ARRAY['healthy'::text, 'caries'::text, 'filling'::text, 'extraction_indicated'::text, 'extraction_done'::text, 'endodontics_needed'::text, 'endodontics_done'::text, 'crown'::text, 'fixed_prosthesis'::text, 'removable_prosthesis'::text, 'total_prosthesis'::text, 'sealant_needed'::text, 'sealant_done'::text]))),
  CONSTRAINT "odontogram_teeth_pkey" PRIMARY KEY (id),
  CONSTRAINT "odontogram_teeth_record_tooth_unique" UNIQUE (dental_record_id, tooth_number)
);

CREATE TABLE IF NOT EXISTS "public"."operating_hours" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL,
  "day_of_week" smallint NOT NULL,
  "is_open" boolean NOT NULL DEFAULT false,
  "open_time" time without time zone,
  "close_time" time without time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "operating_hours_day_of_week_check" CHECK (((day_of_week >= 0) AND (day_of_week <= 6))),
  CONSTRAINT "operating_hours_pkey" PRIMARY KEY (id),
  CONSTRAINT "operating_hours_tenant_id_day_of_week_key" UNIQUE (tenant_id, day_of_week)
);

CREATE TABLE IF NOT EXISTS "public"."patients" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL,
  "first_name" text NOT NULL,
  "last_name" text NOT NULL,
  "cedula" text,
  "birth_date" date,
  "gender" text,
  "phone" text,
  "email" text,
  "address" text,
  "emergency_contact" text,
  "emergency_phone" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "status" character varying(20) DEFAULT 'active'::character varying,
  "observations" text,
  CONSTRAINT "patients_gender_check" CHECK ((gender = ANY (ARRAY['M'::text, 'F'::text, 'other'::text]))),
  CONSTRAINT "patients_status_check" CHECK (((status)::text = ANY ((ARRAY['active'::character varying, 'inactive'::character varying, 'in_treatment'::character varying, 'discharged'::character varying])::text[]))),
  CONSTRAINT "patients_pkey" PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS "public"."periodontograms" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL,
  "patient_id" uuid NOT NULL,
  "dental_record_id" uuid,
  "examination_date" date NOT NULL DEFAULT CURRENT_DATE,
  "notes" text,
  "data" jsonb NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "periodontograms_pkey" PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS "public"."plan_limits" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "plan" text NOT NULL,
  "limit_key" text NOT NULL,
  "limit_value" integer,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "plan_limits_plan_check" CHECK ((plan = ANY (ARRAY['free'::text, 'standard'::text, 'pro'::text, 'business'::text]))),
  CONSTRAINT "plan_limits_pkey" PRIMARY KEY (id),
  CONSTRAINT "plan_limits_plan_limit_key_key" UNIQUE (plan, limit_key)
);

CREATE TABLE IF NOT EXISTS "public"."plan_prices" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "plan" text NOT NULL,
  "billing_period" text NOT NULL,
  "amount_cents" integer,
  "currency" text NOT NULL DEFAULT 'USD'::text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "plan_prices_amount_cents_check" CHECK ((amount_cents >= 0)),
  CONSTRAINT "plan_prices_billing_period_check" CHECK ((billing_period = ANY (ARRAY['monthly'::text, 'annually'::text]))),
  CONSTRAINT "plan_prices_plan_check" CHECK ((plan = ANY (ARRAY['free'::text, 'standard'::text, 'pro'::text, 'business'::text]))),
  CONSTRAINT "plan_prices_pkey" PRIMARY KEY (id),
  CONSTRAINT "plan_prices_plan_billing_period_key" UNIQUE (plan, billing_period)
);

CREATE TABLE IF NOT EXISTS "public"."platform_admins" (
  "user_id" uuid NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "notes" text,
  CONSTRAINT "platform_admins_pkey" PRIMARY KEY (user_id)
);

CREATE TABLE IF NOT EXISTS "public"."prescriptions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "dental_record_id" uuid NOT NULL,
  "tenant_id" uuid NOT NULL,
  "medication_id" uuid,
  "medication_name" text NOT NULL,
  "dosage" text,
  "frequency" text,
  "duration" text,
  "instructions" text,
  "quantity" integer,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "prescriptions_pkey" PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS "public"."role_permissions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL,
  "role" text NOT NULL,
  "permission_key" text NOT NULL,
  "is_allowed" boolean NOT NULL DEFAULT false,
  "updated_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "role_permissions_role_check" CHECK ((role = ANY (ARRAY['supervisor'::text, 'admin'::text, 'doctor'::text, 'nurse'::text, 'receptionist'::text]))),
  CONSTRAINT "role_permissions_pkey" PRIMARY KEY (id),
  CONSTRAINT "role_permissions_tenant_id_role_permission_key_key" UNIQUE (tenant_id, role, permission_key)
);

CREATE TABLE IF NOT EXISTS "public"."support_feedbacks" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL,
  "user_id" uuid,
  "user_email" text NOT NULL,
  "type" text NOT NULL,
  "message" text NOT NULL,
  "context" jsonb NOT NULL,
  "screenshot_path" text,
  "status" text NOT NULL DEFAULT 'pending'::text,
  "ai_diagnosis" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "support_feedbacks_pkey" PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS "public"."tenant_members" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "role" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "tenant_members_role_check" CHECK ((role = ANY (ARRAY['supervisor'::text, 'admin'::text, 'doctor'::text, 'nurse'::text, 'receptionist'::text]))),
  CONSTRAINT "tenant_members_pkey" PRIMARY KEY (id),
  CONSTRAINT "tenant_members_tenant_id_user_id_key" UNIQUE (tenant_id, user_id)
);

CREATE TABLE IF NOT EXISTS "public"."tenants" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "slug" text NOT NULL,
  "logo_url" text,
  "phone" text,
  "address" text,
  "email" text,
  "business_hours" jsonb,
  "theme_colors" jsonb,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "plan" text DEFAULT 'free'::text,
  "whatsapp_number" character varying(20),
  "storage_bytes" bigint NOT NULL DEFAULT 0,
  CONSTRAINT "tenants_plan_check" CHECK ((plan = ANY (ARRAY['free'::text, 'standard'::text, 'pro'::text, 'business'::text]))),
  CONSTRAINT "tenants_pkey" PRIMARY KEY (id),
  CONSTRAINT "tenants_slug_key" UNIQUE (slug)
);

CREATE TABLE IF NOT EXISTS "public"."treatment_plan_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "plan_id" uuid NOT NULL,
  "tenant_id" uuid NOT NULL,
  "procedure_id" text NOT NULL,
  "procedure_name" text NOT NULL,
  "category" text NOT NULL,
  "tooth_number" integer,
  "surfaces" text[] DEFAULT '{}'::text[],
  "area_type" text NOT NULL DEFAULT 'general'::text,
  "area_value" text,
  "price" numeric(10,2) NOT NULL DEFAULT 0.00,
  "discount_percent" numeric(5,2) NOT NULL DEFAULT 0.00,
  "discount_amount" numeric(10,2) NOT NULL DEFAULT 0.00,
  "final_price" numeric(10,2) NOT NULL DEFAULT 0.00,
  "doctor_id" uuid,
  "doctor_name" text,
  "status" text NOT NULL DEFAULT 'pending'::text,
  "completed_at" timestamp with time zone,
  "completed_by" uuid,
  "notes" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "treatment_plan_items_area_type_check" CHECK ((area_type = ANY (ARRAY['tooth'::text, 'surface'::text, 'sextant'::text, 'arch'::text, 'general'::text]))),
  CONSTRAINT "treatment_plan_items_discount_amount_check" CHECK ((discount_amount >= (0)::numeric)),
  CONSTRAINT "treatment_plan_items_discount_percent_check" CHECK (((discount_percent >= (0)::numeric) AND (discount_percent <= (100)::numeric))),
  CONSTRAINT "treatment_plan_items_final_price_check" CHECK ((final_price >= (0)::numeric)),
  CONSTRAINT "treatment_plan_items_price_check" CHECK ((price >= (0)::numeric)),
  CONSTRAINT "treatment_plan_items_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'completed'::text, 'cancelled'::text]))),
  CONSTRAINT "treatment_plan_items_pkey" PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS "public"."treatment_plans" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL,
  "patient_id" uuid NOT NULL,
  "name" text NOT NULL DEFAULT 'Plan Principal'::text,
  "description" text,
  "status" text NOT NULL DEFAULT 'draft'::text,
  "is_primary" boolean NOT NULL DEFAULT false,
  "specialty" text,
  "doctor_id" uuid,
  "dentist_id" uuid,
  "doctor_name" text,
  "items" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "subtotal" numeric(10,2) NOT NULL DEFAULT 0.00,
  "total_discount" numeric(10,2) NOT NULL DEFAULT 0.00,
  "total" numeric(10,2) NOT NULL DEFAULT 0.00,
  "total_cost" numeric(10,2) NOT NULL DEFAULT 0.00,
  "total_completed" numeric(10,2) NOT NULL DEFAULT 0.00,
  "total_paid" numeric(10,2) NOT NULL DEFAULT 0.00,
  "balance" numeric(10,2) NOT NULL DEFAULT 0.00,
  "progress_percent" integer NOT NULL DEFAULT 0,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "treatment_plans_balance_check" CHECK ((balance >= (0)::numeric)),
  CONSTRAINT "treatment_plans_progress_percent_check" CHECK (((progress_percent >= 0) AND (progress_percent <= 100))),
  CONSTRAINT "treatment_plans_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'approved'::text, 'in_progress'::text, 'completed'::text, 'cancelled'::text]))),
  CONSTRAINT "treatment_plans_subtotal_check" CHECK ((subtotal >= (0)::numeric)),
  CONSTRAINT "treatment_plans_total_check" CHECK ((total >= (0)::numeric)),
  CONSTRAINT "treatment_plans_total_completed_check" CHECK ((total_completed >= (0)::numeric)),
  CONSTRAINT "treatment_plans_total_cost_check" CHECK ((total_cost >= (0)::numeric)),
  CONSTRAINT "treatment_plans_total_discount_check" CHECK ((total_discount >= (0)::numeric)),
  CONSTRAINT "treatment_plans_total_paid_check" CHECK ((total_paid >= (0)::numeric)),
  CONSTRAINT "treatment_plans_pkey" PRIMARY KEY (id),
  CONSTRAINT "uq_treatment_plans_id_tenant" UNIQUE (id, tenant_id)
);

CREATE TABLE IF NOT EXISTS "public"."treatment_sessions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "dental_record_id" uuid NOT NULL,
  "session_number" integer NOT NULL,
  "session_date" date,
  "diagnoses_complications" text,
  "procedures" text,
  "prescriptions" text,
  "signature" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "treatment_sessions_pkey" PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS "public"."vademecum" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "presentation" text,
  "form" text,
  "category" text,
  "common_dosage" text,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "vademecum_pkey" PRIMARY KEY (id)
);

-- ----------------------------------------------------------------------------
-- 3. Índices (los que respaldan PK/UNIQUE ya los creó la constraint)
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_appointments_date ON public.appointments USING btree (date);
CREATE INDEX IF NOT EXISTS idx_appointments_tenant_id ON public.appointments USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_clinical_evolutions_patient ON public.clinical_evolutions USING btree (patient_id);
CREATE INDEX IF NOT EXISTS idx_clinical_evolutions_plan ON public.clinical_evolutions USING btree (plan_id);
CREATE INDEX IF NOT EXISTS idx_clinical_evolutions_tenant ON public.clinical_evolutions USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_consents_patient_id ON public.consents USING btree (patient_id);
CREATE INDEX IF NOT EXISTS idx_consents_tenant_id ON public.consents USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_dental_procedures_code ON public.dental_procedures USING btree (code);
CREATE INDEX IF NOT EXISTS idx_dental_procedures_tenant_active ON public.dental_procedures USING btree (tenant_id, is_active);
CREATE INDEX IF NOT EXISTS idx_dental_procedures_tenant_category ON public.dental_procedures USING btree (tenant_id, category);
CREATE INDEX IF NOT EXISTS idx_dental_records_patient_id ON public.dental_records USING btree (patient_id);
CREATE INDEX IF NOT EXISTS idx_dental_records_tenant_id ON public.dental_records USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_icd10_code ON public.icd10_codes USING btree (code);
CREATE INDEX IF NOT EXISTS idx_icd10_search ON public.icd10_codes USING gin (to_tsvector('spanish'::regconfig, ((description || ' '::text) || code)));
CREATE INDEX IF NOT EXISTS idx_nursing_notes_patient_id ON public.nursing_notes USING btree (patient_id);
CREATE INDEX IF NOT EXISTS idx_nursing_notes_tenant_id ON public.nursing_notes USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_patients_cedula ON public.patients USING btree (cedula);
CREATE INDEX IF NOT EXISTS idx_patients_tenant_id ON public.patients USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_periodontograms_dental_record_id ON public.periodontograms USING btree (dental_record_id);
CREATE INDEX IF NOT EXISTS idx_periodontograms_patient_id ON public.periodontograms USING btree (patient_id);
CREATE INDEX IF NOT EXISTS idx_periodontograms_tenant_id ON public.periodontograms USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_prescriptions_dental_record ON public.prescriptions USING btree (dental_record_id);
CREATE INDEX IF NOT EXISTS idx_tenant_members_tenant_id ON public.tenant_members USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_members_user_id ON public.tenant_members USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_tenants_slug ON public.tenants USING btree (slug);
CREATE INDEX IF NOT EXISTS idx_treatment_plan_items_plan ON public.treatment_plan_items USING btree (plan_id);
CREATE INDEX IF NOT EXISTS idx_treatment_plan_items_status ON public.treatment_plan_items USING btree (status);
CREATE INDEX IF NOT EXISTS idx_treatment_plan_items_tenant ON public.treatment_plan_items USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_treatment_plans_status ON public.treatment_plans USING btree (status);
CREATE INDEX IF NOT EXISTS idx_treatment_plans_tenant_patient ON public.treatment_plans USING btree (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS idx_treatment_sessions_record ON public.treatment_sessions USING btree (dental_record_id, session_number);
CREATE INDEX IF NOT EXISTS idx_vademecum_search ON public.vademecum USING gin (to_tsvector('spanish'::regconfig, ((name || ' '::text) || COALESCE(presentation, ''::text))));
-- 32 índices emitidos; 33 respaldan constraints.

-- ----------------------------------------------------------------------------
-- 4. Funciones (cuerpo verbatim de pg_get_functiondef)
-- ----------------------------------------------------------------------------

-- add_tenant_member_by_email(p_slug text, p_email text, p_role text) RETURNS void SECURITY DEFINER
CREATE OR REPLACE FUNCTION public.add_tenant_member_by_email(p_slug text, p_email text, p_role text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_tenant_id UUID;
  v_user_id UUID;
  v_caller_role TEXT;
BEGIN
  -- 1. Obtener ID del tenant por el slug
  SELECT id INTO v_tenant_id FROM tenants WHERE slug = p_slug;
  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Clínica no encontrada';
  END IF;

  -- 2. Verificar que el usuario que llama sea admin o supervisor en este tenant
  SELECT role INTO v_caller_role 
  FROM tenant_members 
  WHERE tenant_id = v_tenant_id AND user_id = auth.uid();

  IF v_caller_role IS NULL OR v_caller_role NOT IN ('admin', 'supervisor') THEN
    RAISE EXCEPTION 'No tienes autorización para gestionar el equipo de esta clínica';
  END IF;

  -- 3. Buscar el ID del usuario en auth.users por su email
  SELECT id INTO v_user_id FROM auth.users WHERE email = p_email;
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'El usuario con el correo % no está registrado en DentiApp Online', p_email;
  END IF;

  -- 4. Verificar si el usuario ya es miembro de la clínica
  IF EXISTS (
    SELECT 1 FROM tenant_members 
    WHERE tenant_id = v_tenant_id AND user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'El usuario ya pertenece a esta clínica';
  END IF;

  -- 5. Insertar al nuevo miembro
  INSERT INTO tenant_members (tenant_id, user_id, role)
  VALUES (v_tenant_id, v_user_id, p_role);
END;
$function$;

-- api_update_tenant_plan(p_tenant_id uuid, p_new_plan text) RETURNS jsonb SECURITY DEFINER
CREATE OR REPLACE FUNCTION public.api_update_tenant_plan(p_tenant_id uuid, p_new_plan text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_affected int;
BEGIN
  IF p_new_plan NOT IN ('free', 'standard', 'pro', 'business') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Plan inválido');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.tenant_members
    WHERE user_id = auth.uid()
      AND tenant_id = p_tenant_id
      AND role = 'admin'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autorizado');
  END IF;

  SET LOCAL app.allow_tenant_plan_update = 'on';

  UPDATE public.tenants
  SET plan = p_new_plan, updated_at = NOW()
  WHERE id = p_tenant_id;

  GET DIAGNOSTICS v_affected = ROW_COUNT;

  SET LOCAL app.allow_tenant_plan_update = '';

  IF v_affected = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Tenant no encontrado');
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$function$;

-- book_appointment(p_tenant_id uuid, p_name text, p_phone text, p_date date, p_time time without time zone, p_email text, p_reason text) RETURNS jsonb SECURITY DEFINER
CREATE OR REPLACE FUNCTION public.book_appointment(p_tenant_id uuid, p_name text, p_phone text, p_date date, p_time time without time zone, p_email text DEFAULT NULL::text, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_patient_id uuid;
  v_first_name text;
  v_last_name text;
  v_appointment_id uuid;
begin
  v_first_name := split_part(p_name, ' ', 1);
  v_last_name := substring(p_name from length(v_first_name) + 2);
  if v_last_name = '' then v_last_name := v_first_name; end if;

  select id into v_patient_id from patients
  where tenant_id = p_tenant_id and phone = p_phone limit 1;

  if v_patient_id is null then
    insert into patients (tenant_id, first_name, last_name, phone, email)
    values (p_tenant_id, v_first_name, v_last_name, p_phone, p_email)
    returning id into v_patient_id;
  end if;

  insert into appointments (tenant_id, patient_id, date, time, reason, status)
  values (p_tenant_id, v_patient_id, p_date, p_time, p_reason, 'scheduled')
  returning id into v_appointment_id;

  return jsonb_build_object(
    'success', true,
    'appointment_id', v_appointment_id,
    'patient_name', p_name,
    'date', p_date,
    'time', p_time
  );
end;
$function$;

-- check_clinical_evolutions_coherence() RETURNS trigger SECURITY DEFINER
CREATE OR REPLACE FUNCTION public.check_clinical_evolutions_coherence()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_patient_tenant UUID;
  v_plan_tenant UUID;
  v_plan_patient UUID;
  v_invalid_item_count INT;
BEGIN
  -- 1. Validar que doctor_id coincida con auth.uid() en contextos interactivos
  IF auth.uid() IS NOT NULL AND NEW.doctor_id <> auth.uid() THEN
    RAISE EXCEPTION 'Incoherencia relacional: El doctor_id debe coincidir con el usuario autenticado.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- 2. Validar notas clínicas no vacías
  IF NEW.notes IS NULL OR pg_catalog.btrim(NEW.notes) = '' THEN
    RAISE EXCEPTION 'La nota clinica es obligatoria.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- 3. Validar paciente
  SELECT p.tenant_id INTO v_patient_tenant
  FROM public.patients p
  WHERE p.id = NEW.patient_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Incoherencia relacional: Paciente no encontrado.'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF v_patient_tenant <> NEW.tenant_id THEN
    RAISE EXCEPTION 'Incoherencia relacional: El paciente no pertenece al tenant de la evolucion.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- 4. Validar plan
  SELECT tp.tenant_id, tp.patient_id INTO v_plan_tenant, v_plan_patient
  FROM public.treatment_plans tp
  WHERE tp.id = NEW.plan_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Incoherencia relacional: Plan de tratamiento no encontrado.'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF v_plan_tenant <> NEW.tenant_id THEN
    RAISE EXCEPTION 'Incoherencia relacional: El plan de tratamiento no pertenece al tenant de la evolucion.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_plan_patient <> NEW.patient_id THEN
    RAISE EXCEPTION 'Incoherencia relacional: El plan de tratamiento no pertenece al paciente indicado.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- 5. Validar que el doctor sea miembro activo del tenant
  IF NOT EXISTS (
    SELECT 1 FROM public.tenant_members tm
    WHERE tm.tenant_id = NEW.tenant_id AND (tm.user_id = NEW.doctor_id OR tm.id = NEW.doctor_id)
  ) THEN
    RAISE EXCEPTION 'Incoherencia relacional: El doctor indicado no es miembro del tenant.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- 6. Validar que todos los item_ids pertenezcan al plan y tenant indicados
  IF NEW.item_ids IS NOT NULL AND jsonb_typeof(NEW.item_ids) = 'array' AND jsonb_array_length(NEW.item_ids) > 0 THEN
    SELECT COUNT(*) INTO v_invalid_item_count
    FROM jsonb_array_elements_text(NEW.item_ids) AS item_elem
    WHERE NOT EXISTS (
      SELECT 1 FROM public.treatment_plan_items tpi
      WHERE tpi.id = item_elem::uuid
        AND tpi.plan_id = NEW.plan_id
        AND tpi.tenant_id = NEW.tenant_id
    );

    IF v_invalid_item_count > 0 THEN
      RAISE EXCEPTION 'Incoherencia relacional: Uno o mas item_ids no pertenecen al plan o tenant especificado.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- check_treatment_plan_coherence() RETURNS trigger SECURITY DEFINER
CREATE OR REPLACE FUNCTION public.check_treatment_plan_coherence()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_patient_tenant UUID;
BEGIN
  SELECT p.tenant_id INTO v_patient_tenant
  FROM public.patients p
  WHERE p.id = NEW.patient_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Incoherencia relacional: Paciente no encontrado.'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF v_patient_tenant <> NEW.tenant_id THEN
    RAISE EXCEPTION 'Incoherencia relacional: El paciente no pertenece al tenant del plan.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$function$;

-- enforce_admission_limit() RETURNS trigger
CREATE OR REPLACE FUNCTION public.enforce_admission_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_plan text;
  v_limit integer;
  v_count integer;
BEGIN
  IF NEW.tenant_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT plan INTO v_plan
  FROM public.tenants WHERE id = NEW.tenant_id;

  IF v_plan IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT limit_value INTO v_limit
  FROM public.plan_limits
  WHERE plan = v_plan AND limit_key = 'max_admissions_per_month';

  IF v_limit IS NULL OR v_limit = -1 THEN
    RETURN NEW;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.appointments
  WHERE tenant_id = NEW.tenant_id
    AND date_trunc('month', date) = date_trunc('month', now());

  IF v_count >= v_limit THEN
    RAISE EXCEPTION
      'Has alcanzado el límite de admisiones del mes para el plan Free. Contactanos para upgrade.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$function$;

-- enforce_patient_limit() RETURNS trigger
CREATE OR REPLACE FUNCTION public.enforce_patient_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_plan text;
  v_limit integer;
  v_count integer;
BEGIN
  IF NEW.tenant_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT plan INTO v_plan
  FROM public.tenants WHERE id = NEW.tenant_id;

  IF v_plan IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT limit_value INTO v_limit
  FROM public.plan_limits
  WHERE plan = v_plan AND limit_key = 'max_patients';

  IF v_limit IS NULL OR v_limit = -1 THEN
    RETURN NEW;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.patients WHERE tenant_id = NEW.tenant_id;

  IF v_count >= v_limit THEN
    RAISE EXCEPTION
      'Has alcanzado el límite de % pacientes para el plan Free. Contactanos para upgrade.',
      v_limit
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$function$;

-- evolve_treatment_items_atomic(p_plan_id uuid, p_item_ids uuid[], p_notes text, p_doctor_id uuid, p_doctor_name text, p_date date, p_complications text, p_materials text, p_signature text) RETURNS jsonb
CREATE OR REPLACE FUNCTION public.evolve_treatment_items_atomic(p_plan_id uuid, p_item_ids uuid[], p_notes text, p_doctor_id uuid, p_doctor_name text, p_date date DEFAULT CURRENT_DATE, p_complications text DEFAULT NULL::text, p_materials text DEFAULT NULL::text, p_signature text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'auth', 'pg_catalog'
AS $function$
DECLARE
  v_tenant_id UUID;
  v_patient_id UUID;
  v_caller_uid UUID;
  v_item_count INTEGER;
  v_total_items INTEGER;
  v_completed_items INTEGER;
  v_total_completed NUMERIC(10,2);
  v_progress_percent INTEGER;
  v_new_plan_status TEXT;
  v_current_plan_status TEXT;
  v_evolution_id UUID;
  v_result JSONB;
BEGIN
  -- 1. Validaciones básicas de parámetros
  IF p_plan_id IS NULL THEN
    RAISE EXCEPTION 'p_plan_id es requerido.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_item_ids IS NULL OR array_length(p_item_ids, 1) IS NULL OR array_length(p_item_ids, 1) = 0 THEN
    RAISE EXCEPTION 'Debe seleccionar al menos una prestacion para evolucionar.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_notes IS NULL OR pg_catalog.btrim(p_notes) = '' THEN
    RAISE EXCEPTION 'La nota clinica es obligatoria.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_doctor_id IS NULL THEN
    RAISE EXCEPTION 'El identificador UUID del odontologo es requerido.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_doctor_name IS NULL OR pg_catalog.btrim(p_doctor_name) = '' THEN
    RAISE EXCEPTION 'El nombre del odontologo es requerido.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- 2. Validar identidad del llamador autenticado
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'Operacion no autorizada: llamador no autenticado.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_doctor_id <> v_caller_uid THEN
    RAISE EXCEPTION 'No se permite suplantar la identidad de otro profesional.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- 3. Bloquear el plan de tratamiento para evitar condiciones concurrentes
  SELECT tp.tenant_id, tp.patient_id, tp.status
  INTO v_tenant_id, v_patient_id, v_current_plan_status
  FROM public.treatment_plans tp
  WHERE tp.id = p_plan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Plan de tratamiento % no encontrado o inaccesible.', p_plan_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF v_current_plan_status = 'cancelled' THEN
    RAISE EXCEPTION 'No se pueden evolucionar prestaciones de un plan de tratamiento cancelado.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.tenant_members tm
    WHERE tm.tenant_id = v_tenant_id AND tm.user_id = v_caller_uid
  ) THEN
    RAISE EXCEPTION 'No tiene permisos en el tenant del plan de tratamiento.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- 4. Bloquear y validar ítems
  PERFORM 1
  FROM public.treatment_plan_items tpi
  WHERE tpi.id = ANY(p_item_ids)
  FOR UPDATE;

  SELECT COUNT(*)
  INTO v_item_count
  FROM public.treatment_plan_items tpi
  WHERE tpi.id = ANY(p_item_ids)
    AND tpi.plan_id = p_plan_id
    AND tpi.tenant_id = v_tenant_id;

  IF v_item_count <> array_length(p_item_ids, 1) THEN
    RAISE EXCEPTION 'Uno o mas items no pertenecen al plan %, al tenant, o son invalidos.', p_plan_id
      USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.treatment_plan_items tpi
    WHERE tpi.id = ANY(p_item_ids) AND tpi.status <> 'pending'
  ) THEN
    RAISE EXCEPTION 'Uno o mas items ya fueron realizados o cancelados previamente.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- 5. Actualizar el estado de los items a completed
  UPDATE public.treatment_plan_items
  SET
    status = 'completed',
    completed_at = pg_catalog.now(),
    completed_by = v_caller_uid,
    doctor_id = p_doctor_id,
    doctor_name = pg_catalog.btrim(p_doctor_name),
    updated_at = pg_catalog.now()
  WHERE id = ANY(p_item_ids)
    AND plan_id = p_plan_id
    AND tenant_id = v_tenant_id;

  -- 6. Recalcular totales y progreso financiero del plan
  SELECT
    COALESCE(SUM(final_price) FILTER (WHERE status = 'completed'), 0.00),
    COUNT(*) FILTER (WHERE status <> 'cancelled'),
    COUNT(*) FILTER (WHERE status = 'completed')
  INTO
    v_total_completed,
    v_total_items,
    v_completed_items
  FROM public.treatment_plan_items
  WHERE plan_id = p_plan_id
    AND tenant_id = v_tenant_id;

  IF v_total_items > 0 THEN
    v_progress_percent := ROUND((v_completed_items::numeric / v_total_items::numeric) * 100);
  ELSE
    v_progress_percent := 0;
  END IF;

  IF v_completed_items = v_total_items AND v_total_items > 0 THEN
    v_new_plan_status := 'completed';
  ELSIF v_current_plan_status = 'draft' THEN
    v_new_plan_status := 'in_progress';
  ELSE
    v_new_plan_status := v_current_plan_status;
  END IF;

  UPDATE public.treatment_plans
  SET
    total_completed = v_total_completed,
    total_cost = total,
    progress_percent = v_progress_percent,
    status = v_new_plan_status,
    updated_at = pg_catalog.now()
  WHERE id = p_plan_id
    AND tenant_id = v_tenant_id;

  -- 7. Insertar registro de evolución clínica
  INSERT INTO public.clinical_evolutions (
    tenant_id,
    plan_id,
    patient_id,
    item_ids,
    date,
    doctor_id,
    doctor_name,
    notes,
    complications,
    materials,
    signature,
    created_at,
    updated_at
  ) VALUES (
    v_tenant_id,
    p_plan_id,
    v_patient_id,
    pg_catalog.to_jsonb(p_item_ids),
    COALESCE(p_date, CURRENT_DATE),
    p_doctor_id,
    pg_catalog.btrim(p_doctor_name),
    pg_catalog.btrim(p_notes),
    CASE WHEN p_complications IS NOT NULL THEN pg_catalog.btrim(p_complications) ELSE NULL END,
    CASE WHEN p_materials IS NOT NULL THEN pg_catalog.btrim(p_materials) ELSE NULL END,
    CASE WHEN p_signature IS NOT NULL THEN pg_catalog.btrim(p_signature) ELSE NULL END,
    pg_catalog.now(),
    pg_catalog.now()
  )
  RETURNING id INTO v_evolution_id;

  -- 8. Respuesta estructurada
  v_result := jsonb_build_object(
    'success', true,
    'evolution', jsonb_build_object(
      'id', v_evolution_id,
      'tenant_id', v_tenant_id,
      'plan_id', p_plan_id,
      'patient_id', v_patient_id,
      'item_ids', pg_catalog.to_jsonb(p_item_ids),
      'date', COALESCE(p_date, CURRENT_DATE),
      'doctor_id', p_doctor_id,
      'doctor_name', pg_catalog.btrim(p_doctor_name),
      'notes', pg_catalog.btrim(p_notes),
      'complications', pg_catalog.btrim(p_complications),
      'materials', pg_catalog.btrim(p_materials),
      'signature', pg_catalog.btrim(p_signature),
      'created_at', pg_catalog.now()
    ),
    'updated_item_ids', pg_catalog.to_jsonb(p_item_ids),
    'plan_financials', jsonb_build_object(
      'total_completed', v_total_completed,
      'progress_percent', v_progress_percent,
      'status', v_new_plan_status
    )
  );

  RETURN v_result;
END;
$function$;

-- protect_tenant_critical_fields() RETURNS trigger
CREATE OR REPLACE FUNCTION public.protect_tenant_critical_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF current_setting('role', true) = 'service_role'
     OR current_setting('is_superuser', true) = 'on'
     OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.platform_admins
    WHERE user_id = auth.uid()
  ) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.plan NOT IN ('free', 'standard', 'pro') THEN
      RAISE EXCEPTION 'El plan "%" solo puede asignarse via el sistema de billing', NEW.plan
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- `IS DISTINCT FROM 'on'` treats NULL (GUC unset) as blocking, unlike
    -- `<> 'on'` which yields NULL and is silently falsy.
    IF NEW.plan IS DISTINCT FROM OLD.plan
       AND current_setting('app.allow_tenant_plan_update', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION 'La columna "plan" solo puede ser modificada por el sistema de billing'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF NEW.slug IS DISTINCT FROM OLD.slug THEN
      RAISE EXCEPTION 'La columna "slug" no puede ser modificada (rompería las URLs)'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'La columna "id" no puede ser modificada'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'La columna "created_at" no puede ser modificada'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$function$;

-- update_storage_bytes() RETURNS trigger
CREATE OR REPLACE FUNCTION public.update_storage_bytes()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_tenant_id uuid;
  v_delta bigint;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_tenant_id := OLD.tenant_id;
    v_delta := -pg_column_size(OLD.*)::bigint;
  ELSIF TG_OP = 'UPDATE' THEN
    v_tenant_id := NEW.tenant_id;
    v_delta :=
      pg_column_size(NEW.*)::bigint - pg_column_size(OLD.*)::bigint;
  ELSE
    v_tenant_id := NEW.tenant_id;
    v_delta := pg_column_size(NEW.*)::bigint;
  END IF;

  IF v_tenant_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  UPDATE public.tenants
    SET storage_bytes = GREATEST(0, storage_bytes + v_delta)
    WHERE id = v_tenant_id;

  RETURN COALESCE(NEW, OLD);
END;
$function$;

-- validate_treatment_plan_item_financials() RETURNS trigger
CREATE OR REPLACE FUNCTION public.validate_treatment_plan_item_financials()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.price < 0 THEN
    RAISE EXCEPTION 'El precio no puede ser negativo: %', NEW.price
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.discount_percent < 0 OR NEW.discount_percent > 100 THEN
    RAISE EXCEPTION 'discount_percent debe estar entre 0 y 100: %', NEW.discount_percent
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.discount_amount < 0 THEN
    RAISE EXCEPTION 'discount_amount no puede ser negativo: %', NEW.discount_amount
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.discount_amount > NEW.price THEN
    RAISE EXCEPTION 'discount_amount (%) no puede exceder el precio (%)', NEW.discount_amount, NEW.price
      USING ERRCODE = 'check_violation';
  END IF;

  -- Precedencia y consistencia de descuento:
  IF NEW.discount_amount > 0 THEN
    IF NEW.discount_percent > 0 THEN
      IF ROUND(NEW.price * NEW.discount_percent / 100.0, 2) <> NEW.discount_amount THEN
        IF TG_OP = 'UPDATE' AND NEW.discount_percent <> OLD.discount_percent THEN
          NEW.discount_amount := ROUND(NEW.price * NEW.discount_percent / 100.0, 2);
        ELSE
          IF NEW.price > 0 THEN
            NEW.discount_percent := ROUND(NEW.discount_amount / NEW.price * 100.0, 2);
          END IF;
        END IF;
      END IF;
    ELSE
      IF NEW.price > 0 THEN
        NEW.discount_percent := ROUND(NEW.discount_amount / NEW.price * 100.0, 2);
      END IF;
    END IF;
  ELSIF NEW.discount_percent > 0 THEN
    NEW.discount_amount := ROUND(NEW.price * NEW.discount_percent / 100.0, 2);
  END IF;

  NEW.final_price := ROUND(NEW.price - NEW.discount_amount, 2);
  RETURN NEW;
END;
$function$;

-- ----------------------------------------------------------------------------
-- 5. Triggers (definición verbatim de pg_get_triggerdef)
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS "enforce_admission_limit_trigger" ON "public"."appointments";
CREATE TRIGGER enforce_admission_limit_trigger BEFORE INSERT ON public.appointments FOR EACH ROW EXECUTE FUNCTION enforce_admission_limit();
DROP TRIGGER IF EXISTS "trg_check_clinical_evolutions_coherence" ON "public"."clinical_evolutions";
CREATE TRIGGER trg_check_clinical_evolutions_coherence BEFORE INSERT OR UPDATE ON public.clinical_evolutions FOR EACH ROW EXECUTE FUNCTION check_clinical_evolutions_coherence();
DROP TRIGGER IF EXISTS "trg_storage_dental_records" ON "public"."dental_records";
CREATE TRIGGER trg_storage_dental_records AFTER INSERT OR DELETE OR UPDATE ON public.dental_records FOR EACH ROW EXECUTE FUNCTION update_storage_bytes();
DROP TRIGGER IF EXISTS "trg_storage_odontogram_teeth" ON "public"."odontogram_teeth";
CREATE TRIGGER trg_storage_odontogram_teeth AFTER INSERT OR DELETE OR UPDATE ON public.odontogram_teeth FOR EACH ROW EXECUTE FUNCTION update_storage_bytes();
DROP TRIGGER IF EXISTS "enforce_patient_limit_trigger" ON "public"."patients";
CREATE TRIGGER enforce_patient_limit_trigger BEFORE INSERT ON public.patients FOR EACH ROW EXECUTE FUNCTION enforce_patient_limit();
DROP TRIGGER IF EXISTS "trg_storage_periodontograms" ON "public"."periodontograms";
CREATE TRIGGER trg_storage_periodontograms AFTER INSERT OR DELETE OR UPDATE ON public.periodontograms FOR EACH ROW EXECUTE FUNCTION update_storage_bytes();
DROP TRIGGER IF EXISTS "protect_tenant_critical_fields_trigger" ON "public"."tenants";
CREATE TRIGGER protect_tenant_critical_fields_trigger BEFORE UPDATE ON public.tenants FOR EACH ROW EXECUTE FUNCTION protect_tenant_critical_fields();
DROP TRIGGER IF EXISTS "protect_tenant_insert_defaults" ON "public"."tenants";
CREATE TRIGGER protect_tenant_insert_defaults BEFORE INSERT ON public.tenants FOR EACH ROW EXECUTE FUNCTION protect_tenant_critical_fields();
DROP TRIGGER IF EXISTS "trg_validate_item_financials" ON "public"."treatment_plan_items";
CREATE TRIGGER trg_validate_item_financials BEFORE INSERT OR UPDATE ON public.treatment_plan_items FOR EACH ROW EXECUTE FUNCTION validate_treatment_plan_item_financials();
DROP TRIGGER IF EXISTS "trg_check_treatment_plan_coherence" ON "public"."treatment_plans";
CREATE TRIGGER trg_check_treatment_plan_coherence BEFORE INSERT OR UPDATE ON public.treatment_plans FOR EACH ROW EXECUTE FUNCTION check_treatment_plan_coherence();
DROP TRIGGER IF EXISTS "trg_storage_treatment_plans" ON "public"."treatment_plans";
CREATE TRIGGER trg_storage_treatment_plans AFTER INSERT OR DELETE OR UPDATE ON public.treatment_plans FOR EACH ROW EXECUTE FUNCTION update_storage_bytes();

-- ----------------------------------------------------------------------------
-- 6. Row Level Security
-- ----------------------------------------------------------------------------
ALTER TABLE "public"."appointments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."clinical_evolutions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."consents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."dental_procedures" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."dental_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."icd10_codes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."nursing_notes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."odontogram_teeth" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."operating_hours" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."patients" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."periodontograms" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."plan_limits" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."plan_prices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."platform_admins" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."prescriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."role_permissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."support_feedbacks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."tenant_members" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."tenants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."treatment_plan_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."treatment_plans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."treatment_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."vademecum" ENABLE ROW LEVEL SECURITY;
-- 24 tablas con RLS activado.

-- ----------------------------------------------------------------------------
-- 7. Policies (DROP + CREATE: reaplicable)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can access their tenant appointments" ON "public"."appointments";
CREATE POLICY "Users can access their tenant appointments" ON "public"."appointments" AS PERMISSIVE FOR ALL TO public USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = ( SELECT auth.uid() AS uid)))));
DROP POLICY IF EXISTS "Admins/Doctors can read audit logs for their tenant" ON "public"."audit_logs";
CREATE POLICY "Admins/Doctors can read audit logs for their tenant" ON "public"."audit_logs" AS PERMISSIVE FOR SELECT TO public USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE ((tenant_members.user_id = auth.uid()) AND (tenant_members.role = ANY (ARRAY['admin'::text, 'supervisor'::text, 'doctor'::text]))))));
DROP POLICY IF EXISTS "Authenticated users can insert audit logs for their tenant" ON "public"."audit_logs";
CREATE POLICY "Authenticated users can insert audit logs for their tenant" ON "public"."audit_logs" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Tenant members can delete clinical evolutions" ON "public"."clinical_evolutions";
CREATE POLICY "Tenant members can delete clinical evolutions" ON "public"."clinical_evolutions" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Tenant members can insert clinical evolutions" ON "public"."clinical_evolutions";
CREATE POLICY "Tenant members can insert clinical evolutions" ON "public"."clinical_evolutions" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Tenant members can update clinical evolutions" ON "public"."clinical_evolutions";
CREATE POLICY "Tenant members can update clinical evolutions" ON "public"."clinical_evolutions" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid())))) WITH CHECK ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Tenant members can view clinical evolutions" ON "public"."clinical_evolutions";
CREATE POLICY "Tenant members can view clinical evolutions" ON "public"."clinical_evolutions" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Admin can manage consents" ON "public"."consents";
CREATE POLICY "Admin can manage consents" ON "public"."consents" AS PERMISSIVE FOR ALL TO public USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE ((tenant_members.user_id = auth.uid()) AND (tenant_members.role = 'admin'::text)))));
DROP POLICY IF EXISTS "Public can create consents" ON "public"."consents";
CREATE POLICY "Public can create consents" ON "public"."consents" AS PERMISSIVE FOR INSERT TO public WITH CHECK (true);
DROP POLICY IF EXISTS "Tenant members can view their consents" ON "public"."consents";
CREATE POLICY "Tenant members can view their consents" ON "public"."consents" AS PERMISSIVE FOR SELECT TO public USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Users can delete procedures for their tenant" ON "public"."dental_procedures";
CREATE POLICY "Users can delete procedures for their tenant" ON "public"."dental_procedures" AS PERMISSIVE FOR DELETE TO "authenticated" USING (((tenant_id IS NOT NULL) AND (tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid())))));
DROP POLICY IF EXISTS "Users can insert procedures for their tenant" ON "public"."dental_procedures";
CREATE POLICY "Users can insert procedures for their tenant" ON "public"."dental_procedures" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (((tenant_id IS NOT NULL) AND (tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid())))));
DROP POLICY IF EXISTS "Users can update procedures for their tenant" ON "public"."dental_procedures";
CREATE POLICY "Users can update procedures for their tenant" ON "public"."dental_procedures" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (((tenant_id IS NOT NULL) AND (tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid()))))) WITH CHECK (((tenant_id IS NOT NULL) AND (tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid())))));
DROP POLICY IF EXISTS "Users can view procedures for their tenant or global templates" ON "public"."dental_procedures";
CREATE POLICY "Users can view procedures for their tenant or global templates" ON "public"."dental_procedures" AS PERMISSIVE FOR SELECT TO "authenticated" USING (((tenant_id IS NULL) OR (tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid())))));
DROP POLICY IF EXISTS "Users can access their tenant dental records" ON "public"."dental_records";
CREATE POLICY "Users can access their tenant dental records" ON "public"."dental_records" AS PERMISSIVE FOR ALL TO public USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = ( SELECT auth.uid() AS uid)))));
DROP POLICY IF EXISTS "Read icd10_codes" ON "public"."icd10_codes";
CREATE POLICY "Read icd10_codes" ON "public"."icd10_codes" AS PERMISSIVE FOR SELECT TO "authenticated" USING (true);
DROP POLICY IF EXISTS "Users can access their tenant nursing notes" ON "public"."nursing_notes";
CREATE POLICY "Users can access their tenant nursing notes" ON "public"."nursing_notes" AS PERMISSIVE FOR ALL TO public USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = ( SELECT auth.uid() AS uid)))));
DROP POLICY IF EXISTS "Users can access their tenant odontogram data" ON "public"."odontogram_teeth";
CREATE POLICY "Users can access their tenant odontogram data" ON "public"."odontogram_teeth" AS PERMISSIVE FOR ALL TO public USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = ( SELECT auth.uid() AS uid)))));
DROP POLICY IF EXISTS "Admin can manage operating hours" ON "public"."operating_hours";
CREATE POLICY "Admin can manage operating hours" ON "public"."operating_hours" AS PERMISSIVE FOR ALL TO public USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE ((tenant_members.user_id = auth.uid()) AND (tenant_members.role = 'admin'::text))))) WITH CHECK ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE ((tenant_members.user_id = auth.uid()) AND (tenant_members.role = 'admin'::text)))));
DROP POLICY IF EXISTS "Public can view operating hours" ON "public"."operating_hours";
CREATE POLICY "Public can view operating hours" ON "public"."operating_hours" AS PERMISSIVE FOR SELECT TO public USING (true);
DROP POLICY IF EXISTS "Tenant members can view their operating hours" ON "public"."operating_hours";
CREATE POLICY "Tenant members can view their operating hours" ON "public"."operating_hours" AS PERMISSIVE FOR SELECT TO public USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Users can access their tenant patients" ON "public"."patients";
CREATE POLICY "Users can access their tenant patients" ON "public"."patients" AS PERMISSIVE FOR ALL TO public USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = ( SELECT auth.uid() AS uid)))));
DROP POLICY IF EXISTS "Users can delete periodontograms for their tenant" ON "public"."periodontograms";
CREATE POLICY "Users can delete periodontograms for their tenant" ON "public"."periodontograms" AS PERMISSIVE FOR DELETE TO public USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Users can insert periodontograms for their tenant" ON "public"."periodontograms";
CREATE POLICY "Users can insert periodontograms for their tenant" ON "public"."periodontograms" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Users can update periodontograms for their tenant" ON "public"."periodontograms";
CREATE POLICY "Users can update periodontograms for their tenant" ON "public"."periodontograms" AS PERMISSIVE FOR UPDATE TO public USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = auth.uid())))) WITH CHECK ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Users can view periodontograms for their tenant" ON "public"."periodontograms";
CREATE POLICY "Users can view periodontograms for their tenant" ON "public"."periodontograms" AS PERMISSIVE FOR SELECT TO public USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = auth.uid()))));
DROP POLICY IF EXISTS "plan_limits_manage_service_role" ON "public"."plan_limits";
CREATE POLICY "plan_limits_manage_service_role" ON "public"."plan_limits" AS PERMISSIVE FOR ALL TO "service_role" USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "plan_limits_read_authenticated" ON "public"."plan_limits";
CREATE POLICY "plan_limits_read_authenticated" ON "public"."plan_limits" AS PERMISSIVE FOR SELECT TO "authenticated" USING (true);
DROP POLICY IF EXISTS "Authenticated users can read plan_prices" ON "public"."plan_prices";
CREATE POLICY "Authenticated users can read plan_prices" ON "public"."plan_prices" AS PERMISSIVE FOR SELECT TO "authenticated" USING (true);
DROP POLICY IF EXISTS "Service role can manage plan_prices" ON "public"."plan_prices";
CREATE POLICY "Service role can manage plan_prices" ON "public"."plan_prices" AS PERMISSIVE FOR ALL TO "service_role" USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Delete prescriptions by tenant" ON "public"."prescriptions";
CREATE POLICY "Delete prescriptions by tenant" ON "public"."prescriptions" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Insert prescriptions by tenant" ON "public"."prescriptions";
CREATE POLICY "Insert prescriptions by tenant" ON "public"."prescriptions" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Select prescriptions by tenant" ON "public"."prescriptions";
CREATE POLICY "Select prescriptions by tenant" ON "public"."prescriptions" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Update prescriptions by tenant" ON "public"."prescriptions";
CREATE POLICY "Update prescriptions by tenant" ON "public"."prescriptions" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Only admins can manage their tenant role permissions" ON "public"."role_permissions";
CREATE POLICY "Only admins can manage their tenant role permissions" ON "public"."role_permissions" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE ((tm.user_id = auth.uid()) AND (tm.role = ANY (ARRAY['supervisor'::text, 'admin'::text])))))) WITH CHECK ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE ((tm.user_id = auth.uid()) AND (tm.role = ANY (ARRAY['supervisor'::text, 'admin'::text]))))));
DROP POLICY IF EXISTS "Users can view their tenant role permissions" ON "public"."role_permissions";
CREATE POLICY "Users can view their tenant role permissions" ON "public"."role_permissions" AS PERMISSIVE FOR SELECT TO public USING ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Admins/Doctors can read/update feedbacks for their tenant" ON "public"."support_feedbacks";
CREATE POLICY "Admins/Doctors can read/update feedbacks for their tenant" ON "public"."support_feedbacks" AS PERMISSIVE FOR ALL TO public USING ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Users can insert feedbacks for their tenant" ON "public"."support_feedbacks";
CREATE POLICY "Users can insert feedbacks for their tenant" ON "public"."support_feedbacks" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((tenant_id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Users can insert their own memberships" ON "public"."tenant_members";
CREATE POLICY "Users can insert their own memberships" ON "public"."tenant_members" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS "Users can view their own memberships" ON "public"."tenant_members";
CREATE POLICY "Users can view their own memberships" ON "public"."tenant_members" AS PERMISSIVE FOR SELECT TO public USING ((user_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS "Anyone can view published tenant info" ON "public"."tenants";
CREATE POLICY "Anyone can view published tenant info" ON "public"."tenants" AS PERMISSIVE FOR SELECT TO public USING (true);
DROP POLICY IF EXISTS "Authenticated users can create tenants" ON "public"."tenants";
CREATE POLICY "Authenticated users can create tenants" ON "public"."tenants" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((( SELECT auth.role() AS role) = 'authenticated'::text));
DROP POLICY IF EXISTS "Tenant members can update their tenant" ON "public"."tenants";
CREATE POLICY "Tenant members can update their tenant" ON "public"."tenants" AS PERMISSIVE FOR UPDATE TO public USING ((id IN ( SELECT tenant_members.tenant_id
   FROM tenant_members
  WHERE (tenant_members.user_id = ( SELECT auth.uid() AS uid)))));
DROP POLICY IF EXISTS "Tenant members can delete plan items" ON "public"."treatment_plan_items";
CREATE POLICY "Tenant members can delete plan items" ON "public"."treatment_plan_items" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Tenant members can insert plan items" ON "public"."treatment_plan_items";
CREATE POLICY "Tenant members can insert plan items" ON "public"."treatment_plan_items" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Tenant members can update plan items" ON "public"."treatment_plan_items";
CREATE POLICY "Tenant members can update plan items" ON "public"."treatment_plan_items" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid())))) WITH CHECK ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Tenant members can view plan items" ON "public"."treatment_plan_items";
CREATE POLICY "Tenant members can view plan items" ON "public"."treatment_plan_items" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Tenant members can delete treatment plans" ON "public"."treatment_plans";
CREATE POLICY "Tenant members can delete treatment plans" ON "public"."treatment_plans" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Tenant members can insert treatment plans" ON "public"."treatment_plans";
CREATE POLICY "Tenant members can insert treatment plans" ON "public"."treatment_plans" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Tenant members can update treatment plans" ON "public"."treatment_plans";
CREATE POLICY "Tenant members can update treatment plans" ON "public"."treatment_plans" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid())))) WITH CHECK ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Tenant members can view treatment plans" ON "public"."treatment_plans";
CREATE POLICY "Tenant members can view treatment plans" ON "public"."treatment_plans" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((tenant_id IN ( SELECT tm.tenant_id
   FROM tenant_members tm
  WHERE (tm.user_id = auth.uid()))));
DROP POLICY IF EXISTS "Tenant members can delete treatment sessions" ON "public"."treatment_sessions";
CREATE POLICY "Tenant members can delete treatment sessions" ON "public"."treatment_sessions" AS PERMISSIVE FOR DELETE TO public USING ((dental_record_id IN ( SELECT dental_records.id
   FROM dental_records
  WHERE (dental_records.tenant_id IN ( SELECT tenant_members.tenant_id
           FROM tenant_members
          WHERE (tenant_members.user_id = auth.uid()))))));
DROP POLICY IF EXISTS "Tenant members can insert treatment sessions" ON "public"."treatment_sessions";
CREATE POLICY "Tenant members can insert treatment sessions" ON "public"."treatment_sessions" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((dental_record_id IN ( SELECT dental_records.id
   FROM dental_records
  WHERE (dental_records.tenant_id IN ( SELECT tenant_members.tenant_id
           FROM tenant_members
          WHERE (tenant_members.user_id = auth.uid()))))));
DROP POLICY IF EXISTS "Tenant members can update treatment sessions" ON "public"."treatment_sessions";
CREATE POLICY "Tenant members can update treatment sessions" ON "public"."treatment_sessions" AS PERMISSIVE FOR UPDATE TO public USING ((dental_record_id IN ( SELECT dental_records.id
   FROM dental_records
  WHERE (dental_records.tenant_id IN ( SELECT tenant_members.tenant_id
           FROM tenant_members
          WHERE (tenant_members.user_id = auth.uid())))))) WITH CHECK ((dental_record_id IN ( SELECT dental_records.id
   FROM dental_records
  WHERE (dental_records.tenant_id IN ( SELECT tenant_members.tenant_id
           FROM tenant_members
          WHERE (tenant_members.user_id = auth.uid()))))));
DROP POLICY IF EXISTS "Tenant members can view treatment sessions" ON "public"."treatment_sessions";
CREATE POLICY "Tenant members can view treatment sessions" ON "public"."treatment_sessions" AS PERMISSIVE FOR SELECT TO public USING ((dental_record_id IN ( SELECT dental_records.id
   FROM dental_records
  WHERE (dental_records.tenant_id IN ( SELECT tenant_members.tenant_id
           FROM tenant_members
          WHERE (tenant_members.user_id = auth.uid()))))));
DROP POLICY IF EXISTS "Read vademecum" ON "public"."vademecum";
CREATE POLICY "Read vademecum" ON "public"."vademecum" AS PERMISSIVE FOR SELECT TO "authenticated" USING (true);

-- ----------------------------------------------------------------------------
-- 8. Foreign keys (al final: tolera dependencias circulares)
-- ----------------------------------------------------------------------------
ALTER TABLE "public"."appointments" DROP CONSTRAINT IF EXISTS "appointments_dentist_id_fkey";
ALTER TABLE "public"."appointments" ADD CONSTRAINT "appointments_dentist_id_fkey" FOREIGN KEY (dentist_id) REFERENCES tenant_members(id) ON DELETE SET NULL;
ALTER TABLE "public"."appointments" DROP CONSTRAINT IF EXISTS "appointments_patient_id_fkey";
ALTER TABLE "public"."appointments" ADD CONSTRAINT "appointments_patient_id_fkey" FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE;
ALTER TABLE "public"."appointments" DROP CONSTRAINT IF EXISTS "appointments_tenant_id_fkey";
ALTER TABLE "public"."appointments" ADD CONSTRAINT "appointments_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE "public"."audit_logs" DROP CONSTRAINT IF EXISTS "audit_logs_tenant_id_fkey";
ALTER TABLE "public"."audit_logs" ADD CONSTRAINT "audit_logs_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE "public"."audit_logs" DROP CONSTRAINT IF EXISTS "audit_logs_user_id_fkey";
ALTER TABLE "public"."audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE "public"."clinical_evolutions" DROP CONSTRAINT IF EXISTS "clinical_evolutions_patient_id_fkey";
ALTER TABLE "public"."clinical_evolutions" ADD CONSTRAINT "clinical_evolutions_patient_id_fkey" FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE;
ALTER TABLE "public"."clinical_evolutions" DROP CONSTRAINT IF EXISTS "clinical_evolutions_tenant_id_fkey";
ALTER TABLE "public"."clinical_evolutions" ADD CONSTRAINT "clinical_evolutions_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE "public"."clinical_evolutions" DROP CONSTRAINT IF EXISTS "fk_clinical_evolutions_plan_tenant";
ALTER TABLE "public"."clinical_evolutions" ADD CONSTRAINT "fk_clinical_evolutions_plan_tenant" FOREIGN KEY (plan_id, tenant_id) REFERENCES treatment_plans(id, tenant_id) ON DELETE CASCADE;
ALTER TABLE "public"."consents" DROP CONSTRAINT IF EXISTS "consents_patient_id_fkey";
ALTER TABLE "public"."consents" ADD CONSTRAINT "consents_patient_id_fkey" FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE SET NULL;
ALTER TABLE "public"."consents" DROP CONSTRAINT IF EXISTS "consents_tenant_id_fkey";
ALTER TABLE "public"."consents" ADD CONSTRAINT "consents_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE "public"."dental_procedures" DROP CONSTRAINT IF EXISTS "dental_procedures_tenant_id_fkey";
ALTER TABLE "public"."dental_procedures" ADD CONSTRAINT "dental_procedures_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE "public"."dental_records" DROP CONSTRAINT IF EXISTS "dental_records_dentist_id_fkey";
ALTER TABLE "public"."dental_records" ADD CONSTRAINT "dental_records_dentist_id_fkey" FOREIGN KEY (dentist_id) REFERENCES tenant_members(id) ON DELETE SET NULL;
ALTER TABLE "public"."dental_records" DROP CONSTRAINT IF EXISTS "dental_records_patient_id_fkey";
ALTER TABLE "public"."dental_records" ADD CONSTRAINT "dental_records_patient_id_fkey" FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE;
ALTER TABLE "public"."dental_records" DROP CONSTRAINT IF EXISTS "dental_records_tenant_id_fkey";
ALTER TABLE "public"."dental_records" ADD CONSTRAINT "dental_records_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE "public"."nursing_notes" DROP CONSTRAINT IF EXISTS "nursing_notes_created_by_fkey";
ALTER TABLE "public"."nursing_notes" ADD CONSTRAINT "nursing_notes_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE "public"."nursing_notes" DROP CONSTRAINT IF EXISTS "nursing_notes_patient_id_fkey";
ALTER TABLE "public"."nursing_notes" ADD CONSTRAINT "nursing_notes_patient_id_fkey" FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE;
ALTER TABLE "public"."nursing_notes" DROP CONSTRAINT IF EXISTS "nursing_notes_tenant_id_fkey";
ALTER TABLE "public"."nursing_notes" ADD CONSTRAINT "nursing_notes_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE "public"."odontogram_teeth" DROP CONSTRAINT IF EXISTS "odontogram_teeth_dental_record_id_fkey";
ALTER TABLE "public"."odontogram_teeth" ADD CONSTRAINT "odontogram_teeth_dental_record_id_fkey" FOREIGN KEY (dental_record_id) REFERENCES dental_records(id) ON DELETE CASCADE;
ALTER TABLE "public"."odontogram_teeth" DROP CONSTRAINT IF EXISTS "odontogram_teeth_tenant_id_fkey";
ALTER TABLE "public"."odontogram_teeth" ADD CONSTRAINT "odontogram_teeth_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE "public"."operating_hours" DROP CONSTRAINT IF EXISTS "operating_hours_tenant_id_fkey";
ALTER TABLE "public"."operating_hours" ADD CONSTRAINT "operating_hours_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE "public"."patients" DROP CONSTRAINT IF EXISTS "patients_tenant_id_fkey";
ALTER TABLE "public"."patients" ADD CONSTRAINT "patients_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE "public"."periodontograms" DROP CONSTRAINT IF EXISTS "periodontograms_dental_record_id_fkey";
ALTER TABLE "public"."periodontograms" ADD CONSTRAINT "periodontograms_dental_record_id_fkey" FOREIGN KEY (dental_record_id) REFERENCES dental_records(id) ON DELETE SET NULL;
ALTER TABLE "public"."periodontograms" DROP CONSTRAINT IF EXISTS "periodontograms_patient_id_fkey";
ALTER TABLE "public"."periodontograms" ADD CONSTRAINT "periodontograms_patient_id_fkey" FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE;
ALTER TABLE "public"."periodontograms" DROP CONSTRAINT IF EXISTS "periodontograms_tenant_id_fkey";
ALTER TABLE "public"."periodontograms" ADD CONSTRAINT "periodontograms_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE "public"."platform_admins" DROP CONSTRAINT IF EXISTS "platform_admins_user_id_fkey";
ALTER TABLE "public"."platform_admins" ADD CONSTRAINT "platform_admins_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE "public"."prescriptions" DROP CONSTRAINT IF EXISTS "prescriptions_dental_record_id_fkey";
ALTER TABLE "public"."prescriptions" ADD CONSTRAINT "prescriptions_dental_record_id_fkey" FOREIGN KEY (dental_record_id) REFERENCES dental_records(id) ON DELETE CASCADE;
ALTER TABLE "public"."prescriptions" DROP CONSTRAINT IF EXISTS "prescriptions_medication_id_fkey";
ALTER TABLE "public"."prescriptions" ADD CONSTRAINT "prescriptions_medication_id_fkey" FOREIGN KEY (medication_id) REFERENCES vademecum(id);
ALTER TABLE "public"."role_permissions" DROP CONSTRAINT IF EXISTS "role_permissions_tenant_id_fkey";
ALTER TABLE "public"."role_permissions" ADD CONSTRAINT "role_permissions_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE "public"."support_feedbacks" DROP CONSTRAINT IF EXISTS "support_feedbacks_tenant_id_fkey";
ALTER TABLE "public"."support_feedbacks" ADD CONSTRAINT "support_feedbacks_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE "public"."support_feedbacks" DROP CONSTRAINT IF EXISTS "support_feedbacks_user_id_fkey";
ALTER TABLE "public"."support_feedbacks" ADD CONSTRAINT "support_feedbacks_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE "public"."tenant_members" DROP CONSTRAINT IF EXISTS "tenant_members_tenant_id_fkey";
ALTER TABLE "public"."tenant_members" ADD CONSTRAINT "tenant_members_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE "public"."tenant_members" DROP CONSTRAINT IF EXISTS "tenant_members_user_id_fkey";
ALTER TABLE "public"."tenant_members" ADD CONSTRAINT "tenant_members_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE "public"."treatment_plan_items" DROP CONSTRAINT IF EXISTS "fk_treatment_plan_items_plan_tenant";
ALTER TABLE "public"."treatment_plan_items" ADD CONSTRAINT "fk_treatment_plan_items_plan_tenant" FOREIGN KEY (plan_id, tenant_id) REFERENCES treatment_plans(id, tenant_id) ON DELETE CASCADE;
ALTER TABLE "public"."treatment_plan_items" DROP CONSTRAINT IF EXISTS "fk_treatment_plan_items_tenant";
ALTER TABLE "public"."treatment_plan_items" ADD CONSTRAINT "fk_treatment_plan_items_tenant" FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE "public"."treatment_plans" DROP CONSTRAINT IF EXISTS "treatment_plans_dentist_id_fkey";
ALTER TABLE "public"."treatment_plans" ADD CONSTRAINT "treatment_plans_dentist_id_fkey" FOREIGN KEY (dentist_id) REFERENCES tenant_members(id) ON DELETE SET NULL;
ALTER TABLE "public"."treatment_plans" DROP CONSTRAINT IF EXISTS "treatment_plans_patient_id_fkey";
ALTER TABLE "public"."treatment_plans" ADD CONSTRAINT "treatment_plans_patient_id_fkey" FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE;
ALTER TABLE "public"."treatment_plans" DROP CONSTRAINT IF EXISTS "treatment_plans_tenant_id_fkey";
ALTER TABLE "public"."treatment_plans" ADD CONSTRAINT "treatment_plans_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE "public"."treatment_sessions" DROP CONSTRAINT IF EXISTS "treatment_sessions_dental_record_id_fkey";
ALTER TABLE "public"."treatment_sessions" ADD CONSTRAINT "treatment_sessions_dental_record_id_fkey" FOREIGN KEY (dental_record_id) REFERENCES dental_records(id) ON DELETE CASCADE;
-- 38 foreign keys agregadas.
