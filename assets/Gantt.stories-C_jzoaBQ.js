import{i as e}from"./preload-helper-Cs4UwXAW.js";import{b as t,l as n,n as r,t as i,w as a}from"./dist-Cbh83qna.js";function o(){let e=n(t(f),0,{name:`Original contract programme`});return t({...e,tasks:e.tasks.map(e=>e.id===`foundation`?{...e,duration:6*u}:e.id===`cure`?{...e,duration:4*u}:e)})}function s(){let e=n(t(f),0,{name:`Original contract programme`,capturedAt:new Date(2026,0,5,8,0)}),r=n(t({...e,tasks:e.tasks.map(e=>e.id===`foundation`?{...e,duration:5*u}:e)}),1,{name:`Variation 1 reprogramme`,capturedAt:new Date(2026,0,12,8,0)});return t({...r,tasks:r.tasks.map(e=>e.id===`cure`?{...e,duration:4*u}:e)})}var c,l,u,d,f,p,m,h,g,_,v,y,b,x,S,C,w,T,E,D,O,k;e((()=>{i(),c=a(),l={startMinutes:480,endMinutes:1020},u=540,d={id:`std`,name:`Standard M-F 8-5`,workWeek:[[],[l],[l],[l],[l],[l],[]],exceptions:[]},f={start:new Date(2026,0,5,8,0),end:new Date(2026,0,23,17,0),defaultCalendarId:`std`,calendars:[d],resources:[],baselines:[],assignments:[],tasks:[{id:`site`,text:`Site preparation`,type:`task`,scheduleMode:`auto`,duration:3*u,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:100},{id:`foundation`,text:`Foundation pour`,type:`task`,scheduleMode:`auto`,duration:4*u,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:60},{id:`cure`,text:`Concrete cure`,type:`task`,scheduleMode:`auto`,duration:3*u,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:0},{id:`framing`,text:`Framing`,type:`task`,scheduleMode:`auto`,duration:5*u,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:0},{id:`roof`,text:`Roof on`,type:`task`,scheduleMode:`auto`,duration:2*u,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:0},{id:`inspection`,text:`Council inspection`,type:`milestone`,scheduleMode:`auto`,duration:0,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:0}],links:[{id:`site-foundation`,source:`site`,target:`foundation`,type:`FS`,lag:0},{id:`foundation-cure`,source:`foundation`,target:`cure`,type:`FS`,lag:0},{id:`cure-framing`,source:`cure`,target:`framing`,type:`FS`,lag:0},{id:`framing-roof`,source:`framing`,target:`roof`,type:`FS`,lag:0},{id:`roof-inspection`,source:`roof`,target:`inspection`,type:`FS`,lag:0}]},p={...f,tasks:[{id:`foundation-phase`,text:`Foundation phase`,type:`summary`,scheduleMode:`auto`,duration:0,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:0},{id:`frame-phase`,text:`Frame & roof phase`,type:`summary`,scheduleMode:`auto`,duration:0,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:0},...f.tasks.map((e,t)=>({...e,parent:t<3?`foundation-phase`:`frame-phase`}))]},m=o(),h=s(),g={site:`Earthworks`,foundation:`Concrete`,cure:`Concrete`,framing:`Carpentry`,roof:`Roofing`,inspection:`Council`},_=Object.fromEntries(f.tasks.map((e,t)=>[e.id,`1.${t+1}`])),v=[{id:`wbs`,header:`WBS`,width:60,align:`center`,render:({task:e})=>(0,c.jsx)(`span`,{style:{fontFamily:`monospace`,fontSize:11},children:_[String(e.id)]??`—`})},{id:`trade`,header:`Trade`,width:100,align:`left`,render:({task:e})=>(0,c.jsx)(`span`,{style:{fontSize:12},children:g[String(e.id)]??`—`})},{id:`pct`,header:`% Done`,width:70,align:`center`,render:({task:e})=>(0,c.jsxs)(`span`,{style:{fontSize:12,fontWeight:600},children:[e.progress,`%`]})}],y={title:`Gantt/Construction project`,component:r,parameters:{layout:`fullscreen`}},b={name:`NZ residential build — tight finish + critical path`,args:{project:f,height:500,markers:[{start:new Date(2026,0,14,12,0),text:`Today (demo)`,variant:`today`},{start:new Date(2026,0,23,17,0),text:`Handover`,variant:`milestone`}]}},x={name:`Summary phases with collapse/expand`,args:{project:p,height:500,markers:[{start:new Date(2026,0,14,12,0),text:`Today (demo)`,variant:`today`}]}},S={name:`Variation-claim view — baseline 0 vs drifted schedule`,args:{project:m,height:500,baselineIndex:0,markers:[{start:new Date(2026,0,14,12,0),text:`Today (demo)`,variant:`today`}]}},C={name:`Multi-baseline — B0 (original) + B1 (agreed reprogramme)`,args:{project:h,height:600,baselineIndices:[0,1],markers:[{start:new Date(2026,0,14,12,0),text:`Today (demo)`,variant:`today`}]}},w={name:`Custom columns — WBS + trade package + % complete`,args:{project:f,height:500,cellWidth:48,columns:v,markers:[{start:new Date(2026,0,14,12,0),text:`Today (demo)`,variant:`today`},{start:new Date(2026,0,23,17,0),text:`Handover`,variant:`milestone`}]}},T=(e,t,n,r,i)=>({id:e,text:t,type:`task`,scheduleMode:`auto`,duration:n*u,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:r,parent:i}),E=(e,t)=>({id:e,text:t,type:`summary`,scheduleMode:`auto`,duration:0,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:0,open:!0}),D={start:new Date(2026,0,5,8,0),defaultCalendarId:`std`,calendars:[d],resources:[],baselines:[],assignments:[],tasks:[E(`struct`,`Structure`),T(`site`,`Site establishment`,3,100,`struct`),T(`found`,`Foundations`,6,70,`struct`),T(`super`,`Superstructure`,8,20,`struct`),T(`roof`,`Roof & weathertight`,4,0,`struct`),E(`fit`,`Services & fit-out`),T(`svc`,`Services rough-in`,5,40,`fit`),T(`intr`,`Interior fit-out`,6,0,`fit`),{id:`pc`,text:`Practical completion`,type:`milestone`,scheduleMode:`auto`,duration:0,start:new Date(2026,0,5),end:new Date(2026,0,5),progress:0}],links:[{id:`l1`,source:`site`,target:`found`,type:`FS`,lag:0},{id:`l2`,source:`found`,target:`super`,type:`FS`,lag:0},{id:`l3`,source:`super`,target:`roof`,type:`FS`,lag:0},{id:`l4`,source:`found`,target:`svc`,type:`FS`,lag:0},{id:`l5`,source:`svc`,target:`intr`,type:`FS`,lag:0},{id:`l6`,source:`roof`,target:`pc`,type:`FS`,lag:0},{id:`l7`,source:`intr`,target:`pc`,type:`FS`,lag:0}]},O={name:`Mixed criticality — calm blue tasks + red critical path + two-tone progress`,args:{project:D,height:420,markers:[{start:new Date(2026,0,14,12,0),text:`Today (demo)`,variant:`today`}]}},b.parameters={...b.parameters,docs:{...b.parameters?.docs,source:{originalSource:`{
  name: 'NZ residential build — tight finish + critical path',
  args: {
    project: residentialProject,
    height: 500,
    markers: [{
      start: new Date(2026, 0, 14, 12, 0),
      text: 'Today (demo)',
      variant: 'today'
    }, {
      start: new Date(2026, 0, 23, 17, 0),
      text: 'Handover',
      variant: 'milestone'
    }]
  }
}`,...b.parameters?.docs?.source}}},x.parameters={...x.parameters,docs:{...x.parameters?.docs,source:{originalSource:`{
  name: 'Summary phases with collapse/expand',
  args: {
    project: hierarchicalProject,
    height: 500,
    markers: [{
      start: new Date(2026, 0, 14, 12, 0),
      text: 'Today (demo)',
      variant: 'today'
    }]
  }
}`,...x.parameters?.docs?.source}}},S.parameters={...S.parameters,docs:{...S.parameters?.docs,source:{originalSource:`{
  name: 'Variation-claim view — baseline 0 vs drifted schedule',
  args: {
    project: variationProject,
    height: 500,
    baselineIndex: 0,
    markers: [{
      start: new Date(2026, 0, 14, 12, 0),
      text: 'Today (demo)',
      variant: 'today'
    }]
  }
}`,...S.parameters?.docs?.source}}},C.parameters={...C.parameters,docs:{...C.parameters?.docs,source:{originalSource:`{
  name: 'Multi-baseline — B0 (original) + B1 (agreed reprogramme)',
  args: {
    project: multiBaselineProject,
    height: 600,
    baselineIndices: [0, 1],
    markers: [{
      start: new Date(2026, 0, 14, 12, 0),
      text: 'Today (demo)',
      variant: 'today'
    }]
  }
}`,...C.parameters?.docs?.source}}},w.parameters={...w.parameters,docs:{...w.parameters?.docs,source:{originalSource:`{
  name: 'Custom columns — WBS + trade package + % complete',
  args: {
    project: residentialProject,
    height: 500,
    cellWidth: 48,
    columns: customColumns,
    markers: [{
      start: new Date(2026, 0, 14, 12, 0),
      text: 'Today (demo)',
      variant: 'today'
    }, {
      start: new Date(2026, 0, 23, 17, 0),
      text: 'Handover',
      variant: 'milestone'
    }]
  }
}`,...w.parameters?.docs?.source}}},O.parameters={...O.parameters,docs:{...O.parameters?.docs,source:{originalSource:`{
  name: 'Mixed criticality — calm blue tasks + red critical path + two-tone progress',
  args: {
    project: mixedProject,
    height: 420,
    markers: [{
      start: new Date(2026, 0, 14, 12, 0),
      text: 'Today (demo)',
      variant: 'today'
    }]
  }
}`,...O.parameters?.docs?.source}}},k=[`ResidentialBuild`,`WithHierarchy`,`WithBaselineVariance`,`MultiBaselineVariation`,`WithCustomColumns`,`MixedCriticality`]}))();export{O as MixedCriticality,C as MultiBaselineVariation,b as ResidentialBuild,S as WithBaselineVariance,w as WithCustomColumns,x as WithHierarchy,k as __namedExportsOrder,y as default};