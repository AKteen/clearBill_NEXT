import Image from "next/image";
import { cn } from "@/lib/utils";

/** White ribbon icon for the dark UI. The blue one is the browser tab icon (app/icon.png). */
export function LogoIcon({ className, alt = "ClearBill" }) {
  return <Image src="/icon-light.png" alt={alt} width={256} height={256} priority sizes="64px" className={cn("size-8 shrink-0", className)} />;
}

/** Icon with the ClearBill name, for places that need to introduce the app. */
export function Logo({ className, iconClassName }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 font-brand text-[22px] font-bold leading-none tracking-tight text-content", className)}>
      <LogoIcon alt="" className={iconClassName} />
      ClearBill
    </span>
  );
}
