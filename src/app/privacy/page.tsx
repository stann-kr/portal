import type { ReactNode } from "react";

export const metadata = { title: "개인정보처리방침" };

/** 개정 시 이 날짜와 본문을 함께 바꾼다. */
const EFFECTIVE_DATE = "2026년 11월 25일";
const CONTACT_EMAIL = "portal@stann.kr";

/**
 * @file src/app/privacy/page.tsx
 * @description 로그인 없이 여는 개인정보처리방침. Google OAuth 동의 화면의 개인정보처리방침 링크가 이 주소를 가리킨다.
 * 외부 캘린더(Google·iCloud) 데이터의 사용 범위는 Google API 서비스 사용자 데이터 정책의 제한적 사용 요구를 따른다.
 */
export default function PrivacyPage() {
  return (
    <div className="mx-auto min-h-[100dvh] w-full max-w-[680px] bg-background px-5 py-12 text-foreground">
      <h1 className="text-2xl font-semibold tracking-display">개인정보처리방침</h1>
      <p className="label-ko mt-2 text-muted-foreground">Portal - Stann · 시행일 {EFFECTIVE_DATE}</p>

      <Section title="1. 포탈 소개">
        <p>
          Portal - Stann(이하 &ldquo;포탈&rdquo;)은 Stann Lumo(이하 &ldquo;Stann&rdquo;)가 직접 진행하는 개인 DJ 레슨을 위한 비공개 학습 관리
          서비스입니다. Stann과 레슨 학생이 레슨 일정, 과제·피드백, 커리큘럼, 노트와 질문을 관리하며, 계정은 Stann이 초대한 학생에게만
          발급됩니다.
        </p>
      </Section>

      <Section title="2. 처리하는 정보">
        <ul>
          <li>계정: 이메일 주소, 표시 이름, 활동명(선택), 비밀번호(암호화한 값만 보관), 역할(학생·Stann)</li>
          <li>가입 안내 메일: Stann이 계정을 만들거나 가입 링크를 다시 발급하면, 그 이메일 주소로 표시 이름과 가입 링크를 담은 메일을 보냅니다.</li>
          <li>레슨 기록: 레슨 일정, 과제와 제출물(믹스셋 링크·글·파일), 피드백, 노트, 디깅(트랙 링크와 메모, 플레이리스트와 디깅한 날, Stann의 디깅 피드백), 질문과 답변(고친 글과 고치기 전 글 포함), 커뮤니티 글과 댓글(고친 시각 포함)</li>
          <li>캘린더: 포탈에서 만든 일정과, Stann이 연결한 외부 캘린더(Google 캘린더·iCloud 캘린더)의 일정 제목·시간·설명·반복 규칙</li>
          <li>
            알림: 알림을 켠 기기마다 브라우저가 발급한 알림 수신 주소와 암호화 키, 받을 알림 종류 설정을 보관합니다. 그 기기에서 알림을 끄면
            지웁니다.
          </li>
          <li>게시물 읽음: 학생이 커뮤니티 게시물을 처음 연 시각(게시물마다 한 번). Stann만 볼 수 있고 다른 학생에게는 보이지 않습니다.</li>
          <li>새 글 표시: 읽지 않은 글과 댓글을 알리기 위해 커뮤니티 게시물을 마지막으로 본 시각(게시물마다 하나). 본인 화면의 표시에만 씁니다.</li>
          <li>
            설문: 답한 내용과 시각, 설문을 처음 연 시각. Stann이 이름과 함께 봅니다. &lsquo;모두&rsquo;에게 공개하는 설문은 답하기 전에 알리며,
            다른 레슨생에게 활동명(없으면 표시 이름)과 답이 보입니다. 이름이 나오지 않는다고 안내한 설문의 답은 결과에 이름을 보이지 않지만, 한
            사람이 한 번만 답하도록 누가 냈는지는 보관합니다. 설문을 영구 삭제하거나 계정을 삭제하면 함께 지웁니다.
          </li>
          <li>가이드 연습: 해 본 과제와 단계별 결과, 연습한 시각을 기록합니다. 본인과 Stann만 볼 수 있습니다. 결과는 도구의 단계마다 최근 30개와 최고 기록 1개만 보관하며 계정을 삭제하면 연습 기록도 함께 지웁니다.</li>
          <li>노트 열람: 학생이 자기 노트나 그룹 노트를 마지막으로 연 시각(노트마다 하나). Stann만 볼 수 있고 노트나 계정을 삭제하면 함께 지웁니다.</li>
          <li>Stann의 알림: Stann이 보낸 짧은 알림의 내용과 받는 학생, 학생이 그 알림을 열거나 &ldquo;확인&rdquo;을 누른 시각. 읽은 시각은 Stann만 볼 수 있습니다. Stann이 알림을 지우거나 계정을 삭제하면 함께 지웁니다.</li>
          <li>과제 임시 저장: 학생이 과제·자유 제출에 쓰고 있는 글과 링크(제출 전 작성 내용). 다른 기기에서 이어 쓸 수 있도록 계정에 보관하며, 본인만 볼 수 있고 Stann도 보지 않습니다. 제출하면 지웁니다.</li>
          <li>운영 정보: 로그인 유지를 위한 세션 쿠키, 로그인 시도 제한에 쓰는 접속 IP, 요청·오류 기록</li>
          <li>기기 저장: 작성 중인 글이 사라지지 않도록 쓰는 기기의 브라우저 저장소에 초안을 임시로 보관합니다.</li>
        </ul>
        <p>이 정보는 레슨 운영과 포탈 제공에만 사용하며, 광고나 마케팅에는 사용하지 않습니다.</p>
      </Section>

      <Section title="3. Google 사용자 데이터">
        <p>Stann이 Google 계정을 연결하면 포탈은 다음 권한만 요청합니다.</p>
        <ul>
          <li>캘린더 목록 읽기: 학생별로 동기화할 캘린더를 고르고 연결한 계정을 표시하기 위해</li>
          <li>일정 읽기·쓰기: 선택한 캘린더와 포탈의 레슨·일정을 양방향으로 맞추기 위해</li>
        </ul>
        <p>
          Google API에서 받은 정보는 포탈 화면에 일정을 보여 주고 선택한 캘린더와 동기화하는 데에만 사용합니다. 광고, 판매, 제3자 제공, 신용
          평가, AI·머신러닝 모델 학습에는 사용하지 않으며, 사람이 읽는 것은 사용자의 동의가 있거나 보안·법적 의무 또는 오류 해결에 필요한
          경우로 한정합니다. 포탈의 Google API 정보 사용과 다른 앱으로의 전송은{" "}
          <a
            className="font-medium text-foreground hover:bg-plate-key"
            href="https://developers.google.com/terms/api-services-user-data-policy"
            rel="noreferrer"
            target="_blank"
          >
            Google API 서비스 사용자 데이터 정책 <span aria-hidden="true">↗</span>
          </a>
          의 제한적 사용(Limited Use) 요구사항을 따릅니다.
        </p>
      </Section>

      <Section title="4. 외부 서비스">
        <p>정보를 판매하거나 다른 목적으로 제공하지 않으며, 포탈 운영에 필요한 범위에서 다음 서비스를 이용합니다.</p>
        <ul>
          <li>Cloudflare: 포탈의 서버, 데이터베이스와 파일 저장소, 가입 안내 메일 발송(Cloudflare Email Service). 정보는 미국 등 국외 데이터센터에서 처리될 수 있습니다.</li>
          <li>
            Google·Apple: Stann이 학생의 캘린더 동기화를 켠 경우에만, 그 학생의 레슨·일정 제목·시간·설명이 Stann의 Google 캘린더나 iCloud
            캘린더에 기록됩니다. 캘린더를 함께 공유받은 학생은 그 일정을 해당 캘린더에서도 볼 수 있습니다.
          </li>
          <li>
            브라우저 알림 서비스(Google·Apple·Mozilla 등 쓰는 브라우저의 제공자): 알림을 켠 경우에만, 알림 내용(과제·질문 제목, 작성자 표시
            이름, 레슨 시각 등)이 암호화된 채 이 서비스를 거쳐 기기로 전달됩니다.
          </li>
          <li>
            YouTube·SoundCloud 등 음악 사이트: 디깅에 트랙 링크를 넣으면 포탈 서버가 그 링크의 사이트에서 곡 제목·아티스트를 받아 옵니다.
            이때 전달되는 것은 링크 주소뿐이며 학생의 계정 정보나 접속 주소는 전달되지 않습니다.
          </li>
          <li>
            포탈 안에서 YouTube·SoundCloud 영상·음원을 재생하면 보는 사람의 브라우저가 그 사이트에 직접 연결되며, 그 사이트의 방침이
            적용됩니다.
          </li>
        </ul>
      </Section>

      <Section title="5. 보관과 보호">
        <ul>
          <li>
            비밀번호는 원문을 저장하지 않고, 되돌릴 수 없는 방식(bcrypt)으로 암호화한 값만 보관합니다. Stann을 포함해 누구도 학생이 정한
            비밀번호를 알 수 없습니다.
          </li>
          <li>외부 캘린더 로그인 정보(Google 토큰, iCloud 앱 전용 암호)는 암호화해 저장하고 화면에 다시 보여 주지 않습니다.</li>
          <li>모든 전송 구간은 HTTPS로 암호화합니다.</li>
          <li>
            과제·피드백·노트·1:1 질문·디깅 같은 레슨 기록은 본인과 Stann만 볼 수 있습니다. 커뮤니티 글과 댓글은 포탈의 모든 학생과 Stann이
            볼 수 있고, 활동명을 정하면 다른 레슨생에게는 활동명이, Stann에게는 표시 이름도 함께 보입니다. 활동명과 표시 이름이 모두 없으면 이메일 주소의 @ 앞부분이 이름으로 보이며, 이메일
            주소 전체는 다른 학생에게 보이지 않습니다.
          </li>
          <li>
            정보는 레슨을 이어 가는 동안 보관합니다. 수강이 끝난 뒤 커뮤니티 멤버로 남아 있는 동안에는 계정과 커뮤니티 활동 내역, 지난 레슨 기록을 계속 보관합니다. 삭제를 요청하면 지체 없이 지우며, 장애 복구용 백업에 남은 사본은 백업 보관 기간이 지나면
            함께 지워집니다.
          </li>
        </ul>
      </Section>

      <Section title="6. 학생의 권리와 연결 해제">
        <ul>
          <li>학생은 언제든 자기 정보의 열람, 정정, 삭제와 처리 중단을 아래 연락처로 요청할 수 있습니다.</li>
          <li>
            Stann은 포탈의 캘린더 동기화 설정에서 언제든 외부 캘린더 연결을 해제할 수 있습니다. 해제하면 저장한 로그인 정보와 동기화 기록을
            삭제합니다. Google 쪽 권한은{" "}
            <a className="font-medium text-foreground hover:bg-plate-key" href="https://myaccount.google.com/permissions" rel="noreferrer" target="_blank">
              Google 계정 권한 페이지 <span aria-hidden="true">↗</span>
            </a>
            에서도 철회할 수 있습니다.
          </li>
        </ul>
      </Section>

      <Section title="7. 문의">
        <p>
          개인정보 관련 문의는{" "}
          <a className="font-medium text-foreground hover:bg-plate-key" href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>
          로 보내 주세요. 방침이 바뀌면 이 페이지의 시행일과 내용을 갱신합니다.
        </p>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8 space-y-3 text-body leading-relaxed [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1.5">
      <h2 className="band text-ui font-semibold tracking-[0.02em]">{title}</h2>
      {children}
    </section>
  );
}
