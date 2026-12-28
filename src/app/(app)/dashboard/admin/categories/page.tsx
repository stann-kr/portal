import { getRequestNow } from "@/lib/request-time";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
/**
 * @file src/app/(app)/dashboard/admin/categories/page.tsx
 * @description Admin 전용 커뮤니티 채널 관리 페이지(캔버스 AdminCategories 보드): 새 채널 추가와 등록된 채널 목록.
 */
import { getActiveAuthSession } from "@/lib/auth-guard";
import { redirectPage } from "@/components/student-view/redirect-page";
import { getCategories } from "@/lib/actions/categories";
import { EmptyState } from "@/components/ui/empty-state";
import { ChannelLayout } from "./ChannelLayout";
import { CategoryListItem } from "./CategoryListItem";

type Category = Awaited<ReturnType<typeof getCategories>>[number];

export const metadata = { title: "커뮤니티 채널" };

export default async function AdminCategoriesPage() {
  const session = await getActiveAuthSession();
  if (session?.user?.role !== "admin") {
    return redirectPage("/dashboard/student");
  }

  const categoriesList = await getCategories();
  // 새 채널은 기본으로 맨 뒤에 놓인다. 관리자가 숫자를 바꿀 수 있다.
  const nextSortOrder = categoriesList.reduce((max, category) => Math.max(max, category.sortOrder), 0) + 1;

  return (
    <WorkPage feature="admin" role={session.user.role} actorId={session.user.id!} pathname="/dashboard/admin/categories"
      title="커뮤니티 채널" skeleton="categories" readAt={getRequestNow()}>
    <ChannelLayout count={categoriesList.length} nextSortOrder={nextSortOrder}>
      {categoriesList.length === 0 ? (
        <EmptyState
          className="mt-4"
          title="등록된 채널이 없습니다"
          description="자유 게시판에 글을 쓰려면 채널이 하나 이상 필요합니다."
        />
      ) : (
        <ul className="flex flex-col">
          {categoriesList.map((cat: Category) => (
            <CategoryListItem key={cat.id} category={cat} />
          ))}
        </ul>
      )}
    </ChannelLayout>
    </WorkPage>
  );
}
