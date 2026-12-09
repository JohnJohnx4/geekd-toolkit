create function public.loot_buy_approval_status(p_transaction_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
 b public.loot_buy_transactions%rowtype;
 approval_threshold numeric;
 approved boolean;
begin
 if not public.employee_can_use_tools() then raise exception 'Employee access is required.'; end if;
 select * into b from public.loot_buy_transactions where id = p_transaction_id;
 if not found then raise exception 'Buy was not found.'; end if;
 select threshold into strict approval_threshold from public.employee_approval_rules where action = 'buy_payout';
 select exists (
   select 1 from public.loot_buy_authorizations a
   join public.loot_staff_profiles s on s.user_id = a.approved_by and s.is_active
   join public.employee_role_permissions r on r.role = s.role and r.high_value_approval
   where a.buy_transaction_id = b.id and a.fingerprint = public.buy_authorization_fingerprint(b)
 ) into approved;
 return jsonb_build_object(
   'threshold', approval_threshold,
   'required', b.total_cash_offer > approval_threshold,
   'approved', approved,
   'can_approve', public.has_employee_permission('high_value_approval')
 );
end;
$$;
revoke all on function public.loot_buy_approval_status(uuid) from public, anon;
grant execute on function public.loot_buy_approval_status(uuid) to authenticated;
notify pgrst, 'reload schema';
