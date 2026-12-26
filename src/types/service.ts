export type Pair = { primary: string; duplicate: string; reason: string };
export type ServiceRow = {
  title: string;
  detail?: string;
  href?: string;
  move?: { bikeId: string; messageId: string };
};
export type ServiceReply = {
  text: string;
  rows: ServiceRow[];
  report?: boolean;
  filters?:{place?:string;zone?:string;from:number;hour?:number;until?:number};
};
export const student = ["我的车辆","挪车提醒","违停上报","上报进度","停车推荐","车辆去向","迁移公告","照片找车"];
export const staff = ["今日简报","治理月报","重复违停","本周报告","逾期工单","公示到期","重点巡查","待处理工单","迁移公告","发布公告"];
