/**
 * Objects: user-defined types (Person, Meeting, Book...) with their own properties, and the
 * things of those types, linked to each other and to tasks. Same D1 database as tasks.
 */
import { DEFAULT_WORKSPACE, database, type Scope } from './db';
import { choices, isKind, parseProps, sameThing, type ObjectRef, type PropertyKind } from './object-logic';
import { slug } from './goals';

const now = () => new Date().toISOString();

export interface ObjectType {
  id: string;
  name: string;
  plural: string;
  icon: string;
  color: number;
  position: number;
  /** Objects of this type in the scope it was read for. */
  count: number;
}
export interface ObjectProperty {
  id: string;
  type_id: string;
  name: string;
  kind: PropertyKind;
  /** select: choices, one per line. object: the target type id, '' for any. */
  options: string;
  position: number;
}
export interface Obj {
  id: string;
  type_id: string;
  title: string;
  notes: string;
  props: Record<string, unknown>;
  workspace_id: string;
  created_at: string;
  updated_at: string;
}
/** Enough to show and link an object anywhere. */
export interface ObjectRefRow {
  id: string;
  type_id: string;
  title: string;
}

const scopeSql = (scope: Scope, n: number) => ({ sql: scope ? ` AND workspace_id = ?${n}` : '', args: scope ? [scope] : [] });

// ---------------------------------------------------------------- types and properties

export async function listTypes(scope: Scope = null): Promise<ObjectType[]> {
  const s = scopeSql(scope, 1);
  const { results } = await (await database())
    .prepare(
      `SELECT t.*, (SELECT COUNT(*) FROM objects o WHERE o.type_id = t.id AND o.deleted_at IS NULL${s.sql.replace('workspace_id', 'o.workspace_id')}) AS count
       FROM object_types t ORDER BY t.position, t.name`,
    )
    .bind(...s.args)
    .all<ObjectType>();
  return results;
}
export async function getType(id: string): Promise<ObjectType | null> {
  return (await database()).prepare('SELECT *, 0 AS count FROM object_types WHERE id = ?').bind(id).first<ObjectType>();
}

/** A readable id from the name ("Film" -> "film"), made unique when taken. */
async function freeTypeId(name: string): Promise<string> {
  const base = slug(name).slice(0, 40) || 'type';
  const taken = new Set((await listTypes()).map((t) => t.id));
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  return id;
}
export async function createType(input: { name: string; plural?: string; icon?: string; color?: number }): Promise<string> {
  const d = await database();
  const id = await freeTypeId(input.name);
  const pos = await d.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM object_types').first<{ p: number }>();
  await d
    .prepare('INSERT INTO object_types (id, name, plural, icon, color, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, input.name, input.plural || `${input.name}s`, input.icon ?? '', input.color ?? 0, pos?.p ?? 0, now())
    .run();
  return id;
}
export async function updateType(id: string, patch: { name: string; plural: string; icon: string; color: number }): Promise<void> {
  await (await database())
    .prepare('UPDATE object_types SET name = ?, plural = ?, icon = ?, color = ? WHERE id = ?')
    .bind(patch.name, patch.plural, patch.icon, patch.color, id)
    .run();
}
/** Only an empty type can go, so nothing is lost by accident. Returns false when it still has objects. */
export async function removeType(id: string): Promise<boolean> {
  const d = await database();
  const n = await d.prepare('SELECT COUNT(*) AS n FROM objects WHERE type_id = ? AND deleted_at IS NULL').bind(id).first<{ n: number }>();
  if ((n?.n ?? 0) > 0) return false;
  await d.batch([
    d.prepare('DELETE FROM object_links WHERE property_id IN (SELECT id FROM object_properties WHERE type_id = ?)').bind(id),
    d.prepare('DELETE FROM object_properties WHERE type_id = ?').bind(id),
    // Object-link properties on other types that pointed here now take any type.
    d.prepare("UPDATE object_properties SET options = '' WHERE kind = 'object' AND options = ?").bind(id),
    d.prepare('DELETE FROM object_types WHERE id = ?').bind(id),
  ]);
  return true;
}

export async function listProperties(typeId?: string): Promise<ObjectProperty[]> {
  const d = await database();
  const q = typeId
    ? d.prepare('SELECT * FROM object_properties WHERE type_id = ? ORDER BY position, name').bind(typeId)
    : d.prepare('SELECT * FROM object_properties ORDER BY type_id, position, name');
  return (await q.all<ObjectProperty>()).results.filter((p) => isKind(p.kind));
}
export async function addProperty(typeId: string, input: { name: string; kind: PropertyKind; options: string }): Promise<void> {
  const d = await database();
  const pos = await d.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM object_properties WHERE type_id = ?').bind(typeId).first<{ p: number }>();
  await d
    .prepare('INSERT INTO object_properties (id, type_id, name, kind, options, position) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), typeId, input.name, input.kind, input.options, pos?.p ?? 0)
    .run();
}
export async function updateProperty(id: string, patch: { name: string; options: string }): Promise<void> {
  await (await database()).prepare('UPDATE object_properties SET name = ?, options = ? WHERE id = ?').bind(patch.name, patch.options, id).run();
}
/** Drops the property and the links it held. Values in objects.props are left and ignored. */
export async function removeProperty(id: string): Promise<void> {
  const d = await database();
  await d.batch([d.prepare('DELETE FROM object_links WHERE property_id = ?').bind(id), d.prepare('DELETE FROM object_properties WHERE id = ?').bind(id)]);
}
export async function moveProperty(id: string, dir: -1 | 1): Promise<void> {
  const d = await database();
  const p = await d.prepare('SELECT * FROM object_properties WHERE id = ?').bind(id).first<ObjectProperty>();
  if (!p) return;
  const list = await listProperties(p.type_id);
  const i = list.findIndex((x) => x.id === id);
  const j = i + dir;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await d.batch(list.map((x, k) => d.prepare('UPDATE object_properties SET position = ? WHERE id = ?').bind(k, x.id)));
}

// ---------------------------------------------------------------- objects

type Row = Omit<Obj, 'props'> & { props: string };
const toObj = (r: Row): Obj => ({ ...r, props: parseProps(r.props) });
const OBJ_COLUMNS = 'id, type_id, title, notes, props, workspace_id, created_at, updated_at';
// Lists only need the start of the notes (an ISBN line, a preview): whole books can be 200 KB each.
const LIST_COLUMNS = OBJ_COLUMNS.replace('notes', 'substr(notes, 1, 4000) AS notes');

export async function listObjects(typeId: string, scope: Scope = null): Promise<Obj[]> {
  const s = scopeSql(scope, 2);
  const { results } = await (await database())
    .prepare(`SELECT ${LIST_COLUMNS} FROM objects WHERE type_id = ?1 AND deleted_at IS NULL${s.sql} ORDER BY updated_at DESC`)
    .bind(typeId, ...s.args)
    .all<Row>();
  return results.map(toObj);
}
/** Every object's id, type and title: for pickers and the command palette. */
export async function allObjectRefs(scope: Scope = null): Promise<ObjectRefRow[]> {
  const s = scopeSql(scope, 1);
  const { results } = await (await database())
    .prepare(`SELECT id, type_id, title FROM objects WHERE deleted_at IS NULL${s.sql} ORDER BY title COLLATE NOCASE`)
    .bind(...s.args)
    .all<ObjectRefRow>();
  return results;
}
export async function searchObjects(query: string, typeId?: string, limit = 50): Promise<Obj[]> {
  const q = `%${query.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const { results } = await (await database())
    .prepare(
      `SELECT ${LIST_COLUMNS} FROM objects WHERE deleted_at IS NULL AND (title LIKE ?1 ESCAPE '\\' OR notes LIKE ?1 ESCAPE '\\')
       ${typeId ? 'AND type_id = ?3' : ''} ORDER BY updated_at DESC LIMIT ?2`,
    )
    .bind(q, limit, ...(typeId ? [typeId] : []))
    .all<Row>();
  return results.map(toObj);
}
export async function getObject(id: string): Promise<Obj | null> {
  const r = await (await database()).prepare(`SELECT ${OBJ_COLUMNS} FROM objects WHERE id = ? AND deleted_at IS NULL`).bind(id).first<Row>();
  return r ? toObj(r) : null;
}

export async function createObject(input: { type_id: string; title: string; workspace_id?: string; props?: Record<string, unknown>; notes?: string }): Promise<string> {
  const id = crypto.randomUUID();
  const at = now();
  await (await database())
    .prepare('INSERT INTO objects (id, type_id, title, notes, props, workspace_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, input.type_id, input.title.slice(0, 300), input.notes ?? '', JSON.stringify(input.props ?? {}), input.workspace_id ?? DEFAULT_WORKSPACE, at, at)
    .run();
  return id;
}

/**
 * The object of that type with that title (case-insensitive), or a new one. What inline
 * "/meeting/Weekly standup/" and "Create …" in a picker use, so the same name links the same thing.
 */
export async function findOrCreate(ref: ObjectRef, workspace_id?: string): Promise<string> {
  const hit = await (await database())
    .prepare('SELECT id FROM objects WHERE type_id = ? AND title = ? COLLATE NOCASE AND deleted_at IS NULL ORDER BY created_at LIMIT 1')
    .bind(ref.typeId, ref.title)
    .first<{ id: string }>();
  return hit?.id ?? createObject({ type_id: ref.typeId, title: ref.title, workspace_id });
}

export async function updateObject(id: string, patch: { title?: string; notes?: string; props?: Record<string, unknown>; workspace_id?: string }): Promise<void> {
  const keys = (['title', 'notes', 'props', 'workspace_id'] as const).filter((k) => k in patch);
  if (!keys.length) return;
  const val = (k: (typeof keys)[number]) => (k === 'props' ? JSON.stringify(patch.props ?? {}) : (patch[k] as string));
  await (await database())
    .prepare(`UPDATE objects SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ? AND deleted_at IS NULL`)
    .bind(...keys.map(val), now(), id)
    .run();
}
export async function removeObject(id: string): Promise<void> {
  const d = await database();
  await d.batch([
    d.prepare('UPDATE objects SET deleted_at = ? WHERE id = ?').bind(now(), id),
    d.prepare('DELETE FROM object_links WHERE from_id = ?1 OR to_id = ?1').bind(id),
    d.prepare('DELETE FROM task_objects WHERE object_id = ?').bind(id),
  ]);
}

// ---------------------------------------------------------------- links

/** The objects one object links to, per property ('' = related). */
export async function outgoing(id: string): Promise<Map<string, ObjectRefRow[]>> {
  const { results } = await (await database())
    .prepare(
      `SELECT l.property_id, o.id, o.type_id, o.title FROM object_links l JOIN objects o ON o.id = l.to_id
       WHERE l.from_id = ? AND o.deleted_at IS NULL ORDER BY l.created_at`,
    )
    .bind(id)
    .all<ObjectRefRow & { property_id: string }>();
  const m = new Map<string, ObjectRefRow[]>();
  for (const { property_id, ...r } of results) m.set(property_id, [...(m.get(property_id) ?? []), r]);
  return m;
}
/** Outgoing links of many objects at once, for a type's table: from_id -> property_id -> targets. */
export async function outgoingMany(typeId: string): Promise<Map<string, Map<string, ObjectRefRow[]>>> {
  const { results } = await (await database())
    .prepare(
      `SELECT l.from_id, l.property_id, o.id, o.type_id, o.title FROM object_links l
       JOIN objects f ON f.id = l.from_id JOIN objects o ON o.id = l.to_id
       WHERE f.type_id = ? AND l.property_id <> '' AND o.deleted_at IS NULL ORDER BY l.created_at`,
    )
    .bind(typeId)
    .all<ObjectRefRow & { from_id: string; property_id: string }>();
  const m = new Map<string, Map<string, ObjectRefRow[]>>();
  for (const { from_id, property_id, ...r } of results) {
    const per = m.get(from_id) ?? new Map<string, ObjectRefRow[]>();
    per.set(property_id, [...(per.get(property_id) ?? []), r]);
    m.set(from_id, per);
  }
  return m;
}
/** Who links here: other objects (with the property that does it) and tasks. */
export async function backlinks(id: string): Promise<{ objects: (ObjectRefRow & { property_id: string })[] }> {
  const { results } = await (await database())
    .prepare(
      `SELECT l.property_id, o.id, o.type_id, o.title FROM object_links l JOIN objects o ON o.id = l.from_id
       WHERE l.to_id = ? AND o.deleted_at IS NULL ORDER BY o.updated_at DESC`,
    )
    .bind(id)
    .all<ObjectRefRow & { property_id: string }>();
  return { objects: results };
}

/** Replace the links one property (or '' for related) holds with exactly these targets. */
export async function setLinks(fromId: string, propertyId: string, toIds: string[]): Promise<void> {
  const d = await database();
  const at = now();
  const ids = [...new Set(toIds)].filter((x) => x && x !== fromId);
  await d.batch([
    d.prepare('DELETE FROM object_links WHERE from_id = ? AND property_id = ?').bind(fromId, propertyId),
    ...ids.map((to) => d.prepare('INSERT OR IGNORE INTO object_links (from_id, to_id, property_id, created_at) VALUES (?, ?, ?, ?)').bind(fromId, to, propertyId, at)),
  ]);
}
export async function addLinks(fromId: string, propertyId: string, toIds: string[]): Promise<void> {
  const d = await database();
  const at = now();
  const ids = [...new Set(toIds)].filter((x) => x && x !== fromId);
  if (ids.length) await d.batch(ids.map((to) => d.prepare('INSERT OR IGNORE INTO object_links (from_id, to_id, property_id, created_at) VALUES (?, ?, ?, ?)').bind(fromId, to, propertyId, at)));
}

export async function taskObjects(taskId: string): Promise<ObjectRefRow[]> {
  const { results } = await (await database())
    .prepare(
      `SELECT o.id, o.type_id, o.title FROM task_objects x JOIN objects o ON o.id = x.object_id
       WHERE x.task_id = ? AND o.deleted_at IS NULL ORDER BY x.created_at`,
    )
    .bind(taskId)
    .all<ObjectRefRow>();
  return results;
}
export async function setTaskObjects(taskId: string, objectIds: string[]): Promise<void> {
  const d = await database();
  const at = now();
  await d.batch([
    d.prepare('DELETE FROM task_objects WHERE task_id = ?').bind(taskId),
    ...[...new Set(objectIds)].map((o) => d.prepare('INSERT OR IGNORE INTO task_objects (task_id, object_id, created_at) VALUES (?, ?, ?)').bind(taskId, o, at)),
  ]);
}
export async function addTaskObjects(taskId: string, objectIds: string[]): Promise<void> {
  const d = await database();
  const at = now();
  const ids = [...new Set(objectIds)];
  if (ids.length) await d.batch(ids.map((o) => d.prepare('INSERT OR IGNORE INTO task_objects (task_id, object_id, created_at) VALUES (?, ?, ?)').bind(taskId, o, at)));
}
/** Validate a select property's options text, or an object property's target type. */
export function cleanOptions(kind: PropertyKind, raw: string, typeIds: string[]): string {
  if (kind === 'select') return choices(raw.replace(/,/g, '\n')).slice(0, 50).join('\n');
  if (kind === 'object') return typeIds.includes(raw) ? raw : '';
  return '';
}

// ---------------------------------------------------------------- duplicates and covers

/** What makes an object recognisable as the same thing: title, and the Author and ISBN when the type has them. */
export function identity(o: { title: string; notes: string; props: Record<string, unknown> }, props: ObjectProperty[]) {
  const val = (name: string) => {
    const p = props.find((x) => x.name.toLowerCase() === name);
    const v = p ? o.props[p.id] : undefined;
    return v === null || v === undefined ? '' : String(v);
  };
  const isbn = val('isbn') || (o.notes.match(/\bISBN[:\s]*([0-9Xx][0-9Xx -]{8,16}[0-9Xx])/)?.[1] ?? '');
  return { title: o.title, author: val('author'), isbn };
}

/** An object of this type that is the same thing as the candidate, if there is one. */
export async function findDuplicate(typeId: string, cand: { title: string; author?: string; isbn?: string }, except?: string): Promise<Obj | null> {
  const [objects, props] = await Promise.all([listObjects(typeId), listProperties(typeId)]);
  return objects.find((o) => o.id !== except && sameThing(cand, identity(o, props))) ?? null;
}

/** Groups of two or more objects that look like the same thing, oldest first in each group. */
export async function duplicateGroups(typeId: string, scope: Scope = null): Promise<Obj[][]> {
  const [objects, props] = await Promise.all([listObjects(typeId, scope), listProperties(typeId)]);
  const list = [...objects].sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, 3000);
  const ids = list.map((o) => identity(o, props));
  const seen = new Set<number>();
  const groups: Obj[][] = [];
  for (let i = 0; i < list.length; i++) {
    if (seen.has(i)) continue;
    const g = [list[i]];
    for (let j = i + 1; j < list.length; j++) if (!seen.has(j) && sameThing(ids[i], ids[j])) { g.push(list[j]); seen.add(j); }
    if (g.length > 1) groups.push(g);
  }
  return groups;
}

/**
 * Fold one object into another: its links and tasks move over, empty properties are filled
 * from it, its notes are added below, and it is deleted.
 */
export async function mergeObjects(keepId: string, dropId: string): Promise<boolean> {
  const [keep, drop] = await Promise.all([getObject(keepId), getObject(dropId)]);
  if (!keep || !drop || keep.id === drop.id || keep.type_id !== drop.type_id) return false;
  const d = await database();
  await d.batch([
    d.prepare('UPDATE OR IGNORE object_links SET from_id = ?1 WHERE from_id = ?2 AND to_id <> ?1').bind(keepId, dropId),
    d.prepare('UPDATE OR IGNORE object_links SET to_id = ?1 WHERE to_id = ?2 AND from_id <> ?1').bind(keepId, dropId),
    d.prepare('DELETE FROM object_links WHERE from_id = ?1 OR to_id = ?1').bind(dropId),
    d.prepare('UPDATE OR IGNORE task_objects SET object_id = ?1 WHERE object_id = ?2').bind(keepId, dropId),
    d.prepare('DELETE FROM task_objects WHERE object_id = ?').bind(dropId),
  ]);
  const props = { ...keep.props };
  for (const [k, v] of Object.entries(drop.props)) if ((props[k] === null || props[k] === undefined || props[k] === '') && v !== null && v !== '') props[k] = v;
  const extra = drop.notes.trim() && !keep.notes.includes(drop.notes.trim()) ? drop.notes.trim() : '';
  await updateObject(keepId, { props, notes: extra ? (keep.notes.trim() ? `${keep.notes.trimEnd()}\n\n---\n\n${extra}` : extra) : keep.notes });
  await d.prepare('UPDATE objects SET deleted_at = ? WHERE id = ?').bind(now(), dropId).run();
  return true;
}

/**
 * Fill in a book's cover and details (Cover, ISBN, Publisher, Year, Author: whichever of those
 * properties its type has) from Open Library or Google Books. Only empty values are filled,
 * except the cover when `force` is set. Returns what changed, or null when there was nothing
 * to look up or nothing was found.
 */
export async function fillCover(id: string, force = false): Promise<{ cover: string | null; filled: string[] } | null> {
  const o = await getObject(id);
  if (!o) return null;
  const props = await listProperties(o.type_id);
  const prop = (name: string) => props.find((p) => p.name.toLowerCase() === name);
  const cover = props.find((p) => p.name.toLowerCase() === 'cover' && p.kind === 'url');
  if (!cover) return null;
  const empty = (name: string) => { const p = prop(name); return p && (o.props[p.id] === null || o.props[p.id] === undefined || o.props[p.id] === ''); };
  if (!force && !['cover', 'isbn', 'publisher', 'year', 'author'].some(empty)) return { cover: (o.props[cover.id] as string) ?? null, filled: [] };
  const { findCover } = await import('./covers');
  const who = identity(o, props);
  const hit = await findCover({ isbn: who.isbn, title: o.title, author: who.author });
  if (!hit) return null;
  const next = { ...o.props };
  const filled: string[] = [];
  const set = (name: string, v: string | number | undefined, always = false) => {
    const p = prop(name);
    if (!p || v === undefined || v === '' || (!always && !empty(name))) return;
    next[p.id] = p.kind === 'number' ? Number(v) : String(v);
    filled.push(p.name);
  };
  set('cover', hit.url, force);
  set('isbn', hit.isbn ?? who.isbn);
  set('publisher', hit.publisher);
  set('year', hit.year);
  set('author', hit.author);
  if (filled.length) await updateObject(id, { props: next });
  return { cover: (next[cover.id] as string) ?? null, filled };
}

/** Objects of a type that have a Cover property and still miss one of the details enrichment fills. */
export async function objectsToEnrich(typeId: string): Promise<{ id: string; title: string }[]> {
  const props = await listProperties(typeId);
  const ids = ['cover', 'isbn', 'publisher', 'year', 'author'].map((n) => props.find((p) => p.name.toLowerCase() === n)?.id).filter(Boolean) as string[];
  if (!props.some((p) => p.name.toLowerCase() === 'cover' && p.kind === 'url')) return [];
  const { results } = await (await database())
    .prepare('SELECT id, title, props FROM objects WHERE type_id = ? AND deleted_at IS NULL ORDER BY created_at')
    .bind(typeId)
    .all<{ id: string; title: string; props: string }>();
  return results
    .filter((r) => { const v = parseProps(r.props); return ids.some((k) => v[k] === null || v[k] === undefined || v[k] === ''); })
    .map(({ id, title }) => ({ id, title }));
}

/** A type's saved sort, filters and layout (a query string), so its page opens the way it was left. */
export async function getTypeView(typeId: string): Promise<string> {
  const r = await (await database()).prepare('SELECT value FROM settings WHERE key = ?').bind(`type_view:${typeId}`).first<{ value: string }>();
  return r?.value ?? '';
}
export async function setTypeView(typeId: string, query: string): Promise<void> {
  await (await database())
    .prepare('INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2')
    .bind(`type_view:${typeId}`, query.slice(0, 4000))
    .run();
}
