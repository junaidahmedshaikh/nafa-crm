import type { SupabaseClient } from "@supabase/supabase-js";
import {
  LEAD_STATUSES, OPEN_STATUSES, PROPOSAL_STATUSES, QUALIFIED_STATUSES, type LeadStatus,
} from "@/lib/constants";
import { istDayBounds, istMonthStart } from "@/lib/datetime";
import { followUpTabCounts } from "@/lib/data/followups";
import { paymentsReceivedTotal } from "@/lib/documents/totals";
import type { FollowUpRow, Lead } from "@/lib/types";

export type DashboardData = {
  metrics: {
    activeLeads: number;
    newThisMonth: number;
    qualified: number;
    proposalsPending: number;
    wonThisMonth: number;
    overdueFollowUps: number;
    dueToday: number;
    quotationsAwaiting: number;
    quotationsAccepted: number;
    invoicesOutstanding: number;
    invoicesOverdue: number;
    totalReceived: number;
  };
  pipeline: { status: LeadStatus; count: number; revenue: number }[];
  recentLeads: Lead[];
  upcomingFollowUps: FollowUpRow[];
  monthStartDate: string; // YYYY-MM-DD in IST, for drill-down links
  totalLeads: number;
};

type Counts = {
  active_leads: number; new_this_month: number; qualified: number; proposals_pending: number; won_this_month: number; total_leads: number;
  quotations_awaiting: number; quotations_accepted: number; invoices_outstanding: number; invoices_overdue: number; followups_overdue: number; followups_today: number;
};

/** All headline counts in one database round trip (dashboard_counts); the previous one-query-per-number path is the fallback. */
async function headlineCounts(supabase: SupabaseClient, now: Date, monthStart: Date): Promise<Counts> {
  const { start, end } = istDayBounds(now);
  const { data, error } = await supabase.rpc("dashboard_counts", {
    p_month_start: monthStart.toISOString(), p_today_start: start.toISOString(), p_today_end: end.toISOString(),
  });
  if (!error && data && typeof data === "object") return data as Counts;

  const leadCount = () => supabase.from("leads").select("id", { count: "exact", head: true }).is("archived_at", null);
  const head = (table: string, col: string, val: string) => supabase.from(table).select("id", { count: "exact", head: true }).eq(col, val);
  const [active, created, qualified, proposals, won, follow, total, qAwaiting, qAccepted, invOutstanding, invOverdue] = await Promise.all([
    leadCount().in("status", OPEN_STATUSES),
    leadCount().gte("created_at", monthStart.toISOString()),
    leadCount().in("status", QUALIFIED_STATUSES),
    leadCount().in("status", PROPOSAL_STATUSES),
    leadCount().eq("status", "won").gte("closed_at", monthStart.toISOString()),
    followUpTabCounts(supabase, now),
    leadCount(),
    head("quotations", "status", "sent"),
    head("quotations", "status", "accepted"),
    head("invoices", "state", "issued"),
    head("invoice_list", "payment_status", "overdue"),
  ]);
  return {
    active_leads: active.count ?? 0, new_this_month: created.count ?? 0, qualified: qualified.count ?? 0, proposals_pending: proposals.count ?? 0,
    won_this_month: won.count ?? 0, total_leads: total.count ?? 0, quotations_awaiting: qAwaiting.count ?? 0, quotations_accepted: qAccepted.count ?? 0,
    invoices_outstanding: invOutstanding.count ?? 0, invoices_overdue: invOverdue.count ?? 0, followups_overdue: follow.overdue, followups_today: follow.today,
  };
}

export async function getDashboardData(supabase: SupabaseClient, now = new Date()): Promise<DashboardData> {
  const monthStart = istMonthStart(now);
  const [c, pipelineRes, recent, upcoming, totalReceived] = await Promise.all([
    headlineCounts(supabase, now, monthStart),
    supabase.from("pipeline_summary").select("*"),
    supabase.from("lead_list").select("*").is("archived_at", null).order("created_at", { ascending: false }).limit(6),
    supabase.from("follow_up_list").select("*").eq("status", "pending").order("due_at", { ascending: true }).limit(8),
    paymentsReceivedTotal(supabase),
  ]);

  const byStatus = new Map<string, { count: number; revenue: number }>();
  for (const r of (pipelineRes.data ?? []) as { status: string; lead_count: number; expected_revenue_inr: number | string }[]) {
    byStatus.set(r.status, { count: r.lead_count, revenue: Number(r.expected_revenue_inr) });
  }

  const ist = new Date(monthStart.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

  return {
    metrics: {
      activeLeads: c.active_leads,
      newThisMonth: c.new_this_month,
      qualified: c.qualified,
      proposalsPending: c.proposals_pending,
      wonThisMonth: c.won_this_month,
      overdueFollowUps: c.followups_overdue,
      dueToday: c.followups_today,
      quotationsAwaiting: c.quotations_awaiting,
      quotationsAccepted: c.quotations_accepted,
      invoicesOutstanding: c.invoices_outstanding,
      invoicesOverdue: c.invoices_overdue,
      totalReceived,
    },
    pipeline: LEAD_STATUSES.map((status) => ({
      status,
      count: byStatus.get(status)?.count ?? 0,
      revenue: byStatus.get(status)?.revenue ?? 0,
    })),
    recentLeads: (recent.data ?? []) as Lead[],
    upcomingFollowUps: (upcoming.data ?? []) as FollowUpRow[],
    monthStartDate: ist,
    totalLeads: c.total_leads,
  };
}
