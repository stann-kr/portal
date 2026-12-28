import { WorkRouteUnavailable } from "@/components/app-shell/tabs/RouteEntry";
import Link from "@/components/ui/app-link";
import { Button } from "@/components/ui/button";

export const metadata = { title: "페이지를 찾을 수 없음" };

/** 없는 주소. 패밀리룩 상태 면(선 없는 패널 톤·왼쪽 정렬, 404는 대문자 라벨)과 같은 모양으로 포탈 복귀를 안내한다. */
export default function NotFound() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-5 py-12">
      <WorkRouteUnavailable />
      <section className="flex w-full max-w-md flex-col items-start justify-center gap-3 bg-panel px-6 py-10 md:px-8 md:py-12">
        <p className="label-caps text-muted-foreground">404 · Not found</p>
        <h1 className="text-md font-semibold text-foreground">페이지를 찾을 수 없습니다</h1>
        <p className="max-w-[300px] text-body text-secondary-foreground">
          주소가 바뀌었거나 더 이상 제공되지 않는 페이지입니다.
        </p>
        <Button asChild className="mt-1">
          <Link href="/dashboard">포탈로 돌아가기 →</Link>
        </Button>
      </section>
    </div>
  );
}
