// SVAR's grid focuses its table box on mousedown. Without preventScroll the
// browser scrolls the page when the box runs past the viewport, so the second
// click of a double-click lands on another row and opens that task's editor
// (CM, to-gantt 2026-11-09).
import type { Project, Task } from '@pyraxi/cpm-engine';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { Gantt } from './Gantt.js';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const MON = new Date(2026, 0, 5, 8);
const t = (id: string): Task => ({
  id,
  text: id,
  type: 'task',
  scheduleMode: 'auto',
  duration: 480,
  start: MON,
  end: MON,
  progress: 0,
});
const project: Project = {
  start: MON,
  defaultCalendarId: 'std',
  tasks: [t('a'), t('b')],
  links: [],
  resources: [],
  calendars: [
    {
      id: 'std',
      name: 'Std',
      workWeek: [[], ...Array(5).fill([{ startMinutes: 480, endMinutes: 1020 }]), []],
      exceptions: [],
    },
  ],
  baselines: [],
  assignments: [],
};

test('a mousedown in the grid focuses its table box without scrolling the page', () => {
  const { container } = render(<Gantt project={project} editMode />);
  const focus = vi.spyOn(HTMLElement.prototype, 'focus');
  const body = container.querySelector('.wx-table-box .wx-body');
  expect(body).not.toBeNull();
  body?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  const boxCalls = focus.mock.contexts
    .map((el, i) => [el, focus.mock.calls[i]?.[0]] as const)
    .filter(([el]) => (el as Element).classList?.contains('wx-table-box'));
  expect(boxCalls.length).toBeGreaterThan(0);
  for (const [, options] of boxCalls) expect(options).toMatchObject({ preventScroll: true });
});

function nameCell(root: HTMLElement, id: string) {
  const cell = root.querySelector<HTMLElement>(
    `.wx-cell[data-row-id=":${id}"][data-col-id=":text"]`,
  );
  if (!cell) throw new Error('Missing name cell');
  return cell;
}

function clickAt(cell: HTMLElement, clientY: number) {
  const point = { button: 0, clientX: 65, clientY };
  fireEvent.mouseDown(cell, point);
  fireEvent.mouseUp(cell, point);
  fireEvent.click(cell, point);
  return point;
}

test('a double-click opens the first row when selection shifts the grid under the pointer', () => {
  const onTaskEditRequest = vi.fn();
  const { container } = render(
    <Gantt project={project} editMode onTaskEditRequest={onTaskEditRequest} />,
  );
  clickAt(nameCell(container, 'a'), 50);
  const point = clickAt(nameCell(container, 'b'), 50);
  expect(onTaskEditRequest).not.toHaveBeenCalled();
  fireEvent.doubleClick(nameCell(container, 'b'), point);
  expect(onTaskEditRequest.mock.calls).toEqual([['a']]);
});

test('a double-click at a different position opens the new row', () => {
  const onTaskEditRequest = vi.fn();
  const { container } = render(
    <Gantt project={project} editMode onTaskEditRequest={onTaskEditRequest} />,
  );
  clickAt(nameCell(container, 'a'), 50);
  clickAt(nameCell(container, 'b'), 90);
  const point = clickAt(nameCell(container, 'b'), 90);
  fireEvent.doubleClick(nameCell(container, 'b'), point);
  expect(onTaskEditRequest.mock.calls).toEqual([['b']]);
});

test('cell focus after mousedown also prevents page scrolling', () => {
  const { container } = render(<Gantt project={project} editMode />);
  const cell = nameCell(container, 'a');
  const focus = vi.spyOn(HTMLElement.prototype, 'focus');
  fireEvent.mouseDown(cell);
  cell.focus();
  expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
});

test('a press older than 600 ms cannot redirect a later edit', () => {
  const onTaskEditRequest = vi.fn();
  const { container } = render(
    <Gantt project={project} editMode onTaskEditRequest={onTaskEditRequest} />,
  );
  const first = new MouseEvent('mousedown', { bubbles: true, clientX: 65, clientY: 50 });
  Object.defineProperty(first, 'timeStamp', { value: first.timeStamp - 601 });
  fireEvent(nameCell(container, 'a'), first);
  const point = clickAt(nameCell(container, 'b'), 50);
  fireEvent.doubleClick(nameCell(container, 'b'), point);
  expect(onTaskEditRequest.mock.calls).toEqual([['b']]);
});

test('a grid press cannot redirect a chart bar double-click', () => {
  const onTaskEditRequest = vi.fn();
  const { container } = render(
    <Gantt project={project} editMode onTaskEditRequest={onTaskEditRequest} />,
  );
  const point = clickAt(nameCell(container, 'a'), 50);
  const bar = container.querySelector('.wx-bar[data-id=":b"]');
  if (!bar) throw new Error('Missing bar');
  fireEvent.doubleClick(bar, point);
  expect(onTaskEditRequest.mock.calls).toEqual([['b']]);
});
