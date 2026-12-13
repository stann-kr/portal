import type { ReactNode } from "react";

export function LoginLayout({ bootstrap, children, cleanup }: {
  bootstrap?: ReactNode;
  children: ReactNode;
  cleanup?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-8">
      {bootstrap}
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-display text-foreground">
          Portal<span className="font-normal text-muted-foreground"> - Stann</span>
        </h1>
        <p className="text-md leading-6 text-secondary-foreground md:text-body md:leading-[22px]">
          수업 일정과 학습 기록을 계속하려면 로그인하세요.
        </p>
      </div>
      {children}
      <div className="border-t border-muted pt-4 text-ui text-muted-foreground">
        <p>계정이 필요하면 Stann에게 문의하세요.</p>
        {cleanup}
      </div>
    </div>
  );
}

export function PasswordLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-display text-foreground">새 비밀번호 설정</h1>
        <p className="text-md leading-6 text-secondary-foreground md:text-body md:leading-[22px]">
          Stann이 발급한 임시 비밀번호로 로그인했습니다. 계속하려면 본인만 아는 새 비밀번호를 정해 주세요.
        </p>
      </div>
      {children}
    </div>
  );
}
