/**
 * A new office's setup card (docs/designs/first-launch-setup.md) as FirstDayCard
 * draws it, for the studio lab and the office demo. The rows come from the
 * app's own setupView; the page scripts only what the hive would report: who is
 * in (the store's agents), whether the opening is over, the schedules read and
 * each first task handed out.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore, ACTION_CLOCKING_IN } from '@/store/store';
import { OpeningCard, type OpeningRow } from '@/components/OpeningCard';
import { ALL_SET_MS, setupView, type SetupRow } from '@/shell/firstDay';
import { namesShown } from '@/shell/clockingIn';

/** How far the scripted first day has got. */
export interface SetupScript { over: boolean; scheduled: boolean; handed: number; teamInAt: number | null; allSetAt: number | null }

export const setupStart = (): SetupScript => ({ over: false, scheduled: false, handed: 0, teamInAt: null, allSetAt: null });

/** `team`: who the start brings in. `firstTasks`: who gets one, in hand out
 *  order. `schedules`: how many the office has once they are read. */
export function SetupCard({ s, team, firstTasks, schedules }: { s: SetupScript; team: string[]; firstTasks: string[]; schedules: number }) {
  const { t } = useTranslation();
  const agents = useStore((x) => x.agents);
  const godReady = useStore((x) => x.godStatus === 'ready');
  const [, tick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => tick((k) => k + 1), 250); return () => window.clearInterval(id); }, []);
  const godName = agents.find((a) => a.isGod)?.name ?? 'Michael';
  const nameOf = (id: string) => agents.find((a) => a.id === id)?.name ?? id;
  if (s.allSetAt !== null) {
    const title = t('office.firstDay.allSet');
    return <OpeningCard tone="green" check title={title} line={t('office.firstDay.open')} say={title} fadeAfterMs={ALL_SET_MS - 300} />;
  }
  const view = setupView({
    godReady,
    expected: team,
    floor: agents.filter((a) => !a.isGod).map((a) => ({ id: a.id, name: a.name, clockingIn: a.action === ACTION_CLOCKING_IN })),
    openingOver: s.over,
    starting: !s.over,
    failed: [],
    retrying: false,
    schedules: s.scheduled ? schedules : null,
    schedulesFailed: false,
    firstTasks: firstTasks.map((id, i) => ({ id, name: nameOf(id), assignee: i < s.handed ? id : 'god' })),
    notMade: 0,
    teamInAt: s.teamInAt,
    now: Date.now(),
    shownFor: 0
  });
  const joined = (names: string[]) => names.join(t('office.opening.nameSep'));
  const rowText = (r: SetupRow): OpeningRow => {
    const count = r.count ? t('office.firstDay.count', { n: r.count.n, total: r.count.total }) : undefined;
    switch (r.key) {
      case 'michael':
        return { key: r.key, state: r.state, text: t(r.state === 'done' ? 'office.firstDay.michaelDone' : 'office.firstDay.michaelNow', { name: godName }) };
      case 'team': {
        const shown = namesShown(r.coming ?? []);
        const sub = shown.names.length
          ? (shown.more ? t('office.opening.stillComingMore', { names: joined(shown.names), count: shown.more }) : t('office.opening.stillComing', { names: joined(shown.names) }))
          : undefined;
        return { key: r.key, state: r.state, text: t(r.state === 'done' ? 'office.firstDay.teamDone' : 'office.firstDay.teamNow'), count, sub };
      }
      case 'schedules':
        return r.schedules !== undefined
          ? { key: r.key, state: r.state, text: t('office.firstDay.schedulesDone', { count: r.schedules }) }
          : { key: r.key, state: r.state, text: t('office.firstDay.schedulesNow') };
      case 'tasks':
        if (r.state === 'done') return { key: r.key, state: r.state, text: t('office.firstDay.tasksDone') };
        return { key: r.key, state: r.state, text: t('office.firstDay.tasksNow'), count, sub: r.handedLast && r.next ? t('office.firstDay.tasksNext', { name: r.handedLast, next: r.next }) : undefined };
    }
  };
  return <OpeningCard tone="indigo" title={t('office.firstDay.title')} rows={view.rows.map(rowText)} say={t('office.firstDay.title')} />;
}
