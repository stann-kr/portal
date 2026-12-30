import { formatKstMonthDayTime } from "@/lib/kst-format";
import { splitSurveyAnswer, visibleSurveyQuestions, type SurveyAnswerValue, type SurveyQuestion, type SurveyQuestionResult } from "@/lib/survey";

/** 학생의 제출 내역과 관리자가 보는 이름 공개 응답에 같은 읽기 전용 형식을 쓴다. */
export function SurveyEntryAnswers({ entry, questions }: {
  entry: { submittedAt: Date; answers: Record<string, SurveyAnswerValue>; named?: boolean };
  questions: (SurveyQuestion | SurveyQuestionResult)[];
}) {
  return (
    <>
      <p className="text-ui text-secondary-foreground">
        {formatKstMonthDayTime(entry.submittedAt)} 제출
        {entry.named === undefined ? null : entry.named ? " · 이름과 함께" : " · 이름 없음"}
      </p>
      <ol className="flex flex-col gap-4 break-words py-4">
        {visibleSurveyQuestions(questions, entry.answers).map((question, index) => {
          const value = entry.answers[question.id];
          const { choice, note } = splitSurveyAnswer(value);
          const text = typeof value === "string" ? value : note;
          const picks: number[] = Array.isArray(choice) ? choice : typeof choice === "number" ? [choice] : [];
          const labels = picks.map((pick) => {
            if (question.kind === "SCALE") {
              const min = "minLabel" in question ? question.minLabel : question.scaleMinLabel;
              const max = "maxLabel" in question ? question.maxLabel : question.scaleMaxLabel;
              const label = pick === 1 ? min : pick === 5 ? max : "";
              return label ? `${pick} ${label}` : String(pick);
            }
            if (question.kind === "TEXT") return "";
            const option = question.options[pick];
            return typeof option === "string" ? option : option?.label;
          });
          if ((question.kind === "SINGLE" || question.kind === "MULTI") && question.otherLabel && note
            && (question.kind === "MULTI" || choice === null)) labels.push(question.otherLabel);
          return (
            <li key={question.id} className="flex flex-col gap-1 whitespace-pre-wrap text-body text-foreground">
              <h3 className="text-ui font-medium text-secondary-foreground">{index + 1}. {question.prompt}</h3>
              {labels.length ? <p>{labels.join(" · ")}</p> : null}
              {text ? <p>{text}</p> : null}
              {!labels.length && !text ? <p className="text-muted-foreground">답하지 않음</p> : null}
            </li>
          );
        })}
      </ol>
    </>
  );
}
