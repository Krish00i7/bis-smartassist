-- ManakMitra Milestone 7A: functional standards catalogue.
-- Non-destructive. Creates a new public.standards_catalogue table with RLS.
-- Authenticated users can read published records only. Administrators
-- (profiles.role = 'admin') can manage all records. Seed metadata comes from
-- the public BIS Standards Portal (standards.bis.gov.in). Descriptions are
-- original ManakMitra summaries. No Indian Standard document is copied.

begin;

create table public.standards_catalogue (
  id uuid primary key default gen_random_uuid(),
  is_number text not null,
  title text not null,
  publication_year integer not null,
  category text not null,
  description text not null,
  standard_status text not null default 'published',
  official_reference_url text not null,
  last_verified_at date,
  review_status text not null default 'draft',
  verified_by uuid references auth.users (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint standards_catalogue_is_number_unique unique (is_number),
  constraint standards_catalogue_is_number_length check (
    char_length(btrim(is_number)) between 2 and 80
  ),
  constraint standards_catalogue_title_length check (
    char_length(btrim(title)) between 3 and 300
  ),
  constraint standards_catalogue_year_check check (
    publication_year between 1900 and 2100
  ),
  constraint standards_catalogue_category_check check (
    category in (
      'Electronics & IT',
      'Construction & Materials',
      'Food Products',
      'Electrical Equipment',
      'Consumer Products'
    )
  ),
  constraint standards_catalogue_description_length check (
    char_length(btrim(description)) between 30 and 2000
  ),
  constraint standards_catalogue_standard_status_check check (
    standard_status in ('published', 'withdrawn', 'superseded')
  ),
  constraint standards_catalogue_url_shape check (
    official_reference_url ~ '^https://([A-Za-z0-9-]+\.)*bis\.gov\.in(/[^[:space:]<>"]*)?$'
    and char_length(official_reference_url) <= 2000
  ),
  constraint standards_catalogue_review_status_check check (
    review_status in ('draft', 'published', 'archived')
  ),
  constraint standards_catalogue_published_verified check (
    review_status <> 'published' or last_verified_at is not null
  )
);

comment on table public.standards_catalogue is
  'Limited catalogue of verified Indian Standard metadata from the public BIS Standards Portal. Not the complete BIS database. Published rows are readable by authenticated users; admins manage all rows.';
comment on column public.standards_catalogue.description is
  'Original ManakMitra summary. Not copied BIS text and not a substitute for the official standard.';
comment on column public.standards_catalogue.standard_status is
  'Status shown on the BIS Standards Portal when the record was verified.';
comment on column public.standards_catalogue.review_status is
  'Catalogue visibility: draft and archived rows are visible to admins only.';

create index standards_catalogue_review_status_idx
  on public.standards_catalogue (review_status);
create index standards_catalogue_category_idx
  on public.standards_catalogue (category);

alter table public.standards_catalogue enable row level security;

create function public.standards_is_admin_v1()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and lower(btrim(coalesce(p.role, ''))) = 'admin'
  );
$$;

comment on function public.standards_is_admin_v1() is
  'True when the signed-in user has profiles.role = admin. Used by standards catalogue RLS policies.';

revoke all on function public.standards_is_admin_v1() from public, anon;
grant execute on function public.standards_is_admin_v1() to authenticated;

create policy standards_catalogue_select_published
  on public.standards_catalogue
  for select
  to authenticated
  using (review_status = 'published' or public.standards_is_admin_v1());

create policy standards_catalogue_insert_admin
  on public.standards_catalogue
  for insert
  to authenticated
  with check (public.standards_is_admin_v1());

create policy standards_catalogue_update_admin
  on public.standards_catalogue
  for update
  to authenticated
  using (public.standards_is_admin_v1())
  with check (public.standards_is_admin_v1());

create policy standards_catalogue_delete_admin
  on public.standards_catalogue
  for delete
  to authenticated
  using (public.standards_is_admin_v1());

revoke all on table public.standards_catalogue from public, anon, authenticated;
grant select, insert, update, delete on table public.standards_catalogue to authenticated;
grant select, insert, update, delete on table public.standards_catalogue to service_role;

-- Verified seed records. Metadata checked on the public BIS Standards Portal
-- on 2026-12-23. Descriptions are original ManakMitra summaries.
insert into public.standards_catalogue (
  is_number, title, publication_year, category, description,
  standard_status, official_reference_url, last_verified_at, review_status
)
values
  (
    'IS/IEC 62368 (Part 1):2023',
    'Audio Video Information and Communication Technology Equipment - Part 1: Safety Requirements (Second Revision)',
    2023,
    'Electronics & IT',
    'Safety requirements for audio, video, information and communication technology equipment. This is the second revision and the Indian adoption of IEC 62368-1:2023. The BIS Standards Portal lists a review in 2025. Open the official BIS page for the full scope and any amendment notices.',
    'published',
    'https://standards.bis.gov.in/website/standard-details?encryptedId=eyJpdiI6ImlCdGpqVm41bEVHQnNTKzFqSVJmMWc9PSIsInZhbHVlIjoiUGJQamljMnpjQ2RkMkZFUFZ6NVA5UT09IiwibWFjIjoiNWE4NzdiMjVhZWYzMTIwMDFlMjdmNjQ3MWEyM2NjOGE4MjZlMGVjMTQ1NDMyMGMwM2EzNmNiODkxYzcyZjEyZSIsInRhZyI6IiJ9',
    '2026-12-23',
    'published'
  ),
  (
    'IS 16046 (Part 2):2018',
    'Secondary Cells and Batteries Containing Alkaline or Other Non-Acid Electrolytes - Safety Requirements for Portable Sealed Secondary Cells and for Batteries Made from Them for Use in Portable Applications Part 2 Lithium Systems (Second Revision)',
    2018,
    'Electronics & IT',
    'Safety requirements for portable sealed secondary lithium cells and batteries made from them for use in portable applications. This part covers lithium systems and the portal lists IEC 62133-2:2017 as the corresponding international standard. Open the official BIS page for the current status and amendments.',
    'published',
    'https://standards.bis.gov.in/website/standard-details?encryptedId=eyJpdiI6IjZIVWxEWUNPWWZCa0phdUl0MzhjRUE9PSIsInZhbHVlIjoia0NFQ1RpK1AzaitBbGpLTDhBY1pOUT09IiwibWFjIjoiMmM2MWViNDFiNjlmY2I0NTVjN2U4NTA1MjU4YWQyOWVjZWUyZTY4ZDAzN2FjNDA3OTIzNTEzZWExOWFmNGY0ZSIsInRhZyI6IiJ9',
    '2026-12-23',
    'published'
  ),
  (
    'IS 456:2000',
    'Plain and reinforced concrete - Code of practice (Fourth Revision)',
    2000,
    'Construction & Materials',
    'Code of practice for plain and reinforced concrete in construction. This is the fourth revision. The BIS Standards Portal page reviewed on 23 December 2026 shows a review in 2025 and six amendments. Open the official BIS page for the amendments and current requirements.',
    'published',
    'https://standards.bis.gov.in/website/standard-details?encryptedId=eyJpdiI6IkJqZmJUbm9GK1RlVHlZR1lLejA2VWc9PSIsInZhbHVlIjoiQ09wWjc1UVRxc1pVYlRka0o2RGtwdz09IiwibWFjIjoiMjJlMTFmYTBiNjRhMzNlOTBmYTk3ZjZkMWI2ZTE4ZTkzZGRmZjNjYjgwODg2NzY4Mzk0NDhlNGExOWNlYmI4NyIsInRhZyI6IiJ9',
    '2026-12-23',
    'published'
  ),
  (
    'IS 269:2015',
    'Ordinary portland cement - Specification (Sixth Revision)',
    2015,
    'Construction & Materials',
    'Specification for ordinary portland cement. This is the sixth revision. The BIS Standards Portal lists it for mandatory certification, with one amendment and a reaffirmation in December 2025. Open the official BIS page for the complete requirements and amendment details.',
    'published',
    'https://standards.bis.gov.in/website/standard-details?encryptedId=eyJpdiI6IllVckt0UVdpRkd4enYvUGRhSUU2UFE9PSIsInZhbHVlIjoibUxZNk51OEZpYVg0SU9uZmthbFNyZz09IiwibWFjIjoiZTk1Y2VkOTc5OWRlN2Q2YzNlMTRkMDJlZTA1M2EyMzM3ZmM4NDJiNTI3OTZhNWMwZDIxZjIwOTM5ZjQ4ZjczMiIsInRhZyI6IiJ9',
    '2026-12-23',
    'published'
  ),
  (
    'IS 1786:2008',
    'High Strength Deformed Steel Bars and Wires for Concrete Reinforcement - Specification (Fourth Revision)',
    2008,
    'Construction & Materials',
    'Specification for high strength deformed steel bars and wires used for concrete reinforcement. This is the fourth revision. The BIS Standards Portal lists it for mandatory certification, with four amendments and a reaffirmation in January 2023. Open the official BIS page for current requirements.',
    'published',
    'https://standards.bis.gov.in/website/standard-details?encryptedId=eyJpdiI6InhjNnN3M21BY3NvK21JYWhVLzBWVGc9PSIsInZhbHVlIjoic0JpUlpTTTZ5K2l3Y0tTUitTQmZrZz09IiwibWFjIjoiN2U0ODgwYjE4ZTVhZTgyOGE3YjAxZDlkMWE5MTkwM2IyZWE2N2UwNTdlODhhMTJmMjJmN2ZkMjU3ZjFlZDZhZiIsInRhZyI6IiJ9',
    '2026-12-23',
    'published'
  ),
  (
    'IS 10500:2012',
    'Drinking Water - Specification (Second Revision)',
    2012,
    'Food Products',
    'Specification for drinking water. This is the second revision. The BIS Standards Portal lists four amendments and a review in 2023. Open the official BIS page for the complete text, amendments and current requirements.',
    'published',
    'https://standards.bis.gov.in/website/standard-details?encryptedId=eyJpdiI6IkdneDZYWXpySi9CZW5qV3VFZGs0R1E9PSIsInZhbHVlIjoicmNCTzFmNy9Mc2JNSlVraTI0UjNMUT09IiwibWFjIjoiYjQzYjE2NjU3MTJmNzA0ZWE2ZDdlZjNmNzBkYTYyMzEzZjkxYWZmZmM1MTlmZTVkNTc4NDA0YTcxNGEwM2JmNiIsInRhZyI6IiJ9',
    '2026-12-23',
    'published'
  ),
  (
    'IS 14543:2024',
    'Packaged Drinking Water Other than Packaged Natural Mineral Water - Specification (Third Revision)',
    2024,
    'Food Products',
    'Specification for packaged drinking water other than packaged natural mineral water. This is the third revision and it replaces IS 14543:2016. The BIS Standards Portal lists it under voluntary certification. Open the official BIS page for the scope and current requirements.',
    'published',
    'https://standards.bis.gov.in/website/standard-details?encryptedId=eyJpdiI6ImlDQVBRa2RJNXV4bjVTRVRwTFNUK3c9PSIsInZhbHVlIjoiTUtKNzJLL00ra0oyOUs1MFl5ZjQvZz09IiwibWFjIjoiYTZlNzI5YjFmNTE3YmJiZTkzMDhiNGU3NGZiMjE1MzUyMmFjOTRlMjE0YjczMDE2M2U1YTNmNWVjMDEwZTk0MCIsInRhZyI6IiJ9',
    '2026-12-23',
    'published'
  ),
  (
    'IS 302 (Part 1):2024',
    'Household and Similar Electrical Appliances - Safety Part 1 General Requirements (Seventh Revision)',
    2024,
    'Electrical Equipment',
    'General safety requirements for household and similar electrical appliances. This is the seventh revision and it replaces IS 302 (Part 1):2008. The BIS Standards Portal lists IEC 60335-1:2020 as the corresponding international standard. Open the official BIS page for current details.',
    'published',
    'https://standards.bis.gov.in/website/standard-details?encryptedId=eyJpdiI6ImxpTENqVjJpMHJWWVJCS2txQ01xMWc9PSIsInZhbHVlIjoicEhRelUvVFlTa3UvUVlzQy9FQktpUT09IiwibWFjIjoiOTYxMjJkYzIzYjcyZmNlY2IzZDdiNTRlZDdkMThmNWU0MGVhZDJjNTkxMzAxZTI4Y2ViNzQ2ZjBhNWYzZTBkOSIsInRhZyI6IiJ9',
    '2026-12-23',
    'published'
  ),
  (
    'IS 694:2010',
    'Polyvinyl chloride insulated unsheathed and sheathed cables/cords with rigid and flexible conductor for rated voltages up to and including 1 100 V (Fourth Revision)',
    2010,
    'Electrical Equipment',
    'Specification for polyvinyl chloride insulated cables and cords with rigid and flexible conductors for rated voltages up to and including 1 100 V. This is the fourth revision. The BIS Standards Portal lists it for mandatory certification. Open the official BIS page for the amendments and current requirements.',
    'published',
    'https://standards.bis.gov.in/website/standard-details?encryptedId=eyJpdiI6IktodXlHU090SzdhZXZRTTZDZHZqN0E9PSIsInZhbHVlIjoiTEl4aERPSjY1M3JNWndYd1U5a2QyZz09IiwibWFjIjoiODY1ZTNlNjYwNzgwODA3ZGM2NmEyZjIzMjY3N2QyZjU1MTNhMTk1ZWM1MjU3YTFhZDQzMGY0ZjFmMjhkMjczNyIsInRhZyI6IiJ9',
    '2026-12-23',
    'published'
  ),
  (
    'IS 1417:2016',
    'Gold and gold alloys, jewellery/artefacts - Fineness and marking - Specification (Fourth Revision)',
    2016,
    'Consumer Products',
    'Specification for the fineness and marking of gold and gold alloys used in jewellery and artefacts. This is the fourth revision. It is the Indian Standard referenced in the BIS gold hallmarking framework. The BIS Standards Portal lists three amendments. Open the official BIS page for the current text.',
    'published',
    'https://standards.bis.gov.in/website/standard-details?encryptedId=eyJpdiI6Ii9QT2xDVnBSNzNEemV4Q1FvT2IvYlE9PSIsInZhbHVlIjoicGFvYnR2dy91WElrMWxRQVZQMGNmQT09IiwibWFjIjoiZTVkMzI5MDY5YmQzZmRiNDM0NTIyYmEwYmMwZDgxZTJmYTVhOTY1ZDgwMmRlYTk3Yjg2OGY4OGYzYWZiNjI5NSIsInRhZyI6IiJ9',
    '2026-12-23',
    'published'
  ),
  (
    'IS 9873 (Part 1):2025',
    'Safety of Toys Part 1: Safety Aspects Related to Mechanical and Physical Properties (Fifth Revision)',
    2025,
    'Consumer Products',
    'Safety requirements for toys, Part 1: mechanical and physical properties. This is the fifth revision and it replaces IS 9873 (Part 1):2019. The BIS Standards Portal lists it for mandatory certification. Open the official BIS page for current requirements and transition notices.',
    'published',
    'https://standards.bis.gov.in/website/standard-details?encryptedId=eyJpdiI6IkJqWURpVVp5eVJuL2FhdGtxVlUyN1E9PSIsInZhbHVlIjoib3hnM3ZiZ0tKWlhxWlgvK0lNRVRBQT09IiwibWFjIjoiYzkzOGE1ZmE1ZjVkNDMyM2QxMjQxOTcwODkyNDY5ZmRjZDUwYmMzOGRlYTc5ZjdiNzA2ODdlOTZjMmQyNWQ0YiIsInRhZyI6IiJ9&standardNumber=IS%209873%20(Part%201):2025',
    '2026-12-23',
    'published'
  )
on conflict (is_number) do nothing;

commit;
