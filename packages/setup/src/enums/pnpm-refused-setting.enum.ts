// Constraint: these run code of the repository, need its files, or split the lockfile.
export enum PnpmRefusedSetting {
  ConfigDependencies = 'configDependencies',
  Pnpmfile = 'pnpmfile',
  GlobalPnpmfile = 'globalPnpmfile',
  PatchedDependencies = 'patchedDependencies',
  SharedWorkspaceLockfile = 'sharedWorkspaceLockfile',
}
