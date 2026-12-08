import type { RequestHandler } from 'express';
import { accountIdParamsSchema } from '../accounts/account.schemas';
import { periodicReportQuerySchema, reportQuerySchema } from './report.schemas';
import type { ReportService } from './report.service';

export class ReportController {
  constructor(private readonly reports: ReportService) {}

  summary: RequestHandler = async (req, res) => {
    const query = reportQuerySchema.parse(req.query);
    res.json(await this.reports.summary(query));
  };

  periodic: RequestHandler = async (req, res) => {
    const query = periodicReportQuerySchema.parse(req.query);
    res.json(await this.reports.periodic(query));
  };

  statusStats: RequestHandler = async (req, res) => {
    const query = reportQuerySchema.parse(req.query);
    res.json(await this.reports.statusStats(query));
  };

  accountReport: RequestHandler = async (req, res) => {
    const { id } = accountIdParamsSchema.parse(req.params);
    const query = reportQuerySchema.parse(req.query);
    res.json(await this.reports.accountReport(id, query));
  };
}
