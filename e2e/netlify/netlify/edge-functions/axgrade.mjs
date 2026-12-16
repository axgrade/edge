/* global Netlify */
// The edge function file a customer adds, as in the package README. Test fixture only: never deployed.
import {
  createNetlifyEdgeFunction,
  edgeFunctionConfig,
} from '@axgrade/edge-netlify';

export default createNetlifyEdgeFunction(Netlify.env);

// The approved prefixes; ['/'] runs on every path.
export const config = edgeFunctionConfig(['/']);
