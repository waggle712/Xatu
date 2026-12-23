import { Compass } from 'lucide-react';
import { LinkButton } from '@/components/ui/primitives';

export default function NotFound() {
  return (
    <main className="lost">
      <div className="card empty">
        <span className="ico">
          <Compass size={22} aria-hidden />
        </span>
        <h1>There is no page here</h1>
        <p>The link may be old or mistyped.</p>
        <LinkButton href="/" variant="primary">
          Open the dashboard
        </LinkButton>
      </div>
    </main>
  );
}
