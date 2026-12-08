const LEGACY_SSL_MODE = /([?&])sslmode=(?:prefer|require|verify-ca)(?=&|$)/;

/**
 * node-pg currently treats prefer, require, and verify-ca as verify-full, and
 * warns that a future release will weaken them to libpq semantics. Rewrite
 * those modes so the connection keeps full certificate and hostname checks.
 * A URL that already opts into libpq via uselibpqcompat is left unchanged.
 */
export function withVerifyFullSsl(connectionString: string): string {
    if (/(?:^|[?&])uselibpqcompat=true(?:&|$)/.test(connectionString)) {
        return connectionString;
    }

    return connectionString.replace(LEGACY_SSL_MODE, "$1sslmode=verify-full");
}
