import { Param, ParseUUIDPipe } from '@nestjs/common';
import {
  assetInputSchema,
  budgetInputSchema,
  bugChangeSchema,
  bugInputSchema,
  bugMoveSchema,
  bugSearchSchema,
  costInputSchema,
  costsQuerySchema,
  costVoidSchema,
  deploymentInputSchema,
  engCommentSchema,
  engLinkSchema,
  incidentChangeSchema,
  incidentInputSchema,
  noticesQuerySchema,
  reasonOnlySchema,
  releaseFinishSchema,
  releaseInputSchema,
  signSchema,
} from '@xatu/shared';
import type { z } from 'zod';
import { CurrentPerson, type Person } from '../admin/staff.guard.js';
import { Input, PeopleRoutes, Read, Search, Write } from '../people/http.js';
import { AssetsService } from './assets.service.js';
import { BugsService } from './bugs.service.js';
import { CodeService } from './code.service.js';
import { CostsService } from './costs.service.js';
import { IncidentsService } from './incidents.service.js';
import { OverviewService } from './overview.service.js';
import { ReleasesService } from './releases.service.js';

type Out<T extends z.ZodType> = z.output<T>;
const Id = () => Param('id', ParseUUIDPipe);

/** Engineering and DevOps. Who may call what: PEOPLE_ROUTES in packages/shared. */
@PeopleRoutes('engineering')
export class EngineeringController {
  constructor(
    private readonly overviews: OverviewService,
    private readonly codes: CodeService,
    private readonly bugs: BugsService,
    private readonly releases: ReleasesService,
    private readonly incidents: IncidentsService,
    private readonly assets: AssetsService,
    private readonly costs: CostsService,
  ) {}

  @Read('eng/overview')
  overview(@CurrentPerson() by: Person) {
    return this.overviews.view(by);
  }
  @Read('eng/code')
  code() {
    return this.codes.view();
  }
  @Read('eng/team')
  team() {
    return this.overviews.team();
  }
  @Read('eng/log')
  log(@CurrentPerson() by: Person, @Search(noticesQuerySchema) q: Out<typeof noticesQuerySchema>) {
    return this.overviews.log(by, q.cursor);
  }

  // ───────────── Bugs ─────────────

  @Read('eng/bugs')
  bugList(@CurrentPerson() by: Person, @Search(bugSearchSchema) q: Out<typeof bugSearchSchema>) {
    return this.bugs.list(by, q);
  }
  @Read('eng/bugs/:id')
  bug(@CurrentPerson() by: Person, @Id() id: string) {
    return this.bugs.one(by, id);
  }
  @Write('eng/bugs')
  bugCreate(@CurrentPerson() by: Person, @Input(bugInputSchema) b: Out<typeof bugInputSchema>) {
    return this.bugs.create(by, b);
  }
  @Write('eng/bugs/:id')
  bugChange(
    @CurrentPerson() by: Person,
    @Id() id: string,
    @Input(bugChangeSchema) b: Out<typeof bugChangeSchema>,
  ) {
    return this.bugs.change(by, id, b);
  }
  @Write('eng/bugs/:id/move')
  bugMove(
    @CurrentPerson() by: Person,
    @Id() id: string,
    @Input(bugMoveSchema) b: Out<typeof bugMoveSchema>,
  ) {
    return this.bugs.move(by, id, b);
  }
  @Write('eng/bugs/:id/comments')
  bugComment(
    @CurrentPerson() by: Person,
    @Id() id: string,
    @Input(engCommentSchema) b: Out<typeof engCommentSchema>,
  ) {
    return this.bugs.comment(by, id, b.text);
  }

  // ───────────── Links ─────────────

  @Read('eng/tasks/:id/links')
  taskLinks(@CurrentPerson() by: Person, @Id() id: string) {
    return this.bugs.taskLinks(by, id);
  }
  @Write('eng/links')
  link(@CurrentPerson() by: Person, @Input(engLinkSchema) b: Out<typeof engLinkSchema>) {
    return this.bugs.link(by, b);
  }
  @Write('eng/links/:id/remove')
  unlink(@CurrentPerson() by: Person, @Id() id: string) {
    return this.bugs.unlink(by, id);
  }

  // ───────────── Releases and deployments ─────────────

  @Read('eng/releases')
  releaseList() {
    return this.releases.list();
  }
  @Read('eng/releases/:id')
  release(@CurrentPerson() by: Person, @Id() id: string) {
    return this.releases.one(by, id);
  }
  @Write('eng/releases')
  releaseCreate(
    @CurrentPerson() by: Person,
    @Input(releaseInputSchema) b: Out<typeof releaseInputSchema>,
  ) {
    return this.releases.create(by, b);
  }
  @Write('eng/releases/:id')
  releaseUpdate(
    @CurrentPerson() by: Person,
    @Id() id: string,
    @Input(releaseInputSchema) b: Out<typeof releaseInputSchema>,
  ) {
    return this.releases.update(by, id, b);
  }
  @Write('eng/releases/:id/sign')
  sign(
    @CurrentPerson() by: Person,
    @Id() id: string,
    @Input(signSchema) b: Out<typeof signSchema>,
  ) {
    return this.releases.sign(by, id, b);
  }
  @Write('eng/releases/:id/finish')
  finish(
    @CurrentPerson() by: Person,
    @Id() id: string,
    @Input(releaseFinishSchema) b: Out<typeof releaseFinishSchema>,
  ) {
    return this.releases.finish(by, id, b);
  }
  @Read('eng/deployments')
  deployments() {
    return this.releases.deployments();
  }
  @Write('eng/deployments')
  deploy(
    @CurrentPerson() by: Person,
    @Input(deploymentInputSchema) b: Out<typeof deploymentInputSchema>,
  ) {
    return this.releases.record(by, b);
  }

  // ───────────── Incidents ─────────────

  @Read('eng/incidents')
  incidentList() {
    return this.incidents.list();
  }
  @Read('eng/incidents/:id')
  incident(@CurrentPerson() by: Person, @Id() id: string) {
    return this.incidents.one(by, id);
  }
  @Write('eng/incidents')
  incidentCreate(
    @CurrentPerson() by: Person,
    @Input(incidentInputSchema) b: Out<typeof incidentInputSchema>,
  ) {
    return this.incidents.create(by, b);
  }
  @Write('eng/incidents/:id')
  incidentChange(
    @CurrentPerson() by: Person,
    @Id() id: string,
    @Input(incidentChangeSchema) b: Out<typeof incidentChangeSchema>,
  ) {
    return this.incidents.change(by, id, b);
  }

  // ───────────── What we run on, and what it costs ─────────────

  @Read('eng/assets')
  assetList() {
    return this.assets.list();
  }
  @Write('eng/assets')
  assetCreate(
    @CurrentPerson() by: Person,
    @Input(assetInputSchema) b: Out<typeof assetInputSchema>,
  ) {
    return this.assets.create(by, b);
  }
  @Write('eng/assets/:id')
  assetUpdate(
    @CurrentPerson() by: Person,
    @Id() id: string,
    @Input(assetInputSchema) b: Out<typeof assetInputSchema>,
  ) {
    return this.assets.update(by, id, b);
  }
  @Write('eng/assets/:id/check')
  assetCheck(@Id() id: string) {
    return this.assets.check(id);
  }
  @Write('eng/assets/:id/remove')
  assetRemove(
    @CurrentPerson() by: Person,
    @Id() id: string,
    @Input(reasonOnlySchema) b: Out<typeof reasonOnlySchema>,
  ) {
    return this.assets.remove(by, id, b.reason);
  }
  @Read('eng/setup')
  setup() {
    return this.assets.setup();
  }

  @Read('eng/costs')
  costView(@Search(costsQuerySchema) q: Out<typeof costsQuerySchema>) {
    return this.costs.view(q.month);
  }
  @Write('eng/costs')
  costAdd(@CurrentPerson() by: Person, @Input(costInputSchema) b: Out<typeof costInputSchema>) {
    return this.costs.add(by, b);
  }
  @Write('eng/costs/:id/void')
  costVoid(
    @CurrentPerson() by: Person,
    @Id() id: string,
    @Input(costVoidSchema) b: Out<typeof costVoidSchema>,
  ) {
    return this.costs.void(by, id, b.reason);
  }
  @Write('eng/budget')
  budget(@CurrentPerson() by: Person, @Input(budgetInputSchema) b: Out<typeof budgetInputSchema>) {
    return this.costs.budget(by, b);
  }
}
