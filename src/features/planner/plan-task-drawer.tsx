import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronUp,
  MoreHorizontal,
  FileText,
  ListChecks,
  CircleHelp,
  Paperclip,
  MessagesSquare,
  Users,
  Link2,
} from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { stepsProgress } from "@/lib/plan-markdown";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { planEventsQuery } from "@/data/planner";
import type { EventWithRefs, PlanWithSections, TaskWithAgent } from "@/data";
import { AttachmentLightbox } from "./attachment-lightbox";
import { usePlanMedia } from "./plan-media";
import { taskHeadline, taskLink } from "./plan-model";
import { collectTags, questionCounts, workTargetOf } from "@/lib/plan-fields";
import { CopyIdButton } from "./copy-id-button";
import { TaskAttachments } from "./task-attachments";
import { TaskDiscussion } from "./task-discussion";
import { TaskFeatures } from "./task-features";
import { TaskProperties } from "./task-properties";
import { TaskQuestions } from "./task-questions";
import { TaskSteps } from "./task-steps";
import { TaskClientLayer } from "./task-client-layer";
import { TaskTechnicalContext } from "./task-technical-context";
import type { PlanActions } from "./use-plan-actions";
import { useNarrowViewport } from "./use-narrow-viewport";
import { useSyncedField } from "./use-synced-field";

/**
 * The two-pane task view: brief, sub-steps, attachments and discussion on the
 * left, properties on the right. Previous/next follow the board's current
 * filters, so walking a filtered list stays inside it.
 */
export function PlanTaskDrawer({
  plan,
  taskId,
  order,
  actions,
  onSelect,
  renderAiMenu,
}: {
  plan: PlanWithSections;
  taskId: string | null;
  /** Task ids in board reading order, after filters. */
  order: string[];
  actions: PlanActions;
  onSelect: (taskId: string | null) => void;
  /** Slot for the task's AI menu, shown only when AI is configured. */
  renderAiMenu?: (task: TaskWithAgent) => React.ReactNode;
}) {
  const task = useMemo(() => {
    if (!taskId) return null;
    for (const section of plan.sections ?? []) {
      const found = (section.tasks ?? []).find((t) => t.id === taskId);
      if (found) return found;
    }
    return null;
  }, [plan, taskId]);

  return (
    <Sheet open={Boolean(taskId)} onOpenChange={(open) => !open && onSelect(null)}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 max-md:h-dvh max-md:w-full max-md:max-w-none sm:max-w-[1024px]">
        <SheetTitle className="sr-only">{task ? taskHeadline(task.title) : "Task"}</SheetTitle>
        <SheetDescription className="sr-only">Task details and discussion</SheetDescription>
        {task ? (
          <DrawerBody
            key={task.id}
            plan={plan}
            task={task}
            order={order}
            actions={actions}
            onSelect={onSelect}
            aiMenu={renderAiMenu?.(task)}
          />
        ) : taskId ? (
          <div className="p-8 text-sm text-muted-foreground">
            This task doesn&rsquo;t exist any more. It may have been deleted.
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function DrawerBody({
  plan,
  task,
  order,
  actions,
  onSelect,
  aiMenu,
}: {
  plan: PlanWithSections;
  task: TaskWithAgent;
  order: string[];
  actions: PlanActions;
  onSelect: (taskId: string | null) => void;
  aiMenu?: React.ReactNode;
}) {
  const media = usePlanMedia();
  const narrow = useNarrowViewport();
  const events = useQuery(planEventsQuery(plan.id));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [lightboxId, setLightboxId] = useState<string | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const titleRef = useRef<HTMLTextAreaElement | null>(null);

  const section = plan.sections.find((s) => s.id === task.section_id);
  const tagSuggestions = useMemo(() => collectTags(plan).map((entry) => entry.tag), [plan]);
  const questions = questionCounts(task.questions);
  const position = order.indexOf(task.id);
  const files = media.byTask.get(task.id) ?? [];

  const createdBy = useMemo(() => {
    const created = ((events.data?.events ?? []) as EventWithRefs[]).find(
      (e) => e.kind === "task_created" && e.task_id === task.id,
    );
    return created?.actor?.full_name ?? created?.agent?.name ?? null;
  }, [events.data, task.id]);

  const title = useSyncedField(task.title ?? "", (value) => {
    const next = value.trim();
    if (!next) return false;
    actions.patchTask(task, { title: next }, { title: next });
  });
  const brief = useSyncedField(task.description ?? "", (value) =>
    actions.patchTask(task, { description: value }, { description: value }),
  );

  // Screenshots pasted anywhere in the drawer attach to the task; pasted into
  // the note box, they attach to the note.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (lightboxId) return;
      const pasted = Array.from(event.clipboardData?.files ?? []);
      if (pasted.length === 0) return;
      event.preventDefault();
      const inComposer = document.activeElement === composerRef.current;
      void media.upload(task.id, pasted, { composer: inComposer });
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [lightboxId, media, task.id]);

  // Keep the entire imported title readable, even after resizing the pane.
  useLayoutEffect(() => {
    const field = titleRef.current;
    if (!field) return;
    const fit = () => {
      field.style.height = "auto";
      field.style.height = `${field.scrollHeight + 2}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [title.value, narrow]);

  const steps = stepsProgress(task.steps ?? []);
  const destinations = [
    { id: "overview", label: "Overview", short: "Brief", Icon: FileText },
    {
      id: "steps",
      label: "Steps",
      Icon: ListChecks,
      count: steps.total ? `${steps.done}/${steps.total}` : null,
    },
    { id: "client", label: "Client", Icon: Users },
    {
      id: "questions",
      label: "Questions",
      short: "Q&A",
      Icon: CircleHelp,
      count: questions.open || null,
    },
    { id: "files", label: "Files", Icon: Paperclip, count: files.length || null },
    {
      id: "discussion",
      label: "Discussion",
      short: "Notes",
      Icon: MessagesSquare,
      count: task.comment_count?.[0]?.count || null,
    },
  ];

  const jump = (id: string) => {
    const target = document.getElementById(`${id}-${task.id}`);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: "start" });
  };

  const go = (delta: number) => {
    const next = order[position + delta];
    if (next) onSelect(next);
  };

  const copyLink = () => {
    const link = taskLink(window.location.origin, plan.id, task.id);
    navigator.clipboard
      .writeText(link)
      .then(() => toast.success("Link copied"))
      .catch(() => toast.error("Couldn't copy the link"));
  };

  const copyId = () => {
    navigator.clipboard
      .writeText(task.id)
      .then(() => toast.success("Copied task id"))
      .catch(() => toast.error("Couldn't copy the id"));
  };

  return (
    <>
      <div className="flex shrink-0 items-center gap-1 border-b pl-4 pr-14 text-muted-foreground max-md:min-h-[calc(3.5rem+var(--safe-top))] max-md:pt-[var(--safe-top)] md:h-12 md:pl-6">
        <div className="flex min-w-0 flex-1 items-center gap-2 text-xs">
          <div className="min-w-0 max-md:flex max-md:flex-col md:flex md:items-center md:gap-2">
            <span className="shrink-0 font-mono uppercase text-foreground">
              T-{task.id.slice(0, 4)}
            </span>
            {section ? (
              <span className="truncate">
                <span className="max-md:hidden">/ &nbsp;</span>
                {section.title}
              </span>
            ) : null}
          </div>
          {!narrow && <CopyIdButton id={task.id} label="task" />}
        </div>
        {aiMenu}
        {position >= 0 ? (
          <span className="whitespace-nowrap px-1 text-xs tabular-nums">
            {position + 1} of {order.length}
          </span>
        ) : null}
        {[-1, 1].map((delta) => {
          const Icon = delta < 0 ? ChevronUp : ChevronDown;
          const label = delta < 0 ? "Previous task" : "Next task";
          return (
            <Button
              key={delta}
              type="button"
              variant="ghost"
              size="icon"
              className="md:size-8"
              aria-label={label}
              title={label}
              disabled={position < 0 || !order[position + delta]}
              onClick={() => go(delta)}
            >
              <Icon className="size-4" />
            </Button>
          );
        })}
        {!narrow && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Copy link"
            title="Copy link"
            onClick={copyLink}
          >
            <Link2 className="size-4" />
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="md:size-8"
              aria-label="More actions"
            >
              <MoreHorizontal className="h-5 w-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onSelect={copyId}>Copy task id</DropdownMenuItem>
            <DropdownMenuItem onSelect={copyLink}>Copy link</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:bg-destructive/10 focus:text-destructive"
              onSelect={() => setConfirmDelete(true)}
            >
              Delete task
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <nav
        aria-label="Task sections"
        className="flex shrink-0 items-center justify-between border-b px-2 md:justify-start md:gap-1 md:px-4 md:py-1"
      >
        {destinations.map(({ id, label, short, Icon, count }) => (
          <button
            type="button"
            key={id}
            title={label}
            aria-controls={`${id}-${task.id}`}
            onClick={() => jump(id)}
            className="flex h-11 min-w-0 flex-1 items-center justify-center gap-1 max-md:flex-col max-md:gap-0.5 rounded-md text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:flex-none md:gap-1.5 md:px-2"
          >
            <Icon className="size-4 md:size-3.5" aria-hidden="true" />
            <span className="max-md:text-[10px]">{narrow ? (short ?? label) : label}</span>
            {count && (
              <span className="rounded bg-muted px-1 text-[11px] tabular-nums text-foreground max-md:hidden">
                {count}
              </span>
            )}
          </button>
        ))}
      </nav>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-4 pb-0 pt-4 md:px-8 md:pb-10 md:pt-6 [&>section]:border-t [&>section]:pt-5 [&_h3]:scroll-mt-5 [&_h3]:font-sans [&_h3]:text-[15px] [&_h3]:font-semibold [&_h3]:leading-snug">
          <div
            id={`overview-${task.id}`}
            tabIndex={-1}
            className="flex shrink-0 flex-col gap-4 scroll-mt-6 outline-none"
          >
            <Textarea
              {...title.bind}
              ref={titleRef}
              rows={1}
              aria-label="Task title"
              enterKeyHint="done"
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
              }}
              className="-mx-2 min-h-0 max-md:min-h-0 w-auto resize-none overflow-hidden border-transparent bg-transparent px-2 py-1.5 text-[23px]! font-semibold leading-tight tracking-tight md:text-[26px]! hover:bg-muted/50 shadow-none focus-visible:border-primary focus-visible:bg-card"
            />
            {narrow ? (
              <TaskProperties
                variant="summary"
                task={task}
                planId={plan.id}
                actions={actions}
                createdBy={createdBy}
                tagSuggestions={tagSuggestions}
                work={workTargetOf(plan)}
              />
            ) : null}

            {questions.open > 0 ? (
              <button
                type="button"
                onClick={() => jump("questions")}
                className={
                  questions.blocking > 0
                    ? "rounded-lg bg-destructive/10 px-3.5 py-2.5 text-[13px] text-destructive max-md:py-3 max-md:text-sm"
                    : "rounded-lg bg-warning/15 px-3.5 py-2.5 text-[13px] max-md:py-3 max-md:text-sm"
                }
              >
                {questions.blocking > 0
                  ? `Blocked by ${questions.blocking} open question${questions.blocking === 1 ? "" : "s"}. Answer to release the task.`
                  : `${questions.open} open question${questions.open === 1 ? "" : "s"} waiting for an answer.`}
              </button>
            ) : null}

            <div className="flex flex-col gap-1">
              <label
                htmlFor={`brief-${task.id}`}
                className="text-xs font-medium text-muted-foreground"
              >
                Brief for the agent or developer
              </label>
              <Textarea
                id={`brief-${task.id}`}
                {...brief.bind}
                placeholder="What should be done, and what does done look like? Markdown supported."
                className="-mx-2 min-h-16 w-auto resize-y border-transparent px-2 text-sm leading-relaxed shadow-none [field-sizing:content] hover:bg-muted/50 focus-visible:border-input focus-visible:bg-card"
              />
            </div>
          </div>
          <TaskFeatures task={task} actions={actions} />
          <TaskSteps task={task} actions={actions} />
          <TaskClientLayer task={task} actions={actions} />
          <TaskQuestions task={task} actions={actions} />
          <TaskTechnicalContext task={task} actions={actions} />
          <TaskAttachments task={task} onOpenFile={setLightboxId} />
          {narrow ? (
            <TaskProperties
              variant="details"
              task={task}
              planId={plan.id}
              actions={actions}
              createdBy={createdBy}
              tagSuggestions={tagSuggestions}
              work={workTargetOf(plan)}
            />
          ) : null}
          <TaskDiscussion
            taskId={task.id}
            planId={plan.id}
            onOpenFile={setLightboxId}
            composerRef={composerRef}
          />
        </div>

        {narrow ? null : (
          <div className="w-[280px] shrink-0 overflow-y-auto overscroll-contain border-l bg-surface px-5 pb-10 pt-6">
            <TaskProperties
              task={task}
              planId={plan.id}
              actions={actions}
              createdBy={createdBy}
              tagSuggestions={tagSuggestions}
              work={workTargetOf(plan)}
            />
          </div>
        )}
      </div>

      <AttachmentLightbox
        items={files}
        openId={lightboxId}
        onOpenChange={setLightboxId}
        contextFor={() => taskHeadline(task.title)}
      />

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl font-normal">
              Delete this task?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Its notes and links go with it. Agents working on it will lose the task.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                actions.deleteWithUndo(task);
                onSelect(null);
              }}
            >
              Delete task
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
