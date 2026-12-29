// Constraint: callers store and translate these codes; renaming or removing one is a major release.
export enum LockfileRefusalReason {
  LockfileMissing = 'lockfile_missing',
  ManagerUnclear = 'manager_unclear',
  LockfileVersionUnsupported = 'lockfile_version_unsupported',
  PackageJsonInvalid = 'package_json_invalid',
  PrivateRegistry = 'private_registry',
  DependencySourceUnsupported = 'dependency_source_unsupported',
  SettingsUnsupported = 'settings_unsupported',
  ReleaseTooRecent = 'release_too_recent',
  OtherDependencyChanged = 'other_dependency_changed',
  ManagerFailed = 'manager_failed',
  TimedOut = 'timed_out',
}
