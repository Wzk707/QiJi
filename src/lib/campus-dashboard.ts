import { campusPlace, type CampusPlaceId } from "@/types/api";

export interface CampusDashboard {
  month: string;
  monthlyLost: number;
  monthlyRecovered: number;
  totalRecovered: number;
  locations: {label:string; count:number}[];
  objects: {label:string; count:number}[];
  simulated: boolean;
}

export function demoDashboard(): CampusDashboard {
  const locations: {place:CampusPlaceId; count:number}[] = [
    {place:"library",count:18}, {place:"east-dining",count:14}, {place:"central-field",count:10},
    {place:"hongwen",count:7}, {place:"east-lake",count:4},
  ];
  return {
    month: new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",year:"numeric",month:"long"}).format(new Date()),
    monthlyLost:64, monthlyRecovered:48, totalRecovered:182, simulated:true,
    locations:locations.map(({place,count})=>({label:campusPlace(place)!.label,count})),
    objects:[{label:"校园卡套",count:16},{label:"蓝牙耳机",count:12},{label:"折叠雨伞",count:10},{label:"保温杯",count:8},{label:"钥匙串",count:6}],
  };
}
