export default {
  // Constraint: Next's gzip adds `Vary: Accept-Encoding` to every answer, with or without the middleware; off, as
  // behind a compressing proxy, so the site's answers leave Next as its routes produce them.
  compress: false,
};
