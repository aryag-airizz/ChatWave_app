import '@fastify/multipart';
import {
  commitImportSchema,
  createContactSchema,
  segmentRulesSchema,
  segmentSchema,
  type CommitImportInput,
  type CreateContactInput,
  type SegmentInput,
  type SegmentRules,
} from '@chatwave/contracts';
import { BadRequestException, Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { API } from '../../kernel/http/api';
import { ZodPipe } from '../../kernel/http/zod.pipe';
import { WorkspaceGuard } from '../identity/guards';
import { Ctx, Requires, type RequestContext } from '../identity/request-context';
import { ContactsService } from './contacts.service';
import { ImportsService } from './imports.service';

const listQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  tagId: z.string().uuid().optional(),
  status: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
const updateContactSchema = z.object({
  name: z.string().trim().max(120).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).optional(),
});

@Controller(API)
@UseGuards(WorkspaceGuard)
export class ContactsController {
  constructor(
    private readonly contacts: ContactsService,
    private readonly imports: ImportsService,
  ) {}

  @Get('contacts')
  list(@Ctx() ctx: RequestContext, @Query(new ZodPipe(listQuerySchema)) query: z.infer<typeof listQuerySchema>) {
    return this.contacts.list(ctx.workspaceId, query);
  }

  @Get('contacts/fields')
  async fields(@Ctx() ctx: RequestContext) {
    return { attributes: await this.contacts.attributeKeys(ctx.workspaceId) };
  }

  @Get('contacts/export.csv')
  @Requires('contacts.export')
  @Header('content-type', 'text/csv; charset=utf-8')
  @Header('content-disposition', 'attachment; filename="contacts.csv"')
  export(@Ctx() ctx: RequestContext) {
    return this.contacts.exportCsv(ctx.workspaceId);
  }

  @Post('contacts')
  @Requires('contacts.manage')
  create(@Ctx() ctx: RequestContext, @Body(new ZodPipe(createContactSchema)) body: CreateContactInput) {
    return this.contacts.create(ctx.workspaceId, body);
  }

  @Get('contacts/:id')
  get(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.contacts.get(ctx.workspaceId, id);
  }

  @Get('contacts/:id/activity')
  activity(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.contacts.activity(ctx.workspaceId, id);
  }

  @Patch('contacts/:id')
  @Requires('contacts.manage')
  update(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(updateContactSchema)) body: z.infer<typeof updateContactSchema>) {
    return this.contacts.update(ctx.workspaceId, id, body);
  }

  @Post('contacts/:id/resubscribe')
  @HttpCode(200)
  @Requires('contacts.manage')
  resubscribe(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.contacts.resubscribe(ctx.workspaceId, id);
  }

  @Get('segments')
  segments(@Ctx() ctx: RequestContext) {
    return this.contacts.listSegments(ctx.workspaceId);
  }

  @Post('segments/preview')
  @HttpCode(200)
  previewSegment(@Ctx() ctx: RequestContext, @Body(new ZodPipe(segmentRulesSchema)) body: SegmentRules) {
    return this.contacts.previewSegment(ctx.workspaceId, body);
  }

  @Post('segments')
  @Requires('contacts.manage')
  createSegment(@Ctx() ctx: RequestContext, @Body(new ZodPipe(segmentSchema)) body: SegmentInput) {
    return this.contacts.saveSegment(ctx.workspaceId, body);
  }

  @Put('segments/:id')
  @Requires('contacts.manage')
  updateSegment(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(segmentSchema)) body: SegmentInput) {
    return this.contacts.saveSegment(ctx.workspaceId, body, id);
  }

  @Delete('segments/:id')
  @HttpCode(204)
  @Requires('contacts.manage')
  removeSegment(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.contacts.removeSegment(ctx.workspaceId, id);
  }

  @Get('tags')
  tags(@Ctx() ctx: RequestContext) {
    return this.contacts.listTags(ctx.workspaceId);
  }

  @Get('imports')
  listImports(@Ctx() ctx: RequestContext) {
    return this.imports.list(ctx.workspaceId);
  }

  @Post('imports')
  @Requires('contacts.manage')
  async upload(@Ctx() ctx: RequestContext, @Req() request: FastifyRequest) {
    const file = await request.file().catch(() => undefined);
    if (!file) throw new BadRequestException('Choose a CSV or Excel file to upload.');
    const bytes = await file.toBuffer().catch(() => {
      throw new BadRequestException('Files can be up to 25 MB.');
    });
    return this.imports.upload(ctx.workspaceId, ctx.user.id, { name: file.filename, bytes });
  }

  @Get('imports/:id')
  getImport(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.imports.get(ctx.workspaceId, id);
  }

  @Post('imports/:id/commit')
  @HttpCode(200)
  @Requires('contacts.manage')
  commit(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(commitImportSchema)) body: CommitImportInput) {
    return this.imports.commit(ctx.workspaceId, id, body);
  }

  @Get('imports/:id/rejects.csv')
  @Header('content-type', 'text/csv; charset=utf-8')
  @Header('content-disposition', 'attachment; filename="rejected-rows.csv"')
  rejects(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.imports.rejectsCsv(ctx.workspaceId, id);
  }
}
