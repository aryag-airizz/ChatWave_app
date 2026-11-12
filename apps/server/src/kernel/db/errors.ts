const codeOf = (error: unknown): string | undefined => {
  const e = error as { code?: string; cause?: { code?: string } } | null;
  return e?.code ?? e?.cause?.code;
};

/** Postgres unique_violation. */
export const isUniqueViolation = (error: unknown) => codeOf(error) === '23505';
/** Postgres foreign_key_violation. */
export const isForeignKeyViolation = (error: unknown) => codeOf(error) === '23503';
