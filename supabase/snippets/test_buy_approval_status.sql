begin;
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-000000000701','approval-super@example.invalid'),
 ('00000000-0000-0000-0000-000000000702','approval-staff@example.invalid'),
 ('00000000-0000-0000-0000-000000000703','approval-guest@example.invalid');
insert into public.loot_staff_profiles(user_id,display_name,role) values
 ('00000000-0000-0000-0000-000000000701','Approval Super','super_admin'),
 ('00000000-0000-0000-0000-000000000702','Approval Staff','card_supervisor');
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000701',true);
do $$
declare seller uuid; buy uuid; status jsonb;
begin
 update public.employee_approval_rules set threshold=1000 where action='buy_payout';
 insert into public.loot_customers(name) values('Approval test') returning id into seller;
 insert into public.loot_buy_transactions(customer_id,buy_type,buy_items,cash_offer,appraised_value)
 values(seller,'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon'),1000,2000) returning id into buy;
 status := public.loot_buy_approval_status(buy);
 if (status->>'required')::boolean then raise exception 'Exact threshold incorrectly requires approval'; end if;
 update public.loot_buy_transactions set cash_offer=1250 where id=buy;
 status := public.loot_buy_approval_status(buy);
 if not (status->>'required')::boolean or (status->>'approved')::boolean or not (status->>'can_approve')::boolean then raise exception 'High value approval status incorrect'; end if;
 perform public.authorize_loot_buy(buy);
 if not (public.loot_buy_approval_status(buy)->>'approved')::boolean then raise exception 'Approval not recognized'; end if;
 update public.loot_buy_transactions set cash_offer=1300 where id=buy;
 if (public.loot_buy_approval_status(buy)->>'approved')::boolean then raise exception 'Changed offer retained stale approval'; end if;
 perform public.authorize_loot_buy(buy);
 update public.loot_staff_profiles set is_active=false where user_id='00000000-0000-0000-0000-000000000701';
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000702',true);
 status := public.loot_buy_approval_status(buy);
 if (status->>'approved')::boolean or (status->>'can_approve')::boolean then raise exception 'Inactive approver or supervisor permission incorrect'; end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000703',true);
 begin
   perform public.loot_buy_approval_status(buy);
   raise exception 'Non-employee could read approval status';
 exception when raise_exception then if sqlerrm <> 'Employee access is required.' then raise; end if; end;
end $$;
rollback;
