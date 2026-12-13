"use client";

import { usePathname } from "next/navigation";
import { LoginLayout, PasswordLayout } from "@/components/auth/AuthPageLayout";
import { InviteChecking } from "@/components/auth/InviteSignup";
import { OwnerlessLegacyDraftCleanup } from "@/components/auth/OwnerlessLegacyDraftCleanup";
import { LoginForm } from "@/components/auth/LoginForm";
import { RequiredPasswordChange } from "@/components/auth/RequiredPasswordChange";
import { resolveRouteSkeletonKind, ROUTE_SKELETON_LABELS } from "@/components/ui/route-skeleton-kind";
import { SkeletonRegion } from "@/components/ui/skeleton";

export default function Loading() {
  const kind = resolveRouteSkeletonKind(usePathname());
  if (kind === "invite") return <InviteChecking />;
  return (
    <SkeletonRegion label={ROUTE_SKELETON_LABELS[kind]}>
      <fieldset disabled className="contents">
        {kind === "password" ? (
          <PasswordLayout><RequiredPasswordChange inactive /></PasswordLayout>
        ) : (
          <LoginLayout cleanup={<OwnerlessLegacyDraftCleanup inactive />}><LoginForm inactive /></LoginLayout>
        )}
      </fieldset>
    </SkeletonRegion>
  );
}
