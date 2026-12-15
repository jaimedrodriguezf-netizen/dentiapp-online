# Esquema real de producción (introspección read-only)

Tablas: 24 · Columnas: 268 · Policies: 56 · Funciones: 11 · Triggers: 11 · Enums: 47
Enums de public: 0 · Migraciones: 18


## `appointments` (11 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `tenant_id` uuid NOT NULL
- `patient_id` uuid NOT NULL
- `dentist_id` uuid
- `date` date NOT NULL
- `time` time without time zone NOT NULL
- `status` text NOT NULL DEFAULT 'scheduled'::text
- `reason` text
- `notes` text
- `created_at` timestamp with time zone DEFAULT now()
- `updated_at` timestamp with time zone DEFAULT now()

## `audit_logs` (9 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `tenant_id` uuid NOT NULL
- `user_id` uuid
- `user_email` text NOT NULL
- `action` text NOT NULL
- `resource_type` text NOT NULL
- `resource_id` text
- `details` jsonb NOT NULL DEFAULT '{}'::jsonb
- `created_at` timestamp with time zone NOT NULL DEFAULT now()

## `clinical_evolutions` (14 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `tenant_id` uuid NOT NULL
- `plan_id` uuid NOT NULL
- `patient_id` uuid NOT NULL
- `item_ids` jsonb NOT NULL DEFAULT '[]'::jsonb
- `date` date NOT NULL DEFAULT CURRENT_DATE
- `doctor_id` uuid NOT NULL
- `doctor_name` text NOT NULL
- `notes` text NOT NULL
- `complications` text
- `materials` text
- `signature` text
- `created_at` timestamp with time zone NOT NULL DEFAULT now()
- `updated_at` timestamp with time zone NOT NULL DEFAULT now()

## `consents` (8 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `tenant_id` uuid NOT NULL
- `patient_id` uuid
- `type` character varying NOT NULL DEFAULT 'data_treatment'::character varying
- `ip_address` character varying
- `user_agent` text
- `consented_at` timestamp with time zone NOT NULL DEFAULT now()
- `metadata` jsonb DEFAULT '{}'::jsonb

## `dental_procedures` (15 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `tenant_id` uuid
- `code` character varying NOT NULL
- `name` character varying NOT NULL
- `category` character varying NOT NULL
- `base_price` numeric NOT NULL DEFAULT 0.00
- `estimated_duration_min` integer DEFAULT 30
- `requires_tooth` boolean NOT NULL DEFAULT false
- `requires_surfaces` boolean NOT NULL DEFAULT false
- `applies_to_sextant` boolean NOT NULL DEFAULT false
- `applies_to_arch` boolean NOT NULL DEFAULT false
- `description` text
- `is_active` boolean NOT NULL DEFAULT true
- `created_at` timestamp with time zone NOT NULL DEFAULT now()
- `updated_at` timestamp with time zone NOT NULL DEFAULT now()

## `dental_records` (30 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `tenant_id` uuid NOT NULL
- `patient_id` uuid NOT NULL
- `dentist_id` uuid
- `consultation_reason` text
- `current_problem` jsonb
- `personal_family_history` text
- `vital_signs` jsonb
- `stomatognathic_exam_old` text
- `oral_hygiene` jsonb
- `periodontal_disease` text
- `malocclusion` text
- `fluorosis` text
- `cpod_index` jsonb
- `ceod_index` jsonb
- `diagnostic_plan` text
- `therapeutic_plan` text
- `educational_plan` text
- `diagnosis` jsonb
- `treatment` jsonb
- `professional_code` text
- `opening_date` date NOT NULL DEFAULT CURRENT_DATE
- `control_date` date
- `created_at` timestamp with time zone DEFAULT now()
- `updated_at` timestamp with time zone DEFAULT now()
- `pregnant` boolean
- `personal_history` jsonb
- `family_history` jsonb
- `complementary_exams` jsonb
- `stomatognathic_exam` jsonb

## `icd10_codes` (5 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `code` text NOT NULL
- `description` text NOT NULL
- `category` text
- `created_at` timestamp with time zone DEFAULT now()

## `nursing_notes` (7 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `tenant_id` uuid NOT NULL
- `patient_id` uuid NOT NULL
- `content` text NOT NULL
- `created_by` uuid
- `created_at` timestamp with time zone DEFAULT now()
- `updated_at` timestamp with time zone DEFAULT now()

## `odontogram_teeth` (12 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `dental_record_id` uuid NOT NULL
- `tenant_id` uuid NOT NULL
- `tooth_number` integer NOT NULL
- `is_temporary` boolean NOT NULL DEFAULT false
- `status` text
- `surfaces` jsonb
- `mobility_grade` integer
- `recession_grade` integer
- `notes` text
- `created_at` timestamp with time zone DEFAULT now()
- `updated_at` timestamp with time zone DEFAULT now()

## `operating_hours` (8 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `tenant_id` uuid NOT NULL
- `day_of_week` smallint NOT NULL
- `is_open` boolean NOT NULL DEFAULT false
- `open_time` time without time zone
- `close_time` time without time zone
- `created_at` timestamp with time zone NOT NULL DEFAULT now()
- `updated_at` timestamp with time zone NOT NULL DEFAULT now()

## `patients` (16 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `tenant_id` uuid NOT NULL
- `first_name` text NOT NULL
- `last_name` text NOT NULL
- `cedula` text
- `birth_date` date
- `gender` text
- `phone` text
- `email` text
- `address` text
- `emergency_contact` text
- `emergency_phone` text
- `created_at` timestamp with time zone DEFAULT now()
- `updated_at` timestamp with time zone DEFAULT now()
- `status` character varying DEFAULT 'active'::character varying
- `observations` text

## `periodontograms` (9 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `tenant_id` uuid NOT NULL
- `patient_id` uuid NOT NULL
- `dental_record_id` uuid
- `examination_date` date NOT NULL DEFAULT CURRENT_DATE
- `notes` text
- `data` jsonb NOT NULL
- `created_at` timestamp with time zone NOT NULL DEFAULT now()
- `updated_at` timestamp with time zone NOT NULL DEFAULT now()

## `plan_limits` (5 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `plan` text NOT NULL
- `limit_key` text NOT NULL
- `limit_value` integer
- `created_at` timestamp with time zone NOT NULL DEFAULT now()

## `plan_prices` (7 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `plan` text NOT NULL
- `billing_period` text NOT NULL
- `amount_cents` integer
- `currency` text NOT NULL DEFAULT 'USD'::text
- `created_at` timestamp with time zone NOT NULL DEFAULT now()
- `updated_at` timestamp with time zone NOT NULL DEFAULT now()

## `platform_admins` (3 columnas)
- `user_id` uuid NOT NULL
- `created_at` timestamp with time zone NOT NULL DEFAULT now()
- `notes` text

## `prescriptions` (11 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `dental_record_id` uuid NOT NULL
- `tenant_id` uuid NOT NULL
- `medication_id` uuid
- `medication_name` text NOT NULL
- `dosage` text
- `frequency` text
- `duration` text
- `instructions` text
- `quantity` integer
- `created_at` timestamp with time zone DEFAULT now()

## `role_permissions` (6 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `tenant_id` uuid NOT NULL
- `role` text NOT NULL
- `permission_key` text NOT NULL
- `is_allowed` boolean NOT NULL DEFAULT false
- `updated_at` timestamp with time zone DEFAULT now()

## `support_feedbacks` (12 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `tenant_id` uuid NOT NULL
- `user_id` uuid
- `user_email` text NOT NULL
- `type` text NOT NULL
- `message` text NOT NULL
- `context` jsonb NOT NULL
- `screenshot_path` text
- `status` text NOT NULL DEFAULT 'pending'::text
- `ai_diagnosis` text
- `created_at` timestamp with time zone NOT NULL DEFAULT now()
- `updated_at` timestamp with time zone NOT NULL DEFAULT now()

## `tenant_members` (5 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `tenant_id` uuid NOT NULL
- `user_id` uuid NOT NULL
- `role` text NOT NULL
- `created_at` timestamp with time zone DEFAULT now()

## `tenants` (14 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `name` text NOT NULL
- `slug` text NOT NULL
- `logo_url` text
- `phone` text
- `address` text
- `email` text
- `business_hours` jsonb
- `theme_colors` jsonb
- `created_at` timestamp with time zone DEFAULT now()
- `updated_at` timestamp with time zone DEFAULT now()
- `plan` text DEFAULT 'free'::text
- `whatsapp_number` character varying
- `storage_bytes` bigint NOT NULL DEFAULT 0

## `treatment_plan_items` (22 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `plan_id` uuid NOT NULL
- `tenant_id` uuid NOT NULL
- `procedure_id` text NOT NULL
- `procedure_name` text NOT NULL
- `category` text NOT NULL
- `tooth_number` integer
- `surfaces` ARRAY DEFAULT '{}'::text[]
- `area_type` text NOT NULL DEFAULT 'general'::text
- `area_value` text
- `price` numeric NOT NULL DEFAULT 0.00
- `discount_percent` numeric NOT NULL DEFAULT 0.00
- `discount_amount` numeric NOT NULL DEFAULT 0.00
- `final_price` numeric NOT NULL DEFAULT 0.00
- `doctor_id` uuid
- `doctor_name` text
- `status` text NOT NULL DEFAULT 'pending'::text
- `completed_at` timestamp with time zone
- `completed_by` uuid
- `notes` text
- `created_at` timestamp with time zone NOT NULL DEFAULT now()
- `updated_at` timestamp with time zone NOT NULL DEFAULT now()

## `treatment_plans` (22 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `tenant_id` uuid NOT NULL
- `patient_id` uuid NOT NULL
- `name` text NOT NULL DEFAULT 'Plan Principal'::text
- `description` text
- `status` text NOT NULL DEFAULT 'draft'::text
- `is_primary` boolean NOT NULL DEFAULT false
- `specialty` text
- `doctor_id` uuid
- `dentist_id` uuid
- `doctor_name` text
- `items` jsonb NOT NULL DEFAULT '[]'::jsonb
- `subtotal` numeric NOT NULL DEFAULT 0.00
- `total_discount` numeric NOT NULL DEFAULT 0.00
- `total` numeric NOT NULL DEFAULT 0.00
- `total_cost` numeric NOT NULL DEFAULT 0.00
- `total_completed` numeric NOT NULL DEFAULT 0.00
- `total_paid` numeric NOT NULL DEFAULT 0.00
- `balance` numeric NOT NULL DEFAULT 0.00
- `progress_percent` integer NOT NULL DEFAULT 0
- `created_at` timestamp with time zone NOT NULL DEFAULT now()
- `updated_at` timestamp with time zone NOT NULL DEFAULT now()

## `treatment_sessions` (10 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `dental_record_id` uuid NOT NULL
- `session_number` integer NOT NULL
- `session_date` date
- `diagnoses_complications` text
- `procedures` text
- `prescriptions` text
- `signature` text
- `created_at` timestamp with time zone NOT NULL DEFAULT now()
- `updated_at` timestamp with time zone NOT NULL DEFAULT now()

## `vademecum` (7 columnas)
- `id` uuid NOT NULL DEFAULT gen_random_uuid()
- `name` text NOT NULL
- `presentation` text
- `form` text
- `category` text
- `common_dosage` text
- `created_at` timestamp with time zone DEFAULT now()
