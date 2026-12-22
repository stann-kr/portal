"use client";

import { useActionState, useId, useState } from "react";
import { createCategory, type CategoryState } from "@/lib/actions/categories";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorText } from "@/components/ui/error-text";

type CategoryFields = { name: string; slug: string; description: string; sortOrder: string };

// 칸 이름은 한글 라벨. 칸 안 글자와 도움말에는 라벨 자간을 물려주지 않는다.
const LABEL_CLASS = "label-ko flex flex-col gap-1.5 text-muted-foreground [&_input]:tracking-normal [&_textarea]:tracking-normal [&>span]:tracking-normal";

/** 새 채널 추가(캔버스 AdminCategories 왼쪽 열). */
export function CategoryForm({ defaultSortOrder = 0, inactive = false }: { defaultSortOrder?: number; inactive?: boolean }) {
  // 불러오는 화면의 같은 폼이 DOM에 남아 있어도 label이 이 칸을 가리키게 한다.
  const id = useId();
  const emptyFields = (): CategoryFields => ({ name: "", slug: "", description: "", sortOrder: String(defaultSortOrder) });
  // 서버 검증이 실패해도 입력이 사라지지 않도록 controlled field를 사용한다.
  const [fields, setFields] = useState<CategoryFields>(emptyFields);
  const [state, formAction, pending] = useActionState<CategoryState, FormData>(
    async (previous, data) => {
      try {
        const result = await createCategory(previous, data);
        if (result.success) {
          // 방금 추가한 채널 뒤의 순서를 다음 기본값으로 둔다.
          const added = Number(data.get("sortOrder"));
          setFields({ name: "", slug: "", description: "", sortOrder: String(Number.isSafeInteger(added) ? Math.max(added + 1, defaultSortOrder) : defaultSortOrder) });
        }
        return result;
      } catch {
        return { error: "채널을 추가하지 못했습니다. 다시 시도해 주세요." };
      }
    },
    {},
  );
  const update = (key: keyof CategoryFields) =>
    (event: React.ChangeEvent<HTMLInputElement>) =>
      setFields((current) => ({ ...current, [key]: event.target.value }));

  return (
    <form action={inactive ? undefined : formAction} className="flex flex-col gap-4 bg-panel px-3.5 py-4" aria-busy={pending}>
      <label htmlFor={`${id}-name`} className={LABEL_CLASS}>
        채널 이름
        <Input
          id={`${id}-name`}
          name="name"
          type="text"
          required
          maxLength={60}
          placeholder="예: 장비·셋업"
          value={fields.name}
          onChange={update("name")}
          disabled={pending}
        />
      </label>

      <div className={LABEL_CLASS}>
        <label htmlFor={`${id}-slug`}>주소 식별자</label>
        <Input
          id={`${id}-slug`}
          name="slug"
          type="text"
          required
          maxLength={60}
          placeholder="예: gear-and-setup"
          aria-describedby={`${id}-slug-help`}
          value={fields.slug}
          onChange={update("slug")}
          disabled={pending}
          className="font-mono md:text-ui"
        />
        <span id={`${id}-slug-help`} className="text-xs text-muted-foreground">영문 소문자, 숫자와 하이픈만 사용할 수 있습니다.</span>
      </div>

      <label htmlFor={`${id}-description`} className={LABEL_CLASS}>
        설명 (선택)
        <Input
          id={`${id}-description`}
          name="description"
          type="text"
          maxLength={200}
          value={fields.description}
          onChange={update("description")}
          disabled={pending}
        />
      </label>

      <label htmlFor={`${id}-sortOrder`} className={LABEL_CLASS}>
        정렬 순서(숫자)
        <Input
          id={`${id}-sortOrder`}
          name="sortOrder"
          type="number"
          value={inactive ? "" : fields.sortOrder}
          onChange={update("sortOrder")}
          disabled={pending}
          className="w-30 font-mono md:text-ui"
        />
      </label>

      {state.error && (
        <ErrorText role="alert">{state.error}</ErrorText>
      )}
      {state.success && (
        <p role="status" className="text-ui text-success">채널을 추가했습니다.</p>
      )}

      <Button type="submit" disabled={pending} size="touch" className="w-full md:h-8 md:w-auto md:self-start md:px-3.5 md:text-ui">
        {pending ? "추가 중..." : "채널 추가"}
      </Button>
    </form>
  );
}
