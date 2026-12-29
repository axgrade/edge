// Constraint: a scope, a registry list or a credential here means packages the public registry does not serve.
export enum YarnPrivateSetting {
  NpmScopes = 'npmScopes',
  NpmRegistries = 'npmRegistries',
  NpmAuthToken = 'npmAuthToken',
  NpmAuthIdent = 'npmAuthIdent',
}
