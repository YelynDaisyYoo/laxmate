/* eslint-disable @next/next/no-img-element -- static export: storage images, no optimizer */
import { logoUrl } from "@/lib/logo";

const SIZES = { xs: "size-6 text-[10px]", sm: "size-8 text-[13px]", md: "size-12 text-[18px]", lg: "size-16 text-[24px]", xl: "size-24 text-[36px]" };

/** Team logo in a circle, or the first letter of the team name when there is no logo. */
export function TeamAvatar({
  name,
  logoPath,
  previewUrl,
  size = "md",
  shape = "circle",
}: {
  name: string;
  logoPath?: string | null;
  previewUrl?: string | null;
  size?: keyof typeof SIZES;
  /** "square": the navy rounded tile of the team cards in the mockups */
  shape?: "circle" | "square";
}) {
  const src = previewUrl ?? logoUrl(logoPath);
  const cls = `${SIZES[size]} shrink-0 ${shape === "square" ? "rounded-[14px]" : "rounded-full"}`;
  if (src) return <img src={src} alt="" className={`${cls} border border-border object-cover`} />;
  return (
    <span
      aria-hidden
      className={`${cls} flex items-center justify-center font-bold bg-[#14213D] text-white dark:bg-[#2A3B5E]`}
    >
      {Array.from(name.trim())[0] ?? "?"}
    </span>
  );
}
