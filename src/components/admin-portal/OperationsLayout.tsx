import { LayoutLink } from "@/components/ui/layout-link";
import { MediaCleanupControl } from "@/components/admin-portal/MediaCleanupControl";
import { AccountErasureCleanupControl } from "@/components/admin-portal/AccountErasureCleanupControl";
import { buttonClassName } from "@/components/ui/button";
import { PageFrame, PageHeader } from "@/components/ui/page-frame";
import { SectionHeader } from "@/components/ui/section-header";
import { CALENDAR_SYNC_ADMIN_PATH } from "@/lib/calendar-sync/google-oauth-result";

// AccountErasureCleanupControl의 OPERATION_* 줄 class와 같은 값. 그 파일은 client module이라 server page에서 상수를 import하지 않는다.
const ROW_CLASS = "flex flex-col gap-3 bg-panel px-3.5 py-4 md:flex-row md:flex-wrap md:items-center md:gap-4";
const TEXT_CLASS = "flex min-w-0 flex-col gap-1 md:flex-[1_1_360px]";
const TITLE_CLASS = "text-body font-semibold text-foreground";
const DESCRIPTION_CLASS = "text-body text-secondary-foreground md:text-ui";
const TRIGGER_CLASS = "h-11 w-full text-body md:h-8 md:w-auto md:text-ui";
/** 유지보수 구역 띠. 높이·글자는 SectionHeader와 같고 바탕만 호박색으로 무게를 구분한다. */
const BAND_CLASS = "flex min-h-9 items-center px-3.5 text-ui font-semibold tracking-[0.02em] text-foreground";
const BAND_NOTE_CLASS = "px-3.5 pb-2.5 text-body text-secondary-foreground md:text-ui";

/**
 * 운영 도구(캔버스 AdminOps·MobileAdminOps): 매일 쓸 수 있는 "연동"과 실행하면 되돌릴 수 없는 "유지보수"를
 * 같은 화면 안 두 구역으로 나눈다(IA-03). 화면·메뉴는 늘리지 않는다.
 */
export function OperationsLayout({ pending = false }: { pending?: boolean }) {
  return (
    <PageFrame>
        <PageHeader title="운영 도구" description="일상 업무와 분리된 외부 연동과 시스템 유지보수 작업입니다." />
        <section aria-labelledby="operations-integrations-heading" className="flex flex-col">
          <SectionHeader titleId="operations-integrations-heading" title="연동" />
          <section aria-labelledby="calendar-sync-link-heading" className={ROW_CLASS}>
            <div className={TEXT_CLASS}>
              <h3 id="calendar-sync-link-heading" className={TITLE_CLASS}>
                캘린더 동기화
              </h3>
              <p id="calendar-sync-link-description" className={DESCRIPTION_CLASS}>
                Google·iCloud 계정을 연결하고 학생·그룹 캘린더 연결을 한눈에 봅니다. 학생마다 캘린더를 정하는 일은 학생 상세 개요에서 합니다.
              </p>
            </div>
            <LayoutLink
              href={pending ? undefined : CALENDAR_SYNC_ADMIN_PATH}
              aria-describedby="calendar-sync-link-description"
              className={buttonClassName({ variant: "outline", className: TRIGGER_CLASS })}
            >
              설정 열기 <span aria-hidden="true">→</span>
            </LayoutLink>
          </section>
        </section>
        <section aria-labelledby="operations-maintenance-heading" className="flex flex-col gap-0.5">
          <div className="flex flex-col bg-warning-muted">
            <h2 id="operations-maintenance-heading" className={BAND_CLASS}>유지보수 · 되돌릴 수 없음</h2>
            <p className={BAND_NOTE_CLASS}>실행하면 되돌릴 수 없습니다. 버튼을 누르면 한 번 더 확인합니다.</p>
          </div>
          <MediaCleanupControl inactive={pending} />
          <AccountErasureCleanupControl inactive={pending} />
        </section>
    </PageFrame>
  );
}
