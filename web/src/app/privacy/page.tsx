import { LegalPage } from "@/components/ui/legal-page";

export const metadata = { title: "개인정보처리방침 · LaxMate" };

export default function PrivacyPage() {
  return (
    <LegalPage title="개인정보처리방침" updated="2026-12-14">
      <section className="flex flex-col gap-2">
        <h2>모으는 정보</h2>
        <ul>
          <li>로그인: 카카오 계정의 회원 번호</li>
          <li>프로필: 이름, 등번호, 리그(성별), 실력, 포지션, 주로 쓰는 손</li>
          <li>팀 활동: 소속 팀과 역할, 일정 참석 응답</li>
          <li>훈련 기록: 진행한 드릴과 시간, 집중·자신감 점수, 직접 적은 메모</li>
          <li>영상: 직접 붙인 유튜브 링크와 제목</li>
          <li>장소: 카카오 장소 번호, 검색어, 팀이 붙인 이름(주소와 좌표는 저장하지 않아요)</li>
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <h2>쓰는 곳</h2>
        <p>훈련을 짜고, 팀 일정과 참석을 맞추고, 기록과 피드백을 보여 주는 데만 써요. 광고에 쓰거나 다른 곳에 팔지 않아요.</p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>보는 사람</h2>
        <p>팀 정보·일정·참석은 같은 팀원이, 개인 기록과 &lsquo;나만&rsquo; 영상은 본인만 봐요. AI 피드백을 만들 때는 기록 내용이 AI 서비스로 보내질 수 있어요.</p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>탈퇴</h2>
        <p>팀에서 나가면 그 팀의 내 정보가 팀원에게 더 이상 보이지 않아요. 탈퇴를 원하시면 관리자에게 문의하세요.</p>
        <p>
          관리자 이메일:{" "}
          <a href="mailto:daisyyoo0315@gmail.com?subject=LaxMate%20%ED%83%88%ED%87%B4%20%EB%AC%B8%EC%9D%98" className="font-semibold underline underline-offset-2">
            daisyyoo0315@gmail.com
          </a>
        </p>
      </section>
    </LegalPage>
  );
}
