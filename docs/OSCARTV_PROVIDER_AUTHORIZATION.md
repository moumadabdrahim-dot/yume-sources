# OscarTV V3 identity and session

The reference at b83f4f2 creates a P-256 key during initialization, requests an
anonymous token and a device challenge, then registers the public key. It
keeps the private key, server key ID and device secret in the provider instance.
Requests use Iron headers, ECDSA DER signatures and optional AES-GCM responses.
The plugin now follows the same CloudStream OscarTV identity for the Iron
derivation, including package `com.drama.mp4`, the provider attestation digest,
version `1.1.7`, and the initial bearer token from that client.

YumeTV reads its installed package name, version, signing certificate SHA-256
and base APK SHA-256 on Android. A random installation ID is saved locally for
the device identifier and the P-256 private key remains installation-specific.
Registration uses the CloudStream attestation object, including `hook: 0` and
`acf: "ok"`, so its request shape matches the reference.

The existing plugin bridge grants access only to the reviewed OscarTV script
at the official manifest URL. The private P-256 key stays in Android Keystore.
The server session is cached in process memory for the matching HTTPS origin
and local key. A 401 or 403 clears it and is returned to the caller without an
automatic registration retry. The initial bearer value is embedded because the
requested integration explicitly uses the CloudStream client session.

No separate provider grant interface is required. On platforms without the
native identity bridge, public V1 requests remain available and V3 reports
unsupported. Provider documentation or approval is still needed to establish
which identity and attestation values OscarTV accepts.
