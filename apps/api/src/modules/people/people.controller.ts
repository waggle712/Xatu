import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  departmentInputSchema,
  designationInputSchema,
  employeeAccessInputSchema,
  employeeInputSchema,
  employeeManagerInputSchema,
  employeePermissionsInputSchema,
  employeeSearchSchema,
  employeeStatusInputSchema,
  levelInputSchema,
} from '@xatu/shared';
import type { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentPerson, People, PeopleGuard, type Person } from '../admin/staff.guard.js';
import { OrgService } from './org.service.js';
import { PeopleService } from './people.service.js';

/** The People pages of the console. Who may call what: PEOPLE_ROUTES in packages/shared. */
@ApiTags('admin: people')
@ApiBearerAuth()
@Controller('admin/people')
@UseGuards(PeopleGuard, RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
@RateLimit({ name: 'admin:people', limit: 300, windowSeconds: 60, perUser: true })
export class PeopleController {
  constructor(
    private readonly people: PeopleService,
    private readonly org: OrgService,
  ) {}

  @Get('overview')
  @People('GET /admin/people/overview')
  overview(@CurrentPerson() by: Person) {
    return this.people.overview(by);
  }

  @Get('employees')
  @People('GET /admin/people/employees')
  list(
    @CurrentPerson() by: Person,
    @Query(new ZodValidationPipe(employeeSearchSchema)) q: z.output<typeof employeeSearchSchema>,
  ) {
    return this.people.list(by, q);
  }

  @Get('employees/:id')
  @People('GET /admin/people/employees/:id')
  one(@CurrentPerson() by: Person, @Param('id', ParseUUIDPipe) id: string) {
    return this.people.one(by, id);
  }

  @Get('org')
  @People('GET /admin/people/org')
  chart() {
    return this.org.view();
  }

  @Post('employees')
  @People('POST /admin/people/employees')
  @Idempotent('admin:people:create')
  create(
    @CurrentPerson() by: Person,
    @Body(new ZodValidationPipe(employeeInputSchema)) body: z.output<typeof employeeInputSchema>,
  ) {
    return this.people.create(by, body);
  }

  @Post('employees/:id')
  @People('POST /admin/people/employees/:id')
  @Idempotent('admin:people:update')
  update(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(employeeInputSchema)) body: z.output<typeof employeeInputSchema>,
  ) {
    return this.people.update(by, id, body);
  }

  @Post('employees/:id/status')
  @People('POST /admin/people/employees/:id/status')
  @Idempotent('admin:people:status')
  status(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(employeeStatusInputSchema))
    body: z.output<typeof employeeStatusInputSchema>,
  ) {
    return this.people.setStatus(by, id, body.status, body.reason);
  }

  @Post('employees/:id/manager')
  @People('POST /admin/people/employees/:id/manager')
  @Idempotent('admin:people:manager')
  manager(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(employeeManagerInputSchema))
    body: z.output<typeof employeeManagerInputSchema>,
  ) {
    return this.people.setManager(by, id, body.managerId, body.reason);
  }

  @Post('employees/:id/access')
  @People('POST /admin/people/employees/:id/access')
  @Idempotent('admin:people:access')
  access(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(employeeAccessInputSchema))
    body: z.output<typeof employeeAccessInputSchema>,
  ) {
    return this.people.setAccess(by, id, body.enabled, body.reason);
  }

  @Post('employees/:id/permissions')
  @People('POST /admin/people/employees/:id/permissions')
  @Idempotent('admin:people:permissions')
  permissions(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(employeePermissionsInputSchema))
    body: z.output<typeof employeePermissionsInputSchema>,
  ) {
    return this.people.setPermissions(by, id, body.grants, body.reason);
  }

  @Post('departments')
  @People('POST /admin/people/departments')
  @Idempotent('admin:people:department-create')
  addDepartment(
    @CurrentPerson() by: Person,
    @Body(new ZodValidationPipe(departmentInputSchema))
    body: z.output<typeof departmentInputSchema>,
  ) {
    return this.org.saveDepartment(by, null, body);
  }

  @Post('departments/:id')
  @People('POST /admin/people/departments/:id')
  @Idempotent('admin:people:department-update')
  changeDepartment(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(departmentInputSchema))
    body: z.output<typeof departmentInputSchema>,
  ) {
    return this.org.saveDepartment(by, id, body);
  }

  @Post('designations')
  @People('POST /admin/people/designations')
  @Idempotent('admin:people:designation-create')
  addDesignation(
    @CurrentPerson() by: Person,
    @Body(new ZodValidationPipe(designationInputSchema))
    body: z.output<typeof designationInputSchema>,
  ) {
    return this.org.saveDesignation(by, null, body);
  }

  @Post('designations/:id')
  @People('POST /admin/people/designations/:id')
  @Idempotent('admin:people:designation-update')
  changeDesignation(
    @CurrentPerson() by: Person,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(designationInputSchema))
    body: z.output<typeof designationInputSchema>,
  ) {
    return this.org.saveDesignation(by, id, body);
  }

  @Post('levels/:level')
  @People('POST /admin/people/levels/:level')
  @Idempotent('admin:people:level')
  level(
    @CurrentPerson() by: Person,
    @Param('level', ParseIntPipe) level: number,
    @Body(new ZodValidationPipe(levelInputSchema)) body: z.output<typeof levelInputSchema>,
  ) {
    return this.org.saveLevel(by, level, body.name, body.reason);
  }
}
