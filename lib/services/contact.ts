import { query } from "@/lib/db";

export async function createContactMessage(
  input: { name: string; email: string; subject: string; message: string },
  ipHash: string | null,
): Promise<{ id: string }> {
  const result = await query<{ id: string }>(
    `INSERT INTO contact_messages (name, email, subject, message, ip_hash)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [input.name, input.email, input.subject, input.message, ipHash],
  );
  return result.rows[0];
}

export async function listContactMessages(page = 1, pageSize = 25) {
  const safePage = Math.max(1, page);
  const safePageSize = Math.min(100, Math.max(10, pageSize));
  const count = await query<{ count: string }>("SELECT count(*) FROM contact_messages");
  const rows = await query<{
    id: string;
    name: string;
    email: string;
    subject: string;
    message: string;
    created_at: Date;
  }>(
    `SELECT id, name, email, subject, message, created_at FROM contact_messages
     ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
    [safePageSize, (safePage - 1) * safePageSize],
  );
  return {
    messages: rows.rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      subject: row.subject,
      message: row.message,
      createdAt: row.created_at.toISOString(),
    })),
    total: Number(count.rows[0].count),
    page: safePage,
    pageSize: safePageSize,
  };
}
