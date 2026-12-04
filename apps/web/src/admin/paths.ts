/** The admin panel lives under /admin (Cloudflare Access guards /admin*). Kept tiny: the child app imports it. */
export function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}
