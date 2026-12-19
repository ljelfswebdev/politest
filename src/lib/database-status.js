// Avoid driver messages, URIs and hostnames in the terminal or build log.
export function databaseStatus(error) {
  const causes = [
    error,
    ...Array.from(error.reason?.servers?.values?.() || [], (s) => s.error),
  ].filter(Boolean);
  for (const root of causes) {
    for (let e = root, depth = 0; e && depth < 5; e = e.cause, depth++) {
      if (
        /^(querySrv|queryTxt|queryA|queryAaaa|getaddrinfo)$/i.test(e.syscall || "") ||
        ["ENOTFOUND", "EAI_AGAIN"].includes(e.code)
      )
        return (
          "DNS · " +
          (e.syscall || "lookup") +
          " · " +
          e.code +
          " · No se ha resuelto la dirección. Revisa la red y la resolución SRV y TXT antes de cambiar las credenciales."
        );
      if (
        e.code === 18 ||
        e.codeName === "AuthenticationFailed" ||
        /bad auth|authentication failed/i.test(e.message || "")
      )
        return "Autenticación · comprueba el usuario de base de datos y sus credenciales.";
      if (e.code === 13) return "Autorización · comprueba los permisos para la base de Politest.";
      if (/CERT|TLS|SSL/.test(e.code || ""))
        return "TLS · revisa los certificados de confianza y la hora del sistema.";
      if (
        ["ECONNREFUSED", "ETIMEDOUT", "EHOSTUNREACH", "ENETUNREACH", "ECONNRESET"].includes(e.code)
      )
        return "Conexión · " + e.code + " · revisa el acceso de red al clúster.";
    }
  }
  return "MongoDB no disponible · " + (error.code || error.name);
}

export async function checkApplicationAccess(connection) {
  const { tls, tlsInsecure, tlsAllowInvalidCertificates, tlsAllowInvalidHostnames } =
    connection.getClient().options;
  const blockers = [];
  if (!tls || tlsInsecure || tlsAllowInvalidCertificates || tlsAllowInvalidHostnames)
    blockers.push("MongoDB requiere TLS con validación de certificados y servidor");
  const { authInfo } = await connection.db.command({ connectionStatus: 1, showPrivileges: false });
  const roles = authInfo?.authenticatedUserRoles;
  if (
    !roles?.length ||
    roles.some(({ role, db }) => db !== connection.db.databaseName || role !== "readWrite")
  )
    blockers.push(
      "Revisa el usuario de MongoDB y limita sus permisos a readWrite en la base de la aplicación",
    );
  return blockers;
}
