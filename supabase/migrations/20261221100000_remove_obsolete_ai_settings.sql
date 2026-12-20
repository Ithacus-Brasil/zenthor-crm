begin;

drop function public.save_ai_rules(jsonb);
drop table public.ai_rules;
drop function public.guard_ai_system_rule();
drop type public.ai_rule_kind;

alter table public.ai_settings
  drop column instructions,
  drop column tone_formality,
  drop column emojis_enabled,
  drop column max_message_chars,
  drop column tone_notes,
  drop column qualification_fields,
  drop column qualification_notes,
  drop column other_city_instructions;

alter table public.ai_settings
  alter column visit_cities set default array['Goiânia']::text[];

update public.ai_settings
set visit_cities = array['Goiânia']::text[];

drop function public.ai_qualification_fields_valid(jsonb);
drop type public.ai_tone;

commit;
