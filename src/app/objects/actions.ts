'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { DEFAULT_WORKSPACE, listWorkspaces } from '@/lib/db';
import {
  addProperty, cleanOptions, createObject, createType, duplicateGroups, setTypeView, fillCover, findDuplicate, objectsToEnrich, findOrCreate, getObject, getType, listProperties, listTypes, mergeObjects,
  moveProperty, removeObject, removeProperty, removeType, setLinks, updateObject, updateProperty, updateType,
} from '@/lib/objects';
import { isKind, parseMarkdownImport, parseValue, takeObjectRefs } from '@/lib/object-logic';
import { GOAL_COLORS } from '@/lib/goals';
import { currentScope } from '@/lib/scope';
import { coverLookupOn } from '@/lib/covers';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const color = (v: string) => Math.max(0, Math.min(GOAL_COLORS.length - 1, Number(v) || 0));

/**
 * Picker values: an object id, or "new:<type id>:<title>" for one typed into the picker that
 * doesn't exist yet. New ones are made (or found by name) here, so one Save does it all.
 */
export async function resolvePicks(values: string[], workspace_id: string): Promise<string[]> {
  const ids: string[] = [];
  for (const v of values) {
    const m = v.match(/^new:([^:]+):(.+)$/s);
    if (m) {
      const title = m[2].trim().slice(0, 300);
      if (title && (await getType(m[1]))) ids.push(await findOrCreate({ typeId: m[1], title }, workspace_id));
    } else if (v) ids.push(v);
  }
  return ids;
}

/** The workspace new objects land in: the one being shown, else Personal. */
async function workspaceNow(): Promise<string> {
  return (await currentScope()) ?? DEFAULT_WORKSPACE;
}

/** The create dialog (Ctrl+Shift+N, "+ New", a type's "+"): a type and a name. Returns the new id. */
export async function createObjectAction(typeId: string, title: string): Promise<string | null> {
  const name = title.trim().slice(0, 300);
  if (!name || !(await getType(typeId))) return null;
  const id = await createObject({ type_id: typeId, title: name, workspace_id: await workspaceNow() });
  revalidatePath('/', 'layout');
  return id;
}

/**
 * "Create type “Film”" in the create dialog: a new type with no properties yet, made on the spot
 * so the object can be named right after. A name that already exists returns that type.
 */
export async function createTypeAction(name: string): Promise<{ id: string; name: string; plural: string; icon: string } | null> {
  const n = name.trim().slice(0, 60);
  if (!n) return null;
  const hit = await findTypeByName(n);
  const id = hit?.id ?? (await createType({ name: n }));
  const t = await getType(id);
  revalidatePath('/', 'layout');
  return t ? { id: t.id, name: t.name, plural: t.plural, icon: t.icon } : null;
}

export async function saveObject(form: FormData) {
  const id = text(form, 'id');
  const o = await getObject(id);
  if (!o) return redirect('/types');
  const title = text(form, 'title');
  if (!title) return redirect(`/o/${id}?error=title`);
  const [props, types, wsList] = await Promise.all([listProperties(o.type_id), listTypes(), listWorkspaces()]);
  const wsField = text(form, 'workspace_id');
  const workspace_id = wsList.some((w) => w.id === wsField) ? wsField : o.workspace_id;

  // Inline "/person/Julie/" in the notes makes or finds Julie and links her here.
  const n = takeObjectRefs(text(form, 'notes').slice(0, 50000), types);
  const values: Record<string, unknown> = { ...o.props };
  for (const p of props) {
    if (p.kind === 'object') {
      await setLinks(id, p.id, await resolvePicks(form.getAll(`r:${p.id}`).map(String), workspace_id));
    } else {
      values[p.id] = parseValue(p.kind, text(form, `p:${p.id}`), p.options);
    }
  }
  const related = await resolvePicks(form.getAll('related').map(String), workspace_id);
  const inline = await Promise.all(n.refs.map((r) => findOrCreate(r, workspace_id)));
  await setLinks(id, '', [...related, ...inline]);
  await updateObject(id, { title: title.slice(0, 300), notes: n.text, props: values, workspace_id });
  revalidatePath('/', 'layout');
  redirect(`/o/${id}?saved=1`);
}

export async function deleteObject(form: FormData) {
  const o = await getObject(text(form, 'id'));
  if (!o) return redirect('/types');
  await removeObject(o.id);
  revalidatePath('/', 'layout');
  redirect(`/types/${o.type_id}`);
}

// ---------------------------------------------------------------- types

export async function addType(form: FormData) {
  const name = text(form, 'name').slice(0, 60);
  if (!name) return redirect('/types?error=name');
  if (await findTypeByName(name)) return redirect('/types?error=taken');
  const id = await createType({ name, plural: text(form, 'plural').slice(0, 60), icon: text(form, 'icon').slice(0, 8), color: color(text(form, 'color')) });
  revalidatePath('/', 'layout');
  redirect(`/types/${id}/settings?new=1`);
}
async function findTypeByName(name: string) {
  const l = name.toLowerCase();
  return (await listTypes()).find((t) => t.name.toLowerCase() === l || t.plural.toLowerCase() === l);
}

export async function editType(form: FormData) {
  const id = text(form, 'id');
  const t = await getType(id);
  if (!t) return redirect('/types');
  const name = text(form, 'name').slice(0, 60) || t.name;
  const clash = await findTypeByName(name);
  if (clash && clash.id !== id) return redirect(`/types/${id}/settings?error=taken`);
  await updateType(id, { name, plural: text(form, 'plural').slice(0, 60) || `${name}s`, icon: text(form, 'icon').slice(0, 8), color: color(text(form, 'color')) });
  revalidatePath('/', 'layout');
  redirect(`/types/${id}/settings?saved=1`);
}

export async function deleteType(form: FormData) {
  const id = text(form, 'id');
  if (!(await removeType(id))) return redirect(`/types/${id}/settings?error=notempty`);
  revalidatePath('/', 'layout');
  redirect('/types');
}

export async function addPropertyAction(form: FormData) {
  const typeId = text(form, 'type_id');
  const kind = text(form, 'kind');
  const name = text(form, 'name').slice(0, 60);
  if (!name || !isKind(kind) || !(await getType(typeId))) return redirect(`/types/${typeId}/settings?error=property#properties`);
  const typeIds = (await listTypes()).map((t) => t.id);
  await addProperty(typeId, { name, kind, options: cleanOptions(kind, text(form, kind === 'object' ? 'target' : 'options'), typeIds) });
  revalidatePath('/', 'layout');
  redirect(`/types/${typeId}/settings#properties`);
}

export async function editPropertyAction(form: FormData) {
  const typeId = text(form, 'type_id');
  const p = (await listProperties(typeId)).find((x) => x.id === text(form, 'id'));
  if (!p) return redirect(`/types/${typeId}/settings`);
  const typeIds = (await listTypes()).map((t) => t.id);
  await updateProperty(p.id, { name: text(form, 'name').slice(0, 60) || p.name, options: cleanOptions(p.kind, text(form, p.kind === 'object' ? 'target' : 'options'), typeIds) });
  revalidatePath('/', 'layout');
  redirect(`/types/${typeId}/settings#properties`);
}

export async function removePropertyAction(form: FormData) {
  const typeId = text(form, 'type_id');
  await removeProperty(text(form, 'id'));
  revalidatePath('/', 'layout');
  redirect(`/types/${typeId}/settings#properties`);
}

export async function movePropertyAction(form: FormData) {
  const typeId = text(form, 'type_id');
  await moveProperty(text(form, 'id'), text(form, 'dir') === 'up' ? -1 : 1);
  revalidatePath('/', 'layout');
  redirect(`/types/${typeId}/settings#properties`);
}

// ---------------------------------------------------------------- markdown drop

/** Property values from an imported file's fields, matched to the type's properties by name. */
async function fieldsToProps(typeId: string, fields: Record<string, string>): Promise<Record<string, unknown>> {
  const props: Record<string, unknown> = {};
  for (const p of await listProperties(typeId)) {
    const v = fields[p.name.toLowerCase()];
    if (v && p.kind !== 'object') {
      const parsed = parseValue(p.kind, v, p.options);
      if (parsed !== null) props[p.id] = parsed;
    }
  }
  return props;
}

/**
 * A markdown file dropped (or pasted) on a type's page: a new object, named from the file's
 * front matter or first heading, with the rest as its notes. Returns the new id.
 */
export async function importMarkdown(typeId: string, filename: string, text: string): Promise<{ id: string; duplicate: boolean } | null> {
  if (!(await getType(typeId)) || !text.trim()) return null;
  const m = parseMarkdownImport(text.slice(0, 200_000), filename);
  // Already there (same ISBN, or same title and author)? Skip it, and say which one it matched.
  const isbn = m.fields.isbn ?? m.body.match(/\bISBN[:\s]*([0-9Xx][0-9Xx -]{8,16}[0-9Xx])/)?.[1];
  const dup = await findDuplicate(typeId, { title: m.title, author: m.fields.author, isbn });
  if (dup) return { id: dup.id, duplicate: true };
  const id = await createObject({ type_id: typeId, title: m.title, notes: m.body.slice(0, 200_000), props: await fieldsToProps(typeId, m.fields), workspace_id: await workspaceNow() });
  if (coverLookupOn()) await fillCover(id).catch(() => null);
  revalidatePath('/', 'layout');
  return { id, duplicate: false };
}

/** The "Find cover" button on an object: look again, even when it has one. */
export async function fetchCoverAction(form: FormData) {
  const id = text(form, 'id');
  const r = coverLookupOn() ? await fillCover(id, true).catch(() => null) : null;
  revalidatePath(`/o/${id}`);
  redirect(`/o/${id}?cover=${r?.cover ? 'found' : 'none'}`);
}

/** "Enrich all" on a type: the objects that still miss a cover or details. */
export async function toEnrichAction(typeId: string): Promise<{ id: string; title: string }[]> {
  return objectsToEnrich(typeId);
}

/** One object of "Enrich all": fill its empty cover and details. The page loops over them one by one. */
export async function enrichAction(id: string): Promise<{ filled: string[] } | null> {
  if (!coverLookupOn()) return null;
  const r = await fillCover(id).catch(() => null);
  return r ? { filled: r.filled } : null;
}

/**
 * "Merge all duplicates": a few merges per call, so one request stays well under the per-request
 * query limit. Returns how many duplicates are left; the button calls again until that is 0.
 */
export async function mergeSomeAction(typeId: string): Promise<{ merged: number; left: number }> {
  const groups = await duplicateGroups(typeId);
  let merged = 0;
  for (const g of groups) for (const o of g.slice(1)) {
    if (merged >= 5) break;
    if (await mergeObjects(g[0].id, o.id)) merged++;
  }
  const left = groups.reduce((n, g) => n + g.length - 1, 0) - merged;
  if (!left) revalidatePath('/', 'layout');
  return { merged, left };
}

/** After "Enrich all": show the new covers and values. */
export async function enrichDoneAction(typeId: string) {
  revalidatePath(`/types/${typeId}`);
  revalidatePath('/', 'layout');
}

/** Merge a duplicate into the one to keep (from the type's "Possible duplicates" list). */
export async function mergeAction(form: FormData) {
  const keep = text(form, 'keep');
  const o = await getObject(keep);
  await mergeObjects(keep, text(form, 'drop'));
  revalidatePath('/', 'layout');
  redirect(o ? `/types/${o.type_id}?merged=1#duplicates` : '/types');
}

/** A markdown file dropped on one object: added to the end of its notes; empty properties get filled. */
export async function appendMarkdown(objectId: string, filename: string, text: string): Promise<boolean> {
  const o = await getObject(objectId);
  if (!o || !text.trim()) return false;
  const m = parseMarkdownImport(text.slice(0, 200_000), filename);
  const add = await fieldsToProps(o.type_id, m.fields);
  const props = { ...add, ...Object.fromEntries(Object.entries(o.props).filter(([, v]) => v !== null && v !== '')) };
  // Keep the file's heading when appending: it labels the added part.
  const part = m.titleFrom === 'heading' && m.title !== o.title ? `# ${m.title}\n\n${m.body}` : m.body;
  const notes = o.notes.trim() ? `${o.notes.trimEnd()}\n\n---\n\n${part}` : part;
  await updateObject(objectId, { notes: notes.slice(0, 400_000), props });
  revalidatePath(`/o/${objectId}`);
  return true;
}

/** Remember a type's sort, filters and layout. */
export async function saveViewAction(typeId: string, query: string) {
  if (!(await getType(typeId))) return;
  await setTypeView(typeId, query);
}

/** Rename from a type page's row menu. */
export async function renameObjectAction(id: string, title: string): Promise<boolean> {
  const t = title.trim().slice(0, 300);
  if (!t) return false;
  await updateObject(id, { title: t });
  revalidatePath('/', 'layout');
  return true;
}

/** Delete one or many from a type page (row menu or selection). */
export async function deleteObjectsAction(ids: string[]): Promise<number> {
  let n = 0;
  // One batch of queries each, without loading the object (books can carry 200 KB of notes).
  for (const id of ids.slice(0, 500)) if (typeof id === 'string' && id) { await removeObject(id); n++; }
  revalidatePath('/', 'layout');
  return n;
}
