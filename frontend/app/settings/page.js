"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getMe } from "../../lib/api";
import { homeFor, requireAuth } from "../../lib/auth";

export default function SettingsRedirect() {
  const router = useRouter();
  useEffect(() => {
    async function go() {
      const user = await requireAuth(router);
      if (!user) return;
      try {
        router.replace(homeFor(await getMe()));
      } catch {
        router.replace("/dashboard");
      }
    }
    go();
  }, [router]);
  return null;
}
