import { taskTextMatch } from "./task-search";
import { TaskMatch } from "./task-match";
import { useState } from "react";
import { Bot, ChevronRight, CircleHelp, ListChecks, UserRound } from "lucide-react";
import { PersonAvatar } from "@/components/person-avatar";
import { plainTitle } from "@/lib/board-view";
import { questionCounts } from "@/lib/plan-fields";
import { readTaskOutline, stepsProgress } from "@/lib/plan-markdown";
import { cn } from "@/lib/utils";
import { PRIORITY_STYLE, STATUS_STYLE, pluralize } from "./plan-model";
import { taskOwner, type GroupBy, type TaskGroup, type ListSort } from "./task-list-model";

function TaskRow({
  term,
  row,
  detailed,
  by,
  onOpen,
}: {
  detailed: boolean;
  term: string;
  row: TaskGroup["rows"][number];
  by: GroupBy;
  onOpen: (id: string) => void;
}) {
  const { task, section } = row;
  const status = STATUS_STYLE[task.status];
  const priority = PRIORITY_STYLE[task.priority];
  const title = plainTitle(task.title);
  const steps = stepsProgress(task.steps ?? []);
  const questions = questionCounts(task.questions).open;
  const match = taskTextMatch(task, task.description, term);
  const owner = taskOwner(task);
  const summary = detailed ? readTaskOutline(task.description).body : "";
  const next = detailed ? task.steps?.find((step) => !step.done) : null;
  const question = detailed
    ? (task.questions?.find((q) => q.status === "open" && q.blocking) ??
      task.questions?.find((q) => q.status === "open"))
    : null;
  return (
    <button
      type="button"
      onClick={() => onOpen(task.id)}
      data-list-task=""
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        const buttons = event.currentTarget
          .closest("[data-task-list]")
          ?.querySelectorAll<HTMLButtonElement>("[data-list-task]");
        if (!buttons) return;
        event.preventDefault();
        const index = Array.from(buttons).indexOf(event.currentTarget);
        buttons[index + (event.key === "ArrowDown" ? 1 : -1)]?.focus();
      }}
      title={title}
      className="flex w-full scroll-mt-24 items-center gap-3 border-b px-4 py-2.5 text-left text-xs text-muted-foreground hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:px-8"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span
          className={cn(
            "break-words text-sm font-medium text-foreground",
            !detailed && "line-clamp-2 md:truncate md:block",
            task.status === "done" && "text-muted-foreground",
          )}
        >
          {title}
        </span>
        {match && <TaskMatch text={match} term={term} />}
        {summary && !match && (
          <span className="line-clamp-2 break-words leading-relaxed">{plainTitle(summary)}</span>
        )}
        {question && (
          <span className="line-clamp-2 break-words text-foreground">
            <span className="font-medium">
              {question.blocking ? "Blocking question" : "Question"} ·{" "}
            </span>
            {question.body}
          </span>
        )}
        {next && <span className="line-clamp-2 break-words">Next · {next.text}</span>}
        {detailed && Boolean(task.labels?.length) && (
          <span className="flex flex-wrap gap-1">
            {task.labels.map((tag) => (
              <span key={tag} className="rounded border px-1.5 py-0.5 text-[11px] break-all">
                {tag}
              </span>
            ))}
          </span>
        )}
        <span className="flex min-w-0 items-center gap-2 md:hidden">
          <span className="truncate">{by === "status" ? section : status.label}</span>
          {by !== "priority" && <span className="shrink-0">{priority.label}</span>}
        </span>
      </span>
      {questions > 0 && (
        <span className="flex items-center gap-1 text-foreground">
          <CircleHelp size={14} />
          {questions}
          <span className="sr-only"> open questions</span>
        </span>
      )}
      {steps.total > 0 && (
        <span className="hidden items-center gap-1 tabular-nums lg:flex">
          <ListChecks size={14} />
          {steps.done}/{steps.total}
          <span className="sr-only"> steps</span>
        </span>
      )}
      {by !== "section" && (
        <span
          title={section}
          className={cn("w-32 truncate", by === "status" ? "hidden md:block" : "hidden xl:block")}
        >
          {section}
        </span>
      )}
      {by !== "status" && (
        <span className="hidden w-24 items-center gap-2 md:flex">
          <span className={cn("size-2 rounded-full", status.dot)} />
          {status.label}
        </span>
      )}
      {by !== "priority" && (
        <span className="hidden w-20 items-center gap-2 md:flex">
          <span className={cn("size-1.5 rounded-full", priority.dot)} />
          {priority.label}
        </span>
      )}
      <span className="flex shrink-0 items-center gap-2 md:w-28" title={owner}>
        {task.assigned_user_id ? (
          <PersonAvatar person={task.assigned_user} size="sm" />
        ) : task.assigned_agent_id ? (
          <Bot size={16} />
        ) : (
          <UserRound size={15} />
        )}
        <span className="max-md:sr-only md:truncate">{owner}</span>
      </span>
    </button>
  );
}

export function PlanTaskList({
  term,
  groups,
  sort,
  onSort,
  collapsed,
  setCollapsed,
  by,
  onGroup,
  onOpen,
  onReset,
  total,
}: {
  term: string;
  groups: TaskGroup[];
  sort: ListSort;
  onSort: (sort: ListSort) => void;
  collapsed: Set<string>;
  setCollapsed: (ids: Set<string>) => void;
  by: GroupBy;
  onGroup: (by: GroupBy) => void;
  onOpen: (id: string) => void;
  onReset: () => void;
  total: number;
}) {
  const [detailed, setDetailed] = useState(false);
  const count = groups.reduce((n, g) => n + g.rows.length, 0);
  return (
    <div data-task-list="" className="min-h-0 flex-1 pb-24 md:overflow-y-auto md:pb-8">
      <div className="flex flex-wrap items-center gap-2 px-4 py-2 text-xs text-muted-foreground md:px-8">
        <span role="status" className="mr-auto">
          {count === total ? pluralize(count, "task") : count + " of " + pluralize(total, "task")}
        </span>
        <button
          type="button"
          aria-pressed={detailed}
          className="rounded-md border px-2.5 h-9 aria-pressed:bg-accent aria-pressed:text-foreground"
          onClick={() => setDetailed((value) => !value)}
        >
          Show details
        </button>
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:justify-between">
          <label className="flex items-center gap-2">
            Group by
            <select
              className="h-9 rounded-md border bg-card px-2 font-medium text-foreground"
              value={by}
              onChange={(event) => {
                setCollapsed(new Set());
                onGroup(event.target.value as GroupBy);
              }}
            >
              <option value="status">Status</option>
              <option value="section">Section</option>
              <option value="priority">Priority</option>
              <option value="assignee">Assignee</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            Sort by
            <select
              className="h-9 rounded-md border bg-card px-2 font-medium text-foreground"
              value={sort}
              onChange={(event) => onSort(event.target.value as ListSort)}
            >
              <option value="plan">Plan order</option>
              <option value="priority">Priority</option>
              <option value="title">Title</option>
              <option value="questions">Questions</option>
            </select>
          </label>
        </div>
      </div>
      {!count && (
        <div className="py-12 text-center text-sm text-muted-foreground">
          {total ? (
            <>
              No matching tasks.{" "}
              <button type="button" className="text-foreground underline" onClick={onReset}>
                Clear filters
              </button>
            </>
          ) : (
            "No tasks yet."
          )}
        </div>
      )}
      {groups.map((group) => {
        const closed = collapsed.has(group.id);
        return (
          <section key={group.id} aria-label={group.label}>
            <h3 className="bg-muted md:sticky md:top-0 md:z-10">
              <button
                type="button"
                aria-expanded={!closed}
                className="flex w-full items-center gap-2 bg-background/40 px-4 py-2.5 text-sm font-medium md:px-8"
                onClick={() => {
                  const next = new Set(collapsed);
                  if (closed) next.delete(group.id);
                  else next.add(group.id);
                  setCollapsed(next);
                }}
              >
                <ChevronRight
                  className={cn("size-4 shrink-0 text-muted-foreground", !closed && "rotate-90")}
                />
                <span
                  className={cn("size-2.5 shrink-0 rounded-full", group.dot)}
                  style={{ backgroundColor: group.color }}
                />
                <span className="truncate">{group.label}</span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {group.rows.length}
                </span>
              </button>
            </h3>
            {!closed &&
              group.rows.map((row) => (
                <TaskRow
                  term={term}
                  detailed={detailed}
                  key={row.task.id}
                  row={row}
                  by={by}
                  onOpen={onOpen}
                />
              ))}
          </section>
        );
      })}
    </div>
  );
}
