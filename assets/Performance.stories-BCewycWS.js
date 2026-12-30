import{i as e}from"./preload-helper-Cs4UwXAW.js";import{n as t,t as n}from"./dist-Cbh83qna.js";function r(e){let{leafCount:t,phases:n}=e,r=[],s=[],c=Math.ceil(t/n),l=0;for(let e=0;e<n;e++){let n=`S${e}`;r.push({id:n,text:`Phase ${e+1}`,type:`summary`,scheduleMode:`auto`,open:!0,duration:0,start:a,end:a,progress:0});let o;for(let e=0;e<c&&l<t;e++,l++){let e=`L${l}`;r.push({id:e,text:`Task ${l}`,parent:n,type:`task`,scheduleMode:`auto`,duration:i,start:a,end:a,progress:0}),o&&s.push({id:`K${l}`,source:o,target:e,type:`FS`,lag:0}),o=e}}return{start:a,defaultCalendarId:`bench`,tasks:r,links:s,resources:[],calendars:[o],baselines:[],assignments:[]}}var i,a,o,s=e((()=>{i=540,a=new Date(2026,0,5,8,0),o={id:`bench`,name:`Bench M-F 8-5`,workWeek:[[],[{startMinutes:480,endMinutes:1020}],[{startMinutes:480,endMinutes:1020}],[{startMinutes:480,endMinutes:1020}],[{startMinutes:480,endMinutes:1020}],[{startMinutes:480,endMinutes:1020}],[]],exceptions:[]}}));function c(){let e=r({leafCount:640,phases:25}),t=e.tasks.filter(e=>e.type===`task`),n=Math.ceil(t.length/25),i=726-e.links.length;for(let r=0;r<i;r++){let i=t[r*7%(t.length-n)],a=t[r*7%(t.length-n)+n];!i||!a||e.links.push({id:`X${r}`,source:i.id,target:a.id,type:r%3==0?`SS`:`FS`,lag:0})}return e}var l=e((()=>{s()})),u,d,f,p,m;e((()=>{s(),n(),l(),u={title:`Performance/Scale`,component:t},d={args:{project:r({leafCount:1e3,phases:20}),height:600}},f={args:{project:r({leafCount:5e3,phases:50}),height:600}},p={args:{project:c(),height:800}},d.parameters={...d.parameters,docs:{...d.parameters?.docs,source:{originalSource:`{
  args: {
    project: generateProject({
      leafCount: 1000,
      phases: 20
    }),
    height: 600
  }
}`,...d.parameters?.docs?.source}}},f.parameters={...f.parameters,docs:{...f.parameters?.docs,source:{originalSource:`{
  args: {
    project: generateProject({
      leafCount: 5000,
      phases: 50
    }),
    height: 600
  }
}`,...f.parameters?.docs?.source}}},p.parameters={...p.parameters,docs:{...p.parameters?.docs,source:{originalSource:`{
  args: {
    project: largeProgrammeScale(),
    height: 800
  }
}`,...p.parameters?.docs?.source}}},m=[`OneThousand`,`FiveThousand`,`LargeProgramme`]}))();export{f as FiveThousand,p as LargeProgramme,d as OneThousand,m as __namedExportsOrder,u as default};