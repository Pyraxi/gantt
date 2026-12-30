import { describe, expect, test } from 'vitest';
import { parseMspdi } from './mspdi/parse';
import { serializeMspdi } from './mspdi/serialize';
import { schedule } from './schedule';
import {
  applyScheduleUpdate,
  DEFAULT_UPDATE_FIELDS,
  PROGRESS_UPDATE_FIELDS,
  planScheduleUpdate,
  STATUS_DATE_KEY,
} from './schedule-update';
import type { Calendar, Link, Project, Task } from './types';

// Spec: docs/superpowers/specs/2026-12-10-schedule-update-design.md

const DAY = 480;
const std: Calendar = {
  id: 'std',
  name: 'Std',
  workWeek: [[], ...Array(5).fill([{ startMinutes: 480, endMinutes: 960 }]), []],
  exceptions: [],
};
const MON = new Date(2026, 0, 5, 8);
const t = (id: string, days: number, extra: Partial<Task> = {}): Task => ({
  id,
  text: id,
  type: 'task',
  scheduleMode: 'auto',
  duration: days * DAY,
  start: MON,
  end: MON,
  progress: 0,
  ...extra,
});
const link = (s: string, d: string, type: Link['type'] = 'FS', lagDays = 0): Link => ({
  id: `${s}-${d}`,
  source: s,
  target: d,
  type,
  lag: lagDays * DAY,
});
const project = (tasks: Task[], links: Link[] = [], extra: Partial<Project> = {}): Project => ({
  start: MON,
  defaultCalendarId: 'std',
  tasks,
  links,
  resources: [],
  calendars: [std],
  baselines: [],
  assignments: [],
  ...extra,
});
const ids = (p: Project) => p.tasks.map((x) => String(x.id));

describe('planScheduleUpdate: matching', () => {
  test('identical programmes → no rows', () => {
    const p = project([t('a', 2), t('b', 3)], [link('a', 'b')]);
    const plan = planScheduleUpdate(p, structuredClone(p));
    expect(plan.keys).toEqual([]);
    expect(plan.summary).toEqual({ added: 0, removed: 0, changed: 0, links: 0 });
  });

  test('host keys pair different ids (CM uuid ↔ MS Project UID)', () => {
    const cur = project([
      t('u-1', 2, { extra: { msp: '7' } }),
      t('u-2', 3, { extra: { msp: '8' } }),
    ]);
    const inc = project([t('7', 2, { text: 'u-1' }), t('8', 5, { text: 'u-2' })]);
    const plan = planScheduleUpdate(cur, inc, {
      currentKey: (x) => x.extra?.msp as string | undefined,
      fallback: 'none',
    });
    expect(plan.tasks).toEqual([
      expect.objectContaining({
        kind: 'changed',
        taskId: 'u-2',
        incomingId: '8',
        matchedBy: 'key',
        changes: { duration: { from: 3 * DAY, to: 5 * DAY } },
      }),
    ]);
  });

  test('fallback: parent + name, case and spacing ignored', () => {
    const cur = project([
      t('s', 0, { type: 'summary', text: 'Frame' }),
      t('x', 2, { parent: 's', text: 'Walls' }),
      t('y', 2, { text: 'Roof' }),
    ]);
    const inc = project([
      t('0', 1, { text: 'Site set-out' }),
      t('1', 0, { type: 'summary', text: 'Frame' }),
      t('2', 4, { parent: '1', text: 'walls ' }),
      t('3', 2, { text: 'Roof' }),
    ]);
    const plan = planScheduleUpdate(cur, inc, { currentKey: () => undefined });
    const byInc = Object.fromEntries(plan.tasks.map((r) => [String(r.incomingId), r]));
    // Site set-out shifts every outline number; Frame pairs at the top level and
    // Walls under it, by name (case and spacing ignored).
    expect(byInc['2']).toMatchObject({ kind: 'changed', taskId: 'x', matchedBy: 'parent-name' });
    // The rename (case only) is still a change worth showing.
    expect(byInc['2']?.changes).toEqual({
      text: { from: 'Walls', to: 'walls ' },
      duration: { from: 2 * DAY, to: 4 * DAY },
    });
    expect(byInc['0']).toMatchObject({ kind: 'added' });
    expect(plan.tasks.some((r) => r.kind === 'removed')).toBe(false);
  });

  test('same-named siblings pair by order among themselves, even after an insert', () => {
    const cur = project([t('p', 1, { text: 'Pour' }), t('q', 1, { text: 'Pour' })]);
    const inc = project([
      t('0', 1, { text: 'Set out' }),
      t('1', 1, { text: 'Pour' }),
      t('2', 3, { text: 'Pour' }),
    ]);
    const plan = planScheduleUpdate(cur, inc);
    expect(plan.tasks).toEqual([
      expect.objectContaining({ kind: 'added', incomingId: '0' }),
      expect.objectContaining({ taskId: 'q', incomingId: '2', matchedBy: 'parent-name' }),
    ]);
  });

  test('a cyclic file plans without throwing (no scheduling here)', () => {
    const cur = project([t('a', 1), t('b', 1)]);
    const inc = project([t('a', 1), t('b', 1)], [link('a', 'b'), link('b', 'a')]);
    expect(() => planScheduleUpdate(cur, inc)).not.toThrow();
  });
});

describe('planScheduleUpdate: compared fields', () => {
  test('progress compares as whole percent; MS Project’s 45.56 equals a host’s 46', () => {
    const cur = project([t('a', 2, { progress: 46 })]);
    expect(planScheduleUpdate(cur, project([t('a', 2, { progress: 45.56 })])).keys).toEqual([]);
    expect(
      planScheduleUpdate(cur, project([t('a', 2, { progress: 60 })])).tasks[0]?.changes,
    ).toEqual({
      progress: { from: 46, to: 60 },
    });
  });

  test('dateGranularity "day" ignores the time of day', () => {
    const cur = project([t('a', 2, { actualStart: new Date(2026, 0, 5, 8) })]);
    const inc = project([t('a', 2, { actualStart: new Date(2026, 0, 5, 9) })]);
    expect(planScheduleUpdate(cur, inc).keys).toHaveLength(1);
    expect(planScheduleUpdate(cur, inc, { dateGranularity: 'day' }).keys).toEqual([]);
  });

  test('minutesPerDay compares durations in days across different day lengths', () => {
    const cur = project([t('a', 5)]); // 5 × 480
    const inc = project([t('a', 0, { duration: 5 * 450 })]); // a 7.5h-day file
    expect(planScheduleUpdate(cur, inc).keys).toHaveLength(1);
    const plan = planScheduleUpdate(cur, inc, { minutesPerDay: { current: 480, incoming: 450 } });
    expect(plan.keys).toEqual([]);
  });

  test('progress-only fields leave dates and names alone', () => {
    const cur = project([t('a', 2, { text: 'Old' })]);
    const inc = project([t('a', 9, { text: 'New', progress: 50, actualStart: MON })]);
    const plan = planScheduleUpdate(cur, inc, { fields: PROGRESS_UPDATE_FIELDS });
    expect(Object.keys(plan.tasks[0]!.changes!).sort()).toEqual(['actualStart', 'progress']);
  });

  test('summary rows compare name and parent only (their dates roll up)', () => {
    const cur = project([t('s', 3, { type: 'summary' }), t('a', 3, { parent: 's' })]);
    const inc = project([t('s', 8, { type: 'summary' }), t('a', 3, { parent: 's' })]);
    expect(planScheduleUpdate(cur, inc).keys).toEqual([]);
  });

  test('re-parent shows parent names, incoming parent may be a new task', () => {
    const cur = project([
      t('s', 0, { type: 'summary', text: 'Stage 1' }),
      t('a', 2, { parent: 's' }),
    ]);
    const inc = project([
      t('s', 0, { type: 'summary', text: 'Stage 1' }),
      t('n', 0, { type: 'summary', text: 'Stage 2' }),
      t('a', 2, { parent: 'n' }),
    ]);
    const row = planScheduleUpdate(cur, inc).tasks.find((r) => r.incomingId === 'a')!;
    expect(row.changes?.parent).toEqual({
      from: { id: 's', text: 'Stage 1' },
      to: { id: 'n', text: 'Stage 2' },
    });
  });

  test('links: added / removed / changed between tasks on both sides only', () => {
    const cur = project(
      [t('a', 1), t('b', 1), t('c', 1), t('gone', 1)],
      [link('a', 'b'), link('b', 'c'), link('c', 'gone')],
    );
    const inc = project(
      [t('a', 1), t('b', 1), t('c', 1), t('new', 1)],
      [link('a', 'b', 'SS', 2), link('a', 'c'), link('c', 'new')],
    );
    const plan = planScheduleUpdate(cur, inc);
    expect(plan.links.map((r) => [r.key, r.kind])).toEqual([
      ['link:["a","b"]', 'changed'],
      ['link:["a","c"]', 'added'],
      ['link:["b","c"]', 'removed'],
    ]);
    expect(plan.links[0]?.changes).toEqual({
      type: { from: 'FS', to: 'SS' },
      lag: { from: 0, to: 2 * DAY },
    });
  });

  test('status date is one row', () => {
    const cur = project([t('a', 1)], [], { statusDate: new Date(2026, 0, 9) });
    const inc = project([t('a', 1)], [], { statusDate: new Date(2026, 0, 16) });
    const plan = planScheduleUpdate(cur, inc);
    expect(plan.keys).toEqual([STATUS_DATE_KEY]);
    expect(applyScheduleUpdate(plan, plan.keys).project.statusDate).toEqual(new Date(2026, 0, 16));
    expect(applyScheduleUpdate(plan, []).project.statusDate).toEqual(new Date(2026, 0, 9));
  });
});

describe('applyScheduleUpdate', () => {
  const cur = project(
    [
      t('s', 0, { type: 'summary', text: 'Frame' }),
      t('a', 2, { parent: 's', text: 'Walls' }),
      t('b', 3, { parent: 's', text: 'Roof' }),
      t('old', 0, { type: 'summary', text: 'Old stage' }),
      t('kid', 1, { parent: 'old', text: 'Keep me' }),
    ],
    [link('a', 'b'), link('b', 'kid')],
  );
  const inc = project(
    [
      t('s', 0, { type: 'summary', text: 'Frame' }),
      t('a', 2, { parent: 's', text: 'Walls', progress: 100 }),
      t('n', 1, { parent: 's', text: 'Wrap' }),
      t('b', 4, { parent: 's', text: 'Roof' }),
    ],
    [link('a', 'n'), link('n', 'b', 'FS', 1)],
  );

  test('accept all: the result matches the file, and the change set says how', () => {
    const plan = planScheduleUpdate(cur, inc);
    const r = applyScheduleUpdate(plan, plan.keys);
    expect(ids(r.project)).toEqual(['s', 'a', 'n', 'b']);
    expect(r.project.tasks.find((x) => x.id === 'a')?.progress).toBe(100);
    expect(r.project.tasks.find((x) => x.id === 'b')?.duration).toBe(4 * DAY);
    expect(r.added.map((x) => [x.id, x.parent])).toEqual([['n', 's']]);
    expect(r.removed.sort()).toEqual(['kid', 'old']);
    expect(r.updated).toEqual(
      expect.arrayContaining([
        { id: 'a', patch: { progress: 100 } },
        { id: 'b', patch: { duration: 4 * DAY } },
      ]),
    );
    expect(r.linksRemoved.sort()).toEqual(['a-b', 'b-kid']);
    expect(r.linksAdded.map((l) => [l.source, l.target, l.lag])).toEqual([
      ['a', 'n', 0],
      ['n', 'b', DAY],
    ]);
    // Inputs untouched.
    expect(ids(cur)).toEqual(['s', 'a', 'b', 'old', 'kid']);
    expect(() => schedule(r.project)).not.toThrow();
  });

  test('accept none: the programme is unchanged', () => {
    const plan = planScheduleUpdate(cur, inc);
    const r = applyScheduleUpdate(plan, []);
    expect(ids(r.project)).toEqual(ids(cur));
    expect(r.project.links).toEqual(cur.links);
    expect([r.added, r.updated, r.removed, r.linksAdded, r.linksRemoved]).toEqual([
      [],
      [],
      [],
      [],
      [],
    ]);
  });

  test('reject one: a kept child moves off its removed parent; a rejected addition takes its links with it', () => {
    const plan = planScheduleUpdate(cur, inc);
    const r = applyScheduleUpdate(
      plan,
      plan.keys.filter((k) => k !== 'task-removed:kid' && k !== 'task:n'),
    );
    expect(ids(r.project)).toEqual(['s', 'a', 'b', 'kid']);
    expect(r.updated).toContainEqual({ id: 'kid', patch: { parent: null } });
    expect(r.linksAdded).toEqual([]);
    // The a → b link: removed in the file (it now runs via Wrap); accepted.
    expect(r.project.links.map((l) => l.id)).toEqual(['b-kid']);
  });

  test('an added task under a rejected new summary lands on the nearest kept ancestor', () => {
    const c = project([t('s', 0, { type: 'summary' })]);
    const i = project([
      t('s', 0, { type: 'summary' }),
      t('g', 0, { type: 'summary', parent: 's', text: 'New group' }),
      t('x', 1, { parent: 'g', text: 'New task' }),
    ]);
    const plan = planScheduleUpdate(c, i);
    const r = applyScheduleUpdate(plan, ['task:x']);
    expect(r.added.map((x) => [x.id, x.parent])).toEqual([['x', 's']]);
  });

  test('new ids: colliding incoming ids get a suffix; a host can supply its own', () => {
    const c = project([t('1', 1, { text: 'Kept' })]);
    const i = project([t('9', 1, { text: 'Kept' }), t('1', 1, { text: 'Brand new' })]);
    const plan = planScheduleUpdate(c, i, {
      fallback: 'parent-name',
      currentKey: () => undefined,
    });
    // Kept pairs by name; incoming '1' is new but its id is taken.
    expect(applyScheduleUpdate(plan, plan.keys).added.map((x) => x.id)).toEqual(['1-2']);
    expect(
      applyScheduleUpdate(plan, plan.keys, { newTaskId: (x) => `cm-${String(x.id)}` }).added.map(
        (x) => x.id,
      ),
    ).toEqual(['cm-1']);
  });

  test('durations and lags apply in the current side’s minutes', () => {
    const c = project([t('a', 2), t('b', 2)], [link('a', 'b')]);
    const i = project(
      [t('a', 0, { duration: 3 * 450 }), t('b', (2 * 450) / DAY)],
      [{ ...link('a', 'b'), lag: 450 }],
    );
    const plan = planScheduleUpdate(c, i, { minutesPerDay: { current: 480, incoming: 450 } });
    const r = applyScheduleUpdate(plan, plan.keys);
    expect(r.project.tasks.find((x) => x.id === 'a')?.duration).toBe(3 * DAY);
    expect(r.project.links[0]?.lag).toBe(DAY);
  });
});

describe('MS Project round trip', () => {
  test('export → edit in "MS Project" → re-import → plan by UID', () => {
    const cur = schedule(
      project([t('a', 2, { text: 'Slab' }), t('b', 3, { text: 'Frame' })], [link('a', 'b')]),
    );
    const parsed = parseMspdi(serializeMspdi(cur)).project;
    // The file comes back with MS Project UIDs as ids; the PM moved progress on.
    const edited: Project = {
      ...parsed,
      tasks: parsed.tasks.map((x) => (x.text === 'Slab' ? { ...x, progress: 100 } : x)),
    };
    const plan = planScheduleUpdate(cur, edited, { dateGranularity: 'day' });
    expect(plan.tasks.map((r) => [r.kind, r.text, Object.keys(r.changes ?? {})])).toEqual([
      ['changed', 'Slab', ['progress']],
    ]);
  });
});

// Review findings (Fable, 2026-12-10). Each test failed on the first cut.
describe('review: fallback matching (parent + name, then a globally unique name)', () => {
  const level = (n: number, prefix: string) => [
    t(`${prefix}L${n}`, 0, { type: 'summary', text: `Level ${n}` }),
    t(`${prefix}L${n}f`, n, { parent: `${prefix}L${n}`, text: 'Framing' }),
    t(`${prefix}L${n}l`, n + 1, { parent: `${prefix}L${n}`, text: 'Lining' }),
    t(`${prefix}L${n}p`, n + 2, { parent: `${prefix}L${n}`, text: 'Paint' }),
  ];

  test('repeated names under each level stay under their level when the file inserts a task at the top', () => {
    const cur = project([...level(1, 'c'), ...level(2, 'c'), ...level(3, 'c')]);
    // MS Project UIDs as ids; one new task at the top shifts every outline number.
    const inc = project([
      t('i0', 1, { text: 'Site set-out' }),
      ...level(1, 'i'),
      ...level(2, 'i'),
      ...level(3, 'i'),
    ]);
    const plan = planScheduleUpdate(cur, inc);
    expect(plan.tasks.map((r) => [r.kind, r.text])).toEqual([['added', 'Site set-out']]);
    expect(plan.source.matched.get('iL2f')).toBe('cL2f');
    expect(plan.source.matched.get('iL3p')).toBe('cL3p');
  });

  test('same-named siblings pair by order (no Pour/Pour swap after an insert)', () => {
    const cur = project([t('p', 1, { text: 'Pour' }), t('q', 3, { text: 'Pour' })]);
    const inc = project([
      t('1', 1, { text: 'Set out' }),
      t('2', 1, { text: 'Pour' }),
      t('3', 3, { text: 'Pour' }),
    ]);
    const plan = planScheduleUpdate(cur, inc);
    expect(plan.tasks.map((r) => [r.kind, r.text])).toEqual([['added', 'Set out']]);
    expect([...plan.source.matched]).toEqual([
      ['2', 'p'],
      ['3', 'q'],
    ]);
  });

  test('ambiguous names stay unpaired: an add and a remove, not a guess', () => {
    const cur = project([t('p', 1, { text: 'Pour' }), t('q', 3, { text: 'Pour' })]);
    const inc = project([t('1', 3, { text: 'Pour' })]);
    const plan = planScheduleUpdate(cur, inc);
    expect(plan.tasks.map((r) => r.kind).sort()).toEqual(['added', 'removed', 'removed']);
  });

  test('a child of a task paired by a unique name pairs by parent + name on a later pass', () => {
    const cur = project([
      t('s', 0, { type: 'summary', text: 'Level 1' }),
      t('a', 1, { parent: 's', text: 'Framing' }),
      t('b', 0, { type: 'summary', text: 'Level 2' }),
      t('c', 1, { parent: 'b', text: 'Framing' }),
    ]);
    // A new wrapper summary: Level 1's parent is unpaired, so Level 1 pairs by name.
    const inc = project([
      t('w', 0, { type: 'summary', text: 'Stage A' }),
      t('1', 0, { type: 'summary', parent: 'w', text: 'Level 1' }),
      t('2', 1, { parent: '1', text: 'Framing' }),
      t('3', 0, { type: 'summary', text: 'Level 2' }),
      t('4', 1, { parent: '3', text: 'Framing' }),
    ]);
    const plan = planScheduleUpdate(cur, inc);
    expect(plan.source.matched.get('2')).toBe('a');
    expect(plan.source.matched.get('4')).toBe('c');
    const row = plan.tasks.find((r) => r.kind === 'changed' && r.taskId === 's');
    expect(row).toMatchObject({ matchedBy: 'name' });
  });

  test('a host-keyed task whose key is missing from the file is a removal, not a name match', () => {
    const cur = project([
      t('u-1', 1, { text: 'Pour', extra: { msp: '7' } }),
      t('u-2', 1, { text: 'Strip', extra: {} }), // added in the host: no UID yet
    ]);
    const inc = project([t('9', 1, { text: 'Pour' }), t('10', 1, { text: 'Strip' })]);
    const plan = planScheduleUpdate(cur, inc, {
      currentKey: (x) => x.extra?.msp as string | undefined,
    });
    expect(plan.tasks.map((r) => [r.kind, r.text])).toEqual([
      ['added', 'Pour'],
      ['removed', 'Pour'],
    ]);
    expect(plan.source.matched.get('10')).toBe('u-2');
    // The same on the incoming side when the host passes incomingKey.
    const plan2 = planScheduleUpdate(project([t('a', 1, { text: 'Pour' })]), inc, {
      currentKey: () => undefined,
      incomingKey: (x) => (x.id === '9' ? 'uid-9' : undefined),
    });
    expect(plan2.source.matched.has('9')).toBe(false);
  });
});

describe('review: apply never creates a parent loop', () => {
  test('a partial accept that would loop keeps the current parent and reports a conflict', () => {
    const cur = project([
      t('A', 0, { type: 'summary' }),
      t('B', 0, { type: 'summary', parent: 'A' }),
      t('x', 1, { parent: 'B' }),
    ]);
    const inc = project([
      t('B', 0, { type: 'summary' }),
      t('A', 0, { type: 'summary', parent: 'B' }),
      t('x', 1, { parent: 'A' }),
    ]);
    const plan = planScheduleUpdate(cur, inc);
    const r = applyScheduleUpdate(plan, ['task:A']);
    expect(r.conflicts).toEqual([
      { key: 'task:A', reason: 'parent change would create a loop; kept the current parent' },
    ]);
    expect(r.project.tasks.find((x) => x.id === 'A')?.parent).toBeUndefined();
    expect(r.project.tasks.find((x) => x.id === 'B')?.parent).toBe('A');
    expect(r.updated).toEqual([]);
    expect(() => schedule(r.project)).not.toThrow();
  });

  test('a loop through a new summary is broken the same way', () => {
    const cur = project([t('A', 0, { type: 'summary' }), t('B', 1, { parent: 'A' })]);
    const inc = project([
      t('B', 0, { type: 'summary' }),
      t('N', 0, { type: 'summary', parent: 'B', text: 'New' }),
      t('A', 0, { type: 'summary', parent: 'N' }),
    ]);
    const plan = planScheduleUpdate(cur, inc);
    const r = applyScheduleUpdate(plan, ['task:A', 'task:N']);
    expect(r.conflicts.map((c) => c.key)).toEqual(['task:A']);
    expect(r.project.tasks.find((x) => x.id === 'A')?.parent).toBeUndefined();
    expect(r.added.map((x) => [x.id, x.parent])).toEqual([['N', 'B']]);
    expect(() => schedule(r.project)).not.toThrow();
  });

  test('… and through a rejected new summary, or a child moved off a removed task', () => {
    const cur = project([t('A', 0, { type: 'summary' }), t('B', 1, { parent: 'A' })]);
    const inc = project([
      t('B', 0, { type: 'summary' }),
      t('N', 0, { type: 'summary', parent: 'B', text: 'New' }),
      t('A', 0, { type: 'summary', parent: 'N' }),
    ]);
    const r1 = applyScheduleUpdate(planScheduleUpdate(cur, inc), ['task:A']);
    expect(r1.conflicts.map((c) => c.key)).toEqual(['task:A']);
    expect(() => schedule(r1.project)).not.toThrow();

    // x leaves R (removed) for R's parent A, while A's accepted change puts it under x.
    const cur2 = project([
      t('A', 0, { type: 'summary' }),
      t('R', 0, { type: 'summary', parent: 'A' }),
      t('x', 0, { type: 'summary', parent: 'R' }),
    ]);
    const inc2 = project([
      t('x', 0, { type: 'summary' }),
      t('A', 0, { type: 'summary', parent: 'x' }),
    ]);
    const r2 = applyScheduleUpdate(planScheduleUpdate(cur2, inc2), ['task:A', 'task-removed:R']);
    expect(r2.conflicts.map((c) => c.key)).toEqual(['task:A']);
    expect(r2.updated).toEqual([{ id: 'x', patch: { parent: 'A' } }]);
    expect(r2.project.tasks.map((x) => [x.id, x.parent])).toEqual([
      ['A', undefined],
      ['x', 'A'],
    ]);
    expect(() => schedule(r2.project)).not.toThrow();
  });
});

describe('review: several links between one task pair', () => {
  test('pairs by type, then by order; apply patches the right link', () => {
    const l = (id: string, type: Link['type'], lagDays: number): Link => ({
      id,
      source: 'a',
      target: 'b',
      type,
      lag: lagDays * DAY,
    });
    const cur = project([t('a', 1), t('b', 1)], [l('c1', 'FS', 0), l('c2', 'SS', 1)]);
    const inc = project(
      [t('a', 1), t('b', 1)],
      [l('i1', 'SS', 2), l('i2', 'FS', 0), l('i3', 'FF', 0)],
    );
    const plan = planScheduleUpdate(cur, inc);
    expect(plan.links).toEqual([
      expect.objectContaining({
        key: 'link:["a","b"]',
        kind: 'changed',
        currentLinkId: 'c2',
        incomingLinkId: 'i1',
        changes: { lag: { from: DAY, to: 2 * DAY } },
      }),
      expect.objectContaining({ key: 'link:["a","b"]#2', kind: 'added', incomingLinkId: 'i3' }),
    ]);
    const r = applyScheduleUpdate(plan, plan.keys);
    expect(r.project.links.map((x) => [x.id, x.type, x.lag])).toEqual([
      ['c1', 'FS', 0],
      ['c2', 'SS', 2 * DAY],
      ['i3', 'FF', 0],
    ]);
    expect(r.linksUpdated).toEqual([{ id: 'c2', patch: { lag: 2 * DAY } }]);
  });

  test('row keys can’t collide on ids that contain "->"', () => {
    const tasks = [t('x->y', 1), t('z', 1), t('x', 1), t('y->z', 1)];
    const lk = (id: string, s: string, d: string, lag = 0): Link => ({
      id,
      source: s,
      target: d,
      type: 'FS',
      lag,
    });
    const cur = project(tasks, [lk('l1', 'x->y', 'z'), lk('l2', 'x', 'y->z')]);
    const inc = project(tasks, [lk('l1', 'x->y', 'z', DAY), lk('l2', 'x', 'y->z', 2 * DAY)]);
    const plan = planScheduleUpdate(cur, inc);
    expect(new Set(plan.keys).size).toBe(2);
    const r = applyScheduleUpdate(plan, plan.keys);
    expect(r.project.links.map((x) => x.lag)).toEqual([DAY, 2 * DAY]);
  });
});

describe('review: patches survive JSON', () => {
  test('a cleared field is null in the patch and absent from the project', () => {
    const cur = project([
      t('s', 0, { type: 'summary' }),
      t('a', 1, { parent: 's', constraint: { type: 'SNET', date: MON }, deadline: MON }),
    ]);
    const inc = project([t('s', 0, { type: 'summary' }), t('a', 1)]);
    const plan = planScheduleUpdate(cur, inc);
    const r = applyScheduleUpdate(plan, plan.keys);
    const patch = JSON.parse(JSON.stringify(r.updated))[0].patch;
    expect(patch).toEqual({ parent: null, constraint: null, deadline: null });
    const a = r.project.tasks.find((x) => x.id === 'a');
    expect(a && ['parent', 'constraint', 'deadline'].some((k) => k in a)).toBe(false);
  });

  test('a cleared link field is null; an added task carries no undefined keys', () => {
    const cur = project([t('a', 1), t('b', 1)], [{ ...link('a', 'b'), lagPercent: 50 }]);
    const inc = project(
      [t('a', 1), t('b', 1), t('n', 1, { constraint: undefined, deadline: undefined })],
      [link('a', 'b')],
    );
    const plan = planScheduleUpdate(cur, inc);
    const r = applyScheduleUpdate(plan, plan.keys);
    expect(r.linksUpdated).toEqual([{ id: 'a-b', patch: { lagPercent: null } }]);
    expect('lagPercent' in (r.project.links[0] ?? {})).toBe(false);
    const n = r.added[0];
    expect(n && Object.entries(n).filter(([, v]) => v === undefined)).toEqual([]);
  });
});

describe('review: units', () => {
  const mpd = { minutesPerDay: { current: 480, incoming: 450 } };

  test('elapsed durations and lags are never converted', () => {
    const cur = project(
      [
        t('a', 0, { duration: 2880, durationElapsed: true }),
        t('b', 0, { duration: 1440, durationElapsed: true }),
      ],
      [{ ...link('a', 'b'), lag: 1440, lagElapsed: true }],
    );
    const plan = planScheduleUpdate(cur, structuredClone(cur), mpd);
    expect(plan.keys).toEqual([]);
  });

  test('plan minute values are in the current programme’s minutes', () => {
    const cur = project([t('a', 2), t('b', 1), t('c', 1)], [link('a', 'b')]);
    const inc = project(
      [
        t('a', 0, { duration: 3 * 450 }),
        t('b', 0, { duration: 450 }),
        t('c', 0, { duration: 450 }),
      ],
      [
        { ...link('a', 'b'), lag: 450 },
        { ...link('b', 'c'), lag: 900 },
      ],
    );
    const plan = planScheduleUpdate(cur, inc, mpd);
    expect(plan.tasks).toEqual([
      expect.objectContaining({ changes: { duration: { from: 2 * DAY, to: 3 * DAY } } }),
    ]);
    expect(plan.links.map((r) => [r.kind, r.lag])).toEqual([
      ['changed', DAY],
      ['added', 2 * DAY],
    ]);
    expect(plan.links[0]?.kind === 'changed' && plan.links[0].changes.lag).toEqual({
      from: 0,
      to: DAY,
    });
  });

  test('lag is not compared when both sides use lagPercent', () => {
    const cur = project([t('a', 1), t('b', 1)], [{ ...link('a', 'b'), lagPercent: 50, lag: 0 }]);
    const inc = project([t('a', 1), t('b', 1)], [{ ...link('a', 'b'), lagPercent: 50, lag: 240 }]);
    expect(planScheduleUpdate(cur, inc).keys).toEqual([]);
  });
});

describe('review: status date and apply leftovers', () => {
  test('a file without a status date leaves the host’s alone', () => {
    const cur = project([t('a', 1)], [], { statusDate: new Date(2026, 0, 9) });
    expect(planScheduleUpdate(cur, project([t('a', 1)])).keys).toEqual([]);
  });

  test('removed tasks drop their assignments; baselines are history and stay', () => {
    const cur = project([t('a', 1), t('b', 1)], [], {
      assignments: [
        { id: 'as1', taskId: 'a', resourceId: 'r' },
        { id: 'as2', taskId: 'b', resourceId: 'r' },
      ],
      baselines: [
        {
          index: 0,
          capturedAt: MON,
          tasks: new Map([['b', { start: MON, end: MON, duration: DAY }]]),
        },
      ],
    });
    const plan = planScheduleUpdate(cur, project([t('a', 1)]));
    const r = applyScheduleUpdate(plan, plan.keys);
    expect(r.project.assignments.map((x) => x.id)).toEqual(['as1']);
    expect(r.project.baselines).toBe(cur.baselines);
  });

  test('patching dates or duration of a split task clears its segments', () => {
    const seg = [
      { start: MON, end: new Date(2026, 0, 5, 16) },
      { start: new Date(2026, 0, 7, 8), end: new Date(2026, 0, 7, 16) },
    ];
    const cur = project([t('a', 2, { segments: seg }), t('b', 1, { segments: seg })]);
    const inc = project([t('a', 3), t('b', 1, { progress: 50 })]);
    const plan = planScheduleUpdate(cur, inc);
    const r = applyScheduleUpdate(plan, plan.keys);
    expect(r.updated).toEqual([
      { id: 'a', patch: { duration: 3 * DAY, segments: null } },
      { id: 'b', patch: { progress: 50 } },
    ]);
    expect('segments' in (r.project.tasks[0] ?? {})).toBe(false);
    expect(r.project.tasks[1]?.segments).toBe(seg);
  });
});

// Review round 2 (Fable, 2026-12-10). Each test failed on the round-1 code.
describe('review 2: fields an MSPDI file can’t carry', () => {
  test('secondaryConstraint is not compared by default; it still is when asked for', () => {
    expect(DEFAULT_UPDATE_FIELDS).not.toContain('secondaryConstraint');
    const cur = project([t('a', 1, { secondaryConstraint: { type: 'FNLT', date: MON } })]);
    const inc = project([t('a', 1)]);
    expect(planScheduleUpdate(cur, inc).keys).toEqual([]);
    expect(
      planScheduleUpdate(cur, inc, { fields: ['secondaryConstraint'] }).tasks.map((r) => r.key),
    ).toEqual(['task:a']);
  });

  test('remainingDuration compares by its effective value: missing = the share progress leaves', () => {
    // 5d at 60%: 2d left, whether stated or not.
    const cur = project([t('a', 5, { progress: 60, remainingDuration: 2 * DAY })]);
    expect(planScheduleUpdate(cur, project([t('a', 5, { progress: 60 })])).keys).toEqual([]);
    // … within a minute, in the current side's minutes (7.5h file days).
    const inc75 = project([t('a', 0, { duration: 5 * 450, progress: 60 })]);
    const mpd = { minutesPerDay: { current: 480, incoming: 450 } };
    expect(planScheduleUpdate(cur, inc75, mpd).keys).toEqual([]);
    // The other way round: the host has none, the file states the share.
    const bare = project([t('a', 5, { progress: 60 })]);
    const stated = project([t('a', 5, { progress: 60, remainingDuration: 2 * DAY })]);
    expect(planScheduleUpdate(bare, stated).keys).toEqual([]);
    // A real difference still shows.
    const more = project([t('a', 5, { progress: 60 })]);
    const plan = planScheduleUpdate(
      project([t('a', 5, { progress: 60, remainingDuration: 3 * DAY })]),
      more,
    );
    expect(plan.tasks).toEqual([
      expect.objectContaining({
        changes: { remainingDuration: { from: 3 * DAY, to: undefined } },
      }),
    ]);
  });

  test('physicalProgress: 0 and missing are the same', () => {
    const cur = project([t('a', 1, { physicalProgress: 0 }), t('b', 1)]);
    const inc = project([t('a', 1), t('b', 1, { physicalProgress: 0 })]);
    expect(planScheduleUpdate(cur, inc).keys).toEqual([]);
    const moved = project([t('a', 1, { physicalProgress: 30 }), t('b', 1)]);
    expect(planScheduleUpdate(cur, moved).tasks.map((r) => r.key)).toEqual(['task:a']);
  });

  test('round trip: serializeMspdi → parseMspdi of an unchanged programme → no rows (day granularity)', () => {
    const cur = project([
      t('a', 5, {
        text: 'Slab',
        scheduleMode: 'manual',
        end: new Date(2026, 0, 9, 16),
        progress: 60,
        actualStart: MON,
        remainingDuration: 2 * DAY,
        physicalProgress: 0,
      }),
      t('b', 3, {
        text: 'Frame',
        scheduleMode: 'manual',
        end: new Date(2026, 0, 7, 16),
        constraint: { type: 'SNET', date: MON },
        secondaryConstraint: { type: 'FNLT', date: new Date(2026, 0, 20, 16) },
      }),
    ]);
    const parsed = parseMspdi(serializeMspdi(cur)).project;
    const plan = planScheduleUpdate(cur, parsed, { dateGranularity: 'day' });
    expect(plan.tasks).toEqual([]);
  });
});

describe('review 2: keys compare as strings', () => {
  test('a numeric stored UID pairs with the file’s string id', () => {
    const cur = project([t('u-1', 2, { extra: { uid: 7 } }), t('u-2', 3, { extra: { uid: 8 } })]);
    const inc = project([t('7', 2, { text: 'u-1' }), t('8', 5, { text: 'u-2' })]);
    const plan = planScheduleUpdate(cur, inc, {
      currentKey: (x) => x.extra?.uid as number | undefined,
      fallback: 'none',
    });
    expect(plan.tasks.map((r) => [r.kind, r.key])).toEqual([['changed', 'task:8']]);
    // And from the incoming side.
    const inc2 = project([t('a', 2, { extra: { uid: 1 } })]);
    const cur2 = project([t('1', 2, { text: 'a' })]);
    expect(
      planScheduleUpdate(cur2, inc2, {
        incomingKey: (x) => x.extra?.uid as number | undefined,
        fallback: 'none',
      }).keys,
    ).toEqual([]);
  });
});

describe('review 2: a re-parent under a rejected new task', () => {
  const cur = project([
    t('a', 1, { text: 'Walls' }),
    t('s', 0, { type: 'summary', text: 'Frame' }),
  ]);
  cur.tasks[0] = { ...t('a', 1, { text: 'Walls', parent: 's' }) };
  const inc = project([
    t('s', 0, { type: 'summary', text: 'Frame' }),
    t('g', 0, { type: 'summary', parent: 's', text: 'Ground floor' }),
    t('a', 2, { parent: 'g', text: 'Walls' }),
  ]);

  test('keeps the current parent and reports a conflict; the other fields apply', () => {
    const plan = planScheduleUpdate(cur, inc);
    const r = applyScheduleUpdate(
      plan,
      plan.keys.filter((k) => k !== 'task:g'),
    );
    const a = r.project.tasks.find((x) => x.id === 'a');
    expect(a?.parent).toBe('s');
    expect(a?.duration).toBe(2 * DAY);
    expect(r.updated).toEqual([{ id: 'a', patch: { duration: 2 * DAY } }]);
    expect(r.conflicts).toEqual([
      { key: 'task:a', reason: 'new parent not accepted; kept the current parent' },
    ]);
  });

  test('with the new parent accepted, the task moves under it', () => {
    const plan = planScheduleUpdate(cur, inc);
    const r = applyScheduleUpdate(plan, plan.keys);
    expect(r.project.tasks.find((x) => x.id === 'a')?.parent).toBe('g');
    expect(r.conflicts).toEqual([]);
  });
});

describe('review 2: added tasks', () => {
  test('a file calendar the programme lacks is dropped, even when calendarId is compared', () => {
    const fields = [...DEFAULT_UPDATE_FIELDS, 'calendarId' as const];
    const cur = project([t('a', 1)]);
    const inc = project([
      t('a', 1),
      t('n', 1, { calendarId: 'night' }),
      t('m', 1, { calendarId: 'std' }),
    ]);
    const r = applyScheduleUpdate(planScheduleUpdate(cur, inc, { fields }), ['task:n', 'task:m']);
    expect(r.added.map((x) => [x.id, x.calendarId])).toEqual([
      ['n', undefined],
      ['m', 'std'],
    ]);
    expect('calendarId' in (r.added[0] ?? {})).toBe(false);
  });

  test('normalizeAdded adjusts an added task before insertion; apply keeps its id and parent', () => {
    const cur = project([t('s', 0, { type: 'summary' })]);
    const inc = project([
      t('s', 0, { type: 'summary' }),
      t('n', 1, { parent: 's', scheduleMode: 'auto', extra: { file: 1 } }),
    ]);
    const plan = planScheduleUpdate(cur, inc);
    const seen: [string, string][] = [];
    const r = applyScheduleUpdate(plan, plan.keys, {
      newTaskId: () => 'cm-1',
      normalizeAdded: (task, incoming) => {
        seen.push([String(task.id), String(incoming.id)]);
        return {
          ...task,
          id: 'ignored',
          parent: undefined,
          scheduleMode: 'manual',
          extra: undefined,
        };
      },
    });
    expect(seen).toEqual([['cm-1', 'n']]);
    const n = r.project.tasks.find((x) => x.id === 'cm-1');
    expect(n).toBe(r.added[0]);
    expect([n?.scheduleMode, n?.parent, n && 'extra' in n]).toEqual(['manual', 's', false]);
  });
});

describe('review 2: id mapping for the host', () => {
  test('addedFrom maps each added task to its file id; matchedPairs lists every pair, rejected rows too', () => {
    const cur = project([t('u-1', 1, { text: 'Slab' }), t('u-2', 1, { text: 'Frame' })]);
    const inc = project([
      t('10', 1, { text: 'Slab' }),
      t('11', 2, { text: 'Frame' }),
      t('12', 1, { text: 'Roof' }),
      t('13', 1, { text: 'Clad' }),
    ]);
    const plan = planScheduleUpdate(cur, inc, { currentKey: () => undefined });
    // Frame's change rejected; Roof's addition rejected.
    const r = applyScheduleUpdate(plan, ['task:13'], { newTaskId: (x) => `cm-${String(x.id)}` });
    expect(r.addedFrom).toEqual([{ id: 'cm-13', incomingId: '13' }]);
    expect(r.addedFrom.map((x) => x.id)).toEqual(r.added.map((x) => x.id));
    expect(r.matchedPairs).toEqual([
      { id: 'u-1', incomingId: '10' },
      { id: 'u-2', incomingId: '11' },
    ]);
  });
});
