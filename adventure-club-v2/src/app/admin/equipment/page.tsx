import EquipmentCenter from "@/components/equipment/EquipmentCenter";
import { requireAdminAccess } from "@/lib/admin-access";

export default async function Page() {
  await requireAdminAccess(["FULL"]);

  return <EquipmentCenter />;
}
