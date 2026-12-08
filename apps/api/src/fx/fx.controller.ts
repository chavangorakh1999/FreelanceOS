import { Controller, Get, Query } from '@nestjs/common';
import { IsString, Matches } from 'class-validator';
import { Auth, AuthContext } from '../common/auth';
import { FxService } from './fx.service';

class RateQuery {
  @IsString() @Matches(/^[A-Z]{3}$/) from: string;
  @IsString() @Matches(/^[A-Z]{3}$/) to: string;
}

@Controller()
export class FxController {
  constructor(private readonly fx: FxService) {}
  /** Today's rate for converting prices: 1 `from` = `rate` `to`. */
  @Get('fx/rate') rate(@Auth() _a: AuthContext, @Query() q: RateQuery) { return this.fx.rate(q.from, q.to); }
}
