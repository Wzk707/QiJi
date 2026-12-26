export function GET() {
  return Response.json({error:{code:"retired",message:"线上认领已停用，请查看迁移公告。"}},{status:410});
}
export const POST = GET;
