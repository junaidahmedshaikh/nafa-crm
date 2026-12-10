import { StatCard } from "@/components/finance/bits";
import type { progress } from "@/lib/projects/tasks";

export function ProgressSummary({ p }: { p: ReturnType<typeof progress> }) {
  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1 flex justify-between text-sm"><span className="font-medium">Project completion</span><span className="tabular-nums">{p.pct}% · {p.completed} of {p.total} tasks</span></div>
        <div role="progressbar" aria-label="Project completion" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100} className="h-2.5 overflow-hidden rounded-full bg-surface-muted">
          <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${p.pct}%` }} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Total tasks" value={String(p.total)} />
        <StatCard label="Completed" value={String(p.completed)} tone={p.completed ? "good" : "neutral"} />
        <StatCard label="Pending" value={String(p.pending)} />
        <StatCard label="In progress" value={String(p.inProgress)} />
        <StatCard label="Overdue" value={String(p.overdue)} tone={p.overdue ? "bad" : "neutral"} />
        <StatCard label="Blocked" value={String(p.blocked)} tone={p.blocked ? "bad" : "neutral"} />
      </div>
    </div>
  );
}
