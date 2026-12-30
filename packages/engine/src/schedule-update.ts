// Update a programme from a newer file: match the incoming tasks to the
// current ones, list the differences as rows a PM can accept or reject, and
// apply the accepted rows. Any parsed Project works as `incoming`:
// `parseMspdi`, `importProgrammeTable`, `.mpp` through `@pyraxi/gantt-mpp`.
// Spec: docs/superpowers/specs/2026-12-10-schedule-update-design.md
//
// Pure: never schedules (a cyclic file can't throw here), never mutates input.

import type { Change } from './compare.js';
import { sameConstraint } from './compare.js';
import type { DependencyType, Link, LinkId, Project, Task, TaskId } from './types.js';

/** Task fields an update can compare and apply (task inputs, not computed values). */
export type UpdateField =
  | 'text'
  | 'type'
  | 'scheduleMode'
  | 'parent'
  | 'start'
  | 'end'
  | 'duration'
  | 'durationElapsed'
  | 'progress'
  | 'physicalProgress'
  | 'actualStart'
  | 'actualFinish'
  | 'remainingDuration'
  | 'constraint'
  | 'secondaryConstraint'
  | 'deadline'
  | 'calendarId';

/**
 * The default compared fields. Left out (pass `fields` to include them):
 * - `scheduleMode` and `calendarId`: hosts commonly model them differently
 *   from the file (every task manual; one host calendar), so they'd flag every
 *   row;
 * - `secondaryConstraint`: MSPDI has no secondary constraint, so every host
 *   task with one would read as "cleared" against an MS Project file.
 */
export const DEFAULT_UPDATE_FIELDS: readonly UpdateField[] = [
  'text',
  'type',
  'parent',
  'start',
  'end',
  'duration',
  'durationElapsed',
  'progress',
  'physicalProgress',
  'actualStart',
  'actualFinish',
  'remainingDuration',
  'constraint',
  'deadline',
];

/** Progress only: the weekly "where are we" update. */
export const PROGRESS_UPDATE_FIELDS: readonly UpdateField[] = [
  'progress',
  'physicalProgress',
  'actualStart',
  'actualFinish',
  'remainingDuration',
];

/** Summary rows roll up from their children, so only these are compared on them. */
const SUMMARY_FIELDS = new Set<UpdateField>(['text', 'type', 'parent']);

/**
 * How an incoming task was paired with a current one:
 * - `key`: the host keys (or ids) are equal;
 * - `parent-name`: same name under the same (matched) parent;
 * - `name`: a name that occurs once on each side.
 */
export type UpdateMatch = 'key' | 'parent-name' | 'name';

/** A task reference for display: its id on its own side and its name. */
export interface UpdateTaskRef {
  id: TaskId;
  text: string;
}

/**
 * A task field patch. `null` means the field is cleared (removed from the
 * task); unlike `undefined`, it survives JSON. `parent: null` = top level.
 */
export type TaskUpdatePatch = { [K in keyof Task]?: Task[K] | null };

/** A link field patch. `null` means the field is cleared, as in {@link TaskUpdatePatch}. */
export type LinkUpdatePatch = { [K in keyof Link]?: Link[K] | null };

/**
 * Field changes of a changed task row; only differing fields are present.
 * `duration.to` and `remainingDuration.to` are in the current programme's
 * minutes (see `ScheduleUpdateOptions.minutesPerDay`).
 */
export type TaskUpdateChanges = {
  [F in Exclude<UpdateField, 'parent'>]?: Change<Task[F]>;
} & {
  /** Parent by name; `undefined` = top level. `to` is the incoming parent (current or new). */
  parent?: Change<UpdateTaskRef | undefined>;
};

interface TaskRowBase {
  /** Unique across the plan; the accept/reject handle. */
  key: string;
  /** Name: incoming for added/changed, current for removed. */
  text: string;
  isSummary: boolean;
}

/** One task's difference. `added`: only in the file; `removed`: only in the programme. */
export type TaskUpdateRow =
  | (TaskRowBase & { kind: 'added'; incomingId: TaskId })
  | (TaskRowBase & { kind: 'removed'; taskId: TaskId })
  | (TaskRowBase & {
      kind: 'changed';
      taskId: TaskId;
      incomingId: TaskId;
      /** How the pair was made. A fallback match is worth a look. */
      matchedBy: UpdateMatch;
      changes: TaskUpdateChanges;
    });

/** `lag.to` is in the current programme's minutes. */
export interface LinkUpdateChanges {
  type?: Change<DependencyType>;
  lag?: Change<number>;
  lagPercent?: Change<number | undefined>;
  lagElapsed?: Change<boolean | undefined>;
}

interface LinkRowBase {
  key: string;
  /** Current task ids (both endpoints exist on both sides). */
  source: UpdateTaskRef;
  target: UpdateTaskRef;
  /** The link's type (incoming for added/changed, current for removed). */
  type: DependencyType;
  /** Lag in the current programme's minutes, on the same side as `type`. */
  lag: number;
  /** On the same side as `type`. */
  lagPercent?: number;
  /** On the same side as `type`. */
  lagElapsed?: boolean;
}

/**
 * One link's difference, between tasks on both sides. Several links between
 * one task pair are paired by type first, then by order; their rows' keys get
 * `#2`, `#3`… after the first.
 */
export type LinkUpdateRow =
  | (LinkRowBase & { kind: 'added'; incomingLinkId: LinkId; currentLinkId?: undefined })
  | (LinkRowBase & { kind: 'removed'; currentLinkId: LinkId; incomingLinkId?: undefined })
  | (LinkRowBase & {
      kind: 'changed';
      currentLinkId: LinkId;
      incomingLinkId: LinkId;
      changes: LinkUpdateChanges;
    });

export interface ScheduleUpdateOptions {
  /**
   * Match key of a current task (e.g. its stored MS Project UID); `undefined` =
   * no key. Default: `String(task.id)`, which pairs ids that merely look alike
   * (a host's `"12"` and the file's UID 12). A host whose ids aren't the file's
   * ids should pass this (a stored UID), or `() => undefined` to rely on the
   * name fallback.
   *
   * When passed, a current task with a key the file doesn't have is a removal:
   * it isn't offered to the name fallback.
   *
   * Keys compare as strings: a numeric stored UID (`12`) pairs with the
   * file's `"12"`.
   */
  currentKey?: (task: Task) => string | number | undefined;
  /**
   * Match key of an incoming task. Default: `String(task.id)` (see
   * `currentKey`). When passed, an incoming task with a key the programme
   * doesn't have is an addition: it isn't offered to the name fallback.
   * Keys compare as strings.
   */
  incomingKey?: (task: Task) => string | number | undefined;
  /**
   * Fallback for tasks the keys didn't pair. `'parent-name'` (default):
   * 1. top-down, the same name under the matched parent (same-named siblings
   *    pair in order when both sides have the same number of them);
   * 2. then a name that occurs exactly once among all tasks on each side.
   *
   * Anything ambiguous stays unpaired: an addition plus a removal, both visible.
   * `'none'`: keys only.
   */
  fallback?: 'parent-name' | 'none';
  /**
   * Compared fields. Default {@link DEFAULT_UPDATE_FIELDS}. A field the source
   * doesn't carry reads as "cleared": for sources that lack columns (an Excel
   * or CSV import), narrow this to the columns the file has. Two fields compare
   * by their effective value instead, as MS Project writes them only when set:
   * - `remainingDuration`: a missing one is `duration × (1 − progress / 100)`
   *   of the same task (within a minute);
   * - `physicalProgress`: a missing one is 0.
   */
  fields?: readonly UpdateField[];
  /** Compare dates to the minute (default) or by local calendar day. */
  dateGranularity?: 'minute' | 'day';
  /**
   * Working minutes per day on each side, when they differ (a host on 8h days,
   * a file on 7.5h). Incoming durations, remaining durations and lags are
   * converted to the current side's minutes, for comparing and applying.
   * Elapsed values (`durationElapsed`, `lagElapsed` on the incoming side) are
   * wall-clock minutes and never converted.
   *
   * Every minute value in a plan is in the current programme's minutes.
   */
  minutesPerDay?: { current: number; incoming: number };
  /** List current tasks missing from the file as `removed` rows. Default `true`. */
  includeRemoved?: boolean;
  /**
   * Compare `Project.statusDate`. Default `true`. A row appears only when the
   * file has a status date and it differs: a file without one leaves the
   * programme's status date alone.
   */
  includeStatusDate?: boolean;
}

export interface ScheduleUpdatePlan {
  tasks: TaskUpdateRow[];
  links: LinkUpdateRow[];
  /** Present when the file's status date differs. Its key is {@link STATUS_DATE_KEY}. */
  statusDate?: Change<Date | undefined>;
  summary: { added: number; removed: number; changed: number; links: number };
  /** Every row key, for an accept-all default. */
  keys: string[];
  /** The inputs the plan was made from, and the pairs it made. Read-only; a review UI reads full task values here. */
  readonly source: ScheduleUpdateSource;
}

/** Key of the status-date row. */
export const STATUS_DATE_KEY = 'project:statusDate';

export interface ScheduleUpdateSource {
  readonly current: Project;
  readonly incoming: Project;
  /** Incoming id → current id, for every matched pair. */
  readonly matched: ReadonlyMap<TaskId, TaskId>;
  readonly options: ScheduleUpdateOptions;
}

export interface ScheduleUpdateResult {
  /**
   * The updated programme, built from the plan's snapshot of `current`.
   * Unscheduled: `computed` is dropped; schedule it as usual. A cleared field
   * is absent from its task or link.
   */
  project: Project;
  /** Tasks inserted, with their new ids. */
  added: Task[];
  /**
   * The file's id of each added task, in the same order as `added`: store it
   * (e.g. as the MS Project UID) so the next update pairs by key.
   */
  addedFrom: { id: TaskId; incomingId: TaskId }[];
  /**
   * Every pair the plan matched: a current task id and the file's id for it,
   * in file order. A pair whose row was rejected is still a pairing (the PM
   * rejected the field changes, not the match), so a host can store the
   * file's id for every matched task.
   */
  matchedPairs: { id: TaskId; incomingId: TaskId }[];
  /**
   * Field patches to existing tasks (accepted changes, and children
   * re-parented off removed tasks). `null` = cleared; `parent: null` = top level.
   */
  updated: { id: TaskId; patch: TaskUpdatePatch }[];
  removed: TaskId[];
  linksAdded: Link[];
  /** `null` = cleared. */
  linksUpdated: { id: LinkId; patch: LinkUpdatePatch }[];
  linksRemoved: LinkId[];
  /** Set when the status-date row was accepted. */
  statusDate?: Date;
  /**
   * Accepted rows that weren't applied in full, by row key:
   * - a parent change that would make a task its own ancestor (possible when
   *   only some rows of a re-nesting are accepted) keeps the current parent;
   * - a parent change to a new task whose row was rejected keeps the current
   *   parent;
   * - an added task under a file hierarchy that loops goes to the top level.
   */
  conflicts: { key: string; reason: string }[];
}

export interface ApplyScheduleUpdateOptions {
  /** Id for an added task. Default: the incoming id, suffixed if it's taken. */
  newTaskId?: (incoming: Task) => TaskId;
  /** Id for an added link. Default: the incoming id, suffixed if it's taken. */
  newLinkId?: (incoming: Link) => LinkId;
  /**
   * Adjust an added task before it's inserted, e.g. a host whose tasks are all
   * manual sets `scheduleMode: 'manual'`, or snaps dates to whole days.
   * `task` is the task as it will be added (new id, resolved parent, current
   * side's minutes); `incoming` is the file's task. The returned task's `id`
   * and `parent` are ignored: apply keeps its own. A key set to `undefined`
   * is dropped.
   */
  normalizeAdded?: (task: Task, incoming: Task) => Task;
}

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
const taskKey = (id: TaskId) => `task:${String(id)}`;
const removedKey = (id: TaskId) => `task-removed:${String(id)}`;
const defaultKey = (t: Task) => String(t.id);
/** Host keys compare as strings: a numeric stored UID pairs with the file's string id. */
const asKey = (k: string | number | undefined) => (k === undefined ? undefined : String(k));
const pairKey = (s: TaskId, t: TaskId) => `link:${JSON.stringify([String(s), String(t)])}`;

const LOOP_REASON = 'parent change would create a loop; kept the current parent';
const PARENT_REJECTED_REASON = 'new parent not accepted; kept the current parent';
const FILE_LOOP_REASON = "the file's parent hierarchy loops; placed at the top level";

/** Group tasks by parent, then by normalised name (blank names left out). */
function byParentAndName(tasks: readonly Task[], eligible: ReadonlySet<TaskId>) {
  const out = new Map<TaskId | undefined, Map<string, Task[]>>();
  for (const t of tasks) {
    const name = norm(t.text);
    if (!eligible.has(t.id) || name === '') continue;
    let names = out.get(t.parent);
    if (!names) {
      names = new Map();
      out.set(t.parent, names);
    }
    const list = names.get(name);
    if (list) list.push(t);
    else names.set(name, [t]);
  }
  return out;
}

/** Tasks per normalised name (blank names left out). */
function byName(tasks: readonly Task[]) {
  const out = new Map<string, Task[]>();
  for (const t of tasks) {
    const name = norm(t.text);
    if (name === '') continue;
    const list = out.get(name);
    if (list) list.push(t);
    else out.set(name, [t]);
  }
  return out;
}

/** Pair incoming tasks with current ones: by key, then parent + name, then a globally unique name. */
function matchTasks(current: Project, incoming: Project, o: ScheduleUpdateOptions) {
  const matched = new Map<TaskId, TaskId>();
  const how = new Map<TaskId, UpdateMatch>();
  const usedCurrent = new Set<TaskId>();
  const pair = (inc: TaskId, cur: TaskId, by: UpdateMatch) => {
    matched.set(inc, cur);
    how.set(inc, by);
    usedCurrent.add(cur);
  };
  const cKeys = new Map(current.tasks.map((t) => [t.id, asKey((o.currentKey ?? defaultKey)(t))]));
  const iKeys = new Map(incoming.tasks.map((t) => [t.id, asKey((o.incomingKey ?? defaultKey)(t))]));

  const byKey = new Map<string, Task>();
  for (const t of current.tasks) {
    const k = cKeys.get(t.id);
    if (k !== undefined && !byKey.has(k)) byKey.set(k, t);
  }
  for (const t of incoming.tasks) {
    const k = iKeys.get(t.id);
    const c = k === undefined ? undefined : byKey.get(k);
    if (c && !usedCurrent.has(c.id)) pair(t.id, c.id, 'key');
  }
  if ((o.fallback ?? 'parent-name') === 'none') return { matched, how };

  // A host key the other side doesn't have marks a removal (or an addition),
  // not a candidate for a name match. The default keys (ids) don't.
  const curEligible = new Set(
    current.tasks
      .filter((t) => !usedCurrent.has(t.id) && !(o.currentKey && cKeys.get(t.id) !== undefined))
      .map((t) => t.id),
  );
  const incEligible = new Set(
    incoming.tasks
      .filter((t) => !matched.has(t.id) && !(o.incomingKey && iKeys.get(t.id) !== undefined))
      .map((t) => t.id),
  );

  // Top-down: parents before children (file order within a depth).
  const incById = new Map(incoming.tasks.map((t) => [t.id, t]));
  const depth = (t: Task) => {
    const seen = new Set<TaskId>();
    let d = 0;
    for (let p = t.parent; p !== undefined && !seen.has(p); p = incById.get(p)?.parent) {
      seen.add(p);
      d++;
    }
    return d;
  };
  const topDown = incoming.tasks
    .map((t, i) => ({ t, i, d: depth(t) }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .map((x) => x.t);
  const curGroups = byParentAndName(current.tasks, curEligible);
  const incGroups = byParentAndName(incoming.tasks, incEligible);
  const curNames = byName(current.tasks);
  const incNames = byName(incoming.tasks);

  // (a) Same name under the matched parent; same-named siblings pair in order
  // when both sides have as many. (b) A name that occurs once on each side.
  // Repeat: a parent paired in (b) lets its children pair in (a).
  for (;;) {
    const before = matched.size;
    for (const t of topDown) {
      const name = norm(t.text);
      if (matched.has(t.id) || !incEligible.has(t.id) || name === '') continue;
      const curParent = t.parent === undefined ? undefined : matched.get(t.parent);
      if (t.parent !== undefined && curParent === undefined) continue; // parent unpaired
      const incSiblings = incGroups.get(t.parent);
      const inc = (incSiblings?.get(name) ?? []).filter((x) => !matched.has(x.id));
      const cur = (curGroups.get(curParent)?.get(name) ?? []).filter((x) => !usedCurrent.has(x.id));
      incSiblings?.delete(name);
      if (inc.length !== cur.length) continue;
      for (const [k, x] of inc.entries()) {
        const c = cur[k];
        if (c) pair(x.id, c.id, 'parent-name');
      }
    }
    for (const [name, inc] of incNames) {
      const i = inc[0];
      const c = curNames.get(name)?.[0];
      if (inc.length !== 1 || curNames.get(name)?.length !== 1 || !i || !c) continue;
      if (matched.has(i.id) || usedCurrent.has(c.id)) continue;
      if (!incEligible.has(i.id) || !curEligible.has(c.id)) continue;
      pair(i.id, c.id, 'name');
    }
    if (matched.size === before) break;
  }
  return { matched, how };
}

function sameDate(
  a: Date | undefined,
  b: Date | undefined,
  g: ScheduleUpdateOptions['dateGranularity'],
): boolean {
  if (!a || !b) return a === b;
  if (g === 'day') {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }
  return a.getTime() === b.getTime();
}

/** Incoming minutes in current-side minutes. Elapsed (wall-clock) minutes aren't converted. */
function toCurrentMinutes(
  min: number,
  elapsed: boolean | undefined,
  o: ScheduleUpdateOptions,
): number {
  const mpd = o.minutesPerDay;
  if (elapsed || !mpd || mpd.incoming <= 0) return min;
  return Math.round((min / mpd.incoming) * mpd.current);
}

/** An incoming link's lag in current-side minutes. */
const incomingLag = (l: Link, o: ScheduleUpdateOptions) => toCurrentMinutes(l.lag, l.lagElapsed, o);

/** An incoming task's duration-like field in current-side minutes. */
function incomingMinutes(
  inc: Task,
  f: 'duration' | 'remainingDuration',
  o: ScheduleUpdateOptions,
): number | undefined {
  const v = inc[f];
  return v === undefined ? undefined : toCurrentMinutes(v, inc.durationElapsed, o);
}

/** Compare one task pair over `fields`. */
function diffTask(
  cur: Task,
  inc: Task,
  fields: readonly UpdateField[],
  o: ScheduleUpdateOptions,
  parentRef: (inc: Task) => UpdateTaskRef | undefined,
  currentRef: (id: TaskId | undefined) => UpdateTaskRef | undefined,
  currentIdOf: (inc: Task) => TaskId | undefined,
): TaskUpdateChanges | undefined {
  const out: TaskUpdateChanges = {};
  const summary = cur.type === 'summary' && inc.type === 'summary';
  const g = o.dateGranularity;
  const put = <F extends Exclude<UpdateField, 'parent'>>(f: F, same: boolean, to = inc[f]) => {
    if (!same) (out as Record<string, unknown>)[f] = { from: cur[f], to };
  };
  for (const f of fields) {
    if (summary && !SUMMARY_FIELDS.has(f)) continue;
    switch (f) {
      case 'parent': {
        const curParent = cur.parent;
        const incParent = currentIdOf(inc);
        // Same parent when the incoming parent is the current one (or both top level).
        if (
          (curParent ?? null) !== (incParent ?? null) ||
          (inc.parent !== undefined && incParent === undefined)
        ) {
          out.parent = { from: currentRef(curParent), to: parentRef(inc) };
        }
        break;
      }
      case 'start':
      case 'end':
      case 'actualStart':
      case 'actualFinish':
      case 'deadline':
        put(f, sameDate(cur[f], inc[f], g));
        break;
      case 'duration': {
        const to = incomingMinutes(inc, f, o);
        put(f, cur[f] === to, to);
        break;
      }
      case 'remainingDuration': {
        // A missing remaining duration is the share progress leaves (MS Project
        // writes it only when set), so compare effective values.
        const to = incomingMinutes(inc, f, o);
        const left = (t: Task, duration: number) => duration * (1 - t.progress / 100);
        const a = cur.remainingDuration ?? left(cur, cur.duration);
        const b = to ?? left(inc, toCurrentMinutes(inc.duration, inc.durationElapsed, o));
        put(f, cur.remainingDuration === to || Math.abs(a - b) <= 1, to);
        break;
      }
      case 'progress':
        put(f, Math.round(cur.progress) === Math.round(inc.progress));
        break;
      case 'physicalProgress':
        // 0 and missing are the same (MS Project writes it only when set).
        put(f, Math.round(cur.physicalProgress ?? 0) === Math.round(inc.physicalProgress ?? 0));
        break;
      case 'constraint':
      case 'secondaryConstraint':
        put(
          f,
          sameConstraint(cur[f], inc[f], (a, b) => sameDate(a, b, g)),
        );
        break;
      case 'text':
        put(f, cur.text.trim() === inc.text.trim());
        break;
      case 'durationElapsed':
        put(f, (cur.durationElapsed ?? false) === (inc.durationElapsed ?? false));
        break;
      default:
        put(f, cur[f] === inc[f]);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Compare a link pair. `lag` isn't compared when both sides use `lagPercent` (it's ignored then). */
function diffLink(old: Link, inc: Link, o: ScheduleUpdateOptions): LinkUpdateChanges {
  const changes: LinkUpdateChanges = {};
  const lag = incomingLag(inc, o);
  if (old.type !== inc.type) changes.type = { from: old.type, to: inc.type };
  const bothPercent = old.lagPercent !== undefined && inc.lagPercent !== undefined;
  if (!bothPercent && old.lag !== lag) changes.lag = { from: old.lag, to: lag };
  if (old.lagPercent !== inc.lagPercent) {
    changes.lagPercent = { from: old.lagPercent, to: inc.lagPercent };
  }
  if ((old.lagElapsed ?? false) !== (inc.lagElapsed ?? false)) {
    changes.lagElapsed = { from: old.lagElapsed, to: inc.lagElapsed };
  }
  return changes;
}

/** A link's display fields: type, lag (as given) and the optional lag flags. */
function linkFields(l: Link, lag: number) {
  return {
    type: l.type,
    lag,
    ...(l.lagPercent !== undefined ? { lagPercent: l.lagPercent } : {}),
    ...(l.lagElapsed !== undefined ? { lagElapsed: l.lagElapsed } : {}),
  };
}

/**
 * Compare `incoming` (a newer version of the programme, e.g. `parseMspdi`
 * output) with `current`, as rows to accept or reject. Pass the accepted keys
 * to {@link applyScheduleUpdate}; `plan.keys` accepts everything.
 */
export function planScheduleUpdate(
  current: Project,
  incoming: Project,
  options: ScheduleUpdateOptions = {},
): ScheduleUpdatePlan {
  const fields = options.fields ?? DEFAULT_UPDATE_FIELDS;
  const { matched, how } = matchTasks(current, incoming, options);
  const curById = new Map(current.tasks.map((t) => [t.id, t]));
  const incById = new Map(incoming.tasks.map((t) => [t.id, t]));
  const matchedCurrent = new Set(matched.values());

  const currentRef = (id: TaskId | undefined): UpdateTaskRef | undefined => {
    const t = id === undefined ? undefined : curById.get(id);
    return t ? { id: t.id, text: t.text } : undefined;
  };
  // The incoming parent as the current task it matched, else as the new task.
  const parentRef = (inc: Task): UpdateTaskRef | undefined => {
    if (inc.parent === undefined) return undefined;
    const m = matched.get(inc.parent);
    if (m !== undefined) return currentRef(m);
    const p = incById.get(inc.parent);
    return p ? { id: p.id, text: p.text } : undefined;
  };
  const currentIdOf = (inc: Task) =>
    inc.parent === undefined ? undefined : matched.get(inc.parent);

  const tasks: TaskUpdateRow[] = [];
  for (const inc of incoming.tasks) {
    const curId = matched.get(inc.id);
    if (curId === undefined) {
      tasks.push({
        key: taskKey(inc.id),
        kind: 'added',
        incomingId: inc.id,
        text: inc.text,
        isSummary: inc.type === 'summary',
      });
      continue;
    }
    const cur = curById.get(curId);
    if (!cur) continue;
    const changes = diffTask(cur, inc, fields, options, parentRef, currentRef, currentIdOf);
    if (changes) {
      tasks.push({
        key: taskKey(inc.id),
        kind: 'changed',
        taskId: cur.id,
        incomingId: inc.id,
        text: inc.text,
        isSummary: cur.type === 'summary' || inc.type === 'summary',
        matchedBy: how.get(inc.id) ?? 'key',
        changes,
      });
    }
  }
  if (options.includeRemoved ?? true) {
    for (const cur of current.tasks) {
      if (matchedCurrent.has(cur.id)) continue;
      tasks.push({
        key: removedKey(cur.id),
        kind: 'removed',
        taskId: cur.id,
        text: cur.text,
        isSummary: cur.type === 'summary',
      });
    }
  }

  // Links between tasks on both sides, grouped per (source, target) pair.
  // Links to an added or removed task go with that task's row instead.
  const curByPair = new Map<string, Link[]>();
  for (const l of current.links) {
    if (!matchedCurrent.has(l.source) || !matchedCurrent.has(l.target)) continue;
    const k = pairKey(l.source, l.target);
    curByPair.set(k, [...(curByPair.get(k) ?? []), l]);
  }
  const incByPair = new Map<string, { l: Link; s: TaskId; t: TaskId }[]>();
  for (const l of incoming.links) {
    const s = matched.get(l.source);
    const t = matched.get(l.target);
    if (s === undefined || t === undefined) continue;
    const k = pairKey(s, t);
    incByPair.set(k, [...(incByPair.get(k) ?? []), { l, s, t }]);
  }
  const links: LinkUpdateRow[] = [];
  for (const pk of new Set([...incByPair.keys(), ...curByPair.keys()])) {
    const incs = incByPair.get(pk) ?? [];
    const curs = curByPair.get(pk) ?? [];
    // Pair by equal type first (in order), then the rest by order.
    const partner = new Map<Link, Link>();
    const used = new Set<Link>();
    for (const { l } of incs) {
      const c = curs.find((x) => !used.has(x) && x.type === l.type);
      if (c) {
        partner.set(l, c);
        used.add(c);
      }
    }
    const restCur = curs.filter((x) => !used.has(x));
    for (const { l } of incs) {
      if (partner.has(l)) continue;
      const c = restCur.shift();
      if (!c) break;
      partner.set(l, c);
      used.add(c);
    }
    let n = 0;
    const nextKey = () => {
      n++;
      return n === 1 ? pk : `${pk}#${n}`;
    };
    for (const { l, s, t } of incs) {
      const source = currentRef(s);
      const target = currentRef(t);
      if (!source || !target) continue;
      const old = partner.get(l);
      const fieldsOf = linkFields(l, incomingLag(l, options));
      if (!old) {
        links.push({
          key: nextKey(),
          kind: 'added',
          source,
          target,
          incomingLinkId: l.id,
          ...fieldsOf,
        });
        continue;
      }
      const changes = diffLink(old, l, options);
      if (Object.keys(changes).length === 0) continue;
      links.push({
        key: nextKey(),
        kind: 'changed',
        source,
        target,
        currentLinkId: old.id,
        incomingLinkId: l.id,
        ...fieldsOf,
        changes,
      });
    }
    for (const c of curs) {
      if (used.has(c)) continue;
      const source = currentRef(c.source);
      const target = currentRef(c.target);
      if (!source || !target) continue;
      links.push({
        key: nextKey(),
        kind: 'removed',
        source,
        target,
        currentLinkId: c.id,
        ...linkFields(c, c.lag),
      });
    }
  }

  // Only a file that has a status date can change it: a missing one isn't a clear.
  let statusDate: Change<Date | undefined> | undefined;
  if (
    (options.includeStatusDate ?? true) &&
    incoming.statusDate !== undefined &&
    !sameDate(current.statusDate, incoming.statusDate, options.dateGranularity)
  ) {
    statusDate = { from: current.statusDate, to: incoming.statusDate };
  }

  const keys = [...tasks.map((r) => r.key), ...links.map((r) => r.key)];
  if (statusDate) keys.push(STATUS_DATE_KEY);
  return {
    tasks,
    links,
    ...(statusDate ? { statusDate } : {}),
    summary: {
      added: tasks.filter((r) => r.kind === 'added').length,
      removed: tasks.filter((r) => r.kind === 'removed').length,
      changed: tasks.filter((r) => r.kind === 'changed').length,
      links: links.length,
    },
    keys,
    source: { current, incoming, matched, options },
  };
}

function freshId<T extends TaskId | LinkId>(want: T, taken: Set<string>): T {
  if (!taken.has(String(want))) return want;
  for (let n = 2; ; n++) {
    const id = `${String(want)}-${n}`;
    if (!taken.has(id)) return id as T;
  }
}

function stripComputed(t: Task): Task {
  const { computed: _c, ...rest } = t;
  return rest;
}

/** Write a patch onto an object in place: `null` deletes the key. */
function writePatch(target: object, patch: object): void {
  const t = target as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete t[k];
    else t[k] = v;
  }
}

/** Drop own keys whose value is `undefined`. */
function dropUndefined<T extends object>(o: T): T {
  const r = o as Record<string, unknown>;
  for (const k of Object.keys(r)) if (r[k] === undefined) delete r[k];
  return o;
}

/** A parent loop among `tasks`, as the ids on it, or `undefined`. */
function findParentLoop(tasks: readonly Task[]): TaskId[] | undefined {
  const parent = new Map(tasks.map((t) => [t.id, t.parent]));
  const state = new Map<TaskId, 'open' | 'done'>();
  for (const t of tasks) {
    const path: TaskId[] = [];
    let id: TaskId | undefined = t.id;
    while (id !== undefined && parent.has(id) && !state.has(id)) {
      state.set(id, 'open');
      path.push(id);
      id = parent.get(id);
    }
    if (id !== undefined && state.get(id) === 'open') return path.slice(path.indexOf(id));
    for (const p of path) state.set(p, 'done');
  }
  return undefined;
}

/**
 * Apply the accepted rows of `plan`. Rows not in `accepted` keep the current
 * programme as it is. Returns the updated project (unscheduled) and a flat
 * change set for a host to persist.
 *
 * The result is built from the plan's snapshot of `current`
 * (`plan.source.current`): host edits made while the review was open aren't
 * in it. Re-plan if the programme may have changed.
 *
 * - A cleared field is `null` in `updated` / `linksUpdated` and absent from
 *   the project's task or link.
 * - Removing a task removes its assignments. Baselines are history: they're
 *   left as they are, entries for removed tasks included.
 * - Patching `start`, `end` or `duration` of a split task clears its `segments`.
 * - A parent change that would make a task its own ancestor (a partial accept
 *   of a re-nesting) keeps the current parent and is listed in `conflicts`.
 * - A parent change to a new task whose row was rejected keeps the current
 *   parent and is listed in `conflicts`. An added task under a rejected
 *   addition goes to the nearest accepted ancestor instead.
 * - Added tasks keep the file's `scheduleMode`, `codes`, `extra` and `open`
 *   (and its `calendarId` only when `calendarId` is a compared field and the
 *   programme has that calendar). A host normalises them, e.g. CM sets every
 *   task manual: pass `options.normalizeAdded`.
 * - With `dateGranularity: 'day'`, applied dates still carry the file's time
 *   of day; a day-based host normalises them (`normalizeAdded` for added tasks,
 *   its own handling of `updated` patches).
 * - `addedFrom` and `matchedPairs` give the file's id per task, for a host
 *   that stores it (e.g. the MS Project UID) to pair by key next time.
 *   A link loop from a partial accept is left as is: `schedule()` reports it.
 * - A rejected type change (task → summary) can leave an accepted child under
 *   a plain task.
 */
export function applyScheduleUpdate(
  plan: ScheduleUpdatePlan,
  accepted: Iterable<string>,
  options: ApplyScheduleUpdateOptions = {},
): ScheduleUpdateResult {
  const { current, incoming, matched } = plan.source;
  const o = plan.source.options;
  const ok = new Set(accepted);
  const incById = new Map(incoming.tasks.map((t) => [t.id, t]));

  // Removed tasks.
  const removed = new Set<TaskId>();
  for (const r of plan.tasks) {
    if (r.kind === 'removed' && ok.has(r.key)) removed.add(r.taskId);
  }

  // New ids for accepted additions.
  const takenTask = new Set(current.tasks.map((t) => String(t.id)));
  const resultId = new Map<TaskId, TaskId>(matched); // incoming id → result id
  const addedIncoming = new Set<TaskId>();
  const addedRowKey = new Map<TaskId, string>(); // result id → row key
  for (const r of plan.tasks) {
    if (r.kind === 'added' && ok.has(r.key)) addedIncoming.add(r.incomingId);
  }
  for (const inc of incoming.tasks) {
    if (!addedIncoming.has(inc.id)) continue;
    const id = freshId(options.newTaskId ? options.newTaskId(inc) : inc.id, takenTask);
    takenTask.add(String(id));
    resultId.set(inc.id, id);
    addedRowKey.set(id, taskKey(inc.id));
  }
  /** Result id of the nearest incoming ancestor that's in the result. */
  const resolveParent = (incParent: TaskId | undefined): TaskId | undefined => {
    const seen = new Set<TaskId>();
    for (let p = incParent; p !== undefined && !seen.has(p); p = incById.get(p)?.parent) {
      seen.add(p);
      const id = resultId.get(p);
      if (id !== undefined && !removed.has(id)) return id;
    }
    return undefined;
  };
  /** The nearest current ancestor (from `id` up) that isn't removed. */
  const curParent = new Map(current.tasks.map((t) => [t.id, t.parent]));
  const keptAncestor = (id: TaskId | undefined): TaskId | undefined => {
    const seen = new Set<TaskId>();
    let p = id;
    while (p !== undefined && removed.has(p) && !seen.has(p)) {
      seen.add(p);
      p = curParent.get(p);
    }
    return p !== undefined && removed.has(p) ? undefined : p;
  };

  const tasks = current.tasks.map(stripComputed);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const patches = new Map<TaskId, TaskUpdatePatch>();
  const patch = (id: TaskId, p: TaskUpdatePatch) => {
    const t = byId.get(id);
    if (t) writePatch(t, p);
    patches.set(id, { ...patches.get(id), ...p });
  };
  /** Tasks whose parent an accepted row set, with that row's key. */
  const parentByRow = new Map<TaskId, string>();
  const conflicts: ScheduleUpdateResult['conflicts'] = [];
  /** A file task that won't be in the result: a rejected addition. */
  const leftOut = (incId: TaskId) => {
    const id = resultId.get(incId);
    return incById.has(incId) && (id === undefined || removed.has(id));
  };

  // Changed rows: the incoming values of the changed fields only.
  for (const r of plan.tasks) {
    if (r.kind !== 'changed' || !ok.has(r.key)) continue;
    const inc = incById.get(r.incomingId);
    if (!inc) continue;
    const p: Record<string, unknown> = {};
    let parentSet = r.changes.parent !== undefined;
    for (const f of Object.keys(r.changes) as UpdateField[]) {
      let v: unknown = inc[f];
      if (f === 'parent') {
        // A new parent whose own row was rejected: keep the current parent
        // rather than hoist the task to an ancestor nobody chose.
        if (inc.parent !== undefined && leftOut(inc.parent)) {
          parentSet = false;
          conflicts.push({ key: r.key, reason: PARENT_REJECTED_REASON });
          continue;
        }
        v = resolveParent(inc.parent);
      } else if (f === 'duration' || f === 'remainingDuration') v = incomingMinutes(inc, f, o);
      p[f] = v === undefined ? null : v;
    }
    const { start, end, duration } = r.changes;
    if (byId.get(r.taskId)?.segments && (start || end || duration)) p.segments = null;
    patch(r.taskId, p as TaskUpdatePatch);
    if (parentSet) parentByRow.set(r.taskId, r.key);
  }

  // Children kept under a removed task move to its nearest kept ancestor.
  for (const t of tasks) {
    if (removed.has(t.id) || t.parent === undefined || !removed.has(t.parent)) continue;
    patch(t.id, { parent: keptAncestor(t.parent) ?? null });
  }

  // Insert additions after the task that precedes them in the file.
  // A file calendar the programme doesn't have can't be kept.
  const calendars = new Set(current.calendars.map((c) => String(c.id)));
  const keepCalendar = (o.fields ?? DEFAULT_UPDATE_FIELDS).includes('calendarId')
    ? calendars
    : new Set<string>();
  const out = tasks.filter((t) => !removed.has(t.id));
  const added: Task[] = [];
  const addedFrom: ScheduleUpdateResult['addedFrom'] = [];
  let prevResult: TaskId | undefined;
  for (const inc of incoming.tasks) {
    const id = resultId.get(inc.id);
    if (addedIncoming.has(inc.id) && id !== undefined) {
      const { computed: _c, resourceIds: _r, calendarId, group: _g, ...rest } = inc;
      const parent = resolveParent(inc.parent);
      let t: Task = {
        ...rest,
        id,
        parent,
        duration: toCurrentMinutes(inc.duration, inc.durationElapsed, o),
        remainingDuration: incomingMinutes(inc, 'remainingDuration', o),
        calendarId:
          calendarId !== undefined && keepCalendar.has(String(calendarId)) ? calendarId : undefined,
      };
      if (options.normalizeAdded) t = { ...options.normalizeAdded(t, inc), id, parent };
      dropUndefined(t);
      const at = prevResult === undefined ? -1 : out.findIndex((x) => x.id === prevResult);
      out.splice(at + 1, 0, t);
      added.push(t);
      addedFrom.push({ id, incomingId: inc.id });
    }
    if (id !== undefined && !removed.has(id)) prevResult = id;
  }

  // Break parent loops: an accepted parent change on the loop goes back to the
  // current parent (or its nearest kept ancestor); repeat until none is left.
  for (let loop = findParentLoop(out); loop; loop = findParentLoop(out)) {
    const id = loop.find((x) => parentByRow.has(x));
    if (id !== undefined) {
      const key = parentByRow.get(id) ?? taskKey(id);
      parentByRow.delete(id);
      const back = keptAncestor(curParent.get(id));
      const t = byId.get(id);
      const p = patches.get(id);
      if (t) writePatch(t, { parent: back ?? null });
      if (p) {
        if (back === curParent.get(id)) delete p.parent;
        else p.parent = back ?? null;
      }
      conflicts.push({ key, reason: LOOP_REASON });
      continue;
    }
    // No accepted parent change on it: the file's own hierarchy loops.
    const onLoop = new Set(loop);
    const a = out.find((x) => onLoop.has(x.id) && addedRowKey.has(x.id));
    if (!a) break; // the current programme itself loops; not ours to fix
    delete a.parent;
    conflicts.push({ key: addedRowKey.get(a.id) ?? taskKey(a.id), reason: FILE_LOOP_REASON });
  }

  // Links: rows carry the link ids on each side.
  const inResult = new Set(out.map((t) => t.id));
  const takenLink = new Set(current.links.map((l) => String(l.id)));
  const incLinkById = new Map<LinkId, Link>();
  for (const l of incoming.links) if (!incLinkById.has(l.id)) incLinkById.set(l.id, l);
  const rowByCurrentLink = new Map<LinkId, LinkUpdateRow>();
  for (const r of plan.links) {
    if (r.currentLinkId !== undefined && ok.has(r.key)) rowByCurrentLink.set(r.currentLinkId, r);
  }
  const linksRemoved: LinkId[] = [];
  const linksUpdated: ScheduleUpdateResult['linksUpdated'] = [];
  const linksAdded: Link[] = [];
  const links: Link[] = [];
  for (const l of current.links) {
    if (!inResult.has(l.source) || !inResult.has(l.target)) {
      linksRemoved.push(l.id);
      continue;
    }
    const r = rowByCurrentLink.get(l.id);
    if (r?.kind === 'removed') {
      linksRemoved.push(l.id);
      continue;
    }
    const inc = r?.kind === 'changed' ? incLinkById.get(r.incomingLinkId) : undefined;
    if (r?.kind === 'changed' && inc) {
      const p: LinkUpdatePatch = {};
      if (r.changes.type) p.type = inc.type;
      if (r.changes.lag) p.lag = incomingLag(inc, o);
      if (r.changes.lagPercent) p.lagPercent = inc.lagPercent ?? null;
      if (r.changes.lagElapsed) p.lagElapsed = inc.lagElapsed ?? null;
      linksUpdated.push({ id: l.id, patch: p });
      const next = { ...l };
      writePatch(next, p);
      links.push(next);
      continue;
    }
    links.push(l);
  }
  const addLink = (inc: Link, source: TaskId, target: TaskId) => {
    const id = freshId(options.newLinkId ? options.newLinkId(inc) : inc.id, takenLink);
    takenLink.add(String(id));
    const l = dropUndefined<Link>({ ...inc, id, source, target, lag: incomingLag(inc, o) });
    links.push(l);
    linksAdded.push(l);
  };
  for (const r of plan.links) {
    if (r.kind !== 'added' || !ok.has(r.key)) continue;
    const inc = incLinkById.get(r.incomingLinkId);
    if (inc && inResult.has(r.source.id) && inResult.has(r.target.id)) {
      addLink(inc, r.source.id, r.target.id);
    }
  }
  // Links of added tasks travel with them, when both ends are in the result.
  for (const l of incoming.links) {
    if (!addedIncoming.has(l.source) && !addedIncoming.has(l.target)) continue;
    const s = resultId.get(l.source);
    const t = resultId.get(l.target);
    if (s === undefined || t === undefined || !inResult.has(s) || !inResult.has(t)) continue;
    addLink(l, s, t);
  }

  const assignments =
    removed.size > 0
      ? current.assignments.filter((a) => !removed.has(a.taskId))
      : current.assignments;
  let project: Project = { ...current, tasks: out, links, assignments };
  let statusDate: Date | undefined;
  if (plan.statusDate && ok.has(STATUS_DATE_KEY) && incoming.statusDate) {
    statusDate = incoming.statusDate;
    project = { ...project, statusDate };
  }

  return {
    project,
    added,
    addedFrom,
    matchedPairs: incoming.tasks.flatMap((t) => {
      const id = matched.get(t.id);
      return id === undefined ? [] : [{ id, incomingId: t.id }];
    }),
    updated: [...patches]
      .filter(([id, p]) => !removed.has(id) && Object.keys(p).length > 0)
      .map(([id, p]) => ({ id, patch: p })),
    removed: [...removed],
    linksAdded,
    linksUpdated,
    linksRemoved,
    ...(statusDate !== undefined ? { statusDate } : {}),
    conflicts,
  };
}
