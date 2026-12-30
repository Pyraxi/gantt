// "Update from file" dialog: the review table over a real planScheduleUpdate plan.
// Spec: docs/superpowers/specs/2026-12-10-schedule-update-design.md
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type Calendar,
  type Link,
  type Project,
  planScheduleUpdate,
  STATUS_DATE_KEY,
  type Task,
} from '@pyraxi/cpm-engine';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ScheduleUpdateDialog, ScheduleUpdateReview } from './schedule-update-dialog.js';

afterEach(cleanup);

const DAY = 480;
const std: Calendar = {
  id: 'std',
  name: 'Std',
  workWeek: [[], ...Array(5).fill([{ startMinutes: 480, endMinutes: 960 }]), []],
  exceptions: [],
};
const d = (day: number, h = 8) => new Date(2026, 0, day, h);
const t = (id: string, days: number, extra: Partial<Task> = {}): Task => ({
  id,
  text: id,
  type: 'task',
  scheduleMode: 'auto',
  duration: days * DAY,
  start: d(5),
  end: d(5 + days),
  progress: 0,
  ...extra,
});
const link = (s: string, tg: string, type: Link['type'] = 'FS', lagDays = 0): Link => ({
  id: `${s}-${tg}`,
  source: s,
  target: tg,
  type,
  lag: lagDays * DAY,
});
const project = (tasks: Task[], links: Link[] = [], extra: Partial<Project> = {}): Project => ({
  start: d(5),
  defaultCalendarId: 'std',
  tasks,
  links,
  resources: [],
  calendars: [std],
  baselines: [],
  assignments: [],
  ...extra,
});

// b: 3d → 5d and re-parented under p1; c: removed; e: new; a → b: FS → FS+2d;
// b → x: added; a → x: removed; x: same task under a new id, paired by name.
const current = project(
  [
    t('p1', 0, { text: 'Phase 1', type: 'summary' }),
    t('a', 2, { parent: 'p1' }),
    t('b', 3),
    t('c', 1),
    t('x', 1, { text: 'Handover' }),
  ],
  [link('a', 'b'), link('b', 'c'), link('a', 'x')],
  { statusDate: d(9) },
);
const incoming = project(
  [
    t('p1', 0, { text: 'Phase 1', type: 'summary' }),
    t('a', 2, { parent: 'p1', progress: 50, actualStart: d(5) }),
    t('b', 5, { parent: 'p1' }),
    t('e', 2, { text: 'Scaffold' }),
    t('99', 1, { text: 'Handover', progress: 100 }),
  ],
  [link('a', 'b', 'FS', 2), link('b', '99')],
  { statusDate: d(16) },
);
const plan = () => planScheduleUpdate(current, incoming);
const empty = () => planScheduleUpdate(current, structuredClone(current));

function renderDialog(p = plan()) {
  const onApply = vi.fn();
  const onCancel = vi.fn();
  const view = render(
    <ScheduleUpdateDialog open plan={p} onApply={onApply} onCancel={onCancel} fileName="v2.xml" />,
  );
  return { onApply, onCancel, view, plan: p };
}
const group = (key: string) => {
  // Link keys hold quotes: match the attribute value, not a selector.
  const el = [...document.querySelectorAll<HTMLElement>('[data-key]')].find(
    (e) => e.dataset.key === key,
  );
  if (!el) throw new Error(`no row ${key}`);
  return el as HTMLElement;
};
const applyButton = () => screen.getByRole('button', { name: /^Apply \d+ change/ });
const lk = (s: string, tg: string) => `link:${JSON.stringify([s, tg])}`;
const cellOf = (key: string, line: string, field: string) =>
  group(key).querySelector(`[data-line="${line}"] [data-field="${field}"]`) as HTMLElement;
const box = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement;
function review(
  p: ReturnType<typeof plan>,
  extra: Partial<Parameters<typeof ScheduleUpdateReview>[0]> = {},
) {
  return render(
    <ScheduleUpdateReview
      plan={p}
      accepted={new Set(p.keys)}
      onAcceptedChange={() => {}}
      {...extra}
    />,
  );
}

describe('ScheduleUpdateDialog', () => {
  test('the plan has the rows this suite expects', () => {
    const p = plan();
    expect(p.keys).toEqual([
      'task:a',
      'task:b',
      'task:e',
      'task:99',
      'task-removed:c',
      lk('a', 'b'),
      lk('b', 'x'),
      lk('a', 'x'),
      STATUS_DATE_KEY,
    ]);
  });

  test('every row is ticked by default; Apply counts them all', () => {
    const { plan: p } = renderDialog();
    const boxes = screen.getAllByRole('checkbox') as HTMLInputElement[];
    expect(boxes).toHaveLength(p.keys.length);
    expect(boxes.every((b) => b.checked)).toBe(true);
    expect(applyButton().textContent).toBe(`Apply ${p.keys.length} changes`);
    expect(screen.getByText(`${p.keys.length} of ${p.keys.length} accepted`)).toBeTruthy();
  });

  test('the dialog is labelled by its title and shows the file name', () => {
    renderDialog();
    const dialog = screen.getByRole('dialog', { name: 'Update from file' });
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(within(dialog).getByText('v2.xml')).toBeTruthy();
  });

  test('unticking a row dims it and leaves its key out of onApply', () => {
    const { onApply, plan: p } = renderDialog();
    const box = screen.getByRole('checkbox', { name: 'Accept change to b' });
    fireEvent.click(box);
    expect((box as HTMLInputElement).checked).toBe(false);
    expect(group('task:b').classList.contains('cg-update-rejected')).toBe(true);
    fireEvent.click(applyButton());
    expect(onApply).toHaveBeenCalledTimes(1);
    const got = onApply.mock.calls[0]![0] as Set<string>;
    expect(got.has('task:b')).toBe(false);
    expect([...got].sort()).toEqual(p.keys.filter((k) => k !== 'task:b').sort());
  });

  test('Reject all disables Apply; Accept all ticks everything again', () => {
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Reject all' }));
    expect(applyButton().textContent).toBe('Apply 0 changes');
    expect((applyButton() as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getAllByRole('checkbox') as HTMLInputElement[]).some((b) => b.checked)).toBe(
      false,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Accept all' }));
    expect((applyButton() as HTMLButtonElement).disabled).toBe(false);
  });

  test('a changed row is a current line and an incoming line; the changed cells are highlighted', () => {
    renderDialog();
    const rows = group('task:b').querySelectorAll('tr');
    expect(rows).toHaveLength(2);
    const [cur, inc] = [rows[0]!, rows[1]!];
    expect(cur.dataset.line).toBe('current');
    expect(inc.dataset.line).toBe('incoming');
    const cell = (row: HTMLElement, f: string) =>
      row.querySelector(`[data-field="${f}"]`) as HTMLElement;
    expect(cell(cur, 'duration').textContent).toBe('3d');
    expect(cell(inc, 'duration').textContent).toBe('5d');
    expect(cell(inc, 'duration').classList.contains('cg-update-changed')).toBe(true);
    expect(cell(cur, 'duration').classList.contains('cg-update-changed')).toBe(false);
    // The re-parent lands in "Other", by name.
    expect(cell(cur, 'other').textContent).toBe('Parent: Top level');
    expect(cell(inc, 'other').textContent).toBe('Parent: Phase 1');
    expect(cell(inc, 'other').classList.contains('cg-update-changed')).toBe(true);
    // Unchanged columns: value on the current line, blank and plain on the incoming one.
    expect(cell(cur, 'start').textContent).toBe('2026-01-05');
    expect(cell(inc, 'start').textContent).toBe('');
    expect(cell(inc, 'start').classList.contains('cg-update-changed')).toBe(false);
  });

  test('a progress update shows the percent and the actual start', () => {
    renderDialog();
    const inc = group('task:a').querySelector('[data-line="incoming"]') as HTMLElement;
    expect(inc.querySelector('[data-field="progress"]')?.textContent).toBe('50%');
    expect(inc.querySelector('[data-field="other"]')?.textContent).toBe('Actual start: 2026-01-05');
  });

  test('a fallback match carries a visible matched-by hint; a key match does not', () => {
    renderDialog();
    // Handover: top level on both sides, so paired by name under the same parent.
    expect(
      within(group('task:99')).getByText('matched by name under the same parent'),
    ).toBeTruthy();
    expect(within(group('task:b')).queryByText(/matched by/)).toBeNull();
  });

  test('added rows show only the incoming line tagged New; removed rows are struck through', () => {
    renderDialog();
    const added = group('task:e');
    expect(added.querySelectorAll('tr')).toHaveLength(1);
    expect(within(added).getByText('New')).toBeTruthy();
    expect(within(added).getByText('Scaffold')).toBeTruthy();
    expect(added.querySelector('[data-field="duration"]')?.textContent).toBe('2d');

    const removed = group('task-removed:c');
    expect(removed.querySelectorAll('tr')).toHaveLength(1);
    expect(within(removed).getByText('Removed')).toBeTruthy();
    expect(removed.classList.contains('cg-update-kind-removed')).toBe(true);
    expect(box('Accept removal of c')).toBeTruthy();
    expect(box('Accept addition of Scaffold')).toBeTruthy();
  });

  test('links section: added, removed and changed (old → new)', () => {
    renderDialog();
    const table = screen.getByRole('table', { name: 'Links' });
    const changed = group(lk('a', 'b'));
    expect(table.contains(changed)).toBe(true);
    expect(changed.textContent).toContain('a → b');
    expect(changed.textContent).toContain('FS → FS+2 days');
    expect(within(changed).getByText('Changed')).toBeTruthy();
    expect(within(group(lk('b', 'x'))).getByText('Added')).toBeTruthy();
    expect(group(lk('b', 'x')).textContent).toContain('b → Handover');
    expect(within(group(lk('a', 'x'))).getByText('Removed')).toBeTruthy();
    expect(group(lk('a', 'x')).classList.contains('cg-update-kind-removed')).toBe(true);
    expect(box('Accept change to link a → b')).toBeTruthy();
    expect(box('Accept addition of link b → Handover')).toBeTruthy();
    expect(box('Accept removal of link a → Handover')).toBeTruthy();
  });

  test('status-date row', () => {
    renderDialog();
    const table = screen.getByRole('table', { name: 'Project' });
    expect(table.textContent).toContain('Status date');
    expect(table.textContent).toContain('2026-01-09 → 2026-01-16');
    expect(screen.getByRole('checkbox', { name: 'Accept change to status date' })).toBeTruthy();
  });

  test('an empty plan says there are no differences and Apply is disabled', () => {
    renderDialog(empty());
    expect(screen.getByText(/No differences/)).toBeTruthy();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect((applyButton() as HTMLButtonElement).disabled).toBe(true);
  });

  test('Cancel and the dialog cancel event (Escape) call onCancel', () => {
    const { onCancel, onApply } = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onApply).not.toHaveBeenCalled();
  });

  test('closed: the <dialog> stays mounted, closed and empty', () => {
    const { view, onApply, onCancel, plan: p } = renderDialog();
    view.rerender(
      <ScheduleUpdateDialog open={false} plan={p} onApply={onApply} onCancel={onCancel} />,
    );
    const dialog = document.querySelector('dialog');
    expect(dialog).not.toBeNull();
    expect(dialog?.hasAttribute('open')).toBe(false);
    expect(dialog?.querySelectorAll('input')).toHaveLength(0);
    expect(onCancel).not.toHaveBeenCalled();
  });

  test('without showModal: opens with the open attribute, Escape cancels', () => {
    const proto = HTMLDialogElement.prototype as { showModal?: () => void };
    const showModal = proto.showModal;
    proto.showModal = undefined;
    try {
      const { onCancel } = renderDialog();
      const dialog = screen.getByRole('dialog');
      expect(dialog.hasAttribute('open')).toBe(true);
      fireEvent.keyDown(screen.getByRole('button', { name: 'Cancel' }), { key: 'Escape' });
      expect(onCancel).toHaveBeenCalledTimes(1);
    } finally {
      proto.showModal = showModal;
    }
  });
});

describe('ScheduleUpdateReview', () => {
  test('controlled: a toggle reports the next set and leaves the prop alone', () => {
    const p = plan();
    const accepted = new Set(p.keys);
    const onAcceptedChange = vi.fn();
    render(
      <ScheduleUpdateReview plan={p} accepted={accepted} onAcceptedChange={onAcceptedChange} />,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Accept addition of Scaffold' }));
    const next = onAcceptedChange.mock.calls[0]![0] as Set<string>;
    expect(next.has('task:e')).toBe(false);
    expect(accepted.has('task:e')).toBe(true);
  });

  test('custom formatters get the side and the task', () => {
    const p = plan();
    const formatDuration = vi.fn(
      (m: number, side: string, task: Task, elapsed: boolean) =>
        `${side}:${task.id}:${m}${elapsed ? 'e' : ''}`,
    );
    render(
      <ScheduleUpdateReview
        plan={p}
        accepted={new Set(p.keys)}
        onAcceptedChange={() => {}}
        formatDate={(x) => `D${x.getDate()}`}
        formatDuration={formatDuration}
      />,
    );
    // A changed task's file value is in the current programme's minutes: both
    // lines name the current side and task.
    expect(cellOf('task:b', 'incoming', 'duration').textContent).toBe(`current:b:${5 * DAY}`);
    expect(cellOf('task:b', 'current', 'duration').textContent).toBe(`current:b:${3 * DAY}`);
    // An added task's own value is in the file's minutes.
    expect(cellOf('task:e', 'incoming', 'duration').textContent).toBe(`incoming:e:${2 * DAY}`);
    expect(cellOf('task:b', 'current', 'start').textContent).toBe('D5');
  });

  test('a changed task is formatted with the current calendar on both lines; an added one with the file’s', () => {
    const long: Calendar = {
      ...std,
      id: 'long',
      workWeek: [[], ...Array(5).fill([{ startMinutes: 420, endMinutes: 1020 }]), []],
    };
    const cur = project([t('a', 2), t('b', 1)]);
    const inc = project(
      [
        { ...t('a', 0), duration: 3 * 600 },
        t('b', 2, { durationElapsed: true, duration: 2 * 1440 }),
        { ...t('n', 0, { text: 'New' }), duration: 3 * 600 },
      ],
      [],
      { calendars: [long], defaultCalendarId: 'long' },
    );
    const p = planScheduleUpdate(cur, inc, { minutesPerDay: { current: 480, incoming: 600 } });
    review(p);
    expect(cellOf('task:a', 'current', 'duration').textContent).toBe('2d');
    // 3 file days (1800 minutes) = 1440 current minutes = 3 current days.
    expect(cellOf('task:a', 'incoming', 'duration').textContent).toBe('3d');
    // Elapsed: wall-clock, never converted.
    expect(cellOf('task:b', 'incoming', 'duration').textContent).toBe('2ed');
    // An added task, in its own (file) calendar: 1800 minutes on a 600-minute day.
    expect(cellOf('task:n', 'incoming', 'duration').textContent).toBe('3d');
  });

  test('durations and lags that differ never render alike', () => {
    const cur = project(
      [t('a', 0, { duration: 1000 }), t('b', 0, { duration: 15 })],
      [link('a', 'b')],
    );
    const inc = project(
      [t('a', 0, { duration: 1010 }), t('b', 0, { duration: 20 })],
      [{ ...link('a', 'b'), lag: 20 }],
    );
    const p = planScheduleUpdate(cur, inc);
    review(p);
    expect(cellOf('task:a', 'current', 'duration').textContent).toBe('1000m');
    expect(cellOf('task:a', 'incoming', 'duration').textContent).toBe('1010m');
    expect(cellOf('task:b', 'current', 'duration').textContent).toBe('15m');
    expect(cellOf('task:b', 'incoming', 'duration').textContent).toBe('20m');
    expect(group(lk('a', 'b')).textContent).toContain('FS → FS+20 mins');
  });

  test('a custom duration format that hides a difference gets hours and minutes added', () => {
    const cur = project([t('a', 0, { duration: 1000, remainingDuration: 1000 })]);
    const inc = project([t('a', 0, { duration: 1010, remainingDuration: 1010 })]);
    const p = planScheduleUpdate(cur, inc);
    review(p, { formatDuration: (m) => `${Math.round(m / DAY)}d` });
    expect(cellOf('task:a', 'current', 'duration').textContent).toBe('2d (16h 40m)');
    expect(cellOf('task:a', 'incoming', 'duration').textContent).toBe('2d (16h 50m)');
    expect(cellOf('task:a', 'incoming', 'other').textContent).toBe('Remaining: 2d (16h 50m)');
  });

  test('time-only date changes show the time: status date, actual start, deadline, constraint', () => {
    const cur = project(
      [
        t('a', 1, {
          actualStart: d(5, 8),
          deadline: d(8, 9),
          constraint: { type: 'SNET', date: d(6, 8) },
        }),
      ],
      [],
      { statusDate: d(9, 0) },
    );
    const inc = project(
      [
        t('a', 1, {
          actualStart: d(5, 13),
          deadline: d(8, 17),
          constraint: { type: 'SNET', date: d(6, 12) },
        }),
      ],
      [],
      { statusDate: d(9, 17) },
    );
    const p = planScheduleUpdate(cur, inc);
    review(p);
    expect(screen.getByRole('table', { name: 'Project' }).textContent).toContain(
      '2026-01-09 00:00 → 2026-01-09 17:00',
    );
    const items = (line: string) =>
      [...cellOf('task:a', line, 'other').querySelectorAll('.cg-update-other-item')].map(
        (e) => e.textContent,
      );
    expect(items('current')).toEqual([
      'Actual start: 2026-01-05 08:00',
      'Constraint: SNET 2026-01-06 08:00',
      'Deadline: 2026-01-08 09:00',
    ]);
    expect(items('incoming')).toEqual([
      'Actual start: 2026-01-05 13:00',
      'Constraint: SNET 2026-01-06 12:00',
      'Deadline: 2026-01-08 17:00',
    ]);
  });

  test('several links between one pair: a changed row shows its own "from"', () => {
    const cur = project(
      [t('a', 1), t('b', 1)],
      [
        { ...link('a', 'b', 'FS'), id: 'l1' },
        { ...link('a', 'b', 'SS'), id: 'l2' },
      ],
    );
    const inc = project(
      [t('a', 1), t('b', 1)],
      [
        { ...link('a', 'b', 'FS'), id: 'm1' },
        { ...link('a', 'b', 'SS', 2), id: 'm2' },
      ],
    );
    const p = planScheduleUpdate(cur, inc);
    expect(p.links).toHaveLength(1);
    review(p);
    const row = group(p.links[0]?.key ?? '');
    expect(row.querySelector('.cg-update-link-type')?.textContent).toBe('SS → SS+2 days');
  });

  test('repeated names get the parent in the checkbox label', () => {
    const tasks = (dur: number) => [
      t('l1', 0, { text: 'Level 1', type: 'summary' }),
      t('f1', dur, { text: 'Framing', parent: 'l1' }),
      t('l2', 0, { text: 'Level 2', type: 'summary' }),
      t('f2', dur, { text: 'Framing', parent: 'l2' }),
    ];
    const p = planScheduleUpdate(project(tasks(2)), project(tasks(3)));
    review(p);
    expect(box('Accept change to Framing (Level 1)')).toBeTruthy();
    expect(box('Accept change to Framing (Level 2)')).toBeTruthy();
  });

  test('a task paired by a globally unique name says "matched by name"', () => {
    const cur = project([
      t('p1', 0, { text: 'Phase 1', type: 'summary' }),
      t('x', 1, { text: 'Handover' }),
    ]);
    const inc = project([
      t('p1', 0, { text: 'Phase 1', type: 'summary' }),
      t('99', 1, { text: 'Handover', parent: 'p1' }),
    ]);
    const p = planScheduleUpdate(cur, inc);
    review(p);
    expect(within(group('task:99')).getByText('matched by name')).toBeTruthy();
  });

  test('a changed row highlights only its changed cells, not the whole row', () => {
    review(plan());
    for (const key of ['task:b', 'task:a', lk('a', 'b')]) {
      expect(group(key).classList.contains('cg-update-changed')).toBe(false);
    }
    expect(group('task:b').classList.contains('cg-update-kind-changed')).toBe(true);
    expect(group(lk('a', 'b')).classList.contains('cg-update-kind-changed')).toBe(true);
  });

  test('accessibility: row headers, a live counter', () => {
    review(plan());
    const heads = [...group('task:b').querySelectorAll('th[scope="row"]')].map(
      (e) => e.textContent,
    );
    expect(heads).toEqual(['Current', 'Incoming']);
    const p = plan();
    expect(
      screen.getByText(`${p.keys.length} of ${p.keys.length} accepted`).getAttribute('aria-live'),
    ).toBe('polite');
  });

  test('a tick re-renders only its own row', () => {
    const p = plan();
    const formatDuration = vi.fn((m: number) => `${m}`);
    function Host() {
      const [accepted, setAccepted] = useState<Set<string>>(() => new Set(p.keys));
      return (
        <ScheduleUpdateReview
          plan={p}
          accepted={accepted}
          onAcceptedChange={setAccepted}
          formatDuration={formatDuration}
        />
      );
    }
    render(<Host />);
    formatDuration.mockClear();
    // Scaffold is an added task: one duration on one line.
    fireEvent.click(box('Accept addition of Scaffold'));
    expect(box('Accept addition of Scaffold').checked).toBe(false);
    expect(formatDuration).toHaveBeenCalledTimes(1);
  });
});

describe('ScheduleUpdateDialog: selection across opens and plans', () => {
  const props = { onApply: () => {}, onCancel: () => {} };

  test('reopening with the same plan accepts everything again', () => {
    const p = plan();
    const view = render(<ScheduleUpdateDialog open plan={p} {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reject all' }));
    expect(applyButton().textContent).toBe('Apply 0 changes');
    view.rerender(<ScheduleUpdateDialog open={false} plan={p} {...props} />);
    view.rerender(<ScheduleUpdateDialog open plan={p} {...props} />);
    expect(applyButton().textContent).toBe(`Apply ${p.keys.length} changes`);
  });

  test('a new plan object while open keeps the rejections', () => {
    const p = plan();
    const view = render(<ScheduleUpdateDialog open plan={p} {...props} />);
    fireEvent.click(box('Accept change to b'));
    view.rerender(<ScheduleUpdateDialog open plan={plan()} {...props} />);
    expect(box('Accept change to b').checked).toBe(false);
    expect(applyButton().textContent).toBe(`Apply ${p.keys.length - 1} changes`);
  });

  test('a new plan while open drops the rejections of keys it no longer has', () => {
    const p = plan();
    const view = render(<ScheduleUpdateDialog open plan={p} {...props} />);
    fireEvent.click(box('Accept change to b'));
    fireEvent.click(box('Accept addition of Scaffold'));
    const withoutE = planScheduleUpdate(current, {
      ...incoming,
      tasks: incoming.tasks.filter((x) => x.id !== 'e'),
    });
    expect(withoutE.keys).not.toContain('task:e');
    view.rerender(<ScheduleUpdateDialog open plan={withoutE} {...props} />);
    expect(applyButton().textContent).toBe(`Apply ${withoutE.keys.length - 1} changes`);
    // Scaffold comes back accepted: its rejection went with its key.
    view.rerender(<ScheduleUpdateDialog open plan={plan()} {...props} />);
    expect(box('Accept addition of Scaffold').checked).toBe(true);
    expect(box('Accept change to b').checked).toBe(false);
  });
});

describe('ScheduleUpdateDialog: closing', () => {
  test('closing returns focus to the opener, closing the dialog while it is connected', () => {
    const proto = HTMLDialogElement.prototype;
    const original = proto.close;
    const connected: boolean[] = [];
    const spy = vi.spyOn(proto, 'close').mockImplementation(function (this: HTMLDialogElement) {
      connected.push(this.isConnected);
      original.call(this);
    });
    const trigger = document.createElement('button');
    document.body.append(trigger);
    try {
      trigger.focus();
      const { view, plan: p, onApply, onCancel } = renderDialog();
      screen.getByRole('button', { name: 'Cancel' }).focus();
      view.rerender(
        <ScheduleUpdateDialog open={false} plan={p} onApply={onApply} onCancel={onCancel} />,
      );
      expect(connected).toEqual([true]);
      expect(document.activeElement).toBe(trigger);
    } finally {
      spy.mockRestore();
      trigger.remove();
    }
  });

  test('a native close while open calls onCancel once per close; a close from the host does not', () => {
    // jsdom fires the close event inside close(), as a browser does after it.
    const { onCancel } = renderDialog();
    const dialog = screen.getByRole('dialog') as HTMLDialogElement;
    act(() => dialog.close());
    expect(onCancel).toHaveBeenCalledTimes(1);

    // Cancel, the host keeps it open, then a native close: that's a new close.
    cleanup();
    const second = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(second.onCancel).toHaveBeenCalledTimes(1);
    const d2 = screen.getByRole('dialog') as HTMLDialogElement;
    act(() => d2.close());
    expect(second.onCancel).toHaveBeenCalledTimes(2);

    cleanup();
    const third = renderDialog();
    third.view.rerender(
      <ScheduleUpdateDialog
        open={false}
        plan={third.plan}
        onApply={third.onApply}
        onCancel={third.onCancel}
      />,
    );
    const d3 = document.querySelector('dialog') as HTMLDialogElement;
    fireEvent(d3, new Event('close'));
    expect(third.onCancel).not.toHaveBeenCalled();
  });
});

describe('ScheduleUpdateDialog: a host that keeps it open on cancel (review 2)', () => {
  function KeepOpen({ onCancel }: { onCancel: () => void }) {
    // Asks "discard?" elsewhere and stays open: never sets open to false.
    return <ScheduleUpdateDialog open plan={plan()} onApply={() => {}} onCancel={onCancel} />;
  }
  // jsdom fires the close event inside close().
  const nativeClose = (dialog: HTMLDialogElement) => act(() => dialog.close());
  const tick = () => act(() => new Promise((r) => setTimeout(r, 0)));

  test('every later close is reported, not swallowed', async () => {
    const onCancel = vi.fn();
    render(<KeepOpen onCancel={onCancel} />);
    const dialog = screen.getByRole('dialog') as HTMLDialogElement;
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    // Escape honoured (preventDefault keeps it open): reported once.
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(dialog.open).toBe(true);
    await tick();
    // A native close later (e.g. a second Escape the browser closes outright).
    nativeClose(dialog);
    expect(onCancel).toHaveBeenCalledTimes(3);
  });

  test('a cancel event the browser closes anyway is one close, reported once', async () => {
    const onCancel = vi.fn();
    render(<KeepOpen onCancel={onCancel} />);
    const dialog = screen.getByRole('dialog') as HTMLDialogElement;
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    nativeClose(dialog);
    await tick();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('ScheduleUpdateReview: calendars (review 2)', () => {
  test('a task calendar resolves with ids compared as strings and base days inherited', () => {
    const half: Calendar = {
      ...std,
      id: 2,
      name: 'Half',
      workWeek: [[], ...Array(5).fill([{ startMinutes: 480, endMinutes: 720 }]), []],
    };
    const derived: Calendar = {
      id: 'derived',
      name: 'Derived',
      baseCalendarId: 2,
      workWeek: Array.from({ length: 7 }, () => []),
      inheritedDays: [1, 2, 3, 4, 5],
      exceptions: [],
    };
    const extra = { calendars: [std, half, derived] };
    const cur = project(
      [
        t('a', 0, { duration: DAY, calendarId: '2' }),
        t('b', 0, { duration: DAY, calendarId: 'derived' }),
      ],
      [],
      extra,
    );
    const inc = project(
      [
        t('a', 0, { duration: 2 * DAY, calendarId: '2' }),
        t('b', 0, { duration: 2 * DAY, calendarId: 'derived' }),
      ],
      [],
      extra,
    );
    review(planScheduleUpdate(cur, inc));
    // 480 and 960 minutes on a 240-minute day.
    for (const key of ['task:a', 'task:b']) {
      expect(cellOf(key, 'current', 'duration').textContent).toBe('2d');
      expect(cellOf(key, 'incoming', 'duration').textContent).toBe('4d');
    }
  });
});

describe('Gantt.css update block', () => {
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'Gantt.css'), 'utf8');
  const rule = (selector: string) => {
    const at = css.indexOf(`\n${selector} {`);
    if (at < 0) throw new Error(`no rule ${selector}`);
    return css.slice(at, css.indexOf('}', at));
  };

  test('the changed-cell highlight sets its text colour (readable on a dark theme)', () => {
    expect(rule('.cg-update-changed')).toContain('color: var(--cg-badge-warning-fg');
  });

  test('row kinds use their own classes, apart from the cell highlight', () => {
    expect(css).toContain('.cg-update-kind-removed td.cg-update-val');
    expect(css).not.toMatch(/\.cg-update-removed\b/);
  });
});
