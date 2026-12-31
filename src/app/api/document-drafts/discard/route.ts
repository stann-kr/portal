import { discardDocumentServerDraft } from "@/lib/actions/documentDrafts";
import { getPortalSession } from "@/lib/auth-guard";
import { createDocumentServerDraftDiscardHandler } from "@/lib/document-server-draft-discard-api";

export const POST = createDocumentServerDraftDiscardHandler({
  discard: discardDocumentServerDraft,
  isAuthenticated: async () => (await getPortalSession()) !== null,
});
