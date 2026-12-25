"use client";

import { useEffect, useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ListChecks, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ProgressSummary } from "@/components/projects/progress";
import { Badge, type Tone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Card, EmptyState } from "@/components/ui/layout";
import { ConfirmDialog, Modal, useConfirm } from "@/components/ui/modal";
import { applyTemplate, deleteTaskItem, deleteTemplate, saveAsTemplate, saveGroup, saveTask, setTaskDone } from "@/lib/actions/tasks";
import { formatDate } from "@/lib/datetime";
import type { Assignee, TaskTemplate } from "@/lib/projects/repo";
import { PRIORITIES, PRIORITY_LABELS, TASK_STATUSES, TASK_STATUS_LABELS, VIEWS, filterTasks, isOverdue, progress, type Priority, type Task, type TaskFilter, type TaskGroup, type TaskStatus, type View } from "@/lib/projects/tasks";

const PRIORITY_TONE: Record<Priority, Tone> = { low: "neutral", medium: "info", high: "warning", urgent: "danger" };
const STATUS_TONE: Record<TaskStatus, Tone> = { todo: "neutral", in_progress: "accent", completed: "success", blocked: "danger" };
const NO_FILTER: TaskFilter = { view: "all", q: "", assignee: "", priority: "", category: "", status: "", dueBy: "" };

type Props = { projectId: string; tasks: Task[]; groups: TaskGroup[]; templates: TaskTemplate[]; assignees: Assignee[]; userId: string; today: string; readOnly: boolean };

export function TasksTab({ projectId, tasks, groups, templates, assignees, userId, today, readOnly }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const [shown, toggle] = useOptimistic(tasks, (list, c: { id: string; done: boolean }) => list.map((t) => (t.id === c.id ? { ...t, status: (c.done ? "completed" : "todo") as TaskStatus } : t)));
  const [f, setF] = useState(NO_FILTER);
  const [editing, setEditing] = useState<Task | "new" | null>(null);
  const [removing, setRemoving] = useState<{ kind: "task" | "group"; id: string; name: string } | null>(null);
  const [naming, setNaming] = useState<{ kind: "group" | "template"; id?: string; value: string } | null>(null);
  const [quick, setQuick] = useState({ title: "", group_id: "" });
  const set = (k: keyof TaskFilter) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  // Pick up colleagues' changes when this tab comes back into view.
  useEffect(() => {
    const onShow = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [router]);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok?: string, after?: () => void) =>
    start(async () => { const r = await fn(); if (!r.ok) { toast.error(r.error ?? "Something went wrong"); return; } if (ok) toast.success(ok); after?.(); });

  const name = new Map(assignees.map((a) => [a.id, a.name]));
  const title = new Map(shown.map((t) => [t.id, t]));
  const categories = [...new Set(shown.map((t) => t.category).filter(Boolean))].sort();
  const visible = filterTasks(shown, f, userId, today);
  const filtering = JSON.stringify(f) !== JSON.stringify(NO_FILTER);
  const sections = [...groups, { id: "", name: groups.length ? "Ungrouped" : "Tasks" }]
    .map((g) => ({ ...g, all: shown.filter((t) => (t.group_id ?? "") === g.id), rows: visible.filter((t) => (t.group_id ?? "") === g.id) }))
    .filter((g) => g.rows.length || (!filtering && g.id));

  return (
    <div className="space-y-4">
      <ProgressSummary p={progress(shown, today)} />

      {!readOnly && (
        <Card className="space-y-3 p-4">
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (quick.title.trim()) run(() => saveTask({ project_id: projectId, title: quick.title, group_id: quick.group_id }), undefined, () => setQuick((q) => ({ ...q, title: "" })));
            }}
          >
            <Input aria-label="New task title" placeholder="Add a task and press Enter…" value={quick.title} onChange={(e) => setQuick((q) => ({ ...q, title: e.target.value }))} maxLength={200} className="flex-1" />
            <Select aria-label="Group for the new task" value={quick.group_id} onChange={(e) => setQuick((q) => ({ ...q, group_id: e.target.value }))} className="sm:w-56">
              <option value="">No group</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </Select>
            <Button type="submit" variant="primary" loading={pending}><Plus className="h-4 w-4" aria-hidden />Add task</Button>
          </form>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => setEditing("new")}>Add with details</Button>
            <Button size="sm" onClick={() => setNaming({ kind: "group", value: "" })}>New group</Button>
            <Button size="sm" disabled={!tasks.length} onClick={() => setNaming({ kind: "template", value: "" })}>Save as template</Button>
            <Select aria-label="Add a checklist from a template" value="" disabled={pending || !templates.length} className="w-60"
              onChange={(e) => e.target.value && run(() => applyTemplate(projectId, e.target.value), "Checklist added")}>
              <option value="">Add checklist from template…</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
            {templates.length > 0 && (
              <Select aria-label="Delete a template" value="" disabled={pending} className="w-44"
                onChange={async (e) => { const tid = e.target.value; if (tid && await confirm({ title: "Delete this template?", description: "Tasks already added to projects stay.", confirmLabel: "Delete" })) run(() => deleteTemplate(projectId, tid), "Template deleted"); }}>
                <option value="">Delete template…</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            )}
          </div>
        </Card>
      )}

      <Card>
        <div role="tablist" aria-label="Task views" className="flex gap-1 overflow-x-auto border-b border-border px-3 pt-2">
          {VIEWS.map(([v, label]) => (
            <button key={v} role="tab" type="button" aria-selected={f.view === v} onClick={() => setF((x) => ({ ...x, view: v as View }))}
              className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${f.view === v ? "border-accent" : "border-transparent text-muted hover:text-foreground"}`}>{label}</button>
          ))}
        </div>
        <div className="grid gap-2 p-3 sm:grid-cols-3 lg:grid-cols-6">
          <Input aria-label="Search tasks" placeholder="Search tasks…" value={f.q} onChange={set("q")} />
          <Select aria-label="Filter by assignee" value={f.assignee} onChange={set("assignee")}><option value="">Anyone</option><option value="none">Unassigned</option>{assignees.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
          <Select aria-label="Filter by priority" value={f.priority} onChange={set("priority")}><option value="">Any priority</option>{PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}</Select>
          <Select aria-label="Filter by category" value={f.category} onChange={set("category")}><option value="">Any category</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
          <Select aria-label="Filter by status" value={f.status} onChange={set("status")}><option value="">Any status</option>{TASK_STATUSES.map((s) => <option key={s} value={s}>{TASK_STATUS_LABELS[s]}</option>)}</Select>
          <label className="flex items-center gap-2 text-xs text-muted">Due by<Input type="date" value={f.dueBy} onChange={set("dueBy")} /></label>
        </div>
        {filtering && <p className="px-3 pb-2 text-xs text-muted">{visible.length} of {shown.length} tasks · <button type="button" className="underline" onClick={() => setF(NO_FILTER)}>Clear</button></p>}
      </Card>

      {sections.length === 0 && <Card><EmptyState icon={ListChecks} title={filtering ? "No tasks match" : "No tasks yet"} description={filtering ? "Try another view or clear the filters." : "Type a task above, or add a checklist from a template."} /></Card>}

      {sections.map((g) => (
        <Card key={g.id || "none"}>
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <h3 className="text-sm font-semibold">{g.name} <span className="ml-1 font-normal text-muted">{g.all.filter((t) => t.status === "completed").length}/{g.all.length}</span></h3>
            {g.id && !readOnly && (
              <span className="flex gap-1">
                <Button variant="ghost" size="icon" aria-label={`Rename ${g.name}`} onClick={() => setNaming({ kind: "group", id: g.id, value: g.name })}><Pencil className="h-4 w-4" /></Button>
                <Button variant="ghost" size="icon" aria-label={`Delete group ${g.name}`} onClick={() => setRemoving({ kind: "group", id: g.id, name: g.name })}><Trash2 className="h-4 w-4" /></Button>
              </span>
            )}
          </div>
          <ul className="divide-y divide-border">
            {g.rows.map((t) => {
              const done = t.status === "completed", late = isOverdue(t, today), dep = t.depends_on_id ? title.get(t.depends_on_id) : undefined;
              return (
                <li key={t.id} className="flex items-start gap-3 px-4 py-3">
                  <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer" checked={done} disabled={readOnly} aria-label={`${done ? "Reopen" : "Complete"} ${t.title}`}
                    onChange={(e) => { const checked = e.target.checked; start(async () => { toggle({ id: t.id, done: checked }); const r = await setTaskDone(projectId, t.id, checked); if (!r.ok) toast.error(r.error); }); }} />
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm font-medium ${done ? "text-muted line-through" : ""}`}>{t.title}</p>
                    {t.description && <p className="whitespace-pre-wrap text-xs text-muted">{t.description}</p>}
                    {t.notes && <p className="whitespace-pre-wrap text-xs text-muted">Note: {t.notes}</p>}
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                      {!done && t.status !== "todo" && <Badge tone={STATUS_TONE[t.status]}>{TASK_STATUS_LABELS[t.status]}</Badge>}
                      <Badge tone={PRIORITY_TONE[t.priority]}>{PRIORITY_LABELS[t.priority]}</Badge>
                      {t.assigned_to && <span>{name.get(t.assigned_to) ?? "Former member"}</span>}
                      {t.category && <span>{t.category}</span>}
                      {t.start_date && <span>Starts {formatDate(t.start_date)}</span>}
                      {t.due_date && <span className={late ? "font-semibold text-danger" : ""}>{late ? "Overdue · " : "Due "}{formatDate(t.due_date)}</span>}
                      {dep && <span className={dep.status !== "completed" && !done ? "text-danger" : ""}>After: {dep.title}</span>}
                      <span>Added {formatDate(t.created_at)}</span>
                      {done && t.completed_at && <span>Completed {formatDate(t.completed_at)}</span>}
                    </div>
                  </div>
                  {!readOnly && (
                    <span className="flex shrink-0 gap-1">
                      <Button variant="ghost" size="icon" aria-label={`Edit ${t.title}`} onClick={() => setEditing(t)}><Pencil className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon" aria-label={`Delete ${t.title}`} onClick={() => setRemoving({ kind: "task", id: t.id, name: t.title })}><Trash2 className="h-4 w-4" /></Button>
                    </span>
                  )}
                </li>
              );
            })}
            {g.rows.length === 0 && <li className="px-4 py-3 text-sm text-muted">No tasks in this group yet.</li>}
          </ul>
        </Card>
      ))}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "New task" : "Edit task"} className="max-w-2xl">
        {editing && <TaskForm projectId={projectId} task={editing === "new" ? null : editing} tasks={shown} groups={groups} assignees={assignees} onDone={() => setEditing(null)} />}
      </Modal>
      <Modal open={!!naming} onClose={() => setNaming(null)} title={naming?.kind === "template" ? "Save as checklist template" : naming?.id ? "Rename group" : "New task group"} className="max-w-md">
        {naming && (
          <form className="flex gap-2" onSubmit={(e) => {
            e.preventDefault();
            run(() => (naming.kind === "template" ? saveAsTemplate(projectId, naming.value) : saveGroup(projectId, naming.value, naming.id)), "Saved", () => setNaming(null));
          }}>
            <Input aria-label="Name" autoFocus required maxLength={150} value={naming.value} onChange={(e) => setNaming({ ...naming, value: e.target.value })} className="flex-1" />
            <Button type="submit" variant="primary" loading={pending}>Save</Button>
          </form>
        )}
      </Modal>
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} pending={pending} confirmLabel="Delete"
        title={`Delete “${removing?.name ?? ""}”?`}
        description={removing?.kind === "group" ? "Its tasks are kept and move to Ungrouped." : "This task will be removed. This cannot be undone."}
        onConfirm={() => removing && run(() => deleteTaskItem(projectId, removing.kind, removing.id), "Deleted", () => setRemoving(null))} />
      {dialog}
    </div>
  );
}

function TaskForm({ projectId, task, tasks, groups, assignees, onDone }: { projectId: string; task: Task | null; tasks: Task[]; groups: TaskGroup[]; assignees: Assignee[]; onDone: () => void }) {
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const values = { ...Object.fromEntries(new FormData(e.currentTarget)), project_id: projectId };
        start(async () => {
          const r = await saveTask(values, task?.id);
          if (r.ok) { toast.success("Task saved"); onDone(); return; }
          setErrors(r.fieldErrors ?? {}); toast.error(r.error);
        });
      }}
    >
      <Field label="Task title" required error={errors.title} className="sm:col-span-2">{(p) => <Input {...p} name="title" defaultValue={task?.title} maxLength={200} />}</Field>
      <Field label="Description / instructions" error={errors.description} className="sm:col-span-2">{(p) => <Textarea {...p} name="description" rows={2} defaultValue={task?.description} />}</Field>
      <Field label="Status">{(p) => <Select {...p} name="status" defaultValue={task?.status ?? "todo"}>{TASK_STATUSES.map((s) => <option key={s} value={s}>{TASK_STATUS_LABELS[s]}</option>)}</Select>}</Field>
      <Field label="Priority">{(p) => <Select {...p} name="priority" defaultValue={task?.priority ?? "medium"}>{PRIORITIES.map((s) => <option key={s} value={s}>{PRIORITY_LABELS[s]}</option>)}</Select>}</Field>
      <Field label="Assigned to">{(p) => <Select {...p} name="assigned_to" defaultValue={task?.assigned_to ?? ""}><option value="">— Unassigned —</option>{assignees.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>}</Field>
      <Field label="Group">{(p) => <Select {...p} name="group_id" defaultValue={task?.group_id ?? ""}><option value="">— No group —</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select>}</Field>
      <Field label="Start date" error={errors.start_date}>{(p) => <Input {...p} type="date" name="start_date" defaultValue={task?.start_date ?? ""} />}</Field>
      <Field label="Due date" error={errors.due_date}>{(p) => <Input {...p} type="date" name="due_date" defaultValue={task?.due_date ?? ""} />}</Field>
      <Field label="Category" error={errors.category}>{(p) => <Input {...p} name="category" defaultValue={task?.category} maxLength={100} />}</Field>
      <Field label="Depends on" hint="A task that has to finish first">{(p) => <Select {...p} name="depends_on_id" defaultValue={task?.depends_on_id ?? ""}><option value="">— Nothing —</option>{tasks.filter((t) => t.id !== task?.id).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</Select>}</Field>
      <Field label="Internal notes / comments" error={errors.notes} className="sm:col-span-2">{(p) => <Textarea {...p} name="notes" rows={2} defaultValue={task?.notes} />}</Field>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button onClick={onDone} disabled={pending}>Cancel</Button>
        <Button type="submit" variant="primary" loading={pending}>Save task</Button>
      </div>
    </form>
  );
}
