import { z } from "zod";
import { optDate, optText, optUuid, reqText } from "@/lib/validation/common";

export const TASK_STATUSES = ["todo", "in_progress", "completed", "blocked"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = { todo: "To do", in_progress: "In progress", completed: "Completed", blocked: "Blocked" };
export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = { low: "Low", medium: "Medium", high: "High", urgent: "Urgent" };

export type Task = {
  id: string; group_id: string | null; depends_on_id: string | null; title: string; description: string; status: TaskStatus; priority: Priority;
  assigned_to: string | null; category: string; start_date: string | null; due_date: string | null; completed_at: string | null; notes: string; created_at: string;
};
export type TaskGroup = { id: string; name: string };

export const taskSchema = z
  .object({
    project_id: z.string().uuid(),
    title: reqText("Task title", 200),
    description: optText(4000),
    status: z.enum(TASK_STATUSES).default("todo"),
    priority: z.enum(PRIORITIES).default("medium"),
    assigned_to: optUuid,
    group_id: optUuid,
    depends_on_id: optUuid,
    category: optText(100),
    start_date: optDate,
    due_date: optDate,
    notes: optText(4000),
  })
  .refine((t) => !t.start_date || !t.due_date || t.due_date >= t.start_date, { path: ["due_date"], message: "Due date cannot be before the start date" });

export const isOverdue = (t: Pick<Task, "status" | "due_date">, today: string) => t.status !== "completed" && !!t.due_date && t.due_date < today;

export function progress(tasks: Pick<Task, "status" | "due_date">[], today: string) {
  const count = (f: (t: Pick<Task, "status" | "due_date">) => boolean) => tasks.filter(f).length;
  const total = tasks.length, completed = count((t) => t.status === "completed");
  return {
    total, completed, pending: total - completed, inProgress: count((t) => t.status === "in_progress"), blocked: count((t) => t.status === "blocked"),
    overdue: count((t) => isOverdue(t, today)), pct: total ? Math.round((completed / total) * 100) : 0,
  };
}

export const VIEWS = [["all", "All"], ["mine", "My tasks"], ["pending", "Pending"], ["completed", "Completed"], ["overdue", "Overdue"], ["in_progress", "In progress"], ["blocked", "Blocked"]] as const;
export type View = (typeof VIEWS)[number][0];
export type TaskFilter = { view: View; q: string; assignee: string; priority: string; category: string; status: string; dueBy: string };

export function filterTasks<T extends Task>(tasks: T[], f: TaskFilter, userId: string, today: string): T[] {
  const q = f.q.trim().toLowerCase();
  return tasks.filter((t) =>
    (f.view === "all" || (f.view === "mine" ? t.assigned_to === userId : f.view === "pending" ? t.status !== "completed" : f.view === "overdue" ? isOverdue(t, today) : t.status === f.view)) &&
    (!q || `${t.title} ${t.description} ${t.notes} ${t.category}`.toLowerCase().includes(q)) &&
    (!f.assignee || (f.assignee === "none" ? !t.assigned_to : t.assigned_to === f.assignee)) &&
    (!f.priority || t.priority === f.priority) &&
    (!f.category || t.category === f.category) &&
    (!f.status || t.status === f.status) &&
    (!f.dueBy || (!!t.due_date && t.due_date <= f.dueBy)));
}

const DAY = 86_400_000;
export const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10);

/** The days shown for a calendar view: one day, a Monday-to-Sunday week, or whole weeks covering the month. */
export function calendarDays(anchor: string, mode: "day" | "week" | "month"): string[] {
  if (mode === "day") return [anchor];
  const monday = (iso: string) => addDays(iso, -((new Date(iso).getUTCDay() + 6) % 7));
  if (mode === "week") return Array.from({ length: 7 }, (_, i) => addDays(monday(anchor), i));
  const [y, m] = anchor.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const days: string[] = [];
  for (let d = monday(`${anchor.slice(0, 7)}-01`); d <= addDays(monday(last), 6); d = addDays(d, 1)) days.push(d);
  return days;
}

type Row = Record<string, unknown> | null;
/** One audit row (old/new values) as the plain-language things that happened. */
export function describeChange(table: string, action: string, oldRow: Row, newRow: Row, nameOf: (id: string) => string): string[] {
  const row = newRow ?? oldRow ?? {};
  const what = table === "project_tasks" ? "task" : table === "project_task_groups" ? "task group" : "project";
  const title = String(row.title ?? row.name ?? "");
  const named = title ? `${what} “${title}”` : what;
  if (action === "INSERT") return [`Created ${named}`];
  if (action === "DELETE") return [`Deleted ${named}`];
  const o = oldRow ?? {}, n = newRow ?? {};
  const changed = Object.keys(n).filter((k) => !["updated_at", "completed_at", "position"].includes(k) && JSON.stringify(o[k]) !== JSON.stringify(n[k]));
  const out: string[] = [];
  if (table === "project_tasks") {
    if (changed.includes("status")) out.push(n.status === "completed" ? `Completed ${named}` : o.status === "completed" ? `Reopened ${named}` : `Marked ${named} ${TASK_STATUS_LABELS[n.status as TaskStatus]?.toLowerCase()}`);
    if (changed.includes("assigned_to")) out.push(n.assigned_to ? `Assigned ${named} to ${nameOf(String(n.assigned_to))}` : `Unassigned ${named}`);
    if (changed.includes("due_date")) out.push(`Deadline of ${named} changed from ${o.due_date ?? "none"} to ${n.due_date ?? "none"}`);
  }
  const rest = changed.filter((k) => !(table === "project_tasks" && ["status", "assigned_to", "due_date"].includes(k)));
  if (rest.length) out.push(`Updated ${named}: ${rest.map((k) => k.replace(/_/g, " ")).join(", ")}`);
  return out;
}
