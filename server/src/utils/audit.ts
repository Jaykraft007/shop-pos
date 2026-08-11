import { prisma } from '../prisma';

interface AuditParams {
  /** The acting user. Their name is snapshotted onto the entry so the log
      still reads correctly after that staff account is deleted. */
  user: { id: string; name: string };
  action: string;
  entityType: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
}

export async function writeAudit(params: AuditParams) {
  await prisma.auditLog.create({
    data: {
      userId: params.user.id,
      userName: params.user.name,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      before: params.before === undefined ? undefined : (params.before as any),
      after: params.after === undefined ? undefined : (params.after as any),
    },
  });
}
