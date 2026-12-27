import { expiredClaim } from "@/types/operations";
import { governanceReport } from "@/lib/governance-report";
import { moveAlerts } from "@/lib/db/move-alerts";
import { source } from "@/types/relocation";
import { readDatabase } from "@/lib/db/store";
import { computeParkingZoneStats } from "@/lib/parking-zones";
import { aiObject, requestAiJson } from "@/lib/ai/provider";
import { campusPlace, findCampusLandmark } from "@/types/api";
import { VIOLATION_TYPES } from "@/types/bike";
import type { ServiceReply, ServiceRow } from "@/types/service";
import { actor } from "../../_session";
import { json } from "../../_http";
import { readObject, requiredString } from "../../_validation";
import { rateLimited } from "../../_rate-limit";

import { student, staff } from "@/types/service";
const stamp = (date: string) => new Date(date).toLocaleString("zh-CN", {timeZone:"Asia/Shanghai", month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});

async function intentOf(text: string, admin: boolean) {
  if (admin && text==="治理报告") return "今日简报";
  if (!admin && text==="查找车辆") return "车辆去向";
  const tools = admin ? staff : student;
  if (admin && /巡查任务|安排巡查|巡查计划/.test(text)) return "重点巡查";
  if (admin && /逾期|超时|24小时|一天以上/.test(text)) return "逾期工单";
  if (admin && /待处理|未处理|没处理/.test(text)) return "待处理工单";
  if (admin && /月报|本月|上月|上个月|这个月/.test(text) && !/重复|多次/.test(text)) return "治理月报";
  if (admin && /重复违停|反复违停|多次违停|同一辆|同车/.test(text)) return "重复违停";
  if (admin && /发布|写公告/.test(text)) return "发布公告";
  if (!admin && /照片找车|以图|拍照找车/.test(text)) return "照片找车";
  if (/迁移|暂存|挪走|拖走|公告|移到|挪到|搬走|去向/.test(text)) return "迁移公告";
  if (tools.includes(text)) return text;
  const rules: [RegExp,string][] = admin ? [
    [/公示|到期|僵尸/,"公示到期"], [/逾期|超时|24小时|一天以上/,"逾期工单"],
    [/本周|这周/,"本周报告"], [/巡查|高发|严重|最多/,"重点巡查"], [/周|七天/,"本周报告"],
    [/待处理|未处理|没处理|工单/,"待处理工单"], [/今天|今日|简报|日报|概况/,"今日简报"],
  ] : [
    [/进度|上报过|处理了吗|处理了没|我.*上报的|工单/,"上报进度"],
    [/找不到.{0,6}(车位|停车场|停车点|停放区|车棚)|哪里.{0,3}停|哪儿.{0,3}停/,"停车推荐"],
    [/不见|找不到|找车|挂失|丢了|遗失/,"车辆去向"], [/暂存|领回|挪到|拖走/,"迁移公告"],
    [/违停|堵|挡|消防|乱停|占位|未入线|举报/,"违停上报"],
    [/提醒|挪车|叫我/,"挪车提醒"], [/停哪|哪里停|停在|停车|车棚/,"停车推荐"],
    [/登记|档案|二维码|我的车|几辆/,"我的车辆"],
  ];
  const matched = rules.find(([pattern])=>pattern.test(text));
  if (matched) return matched[1];
  // Only an allow-listed read tool can be selected. No model-generated query or link is executed.
  const result = aiObject(await requestAiJson({
    instruction: "按用户意图从这些服务中选一项，返回 JSON {tool:服务名}，无关返回空对象。"+tools.join("、"),
    text, maxTokens:60,
  }));
  return tools.find(t=>t===result?.tool);
}

export function POST(request: Request) {
  return rateLimited(request, async () => {
    const user = await actor(request);
    const admin = user.role === "admin";
    const body=await readObject(request);
    const message = requiredString(body.message,"业务问题",300);
    const landmark = findCampusLandmark(message)?.place;
    const follow = !admin && body.filters && typeof body.filters==="object" &&
      (landmark || /西区|中区|东区|今天|昨天|前天|昨晚/.test(message) || /^(那|换|只看|再查|还有|有没有|改成)/.test(message)||/呢$|之前|以后|之后|以前/.test(message))
      && !/上报|档案|推荐|违停|照片|车位|停哪|哪里.{0,3}停|哪儿.{0,3}停|提醒|我的车辆|登记|车棚|工单|堵|挡|消防|举报|停车推荐|二维码|乱停|未入线/.test(message);
    const prior = follow ? body.filters as ServiceReply["filters"] : undefined;
    const tool = prior?"迁移公告":await intentOf(message,admin);
    const reply = (text:string, rows:ServiceRow[] = [], report=false) => json<ServiceReply>({text,rows,report});
    if (!tool) return reply(admin ? "可以问我哪儿需要巡查，或查看工单和治理报告。" : "可以告诉我车最后停在哪儿，或查询上报进度。");
    const {bikes=[],violations=[],zombies=[],relocations=[],items} = await readDatabase();
    const area=message.match(/西区|中区|东区/)?.[0];
    const place = landmark ?? (area?undefined:campusPlace(prior?.place));
    const zone = place?.zone??area??(typeof prior?.zone==="string"?prior.zone.match(/西区|中区|东区/)?.[0]:undefined);
    const now = Date.now();
    const day = 86400000;
    const today = Math.floor((now+28800000)/day)*day-28800000;
    const tickets = violations.filter(v=>place ? v.campusPlaceId===place.id : !zone || campusPlace(v.campusPlaceId)?.zone===zone);
    const status = {pending:"待处理",notified:"已通知",resolved:"已结案"};
    if(tool==="发布公告" && admin) return reply("填写实际迁移信息，核对预览后再发布。",[{title:"新建迁移公告",href:"/moves?new=1"}]);
    if(tool==="照片找车") return reply("上传自行车照片，查看相似的迁移现场。",[{title:"选择照片",href:"/moves?photo=1"}]);
    const clock=message.match(/(上午|下午|晚上)?([0-9]{1,2}|[一二两三四五六七八九十])(?:点|时)/);
    const h=clock ? Number(clock[2].replace(/[一二两三四五六七八九十]/,x=>String("零一二三四五六七八九十".indexOf(x==="两"?"二":x)))) : undefined;
    const hour=h!==undefined&&h<24 ? h+((clock?.[1]==="下午"||clock?.[1]==="晚上")&&h<12?12:0):typeof prior?.hour==="number"?prior.hour:undefined;
    const from = /前天/.test(message) ? today-2*day : /昨天|昨晚/.test(message) ? today-day :
      /今天|今早/.test(message) && !/不见|丢了|找不到/.test(message) ? today : typeof prior?.from==="number"?prior.from:0;
    const until=clock?Number(/以前|之前/.test(message)):Number(prior?.until===1);
    const filters={place:place?.id,zone,from,hour,until};
    const timeFits=(date:string)=>hour===undefined|| (until ? (Date.parse(date)+28800000)%day<hour*3600000 : (Date.parse(date)+28800000)%day>=hour*3600000);
    const batches = relocations.filter(r=>!r.withdrawn&&!r.ended&&timeFits(r.movedAt)&&(place ? r.placeId===place.id : !zone || campusPlace(r.placeId)?.zone===zone)
      && Date.parse(r.movedAt)>=from);
    const records = batches.slice(0,5).map(r=>({title:source(r)+" → "+r.destination,
      detail:stamp(r.movedAt)+" · "+r.count+" 辆 · "+r.reason,href:"/moves/"+r.id}));
    const more = {title:"全部迁移公告",href:"/moves"};
    if(admin && tool==="迁移公告") return reply("共 "+batches.length+" 批迁移。",[...records,more,{title:"发布公告",href:"/moves?new=1"}]);
    if (admin) {
      if (tool==="公示到期") {
        const due = zombies.filter(z=>z.stage==="public_notice" && z.noticeUntil && Date.parse(z.noticeUntil)<=now &&
          (place ? z.campusPlaceId===place.id : !zone || campusPlace(z.campusPlaceId)?.zone===zone));
        return reply("已过公示期 "+due.length+" 辆",due.map(z=>({title:z.title,detail:z.locationLabel+" · "+stamp(z.noticeUntil!),href:"/bikes?tab=zombies#"+z.id})));
      }
      const report = governanceReport(tickets,now,/上月|上个月/.test(message));
      const open = report.open;
      const weekStart = today-((new Date(today+28800000).getUTCDay()+6)%7)*day;
      if (tool==="治理月报" || tool==="重复违停") {
        const batchesInMonth = relocations.filter(r=>!r.withdrawn && report.inPeriod(r.movedAt) &&
          (place ? r.placeId===place.id : !zone || campusPlace(r.placeId)?.zone===zone));
        const groups = tool==="重复违停" ? report.repeated : report.places;
        return reply((place?.label ?? zone ?? "全校")+" · "+report.summary+
          "迁移 "+batchesInMonth.length+" 批，共 "+batchesInMonth.reduce((n,r)=>n+r.count,0)+" 辆次。",
          [...groups.slice(0,5).map(g=>({title:(tool==="重复违停"?"同车关联 · ":"")+report.label(g[0]),
            detail:g.length+" 单 · 未结 "+g.filter(v=>v.status!=="resolved").length+" 单",href:"/bikes#"+g[0].id})),{title:"查看全校月报",href:"/manage?view=report"+(/上月|上个月/.test(message)?"&period=previous":"")}],true);
      }
      if (tool==="重点巡查") {
        const counts = new Map<string,number>();
        for (const v of open) counts.set(report.label(v),(counts.get(report.label(v))??0)+1);
        const priority = (v:typeof open[number]) => v.violationType==="占消防位"?2:v.violationType==="堵通道"?1:0;
        const list = [...open].sort((a,b)=>priority(b)-priority(a) || counts.get(report.label(b))!-counts.get(report.label(a))!);
        const seen = new Set<string>();
        const assigned = new Set(tickets.filter(t=>{
          const last=t.patrol?.at(-1);
          return last?.action==="claim" && !expiredClaim(last,now);
        }).map(t=>t.id));
        const ids:string[]=[];
        const rows: ServiceRow[] = [];
        for (const v of list) {
          const title = report.label(v);
          if (seen.has(title)) continue;
          seen.add(title);
          if(rows.length<5 && !assigned.has(v.id)) ids.push(v.id);
          rows.push({title,detail:v.violationType+" · 未结 "+counts.get(title)+" 单",href:"/bikes#"+v.id});
        }
        const suggestions = rows.slice(0,5);
        const plan = ids.join(",");
        if(plan) suggestions.push({title:"核对并生成巡查任务",href:"/manage?view=patrol&plan="+encodeURIComponent(plan)});
        return reply(rows.length?"建议先核查"+rows[0].title+"，优先处理占消防位和堵通道工单。":"暂无未结违停。",suggestions,true);
      }
      if (tool==="逾期工单" || tool==="待处理工单") {
        const period = message.match(/今天|今日|昨天|昨日|前天|本周|这周|上周|上个月|上月|这个月|本月/)?.[0];
        const offset = period==="前天" ? 2 : period==="昨天" || period==="昨日" ? 1 : 0;
        const start = period?.includes("周") ? weekStart-(period==="上周"?7*day:0) : today-offset*day;
        const end = start+(period?.includes("周")?7:1)*day;
        const list = (tool==="待处理工单" ? open.filter(v=>v.status==="pending") : report.overdue)
          .filter(v=>{
            if(!period) return true;
            if(period.includes("月")) return report.inPeriod(v.createdAt);
            const created = Date.parse(v.createdAt);
            return created>=start && created<end;
          });
        return reply((period ? period+"新建 · " : "")+(tool==="逾期工单"?"满 24 小时未结案":"待处理")+" "+list.length+" 单",
          list.map(v=>({title:v.locationLabel,detail:v.violationType+" · "+status[v.status]+" · "+stamp(v.createdAt),href:"/bikes#"+v.id})));
      }
      const since = tool==="本周报告" ? weekStart : today;
      const pool = tickets.filter(v=>Date.parse(v.createdAt)>=since);
      const counts = new Map<string,number>();
      const links = new Map<string,string>();
      for(const v of pool){
        const label = campusPlace(v.campusPlaceId)?.label ?? v.locationLabel;
        links.set(label,v.campusPlaceId ? "/bikes?place="+encodeURIComponent(v.campusPlaceId)+"&since="+since : "/bikes#"+v.id);
        counts.set(label,(counts.get(label)??0)+1);
      }
      const top = [...counts].sort((a,b)=>b[1]-a[1]).slice(0,5);
      const closed = pool.filter(v=>v.status==="resolved").length;
      const summary = tool+" · 新增 "+pool.length+" 单，其中已结 "+closed+" 单。当前未结 "+open.length+" 单";
      const priority = open.find(v=>(campusPlace(v.campusPlaceId)?.label ?? v.locationLabel)===top[0]?.[0]);
      return reply((place?.label ?? zone ?? "全校")+" · "+summary+(priority?"。建议优先核查"+top[0][0]+"。":"。"),
        [...top.map(([title,n])=>({title,detail:n+" 单",href:links.get(title)})),{title:"查看治理看板",href:"/stats"}],true);
    }

    const owned = bikes.filter(b=>b.ownerId===user.session+":loser" || b.id==="demo-bike-giant-01");
    const moves = owned.flatMap(b=>b.messages.filter(m=>m.kind==="move_request" && (!m.status || m.status==="pending"))
      .map(m=>({title:b.brand,detail:m.content+" · "+stamp(m.createdAt),move:{bikeId:b.id,messageId:m.id}})));
    if(tool==="挪车提醒") return reply("你有 "+moves.length+" 条待响应挪车提醒。",[...moves,...moveAlerts(owned,relocations)]);
    if(tool==="我的车辆") return reply("你的档案中有 "+owned.length+" 辆车。",[
      ...owned.map(b=>({title:b.brand,detail:b.color+" · "+b.vehicleType,href:"/archive#"+b.id})),
      {title:"登记车辆",href:"/archive?register=1"}]);
    if(tool==="上报进度"){
      const reports = violations.flatMap(v=>[v,...(v.reports??[])].filter(r=>r.reporterId===user.session+":loser" || r.reporterId===user.session+":finder")
        .map(r=>({title:r.locationLabel,detail:stamp(r.createdAt)+" · "+r.violationType+" · "+(r.id!==v.id?"已合并 · ":"")+status[v.status]+(v.resolutionNote?" · "+v.resolutionNote:""),href:"/bikes#"+v.id})));
      const seen = new Map<string, ServiceRow>();
      for (const r of reports) {
        if (!seen.has(r.href)) seen.set(r.href, r);
      }
      const cases = [...seen.values()];
      return reply("你提交了 "+reports.length+" 条上报，涉及 "+cases.length+" 张工单。",cases);
    }
    if(tool==="违停上报"){
      const kind = VIOLATION_TYPES.find(t=>message.includes(t)) ?? (/消防/.test(message)?"占消防位":/线外|压线/.test(message)?"未入线":/长期/.test(message)?"长期占位":"堵通道");
      const params = new URLSearchParams({report:"1",kind});
      if(place) params.set("place",place.id);
      return reply("请核对现场信息后提交。",[{title:"打开随手拍",detail:(place?.label??"待选地点")+" · "+kind,href:"/bikes?"+params}]);
    }
    if(tool==="停车推荐"){
      const zones = computeParkingZoneStats(items,bikes,violations).filter(z=>!(zone??place?.zone) || z.zone===(zone??place?.zone))
        .sort((a,b)=>Number(b.campusPlaceId===place?.id)-Number(a.campusPlaceId===place?.id)||a.pendingViolationsCount-b.pendingViolationsCount);
      return reply("以下为停放区治理记录，现场空位请以实地为准。",zones.slice(0,3).map(z=>({title:z.name,detail:"累计 "+z.totalViolationsCount+" 单 · 未结违停 "+z.pendingViolationsCount+" 单",href:"/bikes?tab=zones#"+z.id})));
    }
    const held = zombies.filter(z=>z.stage==="impounded" && (place ? z.campusPlaceId===place.id : !zone || campusPlace(z.campusPlaceId)?.zone===zone));
    if (message==="查找车辆" || message==="车辆去向") {
      return json<ServiceReply>({filters,text:"告诉我最后停车的地点和时间，或用照片查找。",rows:[
        {title:"选择照片",href:"/moves?photo=1"},more,
      ]});
    }
    return json<ServiceReply>({filters,text:(records.length ? "查到 "+batches.length+" 批相关迁移，请核对现场照片。":"未查到对应迁移公告，暂不能确定车辆去向。")+
      (moves.length?"另有 "+moves.length+" 条挪车提醒。":""),rows:[
      ...moves,...records,more,{title:"用照片找车",href:"/moves?photo=1"},
      ...held.map(z=>({title:z.title,detail:"集中暂存 · 原位置："+z.locationLabel,href:"/bikes?tab=zombies#"+z.id})),
      {title:"查看我的车辆档案",href:"/archive"}]});
  },{group:"assistant"});
}
