/**
 * The Icebox scratchpad is plain text. A line that starts with a checkbox ("[]", "[ ]", "- [ ]" or
 * "* [ ]") is a task waiting to be made; everything else stays a note.
 */
const TASK_LINE = /^\s*(?:[-*]\s*)?\[\s?\]\s*(.*)$/;

/** The task title on a checkbox line, or null for a note line (or an empty checkbox). */
export function taskOfLine(line: string): string | null {
  const m = TASK_LINE.exec(line);
  const title = m?.[1].trim();
  return title ? title : null;
}

/** Split a note into the tasks to make and the note that stays (task lines taken out). */
export function takeTaskLines(note: string): { tasks: string[]; rest: string } {
  const tasks: string[] = [];
  const keep: string[] = [];
  for (const line of note.split('\n')) {
    const t = taskOfLine(line);
    if (t) tasks.push(t);
    else keep.push(line);
  }
  return { tasks, rest: keep.join('\n') };
}
