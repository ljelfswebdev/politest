import { RequestError } from "./request-error.js";

export function requireUser(user) {
  if (!user) throw new RequestError("Inicia sesión para continuar.", 401);
  return user;
}
