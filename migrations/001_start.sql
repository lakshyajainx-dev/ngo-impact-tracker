create table orgs(
  id uuid primary key default gen_random_uuid(), name text not null, about text not null default '', contact text not null default '',
  slug text unique not null, public_on boolean not null default false, demo boolean not null default false, created_at timestamptz not null default now());
create table users(
  id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  name text not null, login text unique not null, pass text not null, role text not null check(role in ('admin','coordinator','volunteer')),
  active boolean not null default true, created_at timestamptz not null default now(), seen_at timestamptz);
create table sessions(id text primary key, user_id uuid not null references users on delete cascade, expires_at timestamptz not null);
create table attempts(key text not null, at timestamptz not null default now());
create index on attempts(key, at);
create table links(
  id text primary key, org_id uuid not null references orgs on delete cascade, role text, user_id uuid references users on delete cascade,
  uses_left int not null, expires_at timestamptz not null, created_by uuid references users on delete set null, created_at timestamptz not null default now());
create table programmes(
  id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade, name text not null,
  kind text not null default 'outreach' check(kind in ('teaching','outreach')), unit text not null default 'people' check(unit in ('children','people','animals','items')),
  goal int, active boolean not null default true);
create unique index on programmes(org_id, lower(name));
create table places(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade, name text not null, active boolean not null default true);
create unique index on places(org_id, lower(name));
create table funders(
  id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade, name text not null,
  received numeric(14,2) not null default 0, note text not null default '', active boolean not null default true);
create unique index on funders(org_id, lower(name));
create table activities(
  id uuid primary key, org_id uuid not null references orgs on delete cascade, date date not null,
  programme_id uuid not null references programmes, place_id uuid not null references places, funder_id uuid references funders,
  reached int not null check(reached >= 0), method text not null check(method in ('register','signin','headcount','estimate')),
  volunteers int not null default 0, hours numeric(6,1) not null default 0, spend numeric(14,2) not null default 0,
  notes text not null default '', evidence text not null default '',
  status text not null default 'waiting' check(status in ('waiting','checked','returned')), return_note text not null default '',
  created_by uuid references users on delete set null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  checked_by uuid references users on delete set null, checked_at timestamptz, deleted_at timestamptz);
create index on activities(org_id, date desc);
create table learners(
  id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade, code text not null,
  name text not null default '', grp text not null, birth_year int, joined date not null, left_on date,
  consent_on date, consent_how text not null default '', unique(org_id, code), check(name = '' or consent_on is not null));
create table attendance(
  activity_id uuid not null references activities on delete cascade, learner_id uuid not null references learners on delete cascade, primary key(activity_id, learner_id));
create index on attendance(learner_id);
create table levels(
  id uuid primary key default gen_random_uuid(), learner_id uuid not null references learners on delete cascade,
  subject text not null check(subject in ('reading','maths')), level int not null check(level between 0 and 4), date date not null,
  by_user uuid references users on delete set null, unique(learner_id, subject, date));
create table audit(id bigint generated always as identity primary key, org_id uuid not null references orgs on delete cascade, at timestamptz not null default now(), who text not null, what text not null);
create index on audit(org_id, id desc);
