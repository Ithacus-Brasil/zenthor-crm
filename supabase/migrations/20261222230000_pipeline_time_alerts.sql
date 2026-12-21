alter table public.app_settings
  add column qualified_alert_minutes integer not null default 30
    constraint app_settings_qualified_alert_minutes_valid
    check (qualified_alert_minutes between 1 and 10080),
  add column unanswered_alert_minutes integer not null default 30
    constraint app_settings_unanswered_alert_minutes_valid
    check (unanswered_alert_minutes between 1 and 10080);
