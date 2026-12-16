import type { Knex } from 'knex';
import { AccountController } from './modules/accounts/account.controller';
import { AccountRepository } from './modules/accounts/account.repository';
import { AccountService } from './modules/accounts/account.service';
import { AuditController } from './modules/audit/audit.controller';
import { AuditRepository } from './modules/audit/audit.repository';
import { AuditService } from './modules/audit/audit.service';
import { AuthController } from './modules/auth/auth.controller';
import { AuthRepository } from './modules/auth/auth.repository';
import { AuthService } from './modules/auth/auth.service';
import { requireLogin } from './modules/auth/require-login';
import { CustomerController } from './modules/customers/customer.controller';
import { CustomerRepository } from './modules/customers/customer.repository';
import { CustomerService } from './modules/customers/customer.service';
import { HistoryController } from './modules/history/history.controller';
import { HistoryRepository } from './modules/history/history.repository';
import { HistoryService } from './modules/history/history.service';
import { ReportController } from './modules/reports/report.controller';
import { ReportRepository } from './modules/reports/report.repository';
import { ReportService } from './modules/reports/report.service';
import { LedgerRepository } from './modules/transactions/ledger.repository';
import { PendingRecovery } from './modules/transactions/pending-recovery';
import { TransactionController } from './modules/transactions/transaction.controller';
import { TransactionRepository } from './modules/transactions/transaction.repository';
import { TransactionService } from './modules/transactions/transaction.service';

// Composition root: the ONLY place where objects are created and connected.
// Each class receives what it needs through its constructor (dependency injection),
// so no class creates its own dependencies, and tests can pass different ones.
//
//   db -> repositories -> services -> controllers
export function createContainer(db: Knex, { cookieSecure }: { cookieSecure: boolean }) {
  const authRepository = new AuthRepository(db);
  const auditRepository = new AuditRepository(db);
  const customerRepository = new CustomerRepository(db);
  const accountRepository = new AccountRepository(db);
  const transactionRepository = new TransactionRepository(db);
  const ledgerRepository = new LedgerRepository(db);
  const historyRepository = new HistoryRepository(db);
  const reportRepository = new ReportRepository(db);

  const authService = new AuthService(authRepository);
  const auditService = new AuditService(auditRepository);
  const customerService = new CustomerService(db, customerRepository, auditService);
  const accountService = new AccountService(db, accountRepository, customerService, auditService);
  const transactionService = new TransactionService(
    db,
    transactionRepository,
    ledgerRepository,
    accountRepository,
    accountService,
    auditService,
  );
  const historyService = new HistoryService(historyRepository, accountService);
  const reportService = new ReportService(reportRepository, accountService);

  return {
    requireLogin: requireLogin(authService),
    authController: new AuthController(authService, cookieSecure),
    customerController: new CustomerController(customerService),
    accountController: new AccountController(accountService),
    transactionController: new TransactionController(transactionService),
    historyController: new HistoryController(historyService),
    reportController: new ReportController(reportService),
    auditController: new AuditController(auditService),
  };
}

// The background job that cancels stuck PENDING transactions. Not part of the app (the
// tests build the app without timers); server.ts schedules it.
export function createPendingRecovery(db: Knex, { timeoutMinutes }: { timeoutMinutes: number }) {
  const auditService = new AuditService(new AuditRepository(db));
  return new PendingRecovery(db, new TransactionRepository(db), auditService, timeoutMinutes);
}
