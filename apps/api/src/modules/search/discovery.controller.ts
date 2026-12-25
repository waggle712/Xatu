import { Controller, Get, Ip, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type FeedPage,
  type FeedQuery,
  feedQuerySchema,
  type HomePage,
  type HomeQuery,
  homeQuerySchema,
  type MakersPage,
  type MakersQuery,
  makersQuerySchema,
  type SearchPage,
  type SearchQuery,
  searchQuerySchema,
} from '@xatu/shared';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { PopularSearches } from './popular-searches.js';
import { DiscoveryService } from './discovery.service.js';

@ApiTags('discovery')
@Controller()
@UseGuards(RateLimitGuard)
export class DiscoveryController {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly popular: PopularSearches,
  ) {}

  @Get('feed')
  // Generous: cheap read queries, and Indian mobile carriers put many people behind one IP (CGNAT).
  @RateLimit({ name: 'discovery:feed', limit: 600, windowSeconds: 60 })
  @ApiOperation({
    summary:
      'Home feed: live products near a point (rounded to ~1 km), best first; makers on page 1',
  })
  feed(@Query(new ZodValidationPipe(feedQuerySchema)) query: FeedQuery): Promise<FeedPage> {
    return this.discovery.feed(query);
  }

  @Get('home')
  @RateLimit({ name: 'discovery:home', limit: 600, windowSeconds: 60 })
  @ApiOperation({
    summary: 'Home page rows near a point: categories with a photo, popular, new, loved, budget',
  })
  home(@Query(new ZodValidationPipe(homeQuerySchema)) query: HomeQuery): Promise<HomePage> {
    return this.discovery.home(query);
  }

  @Get('search')
  @RateLimit({ name: 'discovery:search', limit: 600, windowSeconds: 60 })
  @ApiOperation({ summary: 'Search Tamil and English titles and shop names, with transliteration' })
  search(
    @Query(new ZodValidationPipe(searchQuerySchema)) query: SearchQuery,
    @Ip() ip: string,
  ): Promise<SearchPage> {
    return this.discovery.search(query, ip);
  }

  @Get('search/popular')
  @RateLimit({ name: 'discovery:popular', limit: 600, windowSeconds: 60 })
  @ApiOperation({ summary: 'Words several different people searched for this week and found' })
  async popularSearches(): Promise<{ terms: string[] }> {
    return { terms: await this.popular.top() };
  }

  @Get('makers')
  @RateLimit({ name: 'discovery:makers', limit: 600, windowSeconds: 60 })
  @ApiOperation({ summary: 'Makers near a point, by words or category; nearest or featured first' })
  makers(@Query(new ZodValidationPipe(makersQuerySchema)) query: MakersQuery): Promise<MakersPage> {
    return this.discovery.findMakers(query);
  }
}
