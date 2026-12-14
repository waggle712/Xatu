import { Body, Controller, Get, Param, Post, Res, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { giftClaimSchema } from '@xatu/shared';
import type { Response } from 'express';
import { AppError } from '../../common/errors.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { env } from '../../config/env.js';
import { giftCsp, giftGoneHtml, giftNotFoundHtml, giftPageHtml } from './gift-page.js';
import { GiftsService } from './gifts.service.js';

const origin = (url: string) => {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
};
const CSP = giftCsp(
  [origin(env.MEDIA_PUBLIC_BASE_URL), origin(env.PUBLIC_API_URL)].filter((o): o is string => !!o),
);

/**
 * The gift recipient's page (prompt 28): /g/<token>. No login, no scripts, no cookies. The
 * token is a signed gift id; the page never shows the address back once it's given.
 */
@ApiExcludeController()
@Controller('g')
@UseGuards(RateLimitGuard)
export class GiftPageController {
  constructor(private readonly gifts: GiftsService) {}

  @Get(':token')
  @RateLimit({ name: 'gift:page', limit: 60, windowSeconds: 60 })
  async show(@Param('token') token: string, @Res() res: Response): Promise<void> {
    await this.render(res, token);
  }

  @Post(':token')
  @RateLimit({ name: 'gift:claim', limit: 10, windowSeconds: 600 })
  async claim(
    @Param('token') token: string,
    @Body() body: Record<string, unknown>,
    @Res() res: Response,
  ): Promise<void> {
    const clean = Object.fromEntries(
      Object.entries(body ?? {}).filter(([, v]) => typeof v === 'string' && v !== ''),
    );
    const parsed = giftClaimSchema.safeParse(clean);
    if (!parsed.success) {
      await this.render(
        res,
        token,
        400,
        'Please check the pincode and address. · முகவரியைச் சரிபார்க்கவும்.',
      );
      return;
    }
    try {
      await this.gifts.claim(token, parsed.data);
    } catch (err) {
      if (err instanceof AppError) {
        const status = err.getStatus();
        await this.render(
          res,
          token,
          status,
          err.code === 'delivery_slot_unavailable'
            ? 'That time is gone. Please choose another. · வேறு நேரத்தைத் தேர்ந்தெடுக்கவும்.'
            : undefined,
        );
        return;
      }
      throw err;
    }
    res.redirect(303, `/g/${encodeURIComponent(token)}`);
  }

  private async render(res: Response, token: string, status?: number, error?: string) {
    const result = await this.gifts.page(token, new Date(), error);
    res
      .status(result.status === 200 ? (status ?? 200) : result.status)
      .type('html')
      .set('Content-Security-Policy', CSP)
      .set('Cache-Control', 'no-store')
      .set('Referrer-Policy', 'no-referrer')
      .set('X-Robots-Tag', 'noindex')
      .send(
        result.status === 200
          ? giftPageHtml(result.page)
          : result.status === 410
            ? giftGoneHtml()
            : giftNotFoundHtml(),
      );
  }
}
