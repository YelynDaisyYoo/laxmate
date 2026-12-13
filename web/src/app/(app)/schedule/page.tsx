import { EmptyState } from "@/components/ui/states";

export const metadata = { title: "일정" };

export default function Page() {
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-m-title-1 lg:text-title-1">일정</h1>
      <EmptyState title="곧 열려요" body="이 화면은 다음 단계에서 만들어요." />
    </div>
  );
}
