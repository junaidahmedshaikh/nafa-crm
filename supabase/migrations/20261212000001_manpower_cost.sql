-- Manpower is a project cost: what each person has EARNED (daily rate x recorded attendance), the same rule as the Manpower tab.
-- It is filed under "Manpower & Staffing". Do not also enter the same wages as expenses, or they are counted twice.
-- shortcut: the category is found by name; renaming "Manpower & Staffing" drops manpower from costs, so store a category key if renaming is ever needed.

create or replace view public.project_cost_lines with (security_invoker = true) as
select e.project_id, e.category_id, e.expense_date as cost_date, e.cost_amount as amount, 'expense'::text as source, e.id as source_id
from public.expense_list e where e.deleted_at is null and e.approval_status = 'approved'
union all
select r.project_id, r.category_id, r.expense_date, r.amount, 'reimbursement', r.id
from public.reimbursements r
where r.deleted_at is null and r.status in ('approved', 'reimbursed') and r.expense_id is null
union all
select a.project_id, c.id, t.work_date,
       round(a.daily_rate * case t.status when 'half_day' then 0.5 when 'absent' then 0 else 1 end, 2)::numeric(14, 2), 'manpower', a.id
from public.manpower_attendance t
join public.manpower_assignments a on a.id = t.assignment_id
join public.expense_categories c on c.name = 'Manpower & Staffing'
where t.status <> 'absent';

create or replace view public.project_finance_summary with (security_invoker = true) as
select p.id as project_id, p.name, p.status, p.company_id, p.start_date, p.end_date, p.approved_value, p.final_billing_amount,
       coalesce(p.start_date, (p.created_at at time zone 'Asia/Kolkata')::date) as basis_date,
       coalesce((select sum(r.amount) from public.project_revenue_items r where r.project_id = p.id and r.deleted_at is null and r.approved and r.kind = 'additional_charge'), 0) as additional_charges,
       coalesce((select sum(r.amount) from public.project_revenue_items r where r.project_id = p.id and r.deleted_at is null and r.approved and r.kind = 'change_order'), 0) as change_orders,
       coalesce((select sum(i.grand_total - i.cgst - i.sgst - i.igst) from public.project_invoices pi join public.invoices i on i.id = pi.invoice_id
                 where pi.project_id = p.id and i.state = 'issued'), 0) as invoiced_ex_gst,
       coalesce((select sum(i.cgst + i.sgst + i.igst) from public.project_invoices pi join public.invoices i on i.id = pi.invoice_id
                 where pi.project_id = p.id and i.state = 'issued'), 0) as gst_collected,
       coalesce((select sum(i.grand_total) from public.project_invoices pi join public.invoices i on i.id = pi.invoice_id
                 where pi.project_id = p.id and i.state = 'issued'), 0) as invoiced_total,
       coalesce((select sum(ip.amount) from public.project_invoices pi join public.invoices i on i.id = pi.invoice_id
                 join public.invoice_payments ip on ip.invoice_id = i.id and ip.voided_at is null
                 where pi.project_id = p.id and i.state = 'issued'), 0) as received,
       coalesce((select sum(b.amount) from public.project_budgets b where b.project_id = p.id), 0) as budget_total,
       coalesce((select sum(l.amount) from public.project_cost_lines l where l.project_id = p.id and l.source = 'expense'), 0) as expense_cost,
       coalesce((select sum(l.amount) from public.project_cost_lines l where l.project_id = p.id and l.source = 'reimbursement'), 0) as reimbursement_cost,
       coalesce((select sum(e.gst_amount) from public.expense_list e where e.project_id = p.id and e.deleted_at is null and e.approval_status = 'approved' and e.gst_recoverable), 0) as gst_input_recoverable,
       coalesce((select sum(e.total_amount) from public.expense_list e where e.project_id = p.id and e.deleted_at is null and e.approval_status = 'approved'), 0) as bills_total,
       coalesce((select sum(e.paid_amount) from public.expense_list e where e.project_id = p.id and e.deleted_at is null and e.approval_status = 'approved'), 0) as bills_paid,
       coalesce((select sum(l.amount) from public.project_cost_lines l where l.project_id = p.id and l.source = 'manpower'), 0) as manpower_cost
from public.projects p
where p.deleted_at is null;
