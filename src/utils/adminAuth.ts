export const BOOTSTRAPPED_ADMIN_EMAILS: ReadonlySet<string> = new Set([
  'gabrielemaffei30@gmail.com',
  'epifania.pasquale@panettipitagora.edu.it',
]);

export function isBootstrappedAdminUser(
  email: string | null | undefined,
  emailVerified: boolean
): boolean {
  if (!emailVerified || !email) return false;
  return BOOTSTRAPPED_ADMIN_EMAILS.has(email.trim().toLowerCase());
}
