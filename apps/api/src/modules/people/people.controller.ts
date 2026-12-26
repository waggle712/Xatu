import { Param, ParseIntPipe, ParseUUIDPipe, Sse } from '@nestjs/common';
import {
  holds,
  birthdayInputSchema,
  departmentInputSchema,
  designationInputSchema,
  employeeAccessInputSchema,
  employeeInputSchema,
  employeeManagerInputSchema,
  employeePermissionsInputSchema,
  employeeSearchSchema,
  employeeStatusInputSchema,
  fileInputSchema,
  levelInputSchema,
  noticePrefsSchema,
  noticesQuerySchema,
  noticesReadSchema,
  photoInputSchema,
  settingsInputSchema,
} from '@xatu/shared';
import type { z } from 'zod';
import { CurrentPerson, People, type Person } from '../admin/staff.guard.js';
import { Input, PeopleRoutes, Read, Search, Write } from './http.js';
import { PeopleService } from './people.service.js';
import { OrgService } from './org.service.js';
import { HomeService } from './home.service.js';
import { FilesService } from './files.service.js';
import { NoticesService } from './notices.service.js';
import { SettingsService } from './settings.service.js';
import { CommsService } from './comms.service.js';
import { TasksService } from './tasks.service.js';
import { TimeService } from './time.service.js';
import { LiveService } from './live.service.js';
import { RateLimit } from '../../common/rate-limit.js';
import { missing } from './shared.js';

/** The team, the organisation, and each person's own page. Who may call what: PEOPLE_ROUTES in packages/shared. */
@PeopleRoutes('people')
export class PeopleController {
  constructor(
    private readonly people: PeopleService,
    private readonly org: OrgService,
    private readonly homes: HomeService,
    private readonly files: FilesService,
    private readonly notices: NoticesService,
    private readonly settings: SettingsService,
    private readonly comms: CommsService,
    private readonly tasks: TasksService,
    private readonly time: TimeService,
    private readonly live: LiveService,
  ) {}

  @Read('overview')
  overview(@CurrentPerson() by: Person) {
    return this.people.overview(by);
  }

  @Read('employees')
  list(
    @CurrentPerson() by: Person,
    @Search(employeeSearchSchema) q: z.output<typeof employeeSearchSchema>,
  ) {
    return this.people.list(by, q);
  }

  @Read('employees/:id')
  one(@CurrentPerson() by: Person, @Param('id', ParseUUIDPipe) id: string) {
    return this.people.one(by, id);
  }

  @Read('org')
  chart() {
    return this.org.view();
  }

  @Write('employees')
  create(
    @CurrentPerson() by: Person,
    @Input(employeeInputSchema) body: z.output<typeof employeeInputSchema>,
  ) {
    return this.people.create(by, body);
  }

  @Write('employees/:id')
  update(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(employeeInputSchema) body: z.output<typeof employeeInputSchema>,
  ) {
    return this.people.update(by, id, body);
  }

  @Write('employees/:id/status')
  status(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(employeeStatusInputSchema) body: z.output<typeof employeeStatusInputSchema>,
  ) {
    return this.people.setStatus(by, id, body.status, body.reason);
  }

  @Write('employees/:id/manager')
  manager(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(employeeManagerInputSchema) body: z.output<typeof employeeManagerInputSchema>,
  ) {
    return this.people.setManager(by, id, body.managerId, body.reason);
  }

  @Write('employees/:id/access')
  access(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(employeeAccessInputSchema) body: z.output<typeof employeeAccessInputSchema>,
  ) {
    return this.people.setAccess(by, id, body);
  }

  @Write('employees/:id/permissions')
  permissions(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(employeePermissionsInputSchema) body: z.output<typeof employeePermissionsInputSchema>,
  ) {
    return this.people.setPermissions(by, id, body.grants, body.reason);
  }

  @Write('departments')
  addDepartment(
    @CurrentPerson() by: Person,
    @Input(departmentInputSchema) body: z.output<typeof departmentInputSchema>,
  ) {
    return this.org.saveDepartment(by, null, body);
  }

  @Write('departments/:id')
  changeDepartment(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(departmentInputSchema) body: z.output<typeof departmentInputSchema>,
  ) {
    return this.org.saveDepartment(by, id, body);
  }

  @Read('departments/:id')
  workspace(@CurrentPerson() by: Person, @Param('id', ParseUUIDPipe) id: string) {
    return this.homes.workspace(by, id);
  }

  @Write('designations')
  addDesignation(
    @CurrentPerson() by: Person,
    @Input(designationInputSchema) body: z.output<typeof designationInputSchema>,
  ) {
    return this.org.saveDesignation(by, null, body);
  }

  @Write('designations/:id')
  changeDesignation(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Input(designationInputSchema) body: z.output<typeof designationInputSchema>,
  ) {
    return this.org.saveDesignation(by, id, body);
  }

  @Write('levels/:level')
  level(
    @CurrentPerson() by: Person,
    @Param('level', ParseIntPipe) level: number,
    @Input(levelInputSchema) body: z.output<typeof levelInputSchema>,
  ) {
    return this.org.saveLevel(by, level, body.name, body.reason);
  }

  @Read('home')
  home(@CurrentPerson() by: Person) {
    return this.homes.home(by);
  }

  @Write('me/photo')
  photo(
    @CurrentPerson() by: Person,
    @Input(photoInputSchema) body: z.output<typeof photoInputSchema>,
  ) {
    return this.comms.setPhoto(by, body.fileId);
  }

  @Write('me/birthday')
  birthday(
    @CurrentPerson() by: Person,
    @Input(birthdayInputSchema) body: z.output<typeof birthdayInputSchema>,
  ) {
    return this.comms.setBirthday(by, body.birthday, body.show);
  }

  @RateLimit({ name: 'admin:people:files', limit: 40, windowSeconds: 3600, perUser: true })
  @Write('files')
  upload(
    @CurrentPerson() by: Person,
    @Input(fileInputSchema) body: z.output<typeof fileInputSchema>,
  ) {
    return this.files.upload(by.userId, body);
  }

  @Read('files/:id')
  file(@CurrentPerson() by: Person, @Param('id', ParseUUIDPipe) id: string) {
    return this.open(by, id);
  }

  @Sse('stream')
  @People('GET /admin/people/stream')
  stream() {
    return this.live.stream();
  }

  @Read('notices')
  noticeList(
    @CurrentPerson() by: Person,
    @Search(noticesQuerySchema) q: z.output<typeof noticesQuerySchema>,
  ) {
    return this.notices.list(by.userId, q.cursor);
  }

  @Write('notices/read')
  noticesRead(
    @CurrentPerson() by: Person,
    @Input(noticesReadSchema) body: z.output<typeof noticesReadSchema>,
  ) {
    return this.notices.read(by.userId, body.ids);
  }

  @Write('notices/prefs')
  noticePrefs(
    @CurrentPerson() by: Person,
    @Input(noticePrefsSchema) body: z.output<typeof noticePrefsSchema>,
  ) {
    return this.notices.setMuted(by.userId, body.muted);
  }

  @Read('settings')
  settingsView() {
    return this.settings.view();
  }

  @Write('settings')
  settingsSave(
    @CurrentPerson() by: Person,
    @Input(settingsInputSchema) body: z.output<typeof settingsInputSchema>,
  ) {
    return this.settings.save(by, body);
  }

  /** A link to a file, for whoever may see what it belongs to; otherwise it isn't there. */
  private async open(by: Person, id: string): Promise<{ url: string; name: string }> {
    const f = await this.files.find(id);
    const may = f.photoOf
      ? true
      : f.taskId
        ? await this.tasks.visible(by, f.taskId)
        : f.leaveId
          ? await this.time.mayOpen(by, f.leaveId)
          : f.bugId
            ? holds(by, 'eng.view')
            : f.cost
              ? holds(by, 'eng.costs.view')
              : f.uploadedById === by.userId;
    if (!may) throw missing('file');
    return { url: await this.files.url(f.key), name: f.name };
  }
}
