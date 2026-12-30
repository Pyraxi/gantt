import type { Calendar, GanttZoomConfig, Project, Task } from '@pyraxi/cpm-engine';
import { type IApi, parseTaskDates, prepareEditTask } from '@svar-ui/gantt-store';
import { act, cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { Gantt } from './Gantt.js';
import { buildSvarTasks, normalizeSvarDates } from './svar-adapter.js';

const captured: { api?: IApi } = {};

vi.mock('@svar-ui/react-gantt', async (orig) => {
  const mod = (await orig()) as Record<string, unknown> & { Gantt: unknown };
  const Wrapped = (props: { init?: (api: IApi) => void }) =>
    createElement(mod.Gantt as never, {
      ...props,
      init: (api: IApi) => {
        captured.api = api;
        props.init?.(api);
      },
    });
  return { ...mod, Gantt: Wrapped };
});

afterEach(() => {
  cleanup();
  captured.api = undefined;
});

const STD = { startMinutes: 480, endMinutes: 960 };
const cal: Calendar = {
  id: 'std',
  name: 'Standard',
  workWeek: [[], [STD], [STD], [STD], [STD], [STD], []],
  exceptions: [],
};
const at = (day: number, hour = 8) => new Date(2026, 0, day, hour);
const task = (id: string, start: Date, end: Date, days: number): Task => ({
  id,
  text: id,
  type: 'task',
  scheduleMode: 'manual',
  duration: days * 480,
  start,
  end,
  progress: 0,
});
const project: Project = {
  start: at(5),
  defaultCalendarId: cal.id,
  tasks: [task('mon', at(5), at(5, 16), 1), task('fri', at(9), at(12, 16), 2)],
  calendars: [cal],
  links: [],
  resources: [],
  baselines: [],
  assignments: [],
};
const zoom: GanttZoomConfig = { levels: ['day'], default: 'day' };
const cell = (root: HTMLElement, id: string, col: string) =>
  root.querySelector(`.wx-cell[data-row-id=":${id}"][data-col-id=":${col}"]`)?.textContent?.trim();

const threeDays = task('three', at(5), at(7, 16), 3);

test('local date normalization matches one SVAR pass on scheduled and split rows', () => {
  const tasks: Task[] = [
    ...project.tasks,
    { ...task('point', at(5), at(5), 0), type: 'milestone' },
    { ...task('summary', at(5), at(12, 16), 6), type: 'summary' },
    { ...task('elapsed', at(9), at(12), 3), duration: 3 * 1440, durationElapsed: true },
    {
      ...task('split', at(5), at(9, 16), 2),
      segments: [
        { start: at(5), end: at(5, 16) },
        { start: at(9), end: at(9, 16) },
      ],
    },
    { ...threeDays, unscheduled: true },
  ];
  const expected = buildSvarTasks(tasks, [], cal, false);
  const actual = buildSvarTasks(tasks, [], cal, false);
  parseTaskDates(expected, { durationUnit: 'day', splitTasks: true });
  normalizeSvarDates(actual);
  expect(actual).toStrictEqual(expected);
});

test.each([
  { editMode: true },
  { editMode: false },
  { editMode: false, columns: [{ id: 'duration', header: 'Duration' }] },
  { editMode: false, displayOptions: true },
  { editMode: true, columns: [{ id: 'days', header: 'Days', field: 'duration' as const }] },
])('sorts by displayed duration with %o', (props) => {
  const tasks = [threeDays, task('fri', at(9), at(12, 16), 2)];
  render(<Gantt project={{ ...project, tasks }} {...props} />);
  const api = captured.api;
  if (!api) throw new Error('Missing SVAR api');
  const key = props.columns?.[0]?.id ?? 'duration';
  act(() => void api.exec('sort-tasks', { key, order: 'asc' }));
  expect(api.getState()._tasks.map((row) => row.id)).toEqual(['fri', 'three']);
});

const oneDay = task('one', at(5), at(5, 16), 1);
test.each([
  ['text', 'Renamed', threeDays, { text: 'Renamed' }],
  ['progress', 45, threeDays, { progress: 45 }],
  ['start', at(6), threeDays, { start: at(6), end: at(8, 16), scheduleMode: 'manual' }],
  ['start', at(6), oneDay, { start: at(6), end: at(6, 16), scheduleMode: 'manual' }],
  ['end', at(7, 15), threeDays, { end: at(7, 15), scheduleMode: 'manual' }],
  ['end', at(7), threeDays, { end: at(7), scheduleMode: 'manual' }],
  ['duration', 4, threeDays, { end: at(9), scheduleMode: 'manual' }],
] as const)('Editor change to %s forwards only the intended fields (#%#)', (key, value, original, patch) => {
  const onTaskEdit = vi.fn();
  const tasks: Task[] = [{ ...original, scheduleMode: 'auto' }];
  render(<Gantt project={{ ...project, tasks }} editMode editor onTaskEdit={onTaskEdit} />);
  const api = captured.api;
  if (!api) throw new Error('Missing SVAR api');
  // Editor.jsx normalizes the entire row, strips links/data and sends no field key.
  const row = api.getTask(original.id);
  expect(row.end).toEqual(original.end);
  const values = { ...row, [key]: value };
  prepareEditTask(values, api.getState(), key);
  values.unscheduled = false;
  delete values.links;
  delete values.data;
  act(() => void api.exec('update-task', { id: original.id, task: values }));
  expect(onTaskEdit.mock.calls).toEqual([[original.id, patch]]);
});

// Editor edits to fields the bridge doesn't map: the rebuilt end must not
// leak out as a shortened finish, and SVAR's store must not drift (vetoed).
test.each([
  ['details', 'Pour slab after inspection'],
  ['notes', 'custom host key'],
  ['type', 'milestone'],
] as const)('Editor change to unmapped %s neither shortens the task nor reaches SVAR', (key, value) => {
  const onTaskEdit = vi.fn();
  const tasks: Task[] = [{ ...threeDays, scheduleMode: 'auto' }];
  render(<Gantt project={{ ...project, tasks }} editMode editor onTaskEdit={onTaskEdit} />);
  const api = captured.api;
  if (!api) throw new Error('Missing SVAR api');
  const row = api.getTask(threeDays.id);
  const values = { ...row, [key]: value } as typeof row;
  prepareEditTask(values, api.getState(), key);
  values.unscheduled = false;
  delete values.links;
  delete values.data;
  act(() => void api.exec('update-task', { id: threeDays.id, task: values }));
  expect(onTaskEdit).not.toHaveBeenCalled();
  const after = api.getTask(threeDays.id);
  expect.soft(after.type).toBe('task');
  expect(after.end).toEqual(threeDays.end);
});

test('a host update-task with start and end (no duration) forwards both as given', () => {
  const onTaskEdit = vi.fn();
  render(<Gantt project={{ ...project, tasks: [threeDays] }} editMode onTaskEdit={onTaskEdit} />);
  act(
    () =>
      void captured.api?.exec('update-task', {
        id: threeDays.id,
        task: { start: at(6), end: at(8) },
      }),
  );
  expect(onTaskEdit).toHaveBeenCalledWith(
    threeDays.id,
    expect.objectContaining({ start: at(6), end: at(8) }),
  );
});

test.each([
  ['mon', 1, at(5, 16)],
  ['fri', 4, at(12, 16)],
] as const)('%s spans its calendar cells through its scheduled finish', (id, cells, end) => {
  render(<Gantt project={project} editMode zoom={zoom} />);
  const state = captured.api?.getState();
  if (!state?._scales) throw new Error('Missing SVAR scales');
  const row = state._tasks.find((r) => r.id === id);
  expect.soft(row?.end).toEqual(end);
  expect.soft(row?.$w).toBe(cells * state._scales.lengthUnitWidth);
});

// With no layout happy-dom only shows the first column.
for (const editMode of [true, false]) {
  test.each([
    ['end', '2026-01-05', '2026-01-12'],
    ['duration', '1d', '2d'],
  ] as const)(`%s displays engine dates and working days (editMode=${editMode})`, (field, mon, fri) => {
    const { container } = render(
      <Gantt
        project={project}
        editMode={editMode}
        columns={[{ id: field, field, header: field }]}
      />,
    );
    expect.soft(cell(container, 'mon', field)).toBe(mon);
    expect(cell(container, 'fri', field)).toBe(fri);
  });
}

test('moving one day preserves both working hours in the edit patch', () => {
  const onTaskEdit = vi.fn();
  render(<Gantt project={project} editMode onTaskEdit={onTaskEdit} zoom={zoom} />);
  const row = captured.api?.getState()._tasks.find((r) => r.id === 'mon');
  if (!row) throw new Error('Missing bar');
  act(
    () =>
      void captured.api?.exec('update-task', {
        id: row.id,
        diff: 1,
        task: { start: row.start, end: row.end },
      }),
  );
  expect(onTaskEdit).toHaveBeenCalledWith(
    'mon',
    expect.objectContaining({ start: at(6), end: at(6, 16) }),
  );
});

test('a project update keeps a weekend-spanning finish down to the minute', () => {
  const { rerender } = render(<Gantt project={project} editMode zoom={zoom} />);
  const end = new Date(2026, 0, 12, 15, 45);
  const updated = { ...project, tasks: [task('fri', at(9), end, 2)] };
  rerender(<Gantt project={updated} editMode zoom={zoom} />);
  expect(captured.api?.getState()._tasks.find((r) => r.id === 'fri')?.end).toEqual(end);
});

test('resizing the end shifts only the finish and preserves its time', () => {
  const onTaskEdit = vi.fn();
  render(<Gantt project={project} editMode onTaskEdit={onTaskEdit} zoom={zoom} />);
  act(
    () => void captured.api?.exec('update-task', { id: 'mon', diff: 1, task: { end: at(5, 16) } }),
  );
  expect(onTaskEdit).toHaveBeenCalledWith(
    'mon',
    expect.objectContaining({ start: at(5), end: at(6, 16) }),
  );
});

test('a custom column still receives the working duration', () => {
  const { container } = render(
    <Gantt
      project={project}
      columns={[
        {
          id: 'custom',
          header: 'Days',
          render: ({ task }) => <span>{task.duration}</span>,
        },
      ]}
    />,
  );
  expect(cell(container, 'mon', 'custom')).toBe('1');
  expect(cell(container, 'fri', 'custom')).toBe('2');
});

test('a summary spans its children through the scheduled finish', () => {
  const summary: Task = {
    ...task('summary', at(5), at(5), 0),
    type: 'summary',
    scheduleMode: 'auto',
  };
  const tasks = [summary, ...project.tasks.map((t) => ({ ...t, parent: summary.id }))];
  render(<Gantt project={{ ...project, tasks }} editMode zoom={zoom} />);
  const state = captured.api?.getState();
  if (!state?._scales) throw new Error('Missing SVAR scales');
  const row = state._tasks.find((r) => r.id === summary.id);
  expect(row?.end).toEqual(at(12, 16));
  expect(row?.$w).toBe(8 * state._scales.lengthUnitWidth);
});
