// Constraint: the User-Agents of AxGrade's own scanners, which read the site's own /llms.txt.
export enum ScannerUserAgent {
  Bot = 'AxGradeBot/1.0 (+https://axgrade.example/bot)',
  SiteAudit = 'axgrade/1.0 (site audit requested by a visitor)',
}
