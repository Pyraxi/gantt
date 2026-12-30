import{i as e}from"./preload-helper-Cs4UwXAW.js";import{n as t,t as n,w as r}from"./dist-Cbh83qna.js";var i,a,o,s,c,l,u,d,f,p,m,h,g,_,v,y;e((()=>{n(),i=r(),a=540,o={startMinutes:480,endMinutes:1020},s={title:`Chrome`,component:t,args:{project:{start:new Date(2026,0,5,8,0),defaultCalendarId:`std`,calendars:[{id:`std`,name:`M-F 8-5`,workWeek:[[],[o],[o],[o],[o],[o],[]],exceptions:[]}],resources:[],baselines:[],assignments:[],tasks:[{id:`phase1`,text:`Phase 1 — Substructure`,type:`summary`,scheduleMode:`auto`,duration:0,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:0,open:!0},{id:`site`,text:`Site clearing`,type:`task`,parent:`phase1`,scheduleMode:`auto`,duration:3*a,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:100},{id:`foundation`,text:`Foundation pour`,type:`task`,parent:`phase1`,scheduleMode:`auto`,duration:4*a,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:60},{id:`phase2`,text:`Phase 2 — Superstructure`,type:`summary`,scheduleMode:`auto`,duration:0,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:0,open:!0},{id:`framing`,text:`Framing`,type:`task`,parent:`phase2`,scheduleMode:`auto`,duration:5*a,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:0},{id:`roofing`,text:`Roofing`,type:`task`,parent:`phase2`,scheduleMode:`auto`,duration:3*a,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:0}],links:[{id:`l1`,source:`site`,target:`foundation`,type:`FS`,lag:0},{id:`l2`,source:`foundation`,target:`framing`,type:`FS`,lag:0},{id:`l3`,source:`framing`,target:`roofing`,type:`FS`,lag:0}]},height:400}},c={name:`Zoom (scroll-wheel, day/week/month)`,args:{zoom:{levels:[`day`,`week`,`month`],default:`week`}}},l={name:`Zoom (all 6 levels: hour → year)`,args:{zoom:{levels:[`hour`,`day`,`week`,`month`,`quarter`,`year`],default:`month`}}},u={name:`Tooltip (custom render)`,args:{tooltip:e=>(0,i.jsxs)(`div`,{style:{background:`#1e293b`,color:`#f8fafc`,borderRadius:6,padding:`8px 12px`,fontSize:12,maxWidth:220},children:[(0,i.jsx)(`strong`,{style:{display:`block`,marginBottom:4},children:e.text}),(0,i.jsxs)(`span`,{children:[`Start: `,e.start.toLocaleDateString()]}),(0,i.jsx)(`br`,{}),(0,i.jsxs)(`span`,{children:[`End: `,e.end.toLocaleDateString()]}),e.computed?.isCritical&&(0,i.jsx)(`span`,{style:{display:`block`,marginTop:4,color:`#fca5a5`,fontWeight:700},children:`⚠ Critical path`})]})}},d={name:`Editor (SVAR defaults — double-click task)`,args:{editor:!0}},f={name:`Editor (custom fields)`,args:{editor:{fields:[{key:`text`,label:`Task name`,comp:`text`,required:!0},{key:`start`,label:`Start date`,comp:`date`},{key:`duration`,label:`Duration (days)`,comp:`counter`},{key:`progress`,label:`Progress %`,comp:`slider`}],placement:`modal`}}},p={name:`Context Menu (right-click, SVAR defaults)`,args:{contextMenu:!0}},m={name:`Context Menu (custom items)`,args:{contextMenu:{items:[{id:`edit`,text:`Edit task`,icon:`wxi-edit`},{separator:!0},{id:`delete`,text:`Delete task`,icon:`wxi-delete`}]}}},h={name:`Toolbar (SVAR defaults — add/undo/redo)`,args:{toolbar:!0,height:450}},g={name:`Toolbar (custom buttons)`,args:{height:450,toolbar:{items:[{id:`export-pdf`,text:`Export PDF`,icon:`wxi-download`},{id:`export-xlsx`,text:`Export Excel`,icon:`wxi-download`}]}}},_={name:`Locale override (German toolbar/menu labels)`,args:{toolbar:!0,contextMenu:!0,height:450,locale:{gantt:{"Add task":`Aufgabe hinzufügen`,Save:`Speichern`,Delete:`Löschen`,Cancel:`Abbrechen`,"Task name":`Aufgabenname`}}}},v={name:`All chrome: zoom + toolbar + contextMenu + editor + tooltip`,args:{height:450,zoom:{levels:[`day`,`week`,`month`],default:`week`},toolbar:!0,contextMenu:!0,editor:!0,tooltip:e=>(0,i.jsx)(`div`,{style:{padding:`6px 10px`,background:`#0f172a`,color:`#fff`,borderRadius:4,fontSize:12},children:e.text})}},c.parameters={...c.parameters,docs:{...c.parameters?.docs,source:{originalSource:`{
  name: 'Zoom (scroll-wheel, day/week/month)',
  args: {
    zoom: {
      levels: ['day', 'week', 'month'],
      default: 'week'
    } satisfies GanttZoomConfig
  }
}`,...c.parameters?.docs?.source}}},l.parameters={...l.parameters,docs:{...l.parameters?.docs,source:{originalSource:`{
  name: 'Zoom (all 6 levels: hour → year)',
  args: {
    zoom: {
      levels: ['hour', 'day', 'week', 'month', 'quarter', 'year'],
      default: 'month'
    } satisfies GanttZoomConfig
  }
}`,...l.parameters?.docs?.source}}},u.parameters={...u.parameters,docs:{...u.parameters?.docs,source:{originalSource:`{
  name: 'Tooltip (custom render)',
  args: {
    tooltip: task => <div style={{
      background: '#1e293b',
      color: '#f8fafc',
      borderRadius: 6,
      padding: '8px 12px',
      fontSize: 12,
      maxWidth: 220
    }}>
        <strong style={{
        display: 'block',
        marginBottom: 4
      }}>{task.text}</strong>
        <span>Start: {task.start.toLocaleDateString()}</span>
        <br />
        <span>End: {task.end.toLocaleDateString()}</span>
        {task.computed?.isCritical && <span style={{
        display: 'block',
        marginTop: 4,
        color: '#fca5a5',
        fontWeight: 700
      }}>
            ⚠ Critical path
          </span>}
      </div>
  }
}`,...u.parameters?.docs?.source}}},d.parameters={...d.parameters,docs:{...d.parameters?.docs,source:{originalSource:`{
  name: 'Editor (SVAR defaults — double-click task)',
  args: {
    editor: true
  }
}`,...d.parameters?.docs?.source}}},f.parameters={...f.parameters,docs:{...f.parameters?.docs,source:{originalSource:`{
  name: 'Editor (custom fields)',
  args: {
    editor: {
      fields: [{
        key: 'text',
        label: 'Task name',
        comp: 'text',
        required: true
      }, {
        key: 'start',
        label: 'Start date',
        comp: 'date'
      }, {
        key: 'duration',
        label: 'Duration (days)',
        comp: 'counter'
      }, {
        key: 'progress',
        label: 'Progress %',
        comp: 'slider'
      }],
      placement: 'modal'
    } satisfies GanttEditorConfig
  }
}`,...f.parameters?.docs?.source}}},p.parameters={...p.parameters,docs:{...p.parameters?.docs,source:{originalSource:`{
  name: 'Context Menu (right-click, SVAR defaults)',
  args: {
    contextMenu: true
  }
}`,...p.parameters?.docs?.source}}},m.parameters={...m.parameters,docs:{...m.parameters?.docs,source:{originalSource:`{
  name: 'Context Menu (custom items)',
  args: {
    contextMenu: {
      items: [{
        id: 'edit',
        text: 'Edit task',
        icon: 'wxi-edit'
      }, {
        separator: true
      }, {
        id: 'delete',
        text: 'Delete task',
        icon: 'wxi-delete'
      }]
    } satisfies GanttContextMenuConfig
  }
}`,...m.parameters?.docs?.source}}},h.parameters={...h.parameters,docs:{...h.parameters?.docs,source:{originalSource:`{
  name: 'Toolbar (SVAR defaults — add/undo/redo)',
  args: {
    toolbar: true,
    height: 450
  }
}`,...h.parameters?.docs?.source}}},g.parameters={...g.parameters,docs:{...g.parameters?.docs,source:{originalSource:`{
  name: 'Toolbar (custom buttons)',
  args: {
    height: 450,
    toolbar: {
      items: [{
        id: 'export-pdf',
        text: 'Export PDF',
        icon: 'wxi-download'
      }, {
        id: 'export-xlsx',
        text: 'Export Excel',
        icon: 'wxi-download'
      }]
    } satisfies GanttToolbarConfig
  }
}`,...g.parameters?.docs?.source}}},_.parameters={..._.parameters,docs:{..._.parameters?.docs,source:{originalSource:`{
  name: 'Locale override (German toolbar/menu labels)',
  args: {
    toolbar: true,
    contextMenu: true,
    height: 450,
    locale: {
      gantt: {
        'Add task': 'Aufgabe hinzufügen',
        Save: 'Speichern',
        Delete: 'Löschen',
        Cancel: 'Abbrechen',
        'Task name': 'Aufgabenname'
      }
    } satisfies GanttLocaleWords
  }
}`,..._.parameters?.docs?.source}}},v.parameters={...v.parameters,docs:{...v.parameters?.docs,source:{originalSource:`{
  name: 'All chrome: zoom + toolbar + contextMenu + editor + tooltip',
  args: {
    height: 450,
    zoom: {
      levels: ['day', 'week', 'month'],
      default: 'week'
    },
    toolbar: true,
    contextMenu: true,
    editor: true,
    tooltip: task => <div style={{
      padding: '6px 10px',
      background: '#0f172a',
      color: '#fff',
      borderRadius: 4,
      fontSize: 12
    }}>
        {task.text}
      </div>
  }
}`,...v.parameters?.docs?.source}}},y=[`Zoom`,`ZoomAllLevels`,`TooltipCustom`,`EditorDefault`,`EditorCustomFields`,`ContextMenuDefault`,`ContextMenuCustom`,`ToolbarDefault`,`ToolbarCustom`,`LocaleGerman`,`AllChrome`]}))();export{v as AllChrome,m as ContextMenuCustom,p as ContextMenuDefault,f as EditorCustomFields,d as EditorDefault,_ as LocaleGerman,g as ToolbarCustom,h as ToolbarDefault,u as TooltipCustom,c as Zoom,l as ZoomAllLevels,y as __namedExportsOrder,s as default};