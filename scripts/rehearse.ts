import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import sharp from "sharp";

// Illustrations only. Never substitute these for field evidence.
async function illustration(color:string, parked:boolean) {
  const bike = '<g stroke="'+color+'" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="40" cy="90" r="32"/><circle cx="164" cy="90" r="32"/><path d="M40 90L70 36H146L98 90H40M98 90L64 22H52M164 90L142 15H164"/></g>';
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#eef3ef"/><path stroke="#bdccc3" stroke-width="4" d="M0 260H640M210 60V310M430 60V310"/>'+
    [0,1,2].map(i=>'<g transform="translate('+(12+i*210)+' '+(parked?135:90+i*36)+')">'+bike+'</g>').join("")+
    '<text x="24" y="42" font-size="22" fill="#385344">PTU / DEMO</text></svg>';
  return "data:image/webp;base64,"+(await sharp(Buffer.from(svg)).webp().toBuffer()).toString("base64");
}

async function main() {
  const dir=await mkdtemp(join(tmpdir(),"ptu-rehearsal-"));
  Object.assign(process.env,{
    CAMPUS_DEMO_MODE:"true", CAMPUS_ADMIN_TOKEN:"", CAMPUS_RESET_TOKEN:"",
    CAMPUS_STORAGE_ENGINE:"sqlite", CAMPUS_SQLITE_FILE:join(dir,"rehearsal.sqlite"),
    CAMPUS_DATA_FILE:join(dir,"rehearsal.json"),ZHIPU_API_KEY:"",DASHSCOPE_API_KEY:"",
  });
  const {updateDatabase,readDatabase}=await import("../src/lib/db/store");
  const now=Date.now();
  const ago=(hours:number)=>new Date(now-hours*3600000).toISOString();
  const batches=await Promise.all(["library","weizhuang-dining","linlu-8"].map(async(placeId,i)=>{
    const color=["#225641","#254d75","#9b5535"][i];
    return {id:"demo-batch-"+i,placeId,detail:"演练示意 · "+["东侧入口","南门","北侧车棚"][i],
      count:3,reason:"演练示意 · 通道清理",destination:["中区暂存点","中区暂存点","西区暂存点"][i],
      movedAt:ago(2+24*i),publishedAt:ago(1+24*i),before:[await illustration(color,false)],
      after:[await illustration(color,true)],vectors:[null,null]};
  }));
  await updateDatabase(db=>{
    db.relocations=batches;
    const example=db.zombies!.find(z=>z.stage==="public_notice")!;
    db.zombies!.push({...example,id:"demo-due",title:"演练 · 蓝色通勤车",createdAt:ago(220),updatedAt:ago(192),noticeUntil:ago(24)});
    db.violations!.push({id:"demo-overdue",reporterId:"demo:finder",campusPlaceId:"hongwen",locationLabel:"弘文楼 · 演练",violationType:"堵通道",createdAt:ago(30),status:"pending"},
      {id:"demo-repeat",reporterId:"demo:finder",campusPlaceId:"library",locationLabel:"图书馆 · 演练",violationType:"未入线",createdAt:ago(7),resolvedAt:ago(6),status:"resolved",linkedBikeId:"demo-bike-giant-01"});
  });
  if((await readDatabase()).relocations?.length!==3) throw Error("演练初始化失败");
  console.log("仅本机演练，公告图片为示意图。http://127.0.0.1:3399");
  const child=spawn(process.execPath,["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","3399"],{stdio:"inherit"});
  child.on("exit",code=>{process.exitCode=code??0;});
  process.on("SIGINT",()=>child.kill());
  process.on("SIGTERM",()=>child.kill());
}
void main();
