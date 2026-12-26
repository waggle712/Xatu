import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import { APP_NAME } from '@xatu/config/brand';
import { type LegalInfo, type LegalLanguage, type LegalPage, legalText } from '@xatu/shared';
import type { Response } from 'express';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { env } from '../../config/env.js';
import { previewCsp } from '../content/web-preview.js';
import { GrievancesService } from '../trust/grievances.service.js';
import { legalPageHtml } from './legal-page.js';
import { type SitePage, sitePageHtml } from './site-page.js';

/** Legal settings for the app's screens, and the same texts as public web pages. */
@ApiTags('privacy')
@Controller()
@UseGuards(RateLimitGuard)
export class LegalController {
  constructor(private readonly grievances: GrievancesService) {}

  @Get('legal/info')
  @ApiOperation({ summary: 'Company name and address, retention period (fills the legal texts)' })
  info(): LegalInfo {
    return {
      entity: env.LEGAL_ENTITY_NAME.trim(),
      address: env.LEGAL_ENTITY_ADDRESS.trim(),
      retentionYears: env.RETENTION_YEARS,
    };
  }

  /** The website's front page (varorapp.com). */
  @Get()
  @ApiExcludeEndpoint()
  @RateLimit({ name: 'web:legal', limit: 300, windowSeconds: 60 })
  home(@Query('lang') lang: string | undefined, @Res() res: Response): void {
    this.site(res, 'home', lang);
  }

  /** The support address both stores ask for. */
  @Get('support')
  @ApiExcludeEndpoint()
  @RateLimit({ name: 'web:legal', limit: 300, windowSeconds: 60 })
  support(@Query('lang') lang: string | undefined, @Res() res: Response): void {
    this.site(res, 'support', lang);
  }

  @Get('privacy')
  @ApiExcludeEndpoint()
  @RateLimit({ name: 'web:legal', limit: 300, windowSeconds: 60 })
  privacy(@Query('lang') lang: string | undefined, @Res() res: Response): void {
    this.page(res, 'privacy', lang);
  }

  @Get('terms')
  @ApiExcludeEndpoint()
  @RateLimit({ name: 'web:legal', limit: 300, windowSeconds: 60 })
  terms(@Query('lang') lang: string | undefined, @Res() res: Response): void {
    this.page(res, 'terms', lang);
  }

  /** Linked from the Play Store listing (account deletion must be requestable from the web). */
  @Get('account-deletion')
  @ApiExcludeEndpoint()
  @RateLimit({ name: 'web:legal', limit: 300, windowSeconds: 60 })
  deletion(@Query('lang') lang: string | undefined, @Res() res: Response): void {
    this.page(res, 'account_deletion', lang);
  }

  private page(res: Response, page: LegalPage, lang: string | undefined): void {
    const language: LegalLanguage = lang === 'en' ? 'en' : 'ta';
    const info = this.info();
    const text = legalText(page, language, {
      app: APP_NAME,
      entity: info.entity,
      address: info.address,
      years: info.retentionYears,
    });
    this.send(res, legalPageHtml(page, language, text, this.grievances.officer()));
  }

  private site(res: Response, page: SitePage, lang: string | undefined): void {
    const language: LegalLanguage = lang === 'en' ? 'en' : 'ta';
    this.send(res, sitePageHtml(page, language, env.SUPPORT_EMAIL, this.grievances.officer()));
  }

  private send(res: Response, html: string): void {
    res
      .type('text/html; charset=utf-8')
      .set({
        'Content-Security-Policy': previewCsp([]),
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Cache-Control': 'public, max-age=300',
      })
      .send(html);
  }
}
