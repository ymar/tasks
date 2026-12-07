'use client';

import { renameStepAction } from '../../actions';

/** A step's title you can edit in place: saves on Enter or when you leave the field. */
export function StepTitle({ id, taskId, title, done }: { id: string; taskId: string; title: string; done: boolean }) {
  return (
    <form action={renameStepAction} className="min-w-0 flex-1">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="task_id" value={taskId} />
      <input
        name="title"
        defaultValue={title}
        aria-label={`Step: ${title}`}
        maxLength={300}
        onBlur={(e) => { if (e.currentTarget.value.trim() && e.currentTarget.value !== title) e.currentTarget.form?.requestSubmit(); }}
        className={`w-full truncate rounded bg-transparent px-1 py-0.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${done ? 'text-muted-foreground line-through' : ''}`}
      />
    </form>
  );
}
