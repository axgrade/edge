export enum ManualStep {
  SetKey = 'Set AXGRADE_EDGE_KEY as a secret variable in the settings of your hosting platform, never in a file of the repository.',
  Deploy = 'Deploy. Until the variable is set, the installed code does nothing.',
  // Constraint: these two replace the two above when the plan got an installation.
  PassInstallation = 'Pass installation, hosts and domainProof, as AxGrade gave them to you, in the options of withAxgrade or createVercelMiddleware. There is no variable to set.',
  DeployKeyless = 'Deploy to production on Vercel. Until AxGrade verifies the site, the installed code changes nothing.',
}
