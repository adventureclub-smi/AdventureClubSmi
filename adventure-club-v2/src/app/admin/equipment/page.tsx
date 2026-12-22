import { redirect } from "next/navigation";
import EquipmentCenter from "@/components/equipment/EquipmentCenter";
import { requireAdminAccess } from "@/lib/admin-access";
import { equipmentPermissions } from "@/lib/equipment";

export default async function Page() {
  const { admin } = await requireAdminAccess(["FULL"]);
  // Full admin access alone isn't enough: only core team members see equipment.
  if (!equipmentPermissions(admin).canView) redirect("/admin");

  return <EquipmentCenter />;
}
