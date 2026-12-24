'use client';

import {
  addDays,
  SURVEY_MIN,
  type SurveyQuestion,
  type SurveyResults,
  type SurveyView,
  todayIst,
  type WelfareView,
} from '@xatu/shared';
import { Cake, HeartHandshake, Plus, X } from 'lucide-react';
import { useState } from 'react';
import {
  CheckField,
  orNull,
  PersonSelect,
  TextField,
  useOrg,
  usePost,
} from '@/components/people/bits';
import { useMay, useMe } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import { Modal } from '@/components/ui/dialog';
import { DateField, SelectField } from '@/components/ui/filters';
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorState,
  Loading,
  Notice,
  PageHeader,
} from '@/components/ui/primitives';
import { BarList } from '@/components/ui/charts';
import { useData } from '@/components/use-list';
import { ago, calendarDay, plural } from '@/lib/client/format';

const birthdayText = (d: string) =>
  new Date(`2024-${d}T12:00:00Z`).toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
  });

export default function Welfare() {
  const me = useMe();
  const may = useMay();
  const { data, error, reload } = useData<WelfareView>('people/welfare');
  const { data: org } = useOrg();
  const [open, setOpen] = useState<'thank' | 'survey' | null>(null);
  const [answer, setAnswer] = useState<SurveyView | null>(null);
  const [results, setResults] = useState<SurveyView | null>(null);
  const [close, setClose] = useState<SurveyView | null>(null);
  const [hide, setHide] = useState<WelfareView['thanks'][number] | null>(null);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading />;
  const surveys = may('POST /admin/people/surveys');
  const hides = may('POST /admin/people/recognitions/:id/hide');
  return (
    <>
      <PageHeader
        title="Employee welfare"
        lead="Thank a colleague, answer a survey, and remember birthdays."
        actions={
          <>
            {surveys && <Button onClick={() => setOpen('survey')}>Start a survey</Button>}
            {me?.employeeId && (
              <Button variant="primary" icon={HeartHandshake} onClick={() => setOpen('thank')}>
                Thank a colleague
              </Button>
            )}
          </>
        }
      />
      <div className="grid main-side">
        <div className="stack loose">
          {data.surveys.length > 0 && (
            <Card title="Surveys" note="No name is stored with an answer." flush>
              <ul className="mini-list">
                {data.surveys.map((s) => (
                  <li key={s.id}>
                    <div>
                      <span className="strong">{s.title}</span>{' '}
                      {s.answered && <Badge tone="good">Answered</Badge>}
                      <p className="muted small">
                        {s.open ? `Open until ${calendarDay(s.closesOn, true)}` : 'Closed'}
                        {s.answers !== null && `, ${plural(s.answers, 'answer')}`}
                      </p>
                    </div>
                    <div className="end row tight">
                      {me?.employeeId && s.open && !s.answered && (
                        <Button size="sm" variant="primary" onClick={() => setAnswer(s)}>
                          Answer<span className="sr-only"> {s.title}</span>
                        </Button>
                      )}
                      {surveys && s.open && (
                        <Button size="sm" onClick={() => setClose(s)}>
                          Close<span className="sr-only"> {s.title}</span>
                        </Button>
                      )}
                      {surveys && !s.open && (
                        <Button size="sm" onClick={() => setResults(s)}>
                          Results<span className="sr-only"> of {s.title}</span>
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card title="Thanks" flush>
            {data.thanks.length === 0 ? (
              <Empty small icon={HeartHandshake} title="No thanks yet">
                Someone helped you this week? Say it here, everyone can read it.
              </Empty>
            ) : (
              <ul className="mini-list">
                {data.thanks.map((t) => (
                  <li key={t.id}>
                    <div>
                      <p>
                        <span className="strong">{t.from}</span> thanks{' '}
                        <span className="strong">{t.to.name}</span>
                      </p>
                      <p className="pre">{t.text}</p>
                      <p className="muted small">{ago(t.at)}</p>
                    </div>
                    {hides && (
                      <Button size="sm" onClick={() => setHide(t)}>
                        Hide<span className="sr-only"> the thanks to {t.to.name}</span>
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="side-col stack loose">
          <Card title="Birthdays" note="The next 30 days" flush>
            {data.birthdays.length === 0 ? (
              <p className="card-note">None in the next 30 days.</p>
            ) : (
              <ul className="mini-list">
                {data.birthdays.map((b) => (
                  <li key={`${b.name}${b.day}`}>
                    <span className="row tight">
                      <Cake size={17} aria-hidden /> {b.name}
                    </span>
                    <span>{birthdayText(b.day)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {data.mine && <MyBirthday mine={data.mine} onDone={reload} />}
        </div>
      </div>
      {open === 'thank' && org && (
        <ThankForm
          people={org.people.filter((p) => p.id !== me?.employeeId)}
          onClose={() => setOpen(null)}
          onDone={reload}
        />
      )}
      {open === 'survey' && <SurveyForm onClose={() => setOpen(null)} onDone={reload} />}
      {answer && <AnswerForm survey={answer} onClose={() => setAnswer(null)} onDone={reload} />}
      {results && <Results survey={results} onClose={() => setResults(null)} />}
      {close && (
        <ConfirmAction
          title={`Close “${close.title}”`}
          lead="Nobody can answer any more, and the results open."
          label="Close survey"
          path={`people/surveys/${close.id}/close`}
          body={(reason) => ({ reason })}
          done="Survey closed"
          onClose={() => setClose(null)}
          onDone={reload}
        />
      )}
      {hide && (
        <ConfirmAction
          title="Hide this thank-you"
          lead={hide.text}
          label="Hide"
          danger
          path={`people/recognitions/${hide.id}/hide`}
          body={(reason) => ({ reason })}
          done="Hidden"
          onClose={() => setHide(null)}
          onDone={reload}
        />
      )}
    </>
  );
}

function MyBirthday(props: { mine: NonNullable<WelfareView['mine']>; onDone: () => void }) {
  const { mine } = props;
  const [month, setMonth] = useState(mine.birthday?.slice(0, 2) ?? '');
  const [d, setDay] = useState(mine.birthday?.slice(3) ?? '');
  const [show, setShow] = useState(mine.show);
  const { post, busy } = usePost();
  const two = (n: number) => String(n).padStart(2, '0');
  return (
    <Card title="Your birthday" note="Only if you like. The year is never asked.">
      <div className="stack tight">
        <div className="row tight">
          <SelectField
            label="Day"
            value={d}
            onChange={setDay}
            options={[
              ['', '—'],
              ...Array.from({ length: 31 }, (_, i) => [two(i + 1), String(i + 1)] as const),
            ]}
          />
          <SelectField
            label="Month"
            value={month}
            onChange={setMonth}
            options={[
              ['', '—'],
              ...Array.from({ length: 12 }, (_, i) => {
                const name = new Date(Date.UTC(2024, i, 1)).toLocaleDateString('en-IN', {
                  timeZone: 'UTC',
                  month: 'long',
                });
                return [two(i + 1), name] as const;
              }),
            ]}
          />
        </div>
        <CheckField checked={show} onChange={setShow}>
          Show it to the team
        </CheckField>
        <Button
          busy={busy !== null}
          onClick={() =>
            void post(
              'people/me/birthday',
              { birthday: month && d ? `${month}-${d}` : null, show },
              'Saved',
              props.onDone,
            )
          }
        >
          Save
        </Button>
      </div>
    </Card>
  );
}

function ThankForm(props: {
  people: { id: string; name: string }[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [toId, setTo] = useState('');
  const [text, setText] = useState('');
  return (
    <ConfirmAction
      title="Thank a colleague"
      label="Say thanks"
      path="people/recognitions"
      minReason={0}
      body={() => (toId ? { toId, text: text.trim() } : 'Choose a colleague.')}
      done="Sent. They get a notice."
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <PersonSelect
        label="Who"
        value={toId}
        onChange={setTo}
        people={props.people}
        none="Choose a colleague"
      />
      <TextField
        label="What did they do?"
        area
        required
        max={500}
        value={text}
        hint="The whole team can read this."
        onChange={setText}
      />
    </ConfirmAction>
  );
}

function SurveyForm(props: { onClose: () => void; onDone: () => void }) {
  const [title, setTitle] = useState('');
  const [about, setAbout] = useState('');
  const [closesOn, setCloses] = useState(addDays(todayIst(), 7));
  const [questions, setQuestions] = useState<SurveyQuestion[]>([{ text: '', kind: 'rating' }]);
  const change = (i: number, q: Partial<SurveyQuestion>) =>
    setQuestions(questions.map((x, j) => (j === i ? { ...x, ...q } : x)));
  return (
    <ConfirmAction
      wide
      title="Start a survey"
      lead={`Everyone in the team gets it. Results open after it closes, with at least ${SURVEY_MIN} answers.`}
      label="Start survey"
      path="people/surveys"
      minReason={0}
      body={() => ({
        title: title.trim(),
        about: orNull(about),
        closesOn,
        questions: questions.map((q) => ({ ...q, text: q.text.trim() })),
      })}
      done="Survey started"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <div className="form-grid">
        <TextField label="Title" value={title} max={160} required onChange={setTitle} />
        <DateField label="Open until" value={closesOn} min={todayIst()} onChange={setCloses} />
        <TextField label="What it is about" area value={about} max={1000} onChange={setAbout} />
      </div>
      {questions.map((q, i) => (
        <div key={i} className="form-grid">
          <TextField
            label={`Question ${i + 1}`}
            value={q.text}
            max={300}
            required
            onChange={(text) => change(i, { text })}
          />
          <div className="row tight" style={{ flexWrap: 'nowrap', alignItems: 'flex-end' }}>
            <SelectField
              label="Answer"
              value={q.kind}
              onChange={(kind) => change(i, { kind: kind as SurveyQuestion['kind'] })}
              options={[
                ['rating', '1 to 5'],
                ['text', 'Own words'],
              ]}
            />
            {questions.length > 1 && (
              <Button
                icon={X}
                aria-label={`Remove question ${i + 1}`}
                onClick={() => setQuestions(questions.filter((_, j) => j !== i))}
              />
            )}
          </div>
        </div>
      ))}
      {questions.length < 20 && (
        <Button
          icon={Plus}
          onClick={() => setQuestions([...questions, { text: '', kind: 'rating' }])}
        >
          Add a question
        </Button>
      )}
    </ConfirmAction>
  );
}

function AnswerForm(props: { survey: SurveyView; onClose: () => void; onDone: () => void }) {
  const { survey: s } = props;
  const [answers, setAnswers] = useState<(number | string | null)[]>(
    s.questions.map((q) => (q.kind === 'text' ? '' : null)),
  );
  const set = (i: number, v: number | string) =>
    setAnswers(answers.map((a, j) => (j === i ? v : a)));
  return (
    <ConfirmAction
      wide
      title={s.title}
      lead={s.about}
      label="Send answers"
      path={`people/surveys/${s.id}/answer`}
      minReason={0}
      body={() =>
        answers.some((a) => a === null) ? 'Choose a number for every question.' : { answers }
      }
      done="Thank you. Your answers are saved without your name."
      onClose={props.onClose}
      onDone={props.onDone}
    >
      {s.questions.map((q, i) =>
        q.kind === 'text' ? (
          <TextField
            key={i}
            label={q.text}
            area
            max={2000}
            value={String(answers[i])}
            onChange={(v) => set(i, v)}
          />
        ) : (
          <fieldset key={i} className="choices">
            <legend>{q.text}</legend>
            <div className="row tight">
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className="choice">
                  <input
                    type="radio"
                    name={`q${i}`}
                    checked={answers[i] === n}
                    onChange={() => set(i, n)}
                  />
                  <span>
                    {n}
                    {n === 1 && <span className="muted small"> not at all</span>}
                    {n === 5 && <span className="muted small"> very much</span>}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ),
      )}
      <Notice>Only that you answered is noted, so nobody answers twice. Not what you said.</Notice>
    </ConfirmAction>
  );
}

function Results({ survey, onClose }: { survey: SurveyView; onClose: () => void }) {
  const { data: r, error } = useData<SurveyResults>(`people/surveys/${survey.id}/results`);
  return (
    <Modal wide title={survey.title} lead={r && plural(r.answers, 'answer')} onClose={onClose}>
      {error ? (
        <ErrorState message={error} />
      ) : !r ? (
        <Loading rows={3} />
      ) : !r.enough ? (
        <Notice>
          Fewer than {SURVEY_MIN} people answered. The answers stay hidden, because they could show
          who said what.
        </Notice>
      ) : (
        <div className="stack loose">
          {r.questions.map((q) => (
            <section key={q.text} className="stack tight">
              <h3>{q.text}</h3>
              {q.average !== null && q.counts && (
                <>
                  <p>Average {q.average.toFixed(1)} of 5</p>
                  <BarList
                    rows={q.counts.map((n, i) => ({
                      key: String(i),
                      name: String(i + 1),
                      value: n,
                      text: plural(n, 'answer'),
                    }))}
                  />
                </>
              )}
              {q.texts.map((t, i) => (
                <blockquote key={i} className="quote pre">
                  {t}
                </blockquote>
              ))}
            </section>
          ))}
        </div>
      )}
    </Modal>
  );
}
