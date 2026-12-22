import { redirect } from "next/navigation";
import EquipmentCenter from "@/components/equipment/EquipmentCenter";
import { getCurrentUser } from "@/lib/current-user";
import { equipmentPermissions } from "@/lib/equipment";

export default async function Page() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!equipmentPermissions(user).canView) redirect("/dashboard");

  return <EquipmentCenter />;
}
