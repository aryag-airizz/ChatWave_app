import { Controller, Get, Header, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { API } from '../../kernel/http/api';
import { WorkspaceGuard } from '../identity/guards';
import { Ctx, Requires, type RequestContext } from '../identity/request-context';
import { AnalyticsService } from './analytics.service';

@Controller(`${API}/reports`)
@UseGuards(WorkspaceGuard)
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('overview')
  overview(@Ctx() ctx: RequestContext) {
    return this.analytics.overview(ctx.workspaceId);
  }

  @Get('campaigns/:id/export.csv')
  @Requires('reports.view')
  @Header('content-type', 'text/csv; charset=utf-8')
  @Header('content-disposition', 'attachment; filename="campaign-results.csv"')
  campaignCsv(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.analytics.campaignCsv(ctx.workspaceId, id);
  }
}
