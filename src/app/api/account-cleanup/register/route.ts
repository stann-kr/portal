import { createDbContext } from "@/db/client";
import { registerAccountCleanupTokenAtomically } from "@/lib/account-privacy-atomic";
import { createAccountCleanupRegisterHandler } from "@/lib/account-cleanup-handlers";
import { assertWritableRequest } from "@/lib/request-write-gate";
import { requirePortalAuth } from "@/lib/auth-guard";

export const POST = createAccountCleanupRegisterHandler({
  async requireSession() {
    await assertWritableRequest();
    return requirePortalAuth();
  },
  registerToken: (input) =>
    registerAccountCleanupTokenAtomically(createDbContext(), input),
  now: () => new Date(),
});
