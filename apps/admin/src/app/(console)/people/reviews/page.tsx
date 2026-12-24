'use client';

import {
  addDays,
  REVIEW_KINDS,
  type ReviewText,
  type TeamReviewsView,
  type TeamReviewView,
  todayIst,
} from '@xatu/shared';
import { ClipboardCheck } from 'lucide-react';
import { useState } from 'react';
import { CheckField, orNull, TextField, usePost, Yes } from '@/components/people/bits';
import { useMay } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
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
import { useData } from '@/components/use-list';
import { calendarDay, count, day, plural } from '@/lib/client/format';

const KIND: Record<string, string> = {
  monthly: 'Every month',
  quarterly: 'Every quarter',
  half_yearly: 'Every half year',
  annual: 'Every year',
};
const RATING = [
  'Needs a lot of support',
  'Still growing into it',
  'Does the job well',
  'Does more than expected',
  'Outstanding',
];

export default function Reviews() {
  const { data, error, reload } = useData<TeamReviewsView>('people/reviews');
  const manages = useMay()('POST /admin/people/review-rounds');
  const [round, setRound] = useState(false);
  const [write, setWrite] = useState<{ review: TeamReviewView; as: 'self' | 'manager' } | null>(
    null,
  );
  const [close, setClose] = useState<TeamReviewsView['rounds'][number] | null>(null);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading />;
  const nothing = data.mine.length + data.toWrite.length + data.rounds.length === 0;
  return (
    <>
      <PageHeader
        title="Performance reviews"
        lead="A talk about how work is going, apart from points and the leaderboard."
        actions={
          manages && (
            <Button variant="primary" onClick={() => setRound(true)}>
              Start a round
            </Button>
          )
        }
      />
      <div className="stack loose">
        {data.toWrite.length > 0 && (
          <div className="stack tight">
            <h2>To write for your team</h2>
            <div className="grid cols-2 top">
              {data.toWrite.map((r) => (
                <Review key={r.id} r={r} onWrite={setWrite} onDone={reload} />
              ))}
            </div>
          </div>
        )}
        {data.mine.length > 0 && (
          <div className="stack tight">
            <h2>Yours</h2>
            <div className="grid cols-2 top">
              {data.mine.map((r) => (
                <Review key={r.id} r={r} onWrite={setWrite} onDone={reload} />
              ))}
            </div>
          </div>
        )}
        {data.rounds.length > 0 && (
          <Card title="Rounds" flush>
            <ul className="mini-list">
              {data.rounds.map((x) => (
                <li key={x.id}>
                  <div>
                    <span className="strong">{x.name}</span>
                    <p className="muted small">
                      {KIND[x.kind]}, {calendarDay(x.from, true)} to {calendarDay(x.to, true)}.{' '}
                      {count(x.shared)} of {plural(x.people, 'review')} shared
                    </p>
                    {x.noReviewer.length > 0 && !x.closedAt && (
                      <p className="small">
                        Nobody reviews {x.noReviewer.join(', ')}: they report to no one.
                      </p>
                    )}
                  </div>
                  <span className="end">
                    {x.closedAt ? (
                      <Badge>Closed {day(x.closedAt)}</Badge>
                    ) : (
                      <Button size="sm" onClick={() => setClose(x)}>
                        Close<span className="sr-only"> {x.name}</span>
                      </Button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {nothing && (
          <Card>
            <Empty icon={ClipboardCheck} title="No reviews yet">
              HR starts a round. Then you write your part, and the person you report to writes
              theirs.
            </Empty>
          </Card>
        )}
        <Notice>
          Nothing here changes a salary, a title or a job by itself. People decide that, in a
          conversation.
        </Notice>
      </div>
      {round && <RoundForm onClose={() => setRound(false)} onDone={reload} />}
      {write && (
        <WriteForm
          review={write.review}
          as={write.as}
          onClose={() => setWrite(null)}
          onDone={reload}
        />
      )}
      {close && (
        <ConfirmAction
          title={`Close “${close.name}”`}
          lead="Nobody can write in it any more. Shared reviews stay readable."
          label="Close round"
          path={`people/review-rounds/${close.id}/close`}
          body={(reason) => ({ reason })}
          done="Round closed"
          onClose={() => setClose(null)}
          onDone={reload}
        />
      )}
    </>
  );
}

function Words({ title, t }: { title: string; t: ReviewText }) {
  return (
    <section className="quote stack tight">
      <h3>{title}</h3>
      <div>
        <p className="muted small">What went well</p>
        <p className="pre">{t.went}</p>
      </div>
      <div>
        <p className="muted small">What to work on</p>
        <p className="pre">{t.improve}</p>
      </div>
      {t.goals && (
        <div>
          <p className="muted small">Goals</p>
          <p className="pre">{t.goals}</p>
        </div>
      )}
    </section>
  );
}

function Review(props: {
  r: TeamReviewView;
  onWrite: (w: { review: TeamReviewView; as: 'self' | 'manager' }) => void;
  onDone: () => void;
}) {
  const { r } = props;
  const { post, busy } = usePost();
  return (
    <Card
      title={r.isMe ? r.round.name : r.employee.name}
      note={
        r.isMe
          ? `Reviewed by ${r.reviewer?.name ?? 'nobody yet'}`
          : `${r.round.name}, ${calendarDay(r.round.from)} to ${calendarDay(r.round.to)}`
      }
      action={
        r.acknowledgedAt ? (
          <Badge tone="good">Read</Badge>
        ) : r.sharedAt ? (
          <Badge tone="info">Shared</Badge>
        ) : (
          <Badge tone="warn">Open</Badge>
        )
      }
    >
      <div className="stack">
        <p className="muted small">
          In this time: {plural(r.facts.tasks, 'approved task')}, {count(r.facts.onTime)} on time,{' '}
          {plural(r.facts.points, 'point')}.
        </p>
        {r.self && <Words title={r.isMe ? 'Your part' : 'Their part'} t={r.self} />}
        {!r.self && !r.isMe && <p className="muted small">They have not written their part yet.</p>}
        {r.manager && (
          <>
            <Words title={`From ${r.reviewer?.name ?? 'the reviewer'}`} t={r.manager} />
            <p>
              <Badge tone="info">
                {r.manager.rating} of 5: {RATING[r.manager.rating - 1]}
              </Badge>
            </p>
          </>
        )}
        <div className="row tight">
          {r.isMe && !r.sharedAt && !r.round.closed && (
            <Button onClick={() => props.onWrite({ review: r, as: 'self' })}>
              {r.self ? 'Change your part' : 'Write your part'}
            </Button>
          )}
          {r.mayReview && (
            <Button variant="primary" onClick={() => props.onWrite({ review: r, as: 'manager' })}>
              {r.manager ? 'Go on writing' : 'Write the review'}
            </Button>
          )}
          {r.isMe && r.sharedAt && !r.acknowledgedAt && (
            <Button
              variant="primary"
              busy={busy !== null}
              onClick={() =>
                void post(
                  `people/reviews/${r.id}/acknowledge`,
                  {},
                  'Noted that you read it',
                  props.onDone,
                )
              }
            >
              I have read it
            </Button>
          )}
          {r.isMe && r.acknowledgedAt && <Yes>You read it on {day(r.acknowledgedAt)}</Yes>}
        </div>
      </div>
    </Card>
  );
}

function RoundForm(props: { onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState('quarterly');
  const [from, setFrom] = useState(addDays(todayIst(), -90));
  const [to, setTo] = useState(todayIst());
  return (
    <ConfirmAction
      title="Start a round"
      lead="Makes one review for everyone who reports to someone, and tells them."
      label="Start round"
      path="people/review-rounds"
      minReason={0}
      body={() => ({ name: name.trim(), kind, from, to })}
      done="Round started"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <TextField
        label="Name"
        value={name}
        max={80}
        required
        placeholder="First quarter 2027"
        onChange={setName}
      />
      <SelectField
        label="How often"
        value={kind}
        onChange={setKind}
        options={REVIEW_KINDS.map((k) => [k, KIND[k]!] as const)}
      />
      <div className="form-grid">
        <DateField label="Work from" value={from} onChange={setFrom} />
        <DateField label="Work until" value={to} min={from} onChange={setTo} />
      </div>
    </ConfirmAction>
  );
}

function WriteForm(props: {
  review: TeamReviewView;
  as: 'self' | 'manager';
  onClose: () => void;
  onDone: () => void;
}) {
  const { review: r, as } = props;
  const before = as === 'self' ? r.self : r.manager;
  const [f, setF] = useState({
    went: before?.went ?? '',
    improve: before?.improve ?? '',
    goals: before?.goals ?? '',
  });
  const [rating, setRating] = useState(String(r.manager?.rating ?? ''));
  const [share, setShare] = useState(false);
  return (
    <ConfirmAction
      wide
      title={as === 'self' ? 'Your part' : `Review for ${r.employee.name}`}
      lead={
        as === 'self'
          ? 'The person who reviews you reads this.'
          : 'Kind, clear and about the work. They read it once you share it.'
      }
      label={as === 'manager' && !share ? 'Save draft' : as === 'manager' ? 'Share' : 'Save'}
      path={`people/reviews/${r.id}/${as}`}
      minReason={0}
      body={() => {
        const text = { went: f.went.trim(), improve: f.improve.trim(), goals: orNull(f.goals) };
        if (as === 'self') return text;
        return rating ? { ...text, rating: Number(rating), share } : 'Choose a rating.';
      }}
      done={as === 'manager' && share ? 'Shared. They get a notice.' : 'Saved'}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <TextField
        label="What went well"
        area
        required
        max={5000}
        value={f.went}
        onChange={(went) => setF({ ...f, went })}
      />
      <TextField
        label="What to work on"
        area
        required
        max={5000}
        value={f.improve}
        onChange={(improve) => setF({ ...f, improve })}
      />
      <TextField
        label="Goals for the next time"
        area
        max={5000}
        value={f.goals}
        onChange={(goals) => setF({ ...f, goals })}
      />
      {as === 'manager' && (
        <>
          <SelectField
            label="Overall"
            value={rating}
            onChange={setRating}
            options={[
              ['', 'Choose'],
              ...RATING.map((t, i) => [String(i + 1), `${i + 1}. ${t}`] as const),
            ]}
          />
          <CheckField checked={share} onChange={setShare}>
            Share it with {r.employee.name} now
            <span className="muted small" style={{ display: 'block' }}>
              After that it can’t be changed.
            </span>
          </CheckField>
        </>
      )}
    </ConfirmAction>
  );
}
