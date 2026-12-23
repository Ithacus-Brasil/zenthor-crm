alter table public.products
  add column charge_cost_brl numeric(8, 2)
    constraint products_charge_cost_brl_nonnegative
    check (charge_cost_brl is null or charge_cost_brl >= 0);

update public.products
set charge_cost_brl = 2.00
where charge_cost_brl is null;
