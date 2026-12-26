import { OperationsDesk } from "@/components/operations-desk";

export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const {view, plan, period} = await searchParams;
  const section = view==="fleet" || view==="report" ? view : "patrol";
  return <OperationsDesk key={[section,plan,period].join(":")} view={section}
    suggested={typeof plan==="string" ? plan.split(",").slice(0,5) : []} previous={period==="previous"}/>;
}
