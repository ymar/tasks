'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { DEFAULT_WORKSPACE, listWorkspaces } from '@/lib/db';
import {
  addProperty, cleanOptions, createObject, createType, findOrCreate, getObject, getType, listProperties, listTypes,
  moveProperty, removeObject, removeProperty, removeType, setLinks, updateObject, updateProperty, updateType,
} from '@/lib/objects';
import { isKind, parseValue, takeObjectRefs } from '@/lib/object-logic';
import { GOAL_COLORS } from '@/lib/goals';
import { currentScope } from '@/lib/scope';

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
