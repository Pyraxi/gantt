import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Project, Task } from '@pyraxi/cpm-engine';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { Gantt } from './Gantt.js';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const start = new Date(2026, 0, 5, 8);
const task = (id: number): Task => ({
  id,
  text: String(id),
  type: 'task',
  scheduleMode: 'auto',
  duration: 480,
  start,
  end: new Date(2026, 0, 5, 16),
  progress: 0,
});
const project: Project = {
  start,
  defaultCalendarId: 'std',
  tasks: [task(1), task(2)],
  links: [],
  resources: [],
  baselines: [],
  assignments: [],
  calendars: [
    {
      id: 'std',
      name: 'Standard',
      workWeek: [[], ...Array(5).fill([{ startMinutes: 480, endMinutes: 960 }]), []],
      exceptions: [],
    },
  ],
};
const handle = '.construction-gantt-drag-handle';

test('edit mode without link creation leaves short bars free of handles', () => {
  const { container } = render(<Gantt project={project} editMode />);
  expect(container.querySelector('[data-task-id="1"]')).not.toBeNull();
  expect(container.querySelector(handle)).toBeNull();
});

test('the handle sits beyond the native 16px link marker and only accepts hits on hover', () => {
  // happy-dom does not lay out the bar or apply :hover.
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'Gantt.css'), 'utf8');
  const rule = (selector: string) => css.split(`${selector} {`)[1]?.split('}')[0] ?? '';
  const base = rule(handle);
  const width = Number.parseFloat(base.match(/width:\s*(\d+)px/)?.[1] ?? '');
  const right = Number.parseFloat(base.match(/right:\s*(-?\d+)px/)?.[1] ?? '');
  expect.soft(-right - width).toBeGreaterThanOrEqual(16);
  expect.soft(base).toContain('pointer-events: none');
  const hover = rule(`.wx-bar:hover ${handle}`);
  expect(hover).toContain('pointer-events: auto');
  expect(hover).toContain('opacity: 1');
});

test('task and milestone handles share the hover target', () => {
  const tasks: Task[] = [task(1), { ...task(2), type: 'milestone', duration: 0, end: start }];
  const { container } = render(
    <Gantt project={{ ...project, tasks }} editMode onLinkCreate={vi.fn()} />,
  );
  expect(container.querySelector(`.wx-bar.wx-task ${handle}`)).not.toBeNull();
  expect(container.querySelector(`.wx-bar.wx-milestone ${handle}`)).not.toBeNull();
});

test('a handle drag creates one finish-to-start link without starting a bar drag', () => {
  const onLinkCreate = vi.fn();
  const onMouseDown = vi.fn();
  const { container } = render(
    // biome-ignore lint/a11y/noStaticElementInteractions: observe bubbling from the drag handle
    <div onMouseDown={onMouseDown}>
      <Gantt project={project} editMode onLinkCreate={onLinkCreate} />
    </div>,
  );
  const source = container.querySelector(`[data-task-id="1"] ${handle}`);
  const target = container.querySelector('[data-task-id="2"]');
  if (!source || !target) throw new Error('Missing drag endpoints');
  vi.spyOn(document, 'elementFromPoint').mockReturnValue(target);
  fireEvent.mouseDown(source, { button: 0, clientX: 60, clientY: 20 });
  fireEvent.mouseMove(window, { clientX: 100, clientY: 60 });
  fireEvent.mouseUp(window, { clientX: 100, clientY: 60 });
  expect.soft(onLinkCreate.mock.calls).toEqual([[1, 2, 'FS']]);
  expect(onMouseDown).not.toHaveBeenCalled();
});
