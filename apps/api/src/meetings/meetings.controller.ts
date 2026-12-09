import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseEnumPipe, ParseUUIDPipe, Patch, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { MeetingNoteKind } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsDate, IsInt, Max, Min, IsObject, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateIf } from 'class-validator';
import type { Response } from 'express';
import { AccountModule } from '../account/account.module';
import { Auth, AuthContext } from '../common/auth';
import { AudioUpload, MeetingsService } from './meetings.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const empty = ({ value }: { value: unknown }) => (value === '' ? undefined : value);

class CreateMeetingDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(200) title: string;
  @IsOptional() @Transform(empty) @Type(() => Date) @IsDate() occurredAt?: Date;
  @IsOptional() @Transform(empty) @IsUUID() clientId?: string;
  @IsOptional() @Transform(empty) @IsUUID() projectId?: string;
  @IsOptional() @Transform(empty) @IsUUID() engagementId?: string;
  /** A pasted transcript, when there is no recording. */
  @IsOptional() @IsString() @MaxLength(600_000) transcript?: string;
  /** Recorded in the browser (as opposed to an uploaded file). */
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() recorded?: boolean;
  /** How many people spoke, when the user knows; helps tell them apart. */
  @IsOptional() @Transform(({ value }) => (value === '' || value == null ? undefined : Number(value))) @IsInt() @Min(1) @Max(32) speakers?: number;
  /** The recording has the user's microphone on channel 0 and the call on channel 1. */
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() splitChannels?: boolean;
}

class UpdateMeetingDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(200) title?: string;
  @IsOptional() @Type(() => Date) @IsDate() occurredAt?: Date;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() clientId?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() projectId?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() engagementId?: string | null;
  @IsOptional() @IsObject() speakerNames?: Record<string, string>;
  @IsOptional() @IsString() @MaxLength(600_000) transcript?: string;
}

class ListMeetingsQuery {
  @IsOptional() @IsUUID() clientId?: string;
  @IsOptional() @IsUUID() projectId?: string;
  @IsOptional() @IsUUID() engagementId?: string;
}

class SaveNoteDto { @IsObject() content: Record<string, unknown> }

// In memory until checked (as documents are). The service applies MAX_MEETING_MB with a clear message; this is the hard ceiling.
const upload = FileInterceptor('file', { limits: { fileSize: (Number(process.env.MAX_MEETING_MB ?? 200) + 1) * 1024 * 1024, files: 1, fields: 10, fieldSize: 2 * 1024 * 1024 } });
const uuid = new ParseUUIDPipe();
const kind = new ParseEnumPipe(MeetingNoteKind);

@Controller('meetings')
export class MeetingsController {
  constructor(private readonly svc: MeetingsService) {}

  @Get('capabilities') capabilities() { return this.svc.capabilities(); }
  @Get() list(@Auth() a: AuthContext, @Query() q: ListMeetingsQuery) { return this.svc.list(a, q); }
  @Post() @UseInterceptors(upload) create(@Auth() a: AuthContext, @UploadedFile() file: AudioUpload | undefined, @Body() dto: CreateMeetingDto) { return this.svc.create(a, file, dto); }
  @Get(':id') get(@Auth() a: AuthContext, @Param('id', uuid) id: string) { return this.svc.get(a, id); }
  @Patch(':id') update(@Auth() a: AuthContext, @Param('id', uuid) id: string, @Body() dto: UpdateMeetingDto) { return this.svc.update(a, id, dto); }
  @HttpCode(204) @Delete(':id') async remove(@Auth() a: AuthContext, @Param('id', uuid) id: string) { await this.svc.remove(a, id); }

  @Get(':id/audio')
  async audio(@Auth() a: AuthContext, @Param('id', uuid) id: string, @Res() res: Response) {
    const f = await this.svc.audio(a, id);
    res.set({ 'Content-Type': f.mime, 'Content-Disposition': `inline; filename="${f.filename}"`, 'Cache-Control': 'private, no-store' }).send(f.buffer);
  }
  @Delete(':id/audio') removeAudio(@Auth() a: AuthContext, @Param('id', uuid) id: string) { return this.svc.removeAudio(a, id); }
  @HttpCode(200) @Post(':id/retry') retry(@Auth() a: AuthContext, @Param('id', uuid) id: string) { return this.svc.retry(a, id); }

  @HttpCode(200) @Post(':id/drafts/:kind') generate(@Auth() a: AuthContext, @Param('id', uuid) id: string, @Param('kind', kind) k: MeetingNoteKind) { return this.svc.generate(a, id, k); }
  @Put(':id/drafts/:kind') save(@Auth() a: AuthContext, @Param('id', uuid) id: string, @Param('kind', kind) k: MeetingNoteKind, @Body() dto: SaveNoteDto) { return this.svc.saveNote(a, id, k, dto.content); }

  @Get(':id/requirements.pdf')
  async pdf(@Auth() a: AuthContext, @Param('id', uuid) id: string, @Res() res: Response) {
    const { filename, buffer } = await this.svc.requirementsPdf(a, id);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'private, no-store' }).send(buffer);
  }
}

@Module({ imports: [AccountModule], controllers: [MeetingsController], providers: [MeetingsService], exports: [MeetingsService] })
export class MeetingsModule {}
