'use client';

import { REFUND_LIMIT_PAISE } from '@xatu/shared';
import { Monitor, Moon, Sun } from 'lucide-react';
import { RoleTable } from '@/components/role-table';
import { type Theme, useTheme } from '@/components/shell/theme';
import { useMe } from '@/components/staff-context';
import { Card, Facts, PageHeader } from '@/components/ui/primitives';
import { money } from '@/lib/client/format';
import { roleName } from '@/lib/client/access';

const THEMES: { value: Theme; label: string; about: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', about: 'Cream background', icon: Sun },
  { value: 'dark', label: 'Dark', about: 'Easier at night', icon: Moon },
  { value: 'system', label: 'Same as this computer', about: 'Changes with it', icon: Monitor },
];

export default function SettingsPage() {
  const me = useMe();
  const [theme, setTheme] = useTheme();
  if (!me) return null;
  const limit = me.role && REFUND_LIMIT_PAISE[me.role];
  return (
    <>
      <PageHeader
        title="Settings"
        lead="Your account and how this console looks on this computer."
      />
      <div className="stack loose">
        <div className="grid cols-2">
          <Card title="Your account">
            <Facts
              items={[
                ['Name', me.name],
                ['Phone', me.phone],
                ['Role', roleName(me)],
                !!me.role && [
                  'Refunds you can make yourself',
                  limit === null ? 'No limit' : `Up to ${money(Number(limit))} on one order`,
                ],
              ]}
            />
          </Card>
          <Card title="Signing in">
            <Facts
              items={[
                ['Second step', 'A code from your authenticator app, every time'],
                ['Without activity', 'You are signed out after 30 minutes'],
                ['In total', 'You sign in again after 12 hours'],
              ]}
            />
          </Card>
        </div>
        <Card title="Look">
          <fieldset className="choices row">
            <legend className="sr-only">Look</legend>
            {THEMES.map((t) => (
              <label key={t.value} className="choice" style={{ flex: '1 1 13rem' }}>
                <input
                  type="radio"
                  name="theme"
                  checked={theme === t.value}
                  onChange={() => setTheme(t.value)}
                />
                <t.icon size={18} aria-hidden />
                <span>
                  {t.label}
                  <small>{t.about}</small>
                </span>
              </label>
            ))}
          </fieldset>
        </Card>
        {me.role && (
          <Card title="What each role may do" note="Your role decides which pages you see." flush>
            <RoleTable />
          </Card>
        )}
      </div>
    </>
  );
}
