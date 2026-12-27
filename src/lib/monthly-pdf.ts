type MonthlyData = {
  month:string; total:number; closed:number; repeated:number; prior?:number; cutoff:string;
  feedback:number; batches:number; moved:number; rows:{name:string;count:number}[];
};

// One A4 page with a high-resolution JPEG. System fonts render Chinese offline.
function singlePage(canvas:HTMLCanvasElement) {
  const jpeg = Uint8Array.from(atob(canvas.toDataURL("image/jpeg",0.95).split(",")[1]), c=>c.charCodeAt(0));
  if(jpeg[0]!==255 || jpeg[1]!==216) throw Error("JPEG unavailable");
  const pdf:BlobPart[]=[];
  const offsets:number[]=[];
  let size=0;
  function append(value:string|Uint8Array<ArrayBuffer>){
    // All strings in the PDF envelope are ASCII, so length is the byte count.
    pdf.push(value);
    size+=value.length;
  }
  function object(body:string){
    offsets.push(size);
    append(offsets.length+" 0 obj\n"+body+"\nendobj\n");
  }
  append("%PDF-1.4\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Count 1 /Kids [3 0 R] >>");
  object("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /PageImage 5 0 R >> >> /Contents 4 0 R >>");
  const paint="q 595 0 0 842 0 0 cm /PageImage Do Q";
  object("<< /Length "+paint.length+" >>\nstream\n"+paint+"\nendstream");
  offsets.push(size);
  append("5 0 obj\n<< /Type /XObject /Subtype /Image /Width "+canvas.width+" /Height "+canvas.height+
    " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+jpeg.length+" >>\nstream\n");
  append(jpeg);
  append("\nendstream\nendobj\n");
  const xref=size;
  append("xref\n0 6\n0000000000 65535 f \n");
  offsets.forEach(n=>append(String(n).padStart(10,"0")+" 00000 n \n"));
  append("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
  return new Blob(pdf,{type:"application/pdf"});
}

export function exportMonthlyPdf(d:MonthlyData, preview=false) {
  const canvas=document.createElement("canvas");
  canvas.width=595*3;
  canvas.height=842*3;
  const ctx=canvas.getContext("2d");
  if(!ctx) throw Error("Canvas unavailable");
  ctx.scale(3,3);
  const brand="#ccf1f9", ink="#f4fbfd", muted="#a9b8bf", soft="#223039", sand="#ccf1f9", paper="#17161e", line="#34323f";
  const rect=(x:number,y:number,w:number,h:number,color:string)=>{
    ctx.fillStyle=color;
    ctx.fillRect(x,y,w,h);
  };
  const text=(value:string,x:number,y:number,size=11,color=ink,bold=false,max=505)=>{
    ctx.fillStyle=color;
    ctx.font=(bold?"bold ":"")+size+"px system-ui, sans-serif";
    ctx.fillText(value,x,y,max);
  };
  rect(0,0,595,842,paper);
  rect(42,38,511,3,sand);
  text("骑迹   /   PTU 校园自行车管理平台",42,66,11,brand,true);
  text("自行车治理月报",42,110,25,ink,true);
  text(d.month,469,109,17,brand,true,84);
  rect(42,137,511,83,soft);
  const rate=d.total?Math.round(d.closed*100/d.total)+"%":"—";
  const metrics=[["新增工单",d.total+" 单"],["已结案",d.closed+" 单"],["结案率",rate],["重复关联车辆",d.repeated+" 辆"]];
  metrics.forEach(([label,value],i)=>{
    const x=57+125*i;
    text(label,x,163,10,muted);
    text(value,x,198,19,brand,true,106);
  });
  if(d.prior!==undefined) text("上月全月 "+d.prior+" 单     /     本月至今 "+d.total+" 单",42,247);
  text("现场反馈 "+d.feedback+" 次        集中迁移 "+d.batches+" 批，共 "+d.moved+" 辆次",42,273);
  text("违停点位排行",42,319,15,ink,true);
  d.rows.forEach(({name,count},i)=>{
    const y=353+i*35;
    text(String(i+1).padStart(2,"0"),42,y,10,muted);
    text(name,69,y,11,ink,false,390);
    text(count+" 单",496,y,11,brand,true,57);
    rect(69,y+8,484,4,soft);
    rect(69,y+8,484*count/d.rows[0].count,4,sand);
  });
  const y=366+d.rows.length*35;
  rect(42,y,511,38,soft);
  text(d.rows.length?"建议优先复查"+d.rows[0].name+"的停车秩序。":"当月暂无违停工单。",55,y+24,11,brand,true,484);
  rect(42,776,511,1,line);
  text("截至 "+d.cutoff+"    ·    结案率按当月新增工单的当前状态计算",42,797,9,muted);
  text("1 / 1",527,797,9,muted);
  if(preview) {
    const file=new File([singlePage(canvas)],"骑迹-治理月报-"+d.month+".pdf",{type:"application/pdf"});
    return {file,image:canvas.toDataURL("image/jpeg",0.95)};
  }
  const url=URL.createObjectURL(singlePage(canvas));
  const link=document.createElement("a");
  link.href=url;
  link.download="骑迹-治理月报-"+d.month+".pdf";
  document.body.append(link);
  try { link.click(); }
  finally {
    link.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
}
