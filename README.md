# DentiApp Online - SaaS Clínico Odontológico Multi-Tenant

> Plataforma web administrativa integral para clínicas dentales y consultorios odontológicos independientes, diseñada bajo arquitectura moderna Next.js (App Router), TypeScript y Supabase (PostgreSQL con Row Level Security).

---

## 🎯 Visión General

**DentiApp Online** centraliza y digitaliza el ciclo completo de atención odontológica: desde la calendarización de citas y el seguimiento de tratamientos hasta el cumplimiento normativo médico oficial del Ministerio de Salud Pública del Ecuador (MSP - Formulario 033).

Diseñada con un enfoque de alto rendimiento, arquitectura multi-tenant y estricto aislamiento de datos clínicos entre consultorios.

---

## 🚀 Módulos y Capacidades Principales

### 1. Odontograma & Periodontograma Clínico Interactivo
- **Odontograma Visual en Tiempo Real:** Barra de herramientas rápida para marcar diagnósticos y procedimientos (caries, obturaciones, coronas, endodoncias).
- **Periodontograma Completo:** Mapeo de bolsas periodontales, recesión gingival y movilidad dental con persistencia por cuadrante.
- **Formulario 033 MSP (Ecuador):** Generación y exportación de la historia clínica oficial de odontología alineada al estándar del Ministerio de Salud Pública (Páginas 1 y 2, secciones N, O, P).

### 2. Agenda y Gestión de Citas
- Navegación interactiva por día y vista de columnas semanales.
- Validación de notas clínicas, estados de asistencia (confirmada, atendida, cancelada).
- Trazabilidad del profesional a cargo y horario asignado.

### 3. Ficha Médica y Pacientes
- Historial clínico unificado con antecedentes médicos, alergias y evoluciones.
- Exportación digital en PDF y captura de evidencia clínica con `html2canvas-pro` y `html2pdf.js`.

### 4. Arquitectura Multi-Tenant & Seguridad
- Aislamiento estricto de clínicas mediante políticas de **Row Level Security (RLS)** en PostgreSQL.
- Generación automática de slugs amigables por clínica para acceso dedicado (`/clinica-central`).
- Control de acceso basado en roles (Administrador, Odontólogo, Recepción).

---

## 🛠️ Stack Tecnológico

- **Framework Web:** Next.js (App Router / SSR) con React
- **Lenguaje:** TypeScript (tipado estricto)
- **Persistencia & Autenticación:** Supabase (`@supabase/ssr`, PostgreSQL, RLS)
- **Estilos & UI:** Tailwind CSS, DaisyUI, Framer Motion (animaciones fluidas), Lucide Icons
- **Generación Documental:** `html2canvas-pro`, `html2pdf.js`
- **Testing:** Vitest (pruebas unitarias y de integración)

---

## 🧪 Calidad de Código y Pruebas

El proyecto cuenta con suites de pruebas automatizadas para garantizar la confiabilidad clínica:

```bash
# Ejecutar pruebas unitarias con Vitest
npm run test:run
```

---

## 📦 Despliegue y Configuración Local

### Requisitos Previos
- Node.js >= 18.0.0
- Instancia activa de Supabase (URL y claves públicas/anónimas)

### 1. Clonar e instalar
```bash
git clone https://github.com/jaimedrodriguezf-netizen/dentiapp-online.git
cd dentiapp-online
npm install
```

### 2. Variables de Entorno (`.env.local`)
Puedes guiarte con la plantilla en `docs/env.example`:

```env
NEXT_PUBLIC_SUPABASE_URL=tu_supabase_url
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=tu_supabase_publishable_o_anon_key
# o alternativamente:
# NEXT_PUBLIC_SUPABASE_ANON_KEY=tu_supabase_anon_key
```

### 3. Iniciar entorno de desarrollo
```bash
npm run dev
```

---

## 📄 Licencia y Autor

Desarrollado y mantenido por **Ing. Jaime Daniel Rodríguez** ([jaimedrodriguezf@gmail.com](mailto:jaimedrodriguezf@gmail.com)).  
LinkedIn: [linkedin.com/in/jaime-rodriguez-981463262](https://linkedin.com/in/jaime-rodriguez-981463262) | Portafolio: [januscore.pro](https://januscore.pro)
