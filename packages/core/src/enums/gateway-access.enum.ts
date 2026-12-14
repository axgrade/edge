export enum GatewayAccess {
  // Constraint: only manifest and representation 401s revoke; any visitor can hit the probe path.
  Revocable = 'revocable',
  Credential = 'credential',
  // Constraint: discovery files come from public backend URLs; the key never goes to them.
  Public = 'public',
}
