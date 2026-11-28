import { ExpenseCategory } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsDate, IsEnum, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { PageQuery } from '../common/pagination';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'AUD', 'CAD', 'SGD', 'JPY', 'KWD'];
const AMOUNT = /^\d+(\.\d{1,3})?$/;

export class CreateExpenseDto {
  /** Leave out for a business expense that belongs to no project. */
  @IsOptional() @IsUUID() projectId?: string;
  @Type(() => Date) @IsDate() date: Date;
  /** Decimal string in `currency`, e.g. "1299" or "18.50". */
  @IsString() @Matches(AMOUNT, { message: 'amount must be a decimal string like "1299.00"' }) amount: string;
  @IsIn(CURRENCIES) currency: string;
  @IsOptional() @IsEnum(ExpenseCategory) category?: ExpenseCategory;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(300) description: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) vendor?: string;
  /** Billable expenses can be added to the client's invoice. Only project expenses can be billable. */
  @IsOptional() @IsBoolean() billable?: boolean;
  @IsOptional() @IsUUID() receiptDocumentId?: string;
}

export class UpdateExpenseDto {
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() projectId?: string | null;
  @IsOptional() @Type(() => Date) @IsDate() date?: Date;
  @IsOptional() @IsString() @Matches(AMOUNT, { message: 'amount must be a decimal string like "1299.00"' }) amount?: string;
  @IsOptional() @IsIn(CURRENCIES) currency?: string;
  @IsOptional() @IsEnum(ExpenseCategory) category?: ExpenseCategory;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(300) description?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(trim) @IsString() @MaxLength(200) vendor?: string | null;
  @IsOptional() @IsBoolean() billable?: boolean;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() receiptDocumentId?: string | null;
}

export class ListExpensesQuery extends PageQuery {
  @IsOptional() @IsUUID() projectId?: string;
  /** "none": business expenses with no project. */
  @IsOptional() @IsIn(['none']) project?: 'none';
  @IsOptional() @IsEnum(ExpenseCategory) category?: ExpenseCategory;
  @IsOptional() @Type(() => Date) @IsDate() from?: Date;
  @IsOptional() @Type(() => Date) @IsDate() to?: Date;
  @IsOptional() @IsIn(['unbilled']) billing?: 'unbilled';
}
