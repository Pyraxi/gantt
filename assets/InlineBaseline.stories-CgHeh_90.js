import{i as e}from"./preload-helper-Cs4UwXAW.js";import{b as t,l as n,n as r,t as i,w as a}from"./dist-Cbh83qna.js";import{n as o,t as s}from"./commercial-fitout-BaDuACge.js";function c({mode:e}){return(0,l.jsx)(`div`,{style:{height:`100vh`},children:(0,l.jsx)(r,{project:u,height:`100%`,baselineIndices:[0],showBaselineBars:!0,baselineRender:e})})}var l,u,d,f,p,m;e((()=>{i(),o(),l=a(),u=(()=>{let e=n(t(s),0,{name:`Original programme`}),r=1440*60*1e3,i=e.tasks.map((e,t)=>t%4==0&&e.type===`task`?{...e,scheduleMode:`manual`,start:new Date(e.start.getTime()+3*r),end:new Date(e.end.getTime()+3*r)}:e);return{...e,tasks:i}})(),d={title:`Gantt/Inline baseline`,component:c,parameters:{layout:`fullscreen`}},f={args:{mode:`inline`}},p={args:{mode:`row`}},f.parameters={...f.parameters,docs:{...f.parameters?.docs,source:{originalSource:`{
  args: {
    mode: 'inline'
  }
}`,...f.parameters?.docs?.source}}},p.parameters={...p.parameters,docs:{...p.parameters?.docs,source:{originalSource:`{
  args: {
    mode: 'row'
  }
}`,...p.parameters?.docs?.source}}},m=[`Inline`,`Row`]}))();export{f as Inline,p as Row,m as __namedExportsOrder,d as default};