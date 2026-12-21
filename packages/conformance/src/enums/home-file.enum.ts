// Constraint: the backend's index.md discovery file: the home's markdown, served for GET / when Accept prefers markdown.
export enum HomeFile {
  FileName = 'index.md',
  Path = '/index.md',
  ContentType = 'text/markdown; charset=utf-8',
}
