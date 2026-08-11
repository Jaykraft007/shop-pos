import { prisma } from '../prisma';

interface AuditParams {
  userId: string;
  action: string;
  entityType: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
}

export async function writeAudit(params: AuditParams) {
  await prisma.auditLog.create({
    data: {
      userId: params.userId,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      before: params.before === undefined ? undefined : (params.before as any),
      after: params.after === undefined ? undefined : (params.after as any),
    },
  });
}
