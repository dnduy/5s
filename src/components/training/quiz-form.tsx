import { ActionForm } from "@/components/ui/action-form";
import { submitQuizAction } from "@/server/actions/training";

/** Bài trắc nghiệm một đáp án. Nhãn phương án là vùng bấm lớn để làm trên điện thoại. */
export function QuizForm({
  courseId,
  questions,
  passScore,
}: {
  courseId: string;
  questions: { id: string; prompt: string; options: { id: string; label: string }[] }[];
  passScore: number;
}) {
  return (
    <ActionForm action={submitQuizAction.bind(null, courseId)} submitLabel="Nộp bài" pendingLabel="Đang chấm..." confirm="Nộp bài kiểm tra?">
      <p className="small muted" style={{ marginTop: 0 }}>
        {questions.length} câu, mỗi câu chọn một đáp án. Đạt từ {passScore}% số câu đúng là hoàn thành khóa; chưa đạt thì làm lại được.
      </p>
      <ol className="quiz">
        {questions.map((q, i) => (
          <li key={q.id} className="quiz-q">
            <fieldset>
              <legend>
                <span className="muted">Câu {i + 1}.</span> {q.prompt}
              </legend>
              {q.options.map((o) => (
                <label key={o.id} className="quiz-opt">
                  <input type="radio" name={`q_${q.id}`} value={o.id} required />
                  <span>{o.label}</span>
                </label>
              ))}
            </fieldset>
          </li>
        ))}
      </ol>
    </ActionForm>
  );
}
