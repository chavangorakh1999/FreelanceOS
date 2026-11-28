import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Auth, AuthContext } from '../common/auth';
import { CreateExpenseDto, ListExpensesQuery, UpdateExpenseDto } from './expenses.dto';
import { ExpensesService } from './expenses.service';

const uuid = new ParseUUIDPipe();

@Controller()
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}
  @Get('expenses') list(@Auth() a: AuthContext, @Query() q: ListExpensesQuery) { return this.expenses.list(a, q); }
  @Post('expenses') create(@Auth() a: AuthContext, @Body() dto: CreateExpenseDto) { return this.expenses.create(a, dto); }
  @Patch('expenses/:id') update(@Auth() a: AuthContext, @Param('id', uuid) id: string, @Body() dto: UpdateExpenseDto) { return this.expenses.update(a, id, dto); }
  @HttpCode(204) @Delete('expenses/:id') remove(@Auth() a: AuthContext, @Param('id', uuid) id: string) { return this.expenses.remove(a, id); }
  @Get('projects/:id/profit') profit(@Auth() a: AuthContext, @Param('id', uuid) id: string) { return this.expenses.profit(a, id); }
}

@Module({ controllers: [ExpensesController], providers: [ExpensesService] })
export class ExpensesModule {}
