import{i as e}from"./preload-helper-Cs4UwXAW.js";import{S as t,n,s as r,t as i,w as a,x as o}from"./dist-Cbh83qna.js";var s,c,l,u,d,f,p,m,h,g;e((()=>{i(),s=a(),c={startMinutes:480,endMinutes:1020},l=540,u={id:`std`,name:`Standard M-F 8-5`,workWeek:[[],[c],[c],[c],[c],[c],[]],exceptions:[]},d=new Date(2026,0,5,8,0),f={start:d,defaultCalendarId:`std`,calendars:[u],resources:[],baselines:[],assignments:[],tasks:[{id:`concrete`,text:`Concrete Works`,type:`summary`,scheduleMode:`auto`,duration:0,start:d,end:d,progress:0,open:!0},{id:`formwork`,text:`Formwork — Slab A`,parent:`concrete`,type:`task`,scheduleMode:`auto`,duration:l*3,start:d,end:d,progress:100},{id:`pour`,text:`Concrete Pour — Slab A (weather split)`,parent:`concrete`,type:`task`,scheduleMode:`manual`,duration:l*2,start:new Date(2026,0,5,8,0),end:new Date(2026,0,8,17,0),progress:60,segments:[{start:new Date(2026,0,5,8,0),end:new Date(2026,0,5,17,0)},{start:new Date(2026,0,7,8,0),end:new Date(2026,0,8,17,0)}]},{id:`strip`,text:`Strip + Cure (7 days min)`,parent:`concrete`,type:`task`,scheduleMode:`auto`,duration:l*5,start:d,end:d,progress:0},{id:`ms-slab`,text:`Slab A Complete`,parent:`concrete`,type:`milestone`,scheduleMode:`auto`,duration:0,start:d,end:d,progress:0},{id:`fitout`,text:`Fit-out Works`,type:`summary`,scheduleMode:`auto`,duration:0,start:d,end:d,progress:0,open:!0},{id:`framing`,text:`Wall Framing`,parent:`fitout`,type:`task`,scheduleMode:`auto`,duration:l*4,start:d,end:d,progress:0},{id:`pc-items`,text:`PC Items — Client Selections (unscheduled)`,parent:`fitout`,type:`task`,scheduleMode:`manual`,duration:l*3,start:d,end:d,progress:0,unscheduled:!0},{id:`flooring`,text:`Floor Coverings`,parent:`fitout`,type:`task`,scheduleMode:`auto`,duration:l*2,start:d,end:d,progress:0}],links:[{id:`l1`,source:`formwork`,target:`pour`,type:`FS`,lag:0},{id:`l2`,source:`pour`,target:`strip`,type:`FS`,lag:0},{id:`l3`,source:`strip`,target:`ms-slab`,type:`FS`,lag:0},{id:`l4`,source:`ms-slab`,target:`framing`,type:`FS`,lag:0},{id:`l5`,source:`framing`,target:`flooring`,type:`FS`,lag:0}]},p={title:`Features/Split + Unscheduled Tasks`,component:n,parameters:{docs:{description:{component:`
Demonstrates ADR-007 additions: split tasks and unscheduled tasks.

**Split task:** "Concrete Pour — Slab A" is rendered as two bar segments
with a connector across the weather-day gap. SVAR renders splits natively
(\`splitTasks: true\` on IConfig; \`segments[]\` on the ITask).

**Unscheduled task:** "PC Items — Client Selections" has no committed dates
(client hasn't selected finishes). It appears in the grid but not the timeline.
SVAR renders these natively (\`unscheduledTasks: true\` on IConfig; \`unscheduled: true\`
on the ITask).

Both are excluded from the CPM forward/backward pass per ADR-005 (engine
always runs; unscheduled tasks are inputs the engine skips).
        `}}}},m={args:{project:f,height:480}},h={render:()=>{let{project:e,enqueue:i,commit:a}=r(f);return(0,s.jsxs)(`div`,{children:[(0,s.jsxs)(`div`,{style:{display:`flex`,gap:8,padding:`8px 0`,flexWrap:`wrap`},children:[(0,s.jsx)(`button`,{type:`button`,onClick:()=>{i(o(`pc-items`,!1)),a(`Schedule PC Items`)},children:`Schedule PC Items`}),(0,s.jsx)(`button`,{type:`button`,onClick:()=>{i(o(`pc-items`,!0)),a(`Unschedule PC Items`)},children:`Unschedule PC Items`}),(0,s.jsx)(`button`,{type:`button`,onClick:()=>{i(t(`pour`,[])),a(`Clear pour split`)},children:`Clear pour split`})]}),(0,s.jsx)(n,{project:e,height:480,editMode:!0})]})}},m.parameters={...m.parameters,docs:{...m.parameters?.docs,source:{originalSource:`{
  args: {
    project: splitPourProject,
    height: 480
  }
}`,...m.parameters?.docs?.source},description:{story:`Read-only view showing the split pour + unscheduled PC items.`,...m.parameters?.docs?.description}}},h.parameters={...h.parameters,docs:{...h.parameters?.docs,source:{originalSource:`{
  render: () => {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const {
      project,
      enqueue,
      commit
    } = useEditableProject(splitPourProject);
    const handleSchedulePcItems = () => {
      enqueue(setUnscheduled('pc-items', false));
      commit('Schedule PC Items');
    };
    const handleUnschedulePcItems = () => {
      enqueue(setUnscheduled('pc-items', true));
      commit('Unschedule PC Items');
    };
    const handleClearSplit = () => {
      enqueue(splitTask('pour', []));
      commit('Clear pour split');
    };
    return <div>
        <div style={{
        display: 'flex',
        gap: 8,
        padding: '8px 0',
        flexWrap: 'wrap'
      }}>
          <button type="button" onClick={handleSchedulePcItems}>
            Schedule PC Items
          </button>
          <button type="button" onClick={handleUnschedulePcItems}>
            Unschedule PC Items
          </button>
          <button type="button" onClick={handleClearSplit}>
            Clear pour split
          </button>
        </div>
        <Gantt project={project} height={480} editMode />
      </div>;
  }
}`,...h.parameters?.docs?.source},description:{story:`Editable view — use the factories to toggle states.`,...h.parameters?.docs?.description}}},g=[`ReadOnly`,`Editable`]}))();export{h as Editable,m as ReadOnly,g as __namedExportsOrder,p as default};