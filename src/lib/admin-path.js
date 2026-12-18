const reserved = new Set(
  "api baja calculadora vocabulario blog examenes-guardia-civil-pdf contacto formularios cms-internal login registro recuperar restablecer verificar gramatica practicar como-practicar simulacros intentos resultados diagnostico precios certificados requisitos mi-cuenta ayuda preguntas-frecuentes privacidad cookies aviso-legal condiciones estilos".split(
    " ",
  ),
);
export function getAdminPath(value = process.env.ADMIN_PATH) {
  const path = value || "admin";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path) || reserved.has(path))
    throw Error("ADMIN_PATH inválido o reservado");
  return path;
}
