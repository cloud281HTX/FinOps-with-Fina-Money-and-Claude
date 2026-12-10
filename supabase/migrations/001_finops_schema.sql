-- FinOps Portal Relational Schema Migration Reference (PostgreSQL / Supabase)
-- Matches the canonical enums and tables for Workers, Clients, Work Requests, Line Items, and Invoices.

CREATE TYPE worker_category AS ENUM ('us_1099', 'foreign_contractor');
CREATE TYPE tax_doc_status AS ENUM ('pending', 'w9_collected', 'w8ben_collected');
CREATE TYPE pricing_model AS ENUM ('fixed_price', 'per_unit');
CREATE TYPE request_status AS ENUM (
  'draft',
  'pending_approval',
  'approved_awaiting_send',
  'sent_verified',
  'paid',
  'rejected'
);
CREATE TYPE reminder_stage AS ENUM (
  'none',
  'upcoming_3d',
  'due_today',
  'overdue_7d',
  'overdue_15d'
);

CREATE TABLE IF NOT EXISTS workers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  category worker_category NOT NULL DEFAULT 'us_1099',
  tax_status tax_doc_status NOT NULL DEFAULT 'pending',
  tin_last4 TEXT,
  tax_form_storage_path TEXT,
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  billing_email TEXT NOT NULL,
  payment_terms_days INTEGER NOT NULL DEFAULT 15,
  fina_customer_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS work_requests (
  id TEXT PRIMARY KEY,
  requester_user_id UUID NOT NULL,
  requester_email TEXT NOT NULL,
  client_id UUID NOT NULL REFERENCES clients(id),
  worker_id UUID NOT NULL REFERENCES workers(id),
  completion_date DATE NOT NULL,
  proof_url TEXT,
  deliverable_file_name TEXT,
  notes TEXT,
  status request_status NOT NULL DEFAULT 'pending_approval',
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS work_line_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_request_id TEXT NOT NULL REFERENCES work_requests(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  pricing pricing_model NOT NULL DEFAULT 'fixed_price',
  quantity NUMERIC(12, 2) NOT NULL DEFAULT 1,
  client_unit_rate NUMERIC(12, 2) NOT NULL,
  contractor_unit_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE,
  work_request_id TEXT NOT NULL REFERENCES work_requests(id),
  client_id UUID NOT NULL REFERENCES clients(id),
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE NOT NULL,
  client_total NUMERIC(12, 2) NOT NULL,
  contractor_payout_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  pdf_storage_path TEXT,
  fina_sync_status TEXT NOT NULL DEFAULT 'pending' CHECK (fina_sync_status IN ('pending', 'synced', 'failed')),
  fina_error_log TEXT,
  status request_status NOT NULL DEFAULT 'approved_awaiting_send',
  sent_confirmed_at TIMESTAMPTZ,
  sent_screenshot_path TEXT,
  sent_verified BOOLEAN NOT NULL DEFAULT FALSE,
  reminder_stage reminder_stage NOT NULL DEFAULT 'none',
  last_reminder_sent_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
