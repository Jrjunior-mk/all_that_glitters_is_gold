-- TWENDE GREEN - PostgreSQL / Supabase Reference Schema with RLS Policies
-- Default Kenyan Context: Currency KES, Timezone Africa/Nairobi, Weight kg/tonnes

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE organizations (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  org_type TEXT NOT NULL CHECK (org_type IN ('PLATFORM','COLLECTION_AGENCY','RECYCLING_COMPANY','ENVIRONMENTAL_ORG','PARTNER')),
  registration_number TEXT,
  county TEXT DEFAULT 'Nairobi',
  address TEXT,
  phone TEXT,
  email TEXT,
  status TEXT DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  archived_at TIMESTAMPTZ
);

CREATE TABLE roles (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT
);

CREATE TABLE permissions (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  description TEXT
);

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  role_code TEXT NOT NULL REFERENCES roles(code),
  organization_id INTEGER REFERENCES organizations(id),
  agency_id INTEGER,
  customer_id INTEGER,
  volunteer_id INTEGER,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','PENDING')),
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  archived_at TIMESTAMPTZ
);

-- Enable Row-Level Security (RLS) for Supabase/PostgreSQL deployments
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- Example RLS policy: Super Admins see all; users see own profile
CREATE POLICY users_self_or_admin ON users
  FOR SELECT USING (
    auth.jwt() ->> 'role_code' = 'SUPER_ADMIN'
    OR id = (auth.jwt() ->> 'user_id')::INTEGER
  );
