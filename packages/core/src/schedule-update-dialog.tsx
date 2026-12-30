// "Update from file" review: the rows of a `planScheduleUpdate` plan as a
// comparison table (current line vs incoming line, changed cells highlighted),
// one tickbox per row, every row accepted by default. `ScheduleUpdateReview` is
// the controlled table; `ScheduleUpdateDialog` wraps it in a native <dialog>.
// Spec: docs/superpowers/specs/2026-12-10-schedule-update-design.md
//
// Units: every minute value in a plan (`changes.duration.to`,
// `changes.remainingDuration.to`, `changes.lag.to`, a link row's `lag`) is in
// the CURRENT programme's minutes, so both sides of a changed value are
// formatted with the current side's calendar. Only an added task's own fields,
// read from `plan.source.incoming`, use the file's calendar.

import {
  type Change,
  type Constraint,
  formatDuration as formatDurationIn,
  formatElapsedDuration,
  type Link,
  type LinkUpdateRow,
  type Project,
  resolveCalendar,
  type ScheduleUpdatePlan,
  STATUS_DATE_KEY,
  type Task,
  type TaskId,
  type TaskUpdateChanges,
  type TaskUpdateRow,
  type UpdateMatch,
  type UpdateTaskRef,
  workingMinutesPerDay,
} from '@pyraxi/cpm-engine';
import {
  memo,
  type ReactNode,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { durationUnitsFor } from './editing/useEditState.js';
import { formatLag } from './predecessors.js';
import { formatShortDate } from './svar-adapter.js';
import './Gantt.css';

/** Which programme a value comes from. */
export type ScheduleUpdateSide = 'current' | 'incoming';

/** Display formatting shared by the review table and the dialog. */
export interface ScheduleUpdateFormatProps {
  /**
   * BCP 47 locale for the default date and percent formats (`'en-NZ'`). Named
   * apart from `<Gantt locale>`, which carries SVAR's UI strings.
   * Default: ISO dates (`2026-01-05`) and plain numbers.
   */
  formatLocale?: string;
  /** Format a date. Default: `YYYY-MM-DD`, or the `formatLocale`'s short date. */
  formatDate?: (date: Date) => string;
  /**
   * Format a duration or remaining duration. `side` and `task` say whose
   * calendar the minutes are in:
   * - `'current'` and the current task for a removed task, and for BOTH lines
   *   of a changed task (the plan holds the file's values in the current
   *   programme's minutes);
   * - `'incoming'` and the file's task for an added task.
   *
   * `elapsed`: the minutes are wall-clock (the line's task is elapsed).
   * Default: the grid's format, in the largest exact unit of that calendar's
   * working day (`3d`, `4h`, `1010m`; `3ed` when elapsed).
   *
   * When two different values format alike, the hours and minutes are added.
   */
  formatDuration?: (
    minutes: number,
    side: ScheduleUpdateSide,
    task: Task,
    elapsed: boolean,
  ) => string;
}

export interface ScheduleUpdateReviewProps extends ScheduleUpdateFormatProps {
  /** The plan. Keep it referentially stable (memoise it): rows re-render when it changes. */
  plan: ScheduleUpdatePlan;
  /** Accepted row keys (checked rows). */
  accepted: ReadonlySet<string>;
  onAcceptedChange: (next: Set<string>) => void;
}

export interface ScheduleUpdateDialogProps extends ScheduleUpdateFormatProps {
  open: boolean;
  /**
   * The plan. Keep it referentially stable while the dialog is open (memoise
   * it): a new plan object keeps the PM's rejections only for keys it still
   * has, and re-renders every row.
   */
  plan: ScheduleUpdatePlan;
  /**
   * The accepted row keys. Call `applyScheduleUpdate(plan, accepted)`, persist
   * the change set, and show `result.conflicts` (accepted rows that couldn't
   * be applied in full) to the PM.
   */
  onApply: (accepted: Set<string>) => void;
  /**
   * Cancel button, Escape, the dialog's cancel event, or any other native close
   * while `open` is true. Called once per close; a host that keeps the dialog
   * open is called again on the next one.
   */
  onCancel: () => void;
  /** Default "Update from file". */
  title?: string;
  /** Shown under the title. */
  fileName?: string;
}

type MainField = 'text' | 'start' | 'end' | 'duration' | 'progress';
const MAIN_FIELDS: readonly MainField[] = ['text', 'start', 'end', 'duration', 'progress'];

type OtherField = Exclude<keyof TaskUpdateChanges, MainField>;

const OTHER_LABELS: Record<OtherField, string> = {
  parent: 'Parent',
  type: 'Type',
  scheduleMode: 'Mode',
  durationElapsed: 'Elapsed',
  physicalProgress: 'Physical %',
  actualStart: 'Actual start',
  actualFinish: 'Actual finish',
  remainingDuration: 'Remaining',
  constraint: 'Constraint',
  secondaryConstraint: 'Secondary constraint',
  deadline: 'Deadline',
  calendarId: 'Calendar',
};
const OTHER_FIELDS = Object.keys(OTHER_LABELS) as OtherField[];

const MATCH_HINT: Record<Exclude<UpdateMatch, 'key'>, string> = {
  'parent-name': 'matched by name under the same parent',
  name: 'matched by name',
};

const pad = (n: number) => String(n).padStart(2, '0');
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const nameOf = (text: string) => (text.trim() === '' ? '(unnamed)' : text);
const normName = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();
const EMPTY: ReadonlySet<string> = new Set();

/** `16h 40m`: enough to tell apart two durations that format alike. */
function hoursMinutes(minutes: number): string {
  const sign = minutes < 0 ? '-' : '';
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = Math.round((abs - h * 60) * 100) / 100;
  return h === 0 ? `${sign}${m}m` : `${sign}${h}h ${m}m`;
}

/** Whose calendar a duration is in, and whether it's wall-clock. */
interface DurationCtx {
  side: ScheduleUpdateSide;
  task: Task;
  elapsed: boolean;
}

const ctxOf = (side: ScheduleUpdateSide, task: Task, elapsedFrom: Task = task): DurationCtx => ({
  side,
  task,
  elapsed: elapsedFrom.durationElapsed === true,
});

/** The parts of a link its display needs. */
type LagParts = Pick<Link, 'type' | 'lag' | 'lagPercent' | 'lagElapsed'>;

interface Fmt {
  date: (d: Date | undefined) => string;
  /** Two dates for one cell pair: adds the time when only the time differs. */
  datePair: (from: Date | undefined, to: Date | undefined) => [string, string];
  duration: (minutes: number | undefined, ctx: DurationCtx) => string;
  /** Two durations: adds hours and minutes when different values format alike. */
  durationPair: (
    from: number | undefined,
    to: number | undefined,
    fromCtx: DurationCtx,
    toCtx: DurationCtx,
  ) => [string, string];
  percent: (p: number | undefined) => string;
  /** A link's type and lag; the lag is in the current programme's minutes. */
  link: (link: LagParts) => string;
  calendar: (id: Task['calendarId'], side: ScheduleUpdateSide) => string;
}

/** A task's calendar (ids compared as strings, base calendars flattened), else the default. */
const calendarOf = (project: Project, id: Task['calendarId']) =>
  (id === undefined ? undefined : resolveCalendar(project, id)) ??
  resolveCalendar(project, project.defaultCalendarId);

function useFormat(plan: ScheduleUpdatePlan, props: ScheduleUpdateFormatProps): Fmt {
  const { formatLocale: locale, formatDate, formatDuration } = props;
  return useMemo(() => {
    const sides = { current: plan.source.current, incoming: plan.source.incoming };
    const num = locale
      ? new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format
      : (n: number) => String(n);
    const dateFmt = locale
      ? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' })
      : undefined;
    const baseDate =
      formatDate ?? ((d: Date) => (dateFmt ? dateFmt.format(d) : formatShortDate(d)));
    const date = (d: Date | undefined) => (d ? baseDate(d) : '—');
    const time = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const duration = (minutes: number | undefined, ctx: DurationCtx) => {
      if (minutes === undefined) return '—';
      if (formatDuration) return formatDuration(minutes, ctx.side, ctx.task, ctx.elapsed);
      if (ctx.elapsed) return formatElapsedDuration(minutes);
      const cal = calendarOf(sides[ctx.side], ctx.task.calendarId);
      return formatDurationIn(minutes, durationUnitsFor(workingMinutesPerDay(cal)));
    };
    // Links have no calendar of their own: the current programme's default.
    const linkDay = workingMinutesPerDay(calendarOf(sides.current, undefined));
    return {
      date,
      datePair: (from, to) => {
        const a = date(from);
        const b = date(to);
        if (from && to && a === b && from.getTime() !== to.getTime()) {
          return [`${a} ${time(from)}`, `${b} ${time(to)}`];
        }
        return [a, b];
      },
      duration,
      durationPair: (from, to, fromCtx, toCtx) => {
        const a = duration(from, fromCtx);
        const b = duration(to, toCtx);
        if (a === b && from !== undefined && to !== undefined && from !== to) {
          return [`${a} (${hoursMinutes(from)})`, `${b} (${hoursMinutes(to)})`];
        }
        return [a, b];
      },
      percent: (p) => (p === undefined ? '—' : `${num(Math.round(p))}%`),
      link: (l) => `${l.type}${formatLag({ id: '', source: '', target: '', ...l }, linkDay)}`,
      calendar: (id, side) => {
        if (id === undefined) return 'Default';
        return resolveCalendar(sides[side], id)?.name ?? String(id);
      },
    };
  }, [plan, locale, formatDate, formatDuration]);
}

/** Two constraints for one cell pair, their dates through `datePair`. */
function constraintPair(
  from: Constraint | undefined,
  to: Constraint | undefined,
  fmt: Fmt,
  empty: string,
): [string, string] {
  const [a, b] = fmt.datePair(from?.date, to?.date);
  const text = (c: Constraint | undefined, d: string) =>
    !c ? empty : c.date ? `${c.type} ${d}` : c.type;
  return [text(from, a), text(to, b)];
}

/** One "Other" field's change as text: [current, incoming]. */
function otherPair(
  field: OtherField,
  change: Change<unknown>,
  fmt: Fmt,
  curCtx: DurationCtx,
  incCtx: DurationCtx,
): [string, string] {
  const { from, to } = change;
  const both = (f: (v: unknown) => string): [string, string] => [f(from), f(to)];
  switch (field) {
    case 'parent':
      return both((v) => (v ? nameOf((v as UpdateTaskRef).text) : 'Top level'));
    case 'actualStart':
    case 'actualFinish':
    case 'deadline':
      return fmt.datePair(from as Date | undefined, to as Date | undefined);
    case 'constraint':
    case 'secondaryConstraint':
      return constraintPair(
        from as Constraint | undefined,
        to as Constraint | undefined,
        fmt,
        field === 'constraint' ? 'ASAP' : '—',
      );
    case 'remainingDuration':
      return fmt.durationPair(from as number | undefined, to as number | undefined, curCtx, incCtx);
    case 'physicalProgress':
      return both((v) => fmt.percent(v as number | undefined));
    case 'durationElapsed':
      return both((v) => (v ? 'Yes' : 'No'));
    case 'calendarId':
      return [
        fmt.calendar(from as Task['calendarId'], 'current'),
        fmt.calendar(to as Task['calendarId'], 'incoming'),
      ];
    default:
      return both((v) => (v === undefined ? '—' : capitalise(String(v))));
  }
}

/** Per-plan lookups: tasks by id, and each row's checkbox label. */
interface RowData {
  current: Map<TaskId, Task>;
  incoming: Map<TaskId, Task>;
  labels: Map<string, string>;
}

const VERB = { added: 'addition of', removed: 'removal of', changed: 'change to' } as const;

function useRowData(plan: ScheduleUpdatePlan): RowData {
  return useMemo(() => {
    const current = new Map(plan.source.current.tasks.map((t) => [t.id, t]));
    const incoming = new Map(plan.source.incoming.tasks.map((t) => [t.id, t]));
    const labels = new Map<string, string>();

    // Tasks: add the parent's name when a name repeats among the rows.
    const names = new Map<string, number>();
    for (const r of plan.tasks) names.set(normName(r.text), (names.get(normName(r.text)) ?? 0) + 1);
    for (const r of plan.tasks) {
      let label = `Accept ${VERB[r.kind]} ${nameOf(r.text)}`;
      if ((names.get(normName(r.text)) ?? 0) > 1) {
        const side = r.kind === 'removed' ? current : incoming;
        const parentId = side.get(r.kind === 'removed' ? r.taskId : r.incomingId)?.parent;
        const parent = parentId === undefined ? undefined : side.get(parentId);
        label += ` (${parent ? nameOf(parent.text) : 'top level'})`;
      }
      labels.set(r.key, label);
    }

    // Links: add the type when one pair has several rows.
    const ends = (r: LinkUpdateRow) => `${nameOf(r.source.text)} → ${nameOf(r.target.text)}`;
    const pairs = new Map<string, number>();
    for (const r of plan.links) pairs.set(ends(r), (pairs.get(ends(r)) ?? 0) + 1);
    for (const r of plan.links) {
      const dup = (pairs.get(ends(r)) ?? 0) > 1 ? ` (${r.type})` : '';
      labels.set(r.key, `Accept ${VERB[r.kind]} link ${ends(r)}${dup}`);
    }
    labels.set(STATUS_DATE_KEY, 'Accept change to status date');
    return { current, incoming, labels };
  }, [plan]);
}

type Toggle = (key: string, on: boolean) => void;

function Check({
  rowKey,
  label,
  on,
  onToggle,
  rowSpan,
}: {
  rowKey: string;
  label: string;
  on: boolean;
  onToggle: Toggle;
  rowSpan?: number;
}) {
  return (
    <td className="cg-update-check" rowSpan={rowSpan}>
      <input
        type="checkbox"
        aria-label={label}
        checked={on}
        onChange={(e) => onToggle(rowKey, e.currentTarget.checked)}
      />
    </td>
  );
}

const Tag = ({ tone, children }: { tone: string; children: ReactNode }) => (
  <span className={`cg-update-tag cg-update-tag-${tone}`}>{children}</span>
);

/** One line's five main cells. `changed` marks the highlighted ones; `null` = blank cell. */
function MainCells({
  values,
  changed,
  summary,
  hint,
}: {
  values: Record<MainField, string | null>;
  changed?: ReadonlySet<MainField>;
  summary: boolean;
  hint?: ReactNode;
}) {
  return (
    <>
      {MAIN_FIELDS.map((field) => {
        const cls = [
          'cg-update-val',
          `cg-update-${field}`,
          changed?.has(field) ? 'cg-update-changed' : '',
          field === 'text' && summary ? 'cg-update-summary' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <td key={field} className={cls} data-field={field}>
            {values[field]}
            {field === 'text' ? hint : null}
          </td>
        );
      })}
    </>
  );
}

/** A task's own main values, on its own side. */
function ownValues(task: Task | undefined, ctx: DurationCtx | undefined, fmt: Fmt) {
  return {
    text: task ? nameOf(task.text) : '',
    start: fmt.date(task?.start),
    end: fmt.date(task?.end),
    duration: task && ctx ? fmt.duration(task.duration, ctx) : '',
    progress: fmt.percent(task?.progress),
  };
}

interface TaskRowProps {
  row: TaskUpdateRow;
  on: boolean;
  label: string;
  data: RowData;
  fmt: Fmt;
  onToggle: Toggle;
}

const TaskRowGroup = memo(function TaskRowGroup({
  row,
  on,
  label,
  data,
  fmt,
  onToggle,
}: TaskRowProps) {
  const groupCls = `cg-update-group cg-update-kind-${row.kind}${on ? '' : ' cg-update-rejected'}`;

  if (row.kind === 'added') {
    const inc = data.incoming.get(row.incomingId);
    const parent = inc?.parent === undefined ? undefined : data.incoming.get(inc.parent);
    return (
      <tbody className={groupCls} data-key={row.key}>
        <tr data-line="incoming">
          <Check rowKey={row.key} label={label} on={on} onToggle={onToggle} />
          <th scope="row" className="cg-update-line">
            <Tag tone="added">New</Tag>
          </th>
          <MainCells
            values={ownValues(inc, inc && ctxOf('incoming', inc), fmt)}
            summary={inc?.type === 'summary'}
          />
          <td className="cg-update-val cg-update-other" data-field="other">
            {parent ? `Under: ${nameOf(parent.text)}` : null}
          </td>
        </tr>
      </tbody>
    );
  }

  if (row.kind === 'removed') {
    const cur = data.current.get(row.taskId);
    return (
      <tbody className={groupCls} data-key={row.key}>
        <tr data-line="current">
          <Check rowKey={row.key} label={label} on={on} onToggle={onToggle} />
          <th scope="row" className="cg-update-line">
            <Tag tone="removed">Removed</Tag>
          </th>
          <MainCells
            values={ownValues(cur, cur && ctxOf('current', cur), fmt)}
            summary={cur?.type === 'summary'}
          />
          <td className="cg-update-val cg-update-other" data-field="other" />
        </tr>
      </tbody>
    );
  }

  const cur = data.current.get(row.taskId);
  const inc = data.incoming.get(row.incomingId);
  const c = row.changes;
  // Both lines in the current programme's minutes and calendar; each line's
  // own elapsed flag (an elapsed file task's minutes are wall-clock).
  const curCtx = cur && ctxOf('current', cur);
  const incCtx = cur && ctxOf('current', cur, inc ?? cur);
  const curVals: Record<MainField, string | null> = ownValues(cur, curCtx, fmt);
  const incVals: Record<MainField, string | null> = {
    text: null,
    start: null,
    end: null,
    duration: null,
    progress: null,
  };
  if (c.text) incVals.text = nameOf(c.text.to);
  for (const f of ['start', 'end'] as const) {
    const ch = c[f];
    if (ch) [curVals[f], incVals[f]] = fmt.datePair(ch.from, ch.to);
  }
  if (c.duration && curCtx && incCtx) {
    [curVals.duration, incVals.duration] = fmt.durationPair(
      c.duration.from,
      c.duration.to,
      curCtx,
      incCtx,
    );
  }
  if (c.progress) incVals.progress = fmt.percent(c.progress.to);
  const changed = new Set(MAIN_FIELDS.filter((f) => c[f] !== undefined));

  const others = OTHER_FIELDS.filter((f) => c[f] !== undefined).map((f) => {
    const pair =
      curCtx && incCtx
        ? otherPair(f, c[f] as Change<unknown>, fmt, curCtx, incCtx)
        : (['—', '—'] as [string, string]);
    return { f, pair };
  });
  const otherCell = (idx: 0 | 1) => (
    <td
      className={`cg-update-val cg-update-other${idx === 1 && others.length > 0 ? ' cg-update-changed' : ''}`}
      data-field="other"
    >
      {others.map(({ f, pair }) => (
        <span key={f} className="cg-update-other-item">
          {OTHER_LABELS[f]}: {pair[idx]}
        </span>
      ))}
    </td>
  );
  const hint =
    row.matchedBy === 'key' ? null : (
      <span className="cg-update-hint" title="Paired by name, not by id. Check it's the same task.">
        {MATCH_HINT[row.matchedBy]}
      </span>
    );
  return (
    <tbody className={groupCls} data-key={row.key}>
      <tr data-line="current">
        <Check rowKey={row.key} label={label} on={on} onToggle={onToggle} rowSpan={2} />
        <th scope="row" className="cg-update-line">
          Current
        </th>
        <MainCells values={curVals} summary={cur?.type === 'summary'} hint={hint} />
        {otherCell(0)}
      </tr>
      <tr data-line="incoming">
        <th scope="row" className="cg-update-line">
          Incoming
        </th>
        <MainCells values={incVals} changed={changed} summary={inc?.type === 'summary'} />
        {otherCell(1)}
      </tr>
    </tbody>
  );
});

interface LinkRowProps {
  row: LinkUpdateRow;
  on: boolean;
  label: string;
  fmt: Fmt;
  onToggle: Toggle;
}

/** One link row, from the row alone: its `type` / `lag` side, and `changes` for the other. */
const LinkRow = memo(function LinkRow({ row, on, label, fmt, onToggle }: LinkRowProps) {
  const ends = `${nameOf(row.source.text)} → ${nameOf(row.target.text)}`;
  const own: LagParts = {
    type: row.type,
    lag: row.lag,
    lagPercent: row.lagPercent,
    lagElapsed: row.lagElapsed,
  };
  let detail: ReactNode;
  if (row.kind === 'changed') {
    const ch = row.changes;
    const from: LagParts = {
      type: ch.type ? ch.type.from : row.type,
      lag: ch.lag ? ch.lag.from : row.lag,
      lagPercent: ch.lagPercent ? ch.lagPercent.from : row.lagPercent,
      lagElapsed: ch.lagElapsed ? ch.lagElapsed.from : row.lagElapsed,
    };
    detail = (
      <>
        {fmt.link(from)} → <span className="cg-update-changed">{fmt.link(own)}</span>
      </>
    );
  } else {
    detail = fmt.link(own);
  }
  const tag = row.kind === 'added' ? 'Added' : row.kind === 'removed' ? 'Removed' : 'Changed';
  return (
    <tr
      className={`cg-update-link cg-update-kind-${row.kind}${on ? '' : ' cg-update-rejected'}`}
      data-key={row.key}
    >
      <Check rowKey={row.key} label={label} on={on} onToggle={onToggle} />
      <th scope="row" className="cg-update-line">
        <Tag tone={row.kind}>{tag}</Tag>
      </th>
      <td className="cg-update-val">
        {ends} <span className="cg-update-link-type">{detail}</span>
      </td>
    </tr>
  );
});

/**
 * The comparison table of a schedule-update plan, controlled: the host holds
 * the accepted keys. A changed task shows its current line, then its incoming
 * line with the changed cells highlighted; an unticked row is dimmed.
 *
 * Theming: the `--wx-*` / `--cg-*` tokens are read from the table's DOM
 * ancestors. Rendered outside `<Gantt>`'s theme wrapper, the host defines them
 * at an ancestor (e.g. its app root) for a themed (or dark) table.
 */
export function ScheduleUpdateReview(props: ScheduleUpdateReviewProps) {
  const { plan, accepted, onAcceptedChange } = props;
  const fmt = useFormat(plan, props);
  const data = useRowData(plan);
  // A stable toggle, so a tick re-renders only its own row.
  const latest = useRef({ accepted, onAcceptedChange });
  latest.current = { accepted, onAcceptedChange };
  const onToggle = useCallback<Toggle>((key, on) => {
    const next = new Set(latest.current.accepted);
    if (on) next.add(key);
    else next.delete(key);
    latest.current.onAcceptedChange(next);
  }, []);

  if (plan.keys.length === 0) {
    return (
      <div className="cg-update-review">
        <p className="cg-update-empty">No differences: the file matches the current programme.</p>
      </div>
    );
  }

  const { added, changed, removed, links } = plan.summary;
  const count = plan.keys.filter((k) => accepted.has(k)).length;
  const sd = plan.statusDate;
  const sdText = sd ? fmt.datePair(sd.from, sd.to) : undefined;
  const label = (key: string) => data.labels.get(key) ?? `Accept ${key}`;
  return (
    <div className="cg-update-review">
      <div className="cg-update-header">
        <span className="cg-update-counts">
          <span>{changed} changed</span>
          <span>{added} added</span>
          <span>{removed} removed</span>
          <span>
            {links} {links === 1 ? 'link' : 'links'}
          </span>
          <span className="cg-update-accepted" aria-live="polite">
            {count} of {plan.keys.length} accepted
          </span>
        </span>
        <span className="cg-update-bulk">
          <button type="button" onClick={() => onAcceptedChange(new Set(plan.keys))}>
            Accept all
          </button>
          <button type="button" onClick={() => onAcceptedChange(new Set())}>
            Reject all
          </button>
        </span>
      </div>

      {sd && sdText ? (
        <table className="cg-update-table cg-update-project">
          <caption>Project</caption>
          <tbody>
            <tr className={accepted.has(STATUS_DATE_KEY) ? '' : 'cg-update-rejected'}>
              <Check
                rowKey={STATUS_DATE_KEY}
                label={label(STATUS_DATE_KEY)}
                on={accepted.has(STATUS_DATE_KEY)}
                onToggle={onToggle}
              />
              <th scope="row" className="cg-update-line">
                Status date
              </th>
              <td className="cg-update-val">
                {sdText[0]} → <span className="cg-update-changed">{sdText[1]}</span>
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}

      {plan.tasks.length > 0 ? (
        <table className="cg-update-table cg-update-tasks">
          <caption>Tasks</caption>
          <thead>
            <tr>
              <th scope="col" className="cg-update-check">
                <span className="cg-update-sr">Accept</span>
              </th>
              <th scope="col" className="cg-update-line">
                <span className="cg-update-sr">Line</span>
              </th>
              <th scope="col">Task name</th>
              <th scope="col">Start</th>
              <th scope="col">Finish</th>
              <th scope="col">Duration</th>
              <th scope="col">% complete</th>
              <th scope="col">Other</th>
            </tr>
          </thead>
          {plan.tasks.map((row) => (
            <TaskRowGroup
              key={row.key}
              row={row}
              on={accepted.has(row.key)}
              label={label(row.key)}
              data={data}
              fmt={fmt}
              onToggle={onToggle}
            />
          ))}
        </table>
      ) : null}

      {plan.links.length > 0 ? (
        <table className="cg-update-table cg-update-links">
          <caption>Links</caption>
          <thead>
            <tr>
              <th scope="col" className="cg-update-check">
                <span className="cg-update-sr">Accept</span>
              </th>
              <th scope="col" className="cg-update-line">
                <span className="cg-update-sr">Change</span>
              </th>
              <th scope="col">Link</th>
            </tr>
          </thead>
          <tbody>
            {plan.links.map((row) => (
              <LinkRow
                key={row.key}
                row={row}
                on={accepted.has(row.key)}
                label={label(row.key)}
                fmt={fmt}
                onToggle={onToggle}
              />
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}

/**
 * A modal (native `<dialog>`) around {@link ScheduleUpdateReview}, with Cancel
 * and "Apply N changes". Every row is accepted each time it opens; while it's
 * open, a new `plan` object keeps the rejections whose keys it still has.
 *
 * The `<dialog>` stays mounted (closed, empty) while `open` is false, so it's
 * closed while connected and focus returns to the element that opened it.
 *
 * Theming: the dialog sits outside `<Gantt>`'s theme wrapper, so the host
 * defines the `--wx-*` / `--cg-*` tokens at an ancestor (e.g. its app root)
 * for a themed (or dark) dialog.
 */
export function ScheduleUpdateDialog(props: ScheduleUpdateDialogProps) {
  const { open, plan, onApply, onCancel, title = 'Update from file', fileName } = props;
  const [rejected, setRejected] = useState<ReadonlySet<string>>(EMPTY);
  const [seen, setSeen] = useState({ open, plan });
  // Adjust the selection during render:
  // - closed → open: accept everything again;
  // - a new plan while open: keep the rejections whose keys it still has.
  if (seen.open !== open || seen.plan !== plan) {
    if (open && !seen.open) setRejected(EMPTY);
    else if (open) {
      const keys = new Set(plan.keys);
      setRejected((prev) => {
        const kept = [...prev].filter((k) => keys.has(k));
        return kept.length === prev.size ? prev : new Set(kept);
      });
    }
    setSeen({ open, plan });
  }
  const accepted = useMemo(
    () => new Set(plan.keys.filter((k) => !rejected.has(k))),
    [plan, rejected],
  );
  const onAcceptedChange = useCallback(
    (next: Set<string>) => setRejected(new Set(plan.keys.filter((k) => !next.has(k)))),
    [plan],
  );

  const ref = useRef<HTMLDialogElement>(null);
  // True when shown with showModal(); else Escape is handled on keydown.
  const modal = useRef(false);
  // The latest `open`, for the native close event.
  const openNow = useRef(open);
  openNow.current = open;
  // A cancel event already reported this close: the close event that follows
  // it (when the browser closes the dialog despite preventDefault) stays quiet.
  const reported = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!open || !d) return;
    reported.current = false;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!d.open) {
      modal.current = false;
      if (typeof d.showModal === 'function') {
        try {
          d.showModal();
          modal.current = true;
        } catch {
          d.setAttribute('open', '');
        }
      } else d.setAttribute('open', '');
    }
    return () => {
      if (d.open) {
        if (typeof d.close === 'function') d.close();
        else d.removeAttribute('open');
      }
      // Return focus to the opener when it's in the dialog or lost (unmount).
      const active = document.activeElement;
      if (
        trigger?.isConnected &&
        trigger !== active &&
        (!active || active === document.body || d.contains(active))
      ) {
        trigger.focus();
      }
    };
  }, [open]);

  const cancel = (e?: SyntheticEvent) => {
    e?.preventDefault();
    onCancel();
  };
  // The dialog's cancel event: Escape (or another close request) on a modal.
  // preventDefault keeps it open for the host to decide, but a browser may
  // close it anyway; then the close event that follows is the same close.
  const onCancelEvent = (e: SyntheticEvent<HTMLDialogElement>) => {
    const d = e.currentTarget;
    reported.current = true;
    cancel(e);
    // Closing happens in the same task as the cancel event; if the dialog is
    // still open afterwards, no close follows, so the next one is reported.
    setTimeout(() => {
      if (d.open) reported.current = false;
    }, 0);
  };
  const n = accepted.size;
  return (
    <dialog
      ref={ref}
      className="cg-update-dialog"
      aria-labelledby={titleId}
      onCancel={onCancelEvent}
      onClose={(e) => {
        // A native close while the host still has it open (ours happen once
        // `open` is false, or on unmount; a Strict Mode re-open leaves it open).
        const d = e.currentTarget;
        if (!d.isConnected || d.open || !openNow.current) return;
        if (reported.current) reported.current = false;
        else cancel();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !modal.current) cancel(e);
      }}
    >
      {open ? (
        <>
          <header className="cg-update-dialog-head">
            <h2 id={titleId}>{title}</h2>
            {fileName ? <div className="cg-update-file">{fileName}</div> : null}
          </header>
          <div className="cg-update-dialog-body">
            <ScheduleUpdateReview
              plan={plan}
              accepted={accepted}
              onAcceptedChange={onAcceptedChange}
              formatLocale={props.formatLocale}
              formatDate={props.formatDate}
              formatDuration={props.formatDuration}
            />
          </div>
          <footer className="cg-update-dialog-foot">
            <button type="button" onClick={() => cancel()}>
              Cancel
            </button>
            <button
              type="button"
              className="cg-update-apply"
              disabled={n === 0}
              onClick={() => onApply(new Set(accepted))}
            >
              Apply {n} {n === 1 ? 'change' : 'changes'}
            </button>
          </footer>
        </>
      ) : null}
    </dialog>
  );
}
