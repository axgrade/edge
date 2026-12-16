// As the package README says: the discovery files of the manifest, where nothing else owns the path.
import { axgradeDiscoveryRoute } from '@axgrade/edge-next';

export const GET = axgradeDiscoveryRoute();
export const HEAD = GET;
