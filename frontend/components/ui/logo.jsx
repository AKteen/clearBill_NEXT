import Image from "next/image";
import { cn } from "@/lib/utils";

export function Logo({ className }) {
  return <Image src="/logo-dark.png" alt="ClearBill" width={852} height={160} priority sizes="180px" className={cn("h-7 w-auto", className)} />;
}
