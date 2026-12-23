/* daftar engine tests — plain Node, no dependencies. Run: node tests/run-tests.js
   Loads the app's data/engine layer (everything in index.html before the UI section) plus engine.js
   into a vm with in-memory storage, then checks reference numbers for a fixed scenario. */
"use strict";
const fs=require("fs"),vm=require("vm"),assert=require("assert"),path=require("path");
const root=path.join(__dirname,"..");
const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const m=html.match(/<script>\n"use strict";([\s\S]*?)<\/script>/);
assert(m,"main script found");
const prelude=m[1].split("/* ---------- UI plumbing")[0];
assert(prelude.includes("function simulate")===false,"engine moved out of index.html");
const engine=fs.readFileSync(path.join(root,"engine.js"),"utf8");
const store={};
const sb={
  console,setTimeout,clearTimeout,TextEncoder,TextDecoder,
  localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v)},removeItem:k=>{delete store[k]},key:i=>Object.keys(store)[i],get length(){return Object.keys(store).length}},
  navigator:{onLine:true},window:{},toast:()=>{},autoOn:()=>true,fetch:()=>Promise.reject(new Error("offline in tests"))
};
sb.window=sb; vm.createContext(sb);
vm.runInContext(prelude+"\n"+engine,sb,{filename:"app.js"});
const driver=`
S.settings.dailyAvg=200; S.settings.workdays=26; S.settings.incomeMode="plan"; S.startDate=todayStr();
S.items.push({id:"d1",kind:"debt",dtype:"installment",name:"TestDebt",balance:1200,amount:100,day:15,rate:12,start:null});
S.order.push("d1");
const simF=simulate({fund:true});
if(!simF.months.length)throw new Error("no months");
const firstLine=simF.months[0].lines.find(l=>l.item==="d1");
if(!firstLine)throw new Error("first month has no payment line for the debt");
if(simF.payoff["d1"]!==ymOf(todayStr()))throw new Error("fund should close the 1200 debt in month 1, got "+simF.payoff["d1"]);
const sim0=simulate({fund:false});
const off=mBetween(ymOf(todayStr()),sim0.payoff["d1"]||"");
if(!(off>=11&&off<=18))throw new Error("installments-only payoff offset out of range: "+off);
S.reserves.push({id:"r1",date:todayStr(),amount:5000,kind:"in",purpose:FUND});
SIM=simulate({fund:true});
const rank=scoreAll(1000);
if(rank.length!==1||rank[0].score<0||rank[0].score>100)throw new Error("scoreAll bad rank");
const adv=advise();
if(!adv||adv.type!=="close"||adv.it.id!=="d1")throw new Error("advise should propose closing d1");
autoRun();
const ics=buildICS();
if(!ics.includes("BEGIN:VCALENDAR")||!ics.includes("VALARM"))throw new Error("ICS broken");
const sc1=extractScan("TOTAL 123.45\\nDate: 2026-12-01");
if(sc1.amount!==123.45||sc1.date!=="2026-12-01")throw new Error("extractScan EN failed: "+JSON.stringify(sc1));
const sc2=extractScan("15/03/2026 المجموع 40.00 و 99.99");
if(sc2.amount!==40||sc2.date!=="2026-03-15")throw new Error("extractScan AR failed: "+JSON.stringify(sc2));
const spec={sadadUpdate:"chan-test-1",entries:{"2026-12-20":{inc:250,fuel:30,food:10,other:0,hrs:8}}};
if(!applyChannelSpec(spec))throw new Error("channel spec not applied");
if(!S.entries["2026-12-20"]||S.entries["2026-12-20"].inc!==250)throw new Error("channel entry missing");
if(applyChannelSpec(spec))throw new Error("same ref applied twice");
if(applyChannelSpec({sadadUpdate:"chan-test-1",entries:{"2026-12-20":{inc:999}}}))throw new Error("dup ref with new payload applied");
if(S.entries["2026-12-20"].inc!==250)throw new Error("entry mutated by duplicate ref");
const pv=parseVoice("دخل 300 بنزين 40 أكل 15");
if(pv.inc!==300||pv.fuel!==40||pv.food!==15)throw new Error("parseVoice broken: "+JSON.stringify(pv));
"OK"`;
const out=vm.runInContext(driver,sb,{filename:"driver.js"});
assert.strictEqual(out,"OK");
console.log("ALL TESTS PASS: simulate fund-close month 1, installments payoff window, scoreAll range, advise=close, autoRun, ICS, parseVoice, channel entries idempotent, OCR extract");
