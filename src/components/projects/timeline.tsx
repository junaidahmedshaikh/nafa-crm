"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/layout";
import { formatDate } from "@/lib/datetime";
import { addDays, calendarDays, isOverdue, type Task } from "@/lib/projects/tasks";

type Mode = "day" | "week" | "month";

export function Timeline({ tasks, today, start, end }: { tasks: Task[]; today: string; start: string | null; end: string | null }) {
  const [mode, setMode] = useState<Mode>("month");
  const [anchor, setAnchor] = useState(today);
  const days = calendarDays(anchor, mode);
  const step = (dir: 1 | -1) => setAnchor((a) => (mode === "month" ? addDays(`${a.slice(0, 7)}-15`, dir * 30) : addDays(a, dir * (mode === "week" ? 7 : 1))));
  const byDue = (a: Task, b: Task) => (a.due_date ?? "").localeCompare(b.due_date ?? "");
  const overdue = tasks.filter((t) => isOverdue(t, today)).sort(byDue);
  const upcoming = tasks.filter((t) => t.status !== "completed" && t.due_date && t.due_date >= today && t.due_date <= addDays(today, 14)).sort(byDue);
  const title = new Map(tasks.map((t) => [t.id, t]));
  const chip = (t: Task) => {
    const dep = t.depends_on_id ? title.get(t.depends_on_id) : undefined;
    return (
      <li key={t.id} title={dep ? `${t.title} (after: ${dep.title})` : t.title}
        className={`truncate rounded px-1.5 py-0.5 text-xs ${isOverdue(t, today) ? "bg-danger/15 text-danger" : t.status === "completed" ? "text-muted line-through" : "bg-surface-muted"}`}>
        {dep ? "↳ " : ""}{t.title}
      </li>
    );
  };
  const list = (rows: Task[], empty: string) => rows.length ? (
    <ul className="divide-y divide-border">{rows.map((t) => (
      <li key={t.id} className="flex justify-between gap-3 px-4 py-2 text-sm">
        <span className="min-w-0 truncate">{t.title}{t.depends_on_id && title.get(t.depends_on_id) && <span className="text-xs text-muted"> · after {title.get(t.depends_on_id)!.title}</span>}</span>
        <span className={`whitespace-nowrap ${isOverdue(t, today) ? "text-danger" : "text-muted"}`}>{formatDate(t.due_date!)}</span>
      </li>
    ))}</ul>
  ) : <p className="px-4 py-3 text-sm text-muted">{empty}</p>;

  return (
    <div className="space-y-4">
      <p className="text-sm"><span className="text-muted">Project:</span> {start ? formatDate(start) : "no start date"} → {end ? formatDate(end) : "no end date"}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title={`Overdue (${overdue.length})`} />{list(overdue, "Nothing is overdue.")}</Card>
        <Card><CardHeader title={`Due in the next 14 days (${upcoming.length})`} />{list(upcoming, "No upcoming deadlines.")}</Card>
      </div>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="flex items-center gap-1">
            <Button size="icon" variant="ghost" aria-label={`Previous ${mode}`} onClick={() => step(-1)}><ChevronLeft className="h-4 w-4" /></Button>
            <Button size="sm" onClick={() => setAnchor(today)}>Today</Button>
            <Button size="icon" variant="ghost" aria-label={`Next ${mode}`} onClick={() => step(1)}><ChevronRight className="h-4 w-4" /></Button>
            <h3 className="ml-2 text-sm font-semibold">{mode === "month" ? new Date(anchor).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }) : mode === "week" ? `Week of ${formatDate(days[0])}` : formatDate(anchor)}</h3>
          </div>
          <div className="flex gap-1">{(["day", "week", "month"] as const).map((m) => <Button key={m} size="sm" variant={mode === m ? "primary" : "ghost"} aria-pressed={mode === m} onClick={() => setMode(m)} className="capitalize">{m}</Button>)}</div>
        </div>
        <div className={mode === "day" ? "" : "overflow-x-auto"}>
          <div className={mode === "day" ? "" : "grid min-w-[700px] grid-cols-7"}>
            {days.map((d) => {
              const due = tasks.filter((t) => t.due_date === d);
              const marks = [d === start && "Project starts", d === end && "Project ends"].filter(Boolean) as string[];
              return (
                <div key={d} className={`min-h-24 border-b border-r border-border p-1.5 ${mode === "month" && d.slice(0, 7) !== anchor.slice(0, 7) ? "opacity-40" : ""}`}>
                  <p className={`mb-1 text-xs ${d === today ? "font-bold text-accent" : "text-muted"}`}>{new Date(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", timeZone: "UTC" })}</p>
                  {marks.map((m) => <p key={m} className="mb-0.5 text-xs font-semibold">{m}</p>)}
                  <ul className="space-y-0.5">{due.map(chip)}</ul>
                  {mode === "day" && !due.length && <p className="text-sm text-muted">No deadlines on this day.</p>}
                </div>
              );
            })}
          </div>
        </div>
      </Card>
    </div>
  );
}
