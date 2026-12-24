export async function writeAuditLog(
  client,
  { actor = 'owner', action, entity, entityId, details = {} }
) {
  await client.query(
    `INSERT INTO audit_log (actor, action, entity, entity_id, details)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [actor, action, entity, String(entityId), JSON.stringify(details)]
  )
}
