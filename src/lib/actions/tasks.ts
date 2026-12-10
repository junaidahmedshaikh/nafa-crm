"use server";

import { authorized } from "@/lib/auth";
import { fail, friendlyDbError, isUuid, refresh } from "@/lib/actions/util";
import { taskSchema } from "@/lib/projects/tasks";
import type { ActionResult } from "@/lib/types";
import { fieldErrorsFrom } from "@/lib/validation/common";

type Result = ActionResult<null>;
type DbError = { code?: string; message: string };
const done = (projectId: string): Result => { refresh([`/projects/${projectId}`]); return { ok: true, data: null }; };
const dbFail = (e: DbError) => fail(e.code === "23505" ? "That name is already used." : e.code === "23514" ? "Check the dates, group and linked task." : friendlyDbError(e));
const GONE = "This item no longer exists, or you do not have access to it.";

// RLS limits every statement below to projects the caller may work on; zero rows back means "not yours".

export async function saveTask(values: unknown, id?: string): Promise<Result> {
  return authorized(async ({ supabase }) => {
    const parsed = taskSchema.safeParse(values);
    if (!parsed.success) return fail("Please fix the highlighted fields.", fieldErrorsFrom(parsed.error));
    const { project_id, ...t } = parsed.data;
    if (id && !isUuid(id)) return fail(GONE);
    const row = { ...t, description: t.description ?? "", category: t.category ?? "", notes: t.notes ?? "" };
    const q = id
      ? supabase.from("project_tasks").update(row).eq("id", id).eq("project_id", project_id)
      : supabase.from("project_tasks").insert({ ...row, project_id, position: Math.floor(Date.now() / 1000) }); // new tasks go last
    const { data, error } = await q.select("id");
    if (error) return dbFail(error);
    return data?.length ? done(project_id) : fail(GONE);
  });
}

export async function setTaskDone(projectId: string, id: string, completed: boolean): Promise<Result> {
  return authorized(async ({ supabase }) => {
    if (!isUuid(id) || !isUuid(projectId)) return fail(GONE);
    const { data, error } = await supabase.from("project_tasks").update({ status: completed ? "completed" : "todo" }).eq("id", id).eq("project_id", projectId).select("id");
    if (error) return dbFail(error);
    return data?.length ? done(projectId) : fail(GONE);
  });
}

export async function deleteTaskItem(projectId: string, kind: "task" | "group", id: string): Promise<Result> {
  return authorized(async ({ supabase }) => {
    if (!isUuid(id) || !isUuid(projectId)) return fail(GONE);
    const { data, error } = await supabase.from(kind === "task" ? "project_tasks" : "project_task_groups").delete().eq("id", id).eq("project_id", projectId).select("id");
    if (error) return dbFail(error);
    return data?.length ? done(projectId) : fail(GONE);
  });
}

export async function saveGroup(projectId: string, name: string, id?: string): Promise<Result> {
  return authorized(async ({ supabase }) => {
    const n = name.trim().slice(0, 150);
    if (!n) return fail("Group name is required.");
    if (!isUuid(projectId) || (id && !isUuid(id))) return fail(GONE);
    const q = id
      ? supabase.from("project_task_groups").update({ name: n }).eq("id", id).eq("project_id", projectId)
      : supabase.from("project_task_groups").insert({ project_id: projectId, name: n, position: Math.floor(Date.now() / 1000) });
    const { data, error } = await q.select("id");
    if (error) return dbFail(error);
    return data?.length ? done(projectId) : fail(GONE);
  });
}

export async function applyTemplate(projectId: string, templateId: string): Promise<Result> {
  return authorized(async ({ supabase }) => {
    if (!isUuid(projectId) || !isUuid(templateId)) return fail(GONE);
    const { error } = await supabase.rpc("apply_task_template", { p_project: projectId, p_template: templateId });
    return error ? dbFail(error) : done(projectId);
  });
}

/** Saves this project's groups and task titles as a reusable checklist. Ungrouped tasks go under "General". */
export async function saveAsTemplate(projectId: string, name: string): Promise<Result> {
  return authorized(async ({ supabase }) => {
    const n = name.trim().slice(0, 150);
    if (!n || !isUuid(projectId)) return fail("Template name is required.");
    const [g, t] = await Promise.all([
      supabase.from("project_task_groups").select("id, name").eq("project_id", projectId).order("position"),
      supabase.from("project_tasks").select("group_id, title").eq("project_id", projectId).order("position"),
    ]);
    if (g.error || t.error) return dbFail((g.error ?? t.error)!);
    const titles = (id: string | null) => t.data.filter((x) => x.group_id === id).map((x) => x.title as string);
    const groups = [...g.data.map((x) => ({ name: x.name as string, tasks: titles(x.id) })), { name: "General", tasks: titles(null) }].filter((x) => x.tasks.length);
    if (!groups.length) return fail("Add some tasks before saving a template.");
    const { error } = await supabase.from("task_templates").insert({ name: n, groups });
    return error ? dbFail(error) : done(projectId);
  });
}

export async function deleteTemplate(projectId: string, templateId: string): Promise<Result> {
  return authorized(async ({ supabase }) => {
    if (!isUuid(templateId)) return fail(GONE);
    const { data, error } = await supabase.from("task_templates").delete().eq("id", templateId).select("id");
    if (error) return dbFail(error);
    return data?.length ? done(projectId) : fail("Only the person who created a template, or a manager, can delete it.");
  });
}
