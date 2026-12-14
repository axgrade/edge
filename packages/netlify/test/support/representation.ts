export const INSTALLATION_ID = 'inst_1';
export const GENERATION_ID = 'gen_1';
export const MARKDOWN = '# Docs\n';

export function representation(): Response {
  return new Response(MARKDOWN, {
    headers: {
      'x-axgrade-installation': INSTALLATION_ID,
      'x-axgrade-generation': GENERATION_ID,
    },
  });
}
