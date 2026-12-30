# Pyraxi Schedule — `@pyraxi/gantt`

> An MIT-licensed React Gantt that ships a real scheduling engine — not just a renderer. MS Project interop (MSPDI). Built for construction.

Two packages: **`@pyraxi/cpm-engine`** (the headless scheduling engine — pure TypeScript, the IP) and **`@pyraxi/gantt`** (the React view, rendered with [SVAR](https://svar.dev/) (MIT), depends on the engine). Native `.mpp` import is a separate add-on (`@pyraxi/gantt-mpp`). Part of [Pyraxi](https://github.com/Pyraxi) — Pyraxis's construction software.

**[Live demo →](https://pyraxi.github.io/gantt/)**: drag bars, edit the grid, and watch the schedule recalculate in your browser.

![Editing a 53-task programme: critical path in red, float shown on the bar](docs/images/edit-mode.png)

## Why this one

Most React Gantts draw bars. The scheduling, meaning dates that follow from links, constraints and working calendars, is usually in the paid tier. Here it's the MIT core:

| | **Pyraxi** (MIT) | SVAR React Gantt | DHTMLX Gantt | Bryntum Gantt |
|---|---|---|---|---|
| Auto-scheduling from dependencies | ✅ | PRO | PRO | yes (tier not listed) |
| Critical path | ✅ | PRO | PRO | Enterprise |
| Working-day calendars | ✅ | PRO | PRO | Core and up |
| Baselines | ✅ | PRO | PRO | Enterprise |
| Split tasks | ✅ | PRO | PRO | Enterprise |
| Unscheduled tasks | ✅ | PRO | PRO | not listed |
| MS Project import / export | ✅ (XML; `.mpp` add-on) | PRO | paid | Enterprise |
| Undo / redo | ✅ | PRO | PRO | Core and up |
| PDF / PNG / Excel export | ✅ | PRO | paid | Enterprise |
| Lowest paid licence | none needed | from $749 per developer | from $799 per developer | from $516 per developer per year |

<sub>Competitor tiers and prices are as listed on each vendor's own pricing or feature pages on 30 Dec 2026, and they change. Spot an error? Please open an issue. Pyraxi renders through SVAR's free MIT edition and adds the engine on top.</sub>

The engine (`@pyraxi/cpm-engine`) is headless TypeScript with no React in it. Use it on its own in a backend, a worker or a CLI.

![Updating a programme from a newer MS Project file: every change reviewed line by line](docs/images/update-from-file.png)

## Install

```bash
pnpm add @pyraxi/gantt
# or: npm install @pyraxi/gantt
# or: yarn add @pyraxi/gantt
```

Peer deps: `react` `^18 || ^19`, `react-dom` `^18 || ^19`.

## Quick start

```tsx
import { Gantt, useEditableProject, renameTask, type Project } from '@pyraxi/gantt';

function MyGantt({ initial }: { initial: Project }) {
  const editable = useEditableProject(initial);
  return (
    <>
      <button onClick={editable.undo} disabled={!editable.canUndo}>Undo</button>
      <button onClick={editable.redo} disabled={!editable.canRedo}>Redo</button>
      <Gantt project={editable.project} />
    </>
  );
}
```

That's the editing-model entry. For read-only use, drop `useEditableProject` and pass a `Project` straight to `<Gantt>` — the engine still runs internally, the renderer is SVAR's free React Gantt under the hood.

## What's in the box

- **Scheduling engine** — forward + backward pass, all 8 MS Project constraint types, first-class negative slack, manual-vs-auto schedule mode per task, summary-task aggregation, critical-path detection.
- **Split tasks + unscheduled tasks** — `Task.segments[]` for interrupted work (the weather-paused pour); `Task.unscheduled` for planned-but-undated line items (excluded from the pass, grid-only). SVAR PRO parity (ADR-007); both render via SVAR's native fields.
- **Deadline markers** — `Task.deadline` for indicative contractual / sectional-completion dates (NZS 3910). Non-scheduling (never moves the task, unlike a `FNLT` constraint); the engine flags `computed.deadlineMissed` when the finish slips past it, shown as an in-bar pill. Round-trips through MSPDI `<Deadline>`.
- **Working-time calendars** — partial-day shifts (7am–3pm concreting), holiday exceptions, per-resource overrides. Non-working hours shade on the timeline at hour zoom.
- **NZ public holidays pre-seed** — 13 statutory regions, years 2022–2052 (Matariki + Canterbury Show Day from primary sources).
- **Editing model** — `useEditableProject` hook with command-pattern edits, draft-state overlay, single-stack undo/redo with compound commits. Engine recomputes on every effective state change.
- **UX chrome** (v0.5) — toolbar, context menu, task editor form, scroll-wheel zoom, custom tooltips, locale overrides — all wired through the SVAR-agnostic public API. See [UX chrome](#ux-chrome-v05) below.
- **`preset="msproject"`** (v1.1) — one prop turns on `editMode` + `editor` + `toolbar` + `contextMenu` together, and bridges SVAR's structural mutations (add/delete/reorder/indent-outdent) to engine commands. See [MS Project preset](#ms-project-preset-v11) below.
- **Exports** — PNG / PDF / XLSX via an imperative ref handle; full-project render regardless of on-screen scroll position.
- **MSPDI XML interop** — pure-TS round-trip of Tasks + PredecessorLinks (all 4 dependency types + lag) + Calendars + Resources + Assignments + Baselines (per-task `<Baseline>` Number=0..10).
- **Multi-baseline data model** — up to 11 baselines, MS Project–compatible.
- **Visual signals** — red critical-path bars, yellow `Nd late` (negative slack), orange/green `±Nd` vs captured baseline, blue `Nd float` on non-critical tasks.
- **Today line + milestone markers + weekend/holiday shading + hierarchy collapse/expand.**
- **Custom columns** for WBS / trade package / any project field via `GanttColumn[]`, plus built-in **`idColumn`** (MS Project `#` row number) and **`predecessorsColumn`** (MSP-style row-ref predecessors with day lag).
- **Render-only visibility filter** (`visibleTaskIds`) — CPM stays correct when consumers hide tasks.

See [`ROADMAP.md`](./ROADMAP.md) for what's pending (partial-day calendars UI surface, weather buffer widget, MSPDI Primavera P6 stretch, chronograph substrate evaluation).

### Exports

```tsx
import { Gantt, type GanttHandle } from '@pyraxi/gantt';
import { useRef } from 'react';

function MyView() {
  const ref = useRef<GanttHandle>(null);

  async function downloadPNG() {
    const blob = await ref.current!.exportPNG();
    // your download/upload logic — library returns the Blob; you decide
  }

  return <Gantt ref={ref} project={myProject} />;
}
```

Three methods on the ref handle: `exportPNG`, `exportPDF`, `exportXLSX`. Each returns `Promise<Blob>`. The export deps (`html-to-image` + `jsPDF` + `xlsx`) live behind a `@pyraxi/gantt/export` subpath and are lazy-imported by the methods — consumers who never call them don't pay the bundle cost. See [`docs/exports-contract.md`](./docs/exports-contract.md) for the field-by-field input contract (useful if you're calling the exports against a custom task shape).

### NZ public holidays

```ts
import { nzPublicHolidays, nzDefaultCalendar } from '@pyraxi/gantt';

// Low-level: drop holidays into a calendar you already own.
const myCalendar = {
  id: 'site',
  name: 'Auckland Site',
  workWeek: /* … */,
  exceptions: nzPublicHolidays([2026, 2027], 'auckland'),
};

// High-level: get a working calendar in one call.
const calendar = nzDefaultCalendar({
  years: [2026, 2027],
  region: 'auckland',
});
```

All 13 statutory NZ regions, years 2022–2052. Matariki dates from Te Kāhui o Matariki Public Holiday Act 2022; Canterbury Show Day from employment.govt.nz (range bounded by what's published).

### Editing model (v0.4)

```tsx
import { Gantt, useEditableProject, renameTask, setTaskStart } from '@pyraxi/gantt';

function MyGantt({ initial }) {
  const editable = useEditableProject(initial);

  return (
    <div>
      <button onClick={() => editable.undo()} disabled={!editable.canUndo}>Undo</button>
      <button onClick={() => editable.redo()} disabled={!editable.canRedo}>Redo</button>

      <input
        onChange={(e) => editable.enqueue(renameTask('a', e.target.value))}
        onBlur={() => editable.commit()}
      />

      <Gantt project={editable.project} />
    </div>
  );
}
```

`useEditableProject` returns a hook with `project` (always scheduled + effective), `enqueue / commit / cancel`, `undo / redo`, and `canUndo / canRedo` / `isDirty`. Edits are typed `EditCommand` values; ten factory helpers ship for ergonomic construction. The CPM engine re-runs on every effective state change — per [ADR-005](./DECISIONS.md) engine-first. Compound commits land as one undo entry. See [ADR-006](./DECISIONS.md) for the foundation design; UX patterns (inline-row vs modal vs drag-handle) are consumer choice.

### UX chrome (v0.5)

SVAR's free core ships Toolbar, ContextMenu, Editor, Tooltip, and zoom controls. v0.5 exposes all of them through Pyraxi Schedule's SVAR-agnostic public API (ADR-002 — SVAR types never appear in your imports).

#### Scroll-wheel zoom

```tsx
<Gantt
  project={project}
  zoom={{ levels: ['day', 'week', 'month', 'year'], default: 'week' }}
/>
```

The wheel moves between the levels you include in `levels`. Choose from `hour`, `day`, `week`, `month`, `quarter` and `year`. The coarsest level, `year`, shows one column per year with a single header row (e.g. `2027`).

The chart opens at `zoom.default` or the first entry in `levels` if omitted. Changing `zoom.default` switches levels after mount. For zoom buttons, keep the selected level in React state, pass it as `zoom.default`, and update it on button clicks and whenever `onViewStateChange` reports a new `state.zoom`.

#### Custom tooltips

```tsx
<Gantt
  project={project}
  tooltip={(task) => (
    <div>
      <strong>{task.text}</strong>
      {task.computed?.isCritical && <span> ⚠ Critical</span>}
    </div>
  )}
/>
```

The render function receives the scheduled `Task` (including `task.computed` with CPM fields, plus `extra` + `deadline`). Return any `ReactNode`.

Since **v1.6**, omitting `tooltip` no longer means "no tooltip" — a built-in default tooltip (title · date range · working days · % / status · assignee-if-present · critical / past-deadline flags) is shown. Pass `tooltip={false}` to disable it, or a function to override it. `task.extra` is threaded through so tooltips can surface host-app fields (assignee/trade) the engine doesn't model. Also in v1.6: in `editMode` a bar label that doesn't fit spills **beside** the bar (matching SVAR's native read-only rendering) instead of clipping.

#### Task editor form

```tsx
// SVAR's built-in modal editor (double-click a task bar to open)
<Gantt project={project} editor={true} />

// Custom fields + placement
<Gantt
  project={project}
  editor={{
    fields: [
      { key: 'text', label: 'Task name', comp: 'text', required: true },
      { key: 'start', label: 'Start date', comp: 'date' },
      { key: 'duration', label: 'Duration (days)', comp: 'counter' },
    ],
    placement: 'modal', // or 'sidebar'
  }}
/>
```

The SVAR Editor is a full-form modal — it coexists with the inline cell editing provided by `editMode: true` (inline edits quick fields in-grid; the Editor handles the full task record).

#### Context menu

```tsx
// SVAR's built-in right-click menu (add/delete/indent/outdent/split/etc.)
<Gantt project={project} contextMenu={true} />

// Custom items
<Gantt
  project={project}
  contextMenu={{
    items: [
      { id: 'edit', text: 'Edit task', icon: 'wxi-edit' },
      { separator: true },
      { id: 'delete', text: 'Delete task', icon: 'wxi-delete' },
    ],
  }}
/>
```

#### Toolbar

```tsx
// SVAR's built-in toolbar (add task, undo, redo)
<Gantt project={project} toolbar={true} height={450} />

// Custom toolbar buttons
<Gantt
  project={project}
  height={450}
  toolbar={{
    items: [
      { id: 'export-pdf', text: 'Export PDF', icon: 'wxi-download' },
    ],
  }}
/>
```

Note: `toolbar` adds height above the chart; adjust `height` accordingly.

#### Locale overrides

```tsx
<Gantt
  project={project}
  toolbar={true}
  contextMenu={true}
  locale={{
    gantt: {
      'Add task': 'Aufgabe hinzufügen',
      Save: 'Speichern',
      Delete: 'Löschen',
    },
  }}
/>
```

Partial overrides — unset keys fall back to SVAR's English defaults. The locale prop wraps the entire chrome tree in SVAR's `<Locale>` context provider (locale is context-based in SVAR, not a direct Gantt config prop).

#### Footer + display-signal props (v1.2)

```tsx
<Gantt
  project={project}
  height={450}
  footer={<span>Last synced 2 min ago</span>}
  showCritical={true}
  showSlack={true}
  showDeadline={false}
/>
```

- `footer` — optional bottom bar rendered inside the component's own flex
  column, below the chart area, shrink-to-content (doesn't scroll with the
  chart). Use for a status strip, legend, or your own wordmark.
- `showCritical` / `showSlack` / `showDeadline` — toggle the engine's
  critical-path recolour, total-slack pill, and deadline-overrun outline
  independently. All default `true`; set `false` to suppress a signal without
  touching the underlying CPM computation.
- Fullscreen layout fix: the component's outer container is now a flex
  column (chart area `flex: 1`, toolbar/footer `flex-shrink: 0`), so
  `height="100%"` in a fullscreen Storybook layout (or any flex parent) no
  longer clips the last row — the chart area scrolls independently instead of
  the whole page overflowing.

#### Display-options control bar (v1.2)

```tsx
// Everything on — column show/hide + signal toggles
<Gantt project={project} displayOptions />

// Scope which sections appear, and seed initial state
<Gantt
  project={project}
  displayOptions={{
    columns: true,
    signals: true,
    defaults: { hiddenColumns: ['progress'], slack: false },
  }}
/>
```

Opt-in control bar rendered above the toolbar. `true` enables both the
column-visibility and signal-toggle sections with all defaults on; pass a
`DisplayOptionsConfig` to scope which section shows and seed initial toggle
state (`columns`/`signals` booleans, `defaults.hiddenColumns` +
`defaults.critical`/`slack`/`deadline`). When enabled, the bar drives
`showCritical`/`showSlack`/`showDeadline` and column visibility live — a
consumer that never sets `displayOptions` sees byte-identical behaviour to
the static props above. When `displayOptions` is enabled and no `columns`
prop is supplied, the grid falls back to the fuller default edit column set
(Task Name / Start / Finish / Duration / Predecessors / %) rather than
SVAR's bare default, so the bar's column tick-boxes have something to
toggle.

#### Predecessors column

```tsx
import { predecessorsColumn } from '@pyraxi/gantt';

<Gantt
  project={project}
  columns={[...defaultColumns, predecessorsColumn(project.links)]}
/>;
```

Built-in predecessors column computed from the project's `links`. By default it
renders **MS-Project-style** — by **row number** rather than raw task id, with
lag in **days** (e.g. `3`, `1FS+3 days`, `2FS-1 day`; the `FS` type is shown
only when there's a lag, per MSP convention). `predecessorsColumn(links, opts?)`
takes optional `header`/`width` overrides. Auto-appended when `displayOptions`
is enabled and a predecessors column is not already present in the `columns`
array. (The lower-level `formatPredecessors(links, opts?)` still emits raw ids
with minute lag when called without `opts.tasks`/`opts.minutesPerDay`.)

**Typing predecessors (`editable: true`, with `tasks`).** In `editMode` the
cell is click-to-edit, as in MS Project, by row number in `tasks`: `3`,
`3FS+2d`, `5SS-1d, 7FF`, `4FS+4 hrs`, `4FS+50%` and `2FS+3ed` (elapsed). Lags
show in the largest exact unit (`+1.5 days`, `+4 hrs`, `+30 mins`), so an
untouched predecessor reads back unchanged. Unreadable text, unknown rows, self-references and loops
keep the editor open with the reason as its tooltip. Escape cancels. A commit
fires `onCellEdit`; apply it as one undo step:

```tsx
import { parsePredecessors, predecessorsColumn } from '@pyraxi/gantt';
import { EditError, pushCommand, setPredecessors } from '@pyraxi/cpm-engine';

const opts = { tasks: project.tasks, minutesPerDay: 480 };
<Gantt
  project={project}
  editMode
  columns={[...defaultColumns, predecessorsColumn(project.links, { ...opts, editable: true })]}
  onCellEdit={(id, col, text) => {
    if (col !== 'predecessors') return;
    const parsed = parsePredecessors(text, { ...opts, targetId: id });
    if (!parsed.ok) return;
    const cmd = setPredecessors(id, parsed.preds);
    try {
      setProject(cmd.apply(project));
      setHistory(pushCommand(history, cmd)); // one undo step
    } catch (e) {
      if (e instanceof EditError) showToast(e.message); // the links changed meanwhile
      else throw e;
    }
  }}
/>;
```

Custom text editors get the same open-on-error behaviour from
`GanttColumnEditor.validate(value, task)`.

#### ID column (v1.7)

```tsx
import { idColumn } from '@pyraxi/gantt';

<Gantt project={project} columns={[idColumn(project.tasks), ...defaultColumns]} />;
```

`idColumn(tasks)` renders MS Project's `#` column — the 1-based row number. Numbers
follow the flat `tasks[]` array order, so store the array in DFS display order for
them to line up with the visual tree rows.

#### WBS column

```tsx
import { idColumn, wbsColumn } from '@pyraxi/gantt';

<Gantt
  project={project}
  columns={[idColumn(project.tasks), wbsColumn(project.tasks), ...defaultColumns]}
/>;
```

`wbsColumn(tasks)` renders MS Project's WBS / outline number (`1`, `1.2`,
`1.2.3`) from the parent / child structure, via the engine's `computeWbs`. A
host-owned code wins where it's non-empty (an empty one falls back to the
outline number, as in MS Project):
`wbsColumn(tasks, { code: (t) => t.codes?.wbs ?? (t.extra?.wbsCode as string | undefined) })`.
For a `groupProject` view, pass the **source** project's tasks, so members keep
their real numbers; group rows are blank. Rebuild the column when the tasks
change, as with `idColumn`.

#### Importing a programme from Excel / CSV

```ts
import { importProgrammeTable, readSpreadsheet } from '@pyraxi/gantt';

const table = await readSpreadsheet(file); // .xlsx; or parseClipboardTable(text) for pasted, parseClipboardTable(text, ',') for CSV
const { project, skipped } = importProgrammeTable(table, { dateOrder: 'dmy' });
// skipped: [{ row, column, value, reason }] — show these to the user
<Gantt project={project} />;
```

- **Columns** are found by header, matching MS Project / P6 export names: ID, Name, Duration, Start, Finish, Predecessors, Outline Level or WBS, and % Complete. `options.columns` maps any others.
- **Logic:** durations (including MS Project's `3 days?` and `2 edays`), dates and predecessor text (`3FS+2d`, or P6 `A1000SS`) use the grid's own parsers. Hierarchy comes from the outline level or WBS.
- **Placement:** a dated task with no predecessors keeps its date (start-no-earlier-than).
- **Errors:** unreadable cells are reported in `skipped`, never guessed.

#### Update from a newer file

A newer MS Project file (or any parsed `Project`) becomes a reviewed set of changes against the programme you have: every row ticked by default, untick to keep what's there.

```tsx
import { applyScheduleUpdate, parseMspdi, planScheduleUpdate, ScheduleUpdateDialog } from '@pyraxi/gantt';

const { project: incoming } = parseMspdi(xml);
// Your ids aren't the file's: pair by the stored MS Project UID (first update: () => undefined, by name).
const plan = planScheduleUpdate(current, incoming, { currentKey: (t) => storedUid(t) });

<ScheduleUpdateDialog open plan={plan} onCancel={close} onApply={(accepted) => {
  const r = applyScheduleUpdate(plan, accepted);
  persist(r); // added / updated / removed / links…; store r.addedFrom + r.matchedPairs as UIDs
  showConflicts(r.conflicts);
}} />;
```

A host whose task ids aren't the file's must pass `currentKey`: `() => undefined` for the first update (tasks pair by name), then the UID stored from `addedFrom` / `matchedPairs`. Otherwise ids that merely look alike (`"12"` and UID 12) pair.

#### All chrome at once

```tsx
<Gantt
  project={project}
  height={450}
  zoom={{ levels: ['day', 'week', 'month'], default: 'week' }}
  toolbar={true}
  contextMenu={true}
  editor={true}
  tooltip={(task) => <span>{task.text}</span>}
  locale={{ gantt: { Save: 'Speichern' } }}
  displayOptions
  footer={<span>Pyraxi Schedule</span>}
/>
```

---

### MS Project preset (v1.1)

`preset="msproject"` is a single-prop bundle: it turns on `editMode` + `editor` + `toolbar` + `contextMenu` together (any explicit chrome prop still wins over the preset default) and bridges SVAR's native structural mutations — add task, delete task, move up/down, indent/outdent — into four new callbacks, so those toolbar/menu actions route through the engine's command model instead of SVAR's own optimistic state.

```tsx
import {
  Gantt, useEditableProject, createTask, deleteTask,
  indentTask, outdentTask, moveTask, updateTask, linkTasks,
  type Project, type Task, type TaskType,
} from '@pyraxi/gantt';

const TASK_TYPES: readonly TaskType[] = ['task', 'summary', 'milestone'];
const toTaskType = (t?: string): TaskType =>
  (TASK_TYPES as readonly string[]).includes(t ?? '') ? (t as TaskType) : 'task';

function MyGantt({ initial }: { initial: Project }) {
  const ep = useEditableProject(initial);
  return (
    <Gantt
      project={ep.project}
      preset="msproject"
      onTaskEdit={(id, patch) => ep.enqueue(updateTask(id, patch))}
      onTaskAdd={(task, pos) => {
        // SVAR hands a partial task; the consumer maps it to a full engine Task.
        const fullTask: Task = {
          id: task.id ?? `t-${Date.now()}`,
          text: task.text ?? 'New task',
          type: toTaskType(task.type),
          scheduleMode: 'auto',
          duration: 480, // 1 working day (min); engine re-derives for auto tasks from dates/predecessors
          start: task.start instanceof Date ? task.start : ep.project.start,
          end: task.end instanceof Date ? task.end : ep.project.start,
          progress: task.progress ?? 0,
        };
        ep.enqueue(createTask(fullTask, pos.parent, pos.insertAfter));
      }}
      onTaskDelete={(id) => ep.enqueue(deleteTask(id))}
      onTaskReorder={(id, dir) => ep.enqueue(moveTask(id, dir))}
      onTaskIndent={(id, dir) => ep.enqueue(dir === 'indent' ? indentTask(id) : outdentTask(id))}
      onLinkCreate={(s, t, type) => ep.enqueue(linkTasks(s, t, type))}
    />
  );
}
```

Each bridge vetoes SVAR's own optimistic mutation, so nothing changes on screen until the consumer applies the corresponding engine command and the `Project` re-renders — same one-way-data-flow contract as `onTaskEdit`.

- **`onTaskAdd(task, position)`** — fires for toolbar/menu/grid "Add task". `position.parent` is set for "Child task"; `position.insertAfter` is set for "Task above"/"Task below" (both SVAR menu items currently collapse to the same `insertAfter` semantics — see the known limitation below).
- **`onTaskDelete(id)`** — fires for toolbar/menu/hotkey "Delete task".
- **`onTaskReorder(id, direction)`** — fires for toolbar/menu "Move up"/"Move down" (`'up' | 'down'`).
- **`onTaskIndent(id, direction)`** — fires for toolbar/menu "Indent"/"Outdent" (`'indent' | 'outdent'`).
- **`onTaskSelect(id)`** (v1.4) — fires when a task bar or its grid row is selected (SVAR-native selection). Independent of `editMode`. Open a task panel on select instead of a dedicated edit-button column.

**Highlights (schedule checks, search hits):** `highlights={[{ taskIds, color }]}` rings the bars and tints the grid rows of each set. Later sets win. Feed it `checkSchedule(project).checks[i].taskIds` while your app lists the checks.

**Progress line (weekly update):** with a status date (`project.statusDate`, or `progressLine={{ statusDate }}`), `progressLine` draws the jagged line from the status date through each task's progress point. It bends left for tasks behind and right for tasks ahead, as in MS Project and P6. The colour is `--cg-progress-line-color`. The points come from the engine's `progressPoints(project, statusDate)`. `progressLine={{ basis: 'physical' }}` places them by each task's `physicalProgress` (P6's physical % complete) instead of duration %.

**Compare two revisions (ghost bars):** `baselineFrom(revC, 1, { name: 'Rev C' })` turns an earlier revision into a baseline. Pass the revision's date as `capturedAt` for the ghost label. Add it to the current project's `baselines` and show it with `baselineIndices={[1]}`, in the default `baselineRender="row"`. Rev C then draws as ghost rows under each task, and the slip/ahead pills are the revision's delta. `compareSchedules(revC, revD)` gives the same deltas as data, plus added, removed and logic changes.

**Your own strips under the chart:** `chartPanels={[{ id, label?, height?, render }]}` adds a strip per entry under the chart, on its timescale. `render(ctx)` gets the scheduled `project`, the timeline `width`, the panel `height` and `xOf(date)`, which lines up with the bars at every zoom. Draw an `<svg width={ctx.width}>`; it scrolls with the chart, and the label sits under the grid. For resource load, the engine's `resourceUsage(project)` gives each resource's load and capacity per day or week, and `overAllocations(project)` lists the over-booked stretches with their tasks, ready for `highlights`.

**Badges and previous starts on bars:** `taskBadges={(task) => [{ kind, label, tone? }]}` puts small labelled badges just before a task's bar (e.g. `'✓ Ready'`, tone `success`). `label` is required, so the meaning never rests on colour alone. `previousStart={(task) => ({ date, pending? })}` draws a ghost marker at an earlier start, joined to the bar, amber with a `?` when `pending`. `onTaskBadgeClick(taskId, kind)` fires on a click. With `displayOptions`, **Badges** and **Previous starts** toggles hide them.

**Task Path (why is this task late?):** `taskPath="driving" | "driven" | "both"` highlights the selected task's **driving predecessors** (orange) and the **successors it drives** (purple), with their driving links. It's MS Project's Task Path, computed from the engine's relationship free float. `taskPathFor={id}` follows a host panel instead of the selection. Restyle it with `--cg-path-driving-color` / `--cg-path-driven-color`. The engine side is `analyseDriving(project).drivingPath(id)` / `.drivenPath(id)`, and `getDrivenPath`.

**Grid clipboard (Excel paste, copy, fill-down):** in `editMode`, with a grid cell focused (not inside an editor):
- **Ctrl/Cmd+V** pastes a block copied from Excel, positionally from that cell: the next rows down, and the visible columns rightwards. Read-only cells (summary dates, group rows, computed columns), unparseable values and cells past the grid's edge are skipped, never forced.
  - Dates accept `2026-10-19`, `19/10/2026` (day-first; set `dateOrder="mdy"` for US) and `19 Oct 2026`.
  - Durations use the calendar's units, and progress accepts `50%`.
- **Ctrl/Cmd+C** copies the cell (or the focused column of the selected rows).
- **Ctrl/Cmd+D** fills down: the top selected row's value goes to the rest, or the value comes from the row above.

While a grid cell is focused, Ctrl/Cmd+C/V/X/D belong to the grid clipboard, and ancestor `keydown` listeners don't see those keys. SVAR's own copy/paste/delete-task hotkeys are shielded the same way.

Wire **`onTasksEdit(edits, { source, skipped })`** to receive a paste or fill as one batch, for one persist and one undo step. Without it, each task's patch goes to `onTaskEdit`. `gridClipboard={false}` turns all of this off.

```tsx
<Gantt
  editMode
  onTaskEdit={(id, patch) => ep.enqueue(updateTask(id, patch))}
  onTasksEdit={(edits) => {
    for (const { id, patch } of edits) ep.enqueue(updateTask(id, patch));
    ep.commit('Paste');
  }}
/>
```

**Inline-editable grid columns (v1.4):** set `editable: true` on a `GanttColumn` to make its cell inline-editable (click to type) — **even when the column has a custom `render`**. It keeps the custom formatting for display and becomes an input on click, with edits flowing through `onTaskEdit` + the live CPM preview. Applies to `text`/`start`/`end`/`duration`/`progress` in `editMode`; `editable: false` forces read-only; unset keeps prior behavior (editable iff no `render`).

**Known limitation:** right-click **"Insert task above"** isn't yet distinguished from "Insert task below" — both currently insert after the target row (a follow-up for a future release).

**More editing hooks (v1.5):**

- **`onTaskEditRequest(id)`** — SVAR's built-in "Edit" context-menu item and task double-click both open SVAR's Editor modal. Wire this callback and the package vetoes that modal and hands you the id, so you can route the native Edit gesture to your own persisted editor without re-declaring the context menu. Independent of `editMode` / the `editor` prop.
- **`boldSummaryRows`** (default `true`) — bolds summary-task grid rows (MS-Project / P6 convention). Styling-only; applies in every mode. Set `false` to opt out.
- **`GanttColumn.editor` + `onCellEdit(id, columnId, value)`** — inline editing for **custom** (non-engine) columns. A column with `editor: { type: 'text' | 'select', options?, getValue }` becomes click-to-edit in `editMode`; commits fire `onCellEdit` (a parallel path to `onTaskEdit`) so consumers persist host-app fields (trade/sub/state) the engine doesn't model.

#### Bolt-in structural commit — `onStructuralCommit` (v1.3)

For consumers that want the package to own the **whole** structural round-trip (a "bolt-in" hierarchy
solution — the consumer persists, the package does everything else), wire a single callback instead of
the four `onTask*` bridges:

```tsx
<Gantt
  project={project}
  preset="msproject"
  onStructuralCommit={(changes, nextProject) => {
    for (const c of changes) {
      if (c.op === 'delete') db.deleteTask(c.id);
      else db.upsertTask(c.id, { parent: c.parent, sortOrder: c.orderIndex, type: c.type });
    }
    setProject(nextProject); // adopt the scheduled result
  }}
/>
```

When wired, `onStructuralCommit` **takes precedence over the individual `onTask*` callbacks** and covers
add · delete · **row drag-to-reorder** (now bridged) · indent/outdent. The package applies the engine
command, re-runs `schedule()`, and hands you every affected task's full post-op state (`id`, `parent`,
`orderIndex`, `type`, `op`) plus the scheduled `nextProject` — so you persist a mechanical mirror with
zero engine-semantics re-derivation. Deletes arrive as `op:'delete'` tombstones; all resequenced
siblings are emitted. Full spec: **[docs/persistence-contract.md](docs/persistence-contract.md)**.

---

### vs SVAR PRO — parity table

| Capability | @pyraxi/gantt | SVAR PRO |
|---|---|---|
| **Scheduling engine** | ✅ Full CPM (8 constraint types, negative slack, manual/auto, multi-baseline) | ⚠ Basic (forward pass only, no constraint types, no negative slack) |
| **Split tasks** | ✅ `Task.segments[]` + engine-aware bounds | ✅ Native |
| **Unscheduled tasks** | ✅ `Task.unscheduled` + engine skip | ✅ Native |
| **Toolbar** | ✅ `toolbar` prop (SVAR defaults or custom items) | ✅ |
| **Context menu** | ✅ `contextMenu` prop (SVAR defaults or custom) | ✅ |
| **Task editor form** | ✅ `editor` prop (SVAR defaults or custom fields) | ✅ |
| **Zoom** | ✅ `zoom` prop with named levels (day/week/month/etc.) | ✅ |
| **Tooltip** | ✅ `tooltip` render prop (receives scheduled Task) | ✅ |
| **Locale** | ✅ `locale` prop (partial string overrides) | ✅ |
| **NZ public holidays** | ✅ 13 regions, 2022–2052, Matariki | ❌ Not included |
| **MS Project MSPDI** | ✅ Round-trip (Tasks + Links + Calendars + Resources + Assignments + Baselines) | Limited |
| **Multi-baseline overlay** | ✅ Up to 11 baselines, simultaneous phantom rows | ❌ Single baseline |
| **Drag-to-link dependency creation** | ✅ `onLinkCreate` via drag handle | ✅ |
| **Inline cell editing** | ✅ `editMode` + `onTaskEdit` | ✅ |
| **License** | ✅ MIT | ❌ Commercial (from ~$700) |

**Engine exceeds. Chrome at parity. Construction-vertical is the moat.**

---

### Multi-baseline view (v0.2)

```tsx
import { Gantt, captureBaseline, type Project } from '@pyraxi/gantt';

// Capture each agreed programme as a baseline; up to 11 baselines per project.
const withB0 = captureBaseline(scheduledContract, 0, { name: 'Original contract' });
const withB1 = captureBaseline(scheduledReprogramme, 1, { name: 'Variation 1' });
const live = scheduleWithFurtherDrift(withB1);

// Overlay both baselines beneath every live task. Each phantom row carries
// its own variance pill (working-minutes ahead of / behind plan), per the
// NZS 3910 / AS 4000 variation-claim delay-analysis workflow.
<Gantt project={live} baselineIndices={[0, 1]} />
```

Single-baseline mode (the existing `baselineIndex={0}` shape or `baselineIndices={[0]}`) keeps the pill on the live bar. Multi-baseline mode (`baselineIndices.length > 1`) emits one phantom row per (task × baseline) pair, each phantom carrying its own variance pill against the live task. The label on each phantom shows the baseline's `name` (or `Baseline N` fallback) + formatted `capturedAt`. Per-baseline CSS class `.construction-gantt-baseline-${N}` ships with a default palette for indices 0–10; consumers override via higher specificity. The deprecated `baselineIndex` prop continues to work and is removed at v1.0.

## What this is

A drop-in React Gantt component aimed at construction project managers and the people building tooling for them. Three layers:

### Scheduling engine — the differentiator

Where every existing tool (SaaS, desktop, and library — open-source or commercial) silently clips edge cases, we get them right:

- All 8 MS Project constraint types: ASAP, ALAP, MSO, MFO, SNET, SNLT, FNET, FNLT
- **Negative slack** surfaced as a first-class signal, not clipped to zero (the contract-trouble indicator every existing alternative hides)
- Manual-vs-auto schedule toggle per task (matches MS Project 2010+ default behaviour)
- Summary-task duration computed correctly: `max(child finish) − min(child start)`, never sum
- Working-time calendar with **partial-day shifts** and **per-resource exceptions**
- Multi-baseline data model — up to 11 baselines, matching MS Project's `Baseline 0–10`
- Forward / backward pass critical-path computation with multiple-path support

### MS Project compatibility — the bridge

- MSPDI XML import + export (pure TypeScript, ~85-90% scheduling-data fidelity ceiling)
- Optionally **Primavera P6 XML** — unclaimed in the MIT React tier; standard in commercial NZ/AU construction (used by Procore and major GCs)
- `.mpp` binary import deferred to v0.4+ if requested (requires MPXJ sidecar — LGPL Java, no Node port)

### Construction-vertical — the moat

What MS Project users work around manually today:

- **NZ public holidays** with regional anniversaries (Auckland, Canterbury, Wellington, etc.) — per-region calendar sets
- **Partial-day calendars** (7am–3pm concreting shifts; sub-trade-specific working time)
- **First-class weather buffer widget** — auto-decrement against historical weather data for location + time of year (vs MS Project's manual "Adverse Weather Reserve" task hack)
- **Sub-contractor resource calendars** (plasterer on 4-day weeks, concreter no-pour-after-2pm)
- **Multi-baseline UI for variation-claim delay analysis** — overlay multiple captured baselines simultaneously (NZS 3910 / AS 4000); see [Multi-baseline view](#multi-baseline-view-v02) below
- **Milestone-as-billing-event hooks** for tying programme milestones to payment claims

## Why

The MIT React Gantt slot in 2026 is empty between *"renders a bar chart"* (frappe-gantt, ~39k weekly downloads, no PM-grade features) and *"schedules a real construction programme"* (Bryntum / DHTMLX / Syncfusion / SVAR PRO, $700–$40k commercial). Construction PM software teams who want a serious component either pay enterprise pricing or accept a tool that can't schedule a real project.

This component fills that gap. Built on top of free [SVAR React Gantt](https://svar.dev/) (MIT) for rendering — drag, hierarchy, time-scale, themes — with our own pure-TypeScript scheduling engine, MS Project file-format compatibility, and construction-vertical extensions on top.

## Architecture

See [`DECISIONS.md`](./DECISIONS.md). Foundational ADRs accepted 2026-05-15:

- **ADR-001** — stack baseline (pnpm 11 workspaces, bunchee, Storybook 10, Vitest, Biome, Node 24, changesets)
- **ADR-002** — SVAR wrapper strategy (use SVAR's renderer via slots; build our own scheduling engine; SVAR-agnostic public API)
- **ADR-003** — positioning ("MIT React Gantt with a real scheduling engine + MS Project-compatible + construction-vertical")
- **ADR-004** — license and monetization (MIT through v1.0; commercial optionality reserved post-v1)

## Roadmap

See [`ROADMAP.md`](./ROADMAP.md) for the v0.1 → v1.0 path (~2-3 months of weekend work to v1.0 public npm).

## Migrating from frappe-gantt

If you're using `frappe-gantt` in a construction PM product and need real scheduling-engine behaviour, this is built for you. See the direct migration guide: [`docs/migrating-from-frappe-gantt.md`](./docs/migrating-from-frappe-gantt.md).

## License

MIT — see [`LICENSE.md`](./LICENSE.md).

Consumers must also accept free SVAR React Gantt's MIT license. Full third-party attributions ship in [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md) alongside this package.

Per ADR-004, the project is MIT through v1.0. A commercial tier (open-core, dual-license, or source-available shift for future versions) is reserved as a post-v1 option but not committed.

## Author & ownership

Rips Cassels — **Pyraxis-owned** IP. Published under the `@pyraxi` scope (Pyraxi Schedule).
