import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import Dashboard from "@/components/dashboard";
import { storeSetupComplete } from "@/lib/store";
import { userCount } from "@/lib/auth";


export default async function Home() {
  const user = await currentUser();
  if (!user) {
    // خواندن مشخصات فروشگاه از Supabase؛ در صورت خطا کاربر به ورود هدایت می‌شود.
    let setupComplete = false;
    try {
      setupComplete = await storeSetupComplete();
    } catch (error) {
      console.error("Store setup check failed:", error);
    }
    redirect(!setupComplete && (await userCount()) === 0 ? "/admin/setup" : "/admin/login");
  }
  return <Dashboard user={user} />;
}
