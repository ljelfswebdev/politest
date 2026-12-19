import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { isoCBOR } from "@simplewebauthn/server/helpers";

// Disposable, local WebAuthn credential for the compiled route test.
export function testAuthenticator() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const { x, y } = publicKey.export({ format: "jwk" });
  const hash = (value) => createHash("sha256").update(value).digest();
  const id = randomBytes(32);
  const base64 = (bytes) => Buffer.from(bytes).toString("base64url");
  const credential = {
    id: base64(id),
    rawId: base64(id),
    type: "public-key",
    clientExtensionResults: {},
  };
  const client = (type, challenge) =>
    Buffer.from(
      JSON.stringify({
        type,
        challenge,
        origin: "http://localhost:3000",
        crossOrigin: false,
      }),
    );
  const rp = hash("localhost");
  return {
    registration(challenge) {
      const cose = isoCBOR.encode(
        new Map([
          [1, 2],
          [3, -7],
          [-1, 1],
          [-2, Buffer.from(x, "base64url")],
          [-3, Buffer.from(y, "base64url")],
        ]),
      );
      const authData = Buffer.concat([
        rp,
        Buffer.from([0x45]),
        Buffer.alloc(20),
        Buffer.from([0, id.length]),
        id,
        cose,
      ]);
      const attestation = isoCBOR.encode(
        new Map([
          ["fmt", "none"],
          ["authData", authData],
          ["attStmt", new Map()],
        ]),
      );
      return {
        ...credential,
        response: {
          clientDataJSON: base64(client("webauthn.create", challenge)),
          attestationObject: base64(attestation),
        },
      };
    },
    assertion(challenge) {
      const clientData = client("webauthn.get", challenge);
      const authData = Buffer.concat([rp, Buffer.from([5, 0, 0, 0, 1])]);
      const signature = sign("sha256", Buffer.concat([authData, hash(clientData)]), privateKey);
      return {
        ...credential,
        response: {
          authenticatorData: base64(authData),
          clientDataJSON: base64(clientData),
          signature: base64(signature),
        },
      };
    },
  };
}
