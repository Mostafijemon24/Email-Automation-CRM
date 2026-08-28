import { json } from "@/lib/http";
import { isDemoMode } from "@/lib/config";

export async function GET() {
  return json({ demoMode: isDemoMode() });
}
