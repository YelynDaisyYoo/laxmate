/* eslint-disable @next/next/no-img-element -- static export: plain SVG files, no image optimizer */

/** Navy wordmark on light (transparent background), ice-blue wordmark on dark (brand rule). */
export function Logo({ className = "", slogan = false }: { className?: string; slogan?: boolean }) {
  const name = slogan ? "laxmate-logo-slogan" : "laxmate-logo";
  const alt = slogan ? "LaxMate — Your passion deserves proper training." : "LaxMate";
  return (
    <>
      <img src={`/brand/${name}-transparent.svg`} alt={alt} className={`w-auto dark:hidden ${className}`} />
      <img src={`/brand/${name}-dark.svg`} alt={alt} className={`hidden w-auto dark:block ${className}`} />
    </>
  );
}
