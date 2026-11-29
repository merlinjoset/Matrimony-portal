import { getProfileInsights } from "@/lib/server/queries";
import { requireAdmin } from "@/lib/server/guard";

export const dynamic = "force-dynamic";

// Admin Profile Dashboard. ?days=7|30|90|365 (anything else = all time) and ?gender=Male|Female.
export async function GET(req: Request) {
  const g = await requireAdmin();
  if (!g.ok) return g.response;
  const url = new URL(req.url);
  const d = Number(url.searchParams.get("days"));
  const days = [7, 30, 90, 365].includes(d) ? d : null;
  const gp = url.searchParams.get("gender");
  const gender = gp === "Male" || gp === "Female" ? gp : null;
  return Response.json(await getProfileInsights(days, gender));
}
