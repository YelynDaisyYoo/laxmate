import { LegalPage } from "@/components/ui/legal-page";

export const metadata = { title: "이용약관 · LaxMate" };

export default function TermsPage() {
  return (
    <LegalPage title="이용약관" updated="2026-12-14">
      <section className="flex flex-col gap-2">
        <h2>서비스</h2>
        <p>LaxMate는 식시즈 라크로스 팀과 선수가 훈련을 짜고, 일정을 맞추고, 기록을 남기도록 돕는 서비스예요. 카카오 계정으로 로그인해서 써요.</p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>지켜 주세요</h2>
        <ul>
          <li>팀원의 이름·등번호·기록은 팀 안에서만 쓰고 밖으로 옮기지 않아요.</li>
          <li>올리는 영상 링크와 사진은 본인이 올릴 권리가 있는 것만 올려요.</li>
          <li>다른 사람의 계정이나 초대 코드를 함부로 쓰지 않아요.</li>
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <h2>드릴과 훈련 안내</h2>
        <p>드릴과 자동으로 짠 훈련은 참고용이에요. 실제 훈련은 선수의 몸 상태와 현장 상황에 맞게 코치와 운영진이 판단해 진행해 주세요.</p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>바뀔 수 있어요</h2>
        <p>서비스와 이 약관은 바뀔 수 있고, 바뀌면 앱에서 알려 드려요.</p>
      </section>
    </LegalPage>
  );
}
