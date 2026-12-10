import type { SupabaseClient } from "@supabase/supabase-js";
import type { Task, TaskGroup } from "@/lib/projects/tasks";

export type TaskTemplate = { id: string; name: string };
export type Assignee = { id: string; name: string };

export async function getPlan(supabase: SupabaseClient, projectId: string) {
  const [tasks, groups, templates] = await Promise.all([
    supabase.from("project_tasks").select("id, group_id, depends_on_id, title, description, status, priority, assigned_to, category, start_date, due_date, completed_at, notes, created_at").eq("project_id", projectId).order("position").order("created_at").limit(2000),
    supabase.from("project_task_groups").select("id, name").eq("project_id", projectId).order("position"),
    supabase.from("task_templates").select("id, name").order("name"),
  ]);
  const error = tasks.error ?? groups.error;
  if (error) throw new Error("Project tasks need a database update. Run supabase/migrations/20261209000001_project_tasks.sql in the Supabase SQL editor.");
  return { tasks: tasks.data as Task[], groups: groups.data as TaskGroup[], templates: (templates.data ?? []) as TaskTemplate[] };
}

/** People who can actually open this project: finance managers, plus its manager and team members who have a finance role. */
export async function listAssignees(supabase: SupabaseClient, memberIds: string[]): Promise<Assignee[]> {
  const { data } = await supabase.from("profiles").select("id, full_name, role, finance_role").eq("is_active", true).order("full_name");
  return (data ?? [])
    .filter((p) => p.role === "admin" || p.finance_role === "management" || p.finance_role === "accounts" || (p.finance_role !== "none" && memberIds.includes(p.id)))
    .map((p) => ({ id: p.id as string, name: (p.full_name as string) || "Unnamed" }));
}
