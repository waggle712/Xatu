import { Header, Param, ParseUUIDPipe } from '@nestjs/common';
import {
  announcementInputSchema,
  announcementSeenSchema,
  attendanceFixSchema,
  attendanceQuerySchema,
  candidateInputSchema,
  caseInputSchema,
  caseReplySchema,
  caseStatusSchema,
  checkSchema,
  checklistInputSchema,
  checklistStepSchema,
  decideSchema,
  holidayInputSchema,
  leaveInputSchema,
  leaveTypeInputSchema,
  milestoneInputSchema,
  openingInputSchema,
  reasonOnlySchema,
  recognitionInputSchema,
  reportKindSchema,
  reportQuerySchema,
  resignationDecideSchema,
  resignationInputSchema,
  reviewManagerSchema,
  reviewRoundInputSchema,
  reviewSelfSchema,
  surveyAnswerSchema,
  surveyInputSchema,
  type ReportKind,
} from '@xatu/shared';
import type { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentPerson, type Person } from '../admin/staff.guard.js';
import { Input, PeopleRoutes, Read, Search, Write, WriteOnce } from './http.js';
import { TimeService } from './time.service.js';
import { SettingsService } from './settings.service.js';
import { CommsService } from './comms.service.js';
import { HiringService } from './hiring.service.js';
import { ReviewsService } from './reviews.service.js';
import { ReportsService } from './reports.service.js';

/** Time, leave, HR, joining and leaving, reviews and reports. Who may call what: PEOPLE_ROUTES in packages/shared. */
@PeopleRoutes('people, HR')
export class HrController {
  constructor(
    private readonly time: TimeService,
    private readonly settings: SettingsService,
    private readonly comms: CommsService,
    private readonly hiring: HiringService,
    private readonly reviews: ReviewsService,
    private readonly reports: ReportsService,
  ) {}

  @Read('attendance')
  attendance(
    @CurrentPerson() by: Person,
    @Search(attendanceQuerySchema) q: z.output<typeof attendanceQuerySchema>,
  ) {
    return this.time.month(by, q);
  }

  @Write('attendance/check')
  check(@CurrentPerson() by: Person, @Input(checkSchema) body: z.output<typeof checkSchema>) {
    return this.time.check(by, body.action, body.mode);
  }

  @Read('attendance/today')
  today(@CurrentPerson() by: Person) {
    return this.time.teamToday(by);
  }

  @Read('attendance/fixes')
  fixes(@CurrentPerson() by: Person) {
    return this.time.fixes(by);
  }

  @Write('attendance/fixes')
  askFix(
    @CurrentPerson() by: Person,
    @Input(attendanceFixSchema) body: z.output<typeof attendanceFixSchema>,
  ) {
    return this.time.askFix(by, body);
  }

  @Write('attendance/fixes/:id')
  decideFix(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(decideSchema) body: z.output<typeof decideSchema>,
  ) {
    return this.time.decideFix(by, id, body.approve, body.note);
  }

  @Read('leave')
  leave(@CurrentPerson() by: Person) {
    return this.time.mine(by);
  }

  @Write('leave')
  askLeave(
    @CurrentPerson() by: Person,
    @Input(leaveInputSchema) body: z.output<typeof leaveInputSchema>,
  ) {
    return this.time.ask(by, body);
  }

  @Read('leave/team')
  teamLeave(@CurrentPerson() by: Person) {
    return this.time.team(by);
  }

  @Write('leave/:id/cancel')
  cancelLeave(@CurrentPerson() by: Person, @Param('id', ParseUUIDPipe) id: string) {
    return this.time.cancel(by, id);
  }

  @Write('leave/:id/decide')
  decideLeave(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(decideSchema) body: z.output<typeof decideSchema>,
  ) {
    return this.time.decide(by, id, body.approve, body.note);
  }

  @Write('leave-types')
  addLeaveType(
    @CurrentPerson() by: Person,
    @Input(leaveTypeInputSchema) body: z.output<typeof leaveTypeInputSchema>,
  ) {
    return this.settings.saveLeaveType(by, null, body);
  }

  @Write('leave-types/:id')
  changeLeaveType(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(leaveTypeInputSchema) body: z.output<typeof leaveTypeInputSchema>,
  ) {
    return this.settings.saveLeaveType(by, id, body);
  }

  @Write('holidays')
  addHoliday(
    @CurrentPerson() by: Person,
    @Input(holidayInputSchema) body: z.output<typeof holidayInputSchema>,
  ) {
    return this.settings.addHoliday(by, body);
  }

  @Write('holidays/:id/remove')
  removeHoliday(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(reasonOnlySchema) body: z.output<typeof reasonOnlySchema>,
  ) {
    return this.settings.removeHoliday(by, id, body.reason);
  }

  @Read('announcements')
  announcements(@CurrentPerson() by: Person) {
    return this.comms.announcements(by);
  }

  @Write('announcements')
  publish(
    @CurrentPerson() by: Person,
    @Input(announcementInputSchema) body: z.output<typeof announcementInputSchema>,
  ) {
    return this.comms.publish(by, body);
  }

  @Write('announcements/:id/seen')
  seen(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(announcementSeenSchema) body: z.output<typeof announcementSeenSchema>,
  ) {
    return this.comms.seen(by, id, body.acknowledge);
  }

  @Write('announcements/:id/archive')
  archive(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(reasonOnlySchema) body: z.output<typeof reasonOnlySchema>,
  ) {
    return this.comms.archive(by, id, body.reason);
  }

  @Read('cases')
  cases(@CurrentPerson() by: Person) {
    return this.comms.cases(by);
  }

  @Read('cases/:id')
  case(@CurrentPerson() by: Person, @Param('id', ParseUUIDPipe) id: string) {
    return this.comms.case(by, id);
  }

  @WriteOnce('cases')
  sendCase(
    @CurrentPerson() by: Person,
    @Input(caseInputSchema) body: z.output<typeof caseInputSchema>,
  ) {
    return this.comms.send(by, body);
  }

  @Write('cases/:id/reply')
  reply(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(caseReplySchema) body: z.output<typeof caseReplySchema>,
  ) {
    return this.comms.reply(by, id, body.text);
  }

  @Write('cases/:id/status')
  caseStatus(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(caseStatusSchema) body: z.output<typeof caseStatusSchema>,
  ) {
    return this.comms.setCaseStatus(by, id, body.status);
  }

  @Read('welfare')
  welfare(@CurrentPerson() by: Person) {
    return this.comms.welfare(by);
  }

  @Write('recognitions')
  thank(
    @CurrentPerson() by: Person,
    @Input(recognitionInputSchema) body: z.output<typeof recognitionInputSchema>,
  ) {
    return this.comms.thank(by, body.toId, body.text);
  }

  @Write('recognitions/:id/hide')
  hideThanks(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(reasonOnlySchema) body: z.output<typeof reasonOnlySchema>,
  ) {
    return this.comms.hideThanks(by, id, body.reason);
  }

  @Write('surveys')
  addSurvey(
    @CurrentPerson() by: Person,
    @Input(surveyInputSchema) body: z.output<typeof surveyInputSchema>,
  ) {
    return this.comms.addSurvey(by, body);
  }

  @WriteOnce('surveys/:id/answer')
  answer(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(surveyAnswerSchema) body: z.output<typeof surveyAnswerSchema>,
  ) {
    return this.comms.answer(by, id, body.answers);
  }

  @Read('surveys/:id/results')
  results(@Param('id', ParseUUIDPipe) id: string) {
    return this.comms.results(id);
  }

  @Write('surveys/:id/close')
  closeSurvey(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(reasonOnlySchema) body: z.output<typeof reasonOnlySchema>,
  ) {
    return this.comms.closeSurvey(by, id, body.reason);
  }

  @Read('hiring')
  hiringView() {
    return this.hiring.view();
  }

  @Write('openings')
  addOpening(
    @CurrentPerson() by: Person,
    @Input(openingInputSchema) body: z.output<typeof openingInputSchema>,
  ) {
    return this.hiring.saveOpening(by, null, body);
  }

  @Write('openings/:id')
  changeOpening(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(openingInputSchema) body: z.output<typeof openingInputSchema>,
  ) {
    return this.hiring.saveOpening(by, id, body);
  }

  @Write('candidates')
  addCandidate(
    @CurrentPerson() by: Person,
    @Input(candidateInputSchema) body: z.output<typeof candidateInputSchema>,
  ) {
    return this.hiring.saveCandidate(by, null, body);
  }

  @Write('candidates/:id')
  changeCandidate(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(candidateInputSchema) body: z.output<typeof candidateInputSchema>,
  ) {
    return this.hiring.saveCandidate(by, id, body);
  }

  @Write('candidates/:id/erase')
  eraseCandidate(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(reasonOnlySchema) body: z.output<typeof reasonOnlySchema>,
  ) {
    return this.hiring.eraseCandidate(by, id, body.reason);
  }

  @Write('checklists')
  startChecklist(
    @CurrentPerson() by: Person,
    @Input(checklistInputSchema) body: z.output<typeof checklistInputSchema>,
  ) {
    return this.hiring.start(by, body);
  }

  @Write('checklists/:id/steps/:stepId')
  step(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('stepId', ParseUUIDPipe) stepId: string,
    @Input(checklistStepSchema) body: z.output<typeof checklistStepSchema>,
  ) {
    return this.hiring.step(by, id, stepId, body.done);
  }

  @Write('checklists/:id/finish')
  finish(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(reasonOnlySchema) body: z.output<typeof reasonOnlySchema>,
  ) {
    return this.hiring.finish(by, id, body.reason);
  }

  @Read('resignations')
  resignations(@CurrentPerson() by: Person) {
    return this.hiring.resignations(by);
  }

  @Write('resignations')
  resign(
    @CurrentPerson() by: Person,
    @Input(resignationInputSchema) body: z.output<typeof resignationInputSchema>,
  ) {
    return this.hiring.resign(by, body);
  }

  @Write('resignations/:id/withdraw')
  withdraw(@CurrentPerson() by: Person, @Param('id', ParseUUIDPipe) id: string) {
    return this.hiring.withdraw(by, id);
  }

  @Write('resignations/:id/decide')
  decideResignation(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(resignationDecideSchema) body: z.output<typeof resignationDecideSchema>,
  ) {
    return this.hiring.decide(by, id, body);
  }

  @Read('reviews')
  reviewList(@CurrentPerson() by: Person) {
    return this.reviews.list(by);
  }

  @Write('review-rounds')
  startRound(
    @CurrentPerson() by: Person,
    @Input(reviewRoundInputSchema) body: z.output<typeof reviewRoundInputSchema>,
  ) {
    return this.reviews.startRound(by, body);
  }

  @Write('review-rounds/:id/close')
  closeRound(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(reasonOnlySchema) body: z.output<typeof reasonOnlySchema>,
  ) {
    return this.reviews.closeRound(by, id, body.reason);
  }

  @Write('reviews/:id/self')
  writeSelf(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(reviewSelfSchema) body: z.output<typeof reviewSelfSchema>,
  ) {
    return this.reviews.writeSelf(by, id, body);
  }

  @Write('reviews/:id/manager')
  writeManager(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(reviewManagerSchema) body: z.output<typeof reviewManagerSchema>,
  ) {
    return this.reviews.writeManager(by, id, body);
  }

  @Write('reviews/:id/acknowledge')
  acknowledge(@CurrentPerson() by: Person, @Param('id', ParseUUIDPipe) id: string) {
    return this.reviews.acknowledge(by, id);
  }

  @Read('leadership')
  leadership() {
    return this.reviews.leadership();
  }

  @Write('milestones')
  addMilestone(
    @CurrentPerson() by: Person,
    @Input(milestoneInputSchema) body: z.output<typeof milestoneInputSchema>,
  ) {
    return this.reviews.saveMilestone(by, null, body);
  }

  @Write('milestones/:id')
  changeMilestone(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(milestoneInputSchema) body: z.output<typeof milestoneInputSchema>,
  ) {
    return this.reviews.saveMilestone(by, id, body);
  }

  @Read('reports/:kind')
  report(
    @CurrentPerson() by: Person,
    @Param('kind', new ZodValidationPipe(reportKindSchema)) kind: ReportKind,
    @Search(reportQuerySchema) q: z.output<typeof reportQuerySchema>,
  ) {
    return this.reports.run(by, kind, q);
  }

  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Read('reports/:kind/csv')
  reportFile(
    @CurrentPerson() by: Person,
    @Param('kind', new ZodValidationPipe(reportKindSchema)) kind: ReportKind,
    @Search(reportQuerySchema) q: z.output<typeof reportQuerySchema>,
  ) {
    return this.reports.download(by, kind, q);
  }
}
