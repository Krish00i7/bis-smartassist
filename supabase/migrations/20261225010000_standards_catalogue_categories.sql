-- ManakMitra Milestone 8.6: expand Standards Catalogue categories.
-- Adds Jewellery, Industrial Equipment and Safety Products while preserving
-- the five existing categories used by current catalogue records.

begin;

alter table public.standards_catalogue
  drop constraint if exists standards_catalogue_category_check;

alter table public.standards_catalogue
  add constraint standards_catalogue_category_check check (
    category in (
      'Electronics & IT',
      'Construction & Materials',
      'Food Products',
      'Electrical Equipment',
      'Consumer Products',
      'Jewellery',
      'Industrial Equipment',
      'Safety Products'
    )
  );

comment on table public.standards_catalogue is
  'Limited catalogue of verified Indian Standard metadata from the public BIS Standards Portal. Not the complete BIS database. Published rows are readable by authenticated users; admins manage all rows.';

commit;
