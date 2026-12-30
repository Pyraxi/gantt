// Markers × SVAR's real store: SVAR's free store forces its own `markers` off, so
// the `markers` prop never drew; MarkersLayer draws them. Separate file: vi.mock is hoisted.
import type { Calendar, Project, Task } from '@pyraxi/cpm-engine';
import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Gantt } from './Gantt.js';

type Row = { id: string | number; $x: number };
type Api = { getState(): { _tasks: Row[]; _markers?: unknown[]; _scales?: { end: Date } } };
const captured: { api?: Api } = {};

vi.mock('@svar-ui/react-gantt', async (orig) => {
  const mod = (await orig()) as Record<string, unknown> & { Gantt: unknown };
  const Wrapped = (props: { init?: (api: Api) => void }) =>
    createElement(mod.Gantt as never, {
      ...props,
      init: (api: Api) => {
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

const STD = { startMinutes: 480, endMinutes: 1020 };
const cal: Calendar = {
  id: 'std',
  name: 'Standard',
  workWeek: [[], [STD], [STD], [STD], [STD], [STD], []],
  exceptions: [],
};
const at = (m: number, day: number, h = 8) => new Date(2026, m, day, h);
const t = (id: string, start: Date, days: number): Task => ({
  id,
  text: id,
  type: 'task',
  scheduleMode: 'manual',
  duration: days * 540,
  start,
  end: start,
  progress: 0,
});
const project: Project = {
  start: at(0, 5),
  defaultCalendarId: 'std',
  tasks: [t('a', at(0, 5), 2), t('b', at(0, 12), 3)],
  links: [],
  resources: [],
  calendars: [cal],
  baselines: [],
  assignments: [],
};

describe('<Gantt markers>', () => {
  test('draws each marker in the chart area, at its date’s cell — where a bar starting then is', () => {
    const { container } = render(
      <Gantt
        project={project}
        markers={[
          { start: at(0, 12, 0), text: 'Inspection', variant: 'milestone' },
          { start: at(0, 5, 0), text: 'Today', variant: 'today' },
          { start: at(5, 1), text: 'Off the chart' },
        ]}
      />,
    );
    // SVAR's free store draws none itself.
    expect(captured.api?.getState()._markers ?? []).toHaveLength(0);
    const drawn = [
      ...container.querySelectorAll('.wx-area .construction-gantt-marker'),
    ] as HTMLElement[];
    expect(drawn.map((m) => m.textContent)).toEqual(['Inspection', 'Today']);
    expect(drawn[0]?.classList.contains('construction-gantt-marker-milestone')).toBe(true);
    expect(drawn[1]?.classList.contains('construction-gantt-marker-today')).toBe(true);
    const barX = (id: string) => captured.api?.getState()._tasks.find((r) => r.id === id)?.$x;
    expect(drawn[0]?.style.left).toBe(`${barX('b')}px`);
    expect(drawn[1]?.style.left).toBe(`${barX('a')}px`);
  });

  test('leadOutDays widens the window, so the default Today line shows past the last bar', () => {
    // A finished programme: its last bar ends about three weeks before today.
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30, 8);
    const past: Project = { ...project, start, tasks: [t('a', start, 5)] };
    const todayLines = (c: HTMLElement) =>
      c.querySelectorAll('.wx-area .construction-gantt-marker-today').length;

    const before = render(<Gantt project={past} />);
    expect(todayLines(before.container)).toBe(0);
    cleanup();

    const after = render(<Gantt project={past} leadOutDays={31} />);
    expect(todayLines(after.container)).toBe(1);
  });

  test('leadOutDays widens SVAR’s timeline; 0 leaves it as it was', () => {
    const scaleEnd = () => captured.api?.getState()._scales?.end.getTime() ?? Number.NaN;
    render(<Gantt project={project} zoom={{ levels: ['day'], default: 'day' }} />);
    const plain = scaleEnd();
    cleanup();
    render(<Gantt project={project} leadOutDays={0} zoom={{ levels: ['day'], default: 'day' }} />);
    expect(scaleEnd()).toBe(plain);
    cleanup();
    render(<Gantt project={project} leadOutDays={31} zoom={{ levels: ['day'], default: 'day' }} />);
    // About a month of room past the last bar (b ends 14 Jan 17:00); SVAR
    // snaps the scale end to its day boundary.
    expect(scaleEnd()).toBeGreaterThanOrEqual(at(0, 14, 17).getTime() + 30 * 86_400_000);
  });

  test('leadOutDays counts from the last bar when bars overrun a project.end anchor', () => {
    const scaleEnd = () => captured.api?.getState()._scales?.end.getTime() ?? Number.NaN;
    // project.end before the last bar: SVAR auto-scale stretches to the bar anyway.
    const anchored: Project = { ...project, end: at(0, 7, 17) };
    render(<Gantt project={anchored} zoom={{ levels: ['day'], default: 'day' }} />);
    const plain = scaleEnd();
    cleanup();
    render(
      <Gantt project={anchored} leadOutDays={31} zoom={{ levels: ['day'], default: 'day' }} />,
    );
    expect(plain).toBeLessThan(at(0, 14, 17).getTime() + 7 * 86_400_000);
    expect(scaleEnd()).toBeGreaterThanOrEqual(at(0, 14, 17).getTime() + 30 * 86_400_000);
  });

  test('an empty markers list draws nothing', () => {
    const { container } = render(<Gantt project={project} markers={[]} />);
    expect(container.querySelector('.construction-gantt-marker')).toBeNull();
  });
});
