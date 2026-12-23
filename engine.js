"use strict";
/* daftar engine — the pure plan mathematics, split out of index.html in v3.5 so it can be tested on its own.
   These functions use the app globals (S, helpers, consts) declared in index.html; they are loaded before the
   main script and only ever called after it has run. tests/run-tests.js exercises them in Node. */

function simulate(o){
  o=o||{};
  const t=todayStr(),cur=ymOf(t),start0=ymOf(S.startDate),F=S.settings.fund||{},keep=num(F.keep),r=o.rate||useActual();
  const queue=S.order.map(byId).filter(it=>it&&inQueue(it));
  const pIdx=id=>{const i=S.order.indexOf(id);return i<0?99:i};
  const bal={},reg={};
  S.items.filter(isDebt).forEach(i=>{bal[i.id]=curBal(i);reg[i.id]=S.payments.filter(p=>p.item===i.id&&p.ptype!=="exceptional").length});
  if(o.fund)S.items.filter(isGoal).forEach(g=>{bal[g.id]=goalLeft(g)});
  const payoff={};Object.keys(bal).forEach(id=>{if(bal[id]<=0.5)payoff[id]="done"});
  const mk=(it,kind,amount,date,fy,extra)=>Object.assign({item:it.id,name:it.name,kind,amount:Math.round(amount*100)/100,date,for:fy,ov:!!ovOf(it.id,fy)},extra||{});
  /* anything from earlier months that was never paid comes forward as overdue */
  const overdue=[];
  for(let ym=start0;ym<cur;ym=addM(ym,1)){
    for(const it of S.items){
      if(it.kind==="bill"){if(it.fromDaily)continue;if(!billActive(it,ym)&&!ovOf(it.id,ym))continue;const rr=plannedFor(it,ym)-paidIn(it.id,ym);if(rr>0.5)overdue.push(mk(it,"bill",rr,dateIn(ym,dayFor(it,ym)),ym))}
      else if(isDebt(it)&&!isPersonal(it)&&bal[it.id]>0.5){const rr=Math.min(bal[it.id],plannedFor(it,ym)-paidIn(it.id,ym));if(rr>0.5)overdue.push(mk(it,"min",rr,dateIn(ym,dayFor(it,ym)),ym))}}}
  const months=[],events=[];let carry=freeCash(),fund=o.fund?fundBal():0;
  const lastPlanned=S.planned.map(p=>ymOf(p.date)).sort().pop()||cur;
  for(let k=0;k<240;k++){
    const ym=addM(cur,k),first=k===0;
    const income=(first?remainingIncome(r):incomeFor(ym,r))+(o.noExtra?0:extraDue(ym));
    const open=carry,fundOpen=fund;let avail=carry+income;
    const lines=first?overdue.map(x=>({...x})):[];
    /* interest grows each balance before that month's payments */
    let interest=0;const frac=first?Math.max(0,daysLeftNow())/dim(ym):1;
    for(const it of S.items){if(!isDebt(it)||isPersonal(it))continue;const rt=num(it.rate);if(rt>0&&bal[it.id]>0.5){const x=bal[it.id]*rt/1200*frac;bal[it.id]+=x;interest+=x}}
    if(taxOn(ym)){const amt=income*num(taxCfg().pct)/100+(first?taxShort():0);if(amt>0.5)lines.push({item:"@tax",name:TAX,kind:"tax",amount:Math.round(amt*100)/100,date:dateIn(ym,31),for:ym,ov:false})}
    for(const it of S.items){
      if(it.kind!=="bill")continue;
      const ov=ovOf(it.id,ym);if(!billActive(it,ym)&&!(ov&&ov.amount))continue;
      const spent=paidIn(it.id,ym),amt=Math.max(0,plannedFor(it,ym)-spent);
      if(it.fromDaily){lines.push(mk(it,"budget",amt,dateIn(ym,31),ym,{spent,budget:plannedFor(it,ym)}));continue}
      if(amt>0.5||(ov&&ov.amount===0&&defaultPlanned(it,ym)>0))lines.push(mk(it,"bill",amt,dateIn(ym,dayFor(it,ym)),ym,{skipped:amt<=0.5}))}
    for(const it of S.items.filter(isDebt)){
      const id=it.id;if(bal[id]<=0.5)continue;
      if(isPersonal(it)){const dueYm=ymOf(it.due||dateIn(cur,28));if(dueYm===ym||(first&&dueYm<cur))lines.push(mk(it,"full",bal[id],it.due,dueYm));continue}
      const ov=ovOf(id,ym),amt=Math.min(bal[id],Math.max(0,plannedFor(it,ym)-paidIn(id,ym)));
      const sd=amt>0.5?partsOf(it,ym):[];
      if(sd.length){let left=amt;const parts=[];for(let i=sd.length-1;i>=0;i--){const x=Math.min(sd[i].amount,left);left-=x;if(x>0.5)parts.unshift(mk(it,"min",x,sd[i].date,ym,{orig:sd[i].orig,moved:!!sd[i].moved}))}parts.forEach(x=>lines.push(x))}
      else if(amt>0.5||(ov&&ov.amount===0&&defaultPlanned(it,ym)>0))lines.push(mk(it,"min",amt,dateIn(ym,dayFor(it,ym)),ym,{skipped:amt<=0.5}))}
    S.planned.forEach(p=>{const it=byId(p.item);if(!it||bal[it.id]<=0.5)return;const pm=ymOf(p.date);if(pm===ym||(first&&pm<cur))lines.push(mk(it,"exc",Math.min(num(p.amount),bal[it.id]),p.date,pm,{pid:p.id}))});
    const kindRank={bill:0,full:1,min:2,exc:3,budget:4,tax:5};
    lines.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:(kindRank[a.kind]-kindRank[b.kind])||(pIdx(a.item)-pIdx(b.item)));
    for(const l of lines){
      if(l.skipped)continue;
      l.short=Math.max(0,l.amount-Math.max(0,avail));avail-=l.amount;
      if(l.kind!=="bill"&&l.kind!=="budget"&&l.kind!=="tax"){
        const was=bal[l.item];bal[l.item]=Math.max(0,bal[l.item]-l.amount);l.balAfter=bal[l.item];
        if(l.kind==="min"){reg[l.item]++;l.no=reg[l.item]}
        if(was>0.5&&bal[l.item]<=0.5){const it=byId(l.item);events.push({ym,id:l.item,name:l.name,amount:l.amount,type:isPersonal(it)?"personal":"natural",freed:isPersonal(it)?0:num(it.amount)})}}}
    let draw=0,toFund=0;
    if(o.fund){
      if(avail<0&&fund>0){draw=Math.min(fund,-avail);fund-=draw;avail+=draw}
      if(avail>0){toFund=avail;fund+=avail;avail=0}
      const cd=first&&dDay(t)>num(F.day||28)?t:dateIn(ym,F.day||28);
      for(const it of queue){
        if(bal[it.id]<=0.5)continue;
        const room=fund-keep,full=bal[it.id],st=isDebt(it)?settleOf(it):0,need=st&&st<full?st:full;let x;
        if(F.mode==="chunk"&&room<need-0.5){if(room<Math.max(1,num(F.chunk)))break;x=Math.min(room,need)}
        else{if(room<need-0.5)break;x=need}
        x=Math.round(x*100)/100;fund-=x;bal[it.id]=x>=need-0.5?0:Math.max(0,full-x);
        const closed=bal[it.id]<=0.5;
        lines.push(mk(it,isGoal(it)?"goal":closed?"close":"lump",x,cd,ym,{balAfter:bal[it.id],fundAfter:fund,short:0}));
        if(closed)events.push({ym,id:it.id,name:it.name,amount:x,type:isGoal(it)?"goal":"close",save:isSave(it),freed:isDebt(it)?num(it.amount):0});
        if(!closed)break}}
    Object.keys(bal).forEach(id=>{if(bal[id]<=0.5&&!payoff[id])payoff[id]=ym});
    months.push({ym,income,open,fundOpen,lines,end:avail,toFund,draw,fund,interest,short:sum(lines,l=>l.short||0),bal:{...bal}});
    carry=avail;
    const pending=Object.keys(bal).some(id=>{const it=byId(id);if(!it||bal[id]<=0.5)return false;if(o.fund)return true;return isPersonal(it)||num(it.amount)>0});
    if(k>=1&&!pending&&ym>=lastPlanned)break}
  const total={};months.forEach(m=>m.lines.forEach(l=>{if(l.kind==="min"&&l.no)total[l.item]=l.no}));
  const closeYm={};events.forEach(e=>{if(e.type==="close")closeYm[e.id]=e.ym});
  months.forEach(m=>m.lines.forEach(l=>{if(l.kind==="min"&&l.no){l.total=total[l.item];l.thenClose=closeYm[l.item]||null}}));
  return{months,payoff,events,closeYm}}

function scoreAll(room){
  const debtsLeft=S.items.some(d=>isDebt(d)&&curBal(d)>0.5);
  const t=todayStr(),list=S.order.map(byId).filter(it=>it&&(isDebt(it)||isGoal(it))&&curBal(it)>0.5&&!(isSave(it)&&debtsLeft)),n=list.length;
  const odBy={};(SIM.months[0]?.lines||[]).forEach(l=>{if(l.kind==="min"&&!l.skipped&&l.date<t&&!odBy[l.item])odBy[l.item]=l});
  return list.map((it,i)=>{
    const bal=curBal(it),st=settleOf(it),need=st||bal,cov=Math.min(1,room/need),r=riskOf(it),od=odBy[it.id],why=[],inst=isDebt(it)&&!isPersonal(it);
    let sc=cov*cov*25;why.push(cov>=0.999?(st?"الصندوق يكفي التسوية":"الصندوق يقفله كامل"):cov>=0.85?"الصندوق قريب يقفله ("+Math.round(cov*100)+"%)":"الصندوق يغطي "+Math.round(cov*100)+"% منه");
    sc+=(r-1)/2*15;if(isDebt(it))why.push("خطورة "+RISKN[r]);
    if(inst&&legalOf(it)){sc+=15;why.push("إنذار قانوني/تحصيل")}
    const d=inst?deadOf(it):"";if(d){const k=diffDays(t,d);sc+=k<=7?10:k<=30?6:k<=90?3:1;why.push(k<0?"فات الموعد النهائي":"موعد نهائي "+dLabel(d))}
    if(isGoal(it)){sc+=8;why.push("هدف")}
    else if(isPersonal(it)){sc+=15;why.push("دين شخصي بدون أقساط")}
    else if(od){sc+=15;why.push("قسط متأخر")}
    else if(!agreedOf(it)){sc+=12;why.push("بدون اتفاقية")}
    else why.push("اتفاقية أقساط ماشية");
    if(st){sc+=Math.min(1,(bal-st)/bal*2)*8;why.push("تسوية توفّر "+money(bal-st))}
    sc+=n>1?(1-i/(n-1))*5:5;
    const fr=inst?num(it.amount):0;if(fr>0){sc+=Math.min(1,fr/need*12)*4;why.push("يحرر "+money(fr)+" بالشهر")}
    const rate=num(it.rate);if(rate>0){sc+=Math.min(1,rate/25)*3;why.push("فائدته تكلفك "+money(bal*rate/1200)+" بالشهر")}
    return{it,bal,need,st,score:Math.round(sc),why,od,closable:need<=room+0.5}}).sort((x,y)=>y.score-x.score)}
function advise(){
  const fb=fundBal(),room=Math.floor(fb-keepAmt());if(room<1||!SIM)return null;
  const rank=scoreAll(room);if(!rank.length)return null;
  const best=rank.filter(x=>!isPersonal(x.it)||x.closable)[0],top=rank[0],F=S.settings.fund||{};
  if(best&&best.closable){const it=best.it;return{type:"close",it,room,rank,amount:best.need,why:"أعلى دين في التقييم ("+best.score+" من 100) والصندوق يكفي "+(isGoal(it)?"له":best.st?"تسويته ("+money(best.st)+" بدل "+money(best.bal)+")":"يقفله كامل")+": "+best.why.slice(1).join("، ")+"."}}
  if(best&&best.od){const l=best.od;return{type:"overdue",it:best.it,room,rank,line:l,amount:Math.min(room,l.amount),why:"عليك قسط متأخر من "+dLabel(l.date)+" ("+best.why.join("، ")+"). غطّه من الصندوق قبل ما يتصعّد."}}
  if(best&&F.mode==="chunk"&&room>=num(F.chunk))return{type:"pay",it:best.it,room,rank,amount:Math.min(room,best.need),why:"وصل الصندوق للمبلغ اللي حددته ("+money(F.chunk)+")، وأعلى دين في التقييم: "+best.why.join("، ")+"."};
  const near=rank.filter(x=>room/x.need>=0.85)[0];
  if(near)return{type:"keep",it:near.it,room,rank,amount:0,why:"الصندوق قريب جداً يقفل "+near.it.name+": ناقصك "+money(near.need-room)+" بس ("+near.why.slice(1).join("، ")+"). خله لين يكمل وتقفله كامل."};
  const nt=nextTarget()||top.it,when=SIM.payoff[nt.id];
  return{type:"keep",it:nt,room,rank,amount:0,why:"المبلغ ما يكفي يقفل أي دين كامل"+(isPersonal(top.it)?" (الأولوية لـ "+top.it.name+" لكنه يندفع كامل فقط)":"")+". الأفضل تخليه يكبر: يقفل "+nt.name+(when&&when!=="done"?" في "+mName(when):"")+" (باقي له "+money(Math.max(0,curBal(nt)-room))+")."}}

function autoRun(){
  const msgs=[],t=todayStr(),cur=ymOf(t);
  if(autoOn("tax")){const x=Math.round(Math.min(taxShort(),Math.max(0,Math.floor(freeCash())))*100)/100;if(x>=1){S.reserves.push({id:uid(),date:t,amount:x,kind:"in",purpose:TAX,auto:true});msgs.push("تجنّب "+money(x)+" للضريبة")}}
  if(autoOn("fund"))for(let g=0;g<36;g++){const ym=decisionYm();if(!ym||ym>=cur)break;const sp=surplusFor(ym);if(sp>0){S.reserves.push({id:uid(),date:t,amount:sp,kind:"in",purpose:FUND,auto:true,note:"فائض "+mName(ym)});msgs.push("تحوّل فائض "+mName(ym)+" ("+money(sp)+") للصندوق")}closeThrough(ym);if(!msgs.length)msgs.push("")}
  if(!msgs.length)return null;
  persist();return msgs.filter(Boolean).join(" · ")}
