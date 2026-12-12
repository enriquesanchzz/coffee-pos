import { endCustomerSession } from "@/lib/customer-account";
import { jsonOk } from "@/lib/public-json";

export async function POST() {
  await endCustomerSession();
  return jsonOk();
}
