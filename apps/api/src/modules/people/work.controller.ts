import { Param, ParseUUIDPipe } from '@nestjs/common';
import {
  achievementGiveSchema,
  achievementInputSchema,
  leaderboardSchema,
  pointAdjustSchema,
  pointsQuerySchema,
  reasonOnlySchema,
  repeatInputSchema,
  taskCommentSchema,
  taskInputSchema,
  taskMoveSchema,
  taskProgressSchema,
  taskSearchSchema,
} from '@xatu/shared';
import type { z } from 'zod';
import { CurrentPerson, type Person } from '../admin/staff.guard.js';
import { Input, PeopleRoutes, Read, Search, Write } from './http.js';
import { TasksService } from './tasks.service.js';
import { PointsService } from './points.service.js';

/** Tasks, points and achievements. Who may call what: PEOPLE_ROUTES in packages/shared. */
@PeopleRoutes('people, work')
export class WorkController {
  constructor(
    private readonly tasks: TasksService,
    private readonly points: PointsService,
  ) {}

  @Read('tasks')
  list(
    @CurrentPerson() by: Person,
    @Search(taskSearchSchema) q: z.output<typeof taskSearchSchema>,
  ) {
    return this.tasks.list(by, q);
  }

  @Read('tasks/:id')
  one(@CurrentPerson() by: Person, @Param('id', ParseUUIDPipe) id: string) {
    return this.tasks.one(by, id);
  }

  @Write('tasks')
  create(
    @CurrentPerson() by: Person,
    @Input(taskInputSchema) body: z.output<typeof taskInputSchema>,
  ) {
    return this.tasks.create(by, body);
  }

  @Write('tasks/:id')
  update(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(taskInputSchema) body: z.output<typeof taskInputSchema>,
  ) {
    return this.tasks.update(by, id, body);
  }

  @Write('tasks/:id/move')
  move(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(taskMoveSchema) body: z.output<typeof taskMoveSchema>,
  ) {
    return this.tasks.move(by, id, body.to, body.note);
  }

  @Write('tasks/:id/progress')
  progress(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(taskProgressSchema) body: z.output<typeof taskProgressSchema>,
  ) {
    return this.tasks.progress(by, id, body.progress, body.stage);
  }

  @Write('tasks/:id/comments')
  comment(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(taskCommentSchema) body: z.output<typeof taskCommentSchema>,
  ) {
    return this.tasks.comment(by, id, body.text, body.fileIds);
  }

  @Read('repeats')
  repeats(@CurrentPerson() by: Person) {
    return this.tasks.repeats(by);
  }

  @Write('repeats')
  addRepeat(
    @CurrentPerson() by: Person,
    @Input(repeatInputSchema) body: z.output<typeof repeatInputSchema>,
  ) {
    return this.tasks.addRepeat(by, body);
  }

  @Write('repeats/:id/stop')
  stopRepeat(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(reasonOnlySchema) body: z.output<typeof reasonOnlySchema>,
  ) {
    return this.tasks.stopRepeat(by, id, body.reason);
  }

  @Read('points')
  pointsView(
    @CurrentPerson() by: Person,
    @Search(pointsQuerySchema) q: z.output<typeof pointsQuerySchema>,
  ) {
    return this.points.view(by, q.employeeId, q.cursor);
  }

  @Write('points/adjust')
  adjust(
    @CurrentPerson() by: Person,
    @Input(pointAdjustSchema) body: z.output<typeof pointAdjustSchema>,
  ) {
    return this.points.adjust(by, body);
  }

  @Write('points/:id/reverse')
  reverse(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(reasonOnlySchema) body: z.output<typeof reasonOnlySchema>,
  ) {
    return this.points.reverse(by, id, body.reason);
  }

  @Read('leaderboard')
  leaderboard(
    @CurrentPerson() by: Person,
    @Search(leaderboardSchema) q: z.output<typeof leaderboardSchema>,
  ) {
    return this.points.leaderboard(by, q);
  }

  @Read('achievements')
  achievements(@CurrentPerson() by: Person) {
    return this.points.achievements(by);
  }

  @Write('achievements')
  addAchievement(
    @CurrentPerson() by: Person,
    @Input(achievementInputSchema) body: z.output<typeof achievementInputSchema>,
  ) {
    return this.points.saveAchievement(by, null, body);
  }

  @Write('achievements/:id')
  changeAchievement(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(achievementInputSchema) body: z.output<typeof achievementInputSchema>,
  ) {
    return this.points.saveAchievement(by, id, body);
  }

  @Write('achievements/:id/give')
  give(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(achievementGiveSchema) body: z.output<typeof achievementGiveSchema>,
  ) {
    return this.points.give(by, id, body);
  }
}
