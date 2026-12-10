import { describe, expect, it } from "vitest";
import { calendarDays, describeChange, filterTasks, progress, taskSchema, type Task } from "@/lib/projects/tasks";

const task = (p: Partial<Task>): Task => ({ id: "t", group_id: null, depends_on_id: null, title: "Task", description: "", status: "todo", priority: "medium", assigned_to: null, category: "", start_date: null, due_date: null, completed_at: null, notes: "", created_at: "", ...p });
const today = "2026-12-11";
const tasks = [
  task({ id: "1", status: "completed", due_date: "2026-12-01" }),
  task({ id: "2", due_date: "2026-12-10", assigned_to: "me" }),
  task({ id: "3", status: "blocked", due_date: today, title: "Arrange trees" }),
  task({ id: "4", status: "in_progress", priority: "urgent" }),
];
const all = { view: "all" as const, q: "", assignee: "", priority: "", category: "", status: "", dueBy: "" };
const ids = (f: Partial<Parameters<typeof filterTasks>[1]>) => filterTasks(tasks, { ...all, ...f }, "me", today).map((t) => t.id);

describe("project task logic", () => {
  it("counts progress; completed work is never overdue and today is not overdue", () => {
    expect(progress(tasks, today)).toEqual({ total: 4, completed: 1, pending: 3, inProgress: 1, blocked: 1, overdue: 1, pct: 25 });
    expect(progress([], today).pct).toBe(0);
  });
  it("filters by view, assignee, priority, search and due date", () => {
    expect(ids({ view: "mine" })).toEqual(["2"]);
    expect(ids({ view: "pending" })).toEqual(["2", "3", "4"]);
    expect(ids({ view: "overdue" })).toEqual(["2"]);
    expect(ids({ view: "blocked" })).toEqual(["3"]);
    expect(ids({ assignee: "none", priority: "urgent" })).toEqual(["4"]);
    expect(ids({ q: "TREES" })).toEqual(["3"]);
    expect(ids({ dueBy: "2026-12-10" })).toEqual(["1", "2"]);
  });
  it("builds day, week and month calendars (weeks start Monday)", () => {
    expect(calendarDays(today, "day")).toEqual([today]);
    expect(calendarDays(today, "week")).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
    const month = calendarDays(today, "month");
    expect([month[0], month.at(-1), month.length]).toEqual(["2026-11-30", "2027-01-03", 35]);
  });
  it("says what changed in plain words", () => {
    const before = { title: "A", status: "todo", assigned_to: null, due_date: null };
    expect(describeChange("project_tasks", "UPDATE", before, { ...before, status: "completed" }, String)).toEqual(["Completed task “A”"]);
    expect(describeChange("project_tasks", "UPDATE", { ...before, status: "completed" }, before, String)).toEqual(["Reopened task “A”"]);
    expect(describeChange("project_tasks", "UPDATE", before, { ...before, assigned_to: "u", due_date: "2026-12-20" }, () => "Asha"))
      .toEqual(["Assigned task “A” to Asha", "Deadline of task “A” changed from none to 2026-12-20"]);
  });
  it("needs a title and a sensible date range", () => {
    const project_id = "00000000-0000-4000-8000-000000000001";
    expect(taskSchema.safeParse({ project_id, title: " " }).success).toBe(false);
    expect(taskSchema.safeParse({ project_id, title: "x", start_date: "2026-12-10", due_date: "2026-12-01" }).success).toBe(false);
    expect(taskSchema.safeParse({ project_id, title: "x" }).success).toBe(true);
  });
});
