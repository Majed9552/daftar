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

/* ---------- advisor (المرشد): deterministic guidance built only from Majed's own data and his standing
   rules. Pure functions: they read S + the shared helpers and never mutate anything. Every number an
   insight shows carries its derivation in `calc`, so nothing appears from nowhere. The UI renders
   advisorReport(); pushReminders() consumes report.notify for local notifications. ---------- */
const advR2=x=>Math.round((+x||0)*100)/100;
const advNorm=s=>String(s||"").toLowerCase().replace(/[\u064B-\u0652\u0640]/g,"");
/* an item Majed postponed by his own decision (Toyota arrears -> early January) must never be alarmed
   as overdue: the deferral is explicit state when present, and his channel notes carry "بقرار/قرار ماجد" */
function advDeferredOf(x){
  if(!x)return false;
  if(x.state==="deferred")return true;
  if(x.deferredTo||x.newDue||x.decision||x.decisionRef||x.deferred===true)return true;
  return /بقرار|قرار ماجد|مرحّل|مؤجّل|مرحل|مؤجل/.test(String(x.note||""))}
/* one status language for the whole app (the same states the colour system paints):
   paid أخضر · covered أزرق · open برتقالي · upcoming أحمر · overdue أحمر وامض · deferred مؤجل بقرار */
function advStatusOf(x,today){
  /* mirrors the app's one status language (STATUS_META/statusFor in index.html), with one superset:
     deferral is also read from Majed's channel notes ("بقرار ماجد"), because his live December data
     carries the decision in the note. A deferred item is judged ONLY by its new date: shielded before
     it, a live problem after it — never judged by the cancelled old date. */
  const amt=num(x.amount),sa=num(x.setAside),date=x.deferredTo||x.newDue||x.due||x.date||null;
  if(x.state==="closed"||x.paid===true||x.done===true)return{status:"paid",label:"مدفوع ومقفل",date};
  const def=advDeferredOf(x);
  if(def&&(!date||date>=today))return{status:"deferred",label:"مؤجل بقراري",date};
  if(amt>0&&sa>=amt-0.005)return{status:"covered",label:"مغطّى — كاشه موجود",date};
  if(date&&date<today)return{status:"late",label:"متأخر",date};
  if(x.state==="open")return{status:"open",label:"جارٍ تجنيبه",date};
  if(def)return{status:"deferred",label:"مؤجل بقراري",date};
  return{status:"next",label:"قادم",date}}
/* Majed's actual daily pace from his own log: net of the most recent entry days (up to 7, inside the
   last 21 days); falls back to this month's entry days. null when the log is too thin to derive from. */
function advPace(today){
  const days=Object.keys(S.entries||{}).filter(d=>d<=today).sort().reverse();
  const recent=days.filter(d=>diffDays(d,today)<=21).slice(0,7);
  const use=recent.length>=3?recent:days.filter(d=>ymOf(d)===ymOf(today));
  if(use.length<3)return null;
  const total=use.reduce((a,d)=>a+netOf(S.entries[d]),0);
  return{perDay:advR2(total/use.length),days:use.length,total:advR2(total),
    basis:"آخر "+use.length+" أيام مسجلة ("+dLabel(use[use.length-1])+" – "+dLabel(use[0])+"): صافي "+money(total)}}
/* standing rules that belong to one creditor/item, matched on the item's own name tokens + known aliases */
const ADV_ALIASES=[["سكوشيا","scotiabank","سكوشيابنك"],["intact","إن تاكت"],["البنك الوطني","الوطني","national bank"],["تويوتا","toyota"],["الإيجار","الايجار","rent"],["انيتايم","anytime"],["الرخصة","رخصة"]];
function advRulesFor(name){
  const n=advNorm(name),rules=S.rules||[];
  /* alias groups only — free tokens (بنك، دفعة، ديسمبر) are too common and would attach rules to the
     wrong creditor; a rule surfaces for an item only when they share a creditor alias */
  const groups=ADV_ALIASES.filter(g=>g.some(a=>n.includes(advNorm(a))));
  if(!groups.length)return[];
  return rules.filter(r=>{const rn=advNorm(r);
    return groups.some(g=>g.some(a=>rn.includes(advNorm(a))))})}
function advisorReport(opts){
  opts=opts||{};
  const today=opts.today||todayStr(),hour=opts.hour!=null?opts.hour:new Date().getHours();
  const muted=new Set(opts.muted||[]),limit=opts.limit||4,ym=ymOf(today);
  const sp=S.sprint||{},queue=(sp.queue||[]).filter(x=>x.state!=="closed"),upcoming=sp.upcoming||[];
  const pace=advPace(today);
  /* ----- focus: the one open item (else the first not-yet-covered queue item) ----- */
  const openIt=queue.find(x=>x.state==="open")||queue.find(x=>num(x.setAside)<num(x.amount)-0.005)||null;
  let focus=null;
  if(openIt){
    const amt=num(openIt.amount),sa=Math.min(amt,num(openIt.setAside)),left=advR2(amt-sa);
    const deadline=openIt.deferredTo||openIt.newDue||openIt.due||dateIn(ym,dim(ym)),daysLeft=Math.max(0,diffDays(today,deadline));
    const reqPerDay=left>0?advR2(left/(daysLeft+1)):0;
    const projDate=pace&&pace.perDay>0&&left>0?addDays(today,Math.ceil(left/pace.perDay)):null;
    const projDelta=projDate?diffDays(deadline,projDate):null; /* >0 closes late, <0 early */
    const goalTotal=Math.min(200,left);
    focus={key:openIt.key||"",name:openIt.name,amount:amt,setAside:sa,left,deadline,daysLeft,reqPerDay,
      pace:pace?pace.perDay:null,paceBasis:pace?pace.basis:null,projDate,projDelta,
      todayGoal:{am:Math.min(100,goalTotal),pm:advR2(goalTotal-Math.min(100,goalTotal)),total:goalTotal},
      headline:"ركّز اليوم على "+openIt.name+": هدف اليوم "+money(goalTotal)+" (100 صباحي + 100 مسائي) — جنّبت "+money(sa)+" من "+money(amt)+" وباقي "+money(left),
      why:pace?("بمعدّلك الفعلي "+money(pace.perDay)+" باليوم ("+pace.basis+") يقفل البند "+(projDate?dLabel(projDate):"—")+" — "+(projDelta>0?"بعد موعده "+dLabel(deadline)+" بـ "+projDelta+" يوم":projDelta<0?"قبل موعده "+dLabel(deadline)+" بـ "+(-projDelta)+" يوم":"في موعده "+dLabel(deadline)+" بالضبط")+". المطلوب لموعدِه: "+money(reqPerDay)+" باليوم ("+money(left)+" ÷ "+(daysLeft+1)+" يوم)")
              :"ما فيه يوميات كافية لحساب معدّلك الفعلي — سجّل دخل أيامك ويحسب لك المرشد توقّع الإقفال والمطلوب باليوم."}}
  /* ----- dues inside the next 7 days (plus anything already overdue), one status language ----- */
  const dues=[];
  const pushDue=(name,amount,setAside,date,state,note,src)=>{
    if(!date)return;const daysLeft=diffDays(today,date);
    if(daysLeft>7)return;
    const st=advStatusOf({amount,setAside,state,due:date,note},today);
    dues.push({name,amount:num(amount),setAside:num(setAside),left:advR2(Math.max(0,num(amount)-num(setAside))),
      date,daysLeft,status:st.status,label:st.label,src})};
  queue.forEach(x=>pushDue(x.name,x.amount,x.setAside,x.deferredTo||x.newDue||x.due,x.state,x.note,"queue"));
  upcoming.forEach(u=>pushDue(u.name,u.amount,0,u.deferredTo||u.newDue||u.date,null,u.note,"upcoming"));
  dues.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:b.amount-a.amount);
  /* ----- alerts, ranked: overdue -> duplicate -> critical -> cluster -> pace -> surplus -> rule -> info ----- */
  const alerts=[],notify=[];
  const add=(cat,sev,title,why,calc,extra)=>{if(!muted.has(cat))alerts.push(Object.assign({cat,sev,title,why,calc},extra||{}))};
  dues.filter(d=>d.status==="late").forEach(d=>{
    add("overdue",0,"ركّز على "+d.name+" — تجاوز موعده بـ "+(-d.daysLeft)+" يوم",
      "هذا البند فات تاريخه ("+dLabel(d.date)+") وما اندفع ولا تغطّى، ولسا ما قررت تأجيله — المرشد يبقيه وامضًا لين تحسمه: تدفعه هذا الشهر أو تأجّله بقرارك.",
      "المبلغ "+money(d.amount)+" · المستحق من "+dLabel(d.date),{date:d.date});
    notify.push({date:d.date,text:d.name+" · "+money(d.amount)+" · متأخر من "+dLabel(d.date)})});
  /* duplicate-payment protection: this month already paid in full, yet a dated obligation still stands */
  const paidCover=(it)=>{
    if(!it)return null;const planned=plannedFor(it,ym),paid=paidIn(it.id,ym);
    if(!(planned>0&&paid>=planned-0.5))return null;
    const last=(S.payments||[]).filter(p=>p.item===it.id&&ymOf(p.date)===ym).sort((a,b)=>a.date<b.date?1:-1)[0];
    return last?{paid:advR2(paid),planned:advR2(planned),last}:null};
  const dupSeen=new Set();
  (S.planned||[]).forEach(p=>{
    const it=byId(p.item);if(!it||ymOf(p.date)!==ym||dupSeen.has(it.id))return;
    if((S.payments||[]).some(x=>x.pid&&x.pid===p.id))return; /* that planned line was itself paid */
    const cov=paidCover(it);if(!cov)return;dupSeen.add(it.id);
    add("duplicate",1,it.name+" اندفع "+dLabel(cov.last.date)+" ("+money(cov.last.amount)+") — لا تدفع ثانية",
      "سطر "+dLabel(p.date)+" ("+money(p.amount)+") لساته واقف، بس دفعة هذا الشهر مسجلة وغطّت المخطط كامل.",
      "مدفوع في "+ym.slice(0,4)+"-"+ym.slice(5,7)+": "+money(cov.paid)+" من مخطط "+money(cov.planned),{date:p.date})});
  upcoming.forEach(u=>{
    if(!u.date||ymOf(u.date)!==ym)return;
    const it=(S.items||[]).find(i=>advNorm(i.name)===advNorm(u.name));
    if(!it||dupSeen.has(it.id))return;const cov=paidCover(it);if(!cov)return;dupSeen.add(it.id);
    add("duplicate",1,it.name+" اندفع "+dLabel(cov.last.date)+" ("+money(cov.last.amount)+") — لا تدفع ثانية",
      "بند «"+u.name+"» بتاريخ "+dLabel(u.date)+" لساته ظاهر كمستحق، بس دفعة هذا الشهر مسجلة وغطّت المخطط كامل.",
      "مدفوع هذا الشهر: "+money(cov.paid)+" من مخطط "+money(cov.planned),{date:u.date})});
  dues.filter(d=>d.status!=="late"&&d.status!=="covered"&&d.status!=="deferred"&&d.status!=="paid"&&d.daysLeft>=0&&d.daysLeft<=3).forEach(d=>{
    add("critical",2,d.name+" يستحق "+dLabel(d.date)+" — كاشه غير جاهز",
      "باقي "+d.daysLeft+" يوم على الموعد والمغطّى منه "+money(d.setAside)+" من "+money(d.amount)+" — ركّز تجنيبك عليه قبل أي بند ثاني.",
      "باقي غير مغطّى "+money(d.left)+" ÷ "+(d.daysLeft+1)+" يوم = "+money(d.left/(d.daysLeft+1))+" باليوم",{date:d.date});
    notify.push({date:d.date,text:d.name+" · "+money(d.amount)+" · يستحق "+dLabel(d.date)})});
  {const win=dues.filter(d=>d.daysLeft>=0&&d.daysLeft<=7),unc=advR2(win.reduce((a,d)=>a+d.left,0));
   if(pace&&unc>0.5){const expected=advR2(Math.max(0,freeCash())+pace.perDay*7);
    if(unc>expected+0.5)add("cluster",3,"استحقاقات الأسبوع الجاي أثقل من دخلك المتوقع",
      "مجموع غير المغطّى المستحق خلال 7 أيام "+money(unc)+"، والمتوقع توفره "+money(expected)+" — الفرق "+money(unc-expected)+" لازم يتقرر الحين: قدّم بندًا أو أجّل بندًا بقرارك.",
      "غير المغطّى: "+win.map(d=>d.name+" "+money(d.left)).join(" + ")+" = "+money(unc)+" · المتوقع: نقد حر "+money(Math.max(0,freeCash()))+" + معدّل "+money(pace.perDay)+" × 7 = "+money(expected),{})}}
  if(focus&&pace&&focus.projDelta>0)
    add("pace",4,"وتيرتك الحالية توصّل "+focus.name+" بعد موعده",
      "بمعدّلك الفعلي "+money(pace.perDay)+" باليوم يقفل البند "+dLabel(focus.projDate)+"، وموعدُه "+dLabel(focus.deadline)+" — الفرق "+focus.projDelta+" يوم.",
      "باقي "+money(focus.left)+" ÷ معدّل "+money(pace.perDay)+" = "+Math.ceil(focus.left/pace.perDay)+" يوم · المطلوب لموعدِه "+money(focus.reqPerDay)+" باليوم",{});
  if(num(sp.surplus)>0.5)
    add("surplus",5,"فائض "+money(sp.surplus)+" بانتظار قرارك: أي بند نفتح تاليًا؟",
      "البنود كلها مغطاة والفائض واقف — التطبيق ما يفتح بندًا من نفسه."+(upcoming.length?" المرشحون بالترتيب: "+upcoming.slice(0,3).map(u=>u.name).join("، ")+".":""),
      "فائض السباق المسجل: "+money(sp.surplus),{});
  {const seen=new Set();let ruleCount=0;
   const cand=[...(focus?[{name:focus.name}]:[]),...dues];
   for(const c of cand){if(ruleCount>=3)break;if(seen.has(c.name))continue;seen.add(c.name);
     for(const r of advRulesFor(c.name)){if(ruleCount>=3)break;
       add("rule",6,"قاعدتك الثابتة عند "+c.name,"«"+r+"»","من قواعدك الثابتة المسجلة في التطبيق",{});
       ruleCount++}}}
  if(hour>=17&&!S.entries[today])
    add("noentry",7,"اليوم بلا قيد دخل لحد الآن",
      "سجّل شفت اليوم — حتى لو صفر — عشان يبقى حساب المرشد لوتيرتك وتوقّع الإقفال دقيقًا.",
      "آخر يوم مسجل: "+(Object.keys(S.entries||{}).filter(d=>d<today).sort().pop()?dLabel(Object.keys(S.entries).filter(d=>d<today).sort().pop()):"لا يوجد"),{});
  alerts.sort((a,b)=>a.sev-b.sev||String(a.date||"").localeCompare(String(b.date||"")));
  return{today,focus,dues,pace:pace?{perDay:pace.perDay,basis:pace.basis}:null,
    alerts:alerts.slice(0,limit),more:Math.max(0,alerts.length-limit),all:alerts,notify}}
