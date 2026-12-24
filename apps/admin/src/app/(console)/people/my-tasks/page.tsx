'use client';

import { TaskBoard } from '@/components/people/task-bits';
import { PageHeader } from '@/components/ui/primitives';

export default function MyTasks() {
  return (
    <>
      <PageHeader title="My tasks" lead="Points come after your reviewer approves the work." />
      <TaskBoard view="mine" empty="New ones appear here as soon as someone gives you one." />
    </>
  );
}
